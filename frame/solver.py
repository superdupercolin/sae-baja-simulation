"""The frame solver: a linear-elastic 3D frame of beam members, solved with OpenSees (OpenSeesPy).

This file is the whole translation between the app's frame and OpenSees, so it is the one place to review that the
numbers mean what we think. Everything that computes is OpenSees; this file only maps inputs in and results out, and
checks the results.

Units: none of its own. The app sends inches, pounds and psi (E, G), so forces come back in lb, moments in lb*in and
displacements in in and rad. Any consistent set works.

Inputs (one request):
  nodes     [{ id, x, y, z }]                               ids are strings or numbers, unique
  members   [{ id, i, j, A, Iy, Iz, J, E, G }]              i, j: node ids. Section and material per member
  supports  [{ node, fix: [ux, uy, uz, rx, ry, rz] }]       1 = held, 0 = free
  cases     [{ id, loads: [{ node, F: [Fx, Fy, Fz], M: [Mx, My, Mz] }] }]   loads at nodes, global axes

Mapping to OpenSees (model basic, 3 dimensions, 6 dof a node):
  node      ops.node(tag, x, y, z)                          tags 1..n in the order given
  support   ops.fix(tag, *fix)
  member    ops.element('elasticBeamColumn', tag, iTag, jTag, A, E, G, J, Iy, Iz, transfTag)
            (OpenSees's argument order is A, E, G, J, Iy, Iz: checked by test/frame.test.js, which loads each
            stiffness on its own)
  axes      ops.geomTransf('Linear', tag, *vecxz): local x runs from i to j; vecxz, a vector in the local x-z plane,
            is the global axis least aligned with the member (any vector not along the member will do; for a round
            tube, Iy = Iz, the choice cannot change any result)
  loads     ops.load(tag, Fx, Fy, Fz, Mx, My, Mz) in a Plain pattern on a Linear time series, factor 1
  solve     constraints Plain, numberer RCM, system BandGeneral, algorithm Linear, integrator LoadControl 1, Static:
            one step of a linear analysis is the linear solution, K u = P

Results, per case:
  displacements  { nodeId: [ux, uy, uz, rx, ry, rz] }       ops.nodeDisp, global axes
  reactions      { nodeId: [Fx, Fy, Fz, Mx, My, Mz] }       ops.nodeReaction, supported nodes only
  members        { memberId: [Ni, Vyi, Vzi, Ti, Myi, Mzi, Nj, Vyj, Vzj, Tj, Myj, Mzj] }
                 ops.eleResponse(tag, 'localForce'): the forces the nodes put on the member at end i, then end j, in
                 the member's local axes. So Nj > 0 is tension, Tj is the torque, and the bending moment at an end is
                 the vector sum of My and Mz there (src/engine/frame.js reads them).
  checks         { force, moment, nodes }: how far the result is from equilibrium, relative to the loads (see check())

Before solving it refuses a frame it can't solve honestly, naming the cause: unknown or repeated ids, members of no
length, coincident nodes, sections and materials that aren't positive, a node with no member, and a part of the frame
that the supports don't hold against all six rigid-body motions (it would move without any strain).
"""
import math

import openseespy.opensees as ops

TOL = 1e-6           # largest equilibrium error accepted, relative to the loads
COINCIDENT = 1e-6    # nodes closer than this (in the model's length unit) are an error: they were meant to be one
PROPS = ('A', 'Iy', 'Iz', 'J', 'E', 'G')
LIMITS = {'nodes': 5000, 'members': 10000, 'cases': 1000}


class FrameError(ValueError):
    """A frame or request that can't be solved; the message says why, in words for the user."""


def version():
    return {'name': 'OpenSees', 'version': ops.version() if hasattr(ops, 'version') else None}


def _num(v, what):
    if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v):
        raise FrameError(f'{what} must be a finite number.')
    return float(v)


def _vec(v, n, what):
    if v is None:
        return [0.0] * n
    if not isinstance(v, list) or len(v) != n:
        raise FrameError(f'{what} must be a list of {n} numbers.')
    return [_num(x, what) for x in v]


def _ids(items, kind):
    seen = {}
    for k, it in enumerate(items):
        if not isinstance(it, dict):
            raise FrameError(f'Each {kind} must be an object.')
        i = it.get('id')
        if isinstance(i, bool) or not isinstance(i, (str, int)):
            raise FrameError(f'{kind.capitalize()} {k + 1} needs an id (a string or a number).')
        if i in seen:
            raise FrameError(f'{kind.capitalize()} id {i!r} is used twice.')
        seen[i] = k
    return seen


def _list(req, key):
    v = req.get(key, [])
    if not isinstance(v, list):
        raise FrameError(f'{key} must be a list.')
    if len(v) > LIMITS.get(key, math.inf):
        raise FrameError(f'At most {LIMITS[key]} {key} in one request.')
    return v


def _rank(rows, tol=1e-9):
    """Rank of a small matrix (Gaussian elimination with partial pivoting)."""
    m = [list(r) for r in rows]
    rank, cols = 0, len(m[0]) if m else 0
    for c in range(cols):
        p = max(range(rank, len(m)), key=lambda r: abs(m[r][c]), default=None)
        if p is None or abs(m[p][c]) <= tol:
            continue
        m[rank], m[p] = m[p], m[rank]
        for r in range(len(m)):
            if r != rank and m[r][c]:
                f = m[r][c] / m[rank][c]
                m[r] = [a - f * b for a, b in zip(m[r], m[rank])]
        rank += 1
    return rank


def read(req):
    """Check a request and return it in the solver's terms, or raise FrameError."""
    if not isinstance(req, dict):
        raise FrameError('The request must be a JSON object.')
    nodes, members, supports, cases = (_list(req, k) for k in ('nodes', 'members', 'supports', 'cases'))
    if not nodes or not members:
        raise FrameError('A frame needs nodes and members.')
    if not cases:
        raise FrameError('Give at least one load case.')
    nid, mid, cid = _ids(nodes, 'node'), _ids(members, 'member'), _ids(cases, 'case')
    xyz = [[_num(n.get(a), f'Node {n["id"]!r} {a}') for a in 'xyz'] for n in nodes]
    size = max(1.0, max(abs(c) for p in xyz for c in p))

    # coincident nodes (sorted along x, so the check stays fast on big frames)
    order = sorted(range(len(xyz)), key=lambda k: xyz[k][0])
    for a in range(len(order)):
        for b in range(a + 1, len(order)):
            p, q = xyz[order[a]], xyz[order[b]]
            if q[0] - p[0] > COINCIDENT:
                break
            if math.dist(p, q) <= COINCIDENT:
                raise FrameError(f'Nodes {nodes[order[a]]["id"]!r} and {nodes[order[b]]["id"]!r} are at the same point: make them one node.')

    def node_of(ref, what):
        if isinstance(ref, bool) or ref not in nid:
            raise FrameError(f'{what} refers to node {ref!r}, which isn\'t in the frame.')
        return nid[ref]

    out_members, ends = [], {}
    for m in members:
        name = f'Member {m["id"]!r}'
        i, j = node_of(m.get('i'), f'{name} end i'), node_of(m.get('j'), f'{name} end j')
        if i == j:
            raise FrameError(f'{name} starts and ends at the same node.')
        pair = (min(i, j), max(i, j))
        if pair in ends:
            raise FrameError(f'Members {ends[pair]!r} and {m["id"]!r} both join nodes {nodes[i]["id"]!r} and {nodes[j]["id"]!r}.')
        ends[pair] = m['id']
        props = {p: _num(m.get(p), f'{name} {p}') for p in PROPS}
        bad = [p for p in PROPS if props[p] <= 0]
        if bad:
            raise FrameError(f'{name}: {", ".join(bad)} must be more than zero.')
        out_members.append({'id': m['id'], 'i': i, 'j': j, **props})

    fixes = {}
    for s in supports:
        if not isinstance(s, dict):
            raise FrameError('Each support must be an object.')
        k = node_of(s.get('node'), 'A support')
        if k in fixes:
            raise FrameError(f'Node {nodes[k]["id"]!r} has two supports: give one, with every dof it holds.')
        f = s.get('fix')
        if not isinstance(f, list) or len(f) != 6 or any(v not in (0, 1) or isinstance(v, bool) for v in f):
            raise FrameError(f'The support at node {nodes[k]["id"]!r} needs fix: six 0s and 1s (ux, uy, uz, rx, ry, rz).')
        if any(f):
            fixes[k] = f

    out_cases = []
    for c in cases:
        loads = c.get('loads', [])
        if not isinstance(loads, list):
            raise FrameError(f'Case {c["id"]!r}: loads must be a list.')
        total = {}
        for ld in loads:
            if not isinstance(ld, dict):
                raise FrameError(f'Case {c["id"]!r}: each load must be an object.')
            k = node_of(ld.get('node'), f'A load in case {c["id"]!r}')
            v = _vec(ld.get('F'), 3, f'Case {c["id"]!r} force at node {nodes[k]["id"]!r}') + _vec(ld.get('M'), 3, f'Case {c["id"]!r} moment at node {nodes[k]["id"]!r}')
            total[k] = [a + b for a, b in zip(total.get(k, [0.0] * 6), v)]
        out_cases.append({'id': c['id'], 'loads': total})

    # every node on a member; each connected part held against all six rigid-body motions
    nbr = {k: [] for k in range(len(nodes))}
    for m in out_members:
        nbr[m['i']].append(m['j'])
        nbr[m['j']].append(m['i'])
    loose = [nodes[k]['id'] for k, v in nbr.items() if not v]
    if loose:
        raise FrameError(f'Node {loose[0]!r} isn\'t on any member.' if len(loose) == 1 else f'Nodes {", ".join(repr(x) for x in loose[:5])} aren\'t on any member.')
    seen = set()
    for start in range(len(nodes)):
        if start in seen:
            continue
        part, stack = [], [start]
        seen.add(start)
        while stack:
            k = stack.pop()
            part.append(k)
            for q in nbr[k]:
                if q not in seen:
                    seen.add(q)
                    stack.append(q)
        # a rigid motion of the part: u = a + theta x r (r from its centroid, in units of the frame's size), rotation
        # theta. Each held dof is one equation on (a, theta); the part is held when they have rank 6.
        c = [sum(xyz[k][d] for k in part) / len(part) for d in range(3)]
        rows = []
        for k in part:
            if k not in fixes:
                continue
            x, y, z = ((xyz[k][d] - c[d]) / size for d in range(3))
            motion = [[1, 0, 0, 0, z, -y], [0, 1, 0, -z, 0, x], [0, 0, 1, y, -x, 0],
                      [0, 0, 0, 1, 0, 0], [0, 0, 0, 0, 1, 0], [0, 0, 0, 0, 0, 1]]
            rows += [motion[d] for d in range(6) if fixes[k][d]]
        if _rank(rows) < 6:
            who = 'The frame' if len(part) == len(nodes) else f'The part of the frame with node {nodes[part[0]]["id"]!r}'
            raise FrameError(f'{who} isn\'t held by its supports: it could move or turn freely. Hold more dofs.')

    return {'nodes': nodes, 'xyz': xyz, 'size': size, 'members': out_members, 'fixes': fixes, 'cases': out_cases}


def _vecxz(p, q):
    d = [b - a for a, b in zip(p, q)]
    k = min(range(3), key=lambda a: abs(d[a]))
    return [1.0 if a == k else 0.0 for a in range(3)]


def solve_case(model, case):
    """One load case through OpenSees. Raises FrameError if OpenSees can't solve it."""
    xyz, members = model['xyz'], model['members']
    ops.wipe()
    ops.model('basic', '-ndm', 3, '-ndf', 6)
    for k, p in enumerate(xyz):
        ops.node(k + 1, *p)
    for k, f in model['fixes'].items():
        ops.fix(k + 1, *f)
    for t, m in enumerate(members, start=1):
        ops.geomTransf('Linear', t, *_vecxz(xyz[m['i']], xyz[m['j']]))
        ops.element('elasticBeamColumn', t, m['i'] + 1, m['j'] + 1, m['A'], m['E'], m['G'], m['J'], m['Iy'], m['Iz'], t)
    ops.timeSeries('Linear', 1)
    ops.pattern('Plain', 1, 1)
    for k, v in case['loads'].items():
        ops.load(k + 1, *v)
    ops.constraints('Plain')
    ops.numberer('RCM')
    ops.system('BandGeneral')
    ops.algorithm('Linear')
    ops.integrator('LoadControl', 1.0)
    ops.analysis('Static')
    if ops.analyze(1) != 0:
        raise FrameError(f'Case {case["id"]!r}: OpenSees could not solve the frame (its stiffness matrix is singular).')
    ops.reactions()

    nodes = model['nodes']
    disp = [ops.nodeDisp(k + 1) for k in range(len(xyz))]
    react = {k: ops.nodeReaction(k + 1) for k in model['fixes']}
    local = [ops.eleResponse(t, 'localForce') for t in range(1, len(members) + 1)]
    ends = [ops.eleResponse(t, 'globalForce') for t in range(1, len(members) + 1)]
    ops.wipe()
    if not all(math.isfinite(v) for row in disp + local for v in row):
        raise FrameError(f'Case {case["id"]!r}: the solution isn\'t finite.')
    return {
        'id': case['id'],
        'displacements': {nodes[k]['id']: d for k, d in enumerate(disp)},
        'reactions': {nodes[k]['id']: r for k, r in react.items()},
        'members': {m['id']: f for m, f in zip(members, local)},
        'checks': check(model, case, react, ends),
    }


def check(model, case, react, ends):
    """How far a solution is from equilibrium, each relative to the loads (0 for an exact solution):
    force, moment: the applied loads and the reactions, summed over the whole frame (moments about the origin);
    nodes: at each node, the members' end forces (global axes) against the load and reaction there, the residual of
    K u = P read node by node. It also proves the member results are read the right way round."""
    xyz, P = model['xyz'], case['loads']
    ext = {k: [a + b for a, b in zip(P.get(k, [0.0] * 6), react.get(k, [0.0] * 6))] for k in set(P) | set(react)}

    def moment(k, v):
        x, y, z = xyz[k]
        return [y * v[2] - z * v[1] + v[3], z * v[0] - x * v[2] + v[4], x * v[1] - y * v[0] + v[5]]

    applied = [v for v in P.values()]
    f_scale = max(1e-30, sum(math.hypot(*v[:3]) for v in applied))
    m_scale = max(1e-30, sum(math.hypot(*moment(k, v)) for k, v in P.items()), f_scale * model['size'])
    f_sum = [sum(v[d] for v in ext.values()) for d in range(3)]
    m_sum = [sum(moment(k, v)[d] for k, v in ext.items()) for d in range(3)]

    at = {}
    for m, f in zip(model['members'], ends):
        for k, part in ((m['i'], f[:6]), (m['j'], f[6:])):
            at[k] = [a + b for a, b in zip(at.get(k, [0.0] * 6), part)]
    worst = 0.0
    for k in range(len(xyz)):
        e = ext.get(k, [0.0] * 6)
        r = [a - b for a, b in zip(at.get(k, [0.0] * 6), e)]
        worst = max(worst, math.hypot(*r[:3]) / f_scale, math.hypot(*r[3:]) / m_scale)
    out = {'force': math.hypot(*f_sum) / f_scale, 'moment': math.hypot(*m_sum) / m_scale, 'nodes': worst}
    if any(v > TOL for v in out.values()):
        raise FrameError(f'Case {case["id"]!r}: the result is out of equilibrium (force {out["force"]:.1e}, moment {out["moment"]:.1e}, nodes {out["nodes"]:.1e} of the loads).')
    return out

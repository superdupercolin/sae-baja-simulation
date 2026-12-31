// The Baja SAE roll cage rules (2026 Baja SAE Rules, Revision A, 2025-09-09: Article B.3) checked on a frame, for
// the Frame page. One home for the rules' numbers. A frame is checked through its named points (nodes with
// point: 'AL', 'BR', …) and its members' roles (RRH, RHO, FBM-up, …; lib/frame ROLE_INFO), and the seat and driver
// as drawn (lib/driver seatReference). Inches, degrees.
//
// A 'nose' design (B.3.2.9, B.3.2.10; Figure B-10) is one with points E and G marked: the SIM carries on past D to G
// and the LFS past F to E, joined by the GLC and ELC, and the feet are judged by the nose's planes (behind G–E, below
// G–D) in place of D and F reaching past them, so D may sit over the legs; the DLC becomes optional. The rulebook's list
// of members (B.3.2.2) names ELC the "nose SIM" and GLC the "nose front" cross member; its LFS and SIM rules put E on the
// LFS and G on the SIM, which is what is checked here.
//
// Fore-aft bracing (B.3.2.13) is rear bracing with point R marked (the triangle B, R, and S or A; the RLC), front bracing
// with point P marked (B.3.2.13.1: a member from the FBM up within 5 in of C down to P on the SIM, P held up to Q on the
// LFS, and then no FBM angle limit), or both.
//
// A member past the length limit needs a support tube (role 'support') from its middle, or its bend, to a named point
// (B.3.2.4): one ending anywhere else doesn't count.
//
// The driver clearances of B.3.3 are checked for the two drivers of B.1.2's range, the 95th percentile man and the 5th
// percentile woman (lib/driver seatedDriver's 3D body, helmet on), in the seat as set (its position and recline).
// Not checked: whether members are continuous tubes, the gusset at C when the RHO and FBM are separate tubes, welding, butt joints and bolted joints, and the
// materials' paperwork.
import { DRIVER_DEFAULTS, seatReference, seatedDriver } from './driver.js';
import { ROLE_INFO } from './frame.js';

export const RULEBOOK = { title: 'Baja SAE Rules 2026', revision: 'Revision A, 2025-09-09', url: 'https://www.bajasae.net/cdsweb/gen/DownloadDocument.aspx?DocumentID=cd82c643-bb41-4c95-8cca-cbb19d8f2d95' };
export const RULES = {
  straightMax: 40,       // B.3.2.1: straight members between named points, in
  bentMax: 33,           // B.3.2.1: bent members between named points, in
  bendMax: 30,           // B.3.2.1: an individual bend not at a named point, deg
  miterMax: 5,           // B.3.2.1: a mitered joint past this is a bend, under it a butt joint in a straight member, deg
  junction: 2,           // B.3.2.1, B.3.2.4.2: a tube joining a named point ends within this of it, in
  supportReach: 5,       // B.3.2.4.1: a straight member's support joins it within this of its middle, in
  lcMin: 8,              // B.3.2.5: lateral cross members (8.01 in in the rules' metric), in
  rrhLeanMax: 20,        // B.3.2.6: RRH from vertical, side view, deg
  planeOff: 0.125,       // B.3.2.6, B.3.2.8: how far off one plane still reads as in it, in (this app's allowance; the rules give none)
  footEdge: 1,           // B.3.2.10: a shoe's clearance to a straight edge across the front of the cage, in
  rrhWidthMin: 29,       // B.3.2.6: RRH width, in …
  rrhWidthAt: 27,        // … at this height above the seat bottom, in
  ldbReach: 5,           // B.3.2.7: LDB ends within this of points A and B, in
  ldbAngleMin: 20,       // B.3.2.7: LDB to the RRH verticals, deg
  rhoHeight: 41,         // B.3.2.8: points B and C above the seat bottom, in
  cAhead: 12,            // B.3.2.8: points C ahead of the seat's template point, in
  simLow: 8, simHigh: 14, // B.3.2.10: SIM above the seat bottom, in
  helmetClear: 6, bodyClear: 3, // B.3.3: the helmet's and the body's clearance to a straight edge on the cage, in
  fbmAngleMax: 45,       // B.3.2.12: FBM up from vertical, deg
  fabAngleMin: 20,       // B.3.2.13: triangulation angles, side view, deg
  fabFrontReach: 5,      // B.3.2.13.1: front bracing joins the FBM up within this of C, in
  // B.3.2.16 primary material, and B.3.2.3 secondary
  E: 205e9, kbMin: 2620, sbMin: 374, syMin: 365e6, primaryWallMin: 0.062, secondaryOdMin: 1.0, secondaryWallMin: 0.035,
};
const PRIMARY_ROLES = Object.entries(ROLE_INFO).filter(([, [t]]) => t === 'primary').map(([r]) => r);
const REQUIRED = ['RRH', 'RHO', 'FBM-up', 'FBM-low', 'LFS', 'SIM', 'LDB', 'FAB', 'ALC', 'BLC', 'CLC', 'DLC', 'FLC', 'UST'];
const POINTS = ['A', 'B', 'C', 'D', 'F', 'S'];
// a nose design's: the DLC may be omitted (B.3.2.10), the GLC and ELC are required (B.3.2.9, B.3.2.10), E and G marked
const NOSE_REQUIRED = [...REQUIRED.filter((r) => r !== 'DLC'), 'ELC', 'GLC'];
const NOSE_POINTS = [...POINTS, 'E', 'G'];
const IN = 0.0254, PSI = 6894.757;

const sub = (a, b) => a.map((v, k) => v - b[k]);
const len = (v) => Math.hypot(...v);
const deg = (r) => r * 180 / Math.PI;
const angleBetween = (u, v) => deg(Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1] + (u[2] || 0) * (v[2] || 0)) / (len(u) * len(v))))));
const side2 = (p) => [p[0], p[2]];   // side view (x, z)
const f1 = (v) => v.toFixed(1);

// Primary tube's bending stiffness (N m^2) and strength (N m), B.3.2.16, from a tube (engine/frame tube) and its yield (psi).
export function primaryStrength(t, yieldPsi) {
  const I = t.I * IN ** 4, c = t.c * IN;
  return { kb: RULES.E * I, sb: yieldPsi * PSI * I / c };
}

// The seat the rules measure from (lib/driver seatReference), with the seat position and recline the clearances put
// each driver in. settings: the driver settings (Settings, Vehicle: driver illustration).
export function ruleSeat(settings) {
  const { seatX, seatZ, recline, helmetWidth, helmetHeight } = { ...DRIVER_DEFAULTS, ...settings };
  return { ...seatReference(settings), position: { seatX, seatZ, recline, helmetWidth, helmetHeight } };
}

// Every check on a placed frame (lib/frame placeFrame) with the seat as drawn (ruleSeat; a bare seatReference puts
// the clearances' drivers in the default seat). Returns rows [{ id, rule, label, value, limit, state }], state 'good'
// | 'warn' (can't be checked: a point or member isn't marked) | 'crit'.
export function frameRules(placed, seat) {
  const rows = [];
  const row = (id, rule, label, value, limit, ok) => rows.push({ id, rule, label, value, limit, state: ok === null ? 'warn' : ok ? 'good' : 'crit' });
  const xyz = (k) => placed.nodes[k].xyz;
  const at = new Map(placed.nodes.flatMap((n, k) => (n.point ? [[n.point, k]] : [])));
  const pt = (name) => (at.has(name) ? xyz(at.get(name)) : null);
  const byRole = (role) => placed.members.filter((m) => m.role === role);
  const missing = (list) => list.filter((x) => !x);

  // materials
  const { primary, secondary } = placed.types;
  const pTube = placed.members.find((m) => m.type === 'primary')?.tube;
  if (pTube) {
    const { kb, sb } = primaryStrength(pTube, primary.yield);
    row('material-kb', 'B.3.2.16', 'Primary tube bending stiffness E·I', `${kb.toFixed(0)} N·m²`, `≥ ${RULES.kbMin}`, kb >= RULES.kbMin);
    row('material-sb', 'B.3.2.16', 'Primary tube bending strength Sy·I/c', `${sb.toFixed(0)} N·m`, `≥ ${RULES.sbMin}`, sb >= RULES.sbMin);
    row('material-sy', 'B.3.2.16', 'Primary tube yield strength', `${(primary.yield * PSI / 1e6).toFixed(0)} MPa`, `≥ ${RULES.syMin / 1e6}`, primary.yield * PSI >= RULES.syMin);
    row('material-wall', 'B.3.2.16', 'Primary tube wall', `${primary.wall.toFixed(3)} in`, `≥ ${RULES.primaryWallMin}`, primary.wall >= RULES.primaryWallMin);
  }
  row('material-secondary', 'B.3.2.3', 'Secondary tube size', `${secondary.od.toFixed(3)} × ${secondary.wall.toFixed(3)} in`, `≥ ${RULES.secondaryOdMin} × ${RULES.secondaryWallMin}`,
    secondary.od >= RULES.secondaryOdMin && secondary.wall >= RULES.secondaryWallMin);
  const wrong = placed.members.filter((m) => PRIMARY_ROLES.includes(m.role) && m.type !== 'primary');
  row('primary-members', 'B.3.2.2', 'Primary members in primary tube', wrong.length ? `${wrong.length} not (${wrong.slice(0, 3).map((m) => m.id).join(', ')})` : 'All', 'All', !wrong.length);

  // required members and points: a nose design (any point E or G marked) has its own
  const nose = ['EL', 'ER', 'GL', 'GR'].some((p) => at.has(p));
  const absent = (nose ? NOSE_REQUIRED : REQUIRED).filter((r) => !byRole(r).length);
  const absentPts = (nose ? NOSE_POINTS : POINTS).flatMap((p) => ['L', 'R'].map((s) => p + s)).filter((p) => !at.has(p));
  row('required', 'B.3.2.2', 'Required members and named points marked', absent.length || absentPts.length ? `Missing ${[...absent, ...absentPts].join(', ')}` : 'All', 'All', absent.length || absentPts.length ? null : true);

  // member lengths between named points (B.3.2.1), and the additional support tubes of the ones past them (B.3.2.4)
  const named = new Set(at.values());
  const supports = byRole('support');
  // past the rule's angles, with room for rounding; each joint is judged on its own, as the rule does
  const isBend = (a) => a > RULES.miterMax + 1e-6, tooSharp = (a) => a > RULES.bendMax + 1e-6;
  // the named point a support tube leaving node k ends at (within the junction distance), or null. A tube drawn in
  // pieces is followed while it runs straight on, to a named point's own node or to its far end: a joint partway that
  // is only near a named point isn't its end. Where it runs on more than one way, any that gets there counts.
  const supportPoint = (m, k, seen = new Set()) => {
    const end = m.i === k ? m.j : m.i, dir = sub(xyz(end), xyz(k));
    if (named.has(end)) return placed.nodes[end].point;
    seen.add(m);
    const on = supports.filter((x) => !seen.has(x) && (x.i === end || x.j === end) && !isBend(angleBetween(dir, sub(xyz(x.i === end ? x.j : x.i), xyz(end)))));
    for (const x of on) { const point = supportPoint(x, end, seen); if (point) return point; }
    if (on.length) return null;
    const [name, d] = [...at].map(([p, n]) => [p, len(sub(xyz(n), xyz(end)))]).reduce((x, p) => (p[1] < x[1] ? p : x), [null, Infinity]);
    return d <= RULES.junction ? name : null;
  };
  const chains = [];
  for (const role of ['RRH', 'RHO', 'FBM-up', 'FBM-low', 'LFS', 'SIM', 'FAB']) {
    const ms = byRole(role), deg2 = new Map();
    ms.forEach((m) => { deg2.set(m.i, (deg2.get(m.i) || 0) + 1); deg2.set(m.j, (deg2.get(m.j) || 0) + 1); });
    const stop = (k) => named.has(k) || deg2.get(k) !== 2;
    const used = new Set();
    for (const m0 of ms) {
      if (used.has(m0)) continue;
      // walk both ways from this member to the stops: the nodes along it
      const path = [m0.i, m0.j]; used.add(m0);
      for (const front of [true, false]) for (;;) {
        const k = front ? path[0] : path.at(-1);
        const next = stop(k) ? null : ms.find((m) => !used.has(m) && (m.i === k || m.j === k));
        if (!next) break;
        used.add(next);
        front ? path.unshift(next.i === k ? next.j : next.i) : path.push(next.i === k ? next.j : next.i);
      }
      // the extra FAB connection (R to whichever of A or S is not in the triangle) is exempt (B.3.2.13.2)
      if (role === 'FAB' && path.length === 2 && fabExtra(m0)) continue;
      chains.push({ role, ...memberLength(path, PRIMARY_ROLES.includes(role)) });
    }
  }
  // A member along the nodes `path`: its length and largest bend against the limits, or with its support tubes, the
  // longest piece they leave. A straight member's support joins it near the middle, a bent one's at the bend, and the
  // other end is at a named point (B.3.2.4); a secondary member past both the length and the bend limit needs two, to
  // two points. No support lets a primary member's bend past its limit (B.3.2.4.1).
  function memberLength(path, primaryMember) {
    const s = [0], bends = path.map(() => 0);
    for (let k = 1; k < path.length; k++) {
      s.push(s[k - 1] + len(sub(xyz(path[k]), xyz(path[k - 1]))));
      if (k > 1) bends[k - 1] = angleBetween(sub(xyz(path[k - 1]), xyz(path[k - 2])), sub(xyz(path[k]), xyz(path[k - 1])));
    }
    const span = (a, b) => {
      const bend = Math.max(0, ...bends.slice(a + 1, b)), max = isBend(bend) ? RULES.bentMax : RULES.straightMax;
      return { total: s[b] - s[a], bend, max, ok: s[b] - s[a] <= max && !tooSharp(bend) };
    };
    const last = path.length - 1, whole = span(0, last), bent = isBend(whole.bend), sharp = tooSharp(whole.bend);
    if (whole.ok) return whole;
    const own = new Set([path[0], path[last]].map((k) => placed.nodes[k].point));
    const joined = [];
    for (let k = 1; k < last; k++) for (const m of supports) if (m.i === path[k] || m.j === path[k]) {
      const point = supportPoint(m, path[k]), off = Math.abs(s[k] - s[last] / 2);
      joined.push({ k, point: own.has(point) ? null : point, off, placed: bent ? isBend(bends[k]) : off <= RULES.supportReach });
    }
    const good = joined.filter((j) => j.point && j.placed);
    const cuts = [0, ...new Set(good.map((j) => j.k)), last], pieces = cuts.slice(1).map((k, i) => span(cuts[i], k));
    const enough = !sharp || (!primaryMember && (whole.total <= whole.max || new Set(good.map((j) => j.point)).size > 1));
    if (good.length && enough && pieces.every((p) => p.ok)) {
      return { ...pieces.reduce((a, p) => (p.total / p.max > a.total / a.max ? p : a)), support: `support to ${[...new Set(good.map((j) => j.point))].join(' and ')}` };
    }
    // why it fails: what its support tubes, if any, lack
    const why = !joined.length ? 'no support tube' : !joined.some((j) => j.point) ? 'its support ends at no named point'
      : !good.length ? (bent ? 'its support isn\'t at the bend' : `its support is ${f1(Math.min(...joined.filter((j) => j.point).map((j) => j.off)))} in from the middle`)
        : !enough ? (primaryMember ? 'bent too far' : 'needs supports to two named points') : 'too long with its support';
    return { ...whole, support: why };
  }
  // the worst: a failing one if any, else the nearest its limit
  const ratio = (c) => c.total / c.max;
  const worst = chains.filter((c) => !c.ok).sort((a, b) => ratio(b) - ratio(a))[0] || [...chains].sort((a, b) => ratio(b) - ratio(a))[0];
  // B.3.2.13.2: R's connection to whichever of A or S isn't in the bracing triangle
  function fabExtra(m) {
    const joins = (x, a, b) => [x.i, x.j].includes(a) && [x.i, x.j].includes(b);
    for (const s of ['L', 'R']) {
      const R = at.get(`R${s}`), A = at.get(`A${s}`), S = at.get(`S${s}`);
      if (R === undefined || ![m.i, m.j].includes(R)) continue;
      const atS = byRole('FAB').some((x) => joins(x, S, R));
      return joins(m, atS ? A : S, R);
    }
    return false;
  }
  if (worst) {
    const bent = isBend(worst.bend), notes = [worst.role, bent && `${worst.bend.toFixed(0)}° bend`, worst.support].filter(Boolean).join(', ');
    row('member-length', 'B.3.2.1', 'Longest member between named points', `${f1(worst.total)} in (${notes})`, `≤ ${worst.max} in${bent ? `, bends ≤ ${RULES.bendMax}°` : ''}`, worst.ok);
  }

  // lateral cross members
  const lcs = placed.members.filter((m) => ['ALC', 'BLC', 'CLC', 'DLC', 'ELC', 'FLC', 'GLC', 'RLC'].includes(m.role));
  if (lcs.length) { const short = lcs.reduce((a, m) => (m.length < a.length ? m : a)); row('lc-length', 'B.3.2.5', 'Shortest lateral cross member', `${f1(short.length)} in (${short.role})`, `≥ ${RULES.lcMin} in`, short.length >= RULES.lcMin); }

  // the RRH, its cross members, the LDB and the shoulder belt bar in one plane (B.3.2.6), and the roof (B.3.2.8): the
  // farthest of the members' ends from the plane of three points
  const plane = (id, rule, label, roles, [a, b, c]) => {
    if (missing([a, b, c]).length) return;
    const [u, v] = [sub(b, a), sub(c, a)], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const ends = roles.flatMap(byRole).flatMap((m) => [m.i, m.j]);
    if (!ends.length || len(n) < 1e-9) return row(id, rule, label, ends.length ? 'Points on a line' : 'Members not marked', '', null);
    const off = Math.max(...ends.map((k) => Math.abs(sub(xyz(k), a).reduce((t, d, i) => t + d * n[i], 0)) / len(n)));
    row(id, rule, label, `${off.toFixed(2)} in off`, `≤ ${RULES.planeOff} in`, off <= RULES.planeOff);
  };
  plane('rrh-plane', 'B.3.2.6', 'RRH, its cross members, diagonal and belt bar in one plane', ['RRH', 'ALC', 'BLC', 'LDB', 'belt'], ['AL', 'AR', 'BL'].map(pt));
  plane('rho-plane', 'B.3.2.8', 'RHO, BLC and CLC in one plane', ['RHO', 'BLC', 'CLC'], ['BL', 'BR', 'CL'].map(pt));

  // RRH: lean, width, the seat ahead of it
  const [AL, AR, BL, BR] = ['AL', 'AR', 'BL', 'BR'].map(pt);
  if (missing([AL, AR, BL, BR]).length) row('rrh', 'B.3.2.6', 'Rear roll hoop', 'Points A and B not marked', '', null);
  else {
    const lean = Math.max(...[[AL, BL], [AR, BR]].map(([a, b]) => deg(Math.atan2(Math.abs(b[0] - a[0]), b[2] - a[2]))));
    row('rrh-lean', 'B.3.2.6', 'RRH lean from vertical (side view)', `${lean.toFixed(1)}°`, `≤ ${RULES.rrhLeanMax}°`, lean <= RULES.rrhLeanMax);
    const z = seat.bottomZ + RULES.rrhWidthAt;
    const yAt = (side) => {
      const chain = byRole('RRH').filter((m) => [m.i, m.j].every((k) => Math.sign(xyz(k)[1]) === side));
      const m = chain.find((c) => (xyz(c.i)[2] - z) * (xyz(c.j)[2] - z) <= 0);
      if (!m) return null;
      const a = xyz(m.i), b = xyz(m.j), t = (z - a[2]) / (b[2] - a[2]);
      return a[1] + t * (b[1] - a[1]);
    };
    const yl = yAt(1), yr = yAt(-1);
    const width = yl !== null && yr !== null ? yl - yr : null;
    row('rrh-width', 'B.3.2.6', `RRH width ${RULES.rrhWidthAt} in above the seat bottom`, width === null ? 'RRH doesn\'t reach that height' : `${f1(width)} in`, `≥ ${RULES.rrhWidthMin} in`, width !== null && width >= RULES.rrhWidthMin);
    // the seat back's outer edge ahead of the RRH plane (side view, the nearer side)
    const xRrh = (p) => { const a = side2(AL), b = side2(BL); return a[0] + (p[1] - a[1]) / (b[1] - a[1]) * (b[0] - a[0]); };
    const gap = Math.min(...seat.back.map((p) => p[0] - xRrh(p)));
    row('rrh-seat', 'B.3.2.6', 'Seat ahead of the RRH', `${f1(gap)} in clear`, '> 0', gap > 0);
  }

  // LDB
  const ldb = byRole('LDB');
  if (!ldb.length || missing([AL, AR, BL, BR]).length) row('ldb', 'B.3.2.7', 'Lateral diagonal bracing', 'Not marked', '', null);
  else {
    const reach = (k, list) => Math.min(...list.map((p) => len(sub(xyz(k), p))));
    let far = 0, angle = 90;
    for (const m of ldb) {
      const ends = [m.i, m.j].sort((a, b) => xyz(a)[2] - xyz(b)[2]);
      far = Math.max(far, reach(ends[0], [AL, AR]), reach(ends[1], [BL, BR]));
      const d = sub(xyz(ends[1]), xyz(ends[0]));
      angle = Math.min(angle, angleBetween(d, sub(BL, AL)), angleBetween(d, sub(BR, AR)));
    }
    row('ldb-ends', 'B.3.2.7', 'LDB ends from points A and B', `${f1(far)} in`, `≤ ${RULES.ldbReach} in`, far <= RULES.ldbReach);
    row('ldb-angle', 'B.3.2.7', 'LDB angle to the RRH verticals', `${angle.toFixed(0)}°`, `≥ ${RULES.ldbAngleMin}°`, angle >= RULES.ldbAngleMin);
  }

  // RHO: height of B and C, C ahead of the seat
  const [CL, CR] = ['CL', 'CR'].map(pt);
  if (missing([BL, BR, CL, CR]).length) row('rho', 'B.3.2.8', 'Roll hoop overhead', 'Points B and C not marked', '', null);
  else {
    const low = Math.min(BL[2], BR[2], CL[2], CR[2]) - seat.bottomZ;
    row('rho-height', 'B.3.2.8', 'Points B and C above the seat bottom', `${f1(low)} in`, `≥ ${RULES.rhoHeight} in`, low >= RULES.rhoHeight);
    const ahead = Math.min(CL[0], CR[0]) - seat.ref[0];
    row('rho-ahead', 'B.3.2.8', 'Points C ahead of the seat\'s template point', `${f1(ahead)} in`, `≥ ${RULES.cAhead} in`, ahead >= RULES.cAhead);
  }

  // SIM height (between S and D: a nose's SIM, D to G, isn't held to it), and reach: LFS and SIM past the feet (the
  // feet behind the F–D plane), or in a nose design the feet behind the G–E plane and below the G–D plane
  const [DL, DR, FL, FR] = ['DL', 'DR', 'FL', 'FR'].map(pt);
  const ahead = (m) => [m.i, m.j].every((k) => { const p = xyz(k), d = p[1] >= 0 ? DL : DR; return d && p[0] >= d[0] - 1e-6; });
  const sim = byRole('SIM').filter((m) => !(nose && ahead(m)));
  if (sim.length) {
    const zs = sim.flatMap((m) => [xyz(m.i)[2], xyz(m.j)[2]]).map((z) => z - seat.bottomZ);
    const lo = Math.min(...zs), hi = Math.max(...zs);
    row('sim-height', 'B.3.2.10', 'SIM above the seat bottom', `${f1(lo)} to ${f1(hi)} in`, `${RULES.simLow} to ${RULES.simHigh} in`, lo >= RULES.simLow && hi <= RULES.simHigh);
  }
  if (nose) {
    const [GL, GR, EL, ER] = ['GL', 'GR', 'EL', 'ER'].map(pt);
    if (missing([DL, DR, GL, GR, EL, ER]).length) row('nose-feet', 'B.3.2.10', 'Feet inside the nose', 'Points D, G and E not marked', '', null);
    else {
      // side view, each side's line; a foot point's clearance less its half thickness
      const xAt = (a, b, z) => a[0] + (z - a[2]) / (b[2] - a[2]) * (b[0] - a[0]);
      const zAt = (a, b, x) => a[2] + (x - a[0]) / (b[0] - a[0]) * (b[2] - a[2]);
      const behind = Math.min(...[[GL, EL], [GR, ER]].flatMap(([g, e]) => seat.feet.map((f) => xAt(g, e, f.at[1]) - f.at[0] - f.r)));
      const below = Math.min(...[[GL, DL], [GR, DR]].flatMap(([g, d]) => seat.feet.map((f) => zAt(g, d, f.at[0]) - f.at[1] - f.r)));
      row('nose-behind', 'B.3.2.10', 'Feet behind the plane of points G and E', `${f1(behind)} in clear`, '> 0', behind > 0);
      row('nose-below', 'B.3.2.10', 'Feet below the plane of points G and D', `${f1(below)} in clear`, '> 0', below > 0);
    }
  } else if (missing([DL, DR, FL, FR]).length) row('feet', 'B.3.2.9', 'LFS and SIM reach past the feet', 'Points D and F not marked', '', null);
  else {
    const d = Math.min(DL[0], DR[0]) - seat.toeX, f = Math.min(FL[0], FR[0]) - seat.heelX;
    row('sim-reach', 'B.3.2.10', 'Points D ahead of the toes', `${f1(d)} in`, '> 0', d > 0);
    row('lfs-reach', 'B.3.2.9', 'Points F ahead of the heels', `${f1(f)} in`, '> 0', f > 0);
  }

  // the shoes against a straight edge across the front of the cage (its tubes' inner side, in side view): 1 in, or the
  // rules want more structure over the toes, which this can't see, so less is a warning. A nose's feet-behind row above
  // says whether they are through the edge, this one how far clear of it with the tube's own width. Both of the rules' drivers
  const front = (nose ? [['GL', 'EL'], ['GR', 'ER']] : [['DL', 'FL'], ['DR', 'FR']]).map((e) => e.map(pt)).filter((e) => !missing(e).length);
  if (front.length) {
    const od = (byRole(nose ? 'GLC' : 'FBM-low')[0] ?? { tube: { od: 0 } }).tube.od;
    const feet = CLEARANCE_DRIVERS.flatMap((size) => seatReference({ ...DRIVER_DEFAULTS, ...seat.position, size }).feet);
    const gap = Math.min(...front.flatMap(([[ax, , az], [bx, , bz]]) => feet.map(({ at: [x, z], r }) => ((az - bz) * (ax - x) - (ax - bx) * (az - z)) / Math.hypot(ax - bx, az - bz) - r - od / 2)));
    row('feet-edge', 'B.3.2.10', 'Shoes behind the front of the cage', `${f1(gap)} in${gap < RULES.footEdge ? ' (more structure needed over the toes)' : ''}`, `≥ ${RULES.footEdge} in`, gap >= RULES.footEdge ? true : gap > 0 ? null : false);
  }

  // fore-aft bracing (B.3.2.13): rear bracing (point R marked), front bracing (point P marked), or both
  const [RL, SL, PL, PR, QL, QR] = ['RL', 'SL', 'PL', 'PR', 'QL', 'QR'].map(pt);
  const frontFab = !!(PL || PR);
  // a side-view triangle's least angle
  const leastAngle = (pts) => {
    const P = pts.map(side2);
    return Math.min(...[0, 1, 2].map((k) => angleBetween(sub(P[(k + 1) % 3], P[k]), sub(P[(k + 2) % 3], P[k]))));
  };

  // FBM up from vertical: no limit with front bracing (B.3.2.12)
  const fbm = byRole('FBM-up');
  if (fbm.length) {
    const a = Math.max(...fbm.map((m) => { const v = sub(xyz(m.j), xyz(m.i)); return deg(Math.acos(Math.abs(v[2]) / len(v))); }));
    row('fbm-angle', 'B.3.2.12', 'Upper front bracing from vertical', `${a.toFixed(1)}°`, frontFab ? 'No limit with front bracing' : `≤ ${RULES.fbmAngleMax}°`, frontFab || a <= RULES.fbmAngleMax);
  }

  if (!RL && !frontFab) row('fab', 'B.3.2.13', 'Fore-aft bracing', 'Points R (rear bracing) or P (front bracing) not marked', '', null);

  // rear bracing: the triangle B, R, and S or A, side view
  if (RL && !BL) row('fab', 'B.3.2.13', 'Fore-aft bracing', 'Points B not marked', '', null);
  else if (RL) {
    const third = SL && byRole('FAB').some((m) => [m.i, m.j].includes(at.get('SL')) && [m.i, m.j].includes(at.get('RL'))) ? SL : AL;
    const least = leastAngle([BL, RL, third]);
    row('fab-angles', 'B.3.2.13', 'Rear bracing triangle angles (side view)', `${least.toFixed(0)}° least`, `≥ ${RULES.fabAngleMin}°`, least >= RULES.fabAngleMin);
    row('fab-rlc', 'B.3.2.13.2', 'Points R joined by a lateral cross member', byRole('RLC').length ? 'Yes' : 'No', 'Yes', byRole('RLC').length > 0);
  }

  // front bracing (B.3.2.13.1): each side, a FAB member from the upper front bracing, within 5 in of C, down to P on the
  // SIM; P held up by a member down to Q on the LFS. The triangle it makes with the FBM and the SIM (its end on the
  // FBM, P, D) is held to the triangulation angle
  if (frontFab) {
    if (missing([PL, PR, QL, QR, CL, CR, DL, DR]).length) row('fab-front', 'B.3.2.13.1', 'Front bracing', 'Points P, Q, C and D not marked on both sides', '', null);
    else {
      const nodesOf = (role) => new Set(byRole(role).flatMap((m) => [m.i, m.j]));
      const onFbm = nodesOf('FBM-up'), onSim = nodesOf('SIM'), onLfs = nodesOf('LFS');
      const joins = (m, a, b) => (m.i === a && m.j === b) || (m.i === b && m.j === a);
      let far = 0, least = 180, held = true;
      for (const s of ['L', 'R']) {
        const P = at.get(`P${s}`), Q = at.get(`Q${s}`), C = pt(`C${s}`), D = pt(`D${s}`);
        const ups = byRole('FAB').map((m) => (m.i === P ? m.j : m.j === P ? m.i : null)).filter((k) => k !== null && onFbm.has(k));
        if (!ups.length) { far = Infinity; least = 0; continue; }
        const U = ups.reduce((a, k) => (len(sub(xyz(k), C)) < len(sub(xyz(a), C)) ? k : a));
        far = Math.max(far, len(sub(xyz(U), C)));
        least = Math.min(least, leastAngle([xyz(U), xyz(P), D]));
        held = held && onSim.has(P) && onLfs.has(Q) && placed.members.some((m) => joins(m, P, Q));
      }
      row('fab-front-c', 'B.3.2.13.1', 'Front bracing joins the upper front bracing near C', Number.isFinite(far) ? `${f1(far)} in from C` : 'No FAB member from P to it', `≤ ${RULES.fabFrontReach} in`, far <= RULES.fabFrontReach);
      row('fab-front-angles', 'B.3.2.13', 'Front bracing triangle angles (side view)', `${least.toFixed(0)}° least`, `≥ ${RULES.fabAngleMin}°`, least >= RULES.fabAngleMin);
      row('fab-front-pq', 'B.3.2.13.1', 'Points P on the SIM, held up to Q on the LFS', held ? 'Yes' : 'No', 'Yes', held);
    }
  }

  // under seat tube
  row('ust', 'B.3.2.11', 'Under seat tube', byRole('UST').length ? 'Yes' : 'No', 'Yes', byRole('UST').length > 0);

  // driver clearances, for both ends of B.1.2's range
  const roof = [...byRole('RHO'), ...byRole('BLC'), ...byRole('CLC')];
  for (const size of CLEARANCE_DRIVERS) {
    const c = driverClearance(placed, seatedDriver({ ...(seat.position || DRIVER_DEFAULTS), size }), roof.length ? roof : null);
    const who = c.who, at = (v) => `${f1(v.value)} in (${v.part})`;
    if (!c.cage) {
      for (const id of ['helmet', 'body', 'roof', 'side']) row(`clear-${id}-${size}`, id === 'roof' || id === 'side' ? 'B.3.3.2' : 'B.3.3.1', `${CLEAR_LABEL[id]}, ${who}`, 'No primary or secondary members', '', null);
      continue;
    }
    row(`clear-helmet-${size}`, 'B.3.3.1', `${CLEAR_LABEL.helmet}, ${who}`, at(c.helmet), `≥ ${RULES.helmetClear} in`, c.helmet.value >= RULES.helmetClear);
    row(`clear-body-${size}`, 'B.3.3.1', `${CLEAR_LABEL.body}, ${who}`, at(c.body), `≥ ${RULES.bodyClear} in`, c.body.value >= RULES.bodyClear);
    if (c.roof) row(`clear-roof-${size}`, 'B.3.3.2', `${CLEAR_LABEL.roof}, ${who}`, `${f1(c.roof.value)} in`, `≥ ${RULES.helmetClear} in`, c.roof.value >= RULES.helmetClear);
    else row(`clear-roof-${size}`, 'B.3.3.2', `${CLEAR_LABEL.roof}, ${who}`, 'RHO, BLC and CLC not marked', '', null);
    row(`clear-side-${size}`, 'B.3.3.2', `${CLEAR_LABEL.side}, ${who}`, `${at(c.side)} clear`, '≥ 0 in', c.side.value >= 0);
  }
  return rows;
}

// ---- driver clearance (B.3.3) ----
// The rules measure from "a straight edge applied to any two points on the outside edge of the roll cage", so the cage
// is its convex hull: an edge laid against the cage from any side lies on the hull's surface. That surface also covers
// points no such edge reaches (across a face whose corners no tube joins), so a clearance can be understated, never
// overstated. The hull is of the tube centerlines of the members that count (every
// rules member, primary or secondary: not the front box, engine bay or suspension, B.3.3.1), grown by the smallest
// counted tube's outer radius; a bigger tube only reaches further out, so the clearances are never overstated.
//   lateral (B.3.3.1): the hull's sides, facets facing at least 30 deg sideways (|n_y| >= 0.5): the helmet 6 in from
//     them, the shoulders, torso, hips, thighs (and knees), arms, elbows and hands 3 in (not the neck, shins or feet,
//     which the rule doesn't name)
//   vertical (B.3.3.2): the helmet 6 in from the roof, the surface spanned by the RHO, BLC and CLC members' points
//   side view (B.3.3.2): every part of the body, shoes included, inside the cage's outline in side view (the 2D hull
//     of the counted members in x, z)
// The body is lib/driver seatedDriver's round segments: a point's clearance is its distance to the surface less the
// segment's radius there, measured along each segment's axis at CLEAR_STEPS points, then refined around the least.
const CLEARANCE_DRIVERS = ['p95m', 'p5f'];
const WHO = { p95m: '95th percentile man', p5f: '5th percentile woman' };
const CLEAR_LABEL = { helmet: 'Helmet to the cage sides', body: 'Body to the cage sides', roof: 'Helmet under the roof', side: 'Driver inside the cage, side view' };
const LATERAL_PARTS = new Set(['pelvis', 'spine', 'flank', 'thigh', 'upper arm', 'forearm']);
const PART_NAME = { pelvis: 'hips', spine: 'torso', flank: 'torso', neck: 'neck', helmet: 'helmet', thigh: 'thigh', shin: 'shin', foot: 'foot', 'upper arm': 'upper arm', forearm: 'forearm and hand' };
const CLEAR_STEPS = 24;

const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const lerp = (a, b, t) => a.map((v, k) => v + t * (b[k] - v));

// The convex hull's facets of a 3D point set: [{ tri: [a, b, c], n (unit, outward), d (n·x = d on it) }]. Every
// triangle of three hull points that has all points on its inner side, so a face with more than three points is
// covered by several (overlapping) triangles. Brute force: a frame has tens of points.
export function hullFacets(points) {
  const span = Math.max(1, ...points.map((p) => len(p))), eps = 1e-9 * span;
  const out = [];
  for (let i = 0; i < points.length; i++) for (let j = i + 1; j < points.length; j++) for (let k = j + 1; k < points.length; k++) {
    const a = points[i], b = points[j], c = points[k];
    let n = cross3(sub(b, a), sub(c, a));
    const m = len(n);
    if (m < 1e-9 * span * span) continue;
    n = n.map((v) => v / m);
    let above = false, below = false;
    for (const p of points) {
      const h = dot3(n, sub(p, a));
      if (h > eps) above = true; else if (h < -eps) below = true;
      if (above && below) break;
    }
    if (above && below) continue;
    if (above) n = n.map((v) => -v);
    // a flat set (all coplanar) has both sides open: keep both
    out.push({ tri: [a, b, c], n, d: dot3(n, a) });
    if (!above && !below) { const f = n.map((v) => -v); out.push({ tri: [a, b, c], n: f, d: dot3(f, a) }); }
  }
  return out;
}

// The nearest point to p on triangle [a, b, c] (Ericson, Real-Time Collision Detection, 5.1.5).
export function nearestOnTriangle(p, [a, b, c]) {
  const ab = sub(b, a), ac = sub(c, a), ap = sub(p, a);
  const d1 = dot3(ab, ap), d2 = dot3(ac, ap);
  if (d1 <= 0 && d2 <= 0) return a;
  const bp = sub(p, b), d3 = dot3(ab, bp), d4 = dot3(ac, bp);
  if (d3 >= 0 && d4 <= d3) return b;
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return lerp(a, b, d1 / (d1 - d3));
  const cp = sub(p, c), d5 = dot3(ab, cp), d6 = dot3(ac, cp);
  if (d6 >= 0 && d5 <= d6) return c;
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return lerp(a, c, d2 / (d2 - d6));
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) return lerp(b, c, (d4 - d3) / ((d4 - d3) + (d5 - d6)));
  const denom = 1 / (va + vb + vc), v = vb * denom, w = vc * denom;
  return a.map((x, k) => x + ab[k] * v + ac[k] * w);
}

// Signed clearance of point p inside a convex hull, to the facets in `faces` (all of the hull's facets in `hull`):
// the distance to the nearest of those facets when p is inside the hull, minus how far it is outside when not.
function insideDistance(p, faces, hull) {
  const out = Math.max(...hull.map((f) => dot3(f.n, p) - f.d));
  if (out > 1e-9) return -out;
  return Math.min(...faces.map((f) => len(sub(p, nearestOnTriangle(p, f.tri)))));
}

// The least of f(t) - r(t) along a segment, t in [0, 1]: sampled, then a golden-section search around the least sample.
function leastAlong(g, f) {
  const at = (t) => f(lerp(g.a, g.b, t)) - (g.ra + t * (g.rb - g.ra));
  if (len(sub(g.a, g.b)) < 1e-9) return at(0);
  let best = 0, bestV = Infinity;
  for (let k = 0; k <= CLEAR_STEPS; k++) { const v = at(k / CLEAR_STEPS); if (v < bestV) { bestV = v; best = k; } }
  let lo = Math.max(0, (best - 1) / CLEAR_STEPS), hi = Math.min(1, (best + 1) / CLEAR_STEPS);
  const r = (Math.sqrt(5) - 1) / 2;
  let x1 = hi - r * (hi - lo), x2 = lo + r * (hi - lo), f1v = at(x1), f2v = at(x2);
  for (let k = 0; k < 30; k++) {
    if (f1v < f2v) { hi = x2; x2 = x1; f2v = f1v; x1 = hi - r * (hi - lo); f1v = at(x1); }
    else { lo = x1; x1 = x2; f1v = f2v; x2 = lo + r * (hi - lo); f2v = at(x2); }
  }
  return Math.min(bestV, f1v, f2v);
}

// 2D convex hull (Andrew's monotone chain), counter-clockwise.
function hull2(points) {
  const P = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const turn = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [], upper = [];
  for (const p of P) { while (lower.length >= 2 && turn(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop(); lower.push(p); }
  for (const p of [...P].reverse()) { while (upper.length >= 2 && turn(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop(); upper.push(p); }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}
// Signed distance from p to the inside of a counter-clockwise convex polygon's edges (+ inside).
function insidePolygon(p, poly) {
  let least = Infinity;
  for (let k = 0; k < poly.length; k++) {
    const a = poly[k], b = poly[(k + 1) % poly.length], e = [b[0] - a[0], b[1] - a[1]], n = Math.hypot(...e);
    least = Math.min(least, (e[0] * (p[1] - a[1]) - e[1] * (p[0] - a[0])) / n);
  }
  return least;
}

// One driver's clearances to a placed frame: { who, cage, helmet, body, roof, side }, each { value (in), part }, roof
// null when the roof members (RHO, BLC, CLC) aren't marked; cage false when no member counts.
// The counted cage's hull, once per placed frame (both drivers use it).
const CAGES = new WeakMap();
function cageOf(placed) {
  if (CAGES.has(placed)) return CAGES.get(placed);
  const counted = placed.members.filter((m) => m.role && m.role !== 'frame');
  let cage = null;
  if (counted.length) {
    const pts = [...new Set(counted.flatMap((m) => [m.i, m.j]))].map((k) => placed.nodes[k].xyz), hull = hullFacets(pts);
    cage = { grow: Math.min(...counted.map((m) => m.tube.c)), hull, sides: hull.filter((f) => Math.abs(f.n[1]) >= 0.5), poly: hull2(pts.map(side2)) };
  }
  CAGES.set(placed, cage);
  return cage;
}

export function driverClearance(placed, driver, roofMembers) {
  const who = WHO[driver.size.key] || driver.size.label;
  const cage = cageOf(placed);
  if (!cage) return { who, cage: false };
  const { grow, hull, sides, poly } = cage;
  const lateral = (p) => insideDistance(p, sides, hull) + grow;
  const name = (g) => `${g.side ? (g.side === 'L' ? 'left ' : 'right ') : ''}${PART_NAME[g.name] || g.name}`;
  const least = (segs, f) => segs.reduce((best, g) => { const v = leastAlong(g, f); return v < best.value ? { value: v, part: name(g) } : best; }, { value: Infinity, part: '' });

  const helmet = driver.segments.filter((g) => g.part === 'helmet');
  const out = { who, cage: true };
  out.helmet = least(helmet, lateral);
  out.body = least(driver.segments.filter((g) => LATERAL_PARTS.has(g.name)), lateral);

  // the roof: the surface spanned by the RHO, BLC and CLC members' points (their hull's facets), the helmet under it
  out.roof = null;
  if (roofMembers) {
    const rp = [...new Set(roofMembers.flatMap((m) => [m.i, m.j]))].map((k) => placed.nodes[k].xyz);
    const facets = hullFacets(rp);
    if (facets.length) {
      // up: the roof's mean facing, so a helmet through it counts as negative
      const up = facets.filter((f) => f.n[2] > 0).reduce((s, f) => s.map((v, k) => v + f.n[k]), [0, 0, 0]);
      const u = up.map((v) => v / (len(up) || 1)), top = Math.min(...rp.map((p) => dot3(u, p)));
      const roofAt = (p) => {
        const d = Math.min(...facets.map((f) => len(sub(p, nearestOnTriangle(p, f.tri)))));
        return dot3(u, p) > top ? -d : d;
      };
      const v = least(helmet, roofAt);
      out.roof = { value: v.value + grow, part: v.part };
    }
  }

  // side view: every segment's silhouette inside the cage's side outline
  const side = least(driver.segments, (p) => insidePolygon(side2(p), poly));
  out.side = { value: side.value + grow, part: side.part };
  return out;
}

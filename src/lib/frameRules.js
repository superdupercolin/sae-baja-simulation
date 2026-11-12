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
// Not checked: the driver clearances of B.3.3 (helmet 6 in, body 3 in: the drawn driver is illustrative), the gusset at
// C when the RHO and FBM are separate tubes, welding, butt joints and bolted joints, and the materials' paperwork.
import { ROLE_INFO } from './frame.js';

export const RULEBOOK = { title: 'Baja SAE Rules 2026', revision: 'Revision A, 2025-09-09', url: 'https://www.bajasae.net/cdsweb/gen/DownloadDocument.aspx?DocumentID=cd82c643-bb41-4c95-8cca-cbb19d8f2d95' };
export const RULES = {
  straightMax: 40,       // B.3.2.1: straight members between named points, in
  bentMax: 33,           // B.3.2.1: bent members between named points, in
  bendMax: 30,           // B.3.2.1: an individual bend not at a named point, deg
  lcMin: 8,              // B.3.2.5: lateral cross members (8.01 in in the rules' metric), in
  rrhLeanMax: 20,        // B.3.2.6: RRH from vertical, side view, deg
  rrhWidthMin: 29,       // B.3.2.6: RRH width, in …
  rrhWidthAt: 27,        // … at this height above the seat bottom, in
  ldbReach: 5,           // B.3.2.7: LDB ends within this of points A and B, in
  ldbAngleMin: 20,       // B.3.2.7: LDB to the RRH verticals, deg
  rhoHeight: 41,         // B.3.2.8: points B and C above the seat bottom, in
  cAhead: 12,            // B.3.2.8: points C ahead of the seat's template point, in
  simLow: 8, simHigh: 14, // B.3.2.10: SIM above the seat bottom, in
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

// Every check on a placed frame (lib/frame placeFrame) with the seat as drawn (lib/driver seatReference). Returns rows
// [{ id, rule, label, value, limit, state }], state 'good' | 'warn' (can't be checked: a point or member isn't marked)
// | 'crit'.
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

  // member lengths between named points (support tubes split a member where they join it)
  const named = new Set(at.values());
  const supportEnds = new Set(byRole('support').flatMap((m) => [m.i, m.j]));
  const chains = [];
  for (const role of ['RRH', 'RHO', 'FBM-up', 'FBM-low', 'LFS', 'SIM', 'FAB']) {
    const ms = byRole(role), deg2 = new Map();
    ms.forEach((m) => { deg2.set(m.i, (deg2.get(m.i) || 0) + 1); deg2.set(m.j, (deg2.get(m.j) || 0) + 1); });
    const stop = (k) => named.has(k) || supportEnds.has(k) || deg2.get(k) !== 2;
    const used = new Set();
    for (const m0 of ms) {
      if (used.has(m0)) continue;
      // walk both ways from this member to the stops
      const chain = [m0]; used.add(m0);
      const grow = (end, front) => {
        let k = end;
        while (!stop(k)) {
          const next = ms.find((m) => !used.has(m) && (m.i === k || m.j === k));
          if (!next) break;
          used.add(next); front ? chain.unshift(next) : chain.push(next);
          k = next.i === k ? next.j : next.i;
        }
      };
      grow(m0.i, true); grow(m0.j, false);
      // the extra FAB connection (R to whichever of A or S is not in the triangle) is exempt (B.3.2.13.2)
      if (role === 'FAB' && chain.length === 1 && fabExtra(m0)) continue;
      const total = chain.reduce((a, m) => a + m.length, 0);
      let bend = 0;
      for (let k = 1; k < chain.length; k++) {
        const a = chain[k - 1], b = chain[k], shared = [a.i, a.j].find((n) => n === b.i || n === b.j);
        const u = sub(xyz(shared), xyz(a.i === shared ? a.j : a.i)), v = sub(xyz(b.i === shared ? b.j : b.i), xyz(shared));
        bend = Math.max(bend, angleBetween(u, v));
      }
      const bent = bend > 1, max = bent ? RULES.bentMax : RULES.straightMax;
      chains.push({ role, total, bend, max, ok: total <= max && bend <= RULES.bendMax });
    }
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
  if (worst) row('member-length', 'B.3.2.1', 'Longest member between named points', `${f1(worst.total)} in (${worst.role}${worst.bend > 1 ? `, ${worst.bend.toFixed(0)}° bend` : ''})`, `≤ ${worst.max} in${worst.bend > 1 ? `, bends ≤ ${RULES.bendMax}°` : ''}`, worst.ok);

  // lateral cross members
  const lcs = placed.members.filter((m) => ['ALC', 'BLC', 'CLC', 'DLC', 'ELC', 'FLC', 'GLC', 'RLC'].includes(m.role));
  if (lcs.length) { const short = lcs.reduce((a, m) => (m.length < a.length ? m : a)); row('lc-length', 'B.3.2.5', 'Shortest lateral cross member', `${f1(short.length)} in (${short.role})`, `≥ ${RULES.lcMin} in`, short.length >= RULES.lcMin); }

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
  return rows;
}

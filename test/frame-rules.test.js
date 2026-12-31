// The Baja SAE roll cage rules (src/lib/frameRules.js) on the default frame, each rule broken on purpose, the
// primary tube equivalence against a hand calculation, and the seat's template point (lib/driver seatReference) by an
// independent construction.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import Frame from '../src/engine/frame.js';
import { DEFAULTS, VEH_DEF } from '../src/lib/constants.js';
import { seatedDriver, seatReference } from '../src/lib/driver.js';
import { FRAME_DEF, placeFrame, readFrame } from '../src/lib/frame.js';
import { RULES, driverClearance, frameRules, primaryStrength, ruleSeat } from '../src/lib/frameRules.js';

const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} is not within ${tol} of ${b}`);
const seat = ruleSeat({});
const check = (frame, geo = DEFAULTS, at = seat) => {
  const placed = placeFrame(readFrame(frame), geo, VEH_DEF.wb);
  assert.ok(!placed.error, placed.error);
  return frameRules(placed, at);
};
const rowOf = (rows, id) => { const r = rows.find((x) => x.id === id); assert.ok(r, `no row ${id}`); return r; };
// the default frame and suspension with fn(frame, designs) applied; node(f, id) is a free node to move. Points D and F
// are the front shock tops and lower rear pivots: they move with the design (front x is ahead of the rear axle by the
// wheelbase; the right side mirrors the left)
const broken = (fn) => { const f = structuredClone(FRAME_DEF), g = structuredClone(DEFAULTS); fn(f, g); return [f, g]; };
const node = (f, id) => { const n = f.nodes.find((x) => x.id === id); assert.ok(n, `no node ${id}`); return n; };
const both = (f, id, fn) => ['L', 'R'].forEach((s) => fn(node(f, id.replace(/L$/, s)), s === 'L' ? 1 : -1));

const IDS = ['material-kb', 'material-sb', 'material-sy', 'material-wall', 'material-secondary', 'primary-members', 'required', 'member-length', 'lc-length',
  'rrh-plane', 'rho-plane', 'feet-edge', 'rrh-lean', 'rrh-width', 'rrh-seat', 'ldb-ends', 'ldb-angle', 'rho-height', 'rho-ahead', 'sim-height', 'sim-reach', 'lfs-reach', 'fbm-angle', 'fab-angles', 'fab-rlc', 'fab-front-c', 'fab-front-angles', 'fab-front-pq', 'ust',
  ...['p95m', 'p5f'].flatMap((size) => ['helmet', 'body', 'roof', 'side'].map((c) => `clear-${c}-${size}`))];

const ends = (f, a, b) => { const m = f.members.find((x) => (x.i === a && x.j === b) || (x.i === b && x.j === a)); assert.ok(m, `no tube ${a}-${b}`); return m; };
// the default frame, braced both ways, with its front bracing taken as plain support tubes (C to the SIM's middle, the
// LFS's middle to S): P and Q aren't points then
const rearBraced = (fn = () => {}) => {
  const f = structuredClone(FRAME_DEF);
  for (const s of ['L', 'R']) {
    delete node(f, `simMid${s}`).point;
    delete node(f, `lfsMid${s}`).point;
    ends(f, `simMid${s}`, `C${s}`).role = 'support';
    Object.assign(ends(f, `lfsMid${s}`, `simMid${s}`), { i: `lfsMid${s}`, j: `S${s}`, role: 'support' });
  }
  fn(f);
  return f;
};

test('the default frame passes every roll cage rule checked', () => {
  const rows = check(FRAME_DEF);
  assert.deepEqual(rows.map((r) => r.id).sort(), [...IDS].sort());
  for (const r of rows) assert.equal(r.state, 'good', `${r.id} (${r.rule}): ${r.value} against ${r.limit}`);
});

test('primary tube equivalence (B.3.2.16) against a hand calculation in SI', () => {
  const IN = 0.0254;
  const hand = (od, wall, syPa) => {
    const D = od * IN, d = (od - 2 * wall) * IN, I = Math.PI / 64 * (D ** 4 - d ** 4);
    return { kb: 205e9 * I, sb: syPa * I / (D / 2) };
  };
  // the rules' baseline: 1.0 x 0.120 in 1018 at 365 MPa
  const base = primaryStrength(Frame.tube(1.0, 0.120), 365e6 / 6894.757), want = hand(1.0, 0.120, 365e6);
  near(base.kb, want.kb, 1e-9 * want.kb, 'Kb, 1.0 x 0.120');
  near(base.sb, want.sb, 1e-9 * want.sb, 'Sb, 1.0 x 0.120');
  near(base.kb, 2791, 1, 'Kb, 1.0 x 0.120 (about 2791 N m^2)');
  // 1.25 x 0.065 4130, normalized
  const chromoly = primaryStrength(Frame.tube(1.25, 0.065), 63100), w2 = hand(1.25, 0.065, 63100 * 6894.757);
  near(chromoly.kb, w2.kb, 1e-9 * w2.kb, 'Kb, 1.25 x 0.065');
  near(chromoly.sb, w2.sb, 1e-9 * w2.sb, 'Sb, 1.25 x 0.065');
  assert.ok(chromoly.kb >= RULES.kbMin && chromoly.sb >= RULES.sbMin, `1.25 x 0.065 4130: Kb ${chromoly.kb}, Sb ${chromoly.sb}`);
});

test('the seat\'s template point: where a 4 in circle in the seat\'s corner touches the seat bottom', () => {
  for (const settings of [{}, { recline: 30, seatX: 24, seatZ: 14 }]) {
    const r = seatReference(settings);
    // the seat's outline as drawn: [0] top of the back, [1] the corner, [2] the front of the bottom
    const pts = seatedDriver(settings).shapes.find((s) => s.part === 'seat').points.map((p) => [p[0], p[2]]);
    const [top, corner, front] = pts;
    const unit = (v) => { const n = Math.hypot(...v); return v.map((x) => x / n); };
    const u1 = unit([front[0] - corner[0], front[1] - corner[1]]), u2 = unit([top[0] - corner[0], top[1] - corner[1]]);
    // the circle's centre is on the bisector, 4 in from each line
    const half = Math.acos(u1[0] * u2[0] + u1[1] * u2[1]) / 2, b = unit([u1[0] + u2[0], u1[1] + u2[1]]);
    const c = [corner[0] + b[0] * 4 / Math.sin(half), corner[1] + b[1] * 4 / Math.sin(half)];
    const dist = (u) => Math.abs((c[0] - corner[0]) * u[1] - (c[1] - corner[1]) * u[0]);
    near(dist(u1), 4, 1e-9, 'centre to the seat bottom');
    near(dist(u2), 4, 1e-9, 'centre to the seat back');
    const along = (c[0] - corner[0]) * u1[0] + (c[1] - corner[1]) * u1[1];
    const foot = [corner[0] + u1[0] * along, corner[1] + u1[1] * along];
    near(r.ref[0], foot[0], 1e-9, 'template point x');
    near(r.ref[1], foot[1], 1e-9, 'template point z');
    near(r.bottomZ, foot[1], 1e-9, 'seat bottom height');
  }
});

// [rule id, what breaks it]
const BREAKS = [
  ['rho-height', 'points B and C lowered', (f) => ['BL', 'CL'].forEach((id) => both(f, id, (n) => { n.z = 50; }))],
  ['rrh-width', 'the RRH narrowed', (f) => ['AL', 'SL', 'beltL', 'BL'].forEach((id) => both(f, id, (n, s) => { n.y = 13 * s; }))],
  ['rrh-lean', 'points B moved back', (f) => both(f, 'BL', (n) => { n.x = -12; })],
  ['rrh-plane', 'the hoop bent back at S, its belt bar behind the line from A to B', (f) => both(f, 'beltL', (n) => { n.x -= 0.5; })],
  ['rrh-plane', 'points B forward of the plane through A and S', (f) => both(f, 'BL', (n) => { n.x += 0.6; })],
  ['rho-plane', 'one point C higher than the other', (f) => { node(f, 'CR').z += 0.6; }],
  ['feet-edge', 'points D moved behind the toes', (f) => both(f, 'DL', (n) => { n.x = 54; })],
  ['rrh-seat', 'points A moved ahead of the seat back', (f) => both(f, 'AL', (n) => { n.x = 18; })],
  ['rho-ahead', 'points C moved back toward the seat', (f) => both(f, 'CL', (n) => { n.x = 28; })],
  ['sim-height', 'the SIM raised past 14 in', (f) => ['SL', 'simMidL'].forEach((id) => both(f, id, (n) => { n.z = 27; }))],
  ['sim-reach', 'points D moved behind the toes', (f) => both(f, 'DL', (n) => { n.x = 54; })],
  ['lfs-reach', 'the front lower rear pivots (points F) moved behind the heels', (f, g) => { g.front.pts.lcaR[0] = 48 - VEH_DEF.wb; }],
  ['primary-members', 'an RRH member in secondary tube', (f) => { f.members.find((m) => m.role === 'RRH').type = 'secondary'; }],
  ['material-secondary', 'a thinner secondary wall', (f) => { f.types.secondary.wall = 0.028; }],
  ['material-sy', 'a primary yield under 365 MPa', (f) => { f.types.primary.yield = 50000; }],
  ['material-kb', 'a smaller primary tube', (f) => { f.types.primary.od = 1.0; }],
  ['material-sb', 'a smaller primary tube', (f) => { f.types.primary.od = 1.0; }],
  ['material-wall', 'a primary wall under 0.062 in', (f) => { f.types.primary.wall = 0.058; }],
  ['lc-length', 'an FLC under 8 in (the front lower rear pivots near the centreline)', (f, g) => { g.front.pts.lcaR[1] = 3; }],
  ['ust', 'no under seat tube', (f) => { f.members = f.members.filter((m) => m.role !== 'UST'); }],
  ['member-length', 'no front bracing, so the LFS and SIM run over 40 in', (f) => { for (const n of f.nodes) if (/^[PQ]/.test(n.point || '')) delete n.point; }],
  ['ldb-ends', 'the LDB ending at the shoulder belt bar, not B', (f) => { const m = f.members.find((x) => x.role === 'LDB'); m.j = m.j === 'BR' ? 'beltR' : m.j; m.i = m.i === 'BR' ? 'beltR' : m.i; }],
  ['fab-angles', 'point R moved onto the RRH line', (f) => both(f, 'RL', (n) => { n.x = 3.4; n.z = 40; })],
  ['fab-rlc', 'no RLC', (f) => { f.members = f.members.filter((m) => m.role !== 'RLC'); }],
  ['clear-roof-p95m', 'points B and C lowered 3 in, the roof too near the tall driver\'s helmet', (f) => ['BL', 'CL'].forEach((id) => both(f, id, (n) => { n.z -= 3; }))],
  ['clear-body-p95m', 'the RRH and RHO narrowed onto the tall driver\'s shoulders', (f) => ['SL', 'beltL', 'BL', 'CL'].forEach((id) => both(f, id, (n, s) => { n.y = 11 * s; }))],
  ['clear-helmet-p95m', 'points B and C pulled in beside the helmet', (f) => ['beltL', 'BL', 'CL'].forEach((id) => both(f, id, (n, s) => { n.y = 7 * s; }))],
  ['clear-roof-p5f', 'points B and C lowered 8 in, onto the small driver\'s helmet too', (f) => ['BL', 'CL'].forEach((id) => both(f, id, (n) => { n.z -= 8; }))],
];

for (const [id, what, fn] of BREAKS) {
  test(`${id} fails with ${what}`, () => {
    const r = rowOf(check(...broken(fn)), id);
    assert.equal(r.state, 'crit', `${id}: ${r.value} against ${r.limit}`);
  });
}

test('a shoe under 1 in behind the front of the cage is a warning: more structure over the toes would settle it (B.3.2.10)', () => {
  const placed = placeFrame(readFrame(FRAME_DEF), DEFAULTS, VEH_DEF.wb), at = (seatX) => rowOf(frameRules(placed, ruleSeat({ seatX })), 'feet-edge');
  assert.equal(at(20).state, 'good');
  assert.equal(at(20.5).state, 'warn');
  assert.match(at(20.5).value, /^0\.\d in \(more structure needed over the toes\)$/);
  assert.equal(at(22).state, 'crit');
  // the drivers shown don't change it: both of the rules' are tried
  assert.equal(rowOf(frameRules(placed, ruleSeat({ seatX: 20.5, size: 'p5f' })), 'feet-edge').state, 'warn');
});

test('the shoe check follows the seat whether it comes from ruleSeat or a bare seatReference (B.3.2.10)', () => {
  const placed = placeFrame(readFrame(FRAME_DEF), DEFAULTS, VEH_DEF.wb);
  for (const settings of [{}, { seatX: 20.5 }, { seatX: 22 }]) {
    const [a, b] = [ruleSeat(settings), seatReference(settings)].map((at) => rowOf(frameRules(placed, at), 'feet-edge'));
    assert.deepEqual(b, a, `seatX ${settings.seatX ?? 'default'}`);
  }
  assert.equal(rowOf(frameRules(placed, seatReference({ seatX: 22 })), 'feet-edge').state, 'crit');
});

test('the plane rows warn, not pass, when the members to measure are not marked', () => {
  const rows = check(...broken((f) => { f.members.forEach((m) => { delete m.role; }); }));
  for (const id of ['rrh-plane', 'rho-plane']) assert.equal(rowOf(rows, id).state, 'warn', id);
});

test('the RRH\'s plane allows for typed numbers: an eighth of an inch reads as flat', () => {
  const moved = (d) => rowOf(check(...broken((f) => both(f, 'beltL', (n) => { n.x += d; }))), 'rrh-plane').state;
  assert.equal(moved(0.1), 'good');
  assert.equal(moved(0.2), 'crit');
});

test('a missing required member is reported, not failed: it can\'t be checked', () => {
  const r = rowOf(check(...broken((f) => { f.members = f.members.filter((m) => m.role !== 'LDB'); })), 'required');
  assert.equal(r.state, 'warn');
  assert.match(r.value, /LDB/);
});

test('a frame with no named points or roles gives warnings, not errors', () => {
  const rows = check(...broken((f) => {
    f.nodes.forEach((n) => { delete n.point; });
    f.members.forEach((m) => { delete m.role; });
  }));
  const warn = rows.filter((r) => r.state === 'warn').map((r) => r.id);
  for (const id of ['required', 'rrh', 'ldb', 'rho', 'feet', 'fab']) assert.ok(warn.includes(id), `${id} should warn: ${warn.join(', ')}`);
  assert.ok(rows.every((r) => ['good', 'warn', 'crit'].includes(r.state)));
});

// A box cage, x 0 to 40, y -15 to 15, z 0 to 50, its edges 1 in tubes, and a driver of two segments: every clearance
// can be worked by hand.
test('driver clearance against hand-worked distances in a box cage', () => {
  const corners = [];
  for (const x of [0, 40]) for (const y of [-15, 15]) for (const z of [0, 50]) corners.push([x, y, z]);
  const nodes = corners.map((xyz) => ({ xyz }));
  const tube = Frame.tube(1, 0.065), members = [];
  for (let i = 0; i < 8; i++) for (let j = i + 1; j < 8; j++) {
    const d = corners[i].map((v, k) => v !== corners[j][k]).filter(Boolean).length;
    if (d === 1) members.push({ i, j, role: corners[i][2] === 50 && corners[j][2] === 50 ? 'RHO' : 'RRH', tube });
  }
  const placed = { nodes, members };
  const roof = members.filter((m) => m.role === 'RHO');
  const driver = (helmetZ) => ({ size: { key: 'p95m' }, segments: [
    { part: 'helmet', name: 'helmet', side: null, a: [20, 0, helmetZ], b: [20, 0, helmetZ], ra: 5, rb: 5 },
    // tapered: 15 - (5 + 5t) - (2 - t) = 8 - 4t to the left side, least at t = 1
    { part: 'body', name: 'spine', side: null, a: [10, 5, 10], b: [30, 10, 10], ra: 2, rb: 1 },
  ] });
  const c = driverClearance(placed, driver(40), roof);
  near(c.helmet.value, 15 - 5 + 0.5, 1e-9, 'helmet to the sides, plus the tube radius');
  near(c.body.value, 8 - 4 + 0.5, 1e-6, 'tapered body segment to the left side');
  near(c.roof.value, 50 - 40 - 5 + 0.5, 1e-9, 'helmet under the roof');
  near(c.side.value, Math.min(10 - 2, 50 - 45, 10 - 1) + 0.5, 1e-6, 'side view: the least of the body over the floor and the helmet under the top');
  // a helmet through the roof is negative, by how far it is through
  const high = driverClearance(placed, driver(48), roof);
  near(high.roof.value, -(48 + 5 - 50) + 0.5, 1e-9, 'helmet through the roof');
  near(high.side.value, -(48 + 5 - 50) + 0.5, 1e-9, 'helmet over the cage in side view');
});

test('both drivers of the rules\' range fit the default frame in the default seat, and the clearances follow the seat', () => {
  const rows = check(FRAME_DEF);
  for (const size of ['p95m', 'p5f']) for (const c of ['helmet', 'body', 'roof', 'side']) assert.equal(rowOf(rows, `clear-${c}-${size}`).state, 'good');
  // the seat 6 in higher puts the tall driver's helmet into the roof
  const placed = placeFrame(readFrame(FRAME_DEF), DEFAULTS, VEH_DEF.wb);
  const raised = frameRules(placed, ruleSeat({ seatZ: 22 }));
  assert.equal(rowOf(raised, 'clear-roof-p95m').state, 'crit');
  assert.ok(parseFloat(rowOf(raised, 'clear-roof-p95m').value) < parseFloat(rowOf(rows, 'clear-roof-p95m').value) - 5);
  // the seat 3 in forward puts the tall driver's shoes through the front of the cage in side view
  assert.equal(rowOf(frameRules(placed, ruleSeat({ seatX: 23 })), 'clear-side-p95m').state, 'crit');
});

// ---- additional support tubes (B.3.2.4) ----
const lengthRow = (f) => rowOf(check(f), 'member-length');

test('rear braced only, the default frame passes with its SIM and LFS each supported from the middle to a named point', () => {
  const rows = check(rearBraced());
  assert.deepEqual(rows.map((r) => r.id).sort(), IDS.filter((id) => !id.startsWith('fab-front')).sort());
  for (const r of rows) assert.equal(r.state, 'good', `${r.id} (${r.rule}): ${r.value} against ${r.limit}`);
});

test('a support tube that ends at no named point doesn\'t count, whatever it joins there', () => {
  // the LFS's to the SIM's middle, itself supported to C
  const r = lengthRow(rearBraced((f) => ['L', 'R'].forEach((s) => { ends(f, `lfsMid${s}`, `S${s}`).j = `simMid${s}`; })));
  assert.equal(r.state, 'crit');
  assert.match(r.value, /^45\.3 in \(LFS, its support ends at no named point\)/);
});

test('one side\'s support tube missing fails', () => {
  const r = lengthRow(rearBraced((f) => { f.members = f.members.filter((m) => m !== ends(f, 'lfsMidR', 'SR')); }));
  assert.equal(r.state, 'crit');
  assert.match(r.value, /LFS, no support tube/);
});

test('a support tube ends within 2 in of its named point (B.3.2.1)', () => {
  const near = (d) => rearBraced((f) => ['L', 'R'].forEach((s) => {
    const S = node(f, `S${s}`);
    f.nodes.push({ id: `end${s}`, x: S.x, y: S.y, z: S.z + d });
    ends(f, `lfsMid${s}`, `S${s}`).j = `end${s}`;
  }));
  assert.equal(lengthRow(near(1.9)).state, 'good');
  assert.equal(lengthRow(near(2.1)).state, 'crit');
});

test('a straight member\'s support joins it within 5 in of the middle (B.3.2.4.1)', () => {
  // the joint moved along the LFS, which stays straight
  const moved = (d) => rearBraced((f) => ['L', 'R'].forEach((s) => {
    const n = node(f, `lfsMid${s}`), a = node(f, `A${s}`), L = Math.hypot(n.x - a.x, n.y - a.y, n.z - a.z);
    for (const k of ['x', 'y', 'z']) n[k] += d * (n[k] - a[k]) / L;
  }));
  assert.equal(lengthRow(moved(4.5)).state, 'good');
  const r = lengthRow(moved(6));
  assert.equal(r.state, 'crit');
  assert.match(r.value, /LFS, its support is \d\.\d in from the middle/);
});

test('a bent member\'s support joins it at the bend (B.3.2.4)', () => {
  // the SIM, bent 15 deg at its middle; its support moved to a joint 4 in ahead of the bend
  const r = lengthRow(rearBraced((f) => ['L', 'R'].forEach((s) => {
    const a = node(f, `simMid${s}`), d = node(f, `D${s}`), L = Math.hypot(d.x - a.x, d.y - a.y, d.z - a.z), sim = ends(f, `simMid${s}`, `D${s}`);
    f.nodes.push({ id: `off${s}`, x: a.x + 4 / L * (d.x - a.x), y: a.y + 4 / L * (d.y - a.y), z: a.z + 4 / L * (d.z - a.z) });
    f.members.push({ ...sim, id: `${sim.id}b`, i: `off${s}`, j: `D${s}` });
    Object.assign(sim, { i: `simMid${s}`, j: `off${s}` });
    ends(f, `simMid${s}`, `C${s}`).i = `off${s}`;
  })));
  assert.equal(r.state, 'crit');
  assert.match(r.value, /SIM, 15° bend, its support isn't at the bend/);
});

test('a support tube drawn in two pieces counts while it runs straight on', () => {
  const split = (off) => rearBraced((f) => ['L', 'R'].forEach((s) => {
    const a = node(f, `lfsMid${s}`), b = node(f, `S${s}`), m = ends(f, `lfsMid${s}`, `S${s}`);
    f.nodes.push({ id: `half${s}`, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 + off });
    f.members.push({ ...m, id: `${m.id}b`, i: `half${s}`, j: `S${s}` });
    Object.assign(m, { i: `lfsMid${s}`, j: `half${s}` });
  }));
  assert.equal(lengthRow(split(0)).state, 'good');
  assert.equal(lengthRow(split(4)).state, 'crit');
});

test('a support tube in pieces is judged where it ends, not at a joint near a named point', () => {
  // past S: a joint 1.9 in under it, and a second piece straight on into space
  const past = (fork) => rearBraced((f) => ['L', 'R'].forEach((s) => {
    const a = node(f, `lfsMid${s}`), S = node(f, `S${s}`), m = ends(f, `lfsMid${s}`, `S${s}`), j = { x: S.x, y: S.y, z: S.z - 1.9 };
    f.nodes.push({ id: `near${s}`, ...j }, { id: `far${s}`, x: j.x + (j.x - a.x) / 4, y: j.y + (j.y - a.y) / 4, z: j.z + (j.z - a.z) / 4 });
    m.i = `lfsMid${s}`; m.j = `near${s}`;
    // a fork: a second straight run, to S itself, listed after or before the one into space
    const on = { ...m, id: `on${s}`, i: `near${s}`, j: `far${s}` };
    const back = { ...m, id: `back${s}`, i: `far${s}`, j: `S${s}` };
    f.members.push(...(fork ? [on, back] : [on]));
  }));
  assert.equal(lengthRow(past(false)).state, 'crit');
  assert.equal(lengthRow(past(true)).state, 'crit', 'a run that turns back to S isn\'t straight');
});

test('where a support tube forks, the order its pieces are listed in doesn\'t matter', () => {
  const fork = (first) => rearBraced((f) => ['L', 'R'].forEach((s) => {
    const a = node(f, `lfsMid${s}`), S = node(f, `S${s}`), m = ends(f, `lfsMid${s}`, `S${s}`), half = ['x', 'y', 'z'].map((k) => (a[k] + S[k]) / 2);
    f.nodes.push({ id: `half${s}`, x: half[0], y: half[1], z: half[2] });
    f.nodes.push({ id: `stub${s}`, x: half[0] + (S.x - a.x) / 4, y: half[1] + (S.y - a.y) / 4, z: half[2] + (S.z - a.z) / 4 + 0.3 });
    Object.assign(m, { i: `lfsMid${s}`, j: `half${s}` });
    const good = { ...m, id: `good${s}`, i: `half${s}`, j: `S${s}` }, stub = { ...m, id: `stub${s}`, i: `half${s}`, j: `stub${s}` };
    f.members.push(...(first ? [stub, good] : [good, stub]));
  }));
  assert.equal(lengthRow(fork(true)).state, 'good');
  assert.equal(lengthRow(fork(false)).state, 'good');
});

test('a joint of up to 5 deg is a butt joint in a straight member, past it a bend (B.3.2.1)', () => {
  // an RHO about 39 in long, over the bent limit and under the straight one, turned at its middle
  const turned = (deg, L = 39) => {
    const f = structuredClone(FRAME_DEF);
    for (const s of ['L', 'R']) {
      const b = node(f, `B${s}`), c = node(f, `C${s}`), m = ends(f, `B${s}`, `C${s}`), h = deg / 2 * Math.PI / 180;
      Object.assign(c, { x: b.x + L, y: b.y, z: b.z });
      f.nodes.push({ id: `rho${s}`, x: b.x + L / 2, y: b.y, z: b.z + L / 2 * Math.tan(h) });
      f.members.push({ ...m, id: `${m.id}b`, i: `rho${s}`, j: `C${s}` });
      Object.assign(m, { i: `B${s}`, j: `rho${s}` });
    }
    return lengthRow(f);
  };
  assert.equal(turned(4).state, 'good');
  // exactly 5 deg, at lengths whose rounding falls on either side of it
  for (const L of [38.5, 38.6, 38.7, 38.8, 38.9, 39]) assert.equal(turned(5, L).state, 'good', `5 deg, ${L} in`);
  const r = turned(6);
  assert.equal(r.state, 'crit');
  assert.match(r.value, /^39\.\d in \(RHO, 6° bend, no support tube\)/);
});

test('no support lets a primary member\'s bend past 30 deg, and one to the member\'s own end is none', () => {
  // the LFS bent out at its middle, supported there to S
  const wide = (y) => rearBraced((f) => both(f, 'lfsMidL', (n, s) => { n.y = y * s; }));
  assert.equal(lengthRow(wide(14)).state, 'good');
  const r = lengthRow(wide(20));
  assert.equal(r.state, 'crit');
  assert.match(r.value, /LFS, \d+° bend, bent too far/);
  const own = lengthRow(rearBraced((f) => ['L', 'R'].forEach((s) => { ends(f, `lfsMid${s}`, `S${s}`).j = `A${s}`; })));
  assert.equal(own.state, 'crit');
  assert.match(own.value, /LFS, its support ends at no named point/);
});

test('a secondary member past both its length and the bend limit needs supports to two named points (B.3.2.4.2)', () => {
  // the SIM bent out 40 deg or so at its middle, both its supports from the bend
  const wide = (second) => rearBraced((f) => ['L', 'R'].forEach((s) => {
    const n = node(f, `simMid${s}`);
    n.y = (s === 'L' ? 1 : -1) * 22;
    if (second) f.members.push({ id: `two${s}`, i: `simMid${s}`, j: `${second}${s}`, type: 'secondary', group: 'SIM support', role: 'support' });
  }));
  const one = lengthRow(wide(null));
  assert.equal(one.state, 'crit');
  assert.match(one.value, /SIM, 39° bend, needs supports to two named points/);
  assert.equal(lengthRow(wide('A')).state, 'good');
  assert.equal(lengthRow(wide('C')).state, 'crit', 'two supports to the same point');
});

// The default frame as a 'nose' design (B.3.2.9, B.3.2.10, Figure B-10): its box's top corners are points G (the SIM
// carried on to them) and its lower front pivots points E (the LFS carried on to them), each pair joined by a primary
// cross member, GLC and ELC.
const noseFrame = (fn = () => {}) => {
  const f = structuredClone(FRAME_DEF);
  for (const s of ['L', 'R']) {
    node(f, `boxTop${s}`).point = `G${s}`;
    node(f, `front-lcaF-${s}`).point = `E${s}`;
    Object.assign(ends(f, `D${s}`, `boxShk${s}`), { role: 'SIM', type: 'secondary' });
    Object.assign(ends(f, `boxShk${s}`, `boxTop${s}`), { role: 'SIM', type: 'secondary' });
    Object.assign(ends(f, `front-lcaR-${s}`, `front-lcaF-${s}`), { role: 'LFS', type: 'primary' });
  }
  Object.assign(ends(f, 'boxTopL', 'boxTopR'), { role: 'GLC', type: 'primary' });
  Object.assign(ends(f, 'front-lcaF-L', 'front-lcaF-R'), { role: 'ELC', type: 'primary' });
  fn(f);
  return f;
};
const NOSE_IDS = [...IDS.filter((id) => !['sim-reach', 'lfs-reach'].includes(id)), 'nose-behind', 'nose-below'];

test('a nose design passes every rule, its feet judged by the nose\'s planes in place of D and F reaching past them', () => {
  const rows = check(noseFrame());
  assert.deepEqual(rows.map((r) => r.id).sort(), [...NOSE_IDS].sort());
  for (const r of rows) assert.equal(r.state, 'good', `${r.id} (${r.rule}): ${r.value} against ${r.limit}`);
});

test('in a nose design D may sit behind the toes (B.3.2.10)', () => {
  // the driver 6 in further forward: the toes pass D, still behind the nose's front
  const forward = seatReference({ seatX: 26 });
  assert.ok(forward.toeX > node(FRAME_DEF, 'DL').x, 'the toes should be ahead of D');
  assert.equal(rowOf(check(FRAME_DEF, DEFAULTS, forward), 'sim-reach').state, 'crit');
  assert.equal(rowOf(check(noseFrame(), DEFAULTS, forward), 'nose-behind').state, 'good');
});

test('nose-behind fails with the toes past the nose\'s front, nose-below with the feet above its top', () => {
  assert.equal(rowOf(check(noseFrame(), DEFAULTS, seatReference({ seatX: 40 })), 'nose-behind').state, 'crit');
  assert.equal(rowOf(check(noseFrame(), DEFAULTS, seatReference({ seatZ: 30 })), 'nose-below').state, 'crit');
});

test('a nose design may leave out the DLC, and must have the GLC and ELC', () => {
  const noDlc = noseFrame((f) => { f.members = f.members.filter((m) => m.role !== 'DLC'); });
  assert.equal(rowOf(check(noDlc), 'required').state, 'good');
  for (const role of ['GLC', 'ELC']) {
    const r = rowOf(check(noseFrame((f) => { f.members = f.members.filter((m) => m.role !== role); })), 'required');
    assert.equal(r.state, 'warn');
    assert.match(r.value, new RegExp(role));
  }
  // one of E or G marked makes it a nose design: the other's absence is reported
  const half = noseFrame((f) => ['L', 'R'].forEach((s) => { delete node(f, `boxTop${s}`).point; }));
  assert.match(rowOf(check(half), 'required').value, /GL, GR/);
});

test('a nose\'s SIM, D to G, isn\'t held to the SIM\'s height above the seat (B.3.2.10: between S and D)', () => {
  const high = noseFrame((f) => both(f, 'boxTopL', (n) => { n.z = 30; }));
  assert.equal(rowOf(check(high), 'sim-height').state, 'good');
});

// The default frame front braced alone (B.3.2.13.1, Figure B-11): the rear triangle loses its roles (its tubes stay: the
// rear shock's post is on them) and point R.
const frontBraced = (fn = () => {}) => {
  const f = structuredClone(FRAME_DEF);
  for (const s of ['L', 'R']) {
    delete node(f, `R${s}`).point;
    f.members = f.members.filter((m) => !(m.role === 'FAB' && [m.i, m.j].includes(`B${s}`)));
    for (const m of f.members) if (m.role === 'FAB' && [m.i, m.j].some((k) => k === `R${s}` || k === `fabShk${s}`)) m.role = 'frame';
  }
  for (const m of f.members) if (m.role === 'RLC') m.role = 'frame';
  fn(f);
  return f;
};
const FRONT_IDS = IDS.filter((id) => !['fab-angles', 'fab-rlc'].includes(id));

test('a front-braced frame passes every rule, its bracing checked as front bracing', () => {
  const rows = check(frontBraced());
  assert.deepEqual(rows.map((r) => r.id).sort(), [...FRONT_IDS].sort());
  for (const r of rows) assert.equal(r.state, 'good', `${r.id} (${r.rule}): ${r.value} against ${r.limit}`);
});

test('with front bracing the upper front bracing has no angle limit (B.3.2.12)', () => {
  const flat = (f) => both(f, 'CL', (n) => { n.x = 22; });   // points C moved back: flatter than 45 deg
  assert.equal(rowOf(check(rearBraced(flat)), 'fbm-angle').state, 'crit');
  assert.equal(rowOf(check(frontBraced(flat)), 'fbm-angle').state, 'good');
});

test('fab-front-c fails with the front bracing meeting the upper front bracing over 5 in from C', () => {
  const low = frontBraced((f) => {
    for (const s of ['L', 'R']) {
      // a node on the FBM 8 in down from C; the FBM split there, the brace moved onto it
      const c = node(f, `C${s}`), d = node(f, `D${s}`), L = Math.hypot(d.x - c.x, d.y - c.y, d.z - c.z), t = 8 / L;
      f.nodes.push({ id: `fbm8${s}`, x: c.x + t * (d.x - c.x), y: c.y + t * (d.y - c.y), z: c.z + t * (d.z - c.z) });
      const fbm = ends(f, `C${s}`, `D${s}`);
      f.members.push({ ...fbm, id: `${fbm.id}b`, i: `fbm8${s}`, j: `D${s}` });
      Object.assign(fbm, { i: `C${s}`, j: `fbm8${s}` });
      Object.assign(ends(f, `simMid${s}`, `C${s}`), { j: `fbm8${s}`, i: `simMid${s}` });
    }
  });
  const r = rowOf(check(low), 'fab-front-c');
  assert.equal(r.state, 'crit', r.value);
  assert.match(r.value, /^8\.0 in/);
});

test('fab-front-angles fails with P moved forward, close under D', () => {
  const r = rowOf(check(frontBraced((f) => both(f, 'simMidL', (n) => { n.x = 55; }))), 'fab-front-angles');
  assert.equal(r.state, 'crit', r.value);
});

test('fab-front-pq fails with nothing holding P up to the LFS', () => {
  const r = rowOf(check(frontBraced((f) => { f.members = f.members.filter((m) => !(m.role === 'FAB' && [m.i, m.j].some((k) => k.startsWith('lfsMid')))); })), 'fab-front-pq');
  assert.equal(r.state, 'crit');
});

test('front and rear bracing together are each checked', () => {
  const front = check(frontBraced()).map((r) => r.id), ids = check(FRAME_DEF).map((r) => r.id);
  for (const id of ['fab-front-c', 'fab-front-angles', 'fab-front-pq']) assert.ok(ids.includes(id) && front.includes(id), id);
  for (const id of ['fab-angles', 'fab-rlc']) assert.ok(ids.includes(id) && !front.includes(id), id);
});

// The Baja SAE roll cage rules (src/lib/frameRules.js) on the default frame, each rule broken on purpose, the
// primary tube equivalence against a hand calculation, and the seat's template point (lib/driver seatReference) by an
// independent construction.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import Frame from '../src/engine/frame.js';
import { DEFAULTS, VEH_DEF } from '../src/lib/constants.js';
import { seatedDriver, seatReference } from '../src/lib/driver.js';
import { FRAME_DEF, placeFrame, readFrame } from '../src/lib/frame.js';
import { RULES, frameRules, primaryStrength } from '../src/lib/frameRules.js';

const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} is not within ${tol} of ${b}`);
const seat = seatReference({});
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
  'rrh-lean', 'rrh-width', 'rrh-seat', 'ldb-ends', 'ldb-angle', 'rho-height', 'rho-ahead', 'sim-height', 'sim-reach', 'lfs-reach', 'fbm-angle', 'fab-angles', 'fab-rlc', 'ust'];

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
  ['rrh-seat', 'points A moved ahead of the seat back', (f) => both(f, 'AL', (n) => { n.x = 18; })],
  ['rho-ahead', 'points C moved back toward the seat', (f) => both(f, 'CL', (n) => { n.x = 28; })],
  ['sim-height', 'the SIM raised past 14 in', (f) => ['SL', 'simMidL'].forEach((id) => both(f, id, (n) => { n.z = 27; }))],
  ['fbm-angle', 'points C moved back, laying the upper front bracing flatter than 45 deg', (f) => both(f, 'CL', (n) => { n.x = 25; })],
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
  ['member-length', 'no support tubes, so the LFS and SIM run over 40 in', (f) => { f.members = f.members.filter((m) => m.role !== 'support'); }],
  ['ldb-ends', 'the LDB ending at the shoulder belt bar, not B', (f) => { const m = f.members.find((x) => x.role === 'LDB'); m.j = m.j === 'BR' ? 'beltR' : m.j; m.i = m.i === 'BR' ? 'beltR' : m.i; }],
  ['fab-angles', 'point R moved onto the RRH line', (f) => both(f, 'RL', (n) => { n.x = 3.4; n.z = 40; })],
  ['fab-rlc', 'no RLC', (f) => { f.members = f.members.filter((m) => m.role !== 'RLC'); }],
];

for (const [id, what, fn] of BREAKS) {
  test(`${id} fails with ${what}`, () => {
    const r = rowOf(check(...broken(fn)), id);
    assert.equal(r.state, 'crit', `${id}: ${r.value} against ${r.limit}`);
  });
}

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

// The default frame as a 'nose' design (B.3.2.9, B.3.2.10, Figure B-10): its box's top corners are points G (the SIM
// carried on to them) and its lower front pivots points E (the LFS carried on to them), each pair joined by a primary
// cross member, GLC and ELC.
const ends = (f, a, b) => { const m = f.members.find((x) => (x.i === a && x.j === b) || (x.i === b && x.j === a)); assert.ok(m, `no tube ${a}-${b}`); return m; };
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

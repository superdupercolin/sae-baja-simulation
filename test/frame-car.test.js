// The frame on the car (src/lib/frame.js, lib/sims frameLoadSampler): pickup nodes follow the hardpoints, the sprung
// weight on the nodes, inertia relief, the loads at all four corners, and superposition, each checked a second way.
// The last tests need the frame solver (docker compose up -d frame) and are skipped without it unless FRAME_REQUIRED.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import Frame from '../src/engine/frame.js';
import Sim from '../src/engine/simcore.js';
import { DEFAULTS, SIM_DEF, VEH_DEF } from '../src/lib/constants.js';
import { buildModel } from '../src/lib/geometry.js';
import { frameLoadSampler, runSims, scenarioLoad } from '../src/lib/sims.js';
import { FRAME_DEF, frameMasses, pickupNodes, placeFrame, readFrame, readTwist, testStress, twistRequest, unitRequest, unitTable } from '../src/lib/frame.js';
import { frameHealth, frameUrl, solveFrame } from '../server/frame.js';

const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} is not within ${tol} of ${b}`);
const geo = structuredClone(DEFAULTS);
const models = { front: buildModel(geo.front), rear: buildModel(geo.rear) };
const sims = runSims(geo, models, VEH_DEF, SIM_DEF);
const zwc = { front: geo.front.wc[2], rear: geo.rear.wc[2] };
const placed = placeFrame(FRAME_DEF, geo, VEH_DEF.wb);
const { masses, cg } = frameMasses(placed, VEH_DEF, zwc);
const xyz = placed.nodes.map((n) => n.xyz);
const sum3 = (list) => [0, 1, 2].map((d) => list.reduce((a, v) => a + v[d], 0));
const moment = (r, f) => [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];

test('the default frame reads back as itself, and bad frames say why', () => {
  assert.deepEqual(readFrame(FRAME_DEF), FRAME_DEF);
  assert.deepEqual(readFrame(undefined), FRAME_DEF);
  assert.ok(!placed.error, placed.error);
  assert.throws(() => readFrame({ ...FRAME_DEF, members: [...FRAME_DEF.members, { id: 'x', i: 'nowhere', j: FRAME_DEF.nodes[0].id }] }), /isn't in the frame/);
  assert.throws(() => readFrame({ ...FRAME_DEF, nodes: [...FRAME_DEF.nodes, FRAME_DEF.nodes[3]] }), /listed twice/);
  assert.throws(() => readFrame({ ...FRAME_DEF, types: { primary: { od: 1, wall: 0.5 } } }), /too thick/);
  // a tube type value out of range keeps its default
  assert.equal(readFrame({ ...FRAME_DEF, types: { primary: { od: 99 } } }).types.primary.od, FRAME_DEF.types.primary.od);
});

test('pickup nodes are the hardpoints: front shifted by the wheelbase, right mirrored, and they follow a moved point', () => {
  for (const p of pickupNodes(placed)) {
    const h = geo[p.axle].pts[p.point];
    const want = [h[0] + (p.axle === 'front' ? VEH_DEF.wb : 0), p.side === 'right' ? -h[1] : h[1], h[2]];
    assert.deepEqual(placed.nodes[p.index].xyz, want, `${p.axle} ${p.side} ${p.point}`);
  }
  const moved = structuredClone(geo);
  moved.front.pts.lcaF = [6, 7, 12];
  const again = placeFrame(FRAME_DEF, moved, 70);
  assert.deepEqual(again.nodes[again.index.get('front-lcaF-R')].xyz, [76, -7, 12]);
  const other = { ...geo, rear: { ...geo.rear, pts: { pivot: [1, 2, 3] } } };
  assert.match(placeFrame(FRAME_DEF, other, 62).error, /rear suspension doesn't have/);
});

test('the sprung weight on the nodes: its total, its center at the sprung CG, all positive', () => {
  const s = Sim.sprung({ W: VEH_DEF.weight, fpct: VEH_DEF.fpct, wb: VEH_DEF.wb }, { front: VEH_DEF.wuF, rear: VEH_DEF.wuR });
  near(cg.W, s.Ws, 1e-9, 'sprung weight');
  // the whole car's moment about the ground: sprung CG height and the unsprung weights at their wheel centers
  near(cg.W * cg.at[2] + 2 * VEH_DEF.wuF * zwc.front + 2 * VEH_DEF.wuR * zwc.rear, VEH_DEF.weight * VEH_DEF.cgh, 1e-9, 'CG height balance');
  near(masses.reduce((a, b) => a + b, 0), cg.W, 1e-9, 'node weights add up to the sprung weight');
  const center = sum3(xyz.map((r, i) => r.map((v) => v * masses[i]))).map((v) => v / cg.W);
  for (let d = 0; d < 3; d++) near(center[d], cg.at[d], 1e-9, `center ${'xyz'[d]}`);
  assert.ok(masses.every((m) => m > 0), 'every node carries weight');
  near(placed.weight, placed.members.reduce((a, m) => a + m.tube.A * m.length * FRAME_DEF.types[m.type].density, 0), 1e-9, 'frame weight');
});

test('inertia relief: the loads and their relief are in equilibrium, for any loads', () => {
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  for (let trial = 0; trial < 5; trial++) {
    const loads = [0, 1, 2].map(() => ({ node: Math.floor(Math.abs(rnd()) * xyz.length), F: [rnd() * 500, rnd() * 500, rnd() * 500], M: [rnd() * 100, rnd() * 100, rnd() * 100] }));
    const relief = Frame.inertiaRelief(xyz, masses, loads);
    const F = sum3([...loads.map((l) => l.F), ...relief]);
    const M = sum3([...loads.map((l) => moment(xyz[l.node], l.F)), ...loads.map((l) => l.M), ...relief.map((f, i) => moment(xyz[i], f))]);
    F.forEach((v) => near(v, 0, 1e-9, 'net force'));
    M.forEach((v) => near(v, 0, 1e-7, 'net moment'));
  }
});

test('frame loads at four corners: static carries the sprung weight; the left corners are the link loads; the right mirror them', () => {
  const at = frameLoadSampler('static', sims, geo, models, SIM_DEF)(0);
  const total = sum3(at.map((l) => l.F));
  near(total[2], cg.W, 1e-6, 'vertical: the sprung weight');
  near(total[0], 0, 1e-6, 'fore-aft');
  near(total[1], 0, 1e-6, 'sideways');
  for (const axle of ['front', 'rear']) {
    const L = scenarioLoad('static', 0, sims, geo, models, SIM_DEF, axle).L;
    const shock = L.members.find((m) => m.key === 'shock');
    const left = at.find((l) => l.axle === axle && l.side === 'left' && l.point === 'shkU');
    const right = at.find((l) => l.axle === axle && l.side === 'right' && l.point === 'shkU');
    assert.deepEqual(left.F, shock.vec, `${axle} left shock top is the link-load solver's`);
    near(right.F[1], -left.F[1], 1e-9, `${axle} right shock top mirrors the left`);
    near(right.F[2], left.F[2], 1e-9, `${axle} right shock top, vertical`);
  }
});

test('cornering: the frame takes the tires\' lateral force, from both sides', () => {
  const r = sims.scenarios.corner, k = r.t.length - 1, t = r.t[k];
  const loads = frameLoadSampler('corner', sims, geo, models, SIM_DEF)(t);
  const ay = sims.corner.rows[sims.corner.rows.length - 1].ay;
  const tires = ['fl', 'fr', 'rl', 'rr'].reduce((a, c) => a - r.tireLoad[c][k] * ay, 0);
  near(sum3(loads.map((l) => l.F))[1], tires, 1e-6 * Math.abs(tires), 'net lateral force');
});

test('superposition: a test\'s stress is the unit cases summed, whatever the unit results are', () => {
  // made-up unit results: each member's forces in each unit case
  let seed = 3;
  const rnd = () => ((seed = (seed * 48271) % 2147483647) / 2147483647) * 2 - 1;
  const fake = { cases: unitRequest(placed, masses).cases.map((c) => ({ id: c.id, checks: {}, members: Object.fromEntries(placed.members.map((m) => [m.id, Array.from({ length: 12 }, () => rnd())])) })) };
  const table = unitTable(placed, fake);
  const loads = frameLoadSampler('static', sims, geo, models, SIM_DEF)(0);
  const r = testStress(placed, table, [{ t: 0, loads }]);
  const byId = new Map(fake.cases.map((c) => [c.id, c]));
  placed.members.forEach((m, k) => {
    const f = Array(12).fill(0);
    for (const l of loads) {
      const node = placed.nodes.find((n) => n.pickup && n.pickup.axle === l.axle && n.pickup.side === l.side && n.pickup.point === l.point);
      ['x', 'y', 'z'].forEach((d, c) => byId.get(`${node.id}:${d}`).members[m.id].forEach((v, e) => { f[e] += l.F[c] * v; }));
    }
    near(r.members[k].vonMises, Frame.stress(f, m.tube).vonMises, 1e-6 * Math.max(1, r.members[k].vonMises), `member ${m.id}`);
  });
});

test('torsional stiffness is torque over twist', () => {
  near(Frame.torsionalStiffness(12000, 0.05, -0.05, 20), 1000 / (Math.atan2(0.1, 20) * 180 / Math.PI), 1e-9, 'k');
});

const up = await frameHealth().then(() => true, () => false);
if (!up && process.env.FRAME_REQUIRED) throw new Error(`FRAME_REQUIRED is set but the frame solver at ${frameUrl()} isn't answering.`);

describe('the default frame through OpenSees', { skip: !up && `the frame solver isn't running at ${frameUrl()} (docker compose up -d frame)` }, () => {
  test('unit cases: balanced by inertia relief, so the supports carry nothing', async () => {
    const res = await solveFrame(unitRequest(placed, masses));
    assert.equal(res.cases.length, pickupNodes(placed).length * 3);
    for (const c of res.cases) for (const r of Object.values(c.reactions)) for (const v of r) assert.ok(Math.abs(v) < 1e-8, `case ${c.id}: support reaction ${v} for a 1 lb load`);
  });

  test('superposition equals solving a test\'s moment directly', async () => {
    const table = unitTable(placed, await solveFrame(unitRequest(placed, masses)));
    const r = sims.scenarios.drop, sample = frameLoadSampler('drop', sims, geo, models, SIM_DEF);
    const k = r.tireLoad.fl.reduce((b, v, i, a) => (v > a[b] ? i : b), 0);   // the landing's peak
    const loads = sample(r.t[k]);
    const env = testStress(placed, table, [{ t: r.t[k], loads }]);
    // the same loads as one case, with their inertia relief, solved at once
    const nodeLoads = loads.map((l) => ({ node: placed.nodes.findIndex((n) => n.pickup && n.pickup.axle === l.axle && n.pickup.side === l.side && n.pickup.point === l.point), F: l.F }));
    const relief = Frame.inertiaRelief(xyz, masses, nodeLoads);
    const direct = unitRequest(placed, masses);
    direct.cases = [{ id: 'direct', loads: [...relief.map((f, i) => ({ node: placed.nodes[i].id, F: f })), ...nodeLoads.map((l) => ({ node: placed.nodes[l.node].id, F: l.F }))] }];
    const res = (await solveFrame(direct)).cases[0];
    placed.members.forEach((m, i) => near(env.members[i].vonMises, Frame.stress(res.members[m.id], m.tube).vonMises, 1e-6 * Math.max(1, env.members[i].vonMises), `member ${m.id}`));
  });

  test('twist test: a plausible stiffness; a mirror-symmetric frame twists as far up on one side as down on the other', async () => {
    const tw = twistRequest(placed);
    const k = readTwist(tw, (await solveFrame(tw.request)).cases[0]);
    assert.ok(k > 100 && k < 1e5, `stiffness ${k} lb*ft/deg`);
    // the default frame's cross diagonals run one way only; without them it is its own mirror image
    // keep a tube when both ends are on one side, or are mirror twins (same x and z, opposite y)
    const all = placeFrame(FRAME_DEF, geo, VEH_DEF.wb);
    const at = (id) => all.nodes[all.index.get(id)].xyz;
    const twins = (a, b) => Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[2] - b[2]) < 1e-9 && Math.abs(a[1] + b[1]) < 1e-9;
    const sameSide = (a, b) => a[1] * b[1] >= 0;
    const symmetric = { ...FRAME_DEF, members: FRAME_DEF.members.filter((m) => sameSide(at(m.i), at(m.j)) || twins(at(m.i), at(m.j))) };
    const sp = placeFrame(symmetric, geo, VEH_DEF.wb), st = twistRequest(sp);
    const r = (await solveFrame(st.request)).cases[0];
    const avg = (ids) => ids.reduce((a, id) => a + r.displacements[id][2], 0) / ids.length;
    near(avg(st.left), -avg(st.right), 1e-6 * Math.abs(avg(st.left)), 'symmetric twist');
    assert.ok(readTwist(st, r) < k, 'the diagonals stiffen it');
  });
});

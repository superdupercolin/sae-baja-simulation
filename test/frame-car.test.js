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
    assert.deepEqual(p.xyz, want, `${p.axle} ${p.side} ${p.point}`);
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

test('the default frame: each pivot pair sits on one straight tube, and the tie rod ends are off the frame', () => {
  const at = (id) => placed.nodes[placed.index.get(id)].xyz;
  const tubeJoins = (a, b) => placed.members.some((m) => [m.i, m.j].sort().join() === [placed.index.get(a), placed.index.get(b)].sort().join());
  for (const s of ['L', 'R']) {
    // the front bulkhead's vertical (F, the upper rear pivot, D), the front box's front vertical, the rear vertical up to R
    for (const ids of [[`front-lcaR-${s}`, `front-ucaR-${s}`, `D${s}`], [`front-lcaF-${s}`, `front-ucaF-${s}`, `boxTop${s}`], [`rear-lcaR-${s}`, `rear-ucaR-${s}`, `R${s}`]]) {
      const [a, b, c] = ids.map(at), u = a.map((v, k) => b[k] - v), w = b.map((v, k) => c[k] - v);
      const cos = (u[0] * w[0] + u[1] * w[1] + u[2] * w[2]) / Math.hypot(...u) / Math.hypot(...w);
      assert.ok(cos > Math.cos(0.05 * Math.PI / 180), `${ids.join(', ')} bend ${Math.acos(Math.min(1, cos)) * 180 / Math.PI} deg`);
      assert.ok(tubeJoins(ids[0], ids[1]) && tubeJoins(ids[1], ids[2]) && !tubeJoins(ids[0], ids[2]), `${ids.join(', ')}: one tube through the middle node`);
    }
  }
  assert.ok(!placed.nodes.some((n) => n.pickup?.point === 'tri'), 'no tie rod or toe link node');
});

test('superposition: a test\'s stress is the unit cases summed, whatever the unit results are', () => {
  // made-up unit results: each member's forces in each unit case
  let seed = 3;
  const rnd = () => ((seed = (seed * 48271) % 2147483647) / 2147483647) * 2 - 1;
  const fake = { cases: unitRequest(placed, masses).cases.map((c) => ({ id: c.id, checks: {}, members: Object.fromEntries(placed.members.map((m) => [m.id, Array.from({ length: 12 }, () => rnd())])) })) };
  const table = unitTable(placed, fake);
  const loads = frameLoadSampler('static', sims, geo, models, SIM_DEF)(0);
  const r = testStress(placed, table, [{ t: 0, loads }]);
  // the default frame's tie rod and toe link inner ends are free in space: their loads aren't applied, and it says so
  assert.deepEqual(r.free, ['front|tri', 'rear|tri']);
  assert.ok(loads.some((l) => l.point === 'tri' && Math.hypot(...l.F) > 1), 'the tie rods carry load');
  const byId = new Map(fake.cases.map((c) => [c.id, c]));
  placed.members.forEach((m, k) => {
    const f = Array(12).fill(0);
    for (const l of loads) {
      const node = pickupNodes(placed).find((n) => n.axle === l.axle && n.side === l.side && n.point === l.point);
      if (!node) { assert.equal(l.point, 'tri'); continue; }
      ['x', 'y', 'z'].forEach((d, c) => byId.get(`${node.id}:${d}`).members[m.id].forEach((v, e) => { f[e] += l.F[c] * v; }));
    }
    near(r.members[k].vonMises, Frame.stress(f, m.tube).vonMises, 1e-6 * Math.max(1, r.members[k].vonMises), `member ${m.id}`);
  });
});

test('stress along a tube: its larger end is stress()\'s, and no point is above it', () => {
  const t = Frame.tube(1.25, 0.065), f = [3, 40, -25, 120, 900, -400, -3, -40, 25, -120, 300, 1100];
  const along = Frame.stressAlong(f, t, 8), s = Frame.stress(f, t);
  near(Math.max(along[0], along[8]), s.vonMises, 1e-9, 'the larger end is stress()\'s');
  for (const v of along) assert.ok(v <= s.vonMises + 1e-9, 'never above the larger end (a straight moment line)');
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
    // a pickup on a bracket loads its node with the force and the moment of the offset
    const nodeLoads = loads.flatMap((l) => {
      const p = pickupNodes(placed).find((n) => n.axle === l.axle && n.side === l.side && n.point === l.point);
      if (!p) return [];
      const r = p.xyz.map((v, k) => v - xyz[p.index][k]);
      return [{ node: p.index, F: l.F, M: [r[1] * l.F[2] - r[2] * l.F[1], r[2] * l.F[0] - r[0] * l.F[2], r[0] * l.F[1] - r[1] * l.F[0]] }];
    });
    const relief = Frame.inertiaRelief(xyz, masses, nodeLoads);
    const direct = unitRequest(placed, masses);
    direct.cases = [{ id: 'direct', loads: [...relief.map((f, i) => ({ node: placed.nodes[i].id, F: f })), ...nodeLoads.map((l) => ({ node: placed.nodes[l.node].id, F: l.F, M: l.M }))] }];
    const res = (await solveFrame(direct)).cases[0];
    placed.members.forEach((m, i) => near(env.members[i].vonMises, Frame.stress(res.members[m.id], m.tube).vonMises, 1e-6 * Math.max(1, env.members[i].vonMises), `member ${m.id}`));
  });

  test('stress along a tube: the solver, with every tube split in four, agrees with the straight moment line between its ends', async () => {
    const req = unitRequest(placed, masses), n = 4;
    req.cases = req.cases.filter((c) => /^front-shkU-L|^rear-lcaF-R|^front-lcaR-L/.test(c.id));   // a bracketed pickup's moments among them
    const whole = await solveFrame(req);
    const at = new Map(req.nodes.map((nd) => [nd.id, [nd.x, nd.y, nd.z]]));
    const split = { ...req, nodes: [...req.nodes], members: [] };
    for (const m of req.members) {
      const a = at.get(m.i), b = at.get(m.j), ids = [m.i];
      for (let s = 1; s < n; s++) { const id = `${m.id}~${s}`, p = a.map((v, k) => v + (s / n) * (b[k] - v)); split.nodes.push({ id, x: p[0], y: p[1], z: p[2] }); ids.push(id); }
      ids.push(m.j);
      for (let s = 0; s < n; s++) split.members.push({ ...m, id: `${m.id}~e${s}`, i: ids[s], j: ids[s + 1] });
    }
    const parts = await solveFrame(split);
    const vm = (f, t, end) => { const sigma = Math.abs(f[6]) / t.A + Math.hypot(f[end], f[end + 1]) * t.c / t.I, tau = Math.abs(f[9]) * t.c / t.J; return Math.sqrt(sigma ** 2 + 3 * tau ** 2); };
    whole.cases.forEach((c, ci) => placed.members.forEach((m) => {
      const along = Frame.stressAlong(c.members[m.id], m.tube, n);
      for (let s = 0; s < n; s++) near(along[s], vm(parts.cases[ci].members[`${m.id}~e${s}`], m.tube, 4), 1e-6 * Math.max(1, along[s]), `${c.id} ${m.id} at ${s}/${n}`);
      near(along[n], vm(parts.cases[ci].members[`${m.id}~e${n - 1}`], m.tube, 10), 1e-6 * Math.max(1, along[n]), `${c.id} ${m.id} at its end j`);
    }));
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

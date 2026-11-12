import assert from 'node:assert/strict';
import { test } from 'node:test';
import K from '../src/engine/kin.js';
import * as Trailing from '../src/engine/trailingArm.js';
import { DEFAULTS, SIM_DEF, VEH_DEF } from '../src/lib/constants.js';
import { designFile, designOnly, maxMove, pointMoves, readDesign, sameGeometry } from '../src/lib/designs.js';
import { profileFile, readProfile, sameProfile } from '../src/lib/profiles.js';
import { architectureOf, pointKeys } from '../src/lib/suspensionArchitecture.js';
import { modelMembers, solveModelFraction, solveModelTravel } from '../src/lib/suspensionModel.js';
import { buildModel, currentState, fitTires, fracForTravel, groundGap, mirrorState, rideFacts, rollCenter, seriesOf, stateAtTravel, staticFrac, wheelTravel } from '../src/lib/geometry.js';
import { checkLimit, checkSag, checkWidth } from '../src/lib/checks.js';
import { defaultProfile } from '../src/lib/evaluate.js';
import { buildCar, COMPARE_GROUPS, profileMetrics, statusBy } from '../src/lib/compare.js';
import { applyChanges, evaluateCar, movedPoints, optimizeCar, readTests } from '../src/lib/evaluate.js';
import { carOptimizer } from '../src/lib/carOptimizer.js';
import { loadRequest } from '../server/screen.js';
import { axleModelOf, memberName, playbackFrame, runSims, scenarioLoad, scenarioLoadRanges } from '../src/lib/sims.js';
import { driveAnalysisInput, runDriveAnalysis } from '../src/lib/driveAnalysis.js';
import { SCENARIOS } from '../src/lib/scenarios.js';
import { trailingDesign } from './fixtures/trailing-arm.js';

const near = (a, b, tol = 1e-8) => assert.ok(Math.abs(a - b) <= tol, `${a} differs from ${b} by more than ${tol}`);
const vectorNear = (a, b, tol = 1e-8) => a.forEach((v, i) => near(v, b[i], tol));
const mixedProfile = () => {
  const p = defaultProfile(); p.designs.rear = designOnly(trailingDesign); return p;
};

test('design formats: legacy files normalize as A-arm; trailing files round trip as v2 without foreign hardpoints', () => {
  const legacy = readDesign(DEFAULTS.rear, DEFAULTS.front);
  assert.equal(legacy.arch, 'aarm');
  assert.deepEqual(legacy.pts, DEFAULTS.rear.pts);
  const text = designFile('rear', 'Prototype', trailingDesign), file = JSON.parse(text);
  assert.equal(file.version, 2);
  assert.equal(file.design.tireDia, undefined);
  const read = readDesign(file, DEFAULTS.rear);
  assert.equal(read.arch, 'trailing-links');
  assert.deepEqual(Object.keys(read.pts), pointKeys(trailingDesign));
  assert.equal(read.shockOn, undefined);
  assert.deepEqual(designOnly(read), file.design);
  const back = readDesign(DEFAULTS.rear, read);
  assert.equal(back.arch, 'aarm');
  assert.equal(back.pts.pivot, undefined);
  assert.deepEqual(back.pts, DEFAULTS.rear.pts);
  assert.equal(architectureOf({}), 'aarm');
  assert.throws(() => architectureOf({ arch: 'future-linkage' }), /Unknown suspension/);
  assert.throws(() => architectureOf({ arch: null }), /Unknown suspension/);
});

test('design formats: reject unsupported versions, malformed trailing geometry, and a front trailing arm', () => {
  const file = JSON.parse(designFile('rear', 'Prototype', trailingDesign));
  for (const version of [0, 1, 3, '2']) assert.throws(() => readDesign({ ...file, version }, DEFAULTS.rear), /version/);
  assert.throws(() => readDesign({ ...file, axle: 'front' }, DEFAULTS.front), /rear axle only/);
  assert.throws(() => designFile('front', 'Invalid', trailingDesign), /rear axle only/);
  const bad = structuredClone(file); bad.design.pts.link1O = [0, 1];
  assert.throws(() => readDesign(bad, DEFAULTS.rear), /link1O/);
  const missing = structuredClone(file); delete missing.design.wc;
  assert.throws(() => readDesign(missing, DEFAULTS.rear), /wheel center/);
});

test('same geometry: a design matches itself and a copy, not a moved point or another layout', () => {
  assert.ok(sameGeometry(DEFAULTS.rear, structuredClone(DEFAULTS.rear)));
  assert.ok(sameGeometry(trailingDesign, structuredClone(trailingDesign)));
  const moved = structuredClone(DEFAULTS.rear); moved.pts.lbj[2] += 0.1;
  assert.equal(sameGeometry(DEFAULTS.rear, moved), false);
  assert.equal(sameGeometry(DEFAULTS.rear, trailingDesign), false);
});

test('design formats: cross-architecture point moves are explicitly incomparable', () => {
  const changed = structuredClone(trailingDesign); changed.pts.link2I[2] += 0.5;
  assert.deepEqual(pointMoves(trailingDesign, changed), [{ key: 'link2I', d: [0, 0, 0.5] }]);
  near(maxMove(trailingDesign, changed), 0.5);
  assert.throws(() => pointMoves(DEFAULTS.rear, trailingDesign), /not comparable/);
});

test('profile formats: trailing-arm profiles round trip as version 2 files and saved profiles', () => {
  const profile = mixedProfile(), file = JSON.parse(profileFile('Prototype', profile));
  assert.equal(file.version, 2);
  const read = readProfile(file);
  assert.ok(sameProfile(read, readProfile(read)));
  assert.deepEqual(read.designs.rear.pts, profile.designs.rear.pts);
  assert.throws(() => readProfile({ ...file, version: 3 }), /Unsupported file version/);
  assert.throws(() => readProfile({ ...file, version: 1 }), /requires version 2/);
  assert.equal(JSON.parse(profileFile('Legacy-compatible', defaultProfile())).version, 1);
});

test('shared model: A-arm adapter preserves its solver and slider positions', () => {
  for (const g of [DEFAULTS.front, DEFAULTS.rear]) for (const rack of [0, 0.2]) {
    const M = buildModel(g, rack), old = K.sweep(K.prepare(g), rack, 121);
    near(wheelTravel(M), old.pts.at(-1).travel - old.pts[0].travel, 1e-12);
    for (const f of [0, 0.5, 1]) {
      const s = solveModelFraction(M, f, rack);
      const theta = old.lim.droop.theta + f * (old.lim.bump.theta - old.lim.droop.theta);
      vectorNear(s.wc, K.solve(M.S, theta, rack).wc, 1e-12);
    }
    assert.ok(modelMembers(M, M.sw.s0).every((m) => m.points.every((p) => p.every(Number.isFinite))));
  }
});

test('shared model: trailing wheel travel, limits, mirroring, readouts and generic members contain no A-arm placeholders', () => {
  const M = buildModel(trailingDesign);
  assert.equal(M.arch, 'trailing-links');
  assert.equal(M.capabilities.optimizer, false);
  assert.equal(M.sw.s0.theta, undefined);
  assert.equal(M.sw.s0.lbj, undefined);
  for (const t of [-4, 0, 4]) {
    const s = solveModelTravel(M, t), direct = Trailing.solveAtTravel(M.S, t).state;
    vectorNear(s.wc, direct.wc);
    vectorNear(currentState(M, fracForTravel(M, t), 0, 'heave').L.wc, s.wc);
    vectorNear(mirrorState(mirrorState(s)).wc, s.wc);
    vectorNear(mirrorState(mirrorState(s)).omega, s.omega);
    const expected = Trailing.geometryFacts(M.S, s).rollCenter;
    near(rollCenter(s, mirrorState(s)).rc[1], expected);
  }
  near(currentState(M, staticFrac(M), 0, 'heave').L.travel, 0);
  assert.deepEqual(modelMembers(M, M.sw.s0).map((m) => m.key), ['arm', 'link1', 'link2', 'shock']);
  assert.equal(rideFacts(trailingDesign, M).caster, null);
  assert.deepEqual(seriesOf(M, 'caster'), []);
  assert.equal(checkLimit(trailingDesign, M)[0], 'shock');
  assert.ok(Number.isFinite(checkWidth(trailingDesign, M)[0]));
  assert.ok(Number.isFinite(checkSag(trailingDesign, M)[0]));
  assert.throws(() => solveModelTravel(M, 100), e => e.reason === 'outside-travel');
  const clipped = stateAtTravel(M, 100, -100);
  assert.equal(clipped.L.clamped, true);
  assert.equal(clipped.L.requestedTravel, 100);
  near(clipped.L.travel, M.sw0.pts.at(-1).travel);
  assert.throws(() => buildModel(trailingDesign, 0.1), /no steering rack/);
});

test('shared model: asymmetric trailing-arm roll-center construction follows the two contact velocities', () => {
  const M = buildModel(trailingDesign), { L, R } = stateAtTravel(M, 2, -1), rc = rollCenter(L, R).rc;
  assert.ok(rc.every(Number.isFinite));
  for (const s of [L, R]) {
    const v = K.cross(s.omega, K.sub(s.cp, s.pivot));
    near((rc[0] - s.cp[1]) * v[1] + (rc[1] - s.cp[2]) * v[2], 0);
  }
});

test('shared model: tire fitting translates every trailing hardpoint and preserves travel', () => {
  const g = readDesign(JSON.parse(designFile('rear', 'Prototype', trailingDesign)), DEFAULTS.rear);
  fitTires(g, VEH_DEF.tires.rear);
  const M = buildModel(g), before = structuredClone(g);
  fitTires(g, { ...VEH_DEF.tires.rear, tireDia: 25 });
  for (const key of pointKeys(g)) near(g.pts[key][2] - before.pts[key][2], 1, 1e-4);
  near(g.wc[2] - before.wc[2], 1, 1e-4);
  near(groundGap(g), 0, 0.005);
  near(wheelTravel(buildModel(g)), wheelTravel(M), 1e-5);
});

test('mixed car: all eight scenarios, playback and load members use the trailing rear model', () => {
  const profile = readProfile(mixedProfile());
  const car = buildCar(profile, SIM_DEF);
  assert.equal(car.error, undefined); assert.equal(car.sims.error, undefined);
  for (const { value: kind } of SCENARIOS) {
    const run = car.sims.scenarios[kind];
    assert.ok(run?.t.length, `${kind} exists`);
    for (const values of [run.pitch, run.roll, run.wheelTravel.rl, run.tireLoad.rl]) assert.ok(values.every(Number.isFinite), `${kind} is finite`);
    const t = run.t[Math.floor(run.t.length / 2)];
    const frame = playbackFrame(kind, t, car.sims, car.geo, car.models, car.veh, SIM_DEF);
    assert.equal(frame.cur.rear.L.arch, 'trailing-links');
    assert.ok(frame.cur.rear.L.wc.every(Number.isFinite));
    const load = scenarioLoad(kind, t, car.sims, car.geo, car.models, SIM_DEF, 'rear');
    assert.equal(load.error, undefined);
    assert.ok(load.L.members.every((m) => Number.isFinite(m.F)));
    assert.deepEqual(load.L.members.map((m) => m.key), ['pivot', 'link1', 'link2', 'shock']);
    assert.equal(memberName('rear', 'link1', load.L), 'Lateral link 1');
  }
  const ranges = scenarioLoadRanges('heave', car.sims, car.geo, car.models, SIM_DEF, 'rear');
  assert.equal(ranges.solved, ranges.samples);
  assert.ok(ranges.ranges.link1[0].every(Number.isFinite));
  // Worker input survives structured clone; only the existing numerical spring/damper tables cross the boundary.
  const input = structuredClone(driveAnalysisInput(car.drive.c, car.drive.curve, car.sims.suspension));
  assert.ok(input.suspension.ax.rear.tab.every((row) => Number.isFinite(row.mr)));
  assert.ok(runDriveAnalysis('events', input).every((e) => Number.isFinite(e.t100)));
});

test('mixed car: spring-model failure stays explicit instead of substituting another architecture', () => {
  const M = buildModel(trailingDesign), invalid = { ...M, sw0: { ...M.sw0, pts: M.sw0.pts.map((p) => ({ ...p, mr: -1 })) } };
  assert.throws(() => axleModelOf('rear', trailingDesign, invalid, VEH_DEF), /positive shock compression/);
  const result = runSims({ front: DEFAULTS.front, rear: trailingDesign }, { front: buildModel(DEFAULTS.front), rear: invalid }, VEH_DEF, SIM_DEF);
  assert.match(result.error, /positive shock compression/);
});

test('the pages take a trailing-arm rear (a car load, a design file), and refuse one on the front, leaving everything untouched', async () => {
  const data = new Map(), writes = [];
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => { writes.push(k); data.set(k, v); } } });
  globalThis.requestAnimationFrame ??= (f) => setTimeout(() => f(performance.now()), 0);
  const { useStore } = await import('../src/state/store.js');
  const before = useStore.getState(), snapshot = JSON.stringify({ geo: before.geo, veh: before.veh, hist: before.hist }), n = writes.length;
  // a trailing arm on the front is refused, and nothing changes
  const front = before.loadCar(VEH_DEF, { front: trailingDesign, rear: DEFAULTS.rear });
  assert.equal(front.ok, false);
  assert.match(front.error, /rear axle only/);
  assert.match(before.importDesign('front', designFile('rear', 'Prototype', trailingDesign)), /rear axle only/);
  const after = useStore.getState();
  assert.equal(JSON.stringify({ geo: after.geo, veh: after.veh, hist: after.hist }), snapshot);
  assert.equal(writes.length, n, 'nothing written');
  // on the rear it loads: the model is the trailing arm's, one undo step puts the A-arm back
  const load = before.loadCar(VEH_DEF, { front: DEFAULTS.front, rear: trailingDesign });
  assert.equal(load.ok, true, load.error);
  const s = useStore.getState();
  assert.equal(s.geo.rear.arch, 'trailing-links');
  assert.equal(s.models.rear.arch, 'trailing-links');
  // a typed point is an undo step like any other; the A-arm's tools say why they don't run
  assert.equal(s.setHardpoint('rear', 'link2I', 2, trailingDesign.pts.link2I[2] + 0.25), null);
  assert.equal(useStore.getState().geo.rear.pts.link2I[2], trailingDesign.pts.link2I[2] + 0.25);
  s.runOptimizer('rear');
  assert.match(useStore.getState().opt.rear.msg, /doesn't run on a trailing arm/);
  assert.ok(useStore.getState().undo('rear'));
  assert.equal(useStore.getState().geo.rear.pts.link2I[2], trailingDesign.pts.link2I[2]);
  assert.ok(useStore.getState().undo('rear'));
  assert.equal(useStore.getState().geo.rear.arch ?? 'aarm', 'aarm');
});

test('trade-off: a trailing-arm rear gets the same numbers as an A-arm car, with A-arm-only rows empty', () => {
  const m = profileMetrics(mixedProfile(), SIM_DEF), a = profileMetrics(defaultProfile(), SIM_DEF);
  const rows = Object.fromEntries(COMPARE_GROUPS.flatMap((g) => g.rows).map((r) => [r.id, (x) => (r.check ? r.check(x)[0] : r.get(x))]));
  assert.equal(rows['arch-rear'](m), 'Trailing arm with lateral links');
  assert.equal(rows['arch-rear'](a), 'Double A-arm');
  // the rear's numbers are its own model's: travel, roll center, clearance, toe swing, the sims and its members' loads
  const g = fitTires(structuredClone(trailingDesign), VEH_DEF.tires.rear), M = buildModel(g);
  near(rows['travel-rear'](m), wheelTravel(M), 1e-9);
  near(rows['steer-rear'](m), M.toeRange, 1e-9);
  assert.match(rows['clearancept-rear'](m), /^(Trailing arm|Lateral link|Shock)/);
  for (const id of ['rc-rear', 'dropg', 'rollgrad', 'strokemax-rear', 'tiremin-rear', 'geo-camB-rear', 'geo-mr-rear', 'geo-anti-rear', 'load-shock-rear', 'load-pivot-rear', 'load-link1-rear', 'load-link2-rear']) {
    assert.ok(Number.isFinite(rows[id](m)), `${id} is a number`);
  }
  for (const id of ['geo-kpi-rear', 'geo-caster-rear', 'geo-armGap-rear', 'geo-bjRim-rear', 'load-legF-rear', 'load-tie-rear']) assert.equal(rows[id](m), null, `${id}: an A-arm's`);
  for (const id of ['geo-pivotTilt-rear', 'load-pivot-rear', 'load-link1-rear']) assert.equal(rows[id](a), null, `${id}: a trailing arm's`);
  assert.ok(['good', 'warn', 'crit'].includes(statusBy(m).rear));
  // the joint tilt, checked against carrying a bolt-direction point with the arm (engine/trailingArm carry)
  const tilt = Math.max(...M.sw0.pts.map((s) => {
    const d = K.sub(Trailing.carry(M.S, s, K.add(M.S.g.pivot, [0, 1, 0])), Trailing.carry(M.S, s, M.S.g.pivot));
    return Math.acos(Math.min(1, Math.abs(d[1]) / K.len(d))) * 180 / Math.PI;
  }));
  near(rows['geo-pivotTilt-rear'](m), tilt, 1e-6);
});

test('trade-off: agents swap in a trailing-arm rear and move its points by path; A-arm tools say so', () => {
  const tests = readTests();
  const p = applyChanges(defaultProfile(), [{ path: 'designs.rear', value: designOnly(trailingDesign) }]);
  assert.equal(p.designs.rear.arch, 'trailing-links');
  assert.deepEqual(movedPoints(defaultProfile(), p), { rear: [{ key: 'layout', from: 'aarm', to: 'trailing-links' }] });
  const q = applyChanges(p, [{ path: 'designs.rear.pts.link2I.z', by: 0.5 }]);
  assert.equal(q.designs.rear.pts.link2I[2], trailingDesign.pts.link2I[2] + 0.5);
  assert.notEqual(evaluateCar(q, tests, { metrics: ['steer-rear'] }).metrics[0].value, evaluateCar(p, tests, { metrics: ['steer-rear'] }).metrics[0].value);
  assert.throws(() => applyChanges(p, [{ op: 'fitTieRod', axle: 'rear' }]), /trailing arm; move its points by path/);
  assert.throws(() => applyChanges(p, [{ op: 'variable', axle: 'rear', id: 'lz', by: 1 }]), /trailing arm/);
  assert.throws(() => optimizeCar(p, 'rear'), /trailing arm/);
  assert.throws(() => carOptimizer(p, tests, { objective: [{ metric: 'steer-rear', kind: 'minimize', tol: 0.25 }], variables: [{ axle: 'rear', id: 'lz' }] }), /trailing arm/);
  const run = carOptimizer(p, tests, { objective: [{ metric: 'steer-rear', kind: 'minimize', tol: 0.25 }], variables: [{ path: 'designs.rear.pts.link1I.z', range: 1 }], checks: 'ignore', maxEvals: 30 });
  while (!run.tick(200).done);
  const r = run.result();
  assert.ok(r.terms[0].after <= r.terms[0].before);
  // the pages can load one: a load request says the rear's layout changes
  let req = null;
  const live = { store: { get: () => ({ name: 'Trailing', profile: p }) }, current: () => ({ profile: defaultProfile() }), pages: () => 1, requestLoad: (r) => (req = r) };
  loadRequest(live, 'x');
  assert.deepEqual(req.summary.moved.filter((m) => m.key === 'layout'), [{ axle: 'rear', key: 'layout', from: 'aarm', to: 'trailing-links' }]);
});

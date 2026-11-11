import assert from 'node:assert/strict';
import { test } from 'node:test';
import K from '../src/engine/kin.js';
import * as Trailing from '../src/engine/trailingArm.js';
import { DEFAULTS, SIM_DEF, VEH_DEF } from '../src/lib/constants.js';
import { designFile, designOnly, maxMove, pointMoves, readDesign } from '../src/lib/designs.js';
import { profileFile, readProfile, sameProfile } from '../src/lib/profiles.js';
import { architectureOf, pointKeys } from '../src/lib/suspensionArchitecture.js';
import { modelMembers, solveModelFraction, solveModelTravel } from '../src/lib/suspensionModel.js';
import { buildModel, currentState, fitTires, fracForTravel, groundGap, mirrorState, rideFacts, rollCenter, seriesOf, stateAtTravel, staticFrac, wheelTravel } from '../src/lib/geometry.js';
import { checkLimit, checkSag, checkWidth } from '../src/lib/checks.js';
import { defaultProfile } from '../src/lib/evaluate.js';
import { buildCar } from '../src/lib/compare.js';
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

test('design formats: cross-architecture point moves are explicitly incomparable', () => {
  const changed = structuredClone(trailingDesign); changed.pts.link2I[2] += 0.5;
  assert.deepEqual(pointMoves(trailingDesign, changed), [{ key: 'link2I', d: [0, 0, 0.5] }]);
  near(maxMove(trailingDesign, changed), 0.5);
  assert.throws(() => pointMoves(DEFAULTS.rear, trailingDesign), /not comparable/);
});

test('profile formats: experimental v2 files round trip, while shared-profile readers reject them explicitly', () => {
  const profile = mixedProfile(), file = JSON.parse(profileFile('Prototype', profile));
  assert.equal(file.version, 2);
  const read = readProfile(file, { experimental: true });
  assert.ok(sameProfile(read, readProfile(read, { experimental: true })));
  assert.deepEqual(read.designs.rear.pts, profile.designs.rear.pts);
  assert.throws(() => readProfile(file), /not yet by the live editor or shared profiles/);
  assert.throws(() => readProfile({ ...file, version: 3 }, { experimental: true }), /Unsupported file version/);
  assert.throws(() => readProfile({ ...file, version: 1 }, { experimental: true }), /requires version 2/);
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
  const profile = readProfile(mixedProfile(), { experimental: true });
  assert.match(buildCar(profile, SIM_DEF).error, /not yet/);
  const car = buildCar(profile, SIM_DEF, undefined, { experimental: true });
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

test('release boundary: rejected trailing imports and car loads leave live designs, undo and storage untouched', async () => {
  const data = new Map(), writes = [];
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => { writes.push(k); data.set(k, v); } } });
  globalThis.requestAnimationFrame ??= (f) => setTimeout(() => f(performance.now()), 0);
  const { useStore } = await import('../src/state/store.js');
  const before = useStore.getState(), snapshot = JSON.stringify({ geo: before.geo, veh: before.veh, hist: before.hist }), n = writes.length;
  assert.match(before.importDesign('rear', designFile('rear', 'Prototype', trailingDesign)), /not yet/);
  assert.equal(before.loadCar(VEH_DEF, { front: DEFAULTS.front, rear: trailingDesign }).ok, false);
  const after = useStore.getState();
  assert.equal(JSON.stringify({ geo: after.geo, veh: after.veh, hist: after.hist }), snapshot);
  assert.equal(writes.length, n, 'no experimental data written into legacy storage');
});

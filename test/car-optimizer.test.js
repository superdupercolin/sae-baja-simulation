// The whole-car optimizer (lib/carOptimizer): it lowers the objective's score, holds hard limits and design checks,
// repairs a failing check, gives back changes that reproduce its car, refuses bad variables, and leaves a car alone when
// nothing is better. profileMetrics' `need` computes the same numbers as a full run. Jobs (server/jobs.js) keep their
// results across a restart and fail the ones a restart interrupted.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { carOptimizer, readCarVariables } from '../src/lib/carOptimizer.js';
import { COMPARE_GROUPS, profileMetrics } from '../src/lib/compare.js';
import { applyChanges, defaultProfile, evaluateCar, readTests } from '../src/lib/evaluate.js';
import { openProfiles } from '../server/db.js';
import { createJobs } from '../server/jobs.js';

const car = defaultProfile(), tests = readTests();
const ROWS = COMPARE_GROUPS.flatMap((g) => g.rows);
// a run to its end, or stopped after `seconds`
const runFor = (r, seconds) => { const end = Date.now() + seconds * 1000; let p; do p = r.tick(500); while (!p.done && Date.now() < end); return p.done ? r.result() : r.stop(); };
const values = (p, ids) => { const m = profileMetrics(p, tests); return ids.map((id) => ROWS.find((r) => r.id === id).get(m)); };

test('car optimizer: a lower score inside the hard limits, and changes that reproduce the car', () => {
  const objective = { terms: [
    { metric: 'rollgrad', kind: 'minimize', tol: 0.5, priority: 'high' },
    { metric: 'travel-front', kind: 'min', goal: 10, tol: 0.2, hard: true },
    { metric: 'travel-rear', kind: 'min', goal: 11.5, tol: 0.2, hard: true },
  ] };
  const r = runFor(carOptimizer(car, tests, { objective, variables: [{ axle: 'front', id: 'lz' }, { axle: 'rear', id: 'lz' }, { path: 'designs.front.prog', min: 1, max: 3 }] }), 8);
  assert.ok(r.improved && r.score.after < r.score.before, `score ${r.score.before} -> ${r.score.after}`);
  assert.deepEqual(r.broken.after, []);
  assert.notEqual(r.status.after, 'crit');
  assert.ok(r.terms.every((t) => !t.hard || t.met));
  // the changes alone make the same car, with the same numbers
  const again = applyChanges(car, r.changes);
  assert.deepEqual(again.designs, r.profile.designs);
  const ids = ['rollgrad', 'travel-front', 'travel-rear'];
  assert.deepEqual(values(again, ids), values(r.profile, ids));
  const e = evaluateCar(again, tests, { metrics: ['rollgrad'] });
  assert.ok(Math.abs(e.metrics[0].value - r.terms[0].after) < 1e-4);
  // geometry moves come back as points; the progression as its setting
  assert.ok(r.changes.some((c) => /^designs\.(front|rear)\.pts\./.test(c.path)));
  assert.ok(r.variables.find((v) => v.path === 'designs.front.prog').to >= 1);
});

test('car optimizer: a failing design check is repaired when a variable can reach it', () => {
  const broken = applyChanges(car, [{ path: 'designs.rear.pts.lbj.z', by: 1 }]); // 4.2° of bump steer: fails
  const r = runFor(carOptimizer(broken, tests, { objective: { terms: [{ metric: 'weight', kind: 'max', goal: 700, tol: 10 }] },
    variables: [{ path: 'designs.rear.pts.tri.z', range: 2 }] }), 8);
  assert.ok(r.broken.before.includes('steer-rear'));
  assert.deepEqual(r.broken.after, []);
  assert.ok(evaluateCar(applyChanges(broken, r.changes), tests, { metrics: ['steer-rear'] }).metrics[0].state !== 'crit');
  // with checks ignored, nothing asks it to move
  const off = runFor(carOptimizer(broken, tests, { objective: { terms: [{ metric: 'weight', kind: 'max', goal: 700, tol: 10 }] },
    variables: [{ path: 'designs.rear.pts.tri.z', range: 2 }], checks: 'ignore' }), 20);
  assert.equal(off.improved, false);
  assert.deepEqual(off.changes, []);
});

test('car optimizer: nothing better leaves the car as it was; bad variables are refused', () => {
  const r = runFor(carOptimizer(car, tests, { objective: { terms: [{ metric: 'weight', kind: 'max', goal: 700, tol: 10 }] }, variables: [{ path: 'designs.rear.prog', min: 1, max: 3 }] }), 20);
  assert.equal(r.improved, false);
  assert.deepEqual(r.changes, []);
  assert.deepEqual(r.profile, car);
  assert.equal(r.stopped, 'settled', 'a small search settles before its time is up');

  const refuse = (vars, re) => assert.throws(() => readCarVariables(car, vars), re);
  refuse([], /give a list/);
  refuse([{ axle: 'front', id: 'nope' }], /unknown optimizer variable/);
  refuse([{ id: 'lz' }], /needs axle/);
  refuse([{ axle: 'rear', id: 'lz' }, { axle: 'rear', id: 'lz' }], /listed twice/);
  refuse([{ path: 'vehicle.driveAxle', range: 1 }], /not a number setting/);
  refuse([{ path: 'vehicle.weight' }], /needs range/);
  refuse([{ path: 'designs.front.prog', min: 2, max: 3 }], /must contain it/);
  refuse(Array.from({ length: 11 }, (_, i) => ({ path: 'vehicle.weight', range: i + 1 })), /at most 10/);
  // a range is cut to the setting's own limits; gear teeth are whole numbers; a point's coordinate is a setting
  const [prog, teeth, z] = readCarVariables(car, [{ path: 'designs.front.prog', range: 5 }, { path: 'drive.settings.g2', range: 3 }, { path: 'designs.front.pts.ubj.z', range: 1 }]);
  assert.deepEqual([prog.lo, prog.hi], [1, 4]);
  assert.equal(teeth.integer, true);
  assert.equal(z.base, car.designs.front.pts.ubj[2]);
  assert.throws(() => carOptimizer(car, tests, { objective: { terms: [] }, variables: [{ axle: 'rear', id: 'lz' }] }), /objective/);
});

test('profileMetrics need: only what is asked for is computed, and it is the same', () => {
  const full = profileMetrics(car, tests);
  for (const ids of [['rollgrad'], ['t100', 'steepest'], ['shockforce-front'], ['load-shock-rear', 'loadtest-front'], ['dropg', 'gearcheck', 'landing']]) {
    const m = profileMetrics(car, tests, { need: ids });
    for (const id of ids) {
      const r = ROWS.find((x) => x.id === id);
      assert.deepEqual(r.check ? r.check(m) : r.get(m), r.check ? r.check(full) : r.get(full), `${id} with need ${ids}`);
    }
    // the checks are always there
    assert.deepEqual(m.axle.rear.steer, full.axle.rear.steer);
  }
  const lean = profileMetrics(car, tests, { need: ['rollgrad'] });
  assert.equal(lean.t100, null, 'event times left out');
  assert.equal(lean.axle.front.loads, null, 'link loads left out');
  assert.ok(full.axle.front.loads.shock.peak > 0 && full.axle.front.loads.shock.test, 'a peak and the test it happens in');
});

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'baja-jobs-'));
after(() => fs.rmSync(dir, { recursive: true, force: true }));

test('jobs: a result outlives a restart; a job a restart interrupted is failed', async () => {
  const file = path.join(dir, 'jobs.db');
  let store = openProfiles(file), jobs = createJobs(store);
  const j = jobs.start({ kind: 'optimize-car', request: { what: 'test' }, input: { profile: car, tests, objective: { terms: [{ metric: 'rollgrad', kind: 'minimize', tol: 0.5 }] }, variables: [{ path: 'designs.rear.prog', min: 1, max: 3 }], checks: 'pass', seconds: 5 } });
  assert.equal(j.status, 'running');
  const done = await jobs.wait(j.id, 30000);
  assert.equal(done.status, 'done');
  assert.ok(done.result.improved);
  store.putJob({ id: 'stuck', kind: 'optimize-car', status: 'running', request: {}, at: Date.now() });
  store.close();

  store = openProfiles(file); jobs = createJobs(store);
  assert.deepEqual(jobs.get(j.id).result.score, done.result.score, 'read back from the database');
  assert.equal(jobs.get('stuck').status, 'failed');
  assert.match(jobs.get('stuck').error, /server stopped/);
  assert.ok(jobs.list().some((x) => x.id === j.id && x.improved));
  assert.equal(jobs.cancel('stuck'), null, 'a finished job can\'t be cancelled');
  store.close();
});

test('car optimizer: an every-test limit as a hard term keeps the shock off its bump stop in every test', () => {
  // a softer front spring in a 2.5 ft drop bottoms out
  const soft = applyChanges(car, [{ path: 'designs.front.prog', value: 1.2 }]), high = { ...tests, H: 2.5 };
  const objective = { terms: [{ metric: 'bottomout-front', kind: 'max', goal: 88, tol: 2, hard: true }, { metric: 'rollgrad', kind: 'minimize', tol: 1 }] };
  const r = runFor(carOptimizer(soft, high, { objective, variables: [{ path: 'designs.front.prog', min: 1, max: 3 }] }), 20);
  assert.ok(r.terms[0].before > 100 && r.broken.before.includes('bottomout-front'), `stroke used ${r.terms[0].before}%`);
  assert.ok(r.terms[0].met && r.terms[0].after <= 88, `stroke used ${r.terms[0].after}%`);
  assert.deepEqual(r.broken.after, []);
  assert.equal(r.statusBy.front, 'good');
});

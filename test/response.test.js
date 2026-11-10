import assert from 'node:assert/strict';
import { test } from 'node:test';
import { response } from '../src/engine/response.js';
import { DEFAULTS, SIM_DEF, VEH_DEF } from '../src/lib/constants.js';
import { buildModel } from '../src/lib/geometry.js';
import { playbackFrame, runSims } from '../src/lib/sims.js';
const models = Object.fromEntries(['front', 'rear'].map(a => [a, buildModel(DEFAULTS[a], 0)]));
const sims = runSims(DEFAULTS, models, VEH_DEF, SIM_DEF);
const v = { W: VEH_DEF.weight, fpct: VEH_DEF.fpct, wb: VEH_DEF.wb, cgh: VEH_DEF.cgh };
const p = { ...SIM_DEF, kt: VEH_DEF.kt, Wu: { front: VEH_DEF.wuF, rear: VEH_DEF.wuR }, track: { front: 2 * models.front.sw0.s0.cp[1], rear: 2 * models.rear.sw0.s0.cp[1] } };
const near = (a, b, tol = 1e-5) => assert.ok(Math.abs(a - b) < tol, `${a} vs ${b}`);

test('static holds equilibrium, zero travel and one g for the full timeline', () => {
  const r = sims.scenarios.static;
  for (const n of r.chassisLoad) near(n, 1);
  for (const channel of Object.values(r.wheelTravel)) for (const s of channel) near(s, 0);
  near(r.tireLoad.fl.at(-1), v.W * v.fpct / 200);
  near(r.tireLoad.rl.at(-1), v.W * (1 - v.fpct / 100) / 2);
});

test('bump response is symmetric and roll input separates left/right loads and camber', () => {
  const bump = sims.scenarios.heave, roll = sims.scenarios.roll;
  assert.deepEqual(bump.wheelTravel.fl, bump.wheelTravel.fr);
  assert.ok(Math.max(...bump.wheelTravel.fl) > 0.5);
  assert.ok(Math.min(...bump.wheelTravel.fl) < -0.1, 'rebound');
  assert.ok(Math.max(...roll.roll) > 0.01);
  assert.ok(roll.tireLoad.fl.some((f, i) => Math.abs(f - roll.tireLoad.fr[i]) > 10));
  assert.ok(roll.camber.fl.some((f, i) => Math.abs(f - roll.camber.fr[i]) > 1));
  for (const r of [bump, roll]) for (const f of Object.values(r.tireLoad)) assert.ok(f.every(x => x >= 0));
});

test('braking settles toward longitudinal weight transfer and nose-down pitch', () => {
  const r = sims.scenarios.brake;
  const shift = v.W * v.cgh * p.brake / v.wb / 2;
  near(r.tireLoad.fl.at(-1), v.W * v.fpct / 200 + shift, 1);
  near(r.tireLoad.rl.at(-1), v.W * (1 - v.fpct / 100) / 2 - shift, 1);
  near(r.chassisLoad.at(-1), Math.hypot(1, p.brake), 0.01);
  assert.ok(r.pitch.at(-1) < 0);
  const zero = response('brake', v, sims.ax, { ...p, brake: 0 });
  zero.forEach(s => { near(s.nz, 1); near(s.pitch, 0); });
});

test('road response converges under timestep refinement and zero input stays at rest', () => {
  const coarse = response('heave', v, sims.ax, p, 0.001);
  const fine = response('heave', v, sims.ax, p, 0.0005);
  near(Math.max(...coarse.map(s => s.travel[0])), Math.max(...fine.map(s => s.travel[0])), 0.01);
  near(Math.max(...coarse.map(s => s.nz)), Math.max(...fine.map(s => s.nz)), 0.01);
  response('roll', v, sims.ax, { ...p, roadHeight: 0 }).forEach(s => { near(s.nz, 1); near(s.roll, 0); });
});

test('every response produces a finite playback frame on its seconds timeline', () => {
  for (const [kind, r] of Object.entries(sims.scenarios)) {
    const frame = playbackFrame(kind, r.t[Math.floor(r.t.length / 2)], sims, DEFAULTS, models, VEH_DEF, SIM_DEF);
    assert.ok(frame.cur.front.L);
    assert.ok(frame.xform([0, 0, 0]).every(Number.isFinite), kind);
  }
});

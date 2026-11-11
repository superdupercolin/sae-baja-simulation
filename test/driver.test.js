import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DRIVER_DEFAULTS, readDriver, seatedDriver } from '../src/lib/driver.js';

test('driver CG translates with the seat and moves down and rearward with recline', () => {
  const base = seatedDriver(DRIVER_DEFAULTS);
  const moved = seatedDriver({ ...DRIVER_DEFAULTS, seatX: 25, seatZ: 15 });
  for (let i = 0; i < 3; i++) assert.ok(Math.abs(moved.cg[i] - base.cg[i] - [5, 0, 3][i]) < 1e-10);
  const upright = seatedDriver({ ...DRIVER_DEFAULTS, recline: 0 });
  const reclined = seatedDriver({ ...DRIVER_DEFAULTS, recline: 45 });
  assert.ok(reclined.cg[0] < upright.cg[0]);
  assert.ok(reclined.cg[2] < upright.cg[2]);
  for (const driver of [base, moved, upright, reclined]) {
    assert.ok(driver.bounds.every(p => p.every(Number.isFinite) && p[1] === 0));
    for (const i of [0, 2]) {
      assert.ok(driver.cg[i] >= Math.min(...driver.bounds.map(p => p[i])));
      assert.ok(driver.cg[i] <= Math.max(...driver.bounds.map(p => p[i])));
    }
  }
  assert.deepEqual(readDriver({ show: 'yes', seatX: NaN, seatZ: -1, recline: 90 }), DRIVER_DEFAULTS);
});

test('driver illustration settings never modify vehicle mass, CG, or simulation results', async () => {
  globalThis.requestAnimationFrame = () => 1;
  const { useStore } = await import('../src/state/store.js');
  const { useDriver } = await import('../src/state/driver.js');
  const { veh, sims } = useStore.getState();
  useDriver.getState().update({ show: true, seatX: 35, seatZ: 18, recline: 40 });
  assert.equal(useStore.getState().veh, veh);
  assert.equal(useStore.getState().sims, sims);
  useDriver.getState().reset();
  assert.equal(useDriver.getState().settings.show, true);
});

// The car on screen as the page sends it to the server (state/live), which agents read as "current".
import assert from 'node:assert/strict';
import { test } from 'node:test';

test('moving a car\'s own seat, or resetting it, sends the car on screen again; this browser\'s seat is not part of a car', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const sent = [], listen = { addEventListener() {} };
  const stub = { fetch: async (url, { body } = {}) => { if (url === '/api/current') sent.push(JSON.parse(body).profile.seat?.seatX ?? null); return { ok: false, status: 404, json: async () => ({}), text: async () => '' }; },
    requestAnimationFrame: () => 1, window: listen, document: { ...listen, visibilityState: 'visible' }, location: new URL('http://127.0.0.1/'), EventSource: undefined };
  for (const [k, value] of Object.entries(stub)) Object.defineProperty(globalThis, k, { configurable: true, writable: true, value });
  const { startLive } = await import('../src/state/live.js');
  const { useDriver } = await import('../src/state/driver.js');
  const { useProfiles } = await import('../src/state/profiles.js');
  const driver = () => useDriver.getState(), wait = () => t.mock.timers.tick(2000);
  startLive();
  wait();
  driver().update({ seatX: 22 });
  wait();
  assert.deepEqual(sent, [null]);
  useProfiles.getState().loadTemplate('wishbone-engine-inside');
  wait();
  driver().update({ seatX: 27 });
  wait();
  driver().update({ show: false });
  wait();
  driver().reset();
  wait();
  assert.deepEqual(sent, [null, 26, 27, 26]);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SCENARIOS } from '../src/lib/scenarios.js';

// Exercise transitions without starting perpetual animation timers.
globalThis.requestAnimationFrame = () => 1;
const { useStore } = await import('../src/state/store.js');
const S = () => useStore.getState();

test('every global scenario has playback and the same four finite response channels', () => {
  for (const { value: scenario } of SCENARIOS) {
    S().setMotion(scenario);
    assert.equal(S().scenario, scenario);
    assert.equal(S().pb.kind, scenario);
    assert.equal(S().pb.on, true);
    assert.equal(S().pb.playing, false);
    const r = S().sims.scenarios[scenario];
    assert.ok(r.t.length > 1);
    for (const channel of [r.chassisLoad, ...Object.values(r.camber), ...Object.values(r.tireLoad), ...Object.values(r.wheelTravel)]) {
      assert.equal(channel.length, r.t.length);
      assert.ok(channel.every(Number.isFinite), scenario);
    }
    S().playMotion();
    assert.equal(S().pb.playing, true);
    S().playMotion();
    assert.equal(S().pb.playing, false);
  }
});

test('design travel inspection preserves the simulation scenario and clock', () => {
  S().setMotion('roll');
  S().playMotion();
  assert.equal(S().mode, 'roll');
  assert.equal(S().pb.playing, true);
  S().setMotion('drop');
  S().setTravel('front', 0.7);
  assert.equal(S().scenario, 'drop');
  assert.equal(S().pb.on, true);
  assert.equal(S().f.front, 0.7);
  S().setMotion('corner');
  S().scrubTravel(1);
  assert.equal(S().scenario, 'corner');
  assert.equal(S().pb.on, true);
  S().setMotion('roll');
  S().toRideHeight();
  assert.equal(S().scenario, 'static');
  assert.equal(S().mode, 'heave');
  assert.equal(S().playing, false);
});

test('editing pauses playback and missing simulations still allow scenario selection', () => {
  S().setMotion('corner');
  S().beginEdit('front');
  assert.equal(S().scenario, 'corner');
  assert.equal(S().pb.playing, false);
  const sims = S().sims;
  try {
    useStore.setState({ sims: { error: 'Unavailable' } });
    S().setMotion('drop');
    assert.equal(S().scenario, 'drop');
    assert.equal(S().pb.on, false);
    S().playMotion();
    assert.equal(S().playing, false);
  } finally {
    useStore.setState({ sims });
    S().toRideHeight();
  }
});

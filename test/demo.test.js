import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runnerImport } from 'vite';
import { DEMO } from '../src/lib/demo.js';
import { useCompareDrawer, useSettingsDrawer } from '../src/state/settingsDrawer.js';
import config from '../vite.config.js';

// Load the same modules with Vite's import.meta.env, without building the app or starting a server.
const demo = async (file) => (await runnerImport(`./src/${file}`, { mode: 'demo' })).module;

test('only the demo builds for a subfolder and writes to dist-demo', async () => {
  assert.equal(DEMO, false);
  assert.equal((await demo('lib/demo.js')).DEMO, true);
  for (const mode of ['demo', 'production', 'development']) {
    const { base, build } = config({ mode });
    assert.equal(base, mode === 'demo' ? './' : '/');
    assert.equal(build.outDir, mode === 'demo' ? 'dist-demo' : 'dist');
  }
});

test('a Compare request leaves Settings alone in the demo', async () => {
  const drawers = await demo('state/settingsDrawer.js');
  for (const [settings, compare, opens] of [
    [drawers.useSettingsDrawer, drawers.useCompareDrawer, false],
    [useSettingsDrawer, useCompareDrawer, true],
  ]) {
    settings.getState().setOpen(true);
    compare.getState().setOpen(true);
    assert.equal(compare.getState().open, opens);
    assert.equal(settings.getState().open, !opens);
  }
});

test('demo guides point to local controls and keep the frame rules and axle optimizer', async () => {
  const { HOWTO } = await demo('lib/howto.js');
  assert.ok(HOWTO.some((g) => g.id === 'optimize'));
  assert.ok(HOWTO.some((g) => g.steps.some((s) => s.show?.section === 'frame-rules')));
  for (const guide of HOWTO) {
    assert.ok(guide.steps.length);
    assert.doesNotMatch(JSON.stringify(guide), /profiles|compare|agent|solver|margin to yield/i);
  }
});

test('demo Resources keep the browser models without links or readouts for the solver or agent search', async () => {
  const { TOPICS, REFERENCE } = await demo('lib/assumptions.js');
  const { TERMS } = await demo('lib/glossary.js');
  const ids = TOPICS.map((t) => t.id);
  assert.ok(ids.includes('optimizer') && !ids.includes('caroptimizer'));
  for (const term of TERMS) assert.ok(ids.includes(term.ref), term.ref);
  assert.ok(!TERMS.some((t) => t.id === 'yield' || t.id === 'stiffness'));
  const frame = REFERENCE.find((r) => r.id === 'frame');
  assert.deepEqual(frame.equations.map((e) => e.name), ['Tube section', 'Driver clearance (B.3.3)']);
});

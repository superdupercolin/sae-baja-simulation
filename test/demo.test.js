import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runnerImport } from 'vite';
import { DEFAULTS, STORE_KEYS, VEH_DEF } from '../src/lib/constants.js';
import { DEMO } from '../src/lib/demo.js';
import { DRIVER_DEFAULTS } from '../src/lib/driver.js';
import { defaultProfile } from '../src/lib/evaluate.js';
import { FRAME_DEF, FRAME_KEY } from '../src/lib/frame.js';
import { templateById } from '../src/lib/templates.js';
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

globalThis.requestAnimationFrame ??= () => 0;
// The demo's stores for a browser with these saves. runnerImport loads a module graph afresh, so one entry module
// brings the stores that share it.
// refuses(key, value): a write the browser turns down (storage full). `saves`: what is kept as the page opens, before any
// reset below saves more.
const visit = async (saves = {}, refuses = () => false) => {
  const kept = new Map(Object.entries(saves).map(([k, v]) => [k, JSON.stringify(v)])), before = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, writable: true, value: { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => { if (refuses(k, v)) throw new Error('storage full'); kept.set(k, v); }, removeItem: (k) => kept.delete(k) } });
  try {
    const all = await demo('../test/fixtures/demo-stores.js');
    const opening = Object.fromEntries([...kept].map(([k, v]) => [k, JSON.parse(v)]));
    all.useStore.getState().resetDesign('rear');
    all.useStore.getState().resetDesign('front');
    const reset = all.currentProfile();
    all.useFrame.getState().resetFrame();
    return { ...all, reset, resetFrame: all.currentProfile(), saves: opening };
  } finally { if (before) Object.defineProperty(globalThis, 'localStorage', before); else delete globalThis.localStorage; }
};

test('the demo keeps both differential settings from a saved drivetrain', async () => {
  const saved = { axle: 'locking', axleLocked: true };
  const { opened } = await visit({ 'baja-drivetrain-v1': saved });
  assert.deepEqual(opened.drive.settings, { ...defaultProfile().drive.settings, ...saved });
});

test('the demo opens with the engine inside the frame, and its resets go back to that car', async () => {
  const inside = templateById('wishbone-engine-inside').profile, seen = { ...VEH_DEF };
  for (const [who, saves] of [['a first visit', {}], ['back, nothing changed', { [STORE_KEYS.veh]: seen, 'baja-driver-view-v2': { ...DRIVER_DEFAULTS, show: false } }]]) {
    const v = await visit(saves);
    assert.deepEqual(v.opened, inside, who);
    assert.deepEqual(v.reset, inside, `${who}, both designs reset`);
    assert.deepEqual(v.resetFrame, inside, `${who}, the frame too`);
    assert.equal(v.useDriver.getState().settings.show, who === 'a first visit', 'the driver stays as they had it');
    assert.deepEqual(v.baselineSource({ ...v.useStore.getState(), compare: { rear: 'default' }, candidate: null }, 'rear').g, inside.designs.rear, 'the Default design comparison');
    // and on the next visit, with one point moved: that alone was saved since
    assert.equal(v.saves['baja-demo-car'], true);
    assert.equal(FRAME_KEY in v.saves, false);
    const geo = structuredClone(v.useStore.getState().geo);
    geo.front.pts.tri[2] += 0.25;
    const again = await visit({ ...v.saves, [STORE_KEYS.geo]: geo });
    assert.equal(again.opened.vehicle.wb, inside.vehicle.wb);
    assert.deepEqual(again.opened.frame, inside.frame);
    assert.equal(again.opened.designs.front.pts.tri[2], geo.front.pts.tri[2]);
    assert.deepEqual(again.reset, inside);
  }
});

test('a demo visitor who had changed the built-in car keeps it whole', async () => {
  const moved = structuredClone(DEFAULTS), frame = structuredClone(FRAME_DEF);
  moved.rear.pts.tri[2] += 0.25;
  frame.types.primary.od += 0.125;
  for (const [what, saves] of [['a design', { [STORE_KEYS.geo]: moved }], ['the vehicle', { [STORE_KEYS.veh]: { ...VEH_DEF, weight: 580 } }], ['the frame', { [FRAME_KEY]: frame }]]) {
    const v = await visit(saves);
    assert.equal(v.opened.vehicle.wb, VEH_DEF.wb, what);
    assert.equal(v.opened.vehicle.weight, what === 'the vehicle' ? 580 : VEH_DEF.weight);
    assert.equal(v.opened.designs.rear.pts.tri[2], (what === 'a design' ? moved : DEFAULTS).rear.pts.tri[2], what);
    assert.deepEqual(v.opened.frame, what === 'the frame' ? frame : FRAME_DEF, what);
    assert.equal('seat' in v.opened, false);
    assert.deepEqual(v.reset.designs, defaultProfile().designs, `${what}: resets are the built-in car's`);
    assert.deepEqual(v.resetFrame.frame, FRAME_DEF);
  }
});

test('a demo visitor who had moved only the seat keeps it, and the built-in car', async () => {
  const seat = { ...DRIVER_DEFAULTS, seatX: 22.5, recline: 24 };
  for (const key of ['baja-driver-view-v2', 'baja-driver-view-v1']) {
    const saves = { [STORE_KEYS.veh]: { ...VEH_DEF }, [key]: seat }, v = await visit(saves);
    assert.equal(v.opened.vehicle.wb, VEH_DEF.wb, key);
    assert.deepEqual([v.useDriver.getState().settings.seatX, v.useDriver.getState().settings.recline], [22.5, 24], key);
    assert.deepEqual(v.saves[key], seat, key);
    assert.equal('baja-demo-car' in v.saves, false, key);
  }
  // a driver setting that isn't the seat doesn't hold the car back
  const tall = await visit({ [STORE_KEYS.veh]: { ...VEH_DEF }, 'baja-driver-view-v2': { ...DRIVER_DEFAULTS, size: 'p95m' } });
  assert.equal(tall.opened.vehicle.wb, templateById('wishbone-engine-inside').profile.vehicle.wb);
  assert.equal(tall.useDriver.getState().settings.size, 'p95m');
});

test('a browser that can\'t save the move keeps the built-in car whole, and moves on a later visit', async () => {
  const inside = templateById('wishbone-engine-inside').profile;
  const saves = { [STORE_KEYS.veh]: { ...VEH_DEF }, 'baja-driver-view-v2': { ...DRIVER_DEFAULTS, size: 'p95m' } };
  for (const stuck of Object.keys(saves)) {
    const v = await visit(saves, (k, value) => k === stuck && value !== JSON.stringify(saves[k]));
    assert.equal(v.opened.vehicle.wb, VEH_DEF.wb, stuck);
    assert.equal(v.useDriver.getState().settings.seatX, DRIVER_DEFAULTS.seatX, stuck);
    assert.deepEqual((await visit(v.saves)).opened, inside, stuck);
  }
  // only the mark refused: the next visit still has this car
  const v = await visit(saves, (k) => k === 'baja-demo-car');
  assert.deepEqual(v.opened, inside);
  assert.deepEqual((await visit(v.saves)).opened, inside);
});

test('the full app opens with the built-in car', async () => {
  const { START } = await import('../src/state/startCar.js');
  assert.equal(START.designs, DEFAULTS);
  assert.equal(START.frame, FRAME_DEF);
  assert.deepEqual([START.vehicle, START.seat], [null, undefined]);
});

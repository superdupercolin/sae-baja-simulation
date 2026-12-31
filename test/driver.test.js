import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULTS, VEH_DEF } from '../src/lib/constants.js';
import { DRIVER_DEFAULTS, DRIVER_SIZES, driverSize, readDriver, seatedDriver } from '../src/lib/driver.js';
import { FRAME_DEF, placeFrame } from '../src/lib/frame.js';

test('driver CG translates with the seat and moves down and rearward with recline', () => {
  const base = seatedDriver(DRIVER_DEFAULTS);
  const moved = seatedDriver({ ...DRIVER_DEFAULTS, seatX: 25, seatZ: 19 });
  for (let i = 0; i < 3; i++) assert.ok(Math.abs(moved.cg[i] - base.cg[i] - [5, 0, 3][i]) < 1e-10);
  const upright = seatedDriver({ ...DRIVER_DEFAULTS, recline: 0 });
  const reclined = seatedDriver({ ...DRIVER_DEFAULTS, recline: 45 });
  assert.ok(reclined.cg[0] < upright.cg[0]);
  assert.ok(reclined.cg[2] < upright.cg[2]);
  for (const driver of [base, moved, upright, reclined]) {
    assert.ok(driver.bounds.every(p => p.every(Number.isFinite)));
    assert.ok(Math.abs(driver.cg[1]) < 1e-9, 'left and right mirror each other');
    for (const i of [0, 2]) {
      assert.ok(driver.cg[i] >= Math.min(...driver.bounds.map(p => p[i])));
      assert.ok(driver.cg[i] <= Math.max(...driver.bounds.map(p => p[i])));
    }
  }
  assert.deepEqual(readDriver({ show: 'yes', seatX: NaN, seatZ: -1, recline: 90 }), DRIVER_DEFAULTS);
});

test('the driver is shown by default; a v1 save keeps its seat but not its show: false', async () => {
  const { readDriverView } = await import('../src/state/driver.js');
  assert.equal(DRIVER_DEFAULTS.show, true);
  const from = (saves) => readDriverView((key, fallback) => saves[key] ?? fallback);
  assert.deepEqual(from({}), DRIVER_DEFAULTS);
  assert.deepEqual(from({ 'baja-driver-view-v1': { show: false, seatX: 27, seatZ: 19, recline: 30 } }), { ...DRIVER_DEFAULTS, show: true, seatX: 27, seatZ: 19, recline: 30 });
  // turned off since: the v2 save is the one read
  assert.equal(from({ 'baja-driver-view-v1': { show: true }, 'baja-driver-view-v2': { ...DRIVER_DEFAULTS, show: false } }).show, false);
});

test('a v2 save from before sizes reads with the default size; a size is kept, a bad one falls back; reset keeps it', async () => {
  const { readDriverView, useDriver } = await import('../src/state/driver.js');
  const from = (saves) => readDriverView((key, fallback) => saves[key] ?? fallback);
  const old = { show: false, seatX: 27, seatZ: 19, recline: 30 };
  assert.deepEqual(from({ 'baja-driver-view-v2': old }), { ...DRIVER_DEFAULTS, ...old });
  assert.equal(DRIVER_DEFAULTS.size, 'p95m');
  assert.deepEqual(from({ 'baja-driver-view-v2': { ...old, size: 'custom', stature: 66, weight: 150 } }), { ...DRIVER_DEFAULTS, ...old, size: 'custom', stature: 66, weight: 150 });
  const bad = from({ 'baja-driver-view-v2': { ...old, size: 'giant', stature: 120, weight: -5 } });
  assert.deepEqual([bad.size, bad.stature, bad.weight], [DRIVER_DEFAULTS.size, DRIVER_DEFAULTS.stature, DRIVER_DEFAULTS.weight]);
  // a preset's stature and weight are the preset's, whatever custom values the save holds
  assert.deepEqual(driverSize({ size: 'p5f', stature: 66, weight: 150 }), { key: 'p5f', ...DRIVER_SIZES.p5f });
  assert.deepEqual(driverSize({ size: 'custom', stature: 66, weight: 150 }), { key: 'custom', label: 'Custom', stature: 66, weight: 150 });
  useDriver.getState().update({ show: false, size: 'p5f', seatX: 35, recline: 40 });
  useDriver.getState().reset();
  const after = useDriver.getState().settings;
  assert.deepEqual([after.show, after.size, after.seatX, after.recline], [false, 'p5f', DRIVER_DEFAULTS.seatX, DRIVER_DEFAULTS.recline]);
  useDriver.getState().update({ ...DRIVER_DEFAULTS });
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

for (const size of ['p95m', 'p50m', 'p5f']) test(`the default seat holds the ${size} driver: seat on the floor rails, nothing under the floor, feet in the cockpit`, () => {
  const { shapes, cg, joints, segments } = seatedDriver({ ...DRIVER_DEFAULTS, size });
  // the lower frame rails run between the lower arms' inner pivots, rear axle's front pivot to front axle's rear pivot
  const rail = Math.min(DEFAULTS.rear.pts.lcaF[2], DEFAULTS.front.pts.lcaR[2]);
  // ahead: the front box's points D
  const placed = placeFrame(FRAME_DEF, DEFAULTS, VEH_DEF.wb);
  const front = Math.min(...placed.nodes.filter((n) => /^D[LR]$/.test(n.point || '')).map((n) => n.xyz[0]));
  // behind: the rear roll hoop, A up to B in side view (the rear arms' front pivots are on it)
  const node = (id) => FRAME_DEF.nodes.find((n) => n.id === id), A = node('AL'), B = node('BL');
  const hoopX = (z) => A.x + (B.x - A.x) * (z - A.z) / (B.z - A.z);
  const low = (part) => Math.min(...shapes.filter((s) => s.part === part).flatMap((s) => s.points.map((p) => p[2])));
  const seat = shapes.find((s) => s.part === 'seat').points.map((p) => p[2]);
  assert.ok(Math.abs(Math.min(...seat) - rail) < 1, `seat bottom ${Math.min(...seat).toFixed(1)} in, rails ${rail} in`);
  for (const part of ['body', 'head', 'arm']) assert.ok(low(part) >= rail, `${part} under the floor: ${low(part).toFixed(1)} in`);
  const pts = shapes.flatMap((s) => s.points);
  assert.ok(pts.every((p) => p[0] > hoopX(p[2])), 'ahead of the rear roll hoop');
  // the shoes' clearance to the cage is the frame rules' (B.3.3); here the toes are behind points D (B.3.2.10)
  assert.ok(joints.toe[0] < front, `toes ${joints.toe[0].toFixed(1)} in, points D ${front.toFixed(1)} in`);
  assert.ok(segments.filter((g) => g.name !== 'foot').every((g) => Math.max(g.a[0] + g.ra, g.b[0] + g.rb) < front), 'behind points D');
  assert.ok(cg[2] > rail && cg[0] > hoopX(cg[2]) && cg[0] < front);
});

test('the helmet is one size for every driver: its width and height are the settings\', its crown 1.75 in over the head', () => {
  for (const size of ['p95m', 'p5f']) {
    const { segments, joints } = seatedDriver({ ...DRIVER_DEFAULTS, size, recline: 0 });
    const helmet = segments.find((g) => g.part === 'helmet');
    assert.equal(helmet.ra, DRIVER_DEFAULTS.helmetWidth / 2);
    assert.ok(Math.abs(helmet.b[2] + helmet.rb - joints.helmet[2]) < 1e-9, 'its top is the helmet joint');
    assert.ok(Math.abs(joints.helmet[2] - (helmet.a[2] - helmet.ra) - DRIVER_DEFAULTS.helmetHeight) < 1e-9, 'crown to chin bar');
  }
  const big = seatedDriver({ ...DRIVER_DEFAULTS, helmetWidth: 12, helmetHeight: 13 }).segments.find((g) => g.part === 'helmet');
  assert.equal(big.ra, 6);
  // the top stays where the head puts it; a helmet narrower than tall is round
  const base = seatedDriver(DRIVER_DEFAULTS).joints.helmet;
  assert.deepEqual(seatedDriver({ ...DRIVER_DEFAULTS, helmetWidth: 12, helmetHeight: 13 }).joints.helmet, base);
  const round = seatedDriver({ ...DRIVER_DEFAULTS, helmetWidth: 12, helmetHeight: 9 }).segments.find((g) => g.part === 'helmet');
  assert.deepEqual(round.a, round.b);
  assert.deepEqual(readDriver({ helmetWidth: 30, helmetHeight: 2 }), DRIVER_DEFAULTS);
});

test('a car that carries its own seat brings it along, and the next one gets this browser\'s back', async () => {
  const { carSeat, settingsFor, useDriver } = await import('../src/state/driver.js');
  const { currentProfile, useProfiles } = await import('../src/state/profiles.js');
  const { readProfile, sameProfile } = await import('../src/lib/profiles.js');
  const { templateById } = await import('../src/lib/templates.js');
  const state = () => useDriver.getState(), load = (id) => useProfiles.getState().loadTemplate(id);
  state().update({ ...DRIVER_DEFAULTS, seatX: 21, recline: 20, size: 'p50m' });
  const inside = templateById('wishbone-engine-inside').profile;
  assert.deepEqual(inside.seat, { seatX: 26, seatZ: 16, recline: 18 });
  load('wishbone-engine-inside');
  assert.deepEqual([state().settings.seatX, state().settings.recline, state().settings.size], [26, 18, 'p50m']);
  assert.ok(sameProfile(currentProfile(), inside), 'saved as it was loaded');
  // judged beside it, a car without a seat is measured from this browser's own
  assert.equal(settingsFor(state(), undefined).seatX, 21);
  assert.equal(settingsFor(state(), { seatX: 30, seatZ: 16, recline: 18 }).seatX, 30);
  // moved while it is on screen, the seat is the car's; Reset puts it where the car had it
  state().update({ seatX: 27 });
  assert.equal(currentProfile().seat.seatX, 27);
  state().reset();
  assert.equal(state().settings.seatX, 26);
  load('wishbone-rear-braced');
  assert.deepEqual([state().settings.seatX, state().settings.recline, carSeat(state())], [21, 20, undefined]);
  assert.equal('seat' in currentProfile(), false);
  // Undo load goes back to the car with its seat
  useProfiles.getState().restoreBefore();
  assert.equal(state().settings.seatX, 26);
  load('wishbone-rear-braced');
  state().update({ ...DRIVER_DEFAULTS });
  // a reload reads the same car's seat and this browser's own back; a broken save counts as none
  const { readCarSeat } = await import('../src/state/driver.js');
  const kept = { seat: inside.seat, own: { seatX: 21, seatZ: 16, recline: 20 } };
  assert.deepEqual(readCarSeat((key, fallback) => (key === 'baja-driver-car-seat' ? JSON.parse(JSON.stringify(kept)) : fallback)), kept);
  for (const saved of [undefined, null, {}, { seat: inside.seat }, { seat: {}, own: {} }]) assert.equal(readCarSeat((key, fallback) => saved ?? fallback), null);
  // a bad or missing seat never makes a profile unreadable
  for (const seat of [{}, [], null, 26, { seatX: 'far' }]) assert.equal('seat' in readProfile({ ...inside, seat }), false, JSON.stringify(seat));
  assert.equal(readProfile({ ...inside, seat: 'front' }).seat, undefined);
  assert.deepEqual(readProfile({ ...inside, seat: { seatX: 400 } }).seat, { seatX: 20, seatZ: 16, recline: 18 });
});

// Profiles: the whole car (vehicle, both designs, drivetrain) saved and loaded as one, and profile files. The store
// talks to a real API server (in-memory database) on a free port.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import express from 'express';
import { apiRouter } from '../server/api.js';
import { openProfiles } from '../server/db.js';
import { DEFAULTS, VEH_DEF } from '../src/lib/constants.js';
import { defaults as driveDefaults } from '../src/engine/drivetrain.js';
import { groundGap } from '../src/lib/geometry.js';
import { profileFile, readProfile, readProfileList, sameProfile } from '../src/lib/profiles.js';

globalThis.requestAnimationFrame ??= (f) => setTimeout(() => f(performance.now()), 0);
const { useStore } = await import('../src/state/store.js');
const { useDriveStore } = await import('../src/state/drive.js');
const { useProfiles, currentProfile } = await import('../src/state/profiles.js');
const S = () => useStore.getState(), D = () => useDriveStore.getState(), P = () => useProfiles.getState();

const db = openProfiles(':memory:'), app = express();
app.use('/api', apiRouter(db));
const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
globalThis.location = { href: `http://127.0.0.1:${server.address().port}/` };
after(() => { server.close(); db.close(); });
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} is not within ${tol} of ${b}`);

test('a profile file reads back as the same profile, and bad files say why', () => {
  const p = currentProfile();
  assert.equal(p.designs.front.tireDia, undefined, 'designs leave tires to the vehicle');
  assert.equal(p.vehicle.tires.front.tireDia, VEH_DEF.tires.front.tireDia);
  assert.equal(p.drive.settings.mass, undefined, 'the drivetrain keeps no vehicle values');
  const o = JSON.parse(profileFile('Test', p));
  assert.equal(o.kind, 'profile');
  assert.ok(sameProfile(readProfile(o), p));
  // key order doesn't matter
  const shuffled = { drive: p.drive, designs: { rear: p.designs.rear, front: p.designs.front }, vehicle: Object.fromEntries(Object.entries(p.vehicle).reverse()) };
  assert.ok(sameProfile(readProfile(shuffled), p));
  assert.throws(() => readProfile({ app: 'baja-suspension', design: DEFAULTS.front }), /single-axle design file/);
  assert.throws(() => readProfile({ vehicle: {}, designs: { front: DEFAULTS.front } }), /the rear design/);
  assert.throws(() => readProfile({ ...p, drive: { curve: [[1, 2]] } }), /engine curve/);
  // missing vehicle values take their defaults; a stored list drops entries that don't read
  assert.equal(readProfile({ ...p, vehicle: { weight: 700 } }).vehicle.kt, VEH_DEF.kt);
  assert.equal(readProfileList([{ id: 'a', name: 'A', profile: p }, { id: 'b', name: 'B', profile: {} }, null]).length, 1);
});

test('a bad axle value refuses a file or request, but a saved entry reads it as the default', () => {
  const bad = currentProfile();
  bad.drive.settings.axle = 'open';
  assert.throws(() => readProfile(bad), /solid, locking/);
  const [entry] = readProfileList([{ id: 'x', name: 'Odd', profile: bad }]);
  assert.equal(entry.profile.drive.settings.axle, 'solid');
});

test('the differential survives save, export, import, load and Undo load', async () => {
  const old = currentProfile();
  delete old.drive.settings.axle;
  delete old.drive.settings.axleLocked;
  assert.deepEqual(readProfile(old).drive.settings, driveDefaults);
  D().setDrive('axle', 'locking');
  D().setDrive('axleLocked', true);
  const expected = { ...driveDefaults, axle: 'locking', axleLocked: true };
  await P().saveProfile('Locked');
  const id = P().current;
  const { text } = P().exportProfile(id);
  assert.deepEqual(JSON.parse(text).profile.drive.settings, expected);
  await P().importProfile(text);
  const imported = P().list.find(p => p.id !== id);
  assert.deepEqual(imported.profile.drive.settings, expected);
  D().replaceDrive(old.drive);
  await P().loadProfile(imported.id);
  assert.deepEqual(D().settings, expected);
  P().loadTemplate('wishbone-rear-braced');
  assert.deepEqual(D().settings, driveDefaults);
  P().restoreBefore();
  assert.deepEqual(D().settings, expected);
  await P().deleteProfile(imported.id);
  await P().deleteProfile(id);
  D().replaceDrive(old.drive);
});

test('store: save, change everything, load puts the whole car back', async () => {
  const lbj = [...S().geo.rear.pts.lbj];
  assert.equal(await P().saveProfile('Baseline'), 'Saved "Baseline".');
  const id = P().current;
  assert.equal(P().changedFrom(id), false);

  S().setVeh('weight', 650);
  S().setTire('rear', 'tireDia', 25);
  S().movePoints('front', { lbj: [0, 25, 8] });
  D().setDrive('p1', 20);
  D().replaceDrive({ curve: [[2000, 15], [3500, 16]] });
  assert.equal(P().changedFrom(id), true);
  assert.equal(await P().saveProfile('baseline'), 'Saved "baseline 2".', 'names stay unique, ignoring case');
  const id2 = P().current;

  assert.equal(await P().loadProfile(id), 'Loaded "Baseline".');
  assert.equal(S().veh.weight, VEH_DEF.weight);
  assert.equal(S().veh.tires.rear.tireDia, VEH_DEF.tires.rear.tireDia);
  assert.equal(S().geo.rear.tireDia, VEH_DEF.tires.rear.tireDia, 'the design is back on the profile\'s tires');
  near(S().geo.rear.pts.lbj[2], lbj[2], 1e-6, 'rear ball joint height');
  assert.equal(S().geo.front.pts.lbj[1], DEFAULTS.front.pts.lbj[1]);
  near(groundGap(S().geo.front), 0, 0.005, 'front on the ground');
  assert.equal(D().settings.p1, driveDefaults.p1);
  assert.equal(D().curve.length, 6);
  assert.equal(P().changedFrom(id), false, 'what loaded is what was saved');
  assert.equal(S().hist.front.tag, 'profile', 'loading is one undo step per axle');

  // the setup from before the load can be put back
  assert.match(P().restoreBefore(), /Put back/);
  assert.equal(S().veh.weight, 650);
  assert.equal(S().geo.front.pts.lbj[1], 25);
  assert.equal(D().settings.p1, 20);
  assert.equal(P().changedFrom(id2), false);
  assert.equal(P().before, null);

  // files: export, then import adds it (without loading it)
  const { text } = P().exportProfile(id);
  assert.match(await P().importProfile(text), /Added "Baseline 3"/);
  assert.equal(S().veh.weight, 650, 'importing doesn\'t load');
  assert.match(await P().importProfile('{nope'), /not valid JSON/);
  assert.match(await P().importProfile('{"app":"baja-suspension","design":{}}'), /single-axle/);

  // another browser's copy of the list sees them all
  useProfiles.setState({ list: [] });
  assert.equal(await P().refresh(), '');
  assert.deepEqual(P().list.map((p) => p.name).sort(), ['Baseline', 'Baseline 3', 'baseline 2']);

  // someone else updates "Baseline"; our update of the older version is refused, theirs is kept
  const theirs = db.get(id);
  db.update(id, theirs.version, theirs.name, { ...theirs.profile, vehicle: { ...theirs.profile.vehicle, weight: 900 } });
  assert.match(await P().updateProfile(id), /changed by someone else/);
  assert.equal(db.get(id).profile.vehicle.weight, 900);
  assert.equal(P().list.find((p) => p.id === id).profile.vehicle.weight, 900, 'the list now has their version');
  assert.equal(await P().updateProfile(id), 'Updated "Baseline".', 'after seeing it, an update goes through');
  assert.equal(db.get(id).profile.vehicle.weight, 650);

  // back to the start for the other tests
  await P().loadProfile(id2);
  await P().loadProfile(id);
  for (const p of [...P().list]) await P().deleteProfile(p.id);
  assert.equal(P().list.length, 0);
  assert.equal(db.list().length, 0);
  assert.equal(P().current, null);
});

test('store: with the server down, actions say so and nothing changes', async () => {
  const href = globalThis.location.href;
  globalThis.location = { href: 'http://127.0.0.1:9/' };
  try {
    const before = currentProfile();
    assert.match(await P().saveProfile('Offline'), /Can't reach the server/);
    assert.equal(P().offline, true);
    assert.match(await P().refresh(), /Can't reach the server/);
    assert.ok(sameProfile(currentProfile(), before));
  } finally { globalThis.location = { href }; }
  assert.equal(await P().refresh(), '');
  assert.equal(P().offline, false);
});

test('store: a starting car (lib/templates) loads as an unsaved setup, and Undo load puts back what was there', async () => {
  const { TEMPLATES } = await import('../src/lib/templates.js');
  const t = TEMPLATES.find((x) => x.id === 'trailing-rear-braced');
  const before = currentProfile();
  assert.match(P().loadTemplate(t.id), /^Started from "Trailing arm, rear braced"/);
  assert.equal(S().geo.rear.arch, 'trailing-links');
  assert.ok(sameProfile(currentProfile(), t.profile), 'the template is on screen');
  assert.equal(P().current, null, 'not a saved profile');
  assert.match(P().restoreBefore(), /Put back/);
  assert.ok(sameProfile(currentProfile(), before), 'what was there is back');
  assert.equal(P().loadTemplate('nope'), 'That starting car is gone.');
});

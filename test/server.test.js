// The server's /api: profiles stored in SQLite (create, read, update with a version check, delete), validation, and
// data surviving a restart.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import express from 'express';
import { apiRouter } from '../server/api.js';
import { openProfiles } from '../server/db.js';
import { DEFAULTS, VEH_DEF } from '../src/lib/constants.js';
import { defaults as drive, defaultCurve } from '../src/engine/drivetrain.js';
import { trailingDesign } from './fixtures/trailing-arm.js';

const profile = { vehicle: VEH_DEF, designs: { front: DEFAULTS.front, rear: DEFAULTS.rear }, drive: { settings: drive, curve: defaultCurve } };

test('profiles: a car with a trailing-arm rear saves, reads back as one, and updates', async () => {
  const store = openProfiles(':memory:'), { call, close } = await serve(store);
  try {
    const created = await call('POST', '/profiles', { name: 'Keep this car', profile });
    assert.equal(created.status, 201);
    const trailing = { ...profile, designs: { ...profile.designs, rear: trailingDesign } };
    const saved = await call('POST', '/profiles', { name: 'Trailing arm', profile: trailing });
    assert.equal(saved.status, 201);
    const back = await call('GET', `/profiles/${saved.body.id}`);
    assert.equal(back.body.profile.designs.rear.arch, 'trailing-links');
    assert.deepEqual(back.body.profile.designs.rear.pts, trailingDesign.pts);
    assert.equal(back.body.profile.designs.front.arch, 'aarm');
    // an A-arm car can become one, and back
    const swapped = await call('PUT', `/profiles/${created.body.id}`, { version: created.body.version, profile: trailing });
    assert.equal(swapped.status, 200);
    assert.equal(swapped.body.profile.designs.rear.arch, 'trailing-links');
    const again = await call('PUT', `/profiles/${created.body.id}`, { version: swapped.body.version, profile });
    assert.equal(again.body.profile.designs.rear.arch, 'aarm');
    assert.equal((await call('GET', '/profiles')).body.length, 2);
  } finally { await close(); store.close(); }
});

// An API server on a free port over `store`; returns { call, close }.
async function serve(store) {
  const app = express();
  app.use('/api', apiRouter(store));
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const call = async (method, p, body, raw) => {
    const res = await fetch(base + p, { method, headers: { 'content-type': 'application/json' }, body: raw ?? (body && JSON.stringify(body)) });
    return { status: res.status, body: res.status === 204 ? null : await res.json() };
  };
  const close = () => { server.closeAllConnections(); return new Promise((r) => server.close(r)); };
  close.url = base; close.port = server.address().port;
  return { call, close };
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'baja-db-'));
after(() => fs.rmSync(dir, { recursive: true, force: true }));

test('profiles: create, list, read, update with a version, delete', async () => {
  const store = openProfiles(':memory:'), { call, close } = await serve(store);
  try {
    assert.deepEqual((await call('GET', '/health')).body, { ok: true });
    assert.deepEqual((await call('GET', '/profiles')).body, []);

    const a = await call('POST', '/profiles', { name: '  Endurance  ', profile });
    assert.equal(a.status, 201);
    assert.equal(a.body.name, 'Endurance');
    assert.equal(a.body.version, 1);
    assert.equal(a.body.profile.designs.front.tireDia, undefined, 'stored designs leave tires to the vehicle');
    const b = await call('POST', '/profiles', { name: 'endurance', profile });
    assert.equal(b.body.name, 'endurance 2', 'names are unique, ignoring case');
    assert.equal((await call('GET', '/profiles')).body.length, 2);
    assert.equal((await call('GET', `/profiles/${a.body.id}`)).body.name, 'Endurance');

    const heavier = { ...profile, vehicle: { ...VEH_DEF, weight: 650 } };
    const u = await call('PUT', `/profiles/${a.body.id}`, { version: 1, profile: heavier });
    assert.equal(u.status, 200);
    assert.equal(u.body.version, 2);
    assert.equal(u.body.profile.vehicle.weight, 650);
    // someone still on version 1 can't overwrite it
    const stale = await call('PUT', `/profiles/${a.body.id}`, { version: 1, profile });
    assert.equal(stale.status, 409);
    assert.match(stale.body.error, /changed by someone else/);
    assert.equal(stale.body.current.version, 2);
    const renamed = await call('PUT', `/profiles/${a.body.id}`, { version: 2, profile, name: 'ENDURANCE 2' });
    assert.equal(renamed.body.name, 'ENDURANCE 2 2', 'a rename can\'t take another profile\'s name');

    assert.equal((await call('DELETE', `/profiles/${b.body.id}`)).status, 204);
    assert.equal((await call('DELETE', `/profiles/${b.body.id}`)).status, 404);
    assert.equal((await call('GET', `/profiles/${b.body.id}`)).status, 404);
    assert.equal((await call('PUT', `/profiles/${b.body.id}`, { version: 1, profile })).status, 404);
  } finally { await close(); store.close(); }
});

test('profiles: bad requests get a 400 with a reason; unknown routes a JSON 404', async () => {
  const store = openProfiles(':memory:'), { call, close } = await serve(store);
  try {
    const noDesigns = await call('POST', '/profiles', { name: 'x', profile: { vehicle: {} } });
    assert.equal(noDesigns.status, 400);
    assert.match(noDesigns.body.error, /no designs/);
    const badPoint = structuredClone(profile); badPoint.designs.rear.pts.lbj = [1, 2];
    assert.match((await call('POST', '/profiles', { name: 'x', profile: badPoint })).body.error, /rear design/);
    assert.equal((await call('POST', '/profiles', { name: 5, profile })).status, 400);
    assert.equal((await call('POST', '/profiles', null, '{nope')).status, 400);
    const created = (await call('POST', '/profiles', { profile })).body;
    assert.equal(created.name, 'Car setup', 'a missing name gets one');
    assert.equal((await call('PUT', `/profiles/${created.id}`, { profile })).status, 400, 'an update must say its version');
    assert.equal((await call('GET', '/nope')).status, 404);
  } finally { await close(); store.close(); }
});

test('profiles: the database file keeps them across a restart', async () => {
  const file = path.join(dir, 'baja.db');
  let store = openProfiles(file);
  const e = store.create('Kept', profile);
  store.close();
  store = openProfiles(file);
  assert.deepEqual(store.get(e.id), e);
  assert.equal(store.list().length, 1);
  store.close();
});

test('live: the car on screen, its Optimize settings and test inputs are kept across a restart, with no page open', async () => {
  const file = path.join(dir, 'current.db');
  let store = openProfiles(file), served = await serve(store);
  const heavy = { ...profile, vehicle: { ...VEH_DEF, weight: 640 } }, opt = { rear: { t: { clearance: { on: true, goal: 2.2 } } } };
  assert.equal((await served.call('PUT', '/current', { profile: heavy, opt, tests: { H: 3 } })).status, 200);
  await served.close(); store.close();

  store = openProfiles(file); served = await serve(store);
  try {
    const c = (await served.call('GET', '/current')).body;
    assert.deepEqual([c.profile.vehicle.weight, c.opt, c.tests.H], [640, opt, 3]);
    const e = await served.call('POST', '/study/evaluate', { car: 'current', metrics: ['weight'] });
    assert.deepEqual([e.body.name, e.body.metrics[0].value, e.body.testsFrom], ['Last car on screen', 640, 'the user\'s test inputs']);
  } finally { await served.close(); store.close(); }

  // a kept car whose test inputs no longer read keeps the car; one that isn't a profile is dropped
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(file);
  db.prepare('UPDATE current_car SET tests = ?').run(JSON.stringify({ H: 99 }));
  db.close();
  store = openProfiles(file); served = await serve(store);
  try { const c = (await served.call('GET', '/current')).body; assert.deepEqual([c.profile.vehicle.weight, c.tests], [640, null]); }
  finally { await served.close(); store.close(); }
  const db2 = new DatabaseSync(file);
  db2.prepare('UPDATE current_car SET profile = ?').run(JSON.stringify({ vehicle: {} }));
  db2.close();
  store = openProfiles(file); served = await serve(store);
  try { assert.equal((await served.call('GET', '/current')).status, 404); } finally { await served.close(); store.close(); }
});

test('profiles: a database from before notes gains them, and its profiles keep working', async () => {
  const { DatabaseSync } = await import('node:sqlite');
  const file = path.join(dir, 'v1.db');
  const old = new DatabaseSync(file);
  old.exec(`CREATE TABLE profiles (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE,
    profile TEXT NOT NULL CHECK (json_valid(profile)), version INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL) STRICT; PRAGMA user_version = 1`);
  old.prepare('INSERT INTO profiles VALUES (?, ?, ?, 1, 1, 1)').run('a', 'Old', JSON.stringify(profile));
  old.close();
  const store = openProfiles(file);
  assert.deepEqual([store.get('a').note, store.get('a').author], ['', '']);
  assert.equal(store.create('New', profile, { note: 'why', author: 'agent' }).author, 'agent');
  store.close();
});

test('live: an event after each profile change, and the car on screen for "current"', async () => {
  const store = openProfiles(':memory:'), { call, close } = await serve(store);
  try {
    // the event stream sends `profiles` when one is saved
    const ac = new AbortController();
    const res = await fetch(`${close.url}/events`, { signal: ac.signal });
    assert.match(res.headers.get('content-type'), /^text\/event-stream/);
    const reader = res.body.getReader();
    const next = async (want) => { let text = ''; while (!text.includes(want)) text += new TextDecoder().decode((await reader.read()).value); return text; };
    await next('retry');
    const created = await call('POST', '/profiles', { name: 'Live', profile, note: 'a note' });
    assert.equal(created.body.note, 'a note');
    assert.match(await next('event: profiles'), /event: profiles/);
    ac.abort();

    assert.equal((await call('GET', '/current')).status, 404);
    assert.equal((await call('PUT', '/current', { profile: { vehicle: {} } })).status, 400);
    const heavy = { ...profile, vehicle: { ...VEH_DEF, weight: 650 } };
    assert.equal((await call('PUT', '/current', { profile: heavy })).status, 200);
    assert.equal((await call('GET', '/current')).body.profile.vehicle.weight, 650);
    const e = await call('POST', '/study/evaluate', { car: 'current', metrics: ['weight'] });
    assert.equal(e.body.metrics[0].value, 650);
    assert.equal(e.body.testsFrom, 'the defaults', 'no test inputs sent: the defaults');
    assert.equal((await call('POST', '/study/evaluate', { car: 'default', metrics: ['weight'], testBase: 'mine' })).status, 404);

    // the page's test inputs: the base of every request (any car), unless testBase is "defaults"
    assert.match((await call('PUT', '/current', { profile: heavy, tests: { H: 99 } })).body.error, /test inputs are not valid: test input H/);
    assert.equal((await call('PUT', '/current', { profile: heavy, tests: { H: 3, R: 40 } })).status, 200);
    assert.deepEqual([(await call('GET', '/current')).body.tests.H, (await call('GET', '/current')).body.tests.V], [3, 20], 'the rest filled in');
    const drop = (b) => call('POST', '/study/evaluate', { car: 'default', metrics: ['dropg'], ...b }).then((r) => r.body);
    const [mine, defaults, changed, ref] = await Promise.all([drop({}), drop({ testBase: 'defaults' }), drop({ tests: { H: 2 } }), drop({ testBase: 'defaults', tests: { H: 3 } })]);
    assert.equal(mine.testsFrom, 'the user\'s test inputs');
    assert.equal(defaults.testsFrom, 'the defaults');
    assert.equal(mine.metrics[0].value, ref.metrics[0].value, 'a 3 ft drop, as on the page');
    assert.equal(changed.metrics[0].value, defaults.metrics[0].value, 'tests change the user\'s own');
    assert.ok(mine.metrics[0].value > defaults.metrics[0].value);
    const size = await call('POST', '/study/size-gears', { car: 'default', metrics: ['landing'] });
    assert.equal(size.body.testsFrom, 'the user\'s test inputs');
    assert.match((await call('POST', '/study/evaluate', { testBase: 'theirs' })).body.error, /testBase must be/);
  } finally { await close(); store.close(); }
});

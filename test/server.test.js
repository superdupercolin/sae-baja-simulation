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

const profile = { vehicle: VEH_DEF, designs: { front: DEFAULTS.front, rear: DEFAULTS.rear }, drive: { settings: drive, curve: defaultCurve } };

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
  return { call, close: () => new Promise((r) => server.close(r)) };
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

// Gear sizing for agents (lib/gearSizing, /api/study/size-gears, the MCP tool size_gears): each candidate's changes
// give a car that meets the search's targets, the landing filter holds, and bad requests say what is wrong.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import express from 'express';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { sizingDefaults } from '../src/engine/drivetrain.js';
import { SIM_DEF } from '../src/lib/constants.js';
import { applyChanges, defaultProfile, evaluateCar } from '../src/lib/evaluate.js';
import { sizeCarGears } from '../src/lib/gearSizing.js';
import { apiRouter } from '../server/api.js';
import { openProfiles } from '../server/db.js';
import { mcpRouter } from '../server/mcp.js';

const base = defaultProfile();
const result = sizeCarGears(base, SIM_DEF, {});
const listen = (app) => new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
const close = (server) => { server.closeAllConnections(); return new Promise((r) => server.close(r)); };

test('size gears: each candidate\'s changes give a car that holds the bending margin and fits the gear size', () => {
  assert.deepEqual(result.target, sizingDefaults);
  assert.ok(result.candidates.length > 0 && result.candidates.length <= 12);
  assert.equal(result.reason, undefined);
  result.candidates.forEach((x, i) => {
    if (i) assert.ok(x.volume >= result.candidates[i - 1].volume, 'smallest first');
    assert.ok(x.changes.length && x.changes.every((c) => c.path.startsWith('drive.settings.')));
    const m = Object.fromEntries(evaluateCar(applyChanges(base, x.changes), SIM_DEF, { metrics: ['bending', 'gearsize', 'landing'] }).metrics.map((r) => [r.id, r.value]));
    assert.ok(m.bending >= sizingDefaults.margin, `${x.key}: bending ${m.bending}`);
    assert.ok(m.gearsize <= sizingDefaults.maxDiameter, `${x.key}: largest gear ${m.gearsize}`);
    assert.equal(x.metrics.bending, m.bending, 'the candidate\'s own numbers are the changed car\'s');
    assert.equal(x.metrics.landing, m.landing);
    assert.ok(['good', 'warn', 'crit'].includes(x.status) && x.statusBy.drivetrain);
  });
});

test('size gears: minLanding keeps only candidates with that landing margin', () => {
  const landings = result.candidates.map((x) => x.metrics.landing).sort((a, b) => a - b);
  const min = landings[Math.floor(landings.length / 2)];
  const kept = sizeCarGears(base, SIM_DEF, { minLanding: min });
  assert.ok(kept.candidates.length > 0 && kept.candidates.length < result.candidates.length);
  for (const x of kept.candidates) assert.ok(x.metrics.landing >= min);
  assert.deepEqual(kept.candidates.map((x) => x.key), result.candidates.filter((x) => x.metrics.landing >= min).map((x) => x.key), 'in the same order');
  const none = sizeCarGears(base, SIM_DEF, { minLanding: 50 });
  assert.equal(none.candidates.length, 0);
  assert.match(none.reason, /landing/);
  // landing is used to filter but only returned when asked for
  const only = sizeCarGears(base, SIM_DEF, { minLanding: min, metrics: ['top'] });
  assert.deepEqual(Object.keys(only.candidates[0].metrics), ['top']);
});

test('size gears: an impossible target gives a reason; a bad one says what is wrong', () => {
  const r = sizeCarGears(base, SIM_DEF, { target: { maxDiameter: 40 } });
  assert.equal(r.candidates.length, 0);
  assert.match(r.reason, /No candidates/);
  assert.equal(r.target.maxDiameter, 40);
  for (const [target, why] of [
    [{ maxDiameter: 5 }, /target\.maxDiameter must be a number from 40 to 800/],
    [{ speed: '30' }, /target\.speed must be a number/],
    [{ nope: 1 }, /unknown target "nope"/],
    [{ architecture: '3' }, /target\.architecture must be one of/],
    [[1], /target must be an object/],
  ]) assert.throws(() => sizeCarGears(base, SIM_DEF, { target }), why);
  assert.throws(() => sizeCarGears(base, SIM_DEF, { minLanding: 'high' }), /minLanding must be a number/);
  assert.equal(sizeCarGears(base, SIM_DEF, { target: { architecture: 1 } }).target.architecture, '1');
});

test('size gears: POST /api/study/size-gears', async () => {
  const store = openProfiles(':memory:');
  const app = express();
  app.use('/api', apiRouter(store));
  const server = await listen(app);
  const url = `http://127.0.0.1:${server.address().port}/api/study/size-gears`;
  const post = async (body) => { const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json() }; };
  try {
    const ok = await post({ car: 'default', metrics: ['bending', 'landing'] });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.name, 'Default car');
    assert.deepEqual(ok.body.candidates.map((x) => x.key), result.candidates.map((x) => x.key));
    assert.deepEqual(Object.keys(ok.body.candidates[0].metrics), ['bending', 'landing']);
    const badTarget = await post({ target: { margin: 0 } });
    assert.equal(badTarget.status, 400);
    assert.match(badTarget.body.error, /target\.margin/);
    assert.equal((await post({ tests: { H: 99 } })).status, 400);
    assert.equal((await post({ car: 'no-such-id' })).status, 404);
  } finally { await close(server); store.close(); }
});

test('size gears: the MCP tool size_gears', async () => {
  const store = openProfiles(':memory:');
  const app = express();
  app.use('/mcp', mcpRouter(store));
  const server = await listen(app);
  const client = new Client({ name: 'test', version: '1.0.0' });
  try {
    await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${server.address().port}/mcp`)));
    assert.match(client.getInstructions(), /size_gears/);
    const r = await client.callTool({ name: 'size_gears', arguments: { car: 'default', target: { speed: 30 }, metrics: ['bending'] } });
    assert.ok(!r.isError, r.content[0].text);
    const out = JSON.parse(r.content[0].text);
    assert.ok(out.candidates.length > 0);
    assert.equal(out.candidates[0].key, result.candidates[0].key);
    assert.ok(out.candidates[0].changes.length);
    const none = await client.callTool({ name: 'size_gears', arguments: { minLanding: 50 } });
    assert.equal(JSON.parse(none.content[0].text).candidates.length, 0);
  } finally { await client.close(); await close(server); store.close(); }
});

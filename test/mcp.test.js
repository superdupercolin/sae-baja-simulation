// The MCP endpoint: an MCP client lists the tools and gets the study API's numbers through them; refused changes come
// back as tool errors, and requests from another site or host are turned away.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import http from 'node:http';
import express from 'express';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { openProfiles } from '../server/db.js';
import { mcpRouter } from '../server/mcp.js';
import { applyChanges, defaultProfile } from '../src/lib/evaluate.js';
import { asLive } from '../server/live.js';

const data = (r) => JSON.parse(r.content[0].text);
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} is not within ${tol} of ${b}`);

test('mcp: tools, the numbers through them, tool errors, and local-only requests', async () => {
  const live = asLive(openProfiles(':memory:')), store = live.store;
  const saved = store.create('Endurance', defaultProfile());
  const app = express();
  app.use('/mcp', mcpRouter(live));
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const url = `http://127.0.0.1:${server.address().port}/mcp`;
  const client = new Client({ name: 'test', version: '1.0.0' });
  try {
    await client.connect(new StreamableHTTPClientTransport(new URL(url)));
    assert.match(client.getInstructions(), /describe_model/);
    assert.match(client.getInstructions(), /Sag comes from the geometry/, 'the guidance is in the instructions');
    const names = (await client.listTools()).tools.map((t) => t.name).sort();
    assert.deepEqual(names, ['cancel_job', 'check_job', 'check_request', 'compare_cars', 'describe_model', 'evaluate_car', 'get_profile', 'list_objectives', 'list_profiles', 'load_car', 'optimize_axle', 'optimize_car', 'propose_car', 'save_objective', 'show_on_screen', 'size_gears', 'sweep_setting']);

    const metrics = data(await client.callTool({ name: 'describe_model', arguments: { part: 'metrics' } })).metrics;
    assert.ok(metrics.find((m) => m.id === 'dropg').about);
    const { parameters } = data(await client.callTool({ name: 'describe_model', arguments: { part: 'parameters' } }));
    for (const [key, values, value, allowed] of [
      ['axle', ['solid', 'locking'], 'locked', /solid, locking/],
      ['axleLocked', [false, true], 'true', /false, true/],
    ]) {
      const path = `drive.settings.${key}`;
      assert.deepEqual(parameters.find(p => p.path === path).values, values);
      const bad = await client.callTool({ name: 'evaluate_car', arguments: { changes: [{ path, value }] } });
      assert.equal(bad.isError, true);
      assert.match(bad.content[0].text, allowed);
    }
    for (const id of ['scrub', 'axlemass', 'diffcheck']) assert.ok(metrics.some(m => m.id === id));
    const axles = data(await client.callTool({ name: 'sweep_setting', arguments: {
      path: 'drive.settings.axle', values: ['solid', 'locking'], metrics: ['axlemass'],
    } }));
    assert.deepEqual(axles.points.map(p => p.values.axlemass), [0, 2.1]);
    const { assumptions } = data(await client.callTool({ name: 'describe_model', arguments: { part: 'assumptions' } }));
    assert.ok(assumptions.find((g) => g.title === 'Drop').equations.length > 3, 'each model with its equations');
    assert.deepEqual(data(await client.callTool({ name: 'list_profiles', arguments: {} })).map((x) => x.name), ['Endurance']);

    const e = data(await client.callTool({ name: 'evaluate_car', arguments: { car: saved.id, metrics: ['travel-front', 'dropg'] } }));
    assert.equal(e.metrics[0].value, 10.3338, 'six significant figures');
    assert.ok(Math.abs(e.metrics[1].value - 5.0) < 0.05);

    const s = data(await client.callTool({ name: 'sweep_setting', arguments: { path: 'vehicle.weight', values: [550, 650], metrics: ['shockforce-front'] } }));
    assert.ok(s.points[1].values['shockforce-front'] > s.points[0].values['shockforce-front']);
    const c = data(await client.callTool({ name: 'compare_cars', arguments: { cars: [{ car: 'default' }, { car: 'default', changes: [{ path: 'vehicle.cgh', by: 2 }], name: 'Higher CG' }], metrics: ['rollarm'] } }));
    assert.ok(Math.abs(c.rows[0].deltas[1] - 2) < 1e-6, 'the CG height adds straight onto the roll moment arm');

    const fitted = data(await client.callTool({ name: 'evaluate_car', arguments: { changes: [{ path: 'designs.rear.pts.lbj.z', by: 1 }, { op: 'fitTieRod', axle: 'rear' }], metrics: ['steer-rear'] } }));
    assert.ok(fitted.metrics[0].value < 0.2 && fitted.moved.rear.some((m) => m.key === 'tri'), 'an op through MCP');
    const refused = await client.callTool({ name: 'evaluate_car', arguments: { changes: [{ path: 'vehicle.weight', value: 5000 }] } });
    assert.equal(refused.isError, true);
    assert.match(refused.content[0].text, /from 200 to 1200/);
    assert.equal((await client.callTool({ name: 'get_profile', arguments: { id: 'nope' } })).isError, true);

    // a proposal: saved with its note, marked as an agent's, with links that show it
    const p = data(await client.callTool({ name: 'propose_car', arguments: { name: 'rear arm up', note: 'Clearance +0.85 in, bump steer kept by fitTieRod.',
      changes: [{ path: 'designs.rear.pts.lbj.z', by: 1 }, { op: 'fitTieRod', axle: 'rear' }] } }));
    assert.equal(p.name, 'Proposal: rear arm up');
    assert.match(p.links.show, new RegExp(`^http://127\\.0\\.0\\.1:\\d+/\\?show=${p.id}#suspension$`));
    assert.deepEqual(p.moved.rear.map((m) => m.key), ['lbj', 'tri']);
    const proposal = store.get(p.id);
    assert.deepEqual([proposal.author, proposal.note], ['agent', 'Clearance +0.85 in, bump steer kept by fitTieRod.']);
    assert.equal(data(await client.callTool({ name: 'get_profile', arguments: { id: 'default' } })).profile.vehicle.weight, 600, 'get_profile reads the default car');
    assert.equal(data(await client.callTool({ name: 'evaluate_car', arguments: { metrics: [], history: 'corner' } })).history.scenario, 'corner');
    const listed = data(await client.callTool({ name: 'list_profiles', arguments: {} })).find((x) => x.id === p.id);
    assert.equal(listed.by, 'agent');
    assert.equal(data(await client.callTool({ name: 'propose_car', arguments: { name: 'rear arm up', note: 'again' } })).name, 'Proposal: rear arm up 2');
    assert.equal((await client.callTool({ name: 'propose_car', arguments: { name: 'x', note: 'bad', changes: [{ path: 'vehicle.weight', value: 1 }] } })).isError, true, 'a refused change saves nothing');
    assert.equal(store.list().length, 3);
    const o = data(await client.callTool({ name: 'optimize_axle', arguments: { axle: 'rear', preset: 'shock', propose: { name: 'shock clear', note: 'Shock off the upper arm.' } } }));
    assert.ok(o.targets.find((x) => x.id === 'shockClear').met);
    assert.equal(o.proposal.name, 'Proposal: shock clear');
    assert.equal(store.get(o.proposal.id).author, 'agent');
    assert.equal(o.profile, undefined, 'the changed car itself is not echoed back');

    // objectives: none until the team saves one; then cars are scored against it by name
    assert.deepEqual(data(await client.callTool({ name: 'list_objectives', arguments: {} })), []);
    const spec = { terms: [{ metric: 'landing', kind: 'min', goal: 1, tol: 0.2, hard: true, priority: 'high' }, { metric: 't150', kind: 'max', goal: 6.2, tol: 0.1 }], checks: 'pass' };
    assert.equal(data(await client.callTool({ name: 'save_objective', arguments: { name: 'Endurance', objective: spec, note: 'from the user' } })).name, 'Endurance');
    const scored = data(await client.callTool({ name: 'compare_cars', arguments: { objective: 'Endurance', metrics: ['weight'],
      cars: [{ car: 'default', name: 'soft steel', changes: [{ path: 'drive.settings.allowable', value: 100 }] }, { car: 'default', name: 'gears', changes: [{ path: 'drive.settings.module', value: 4 }, { path: 'drive.settings.face', value: 70 }] }] } }));
    assert.deepEqual(scored.cars[0].broken, ['landing', 'gearcheck']);
    assert.deepEqual(scored.cars[1].broken, []);
    assert.equal(scored.best, 1, 'the only car that breaks no limit');
    const bad = await client.callTool({ name: 'save_objective', arguments: { name: 'x', objective: { terms: [{ metric: 'tire-front', kind: 'max', goal: 1, tol: 1 }] } } });
    assert.match(bad.content[0].text, /not a number/);

    // the whole-car optimizer: a background job, waited on, its changes reproducing the car, a proposal when it's better
    const roll = { terms: [{ metric: 'rollgrad', kind: 'minimize', tol: 0.5 }] };
    const job = data(await client.callTool({ name: 'optimize_car', arguments: { objective: roll, seconds: 5, wait: 30,
      variables: [{ path: 'designs.front.prog', min: 1, max: 3 }, { path: 'designs.rear.prog', min: 1, max: 3 }], propose: { name: 'firmer', note: 'Less roll.' } } }));
    assert.equal(job.status, 'done');
    assert.ok(job.result.improved && job.result.score.after < job.result.score.before);
    assert.deepEqual(job.result.broken.after, []);
    const re = data(await client.callTool({ name: 'evaluate_car', arguments: { changes: job.result.changes, metrics: ['rollgrad'] } }));
    near(re.metrics[0].value, job.result.terms[0].after, 1e-4, 'its changes reproduce the car');
    assert.equal(store.get(job.proposal.id).author, 'agent');
    assert.equal(job.result.profile, undefined);
    const noObjective = await client.callTool({ name: 'optimize_car', arguments: { variables: [{ axle: 'rear', id: 'lz' }] } });
    assert.equal(noObjective.isError, true);
    assert.match((await client.callTool({ name: 'optimize_car', arguments: { objective: roll, variables: [{ path: 'vehicle.weight' }] } })).content[0].text, /needs range/);
    // a long one, cancelled: the best car so far is the result
    const long = data(await client.callTool({ name: 'optimize_car', arguments: { objective: roll, seconds: 300, wait: 1, variables: [{ axle: 'front', id: 'lz' }, { axle: 'rear', id: 'lz' }, { path: 'designs.rear.prog', min: 1, max: 3 }] } }));
    assert.equal(long.status, 'running');
    const stopped = data(await client.callTool({ name: 'cancel_job', arguments: { id: long.id } }));
    assert.equal(stopped.status, 'cancelled');
    assert.equal(stopped.result.stopped, 'cancelled');
    assert.ok(data(await client.callTool({ name: 'check_job', arguments: {} })).some((x) => x.id === long.id), 'recent jobs');

    // the car on screen
    const none = await client.callTool({ name: 'evaluate_car', arguments: { car: 'current', metrics: ['weight'] } });
    assert.match(none.content[0].text, /No page has sent its car/);
    live.setCurrent(applyChanges(defaultProfile(), [{ path: 'vehicle.weight', value: 640 }]));
    assert.equal(data(await client.callTool({ name: 'evaluate_car', arguments: { car: 'current', metrics: ['weight'] } })).metrics[0].value, 640);
    assert.equal(data(await client.callTool({ name: 'get_profile', arguments: { id: 'current' } })).profile.vehicle.weight, 640, 'and the car on screen');
    const sw = data(await client.callTool({ name: 'sweep_setting', arguments: { variable: { axle: 'front', id: 'track' }, values: [0, 0.5], metrics: ['width-front'] } }));
    near(sw.points[1].values['width-front'] - sw.points[0].values['width-front'], 1, 0.01, 'track 0.5 in out each side is 1 in wider');
  } catch (e) {
    server.closeAllConnections(); server.close(); store.close();
    throw e;
  } finally { await client.close(); }

  try {
    const init = { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'x', version: '1' } } };
    const post = (headers) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...headers }, body: JSON.stringify(init) });
    assert.equal((await post({ origin: 'https://evil.example' })).status, 403, 'another site\'s page');
    assert.equal((await post({ origin: `http://localhost:${server.address().port}` })).status, 200, 'this app');
    // fetch won't send another Host, so ask with node:http
    const rebound = await new Promise((resolve, reject) => {
      const q = http.request(url, { method: 'POST', headers: { host: 'evil.example', 'content-type': 'application/json', accept: 'application/json, text/event-stream' } }, (r) => { r.resume(); resolve(r.statusCode); });
      q.on('error', reject); q.end(JSON.stringify(init));
    });
    assert.equal(rebound, 403, 'a rebound host name');
    assert.equal((await fetch(url)).status, 405);
  } finally {
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
    store.close();
  }
});

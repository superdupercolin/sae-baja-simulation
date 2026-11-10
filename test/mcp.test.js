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
import { defaultProfile } from '../src/lib/evaluate.js';

const data = (r) => JSON.parse(r.content[0].text);

test('mcp: tools, the numbers through them, tool errors, and local-only requests', async () => {
  const store = openProfiles(':memory:');
  const saved = store.create('Endurance', defaultProfile());
  const app = express();
  app.use('/mcp', mcpRouter(store));
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const url = `http://127.0.0.1:${server.address().port}/mcp`;
  const client = new Client({ name: 'test', version: '1.0.0' });
  try {
    await client.connect(new StreamableHTTPClientTransport(new URL(url)));
    assert.match(client.getInstructions(), /describe_model/);
    assert.match(client.getInstructions(), /Sag comes from the geometry/, 'the guidance is in the instructions');
    const names = (await client.listTools()).tools.map((t) => t.name).sort();
    assert.deepEqual(names, ['compare_cars', 'describe_model', 'evaluate_car', 'get_profile', 'list_profiles', 'sweep_setting']);

    const metrics = data(await client.callTool({ name: 'describe_model', arguments: { part: 'metrics' } })).metrics;
    assert.ok(metrics.find((m) => m.id === 'dropg').about);
    const { assumptions } = data(await client.callTool({ name: 'describe_model', arguments: { part: 'assumptions' } }));
    assert.ok(assumptions.find((g) => g.title === 'Simulations').items.length > 3);
    assert.deepEqual(data(await client.callTool({ name: 'list_profiles', arguments: {} })).map((p) => p.name), ['Endurance']);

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
  } finally { await client.close(); }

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
  server.closeAllConnections();
  await new Promise((r) => server.close(r));
  store.close();
});

// Agents and the user's screen: view changes pushed to open pages over the event stream (show_on_screen), and load
// requests the user answers (load_car, check_request, POST /api/requests/:id), with what a load would change.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import express from 'express';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { apiRouter } from '../server/api.js';
import { openProfiles } from '../server/db.js';
import { asLive } from '../server/live.js';
import { mcpRouter } from '../server/mcp.js';
import { readView } from '../server/screen.js';
import { applyChanges, carDiff, defaultProfile } from '../src/lib/evaluate.js';

const base = defaultProfile();
const data = (r) => JSON.parse(r.content[0].text);

test('what a load would change: moved hardpoints, other settings, the engine curve', () => {
  const to = applyChanges(base, [{ path: 'vehicle.weight', value: 640 }, { path: 'designs.rear.pts.lbj.z', by: 0.5 }, { path: 'drive.settings.g2', value: 60 }]);
  const d = carDiff(base, to);
  assert.deepEqual(d.moved.rear.map((m) => m.key), ['lbj']);
  assert.deepEqual(d.settings.map((s) => [s.path, s.from, s.to]), [['vehicle.weight', 600, 640], ['drive.settings.g2', base.drive.settings.g2, 60]]);
  assert.equal(d.curve, false);
  assert.deepEqual(carDiff(base, base), { moved: {}, settings: [], curve: false });
});

test('view requests are checked against the saved cars before they go out', () => {
  const store = openProfiles(':memory:');
  const e = store.create('Saved', base);
  assert.deepEqual(readView({ page: 'compare', compare: ['current', e.id], baseline: e.id }, store), { page: 'compare', compare: ['current', e.id], baseline: e.id });
  assert.deepEqual(readView({ show: null, scenario: 'drop', play: true }, store), { show: null, scenario: 'drop', play: true });
  for (const [v, why] of [[{}, /Say what to show/], [{ page: 'garage' }, /page must be one of/], [{ show: 'nope' }, /no saved profile/], [{ compare: [] }, /1 to 6 cars/],
    [{ scenario: 'jump' }, /scenario must be one of/], [{ section: '../x' }, /section anchor/], [{ objective: 'nope' }, /no saved objective/]]) {
    assert.throws(() => readView(v, store), why, JSON.stringify(v));
  }
  store.close();
});

test('an agent shows things on the open pages, and asks the user to load a car, which only the user decides', async () => {
  const live = asLive(openProfiles(':memory:')), store = live.store;
  const app = express();
  app.use('/api', apiRouter(live));
  app.use('/mcp', mcpRouter(live));
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const url = `http://127.0.0.1:${server.address().port}`;
  const client = new Client({ name: 'test', version: '1.0.0' });
  const ac = new AbortController();
  try {
    await client.connect(new StreamableHTTPClientTransport(new URL(`${url}/mcp`)));
    const call = async (name, args) => { const r = await client.callTool({ name, arguments: args }); return r.isError ? { error: r.content[0].text } : data(r); };
    // no page open: nothing to show
    assert.equal((await call('show_on_screen', { page: 'compare' })).pages, 0);
    // a page's event stream gets the view
    const res = await fetch(`${url}/api/events`, { signal: ac.signal });
    const reader = res.body.getReader();
    let seen = '';
    const until = async (want) => { while (!seen.includes(want)) seen += new TextDecoder().decode((await reader.read()).value); };
    await until('retry');
    const p = store.create('Proposal: lighter', applyChanges(base, [{ path: 'vehicle.weight', value: 570 }]), { author: 'agent', note: 'Lighter.' });
    const shown = await call('show_on_screen', { page: 'suspension', section: 'sec-sims', show: p.id, scenario: 'drop', play: true });
    assert.equal(shown.pages, 1);
    await until('event: show');
    assert.deepEqual(JSON.parse(seen.split('event: show\ndata: ')[1].split('\n')[0]), { page: 'suspension', section: 'sec-sims', show: p.id, scenario: 'drop', play: true });
    assert.match((await call('show_on_screen', { show: 'nope' })).error, /no saved profile/);

    // a load request needs the car on screen, and something to change
    assert.match((await call('load_car', { id: p.id })).error, /No page has the app open/);
    live.setCurrent(base);
    const same = store.create('Same', base);
    assert.match((await call('load_car', { id: same.id })).error, /nothing to load/);
    const r = await call('load_car', { id: p.id });
    assert.equal(r.status, 'pending');
    assert.deepEqual(r.summary.settings, [{ path: 'vehicle.weight', from: 600, to: 570 }]);
    await until('event: request');
    assert.equal((await call('check_request', { id: r.requestId })).status, 'pending');
    // the page lists it, the user loads it, and the agent sees that
    const listed = await (await fetch(`${url}/api/requests`)).json();
    assert.equal(listed[0].note, 'Lighter.');
    const post = (id, decision) => fetch(`${url}/api/requests/${id}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ decision }) });
    assert.equal((await post(r.requestId, 'maybe')).status, 400);
    assert.equal((await post(r.requestId, 'loaded')).status, 200);
    assert.equal((await call('check_request', { id: r.requestId })).status, 'loaded');
    assert.equal((await post(r.requestId, 'dismissed')).status, 409, 'answered once');
    assert.equal((await post('nope', 'loaded')).status, 404);
  } finally {
    ac.abort();
    await client.close();
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
    store.close();
  }
});

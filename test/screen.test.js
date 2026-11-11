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

test('an agent shows its work on the open pages: a car it considers, a search as it runs, which the user can stop or save', async () => {
  const live = asLive(openProfiles(':memory:')), store = live.store;
  const app = express();
  app.use('/api', apiRouter(live));
  app.use('/mcp', mcpRouter(live));
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const url = `http://127.0.0.1:${server.address().port}`;
  const client = new Client({ name: 'test', version: '1.0.0' });
  const ac = new AbortController();
  const jobs = [];
  try {
    await client.connect(new StreamableHTTPClientTransport(new URL(`${url}/mcp`)));
    const call = async (name, args) => { const r = await client.callTool({ name, arguments: args }); return r.isError ? { error: r.content[0].text } : data(r); };
    const get = async () => (await fetch(`${url}/api/preview`)).json();
    const send = (method, path, body) => fetch(`${url}/api/preview${path}`, { method, ...(body ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}) });
    const waitFor = async (ok, what, ms = 15000) => {
      const end = Date.now() + ms;
      for (;;) { const p = await get(); if (ok(p)) return p; if (Date.now() > end) assert.fail(`${what}: ${JSON.stringify(p && { ...p, profile: Boolean(p.profile) })}`); await new Promise((r) => setTimeout(r, 200)); }
    };
    assert.equal(await get(), null, 'nothing shown');
    const res = await fetch(`${url}/api/events`, { signal: ac.signal });
    const reader = res.body.getReader();
    let seen = '';
    const until = async (want) => { while (!seen.includes(want)) seen += new TextDecoder().decode((await reader.read()).value); };
    await until('retry');

    // a car the agent is considering, not saved: drawn beside the user's, which they can save as a proposal
    const shown = await call('show_on_screen', { preview: { changes: [{ path: 'vehicle.weight', value: 570 }], label: 'lighter', note: 'Thirty pounds off.' } });
    assert.equal(shown.pages, 1);
    await until('event: preview');
    let p = await get();
    assert.equal(p.label, 'lighter');
    assert.equal(p.status, 'shown');
    assert.equal(p.profile.vehicle.weight, 570);
    assert.equal(store.list().length, 0, 'nothing saved');
    assert.match((await call('show_on_screen', { preview: { changes: [{ path: 'vehicle.weight', value: 5000 }], label: 'x' } })).error, /from 200 to 1200/);
    const save = await send('POST', '/save', {});
    assert.equal(save.status, 201);
    const saved = await save.json();
    assert.equal(saved.name, 'Proposal: lighter');
    assert.equal(store.get(saved.id).author, 'agent');
    assert.equal(store.get(saved.id).note, 'Thirty pounds off.');
    assert.deepEqual((await get()).savedAs, saved);
    assert.equal((await send('POST', '/save', {})).status, 409, 'saved once');
    assert.equal((await (await send('DELETE', '?key=another')).json()).cleared, false, 'only the preview it names');
    assert.equal((await (await send('DELETE', '')).json()).cleared, true);
    assert.equal(await get(), null);

    // a whole-car search shown as it runs: its best car so far, then stopped by the user, who the agent hears it from
    const roll = { terms: [{ metric: 'rollgrad', kind: 'minimize', tol: 0.5 }] };
    const variables = [{ axle: 'front', id: 'lz' }, { axle: 'rear', id: 'lz' }, { path: 'designs.rear.prog', min: 1, max: 3 }];
    const job = await call('optimize_car', { objective: roll, seconds: 300, wait: 0, variables, show: true, label: 'less roll', note: 'Roll gradient down.' });
    jobs.push(job.id);
    assert.equal(job.shown, 1);
    p = await waitFor((x) => x && x.profile && x.status === 'running' && x.progress && x.progress.best, 'the search draws its best car so far');
    assert.equal(p.jobId, job.id);
    assert.equal(p.source, 'optimize_car');
    assert.ok(p.progress.best.score <= p.progress.start.score);
    const first = p.version;
    await waitFor((x) => x.progress.evals > p.progress.evals, 'progress goes on');
    assert.equal((await send('POST', '/save', {})).status, 409, 'not while the car is still changing');
    assert.equal((await send('POST', '/stop')).status, 200);
    const stopped = await call('check_job', { id: job.id, wait: 10 });
    assert.equal(stopped.status, 'cancelled');
    assert.equal(stopped.cancelledBy, 'user');
    assert.match(stopped.next, /user stopped/);
    p = await waitFor((x) => x.status === 'cancelled', 'the screen says it stopped');
    assert.equal(p.improved, stopped.result.improved);
    if (p.improved) assert.ok(p.version > first, 'the result is drawn');
    assert.equal((await send('POST', '/stop')).status, 409, 'already stopped');

    // the user closes a search they don't want to watch: it runs on, off the screen
    const quiet = await call('optimize_car', { objective: roll, seconds: 300, wait: 0, variables, show: true });
    jobs.push(quiet.id);
    assert.equal((await get()).label, 'Whole-car search');
    await send('DELETE', '');
    await new Promise((r) => setTimeout(r, 1500));
    assert.equal(await get(), null, 'its progress doesn\'t bring it back');
    assert.equal((await call('check_job', { id: quiet.id })).status, 'running');
    await call('cancel_job', { id: quiet.id });

    // one axle's optimizer shown: its result drawn when it is done, and its proposal saved with it
    const axle = await call('optimize_axle', { axle: 'front', settings: 'defaults', show: true, propose: { name: 'front tuned', note: 'Optimize tab defaults.' } });
    assert.equal(axle.shown, 1);
    p = await get();
    assert.equal(p.source, 'optimize_axle');
    assert.equal(p.status, 'done');
    assert.equal(p.label, 'Front axle optimizer');
    if (axle.moved.length) assert.deepEqual(p.savedAs, { id: axle.proposal.id, name: axle.proposal.name });
    else assert.equal(p.profile, null);
    assert.equal((await call('show_on_screen', { preview: null })).preview.cleared, true);
    assert.equal(await get(), null);
  } finally {
    for (const id of jobs) live.jobs.cancel(id);
    ac.abort();
    await client.close();
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
    live.events.emit('shutdown');
    store.close();
  }
});

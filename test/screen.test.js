// Agents and the user's screen: view changes pushed to open pages over the event stream (show_on_screen), and load
// requests the user answers (load_car, check_request, POST /api/requests/:id), with what a load would change.
import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import express from 'express';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { apiRouter } from '../server/api.js';
import { openProfiles } from '../server/db.js';
import { AGENT_IDLE, asLive } from '../server/live.js';
import { mcpRouter } from '../server/mcp.js';
import { readView } from '../server/screen.js';
import { FOCUS, FOCUS_BY_ID, FOCUS_ROWS, TRAVEL_FOCUS } from '../src/lib/focus.js';
import { CURVES } from '../src/lib/constants.js';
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
  // the Resources page, also by its old name
  assert.deepEqual(readView({ page: 'resources' }, store), { page: 'resources' });
  assert.deepEqual(readView({ page: 'assumptions' }, store), { page: 'resources' });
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

    // forced: the open page loads it as it arrives (here, answering as the page does), and the agent hears so
    const heavier = store.create('Proposal: heavier', applyChanges(base, [{ path: 'vehicle.weight', value: 640 }]), { author: 'agent' });
    const forced = call('load_car', { id: heavier.id, force: true });
    let req;
    while (!(req = (await (await fetch(`${url}/api/requests`)).json()).find((x) => x.profileId === heavier.id))) await new Promise((r) => setTimeout(r, 20));
    assert.equal(req.force, true);
    assert.equal(req.status, 'pending');
    assert.equal((await post(req.id, 'loaded')).status, 200);
    const f = await forced;
    assert.deepEqual([f.status, f.forced, f.requestId], ['loaded', true, req.id]);
    assert.match(f.next, /Tell the user in the chat/);
  } finally {
    ac.abort();
    await client.close();
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
    store.close();
  }
});

test('an agent shows its search on the open pages: its best car as it runs, then the result saved and shown', async () => {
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
    const stop = () => fetch(`${url}/api/preview/stop`, { method: 'POST' });
    const waitFor = async (ok, what, ms = 15000) => {
      const end = Date.now() + ms;
      for (;;) { const p = await get(); if (ok(p)) return p; if (Date.now() > end) assert.fail(`${what}: ${JSON.stringify(p && { ...p, profile: Boolean(p.profile) })}`); await new Promise((r) => setTimeout(r, 200)); }
    };
    assert.equal(await get(), null, 'nothing shown');
    assert.equal((await stop()).status, 404, 'no search to stop');
    const res = await fetch(`${url}/api/events`, { signal: ac.signal });
    const reader = res.body.getReader();
    let seen = '';
    const until = async (want) => { while (!seen.includes(want)) seen += new TextDecoder().decode((await reader.read()).value); };
    await until('retry');

    // a whole-car search shown as it runs: its best car so far, then stopped by the user, who the agent hears it from;
    // its best car so far is saved as a proposal and shown in its place
    const roll = { terms: [{ metric: 'rollgrad', kind: 'minimize', tol: 0.5 }] };
    const variables = [{ axle: 'front', id: 'lz' }, { axle: 'rear', id: 'lz' }, { path: 'designs.rear.prog', min: 1, max: 3 }];
    const job = await call('optimize_car', { objective: roll, seconds: 300, wait: 0, variables, show: true, label: 'less roll', note: 'Roll gradient down.' });
    jobs.push(job.id);
    assert.equal(job.shown, 1);
    await until('event: preview');
    let p = await waitFor((x) => x && x.profile && x.status === 'running' && x.progress && x.progress.best, 'the search draws its best car so far');
    assert.equal(p.jobId, job.id);
    assert.equal(p.source, 'optimize_car');
    assert.ok(p.progress.best.score <= p.progress.start.score);
    await waitFor((x) => x.progress.evals > p.progress.evals, 'progress goes on');
    assert.equal(store.list().length, 0, 'nothing saved while it runs');
    assert.equal((await stop()).status, 200);
    const stopped = await call('check_job', { id: job.id, wait: 10 });
    assert.equal(stopped.status, 'cancelled');
    assert.equal(stopped.cancelledBy, 'user');
    assert.match(stopped.next, /user stopped/);
    assert.equal(await waitFor((x) => x === null, 'the search leaves the screen'), null);
    if (stopped.result.improved) {
      const saved = store.get(stopped.proposal.id);
      assert.equal(saved.name, 'Proposal: less roll');
      assert.equal(saved.author, 'agent');
      assert.equal(saved.note, 'Roll gradient down.');
      assert.match(stopped.proposal.links.compare, new RegExp(`compare=current,${saved.id}`));
      await until(`"show":"${saved.id}"`);
    } else assert.equal(stopped.proposal, null);
    assert.equal((await stop()).status, 404, 'nothing left to stop');

    // a search left to finish saves under propose's name and note
    const done = await call('optimize_car', { objective: roll, seconds: 5, wait: 30, show: true, label: 'firmer', variables: [{ path: 'designs.front.prog', min: 1, max: 3 }, { path: 'designs.rear.prog', min: 1, max: 3 }],
      propose: { name: 'firmer springs', note: 'Less roll from progression alone.' } });
    jobs.push(done.id);
    assert.equal(done.status, 'done');
    assert.ok(done.result.improved);
    assert.equal(store.get(done.proposal.id).name, 'Proposal: firmer springs');
    assert.equal(store.get(done.proposal.id).note, 'Less roll from progression alone.');
    assert.equal(store.list().filter((e) => e.name.startsWith('Proposal: firmer')).length, 1, 'saved once');
    assert.equal(await get(), null);

    // one axle's optimizer shown: its result saved and shown when it is done
    const axle = await call('optimize_axle', { axle: 'front', settings: 'defaults', show: true });
    assert.equal(axle.shown, 1);
    assert.equal(await get(), null);
    if (axle.moved.length) assert.equal(store.get(axle.proposal.id).name, 'Proposal: Front axle optimizer');
    else assert.equal(axle.proposal, null);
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

test('focus: a chart or a Compare row, checked against the page it is on', () => {
  const store = { get: () => null };
  assert.deepEqual(readView({ focus: 'sim-wheel-travel', scenario: 'drop' }, store), { focus: 'sim-wheel-travel', scenario: 'drop' });
  assert.deepEqual(readView({ focus: 'drive-engine' }, store), { focus: 'drive-engine' });
  assert.deepEqual(readView({ focus: 'rollgrad' }, store), { focus: 'rollgrad' }, 'a metric id is its Compare row');
  assert.throws(() => readView({ focus: 'nope' }, store), /neither/);
  assert.throws(() => readView({ focus: 'drive-engine', scenario: 'drop' }, store), /on the drivetrain page, not simulation/);
  assert.throws(() => readView({ focus: 'sim-camber', page: 'suspension' }, store), /on the simulation page, not suspension/);
  assert.throws(() => readView({ focus: 'sim-camber', section: 'drive-sims' }, store), /in section sec-sims, not drive-sims/);
  assert.deepEqual(readView({ focus: 'geo-rear' }, store), { focus: 'geo-rear' });
  assert.throws(() => readView({ focus: 'travel-toe', page: 'simulation' }, store), /on the suspension page, not simulation/);
  // every travel curve can be pointed at
  assert.deepEqual(CURVES.filter((c) => !FOCUS_BY_ID[TRAVEL_FOCUS[c.key]]).map((c) => c.key), []);
  // every chart id is unique and none is also a metric id
  assert.equal(new Set(FOCUS.map((f) => f.id)).size, FOCUS.length);
  assert.deepEqual(FOCUS.filter((f) => FOCUS_ROWS.has(f.id)), []);
});

test('an agent designing on the screen: its note, kept up by its calls, gone after it goes quiet, or when the user takes over', () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_000_000 });
  const live = asLive(openProfiles(':memory:'));
  try {
    const sent = [];
    live.events.on('agent', (w) => sent.push(w));
    assert.equal(live.work(), null);
    assert.equal(live.takeOver(), null, 'nothing to take over');
    live.setWork('narrowing the track');
    assert.equal(live.work().note, 'narrowing the track');
    assert.equal(sent.length, 1);
    // its calls keep it up
    mock.timers.tick(AGENT_IDLE - 1000);
    live.touchAgent();
    mock.timers.tick(AGENT_IDLE - 1000);
    assert.equal(live.work().note, 'narrowing the track');
    // quiet for AGENT_IDLE: it goes by itself
    mock.timers.tick(2000);
    assert.equal(live.work(), null);
    assert.equal(sent.at(-1), null);
    // the user takes over: it ends, and the agent can hear it until it starts again
    live.setWork('trying stiffer springs');
    const t = live.takeOver();
    assert.equal(t.note, 'trying stiffer springs');
    assert.equal(live.work(), null);
    assert.equal(live.tookOver().note, 'trying stiffer springs');
    live.setWork('asking first');
    assert.equal(live.tookOver(), null);
    live.setWork(false);
    assert.equal(live.work(), null);
  } finally {
    live.events.emit('shutdown');
    live.store.close();
    mock.timers.reset();
  }
});

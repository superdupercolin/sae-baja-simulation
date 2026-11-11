// Everything under /api: health, the team's profiles, design studies (evaluate, compare, sweep, size gears), the live event
// stream and the car on screen, and a JSON 404 for the rest. Takes the profiles store (server/db.js openProfiles) or
// a live one (server/live.js asLive), shared with /mcp.
//   GET /events   server-sent events: `profiles` / `objectives` after any change to them (open pages refresh), `show`
//                 (a view change an agent pushed: state/live applyShow), `request` (a load request was made or decided),
//                 `preview` (the agent's preview car changed: its new state, or null)
//   GET /preview  the agent's preview (server/live): a car not saved, drawn beside the car on screen, or null
//   DELETE /preview?key=   the user closes it (a search shown in it keeps running, off the screen)
//   POST /preview/stop     the user stops the search it shows (its best car so far is the result)
//   POST /preview/save { name? }   the user saves it as an agent's proposal -> the saved profile's { id, name }
//   GET /requests, POST /requests/:id { decision: loaded | dismissed }   agents' load requests and the user's answer
//   /objectives   the team's objectives (server/objectives.js)
//   GET /current  the car on screen in the page that last sent it, kept in the database ({ profile, opt, tests, at }) | 404
//   PUT /current  { profile, opt?, tests? }: what the browser shows now, its Optimize tab settings and its test inputs
//                 (state/live), so agents can use the car "current", the user's own optimizer targets and test conditions
import express from 'express';
import { asLive } from './live.js';
import { objectivesRouter } from './objectives.js';
import { profilesRouter } from './profiles.js';
import { sizingRouter } from './sizing.js';
import { studyRouter } from './study.js';

export function apiRouter(store) {
  const live = asLive(store);
  const api = express.Router();
  api.get('/health', (req, res) => res.json({ ok: true }));
  api.use('/profiles', profilesRouter(live.store));
  api.use('/objectives', objectivesRouter(live.store));
  api.use('/study', studyRouter(live));
  api.use('/study/size-gears', sizingRouter(live));
  api.get('/events', (req, res) => {
    res.set({ 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
    res.flushHeaders();
    res.write('retry: 3000\n\n');
    const send = () => res.write('event: profiles\ndata: {}\n\n');
    const sendObj = () => res.write('event: objectives\ndata: {}\n\n');
    const sendShow = (view) => res.write(`event: show\ndata: ${JSON.stringify(view)}\n\n`);
    const sendReq = () => res.write('event: request\ndata: {}\n\n');
    const sendPreview = (p) => res.write(`event: preview\ndata: ${JSON.stringify(p)}\n\n`);
    const end = () => res.end();
    const ping = setInterval(() => res.write(': ping\n\n'), 25000);
    live.events.on('profiles', send);
    live.events.on('objectives', sendObj);
    live.events.on('show', sendShow);
    live.events.on('request', sendReq);
    live.events.on('preview', sendPreview);
    live.events.once('shutdown', end);
    req.on('close', () => { clearInterval(ping); live.events.off('profiles', send); live.events.off('objectives', sendObj); live.events.off('show', sendShow); live.events.off('request', sendReq); live.events.off('preview', sendPreview); live.events.off('shutdown', end); });
  });
  api.get('/requests', (req, res) => res.json(live.requests()));
  api.post('/requests/:id', express.json(), (req, res) => {
    const d = req.body && req.body.decision;
    if (d !== 'loaded' && d !== 'dismissed') return res.status(400).json({ error: 'decision must be loaded or dismissed.' });
    const r = live.decide(req.params.id, d);
    if (!r) return res.status(404).json({ error: 'No such request.' });
    return r.error ? res.status(409).json(r) : res.json(r);
  });
  api.get('/preview', (req, res) => res.json(live.preview()));
  api.delete('/preview', (req, res) => res.json({ cleared: live.clearPreview(req.query.key || undefined) }));
  api.post('/preview/stop', (req, res) => {
    const p = live.preview();
    if (!p || !p.jobId) return res.status(404).json({ error: 'No search is shown.' });
    const j = live.jobs.cancel(p.jobId, 'user');
    if (!j || (j.status !== 'running' && j.status !== 'queued')) return res.status(409).json({ error: 'The search has already finished.' });
    return res.json({ stopping: j.id });
  });
  api.post('/preview/save', express.json(), (req, res) => {
    const p = live.preview(), name = req.body && req.body.name;
    if (!p || !p.profile) return res.status(404).json({ error: 'No car is shown to save.' });
    if (p.status === 'running' || p.status === 'queued') return res.status(409).json({ error: 'Stop the search first: the car is still changing.' });
    if (p.savedAs) return res.status(409).json({ error: `Already saved as "${p.savedAs.name}".`, ...p.savedAs });
    if (name !== undefined && (typeof name !== 'string' || !name.trim() || name.length > 48)) return res.status(400).json({ error: 'name is 1 to 48 characters.' });
    const saved = live.propose(name || p.label, p.note || 'Saved from the screen while an agent showed it.', p.profile);
    live.updatePreview(p.key, { savedAs: { id: saved.id, name: saved.name } });
    return res.status(201).json({ id: saved.id, name: saved.name });
  });
  api.get('/current', (req, res) => { const c = live.current(); return c ? res.json(c) : res.status(404).json({ error: 'No page has sent the car on screen yet.' }); });
  api.put('/current', express.json({ limit: '512kb' }), (req, res) => {
    const b = req.body || {};
    try { res.json({ at: live.setCurrent(b.profile, b.opt, b.tests).at }); } catch (e) { res.status(400).json({ error: e.message }); }
  });
  api.use((req, res) => res.status(404).json({ error: 'not found' }));
  // anything thrown in a route
  api.use((err, req, res, next) => { // eslint-disable-line no-unused-vars -- Express knows an error handler by its four arguments
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'The request is not valid JSON.' });
    if (!err.expose) console.error(err);
    res.status(err.status || 500).json({ error: err.expose ? err.message : 'Server error.' });
  });
  return api;
}

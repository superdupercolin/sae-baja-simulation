// Everything under /api: health, the team's profiles, design studies (evaluate, compare, sweep, size gears), the live event
// stream and the car on screen, and a JSON 404 for the rest. Takes the profiles store (server/db.js openProfiles) or
// a live one (server/live.js asLive), shared with /mcp.
//   GET /events   server-sent events: `profiles` / `objectives` after any change to them (open pages refresh)
//   /objectives   the team's objectives (server/objectives.js)
//   GET /current  the car on screen in the browser that last sent it ({ profile, at }) | 404
//   PUT /current  { profile, opt? }: what the browser shows now and its Optimize tab settings (state/live), so agents
//                 can use the car "current" and the user's own optimizer targets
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
    const end = () => res.end();
    const ping = setInterval(() => res.write(': ping\n\n'), 25000);
    live.events.on('profiles', send);
    live.events.on('objectives', sendObj);
    live.events.once('shutdown', end);
    req.on('close', () => { clearInterval(ping); live.events.off('profiles', send); live.events.off('objectives', sendObj); live.events.off('shutdown', end); });
  });
  api.get('/current', (req, res) => { const c = live.current(); return c ? res.json(c) : res.status(404).json({ error: 'No browser has sent the car on screen yet.' }); });
  api.put('/current', express.json({ limit: '512kb' }), (req, res) => {
    try { res.json({ at: live.setCurrent(req.body && req.body.profile, req.body && req.body.opt).at }); } catch (e) { res.status(400).json({ error: `The profile is not valid: ${e.message}` }); }
  });
  api.use((req, res) => res.status(404).json({ error: 'not found' }));
  // anything thrown in a route
  api.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'The request is not valid JSON.' });
    if (!err.expose) console.error(err);
    res.status(err.status || 500).json({ error: err.expose ? err.message : 'Server error.' });
  });
  return api;
}

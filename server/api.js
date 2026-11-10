// Everything under /api: health, the team's profiles, design studies (evaluate, compare, sweep), and a JSON 404 for
// the rest. `store` is server/db.js openProfiles(...).
import express from 'express';
import { profilesRouter } from './profiles.js';
import { studyRouter } from './study.js';

export function apiRouter(store) {
  const api = express.Router();
  api.get('/health', (req, res) => res.json({ ok: true }));
  api.use('/profiles', profilesRouter(store));
  api.use('/study', studyRouter(store));
  api.use((req, res) => res.status(404).json({ error: 'not found' }));
  // anything thrown in a route
  api.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
    if (!err.expose) console.error(err);
    res.status(err.status || 500).json({ error: err.expose ? err.message : 'Server error.' });
  });
  return api;
}

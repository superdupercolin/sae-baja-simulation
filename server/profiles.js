// /api/profiles: the team's saved profiles (lib/profiles format), checked with the same readProfile the browser uses.
//   GET    /            -> [entry]                  entry = { id, name, at, version, note, author, profile }
//   GET    /:id         -> entry | 404
//   POST   /            { name, profile, note? } -> 201 entry (the name is made unique: "Name 2"…)
//   PUT    /:id         { version, profile, name? } -> entry | 404 | 409 { error, current } when it changed since version
//   DELETE /:id         -> 204 | 404
import express from 'express';
import { readProfile, uniqueProfileName } from '../src/lib/profiles.js';

const MAX_NAME = 60, MAX_NOTE = 2000;

export function profilesRouter(store) {
  const r = express.Router();
  r.use(express.json({ limit: '512kb' }));

  // The request's profile, normalized; or a 400 response.
  const body = (req, res) => {
    let profile;
    try { profile = readProfile(req.body && req.body.profile); } catch (e) { res.status(400).json({ error: `The profile is not valid: ${e.message}` }); return null; }
    const raw = req.body.name;
    if (raw !== undefined && (typeof raw !== 'string' || !raw.trim())) { res.status(400).json({ error: 'The name must be text.' }); return null; }
    return { profile, name: raw === undefined ? undefined : raw.trim().slice(0, MAX_NAME) };
  };
  const nameFor = (wanted, id) => uniqueProfileName(store.namesExcept(id).map((n) => ({ name: n })), wanted);

  r.get('/', (req, res) => res.json(store.list()));
  r.get('/:id', (req, res) => {
    const e = store.get(req.params.id);
    return e ? res.json(e) : res.status(404).json({ error: 'No such profile.' });
  });
  r.post('/', (req, res) => {
    const b = body(req, res);
    const note = req.body && req.body.note;
    if (b && note !== undefined && typeof note !== 'string') return res.status(400).json({ error: 'The note must be text.' });
    if (b) res.status(201).json(store.create(nameFor(b.name || 'Car setup'), b.profile, { note: (note || '').slice(0, MAX_NOTE) }));
  });
  r.put('/:id', (req, res) => {
    const version = req.body && req.body.version;
    if (!Number.isInteger(version)) return res.status(400).json({ error: 'Say which version you changed (version).' });
    const b = body(req, res);
    if (!b) return;
    const now = store.get(req.params.id);
    if (!now) return res.status(404).json({ error: 'No such profile.' });
    const out = store.update(req.params.id, version, b.name ? nameFor(b.name, req.params.id) : now.name, b.profile);
    if (!out) return res.status(404).json({ error: 'No such profile.' });
    if (out.conflict) return res.status(409).json({ error: `"${out.conflict.name}" was changed by someone else since you loaded it.`, current: out.conflict });
    res.json(out);
  });
  r.delete('/:id', (req, res) => (store.remove(req.params.id) ? res.status(204).end() : res.status(404).json({ error: 'No such profile.' })));
  // malformed JSON bodies
  r.use((err, req, res, next) => (err.type === 'entity.parse.failed' ? res.status(400).json({ error: 'The request is not valid JSON.' }) : next(err)));
  return r;
}

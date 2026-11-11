// /api/objectives: the team's objectives, what a whole car should do (lib/evaluate readObjective's form), scored
// against on the Compare panel and by the study tools. Kept with the profiles (server/db.js).
//   GET    /         -> [{ name, objective, note, at }]
//   GET    /:name    -> one | 404
//   PUT    /:name    { objective, note? } -> the saved one (checked with readObjective; created or replaced)
//   DELETE /:name    -> 204 | 404
import express from 'express';
import { readObjective } from '../src/lib/evaluate.js';

export function objectivesRouter(store) {
  const r = express.Router();
  r.use(express.json({ limit: '64kb' }));
  r.get('/', (req, res) => res.json(store.objectives()));
  r.get('/:name', (req, res) => { const o = store.objective(req.params.name); return o ? res.json(o) : res.status(404).json({ error: 'No such objective.' }); });
  r.put('/:name', (req, res) => {
    const name = req.params.name.trim().slice(0, 60);
    if (!name) return res.status(400).json({ error: 'The objective needs a name.' });
    let o;
    try { o = readObjective(req.body && req.body.objective); } catch (e) { return res.status(400).json({ error: `The objective is not valid: ${e.message}` }); }
    const note = req.body.note;
    if (note !== undefined && typeof note !== 'string') return res.status(400).json({ error: 'The note must be text.' });
    res.json(store.putObjective(name, o, (note || '').slice(0, 2000)));
  });
  r.delete('/:name', (req, res) => (store.removeObjective(req.params.name) ? res.status(204).end() : res.status(404).json({ error: 'No such objective.' })));
  return r;
}

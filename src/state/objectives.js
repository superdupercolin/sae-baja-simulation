// The team's objectives (/api/objectives, server/objectives.js): what a whole car should do, for the Compare panel's
// score. Fetched when the Compare panel opens and whenever the server says they changed (state/live).
import { create } from 'zustand';
import { readObjective } from '../lib/evaluate.js';

export const useObjectives = create((set) => ({
  list: [], // [{ name, objective (read), note, at }]
  refresh: async () => {
    try {
      const r = await fetch('/api/objectives');
      if (!r.ok) return;
      const list = (await r.json()).flatMap((o) => { try { return [{ ...o, objective: readObjective(o.objective) }]; } catch { return []; } });
      set({ list });
    } catch { /* the server is down: keep what we have */ }
  },
}));

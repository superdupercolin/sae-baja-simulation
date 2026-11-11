// What an agent says it is doing on the user's screen (server/live work, show_on_screen working): { note, at, until } or
// null, from the `agent` events. While it is up (or a search an agent shows runs, state/preview), the screen has a pulsing
// border and a pill above the dock (features/agent AgentWorking), so the user keeps hands off; Take over ends it. It
// goes at `until` on its own too, in case the server stops sending.
import { create } from 'zustand';

let timer = 0;
export const useWorking = create((set, get) => ({
  work: null,
  take: (work) => {
    clearTimeout(timer);
    set({ work });
    if (work && work.until) timer = setTimeout(() => { if (get().work === work) set({ work: null }); }, Math.max(0, work.until - Date.now()));
  },
  refresh: async () => {
    try { const r = await fetch('/api/agent'); if (r.ok) get().take(await r.json()); } catch { /* the server is down: keep what we have */ }
  },
  // the user takes the screen back: the agent's work ends and a search it shows stops
  takeOver: () => { set({ work: null }); return fetch('/api/agent/stop', { method: 'POST' }).catch(() => {}); },
}));

// Agents' requests to load a car (server/screen.js load_car), shown in the banner (features/agent): fetched when the
// server says they changed (state/live). Loading goes through the profiles store's own load, so the setup on screen
// before can be put back from the Profiles menu. A forced request (load_car force, when the user asked the agent to
// load cars for them) is loaded by every open page as it arrives, once per tab, and then shown as loaded (`loaded`,
// features/agent AgentLoaded) with Undo load.
import { create } from 'zustand';
import { useOverlay } from './overlay.js';
import { useProfiles } from './profiles.js';

const answer = (id, decision) => fetch(`/api/requests/${encodeURIComponent(id)}`, {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ decision }),
});

// Forced loads this tab has applied (sessionStorage, so a reload doesn't load one again). A page applies only those made
// while it was open (a page opened later keeps its own car), and none older than FORCED_FOR (one that comes back after
// the server was away).
const FORCED_KEY = 'baja-agent-forced';
export const FORCED_FOR = 60000; // ms
const OPENED = Date.now();
const applied = () => { try { return new Set(JSON.parse(sessionStorage.getItem(FORCED_KEY)) || []); } catch { return new Set(); } };
const markApplied = (id) => {
  const s = applied(); s.add(id);
  try { sessionStorage.setItem(FORCED_KEY, JSON.stringify([...s].slice(-50))); } catch { /* storage full or off: it may load twice */ }
};

export const useAgent = create((set, get) => ({
  pending: [], // [{ id, profileId, name, note, summary: { moved, settings, curve }, at }], newest first
  msg: '',
  loaded: null, // the forced request this page just loaded, for AgentLoaded
  refresh: async () => {
    let list;
    try {
      const r = await fetch('/api/requests');
      if (!r.ok) return;
      list = await r.json();
    } catch { return; } // the server is down: keep what we have
    set({ pending: list.filter((x) => x.status === 'pending' && !x.force).sort((a, b) => b.at - a.at) });
    const done = applied();
    for (const x of list.filter((y) => y.force && y.status !== 'dismissed' && !done.has(y.id) && y.at >= OPENED && Date.now() - y.at < FORCED_FOR).sort((a, b) => a.at - b.at)) {
      markApplied(x.id);
      await get().loadForced(x);
    }
  },
  // A forced request: loaded without asking, then shown as loaded. Every open page loads it; the first to answer marks it.
  loadForced: async (req) => {
    const msg = await useProfiles.getState().loadProfile(req.profileId);
    if (!msg.startsWith('Loaded')) { set({ msg: `An agent loaded "${req.name}" on your screen, but this page couldn't: ${msg}` }); return; }
    if (useOverlay.getState().id === req.profileId) useOverlay.getState().show(null);
    await answer(req.id, 'loaded').catch(() => {}); // another page may have answered first
    set({ loaded: req });
  },
  closeLoaded: () => set({ loaded: null }),
  undoLoaded: () => set({ loaded: null, msg: useProfiles.getState().restoreBefore() || 'There was nothing to put back.' }),
  // Load it in place of the car on screen (one undo step per axle; the old setup can be put back), then say so.
  load: async (req) => {
    const msg = await useProfiles.getState().loadProfile(req.profileId);
    if (!msg.startsWith('Loaded')) { set({ msg }); return; }
    if (useOverlay.getState().id === req.profileId) useOverlay.getState().show(null); // it's the car now, not a comparison
    await answer(req.id, 'loaded');
    set({ msg: `${msg} Undo load in the Profiles menu puts back what was there.` });
    get().refresh();
  },
  dismiss: async (req) => { await answer(req.id, 'dismissed'); set({ msg: '' }); get().refresh(); },
  clearMsg: () => set({ msg: '' }),
}));

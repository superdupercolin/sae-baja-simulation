// Agents' requests to load a car (server/screen.js load_car), shown in the banner (features/agent): fetched when the
// server says they changed (state/live). Loading goes through the profiles store's own load, so the setup on screen
// before can be put back from the Profiles menu.
import { create } from 'zustand';
import { useOverlay } from './overlay.js';
import { useProfiles } from './profiles.js';

const answer = (id, decision) => fetch(`/api/requests/${encodeURIComponent(id)}`, {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ decision }),
});

export const useAgent = create((set, get) => ({
  pending: [], // [{ id, profileId, name, note, summary: { moved, settings, curve }, at }], newest first
  msg: '',
  refresh: async () => {
    try {
      const r = await fetch('/api/requests');
      if (r.ok) set({ pending: (await r.json()).filter((x) => x.status === 'pending').sort((a, b) => b.at - a.at) });
    } catch { /* the server is down: keep what we have */ }
  },
  // Load it in place of the car on screen (one undo step per axle; the old setup can be put back), then say so.
  load: async (req) => {
    const msg = await useProfiles.getState().loadProfile(req.profileId);
    if (!msg.startsWith('Loaded')) { set({ msg }); return; }
    if (useOverlay.getState().id === req.profileId) useOverlay.getState().show(null); // it's the car now, not a comparison
    await answer(req.id, 'loaded');
    set({ msg: `${msg} Put back the previous setup from the Profiles menu if you change your mind.` });
    get().refresh();
  },
  dismiss: async (req) => { await answer(req.id, 'dismissed'); set({ msg: '' }); get().refresh(); },
  clearMsg: () => set({ msg: '' }),
}));

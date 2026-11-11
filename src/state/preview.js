// A search an agent shows on the open pages (server/live's preview): while it runs, its best car so far is the compared
// car on every chart and in the Compare drawer (state/overlay), unless the user picks another car there, and the screen
// says an agent is designing, with its score and Take over (features/agent AgentWorking). When it ends the server saves a better car as a proposal and shows it
// in its place, so this only lasts as long as the search. state/live keeps it current from the `preview` events.
import { create } from 'zustand';

export const PREVIEW_ID = 'agent-preview'; // the compared car's id while it is the search's

export const usePreview = create((set, get) => ({
  // { key, label, note, source (optimize_car | optimize_axle), status (queued | running), jobId?, profile, version,
  //   progress? } or null
  preview: null,
  hidden: false, // the user picked another car to compare while this search runs
  // the server's preview, as an event gave it or fetched
  take: (p) => set((s) => ({ preview: p, ...(!p || !s.preview || s.preview.key !== p.key ? { hidden: false } : {}) })),
  refresh: async () => {
    try { const r = await fetch('/api/preview'); if (r.ok) get().take(await r.json()); } catch { /* the server is down: keep what we have */ }
  },
  setHidden: (hidden) => { if (get().preview) set({ hidden }); },
  // stops the search; the server then saves and shows its best car so far
  stop: () => fetch('/api/preview/stop', { method: 'POST' }).catch(() => {}),
}));

// The search's car as a compared car ({ id, name, version, at, profile, author, note, preview: true }), one object per
// car, so what is built from it is built once per car (progress reports alone don't rebuild anything).
let entry = { tag: null, value: null };
export function previewEntry(p) {
  if (!p || !p.profile) return null;
  const tag = `${p.key}:${p.version}`;
  if (entry.tag !== tag) entry = { tag, value: { id: PREVIEW_ID, name: p.label, version: p.version, at: p.version, profile: p.profile, author: 'agent', note: p.note, preview: true } };
  return entry.value;
}

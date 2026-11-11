// The agent's preview (server/live): a car not saved, which an agent draws beside the car on screen while it works (a
// search's best car so far as it improves, or a car it is considering). It is the compared car on every chart and in
// the Compare drawer while it is up (state/overlay), unless the user hides it or picks another car there; the banner
// (features/agent AgentPreview) says how the search is going and lets the user stop it, save the car or close it.
// state/live keeps it current from the server's `preview` events.
import { create } from 'zustand';

export const PREVIEW_ID = 'agent-preview'; // the compared car's id while it is the preview

const send = async (method, path, body) => {
  const r = await fetch(`/api/preview${path}`, { method, ...(body ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}) });
  const out = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(out.error || 'The server refused it.');
  return out;
};

export const usePreview = create((set, get) => ({
  // { key, label, note, source, status (queued | running | done | cancelled | failed | shown), jobId?, profile, version,
  //   progress?, improved?, error?, savedAs? } or null
  preview: null,
  hidden: false, // the user hid this preview's car (or picked another car to compare); a new preview shows again
  msg: '',
  // the server's preview, as an event gave it or fetched
  take: (p) => set((s) => ({ preview: p, ...(!p || !s.preview || s.preview.key !== p.key ? { hidden: false, msg: '' } : {}) })),
  refresh: async () => {
    try { const r = await fetch('/api/preview'); if (r.ok) get().take(await r.json()); } catch { /* the server is down: keep what we have */ }
  },
  setHidden: (hidden) => { if (get().preview) set({ hidden }); },
  stop: async () => { try { await send('POST', '/stop'); } catch (e) { set({ msg: e.message }); } },
  // saves the car as an agent's proposal; resolves to the saved profile's { id, name }, or null
  save: async () => {
    try { const r = await send('POST', '/save', {}); set({ msg: '' }); return r; } catch (e) { set({ msg: e.message }); return null; }
  },
  close: async () => {
    const p = get().preview;
    set({ preview: null, msg: '' });
    try { await send('DELETE', p ? `?key=${encodeURIComponent(p.key)}` : ''); } catch { /* gone already */ }
  },
}));

// The preview as a compared car ({ id, name, version, at, profile, author, note, preview: true }), one object per car
// shown, so what is built from it is built once per car (progress reports alone don't rebuild anything).
let entry = { tag: null, value: null };
export function previewEntry(p) {
  if (!p || !p.profile) return null;
  const tag = `${p.key}:${p.version}`;
  if (entry.tag !== tag) entry = { tag, value: { id: PREVIEW_ID, name: p.label, version: p.version, at: p.version, profile: p.profile, author: 'agent', note: p.note, preview: true } };
  return entry.value;
}

// The team's saved profiles (the whole car: vehicle, both designs, drivetrain), kept by the server (/api/profiles,
// server/profiles.js), and the actions that save, load, delete, export and import them. Loading puts the vehicle and
// designs in the app store (one undo step per axle) and the drivetrain in the drive store; what was there before is
// kept for this visit so it can be put back. Server actions are async and resolve to a message for the menu.
import { create } from 'zustand';
import { profileFile, profileOf, readProfile, readProfileEntry, readProfileList, sameProfile } from '../lib/profiles.js';
import { templateById } from '../lib/templates.js';
import { useDriveStore } from './drive.js';
import { carSeat, useDriver } from './driver.js';
import { useFrame } from './frame.js';
import { useStore } from './store.js';

// The profile of what is on screen now.
export const currentProfile = () => {
  const s = useStore.getState(), d = useDriveStore.getState();
  return profileOf({ veh: s.veh, geo: s.geo, drive: d, frame: useFrame.getState().frame, seat: carSeat(useDriver.getState()) });
};

// Puts a profile in place. Returns '' or an error.
function apply(profile) {
  const r = useStore.getState().loadCar(profile.vehicle, profile.designs);
  if (!r.ok) return r.error;
  useDriveStore.getState().replaceDrive(profile.drive);
  useFrame.getState().replaceFrame(profile.frame);
  useDriver.getState().takeSeat(profile.seat);
  return '';
}

const OFFLINE = 'Can\'t reach the server, so team profiles are unavailable. Profile files still download and open.';
// fetch against the page's own server. Resolves to { status, body }; throws Error(OFFLINE) when the server can't be
// reached or doesn't answer in JSON.
async function api(path, { method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch(new URL(`/api/profiles${path}`, globalThis.location.href), {
      method, headers: body ? { 'content-type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined,
    });
  } catch { throw new Error(OFFLINE); }
  if (res.status === 204) return { status: 204, body: null };
  try { return { status: res.status, body: await res.json() }; } catch { throw new Error(OFFLINE); }
}
const fail = (r) => (r.body && r.body.error) || `The server answered ${r.status}.`;

export const useProfiles = create((set, get) => {
  // Puts one entry (as the server returned it) in the list, replacing any with the same id.
  const put = (raw) => {
    const e = readProfileEntry(raw);
    if (e) set((s) => ({ list: [e, ...s.list.filter((p) => p.id !== e.id)].sort((a, b) => b.at - a.at) }));
    return e;
  };
  const drop = (id) => set((s) => ({ list: s.list.filter((p) => p.id !== id), current: s.current === id ? null : s.current }));
  // Runs a server action; a failure to reach the server becomes the menu's message.
  const run = async (fn) => {
    try { const msg = await fn(); set({ offline: false }); return msg; } catch (e) { if (e.message === OFFLINE) set({ offline: true }); return e.message; }
  };

  return {
    list: [], // [{ id, name, at, version, profile }], newest first
    loading: false,
    offline: false,
    current: null, // id of the profile last saved or loaded
    before: null, // { name, profile }: what was in place before the last load (not saved)

    // Fetches the list. Resolves to '' or a message.
    refresh: () => run(async () => {
      set({ loading: true });
      try {
        const r = await api('');
        if (r.status !== 200) throw new Error(fail(r));
        set({ list: readProfileList(r.body) });
        return '';
      } finally { set({ loading: false }); }
    }),
    // Saves what is on screen as a new profile.
    saveProfile: (name) => run(async () => {
      const r = await api('', { method: 'POST', body: { name: name.trim() || 'Car setup', profile: currentProfile() } });
      if (r.status !== 201) return fail(r);
      const e = put(r.body);
      set({ current: e.id });
      return `Saved "${e.name}".`;
    }),
    // Overwrites a saved profile with what is on screen, unless someone else changed it since it was fetched.
    updateProfile: (id) => run(async () => {
      const p = get().list.find((x) => x.id === id);
      if (!p) return 'That profile is gone.';
      const r = await api(`/${encodeURIComponent(id)}`, { method: 'PUT', body: { version: p.version, profile: currentProfile() } });
      if (r.status === 404) { drop(id); return `"${p.name}" was deleted by someone else.`; }
      if (r.status === 409) { put(r.body.current); return `${r.body.error} Load it to see their version, or save yours as a new profile.`; }
      if (r.status !== 200) return fail(r);
      put(r.body);
      set({ current: id });
      return `Updated "${p.name}".`;
    }),
    // Fetches the latest copy of a profile and puts it in place.
    loadProfile: (id) => run(async () => {
      const r = await api(`/${encodeURIComponent(id)}`);
      if (r.status === 404) { drop(id); return 'That profile was deleted.'; }
      if (r.status !== 200) return fail(r);
      const p = put(r.body);
      if (!p) return 'That profile could not be read.';
      const now = currentProfile();
      const err = apply(p.profile);
      if (err) return `"${p.name}" could not be loaded: ${err}`;
      set({ current: id, before: { name: p.name, profile: now } });
      return `Loaded "${p.name}".`;
    }),
    // Puts one of the app's starting cars (lib/templates) in place, as an unsaved setup; Undo load puts back what was there.
    loadTemplate: (id) => {
      const t = templateById(id);
      if (!t) return 'That starting car is gone.';
      const now = currentProfile();
      const err = apply(t.profile);
      if (err) return `"${t.name}" could not be loaded: ${err}`;
      set({ current: null, before: { name: t.name, profile: now } });
      return `Started from "${t.name}". Save it under a name to keep your changes.`;
    },
    // Puts back what was in place before the last load.
    restoreBefore: () => {
      const b = get().before;
      if (!b) return '';
      const err = apply(b.profile);
      if (err) return `Could not put it back: ${err}`;
      set({ before: null, current: null });
      return `Put back the setup from before loading "${b.name}".`;
    },
    deleteProfile: (id) => run(async () => {
      const p = get().list.find((x) => x.id === id);
      const r = await api(`/${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (r.status !== 204 && r.status !== 404) return fail(r);
      drop(id);
      return `Deleted "${p ? p.name : 'the profile'}".`;
    }),
    // A file of a saved profile, or of what is on screen (no id). Returns { name, text }.
    exportProfile: (id) => {
      const p = get().list.find((x) => x.id === id);
      const name = p ? p.name : 'Car setup';
      return { name, text: profileFile(name, p ? p.profile : currentProfile()) };
    },
    // Reads a profile file and adds it to the team's profiles (it is not loaded).
    importProfile: (text, fileName = '') => run(async () => {
      let o;
      try { o = JSON.parse(text); } catch { return 'Could not open: the file is not valid JSON.'; }
      let profile;
      try { profile = readProfile(o); } catch (e) { return `Could not open: ${e.message}`; }
      const name = (typeof o.name === 'string' && o.name.trim()) || fileName || 'Imported setup';
      const r = await api('', { method: 'POST', body: { name, profile } });
      if (r.status !== 201) return fail(r);
      return `Added "${put(r.body).name}". Load it to use it.`;
    }),
    // Whether what is on screen differs from the saved profile `id`.
    changedFrom: (id) => {
      const p = get().list.find((x) => x.id === id);
      return !!p && !sameProfile(p.profile, currentProfile());
    },
  };
});

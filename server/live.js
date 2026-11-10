// What the server shares live, beside the profiles database: an event for every change to the profiles (so open
// pages refresh their list, and an agent's proposal shows up while someone is looking), and the car on screen in the
// browser (so agents can use "current"). Only kept in memory: the last page to send its car wins (pages send on a
// change and on getting focus, so that is the page in use).
import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import { readProfile } from '../src/lib/profiles.js';

// live: { store (the profiles store, sending 'profiles' after each change), events, current() / setCurrent(profile, opt),
//   pages() (open pages listening), show(view), requestLoad(...) / requests() / request(id) / decide(id, decision) }.
// Takes a store from server/db.js openProfiles, or something already live.
export function asLive(x) {
  if (x && x.events) return x;
  const events = new EventEmitter();
  events.setMaxListeners(0); // one per open page
  const changed = (f) => (...a) => { const r = f(...a); events.emit('profiles'); return r; };
  const store = { ...x, create: changed(x.create), update: changed(x.update), remove: changed(x.remove) };
  const objChanged = (f) => (...a) => { const r = f(...a); events.emit('objectives'); return r; };
  if (x.putObjective) Object.assign(store, { putObjective: objChanged(x.putObjective), removeObjective: objChanged(x.removeObjective) });
  let current = null; // { profile, at }
  const requests = new Map();
  return {
    store, events,
    current: () => current,
    // throws if it isn't a profile. opt: the page's Optimize tab settings (lib/optimizer optSaved's form), or null
    setCurrent: (profile, opt = null) => {
      current = { profile: readProfile(profile), opt: opt && typeof opt === 'object' ? opt : null, at: Date.now() };
      events.emit('current');
      return current;
    },
    // How many pages are open and listening (their event streams).
    pages: () => events.listenerCount('show'),
    // A view change for every open page (state/live applyShow): what's shown, never the car itself.
    show: (view) => { events.emit('show', view); return events.listenerCount('show'); },
    // An agent's request to load a saved profile in place of the car on screen: shown to the user, who loads or
    // dismisses it. Kept in memory: { id, profileId, name, note, summary, status: pending | loaded | dismissed, at, decidedAt }.
    requestLoad: (r) => {
      const req = { ...r, id: randomUUID(), status: 'pending', at: Date.now() };
      requests.set(req.id, req);
      for (const [k, v] of requests) if (requests.size > 50 && v.status !== 'pending') requests.delete(k);
      events.emit('request');
      return req;
    },
    requests: () => [...requests.values()].sort((a, b) => b.at - a.at),
    request: (id) => requests.get(id) || null,
    decide: (id, decision) => {
      const r = requests.get(id);
      if (!r || r.status !== 'pending') return r ? { error: `That request was already ${r.status}.` } : null;
      Object.assign(r, { status: decision, decidedAt: Date.now() });
      events.emit('request');
      return r;
    },
  };
}

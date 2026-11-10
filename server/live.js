// What the server shares live, beside the profiles database: an event for every change to the profiles (so open
// pages refresh their list, and an agent's proposal shows up while someone is looking), and the car on screen in the
// browser (so agents can use "current"). Only kept in memory: the last page to send its car wins (pages send on a
// change and on getting focus, so that is the page in use).
import { EventEmitter } from 'node:events';
import { readProfile } from '../src/lib/profiles.js';

// live: { store (the profiles store, sending 'profiles' after each change), events, current() / setCurrent(profile, opt) }.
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
  return {
    store, events,
    current: () => current,
    // throws if it isn't a profile. opt: the page's Optimize tab settings (lib/optimizer optSaved's form), or null
    setCurrent: (profile, opt = null) => {
      current = { profile: readProfile(profile), opt: opt && typeof opt === 'object' ? opt : null, at: Date.now() };
      events.emit('current');
      return current;
    },
  };
}

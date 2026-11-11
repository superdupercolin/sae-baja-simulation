// What the server shares live, beside the profiles database: an event for every change to the profiles (so open
// pages refresh their list, and an agent's proposal shows up while someone is looking), and the car on screen in the
// browser (so agents can use "current"), with its Optimize tab settings and test inputs. The last page to send its car
// wins (pages send on a change and on getting focus, so that is the page in use); it is kept in the database when the
// store can (server/db.js current / putCurrent), so "current" is the car as the user left it, across restarts and with
// no page open.
import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import { readTests } from '../src/lib/evaluate.js';
import { createJobs } from './jobs.js';
import { readProfile } from '../src/lib/profiles.js';

// live: { store (the profiles store, sending 'profiles' after each change), events, current() / setCurrent(profile, opt, tests),
//   pages() (open pages listening), show(view), requestLoad(...) / requests() / request(id) / decide(id, decision),
//   jobs (server/jobs.js) }.
// Takes a store from server/db.js openProfiles, or something already live.
export function asLive(x) {
  if (x && x.events) return x;
  const events = new EventEmitter();
  events.setMaxListeners(0); // one per open page
  const changed = (f) => (...a) => { const r = f(...a); events.emit('profiles'); return r; };
  const store = { ...x, create: changed(x.create), update: changed(x.update), remove: changed(x.remove) };
  const objChanged = (f) => (...a) => { const r = f(...a); events.emit('objectives'); return r; };
  if (x.putObjective) Object.assign(store, { putObjective: objChanged(x.putObjective), removeObjective: objChanged(x.removeObjective) });
  // { profile, opt, tests, at }: as the store kept it, if it still reads (a profile from an older format may not)
  const read = (c) => {
    const opt = c.opt && typeof c.opt === 'object' ? c.opt : null;
    let profile, tests = null;
    try { profile = readProfile(c.profile); } catch (e) { throw new Error(`The profile is not valid: ${e.message}`, { cause: e }); }
    try { if (c.tests != null) tests = readTests(c.tests); } catch (e) { throw new Error(`The test inputs are not valid: ${e.message}`, { cause: e }); }
    return { profile, opt, tests, at: c.at ?? Date.now() };
  };
  let current = null;
  // the kept car; test inputs that no longer read (their limits changed) are dropped, a profile that doesn't drops it all
  const kept = x.current && x.current();
  if (kept) try { current = read(kept); } catch { try { current = read({ ...kept, tests: null }); } catch { current = null; } }
  const requests = new Map();
  return {
    store, events,
    // background jobs (server/jobs.js), kept in the store's database
    jobs: createJobs(x, events),
    current: () => current,
    // throws if it isn't a profile, or tests aren't test inputs. opt: the page's Optimize tab settings (lib/optimizer
    // optSaved's form), or null; tests: the page's test inputs (lib/evaluate readTests: every one, defaults filled in), or null
    setCurrent: (profile, opt = null, tests = null) => {
      current = read({ profile, opt, tests });
      if (x.putCurrent) x.putCurrent(current);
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

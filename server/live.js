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

export const AGENT_IDLE = 90_000; // ms after an agent's last call that its work on the screen ends by itself
import { readProfile, uniqueProfileName } from '../src/lib/profiles.js';

// live: { store (the profiles store, sending 'profiles' after each change), events, current() / setCurrent(profile, opt, tests),
//   pages() (open pages listening), show(view), requestLoad(...) / requests() / request(id) / decide(id, decision),
//   jobs (server/jobs.js), preview() / setPreview(p) / updatePreview(key, patch) / clearPreview(key?), propose(name, note,
//   profile), work() / setWork(note | false) / touchAgent() / takeOver() / tookOver() }.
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
  // The agent's preview: one car, not saved, drawn on the open pages beside the car on screen while a search shown on
  // them runs (its best car so far). When the search ends its result is saved as a proposal and shown in its place, so
  // the preview only lasts as long as the search. Kept in memory; every change goes out as a 'preview' event.
  // { key (one per search), label, note, source (optimize_car | optimize_axle), status (queued | running), jobId?,
  // profile? (null until there is a car), version (up by one each time the car changes), progress? ({ evals, seconds,
  // start: { score, broken }, best }), at }
  let preview = null, version = 0;
  // What an agent says it is doing on the user's screen (show_on_screen working), so the user keeps hands off while it
  // designs: { note, at, until } or null. It lasts AGENT_IDLE past the agent's last call to /mcp (touchAgent), so an
  // agent that stops answering doesn't leave it up. The user can take over (POST /api/agent/stop): it ends, a search shown
  // on the pages stops, and the agent hears it from show_on_screen (tookOver).
  let work = null, workTimer = null, tookOver = null;
  const sendWork = () => events.emit('agent', work);
  const expireWork = () => {
    clearTimeout(workTimer);
    if (!work) return;
    const left = work.until - Date.now();
    if (left <= 0) { work = null; sendWork(); return; }
    workTimer = setTimeout(expireWork, left + 50);
    workTimer.unref?.();
  };
  events.once('shutdown', () => clearTimeout(workTimer));
  const setPreview = (p, carChanged = false) => {
    preview = p ? { profile: null, ...p, version: carChanged ? ++version : (p.version ?? version), at: Date.now() } : null;
    events.emit('preview', preview);
    return preview;
  };
  const live = {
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
    // dismisses it, or with force, loaded by every open page at once. Kept in memory: { id, profileId, name, note,
    // summary, force?, status: pending | loaded | dismissed, at, decidedAt }.
    requestLoad: (r) => {
      const req = { ...r, id: randomUUID(), status: 'pending', at: Date.now() };
      requests.set(req.id, req);
      for (const [k, v] of requests) if (requests.size > 50 && v.status !== 'pending') requests.delete(k);
      events.emit('request');
      return req;
    },
    requests: () => [...requests.values()].sort((a, b) => b.at - a.at),
    request: (id) => requests.get(id) || null,
    // The request once it is answered, or as it is after ms.
    awaitRequest: (id, ms) => new Promise((resolve) => {
      const done = () => { const r = requests.get(id); if (!r || r.status !== 'pending') finish(); };
      const finish = () => { clearTimeout(timer); events.off('request', done); resolve(requests.get(id) || null); };
      const timer = setTimeout(finish, ms);
      events.on('request', done);
      done();
    }),
    preview: () => preview,
    // a new preview in place of the one shown (a new search)
    setPreview: (p) => { const { version: _, ...rest } = p; return setPreview(rest, Boolean(p.profile)); },
    // changes to the preview with this key, if it is still the one shown; a profile in patch is the new car
    updatePreview: (key, patch) => (preview && preview.key === key ? setPreview({ ...preview, ...patch, key }, Boolean(patch.profile)) : null),
    // takes the preview off the pages (only if it is the one with this key, when given)
    clearPreview: (key) => {
      if (!preview || (key !== undefined && preview.key !== key)) return false;
      setPreview(null);
      return true;
    },
    // A search shown on the pages has ended: its better car (if any) is saved as a proposal and shown in place of the
    // preview. Returns the saved profile's { id, name }, or null.
    endShown: (key, profile, name, note) => {
      const saved = profile ? live.propose(name, note, profile) : null;
      const showing = preview && preview.key === key;
      if (saved && showing) events.emit('show', { show: saved.id }); // before the preview goes, so the car stays drawn
      if (showing) setPreview(null);
      return saved ? { id: saved.id, name: saved.name } : null;
    },
    work: () => work,
    // the agent starts (a note: what it is doing) or ends (false) its work on the screen
    setWork: (note) => {
      const now = Date.now();
      work = note ? { note: String(note), at: work ? work.at : now, until: now + AGENT_IDLE } : null;
      if (note) tookOver = null;
      sendWork();
      expireWork();
      return work;
    },
    // any call from an agent: its work on the screen goes on (the pages hear the new end time at most every 10 s)
    touchAgent: () => {
      if (!work) return;
      const until = Date.now() + AGENT_IDLE, sent = work.until;
      work = { ...work, until };
      if (until - sent > 10_000) sendWork();
      expireWork();
    },
    // the user takes the screen back: the agent's work ends and a search shown on the pages stops
    takeOver: () => {
      const was = work, search = preview && preview.jobId;
      if (!was && !search) return null;
      tookOver = { at: Date.now(), note: was ? was.note : preview.label };
      work = null;
      sendWork();
      expireWork();
      if (search) live.jobs.cancel(search, 'user');
      return tookOver;
    },
    tookOver: () => tookOver,
    // Saves a car as an agent's proposal: a new profile "Proposal: <name>", with the note, author agent.
    propose: (name, note, profile) => store.create(uniqueProfileName(store.namesExcept().map((n) => ({ name: n })), `Proposal: ${String(name).trim()}`),
      profile, { note: String(note || '').trim(), author: 'agent' }),
    decide: (id, decision) => {
      const r = requests.get(id);
      if (!r || r.status !== 'pending') return r ? { error: `That request was already ${r.status}.` } : null;
      Object.assign(r, { status: decision, decidedAt: Date.now() });
      events.emit('request');
      return r;
    },
  };
  return live;
}

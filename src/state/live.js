// The page's live link with its server (server/live.js): it sends the car on screen (with its Optimize tab settings and
// test inputs, so agents run the user's own targets under the user's own test conditions) as it changes, and again when the
// page gets focus or comes into view, so "current" (for agents) is the car on the page in use, refreshes the profile list when the server says the profiles changed (an agent's proposal shows
// up at once), applies a link's ?show= and ?compare= when the page opens, applies the view changes agents push
// (applyShow), fetches agents' load requests for the banner (state/agent) and follows the agent's preview car
// (state/preview). Each time the event stream (re)connects it fetches all of these, so nothing missed while the server
// was away (a restart, a rebuilt container) stays missing. Started once, from main.jsx.
import { useCompare } from './compare.js';
import { useDriveStore } from './drive.js';
import { useDriveSims } from './driveSims.js';
import { useAgent } from './agent.js';
import { usePreview } from './preview.js';
import { useWorking } from './working.js';
import { useObjectives } from './objectives.js';
import { useOverlay } from './overlay.js';
import { currentProfile, useProfiles } from './profiles.js';
import { useDriver } from './driver.js';
import { useFrame } from './frame.js';
import { TEST_KEYS } from '../lib/evaluate.js';
import { optSaved } from '../lib/optimizer.js';
import { useStore } from './store.js';
import { useCompareDrawer } from './settingsDrawer.js';
import { FOCUS_BY_ID } from '../lib/focus.js';

const SEND_AFTER = 500; // ms after the last change

// The test inputs the page runs its sims with (the suspension tests in the store, the drivetrain ones in state/driveSims),
// as /api/study takes them.
const testInputs = () => {
  const all = { ...useStore.getState().sim, ...useDriveSims.getState().inputs };
  return Object.fromEntries(TEST_KEYS.filter((k) => Number.isFinite(all[k])).map((k) => [k, all[k]]));
};

// ?show=<id> or ?compare=current,<id> compares that saved car with the car on screen, on the Compare panel and every
// chart. Then the address loses them, so a reload or a shared link of the page doesn't repeat them.
export function applyLink() {
  const q = new URLSearchParams(location.search);
  const show = q.get('show'), compare = q.get('compare');
  if (!show && !compare) return;
  // the compared car: show=, or the first saved car in compare= (the car on screen is always the other side)
  const other = show || (compare || '').split(',').map((s) => s.trim()).find((s) => s && s !== 'current');
  if (other) useOverlay.getState().show(other);
  history.replaceState(null, '', location.pathname + location.hash);
}

// What an agent points at (show_on_screen focus): the element with data-focus="<id>" (a chart, lib/focus, or a Compare
// row) is scrolled into view and pulses in the accent (.is-focus, components/agent.css) until the user does something (a click, a key,
// the wheel, a touch) or the agent points at something else, so someone looking away still finds it. One at a time. It
// waits for the element, up to 2 s, as a page change slides the new page in first.
let focused = null;
const USER = ['pointerdown', 'keydown', 'wheel', 'touchstart'];
const unfocus = () => {
  if (focused) focused.classList.remove('is-focus');
  focused = null;
  for (const t of USER) window.removeEventListener(t, unfocus, true);
};
export function focusOn(id, delay = 0) {
  const sel = `[data-focus="${CSS.escape(id)}"]`, until = performance.now() + delay + 2000;
  const look = () => {
    const el = document.querySelector(sel);
    if (!el) { if (performance.now() < until) requestAnimationFrame(look); return; }
    unfocus();
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({ block: 'center', behavior: still ? 'auto' : 'smooth' });
    void el.offsetWidth; // the pulse starts over
    el.classList.add('is-focus');
    focused = el;
    for (const t of USER) window.addEventListener(t, unfocus, { capture: true, passive: true });
  };
  setTimeout(() => requestAnimationFrame(look), delay);
}

// A view change an agent pushed (server/screen.js show_on_screen): what the pages show, never the car. { page?, section?,
// show? (a saved profile id, or null), compare?, baseline?, objective?, scenario?, play?, focus? }.
export function applyShow(v) {
  if (v.show !== undefined) { useOverlay.getState().show(v.show); if (v.show) useProfiles.getState().refresh(); }
  if (v.compare && v.show === undefined) { const other = v.compare.find((k) => k !== 'current'); if (other) useOverlay.getState().show(other); }
  if (v.objective !== undefined) useCompare.getState().setObjective(v.objective);
  const chart = v.focus && FOCUS_BY_ID[v.focus];
  const at = v.scenario ? 'simulation' : v.section || v.page || (chart && (chart.section || chart.page));
  const moving = Boolean(at) && location.hash !== `#${at}`;
  if (at) location.hash = `#${at}`;
  if (v.focus) {
    if (!chart) useCompareDrawer.getState().setOpen(true); // a metric id: its row in the Compare drawer
    if (chart && chart.edit) useStore.getState().setEdit({ ...chart.edit, ...(chart.edit.ax ? { sel: null } : {}) }); // the Geometry view it is in
    focusOn(v.focus, moving ? 300 : 0); // after the page's slide (layout.css page transitions, 220 ms)
  }
  if (v.scenario) {
    useStore.getState().setMotion(v.scenario);
    // Allow page navigation to finish before starting the shared clock.
    if (v.play) setTimeout(() => {
      if (useStore.getState().scenario === v.scenario) useStore.getState().pbStart(v.scenario, true);
    }, 100);
  }
}


// A rebuilt app (port 3000's container, after a merge) drops the event stream; when it comes back, or the page gets
// focus again, a page still running the old build would miss what the new one adds. Compare the entry script the server now serves with this page's and
// reload onto the new build when they differ: the car and settings are in localStorage and the address keeps the
// page. A field being typed in is left alone until it loses focus. The dev server's entry never changes.
async function checkBuild() {
  const entry = (doc) => doc.querySelector('script[type="module"][src]')?.getAttribute('src') ?? null;
  const mine = entry(document);
  if (!mine) return;
  let html;
  try { html = await (await fetch('/', { cache: 'no-store' })).text(); } catch { return; }
  const now = entry(new DOMParser().parseFromString(html, 'text/html'));
  if (!now || now === mine) return;
  const reload = () => location.reload();
  const typing = document.activeElement?.matches?.('input, textarea, select');
  if (typing) document.activeElement.addEventListener('blur', reload, { once: true });
  else reload();
}

export function startLive() {
  applyLink();
  // the car on screen, whenever the vehicle, a design, the drivetrain, the frame, the seat of a car that carries its own
  // or a test input changes (and once now)
  let timer = 0, last = '';
  const send = () => {
    timer = 0;
    const body = JSON.stringify({ profile: currentProfile(), opt: optSaved(useStore.getState().opt), tests: testInputs() });
    if (body === last) return;
    last = body;
    fetch('/api/current', { method: 'PUT', headers: { 'content-type': 'application/json' }, body }).catch(() => { last = ''; });
  };
  const soon = () => { clearTimeout(timer); timer = setTimeout(send, SEND_AFTER); };
  useStore.subscribe((s, prev) => { if (s.veh !== prev.veh || s.geo !== prev.geo || s.opt !== prev.opt || s.sim !== prev.sim) soon(); });
  useDriveStore.subscribe(soon);
  useDriveSims.subscribe(soon);
  useFrame.subscribe((s, prev) => { if (s.frame !== prev.frame) soon(); });
  useDriver.subscribe((s) => { if (s.car) soon(); });
  soon();
  // the page in use is the one whose car counts: send it again (even unchanged) when it gets focus or comes into view
  // (and if the app was rebuilt while it was away, reload onto the new build)
  const again = () => { last = ''; soon(); checkBuild(); };
  window.addEventListener('focus', again);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') again(); });
  // the profile list, whenever it changes on the server; a profile shown on the pages needs the list from the start
  if (typeof EventSource === 'function') {
    const events = new EventSource('/api/events');
    events.addEventListener('profiles', () => useProfiles.getState().refresh());
    events.addEventListener('objectives', () => useObjectives.getState().refresh());
    events.addEventListener('show', (e) => { try { applyShow(JSON.parse(e.data)); } catch { /* not a view */ } });
    events.addEventListener('request', () => useAgent.getState().refresh());
    events.addEventListener('preview', (e) => { try { usePreview.getState().take(JSON.parse(e.data)); } catch { /* not a preview */ } });
    events.addEventListener('agent', (e) => { try { useWorking.getState().take(JSON.parse(e.data)); } catch { /* not a note */ } });
    // on connecting, and again after the stream drops and comes back: whatever changed meanwhile
    events.addEventListener('open', () => {
      checkBuild();
      useAgent.getState().refresh();
      usePreview.getState().refresh();
      useWorking.getState().refresh();
      if (useProfiles.getState().list.length || useOverlay.getState().id) useProfiles.getState().refresh();
    });
  }
  if (useOverlay.getState().id) useProfiles.getState().refresh();
}

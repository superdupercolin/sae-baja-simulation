// The page's live link with its server (server/live.js): it sends the car on screen (and its Optimize tab settings, so
// agents can run the user's own targets) as it changes, and again when the
// page gets focus or comes into view, so "current" (for agents) is the car on the page in use, refreshes the profile list when the server says the profiles changed (an agent's proposal shows
// up at once), and applies a link's ?show= and ?compare= when the page opens. Started once, from main.jsx.
import { useCompare } from './compare.js';
import { useDriveStore } from './drive.js';
import { useObjectives } from './objectives.js';
import { useOverlay } from './overlay.js';
import { currentProfile, useProfiles } from './profiles.js';
import { optSaved } from '../lib/optimizer.js';
import { useStore } from './store.js';

const SEND_AFTER = 500; // ms after the last change

// ?show=<id> puts that saved profile on the pages; ?compare=<key>,<key> picks the Compare page's cars ("current" or
// ids). Then the address loses them, so a reload or a shared link of the page doesn't repeat them.
export function applyLink() {
  const q = new URLSearchParams(location.search);
  const show = q.get('show'), compare = q.get('compare');
  if (!show && !compare) return;
  if (show) useOverlay.getState().show(show);
  if (compare) useCompare.getState().setPicked(compare.split(',').map((s) => s.trim()).filter(Boolean));
  history.replaceState(null, '', location.pathname + location.hash);
}

export function startLive() {
  applyLink();
  // the car on screen, whenever the vehicle, a design or the drivetrain changes (and once now)
  let timer = 0, last = '';
  const send = () => {
    timer = 0;
    const body = JSON.stringify({ profile: currentProfile(), opt: optSaved(useStore.getState().opt) });
    if (body === last) return;
    last = body;
    fetch('/api/current', { method: 'PUT', headers: { 'content-type': 'application/json' }, body }).catch(() => { last = ''; });
  };
  const soon = () => { clearTimeout(timer); timer = setTimeout(send, SEND_AFTER); };
  useStore.subscribe((s, prev) => { if (s.veh !== prev.veh || s.geo !== prev.geo || s.opt !== prev.opt) soon(); });
  useDriveStore.subscribe(soon);
  soon();
  // the page in use is the one whose car counts: send it again (even unchanged) when it gets focus or comes into view
  const again = () => { last = ''; soon(); };
  window.addEventListener('focus', again);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') again(); });
  // the profile list, whenever it changes on the server; a profile shown on the pages needs the list from the start
  if (typeof EventSource === 'function') {
    const events = new EventSource('/api/events');
    events.addEventListener('profiles', () => useProfiles.getState().refresh());
    events.addEventListener('objectives', () => useObjectives.getState().refresh());
  }
  if (useOverlay.getState().id) useProfiles.getState().refresh();
}

// What agents may do to the user's screen, for server/mcp.js: push a view change to every open page (show_on_screen),
// and ask the user to load a saved car in place of theirs (load_car), which only the user's click does, or with force,
// load it at once (when the user has asked the agent to): every open page loads it and says so, with Undo load. Both go
// out on the live event stream (server/live.js) and are applied by the page (state/live, state/agent).
import { SCENARIOS } from '../src/lib/scenarios.js';
import { DRIVE_SCENARIOS } from '../src/lib/driveSims.js';
import { carDiff } from '../src/lib/evaluate.js';
import { FOCUS, FOCUS_BY_ID, FOCUS_ROWS } from '../src/lib/focus.js';

// resources: How to, Terms and Models (the model reference); assumptions is its old name and still opens it
export const PAGES = ['suspension', 'drivetrain', 'simulation', 'compare', 'resources', 'assumptions'];
export const SUSPENSION_SCENARIOS = SCENARIOS.filter(s => !['accel', 'hill'].includes(s.value)).map((s) => s.value);
export const DRIVE_SCENARIO_IDS = DRIVE_SCENARIOS.map((s) => s.value);
const bad = (message, status = 400) => Object.assign(new Error(message), { status, expose: true });

// A view request checked against the saved profiles: { page?, section?, show? (id | null), compare? (keys), baseline?,
// objective? (name | null), scenario?, play?, focus? (a chart id from lib/focus, or a metric id: its Compare row) }.
// Returns the view to send; throws naming the problem.
export function readView(v, store) {
  const out = {};
  const known = (id) => id === 'current' || !!store.get(id);
  if (v.page !== undefined) { if (!PAGES.includes(v.page)) throw bad(`page must be one of ${PAGES.join(', ')}.`); out.page = v.page === 'assumptions' ? 'resources' : v.page; }
  if (v.section !== undefined) {
    if (typeof v.section !== 'string' || !/^(sec|drive|sim)-[a-z-]+$/.test(v.section)) throw bad('section is a section anchor such as sec-travel, sec-geo, sec-sims, sec-loads or drive-sims.');
    out.section = v.section;
  }
  if (v.show !== undefined) { if (v.show !== null && !store.get(v.show)) throw bad(`show: no saved profile has the id "${v.show}".`, 404); out.show = v.show; }
  if (v.compare !== undefined) {
    if (!Array.isArray(v.compare) || !v.compare.length || v.compare.length > 6) throw bad('compare is a list of 1 to 6 cars: "current" or saved profile ids.');
    const unknown = v.compare.filter((k) => !known(k));
    if (unknown.length) throw bad(`compare: no saved profile has the id ${unknown.map((k) => `"${k}"`).join(', ')}.`, 404);
    out.compare = v.compare;
  }
  if (v.baseline !== undefined) { if (!known(v.baseline)) throw bad(`baseline: no saved profile has the id "${v.baseline}".`, 404); out.baseline = v.baseline; }
  if (v.objective !== undefined) {
    if (v.objective !== null && !(store.objective && store.objective(v.objective))) throw bad(`objective: no saved objective is called "${v.objective}".`, 404);
    out.objective = v.objective;
  }
  if (v.scenario !== undefined) {
    if (![...SUSPENSION_SCENARIOS, ...DRIVE_SCENARIO_IDS].includes(v.scenario)) throw bad(`scenario must be one of ${SUSPENSION_SCENARIOS.join(', ')} (suspension) or ${DRIVE_SCENARIO_IDS.join(', ')} (drivetrain).`);
    out.scenario = v.scenario;
  }
  if (v.play !== undefined) out.play = Boolean(v.play);
  if (v.focus !== undefined) {
    const f = FOCUS_BY_ID[v.focus];
    if (!f && !FOCUS_ROWS.has(v.focus)) throw bad(`focus is a chart (${FOCUS.map((x) => x.id).join(', ')}) or a metric id (its row in the Compare drawer); "${v.focus}" is neither.`);
    // a chart is on one page: what else was asked for must be that page
    const on = out.scenario ? 'simulation' : out.section ? null : out.page;
    if (f && on && on !== 'compare' && on !== f.page) throw bad(`focus "${f.id}" is on the ${f.page} page, not ${on}.`);
    if (f && out.section && f.section && out.section !== f.section) throw bad(`focus "${f.id}" is in section ${f.section}, not ${out.section}.`);
    out.focus = v.focus;
  }
  if (!Object.keys(out).length) throw bad('Say what to show: page, section, show, compare, baseline, objective, scenario, play or focus.');
  return out;
}

// The request a load_car call makes: the saved profile and what it would change in the car on screen. force: the pages
// load it without asking (they still say what was loaded), so a page has to be open to do it.
export function loadRequest(live, id, note = '', force = false) {
  const e = live.store.get(id);
  if (!e) throw bad(`No saved profile has the id "${id}". Save the design first (propose_car), then ask to load it.`, 404);
  const cur = live.current();
  if (!cur) throw bad('No page has the app open, so there is no car on screen to load it into. Ask the user to open the app.', 404);
  const d = carDiff(cur.profile, e.profile);
  // a point's move, or a change of layout (key layout: from and to, no move)
  const moved = Object.entries(d.moved).flatMap(([ax, ms]) => ms.map((m) => (m.key === 'layout' ? { axle: ax, key: m.key, from: m.from, to: m.to } : { axle: ax, key: m.key, d: m.d })));
  if (!moved.length && !d.settings.length && !d.curve) throw bad(`"${e.name}" is the same as the car on screen, so there is nothing to load.`, 409);
  if (force && !live.pages()) throw bad('No page is open to load it on. Ask the user to open the app.', 404);
  return live.requestLoad({ profileId: id, name: e.name, note: String(note || e.note || '').slice(0, 2000), summary: { moved, settings: d.settings, curve: d.curve }, ...(force ? { force: true } : {}) });
}

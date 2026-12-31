// The chassis frame (lib/frame): its tubes and nodes (saved on this device as `baja-frame-v1`, and in profiles), and
// its analysis. The analysis is the server's (/api/frame/analyze: the frame solver container), asked for whenever the
// frame, a pickup hardpoint or the vehicle changes (half a second after the last change). Each test's peak tube
// stresses are then the unit cases summed over the test's samples (lib/frame testStress), one test per tick, off the
// render, whenever the analysis or the sims change. Results are only shown for the car they were worked out for.
import { create } from 'zustand';
import { AXES, CAMS, D2R } from '../lib/constants.js';
import { clone, loadJSON, saveJSON } from '../lib/format.js';
import { FRAME_KEY, TUBE_TYPES, TYPE_LIMITS, addTube, placeFrame, placeNode, readFrame, removeTube, splitTube, testStress, unitTable } from '../lib/frame.js';
import { frameLoadSampler } from '../lib/sims.js';
import { START } from './startCar.js';
import { useStore } from './store.js';

const initial = () => { try { return readFrame(loadJSON(FRAME_KEY, START.frame)); } catch { return clone(START.frame); } };
const ANALYZE_AFTER = 500;

// What the analysis depends on: the frame, the pickups' hardpoints and wheel centers, and the vehicle's weights.
const keyOf = (frame, geo, veh) => JSON.stringify({ frame, pts: AXES.map((ax) => [geo[ax].pts, geo[ax].wc]), veh: [veh.weight, veh.fpct, veh.wb, veh.cgh, veh.wuF, veh.wuR] });

export const useFrame = create((set, get) => {
  const save = (frame) => { set({ frame }); saveJSON(FRAME_KEY, frame); };
  return {
    frame: initial(),
    // status: idle (nothing asked yet) | solving | ready | offline (the solver or the server isn't running) | error
    status: 'idle',
    message: '',
    analysis: null,   // { key, placed, table, twist, solver, relief }
    results: {},      // test -> lib/frame testStress result, for analysis.key and the sims they were summed from
    resultsFor: null, // { key, sims }
    shown: 'all',     // the test the drawing colors by, or 'all' (the worst of every test)
    pick: null,       // a member id picked in the table or the drawing
    cam: { yaw: CAMS.iso.yaw * D2R, pitch: CAMS.iso.pitch * D2R },   // the 3D view's camera and zoom
    zoom: { z: 1, px: 0, py: 0 },
    setCam: (cam) => set({ cam }),
    setZoom: (zoom) => set({ zoom }),

    setShown: (shown) => set({ shown }),
    setPick: (pick) => set({ pick }),
    // One value of a tube type. Returns '' or an error.
    setType: (type, key, value) => {
      const [lo, hi] = TYPE_LIMITS[key];
      if (!TUBE_TYPES.includes(type) || !Number.isFinite(value) || value < lo || value > hi) return 'That value is out of range.';
      const next = clone(get().frame);
      next.types[type][key] = value;
      if (2 * next.types[type].wall >= next.types[type].od) return 'The wall must be less than half the diameter.';
      save(next);
      return '';
    },
    // A free node's coordinate (pickup nodes follow the suspension).
    setNode: (id, axis, value) => {
      if (!Number.isFinite(value)) return 'Enter a number.';
      const next = clone(get().frame), n = next.nodes.find((x) => x.id === id);
      if (!n || n.pickup) return 'That node follows a suspension hardpoint: move it in the Suspension design.';
      n['xyz'['xyz'.indexOf(axis)]] = value;
      save(next);
      return '';
    },
    setMemberType: (id, type) => {
      const next = clone(get().frame), m = next.members.find((x) => x.id === id);
      if (!m || !TUBE_TYPES.includes(type)) return;
      m.type = type;
      save(next);
    },
    // The frame's layout (lib/frame splitTube, addTube, removeTube, placeNode), on both sides unless `both` is false.
    // Each returns '' or what is wrong. A removed tube that was picked is unpicked.
    edit: (f) => {
      try { save(f(get().frame)); } catch (e) { return e.message.charAt(0).toUpperCase() + e.message.slice(1); }
      const { pick, frame } = get();
      if (pick !== null && !frame.members.some((m) => m.id === pick)) set({ pick: null });
      return '';
    },
    splitTube: (member, node, both) => get().edit((f) => splitTube(f, member, node, { both })),
    addTube: (i, j, type, both) => get().edit((f) => addTube(f, i, j, { type, both })),
    removeTube: (member, both) => get().edit((f) => removeTube(f, member, { both })),
    addNode: (at, both) => get().edit((f) => placeNode(f, at, { both })),
    // A whole frame (a profile's, an import). Returns '' or an error.
    replaceFrame: (frame) => {
      try { save(readFrame(frame)); return ''; } catch (e) { return `Can't use that frame: ${e.message}`; }
    },
    resetFrame: () => save(clone(START.frame)),
  };
});

// Keeps the analysis and the test results in step with the car (started by main.jsx).
export function startFrame() {
  let timer = 0, asked = '', resultsTimer = 0;
  const current = () => { const s = useStore.getState(); return keyOf(useFrame.getState().frame, s.geo, s.veh); };

  const analyze = async () => {
    timer = 0;
    const s = useStore.getState(), { frame } = useFrame.getState();
    const key = keyOf(frame, s.geo, s.veh);
    if (key === asked) return;
    asked = key;
    const placed = placeFrame(frame, s.geo, s.veh.wb);
    if (placed.error) { useFrame.setState({ status: 'error', message: placed.error, analysis: null }); return; }
    useFrame.setState({ status: 'solving', message: '' });
    let res, body;
    try {
      res = await fetch('/api/frame/analyze', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ frame, designs: { front: s.geo.front, rear: s.geo.rear }, vehicle: s.veh }) });
      body = await res.json();
    } catch {
      if (asked === key) { asked = ''; useFrame.setState({ status: 'offline', message: 'Can\'t reach the server for the frame analysis.' }); }
      return;
    }
    if (asked !== key) return;   // the car changed while it was solving: a newer request is on its way
    if (!res.ok || body?.error) {
      useFrame.setState({ status: body?.offline ? 'offline' : 'error', message: body?.error || `The server answered ${res.status}.` });
      if (body?.offline) asked = '';   // try again on the next change, or when the solver starts
      return;
    }
    try {
      const table = unitTable(placed, body.units);
      useFrame.setState({ status: 'ready', message: '', analysis: { key, placed, table, twist: body.twist, solver: body.solver, relief: body.relief }, results: {}, resultsFor: null });
    } catch (e) { useFrame.setState({ status: 'error', message: e.message }); }
    summarize();
  };
  const soon = () => { clearTimeout(timer); timer = setTimeout(analyze, ANALYZE_AFTER); };

  // each test's stresses, one test per tick
  const summarize = () => {
    clearTimeout(resultsTimer);
    const { analysis } = useFrame.getState(), s = useStore.getState();
    if (!analysis || analysis.key !== current() || !s.sims?.scenarios) return;
    const sims = s.sims, kinds = Object.keys(sims.scenarios), results = {};
    const next = (k) => {
      const now = useStore.getState(), a = useFrame.getState().analysis;
      if (now.sims !== sims || a !== analysis) return;   // started over by a newer change
      if (k >= kinds.length) { useFrame.setState({ results, resultsFor: { key: analysis.key, sims } }); return; }
      const kind = kinds[k], sample = frameLoadSampler(kind, sims, now.geo, now.models, now.sim);
      results[kind] = testStress(analysis.placed, analysis.table, sims.scenarios[kind].t.map((t) => ({ t, loads: sample(t) })));
      resultsTimer = setTimeout(() => next(k + 1), 0);
    };
    resultsTimer = setTimeout(() => next(0), 0);
  };

  useStore.subscribe((s, prev) => {
    if (s.geo !== prev.geo || s.veh !== prev.veh) soon();
    if (s.sims !== prev.sims) summarize();
  });
  useFrame.subscribe((s, prev) => { if (s.frame !== prev.frame) soon(); });
  // the solver may start after the page: ask again when the page comes back into view
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && useFrame.getState().status === 'offline') { asked = ''; soon(); } });
  soon();
}

// Whether the results on hand are for the car on screen.
export const resultsCurrent = (f, s) => !!f.resultsFor && !!f.analysis && f.resultsFor.key === f.analysis.key && f.resultsFor.sims === s.sims && f.analysis.key === keyOf(f.frame, s.geo, s.veh);

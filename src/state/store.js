// App state: designs, vehicle, sim settings, motion, playback and the optimizer, plus the actions that change them.
// Heavy derived data (kinematic sweeps, sims, link loads) is recomputed here when its inputs change,
// so components only read it. Animation loops (play, sim playback, optimizer) also live here.
import { create } from 'zustand';
import K from '../engine/kin.js';
import Opt from '../engine/optcore.js';
import { AXES, CAMS, D2R, DEFAULTS, DRIVE_AXLES, LEGACY_VEHICLE_KEYS, OPT_DEF, SHOCKS, SIM_DEF, SIM_LIMITS, STORE_KEYS, TIRE_LIMITS, TUNING_LIMITS, VEH_LIMITS } from '../lib/constants.js';
import { designFile, designOnly, fillTuning, newId, pointMoves, readDesign, uniqueName, fileAxle } from '../lib/designs.js';
import { clamp, clone, fmt, loadJSON, saveJSON } from '../lib/format.js';
import { bestInnerTieRod, buildModel, bumpClearance, fitShock, fitTires, fracForTravel, groundDesign, kingpinFacts, mirrorState, moveLowerEye, rollCenter, staticFrac, tieRodSearch, tireRect } from '../lib/geometry.js';
import { emptyHistory, pushHistory, redoHistory, undoHistory } from '../lib/history.js';
import { cornerWeight, playbackRange, runSims } from '../lib/sims.js';
import { SCENARIOS } from '../lib/scenarios.js';
import { readVehicle } from '../lib/vehicle.js';

export const OPT = Opt.create(K, { rollCenter, mirrorState, fitShock, kingpinFacts, tieRodSearch, tireRect, bumpClearance, clone });

// Vehicle numbers the optimizer's metrics need (anti-dive / anti-squat, shock force).
export const optContext = (ax, veh, sim) => ({
  ax, wb: veh.wb, cgh: veh.cgh, fpct: veh.fpct, brake: sim.brake,
  sprungCorner: cornerWeight(ax, veh) - (ax === 'front' ? veh.wuF : veh.wuR),
});
// Variables a run uses: switched on, and for a pivot-axis tilt, only while that arm's pivots don't move together.
export const activeVars = (o) => o.vars.filter((v) => v.on && !(v.tilt && o.pairs[v.part]));
// Whether a target can change with these (active) variables: some need ball joints, pivot-axis tilt or track to move.
export const canChange = (t, vars) => !t.needs || vars.some((v) => v.on && (v.provides || []).includes(t.needs));

// ---------- initial state from localStorage ----------
// The vehicle, gathered once from the older places its values lived and saved in its own key from then on.
function initialVehicle() {
  const veh = readVehicle(loadJSON(STORE_KEYS.veh, null), {
    sim: loadJSON(STORE_KEYS.sim, null), setup: loadJSON(LEGACY_VEHICLE_KEYS.setup, null),
    drive: loadJSON(LEGACY_VEHICLE_KEYS.drive, null), geo: loadJSON(STORE_KEYS.geo, null),
  });
  saveJSON(STORE_KEYS.veh, veh);
  return veh;
}
// The two designs, on the vehicle's tires.
function initialDesigns(tires) {
  const saved = loadJSON(STORE_KEYS.geo, null);
  const valid = saved && saved.front && saved.rear && saved.front.pts && saved.rear.pts;
  // shock tuning used to be one setting for both axles, kept with the sim settings
  const old = loadJSON(STORE_KEYS.sim, null) || {};
  const carry = valid && AXES.some((ax) => !Number.isFinite(saved[ax].prog));
  for (const geo of valid ? [saved, clone(DEFAULTS)] : [clone(DEFAULTS)]) {
    // designs saved before tire changes moved the car could have the tire off the ground
    AXES.forEach((ax) => {
      fitTires(geo[ax], tires[ax]);
      groundDesign(geo[ax]);
      fillTuning(geo[ax], fillTuning({ prog: old.prog, zetaC: old.zc, zetaR: old.zr }, DEFAULTS[ax]));
    });
    try {
      const models = { front: buildModel(geo.front, 0), rear: buildModel(geo.rear, 0) };
      // keep the carried-over tuning: the sim settings no longer save it
      if (geo === saved && carry) saveJSON(STORE_KEYS.geo, geo);
      return { geo, models };
    } catch { /* try defaults */ }
  }
  throw new Error('default designs do not assemble');
}
function loadNumbers(key, defaults) {
  const v = loadJSON(key, null), out = { ...defaults };
  if (v) Object.keys(defaults).forEach((k) => { if (Number.isFinite(v[k])) out[k] = v[k]; });
  return out;
}
// Optimizer settings for one axle from a saved object (`baja-aarm-opt-v1`). Current saves: { t: { id: { on, kind,
// goal, tol, pri, hard } }, von, range }; older ones had only { on: { id }, goals: { id }, von, range }.
export function initOpt(ax, saved) {
  const sv = (saved && saved[ax]) || {};
  const st = sv.t || {};
  const bool = (...xs) => xs.find((x) => typeof x === 'boolean');
  const num = (...xs) => xs.find((x) => Number.isFinite(x));
  return {
    targets: OPT.TARGETS.map((T) => {
      const o = st[T.id] || {};
      return {
        ...T,
        label: OPT.labelOf(T, ax),
        on: bool(o.on, sv.on && sv.on[T.id], T.on),
        goal: num(o.goal, sv.goals && sv.goals[T.id], OPT_DEF[ax].goals[T.id], 0),
        kind: T.kinds.includes(o.kind) ? o.kind : T.kind,
        tol: o.tol > 0 ? o.tol : T.tol,
        pri: o.pri in OPT.PRI ? o.pri : T.pri,
        hard: T.stage2 ? false : bool(o.hard, T.hard),
      };
    }),
    // variables default to the "Arm heights and width" preset (the old optimizer's four, whose saves carry over)
    vars: OPT.VARS.map((v) => ({
      ...v,
      on: bool(sv.von && sv.von[v.id], OPT.PRESETS[0].on.includes(v.id)),
      range: sv.range && sv.range[v.id] > 0 ? sv.range[v.id] : v.range,
    })),
    pairs: { upper: bool(sv.pairs && sv.pairs.upper, true), lower: bool(sv.pairs && sv.pairs.lower, true) },
    // candidate: the last run's result, previewed until applied or discarded (not saved):
    //   { g, M, base, metrics, moves: [{ key, d, lim }], varMoves: { id: { d, lim } }, hits, nTargets, broken, sims }
    candidate: null, running: false, msg: '',
  };
}
function saveOpt(opt) {
  const o = {};
  AXES.forEach((a) => {
    const p = opt[a];
    o[a] = {
      t: Object.fromEntries(p.targets.map((t) => [t.id, { on: t.on, kind: t.kind, goal: t.goal, tol: t.tol, pri: t.pri, hard: t.hard }])),
      von: Object.fromEntries(p.vars.map((v) => [v.id, v.on])), range: Object.fromEntries(p.vars.map((v) => [v.id, v.range])),
      pairs: p.pairs,
    };
  });
  saveJSON(STORE_KEYS.opt, o);
}

const veh0 = initialVehicle();
const { geo: geo0, models: models0 } = initialDesigns(veh0.tires);
const sim0 = loadNumbers(STORE_KEYS.sim, SIM_DEF);
const savedOpt = loadJSON(STORE_KEYS.opt, {}) || {};
const library0 = (() => {
  const v = loadJSON(STORE_KEYS.designs, []);
  return Array.isArray(v) ? v.filter((d) => d && d.id && d.name && (d.ax === 'front' || d.ax === 'rear') && d.g && d.g.pts) : [];
})();
const sameDesign = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// Sims with one axle swapped for an optimizer result, so its design checks can be shown before applying it.
const candidateSims = (s, ax, c) => runSims({ ...s.geo, [ax]: c.g }, { ...s.models, [ax]: c.M }, s.veh, s.sim);

// ---------- animation loop handles (not state: they never render) ----------
let simsRaf = 0, pbRaf = 0, pbLast = 0;

export const useStore = create((set, get) => {
  const scheduleSims = () => {
    if (simsRaf) return;
    simsRaf = requestAnimationFrame(() => {
      simsRaf = 0;
      const s = get();
      const patch = { sims: runSims(s.geo, s.models, s.veh, s.sim) };
      if (s.pb.on) {
        const range = playbackRange(s.scenario, patch.sims);
        patch.pb = { ...s.pb, on: !!range, t: range ? clamp(s.pb.t, range[0], range[1]) : 0, playing: false };
      }
      // previewed optimizer results follow vehicle and sim changes (and the other axle's design) too
      if (AXES.some((ax) => s.opt[ax].candidate)) {
        patch.opt = Object.fromEntries(AXES.map((ax) => {
          const c = s.opt[ax].candidate;
          return [ax, c ? { ...s.opt[ax], candidate: { ...c, sims: candidateSims(s, ax, c), metrics: OPT.metrics(c.g, optContext(ax, s.veh, s.sim)) } } : s.opt[ax]];
        }));
      }
      set(patch);
    });
  };

  // Puts a whole design in place (no history), on the vehicle's tires. Returns { ok, error }.
  const applyGeo = (ax, g, { resetF = false, sims = true } = {}) => {
    const s = get();
    fitTires(g, s.veh.tires[ax]);
    let M;
    try { M = buildModel(g, ax === 'front' ? s.rack : 0); } catch (e) { return { ok: false, error: e.message }; }
    const geo = { ...s.geo, [ax]: g };
    set({ geo, models: { ...s.models, [ax]: M }, f: resetF ? { ...s.f, [ax]: staticFrac(M) } : s.f });
    saveJSON(STORE_KEYS.geo, geo);
    // an optimizer result was found for the old design; applying it now would throw this change away
    if (s.opt[ax].candidate) setOpt(ax, { candidate: null, msg: 'The design changed, so the optimizer result was discarded.' });
    if (sims) scheduleSims();
    return { ok: true };
  };

  // Applies a change to a clone of one design and records it for undo. mutate(g) returns false to skip (invalid
  // input). Rejects changes that stop the linkage assembling. Returns { ok, error }.
  //   tag / merge: name the edit; repeated edits with the same tag within `merge` ms share one undo step
  //     (default 1.5 s when tagged, so typing a number is one step).
  //   sims: false skips the sim rerun (during a drag; call flushSims at the end).
  const editGeo = (ax, mutate, { resetF = false, tag = null, merge, sims = true } = {}) => {
    const s = get(), before = s.geo[ax], g = clone(before);
    if (mutate(g) === false) return { ok: false };
    fitTires(g, s.veh.tires[ax]);
    if (sameDesign(g, before)) return { ok: true };
    const r = applyGeo(ax, g, { resetF, sims });
    if (r.ok) set((st) => ({ hist: { ...st.hist, [ax]: pushHistory(st.hist[ax], before, { tag, merge: merge ?? (tag ? 1500 : 0) }) } }));
    return r;
  };

  const saveLibrary = (library) => { set({ library }); saveJSON(STORE_KEYS.designs, library); };

  const setOpt = (ax, patch) => set((s) => ({ opt: { ...s.opt, [ax]: { ...s.opt[ax], ...patch } } }));

  const stopPlay = () => { if (get().playing) set({ playing: false }); };

  const pbTick = (ts) => {
    pbRaf = 0;
    const { pb, sims } = get();
    if (!pb.on) return;
    if (!pb.playing) { pbLast = 0; return; }
    const rg = playbackRange(pb.kind, sims);
    if (!rg) { get().pbExit(); return; }
    const dt = pbLast ? Math.min(0.05, (ts - pbLast) / 1000) : 0;
    pbLast = ts;
    let t = pb.t + dt * pb.speed;
    let playing = true;
    if (t > rg[1]) { t = rg[1]; playing = false; }
    set({ pb: { ...pb, t, playing } });
    if (playing) pbRaf = requestAnimationFrame(pbTick);
  };

  return {
    // ---- designs ----
    geo: geo0,
    models: models0,
    rack: 0, // front rack travel, in
    f: { front: staticFrac(models0.front), rear: staticFrac(models0.rear) }, // travel slider position, 0 = full droop, 1 = full bump
    showRC: { front: true, rear: true },
    mode: 'heave', // heave = wheels together, roll = opposite
    scenario: 'static', // global dock selection for geometry, simulations and loads
    playing: false,

    // ---- whole car ----
    veh: veh0, // the car: the one home of every vehicle value (VEH_DEF), tires included
    carView: 'iso', // camera preset, 'axis' for the side view, null after orbiting
    carCam: { yaw: -32 * D2R, pitch: 22 * D2R },
    carZoom: { z: 1, px: 0, py: 0 }, // zoom factor and pan (px) of the 3D view

    // ---- sims ----
    sim: sim0, // scenario test inputs
    sims: runSims(geo0, models0, veh0, sim0),
    pb: { on: true, kind: 'static', t: 0, playing: false, speed: 1 },

    // ---- link loads ----
    loads: { axle: 'front', hi: null, pin: null, cam: { yaw: -24 * D2R, pitch: 12 * D2R } },

    // ---- optimizer ----
    opt: { front: initOpt('front', savedOpt), rear: initOpt('rear', savedOpt) },

    // ---- design editing ----
    hist: { front: emptyHistory(), rear: emptyHistory() }, // undo / redo per design
    edit: { ax: 'front', sel: null, view: 'front', show: 'car' }, // axle in Geometry, selected point, front / side drawing, whole car or 2D
    library: library0, // saved designs [{ id, name, ax, g, at }]
    loaded: { front: null, rear: null }, // id of the saved design last loaded or saved, per axle
    compare: { front: null, rear: null }, // baseline: null, 'default', 'optimizer' or a saved design id
    optBase: { front: null, rear: null }, // design before the last optimizer run


    // ================= actions =================

    // motion
    setTravel: (ax, f) => {
      const s = get();
      const scenario = s.scenario === 'roll' ? 'roll' : 'heave';
      set({ scenario, mode: scenario, pb: { ...s.pb, on: false, playing: false } });
      stopPlay(); set((s) => ({ f: { ...s.f, [ax]: f } }));
    },
    scrubTravel: (t) => {
      const s = get(), scenario = s.scenario === 'roll' ? 'roll' : 'heave';
      set({ scenario, mode: scenario, pb: { ...s.pb, on: false, playing: false } });
      stopPlay();
      const { models } = get();
      set({ f: { front: fracForTravel(models.front, t), rear: fracForTravel(models.rear, t) } });
    },
    setMode: (mode) => get().setMotion(mode),
    setShowRC: (ax, on) => set((s) => ({ showRC: { ...s.showRC, [ax]: on } })),
    togglePlay: () => get().playMotion(),
    toRideHeight: () => get().setMotion('static'),
    setRack: (v) => {
      const s = get(), rack = clamp(v, -2, 2);
      try { set({ rack, models: { ...s.models, front: buildModel(s.geo.front, rack) } }); } catch { /* keep the last rack that assembles */ }
    },

    // design edits
    editGeo,
    flushSims: () => scheduleSims(),
    setHardpoint: (ax, key, i, v) => {
      if (key === 'wc' && i === 2) return null; // set by the tire radius
      const r = editGeo(ax, (g) => { if (key === 'wc') g.wc[i] = v; else g.pts[key][i] = v; }, { tag: `hp-${key}-${i}` });
      return r.error ? 'The linkage cannot assemble with this value' : null;
    },
    // Moves several points at once: updates = { key: [x, y, z] }. The wheel center keeps its height.
    movePoints: (ax, updates, opts) => editGeo(ax, (g) => {
      Object.entries(updates).forEach(([k, p]) => { if (k === 'wc') g.wc = [p[0], p[1], g.wc[2]]; else g.pts[k] = p.map((v) => +v.toFixed(4)); });
    }, opts),
    undo: (ax) => {
      const s = get(), r = undoHistory(s.hist[ax], s.geo[ax]);
      if (!r || !applyGeo(ax, clone(r.design), { resetF: true }).ok) return false;
      set((st) => ({ hist: { ...st.hist, [ax]: r.history } }));
      return true;
    },
    redo: (ax) => {
      const s = get(), r = redoHistory(s.hist[ax], s.geo[ax]);
      if (!r || !applyGeo(ax, clone(r.design), { resetF: true }).ok) return false;
      set((st) => ({ hist: { ...st.hist, [ax]: r.history } }));
      return true;
    },

    // what the Geometry section shows and edits
    setEdit: (patch) => set((s) => ({ edit: { ...s.edit, ...patch } })),
    // Before a point is dragged or nudged: stop any motion and put that axle at ride height, wheels straight,
    // so the drawing shows the design positions being edited.
    beginEdit: (ax) => {
      const s = get();
      const patch = { scenario: 'heave', mode: 'heave', pb: { ...s.pb, on: false, playing: false }, playing: false, f: { ...s.f, [ax]: staticFrac(s.models[ax]) } };
      if (ax === 'front' && s.rack) {
        try { const M = buildModel(s.geo.front, 0); patch.rack = 0; patch.models = { ...s.models, front: M }; patch.f.front = staticFrac(M); } catch { /* keep steering */ }
      }
      set(patch);
    },

    // saved designs
    saveDesign: (ax, name) => {
      const s = get(), id = newId();
      saveLibrary([...s.library, { id, name: uniqueName(s.library, ax, name.trim() || `${ax === 'front' ? 'Front' : 'Rear'} design`), ax, g: designOnly(s.geo[ax]), at: Date.now() }]);
      set((st) => ({ loaded: { ...st.loaded, [ax]: id } }));
      return id;
    },
    updateDesign: (id) => {
      const s = get(), d = s.library.find((x) => x.id === id);
      if (!d) return;
      saveLibrary(s.library.map((x) => (x.id === id ? { ...x, g: designOnly(s.geo[d.ax]), at: Date.now() } : x)));
      set((st) => ({ loaded: { ...st.loaded, [d.ax]: id } }));
    },
    loadDesign: (id) => {
      const s = get(), d = s.library.find((x) => x.id === id);
      if (!d) return 'That design is gone.';
      // onto this car's tires, then grounded: the design may have been drawn on other tires
      const g = fitTires(fillTuning(clone(d.g), s.geo[d.ax]), s.veh.tires[d.ax]);
      groundDesign(g);
      const r = editGeo(d.ax, (gg) => { Object.keys(gg).forEach((k) => delete gg[k]); Object.assign(gg, g); }, { resetF: true, tag: 'load' });
      if (!r.ok) return `"${d.name}" no longer assembles: ${r.error}`;
      set((st) => ({ loaded: { ...st.loaded, [d.ax]: id } }));
      return `Loaded "${d.name}". Undo puts the previous design back.`;
    },
    deleteDesign: (id) => {
      const s = get();
      saveLibrary(s.library.filter((x) => x.id !== id));
      set((st) => ({
        loaded: Object.fromEntries(AXES.map((a) => [a, st.loaded[a] === id ? null : st.loaded[a]])),
        compare: Object.fromEntries(AXES.map((a) => [a, st.compare[a] === id ? null : st.compare[a]])),
      }));
    },
    setCompare: (ax, v) => set((s) => ({ compare: { ...s.compare, [ax]: v || null } })),
    // Loads a design file (or pasted JSON) into one axle. Returns a message.
    importDesign: (ax, text, fileName = '') => {
      try {
        let o;
        try { o = JSON.parse(text); } catch { throw new Error('the file is not valid JSON.'); }
        const g = readDesign(o, get().geo[ax]);
        groundDesign(g);
        const r = editGeo(ax, (gg) => { Object.assign(gg, g); }, { resetF: true, tag: 'import' });
        if (!r.ok) throw new Error(r.error || 'the linkage does not assemble.');
        set((st) => ({ loaded: { ...st.loaded, [ax]: null } }));
        const fa = fileAxle(o), name = (o && o.name) || fileName;
        return `Loaded ${name ? `"${name}"` : 'the file'} into the ${ax} design${fa && fa !== ax ? ` (it was saved from the ${fa})` : ''}. Undo puts the previous design back.`;
      } catch (err) {
        return 'Could not load: ' + err.message;
      }
    },
    exportDesign: (ax) => {
      const s = get(), d = s.library.find((x) => x.id === s.loaded[ax]);
      return { name: d ? d.name : `${ax} design`, text: designFile(ax, d ? d.name : `${ax === 'front' ? 'Front' : 'Rear'} design`, s.geo[ax]) };
    },
    selectShock: (ax, id) => {
      let msg = '';
      editGeo(ax, (g) => {
        g.shockId = id;
        if (id === 'custom') return;
        g.shock.ext = SHOCKS[id].ext; g.shock.stroke = SHOCKS[id].stroke;
        msg = fitShock(g) ? `Upper eye moved to Z ${fmt(g.pts.shkU[2], 2)} in for ${g.sagTarget}% sag.` : 'This shock cannot reach the lower eye from the current upper eye. Move the upper eye in X or Y.';
      }, { resetF: true, tag: 'shock' });
      return msg;
    },
    setShockArm: (ax, arm) => {
      let msg = '';
      editGeo(ax, (g) => {
        msg = moveLowerEye(g, arm) ? `Lower eye moved onto the ${arm} arm and the upper eye refit for ${g.sagTarget}% sag.` : 'Lower eye moved, but the shock cannot reach. Adjust the upper eye.';
      }, { resetF: true });
      return msg;
    },
    fitSag: (ax) => {
      let msg = '';
      editGeo(ax, (g) => { msg = fitShock(g) ? `Upper eye Z set to ${fmt(g.pts.shkU[2], 2)} in.` : 'The shock cannot reach from this upper eye X and Y. Move it closer to the lower eye.'; }, { resetF: true });
      return msg;
    },
    minimizeBumpSteer: (ax) => {
      const s = get(), before = s.models[ax].toeRange;
      const tri = bestInnerTieRod(s.geo[ax], s.models[ax], ax === 'front' ? s.rack : 0);
      editGeo(ax, (g) => { g.pts.tri = tri; }, { tag: 'bump-steer' });
      const msg = `Inner ${ax === 'front' ? 'tie rod' : 'toe link'} end moved to Y ${fmt(tri[1], 2)}, Z ${fmt(tri[2], 2)} in. Toe swing ${fmt(before, 2)}° → ${fmt(get().models[ax].toeRange, 2)}°.`;
      setOpt(ax, { msg });
      return msg;
    },
    // Back to the built-in design, on this car's tires (editGeo fits them).
    resetDesign: (ax) => {
      if (ax === 'front') set({ rack: 0 });
      editGeo(ax, (g) => { Object.keys(g).forEach((k) => delete g[k]); Object.assign(g, clone(DEFAULTS[ax])); }, { resetF: true, tag: 'reset' });
      set((st) => ({ loaded: { ...st.loaded, [ax]: null } }));
    },

    // A whole car from a profile: the vehicle, then each axle's design on its tires and grounded (one undo step per
    // axle, tag `profile`). Nothing changes if either design fails to assemble. Returns { ok, error }.
    loadCar: (veh, designs) => {
      const gs = {};
      for (const ax of AXES) {
        const g = fitTires(fillTuning(clone(designs[ax]), DEFAULTS[ax]), veh.tires[ax]);
        groundDesign(g);
        try { buildModel(g, ax === 'front' ? get().rack : 0); } catch (e) { return { ok: false, error: `the ${ax} design does not assemble: ${e.message}` }; }
        gs[ax] = g;
      }
      set({ veh: clone(veh) }); saveJSON(STORE_KEYS.veh, get().veh);
      for (const ax of AXES) editGeo(ax, (g) => { Object.keys(g).forEach((k) => delete g[k]); Object.assign(g, gs[ax]); }, { resetF: true, tag: 'profile', merge: 0 });
      set({ loaded: { front: null, rear: null } });
      scheduleSims();
      return { ok: true };
    },

    // vehicle and sim settings (out-of-range values are ignored, as the inputs show them invalid)
    setVeh: (k, v) => {
      if (k === 'driveAxle' ? !DRIVE_AXLES.includes(v) : !(k in VEH_LIMITS && v >= VEH_LIMITS[k][0] && v <= VEH_LIMITS[k][1])) return;
      const veh = { ...get().veh, [k]: v };
      set({ veh }); saveJSON(STORE_KEYS.veh, veh); scheduleSims();
    },
    // One tire size (or the rolling diameter factor) of one axle. Sizes are a vehicle setting, not a design edit (no
    // undo step), but the axle's design is refit to them: a new diameter moves the whole design with the tire.
    // Returns { ok, error }.
    setTire: (ax, key, v) => {
      const lim = TIRE_LIMITS[key];
      if (!lim || !(v >= lim[0] && v <= lim[1])) return { ok: false, error: lim ? `Enter ${lim[0]}–${lim[1]}.` : 'Unknown tire setting.' };
      const s = get(), veh = { ...s.veh, tires: { ...s.veh.tires, [ax]: { ...s.veh.tires[ax], [key]: v } } };
      set({ veh });
      if (key !== 'rollFactor') {
        const r = applyGeo(ax, clone(s.geo[ax]), { resetF: key === 'tireDia' });
        if (!r.ok) { set({ veh: s.veh }); return r; }
      }
      saveJSON(STORE_KEYS.veh, veh);
      scheduleSims();
      return { ok: true };
    },
    setSim: (k, v) => {
      const [lo, hi] = SIM_LIMITS[k];
      if (!(v >= lo && v <= hi)) return;
      const sim = { ...get().sim, [k]: v };
      set({ sim }); saveJSON(STORE_KEYS.sim, sim); scheduleSims();
    },
    // Back to defaults for the given sim settings (all of them by default).
    resetSim: (keys = Object.keys(SIM_DEF)) => {
      const sim = { ...get().sim };
      keys.forEach((k) => { sim[k] = SIM_DEF[k]; });
      set({ sim }); saveJSON(STORE_KEYS.sim, sim); scheduleSims();
    },
    // Shock tuning of one axle (progression, damping ratios): a design change, so it has undo.
    setTuning: (ax, k, v) => {
      const [lo, hi] = TUNING_LIMITS[k];
      if (!Number.isFinite(v) || v < lo || v > hi) return `Enter ${lo} to ${hi}.`;
      editGeo(ax, (g) => { g[k] = v; }, { tag: `tune-${k}` });
      return null;
    },

    // whole-car camera
    setCarView: (view) => set(view === 'axis' ? { carView: view } : { carView: view, carCam: { yaw: CAMS[view].yaw * D2R, pitch: CAMS[view].pitch * D2R }, carZoom: { z: 1, px: 0, py: 0 } }),
    setCarZoom: (carZoom) => set({ carZoom }),
    orbitCar: (carCam) => set({ carCam, carView: null }),

    // sim playback in the whole-car view
    // Loads a sim into the 3D view at its start; autoplay runs it straight away.
    pbStart: (kind, autoplay = true) => {
      const s = get(), rg = playbackRange(kind, s.sims);
      if (!rg) return;
      set({ scenario: kind, mode: kind === 'roll' ? 'roll' : 'heave', playing: false, pb: { on: true, kind, t: rg[0], playing: autoplay, speed: kind === 'drop' ? 0.25 : 1 } });
      pbLast = 0;
      if (autoplay && !pbRaf) pbRaf = requestAnimationFrame(pbTick);
    },
    // One time-domain response drives every panel and playback.
    setMotion: (m) => {
      if (!SCENARIOS.some((s) => s.value === m)) return;
      const s = get();
      set({ scenario: m, playing: false, mode: m === 'roll' ? 'roll' : 'heave', pb: { ...s.pb, on: false, playing: false },
        f: { front: staticFrac(s.models.front), rear: staticFrac(s.models.rear) } });
      get().pbStart(m, false);
    },
    // Play/pause whichever motion is selected.
    playMotion: () => {
      const s = get();
      if (s.pb.on) s.pbToggle(); else s.pbStart(s.scenario);
    },
    pbToggle: () => {
      const { pb, sims } = get();
      if (pb.playing) { set({ pb: { ...pb, playing: false } }); return; }
      const rg = playbackRange(pb.kind, sims);
      if (!rg) return;
      set({ pb: { ...pb, playing: true, t: pb.t >= rg[1] - 1e-9 ? rg[0] : pb.t } });
      pbLast = 0;
      if (!pbRaf) pbRaf = requestAnimationFrame(pbTick);
    },
    pbSeek: (t) => set((s) => ({ pb: { ...s.pb, t, playing: false } })),
    pbSetSpeed: (speed) => set((s) => ({ pb: { ...s.pb, speed } })),
    pbExit: () => get().setMotion('static'),

    // link loads
    setLoads: (patch) => set((s) => ({ loads: { ...s.loads, ...patch } })),

    // optimizer
    setOptTarget: (ax, id, patch) => {
      const o = get().opt[ax];
      setOpt(ax, { targets: o.targets.map((t) => (t.id === id ? { ...t, ...patch } : t)) });
      saveOpt(get().opt);
    },
    setOptVar: (ax, id, patch) => {
      const o = get().opt[ax];
      setOpt(ax, { vars: o.vars.map((v) => (v.id === id ? { ...v, ...patch } : v)) });
      saveOpt(get().opt);
    },
    // Whether an arm's two inboard pivots move together (off: its pivot axis may also tilt)
    setOptPair: (ax, arm, on) => {
      const o = get().opt[ax];
      setOpt(ax, { pairs: { ...o.pairs, [arm]: on } });
      saveOpt(get().opt);
    },
    // Switches variables on and off (ranges stay) as a preset says
    setOptPreset: (ax, id) => {
      const p = OPT.PRESETS.find((x) => x.id === id), o = get().opt[ax];
      if (!p) return;
      setOpt(ax, { vars: o.vars.map((v) => ({ ...v, on: p.on.includes(v.id) })), pairs: { upper: p.pair, lower: p.pair } });
      saveOpt(get().opt);
    },
    runOptimizer: (ax) => {
      const s = get(), o = s.opt[ax];
      if (o.running) return;
      const vars = activeVars(o);
      const targets = o.targets.filter((t) => t.on && canChange(t, vars));
      if (!targets.length) { setOpt(ax, { msg: 'Turn on at least one target.' }); return; }
      if (!vars.length && !targets.some((t) => t.id === 'toe')) { setOpt(ax, { msg: 'Allow at least one hardpoint to move.' }); return; }
      const base = clone(s.geo[ax]), ctx = optContext(ax, s.veh, s.sim);
      // budget grows with the variables (random restarts need room); about 0.15 ms a layout, so at most ~1 s
      const R = OPT.runner(base, vars, targets, { maxEvals: Math.min(6000, 1200 + 250 * vars.length), ctx });
      const t0 = performance.now();
      setOpt(ax, { running: true, candidate: null });
      const list = (xs) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}` : xs[0] || '');
      const names = (ids) => list(ids.map((id) => targets.find((t) => t.id === id).label.toLowerCase()));
      // "shock clearance to the upper arm (1.02 in, needs at least 1.25 in)"
      const detail = (ids, m) => list(ids.map((id) => {
        const t = targets.find((x) => x.id === id), u = t.unit === '' ? '' : t.unit === '°' || t.unit === '%' ? t.unit : ` ${t.unit}`;
        const need = t.kind === 'min' ? `at least ${fmt(t.goal, t.dec)}` : t.kind === 'max' ? `at most ${fmt(t.goal, t.dec)}` : t.kind === 'minimize' ? `at most ${fmt(t.tol, t.dec)}` : `${fmt(t.goal, t.dec)} ± ${fmt(t.tol, t.dec)}`;
        return `${t.label.toLowerCase()} (${fmt(m[id], t.dec)}${u}, needs ${need}${u})`;
      }));
      const step = () => {
        const st = R.tick(24);
        if (!st.done) { setOpt(ax, { msg: `Searching: ${st.evals} layouts tried` }); requestAnimationFrame(step); return; }
        const secs = `Done in ${((performance.now() - t0) / 1000).toFixed(1)} s.`;
        if (!sameDesign(base, get().geo[ax])) { setOpt(ax, { running: false, msg: `${secs} The design changed during the search, so the result was dropped. Run again.` }); return; }
        const res = R.result;
        if (!res || !res.g || !res.metrics) { setOpt(ax, { running: false, msg: 'No layout in these ranges assembles and fits the shock. Try smaller ranges.' }); return; }
        // round to 0.01 in for buildable numbers, then refit the upper eye (to 0.001 in) so sag stays on target
        const g = res.g;
        Object.values(g.pts).forEach((p) => { for (let i = 0; i < 3; i++) p[i] = Math.round(p[i] * 100) / 100; });
        fitShock(g);
        let M;
        try { M = buildModel(g, 0); } catch { setOpt(ax, { running: false, msg: 'The best layout found does not assemble. Try smaller ranges.' }); return; }
        const varMoves = {};
        vars.forEach((v, k) => { const u = clamp((res.u || [])[k] || 0, -1, 1); varMoves[v.id] = { d: u * v.range, lim: Math.abs(u) > 0.98 }; });
        const atLim = vars.filter((v) => varMoves[v.id].lim);
        const limPts = new Set(atLim.flatMap((v) => v.pts || []));
        const moves = pointMoves(base, g).map((p) => ({ ...p, lim: limPts.has(p.key) }));
        if (!moves.length) {
          const now = OPT.assess(OPT.metrics(base, ctx), targets);
          const brk = now.broken.length ? ` The design still breaks ${names(now.broken)}. Widen the ranges or relax the limit.` : '';
          setOpt(ax, { running: false, msg: `${secs} No better layout in these ranges; the design is unchanged.${brk}` });
          return;
        }
        const metrics = OPT.metrics(g, ctx);
        const a = OPT.assess(metrics, targets);
        const lcFirst = (x) => x.charAt(0).toLowerCase() + x.slice(1);
        const limNames = atLim.map((v) => (['upper', 'lower', 'shock'].includes(v.part) ? `${OPT.VAR_PARTS[v.part].toLowerCase()} ${lcFirst(v.label)}` : lcFirst(v.label)));
        const limMsg = limNames.length > 3
          ? ` ${limNames.length} hardpoint moves hit their range limits (flagged in the result); widen them if you can.`
          : limNames.length
            ? ` ${list(limNames).replace(/^./, (c) => c.toUpperCase())} hit ${limNames.length > 1 ? 'their range limits' : 'its range limit'}; widen ${limNames.length > 1 ? 'them' : 'it'} if you can.`
            : '';
        const hardMsg = a.broken.length
          ? ` No layout in these ranges meets every hard limit. This is the closest; it breaks ${detail(a.broken, metrics)}, and gives up other targets to get this close. Widen the ranges, move those points by hand, or relax the limit.`
          : a.binding.length ? ` Binding: ${names(a.binding)}.` : '';
        const c = { g, M, base, metrics, moves, varMoves, hits: a.met.length, nTargets: targets.length, broken: a.broken };
        c.sims = candidateSims(get(), ax, c);
        setOpt(ax, { running: false, candidate: c, msg: `${secs} The result meets ${a.met.length} of ${targets.length} targets.${hardMsg}${limMsg} It is drawn dashed; apply it or discard it.` });
      };
      requestAnimationFrame(step);
    },
    // Puts the previewed result in place as one undo step.
    applyCandidate: (ax) => {
      const s = get(), c = s.opt[ax].candidate;
      if (!c) return;
      setOpt(ax, { candidate: null });
      if (!sameDesign(c.base, s.geo[ax])) { setOpt(ax, { msg: 'The design changed since the run, so the result was discarded. Run again.' }); return; }
      const r = editGeo(ax, (g) => { Object.keys(g).forEach((k) => delete g[k]); Object.assign(g, clone(c.g)); }, { resetF: true, tag: 'optimizer', merge: 0 });
      if (!r.ok) { setOpt(ax, { msg: 'The result no longer assembles, so it was not applied.' }); return; }
      set((st) => ({ optBase: { ...st.optBase, [ax]: c.base } }));
      setOpt(ax, { msg: `Applied: ${c.moves.length} ${c.moves.length === 1 ? 'point' : 'points'} moved. Undo run puts the previous hardpoints back.` });
    },
    discardCandidate: (ax) => {
      if (!get().opt[ax].candidate) return;
      setOpt(ax, { candidate: null, msg: 'Discarded the result. The design is unchanged.' });
    },
    // Undo the run, if it is still the last edit of this design.
    undoOptimizer: (ax) => {
      if (get().hist[ax].tag !== 'optimizer') return;
      get().undo(ax);
      setOpt(ax, { msg: 'Restored the hardpoints from before the run.' });
    },
  };
});

// App state: designs, vehicle, sim settings, motion, playback and the optimizer, plus the actions that change them.
// Heavy derived data (kinematic sweeps, sims, link loads) is recomputed here when its inputs change,
// so components only read it. Animation loops (play, sim playback, optimizer) also live here.
import { create } from 'zustand';
import K from '../engine/kin.js';
import Opt from '../engine/optcore.js';
import { AXES, CAMS, D2R, DEFAULTS, OPT_DEF, SHOCKS, SIM_DEF, SIM_LIMITS, STORE_KEYS, VEH_DEF, VEH_LIMITS } from '../lib/constants.js';
import { designFile, newId, readDesign, uniqueName, fileAxle } from '../lib/designs.js';
import { clamp, clone, fmt, loadJSON, saveJSON } from '../lib/format.js';
import { bestInnerTieRod, buildModel, fitShock, fracForTravel, groundDesign, mirrorState, moveLowerEye, rollCenter, shiftZ, staticFrac } from '../lib/geometry.js';
import { emptyHistory, pushHistory, redoHistory, undoHistory } from '../lib/history.js';
import { playbackRange, runSims } from '../lib/sims.js';

export const OPT = Opt.create(K, { rollCenter, mirrorState, fitShock, clone });

// ---------- initial state from localStorage ----------
function initialDesigns() {
  const saved = loadJSON(STORE_KEYS.geo, null);
  const valid = saved && saved.front && saved.rear && saved.front.pts && saved.rear.pts;
  for (const geo of valid ? [saved, clone(DEFAULTS)] : [clone(DEFAULTS)]) {
    // designs saved before tire changes moved the car could have the tire off the ground
    AXES.forEach((ax) => groundDesign(geo[ax]));
    try { return { geo, models: { front: buildModel(geo.front, 0), rear: buildModel(geo.rear, 0) } }; } catch { /* try defaults */ }
  }
  throw new Error('default designs do not assemble');
}
function loadNumbers(key, defaults) {
  const v = loadJSON(key, null), out = { ...defaults };
  if (v) Object.keys(defaults).forEach((k) => { if (Number.isFinite(v[k])) out[k] = v[k]; });
  return out;
}
function initOpt(ax, saved) {
  const sv = saved[ax] || {};
  return {
    targets: OPT.TARGETS.map((t) => ({ ...t, on: sv.on && t.id in sv.on ? sv.on[t.id] : true, goal: sv.goals && Number.isFinite(sv.goals[t.id]) ? sv.goals[t.id] : OPT_DEF[ax].goals[t.id], weight: 1 })),
    vars: OPT.VARS.map((v) => ({ ...v, on: sv.von && v.id in sv.von ? sv.von[v.id] : true, range: sv.range && Number.isFinite(sv.range[v.id]) ? sv.range[v.id] : v.range })),
    before: null, moved: null, running: false, msg: '',
  };
}
function saveOpt(opt) {
  const o = {};
  AXES.forEach((a) => {
    const p = opt[a];
    o[a] = {
      on: Object.fromEntries(p.targets.map((t) => [t.id, t.on])), goals: Object.fromEntries(p.targets.map((t) => [t.id, t.goal])),
      von: Object.fromEntries(p.vars.map((v) => [v.id, v.on])), range: Object.fromEntries(p.vars.map((v) => [v.id, v.range])),
    };
  });
  saveJSON(STORE_KEYS.opt, o);
}

const { geo: geo0, models: models0 } = initialDesigns();
const savedOpt = loadJSON(STORE_KEYS.opt, {}) || {};
const library0 = (() => {
  const v = loadJSON(STORE_KEYS.designs, []);
  return Array.isArray(v) ? v.filter((d) => d && d.id && d.name && (d.ax === 'front' || d.ax === 'rear') && d.g && d.g.pts) : [];
})();
const sameDesign = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ---------- animation loop handles (not state: they never render) ----------
let simsRaf = 0, playRaf = 0, playT0 = 0, pbRaf = 0, pbLast = 0;

export const useStore = create((set, get) => {
  const scheduleSims = () => {
    if (simsRaf) return;
    simsRaf = requestAnimationFrame(() => {
      simsRaf = 0;
      const s = get();
      set({ sims: runSims(s.geo, s.models, s.veh, s.sim) });
    });
  };

  // Puts a whole design in place (no history). Returns { ok, error }.
  const applyGeo = (ax, g, { resetF = false, sims = true } = {}) => {
    const s = get();
    let M;
    try { M = buildModel(g, ax === 'front' ? s.rack : 0); } catch (e) { return { ok: false, error: e.message }; }
    const geo = { ...s.geo, [ax]: g };
    set({ geo, models: { ...s.models, [ax]: M }, f: resetF ? { ...s.f, [ax]: staticFrac(M) } : s.f });
    saveJSON(STORE_KEYS.geo, geo);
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
    // drop plays in sim time; the corner sweep takes about 3 s at 1×
    let t = pb.t + (pb.kind === 'drop' ? dt * pb.speed : dt * pb.speed * (rg[1] / 3));
    let playing = true;
    if (t > rg[1]) { t = rg[1]; playing = false; }
    set({ pb: { ...pb, t, playing } });
    if (playing) pbRaf = requestAnimationFrame(pbTick);
  };

  const playTick = (ts) => {
    playRaf = 0;
    if (!get().playing) return;
    if (!playT0) playT0 = ts;
    const f = 0.5 - 0.5 * Math.cos((((ts - playT0) / 4200) % 1) * 2 * Math.PI);
    set({ f: { front: f, rear: f } });
    playRaf = requestAnimationFrame(playTick);
  };

  return {
    // ---- designs ----
    geo: geo0,
    models: models0,
    rack: 0, // front rack travel, in
    f: { front: staticFrac(models0.front), rear: staticFrac(models0.rear) }, // travel slider position, 0 = full droop, 1 = full bump
    showRC: { front: true, rear: true },
    mode: 'heave', // heave = wheels together, roll = opposite
    playing: false,

    // ---- whole car ----
    veh: loadNumbers(STORE_KEYS.veh, VEH_DEF),
    carView: 'iso', // camera preset, 'axis' for the side view, null after orbiting
    carCam: { yaw: -32 * D2R, pitch: 22 * D2R },
    carZoom: { z: 1, px: 0, py: 0 }, // zoom factor and pan (px) of the 3D view

    // ---- sims ----
    sim: loadNumbers(STORE_KEYS.sim, SIM_DEF),
    simTab: 'drop',
    sims: runSims(geo0, models0, loadNumbers(STORE_KEYS.veh, VEH_DEF), loadNumbers(STORE_KEYS.sim, SIM_DEF)),
    pb: { on: false, kind: 'drop', t: 0, playing: false, speed: 0.25 },

    // ---- link loads ----
    loads: { ci: 1, axle: 'front', hi: null, pin: null, cam: { yaw: -24 * D2R, pitch: 12 * D2R } },

    // ---- optimizer ----
    opt: { front: initOpt('front', savedOpt), rear: initOpt('rear', savedOpt) },

    // ---- design editing ----
    hist: { front: emptyHistory(), rear: emptyHistory() }, // undo / redo per design
    edit: { ax: 'front', sel: null, view: 'front' }, // axle shown in Geometry, selected point key, front or side view
    library: library0, // saved designs [{ id, name, ax, g, at }]
    loaded: { front: null, rear: null }, // id of the saved design last loaded or saved, per axle
    compare: { front: null, rear: null }, // baseline: null, 'default', 'optimizer' or a saved design id
    optBase: { front: null, rear: null }, // design before the last optimizer run


    // ================= actions =================

    // motion
    setTravel: (ax, f) => { stopPlay(); set((s) => ({ f: { ...s.f, [ax]: f } })); },
    scrubTravel: (t) => {
      stopPlay();
      const { models } = get();
      set({ f: { front: fracForTravel(models.front, t), rear: fracForTravel(models.rear, t) } });
    },
    setMode: (mode) => set({ mode }),
    setShowRC: (ax, on) => set((s) => ({ showRC: { ...s.showRC, [ax]: on } })),
    togglePlay: () => {
      const s = get();
      if (s.pb.on) s.pbExit();
      if (s.playing) { set({ playing: false }); return; }
      playT0 = 0;
      set({ playing: true });
      if (!playRaf) playRaf = requestAnimationFrame(playTick);
    },
    toRideHeight: () => {
      const s = get();
      if (s.pb.on) s.pbExit();
      set({ playing: false, f: { front: staticFrac(s.models.front), rear: staticFrac(s.models.rear) } });
    },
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
    // Tire sizes. A new diameter moves the whole design with the tire, so the contact patch stays on the ground.
    setTire: (ax, key, v) => editGeo(ax, (g) => { if (key === 'tireDia') shiftZ(g, (v - g.tireDia) / 2); g[key] = v; }, { tag: `tire-${key}`, resetF: key === 'tireDia' }),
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
      if (s.pb.on) s.pbExit();
      const patch = { playing: false, f: { ...s.f, [ax]: staticFrac(s.models[ax]) } };
      if (ax === 'front' && s.rack) {
        try { const M = buildModel(s.geo.front, 0); patch.rack = 0; patch.models = { ...s.models, front: M }; patch.f.front = staticFrac(M); } catch { /* keep steering */ }
      }
      set(patch);
    },

    // saved designs
    saveDesign: (ax, name) => {
      const s = get(), id = newId();
      saveLibrary([...s.library, { id, name: uniqueName(s.library, ax, name.trim() || `${ax === 'front' ? 'Front' : 'Rear'} design`), ax, g: clone(s.geo[ax]), at: Date.now() }]);
      set((st) => ({ loaded: { ...st.loaded, [ax]: id } }));
      return id;
    },
    updateDesign: (id) => {
      const s = get(), d = s.library.find((x) => x.id === id);
      if (!d) return;
      saveLibrary(s.library.map((x) => (x.id === id ? { ...x, g: clone(s.geo[d.ax]), at: Date.now() } : x)));
      set((st) => ({ loaded: { ...st.loaded, [d.ax]: id } }));
    },
    loadDesign: (id) => {
      const s = get(), d = s.library.find((x) => x.id === id);
      if (!d) return 'That design is gone.';
      const g = clone(d.g);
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
    // Back to the built-in design. Keeps this car's tire sizes, which belong to Vehicle setup.
    resetDesign: (ax) => {
      if (ax === 'front') set({ rack: 0 });
      editGeo(ax, (g) => {
        const tires = { tireDia: g.tireDia, tireW: g.tireW, rimDia: g.rimDia }, d = clone(DEFAULTS[ax]);
        shiftZ(d, (tires.tireDia - d.tireDia) / 2);
        Object.assign(g, d, tires);
      }, { resetF: true, tag: 'reset' });
      set((st) => ({ loaded: { ...st.loaded, [ax]: null } }));
    },

    // vehicle and sim settings (out-of-range values are ignored, as the inputs show them invalid)
    setVeh: (k, v) => {
      const [lo, hi] = VEH_LIMITS[k];
      if (!(v >= lo && v <= hi)) return;
      const veh = { ...get().veh, [k]: v };
      set({ veh }); saveJSON(STORE_KEYS.veh, veh); scheduleSims();
    },
    resetVeh: () => { set({ veh: { ...VEH_DEF } }); saveJSON(STORE_KEYS.veh, VEH_DEF); scheduleSims(); },
    setSim: (k, v) => {
      const [lo, hi] = SIM_LIMITS[k];
      if (!(v >= lo && v <= hi)) return;
      const sim = { ...get().sim, [k]: v };
      set({ sim }); saveJSON(STORE_KEYS.sim, sim); scheduleSims();
    },
    resetSim: () => { set({ sim: { ...SIM_DEF } }); saveJSON(STORE_KEYS.sim, SIM_DEF); scheduleSims(); },
    setSimTab: (simTab) => set({ simTab }),

    // whole-car camera
    setCarView: (view) => set(view === 'axis' ? { carView: view } : { carView: view, carCam: { yaw: CAMS[view].yaw * D2R, pitch: CAMS[view].pitch * D2R }, carZoom: { z: 1, px: 0, py: 0 } }),
    setCarZoom: (carZoom) => set({ carZoom }),
    orbitCar: (carCam) => set({ carCam, carView: null }),

    // sim playback in the whole-car view
    // Loads a sim into the 3D view at its start; autoplay runs it straight away.
    pbStart: (kind, autoplay = true) => {
      const s = get(), rg = playbackRange(kind, s.sims);
      if (!rg) return;
      set({ playing: false, simTab: kind, pb: { on: true, kind, t: rg[0], playing: autoplay, speed: kind === 'drop' ? 0.25 : 1 } });
      pbLast = 0;
      if (autoplay && !pbRaf) pbRaf = requestAnimationFrame(pbTick);
    },
    // One selector for what the car does: 'heave' | 'roll' move the wheels; 'drop' | 'corner' play a sim.
    setMotion: (m) => {
      const s = get();
      if (m === 'drop' || m === 'corner') { if (!(s.pb.on && s.pb.kind === m)) s.pbStart(m, false); return; }
      if (s.pb.on) s.pbExit();
      set({ mode: m });
    },
    // Play/pause whichever motion is selected.
    playMotion: () => { const s = get(); if (s.pb.on) s.pbToggle(); else s.togglePlay(); },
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
    pbExit: () => set((s) => ({ pb: { ...s.pb, on: false, playing: false } })),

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
    runOptimizer: (ax) => {
      const s = get(), o = s.opt[ax];
      if (o.running) return;
      const targets = o.targets.filter((t) => t.on), vars = o.vars.filter((v) => v.on);
      if (!targets.length) { setOpt(ax, { msg: 'Turn on at least one target.' }); return; }
      if (!vars.length && !targets.some((t) => t.id === 'toe')) { setOpt(ax, { msg: 'Allow at least one hardpoint to move.' }); return; }
      const base = clone(s.geo[ax]), before = OPT.metrics(base);
      const R = OPT.runner(base, vars, targets, { maxEvals: 900 });
      const t0 = performance.now();
      setOpt(ax, { running: true });
      const step = () => {
        const st = R.tick(24);
        if (!st.done) { setOpt(ax, { msg: `Searching: ${st.evals} layouts tried` }); requestAnimationFrame(step); return; }
        const res = R.result;
        if (!res || !res.g || !res.metrics) { setOpt(ax, { running: false, msg: 'No layout in these ranges assembles and fits the shock. Try smaller ranges.' }); return; }
        // round to 0.01 in for buildable numbers
        const g = res.g;
        Object.values(g.pts).forEach((p) => { for (let i = 0; i < 3; i++) p[i] = Math.round(p[i] * 100) / 100; });
        const moved = {};
        vars.forEach((v, k) => { const u = clamp((res.u || [])[k] || 0, -1, 1); moved[v.id] = { d: u * v.range, lim: Math.abs(u) > 0.98 }; });
        const r = editGeo(ax, (gg) => { Object.assign(gg, g); }, { resetF: true, tag: 'optimizer', merge: 0 });
        if (!r.ok) { setOpt(ax, { running: false, msg: 'The best layout found does not assemble. Try smaller ranges.' }); return; }
        set((st) => ({ optBase: { ...st.optBase, [ax]: base } }));
        const m = OPT.metrics(g);
        const hits = targets.filter((t) => m && (t.id === 'toe' ? m.toe <= 0.25 : Math.abs(m[t.id] - t.goal) <= t.scale)).length;
        const SHORT = { uz: 'upper arm height', uy: 'upper arm width', lz: 'lower arm height', sy: 'shock eye position' };
        const atLim = vars.filter((v) => moved[v.id].lim).map((v) => SHORT[v.id] || v.id);
        const limMsg = atLim.length
          ? ` ${atLim.join(' and ').replace(/^./, (c) => c.toUpperCase())} hit ${atLim.length > 1 ? 'their range limits' : 'its range limit'}; widen ${atLim.length > 1 ? 'them' : 'it'} if you can.`
          : '';
        setOpt(ax, { running: false, before, moved, msg: `Done in ${((performance.now() - t0) / 1000).toFixed(1)} s. ${hits} of ${targets.length} targets within tolerance.${limMsg}` });
      };
      requestAnimationFrame(step);
    },
    // Undo the run, if it is still the last edit of this design.
    undoOptimizer: (ax) => {
      if (get().hist[ax].tag !== 'optimizer') return;
      get().undo(ax);
      setOpt(ax, { before: null, moved: null, msg: 'Restored the hardpoints from before the run.' });
    },
  };
});

// App state: designs, vehicle, sim settings, motion, playback and the optimizer, plus the actions that change them.
// Heavy derived data (kinematic sweeps, sims, link loads) is recomputed here when its inputs change,
// so components only read it. Animation loops (play, sim playback, optimizer) also live here.
import { create } from 'zustand';
import K from '../engine/kin.js';
import Opt from '../engine/optcore.js';
import { AXES, CAMS, D2R, DEFAULTS, OPT_DEF, SHOCKS, SIM_DEF, SIM_LIMITS, STORE_KEYS, VEH_DEF, VEH_LIMITS } from '../lib/constants.js';
import { clamp, clone, fmt, loadJSON, saveJSON } from '../lib/format.js';
import { bestInnerTieRod, buildModel, fitShock, fracForTravel, mirrorState, moveLowerEye, rollCenter, staticFrac } from '../lib/geometry.js';
import { playbackRange, runSims } from '../lib/sims.js';

export const OPT = Opt.create(K, { rollCenter, mirrorState, fitShock, clone });

// ---------- initial state from localStorage ----------
function initialDesigns() {
  const saved = loadJSON(STORE_KEYS.geo, null);
  const valid = saved && saved.front && saved.rear && saved.front.pts && saved.rear.pts;
  for (const geo of valid ? [saved, clone(DEFAULTS)] : [clone(DEFAULTS)]) {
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
    before: null, moved: null, undo: null, running: false, msg: '',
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

  // Applies a change to a clone of one design. mutate(g) returns false to skip (invalid input).
  // Rejects changes that stop the linkage assembling. Returns { ok, error }.
  const editGeo = (ax, mutate, { resetF = false } = {}) => {
    const s = get(), g = clone(s.geo[ax]);
    if (mutate(g) === false) return { ok: false };
    let M;
    try { M = buildModel(g, ax === 'front' ? s.rack : 0); } catch (e) { return { ok: false, error: e.message }; }
    const geo = { ...s.geo, [ax]: g };
    set({ geo, models: { ...s.models, [ax]: M }, f: resetF ? { ...s.f, [ax]: staticFrac(M) } : s.f });
    saveJSON(STORE_KEYS.geo, geo);
    scheduleSims();
    return { ok: true };
  };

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

    tab: 'design',

    // ================= actions =================
    setTab: (tab) => set({ tab }),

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
    setNumber: (ax, apply) => editGeo(ax, apply),
    setHardpoint: (ax, key, i, v) => {
      const r = editGeo(ax, (g) => { if (key === 'wc') g.wc[i] = v; else g.pts[key][i] = v; });
      return r.error ? 'The linkage cannot assemble with this value' : null;
    },
    selectShock: (ax, id) => {
      let msg = '';
      editGeo(ax, (g) => {
        g.shockId = id;
        if (id === 'custom') return;
        g.shock.ext = SHOCKS[id].ext; g.shock.stroke = SHOCKS[id].stroke;
        msg = fitShock(g) ? `Upper eye moved to Z ${fmt(g.pts.shkU[2], 2)} in for ${g.sagTarget}% sag.` : 'This shock cannot reach the lower eye from the current upper eye. Move the upper eye in X or Y.';
      }, { resetF: true });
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
      editGeo(ax, (g) => { g.pts.tri = tri; });
      return `Inner ${ax === 'front' ? 'tie rod' : 'toe link'} end moved to Y ${fmt(tri[1], 2)}, Z ${fmt(tri[2], 2)} in. Toe swing ${fmt(before, 2)}° → ${fmt(get().models[ax].toeRange, 2)}°.`;
    },
    resetDesign: (ax) => {
      if (ax === 'front') set({ rack: 0 });
      editGeo(ax, (g) => { Object.assign(g, clone(DEFAULTS[ax])); }, { resetF: true });
    },
    // Loads a pasted setup JSON into one design. Returns a message.
    loadSetup: (ax, text) => {
      try {
        const o = JSON.parse(text);
        if (!o.pts) throw new Error('missing "pts".');
        let bad = null;
        const r = editGeo(ax, (g) => {
          for (const k of Object.keys(g.pts)) {
            if (!Array.isArray(o.pts[k]) || o.pts[k].length !== 3 || !o.pts[k].every(Number.isFinite)) { bad = `point "${k}" needs three numbers.`; return false; }
            g.pts[k] = o.pts[k];
          }
          ['tireDia', 'tireW', 'rimDia', 'staticCamber', 'staticToe', 'sagTarget'].forEach((k) => { if (Number.isFinite(o[k])) g[k] = o[k]; });
          if (Array.isArray(o.wc) && o.wc.length === 3 && o.wc.every(Number.isFinite)) g.wc = o.wc;
          if (o.shock && Number.isFinite(o.shock.ext) && Number.isFinite(o.shock.stroke)) g.shock = { ext: o.shock.ext, stroke: o.shock.stroke };
          if (o.shockId) g.shockId = o.shockId in SHOCKS ? o.shockId : 'custom';
          if (o.shockOn === 'upper' || o.shockOn === 'lower') g.shockOn = o.shockOn;
        }, { resetF: true });
        if (bad) throw new Error(bad);
        if (!r.ok) throw new Error(r.error || 'the linkage does not assemble.');
        return `Loaded into the ${ax} design.`;
      } catch (err) {
        return 'Could not load: ' + err.message;
      }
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
        const r = editGeo(ax, (gg) => { Object.assign(gg, g); }, { resetF: true });
        if (!r.ok) { setOpt(ax, { running: false, msg: 'The best layout found does not assemble. Try smaller ranges.' }); return; }
        const m = OPT.metrics(g);
        const hits = targets.filter((t) => m && (t.id === 'toe' ? m.toe <= 0.25 : Math.abs(m[t.id] - t.goal) <= t.scale)).length;
        const SHORT = { uz: 'upper arm height', uy: 'upper arm width', lz: 'lower arm height', sy: 'shock eye position' };
        const atLim = vars.filter((v) => moved[v.id].lim).map((v) => SHORT[v.id] || v.id);
        const limMsg = atLim.length
          ? ` ${atLim.join(' and ').replace(/^./, (c) => c.toUpperCase())} hit ${atLim.length > 1 ? 'their range limits' : 'its range limit'}; widen ${atLim.length > 1 ? 'them' : 'it'} if you can.`
          : '';
        setOpt(ax, { running: false, undo: base, before, moved, msg: `Done in ${((performance.now() - t0) / 1000).toFixed(1)} s. ${hits} of ${targets.length} targets within tolerance.${limMsg}` });
      };
      requestAnimationFrame(step);
    },
    undoOptimizer: (ax) => {
      const o = get().opt[ax];
      if (!o.undo) return;
      editGeo(ax, (g) => { Object.assign(g, o.undo); }, { resetF: true });
      setOpt(ax, { undo: null, before: null, moved: null, msg: 'Restored the hardpoints from before the run.' });
    },
  };
});

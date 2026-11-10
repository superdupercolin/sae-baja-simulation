// The hardpoint optimizer as the app runs it, for the store's Optimize tab and the server's optimize tool alike: the
// engine instance (engine/optcore with the geometry helpers), its vehicle context, the settings (targets, variables,
// pairs) from a save or the defaults, and a run's result put in buildable form. Pure; no DOM, no storage.
import K from '../engine/kin.js';
import Opt from '../engine/optcore.js';
import { OPT_DEF } from './constants.js';
import { pointMoves } from './designs.js';
import { clamp, clone } from './format.js';
import { buildModel, bumpClearance, fitShock, kingpinFacts, mirrorState, rollCenter, tieRodSearch, tireRect } from './geometry.js';
import { cornerWeight } from './sims.js';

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

// The saved form of both axles' settings (`baja-aarm-opt-v1`, initOpt reads it back): what the store keeps and
// what the page shares with the server so agents can run the user's own targets.
export function optSaved(opt) {
  return Object.fromEntries(['front', 'rear'].map((a) => {
    const p = opt[a];
    return [a, {
      t: Object.fromEntries(p.targets.map((t) => [t.id, { on: t.on, kind: t.kind, goal: t.goal, tol: t.tol, pri: t.pri, hard: t.hard }])),
      von: Object.fromEntries(p.vars.map((v) => [v.id, v.on])), range: Object.fromEntries(p.vars.map((v) => [v.id, v.range])),
      pairs: p.pairs,
    }];
  }));
}

// The run a settings object asks for: { vars, targets } (targets switched on that the variables can change), or
// { error } when there is nothing to do.
export function runPlan(o) {
  const vars = activeVars(o);
  const targets = o.targets.filter((t) => t.on && canChange(t, vars));
  if (!targets.length) return { error: 'Turn on at least one target.' };
  if (!vars.length && !targets.some((t) => t.id === 'toe')) return { error: 'Allow at least one hardpoint to move.' };
  return { vars, targets };
}
// The search budget: grows with the variables (random restarts need room); about 0.15 ms a layout, so at most ~1 s.
export const runBudget = (vars) => Math.min(6000, 1200 + 250 * vars.length);

// A finished run's result in buildable form: points rounded to 0.01 in, the shock's upper eye refit (to 0.001 in)
// so sag stays on target, and the model built. { g, M, metrics, assess, moves: [{ key, d, lim }], varMoves: { id:
// { d, lim } }, atLim (variables at their range limit) } or { error }; moves is empty when nothing better was found.
export function finishRun(base, vars, targets, res, ctx) {
  if (!res || !res.g || !res.metrics) return { error: 'No layout in these ranges assembles and fits the shock. Try smaller ranges.' };
  const g = res.g;
  Object.values(g.pts).forEach((p) => { for (let i = 0; i < 3; i++) p[i] = Math.round(p[i] * 100) / 100; });
  fitShock(g);
  let M;
  try { M = buildModel(g, 0); } catch { return { error: 'The best layout found does not assemble. Try smaller ranges.' }; }
  const varMoves = {};
  vars.forEach((v, k) => { const u = clamp((res.u || [])[k] || 0, -1, 1); varMoves[v.id] = { d: u * v.range, lim: Math.abs(u) > 0.98 }; });
  const atLim = vars.filter((v) => varMoves[v.id].lim);
  const limPts = new Set(atLim.flatMap((v) => v.pts || []));
  const moves = pointMoves(base, g).map((p) => ({ ...p, lim: limPts.has(p.key) }));
  const metrics = OPT.metrics(g, ctx);
  return { g, M, metrics, assess: OPT.assess(metrics, targets), moves, varMoves, atLim };
}

// A whole run at once (the server's optimize tool, off the main thread in server/optimize-worker.js): settings o
// (initOpt's shape) on design base. { plan error } | finishRun's result plus { evals, before: metrics of base }.
export function optimizeDesign(base, o, ctx, { maxEvals } = {}) {
  const plan = runPlan(o);
  if (plan.error) return { error: plan.error };
  const R = OPT.runner(clone(base), plan.vars, plan.targets, { maxEvals: maxEvals ?? runBudget(plan.vars), ctx });
  let st;
  do st = R.tick(500); while (!st.done);
  const out = finishRun(base, plan.vars, plan.targets, R.result, ctx);
  return { ...out, evals: st.evals, targets: plan.targets, vars: plan.vars, before: OPT.metrics(base, ctx) };
}

// Settings for a run from a request: a saved settings object (the user's Optimize tab, optSaved's form) or the
// defaults, then a preset or an explicit list of variables, arm pairing, and target changes. Throws, naming the
// problem, on an unknown id or value.
//   preset: an OPT.PRESETS id. variables: [{ id, range? }] (exactly these move; a range is ± the default's unit).
//   pairs: { upper?, lower? } (an arm's two pivots move together; off lets its pivot axis tilt).
//   targets: [{ id, on?, kind?, goal?, tol?, priority? (low | medium | high), hard? }], merged onto the defaults.
export function optSettings(ax, { preset, variables, pairs, targets } = {}, saved = null) {
  const o = initOpt(ax, saved);
  if (preset !== undefined) {
    const p = OPT.PRESETS.find((x) => x.id === preset);
    if (!p) throw new Error(`unknown preset "${preset}" (known: ${OPT.PRESETS.map((x) => x.id).join(', ')}).`);
    o.vars = o.vars.map((v) => ({ ...v, on: p.on.includes(v.id) }));
    o.pairs = { upper: p.pair, lower: p.pair };
  }
  if (variables !== undefined) {
    if (!Array.isArray(variables) || !variables.length) throw new Error('variables must be a list of { id, range? }.');
    const want = new Map(variables.map((v) => [v && v.id, v]));
    for (const id of want.keys()) if (!o.vars.some((v) => v.id === id)) throw new Error(`unknown variable "${id}" (known: ${o.vars.map((v) => v.id).join(', ')}).`);
    o.vars = o.vars.map((v) => {
      const w = want.get(v.id);
      if (!w) return { ...v, on: false };
      if (w.range !== undefined && !(Number.isFinite(w.range) && w.range > 0 && w.range <= 4 * v.range)) throw new Error(`variable ${v.id}: range must be above 0 and at most ${4 * v.range} ${v.unit}.`);
      return { ...v, on: true, range: w.range ?? v.range };
    });
  }
  if (pairs !== undefined) o.pairs = { upper: pairs.upper ?? o.pairs.upper, lower: pairs.lower ?? o.pairs.lower };
  for (const t of targets || []) {
    const i = o.targets.findIndex((x) => x.id === (t && t.id));
    if (i < 0) throw new Error(`unknown target "${t && t.id}" (known: ${o.targets.map((x) => x.id).join(', ')}).`);
    const cur = o.targets[i], next = { ...cur };
    if (t.on !== undefined) next.on = Boolean(t.on);
    if (t.kind !== undefined) { if (!cur.kinds.includes(t.kind)) throw new Error(`target ${cur.id}: kind must be one of ${cur.kinds.join(', ')}.`); next.kind = t.kind; }
    if (t.goal !== undefined) { if (!Number.isFinite(t.goal)) throw new Error(`target ${cur.id}: goal must be a number.`); next.goal = t.goal; }
    if (t.tol !== undefined) { if (!(t.tol > 0)) throw new Error(`target ${cur.id}: tol must be above 0.`); next.tol = t.tol; }
    if (t.priority !== undefined) { if (!(t.priority in OPT.PRI)) throw new Error(`target ${cur.id}: priority must be low, medium or high.`); next.pri = t.priority; }
    if (t.hard !== undefined) next.hard = cur.stage2 ? false : Boolean(t.hard);
    // a target named without on is meant to count
    if (t.on === undefined) next.on = true;
    o.targets[i] = next;
  }
  return o;
}

// What a run can move and aim for, and how it scores, for describe_model: { cost, presets, variables, targets per axle }.
export function describeOptimizer() {
  const per = (ax) => initOpt(ax, null).targets.map((t) => ({ id: t.id, group: t.group, label: t.label, unit: t.unit, kinds: t.kinds,
    default: { on: t.on, kind: t.kind, goal: t.goal, tol: t.tol, priority: t.pri, hard: t.hard }, ...(t.needs ? { needs: t.needs } : {}) }));
  return {
    cost: 'Each target scores priority × (miss ÷ tolerance)², priority 1 (low), 4 (medium) or 16 (high); "min" and "max" targets score only past their limit, "minimize" against 0, "goal" against the goal. A hard limit adds a penalty that grows with the overshoot and is raised tenfold while the best layout still breaks one. A tiny cost per move keeps points that don\'t help where they are. Stage 1 is Nelder-Mead with random restarts over the variables; stage 2 places the inner tie rod (front) or toe link (rear) end for bump steer when the toe target is on.',
    met: 'A target is met when goal: within ± tol of the goal; min: at or above the goal; max: at or below it; minimize: at or below tol (each with 2% of tol slack, as results are rounded to 0.01 in).',
    followers: 'Points that follow a run without being variables: the shock\'s lower eye rides along its arm, the upper eye\'s height is refit to hold sag, and with the toe target on the inner tie rod / toe link end is placed for bump steer.',
    needs: { bj: 'needs a ball joint variable (preset "bj")', sv: 'needs a pivot-axis tilt variable (pairs off)', track: 'needs the track variable' },
    presets: OPT.PRESETS.map((p) => ({ id: p.id, label: p.label, variables: p.on, pairsTogether: p.pair })),
    variables: OPT.VARS.map((v) => ({ id: v.id, part: v.part, label: v.label, unit: v.unit, defaultRange: v.range, ...(v.tilt ? { tilt: true } : {}) })),
    targets: { front: per('front'), rear: per('rear') },
  };
}

// The whole-car optimizer: a car (lib/profiles format) through the pages' own models (lib/compare profileMetrics),
// searched over the variables a request chooses against a team objective (lib/evaluate readObjective / scoreMetrics),
// with engine/search's bounded multistart Nelder-Mead. For agents (server/jobs.js runs it in a worker thread under a
// time budget); the Optimize tab's per-axle optimizer (lib/optimizer) is the quick, geometry-only search.
//   Variables (at most MAX_VARS), each scaled to u in [-1, 1] with u = 0 the car as given:
//     { axle, id, range? }  an optimizer variable (engine/optcore VARS: arm pivots and tilts, ball joints, shock eyes,
//                           track), moved together with that axle's others as the Optimize tab moves them; the tie rod
//                           (front) or toe link (rear) is placed for about zero bump steer at every point and fitted
//                           by grid search at the end (the shock's upper eye is refit to hold sag throughout)
//     { path, range? | min?, max? }  a number setting (describe_model parameters), inside its limits; gear teeth and
//                           stages are whole numbers
//   Cost = the objective's score (each term's softCost) + hard terms and failing design checks as an escalating
//   penalty (engine/search) + 0.01 per (u)² so the smallest change that does the job wins.
import Search from '../engine/search.js';
import { AXES } from './constants.js';
import { BENDING_MIN, GUIDE_AXLE, ROLL_CAMBER_WARN, STEER_FAIL, TOE_SLOPE_FAIL, WIDTH_MAX, guideExcess } from './checks.js';
import { checkList, overallState, profileMetrics, statusBy } from './compare.js';
import { applyChanges, grounded, movedPoints, PARAMETERS, readObjective, scoreMetrics, ungrounded, valueAt } from './evaluate.js';
import { OPT } from './optimizer.js';
import { bestInnerTieRod, buildModel, fitShock } from './geometry.js';
import { architectureOf } from './suspensionArchitecture.js';
import { latG } from './sims.js';

export const MAX_VARS = 10;
export const BUDGET = { seconds: 120, min: 5, max: 900 }; // a run's time budget, s
const HARD = 1000, MOVE = 0.01;
const INTEGER = /^drive\.settings\.(p1|g1|p2|g2|stages)$/;

// A request's variables against a car: [{ kind: 'geo', axle, id, label, unit, range, v } | { kind: 'path', path,
// label, unit, base, lo, hi, integer }]. Throws, naming the problem.
export function readCarVariables(profile, list) {
  if (!Array.isArray(list) || !list.length) throw new Error('variables: give a list of { axle, id, range? } or { path, range? | min?, max? }.');
  if (list.length > MAX_VARS) throw new Error(`variables: at most ${MAX_VARS} (each costs search time: about 0.2 s a car).`);
  const seen = new Set();
  return list.map((v, i) => {
    const at = `variable ${i + 1}`;
    if (!v || typeof v !== 'object') throw new Error(`${at}: give { axle, id, range? } or { path, range? | min?, max? }.`);
    if (v.range !== undefined && !(Number.isFinite(v.range) && v.range > 0)) throw new Error(`${at}: range must be a number above 0.`);
    if (v.id !== undefined) {
      const V = OPT.VARS.find((x) => x.id === v.id);
      if (!V) throw new Error(`${at}: unknown optimizer variable "${v.id}" (known: ${OPT.VARS.map((x) => x.id).join(', ')}).`);
      if (!AXES.includes(v.axle)) throw new Error(`${at}: ${v.id} needs axle: front or rear.`);
      if (architectureOf(profile.designs[v.axle]) !== 'aarm') throw new Error(`${at}: the ${v.axle} suspension is a trailing arm; the optimizer's variables move A-arm points. Give its points as paths (designs.${v.axle}.pts.link2I.z, range 1).`);
      const key = `${v.axle}.${v.id}`;
      if (seen.has(key)) throw new Error(`${at}: ${key} is listed twice.`);
      seen.add(key);
      return { kind: 'geo', axle: v.axle, id: v.id, label: `${v.axle} ${V.label}`, unit: V.unit, range: v.range ?? V.range, part: V.part, tilt: V.tilt };
    }
    const base = valueAt(profile, v.path);
    const P = PARAMETERS.find((p) => p.path === v.path || (p.unit === 'in' && /^designs\.(front|rear)\.(pts\.\w+|wc)$/.test(p.path) && v.path.startsWith(`${p.path}.`)));
    if (typeof v.path !== 'string' || typeof base !== 'number' || !P) throw new Error(`${at}: "${v.path}" is not a number setting (describe_model parameters; a point's coordinate is .x, .y or .z).`);
    if (seen.has(v.path)) throw new Error(`${at}: ${v.path} is listed twice.`);
    seen.add(v.path);
    let lo = v.min ?? (v.range !== undefined ? base - v.range : undefined), hi = v.max ?? (v.range !== undefined ? base + v.range : undefined);
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) throw new Error(`${at}: ${v.path} needs range (±) or min and max.`);
    if (P.limits) { lo = Math.max(lo, P.limits[0]); hi = Math.min(hi, P.limits[1]); }
    if (!(lo <= base && base <= hi) || !(hi > lo)) throw new Error(`${at}: ${v.path} is ${base}; its range (${+lo.toFixed(4)} to ${+hi.toFixed(4)}) must contain it and be more than a point.`);
    return { kind: 'path', path: v.path, label: P.label, unit: P.unit, base, lo, hi, integer: INTEGER.test(v.path) };
  });
}

// The value of a path variable at u (u = 0 is the car's own value; -1 and 1 the ends of its range)
const pathValue = (v, u) => {
  const x = u < 0 ? v.base + Math.max(-1, u) * (v.base - v.lo) : v.base + Math.min(1, u) * (v.hi - v.base);
  return v.integer ? Math.round(x) : +x.toFixed(4);
};

// The car at u: the path settings first (a tire changes where a design sits), then each axle's optimizer variables
// together on the design as the pages ground it, the tie rod placed for about zero bump steer. final: points rounded
// to 0.01 in, the shock refit for sag and the tie rod fitted by grid search, as an Optimize tab result is.
// null if it doesn't build.
function carAt(profile, vars, u, final = false) {
  const changes = vars.map((v, k) => (v.kind === 'path' ? { path: v.path, value: pathValue(v, u[k]) } : null)).filter(Boolean);
  let p;
  try { p = changes.length ? applyChanges(profile, changes) : structuredClone(profile); } catch { return null; }
  for (const ax of AXES) {
    const idx = vars.map((v, k) => (v.kind === 'geo' && v.axle === ax ? k : -1)).filter((k) => k >= 0);
    if (!idx.length) continue;
    const { g, dz } = grounded(p, ax);
    const out = OPT.applyVars(g, idx.map((k) => vars[k]), idx.map((k) => u[k]));
    if (!out) return null;
    OPT.placeTieRod(out);
    if (final) {
      Object.values(out.pts).forEach((q) => { for (let i = 0; i < 3; i++) q[i] = Math.round(q[i] * 100) / 100; });
      fitShock(out);
    }
    let M;
    try { M = buildModel(out, 0); } catch { return null; }
    if (final) { const tri = bestInnerTieRod(out, M, 0); out.pts.tri = [tri[0], tri[1], tri[2]]; }
    p.designs[ax] = ungrounded(out, dz);
  }
  return p;
}

// How far past failing each design check is, in rough tolerances (positive = failing), and whether it fails now:
// [[id, excess, failing]]. The thresholds are lib/checks'. A lifting inside wheel is measured by how far the lift g is
// under the test turn's. Every check that can fail is here, the rules of thumb (lib/checks GUIDES) with a 'crit' level
// too, so the search steers away from each and a result names every one it breaks.
function checkExcess(m, tests) {
  const out = [];
  for (const ax of AXES) {
    const a = m.axle[ax], crit = (c) => c[1] === 'crit';
    out.push([`width-${ax}`, (a.width[0] - WIDTH_MAX) / 0.25, crit(a.width)]);
    out.push([`sag-${ax}`, Math.max(-a.sag[0], a.sag[0] - 100) / 5, crit(a.sag)]);
    out.push([`steer-${ax}`, (a.steer[0] - STEER_FAIL) / 0.25, crit(a.steer)]);
    if (a.toeSlope[0] !== null) out.push([`toeslope-${ax}`, (a.toeSlope[0] - TOE_SLOPE_FAIL) / 0.05, crit(a.toeSlope)]);
    if (a.rollCamber[0] !== null) {
      const c = a.rollCamber[0];
      out.push([`rollcamber-${ax}`, Math.max(ROLL_CAMBER_WARN[0] - c, c - ROLL_CAMBER_WARN[1]) / 0.5, crit(a.rollCamber)]);
    }
    if (a.drop[0] !== null) out.push([`droplimit-${ax}`, a.drop[1] === 'crit' ? Math.max(0.5, (a.drop[0] - 100) / 5) : (a.drop[0] - 100) / 5, crit(a.drop)]);
    if (a.lift[0] !== null) out.push([`liftcheck-${ax}`, a.lift[0] ? 1 + Math.max(0, latG(tests.V, tests.R) - (m.liftG ?? 0)) / 0.05 : -1, crit(a.lift)]);
    // bottoming out in any test: only when the objective's metrics ran every test (profileMetrics need)
    if (a.bottom[0] !== null) out.push([`bottomout-${ax}`, a.bottom[1] === 'crit' ? Math.max(0.5, (a.bottom[0] - 100) / 5) : (a.bottom[0] - 100) / 5, crit(a.bottom)]);
    for (const id of GUIDE_AXLE) {
      const e = guideExcess(id, a.guide[id][0], m.veh);
      if (e !== null) out.push([`${id.toLowerCase()}check-${ax}`, e, crit(a.guide[id])]);
    }
  }
  out.push(['gearcheck', (BENDING_MIN - m.bendingCheck[0]) / 0.1, m.bendingCheck[1] === 'crit']);
  return out;
}

// A run: step it with tick(ms) until done (or stop() when its time is up), then result(). Throws on a bad request.
//   options: { objective (read or not), variables, checks: 'pass' (default: a failing check is a broken hard limit) |
//   'ignore', seed, maxEvals }
export function carOptimizer(profile, tests, { objective, variables, checks = 'pass', seed = 1, maxEvals = Infinity } = {}) {
  const ob = objective && objective.terms && objective.terms[0]?.label ? objective : readObjective(objective);
  if (checks !== 'pass' && checks !== 'ignore') throw new Error('checks must be "pass" or "ignore".');
  const vars = readCarVariables(profile, variables);
  const n = vars.length;
  const holdChecks = checks === 'pass' || ob.checks === 'pass';
  const hardTerms = ob.terms.map((t, i) => [t, i]).filter(([t]) => t.hard);
  // each hard term aimed 10% of its tolerance inside the limit, as engine/optcore does, so rounding keeps it met
  const aim = (t) => ({ kind: t.kind, tol: t.kind === 'goal' ? 0.9 * t.tol : t.tol, goal: t.kind === 'min' ? t.goal + 0.1 * t.tol : t.kind === 'max' ? t.goal - 0.1 * t.tol : t.goal });

  // only what the objective and the checks need is computed (lib/compare profileMetrics need): a car whose objective
  // needs no event times or link loads costs ~30 ms instead of ~0.2 s
  const need = ob.terms.map((t) => t.metric);
  // toe near ride height on an axle whose geometry moves is set by the tie rod's grid fit at the end (carAt final):
  // the quick placement during the search says little about it, so it isn't a penalty there (a result still names it)
  const refit = new Set(AXES.filter((ax) => vars.some((v) => v.kind === 'geo' && v.axle === ax)).map((ax) => `toeslope-${ax}`));
  const metricsOf = (p) => profileMetrics(p, tests, { need });
  const cache = new Map();
  let evals = 0;
  const evaluate = (u) => {
    const key = u.map((x) => Math.max(-1, Math.min(1, x)).toFixed(4)).join(',');
    if (cache.has(key)) return cache.get(key);
    const p = carAt(profile, vars, u);
    let r = null;
    if (p) {
      evals++;
      const m = metricsOf(p);
      if (!m.error) {
        const sc = scoreMetrics(m, ob);
        const over = [
          ...hardTerms.map(([t, i]) => (sc.terms[i].value === null ? 0 : OPT.violation(aim(t), sc.terms[i].value) / t.tol)),
          ...(holdChecks ? checkExcess(m, tests).filter(([id]) => !refit.has(id)).map(([, e]) => Math.max(0, e + 0.1)) : []),
        ];
        const broken = sc.broken.length > 0 || (holdChecks && overallState(m) === 'crit');
        r = { m, sc, over, broken };
      }
    }
    if (cache.size > 5000) cache.clear();
    cache.set(key, r);
    return r;
  };
  const moveCost = (u) => u.reduce((s, x) => { const o = Math.abs(x) - 1; return s + MOVE * x * x + (o > 0 ? 100 * o * o : 0); }, 0);
  const cost = (u, hardW) => {
    const r = evaluate(u);
    if (!r) return 1e9;
    return r.sc.score + hardW * r.over.reduce((s, x) => s + x * x, 0) + moveCost(u);
  };
  const search = Search.multistart(n, {
    cost,
    breaks: (u) => { const r = evaluate(u); return !r || r.broken; },
    rank: (u) => { const r = evaluate(u); return r ? { over: r.over.reduce((s, x) => s + x, 0), c: cost(u, HARD) } : null; },
    maxEvals, hard: HARD, seed,
    patience: 4, // four fresh runs in a row that find nothing better: it has settled, and the time budget is a cap
  });
  const start = evaluate(new Array(n).fill(0));
  if (!start) throw new Error('The car as given does not build (a design does not assemble, or the weights don\'t add up).');
  const t0 = Date.now();
  let stopped = null, finished = null;
  const bestU = () => (search.best ? search.best.u : search.nm ? search.nm.best().x : new Array(n).fill(0));

  const run = {
    vars, evals: () => evals,
    // progress: { done, evals, seconds, start: { score, broken } (the car as given), best: { score, broken } }
    progress: () => {
      const b = evaluate(bestU());
      return { done: Boolean(finished), evals, seconds: +((Date.now() - t0) / 1000).toFixed(1),
        start: { score: +start.sc.score.toFixed(4), broken: start.broken }, best: b ? { score: +b.sc.score.toFixed(4), broken: b.broken } : null };
    },
    // The best car so far, to show while the search runs: { key (the same while it is the same car), profile }, or null
    // (no better car yet, or it doesn't build). Not rounded or tie-rod fitted as the result is.
    best: () => {
      const u = bestU().map((x) => Math.max(-1, Math.min(1, x)));
      if (u.every((x) => x === 0)) return null;
      const p = carAt(profile, vars, u);
      return p ? { key: u.map((x) => x.toFixed(4)).join(','), profile: p } : null;
    },
    tick: (ms) => {
      const end = Date.now() + ms;
      while (!search.settled && Date.now() < end) search.step();
      if (search.settled && !finished) run.result();
      return run.progress();
    },
    // stop searching now (time is up, or cancelled): the result is the best point found so far
    stop: (why = 'budget') => { if (!search.settled) { search.finish(); stopped = why; } return run.result(); },
    result: () => {
      if (finished) return finished;
      if (!search.settled) search.finish();
      // put back any variable whose move barely helps (smallest first), as engine/optcore does
      const u = (search.bestU || new Array(n).fill(0)).map((x) => Math.max(-1, Math.min(1, x)));
      let cur = cost(u, HARD);
      u.map((x, k) => k).sort((a, b) => Math.abs(u[a]) - Math.abs(u[b])).forEach((k) => {
        if (!u[k]) return;
        const t = u.slice(); t[k] = 0;
        const c = cost(t, HARD);
        if (c <= cur + 1e-4 * Math.max(1, Math.abs(cur))) { u[k] = 0; cur = c; }
      });
      finished = finish(profile, tests, ob, vars, u, start, metricsOf, { holdChecks, evals, seconds: (Date.now() - t0) / 1000, stopped: stopped || 'settled' });
      return finished;
    },
  };
  return run;
}

// A run's result: the car at u in buildable form and what changed. Nothing better than the car as given (a lower
// score with no more broken limits) gives the car back unchanged.
function finish(profile, tests, ob, vars, u, start, metricsOf, { holdChecks, evals, seconds, stopped }) {
  const r4 = (x) => (typeof x === 'number' ? +x.toFixed(4) : x);
  let p = u.some((x) => x !== 0) ? carAt(profile, vars, u, true) : null;
  let m = p && metricsOf(p);
  if (!p || m.error) { p = null; m = null; }
  const checkIds = (mm) => (holdChecks ? checkExcess(mm, tests).filter(([, , failing]) => failing).map(([id]) => id) : []);
  const brokenOf = (mm, sc) => [...new Set([...sc.broken, ...checkIds(mm)])];
  const nBroken = (mm, sc) => brokenOf(mm, sc).length;
  const before = start.sc;
  let after = m ? scoreMetrics(m, ob) : null;
  const better = after && (nBroken(m, after) < nBroken(start.m, before) || (nBroken(m, after) === nBroken(start.m, before) && after.score < before.score - 1e-9));
  if (!better) { p = structuredClone(profile); m = start.m; after = before; u = u.map(() => 0); }
  // the result's checks are reported over every test, even when the search's objective didn't need them all
  const full = (pp, mm) => (mm.limits ? mm : profileMetrics(pp, tests));
  const fullStart = full(profile, start.m), fullEnd = better ? full(p, m) : fullStart;
  const changes = [];
  vars.forEach((v, k) => { if (v.kind === 'path' && u[k] !== 0) { const value = valueAt(p, v.path); if (value !== v.base) changes.push({ path: v.path, value }); } });
  // every point that moved at all, so the changes rebuild the car exactly (a shock eye refit to hold sag can move under
  // `moved`'s 0.005 in); `moved` lists the moves worth reading
  const moved = movedPoints(profile, p);
  for (const ax of AXES) for (const key of [...Object.keys(p.designs[ax].pts), 'wc']) {
    const path = key === 'wc' ? `designs.${ax}.wc` : `designs.${ax}.pts.${key}`, value = valueAt(p, path);
    if (JSON.stringify(value) !== JSON.stringify(valueAt(profile, path))) changes.push({ path, value });
  }
  return {
    profile: p, changes, moved,
    variables: vars.map((v, k) => ({
      ...(v.kind === 'geo' ? { axle: v.axle, id: v.id } : { path: v.path }), label: v.label, unit: v.unit,
      ...(v.kind === 'geo' ? { by: r4(u[k] * v.range), range: v.range } : { from: v.base, to: pathValue(v, u[k]), min: v.lo, max: v.hi }),
      ...(Math.abs(u[k]) > 0.98 ? { atRangeLimit: true } : {}),
    })),
    score: { before: r4(before.score), after: r4(after.score) },
    terms: ob.terms.map((t, i) => ({ metric: t.metric, label: t.label, unit: t.unit, kind: t.kind, goal: t.goal, tol: t.tol, priority: t.priority, hard: t.hard,
      before: r4(before.terms[i].value), after: r4(after.terms[i].value), met: after.terms[i].met })),
    broken: { before: brokenOf(fullStart, before), after: brokenOf(fullEnd, after) },
    status: { before: overallState(fullStart), after: overallState(fullEnd) },
    statusBy: statusBy(fullEnd),
    // every check of the result by state, and the ones no optimizer makes (the frame): evaluate_car the result for those
    checks: checkList(fullEnd),
    improved: Boolean(better), evals, seconds: +seconds.toFixed(1), stopped,
  };
}

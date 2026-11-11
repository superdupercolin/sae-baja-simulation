// Optimizer preview: a run shows its result without changing the design; Apply is one undo step; Discard and any
// design change leave the design as it was.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULTS, SIM_DEF, VEH_DEF } from '../src/lib/constants.js';
import { maxMove, pointMoves } from '../src/lib/designs.js';
import { ENGINE_BAY_REAR } from './fixtures/engine-bay-rear.js';

globalThis.requestAnimationFrame ??= (f) => setTimeout(() => f(performance.now()), 0);
const { useStore } = await import('../src/state/store.js');
const S = () => useStore.getState();
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Runs the optimizer on one axle and waits for it to finish.
async function run(ax) {
  S().runOptimizer(ax);
  assert.ok(S().opt[ax].running, 'run started');
  while (S().opt[ax].running) await new Promise((r) => setTimeout(r, 5));
}

test('pointMoves lists only the points that moved, as result minus start', () => {
  const a = structuredClone(DEFAULTS.front), b = structuredClone(a);
  b.pts.ucaF[2] += 0.5; b.pts.ucaR[2] += 0.5; b.pts.shkU[1] -= 0.25;
  const m = pointMoves(a, b);
  assert.deepEqual(m.map((p) => p.key), ['ucaF', 'ucaR', 'shkU']);
  assert.deepEqual(m[2].d, [0, -0.25, 0]);
  assert.equal(maxMove(a, b), 0.5);
});

test('a run previews its result and leaves the design unchanged', async () => {
  const g0 = structuredClone(S().geo.front), hist0 = S().hist.front.past.length;
  await run('front');
  const c = S().opt.front.candidate;
  assert.ok(c, S().opt.front.msg);
  assert.ok(same(S().geo.front, g0), 'design untouched');
  assert.equal(S().hist.front.past.length, hist0, 'no undo step yet');
  assert.ok(same(c.base, g0));
  assert.ok(c.moves.length > 0 && c.metrics && c.M && c.sims && c.sims.drop, 'result has moves, metrics, model and sims');
  for (const p of c.moves) for (let i = 0; i < 3; i++) {
    const a = p.key === 'wc' ? g0.wc[i] : g0.pts[p.key][i], b = p.key === 'wc' ? c.g.wc[i] : c.g.pts[p.key][i];
    assert.ok(Math.abs(b - a - p.d[i]) < 1e-9, `${p.key} delta`);
  }
  assert.match(S().opt.front.msg, /apply it or discard it/);
});

test('discard keeps the design; apply is one undo step', async () => {
  const g0 = structuredClone(S().geo.front);
  S().discardCandidate('front');
  assert.equal(S().opt.front.candidate, null);
  assert.ok(same(S().geo.front, g0));

  await run('front');
  const c = S().opt.front.candidate, n0 = S().hist.front.past.length;
  S().applyCandidate('front');
  assert.equal(S().opt.front.candidate, null);
  assert.ok(same(S().geo.front, c.g), 'result in place');
  assert.equal(S().hist.front.past.length, n0 + 1, 'one undo step');
  assert.equal(S().hist.front.tag, 'optimizer');
  assert.ok(same(S().optBase.front, g0), 'before-run layout kept for Compare');
  S().undoOptimizer('front');
  assert.ok(same(S().geo.front, g0), 'undo run restores the design');
});

test('editing the design discards a previewed result', async () => {
  await run('rear');
  assert.ok(S().opt.rear.candidate);
  S().setHardpoint('rear', 'tro', 2, S().geo.rear.pts.tro[2] + 0.1);
  assert.equal(S().opt.rear.candidate, null);
  assert.match(S().opt.rear.msg, /discarded/);
  // undo is a design change too
  await run('rear');
  assert.ok(S().opt.rear.candidate);
  S().undo('rear');
  assert.equal(S().opt.rear.candidate, null);
});

test('a change during the search drops the result; apply refuses a stale result', async () => {
  S().runOptimizer('rear');
  S().setTire('rear', 'tireW', 8.5);
  while (S().opt.rear.running) await new Promise((r) => setTimeout(r, 5));
  assert.equal(S().opt.rear.candidate, null);
  assert.match(S().opt.rear.msg, /changed during the search/);

  await run('rear');
  const g0 = structuredClone(S().geo.rear);
  // simulate a change that bypassed editGeo: apply must not overwrite it
  useStore.setState((s) => ({ geo: { ...s.geo, rear: { ...s.geo.rear, staticToe: 0.75 } } }));
  S().applyCandidate('rear');
  assert.equal(S().geo.rear.staticToe, 0.75, 'stale result not applied');
  assert.equal(S().opt.rear.candidate, null);
  assert.match(S().opt.rear.msg, /changed since the run/);
  useStore.setState((s) => ({ geo: { ...s.geo, rear: g0 } }));
});

test('the previewed result follows vehicle changes', async () => {
  await run('front');
  const before = S().opt.front.candidate.sims.drop.front.xMaxPct;
  S().setVeh('weight', S().veh.weight + 150);
  await new Promise((r) => setTimeout(r, 20)); // sims rerun on the next frame
  const c = S().opt.front.candidate;
  assert.ok(c, 'a vehicle change keeps the result');
  assert.notEqual(c.sims.drop.front.xMaxPct, before, 'its drop sim was rerun');
  S().discardCandidate('front');
});

// ---------- targets and hard limits (plan steps 2 and 3) ----------
const { OPT, optContext, initOpt, canChange } = await import('../src/state/store.js');
const { buildModel, interp, rideFacts, seriesOf } = await import('../src/lib/geometry.js');
const { runSims } = await import('../src/lib/sims.js');
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} is not within ${tol} of ${b}`);

test('new metrics agree with the full sweep and the ride-height facts on the default designs', () => {
  for (const ax of ['front', 'rear']) {
    const g = structuredClone(DEFAULTS[ax]), M = buildModel(g, 0), m = OPT.metrics(g, optContext(ax, S().veh, S().sim));
    const at = (k, x) => interp(seriesOf(M, k), x);
    near(m.camGain, (at('camber', 1) - at('camber', -1)) / 2, 0.01, `${ax} camber gain`);
    const rcs = [-2, -1, 0, 1, 2].map((x) => at('rch', x));
    near(m.rcMove, Math.max(...rcs) - Math.min(...rcs), 0.01, `${ax} RC movement`);
    near(m.mr, at('mr', 0), 0.002, `${ax} motion ratio`);
    const cp = M.sw.pts.map((p) => p.cp[1]);
    near(m.halfTrack, Math.max(...cp) - Math.min(...cp), 0.01, `${ax} half-track change`);
    const F = rideFacts(g, M);
    for (const k of ['kpi', 'caster', 'scrub', 'trail']) near(m[k], F[k], 1e-9, `${ax} ${k}`);
    const bump = M.sw.pts.at(-1), P = g.pts;
    near(m.clearance, Math.min(P.lcaF[2], P.lcaR[2], P.ucaF[2], P.ucaR[2], bump.lbj[2], bump.ubj[2]) - bump.cp[2], 0.01, `${ax} clearance`);
    assert.equal(m.shockEye, P.shkU[2]);
    assert.equal(m.unused, 0, `${ax}: the shock sets the travel`);
    assert.ok(m.armGap > 5 && m.armGap < 8, `${ax} arm gap ${m.armGap}`);
    // front pivot axes parallel to X: the wheel moves straight up in side view; the rear's front pivots are higher up
    // the roll hoop's leg, out and forward, which tilts the arms for anti-squat
    if (ax === 'front') near(m.anti, 0, 1, 'front anti-dive');
    else assert.ok(m.anti > 10 && m.anti < 25, `rear anti-squat ${m.anti}`);
  }
});

test('shock force at ride height matches the sims (front 228.7 lb)', () => {
  const geo = structuredClone(DEFAULTS), models = { front: buildModel(geo.front, 0), rear: buildModel(geo.rear, 0) };
  const sims = runSims(geo, models, VEH_DEF, SIM_DEF);
  const m = OPT.metrics(geo.front, optContext('front', VEH_DEF, SIM_DEF));
  near(m.shockForce, 228.7, 1, 'front shock force');
  near(m.shockForce, sims.ax.front.Fsag, 1, 'matches the sim model');
});

test('a rear shock too close to the upper arm is flagged by the hard limit', () => {
  const g = structuredClone(DEFAULTS.rear);
  Object.assign(g.pts, structuredClone(ENGINE_BAY_REAR));
  const m = OPT.metrics(g, optContext('rear', S().veh, S().sim));
  assert.ok(m.shockClear < 0.5, `rear shock clearance ${m.shockClear}`);
  const t = S().opt.rear.targets.find((x) => x.id === 'shockClear');
  assert.ok(t.hard && !OPT.met(t, m.shockClear), 'flagged by the default hard limit');
});

test('cost per kind: goal, at least, at most, minimize', () => {
  const t = (kind, goal, tol) => ({ kind, goal, tol });
  assert.equal(OPT.violation(t('min', 5, 0.25), 4), 1);
  assert.equal(OPT.violation(t('min', 5, 0.25), 6), 0);
  assert.equal(OPT.violation(t('max', 25, 0.25), 26), 1);
  assert.equal(OPT.violation(t('minimize', 0, 0.5), 0.75), 0.25);
  assert.equal(OPT.violation(t('goal', 6, 0.5), 6.4), 0);
  near(OPT.violation(t('goal', 6, 0.5), 7), 0.5, 1e-12, 'goal outside the band');
  assert.ok(OPT.met(t('min', 5, 0.25), 4.996), 'within the 2% slack');
  assert.ok(!OPT.met(t('min', 5, 0.25), 4.9));
  assert.ok(OPT.met(t('min', 5, 0.25), null), 'a value that does not apply counts as met');
});

async function withTargets(ax, patches, fn) {
  const saved = structuredClone(S().opt[ax].targets.map(({ id, on, kind, goal, tol, pri, hard }) => ({ id, on, kind, goal, tol, pri, hard })));
  for (const [id, p] of Object.entries(patches)) S().setOptTarget(ax, id, p);
  try { await fn(); } finally { saved.forEach(({ id, ...p }) => S().setOptTarget(ax, id, p)); }
}

test('a hard limit the start breaks is met by the result', async () => {
  const ctx = optContext('front', S().veh, S().sim);
  const start = OPT.metrics(S().geo.front, ctx).clearance;
  await withTargets('front', { clearance: { goal: start + 0.75, hard: true, on: true } }, async () => {
    await run('front');
    const c = S().opt.front.candidate;
    assert.ok(c, S().opt.front.msg);
    assert.deepEqual(c.broken, []);
    assert.ok(c.metrics.clearance >= start + 0.75 - 0.01, `clearance ${c.metrics.clearance} vs ${start + 0.75}`);
    S().discardCandidate('front');
  });
});

test('an impossible hard limit returns the closest layout, labelled with the limit it breaks', async () => {
  await withTargets('front', { clearance: { goal: 20, hard: true, on: true } }, async () => {
    await run('front');
    const c = S().opt.front.candidate;
    assert.ok(c, S().opt.front.msg);
    assert.deepEqual(c.broken, ['clearance']);
    assert.match(S().opt.front.msg, /closest.*ground clearance/);
    S().discardCandidate('front');
  });
});

test('targets the variables cannot change are left out', () => {
  const o = S().opt.front, kpi = o.targets.find((t) => t.id === 'kpi'), anti = o.targets.find((t) => t.id === 'anti');
  assert.equal(canChange(kpi, o.vars), false);
  assert.equal(canChange(anti, o.vars), false);
  assert.equal(canChange(o.targets.find((t) => t.id === 'rch'), o.vars), true);
  assert.equal(S().opt.rear.targets.find((t) => t.id === 'anti').label, 'Anti-squat');
});

test('old optimizer saves load: on and goals carry over, new targets get defaults', () => {
  const o = initOpt('front', { front: { on: { camB: false, toe: true }, goals: { rch: 7, travel: 10.5 }, von: { uz: false }, range: { lz: 1 } } });
  const T = (id) => o.targets.find((t) => t.id === id);
  assert.equal(T('camB').on, false);
  assert.equal(T('rch').goal, 7);
  assert.equal(T('travel').goal, 10.5);
  assert.equal(T('camD').goal, DEFAULTS.front && 1);
  assert.equal(T('clearance').hard, true);
  assert.equal(T('rch').kind, 'goal');
  assert.equal(o.vars.find((v) => v.id === 'uz').on, false);
  assert.equal(o.vars.find((v) => v.id === 'lz').range, 1);
  // current saves round-trip their settings
  const n = initOpt('rear', { rear: { t: { mr: { on: true, kind: 'min', goal: 0.5, tol: 0.02, pri: 'high', hard: true }, toe: { hard: true, kind: 'goal' } } } });
  const mr = n.targets.find((t) => t.id === 'mr'), toe = n.targets.find((t) => t.id === 'toe');
  assert.deepEqual([mr.on, mr.kind, mr.goal, mr.tol, mr.pri, mr.hard], [true, 'min', 0.5, 0.02, 'high', true]);
  assert.deepEqual([toe.kind, toe.hard], ['minimize', false], 'bump steer stays a stage-2 minimize');
  assert.doesNotThrow(() => initOpt('front', null));
});

// ---------- variables (plan step 4) ----------
const { activeVars } = await import('../src/state/store.js');
const ctxOf = (ax) => optContext(ax, VEH_DEF, SIM_DEF);
const at = (ax, ids, u) => OPT.applyVars(structuredClone(DEFAULTS[ax]), OPT.VARS.filter((v) => ids.includes(v.id)), u);

test("presets switch variables, and pivot tilts only count while an arm's pivots move apart", () => {
  S().setOptPreset('front', 'angles');
  let o = S().opt.front;
  assert.equal(o.pairs.upper, false);
  assert.ok(activeVars(o).some((v) => v.id === 'uSide'));
  S().setOptPair('front', 'upper', true);
  o = S().opt.front;
  assert.ok(!activeVars(o).some((v) => v.id === 'uSide' || v.id === 'uTop'), 'paired: no upper tilts');
  assert.ok(activeVars(o).some((v) => v.id === 'lSide'), 'lower arm still unpaired');
  assert.equal(canChange(o.targets.find((t) => t.id === 'anti'), activeVars(o)), true, 'anti-dive can change');
  S().setOptPreset('front', 'bj');
  assert.equal(canChange(S().opt.front.targets.find((t) => t.id === 'kpi'), activeVars(S().opt.front)), true);
  S().setOptPreset('front', 'basic');
  assert.deepEqual(activeVars(S().opt.front).map((v) => v.id), ['uy', 'uz', 'lz', 'sy']);
});

test('pivot tilt moves the pivots apart and changes the side-view geometry', () => {
  const g0 = structuredClone(DEFAULTS.front), g = at('front', ['lSide', 'lTop'], [0.5, 0.5]);
  const P = g.pts, d = (a, b) => (P[a][2] - P[b][2]) - (g0.pts[a][2] - g0.pts[b][2]), span = g0.pts.lcaF[0] - g0.pts.lcaR[0];
  near(d('lcaF', 'lcaR'), span * Math.tan(4 * Math.PI / 180), 1e-9, 'side-view tilt: front pivot up by the span × tan 4°');
  near((P.lcaF[1] - P.lcaR[1]), span * Math.tan(4 * Math.PI / 180), 1e-9, 'top-view angle');
  near((P.lcaF[2] + P.lcaR[2]) / 2, (g0.pts.lcaF[2] + g0.pts.lcaR[2]) / 2, 1e-9, 'about the midpoint');
  const m0 = OPT.metrics(g0, ctxOf('front')), m = OPT.metrics(g, ctxOf('front'));
  assert.ok(Math.abs(m.anti - m0.anti) > 5, `anti-dive ${m0.anti} -> ${m.anti}`);
  assert.ok(Math.abs(m.casterChange - m0.casterChange) > 0.2, 'caster change through travel');
});

test('ball joint, caster and track variables move what they say', () => {
  const m0 = OPT.metrics(structuredClone(DEFAULTS.front), ctxOf('front'));
  const cas = OPT.metrics(at('front', ['caster'], [0.5]), ctxOf('front'));
  near(cas.caster - m0.caster, 2, 0.01, 'caster +2°');
  const kp = OPT.metrics(at('front', ['ubjY'], [-1]), ctxOf('front'));
  assert.ok(kp.kpi > m0.kpi + 2, `upper joint inboard raises KPI: ${m0.kpi} -> ${kp.kpi}`);
  const tr = OPT.metrics(at('front', ['track'], [0.5]), ctxOf('front'));
  near(tr.width - m0.width, 1, 1e-6, 'width grows 2 × 0.5 in');
  near(tr.scrub, m0.scrub, 1e-9, 'scrub unchanged: the upright moves with the wheel');
  near(m0.width, 62.4, 0.05, 'width matches the design check');
  near(m0.bjRim, 1.55, 0.02, 'lower ball joint room inside the 10 in rim');
});

test('with every target already met, a run moves nothing', async () => {
  const m = OPT.metrics(S().geo.front, optContext('front', S().veh, S().sim));
  const patch = Object.fromEntries(S().opt.front.targets.filter((t) => t.on && t.kind === 'goal').map((t) => [t.id, { goal: +m[t.id].toFixed(3) }]));
  patch.toe = { on: false };
  await withTargets('front', patch, async () => {
    await run('front');
    assert.equal(S().opt.front.candidate, null);
    assert.match(S().opt.front.msg, /No better layout/);
  });
});

test('the shock mounts preset clears the default rear shock off the upper arm', async () => {
  S().setOptPreset('rear', 'shock');
  await run('rear');
  const c = S().opt.rear.candidate;
  assert.ok(c, S().opt.rear.msg);
  assert.deepEqual(c.broken, []);
  assert.ok(c.metrics.shockClear >= 1.25 - 0.01, `shock clearance ${c.metrics.shockClear}`);
  assert.deepEqual(c.moves.map((p) => p.key).sort(), ['shkL', 'shkU']);
  S().discardCandidate('rear');
  S().setOptPreset('rear', 'basic');
});

test('pairing and ranges of the new variables are saved', () => {
  const o = initOpt('front', { front: { von: { uSide: true }, range: { uSide: 5 }, pairs: { upper: false } } });
  assert.equal(o.vars.find((v) => v.id === 'uSide').on, true);
  assert.equal(o.vars.find((v) => v.id === 'uSide').range, 5);
  assert.deepEqual(o.pairs, { upper: false, lower: true });
  assert.deepEqual(initOpt('rear', {}).pairs, { upper: true, lower: true });
});

// ---------- car-level roll axis (cheap version of plan step 6) ----------
const G = await import('../src/lib/geometry.js');

test('roll axis from roll center heights matches the whole-car roll axis at ride height', () => {
  const M = { front: buildModel(structuredClone(DEFAULTS.front), 0), rear: buildModel(structuredClone(DEFAULTS.rear), 0) };
  const cur = Object.fromEntries(['front', 'rear'].map((ax) => [ax, G.currentState(M[ax], G.staticFrac(M[ax]), 0, 'heave')]));
  const full = G.rollAxis(cur.front, cur.rear, VEH_DEF);
  const rf = OPT.metrics(structuredClone(DEFAULTS.front), ctxOf('front')).rch, rr = OPT.metrics(structuredClone(DEFAULTS.rear), ctxOf('rear')).rch;
  const h = G.rollAxisFromHeights(rf, rr, VEH_DEF);
  near(h.slope, full.slope, 1e-6, 'slope');
  near(h.arm, full.arm, 1e-6, 'moment arm');
});

test('roll center goals from a roll axis give that roll axis back', () => {
  for (const [slope, arm] of [[0, 14], [1.5, 12], [-2, 16.5]]) {
    const { rf, rr } = G.heightsForRollAxis(slope, arm, VEH_DEF);
    const back = G.rollAxisFromHeights(rf, rr, VEH_DEF);
    near(back.slope, slope, 1e-9, 'slope');
    near(back.arm, arm, 1e-9, 'arm');
  }
  const { rf, rr } = G.heightsForRollAxis(0, 14, VEH_DEF);
  near(rf, VEH_DEF.cgh - 14, 1e-9, 'level axis: both at CG height minus the arm');
  near(rr, rf, 1e-9, 'level axis');
});

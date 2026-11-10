// Design editing: tire changes keep the tire on the ground, undo / redo, saved designs and design files.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULTS } from '../src/lib/constants.js';
import { fileAxle, readDesign, designFile, uniqueName } from '../src/lib/designs.js';
import { movedBy } from '../src/lib/editPoints.js';
import { armInfo, buildModel, groundDesign, groundGap } from '../src/lib/geometry.js';
import { emptyHistory, pushHistory, redoHistory, undoHistory } from '../src/lib/history.js';

globalThis.requestAnimationFrame ??= (f) => setTimeout(() => f(performance.now()), 0);
const { useStore } = await import('../src/state/store.js');
const S = () => useStore.getState();
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} is not within ${tol} of ${b}`);

test('default designs sit on the ground', () => {
  for (const ax of ['front', 'rear']) near(groundGap(DEFAULTS[ax]), 0, 0.005, `${ax} contact patch height`);
});

test('groundDesign moves the whole design so the tire touches the ground', () => {
  const g = structuredClone(DEFAULTS.front);
  g.tireDia = 25;
  near(groundGap(g), -1, 0.01, 'gap before');
  const dz = groundDesign(g);
  near(dz, 1, 0.01, 'shift');
  near(groundGap(g), 0, 1e-4, 'gap after');
  near(g.pts.lbj[2], DEFAULTS.front.pts.lbj[2] + 1, 0.01, 'lower ball joint raised');
  // geometry relative to the wheel is unchanged, so the travel and the arm angles are too
  near(armInfo(g, 'lower').angle, armInfo(DEFAULTS.front, 'lower').angle, 1e-9, 'lower arm angle');
});

test('history: undo, redo, merged runs and a new edit clearing redo', () => {
  let h = emptyHistory();
  h = pushHistory(h, 'a', { tag: 'drag-1', merge: Infinity, now: 0 });
  h = pushHistory(h, 'b', { tag: 'drag-1', merge: Infinity, now: 50 });
  assert.equal(h.past.length, 1, 'one drag is one step');
  h = pushHistory(h, 'c', { tag: 'x', now: 100 });
  const u = undoHistory(h, 'd');
  assert.equal(u.design, 'c');
  const r = redoHistory(u.history, 'c');
  assert.equal(r.design, 'd');
  const n = pushHistory(u.history, 'c', {});
  assert.equal(n.future.length, 0);
});

test('design files: round trip, old pasted JSON, and readable errors', () => {
  const g = structuredClone(DEFAULTS.rear);
  g.pts.lbj = [0.5, 23, 8];
  const o = JSON.parse(designFile('rear', 'Test', g));
  assert.equal(fileAxle(o), 'rear');
  assert.deepEqual(readDesign(o, DEFAULTS.front).pts.lbj, [0.5, 23, 8]);
  assert.deepEqual(readDesign({ design: 'front', ...DEFAULTS.front }, DEFAULTS.rear).pts, DEFAULTS.front.pts);
  assert.throws(() => readDesign({ pts: { lbj: [1, 2] } }, DEFAULTS.front), /needs three numbers/);
  assert.equal(uniqueName([{ ax: 'front', name: 'A' }, { ax: 'front', name: 'A 2' }], 'front', 'A'), 'A 3');
});

test('moving a pivot pair keeps the wheel center height', () => {
  const up = movedBy(DEFAULTS.front, 'lca', [0, 0.52, 0.31], 0.05);
  assert.deepEqual(up.lcaF.map((v) => +v.toFixed(2)), [5, 7, 11.3]);
  assert.deepEqual(Object.keys(up), ['lcaF', 'lcaR']);
  assert.equal(movedBy(DEFAULTS.front, 'wc', [0, 1, 1]).wc[2], DEFAULTS.front.wc[2]);
});

test('store: a bigger tire raises the car and keeps the travel', () => {
  const travel0 = S().models.front.sw.pts.at(-1).travel - S().models.front.sw.pts[0].travel;
  S().setTire('front', 'tireDia', 25);
  near(groundGap(S().geo.front), 0, 0.005, 'contact patch on the ground');
  const M = S().models.front, travel = M.sw.pts.at(-1).travel - M.sw.pts[0].travel;
  near(travel, travel0, 0.01, 'wheel travel');
  S().undo('front');
  assert.equal(S().geo.front.tireDia, 23);
  near(S().geo.front.pts.lbj[2], DEFAULTS.front.pts.lbj[2], 1e-9, 'undo restores the points');
});

test('store: edits undo and redo; typing one field is one step', () => {
  const n0 = S().hist.rear.past.length;
  S().setHardpoint('rear', 'tri', 2, 14.1);
  S().setHardpoint('rear', 'tri', 2, 14.15);
  assert.equal(S().hist.rear.past.length, n0 + 1);
  S().undo('rear');
  assert.equal(S().geo.rear.pts.tri[2], DEFAULTS.rear.pts.tri[2]);
  S().redo('rear');
  assert.equal(S().geo.rear.pts.tri[2], 14.15);
  S().setHardpoint('rear', 'wc', 2, 99);
  assert.equal(S().geo.rear.wc[2], DEFAULTS.rear.wc[2], 'wheel center height is locked');
});

test('store: saved designs load, compare and survive deletion of the loaded one', () => {
  const id = S().saveDesign('front', 'Baseline');
  S().movePoints('front', { lbj: [0, 25, 8] });
  assert.equal(S().geo.front.pts.lbj[1], 25);
  S().setCompare('front', id);
  const msg = S().loadDesign(id);
  assert.match(msg, /Loaded "Baseline"/);
  assert.equal(S().geo.front.pts.lbj[1], DEFAULTS.front.pts.lbj[1]);
  S().undo('front');
  assert.equal(S().geo.front.pts.lbj[1], 25, 'undo reverses a load');
  S().deleteDesign(id);
  assert.equal(S().compare.front, null);
  assert.equal(S().loaded.front, null);
  assert.match(S().importDesign('front', '{"pts":{}}'), /Could not load/);
  // a model still builds for what is left
  assert.ok(buildModel(S().geo.front));
});

test('store: shock tuning is per axle, has undo, and fills in for designs saved without it', async () => {
  const settle = () => new Promise((r) => setTimeout(r, 20));
  await settle();
  const rear0 = S().sims.ax.rear.cComp, front0 = S().sims.ax.front.cComp;
  assert.match(S().setTuning('front', 'zetaC', 9), /Enter/, 'out of range is refused');
  assert.equal(S().setTuning('front', 'zetaC', 0.6), null);
  assert.equal(S().geo.front.zetaC, 0.6);
  assert.equal(S().geo.rear.zetaC, DEFAULTS.rear.zetaC, 'the rear is untouched');
  await settle();
  near(S().sims.ax.front.cComp, 2 * front0, 1e-6, 'front compression coefficient doubles with ζ');
  near(S().sims.ax.rear.cComp, rear0, 1e-9, 'rear compression coefficient');
  S().undo('front');
  assert.equal(S().geo.front.zetaC, DEFAULTS.front.zetaC);
  // an old design file without tuning keeps the current tuning
  const old = structuredClone(DEFAULTS.front); delete old.prog; delete old.zetaC; delete old.zetaR;
  assert.equal(readDesign(old, { ...DEFAULTS.front, prog: 2 }).prog, 2);
  assert.equal(readDesign({ ...DEFAULTS.front, prog: 1.3 }, DEFAULTS.front).prog, 1.3);
});

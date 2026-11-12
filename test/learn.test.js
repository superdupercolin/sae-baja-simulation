// What the app teaches and judges: the rules of thumb for a dirt car (lib/checks GUIDES) as checks, chart lines and
// agent text from one home; what a result says it couldn't judge (lib/compare checkList); the glossary (lib/glossary)
// against the code; the glossary's pictures (lib/draw/concepts) posing every car without failing; and the How to
// guides (lib/howto) naming controls the pages have.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { carOptimizer } from '../src/lib/carOptimizer.js';
import { layoutChart } from '../src/lib/chartLayout.js';
import { GUIDES, GUIDE_AXLE, guideExcess, guideLimits, guideText, judgeGuide } from '../src/lib/checks.js';
import { checkList, COMPARE_GROUPS, profileMetrics, statusBy } from '../src/lib/compare.js';
import { plainText, REFERENCE, textParts } from '../src/lib/assumptions.js';
import { CONCEPTS, conceptCar, conceptPose } from '../src/lib/draw/concepts.js';
import { applyChanges, defaultProfile, describeModel, evaluateCar, readTests } from '../src/lib/evaluate.js';
import { kingpinFacts, rollCamber } from '../src/lib/geometry.js';
import { FOCUS_BY_ID } from '../src/lib/focus.js';
import { GLOSSARY, glossaryText, TERMS } from '../src/lib/glossary.js';
import { HOWTO } from '../src/lib/howto.js';
import { OPT, optContext } from '../src/lib/optimizer.js';
import { buildCar } from '../src/lib/compare.js';
import { TEMPLATES } from '../src/lib/templates.js';

const tests = readTests(), car = defaultProfile();
const ROWS = COMPARE_GROUPS.flatMap((g) => g.rows);
const row = (id) => ROWS.find((r) => r.id === id);

test('a rule of thumb takes the worst level a value is past; none applies without a value', () => {
  // camber gain: passes −1 to −0.2 °/in, warns outside, fails over +0.2
  assert.deepEqual(judgeGuide('camGain', -0.5), [-0.5, 'good']);
  assert.deepEqual(judgeGuide('camGain', -0.1), [-0.1, 'warn']);
  assert.deepEqual(judgeGuide('camGain', 0.3), [0.3, 'crit']);
  assert.deepEqual(judgeGuide('camGain', -1.2), [-1.2, 'warn']);
  assert.deepEqual(judgeGuide('caster', -0.5), [-0.5, 'crit']);
  assert.deepEqual(judgeGuide('caster', 1), [1, 'warn']);
  assert.deepEqual(judgeGuide('freq', null), [null, null]);
  // a level set by the vehicle: the roll center warns over half the CG height
  assert.equal(judgeGuide('rch', 9, { cgh: 20 })[1], 'good');
  assert.equal(judgeGuide('rch', 11, { cgh: 20 })[1], 'warn');
  assert.equal(judgeGuide('rch', 11, { cgh: 24 })[1], 'good');
  // excess: tolerances past the failing level, negative inside it
  assert.ok(Math.abs(guideExcess('clearance', -0.5) - 0.5 / GUIDES.clearance.tol) < 1e-12);
  assert.ok(guideExcess('clearance', 2) < 0);
  assert.equal(guideExcess('freq', 9), null, 'a rule that only warns has no excess');
  // words and chart lines come from the same levels
  assert.equal(guideText('caster'), 'fails under 0°, warns under 2° or over 12°');
  assert.deepEqual(guideLimits('mr').map((l) => [l.y, l.side, l.state, l.label]), [[0.35, 'below', 'warn', 'Warn under 0.35']]);
});

test('the default car and the A-arm starting cars pass every rule of thumb, judged on the Compare numbers', () => {
  for (const [name, p] of [['default', car], ...TEMPLATES.filter((t) => t.id.startsWith('wishbone')).map((t) => [t.id, t.profile])]) {
    const m = profileMetrics(p, tests);
    for (const ax of ['front', 'rear']) {
      for (const id of GUIDE_AXLE) {
        const [v, st] = m.axle[ax].guide[id];
        if (GUIDES[id].axles && !GUIDES[id].axles.includes(ax)) { assert.deepEqual([v, st], [null, null], `${name} ${ax} ${id}`); continue; }
        assert.equal(st, 'good', `${name} ${ax} ${id} = ${v}`);
      }
    }
    assert.equal(m.rollGradCheck[1], 'good', `${name} roll gradient`);
    assert.deepEqual(statusBy(m), { front: 'good', rear: 'good', drivetrain: 'good' }, name);
  }
  // a second way: each check's number is the row the Compare drawer shows beside it
  const m = profileMetrics(car, tests);
  for (const [check, value] of [['camgaincheck-front', 'geo-camGain-front'], ['castercheck-front', 'geo-caster-front'], ['halftrackcheck-rear', 'halftrack-rear'],
    ['clearancecheck-rear', 'clearance-rear'], ['rchcheck-front', 'rc-front'], ['freqcheck-rear', 'freq-rear'], ['rollgradcheck', 'rollgrad']]) {
    assert.ok(Math.abs(row(check).check(m)[0] - row(value).get(m)) < 1e-9, `${check} against ${value}`);
  }
  // and the steering axis's from the ball joints directly (lib/geometry kingpinFacts at ride height)
  const built = buildCar(car, tests), s0 = built.models.front.sw0.s0, f = kingpinFacts(s0.lbj, s0.ubj, s0.cp);
  assert.ok(Math.abs(m.axle.front.guide.caster[0] - f.caster) < 1e-6 && Math.abs(m.axle.front.guide.trail[0] - f.trail) < 1e-6);
});

test('a broken rule of thumb fails the car, names itself, and the optimizer counts it as a broken limit', async () => {
  // the upper ball joint 3 in forward: the steering axis leans forward (negative caster), and the trail goes negative
  const bad = applyChanges(car, [{ path: 'designs.front.pts.ubj.x', by: 3 }]);
  const m = profileMetrics(bad, tests);
  assert.equal(m.axle.front.guide.caster[1], 'crit');
  assert.equal(statusBy(m).front, 'crit');
  assert.ok(checkList(m).crit.includes('castercheck-front'));
  const e = evaluateCar(bad, tests, { metrics: ['castercheck-front'] });
  assert.equal(e.status, 'crit');
  assert.ok(e.checks.crit.includes('castercheck-front'));
  // the car optimizer starts broken there and says so
  const r = carOptimizer(bad, tests, { objective: { terms: [{ metric: 'rollgrad', kind: 'minimize', tol: 1 }] }, variables: [{ axle: 'front', id: 'caster', range: 4 }], maxEvals: 40 });
  let p; do p = r.tick(500); while (!p.done);
  const out = r.result();
  assert.ok(out.broken.before.includes('castercheck-front'), JSON.stringify(out.broken));
  assert.ok(out.checks && Array.isArray(out.checks.unchecked));
  assert.ok(out.checks.unchecked.some((u) => u.id === 'framecheck'), 'no optimizer solves the frame, and the result says so');
});

test('a result says which checks it could not make, and why', () => {
  const quick = profileMetrics(car, tests, { need: ['geo-camB-front'] });
  const list = checkList(quick);
  const ids = list.unchecked.map((u) => u.id);
  assert.deepEqual(ids, ['bottomout-front', 'bottomout-rear', 'wheellift-front', 'wheellift-rear', 'framecheck', 'rulescheck']);
  assert.match(list.unchecked.find((u) => u.id === 'framecheck').why, /frame/);
  assert.match(list.unchecked.find((u) => u.id === 'bottomout-front').why, /tests/);
  // every test run: only the frame is left
  assert.deepEqual(checkList(profileMetrics(car, tests)).unchecked.map((u) => u.id), ['framecheck', 'rulescheck']);
  // a frame that was judged counts
  const withFrame = { ...profileMetrics(car, tests), frame: { solved: true, check: [2, 'good'], rules: { failing: 0, state: 'good' } } };
  assert.deepEqual(checkList(withFrame).unchecked, []);
});

test('the checks table on the Assumptions page lists every rule of thumb in its own numbers', () => {
  const rows = REFERENCE.find((s) => s.id === 'checks').table.rows;
  for (const id of Object.keys(GUIDES)) {
    const r = rows.find((x) => x[0].startsWith(GUIDES[id].label));
    assert.ok(r, id);
    for (const l of GUIDES[id].levels) {
      const at = l.above ?? l.below;
      if (typeof at === 'number') assert.ok(r.join(' ').includes(String(at).replace('-', '−')), `${id}: ${at} in ${r.join(' | ')}`);
    }
  }
});

test('the glossary: every term has a picture and a reference section, short text, and its limits from lib/checks', () => {
  const ids = TERMS.map((t) => t.id);
  assert.equal(new Set(ids).size, ids.length, 'ids are unique');
  for (const t of TERMS) {
    assert.ok(CONCEPTS[t.view] || ['cvt', 'gears', 'frame'].includes(t.view), `${t.id}: view ${t.view}`);
    assert.ok(REFERENCE.some((s) => s.id === t.ref), `${t.id}: reference ${t.ref}`);
    // concise: a sentence or two each, no em dashes
    assert.ok(t.what.length <= 140 && t.dirt.length <= 160, `${t.id} is too long`);
    assert.ok(!/—/.test(t.what + t.dirt + (t.limits ? t.limits() : '')), `${t.id}: no em dashes`);
  }
  // a term with a rule of thumb quotes it as the code has it
  assert.ok(TERMS.find((t) => t.id === 'caster').limits().includes(guideText('caster')));
  assert.equal(GLOSSARY.length, 7);
  // agents get the same text
  const d = describeModel();
  assert.equal(d.glossary.terms.length, TERMS.length);
  assert.deepEqual(glossaryText().find((t) => t.id === 'scrub').limits, TERMS.find((t) => t.id === 'scrub').limits());
});

test('the glossary\'s pictures pose every car at every phase, and show the car\'s own numbers', () => {
  for (const p of [car, ...TEMPLATES.map((t) => t.profile)]) {
    const built = buildCar(p, tests);
    const metrics = { front: OPT.metrics(built.geo.front, optContext('front', built.veh, tests)), rear: null };
    const k = conceptCar({ ...built, metrics });
    for (const id of Object.keys(CONCEPTS)) {
      for (const u of [0, 0.25, 0.5, 0.75, 1.3]) {
        const pose = conceptPose(id, k, u);
        for (const ax of ['front', 'rear']) for (const side of ['L', 'R']) assert.ok(pose.states[ax][side].wc.every(Number.isFinite), `${id} ${ax} ${side} at ${u}`);
      }
    }
    // the camber-in-roll picture rolls the body as the Camber in roll chart does: the outside wheel into bump by the
    // half-track times tan(roll), the inside as far into droop, and labels each tire with lib/geometry rollCamber
    const pose = conceptPose('rollCamber', k, 0.25), M = built.models.front, s = (M.sw0.s0.cp[1]) * Math.tan(pose.roll * Math.PI / 180);
    assert.ok(pose.roll > 0);
    assert.ok(Math.abs(pose.states.front.L.travel - s) < 1e-3 && Math.abs(pose.states.front.Rraw.travel + s) < 1e-3, 'the solver\'s travel, to its tolerance');
    assert.ok(Number.isFinite(rollCamber(M, pose.roll)) && Number.isFinite(rollCamber(M, -pose.roll)));
  }
});

test('a chart\'s thresholds are inside its scale', () => {
  const plot = { minSpan: 1, series: [{ name: 'a', color: '#000', pts: [[0, -2], [5, -8]] }], limits: guideLimits('camB') };
  const l = layoutChart({ plot, height: 170 }, 500);
  assert.ok(l.y0 < -10 && l.y1 > -2, `${l.y0} to ${l.y1}`);
});

test('How to: each guide names controls the pages have, and each Show me goes somewhere real', () => {
  // every component's source, where the controls' labels are written
  const files = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? files(join(dir, d.name)) : /\.jsx?$/.test(d.name) ? [join(dir, d.name)] : []));
  const source = ['src/features', 'src/components'].flatMap((d) => files(d)).map((f) => readFileSync(f, 'utf8')).join('\n');
  // written as a string ('…', "…", `…`) or as JSX text (>…<, }…{ or a line's end)
  const written = (label) => new RegExp(`['"\`>}]${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}['"\`<{\\n]`).test(source);
  const tabs = new Set(['vehicle', 'design', 'optimize', 'sim', 'drive-design', 'drive-sizing', 'frame']);
  const pages = new Set(['suspension', 'frame', 'drivetrain', 'simulation']);
  assert.equal(new Set(HOWTO.map((g) => g.id)).size, HOWTO.length, 'ids are unique');
  for (const g of HOWTO) {
    assert.ok(g.steps.length >= 2 && g.steps.length <= 5, `${g.id}: a few steps`);
    for (const st of g.steps) {
      const text = g.title + g.when + st.text;
      assert.ok(st.text.length <= 220, `${g.id}: a step is a sentence or two: ${st.text}`);
      assert.ok(!/—/.test(text), `${g.id}: no em dashes`);
      for (const p of textParts(st.text)) if (p.strong) assert.ok(written(p.strong), `${g.id}: no control on the pages is labeled "${p.strong}"`);
      const at = st.show;
      if (!at) continue;
      assert.ok(at.label, `${g.id}: Show me says where it goes`);
      if (at.focus) assert.ok(FOCUS_BY_ID[at.focus], `${g.id}: ${at.focus} is a lib/focus id`);
      if (at.settings) assert.ok(tabs.has(at.settings) && (at.settings === 'vehicle' || pages.has(at.page)), `${g.id}: Settings tab ${at.settings} on ${at.page}`);
      if (at.menu) assert.equal(at.menu, 'profiles');
    }
  }
  // a label is bold on the page and plain for agents; a command keeps its backticks
  assert.deepEqual(textParts('Press **Load** or run `npm test`.'), ['Press ', { strong: 'Load' }, ' or run ', { code: 'npm test' }, '.']);
  assert.equal(plainText('Press **Load** or run `npm test`.'), 'Press Load or run `npm test`.');
});

// The model reference (lib/assumptions REFERENCE: the Resources page and describe_model's assumptions): every
// section is complete, every equation sets in KaTeX and names a function that exists, and the numbers it quotes are
// the engines' own.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import katex from 'katex';
import { REFERENCE, TOPIC_GROUPS, TOPICS, plainText, referenceText, textParts, topicOf } from '../src/lib/assumptions.js';
import { DROP_WARN, SAG_OK, STEER_FAIL, STEER_OK, WIDTH_MAX } from '../src/lib/checks.js';
import { describeModel } from '../src/lib/evaluate.js';

const sets = (tex, what) => assert.doesNotThrow(() => katex.renderToString(tex, { throwOnError: true, strict: 'error' }), what);
const texts = (s) => [s.summary, ...(s.assumes || []), ...(s.omits || []), ...(s.sources || []), ...(s.equations || []).map((e) => e.where), ...(s.terms || []).map((t) => t[1])];

test('every section has an id, a navbar label, a title, a summary and one body (definitions, a table or equations)', () => {
  const ids = REFERENCE.map((s) => s.id);
  assert.equal(new Set(ids).size, ids.length, 'ids are unique');
  for (const s of REFERENCE) {
    assert.match(s.id, /^[a-z]+$/, s.id);
    assert.ok(s.nav && s.title && s.summary, s.id);
    assert.equal([s.terms, s.table, s.equations].filter(Boolean).length, 1, `${s.id} has one body`);
    assert.ok(s.assumes?.length, `${s.id} says what it assumes`);
    if (s.table) for (const row of s.table.rows) assert.equal(row.length, s.table.head.length, `${s.id}: ${row[0]}`);
  }
  for (const id of ['conventions', 'linkage', 'shock', 'response', 'drop', 'cornering', 'loads', 'checks', 'optimizer', 'powertrain', 'acceleration', 'gears']) assert.ok(ids.includes(id), id);
});

test('every equation sets in KaTeX, part by part as the page shows it, and so does the math in the text', () => {
  let count = 0;
  for (const s of REFERENCE) {
    const names = (s.equations || []).map((e) => e.name);
    assert.equal(new Set(names).size, names.length, `${s.id}: equation names are unique`);
    for (const e of s.equations || []) {
      assert.ok(e.name && e.tex && e.where, `${s.id}: ${e.name}`);
      for (const part of e.tex.split(/\s*\\qquad\s*/)) sets(part, `${s.id}: ${e.name}: ${part}`);
      count++;
    }
    for (const t of texts(s)) for (const p of textParts(t)) if (p.tex) sets(p.tex, `${s.id}: ${t}`);
  }
  assert.ok(count >= 60, `${count} equations`);
});

test('every equation names the function that holds it: the file exists and defines it', () => {
  const files = new Map();
  for (const s of REFERENCE) for (const e of s.equations || []) {
    const [file, name] = e.home.split('#');
    assert.ok(/^src\/(engine|lib)\//.test(file) && name, `${e.name}: ${e.home}`);
    if (!files.has(file)) { assert.ok(existsSync(file), `${e.name}: ${file} is missing`); files.set(file, readFileSync(file, 'utf8')); }
    assert.match(files.get(file), new RegExp(`(function |const |export const )${name}\\b`), `${e.name}: ${file} has no ${name}`);
  }
});

test('the numbers it quotes are the engines\' own', async () => {
  const row = (name) => REFERENCE.find((s) => s.id === 'checks').table.rows.find((r) => r[0] === name).join(' ');
  assert.ok(row('Width over the tires').includes(`${WIDTH_MAX} in`));
  assert.ok(row('Sag').includes(`${SAG_OK[0]} to ${SAG_OK[1]}%`));
  assert.ok(row('Bump steer').includes(`${STEER_OK}°`) && row('Bump steer').includes(`${STEER_FAIL}°`));
  assert.ok(row('Drop, stroke used').includes(`${DROP_WARN}%`));
  // constants written into equations: each still stands in the function the equation names
  const src = (file) => readFileSync(file, 'utf8');
  const sim = src('src/engine/simcore.js'), opt = src('src/engine/optcore.js'), drive = src('src/engine/drivetrain.js'), resp = src('src/engine/response.js'), drv = src('src/lib/driver.js');
  for (const [code, text] of [
    [sim, 'const KH = 6000'], [sim, 'const VK = 10'], [sim, '0.6 : o.hsComp'], [sim, '0.9 : o.hsReb'], [sim, '1 + 5 * r * r'], [sim, '0.75 * S'],
    [sim, '2 * 0.05 * Math.sqrt'], [sim, 'const I = ms * a * b'], [sim, 'r.ay >= 0.5'],
    [resp, 'START = 0.3'], [resp, 'dt = 0.0005'],
    [opt, 'const HARD = 1000'], [opt, 'const MOVE = 0.01'], [opt, '100 * o * o'], [opt, 'low: 1, medium: 4, high: 16'], [opt, 'const INSIDE = 0.1'],
    [drv, 'trunk: 0.288, thigh: 0.245, shin: 0.246, upperArm: 0.186, forearm: 0.146, foot: 0.11'], [drv, 'const HELMET_CROWN = 1.75'], [drv, 'helmetWidth: 10.5, helmetHeight: 11.5'], [drv, 'const BMI_REF = 24'],
    [drv, 'Math.min(2, Math.max(0.6, size.weight * 703 / (H * H) / BMI_REF))'], [drv, '0.95 * (L.thigh + L.shin)'], [drv, '0.78 * (L.upperArm + L.forearm)'], [drv, 'headR = 0.045 * H'],
    [drv, 'p95m: { label: \'95th percentile man\', stature: 73.8, weight: 287.2 }'], [drv, 'p50m: { label: \'Median man\', stature: 69.1, weight: 192.6 }'], [drv, 'p5f: { label: \'5th percentile woman\', stature: 59.0, weight: 109.7 }'],
    [drive, '.484-2.87/z'], [drive, 'Math.PI/9'], [drive, '.5*1.225*c.cdA'], [drive, 'Math.min(p,g)<18'], [drive, '[.7,.8,.9,1,1.1,1.2]'], [drive, 'dt=Math.min(dt,.001)'],
  ]) assert.ok(code.includes(text), `the code no longer has "${text}": check the reference's equations`);
});

test('text parts: sources are links, $math$ is math, and agents get it flat', () => {
  assert.deepEqual(textParts('See [the rules](https://x.test/a) for $k_w$ now.'), ['See ', { label: 'the rules', href: 'https://x.test/a' }, ' for ', { tex: 'k_w' }, ' now.']);
  assert.equal(plainText('See [the rules](https://x.test/a) for $k_w$.'), 'See the rules (https://x.test/a) for $k_w$.');
  const flat = referenceText();
  assert.equal(flat.length, REFERENCE.length);
  const gears = flat.find((s) => s.id === 'gears');
  assert.ok(gears.equations.find((e) => e.name === 'Lewis bending').latex.includes('0.484'));
  assert.equal(gears.equations.find((e) => e.name === 'Lewis bending').source, 'engine/drivetrain.js lewis');
  assert.ok(gears.sources[0].includes('KHK spur gear technical information (https://khkgears.net/pdf/spur-tech.pdf)'));
  assert.ok(flat.every((s) => [s.summary, ...s.assumes, ...s.notModeled, ...s.sources].every((t) => !/\]\(/.test(t))), 'no link markup left');
  assert.deepEqual(describeModel().assumptions, flat, 'describe_model hands out the same reference');
});

test('the page\'s topics: How to and Terms first, then every model once, each at its own address', () => {
  const ids = TOPICS.map((t) => t.id);
  assert.deepEqual(ids.slice(0, 2), ['howto', 'terms']);
  assert.equal(new Set(ids).size, ids.length, 'a topic is in one group');
  assert.deepEqual([...ids.slice(2)].sort(), REFERENCE.map((s) => s.id).sort(), 'every model has a place in the sidebar');
  assert.equal(TOPIC_GROUPS.flatMap((g) => g.topics).length, TOPICS.length);
  for (const g of TOPIC_GROUPS) assert.ok(g.title && g.topics.length, g.id);
  for (const t of TOPICS) {
    assert.equal(t.anchor, `ref-${t.id}`);
    assert.ok(t.nav && t.title && TOPIC_GROUPS.some((g) => g.id === t.group), t.id);
    assert.equal(topicOf(`#ref-${t.id}`), t, `#ref-${t.id} opens ${t.id}`);
  }
  // a model keeps its own names
  const drop = TOPICS.find((t) => t.id === 'drop'), ref = REFERENCE.find((s) => s.id === 'drop');
  assert.deepEqual([drop.nav, drop.title], [ref.nav, ref.title]);
  // the page's own address (and its old one), and one that names no topic, open the first
  assert.equal(topicOf('#resources'), TOPICS[0]);
  assert.equal(topicOf('#assumptions'), TOPICS[0]);
  assert.equal(topicOf('#ref-nothing'), TOPICS[0]);
});

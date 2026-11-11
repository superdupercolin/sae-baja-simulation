// Every number the default car shows, held still: each Compare row (the same rows agents read through evaluate_car)
// against test/golden/default-car.json. A change to any model, constant or default that moves a number fails here with
// a table of what moved, so it is never a silent side effect. When the change is meant, rewrite the file:
//
//   npm run golden:update
//
// and commit it with the change: the file's diff in the pull request is the record of every number that moved.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { DEFAULTS, SIM_DEF, VEH_DEF } from '../src/lib/constants.js';
import { defaults as drive, defaultCurve } from '../src/engine/drivetrain.js';
import { evaluateCar } from '../src/lib/evaluate.js';
import { readProfile } from '../src/lib/profiles.js';

const FILE = new URL('./golden/default-car.json', import.meta.url);
// relative: far below any shown precision, above the last-digit noise a different V8 could bring
const TOL = 1e-6;

const base = readProfile({ vehicle: VEH_DEF, designs: DEFAULTS, drive: { settings: drive, curve: defaultCurve } });

function snapshot() {
  const e = evaluateCar(base, SIM_DEF);
  return {
    status: e.status,
    statusBy: e.statusBy,
    metrics: Object.fromEntries(e.metrics.map(({ id, label, unit, value, state }) => [id, { label, unit, value, ...(state ? { state } : {}) }])),
  };
}

const same = (a, b) => (typeof a === 'number' && typeof b === 'number'
  ? Math.abs(a - b) <= TOL * Math.max(1, Math.abs(b))
  : JSON.stringify(a) === JSON.stringify(b));

const show = (v) => (typeof v === 'number' ? String(Number(v.toPrecision(6))) : JSON.stringify(v));
const change = (was, now) => (typeof was === 'number' && typeof now === 'number' && was !== 0
  ? `${now > was ? '+' : ''}${(((now - was) / Math.abs(was)) * 100).toPrecision(3)}%` : '');

test('the default car\'s numbers are the golden ones', () => {
  const now = snapshot();
  if (process.env.UPDATE_GOLDEN) {
    fs.mkdirSync(new URL('.', FILE), { recursive: true });
    fs.writeFileSync(FILE, `${JSON.stringify(now, null, 2)}\n`);
    return;
  }
  const was = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  const lines = [];
  for (const k of ['status', 'statusBy']) if (!same(now[k], was[k])) lines.push(`${k}: ${show(was[k])} -> ${show(now[k])}`);
  for (const [id, w] of Object.entries(was.metrics)) {
    const n = now.metrics[id];
    if (!n) { lines.push(`${id} (${w.label}): removed`); continue; }
    if (!same(n.value, w.value)) lines.push(`${id} (${w.label}${w.unit ? `, ${w.unit}` : ''}): ${show(w.value)} -> ${show(n.value)} ${change(w.value, n.value)}`);
    if (n.state !== w.state) lines.push(`${id} (${w.label}) check: ${w.state} -> ${n.state}`);
  }
  for (const id of Object.keys(now.metrics)) if (!was.metrics[id]) lines.push(`${id} (${now.metrics[id].label}): new`);
  assert.equal(lines.length, 0, `${lines.length} of the default car's numbers moved:\n  ${lines.join('\n  ')}\n`
    + 'If that is the change you meant, run npm run golden:update and commit test/golden/default-car.json with it.');
});

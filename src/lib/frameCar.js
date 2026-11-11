// A saved car's frame judged as the Frame page judges the car on screen, for Compare and agents' studies: the frame on
// the car's own designs (lib/frame placeFrame), its tube weight, the roll cage rules (lib/frameRules), and from the
// frame solver's answer (server/frame analyzeFrame) its torsional stiffness and every tube's least margin to yield over
// the car's own tests (lib/frame testStress on lib/sims frameLoadSampler, every test the Frame page sums). Pure: the
// solver is asked by the caller (the browser through /api/frame/analyze, the server directly).
import { checkFrame, worst } from './checks.js';
import { frameSummary, placeFrame, testStress, unitTable } from './frame.js';
import { frameRules } from './frameRules.js';
import { SCENARIOS } from './scenarios.js';
import { frameLoadSampler } from './sims.js';

// What the frame solver is asked for a car (lib/compare buildCar's car: its designs on its tires, grounded): the body
// of POST /api/frame/analyze.
export const frameRequest = (frame, car) => ({ frame, designs: { front: car.geo.front, rear: car.geo.rear }, vehicle: car.veh });

// A loaded suspension point the frame leaves out ('axle|point'), named
const FREE_LABEL = { 'front|tri': 'Tie rod inner ends', 'rear|tri': 'Toe link inner ends' };
export const freeLabel = (key) => FREE_LABEL[key] || `${key.replace('|', ' ')} (both sides)`;
const testLabel = (test) => SCENARIOS.find((s) => s.value === test)?.label || test;

// The rules' verdict: { failing (rules not met, warnings included), total, state, notMet: [labels] }
export function rulesVerdict(rules) {
  const bad = rules.filter((r) => r.state !== 'good');
  return { failing: bad.length, total: rules.length, state: worst(...rules.map((r) => r.state)), notMet: bad.map((r) => `${r.rule} ${r.label}`) };
}

// Each test's stresses in every tube (test -> testStress result), over the tests the car's sims ran.
export function frameTests(placed, table, car, sim) {
  const out = {};
  for (const [kind, r] of Object.entries(car.sims.scenarios || {})) {
    const sample = frameLoadSampler(kind, car.sims, car.geo, car.models, sim);
    out[kind] = testStress(placed, table, r.t.map((t) => ({ t, loads: sample(t) })));
  }
  return out;
}

// The frame's numbers for one car: { weight (lb, tubes only), tubes, primary, rules, stiffness (lb·ft/°), margin (least
// margin to yield, ×), where (tube and test), free (loaded suspension points off the frame), check (lib/checks
// checkFrame), solved } and, when the solver's answer is missing or refused, error (and offline when it isn't
// running): the layout's numbers (weight, rules) are still given. frame: the profile's frame; car: lib/compare buildCar;
// sim: the test inputs; answer: the solver's answer to frameRequest (or { error, offline }); seat: lib/driver
// seatReference (the rules measure from the seat).
export function frameMetrics(frame, car, sim, answer, seat) {
  const placed = placeFrame(frame, car.geo, car.veh.wb);
  if (placed.error) return { error: placed.error, solved: false, rules: null, check: [null, null] };
  const base = {
    weight: placed.weight, tubes: placed.members.length, primary: placed.members.filter((m) => m.type === 'primary').length,
    rules: rulesVerdict(frameRules(placed, seat)), stiffness: null, margin: null, where: null, free: null, check: [null, null], solved: false,
  };
  if (!answer || answer.error) return { ...base, error: answer?.error || 'The frame hasn\'t been solved.', ...(answer?.offline ? { offline: true } : {}) };
  if (car.sims?.error) return { ...base, error: car.sims.error };
  let summary;
  try { summary = frameSummary(placed, frameTests(placed, unitTable(placed, answer.units), car, sim)); } catch (e) { return { ...base, error: e.message }; }
  const w = summary.worst !== null ? summary.members[summary.worst] : null, tube = w ? placed.members[summary.worst] : null;
  return {
    ...base, solved: true,
    stiffness: answer.twist?.stiffness ?? null,
    margin: w ? w.margin : null,
    where: w ? `${tube.group || 'Tube'} ${tube.id}, ${testLabel(w.test).toLowerCase()}` : null,
    free: summary.free,
    check: checkFrame(w ? w.margin : null),
  };
}

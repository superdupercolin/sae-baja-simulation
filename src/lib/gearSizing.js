// Gear sizing studies for agents: the drivetrain page's Size gears search (engine/drivetrain sizeGears) on a car, each
// candidate then judged on the whole car (lib/evaluate evaluateCar), including the landing shock check that the search
// itself doesn't consider. Pure: no server, no DOM.
// Gear mass and inertia are not added to the car (the model doesn't add them anywhere), so a heavier gearbox's effect
// on the landing and on performance is not included.
import { sizeGears, sizingDefaults } from '../engine/drivetrain.js';
import { driveOf } from './compare.js';
import { applyChanges, evaluateCar } from './evaluate.js';

// The range each target may take: the Size gears form's own (features/drivetrain GearSizing).
export const SIZING_LIMITS = {
  speed: [5, 70], launch: [0, 5000], grade: [0, 100],
  maxDiameter: [40, 800], maxCenter: [30, 500], maxSpan: [50, 1000], maxFace: [5, 100], margin: [1, 5],
};
export const ARCHITECTURES = ['both', '1', '2'];
// The gear settings a candidate sets (lib/driveSettings keeps all of them); the stage-2 ones only matter with two stages.
const STAGE1 = ['stages', 'p1', 'g1', 'module1', 'face1'], STAGE2 = ['p2', 'g2', 'module2', 'face2'];
export const SIZING_METRICS = ['bending', 'landing', 'bending-1', 'bending-2', 'landing-1', 'landing-2', 'gearsize', 'gearspan', 'gearmass', 'scrub', 'axlemass', 'diffcheck', 'reduction', 'top', 't100', 't150', 'steepest'];

// The full target: sizingDefaults, then each given value. Throws naming the bad key.
export function readSizingTarget(t = {}) {
  if (t === null || typeof t !== 'object' || Array.isArray(t)) throw new Error('target must be an object.');
  const out = { ...sizingDefaults };
  for (const [k, v] of Object.entries(t)) {
    if (k === 'architecture') {
      const a = typeof v === 'number' ? String(v) : v;
      if (!ARCHITECTURES.includes(a)) throw new Error(`target.architecture must be one of ${ARCHITECTURES.map((x) => `"${x}"`).join(', ')} (single and double, single reduction, double reduction).`);
      out.architecture = a;
      continue;
    }
    const lim = SIZING_LIMITS[k];
    if (!lim) throw new Error(`unknown target "${k}" (known: ${Object.keys(sizingDefaults).join(', ')}).`);
    if (typeof v !== 'number' || !Number.isFinite(v) || v < lim[0] || v > lim[1]) throw new Error(`target.${k} must be a number from ${lim[0]} to ${lim[1]}.`);
    out[k] = v;
  }
  return out;
}

// Size gears on a profile's drivetrain. request: { target?, minLanding?, metrics? }.
// -> { target, nominal, demand, reason?, candidates: [{ key, changes, status, statusBy, metrics: { id: value }, volume }] },
// smallest gearbox first (sizeGears' order), only those with a landing margin of at least minLanding when given.
export function sizeCarGears(profile, tests, { target, minLanding, metrics = SIZING_METRICS } = {}) {
  const full = readSizingTarget(target);
  if (minLanding !== undefined && (typeof minLanding !== 'number' || !Number.isFinite(minLanding))) throw new Error('minLanding must be a number.');
  if (!Array.isArray(metrics)) throw new Error('metrics must be a list of metric ids.');
  // landing is needed to filter by it, even when not asked for
  const ids = minLanding !== undefined && !metrics.includes('landing') ? [...metrics, 'landing'] : metrics;
  const { c, curve } = driveOf(profile);
  const found = sizeGears(c, curve, full);
  const candidates = [];
  for (const x of found.candidates) {
    const keys = x.design.stages === 2 ? [...STAGE1, ...STAGE2] : STAGE1;
    const changes = keys.filter((k) => x.design[k] !== undefined && x.design[k] !== c[k]).map((k) => ({ path: `drive.settings.${k}`, value: x.design[k] }));
    const e = evaluateCar(applyChanges(profile, changes), tests, { metrics: ids });
    const values = Object.fromEntries(e.metrics.map((m) => [m.id, m.value]));
    if (minLanding !== undefined && !(values.landing >= minLanding)) continue;
    if (!metrics.includes('landing')) delete values.landing;
    candidates.push({ key: x.key, changes, status: e.status, statusBy: e.statusBy, metrics: values, volume: x.volume });
  }
  const reason = !candidates.length ? found.reason || `No candidate has a landing shock margin of at least ${minLanding}×.` : undefined;
  return { target: full, nominal: found.nominal, demand: found.demand, ...(reason ? { reason } : {}), candidates };
}

// Saved designs and design files. Pure helpers; the store keeps the list and writes it to localStorage.
// A saved design: { id, name, ax: 'front' | 'rear', g, at } where g is a design (as in DEFAULTS) without tire sizes:
// tires belong to the vehicle, so loading a design puts it on the car's current tires (lib/geometry fitTires).
import { SHOCKS, TIRE_KEYS, TUNING_LIMITS } from './constants.js';
import { architectureOf, assertDesignAxle, pointKeys } from './suspensionArchitecture.js';

const xyz = (p) => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite);

export function checkFileVersion(o, latest = 2) {
  if (o.version !== undefined && (!Number.isInteger(o.version) || o.version < 1 || o.version > latest)) throw new Error(`Unsupported file version ${String(o.version)}; this build supports versions 1–${latest}.`);
}

export const newId = () => Math.random().toString(36).slice(2, 10);

// A design without the tire sizes it carries for the engines, for saving or a file. Returns a copy.
export function designOnly(g) {
  const d = JSON.parse(JSON.stringify(g));
  d.arch = architectureOf(g);
  TIRE_KEYS.forEach((k) => { delete d[k]; });
  return d;
}

// Reads a design from parsed JSON (a design file, an old "Copy setup JSON" paste or a saved entry) onto a copy
// of `base`, so missing optional fields keep their current values. Tire sizes in older files are ignored (the
// design keeps base's, the car's); the caller grounds it. Throws with a readable message.
export function readDesign(o, base) {
  if (!o || typeof o !== 'object') throw new Error('this is not a design file.');
  const envelope = o.design && typeof o.design === 'object';
  if (envelope || o.app) checkFileVersion(o);
  const src = o.design && typeof o.design === 'object' && o.design.pts ? o.design : o;
  if (!src.pts) throw new Error('it has no hardpoints ("pts").');
  const arch = architectureOf(src), changed = arch !== architectureOf(base);
  if (envelope && arch !== 'aarm' && o.version !== 2) throw new Error('A trailing-arm design file requires version 2.');
  assertDesignAxle(src, fileAxle(o));
  const g = JSON.parse(JSON.stringify(base));
  g.arch = arch;
  g.pts = {}; // replace, never merge hardpoints from different architectures
  for (const k of pointKeys(src)) {
    if (!xyz(src.pts[k])) throw new Error(`point "${k}" needs three numbers.`);
    g.pts[k] = [...src.pts[k]];
  }
  if (arch === 'trailing-links' || changed) {
    if (!xyz(src.wc)) throw new Error('wheel center needs three numbers.');
    if (!src.shock || ![src.shock.ext, src.shock.stroke].every(Number.isFinite) || !(src.shock.ext > src.shock.stroke && src.shock.stroke > 0)) throw new Error('shock needs a positive stroke shorter than its extended length.');
    if (![src.staticCamber, src.staticToe].every(Number.isFinite)) throw new Error('wheel alignment needs finite camber and toe.');
  }
  ['staticCamber', 'staticToe', 'sagTarget', ...Object.keys(TUNING_LIMITS)].forEach((k) => { if (Number.isFinite(src[k])) g[k] = src[k]; });
  if (xyz(src.wc)) g.wc = [...src.wc];
  if (src.shock && Number.isFinite(src.shock.ext) && Number.isFinite(src.shock.stroke)) g.shock = { ext: src.shock.ext, stroke: src.shock.stroke };
  if (src.shockId) g.shockId = src.shockId in SHOCKS ? src.shockId : 'custom';
  if (arch === 'trailing-links') delete g.shockOn;
  else if (src.shockOn === 'upper' || src.shockOn === 'lower') g.shockOn = src.shockOn;
  else if (changed) g.shockOn = 'lower';
  return g;
}

// Shock tuning (progression, damping) that a design saved before it was per axle lacks, taken from `from`. In place.
export function fillTuning(g, from) {
  Object.keys(TUNING_LIMITS).forEach((k) => { if (!Number.isFinite(g[k])) g[k] = from[k]; });
  return g;
}

// Which axle a file says it is for, if any.
export const fileAxle = (o) => (o && (o.axle === 'front' || o.axle === 'rear') ? o.axle : o && (o.design === 'front' || o.design === 'rear') ? o.design : null);

export const designFile = (ax, name, g) => {
  assertDesignAxle(g, ax);
  return JSON.stringify({ app: 'baja-suspension', version: architectureOf(g) === 'aarm' ? 1 : 2, axle: ax, name, design: designOnly(g) }, null, 1);
};

export const safeFileName = (s) => s.trim().replace(/[^\w\- ]+/g, '').replace(/\s+/g, '-').toLowerCase() || 'design';

// Unique name: "Name", then "Name 2", "Name 3"…
export function uniqueName(list, ax, name) {
  const taken = new Set(list.filter((d) => d.ax === ax).map((d) => d.name));
  if (!taken.has(name)) return name;
  let i = 2;
  while (taken.has(`${name} ${i}`)) i++;
  return `${name} ${i}`;
}

// Whether two designs have the same layout and points (wheel center included), within `min` in every axis.
export const sameGeometry = (a, b, min = 0.005) => architectureOf(a) === architectureOf(b) && pointMoves(a, b, min).length === 0;

// Points that differ between two designs: [{ key, d: [dx, dy, dz] }] with d = to − from, in table order
// (wheel center last). Moves under `min` in every axis are left out.
export function pointMoves(from, to, min = 0.005) {
  if (architectureOf(from) !== architectureOf(to)) throw new Error('Hardpoint moves are not comparable across suspension architectures. Compare wheel and vehicle metrics instead.');
  const out = [];
  for (const k of [...pointKeys(from), 'wc']) {
    const a = k === 'wc' ? from.wc : from.pts[k], b = k === 'wc' ? to.wc : to.pts[k];
    const d = b.map((v, i) => v - a[i]);
    if (d.some((v) => Math.abs(v) >= min)) out.push({ key: k, d });
  }
  return out;
}

// Largest hardpoint move between two designs, in inches.
export const maxMove = (a, b) => pointMoves(a, b, 0).reduce((m, p) => Math.max(m, ...p.d.map(Math.abs)), 0);

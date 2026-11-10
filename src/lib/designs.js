// Saved designs and design files. Pure helpers; the store keeps the list and writes it to localStorage.
// A saved design: { id, name, ax: 'front' | 'rear', g, at } where g is a design (as in DEFAULTS) without tire sizes:
// tires belong to the vehicle, so loading a design puts it on the car's current tires (lib/geometry fitTires).
import { SHOCKS, TIRE_KEYS, TUNING_LIMITS } from './constants.js';

const POINT_KEYS = ['lcaF', 'lcaR', 'ucaF', 'ucaR', 'lbj', 'ubj', 'tri', 'tro', 'shkL', 'shkU'];
const xyz = (p) => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite);

export const newId = () => Math.random().toString(36).slice(2, 10);

// A design without the tire sizes it carries for the engines, for saving or a file. Returns a copy.
export function designOnly(g) {
  const d = JSON.parse(JSON.stringify(g));
  TIRE_KEYS.forEach((k) => { delete d[k]; });
  return d;
}

// Reads a design from parsed JSON (a design file, an old "Copy setup JSON" paste or a saved entry) onto a copy
// of `base`, so missing optional fields keep their current values. Tire sizes in older files are ignored (the
// design keeps base's, the car's); the caller grounds it. Throws with a readable message.
export function readDesign(o, base) {
  if (!o || typeof o !== 'object') throw new Error('this is not a design file.');
  const src = o.design && typeof o.design === 'object' && o.design.pts ? o.design : o;
  if (!src.pts) throw new Error('it has no hardpoints ("pts").');
  const g = JSON.parse(JSON.stringify(base));
  for (const k of POINT_KEYS) {
    if (!xyz(src.pts[k])) throw new Error(`point "${k}" needs three numbers.`);
    g.pts[k] = [...src.pts[k]];
  }
  ['staticCamber', 'staticToe', 'sagTarget', ...Object.keys(TUNING_LIMITS)].forEach((k) => { if (Number.isFinite(src[k])) g[k] = src[k]; });
  if (xyz(src.wc)) g.wc = [...src.wc];
  if (src.shock && Number.isFinite(src.shock.ext) && Number.isFinite(src.shock.stroke)) g.shock = { ext: src.shock.ext, stroke: src.shock.stroke };
  if (src.shockId) g.shockId = src.shockId in SHOCKS ? src.shockId : 'custom';
  if (src.shockOn === 'upper' || src.shockOn === 'lower') g.shockOn = src.shockOn;
  return g;
}

// Shock tuning (progression, damping) that a design saved before it was per axle lacks, taken from `from`. In place.
export function fillTuning(g, from) {
  Object.keys(TUNING_LIMITS).forEach((k) => { if (!Number.isFinite(g[k])) g[k] = from[k]; });
  return g;
}

// Which axle a file says it is for, if any.
export const fileAxle = (o) => (o && (o.axle === 'front' || o.axle === 'rear') ? o.axle : o && (o.design === 'front' || o.design === 'rear') ? o.design : null);

export const designFile = (ax, name, g) => JSON.stringify({ app: 'baja-suspension', version: 1, axle: ax, name, design: designOnly(g) }, null, 1);

export const safeFileName = (s) => s.trim().replace(/[^\w\- ]+/g, '').replace(/\s+/g, '-').toLowerCase() || 'design';

// Unique name: "Name", then "Name 2", "Name 3"…
export function uniqueName(list, ax, name) {
  const taken = new Set(list.filter((d) => d.ax === ax).map((d) => d.name));
  if (!taken.has(name)) return name;
  let i = 2;
  while (taken.has(`${name} ${i}`)) i++;
  return `${name} ${i}`;
}

// Points that differ between two designs: [{ key, d: [dx, dy, dz] }] with d = to − from, in table order
// (wheel center last). Moves under `min` in every axis are left out.
export function pointMoves(from, to, min = 0.005) {
  const out = [];
  for (const k of [...POINT_KEYS, 'wc']) {
    const a = k === 'wc' ? from.wc : from.pts[k], b = k === 'wc' ? to.wc : to.pts[k];
    const d = b.map((v, i) => v - a[i]);
    if (d.some((v) => Math.abs(v) >= min)) out.push({ key: k, d });
  }
  return out;
}

// Largest hardpoint move between two designs, in inches.
export const maxMove = (a, b) => pointMoves(a, b, 0).reduce((m, p) => Math.max(m, ...p.d.map(Math.abs)), 0);

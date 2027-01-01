// The drivetrain design as saved: gear, CVT, axle and strength settings (engine/drivetrain `defaults` plus per-stage
// module1/2 and face1/2) and the engine torque curve. Pure helpers for reading them from a save, a profile or a file.
import { defaultCurve, defaults } from '../engine/drivetrain.js';
import { DRIVE_VEHICLE_KEYS } from './vehicle.js';

export const DRIVE_KEYS = { settings: 'baja-drivetrain-v1', curve: 'baja-drivetrain-curve-v1' };
export const AXLE_OPTIONS = { axle: ['solid', 'locking'], axleLocked: [false, true] };
export function validateAxleSettings(settings) {
  for (const [key, values] of Object.entries(AXLE_OPTIONS)) {
    if (settings?.[key] !== undefined && !values.includes(settings[key])) {
      throw new Error(`drive.settings.${key} must be one of ${values.join(', ')}.`);
    }
  }
}
const STAGE_KEYS = ['module1', 'module2', 'face1', 'face2'];

// At least two rows of [rpm, torque (N·m)], both positive, rpm increasing.
export const validCurve = (rows) => Array.isArray(rows) && rows.length >= 2 && rows.every((p, i) =>
  Array.isArray(p) && p.length === 2 && p.every(Number.isFinite) && p[0] > 0 && p[1] > 0 && (!i || p[0] > rows[i - 1][0]));

// Drivetrain settings from a saved object: the defaults, then each saved value of the same type. Vehicle values
// (older saves kept their own copies) and unknown keys are dropped.
export function readDriveSettings(saved) {
  const out = { ...defaults };
  if (!saved || typeof saved !== 'object') return out;
  for (const [k, v] of Object.entries(saved)) {
    if (DRIVE_VEHICLE_KEYS.includes(k)) continue;
    if (Object.hasOwn(AXLE_OPTIONS, k) && !AXLE_OPTIONS[k].includes(v)) continue;
    if (k in defaults ? typeof v === typeof defaults[k] && (typeof v !== 'number' || Number.isFinite(v)) : STAGE_KEYS.includes(k) && Number.isFinite(v)) out[k] = v;
  }
  // A save without a stage's own module or face width (every save from before the defaults had them) keeps its
  // gearbox: that stage takes the save's shared value, not the defaults' per-stage one.
  for (const k of ['module', 'face']) for (const i of [1, 2]) {
    if (!Number.isFinite(saved[`${k}${i}`]) && Number.isFinite(saved[k])) out[`${k}${i}`] = saved[k];
  }
  return out;
}

export const readCurve = (saved) => (validCurve(saved) ? saved.map((p) => [...p]) : defaultCurve.map((p) => [...p]));

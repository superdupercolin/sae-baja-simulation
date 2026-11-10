// The drivetrain design as saved: gear, CVT and strength settings (engine/drivetrain `defaults` plus per-stage
// module1/2 and face1/2) and the engine torque curve. Pure helpers for reading them from a save, a profile or a file.
import { defaultCurve, defaults } from '../engine/drivetrain.js';
import { DRIVE_VEHICLE_KEYS } from './vehicle.js';

export const DRIVE_KEYS = { settings: 'baja-drivetrain-v1', curve: 'baja-drivetrain-curve-v1' };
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
    if (k in defaults ? typeof v === typeof defaults[k] && (typeof v !== 'number' || Number.isFinite(v)) : STAGE_KEYS.includes(k) && Number.isFinite(v)) out[k] = v;
  }
  return out;
}

export const readCurve = (saved) => (validCurve(saved) ? saved.map((p) => [...p]) : defaultCurve.map((p) => [...p]));

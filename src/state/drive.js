// The saved drivetrain design (settings and engine curve), shared by the drivetrain page, its Settings tabs and
// profiles. Gear search and preview are page state in DriveWorkspace; the simulations' test inputs are state/driveSims.
import { create } from 'zustand';
import { loadJSON, saveJSON } from '../lib/format.js';
import { AXLE_OPTIONS, DRIVE_KEYS, readCurve, readDriveSettings, validCurve } from '../lib/driveSettings.js';

export const useDriveStore = create((set, get) => ({
  settings: readDriveSettings(loadJSON(DRIVE_KEYS.settings, null)),
  curve: readCurve(loadJSON(DRIVE_KEYS.curve, null)),
  // One setting.
  setDrive: (name, value) => {
    if (Object.hasOwn(AXLE_OPTIONS, name) && !AXLE_OPTIONS[name].includes(value)) return;
    const settings = { ...get().settings, [name]: value };
    set({ settings }); saveJSON(DRIVE_KEYS.settings, settings);
  },
  // A whole design (an applied gear candidate, or a profile's). Returns false for an invalid curve.
  replaceDrive: ({ settings, curve }) => {
    if (curve !== undefined && !validCurve(curve)) return false;
    const next = { settings: readDriveSettings(settings ?? get().settings), curve: curve ?? get().curve };
    set(next); saveJSON(DRIVE_KEYS.settings, next.settings); saveJSON(DRIVE_KEYS.curve, next.curve);
    return true;
  },
}));

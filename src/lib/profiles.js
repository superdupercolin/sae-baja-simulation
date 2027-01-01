// Profiles: the whole car in one saved setup, for every page. Pure helpers; the profiles store keeps the list.
// A profile: { vehicle, designs: { front, rear }, drive: { settings, curve }, frame, seat? }
//   vehicle: as the store's `veh` (VEH_DEF), tires included.
//   designs: each axle's design without tire sizes (lib/designs designOnly); loading puts them on the vehicle's tires.
//   drive: the drivetrain design (lib/driveSettings), without vehicle values.
//   frame: the chassis frame (lib/frame); a profile saved before it had one gets the default frame.
//   seat: { seatX, seatZ, recline }, only for a car whose cockpit isn't where the default seat is; without one the
//     driver sits where this browser's settings say.
// Not in a profile: the sims' test inputs and the optimizer's settings (test conditions and tool settings, not the
// car), and the saved-design library.
// A saved profile: { id, name, at, version, profile }, kept by the server (server/db.js, /api/profiles).
import { AXES, DEFAULTS } from './constants.js';
import { checkFileVersion, designOnly, readDesign } from './designs.js';
import { readSeat } from './driver.js';
import { architectureOf, assertDesignAxle } from './suspensionArchitecture.js';
import { readCurve, readDriveSettings, validCurve, validateAxleSettings } from './driveSettings.js';
import { readFrame } from './frame.js';
import { readVehicle } from './vehicle.js';

const APP = 'baja-design-tools';

// The profile of the current state, read back the way a saved one is, so the two compare field for field.
export const profileOf = ({ veh, geo, drive, frame, seat }) => readProfile({
  vehicle: veh,
  designs: Object.fromEntries(AXES.map((ax) => [ax, designOnly(geo[ax])])),
  drive: { settings: drive.settings, curve: drive.curve },
  frame, seat,
});

// JSON with object keys sorted, so key order never makes two equal profiles differ.
const canon = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((key) => [key, x[key]])) : x));
export const sameProfile = (a, b) => canon(a) === canon(b);

// A profile from parsed JSON (a profile file or a saved entry). Missing vehicle and drivetrain values take
// their defaults; a design must have its hardpoints. Throws with a readable message. A file or a request with a value
// the axle settings don't allow is refused; lenient (a saved entry, already checked when it was saved) reads it as the default.
export function readProfile(o, { lenient = false } = {}) {
  if (!o || typeof o !== 'object') throw new Error('this is not a profile file.');
  if (o.profile || o.app) checkFileVersion(o);
  const src = o.profile && typeof o.profile === 'object' ? o.profile : o;
  if (!src.designs || typeof src.designs !== 'object') {
    throw new Error(o.app === 'baja-suspension' ? 'this is a single-axle design file. Open it from the Designs menu in Geometry.' : 'it has no designs.');
  }
  if (!src.vehicle || typeof src.vehicle !== 'object') throw new Error('it has no vehicle.');
  const designs = {};
  for (const ax of AXES) {
    try {
      designs[ax] = designOnly(readDesign(src.designs[ax], DEFAULTS[ax]));
      assertDesignAxle(designs[ax], ax);
    } catch (e) { throw new Error(`the ${ax} design: ${e.message}`, { cause: e }); }
  }
  if (o.profile && AXES.some((ax) => architectureOf(designs[ax]) !== 'aarm') && o.version !== 2) throw new Error('A trailing-arm profile file requires version 2.');
  const drive = src.drive && typeof src.drive === 'object' ? src.drive : {};
  if (!lenient) validateAxleSettings(drive.settings);
  if (drive.curve !== undefined && !validCurve(drive.curve)) throw new Error('the engine curve needs at least two rows of increasing RPM and positive torque.');
  let frame;
  try { frame = readFrame(src.frame); } catch (e) { throw new Error(`the frame: ${e.message}`, { cause: e }); }
  const seat = readSeat(src.seat);
  return { vehicle: readVehicle(src.vehicle), designs, drive: { settings: readDriveSettings(drive.settings), curve: readCurve(drive.curve) }, frame, ...(seat && { seat }) };
}

export const profileFile = (name, profile) => JSON.stringify({ app: APP, kind: 'profile', version: AXES.some((ax) => architectureOf(profile.designs[ax]) !== 'aarm') ? 2 : 1, name, profile }, null, 1);

// One saved profile from the server, read the way the browser reads any profile; null if it doesn't read.
export function readProfileEntry(p) {
  if (!p || typeof p.id !== 'string' || typeof p.name !== 'string') return null;
  try {
    return { id: p.id, name: p.name, at: p.at || 0, version: p.version || 1, note: typeof p.note === 'string' ? p.note : '', author: p.author === 'agent' ? 'agent' : '', profile: readProfile(p.profile, { lenient: true }) };
  } catch { return null; }
}
// Saved profiles from the server: entries that read as profiles, others dropped.
export const readProfileList = (v) => (Array.isArray(v) ? v.map(readProfileEntry).filter(Boolean) : []);

// Unique name, ignoring case (as the server's database does): "Name", then "Name 2", "Name 3"…
export function uniqueProfileName(list, name) {
  const taken = new Set(list.map((p) => p.name.toLowerCase()));
  if (!taken.has(name.toLowerCase())) return name;
  let i = 2;
  while (taken.has(`${name} ${i}`.toLowerCase())) i++;
  return `${name} ${i}`;
}

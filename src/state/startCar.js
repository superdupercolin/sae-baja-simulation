// The car a browser opens with, and goes back to with Default design and Default frame: the built-in car (lib/constants
// DEFAULTS, lib/frame FRAME_DEF), or in the public demo (lib/demo), which has no Profiles menu to load another from,
// the starting car with its engine inside the frame. Its wheelbase, arms, frame and seat only fit each other, so a demo
// visitor has all of it or none: one who had already changed the built-in car there keeps that car.
import { DEFAULTS, STORE_KEYS } from '../lib/constants.js';
import { DEMO } from '../lib/demo.js';
import { loadJSON, saveJSON } from '../lib/format.js';
import { FRAME_DEF, FRAME_KEY } from '../lib/frame.js';
import { sameProfile } from '../lib/profiles.js';
import { templateById } from '../lib/templates.js';
import { readVehicle } from '../lib/vehicle.js';

const KEY = 'baja-demo-car', DRIVER_KEY = 'baja-driver-view-v2';

// vehicle: null leaves the vehicle to lib/vehicle readVehicle (the older saves, then its defaults). seat: only a car
// that carries its own (lib/profiles).
const BUILT_IN = { vehicle: null, designs: DEFAULTS, frame: FRAME_DEF, seat: undefined };

function demoCar() {
  const { vehicle, designs, frame, seat } = templateById('wishbone-engine-inside').profile;
  const start = { vehicle, designs, frame, seat };
  if (loadJSON(KEY, false)) return start;
  // the vehicle is saved on every first visit, changed or not
  const veh = loadJSON(STORE_KEYS.veh, null);
  if (loadJSON(STORE_KEYS.geo, null) || loadJSON(FRAME_KEY, null) || (veh && !sameProfile(readVehicle(veh), readVehicle(null)))) return BUILT_IN;
  saveJSON(KEY, true);
  saveJSON(STORE_KEYS.veh, vehicle);
  const driver = loadJSON(DRIVER_KEY, null);
  if (driver) saveJSON(DRIVER_KEY, { ...driver, ...seat });
  return start;
}

export const START = DEMO ? demoCar() : BUILT_IN;

// The car a browser opens with, and goes back to with Default design and Default frame: the built-in car (lib/constants
// DEFAULTS, lib/frame FRAME_DEF), or in the public demo (lib/demo), which has no Profiles menu to load another from,
// the starting car with its engine inside the frame. Its wheelbase, arms, frame and seat only fit each other, so a demo
// visitor has all of it or none: one who had already changed the built-in car there, or its seat, keeps that car.
import { DEFAULTS, STORE_KEYS } from '../lib/constants.js';
import { DEMO } from '../lib/demo.js';
import { DRIVER_DEFAULTS, readDriver, seatOnly } from '../lib/driver.js';
import { loadJSON, saveJSON } from '../lib/format.js';
import { FRAME_DEF, FRAME_KEY } from '../lib/frame.js';
import { sameProfile } from '../lib/profiles.js';
import { templateById } from '../lib/templates.js';
import { readVehicle } from '../lib/vehicle.js';

const KEY = 'baja-demo-car', DRIVER_KEY = 'baja-driver-view-v2', OLD_DRIVER_KEY = 'baja-driver-view-v1';

// vehicle: null leaves the vehicle to lib/vehicle readVehicle (the older saves, then its defaults). seat: only a car
// that carries its own (lib/profiles).
const BUILT_IN = { vehicle: null, designs: DEFAULTS, frame: FRAME_DEF, seat: undefined };

function demoCar() {
  const { vehicle, designs, frame, seat } = templateById('wishbone-engine-inside').profile;
  const start = { vehicle, designs, frame, seat };
  if (loadJSON(KEY, false)) return start;
  // the vehicle is saved on every first visit, changed or not, and the seat with any driver setting: each counts as
  // untouched while it is the built-in car's, or this one's from a move that stopped partway
  const veh = loadJSON(STORE_KEYS.veh, null), driver = loadJSON(DRIVER_KEY, null), sat = driver ?? loadJSON(OLD_DRIVER_KEY, null);
  const isEither = (saved, ...cars) => !saved || cars.some((c) => sameProfile(saved, c));
  if (loadJSON(STORE_KEYS.geo, null) || loadJSON(FRAME_KEY, null)
    || !isEither(veh && readVehicle(veh), readVehicle(null), readVehicle(vehicle))
    || !isEither(sat && seatOnly(readDriver(sat)), seatOnly(DRIVER_DEFAULTS), seatOnly(readDriver(seat)))) return BUILT_IN;
  // the saves that would hold the old car back: all of them move, or none. The mark is last, once they have
  const moves = [[STORE_KEYS.veh, veh, vehicle], [DRIVER_KEY, driver, { ...driver, ...seat }]].filter(([, was]) => was);
  for (const [key, , now] of moves) saveJSON(key, now);
  if (moves.some(([key, , now]) => !sameProfile(loadJSON(key, null), now))) {
    for (const [key, was] of moves) saveJSON(key, was);
    return BUILT_IN;
  }
  saveJSON(KEY, true);
  return start;
}

export const START = DEMO ? demoCar() : BUILT_IN;

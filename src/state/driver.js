import { create } from 'zustand';
import { loadJSON, saveJSON } from '../lib/format.js';
import { DRIVER_DEFAULTS, readDriver, readSeat, seatOnly } from '../lib/driver.js';
import { START } from './startCar.js';

// View preferences only: changing the drawing must not rerun or change the physics. A v2 save from before the driver
// had a size (size, stature, weight) reads with the default size.
// v2 (the driver shown by default): v1 saved show: false whether or not anyone chose it, so from a v1 save only the
// seat and recline carry over.
const KEY = 'baja-driver-view-v2', OLD_KEY = 'baja-driver-view-v1', CAR_KEY = 'baja-driver-car-seat';
export function readDriverView(load = loadJSON) {
  const saved = load(KEY, null);
  if (saved) return readDriver(saved);
  const { show: _show, ...seat } = load(OLD_KEY, null) || {};
  return readDriver({ ...seat, ...START.seat });
}
// While a car that carries its own seat is on screen (lib/profiles `seat`): { seat: as it was loaded, own: where this
// browser's seat was, put back when a car without one is loaded }. Null for any other car.
export function readCarSeat(load = loadJSON) {
  const first = START.seat ? { seat: START.seat, own: seatOnly(DRIVER_DEFAULTS) } : null;
  const saved = load(CAR_KEY, first), seat = readSeat(saved?.seat), own = readSeat(saved?.own);
  return seat && own ? { seat, own } : null;
}
// The seat to save with the car on screen, if it carries one.
export const carSeat = ({ car, settings }) => (car ? seatOnly(settings) : undefined);
// The settings for judging a car that isn't on screen: its own seat, or this browser's.
export const settingsFor = ({ car, settings }, seat) => ({ ...settings, ...car?.own, ...seat });

export const useDriver = create((set, get) => ({
  settings: readDriverView(),
  car: readCarSeat(),
  // A car was put in place: sit in its seat, or back in this browser's own.
  takeSeat: (seat) => {
    const { settings, car } = get(), own = car?.own ?? seatOnly(settings);
    if (!seat && !car) return;
    const next = { settings: readDriver({ ...settings, ...(seat ?? own) }), car: seat ? { seat, own } : null };
    set(next); saveJSON(KEY, next.settings); saveJSON(CAR_KEY, next.car);
  },
  update: (changes) => {
    const settings = readDriver({ ...get().settings, ...changes });
    set({ settings }); saveJSON(KEY, settings);
  },
  // the seat only, to the car's if it carries one: whether the driver is shown, their size and the helmet stay
  reset: () => {
    const settings = { ...get().settings, ...seatOnly(DRIVER_DEFAULTS), ...get().car?.seat };
    set({ settings }); saveJSON(KEY, settings);
  },
}));

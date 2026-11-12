import { create } from 'zustand';
import { loadJSON, saveJSON } from '../lib/format.js';
import { DRIVER_DEFAULTS, readDriver } from '../lib/driver.js';

// View preferences only: changing the drawing must not rerun or change the physics. A v2 save from before the driver
// had a size (size, stature, weight) reads with the default size.
// v2 (the driver shown by default): v1 saved show: false whether or not anyone chose it, so from a v1 save only the
// seat and recline carry over.
const KEY = 'baja-driver-view-v2', OLD_KEY = 'baja-driver-view-v1';
export function readDriverView(load = loadJSON) {
  const saved = load(KEY, null);
  if (saved) return readDriver(saved);
  const { show: _show, ...seat } = load(OLD_KEY, null) || {};
  return readDriver(seat);
}
export const useDriver = create((set, get) => ({
  settings: readDriverView(),
  update: (changes) => {
    const settings = readDriver({ ...get().settings, ...changes });
    set({ settings }); saveJSON(KEY, settings);
  },
  // the seat only: whether the driver is shown, their size and the helmet stay
  reset: () => {
    const { show, size, stature, weight, helmetWidth, helmetHeight } = get().settings;
    const settings = { ...DRIVER_DEFAULTS, show, size, stature, weight, helmetWidth, helmetHeight };
    set({ settings }); saveJSON(KEY, settings);
  },
}));

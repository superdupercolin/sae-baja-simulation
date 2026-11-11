import { create } from 'zustand';
import { loadJSON, saveJSON } from '../lib/format.js';
import { DRIVER_DEFAULTS, readDriver } from '../lib/driver.js';

// View preferences only: changing the drawing must not rerun or change the physics.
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
  reset: () => {
    const settings = { ...DRIVER_DEFAULTS, show: get().settings.show };
    set({ settings }); saveJSON(KEY, settings);
  },
}));

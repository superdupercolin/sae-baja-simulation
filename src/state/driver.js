import { create } from 'zustand';
import { loadJSON, saveJSON } from '../lib/format.js';
import { DRIVER_DEFAULTS, readDriver } from '../lib/driver.js';

// View preferences only: changing the drawing must not rerun or change the physics.
const KEY = 'baja-driver-view-v1';
export const useDriver = create((set, get) => ({
  settings: readDriver(loadJSON(KEY, null)),
  update: (changes) => {
    const settings = readDriver({ ...get().settings, ...changes });
    set({ settings }); saveJSON(KEY, settings);
  },
  reset: () => {
    const settings = { ...DRIVER_DEFAULTS, show: get().settings.show };
    set({ settings }); saveJSON(KEY, settings);
  },
}));

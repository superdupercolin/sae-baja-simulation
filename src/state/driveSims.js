// Persisted test conditions. Scenario selection and playback live in the vehicle store.
import { create } from 'zustand';
import { loadJSON, saveJSON } from '../lib/format.js';
import { DRIVE_SIM_DEF, DRIVE_SIMS_KEY, readDriveSimInputs } from '../lib/driveSims.js';
export const useDriveSims = create((set, get) => ({
  inputs: readDriveSimInputs(loadJSON(DRIVE_SIMS_KEY, null)),
  setInput: (k, v) => {
    const inputs = readDriveSimInputs({ ...get().inputs, [k]: v });
    set({ inputs }); saveJSON(DRIVE_SIMS_KEY, inputs);
  },
  resetInputs: () => { set({ inputs: { ...DRIVE_SIM_DEF } }); saveJSON(DRIVE_SIMS_KEY, DRIVE_SIM_DEF); },
}));

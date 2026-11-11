// The profile drawn on the pages' charts beside the car on screen, to see a design change against it. One for the
// whole app (saved on this device), picked in the Profiles menu. Its car is built once per profile version and test
// inputs, by the same code that builds a Compare column (lib/compare buildCar), and every chart reads that.
// On the suspension page it is the compared design of each axle unless the Geometry Compare menu or an optimizer
// result picks another (hooks/useBaseline), and dotted lines on the simulation charts.
// While an agent shows a car (state/preview), that car takes the saved one's place until the user hides it or picks a
// car here.
import { useMemo } from 'react';
import { create } from 'zustand';
import { buildCar } from '../lib/compare.js';
import { loadJSON, saveJSON } from '../lib/format.js';
import { useProfiles } from './profiles.js';
import { useDriveSims } from './driveSims.js';
import { useStore } from './store.js';
import { previewEntry, usePreview } from './preview.js';

const KEY = 'baja-overlay-v1';

export const useOverlay = create((set) => ({
  id: (() => { const v = loadJSON(KEY, null); return typeof v === 'string' ? v : null; })(), // a saved profile's id
  // a saved car (or none) in place of the agent's preview too
  show: (id) => { set({ id: id || null }); saveJSON(KEY, id || null); usePreview.getState().setHidden(true); },
}));

// The car compared: the agent's preview while it has a car and isn't hidden, else the saved profile picked, or null
// (none picked, deleted, or the list not fetched yet).
export function useOverlayEntry() {
  const id = useOverlay((s) => s.id);
  const preview = usePreview((s) => (s.hidden ? null : previewEntry(s.preview)));
  const saved = useProfiles((s) => (id ? s.list.find((p) => p.id === id) || null : null));
  return preview || saved;
}

// The last car built, shared by every component that shows it, so it is built once per profile version and inputs.
let built = { key: null, car: null };
function overlayCar(entry, sim, inputs) {
  const key = `${entry.id}:${entry.version}:${entry.at}:${JSON.stringify([sim, inputs])}`;
  if (built.key !== key) {
    let car;
    try { car = buildCar(entry.profile, sim, inputs); } catch (e) { car = { error: e.message }; }
    built = { key, car: { id: entry.id, name: entry.name, ...car } };
  }
  return built.car;
}

// The shown profile's car: { id, name, veh, geo, models, sims } (sims may be { error }), or null. A design that
// doesn't assemble gives { id, name, error }.
export function useOverlayCar() {
  const entry = useOverlayEntry();
  const sim = useStore((s) => s.sim);
  const inputs = useDriveSims(s => s.inputs);
  return useMemo(() => (entry ? overlayCar(entry, sim, inputs) : null), [entry, sim, inputs]);
}

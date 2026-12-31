// The design each axle is drawn against as a dashed ghost. A previewed optimizer result comes first; then the
// Compare menu's choice: a saved design, the built-in default or the layout before the last optimizer run; then the
// profile shown on the charts (state/overlay), on its own tires.
// Returns { g, M, label, candidate, profile, wb, veh, arch } or null (arch: the design's layout, lib/suspensionArchitecture:
// a compared profile's rear may be a trailing arm, which the 2D drawing and hardpoint table leave out); `candidate` is true for an optimizer result, `profile` for the
// shown profile (wb, veh: its wheelbase and vehicle; otherwise the car's). A compared design is drawn on the car's current tires (saved designs have none of their own).
import { useMemo } from 'react';
import { buildModel, fitTires, groundDesign } from '../lib/geometry.js';
import { architectureOf } from '../lib/suspensionArchitecture.js';
import { useOverlayCar } from '../state/overlay.js';
import { START } from '../state/startCar.js';
import { useStore } from '../state/store.js';

export function baselineSource(s, ax) {
  const cand = s.candidate && s.candidate[ax];
  if (cand) return { g: cand.g, M: cand.M, label: 'Optimizer result', candidate: true };
  const c = s.compare[ax];
  const o = s.overlay;
  if (!c) return o && !o.error ? { g: o.geo[ax], M: o.models[ax], label: o.name, profile: true, wb: o.veh.wb, veh: o.veh } : null;
  if (c === 'default') return { g: START.designs[ax], label: 'Default design' };
  if (c === 'optimizer') return s.optBase[ax] ? { g: s.optBase[ax], label: 'Before optimizer' } : null;
  const d = s.library.find((x) => x.id === c && x.ax === ax);
  return d ? { g: d.g, label: d.name } : null;
}

const build = (src, tires) => {
  if (!src) return null;
  if (src.M) return { g: src.g, M: src.M, label: src.label, candidate: !!src.candidate, profile: !!src.profile, wb: src.wb, veh: src.veh, arch: architectureOf(src.g) };
  try {
    const g = fitTires(JSON.parse(JSON.stringify(src.g)), tires);
    groundDesign(g);
    return { g, M: buildModel(g, 0), label: src.label, candidate: false, profile: false, arch: architectureOf(g) };
  } catch { return null; }
};

export function useBaseline(ax) {
  const compare = useStore((s) => s.compare[ax]);
  const library = useStore((s) => s.library);
  const optBase = useStore((s) => s.optBase[ax]);
  const candidate = useStore((s) => s.opt[ax].candidate);
  const tires = useStore((s) => s.veh.tires[ax]);
  const overlay = useOverlayCar();
  return useMemo(
    () => build(baselineSource({ compare: { [ax]: compare }, library, optBase: { [ax]: optBase }, candidate: { [ax]: candidate }, overlay }, ax), tires),
    [ax, compare, library, optBase, candidate, tires, overlay],
  );
}

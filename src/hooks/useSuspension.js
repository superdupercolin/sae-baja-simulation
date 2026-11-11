// Selectors for state derived from the store on every render (cheap: a few linkage solves).
import { useMemo } from 'react';
import { AXES } from '../lib/constants.js';
import { OPT, optContext, useStore } from '../state/store.js';
import { currentState, rideState, rollAxis } from '../lib/geometry.js';
import { playbackFrame } from '../lib/sims.js';

export function usePlaybackFrame() {
  const enabled = useStore(s => s.simulationView);
  const pb = useStore((s) => s.pb);
  const sims = useStore((s) => s.sims);
  const geo = useStore((s) => s.geo);
  const models = useStore((s) => s.models);
  const veh = useStore((s) => s.veh);
  const sim = useStore((s) => s.sim);
  return useMemo(() => enabled && pb.on ? playbackFrame(pb.kind, pb.t, sims, geo, models, veh, sim) : null,
    [enabled, pb.on, pb.kind, pb.t, sims, geo, models, veh, sim]);
}

// Left/right corner states of both axles at the current slider positions.
export function useCurrents() {
  const models = useStore((s) => s.models);
  const f = useStore((s) => s.f);
  const rack = useStore((s) => s.rack);
  const mode = useStore((s) => s.mode);
  const frame = usePlaybackFrame();
  return useMemo(() => frame ? frame.cur : ({
    front: currentState(models.front, f.front, rack, mode),
    rear: currentState(models.rear, f.rear, 0, mode),
  }), [frame, models, f, rack, mode]);
}

export function useRollAxis(cur) {
  const veh = useStore((s) => s.veh);
  return useMemo(() => rollAxis(cur.front, cur.rear, veh), [cur, veh]);
}

// The roll axis of the design as drawn: both axles at ride height, wheels straight.
export function useRideRollAxis() {
  const models = useStore((s) => s.models);
  const veh = useStore((s) => s.veh);
  return useMemo(() => rollAxis(rideState(models.front), rideState(models.rear), veh), [models, veh]);
}

// The optimizer's metrics (engine/optcore: every target's value) of one axle's design at ride height, wheels straight.
export function useOptMetrics(ax) {
  const g = useStore((s) => s.geo[ax]);
  const veh = useStore((s) => s.veh);
  const sim = useStore((s) => s.sim);
  return useMemo(() => OPT.metrics(g, optContext(ax, veh, sim)), [g, ax, veh, sim]);
}

// Roll center heights at ride height for both axles, wheels straight: the car-level roll axis comes from these
export function useRideRollCenters() {
  const geo = useStore((s) => s.geo);
  const veh = useStore((s) => s.veh);
  const sim = useStore((s) => s.sim);
  return useMemo(() => Object.fromEntries(AXES.map((a) => {
    const m = OPT.metrics(geo[a], optContext(a, veh, sim));
    return [a, m ? m.rch : NaN];
  })), [geo, veh, sim]);
}

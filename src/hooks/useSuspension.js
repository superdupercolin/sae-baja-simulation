// Selectors for state derived from the store on every render (cheap: a few linkage solves).
import { useMemo } from 'react';
import { useStore } from '../state/store.js';
import { currentState, rollAxis } from '../lib/geometry.js';

// Left/right corner states of both axles at the current slider positions.
export function useCurrents() {
  const models = useStore((s) => s.models);
  const f = useStore((s) => s.f);
  const rack = useStore((s) => s.rack);
  const mode = useStore((s) => s.mode);
  return useMemo(() => ({
    front: currentState(models.front, f.front, rack, mode),
    rear: currentState(models.rear, f.rear, 0, mode),
  }), [models, f, rack, mode]);
}

export function useRollAxis(cur) {
  const veh = useStore((s) => s.veh);
  return useMemo(() => rollAxis(cur.front, cur.rear, veh), [cur, veh]);
}

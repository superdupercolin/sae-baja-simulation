import { useMemo } from 'react';
import { activeVars, canChange, useStore } from '../../../state/store.js';

// What a run uses: the free variables, and the targets in use that those variables can change, split into hard
// limits and soft targets.
export function usePlan(ax) {
  const opt = useStore((s) => s.opt[ax]);
  return useMemo(() => {
    const active = activeVars(opt);
    const live = opt.targets.filter((t) => t.on && canChange(t, active));
    return { opt, active, limits: live.filter((t) => t.hard).length, targets: live.filter((t) => !t.hard).length };
  }, [opt]);
}

// The design each axle is being compared with (Compare menu): a saved design, the built-in default or the layout
// before the last optimizer run. Returns { g, M, label } or null.
import { useMemo } from 'react';
import { DEFAULTS } from '../lib/constants.js';
import { buildModel, groundDesign } from '../lib/geometry.js';
import { useStore } from '../state/store.js';

export function baselineSource(s, ax) {
  const c = s.compare[ax];
  if (!c) return null;
  if (c === 'default') return { g: DEFAULTS[ax], label: 'Default design' };
  if (c === 'optimizer') return s.optBase[ax] ? { g: s.optBase[ax], label: 'Before optimizer' } : null;
  const d = s.library.find((x) => x.id === c && x.ax === ax);
  return d ? { g: d.g, label: d.name } : null;
}

const build = (src) => {
  if (!src) return null;
  try {
    const g = JSON.parse(JSON.stringify(src.g));
    groundDesign(g);
    return { g, M: buildModel(g, 0), label: src.label };
  } catch { return null; }
};

export function useBaseline(ax) {
  const compare = useStore((s) => s.compare[ax]);
  const library = useStore((s) => s.library);
  const optBase = useStore((s) => s.optBase[ax]);
  return useMemo(() => build(baselineSource({ compare: { [ax]: compare }, library, optBase: { [ax]: optBase } }, ax)), [ax, compare, library, optBase]);
}

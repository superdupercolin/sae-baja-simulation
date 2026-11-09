// Canvas and SVG colors come from the CSS custom properties, so drawings follow light and dark mode.
import { useMemo, useSyncExternalStore } from 'react';

const NAMES = ['bg', 'surface', 'ink', 'ink-2', 'muted', 'line', 'axis', 'frame', 'front', 'rear', 'shock', 'shaft', 'tire', 'good', 'warn', 'crit', 'ten', 'com', 'field'];

let version = 0;
const listeners = new Set();
function bump() { version++; listeners.forEach((l) => l()); }
if (typeof window !== 'undefined') {
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', bump);
  new MutationObserver(bump).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class'] });
}
const subscribe = (l) => { listeners.add(l); return () => listeners.delete(l); };

function readPalette() {
  const cs = getComputedStyle(document.documentElement);
  const o = {};
  NAMES.forEach((n) => { o[n] = cs.getPropertyValue('--' + n).trim(); });
  return o;
}

// Palette object; `axle` is the given axle's data color.
export function usePalette(ax = 'front') {
  const v = useSyncExternalStore(subscribe, () => version);
  return useMemo(() => { const C = readPalette(); C.axle = C[ax]; return C; }, [v, ax]); // eslint-disable-line react-hooks/exhaustive-deps
}

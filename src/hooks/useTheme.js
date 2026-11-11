// Canvas and SVG colors come from the CSS custom properties, so drawings follow light and dark mode.
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';

const NAMES = ['bg', 'surface', 'ink', 'ink-2', 'muted', 'line', 'axis', 'frame', 'front', 'rear', 'shock', 'shaft', 'tire', 'good', 'warn', 'crit', 'ten', 'com', 'field', 'gold'];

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
  return useMemo(() => { const C = readPalette(); C.axle = C[ax]; return C; }, [v, ax]); // eslint-disable-line react-hooks/exhaustive-deps -- v changes when the theme does: read the CSS again
}

// Light / dark / follow the system. Saved in localStorage; index.html applies it before first paint.
const THEME_KEY = 'baja-theme';
export function useThemePreference() {
  const [pref, setPref] = useState(() => { try { return localStorage.getItem(THEME_KEY) || 'system'; } catch { return 'system'; } });
  useEffect(() => {
    const root = document.documentElement;
    if (pref === 'system') delete root.dataset.theme; else root.dataset.theme = pref;
    try { localStorage.setItem(THEME_KEY, pref); } catch { /* blocked */ }
  }, [pref]);
  return [pref, setPref];
}

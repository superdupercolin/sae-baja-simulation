// Canvas and SVG colors and type come from the CSS custom properties (styles/tokens.css), so drawings follow light and
// dark mode and the type scale.
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';

const NAMES = ['bg', 'surface', 'ink', 'ink-2', 'muted', 'line', 'axis', 'frame', 'front', 'rear', 'shock', 'shaft', 'tire', 'good', 'warn', 'crit', 'ten', 'com', 'field', 'accent',
  'car-paint', 'car-steel', 'car-alloy', 'car-rim', 'car-joint', 'car-rubber', 'car-seat', 'car-suit', 'car-belt', 'car-shell', 'car-mask', 'car-visor'];

let version = 0;
const listeners = new Set();
function bump() { version++; listeners.forEach((l) => l()); }
if (typeof window !== 'undefined') {
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', bump);
  new MutationObserver(bump).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class'] });
}
const subscribe = (l) => { listeners.add(l); return () => listeners.delete(l); };

// the type sizes drawings use, in px (C.fs.small), and the body family (C.family): lib/draw/canvas font()
const SIZES = ['caption', 'small'];

function readPalette() {
  const cs = getComputedStyle(document.documentElement);
  const o = {};
  NAMES.forEach((n) => { o[n] = cs.getPropertyValue('--' + n).trim(); });
  o.family = cs.getPropertyValue('--body').trim();
  o.fs = Object.fromEntries(SIZES.map((n) => [n, parseFloat(cs.getPropertyValue('--fs-' + n))]));
  return o;
}

// Palette object; `axle` is the given axle's data color, `fs` and `family` the type (readPalette).
export function usePalette(ax = 'front') {
  const v = useSyncExternalStore(subscribe, () => version);
  return useMemo(() => { const C = readPalette(); C.axle = C[ax]; return C; }, [v, ax]); // eslint-disable-line react-hooks/exhaustive-deps -- v changes when the theme does: read the CSS again
}

// Light / dark / follow the system; dark until the user picks (the app is designed dark first). Saved in localStorage;
// index.html applies it before first paint.
const THEME_KEY = 'baja-theme';
export function useThemePreference() {
  const [pref, setPref] = useState(() => { try { return localStorage.getItem(THEME_KEY) || 'dark'; } catch { return 'dark'; } });
  useEffect(() => {
    const root = document.documentElement;
    if (pref === 'system') delete root.dataset.theme; else root.dataset.theme = pref;
    try { localStorage.setItem(THEME_KEY, pref); } catch { /* blocked */ }
  }, [pref]);
  return [pref, setPref];
}

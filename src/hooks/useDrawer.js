// A drawer's life on screen (features/vehicle VehicleSetup, features/compare CompareDrawer): it stays shown while it
// slides out (settings-drawer.css .is-closing), then hides; while open, Escape closes it (once no menu is open over it), and focus moves to its close
// button and back to where it was afterwards. Returns { shown, closing, closeRef }.
import { useEffect, useEffectEvent, useRef, useState } from 'react';

const CLOSE_MS = 180; // the slide-out (settings-drawer.css vehicle-leave)

export function useDrawer(open, close) {
  const closeRef = useRef(null), onClose = useEffectEvent(() => close());
  const [shown, setShown] = useState(open);
  if (open && !shown) setShown(true); // opening shows it at once; closing hides it after the slide-out
  useEffect(() => {
    if (open) return undefined;
    const t = setTimeout(() => setShown(false), CLOSE_MS);
    return () => clearTimeout(t);
  }, [open]);
  useEffect(() => {
    if (!open) return undefined;
    const previous = document.activeElement;
    closeRef.current?.focus();
    const escape = (e) => { if (e.key === 'Escape' && !document.querySelector(':popover-open')) { e.preventDefault(); onClose(); } };
    window.addEventListener('keydown', escape);
    return () => { window.removeEventListener('keydown', escape); if (previous?.isConnected) previous.focus(); };
  }, [open]);
  return { shown, closing: shown && !open, closeRef };
}

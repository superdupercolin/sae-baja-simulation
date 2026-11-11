// A drawer's life on screen (features/vehicle VehicleSetup, features/compare CompareDrawer): it stays shown while it
// slides out (vehicleSetup.css .is-closing), then hides; while open, Escape closes it (once no menu is open over it), and focus moves to its close
// button and back to where it was afterwards. Returns { shown, closing, closeRef }.
import { useEffect, useRef, useState } from 'react';

const CLOSE_MS = 180; // the slide-out (vehicleSetup.css vehicle-leave)

export function useDrawer(open, close) {
  const closeRef = useRef(null), onClose = useRef(close);
  onClose.current = close;
  const [shown, setShown] = useState(open);
  useEffect(() => {
    if (open) { setShown(true); return undefined; }
    const t = setTimeout(() => setShown(false), CLOSE_MS);
    return () => clearTimeout(t);
  }, [open]);
  useEffect(() => {
    if (!open) return undefined;
    const previous = document.activeElement;
    closeRef.current?.focus();
    const escape = (e) => { if (e.key === 'Escape' && !document.querySelector(':popover-open')) { e.preventDefault(); onClose.current(); } };
    window.addEventListener('keydown', escape);
    return () => { window.removeEventListener('keydown', escape); if (previous?.isConnected) previous.focus(); };
  }, [open]);
  return { shown, closing: shown && !open, closeRef };
}

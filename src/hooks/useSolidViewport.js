import { useEffect, useState } from 'react';
import { useElementSize } from './useElementWidth.js';

export const ORBIT_KEYS = 'Arrow keys orbit, Shift and arrows pan, plus and minus zoom, Home resets zoom.';

// The original canvas remains the accessible, interactive surface throughout loading,
// WebGL unavailability, context loss and recovery. Never replace its orbit listeners.
// on: false puts the loading off (a drawing not yet near the screen). never: this browser can't draw it at all.
// lost: it was drawn and has stopped (a lost context, which may come back, or a failed draw).
const HAS_WEBGL = typeof WebGL2RenderingContext !== 'undefined';
export function useSolidViewport(ref, on = true) {
  const [view, setView] = useState(null), [failed, setFailed] = useState(false), [lost, setLost] = useState(false);
  const size = useElementSize(ref);
  useEffect(() => {
    const canvas = ref.current;
    if (!HAS_WEBGL || !on) return undefined; // no download for a browser that can't draw it
    let disposed = false, viewport;
    import('../lib/car3d/viewport.js').then(({ createViewport }) => {
      if (disposed) return;
      viewport = createViewport(canvas, now => { setView(now); setLost(!now); });
      setView(viewport);
      setFailed(!viewport);
    }).catch(() => { if (!disposed) setFailed(true); /* The wireframe is already drawn if the chunk or WebGL can't load. */ });
    return () => { disposed = true; viewport?.dispose(); };
  }, [ref, on]);
  return { view, size, never: !HAS_WEBGL || failed, lost };
}

import { useEffect, useState } from 'react';
import { useElementSize } from './useElementWidth.js';

export const ORBIT_KEYS = 'Arrow keys orbit, Shift and arrows pan, plus and minus zoom, Home resets zoom.';

// The original canvas remains the accessible, interactive surface throughout loading,
// WebGL unavailability, context loss and recovery. Never replace its orbit listeners.
export function useSolidViewport(ref) {
  const [view, setView] = useState(null);
  const size = useElementSize(ref);
  useEffect(() => {
    const canvas = ref.current;
    if (typeof WebGL2RenderingContext === 'undefined') return undefined; // no download for a browser that can't draw it
    let disposed = false, viewport;
    import('../lib/car3d/viewport.js').then(({ createViewport }) => {
      if (disposed) return;
      viewport = createViewport(canvas, setView);
      setView(viewport);
    }).catch(() => { /* The wireframe is already drawn if the chunk or WebGL can't load. */ });
    return () => { disposed = true; viewport?.dispose(); };
  }, [ref]);
  return { view, size };
}

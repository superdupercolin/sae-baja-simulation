import { useEffect, useLayoutEffect, useRef } from 'react';
import { D2R } from '../lib/constants.js';
import { useElementWidth } from './useElementWidth.js';

// Calls draw(canvas) after layout whenever deps or the canvas width change. Returns the canvas ref.
export function useCanvas(draw, deps) {
  const ref = useRef(null);
  const width = useElementWidth(ref);
  useLayoutEffect(() => {
    if (ref.current && width > 0) draw(ref.current);
  }, [width, ...deps]); // eslint-disable-line react-hooks/exhaustive-deps
  return ref;
}

// Pointer-drag orbit for a canvas. onOrbit({ yaw, pitch }) fires while dragging; onTap(event) for a click without drag.
export function useOrbit(ref, cam, onOrbit, { minPitch = -10, onTap, onHover } = {}) {
  const st = useRef({ drag: null, cam, onOrbit, onTap, onHover });
  st.current.cam = cam; st.current.onOrbit = onOrbit; st.current.onTap = onTap; st.current.onHover = onHover;
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return undefined;
    const s = st.current;
    const down = (e) => { s.drag = { x: e.clientX, y: e.clientY, yaw: s.cam.yaw, pitch: s.cam.pitch, moved: false }; cv.setPointerCapture(e.pointerId); };
    const move = (e) => {
      if (!s.drag) { s.onHover?.(e); return; }
      const dx = e.clientX - s.drag.x, dy = e.clientY - s.drag.y;
      if (Math.hypot(dx, dy) > 4) s.drag.moved = true;
      if (s.drag.moved) s.onOrbit({ yaw: s.drag.yaw + dx * 0.008, pitch: Math.max(minPitch * D2R, Math.min(89 * D2R, s.drag.pitch + dy * 0.006)) });
    };
    const up = (e) => { if (s.drag && !s.drag.moved) s.onTap?.(e); s.drag = null; };
    const cancel = () => { s.drag = null; };
    const leave = (e) => { if (!s.drag) s.onHover?.(null, e); };
    cv.addEventListener('pointerdown', down);
    cv.addEventListener('pointermove', move);
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', cancel);
    cv.addEventListener('pointerleave', leave);
    return () => {
      cv.removeEventListener('pointerdown', down);
      cv.removeEventListener('pointermove', move);
      cv.removeEventListener('pointerup', up);
      cv.removeEventListener('pointercancel', cancel);
      cv.removeEventListener('pointerleave', leave);
    };
  }, [ref, minPitch]);
}

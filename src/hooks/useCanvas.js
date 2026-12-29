import { useEffect, useLayoutEffect, useRef } from 'react';
import { D2R } from '../lib/constants.js';
import { useElementSize } from './useElementWidth.js';

// Calls draw(canvas) after layout whenever deps or the canvas size change. Returns the canvas ref.
export function useCanvas(draw, deps) {
  const ref = useRef(null);
  const { width, height } = useElementSize(ref);
  useLayoutEffect(() => {
    if (ref.current && width > 0) draw(ref.current);
  }, [width, height, ...deps]); // eslint-disable-line react-hooks/exhaustive-deps -- the caller lists what draw reads
  return ref;
}

export const ZOOM_MIN = 0.5;
export const ZOOM_MAX = 6;
export const ZOOM_RESET = { z: 1, px: 0, py: 0 };

// Zoom view { z, px, py } by factor f about canvas point (mx, my), keeping that point fixed on screen.
// Screen position under the view: x' = w/2 + (x − w/2)·z + px (same for y).
export function zoomAbout(view, f, mx, my, w, h) {
  const z = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, view.z * f)), k = z / view.z;
  return { z, px: (mx - w / 2) - (mx - w / 2 - view.px) * k, py: (my - h / 2) - (my - h / 2 - view.py) * k };
}

// Pointer controls for a 3D canvas.
//   drag: orbit, onOrbit({ yaw, pitch }); click without drag: onTap(event); hover: onHover(event | null).
// With onZoom (view = { z, px, py }):
//   scroll wheel or pinch: zoom at the pointer; shift-drag or two-finger drag: pan; double-click: reset.
export function useOrbit(ref, cam, onOrbit, { minPitch = -10, onTap, onHover, view, onZoom } = {}) {
  const st = useRef({});
  useLayoutEffect(() => { Object.assign(st.current, { cam, onOrbit, onTap, onHover, view, onZoom }); });
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return undefined;
    const s = st.current;
    const pointers = new Map();
    let drag = null, pinch = null;
    const local = (e) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const size = () => [cv.clientWidth, cv.clientHeight];

    const startPinch = () => {
      const [a, b] = [...pointers.values()];
      pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], view: s.view };
      drag = null;
    };
    const down = (e) => {
      cv.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, local(e));
      if (pointers.size === 2 && s.onZoom) { startPinch(); return; }
      if (pointers.size > 1) return;
      drag = { x: e.clientX, y: e.clientY, yaw: s.cam.yaw, pitch: s.cam.pitch, view: s.view, pan: !!(e.shiftKey && s.onZoom), moved: false };
    };
    const move = (e) => {
      if (pointers.has(e.pointerId)) pointers.set(e.pointerId, local(e));
      if (pinch && pointers.size === 2) {
        const [a, b] = [...pointers.values()], [w, h] = size();
        const d = Math.hypot(a[0] - b[0], a[1] - b[1]), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        const z = zoomAbout(pinch.view, d / pinch.d, pinch.m[0], pinch.m[1], w, h);
        s.onZoom({ ...z, px: z.px + m[0] - pinch.m[0], py: z.py + m[1] - pinch.m[1] });
        return;
      }
      if (!drag) { if (!pointers.size) s.onHover?.(e); return; }
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.hypot(dx, dy) > 4) drag.moved = true;
      if (!drag.moved) return;
      if (drag.pan) s.onZoom({ ...drag.view, px: drag.view.px + dx, py: drag.view.py + dy });
      else s.onOrbit({ yaw: drag.yaw + dx * 0.008, pitch: Math.max(minPitch * D2R, Math.min(89 * D2R, drag.pitch + dy * 0.006)) });
    };
    const up = (e) => {
      pointers.delete(e.pointerId);
      if (pinch) { if (pointers.size < 2) pinch = null; drag = null; return; }
      if (drag && !drag.moved) s.onTap?.(e);
      drag = null;
    };
    const cancel = (e) => { pointers.delete(e.pointerId); drag = null; pinch = null; };
    const leave = (e) => { if (!drag && !pointers.size) s.onHover?.(null, e); };
    const wheel = (e) => {
      if (!s.onZoom) return;
      e.preventDefault();
      const [mx, my] = local(e), [w, h] = size();
      s.onZoom(zoomAbout(s.view, Math.exp(-Math.max(-50, Math.min(50, e.deltaY)) * 0.01), mx, my, w, h));
    };
    const dbl = () => { if (s.onZoom) s.onZoom(ZOOM_RESET); };

    // Focusable car and frame canvases use the same camera state as drag and pinch.
    const key = e => {
      if (!s.onZoom || e.altKey || e.ctrlKey || e.metaKey) return;
      const dx = Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft');
      const dy = Number(e.key === 'ArrowDown') - Number(e.key === 'ArrowUp');
      if (dx || dy) {
        if (e.shiftKey) s.onZoom({ ...s.view, px: s.view.px + dx * 16, py: s.view.py + dy * 16 });
        else s.onOrbit({ yaw: s.cam.yaw + dx * 5 * D2R, pitch: Math.max(minPitch * D2R, Math.min(89 * D2R, s.cam.pitch + dy * 5 * D2R)) });
      } else if (['+', '=', '-'].includes(e.key)) {
        const [w, h] = size();
        s.onZoom(zoomAbout(s.view, e.key === '-' ? 0.8 : 1.25, w / 2, h / 2, w, h));
      } else if (e.key === 'Home') s.onZoom(ZOOM_RESET);
      else return;
      e.preventDefault();
    };

    cv.addEventListener('keydown', key);
    cv.addEventListener('pointerdown', down);
    cv.addEventListener('pointermove', move);
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', cancel);
    cv.addEventListener('pointerleave', leave);
    cv.addEventListener('wheel', wheel, { passive: false });
    cv.addEventListener('dblclick', dbl);
    return () => {
      cv.removeEventListener('keydown', key);
      cv.removeEventListener('pointerdown', down);
      cv.removeEventListener('pointermove', move);
      cv.removeEventListener('pointerup', up);
      cv.removeEventListener('pointercancel', cancel);
      cv.removeEventListener('pointerleave', leave);
      cv.removeEventListener('wheel', wheel);
      cv.removeEventListener('dblclick', dbl);
    };
  }, [ref, minPitch]);
}

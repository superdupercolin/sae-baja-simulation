// Shared canvas helpers: sizing for device pixel ratio, colors and primitives.

// A canvas font from the type tokens the palette carries (hooks/useTheme): size 'small' (labels) or 'caption'.
export const font = (C, size = 'small', weight = 400) => `${weight} ${C.fs[size]}px ${C.family}`;

// Sizes the canvas to its CSS width and a height of width × ratio (taller on narrow screens). A canvas the stylesheet
// positions absolutely (the viewer's, components/viewer) takes the box's height instead, so the viewer sets it.
export function fitCanvas(cv, ratio, mobileRatio, maxRatio = Infinity) {
  const w = cv.clientWidth || cv.parentElement.clientWidth;
  const r = w < 520 ? Math.max(ratio, mobileRatio || ratio) : ratio;
  const absolute = getComputedStyle(cv).position === 'absolute';
  // A height left by the phone layout must not override the box after a breakpoint change.
  if (absolute && cv.style.height) cv.style.height = '';
  const fill = absolute && cv.clientHeight > 0;
  const h = fill ? cv.clientHeight : Math.max(180, Math.min(460, Math.round(w * r)));
  const dpr = Math.min(maxRatio, window.devicePixelRatio || 1);
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    cv.style.height = fill ? '' : h + 'px';
  }
  const ctx = cv.getContext('2d');
  // the context keeps its state between frames; start every frame from the same defaults
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.globalAlpha = 1; ctx.setLineDash([]); ctx.lineCap = 'butt'; ctx.lineJoin = 'miter';
  ctx.textAlign = 'start'; ctx.textBaseline = 'alphabetic';
  return { ctx, w, h };
}

export function alpha(hex, a) {
  if (!hex || hex[0] !== '#') return hex;
  let h = hex.slice(1);
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

// Line and dot primitives bound to one context and palette.
export function pen(ctx, C) {
  const line = (a, b, col, wd, dash) => {
    ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
    ctx.strokeStyle = col; ctx.lineWidth = wd; ctx.setLineDash(dash || []); ctx.lineCap = 'round'; ctx.stroke(); ctx.setLineDash([]);
  };
  const dot = (a, r, col) => {
    ctx.beginPath(); ctx.arc(a[0], a[1], r + 2, 0, 7); ctx.fillStyle = C.surface; ctx.fill();
    ctx.beginPath(); ctx.arc(a[0], a[1], r, 0, 7); ctx.fillStyle = col; ctx.fill();
  };
  return { line, dot };
}

// CG marker: a circle with two filled quadrants.
export function cgSymbol(ctx, p, r, C) {
  ctx.beginPath(); ctx.arc(p[0], p[1], r + 2, 0, 7); ctx.fillStyle = C.surface; ctx.fill();
  ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, 7); ctx.fillStyle = C.surface; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = C.ink; ctx.stroke();
  ctx.fillStyle = C.ink;
  [[0, Math.PI / 2], [Math.PI, Math.PI * 1.5]].forEach(([a, b]) => { ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.arc(p[0], p[1], r, a, b); ctx.closePath(); ctx.fill(); });
}

// Hatched ground line from a to b in screen space.
export function ground(ctx, C, a, b, step) {
  const { line } = pen(ctx, C);
  line(a, b, C['ink-2'], 1.5);
  ctx.save(); ctx.strokeStyle = C.axis; ctx.lineWidth = 1;
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / (len || 1);
  for (let k = 0; k < len; k += step) { const x = a[0] + ux * k, y = a[1]; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 5, y + 6); ctx.stroke(); }
  ctx.restore();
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

// A flat drawing's transform { sc, ox, oy } (world to screen) under a zoom view, in a w x h canvas.
export const zoomed = ({ sc, ox, oy }, { z, px, py }, w, h) => ({ sc: sc * z, ox: w / 2 + (ox - w / 2) * z + px, oy: h / 2 + (oy - h / 2) * z + py });

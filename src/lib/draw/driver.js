import { font, alpha, cgSymbol } from './canvas.js';

// The side-view silhouette (2D drawings: lib/driver seatedDriver's `shapes`, a profile per round segment). Drawn as
// one see-through layer: in it each group (the seat, the body and helmet, the arms) is outlined, then filled solid over
// its own outlines, so a group reads as one silhouette with no inner lines and the arms stand out over the body.
const GROUPS = [['seat'], ['body', 'helmet'], ['arm']];
export function drawDriver(ctx, driver, project, C) {
  const cv = ctx.canvas, layer = document.createElement('canvas');
  layer.width = cv.width; layer.height = cv.height;
  const o = layer.getContext('2d');
  o.setTransform(ctx.getTransform()); o.lineJoin = 'round';
  const path = (shape) => { o.beginPath(); shape.points.map(project).forEach((p, i) => i ? o.lineTo(...p) : o.moveTo(...p)); o.closePath(); };
  for (const parts of GROUPS) {
    const shapes = driver.shapes.filter((s) => parts.includes(s.part));
    o.strokeStyle = C.ink; o.lineWidth = 2;
    for (const shape of shapes) { path(shape); o.stroke(); }
    o.fillStyle = parts[0] === 'seat' ? C.frame : C['ink-2'];
    for (const shape of shapes) { path(shape); o.fill(); }
  }
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 0.42; ctx.drawImage(layer, 0, 0); ctx.restore();
}

// ---- The driver in 3D (orbit views: scene3d, frame3d) ----
// The views are orthographic, so each of seatedDriver's segments (a tapered capsule) is exactly two circles on screen
// joined by their outer tangents: drawn as one tube, shaded across its width by a gradient toward a light fixed to the
// camera and outlined, as the frame's tubes are drawn as lines. A segment longer than PIECE in is cut into pieces so
// the painter's sort orders it against the tubes beside it; only a segment's own ends get an outlined cap, so the cuts
// don't show. The helmet gets a round highlight. The seat's two boxes are flat quads, shaded by their normals.
const PIECE = 6;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const addv = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a) => mul(a, 1 / (Math.hypot(...a) || 1));
const lerp = (a, b, t) => addv(a, mul(sub(b, a), t));

const LIGHT = unit([-0.45, 0.7, 0.55]);   // camera space: x right, y up, z toward the viewer
const hex = (h) => { const n = parseInt(h.length === 4 ? h.slice(1).split('').map((c) => c + c).join('') : h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const mixRGB = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const shades = new Map();
// A base color shaded by the light: level 0 (facing away) to 1 (facing it), in 24 steps.
function shade(base, level) {
  const step = Math.round(Math.max(0, Math.min(1, level)) * 24), key = `${base}|${step}`;
  let out = shades.get(key);
  if (!out) {
    const c = hex(base), t = step / 24;
    const rgb = t < 0.5 ? mixRGB(c, [0, 0, 0], 0.55 * (0.5 - t) * 2) : mixRGB(c, [255, 255, 255], 0.22 * (t - 0.5) * 2);
    out = `rgb(${rgb.join(',')})`;
    shades.set(key, out);
  }
  return out;
}
// quieter than the suspension's lines; the helmet a step stronger than the body so it reads against the cage's top
const BASE = { seat: 'frame', helmet: 'ink-2', body: 'muted', arm: 'muted' };

// One piece of a tube on screen as a path: circles (a, ra) and (b, rb) in pixels, joined by their outer tangents.
// Returns the tangents' angles, or null when it is seen end-on (one circle).
function tubePath(ctx, a, ra, b, rb) {
  const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy);
  ctx.beginPath();
  if (d <= Math.abs(ra - rb) + 1e-6) {   // seen end-on: the bigger circle hides the rest
    const [c, r] = ra >= rb ? [a, ra] : [b, rb];
    ctx.arc(c[0], c[1], r, 0, Math.PI * 2);
    return null;
  }
  const th = Math.atan2(dy, dx), al = Math.acos((ra - rb) / d);   // tangent points at th ± al on both circles
  ctx.arc(a[0], a[1], ra, th + al, th - al + Math.PI * 2);
  ctx.arc(b[0], b[1], rb, th - al, th + al);
  ctx.closePath();
  return { th, al };
}
function drawTube(ctx, p) {
  // capA / capB: outline that end's cap (the segment's own end), or leave it open (a cut between pieces)
  const { a, b, ra, rb, light, base, outline, capA, capB, helmet } = p;
  const t = tubePath(ctx, a, ra, b, rb);
  if (helmet) {
    const c = ra >= rb ? a : b, r = Math.max(ra, rb), hx = c[0] + light[0] * r * 0.4, hy = c[1] + light[1] * r * 0.4;
    const g = ctx.createRadialGradient(hx, hy, r * 0.1, hx, hy, r * 1.6);
    g.addColorStop(0, shade(base, 0.95)); g.addColorStop(0.55, shade(base, 0.55)); g.addColorStop(1, shade(base, 0.12));
    ctx.fillStyle = g;
  } else {
    // across the tube: from its side away from the light to the side toward it
    const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1;
    let nx = -dy / d, ny = dx / d;
    if (nx * light[0] + ny * light[1] < 0) { nx = -nx; ny = -ny; }
    const r = (ra + rb) / 2, mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
    const g = ctx.createLinearGradient(mx - nx * r, my - ny * r, mx + nx * r, my + ny * r);
    g.addColorStop(0, shade(base, 0.12)); g.addColorStop(0.62, shade(base, 0.72)); g.addColorStop(0.85, shade(base, 0.9)); g.addColorStop(1, shade(base, 0.6));
    ctx.fillStyle = g;
  }
  ctx.fill();
  ctx.strokeStyle = outline; ctx.lineWidth = 1;
  if (!t) { ctx.stroke(); return; }
  const { th, al } = t;
  ctx.beginPath();
  if (capA) ctx.arc(a[0], a[1], ra, th + al, th - al + Math.PI * 2);
  else ctx.moveTo(a[0] + ra * Math.cos(th - al), a[1] + ra * Math.sin(th - al));
  ctx.lineTo(b[0] + rb * Math.cos(th - al), b[1] + rb * Math.sin(th - al));
  if (capB) ctx.arc(b[0], b[1], rb, th - al, th + al);
  else ctx.moveTo(b[0] + rb * Math.cos(th + al), b[1] + rb * Math.sin(th + al));
  ctx.lineTo(a[0] + ra * Math.cos(th + al), a[1] + ra * Math.sin(th + al));
  ctx.stroke();
}

// The trunk (pelvis, spine and a flank each side) drawn as one: the outline round all its segments' end circles on
// screen (their convex hull, which is each capsule's own outline and the gaps between them filled), shaded across the
// spine, so it reads as one torso, not side-by-side tubes. Sorted as one, at its middle's depth.
const TORSO = new Set(['pelvis', 'spine', 'flank']);
function torsoPrim(segments, project, sc, light, base, outline) {
  const pts = [], ends = [];
  for (const g of segments) for (const [c, r] of [[g.a, g.ra], [g.b, g.rb]]) {
    const q = project(c), R = r * sc;
    ends.push(q);
    for (let i = 0; i < 32; i++) { const t = i / 32 * Math.PI * 2; pts.push([q[0] + R * Math.cos(t), q[1] + R * Math.sin(t)]); }
  }
  const spine = segments.find((g) => g.name === 'spine') || segments[0];
  return { hull: hull(pts), a: project(spine.a), b: project(spine.b), light, base, outline, d: ends.reduce((s, q) => s + q[2], 0) / ends.length };
}
function hull(points) {   // Andrew's monotone chain, counterclockwise
  const p = [...points].sort((u, v) => u[0] - v[0] || u[1] - v[1]);
  const turn = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list) => {
    const out = [];
    for (const q of list) { while (out.length >= 2 && turn(out[out.length - 2], out[out.length - 1], q) <= 0) out.pop(); out.push(q); }
    out.pop();
    return out;
  };
  return [...half(p), ...half([...p].reverse())];
}
function drawTorso(ctx, { hull: pts, a, b, light, base, outline }) {
  ctx.beginPath();
  pts.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])));
  ctx.closePath();
  // across the spine, from the side away from the light to the side toward it, over the torso's width
  const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1;
  let nx = -dy / d, ny = dx / d;
  if (nx * light[0] + ny * light[1] < 0) { nx = -nx; ny = -ny; }
  const across = pts.map((q) => (q[0] - a[0]) * nx + (q[1] - a[1]) * ny), lo = Math.min(...across), hi = Math.max(...across);
  const g = ctx.createLinearGradient(a[0] + nx * lo, a[1] + ny * lo, a[0] + nx * hi, a[1] + ny * hi);
  g.addColorStop(0, shade(base, 0.12)); g.addColorStop(0.62, shade(base, 0.72)); g.addColorStop(0.85, shade(base, 0.9)); g.addColorStop(1, shade(base, 0.6));
  ctx.fillStyle = g; ctx.fill();
  ctx.strokeStyle = outline; ctx.lineWidth = 1; ctx.lineJoin = 'round'; ctx.stroke();
}

// The driver as painter's primitives: the seat's faces { t: 'p', pts (screen), fill, stroke, wd, d } and the body's
// tube pieces { t: 'f', draw(ctx), d } (d: depth, larger nearer). project: a car point -> [screen x, screen y, depth]
// (screen y down); sc: pixels per inch at the view's scale.
export function driverPrims(driver, project, sc, C) {
  const out = [], cam = (p) => [p[0], -p[1], p[2] * sc];
  const light = [LIGHT[0], -LIGHT[1]];   // on screen (y down)
  for (const q of driver.seat || []) {
    const pts = q.points.map(project);
    let n = [0, 0, 0];
    for (let i = 0; i < pts.length; i++) {
      const p = cam(pts[i]), r = cam(pts[(i + 1) % pts.length]);
      n = addv(n, [(p[1] - r[1]) * (p[2] + r[2]), (p[2] - r[2]) * (p[0] + r[0]), (p[0] - r[0]) * (p[1] + r[1])]);
    }
    if (!Math.hypot(...n)) continue;
    n = unit(n); if (n[2] < 0) n = mul(n, -1);
    const fill = shade(C[BASE.seat], 0.5 + 0.5 * dot(n, LIGHT));
    out.push({ t: 'p', pts, fill, stroke: fill, wd: 0.75, d: pts.reduce((s, p) => s + p[2], 0) / pts.length });
  }
  // a hidden canvas has no size, so its scale comes out zero or negative: nothing to draw the tubes at
  if (!(sc > 0)) return out;
  const outline = alpha(C.ink, 0.55);
  const torso = (driver.segments || []).filter((g) => TORSO.has(g.name));
  if (torso.length) {
    const prim = torsoPrim(torso, project, sc, light, C[BASE.body], outline);
    out.push({ t: 'f', draw: (ctx) => drawTorso(ctx, prim), d: prim.d });
  }
  for (const g of driver.segments || []) {
    if (TORSO.has(g.name)) continue;
    const base = C[BASE[g.part]] || C['ink-2'], helmet = g.part === 'helmet';
    const n = helmet ? 1 : Math.max(1, Math.ceil(Math.hypot(...sub(g.b, g.a)) / PIECE));
    for (let k = 0; k < n; k++) {
      const u0 = k / n, u1 = (k + 1) / n, A = project(lerp(g.a, g.b, u0)), B = project(lerp(g.a, g.b, u1));
      const ra = (g.ra + (g.rb - g.ra) * u0) * sc, rb = (g.ra + (g.rb - g.ra) * u1) * sc;
      const prim = { a: A, b: B, ra, rb, light, base, outline, capA: k === 0, capB: k === n - 1, helmet };
      out.push({ t: 'f', draw: (ctx) => drawTube(ctx, prim), d: (A[2] + B[2]) / 2 });
    }
  }
  return out;
}

// Leaders separate the nearby CGs. Text stays in the viewport even on a phone or when zoomed.
export function drawCGLabel(ctx, p, label, driver, C, w, h) {
  ctx.save();
  ctx.font = font(C); ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  const width = ctx.measureText(label).width;
  const x = Math.max(6, Math.min(w - width - 6, p[0] + (driver ? 28 : -width - 28)));
  const y = Math.max(12, Math.min(h - 12, p[1] + (driver ? -28 : 28)));
  const color = driver ? C.accent : C.ink;
  ctx.strokeStyle = color; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(driver ? x : x + width, y); ctx.stroke();
  if (driver) {
    ctx.beginPath(); ctx.moveTo(p[0], p[1] - 6); ctx.lineTo(p[0] + 6, p[1]);
    ctx.lineTo(p[0], p[1] + 6); ctx.lineTo(p[0] - 6, p[1]); ctx.closePath();
    ctx.fillStyle = C.surface; ctx.fill(); ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.stroke();
  } else cgSymbol(ctx, p, 6, C);
  ctx.fillStyle = alpha(C.surface, .9); ctx.fillRect(x - 3, y - 9, width + 6, 18);
  ctx.fillStyle = C.ink; ctx.fillText(label, x, y);
  ctx.restore();
}

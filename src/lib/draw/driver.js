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
// Each of seatedDriver's segments (tapered capsules: a cone between two spheres, a sphere when the ends meet) is cut
// into faces: AROUND around, CAP rings on each end cap, and lengthwise pieces of at most PIECE in so the painter's sort
// orders a long limb correctly against the tubes beside it. The seat's quads are two-sided; the body's faces are culled
// when they face away. Each face is flat-shaded by its normal against a light fixed to the camera (above, left, in
// front), so the body reads as round from any orbit.
const AROUND = 12, CAP = 3, PIECE = 6;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const addv = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => mul(a, 1 / (Math.hypot(...a) || 1));

// One capsule's vertices and faces (index quads; a pole's ring is one point repeated). `inside` is a point inside the
// capsule beside each face (on its axis), which says which way the face's normal points out.
function capsule(g, verts, faces) {
  const L = Math.hypot(...sub(g.b, g.a)), helmet = g.part === 'helmet';
  const around = helmet ? 16 : AROUND, cap = helmet ? 4 : CAP;
  const u = L > 1e-6 ? unit(sub(g.b, g.a)) : [0, 0, 1];
  const e1 = unit(Math.abs(u[2]) < 0.9 ? cross(u, [0, 0, 1]) : cross(u, [1, 0, 0])), e2 = cross(u, e1);
  // the tangent cone meets both spheres at latitude phi (toward b positive)
  const phi = L > 1e-6 ? Math.asin(Math.max(-0.95, Math.min(0.95, (g.ra - g.rb) / L))) : 0;
  const ring = (c, r, lat) => {
    const start = verts.length, cl = Math.cos(lat), sl = Math.sin(lat);
    for (let i = 0; i < around; i++) {
      const t = i / around * Math.PI * 2;
      verts.push(addv(c, mul(addv(addv(mul(e1, cl * Math.cos(t)), mul(e2, cl * Math.sin(t))), mul(u, sl)), r)));
    }
    return { start, at: c };
  };
  const rings = [];
  for (let i = 0; i <= cap; i++) rings.push(ring(g.a, g.ra, -Math.PI / 2 + (phi + Math.PI / 2) * i / cap));
  const pieces = Math.max(1, Math.ceil(L / PIECE));
  // the cone between the two tangent rings, in pieces (interpolated rings)
  const ra0 = rings[rings.length - 1].start;
  const bTangent = L > 1e-6 ? ring(g.b, g.rb, phi) : null;
  if (bTangent) {
    for (let k = 1; k < pieces; k++) {
      const s = k / pieces, start = verts.length;
      for (let i = 0; i < around; i++) verts.push(addv(mul(verts[ra0 + i], 1 - s), mul(verts[bTangent.start + i], s)));
      rings.push({ start, at: addv(mul(g.a, 1 - s), mul(g.b, s)) });
    }
    rings.push(bTangent);
    for (let i = 1; i <= cap; i++) rings.push(ring(g.b, g.rb, phi + (Math.PI / 2 - phi) * i / cap));
  }
  else for (let i = cap + 1; i <= 2 * cap; i++) rings.push(ring(g.a, g.ra, -Math.PI / 2 + Math.PI * i / (2 * cap)));
  for (let k = 0; k + 1 < rings.length; k++) {
    const A = rings[k], B = rings[k + 1], inside = mul(addv(A.at, B.at), 0.5);
    for (let i = 0; i < around; i++) {
      const j = (i + 1) % around;
      faces.push({ idx: [A.start + i, A.start + j, B.start + j, B.start + i], inside, part: g.part });
    }
  }
}

const meshes = new WeakMap();
// The driver's mesh, built once per seatedDriver result: { verts, faces: [{ idx, inside?, part, twoSided? }] }.
export function driverMesh(driver) {
  let mesh = meshes.get(driver);
  if (mesh) return mesh;
  const verts = [], faces = [];
  for (const q of driver.seat || []) {
    const start = verts.length;
    q.points.forEach((p) => verts.push(p));
    faces.push({ idx: q.points.map((_, i) => start + i), part: 'seat', twoSided: true });
  }
  for (const g of driver.segments || []) capsule(g, verts, faces);
  mesh = { verts, faces };
  meshes.set(driver, mesh);
  return mesh;
}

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

// The driver's faces as painter's primitives { t: 'p', pts (screen), fill, stroke, wd, d (depth, larger nearer) }.
// project: a car point -> [screen x, screen y, depth] (screen y down); sc: pixels per inch at the view's scale, so the
// screen points give camera-space directions for culling and shading.
export function driverPrims(driver, project, sc, C) {
  const { verts, faces } = driverMesh(driver);
  const S = verts.map(project);
  const cam = (p) => [p[0], -p[1], p[2] * sc];
  const out = [];
  for (const f of faces) {
    const pts = f.idx.map((i) => S[i]);
    // Newell's normal, in camera space
    let n = [0, 0, 0], c = [0, 0, 0];
    for (let i = 0; i < pts.length; i++) {
      const p = cam(pts[i]), q = cam(pts[(i + 1) % pts.length]);
      n = addv(n, [(p[1] - q[1]) * (p[2] + q[2]), (p[2] - q[2]) * (p[0] + q[0]), (p[0] - q[0]) * (p[1] + q[1])]);
      c = addv(c, p);
    }
    if (!Math.hypot(...n)) continue;
    n = unit(n); c = mul(c, 1 / pts.length);
    if (f.twoSided) { if (n[2] < 0) n = mul(n, -1); }
    else {
      if (dot(n, sub(c, cam(project(f.inside)))) < 0) n = mul(n, -1);
      if (n[2] <= 0) continue;
    }
    const fill = shade(C[BASE[f.part]] || C['ink-2'], 0.5 + 0.5 * dot(n, LIGHT));
    out.push({ t: 'p', pts, fill, stroke: fill, wd: 0.75, d: pts.reduce((s, p) => s + p[2], 0) / pts.length });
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

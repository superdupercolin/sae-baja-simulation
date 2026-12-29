// Frame page projection, picking and fallback. opts.solid draws the tubes at their outside diameters.
// The canvas fallback uses heavier lines for primary tubes. Both show margins in the selected test and
// pickup nodes dotted in their axle's color. Same orbit camera as the whole-car view (scene3d). Returns the tubes'
// screen segments, for picking one by pointer (pickMember).
import { FRAME_WARN, checkFrame } from '../checks.js';
import { alpha, fitCanvas, font } from './canvas.js';
import { driverPrims } from './driver.js';

// The color of a tube by its margin to yield, as lib/checks checkFrame judges it (lighter when lightly stressed, a
// margin over 3). No margin: the frame's own color.
export function marginPaint(margin, C) {
  if (margin == null) return [C.frame, 1];
  const state = checkFrame(margin)[1];
  // with margin: fading from full at the warning line to faint at 4x and over, so the stress along a tube shows
  return [C[state], state === 'good' ? Math.max(0.3, Math.min(1, 1 - 0.7 * (margin - FRAME_WARN) / (4 - FRAME_WARN))) : 1];
}

export function marginColor(margin, C) {
  const [color, strength] = marginPaint(margin, C);
  return strength === 1 ? color : alpha(color, strength);
}

// placed: lib/frame placeFrame; margins: per member, its margin at each station end i to end j (lib/frame marginsAlong;
// or null); opts: { zoom, pick (member index), hover ({ kind: 'member'
// | 'node' | 'bracket', k }), ratio, driver (lib/driver seatedDriver: drawn in the seat, solid, so the cage can be
// judged against the body; it never takes the pointer) }. Returns { segs (tubes on screen), dots (nodes and bracketed pickups on screen) }.
export function renderFrame(cv, cam, placed, margins, C, opts = {}) {
  const { ctx, w, h } = fitCanvas(cv, opts.ratio ?? 0.56, 0.8, 'solid' in opts ? 2 : Infinity);
  ctx.clearRect(0, 0, w, h);
  if (!placed?.nodes?.length) return { segs: [], dots: [] };
  const xyz = placed.nodes.map((n) => n.xyz), fit = opts.driver ? [...xyz, ...opts.driver.bounds] : xyz;
  const lo = [0, 1, 2].map((k) => Math.min(...fit.map((p) => p[k]))), hi = [0, 1, 2].map((k) => Math.max(...fit.map((p) => p[k])));
  lo[2] = Math.min(lo[2], 0);
  const c = [0, 1, 2].map((k) => (lo[k] + hi[k]) / 2);
  const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  const raw = (p) => { const x = p[0] - c[0], y = p[1] - c[1], z = p[2] - c[2]; const qx = x * cy - y * sy, qy = x * sy + y * cy; return [qy, z * cp - qx * sp, qx * cp + z * sp]; };
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const x of [lo[0], hi[0]]) for (const y of [lo[1], hi[1]]) for (const z of [lo[2], hi[2]]) {
    const r = raw([x, y, z]); minX = Math.min(minX, r[0]); maxX = Math.max(maxX, r[0]); minY = Math.min(minY, r[1]); maxY = Math.max(maxY, r[1]);
  }
  const pad = 16;
  let sc = Math.min((w - 2 * pad) / (maxX - minX || 1), (h - 2 * pad) / (maxY - minY || 1));
  let ox = w / 2 - (minX + maxX) / 2 * sc, oy = h / 2 + (minY + maxY) / 2 * sc;
  if (opts.zoom) { const { z, px, py } = opts.zoom; sc *= z; ox = w / 2 + (ox - w / 2) * z + px; oy = h / 2 + (oy - h / 2) * z + py; }
  const P = (p) => { const r = raw(p); return [ox + r[0] * sc, oy - r[1] * sc, r[2]]; };

  // ground grid
  ctx.lineWidth = 1; ctx.strokeStyle = C.line;
  const g0 = Math.floor((lo[0] - 6) / 6) * 6, g1 = Math.ceil((hi[0] + 6) / 6) * 6, gy = Math.ceil(Math.max(Math.abs(lo[1]), Math.abs(hi[1])) / 6) * 6 + 6;
  if (opts.solid) opts.solid.draw({ cam, Pw: P, sc, w, h, C, placed, margins, driver: opts.driver, grid: { x0: g0, x1: g1, y: gy } });
  if (!opts.solid) for (let x = g0; x <= g1; x += 6) { const a = P([x, -gy, 0]), b = P([x, gy, 0]); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); }
  if (!opts.solid) for (let y = -gy; y <= gy; y += 6) { const a = P([g0, y, 0]), b = P([g1, y, 0]); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); }

  const tw = Math.max(1.5, Math.min(6, sc * 0.9));
  const segs = placed.members.map((m, k) => {
    const a = P(xyz[m.i]), b = P(xyz[m.j]);
    const along = margins?.[k] ?? null;
    return { k, a, b, d: (a[2] + b[2]) / 2, along, col: marginColor(along ? Math.min(...along) : null, C), wd: m.type === 'primary' ? tw : tw * 0.6 };
  });
  const pickupDot = (q, col) => {
    ctx.beginPath(); ctx.arc(q[0], q[1], 4.5, 0, 7); ctx.fillStyle = C.surface; ctx.fill();
    ctx.beginPath(); ctx.arc(q[0], q[1], 3, 0, 7); ctx.fillStyle = col; ctx.fill();
  };
  ctx.lineCap = 'round';
  const tube = (s) => {
    const picked = s.k === opts.pick || (opts.hover?.kind === 'member' && opts.hover.k === s.k);
    if (picked) { ctx.beginPath(); ctx.moveTo(s.a[0], s.a[1]); ctx.lineTo(s.b[0], s.b[1]); ctx.strokeStyle = C.accent; ctx.lineWidth = s.wd + 5; ctx.stroke(); }
    if (!s.along) { ctx.beginPath(); ctx.moveTo(s.a[0], s.a[1]); ctx.lineTo(s.b[0], s.b[1]); ctx.strokeStyle = s.col; ctx.lineWidth = s.wd; ctx.stroke(); return; }
    // the stress along the tube: a piece around each station in that station's color
    const n = s.along.length - 1, at = (u) => [s.a[0] + u * (s.b[0] - s.a[0]), s.a[1] + u * (s.b[1] - s.a[1])];
    ctx.lineCap = 'butt';
    for (let i = 0; i <= n; i++) {
      const p = at(Math.max(0, (i - 0.5) / n)), q = at(Math.min(1, (i + 0.5) / n));
      ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.strokeStyle = marginColor(s.along[i], C); ctx.lineWidth = s.wd; ctx.stroke();
    }
    ctx.lineCap = 'round';
  };
  if (opts.solid) {
    // Highlight through the driver, including a picked member on the far side.
    for (const s of segs) if (s.k === opts.pick || (opts.hover?.kind === 'member' && opts.hover.k === s.k)) {
      ctx.beginPath(); ctx.moveTo(s.a[0], s.a[1]); ctx.lineTo(s.b[0], s.b[1]);
      ctx.lineWidth = placed.members[s.k].tube.od * sc + 5;
      ctx.strokeStyle = alpha(C.accent, 0.64); ctx.stroke();
    }
  } else if (!opts.driver) for (const s of [...segs].sort((p, q) => p.d - q.d)) tube(s);
  else {
    // with the driver in: each tube in pieces of at most 8 in (its stations' colors kept), sorted with the body's pieces
    const pieces = [];
    for (const s of segs) {
      const m = placed.members[s.k], A = xyz[m.i], B = xyz[m.j];
      const n = Math.max(1, Math.ceil(Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]) / 8));
      const at = (u) => P(A.map((v, i) => v + (B[i] - v) * u));
      const picked = s.k === opts.pick || (opts.hover?.kind === 'member' && opts.hover.k === s.k);
      // the highlight first, under everything, so a piece's neighbours never paint over it
      if (picked) { ctx.beginPath(); ctx.moveTo(s.a[0], s.a[1]); ctx.lineTo(s.b[0], s.b[1]); ctx.strokeStyle = C.accent; ctx.lineWidth = s.wd + 5; ctx.stroke(); }
      for (let i = 0; i < n; i++) {
        const a = at(i / n), b = at((i + 1) / n), u = (i + 0.5) / n;
        const col = s.along ? marginColor(s.along[Math.round(u * (s.along.length - 1))], C) : s.col;
        pieces.push({ t: 'l', a, b, col, wd: s.wd, d: (a[2] + b[2]) / 2 });
      }
    }
    // the pickups too, so one behind the body is hidden by it
    for (const n of [...placed.nodes, ...(placed.brackets || [])]) if (n.pickup) { const q = P(n.xyz); pieces.push({ t: 'd', q, col: C[n.pickup.axle], d: q[2] + 0.3 }); }
    for (const p of [...pieces, ...driverPrims(opts.driver, P, sc, C)].sort((p, q) => p.d - q.d)) {
      ctx.beginPath();
      if (p.t === 'd') { pickupDot(p.q, p.col); continue; }
      if (p.t === 'f') { p.draw(ctx); continue; }
      if (p.t === 'l') { ctx.moveTo(p.a[0], p.a[1]); ctx.lineTo(p.b[0], p.b[1]); ctx.strokeStyle = p.col; ctx.lineWidth = p.wd; ctx.stroke(); continue; }
      p.pts.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); ctx.closePath();
      ctx.fillStyle = p.fill; ctx.fill(); ctx.strokeStyle = p.stroke; ctx.lineWidth = p.wd; ctx.lineJoin = 'round'; ctx.stroke();
    }
  }
  // pickups (on a bracket: a thin line to its node)
  for (const b of placed.brackets || []) {
    const a = P(b.xyz), c = P(xyz[b.on]);
    ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(c[0], c[1]); ctx.strokeStyle = C[b.pickup.axle]; ctx.lineWidth = 1; ctx.stroke();
  }
  const dots = [...placed.nodes.map((n, k) => ({ kind: 'node', k, n })), ...(placed.brackets || []).map((n, k) => ({ kind: 'bracket', k, n }))]
    .map(({ kind, k, n }) => { const q = P(n.xyz); return { kind, k, x: q[0], y: q[1], pickup: !!n.pickup, axle: n.pickup?.axle }; });
  for (const d of dots) {
    if (opts.hover?.kind !== d.kind || opts.hover.k !== d.k) continue;
    ctx.beginPath(); ctx.arc(d.x, d.y, 7, 0, 7); ctx.strokeStyle = C.accent; ctx.lineWidth = 2; ctx.stroke();
  }
  if (!opts.driver) for (const n of [...placed.nodes, ...(placed.brackets || [])]) if (n.pickup) pickupDot(P(n.xyz), C[n.pickup.axle]);
  // axis triad, as on the whole-car view
  const o = [w - 40, h - 34], L3 = 20;
  for (const [v, lbl] of [[[1, 0, 0], 'X'], [[0, 1, 0], 'Y'], [[0, 0, 1], 'Z']]) {
    const r0 = raw(c), r1 = raw(c.map((x, k) => x + v[k]));
    const dd = [r1[0] - r0[0], -(r1[1] - r0[1])], n = Math.hypot(dd[0], dd[1]) || 1;
    const e = [o[0] + dd[0] / n * L3 * Math.min(1, n), o[1] + dd[1] / n * L3 * Math.min(1, n)];
    ctx.beginPath(); ctx.moveTo(o[0], o[1]); ctx.lineTo(e[0], e[1]); ctx.strokeStyle = C['ink-2']; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.font = font(C, 'caption'); ctx.fillStyle = C['ink-2']; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(lbl, e[0] + (e[0] - o[0]) * 0.35, e[1] + (e[1] - o[1]) * 0.35);
  }
  // `r`: the solid tube's drawn radius in pixels, so a point anywhere on it picks it
  return { segs: segs.map(({ k, a, b }) => ({ k, a, b, r: opts.solid ? placed.members[k].tube.od / 2 * sc : 0 })), dots };
}

// The tube under a point (canvas pixels), within 8 px or its drawn radius, or null.
// The node or bracketed pickup nearest (x, y) within 7 px: a dot from renderFrame, or null.
export function pickDot(dots, x, y) {
  let best = null, bd = 7;
  for (const d of dots) { const e = Math.hypot(d.x - x, d.y - y); if (e < bd) { bd = e; best = d; } }
  return best;
}
export function pickMember(segs, x, y) {
  let best = null, bd = Infinity;
  for (const { k, a, b, r = 0 } of segs) {
    const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / L2));
    const d = Math.hypot(a[0] + t * dx - x, a[1] + t * dy - y);
    if (d < Math.max(8, r) && d < bd) { bd = d; best = k; }
  }
  return best;
}

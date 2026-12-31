// Shared projection and annotations for the solid car and the canvas wireframe.
// opts.solid draws the opaque model and grid underneath. Comparisons stay visible through it.
import K from '../../engine/kin.js';
import { mir, mirrorState } from '../geometry.js';
import { corners as powertrainCorners, layoutFor } from '../powertrain.js';
import { modelMembers } from '../suspensionModel.js';
import { font, alpha, cgSymbol, fitCanvas } from './canvas.js';
import { driverPrims, drawCGLabel } from './driver.js';

// items: [{ ax, g, M, cur, xo }]; opts: { xform, zExtra, ra, wb, cgh, zoom: { z, px, py }, ghosts, frame, focus }
// focus: { at: [x, y, z], span } frames the view on one place instead of the whole car: that point (world, in car
// coordinates) at the canvas center and `span` inches across the canvas's smaller side (the glossary's views).
// Returns the projection, for drawing over the car: { P (a point on the body, moved by xform), Pw (a world point), sc
// (pixels per inch) }; each gives [x, y, depth] in canvas pixels.
// frame: { xyz, members: [[i, j, primary]] } (lib/frame placeFrame), the chassis frame's tubes in car coordinates,
// drawn in place of the outline joining the pickups.
// ghosts: [{ ax, g, M, xo }], compared designs drawn dashed at ride height (links, upright, shock, tire outline).
export function renderScene(cv, cam, items, C, ratio, mobileRatio, opts = {}) {
  const { ctx, w, h } = fitCanvas(cv, ratio, mobileRatio, 'solid' in opts ? 2 : Infinity);
  ctx.clearRect(0, 0, w, h);
  let yMax = 0, zMin = Infinity, zMax = -Infinity, xMin = Infinity, xMax = -Infinity;
  items.forEach((it) => {
    const B = it.M.bounds;
    yMax = Math.max(yMax, B.yMax); zMin = Math.min(zMin, B.zMin); zMax = Math.max(zMax, B.zMax);
    xMin = Math.min(xMin, it.xo - 11); xMax = Math.max(xMax, it.xo + 11);
  });
  if (opts.frame) for (const p of opts.frame.xyz) {
    xMin = Math.min(xMin, p[0] - 2); xMax = Math.max(xMax, p[0] + 2);
    yMax = Math.max(yMax, Math.abs(p[1]) + 2); zMax = Math.max(zMax, p[2] + 2);
  }
  if (opts.driver) for (const p of opts.driver.bounds) {
    xMin = Math.min(xMin, p[0] - 4); xMax = Math.max(xMax, p[0] + 4);
    yMax = Math.max(yMax, Math.abs(p[1]) + 2); zMin = Math.min(zMin, p[2] - 4); zMax = Math.max(zMax, p[2] + 4);
  }
  if (opts.zExtra) zMax += opts.zExtra;
  const XF = opts.xform || ((p) => p);
  const xc = (xMin + xMax) / 2, zc = (zMin + zMax) / 2;
  const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  const raw = (p) => { const x = p[0] - xc, y = p[1], z = p[2] - zc; const qx = x * cy - y * sy, qy = x * sy + y * cy; return [qy, z * cp - qx * sp, qx * cp + z * sp]; };
  const corners = [];
  for (const x of [xMin, xMax]) for (const y of [-yMax, yMax]) for (const z of [zMin, zMax]) corners.push(raw([x, y, z]));
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  corners.forEach((c) => { minX = Math.min(minX, c[0]); maxX = Math.max(maxX, c[0]); minY = Math.min(minY, c[1]); maxY = Math.max(maxY, c[1]); });
  // Fit the actual roof and tire envelopes in the solid view. The far corners of a full-height
  // bounding box are empty. Use the sweep, never the current pose, to keep playback framed.
  if (opts.solid) {
    minX = minY = Infinity;
    maxX = maxY = -Infinity;
    const include = (p, r) => {
      const [x, y] = raw(p);
      minX = Math.min(minX, x - r); maxX = Math.max(maxX, x + r);
      minY = Math.min(minY, y - r); maxY = Math.max(maxY, y + r);
    };
    for (const p of opts.frame.xyz) include(p, 1.5);
    for (const p of opts.driver?.bounds || []) include(p, 0);
    const hub = items.find(it => it.ax === 'rear')?.M.sw0.s0.wc[2], engine = hub && layoutFor(opts.frame.placed, hub);
    if (engine) for (const p of powertrainCorners(engine, hub)) include(p, 0);
    for (const { g, M, xo } of items) {
      for (const sign of [-1, 1]) {
        for (const p of Object.values(g.pts)) include([xo + p[0], sign * p[1], p[2]], 1);
        for (const { wc } of [M.sw.pts[0], M.sw.s0, M.sw.pts.at(-1)]) {
          include([xo + wc[0], sign * wc[1], wc[2]], Math.hypot(g.tireDia, g.tireW) / 2);
        }
      }
    }
    maxY += (opts.zExtra || 0) * cp;
  }
  const pad = 8;
  let sc = Math.min((w - 2 * pad) / (maxX - minX), (h - 2 * pad) / (maxY - minY));
  let ox = w / 2 - (minX + maxX) / 2 * sc, oy = h / 2 + (minY + maxY) / 2 * sc;
  if (opts.focus) {
    const r = raw(opts.focus.at);
    sc = Math.min(w, h) / opts.focus.span; ox = w / 2 - r[0] * sc; oy = h / 2 + r[1] * sc;
  }
  // user zoom and pan about the canvas center: x' = w/2 + (x − w/2)·z + px
  if (opts.zoom) {
    const { z, px, py } = opts.zoom;
    sc *= z; ox = w / 2 + (ox - w / 2) * z + px; oy = h / 2 + (oy - h / 2) * z + py;
  }
  const Pw = (p) => { const r = raw(p); return [ox + r[0] * sc, oy - r[1] * sc, r[2]]; };
  const P = (p) => Pw(XF(p));

  const prims = [];
  const addLine = (a, b, col, wd, bias, dash) => { const A = P(a), Bp = P(b); prims.push({ t: 'l', pts: [A, Bp], col, wd, dash, d: (A[2] + Bp[2]) / 2 + (bias || 0) }); };
  const addPoly = (arr, fill, stroke, wd, bias) => { const pts = arr.map(P); prims.push({ t: 'p', pts, fill, stroke, wd, d: pts.reduce((s, p) => s + p[2], 0) / pts.length + (bias || 0) }); };
  const addRing = (arr, col, wd, bias) => { const pts = arr.map(P); prims.push({ t: 'r', pts, col, wd, d: pts.reduce((q, p) => q + p[2], 0) / pts.length + bias }); };
  const addDot = (a, r, col) => { const A = P(a); prims.push({ t: 'd', pts: [A], r, col, d: A[2] + 0.3 }); };

  // ground grid (world-fixed, not moved by the playback transform)
  ctx.lineWidth = 1; ctx.strokeStyle = C.line;
  const gx0 = Math.floor((xMin - 6) / 6) * 6, gx1 = Math.ceil((xMax + 6) / 6) * 6;
  if (opts.solid) {
    opts.solid.draw({ cam, Pw, sc, w, h, C, items, placed: opts.frame.placed, driver: opts.driver,
      xform: opts.xform, grid: { x0: gx0, x1: gx1, y: yMax } });
  }
  if (!opts.solid) for (let x = gx0; x <= gx1; x += 6) { const a = Pw([x, -yMax, 0]), b = Pw([x, yMax, 0]); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); }
  if (!opts.solid) for (let y = -Math.floor(yMax / 6) * 6; y <= yMax; y += 6) { const a = Pw([gx0, y, 0]), b = Pw([gx1, y, 0]); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); }

  const fw = Math.max(2, Math.min(9, sc * 0.8));
  const frames = [];
  if (!opts.solid) items.forEach((it) => {
    const { ax, g, M, cur } = it, Lp = g.pts, col = C[ax];
    const T = (p) => [p[0] + it.xo, p[1], p[2]];
    const aw = Math.max(1.6, Math.min(5, sc * 0.4)), jr = sc < 4 ? 2.2 : 3;
    // the shock, the tire and the joints' dots, for either layout
    const shockAndTire = (s0, s) => {
      const comp = g.shock.ext - g.shock.stroke, body = Math.max(1, comp - 1.4);
      const dir = K.norm(K.sub(s.shkL, s.shkU));
      const mid = K.add(s.shkU, K.mul(dir, Math.min(body, s0.shockLen)));
      addLine(mid, s.shkL, C.shaft, Math.max(1.6, Math.min(3.5, sc * 0.3)), 0.05);
      addLine(s.shkU, mid, C.shock, Math.max(3, Math.min(9, sc * 0.95)), 0.1);
      const a = K.norm(s0.axis);
      let r1 = K.cross(a, [0, 0, 1]); if (K.len(r1) < 1e-6) r1 = [1, 0, 0]; r1 = K.norm(r1);
      const r2 = K.cross(a, r1);
      const ring = (center, rad) => { const arr = []; for (let i = 0; i <= 40; i++) { const t = i / 40 * 2 * Math.PI; arr.push(K.add(center, K.add(K.mul(r1, rad * Math.cos(t)), K.mul(r2, rad * Math.sin(t))))); } return arr; };
      const ro = ring(K.add(s.wc, K.mul(a, g.tireW / 2)), g.tireDia / 2), ri = ring(K.add(s.wc, K.mul(a, -g.tireW / 2)), g.tireDia / 2), rim = ring(K.add(s.wc, K.mul(a, g.tireW * 0.2)), g.rimDia / 2);
      addRing(ri, alpha(C.tire, 0.40), 1.3, -0.4); addRing(rim, alpha(C.tire, 0.35), 1, -0.1); addRing(ro, alpha(C.tire, 0.65), 1.6, 0);
      for (let i = 0; i < 40; i += 5) addLine(ro[i], ri[i], alpha(C.tire, 0.22), 1);
      addDot(s.shkU, jr, C.shock); addDot(s.shkL, jr, C.shock);
    };
    // a trailing arm (rear): the arm filled in the axle's color, its two lateral links, the shock on the arm
    if (M.arch === 'trailing-links') {
      frames.push({ ax, trailing: true });
      [cur.L, cur.R].forEach((s0) => {
        const s = Object.fromEntries(['pivot', 'link1I', 'link1O', 'link2I', 'link2O', 'wc', 'shkL', 'shkU'].map((k) => [k, T(s0[k])]));
        addPoly([s.pivot, s.link1O, s.wc, s.link2O], alpha(col, 0.30), col, 2);
        addLine(s.pivot, s.link1O, col, Math.max(2.5, Math.min(6, sc * 0.55))); addLine(s.pivot, s.link2O, col, Math.max(2.5, Math.min(6, sc * 0.55)));
        addLine(s.link1I, s.link1O, C.ink, aw); addLine(s.link2I, s.link2O, C.ink, aw);
        shockAndTire(s0, s);
        [s.pivot, s.link1I, s.link1O, s.link2I, s.link2O].forEach((p) => addDot(p, jr, C.ink));
      });
      return;
    }
    const sidePts = (sgn) => { const m = sgn < 0 ? mir : (p) => p; return { lcaF: T(m(Lp.lcaF)), lcaR: T(m(Lp.lcaR)), ucaF: T(m(Lp.ucaF)), ucaR: T(m(Lp.ucaR)), shkU: T(m(Lp.shkU)) }; };
    const FL = sidePts(1), FR = sidePts(-1);
    frames.push({ ax, FL, FR });
    if (!opts.frame) [FL, FR].forEach((F) => {
      addLine(F.lcaF, F.lcaR, C.frame, fw); addLine(F.ucaF, F.ucaR, C.frame, fw);
      addLine(F.lcaF, F.ucaF, C.frame, fw); addLine(F.lcaR, F.ucaR, C.frame, fw);
      const near = Math.abs(F.shkU[0] - F.ucaF[0]) < Math.abs(F.shkU[0] - F.ucaR[0]) ? F.ucaF : F.ucaR;
      addLine(near, F.shkU, C.frame, fw);
      addLine([F.shkU[0], F.shkU[1], F.lcaF[2]], F.shkU, C.frame, fw * 0.8);
    });
    if (!opts.frame) ['lcaF', 'lcaR', 'ucaF', 'ucaR', 'shkU'].forEach((k) => addLine(FL[k], FR[k], C.frame, fw));
    if (ax === 'front') addLine(T(cur.L.tri), T(cur.R.tri), C.frame, fw * 1.2);
    [cur.L, cur.R].forEach((s0) => {
      const s = {};
      ['lcaF', 'lcaR', 'ucaF', 'ucaR', 'lbj', 'ubj', 'tro', 'tri', 'wc', 'shkL', 'shkU'].forEach((k) => { s[k] = T(s0[k]); });
      addPoly([s.lcaF, s.lcaR, s.lbj], alpha(C.ink, 0.10), null, 0, -0.2);
      addPoly([s.ucaF, s.ucaR, s.ubj], alpha(C.ink, 0.10), null, 0, -0.2);
      addLine(s.lcaF, s.lbj, C.ink, aw); addLine(s.lcaR, s.lbj, C.ink, aw);
      addLine(s.ucaF, s.ubj, C.ink, aw); addLine(s.ucaR, s.ubj, C.ink, aw);
      addPoly([s.lbj, s.ubj, s.tro], alpha(col, 0.30), col, 2);
      addLine(s.lbj, s.ubj, col, Math.max(2.5, Math.min(6, sc * 0.55)));
      const kpMid = [(s.lbj[0] + s.ubj[0]) / 2, (s.lbj[1] + s.ubj[1]) / 2, (s.lbj[2] + s.ubj[2]) / 2];
      addLine(kpMid, s.wc, col, Math.max(2, Math.min(5, sc * 0.45)));
      addLine(s.tri, s.tro, C['ink-2'], Math.max(1.3, Math.min(3, sc * 0.25)));
      if (ax === 'rear') addLine(T([0, Math.sign(s0.wc[1]) * 4.5, M.sw.s0.wc[2]]), s.wc, alpha(C.muted, 0.8), Math.max(2, Math.min(5, sc * 0.5)), -0.5);
      shockAndTire(s0, s);
      [s.lbj, s.ubj, s.tro].forEach((p) => addDot(p, jr, C.ink));
    });
  });
  // compared designs: dashed, thin, in the axle's color, on top of the car so they stay readable
  const DASH = [5, 4];
  (opts.ghosts || []).forEach((gh) => {
    const T = (p) => [p[0] + gh.xo, p[1], p[2]], col = alpha(C[gh.ax], 0.95), wd = 2;
    const s0 = gh.M.sw0.s0;
    [s0, mirrorState(s0)].forEach((st) => {
      const s = { wc: T(st.wc) };
      // a trailing arm: a different layout, so drawn to be seen through the car's own: the arm filled, its members
      // (lib/suspensionModel modelMembers) heavier, and its joints marked
      if (gh.M.arch === 'trailing-links') {
        addPoly([st.pivot, st.link1O, st.wc, st.link2O].map(T), alpha(C[gh.ax], 0.22), null, 0, 50);
        modelMembers(gh.M, st).forEach(({ points }) => points.slice(1).forEach((p, i) => addLine(T(points[i]), T(p), col, 3, 50, DASH)));
        [st.pivot, st.link1I, st.link2I, st.link1O, st.link2O, st.shkU].forEach((p) => addDot(T(p), 3.5, col));
      }
      else {
        ['lcaF', 'lcaR', 'ucaF', 'ucaR', 'lbj', 'ubj', 'tro', 'tri', 'shkL', 'shkU'].forEach((k) => { s[k] = T(st[k]); });
        [['lcaF', 'lbj'], ['lcaR', 'lbj'], ['ucaF', 'ubj'], ['ucaR', 'ubj'], ['lbj', 'ubj'], ['tri', 'tro'], ['shkL', 'shkU']]
          .forEach(([x, y]) => addLine(s[x], s[y], col, wd, 50, DASH));
      }
      const a = K.norm(st.axis);
      let r1 = K.cross(a, [0, 0, 1]); if (K.len(r1) < 1e-6) r1 = [1, 0, 0]; r1 = K.norm(r1);
      const r2 = K.cross(a, r1), c0 = K.add(s.wc, K.mul(a, gh.g.tireW / 2)), rad = gh.g.tireDia / 2;
      for (let i = 0; i < 40; i++) {
        const at = (j) => { const t = j / 40 * 2 * Math.PI; return K.add(c0, K.add(K.mul(r1, rad * Math.cos(t)), K.mul(r2, rad * Math.sin(t)))); };
        if (i % 2 === 0) addLine(at(i), at(i + 1), col, 1.6, 50);
      }
    });
  });
  // tie the two axle frames together on the whole-car view
  // (with the driver in, each tube in pieces of at most 8 in, so the painter's sort puts each piece in front of or
  // behind the body where it is)
  if (!opts.solid && opts.frame) for (const [i, j, primary] of opts.frame.members) {
    const a = opts.frame.xyz[i], b = opts.frame.xyz[j], n = opts.driver ? Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 8)) : 1;
    const at = (t) => a.map((v, k) => v + (b[k] - v) * t);
    for (let k = 0; k < n; k++) addLine(at(k / n), at((k + 1) / n), C.frame, primary ? fw * 0.8 : fw * 0.5);
  }
  else if (frames.length === 2 && !frames.some((x) => x.trailing)) {
    const f = frames.find((x) => x.ax === 'front'), r = frames.find((x) => x.ax === 'rear');
    ['FL', 'FR'].forEach((side) => {
      addLine(f[side].lcaR, r[side].lcaF, C.frame, fw * 0.9);
      addLine(f[side].ucaR, r[side].ucaF, C.frame, fw * 0.9);
      addLine(f[side].shkU, r[side].shkU, C.frame, fw * 0.7);
    });
  }
  if (!opts.solid && opts.driver) for (const prim of driverPrims(opts.driver, P, sc, C)) prims.push(prim);
  prims.sort((a, b) => a.d - b.d);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  prims.forEach((p) => {
    if (p.t === 'l') { ctx.beginPath(); ctx.moveTo(p.pts[0][0], p.pts[0][1]); ctx.lineTo(p.pts[1][0], p.pts[1][1]); ctx.strokeStyle = p.col; ctx.lineWidth = p.wd; if (p.dash) ctx.setLineDash(p.dash); ctx.stroke(); if (p.dash) ctx.setLineDash([]); }
    else if (p.t === 'r') { ctx.beginPath(); p.pts.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); ctx.strokeStyle = p.col; ctx.lineWidth = p.wd; ctx.stroke(); }
    else if (p.t === 'f') p.draw(ctx);
    else if (p.t === 'p') {
      ctx.beginPath(); p.pts.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); ctx.closePath();
      if (p.fill) { ctx.fillStyle = p.fill; ctx.fill(); }
      if (p.stroke) { ctx.strokeStyle = p.stroke; ctx.lineWidth = p.wd; ctx.stroke(); }
    } else {
      const q = p.pts[0];
      ctx.beginPath(); ctx.arc(q[0], q[1], p.r + 2, 0, 7); ctx.fillStyle = C.surface; ctx.fill();
      ctx.beginPath(); ctx.arc(q[0], q[1], p.r, 0, 7); ctx.fillStyle = p.col; ctx.fill();
    }
  });

  // roll axis and CG
  if (opts.ra) {
    const { ra, wb } = opts, ext = 10;
    const pA = P([-ext, ra.yAt(-ext), ra.zAt(-ext)]), pB = P([wb + ext, ra.yAt(wb + ext), ra.zAt(wb + ext)]);
    ctx.beginPath(); ctx.moveTo(pA[0], pA[1]); ctx.lineTo(pB[0], pB[1]); ctx.strokeStyle = C.ink; ctx.lineWidth = 1.5; ctx.setLineDash([6, 4]); ctx.stroke(); ctx.setLineDash([]);
    [[P([wb, ra.rf[0], ra.rf[1]]), C.front], [P([0, ra.rr[0], ra.rr[1]]), C.rear]].forEach(([p, col]) => {
      ctx.beginPath(); ctx.arc(p[0], p[1], 6, 0, 7); ctx.fillStyle = C.surface; ctx.fill();
      ctx.beginPath(); ctx.arc(p[0], p[1], 4.5, 0, 7); ctx.fillStyle = col; ctx.fill();
    });
    const pc = P([ra.xcg, 0, opts.cgh]), pa = P([ra.xcg, ra.yAt(ra.xcg), ra.za]);
    ctx.beginPath(); ctx.moveTo(pa[0], pa[1]); ctx.lineTo(pc[0], pc[1]); ctx.strokeStyle = C['ink-2']; ctx.lineWidth = 1; ctx.stroke();
    // Keep labels legible over a wheel, especially dark ink against rubber in light mode.
    const label = (text, x, y, color, offset = 0) => {
      ctx.font = font(C); ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      if (opts.solid) {
        const width = ctx.measureText(text).width;
        y = Math.max(10, Math.min(h - 10, y + offset));
        const left = y > h - 118 ? 52 : 5; // zoom buttons
        const right = y > h - 76 ? w - 82 : w - 5; // triad
        x = Math.min(right - width, Math.max(left, x));
        ctx.fillStyle = alpha(C.surface, 0.9); ctx.fillRect(x - 3, y - 9, width + 6, 18);
      }
      ctx.fillStyle = color; ctx.fillText(text, x, y);
    };
    if (!opts.driver) {
      cgSymbol(ctx, pc, 6.5, C);
      label('CG', pc[0] + 10, pc[1], C.ink);
    }
    label('roll axis', pB[0] + 6, pB[1], C['ink-2'], 15);
  }
  if (opts.driver) {
    drawCGLabel(ctx, P(opts.driver.cg), 'Driver CG (est.)', true, C, w - 56, h - 38);
    drawCGLabel(ctx, P(opts.vehicleCG), 'Whole-car CG', false, C, w - 56, h - 38);
  }
  // axis triad
  const o = [w - 40, h - 34], L3 = 20;
  const tri = (v, lbl) => {
    const r0 = raw([xc, 0, zc]), r1 = raw([xc + v[0], v[1], v[2] + zc]);
    const dd = [r1[0] - r0[0], -(r1[1] - r0[1])], n = Math.hypot(dd[0], dd[1]);
    const e = [o[0] + dd[0] / (n || 1) * L3 * Math.min(1, n), o[1] + dd[1] / (n || 1) * L3 * Math.min(1, n)];
    ctx.beginPath(); ctx.moveTo(o[0], o[1]); ctx.lineTo(e[0], e[1]); ctx.strokeStyle = C['ink-2']; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.font = font(C, 'caption'); ctx.fillStyle = C['ink-2']; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(lbl, e[0] + (e[0] - o[0]) * 0.35, e[1] + (e[1] - o[1]) * 0.35);
  };
  tri([1, 0, 0], 'X'); tri([0, 1, 0], 'Y'); tri([0, 0, 1], 'Z');
  // where the car is drawn on the canvas (px, [x0, y0, x1, y1]): its parts and the roll axis's points, not the ground
  // grid or the axis triad (lib/draw/concepts frames a term's picture by it)
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  const grow = (q, r = 0) => { box[0] = Math.min(box[0], q[0] - r); box[1] = Math.min(box[1], q[1] - r); box[2] = Math.max(box[2], q[0] + r); box[3] = Math.max(box[3], q[1] + r); };
  for (const p of prims) for (const q of p.pts || []) grow(q, p.t === 'd' ? p.r + 2 : 0);
  if (opts.ra) [[opts.wb, opts.ra.rf[0], opts.ra.rf[1]], [0, opts.ra.rr[0], opts.ra.rr[1]], [opts.ra.xcg, 0, opts.cgh]].forEach((p) => grow(P(p), 6));
  return { P, Pw, sc, box };
}

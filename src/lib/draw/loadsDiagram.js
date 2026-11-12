// 3D force diagram of one corner: members colored by tension/compression, joint loads, tire force, numbered badges.
import K from '../../engine/kin.js';
import { fmt } from '../format.js';
import { memberName } from '../sims.js';
import { font, alpha, fitCanvas } from './canvas.js';

// c: one load case { F, s, L }; active: highlighted member key or null. Returns badge positions for hit testing.
export function drawLoadsDiagram(cv, { c, g, axle, active, cam, C }) {
  const { ctx, w, h } = fitCanvas(cv, 0.72, 0.9);
  ctx.clearRect(0, 0, w, h);
  const badges = [];
  if (!c || !c.L || !c.s) return badges;
  const L = c.L, s = c.s, P = g.pts;
  const R = g.tireDia / 2;
  const a = K.norm(s.axis);
  let r1 = K.cross(a, [0, 0, 1]); if (K.len(r1) < 1e-6) r1 = [1, 0, 0]; r1 = K.norm(r1);
  const r2 = K.cross(a, r1);
  const ring = (center, rad, n = 48) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n * 2 * Math.PI; return K.add(center, K.add(K.mul(r1, rad * Math.cos(t)), K.mul(r2, rad * Math.sin(t)))); });
  const tireO = ring(K.add(s.wc, K.mul(a, g.tireW / 2)), R), tireI = ring(K.add(s.wc, K.mul(a, -g.tireW / 2)), R);
  // force scale: longest arrow about 7 in
  const fmax = Math.max(Math.hypot(...c.F), ...L.members.map((m) => K.len(m.vec)), 1);
  const k = 7 / fmax;
  // a trailing arm (rear): its joint and links' frame ends, the arm's corners; an A-arm: its pivots and upright
  const trailing = L.arch === 'trailing-links';
  const mounts = trailing ? [P.pivot, P.link1I, P.link2I, P.shkU] : [P.lcaF, P.lcaR, P.ucaF, P.ucaR, P.shkU, s.tri];
  const body = trailing ? [s.pivot, s.link1O, s.link2O, s.shkL] : [s.lbj, s.ubj, s.tro];
  const fitPts = [...mounts, ...body, s.wc, s.cp, K.sub(s.cp, K.mul(c.F, k))]
    .concat(tireO.filter((_, i) => i % 6 === 0), L.members.map((m) => K.add(m.at, K.mul(m.vec, k))));
  const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  const ctr = fitPts.reduce((acc, p) => K.add(acc, p), [0, 0, 0]).map((v) => v / fitPts.length);
  const raw = (p) => { const x = p[0] - ctr[0], y = p[1] - ctr[1], z = p[2] - ctr[2]; const qx = x * cy - y * sy, qy = x * sy + y * cy; return [qy, z * cp - qx * sp, qx * cp + z * sp]; };
  let mnx = Infinity, mxx = -Infinity, mny = Infinity, mxy = -Infinity;
  fitPts.forEach((p) => { const r = raw(p); mnx = Math.min(mnx, r[0]); mxx = Math.max(mxx, r[0]); mny = Math.min(mny, r[1]); mxy = Math.max(mxy, r[1]); });
  const pad = 26, sc = Math.min((w - 2 * pad) / (mxx - mnx || 1), (h - 2 * pad) / (mxy - mny || 1));
  const ox = w / 2 - (mnx + mxx) / 2 * sc, oy = h / 2 + (mny + mxy) / 2 * sc;
  const Pp = (p) => { const r = raw(p); return [ox + r[0] * sc, oy - r[1] * sc]; };
  const line = (p, q, col, wd, al) => { const A = Pp(p), B = Pp(q); ctx.globalAlpha = al == null ? 1 : al; ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.strokeStyle = col; ctx.lineWidth = wd; ctx.lineCap = 'round'; ctx.stroke(); ctx.globalAlpha = 1; };
  const poly = (arr, col, wd, al) => { ctx.globalAlpha = al == null ? 1 : al; ctx.beginPath(); arr.forEach((p, i) => { const q = Pp(p); i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); }); ctx.strokeStyle = col; ctx.lineWidth = wd; ctx.stroke(); ctx.globalAlpha = 1; };
  const arrow = (from, to, col, wd) => {
    const A = Pp(from), B = Pp(to), dx = B[0] - A[0], dy = B[1] - A[1], len = Math.hypot(dx, dy);
    if (len < 2) return;
    const ux = dx / len, uy = dy / len, hl = Math.min(11, len * 0.45);
    ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0] - ux * hl * 0.8, B[1] - uy * hl * 0.8); ctx.strokeStyle = col; ctx.lineWidth = wd; ctx.lineCap = 'round'; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(B[0], B[1]); ctx.lineTo(B[0] - ux * hl - uy * hl * 0.5, B[1] - uy * hl + ux * hl * 0.5); ctx.lineTo(B[0] - ux * hl + uy * hl * 0.5, B[1] - uy * hl - ux * hl * 0.5); ctx.closePath(); ctx.fillStyle = col; ctx.fill();
  };
  const fade = (key) => (active && active !== key ? 0.22 : 1);

  // ground line, tire, upright
  line(K.add(s.cp, [0, -R * 0.6, 0]), K.add(s.cp, [0, R * 0.5, 0]), C.axis, 1.5);
  poly(tireI, C.tire, 1, 0.16); poly(tireO, C.tire, 1.2, 0.28);
  if (trailing) {
    // the arm and carrier, one rigid body from the chassis joint to the wheel
    const arm = [s.pivot, s.link1O, s.wc, s.link2O];
    ctx.beginPath(); arm.forEach((p, i) => { const q = Pp(p); i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); }); ctx.closePath();
    ctx.fillStyle = alpha(C.tire, active ? 0.06 : 0.12); ctx.fill();
    [...arm, s.pivot].slice(1).forEach((p, i) => line(arm[i], p, C['ink-2'], 2.5, active && active !== 'pivot' ? 0.3 : 0.9));
  } else {
  ctx.beginPath(); [s.lbj, s.ubj, s.tro].forEach((p, i) => { const q = Pp(p); i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); }); ctx.closePath();
  ctx.fillStyle = alpha(C.tire, active ? 0.06 : 0.12); ctx.fill();
  line(s.lbj, s.ubj, C.ink, 3, active ? 0.35 : 0.85);
  line([(s.lbj[0] + s.ubj[0]) / 2, (s.lbj[1] + s.ubj[1]) / 2, (s.lbj[2] + s.ubj[2]) / 2], s.wc, C.ink, 2.5, active ? 0.35 : 0.85);
  // the shock-carrying arm is drawn as a rigid frame in ink
  const rg = L.rig;
  [rg.f, rg.r].forEach((p) => line(p, rg.bj, C['ink-2'], 2.5, active && !['rigBJ', 'pivF', 'pivR'].includes(active) ? 0.3 : 0.9));
  }
  // axial members, colored by sign, width by size
  const big = Math.max(...L.members.map((m) => Math.abs(m.F)), 1);
  L.members.forEach((m) => { if (m.kind === 'axial') line(m.from, m.to, m.F >= 0 ? C.ten : C.com, 1.5 + 6 * Math.abs(m.F) / big, fade(m.key)); });
  // frame mounts
  mounts.forEach((p) => { const q = Pp(p); ctx.fillStyle = C.frame; ctx.fillRect(q[0] - 4, q[1] - 4, 8, 8); });
  // joint loads as rings sized by load
  L.members.forEach((m) => {
    if (m.kind !== 'joint') return;
    const q = Pp(m.at), rr = 4 + 8 * m.F / big;
    ctx.globalAlpha = fade(m.key); ctx.beginPath(); ctx.arc(q[0], q[1], rr, 0, 7); ctx.fillStyle = C.surface; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = C['ink-2']; ctx.stroke(); ctx.globalAlpha = 1;
  });
  // tire force arrow: from below into the contact patch
  ctx.globalAlpha = active && active !== 'tire' ? 0.35 : 1;
  arrow(K.sub(s.cp, K.mul(c.F, k)), s.cp, C.ink, 2.5);
  ctx.globalAlpha = 1;
  // coordinate triad, the directions Fx, Fy and Fz are measured in: a fixed corner of the canvas (as in the whole car
  // view), turning with the camera, so it takes no room from the corner's own fit
  const TO = [38, h - 34], TL = 22;
  [[[1, 0, 0], 'X'], [[0, 1, 0], 'Y'], [[0, 0, 1], 'Z']].forEach(([v, lbl]) => {
    const r = raw(K.add(ctr, v)), d = [r[0], -r[1]], n = Math.hypot(d[0], d[1]) || 1, len = TL * Math.min(1, n);
    const e = [TO[0] + d[0] / n * len, TO[1] + d[1] / n * len];
    ctx.beginPath(); ctx.moveTo(TO[0], TO[1]); ctx.lineTo(e[0], e[1]); ctx.strokeStyle = C.muted; ctx.lineWidth = 1.5; ctx.lineCap = 'round'; ctx.stroke();
    ctx.font = font(C, 'caption', 600); ctx.fillStyle = C['ink-2']; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(lbl, e[0] + d[0] / n * 9, e[1] + d[1] / n * 9);
  });
  ctx.beginPath(); ctx.arc(TO[0], TO[1], 2.5, 0, 7); ctx.fillStyle = C.muted; ctx.fill();

  // numbered badges
  const badge = (key, label, p, dx, dy) => {
    const q = Pp(p), x = q[0] + dx, on = active === key;
    let y = q[1] + dy;
    for (let t = 0; t < 4 && badges.some((b) => Math.hypot(b.x - x, b.y - y) < 21); t++) y += 21;
    ctx.beginPath(); ctx.arc(x, y, 10, 0, 7); ctx.fillStyle = on ? C.ink : C.surface; ctx.fill(); ctx.lineWidth = 1.2; ctx.strokeStyle = on ? C.ink : C.axis; ctx.stroke();
    ctx.font = font(C, 'caption', 600); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = on ? C.surface : C.ink; ctx.fillText(label, x, y + 0.5);
    badges.push({ key, x, y });
  };
  L.members.forEach((m, i) => {
    if (m.kind === 'axial') { const f = { legF: 0.3, legR: 0.72, shock: 0.55, tie: 0.45 }[m.key] || 0.5; badge(m.key, String(i + 1), K.add(m.from, K.mul(K.sub(m.to, m.from), f)), 0, -12); }
    else badge(m.key, String(i + 1), m.at, m.key === 'pivR' || m.key === 'pivF' ? -16 : 16, -14);
  });
  badge('tire', 'T', K.sub(s.cp, K.mul(c.F, k * 0.55)), 16, 0);

  // the highlighted load: arrow at its point plus a label box
  if (active) {
    let at, vec, text;
    if (active === 'tire') { at = K.sub(s.cp, K.mul(c.F, k)); vec = c.F; text = `Tire ${fmt(Math.hypot(...c.F), 0)} lb`; }
    else {
      const m = L.members.find((x) => x.key === active);
      if (m) { at = m.at; vec = m.vec; text = `${memberName(axle, m.key, L)}: ${m.kind === 'axial' ? fmt(m.F, 0, true) : fmt(m.F, 0)} lb`; }
    }
    if (at) {
      if (active !== 'tire') arrow(at, K.add(at, K.mul(vec, k)), C.ink, 3);
      const pt = active === 'tire' ? s.cp : at, q = Pp(pt);
      const sub = `Fx ${fmt(vec[0], 0, true)}, Fy ${fmt(vec[1], 0, true)}, Fz ${fmt(vec[2], 0, true)} lb`;
      const loc = `at x ${fmt(pt[0], 1)}, y ${fmt(pt[1], 1)}, z ${fmt(pt[2], 1)} in`;
      ctx.font = font(C, 'small', 600);
      const w1 = ctx.measureText(text).width;
      ctx.font = font(C);
      const tw = Math.max(w1, ctx.measureText(sub).width, ctx.measureText(loc).width) + 16, th = 54;
      let bx = q[0] + 14, by = q[1] - th - 8;
      if (bx + tw > w - 4) bx = q[0] - tw - 14;
      if (by < 4) by = q[1] + 14;
      bx = Math.max(4, bx);
      ctx.fillStyle = C.surface; ctx.strokeStyle = C.axis; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.roundRect ? ctx.roundRect(bx, by, tw, th, 6) : ctx.rect(bx, by, tw, th); ctx.fill(); ctx.stroke();
      ctx.font = font(C, 'small', 600); ctx.fillStyle = C.ink; ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.fillText(text, bx + 8, by + 5);
      ctx.font = font(C); ctx.fillStyle = C['ink-2']; ctx.fillText(sub, bx + 8, by + 21); ctx.fillStyle = C.muted; ctx.fillText(loc, bx + 8, by + 36);
    }
  }
  return badges;
}

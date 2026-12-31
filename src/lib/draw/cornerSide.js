// Side view of one axle's left corner, looking at the car's left side (front on the left). Shows what the front
// view hides: fore-aft (X) positions, arm sweep, caster and the tie rod's height along the car.
import { handlesFor, overlaps, pointIn } from '../editPoints.js';
import { fmt } from '../format.js';
import { font, alpha, fitCanvas, ground, pen, zoomed, ZOOM_RESET } from './canvas.js';
import { drawShock2D } from './frontView.js';
import { modelMembers } from '../suspensionModel.js';

// View bounds of one design at ride height (X range and Z top), with room for the tire.
export function sideBounds(g) {
  const R = g.tireDia / 2, xs = [g.wc[0] - R, g.wc[0] + R], zs = [g.wc[2] + R];
  Object.values(g.pts).forEach((p) => { xs.push(p[0]); zs.push(p[2]); });
  return { xMin: Math.min(...xs) - 2, xMax: Math.max(...xs) + 2, zMax: Math.max(...zs) + 2 };
}

// screen = (ox − x·sc, oy − z·sc): +X (forward) runs to the left.
export function sideTransform(B, w, h) {
  const pad = 14, side = 52, foot = 26;   // side: clear of the viewer's rail
  const sc = Math.min((w - 2 * side) / (B.xMax - B.xMin), (h - pad - foot) / (B.zMax + 1));
  const ox = w / 2 + ((B.xMax + B.xMin) / 2) * sc;
  return { sc, ox, oy: h - foot };
}

export function sideHandles(cur, xf) {
  return handlesFor(cur.L, true).map((key) => { const p = pointIn(cur.L, key); return { key, side: 'L', at: [xf.ox - p[0] * xf.sc, xf.oy - p[2] * xf.sc] }; });
}

export function drawCornerSide(cv, { g, cur, B, C, ghost, ghostG, sel, hover, xf: xfFixed, zoom = ZOOM_RESET, ratio = 0.62 }) {
  const { ctx, w, h } = fitCanvas(cv, ratio, ratio + 0.06);
  ctx.clearRect(0, 0, w, h);
  const { line, dot } = pen(ctx, C);
  const xf = xfFixed || zoomed(sideTransform(B, w, h), zoom, w, h), { sc, ox, oy } = xf;
  const P = (p) => [ox - p[0] * sc, oy - p[2] * sc];
  const s = cur.L;

  const floor = P([0, 0, s.cp[2]])[1];
  ground(ctx, C, [8, floor], [w - 8, floor], 1.4 * sc);

  // tire and rim (circles in this view)
  const wc = P(s.wc);
  ctx.beginPath(); ctx.arc(wc[0], wc[1], g.tireDia / 2 * sc, 0, 7); ctx.fillStyle = alpha(C.tire, 0.08); ctx.fill(); ctx.strokeStyle = alpha(C.tire, 0.5); ctx.lineWidth = 1.5; ctx.stroke();
  ctx.beginPath(); ctx.arc(wc[0], wc[1], g.rimDia / 2 * sc, 0, 7); ctx.strokeStyle = alpha(C.tire, 0.3); ctx.lineWidth = 1; ctx.stroke();

  // a trailing arm: the arm and carrier filled in the axle's color, its links (end-on here), the shock on the arm
  if (s.arch === 'trailing-links') {
    const aw = Math.max(2.5, sc * 0.45), arm = [s.pivot, s.link1O, s.wc, s.link2O].map(P);
    ctx.beginPath(); arm.forEach((c, i) => (i ? ctx.lineTo(c[0], c[1]) : ctx.moveTo(c[0], c[1]))); ctx.closePath();
    ctx.fillStyle = alpha(C.axle, 0.22); ctx.fill();
    [...arm, arm[0]].slice(1).forEach((c, i) => line(arm[i], c, C.axle, Math.max(3, sc * 0.6)));
    line(P(s.link1I), P(s.link1O), C.ink, aw); line(P(s.link2I), P(s.link2O), C.ink, aw);
    drawShock2D(ctx, P(s.shkU), P(s.shkL), s.shockLen, g, sc, C);
    [s.link1O, s.link2O, s.pivot].forEach((p) => dot(P(p), 3.2, C.ink));
    [s.link1I, s.link2I].forEach((p) => dot(P(p), 2.6, C['ink-2']));
    dot(wc, 3, C.axle);
  } else {
  // kingpin axis down to the ground: caster and mechanical trail
  const kp = [s.ubj[0] - s.lbj[0], s.ubj[2] - s.lbj[2]];
  if (Math.abs(kp[1]) > 1e-6) {
    const t = (s.cp[2] - s.lbj[2]) / kp[1], gx = s.lbj[0] + kp[0] * t;
    line(P(s.ubj), P([gx, 0, s.cp[2]]), alpha(C.axle, 0.6), 1, [5, 4]);
  }

  // arms: the two links of each A-arm and its pivot axis
  const aw = Math.max(2.5, sc * 0.45);
  [[s.lcaF, s.lcaR, s.lbj], [s.ucaF, s.ucaR, s.ubj]].forEach(([f, r, bj]) => {
    line(P(f), P(r), C.frame, Math.max(3, sc * 0.6));
    line(P(f), P(bj), C.ink, aw); line(P(r), P(bj), C.ink, aw);
  });
  // upright, tie rod, shock
  line(P(s.lbj), P(s.ubj), C.axle, Math.max(3, sc * 0.6));
  line(P(s.tri), P(s.tro), C['ink-2'], Math.max(1.5, sc * 0.28));
  line(P(s.tro), P([s.lbj[0] + (s.ubj[0] - s.lbj[0]) * 0.5, 0, s.tro[2]]), C.axle, 1.5);
  drawShock2D(ctx, P(s.shkU), P(s.shkL), s.shockLen, g, sc, C);
  [s.lbj, s.ubj, s.tro].forEach((p) => dot(P(p), 3.2, C.ink));
  [s.lcaF, s.lcaR, s.ucaF, s.ucaR, s.tri].forEach((p) => dot(P(p), 2.6, C['ink-2']));
  dot(wc, 3, C.axle);
  }

  // baseline ghost on top
  if (ghost) {
    const gs = ghost.L, gc = alpha(C.muted, 0.9), dash = [4, 3];
    const gw = P(gs.wc);
    ctx.beginPath(); ctx.arc(gw[0], gw[1], ghostG.tireDia / 2 * sc, 0, 7); ctx.strokeStyle = alpha(C.muted, 0.6); ctx.lineWidth = 1; ctx.setLineDash(dash); ctx.stroke(); ctx.setLineDash([]);
    // a trailing arm (a compared car's rear): its arm, lateral links and shock (lib/suspensionModel modelMembers)
    const members = gs.arch === 'trailing-links' ? modelMembers(gs, gs).map((m) => m.points) : null;
    (members ? members.flatMap((pts) => pts.slice(1).map((p, i) => [pts[i], p]))
      : [[gs.lcaF, gs.lbj], [gs.lcaR, gs.lbj], [gs.lcaF, gs.lcaR], [gs.ucaF, gs.ubj], [gs.ucaR, gs.ubj], [gs.ucaF, gs.ucaR], [gs.lbj, gs.ubj], [gs.tri, gs.tro], [gs.shkL, gs.shkU]])
      .forEach(([a, b]) => line(P(a), P(b), gc, members ? 1.75 : 1.25, dash));
    (members ? [...new Set(members.flat())] : [gs.lbj, gs.ubj, gs.tro, gs.tri, gs.shkL, gs.shkU, gs.lcaF, gs.lcaR, gs.ucaF, gs.ucaR]).forEach((p) => { const q = P(p); ctx.beginPath(); ctx.arc(q[0], q[1], 3.5, 0, 7); ctx.strokeStyle = gc; ctx.lineWidth = 1.25; ctx.stroke(); });
  }

  const ring = (key, strong) => {
    const p = P(pointIn(s, key));
    ctx.beginPath(); ctx.arc(p[0], p[1], strong ? 8 : 7, 0, 7);
    ctx.strokeStyle = strong ? C.accent : alpha(C.ink, 0.45); ctx.lineWidth = strong ? 2.5 : 1.5; ctx.stroke();
    if (!strong) return;
    const q = pointIn({ ...g.pts, wc: g.wc }, key), txt = `X ${fmt(q[0], 2)}  Z ${fmt(q[2], 2)}`;
    ctx.font = font(C); const tw = ctx.measureText(txt).width;
    const lx = Math.min(p[0] + 12, w - tw - 10), ly = Math.max(p[1] - 22, 4);
    ctx.fillStyle = alpha(C.surface, 0.92); ctx.fillRect(lx - 4, ly - 2, tw + 8, 18);
    ctx.fillStyle = C.ink; ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.fillText(txt, lx, ly + 1);
  };
  // a pair selection highlights both pivots
  if (hover && !overlaps(hover, sel)) handlesFor(s, true).filter((k) => overlaps(k, hover)).forEach((k) => ring(k, false));
  if (sel) handlesFor(s, true).filter((k) => overlaps(k, sel)).forEach((k) => ring(k, true));

  ctx.font = font(C, 'small', 600); ctx.fillStyle = C.muted; ctx.textBaseline = 'bottom';
  ctx.textAlign = 'left'; ctx.fillText('Front', 8, floor - 6);
  ctx.textAlign = 'right'; ctx.fillText('Rear', w - 8, floor - 6);
  const sb0 = [8, h - 6], sb1 = [8 + 6 * sc, h - 6];
  line(sb0, sb1, C['ink-2'], 1.5);
  ctx.font = font(C); ctx.fillStyle = C['ink-2']; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
  ctx.fillText('6 in', sb1[0] + 6, h - 1);
  return xf;
}

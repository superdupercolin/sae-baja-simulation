// Front view of one axle: both corners, frame, tires, shock and the roll center construction.
// For editing it can also draw a baseline design as a dashed ghost and highlight the selected point.
import { handlesFor, overlaps, pointIn } from '../editPoints.js';
import { fmt } from '../format.js';
import { mir, rollCenter, tireRect } from '../geometry.js';
import { modelMembers } from '../suspensionModel.js';
import { font, alpha, fitCanvas, ground, pen, zoomed, ZOOM_RESET } from './canvas.js';

export function drawShock2D(ctx, top, bot, curLen, g, sc, C) {
  const comp = g.shock.ext - g.shock.stroke, bodyLen = Math.max(1, comp - 1.4);
  const dx = bot[0] - top[0], dy = bot[1] - top[1];
  const frac = Math.min(1, bodyLen / Math.max(curLen, 1e-6));
  const mid = [top[0] + dx * frac, top[1] + dy * frac];
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(mid[0], mid[1]); ctx.lineTo(bot[0], bot[1]); ctx.strokeStyle = C.shaft; ctx.lineWidth = Math.max(2, sc * 0.32); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(top[0], top[1]); ctx.lineTo(mid[0], mid[1]); ctx.strokeStyle = C.shock; ctx.lineWidth = Math.max(5, sc * 1.0); ctx.stroke();
  [top, bot].forEach((p) => { ctx.beginPath(); ctx.arc(p[0], p[1], 4.5, 0, 7); ctx.fillStyle = C.surface; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = C.shock; ctx.stroke(); });
}

// Screen transform for bounds B in a w × h canvas: screen = (ox + y·sc, oy − z·sc).
export function frontTransform(B, w, h) {
  const pad = 14, side = 52;   // side: the viewer's rail (components/viewer) stands clear of the wheels
  const sc = Math.min((w - 2 * side) / (2 * B.yMax), (h - 2 * pad - 14) / (B.zMax - B.zMin));
  return { sc, ox: w / 2, oy: h - pad - 14 - (-B.zMin) * sc };
}

// Grab handles at the current corner positions: [{ key, side: 'L' | 'R', at: [sx, sy] }].
export function frontHandles(cur, xf) {
  const out = [];
  [['L', cur.L], ['R', cur.R]].forEach(([side, s]) => handlesFor(s, false).forEach((key) => {
    const p = pointIn(s, key);
    out.push({ key, side, at: [xf.ox + p[1] * xf.sc, xf.oy - p[2] * xf.sc] });
  }));
  return out;
}

// B: bounds (both designs combined, so front and rear draw at one scale). Optional: ghost = baseline corner
// states { L, R }; sel / hover = selected and hovered selection keys; xf = a fixed transform (held during a drag);
// zoom = the viewer's { z, px, py }. Returns the transform used.
export function drawFrontView(cv, { g, cur, B, showRC, C, ghost, ghostG, sel, hover, xf: xfFixed, zoom = ZOOM_RESET }) {
  const fit = Math.max(0.5, Math.min(0.75, (B.zMax - B.zMin) / (2 * B.yMax) + 0.1));
  const { ctx, w, h } = fitCanvas(cv, fit, fit + 0.06);
  ctx.clearRect(0, 0, w, h);
  const { line, dot } = pen(ctx, C);
  const xf = xfFixed || zoomed(frontTransform(B, w, h), zoom, w, h), { sc, ox, oy } = xf;
  const P = (p) => [ox + p[1] * sc, oy - p[2] * sc];
  const Q = (yz) => [ox + yz[0] * sc, oy - yz[1] * sc];

  line(Q([0, B.zMin + 0.5]), Q([0, B.zMax - 0.5]), C.line, 1, [4, 4]);
  const sides = [cur.L, cur.R];
  sides.forEach((s) => { const half = g.tireW / 2 + 3.5; ground(ctx, C, Q([s.cp[1] - half, s.cp[2]]), Q([s.cp[1] + half, s.cp[2]]), 1.4 * sc); });

  // frame (schematic): the inner mounts of each side and the shock tops; a trailing arm's are its links' inner ends
  const Lp = g.pts, fw = Math.max(3, sc * 0.9), trailing = cur.L.arch === 'trailing-links';
  const ins = (side) => {
    const m = side < 0 ? mir : (p) => p;
    if (trailing) return { lo: m(Lp.link1I), up: m(Lp.link2I), sh: m(Lp.shkU) };
    return { lo: m([0, (Lp.lcaF[1] + Lp.lcaR[1]) / 2, (Lp.lcaF[2] + Lp.lcaR[2]) / 2]), up: m([0, (Lp.ucaF[1] + Lp.ucaR[1]) / 2, (Lp.ucaF[2] + Lp.ucaR[2]) / 2]), sh: m(Lp.shkU) };
  };
  const iL = ins(1), iR = ins(-1);
  [[iL.lo, iR.lo], [iL.lo, iL.up], [iR.lo, iR.up], [iL.up, iL.sh], [iR.up, iR.sh], [iL.sh, iR.sh], [iL.up, iR.up]].forEach(([a, b]) => line(P(a), P(b), C.frame, fw));

  // tires and rims
  sides.forEach((s) => {
    const r = tireRect(s.wc, s.axis, g.tireDia, g.tireW).map(Q);
    ctx.beginPath(); r.forEach((c, i) => (i ? ctx.lineTo(c[0], c[1]) : ctx.moveTo(c[0], c[1]))); ctx.closePath();
    ctx.fillStyle = alpha(C.tire, 0.10); ctx.fill(); ctx.strokeStyle = alpha(C.tire, 0.55); ctx.lineWidth = 1.5; ctx.lineJoin = 'round'; ctx.stroke();
    const rr = tireRect(s.wc, s.axis, g.rimDia, g.tireW * 0.78).map(Q);
    ctx.beginPath(); rr.forEach((c, i) => (i ? ctx.lineTo(c[0], c[1]) : ctx.moveTo(c[0], c[1]))); ctx.closePath();
    ctx.strokeStyle = alpha(C.tire, 0.35); ctx.lineWidth = 1; ctx.stroke();
  });

  // roll center construction
  if (showRC) {
    const rc = rollCenter(cur.L, cur.R);
    if (rc) {
      [[cur.L, rc.icL], [cur.R, rc.icR]].forEach(([s, ic]) => {
        if (!ic) return;
        if (!trailing) {
          line(Q([s.lbj[1], s.lbj[2]]), Q(ic), alpha(C.muted, 0.7), 1, [3, 4]);
          line(Q([s.ubj[1], s.ubj[2]]), Q(ic), alpha(C.muted, 0.7), 1, [3, 4]);
        }
        line(Q([s.cp[1], s.cp[2]]), Q(ic), alpha(C.axle, 0.65), 1, [5, 4]);
      });
      if (rc.rc) {
        const p = Q(rc.rc);
        if (p[0] > 0 && p[0] < w && p[1] > 0 && p[1] < h) {
          ctx.beginPath(); ctx.moveTo(p[0] - 7, p[1]); ctx.lineTo(p[0] + 7, p[1]); ctx.moveTo(p[0], p[1] - 7); ctx.lineTo(p[0], p[1] + 7);
          ctx.strokeStyle = C.ink; ctx.lineWidth = 1.5; ctx.stroke();
          dot(p, 3.5, C.axle);
          ctx.font = font(C); ctx.fillStyle = C['ink-2']; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
          ctx.fillText('RC ' + fmt(rc.rc[1], 1) + ' in', p[0] + 10, p[1] - 8);
        }
      }
    }
  }

  // arms, upright, tie rod, shock; a trailing arm: the arm filled in the axle's color, its two links, the shock
  if (trailing) sides.forEach((s) => {
    const aw = Math.max(2.5, sc * 0.45), arm = [s.pivot, s.link1O, s.wc, s.link2O].map(P);
    ctx.beginPath(); arm.forEach((c, i) => (i ? ctx.lineTo(c[0], c[1]) : ctx.moveTo(c[0], c[1]))); ctx.closePath();
    ctx.fillStyle = alpha(C.axle, 0.22); ctx.fill();
    [...arm, arm[0]].slice(1).forEach((c, i) => line(arm[i], c, C.axle, Math.max(2.5, sc * 0.45)));
    line(P(s.link1I), P(s.link1O), C.ink, aw); line(P(s.link2I), P(s.link2O), C.ink, aw);
    drawShock2D(ctx, P(s.shkU), P(s.shkL), s.shockLen, g, sc, C);
    [s.link1O, s.link2O, s.pivot].forEach((p) => dot(P(p), 3.2, C.ink));
    [s.link1I, s.link2I].forEach((p) => dot(P(p), 2.6, C['ink-2']));
    dot(P(s.wc), 3, C.axle);
  });
  else sides.forEach((s) => {
    const aw = Math.max(2.5, sc * 0.45);
    line(P(s.lcaF), P(s.lbj), C.ink, aw); line(P(s.lcaR), P(s.lbj), C.ink, aw);
    line(P(s.ucaF), P(s.ubj), C.ink, aw); line(P(s.ucaR), P(s.ubj), C.ink, aw);
    line(P(s.tri), P(s.tro), C['ink-2'], Math.max(1.5, sc * 0.28));
    const kpMid = [(s.lbj[0] + s.ubj[0]) / 2, (s.lbj[1] + s.ubj[1]) / 2, (s.lbj[2] + s.ubj[2]) / 2];
    const a = P(s.lbj), b = P(s.ubj), c = P(s.tro), m = P(s.wc);
    ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.lineTo(m[0], m[1]); ctx.closePath();
    ctx.fillStyle = alpha(C.axle, 0.22); ctx.fill();
    line(a, b, C.axle, Math.max(3, sc * 0.6)); line(P(kpMid), m, C.axle, Math.max(2.5, sc * 0.45));
    line(c, P([s.tro[0], (s.lbj[1] + s.ubj[1]) / 2, s.tro[2]]), C.axle, 1.5);
    drawShock2D(ctx, P(s.shkU), P(s.shkL), s.shockLen, g, sc, C);
    [s.lbj, s.ubj, s.tro].forEach((p) => dot(P(p), 3.2, C.ink));
    [s.lcaF, s.ucaF, s.tri].forEach((p) => dot(P(p), 2.6, C['ink-2']));
    dot(m, 3, C.axle);
  });

  // baseline ghost, drawn over the design so it shows where they overlap: dashed linkage, tire outline and
  // hollow markers at its points
  if (ghost) {
    const gc = alpha(C.muted, 0.95), gw = 1.75, dash = [5, 3];
    [ghost.L, ghost.R].forEach((s) => {
      const r = tireRect(s.wc, s.axis, ghostG.tireDia, ghostG.tireW).map(Q);
      ctx.beginPath(); r.forEach((c, i) => (i ? ctx.lineTo(c[0], c[1]) : ctx.moveTo(c[0], c[1]))); ctx.closePath();
      ctx.strokeStyle = alpha(C.muted, 0.75); ctx.lineWidth = 1.25; ctx.setLineDash(dash); ctx.stroke(); ctx.setLineDash([]);
      // a trailing arm (a compared car's rear): its arm, lateral links and shock (lib/suspensionModel modelMembers)
      const members = s.arch === 'trailing-links' ? modelMembers(s, s).map((m) => m.points) : null;
      (members ? members.flatMap((pts) => pts.slice(1).map((p, i) => [pts[i], p]))
        : [[s.lcaF, s.lbj], [s.lcaR, s.lbj], [s.ucaF, s.ubj], [s.ucaR, s.ubj], [s.lbj, s.ubj], [s.tri, s.tro], [s.shkL, s.shkU]])
        .forEach(([a, b]) => line(P(a), P(b), gc, gw, dash));
      (members ? [...new Set(members.flat())] : [s.lbj, s.ubj, s.tro, s.tri, s.shkL, s.shkU, s.lcaF, s.ucaF]).forEach((p) => { const q = P(p); ctx.beginPath(); ctx.arc(q[0], q[1], 3.5, 0, 7); ctx.strokeStyle = gc; ctx.lineWidth = 1.25; ctx.stroke(); });
    });
  }

  // hover and selection rings, with the selected point's coordinates
  const ring = (key, strong) => {
    [cur.L, cur.R].forEach((s, i) => {
      const p = P(pointIn(s, key));
      ctx.beginPath(); ctx.arc(p[0], p[1], strong ? 8 : 7, 0, 7);
      ctx.strokeStyle = strong ? C.accent : alpha(C.ink, 0.45); ctx.lineWidth = strong ? 2.5 : 1.5; ctx.stroke();
      if (strong && i === 0) {
        const q = pointIn({ ...g.pts, wc: g.wc }, key); // design coordinates
        const txt = `Y ${fmt(q[1], 2)}  Z ${fmt(q[2], 2)}`;
        ctx.font = font(C); const tw = ctx.measureText(txt).width;
        const lx = Math.min(p[0] + 12, w - tw - 10), ly = Math.max(p[1] - 22, 4);
        ctx.fillStyle = alpha(C.surface, 0.92); ctx.fillRect(lx - 4, ly - 2, tw + 8, 18);
        ctx.fillStyle = C.ink; ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.fillText(txt, lx, ly + 1);
      }
    });
  };
  const handleFor = (k) => handlesFor(cur.L, false).find((hk) => overlaps(hk, k));
  if (hover && !overlaps(hover, sel)) ring(handleFor(hover), false);
  if (sel) ring(handleFor(sel), true);

  // labels and scale bar
  ctx.font = font(C, 'small', 600); ctx.fillStyle = C.muted; ctx.textBaseline = 'top'; ctx.textAlign = 'center';
  for (const [name, s] of [['Left', cur.L], ['Right', cur.R]]) { const at = P(s.cp); ctx.fillText(name, at[0], at[1] + 12); }
  const sb0 = [8, h - 10], sb1 = [8 + 12 * sc, h - 10];
  line(sb0, sb1, C['ink-2'], 1.5); line([sb0[0], sb0[1] - 4], [sb0[0], sb0[1] + 2], C['ink-2'], 1.5); line([sb1[0], sb1[1] - 4], [sb1[0], sb1[1] + 2], C['ink-2'], 1.5);
  ctx.font = font(C); ctx.fillStyle = C['ink-2']; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
  ctx.fillText('12 in', sb1[0] + 6, h - 4);
  return xf;
}

// Side view of the whole car: wheels, roll centers, roll axis, CG and its moment arm. Front on the left.
import { fmt } from '../format.js';
import { font, alpha, cgSymbol, fitCanvas, ground, pen, zoomed, ZOOM_RESET } from './canvas.js';
import { drawDriver, drawCGLabel } from './driver.js';

export function drawSideView(cv, { ra, veh, geo, cur, C, driver, zoom = ZOOM_RESET }) {
  const Rf = geo.front.tireDia / 2, Rr = geo.rear.tireDia / 2, R = Math.max(Rf, Rr);
  const xMin = Math.min(-R - 6, ...(driver?.bounds.map(p => p[0] - 4) || [])), xMax = Math.max(veh.wb + R + 6, ...(driver?.bounds.map(p => p[0] + 4) || []));
  const zMax = Math.max(veh.cgh + 6, 2 * R + 10, ...(driver?.bounds.map(p => p[2] + 4) || []));
  const zMin = Math.min(0, ...(driver?.bounds.map(p => p[2] - 2) || []));
  const rat = Math.max(0.36, Math.min(0.7, (zMax - zMin + 2) / (xMax - xMin) + 0.1));
  const { ctx, w, h } = fitCanvas(cv, rat, rat);
  ctx.clearRect(0, 0, w, h);
  const { line, dot } = pen(ctx, C);
  const pad = 12, foot = 34;
  const fit = Math.min((w - 2 * pad) / (xMax - xMin), (h - pad - foot) / (zMax - zMin + 2));
  const { sc, ox, oy } = zoomed({ sc: fit, ox: (w - (xMax - xMin) * fit) / 2, oy: h - foot }, zoom, w, h);
  const S = (x, z) => [ox + (xMax - x) * sc, oy - (z - zMin) * sc];

  ground(ctx, C, S(xMax, 0), S(xMin, 0), 3 * sc);
  // wheels at their current height (body-fixed frame)
  [['front', veh.wb, Rf], ['rear', 0, Rr]].forEach(([ax, x, r]) => {
    const z = cur[ax].L.wc[2], c = S(x, z);
    ctx.beginPath(); ctx.arc(c[0], c[1], r * sc, 0, 7); ctx.fillStyle = alpha(C.tire, 0.06); ctx.fill(); ctx.strokeStyle = alpha(C.tire, 0.55); ctx.lineWidth = 1.5; ctx.stroke();
    ctx.beginPath(); ctx.arc(c[0], c[1], geo[ax].rimDia / 2 * sc, 0, 7); ctx.strokeStyle = alpha(C.tire, 0.3); ctx.lineWidth = 1; ctx.stroke();
    dot(c, 2.5, C[ax]);
  });
  ctx.font = font(C); ctx.textBaseline = 'top'; ctx.fillStyle = C['ink-2']; ctx.textAlign = 'center';
  const fa = S(veh.wb, 0), ra0 = S(0, 0);
  ctx.fillText('Front axle', fa[0], fa[1] + 10); ctx.fillText('Rear axle', ra0[0], ra0[1] + 10);
  ctx.fillStyle = C.muted; ctx.fillText(`${fmt(veh.wb, 1)} in wheelbase`, (fa[0] + ra0[0]) / 2, fa[1] + 10);
  if (driver) {
    drawDriver(ctx, driver, p => S(p[0], p[2]), C);
    drawCGLabel(ctx, S(driver.cg[0], driver.cg[2]), 'Driver CG (est.)', true, C, w, h);
    drawCGLabel(ctx, S(veh.wb * veh.fpct / 100, veh.cgh), 'Whole-car CG', false, C, w, h);
  }
  if (!ra) return;

  // roll axis
  line(S(xMin + 2, ra.zAt(xMin + 2)), S(xMax - 2, ra.zAt(xMax - 2)), C.ink, 1.5, [6, 4]);
  const pf = S(veh.wb, ra.rf[1]), pr = S(0, ra.rr[1]);
  dot(pf, 4.5, C.front); dot(pr, 4.5, C.rear);
  ctx.textBaseline = 'bottom'; ctx.fillStyle = C['ink-2'];
  ctx.textAlign = 'left'; ctx.fillText(`RC ${fmt(ra.rf[1], 1)} in`, pf[0] + 8, pf[1] - 6);
  ctx.textAlign = 'right'; ctx.fillText(`RC ${fmt(ra.rr[1], 1)} in`, pr[0] - 8, pr[1] - 6);
  // CG and moment arm
  const pc = S(ra.xcg, veh.cgh), pa = S(ra.xcg, ra.za);
  line(pa, pc, C['ink-2'], 1); line([pa[0] - 5, pa[1]], [pa[0] + 5, pa[1]], C['ink-2'], 1);
  if (!driver) cgSymbol(ctx, pc, 7, C);
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = C.ink;
  if (!driver) ctx.fillText(`CG ${fmt(veh.cgh, 1)} in`, pc[0] + 12, pc[1]);
  ctx.fillStyle = C['ink-2'];
  if (w >= 480) ctx.fillText(`arm ${fmt(ra.arm, 1)} in`, pc[0] + 8, (pa[1] + pc[1]) / 2 + 4);
  const pl = S(xMax - 3, ra.zAt(xMax - 3));
  ctx.textAlign = 'left'; ctx.fillStyle = C.muted; ctx.textBaseline = 'bottom';
  if (w >= 480) ctx.fillText('roll axis', pl[0], pl[1] - 5);
}

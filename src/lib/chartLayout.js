// Layout for one line chart: plot box, scales, ticks and mark label placement.
// A plot: { minSpan, zero, series:[{name, color, pts, dash?, base?}] (dash: drawn dashed, or a dasharray string; base: a baseline to compare
//   against, dashed and left out of the hover readout; a NaN y is a gap in the line; sfx, dec: this series' own unit and
//   decimals in the readout, for measures in different units that share one scale), marks:[{x,y,color,label,below?}], refs:[{y,color,label,end?}] (horizontal lines; end: label at the right),
//   xRefs:[{x,color,label}] (vertical lines), bands:[{y0,y1,color}] (shaded y ranges), limits:[{y,side,state,label,x0?,x1?}]
//   (a threshold: a dashed line in its status color with the bad side faintly shaded, side 'above' | 'below', across
//   x0..x1 or the whole plot; lib/checks guideLimits) } plus the value format (dec, sign, sfx)
//   and yUnit (the y axis title, when the units alone don't name it).
// A second y axis: plot.right = { yUnit?, zero?, minSpan? } and right: true on the series it scales (marks, refs and
// bands stay on the left); light: true draws a series thin and faint (a secondary line in the color of a main one). Its ticks sit on the left axis's gridlines, as on an engine dyno sheet: the same number of
// steps, each a 1, 2, 2.5 or 5 times a power of ten, the smallest that holds its data.
import { fmt, niceTicks, tickFmt } from './format.js';

// The strip above the plot (the hover value chip, clear of the data) and the x axis labels and title below it.
const HEAD = 26, FOOT = 40, RIGHT = 12;
// Left of the plot: the y tick labels (6 px off the plot, as wide as the widest) and a y axis title on its side, its
// line box (TITLE_W) as far from the labels as the x title's is from the x labels (TITLE_GAP).
const TICK_GAP = 6, TITLE_W = 14, TITLE_GAP = 4, EDGE = 2;
// The width of a tick label at `px` (the chart's labels are --fs-caption, 11 px): figures and the minus sign 0.6 em,
// a decimal point 0.3 em.
export const tickWidth = (text, px = 11) => [...text].reduce((w, ch) => w + (ch === '.' ? 3 : 6) * px / 10, 0);

// cfg: { plot, height (natural plot height), fixedX: [x0, x1], fillH (stretch to this total height, never below natural),
//   yTitle, yTitleR (leave room for the left and right y axis titles), fontPx (the labels' size, default 11) }
export function layoutChart(cfg, W) {
  const pn = cfg.plot;
  const minPh = cfg.height || 140;
  const ph = cfg.fillH ? Math.max(minPh, Math.floor(cfg.fillH) - HEAD - FOOT) : minPh;
  const H = HEAD + ph + FOOT, minH = HEAD + minPh + FOOT;

  let x0 = Infinity, x1 = -Infinity;
  if (cfg.fixedX) [x0, x1] = cfg.fixedX;
  else pn.series.forEach((se) => se.pts.forEach((p) => { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); }));
  if (!isFinite(x0) || x1 - x0 < 1e-9) { x0 = 0; x1 = 1; }
  // the left margin fits the y tick labels, which come from the y range, which may follow the x ticks, which follow
  // the plot width: lay out once with a guess, then again with the margin the y labels need
  // (and the right margin the right axis's labels need)
  const side = (title) => (title ? TITLE_W + TITLE_GAP : 0);
  const first = place(cfg, W, x0, x1, ph, 44 + side(cfg.yTitle), pn.right ? 44 + side(cfg.yTitleR) : RIGHT);
  const labelW = Math.max(...first.yt.ticks.filter((v) => v >= first.y0 && v <= first.y1).map((v) => tickWidth(tickFmt(v, first.yt.step), cfg.fontPx)), 0);
  const L = Math.round(EDGE + side(cfg.yTitle) + labelW + TICK_GAP);
  const labelWR = first.ytr ? Math.max(...first.ytr.ticks.map((v) => tickWidth(first.ytr.text(v), cfg.fontPx)), 0) : 0;
  const Rm = first.ytr ? Math.round(TICK_GAP + labelWR + side(cfg.yTitleR) + EDGE) : RIGHT;
  const done = place(cfg, W, x0, x1, ph, L, Rm);
  return { ...done, H, minH, yTitleX: L - TICK_GAP - labelW - TITLE_GAP - TITLE_W / 2,
    yTitleXR: done.R + TICK_GAP + labelWR + TITLE_GAP + TITLE_W / 2 };
}

// The smallest 1, 2, 2.5 or 5 times a power of ten at least x; its decimals as a tick label needs them.
const NICE = [1, 2, 2.5, 5, 10];
function niceAtLeast(x) {
  const mag = Math.pow(10, Math.floor(Math.log10(x)));
  return NICE.map((m) => m * mag).find((v) => v >= x * (1 - 1e-9));
}
const decimalsOf = (step) => (String(+step.toFixed(10)).split('.')[1] || '').length;

// The right axis on the left one's gridlines: k steps of a nice size from a multiple of it, covering the data.
function rightScale(pn, ys, vt, Y) {
  const k = vt.length - 1, s = vt[1] - vt[0];
  if (k < 1 || !ys.length) return null;
  let lo = Math.min(...ys, pn.right.zero ? 0 : Infinity), hi = Math.max(...ys, pn.right.zero ? 0 : -Infinity);
  const minSpan = pn.right.minSpan || 1e-6;
  if (hi - lo < minSpan) { const m = (lo + hi) / 2; lo = m - minSpan / 2; hi = m + minSpan / 2; }
  let step = niceAtLeast((hi - lo) / k), start = Math.floor(lo / step) * step;
  while (start + k * step < hi - 1e-9 * step) { step = niceAtLeast(step * 1.0001); start = Math.floor(lo / step) * step; }
  const dec = decimalsOf(step);
  return {
    ticks: vt.map((_, i) => +(start + i * step).toFixed(10)), step, text: (v) => fmt(v, dec, false),
    Y: (v) => Y(vt[0] + (v - start) / step * s),
  };
}

function place(cfg, W, x0, x1, ph, L, Rm = RIGHT) {
  const pn = cfg.plot;
  const pw = W - L - Rm;
  const xt = niceTicks(x0, x1, pw > 420 ? 6 : pw > 200 ? 4 : 3);
  if (!cfg.fixedX) { x0 = Math.min(x0, xt.ticks[0]); x1 = Math.max(x1, xt.ticks[xt.ticks.length - 1]); }

  const T = HEAD, B = T + ph;
  const X = (v) => L + (v - x0) / (x1 - x0) * pw;
  const ys = [], ysR = [];
  pn.series.forEach((se) => se.pts.forEach((p) => { if (p[0] >= x0 - 1e-9 && p[0] <= x1 + 1e-9 && isFinite(p[1])) (se.right && pn.right ? ysR : ys).push(p[1]); }));
  (pn.marks || []).forEach((m) => isFinite(m.y) && ys.push(m.y));
  (pn.refs || []).forEach((m) => isFinite(m.y) && ys.push(m.y));
  (pn.bands || []).forEach((b) => [b.y0, b.y1].forEach((y) => isFinite(y) && ys.push(y)));
  (pn.limits || []).forEach((l) => isFinite(l.y) && ys.push(l.y));
  if (pn.zero) ys.push(0);
  let y0 = Infinity, y1 = -Infinity;
  ys.forEach((y) => { y0 = Math.min(y0, y); y1 = Math.max(y1, y); });
  if (!ys.length) { y0 = 0; y1 = 1; }
  const minSpan = pn.minSpan || 1e-6;
  if (y1 - y0 < minSpan) { const m = (y0 + y1) / 2; y0 = m - minSpan / 2; y1 = m + minSpan / 2; }
  const yp = (y1 - y0) * 0.1; y0 -= yp; y1 += yp;
  const yt = niceTicks(y0, y1, ph >= 150 ? 4 : 3);
  const Y = (v) => T + (1 - (v - y0) / (y1 - y0)) * ph;
  const ytr = pn.right ? rightScale(pn, ysR, yt.ticks.filter((v) => v >= y0 && v <= y1), Y) : null;
  // the scale a series is drawn on
  const Yof = (se) => (se.right && ytr ? ytr.Y : Y);

  // mark labels: above or below the dot, skipping spots that collide with other labels or marks
  const placed = [];
  const labels = [];
  (pn.marks || []).forEach((m) => {
    if (!isFinite(m.y) || !m.label) return;
    const mx = X(m.x), my = Y(m.y);
    const anchor = mx > L + pw - 70 ? 'end' : mx < L + 50 ? 'start' : 'middle';
    const hit = (yy) => placed.some((q) => Math.abs(q.x - mx) < 80 && Math.abs(q.y - yy) < 13)
      || pn.marks.some((o) => o !== m && isFinite(o.y) && Math.abs(X(o.x) - mx) < 40 && Math.abs(Y(o.y) - (yy - 4)) < 9);
    const ly = (m.below ? [my + 18, my - 10] : [my - 10, my + 18]).filter((yy) => yy > T + 8 && yy < B - 2).find((yy) => !hit(yy));
    if (ly === undefined) return;
    placed.push({ x: mx, y: ly });
    labels.push({ x: mx + (anchor === 'end' ? -6 : anchor === 'start' ? 6 : 0), y: ly, anchor, text: m.label });
  });

  return { pn, W, x0, x1, xt, L, R: L + pw, T, B, pw, r: Rm, X, Y, Yof, y0, y1, yt, ytr, labels };
}

// Chart x value under a pointer position, clamped to the x range.
export function xAtPointer(layout, x) {
  if (!layout) return null;
  const t = layout.x0 + (x - layout.L) / (layout.R - layout.L) * (layout.x1 - layout.x0);
  return Math.max(layout.x0, Math.min(layout.x1, t));
}

// Left edge that centers a box of width w on x, kept inside 0..W (centered on the chart when it is wider than that).
export const chipLeft = (x, w, W) => (w >= W ? (W - w) / 2 : Math.max(0, Math.min(W - w, x - w / 2)));

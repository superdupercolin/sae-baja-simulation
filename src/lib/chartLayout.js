// Layout for small-multiple line charts: panel cells, scales, ticks and mark label placement.
// A panel: { title, unit, short, dec, sign, sfx, minSpan, zero, series:[{name, color, pts, dash?}] (dash: a dashed baseline line), marks:[{x,y,color,label}],
//   refs:[{y,color,label,end?}] (horizontal lines; end: label at the right), bands:[{y0,y1,color}] (shaded y ranges) }
import { niceTicks } from './format.js';

export function layoutPanels(cfg, W) {
  const P = cfg.panels;
  const cols = cfg.colsFor ? cfg.colsFor(W) : (W >= 760 && P.length > 1 ? 2 : 1);
  const rows = Math.ceil(P.length / cols);
  const head = cfg.noTitle ? 6 : 20, foot = 24, gapX = cfg.gapX || 30, gapY = 12, l = 44, r = 12;
  const minPh = cfg.ph ? cfg.ph(cols, W) : (cols === 2 ? 170 : 140);
  const heightOf = (p) => rows * (head + p + foot) + (rows - 1) * gapY;
  // fillH: stretch the plots to fill that height, never below the natural plot height
  const ph = cfg.fillH ? Math.max(minPh, Math.floor((cfg.fillH - (rows - 1) * gapY) / rows) - head - foot) : minPh;
  const cellW = (W - gapX * (cols - 1)) / cols, cellH = head + ph + foot, H = heightOf(ph), minH = heightOf(minPh);

  let x0 = Infinity, x1 = -Infinity;
  if (cfg.fixedX) [x0, x1] = cfg.fixedX;
  else P.forEach((pn) => pn.series.forEach((se) => se.pts.forEach((p) => { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); })));
  if (!isFinite(x0) || x1 - x0 < 1e-9) { x0 = 0; x1 = 1; }
  const pw = cellW - l - r;
  const xt = niceTicks(x0, x1, pw > 420 ? 6 : pw > 200 ? 4 : 3);
  if (!cfg.fixedX) { x0 = Math.min(x0, xt.ticks[0]); x1 = Math.max(x1, xt.ticks[xt.ticks.length - 1]); }

  const cells = P.map((pn, i) => {
    const col = i % cols, row = Math.floor(i / cols);
    const cx = col * (cellW + gapX), cy = row * (cellH + gapY);
    const L = cx + l, T = cy + head, B = T + ph;
    const X = (v) => L + (v - x0) / (x1 - x0) * pw;
    const ys = [];
    pn.series.forEach((se) => se.pts.forEach((p) => { if (p[0] >= x0 - 1e-9 && p[0] <= x1 + 1e-9 && isFinite(p[1])) ys.push(p[1]); }));
    (pn.marks || []).forEach((m) => isFinite(m.y) && ys.push(m.y));
    (pn.refs || []).forEach((m) => isFinite(m.y) && ys.push(m.y));
    (pn.bands || []).forEach((b) => [b.y0, b.y1].forEach((y) => isFinite(y) && ys.push(y)));
    if (pn.zero) ys.push(0);
    let y0 = ys.length ? Math.min(...ys) : 0, y1 = ys.length ? Math.max(...ys) : 1;
    if (y1 - y0 < pn.minSpan) { const m = (y0 + y1) / 2; y0 = m - pn.minSpan / 2; y1 = m + pn.minSpan / 2; }
    const yp = (y1 - y0) * 0.1; y0 -= yp; y1 += yp;
    const yt = niceTicks(y0, y1, ph >= 150 ? 4 : 3);
    const Y = (v) => T + (1 - (v - y0) / (y1 - y0)) * ph;
    const showUnit = cellW >= pn.title.length * 8 + pn.unit.length * 6 + 20;

    // mark labels: above or below the dot, skipping spots that collide with other labels or marks
    const placed = [];
    const labels = [];
    (pn.marks || []).forEach((m) => {
      if (!isFinite(m.y) || !m.label) return;
      const mx = X(m.x), my = Y(m.y);
      const anchor = mx > L + pw - 70 ? 'end' : mx < L + 50 ? 'start' : 'middle';
      const hit = (yy) => placed.some((q) => Math.abs(q.x - mx) < 80 && Math.abs(q.y - yy) < 13)
        || pn.marks.some((o) => o !== m && isFinite(o.y) && Math.abs(X(o.x) - mx) < 40 && Math.abs(Y(o.y) - (yy - 4)) < 9);
      const ly = [my - 10, my + 18].filter((yy) => yy > T + 8 && yy < B - 2).find((yy) => !hit(yy));
      if (ly === undefined) return;
      placed.push({ x: mx, y: ly });
      labels.push({ x: mx + (anchor === 'end' ? -6 : anchor === 'start' ? 6 : 0), y: ly, anchor, text: m.label });
    });

    return { pn, cx, cy, L, R: L + pw, T, B, pw, X, Y, y0, y1, yt, showUnit, labels };
  });
  return { W, H, minH, x0, x1, xt, cells, r };
}

// Chart x value under a pointer position, clamped to the x range.
export function xAtPointer(layout, x, y) {
  if (!layout || !layout.cells.length) return null;
  const cell = layout.cells.find((c) => x >= c.L - 20 && x <= c.R + 20 && y >= c.cy && y <= c.B + 26)
    || layout.cells.reduce((a, c) => (Math.abs(x - (c.L + c.R) / 2) < Math.abs(x - (a.L + a.R) / 2) ? c : a));
  const t = layout.x0 + (x - cell.L) / (cell.R - cell.L) * (layout.x1 - layout.x0);
  return Math.max(layout.x0, Math.min(layout.x1, t));
}

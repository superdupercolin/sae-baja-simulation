import { useMemo, useRef } from 'react';
import { useElementSize, useElementWidth } from '../../hooks/useElementWidth.js';
import { usePalette } from '../../hooks/useTheme.js';
import { beltRadii, sheaveRadii } from '../../lib/driveSims.js';
import { fixed as f } from '../../lib/format.js';

// The gearbox seen from the side, shafts into the page, laid out along one line: (engine, CVT,) the gear stages, (the
// driven wheel). Gear pitch circles share one millimeter scale; the engine, CVT and wheel are schematic and sized to
// the gears. The CVT is its two pulleys (fixed outlines) and the belt at the pitch radii of one ratio (lib/driveSims
// beltRadii): `ratio` is the ratio to draw, a run's at the playback time, and the lowest ratio without one. Text and strokes keep one screen size whatever the gears' size (k: millimeters per screen pixel, set on
// the svg as --k for the stylesheet). Labels sit in rows above and below the drawing, pushed apart so none overlap,
// with a leader to their circle; stage center distances get their own row under everything.
// fit: drawn inside a box (.drive-gear-fit) that the page sizes, e.g. a tile stretched to a row of charts beside it,
// at the scale that fits both its width and its height, text still at its screen size.
// Labels are --fs-small (styles/tokens.css; `font`, in screen px): CHAR is a character's width in ems.
const PAD = 6, MAX_H = 440, CHAR = 0.55, GAP = 10;
const CVT_CENTER = 1.05; // CVT center distance over the largest gear radius

// Spread labels ({x, w}) along a row so neighbors keep GAP pixels apart, inside lo..hi where they fit.
function spread(items, lo, hi, k) {
  const row = [...items].sort((a, b) => a.x - b.x), g = GAP * k;
  row.forEach((it, i) => { it.lx = Math.max(it.x, lo + it.w / 2, i ? row[i - 1].lx + (row[i - 1].w + it.w) / 2 + g : -Infinity); });
  for (let i = row.length - 1; i >= 0; i--) {
    const right = i < row.length - 1 ? row[i + 1].lx - (row[i + 1].w + row[i].w) / 2 - g : hi - row[i].w / 2;
    row[i].lx = Math.min(row[i].lx, right);
  }
  return row;
}

// A closed belt around a pulley of radius a at x0 and one of radius b at x1; lean: beltRadii's.
function beltPath(x0, x1, a, b, lean) {
  const sin = Math.sin(lean), cos = Math.cos(lean);
  const p = (x, r, s) => `${x - r * sin} ${s * r * cos}`;
  return `M${p(x0, a, -1)} L${p(x1, b, -1)} A${b} ${b} 0 ${lean > 0 ? 1 : 0} 1 ${p(x1, b, 1)} L${p(x0, a, 1)} A${a} ${a} 0 ${lean < 0 ? 1 : 0} 1 ${p(x0, a, -1)} Z`;
}

// Everything in millimeters, for a given scale k. live: the CVT's label is one ratio, not the range.
function layout(box, c, context, k, live, font) {
  const gears = box.gears, pos = [0];
  gears.forEach(g => pos.push(pos.at(-1) + g.center));
  const R = Math.max(...gears.map(g => Math.max(g.outerP, g.outerG) / 2));
  const gap = Math.max(0.3 * R, 16 * k);
  let x0 = Math.min(...gears.flatMap((g, i) => [pos[i] - g.outerP / 2, pos[i + 1] - g.outerG / 2]));
  let x1 = Math.max(...gears.flatMap((g, i) => [pos[i] + g.outerP / 2, pos[i + 1] + g.outerG / 2]));
  const below = [], above = [];
  const tw = text => text.length * CHAR * font * k;
  const label = (row, text, x, y, key) => row.push({ text, x, w: tw(text), ty: y, key });
  gears.forEach((g, i) => {
    const row = i % 2 ? below : above, s = i % 2 ? 1 : -1;
    label(row, `${g.p}T, Ø${f(g.dp, 0)}`, pos[i], s * g.dp / 2);
    label(row, `${g.g}T, Ø${f(g.dg, 0)}`, pos[i + 1], s * g.dg / 2);
  });
  let ctx = null;
  if (context) {
    const pinion = gears[0].dp / 2, out = pos.at(-1), outR = gears.at(-1).dg / 2;
    const rw = R, xw = x1 + gap * 1.5 + rw;
    if (c.cvt) {
      // pulleys big enough for the belt anywhere in the ratio range, one center distance apart
      const center = CVT_CENTER * R, sheave = sheaveRadii(c.low, c.high);
      const rd = sheave.secondary * center, re = sheave.primary * center, xd = x0 - gap - rd, xe = xd - center;
      ctx = { cvt: true, xd, rd, xe, re, center, link: [xd + rd, -pinion] };
      label(below, 'Engine', xe, re);
      // a live ratio is always this wide, so the labels hold still while it changes
      label(below, live ? `CVT ${f(c.low, 2)}:1` : `CVT ${f(c.low, 2)}–${f(c.high, 2)}:1`, xd, rd, 'cvt');
      x0 = xe - re;
    } else {
      const w = 0.9 * R, h = 0.6 * R, xe = x0 - gap * 1.5 - w / 2;
      ctx = { cvt: false, xe, w, h, link: [xe + w / 2, -pinion] };
      label(below, 'Engine', xe, h / 2);
      label(above, 'Fixed coupling', (xe + w / 2 + pos[0] - pinion) / 2, 0);
      x0 = xe - w / 2;
    }
    Object.assign(ctx, { xw, rw, out: [out + outR, xw - rw] });
    label(below, 'Driven wheel', xw, rw);
    x1 = xw + rw;
  }
  const top = Math.max(R, ctx ? ctx.rw : 0);
  // rows: labels above (text baseline), labels below, then the center distances
  const yA = -top - 12 * k, yB = top + 26 * k;
  const yD = (below.length ? yB : top) + 16 * k;
  const dims = gears.map((g, i) => ({ text: `${f(g.center)} mm`, x: (pos[i] + pos[i + 1]) / 2, w: tw(`${f(g.center)} mm`), a: pos[i], b: pos[i + 1] }));
  spread(above, x0, x1, k); spread(below, x0, x1, k); spread(dims, x0, x1, k);
  const all = [...above, ...below, ...dims];
  const lo = Math.min(x0, ...all.map(l => l.lx - l.w / 2)) - PAD * k, hi = Math.max(x1, ...all.map(l => l.lx + l.w / 2)) + PAD * k;
  const vy0 = (above.length ? yA - font * k : -top) - PAD * k, vy1 = yD + 18 * k + PAD * k;
  return { gears, pos, ctx, above, below, dims, yA, yB, yD, vb: [lo, vy0, hi - lo, vy1 - vy0] };
}

export function diagramName({ gears }, c, showDrivetrain) {
  return showDrivetrain ? `Drivetrain layout: engine, ${c.cvt ? 'CVT' : 'fixed coupling'}, ${gears.length}-stage gearbox and driven wheels` : 'Gearbox pitch circles drawn to a common millimeter scale';
}

export function GearDiagram({ box, c, showDrivetrain = false, ratio, fit = false }) {
  const ref = useRef(null), fitRef = useRef(null);
  const own = useElementWidth(ref), area = useElementSize(fitRef);
  const width = (fit ? area.width : own) || 600, maxH = (fit && area.height) || MAX_H;
  const live = Number.isFinite(ratio);
  const font = usePalette().fs.small;
  const { L, k } = useMemo(() => {
    // the scale that fills the width; if that is taller than maxH, the scale that fits the height instead
    let k = 1;
    for (let i = 0; i < 3; i++) {
      const L = layout(box, c, showDrivetrain, k, live, font);
      k = Math.max(L.vb[2] / width, L.vb[3] / maxH);
    }
    return { L: layout(box, c, showDrivetrain, k, live, font), k };
  }, [box, c, showDrivetrain, width, maxH, live, font]);
  const { gears, pos, ctx } = L;
  const belt = ctx?.cvt ? beltRadii(live ? ratio : c.low) : null;
  const leader = (l, s) => {
    const y0 = s < 0 ? L.yA + 4 * k : L.yB - font * k, y1 = l.ty + s * 3 * k;
    return Math.abs(y1 - y0) > 4 * k ? <line className="drive-leader" x1={l.lx} y1={y0} x2={l.x} y2={y1} /> : null;
  };
  const svg = <svg ref={ref} className={`drive-gear-svg${showDrivetrain ? ' drive-diagram--context' : ''}`} viewBox={L.vb.join(' ')} style={{ '--k': k }} role="img"
    aria-label={diagramName(box, c, showDrivetrain)}>
    {ctx && <g className="drive-context">
      <path className="drive-connection" d={`M${ctx.link[0]} 0 H${ctx.link[1]} M${ctx.out[0]} 0 H${ctx.out[1]}`} />
      {ctx.cvt ? <>
        <circle className="drive-context-pulley" cx={ctx.xe} cy="0" r={ctx.re} />
        <circle className="drive-context-pulley" cx={ctx.xd} cy="0" r={ctx.rd} />
        <path className="drive-context-belt" d={beltPath(ctx.xe, ctx.xd, belt.primary * ctx.center, belt.secondary * ctx.center, belt.lean)} />
        <circle className="drive-hub" cx={ctx.xe} cy="0" r={3 * k} /><circle className="drive-hub" cx={ctx.xd} cy="0" r={3 * k} />
      </> : <rect className="drive-context-engine" x={ctx.xe - ctx.w / 2} y={-ctx.h / 2} width={ctx.w} height={ctx.h} rx={ctx.h * 0.15} />}
      <g className="drive-context-wheel" transform={`translate(${ctx.xw} 0)`}>
        <circle className="drive-tire" r={ctx.rw * 0.8} strokeWidth={ctx.rw * 0.4} />
        <circle className="drive-rim" r={ctx.rw * 0.6} />
        <circle className="drive-rim" r={ctx.rw * 0.22} />
        {[0, 1, 2, 3].map(i => <circle key={i} className="drive-hub" r={ctx.rw * 0.045} cx={Math.cos(i * Math.PI / 2 + Math.PI / 4) * ctx.rw * 0.13} cy={Math.sin(i * Math.PI / 2 + Math.PI / 4) * ctx.rw * 0.13} />)}
      </g>
    </g>}
    {gears.map((g, i) => <g key={i} className={`drive-stage-${i}`}>
      {[[pos[i], g.dp], [pos[i + 1], g.dg]].map(([x, d], j) => <g key={j}>
        <circle className={i ? 'drive-gear drive-gear--behind' : 'drive-gear'} cx={x} cy="0" r={d / 2} />
        <circle className="drive-hub" cx={x} cy="0" r={3 * k} />
      </g>)}
      <path className="drive-dim" d={`M${pos[i]} ${L.yD - 4 * k} v${8 * k} M${pos[i]} ${L.yD} H${pos[i + 1]} M${pos[i + 1]} ${L.yD - 4 * k} v${8 * k}`} />
    </g>)}
    {L.above.map(l => <g key={`a${l.text}${l.x}`}>{leader(l, -1)}<text x={l.lx} y={L.yA} textAnchor="middle">{l.text}</text></g>)}
    {L.below.map(l => <g key={`b${l.text}${l.x}`}>{leader(l, 1)}<text x={l.lx} y={L.yB} textAnchor="middle">{live && l.key === 'cvt' ? `CVT ${f(ratio, 2)}:1` : l.text}</text></g>)}
    {L.dims.map(l => <text key={`d${l.a}`} x={l.lx} y={L.yD + 15 * k} textAnchor="middle">{l.text}</text>)}
  </svg>;
  return fit ? <div ref={fitRef} className="drive-gear-fit">{svg}</div> : svg;
}

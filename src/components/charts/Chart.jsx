// The one line chart (SVG): a single plot of a few series over a shared x, with reference lines, bands and marks.
// Small multiples are several of these in tiles; pass them the same hoverX / onHoverX to link their crosshairs.
// Hover (or focus and the arrow keys) reads every series at the crosshair as a chip in the strip above the plot and the
// x value as a chip on the axis, so nothing covers the data. Optional drag-to-scrub and a playback cursor.
// fill: grow the plot to the height the chart is given (e.g. a stretched tile), never below its natural height.
// Axis titles: the y unit reads up the left edge, centered on the plot (plot.yUnit, else the readout's units: sfx, or
// each series' own); the x quantity and unit, "Time (s)", is centered under the tick labels (xLabel, xUnit).
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useElementSize } from '../../hooks/useElementWidth.js';
import { usePalette } from '../../hooks/useTheme.js';
import { chipLeft, layoutChart, xAtPointer } from '../../lib/chartLayout.js';
import { fmt, tickFmt } from '../../lib/format.js';
import { interp } from '../../lib/geometry.js';

const num = { fontVariantNumeric: 'tabular-nums' };
const has = (x) => x !== null && x !== undefined;
// the y axis title: the plot's own, else its units as the readout shows them ('°' reads as deg)
const unitWord = (u) => (u || '').trim().replace(/^°$/, 'deg');
const yTitleOf = (plot) => plot.yUnit ?? [...new Set(plot.series.filter((se) => !se.base).map((se) => unitWord(se.sfx ?? plot.sfx)))].filter(Boolean).join(', ');

export function Chart({ plot, label, xLabel, xUnit = '', xZero, fixedX, height, fill, xFmt, onScrub, cursorX, hoverX, onHoverX }) {
  const wrapRef = useRef(null);
  const svgRef = useRef(null);
  const valRef = useRef(null);
  const xRef = useRef(null);
  const { width: W, height: Hbox } = useElementSize(wrapRef);
  const fillH = fill ? Hbox : 0;
  const C = usePalette();
  const drag = useRef(false);

  // the crosshair: this chart's own, or the one shared with its neighbors
  const [own, setOwn] = useState(null);
  const linked = hoverX !== undefined;
  const hx = linked ? hoverX : own;
  const setHover = (x) => { if (!linked) setOwn(x); onHoverX?.(x); };

  const yTitle = useMemo(() => yTitleOf(plot), [plot]);
  const layout = useMemo(() => (W > 0 ? layoutChart({ plot, height, fixedX, fillH, yTitle: !!yTitle }, W) : null), [plot, W, height, fixedX, fillH, yTitle]);

  const at = (e) => xAtPointer(layout, e.clientX - svgRef.current.getBoundingClientRect().left);
  const onMove = (e) => {
    const x = at(e);
    setHover(x);
    if (drag.current && onScrub) onScrub(x);
  };
  const onDown = (e) => {
    if (!onScrub) return;
    const x = at(e);
    drag.current = true; setHover(x); onScrub(x);
  };
  useEffect(() => {
    const up = () => { drag.current = false; };
    window.addEventListener('pointerup', up);
    return () => window.removeEventListener('pointerup', up);
  }, []);

  // keyboard: focus shows the readout where the chart already points, the arrow keys move it
  const home = () => (has(cursorX) ? cursorX : plot.marks?.find((m) => isFinite(m.x))?.x ?? layout.x0);
  const onKey = (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const step = (layout.x1 - layout.x0) / 100 * (e.key === 'ArrowRight' ? 1 : -1);
    setHover(Math.max(layout.x0, Math.min(layout.x1, (has(hx) ? hx : home()) + step)));
  };

  const on = has(hx) && layout && hx >= layout.x0 && hx <= layout.x1;
  const read = on ? plot.series.filter((se) => !se.base) : [];
  // a unit symbol stays on each number (−2.4°); a unit word is said once after the last (174 125 lb);
  // series in different units on one scale carry their own (se.sfx, se.dec: 18.4 N·m 8.17 hp)
  const sfx = plot.sfx || '', each = sfx.startsWith(' ') ? '' : sfx;
  const perSeries = read.some((se) => se.sfx !== undefined);
  const xText = !on ? '' : xFmt ? xFmt(hx) : `${fmt(hx, layout.xt.step >= 10 ? 0 : layout.xt.step >= 1 ? 1 : 2)}${xUnit ? ' ' + xUnit : ''}`;

  // center both chips on the crosshair, inside the chart
  useLayoutEffect(() => {
    if (!on) return;
    const px = layout.X(hx);
    [valRef.current, xRef.current].forEach((el) => { if (el) el.style.left = chipLeft(px, el.offsetWidth, layout.W) + 'px'; });
  });

  return (
    <div className={fill ? 'chart chart--fill' : 'chart'} ref={wrapRef} style={fill && layout ? { minHeight: layout.minH } : undefined}>
      {layout && (
        <svg
          ref={svgRef}
          role="img"
          aria-label={label}
          aria-keyshortcuts="ArrowLeft ArrowRight"
          tabIndex={0}
          viewBox={`0 0 ${layout.W} ${layout.H}`}
          style={{ height: layout.H }}
          className={onScrub ? 'chart__svg chart__svg--scrub' : 'chart__svg'}
          onPointerMove={onMove}
          onPointerDown={onDown}
          onPointerLeave={() => { setHover(null); drag.current = false; }}
          onFocus={(e) => { if (e.currentTarget.matches(':focus-visible')) setHover(home()); }}
          onBlur={() => setHover(null)}
          onKeyDown={onKey}
        >
          <Plot layout={layout} C={C} xZero={xZero} xTitle={xLabel && xUnit ? `${xLabel} (${xUnit})` : xLabel || xUnit} yTitle={yTitle} />
          {on && (
            <g>
              <line x1={layout.X(hx)} x2={layout.X(hx)} y1={layout.T} y2={layout.B} stroke={C['ink-2']} strokeWidth="1" />
              {read.map((se) => { const v = interp(se.pts, hx); return v !== null && isFinite(v) ? <circle key={se.name} cx={layout.X(hx)} cy={layout.Y(v)} r="4" fill={se.color} stroke={C.surface} strokeWidth="2" /> : null; })}
            </g>
          )}
          {has(cursorX) && cursorX >= layout.x0 && cursorX <= layout.x1 && <line x1={layout.X(cursorX)} x2={layout.X(cursorX)} y1={layout.T} y2={layout.B} stroke={C.shock} strokeWidth="2" />}
        </svg>
      )}
      {on && (
        <>
          <div className="chart__chip" ref={valRef}>
            {read.map((se) => (
              <span className="chart__val" key={se.name} title={se.name}>
                <i className={se.dash ? 'chart__key chart__key--dash' : 'chart__key'} style={{ color: se.color }} />
                {fmt(interp(se.pts, hx), se.dec ?? plot.dec ?? 2, plot.sign)}{perSeries ? se.sfx ?? '' : each}
              </span>
            ))}
            {!perSeries && !each && sfx && <span className="chart__unit">{sfx.trim()}</span>}
          </div>
          <div className="chart__chip chart__chip--x" ref={xRef} style={{ top: layout.B + 3 }}>{xText}</div>
        </>
      )}
    </div>
  );
}

// Everything that does not follow the pointer or the playback cursor: grid, axes, reference lines, bands, series, marks.
const Plot = memo(function Plot({ layout, C, xZero, xTitle, yTitle }) {
  const { pn, L, T, B, pw, r, X, Y, y0, y1, yt, labels, xt, x0, x1, yTitleX } = layout;
  const lastTick = xt.ticks[xt.ticks.length - 1];
  return (
    <g>
      {/* the y title reads up the left edge, centered on the plot; the x title is centered under it */}
      {yTitle && <text className="chart__axis-title" transform={`translate(${yTitleX} ${(T + B) / 2}) rotate(-90)`} textAnchor="middle" dominantBaseline="middle">{yTitle}</text>}
      {xTitle && <text className="chart__axis-title" x={L + pw / 2} y={B + 34} textAnchor="middle">{xTitle}</text>}
      {yt.ticks.filter((v) => v >= y0 && v <= y1).map((v) => (
        <g key={`y${v}`}>
          <line x1={L} x2={L + pw} y1={Y(v)} y2={Y(v)} stroke={Math.abs(v) < 1e-9 && pn.zero !== false ? C.axis : C.line} strokeWidth="1" />
          <text x={L - 6} y={Y(v)} textAnchor="end" dominantBaseline="middle" fontSize="11" fill="var(--ink-2)" style={num}>{tickFmt(v, yt.step)}</text>
        </g>
      ))}
      {xt.ticks.filter((v) => v >= x0 - 1e-9 && v <= x1 + 1e-9).map((v) => {
        const isLast = v === lastTick, anc = isLast && X(v) > L + pw - 30 ? 'end' : 'middle';
        return (
          <g key={`x${v}`}>
            {Math.abs(v) < 1e-9 && xZero && <line x1={X(v)} x2={X(v)} y1={T} y2={B} stroke={C.axis} strokeWidth="1" />}
            <text x={anc === 'end' ? Math.min(X(v) + 8, L + pw + r - 2) : X(v)} y={B + 16} textAnchor={anc} fontSize="11" fill="var(--ink-2)" style={num}>
              {tickFmt(v, xt.step)}
            </text>
          </g>
        );
      })}
      {(pn.bands || []).filter((b) => isFinite(b.y0) && isFinite(b.y1)).map((b, i) => (
        <rect key={`b${i}`} x={L} width={pw} y={Y(Math.max(b.y0, b.y1))} height={Math.abs(Y(b.y0) - Y(b.y1))} fill={b.color} fillOpacity="0.12" />
      ))}
      <line x1={L} x2={L + pw} y1={B} y2={B} stroke={C.axis} strokeWidth="1" />
      {(pn.xRefs || []).filter((rf) => Number.isFinite(rf.x) && rf.x >= x0 && rf.x <= x1).map((rf, i) => (
        <g key={`xr${i}`}>
          <line x1={X(rf.x)} x2={X(rf.x)} y1={T} y2={B} stroke={rf.color || C['ink-2']} strokeWidth="1.25" strokeDasharray="6 3" />
          {rf.label && <text x={X(rf.x) - 6} y={T + 12} textAnchor="end" fontSize="11" fill="var(--ink-2)" style={num}>{rf.label}</text>}
        </g>
      ))}
      {(pn.refs || []).filter((rf) => isFinite(rf.y)).map((rf, i) => (
        <g key={`r${i}`}>
          <line x1={L} x2={L + pw} y1={Y(rf.y)} y2={Y(rf.y)} stroke={rf.color} strokeOpacity="0.7" strokeWidth="1.25" strokeDasharray="6 3" />
          {rf.label && <text x={rf.end ? L + pw - 4 : L + 4} y={Y(rf.y) - 4} textAnchor={rf.end ? 'end' : 'start'} fontSize="10.5" fill="var(--ink-2)">{rf.label}</text>}
        </g>
      ))}
      {pn.series.map((se) => {
        // a missing value (NaN) is a gap in the line
        let pen = false, n = 0, d = '';
        se.pts.forEach((p) => {
          if (!Number.isFinite(p[1])) { pen = false; return; }
          d += (pen ? 'L' : 'M') + X(p[0]).toFixed(1) + ' ' + Y(p[1]).toFixed(1);
          pen = true; n++;
        });
        if (n < 2) return null;
        // a baseline (a compared design or profile) is heavier than a plain dashed series, so it reads in both themes
        const dash = se.dash || se.base;
        return <path key={se.name} d={d} fill="none" stroke={se.color} strokeWidth={se.base ? 2.25 : dash ? 1.5 : 2} strokeDasharray={typeof se.dash === 'string' ? se.dash : dash ? '5 4' : undefined} strokeOpacity={se.base ? 0.95 : dash ? 0.8 : 1} strokeLinejoin="round" strokeLinecap="round" />;
      })}
      {(pn.marks || []).filter((m) => isFinite(m.y)).map((m, i) => <circle key={`m${i}`} cx={X(m.x)} cy={Y(m.y)} r="5" fill={m.color} stroke={C.surface} strokeWidth="2.5" />)}
      {labels.map((lb, i) => <text key={`l${i}`} x={lb.x} y={lb.y} textAnchor={lb.anchor} fontSize="11" fill="var(--ink-2)" style={num}>{lb.text}</text>)}
    </g>
  );
});

// Small-multiple line chart (SVG) with hover readout, optional drag-to-scrub and a playback cursor. fill: grow the
// plots to the height the chart is given (e.g. a stretched tile), never below their natural height.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useElementSize } from '../../hooks/useElementWidth.js';
import { usePalette } from '../../hooks/useTheme.js';
import { layoutPanels, xAtPointer } from '../../lib/chartLayout.js';
import { fmt, tickFmt } from '../../lib/format.js';
import { interp } from '../../lib/geometry.js';

const num = { fontVariantNumeric: 'tabular-nums' };

export function PanelChart({ panels, cols = ['Front', 'Rear'], colColors, xUnit, xZero, fixedX, colsFor, ph, gapX, tipX, onScrub, onHoverX, cursorX, label, noTitle, fill }) {
  const wrapRef = useRef(null);
  const svgRef = useRef(null);
  const tipRef = useRef(null);
  const { width: W, height: Hbox } = useElementSize(wrapRef);
  const fillH = fill ? Hbox : 0;
  const C = usePalette();
  const [hov, setHov] = useState(null);
  const drag = useRef(false);

  const layout = useMemo(() => (W > 0 ? layoutPanels({ panels, colsFor, ph, gapX, fixedX, noTitle, fillH }, W) : null), [panels, W, colsFor, ph, gapX, fixedX, noTitle, fillH]);

  // pointer handling
  const at = (e) => { const r = svgRef.current.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const onMove = (e) => {
    const [x, y] = at(e), hx = xAtPointer(layout, x, y);
    setHov({ x: hx, px: x, py: y });
    if (drag.current && onScrub) onScrub(hx);
    onHoverX?.(hx);
  };
  const onDown = (e) => {
    if (!onScrub) return;
    const [x, y] = at(e), hx = xAtPointer(layout, x, y);
    drag.current = true; setHov({ x: hx, px: x, py: y }); onScrub(hx);
  };
  useEffect(() => {
    const up = () => { drag.current = false; };
    window.addEventListener('pointerup', up);
    return () => window.removeEventListener('pointerup', up);
  }, []);

  // keep the tooltip inside the chart
  useLayoutEffect(() => {
    const tip = tipRef.current;
    if (!tip || !hov || !layout) return;
    const tw = tip.offsetWidth, th = tip.offsetHeight;
    let tx = hov.px + 14;
    if (tx + tw > layout.W - 4) tx = hov.px - tw - 14;
    tip.style.left = Math.max(0, tx) + 'px';
    tip.style.top = Math.max(0, Math.min(hov.py - th / 2, layout.H - th)) + 'px';
  });

  const hovOn = hov && hov.x !== null && hov.x !== undefined;
  return (
    <div className={fill ? 'chart chart--fill' : 'chart'} ref={wrapRef} style={fill && layout ? { minHeight: layout.minH } : undefined}>
      {layout && (
        <svg
          ref={svgRef}
          role="img"
          aria-label={label}
          viewBox={`0 0 ${layout.W} ${layout.H}`}
          style={{ height: layout.H }}
          className={onScrub ? 'chart__svg chart__svg--scrub' : 'chart__svg'}
          onPointerMove={onMove}
          onPointerDown={onDown}
          onPointerLeave={() => { setHov(null); drag.current = false; }}
        >
          {layout.cells.map((c, i) => <Cell key={i} c={c} layout={layout} C={C} noTitle={noTitle} xUnit={xUnit} xZero={xZero} hovX={hovOn ? hov.x : null} cursorX={cursorX} />)}
        </svg>
      )}
      {hovOn && layout && (
        <div className="chart__tip glass glass--strong" ref={tipRef}>
          <b>{tipX(hov.x)}</b>
          <table>
            <thead><tr><td />{cols.map((c, i) => <td key={c}><i style={{ background: colColors[i] }} />{c}</td>)}</tr></thead>
            <tbody>
              {panels.map((pn) => {
                const val = (se) => { const v = interp(se.pts, hov.x); return v === null ? '–' : fmt(v, pn.dec, pn.sign) + pn.sfx; };
                const solo = pn.series.length === 1 && !cols.includes(pn.series[0].name);
                return (
                  <tr key={pn.title}>
                    <td>{pn.title}</td>
                    {solo
                      ? <td colSpan={cols.length}>{val(pn.series[0])}</td>
                      : cols.map((name) => { const se = pn.series.find((x) => x.name === name); return <td key={name}>{se ? val(se) : ''}</td>; })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function Cell({ c, layout, C, xUnit, xZero, hovX, cursorX, noTitle }) {
  const { pn, cx, cy, L, T, B, pw, X, Y, y0, y1, yt, labels } = c;
  const { xt, x0, x1, r } = layout;
  const lastTick = xt.ticks[xt.ticks.length - 1];
  return (
    <g>
      {!noTitle && (
        <text x={cx} y={cy + 13} fontSize="12" fill="var(--ink)">
          <tspan fontWeight="600" fill="var(--ink)" fontSize="13">{pn.title}</tspan>
          {c.showUnit ? <tspan dx="8" fill="var(--ink-2)">{pn.unit}</tspan> : pn.short ? <tspan dx="6" fill="var(--ink-2)">{pn.short}</tspan> : null}
        </text>
      )}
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
              {tickFmt(v, xt.step)}{isLast ? ' ' + xUnit : ''}
            </text>
          </g>
        );
      })}
      {(pn.bands || []).filter((b) => isFinite(b.y0) && isFinite(b.y1)).map((b, i) => (
        <rect key={`b${i}`} x={L} width={pw} y={Y(Math.max(b.y0, b.y1))} height={Math.abs(Y(b.y0) - Y(b.y1))} fill={b.color} fillOpacity="0.12" />
      ))}
      <line x1={L} x2={L + pw} y1={B} y2={B} stroke={C.axis} strokeWidth="1" />
      {(pn.refs || []).filter((rf) => isFinite(rf.y)).map((rf, i) => (
        <g key={`r${i}`}>
          <line x1={L} x2={L + pw} y1={Y(rf.y)} y2={Y(rf.y)} stroke={rf.color} strokeOpacity="0.7" strokeWidth="1.25" strokeDasharray="6 3" />
          {rf.label && <text x={rf.end ? L + pw - 4 : L + 4} y={Y(rf.y) - 4} textAnchor={rf.end ? 'end' : 'start'} fontSize="10.5" fill="var(--ink-2)">{rf.label}</text>}
        </g>
      ))}
      {pn.series.map((se) => {
        const pts = se.pts.filter((p) => isFinite(p[1]));
        if (pts.length < 2) return null;
        return <path key={se.name} d={pts.map((p, j) => (j ? 'L' : 'M') + X(p[0]).toFixed(1) + ' ' + Y(p[1]).toFixed(1)).join(' ')} fill="none" stroke={se.color} strokeWidth={se.dash ? 1.5 : 2} strokeDasharray={se.dash ? '5 4' : undefined} strokeOpacity={se.dash ? 0.8 : 1} strokeLinejoin="round" strokeLinecap="round" />;
      })}
      {(pn.marks || []).filter((m) => isFinite(m.y)).map((m, i) => <circle key={`m${i}`} cx={X(m.x)} cy={Y(m.y)} r="5" fill={m.color} stroke={C.surface} strokeWidth="2.5" />)}
      {labels.map((lb, i) => <text key={`l${i}`} x={lb.x} y={lb.y} textAnchor={lb.anchor} fontSize="11" fill="var(--ink-2)" style={num}>{lb.text}</text>)}
      {hovX !== null && (
        <g>
          <line x1={X(hovX)} x2={X(hovX)} y1={T} y2={B} stroke={C['ink-2']} strokeWidth="1" />
          {pn.series.filter((se) => !se.dash).map((se) => { const v = interp(se.pts, hovX); return v !== null && isFinite(v) ? <circle key={se.name} cx={X(hovX)} cy={Y(v)} r="4" fill={se.color} stroke={C.surface} strokeWidth="2" /> : null; })}
        </g>
      )}
      {cursorX !== null && cursorX !== undefined && cursorX >= x0 && cursorX <= x1 && <line x1={X(cursorX)} x2={X(cursorX)} y1={T} y2={B} stroke={C.shock} strokeWidth="2" />}
    </g>
  );
}

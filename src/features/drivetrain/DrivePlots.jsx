import { useState } from 'react';
import { Chart } from '../../components/charts/Chart.jsx';

// Natural plot height of a drivetrain chart (a stacked pair: each plot about two thirds of it). Charts in a stretched
// row grow from here to fill their tiles.
export const DRIVE_H = 170, DRIVE_STACK_H = 120;
// The Simulation page's eight plots: their least height, for a wide window's rows, which are sized to the window
// (features/sims/simulation.css). Their tiles are otherwise as tall as a DRIVE_H plot's, and the plots fill them.
export const SIM_PLOT_MIN = 80;

// Series keys, drawn like the chart's own hover keys (solid or dashed). A compared profile's lines (see compared)
// get one dotted key, Comparison, with the profile's name as its tooltip.
// noKey: a series left out (a light line keyed by `weights` instead). weights: [{ label, light }], keys for what a
// line's weight means (heavy or light, in the ink color), after the series.
export function DriveLegend({ series, weights }) {
  const own = series.filter(s => !s.base && !s.noKey), other = series.find(s => s.compared);
  return <div className="drive-legend">
    {own.map(s => <span key={s.name}><i className={s.dash ? 'chart__key chart__key--dash' : 'chart__key'} style={{ color: s.color }} />{s.name}</span>)}
    {(weights || []).map(w => <span key={w.label}><i className={`chart__key ${w.light ? 'chart__key--light' : 'chart__key--heavy'}`} style={{ color: 'var(--ink-2)' }} />{w.label}</span>)}
    {other && <span title={other.compared}><i className="chart__key chart__key--dots" style={{ color: 'var(--muted)' }} />Comparison</span>}
  </div>;
}

// The profile shown on the charts (state/overlay, through DriveWorkspace `compared`): each of `own` series' match
// from the compared car, dotted in the same color, under the car's own and left out of the hover readout.
// other: [{ pts }] in the order of own (null entries are skipped).
export const DOTS = '2 3';
export const comparedSeries = (name, own, other) => (other || []).flatMap((o, i) => (o && own[i]
  ? [{ ...o, name: `${name}: ${own[i].name}`, color: own[i].color, right: own[i].right, base: true, dash: DOTS, compared: name }] : []));

// Plots stacked over one shared x with one crosshair, for measures that each want their own plot (a chart with two
// y axes is Chart's plot.right).
// plots: [{ title, label, plot, legend? }], memoized by the caller. Each plot fills its share of a stretched tile.
export function DrivePlots({ plots, xLabel, xUnit, xFmt, fixedX, height = DRIVE_STACK_H }) {
  const [hoverX, setHoverX] = useState(null);
  return <div className="drive-plots">
    {plots.map(p => <figure className="drive-plot" key={p.title}>
      <figcaption className="drive-plot__head"><span className="drive-plot__title">{p.title}</span>{p.legend && <DriveLegend series={p.plot.series} />}</figcaption>
      <Chart fill height={height} label={p.label} plot={p.plot} xLabel={xLabel} xUnit={xUnit} xFmt={xFmt} fixedX={fixedX} hoverX={hoverX} onHoverX={setHoverX} />
    </figure>)}
  </div>;
}

import { useMemo } from 'react';
import { DrivePlots } from './DrivePlots.jsx';

const mphText = x => `${x.toFixed(1)} mph`;
const PANELS = [['rpm', 'Shaft speed, rpm', 0, ' rpm'], ['torque', 'Shaft torque, N·m', 1, ' N·m']];

// Shaft speed above and torque below, versus vehicle speed; shaft colors and dashes match across both.
export function ShaftChart({ series, end }) {
  const fixedX = useMemo(() => [0, Math.max(end, 0.001)], [end]);
  const plots = useMemo(() => PANELS.map(([key, title, dec, sfx]) => ({
    title, label: `${title.split(',')[0]} versus vehicle speed`,
    plot: { zero: true, minSpan: 1, dec, sfx, series: series.map(s => ({ name: s.label, color: s.color, dash: s.dash, pts: s.points.map(q => [q.speed, Number.isFinite(q[key]) ? q[key] : NaN]) })) },
  })), [series]);
  if (!series.length) return <p>Select a shaft above to show its curves.</p>;
  return <DrivePlots plots={plots} xLabel="Vehicle speed" xUnit="mph" xFmt={mphText} fixedX={fixedX} />;
}

import { useMemo } from 'react';
import { Chart } from '../../components/charts/Chart.jsx';
import { reductionSweep } from '../../engine/drivetrain.js';
import { DRIVE_H, DriveLegend } from './DrivePlots.jsx';

const ratioText = (x) => `${x.toFixed(2)}:1`;
const num = (v) => (Number.isFinite(v) ? v : NaN);

// Acceleration event times against gearbox reduction: which reduction is quickest, and where the design sits.
export function ReductionSweep({ c, curve }) {
  const sweep = useMemo(() => reductionSweep(c, curve), [c, curve]);
  const plot = useMemo(() => (sweep.error ? null : {
    minSpan: 1, dec: 2, sfx: ' s',
    series: [
      { name: '150 ft', color: 'var(--front)', pts: sweep.rows.map((r) => [r.ratio, num(r.t150)]) },
      { name: '100 ft', color: 'var(--rear)', dash: true, pts: sweep.rows.map((r) => [r.ratio, num(r.t100)]) },
    ],
    xRefs: [{ x: sweep.ratio, label: `This design ${ratioText(sweep.ratio)}` }],
    marks: sweep.best ? [{ x: sweep.best.ratio, y: sweep.best.t150, color: 'var(--front)', below: true, label: `Quickest 150 ft at ${sweep.best.ratio.toFixed(1)}:1` }] : [],
  }), [sweep]);
  if (sweep.error) return <p role="status">{sweep.error}</p>;
  return <>
    <DriveLegend series={plot.series} />
    <Chart fill height={DRIVE_H} label="Acceleration time versus gearbox reduction" plot={plot} xFmt={ratioText} />
  </>;
}

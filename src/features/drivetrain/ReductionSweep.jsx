import { useMemo } from 'react';
import { Chart } from '../../components/charts/Chart.jsx';
import { useDriveAnalysis } from '../../hooks/useDriveAnalysis.js';
import { comparedSeries, DRIVE_H, DriveLegend } from './DrivePlots.jsx';
import { useDrive } from './DriveWorkspace.jsx';

const ratioText = (x) => `${x.toFixed(2)}:1`;
const num = (v) => (Number.isFinite(v) ? v : NaN);

// Acceleration event times against gearbox reduction: which reduction is quickest, and where the design sits. The
// compared profile's car (DriveWorkspace `compared`) is dotted over its own range of reductions.
const times = (sweep) => [
  { name: '150 ft', color: 'var(--front)', pts: sweep.rows.map((r) => [r.ratio, num(r.t150)]) },
  { name: '100 ft', color: 'var(--rear)', dash: true, pts: sweep.rows.map((r) => [r.ratio, num(r.t100)]) },
];
export function ReductionSweep({ c, curve }) {
  const { compared, suspension } = useDrive();
  const analysis = useDriveAnalysis('sweep', c, curve, suspension);
  const comparison = useDriveAnalysis('sweep', compared?.c, compared?.curve, compared?.suspension);
  const sweep = analysis?.result, other = comparison?.result;
  const plot = useMemo(() => (!sweep || sweep.error ? null : {
    minSpan: 1, dec: 2, sfx: ' s',
    series: [
      ...(other && !other.error ? comparedSeries(compared.name, times(sweep), times(other)) : []),
      ...times(sweep),
    ],
    xRefs: [{ x: sweep.ratio, label: `This design ${ratioText(sweep.ratio)}` }],
    marks: sweep.best ? [{ x: sweep.best.ratio, y: sweep.best.t150, color: 'var(--front)', below: true, label: `Quickest 150 ft at ${sweep.best.ratio.toFixed(1)}:1` }] : [],
  }), [sweep, other, compared]);
  if (analysis?.error || sweep?.error) return <p role="status">{analysis?.error || sweep.error}</p>;
  if (!plot) return <div style={{ minHeight: DRIVE_H }} role="status">Calculating reduction tradeoffs…</div>;
  return <>
    <DriveLegend series={plot.series} />
    {compared && !comparison && <p role="status">Calculating compared design…</p>}
    {(comparison?.error || other?.error) && <p role="status">{compared.name}: {comparison?.error || other.error}</p>}
    <Chart fill height={DRIVE_H} label="Acceleration time versus gearbox reduction" plot={plot} xLabel="Gearbox reduction" xFmt={ratioText} />
  </>;
}

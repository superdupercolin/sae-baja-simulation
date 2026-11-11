import { useMemo } from 'react';
import { performance } from '../../engine/drivetrain.js';
import { DrivePlots } from './DrivePlots.jsx';

const RANGE = [16, 36];
const inText = x => `${x.toFixed(1)} in`;
const num = v => (Number.isFinite(v) ? v : NaN);

// Speed above and launch tire force below, against loaded rolling diameter.
export function DiameterSweep({ c, curve }) {
  const plots = useMemo(() => {
    const rows = Array.from({ length: 41 }, (_, i) => {
      const diameter = RANGE[0] + i * 0.5, r = performance(c, curve, c.stages, diameter);
      return { diameter, ceiling: num(r.ceiling), top: num(r.top), force: c.cvt && r.launch.valid ? num(r.launch.force) : NaN };
    });
    const pts = key => rows.map(r => [r.diameter, r[key]]);
    return [
      { title: 'Speed, mph', label: 'Speed versus loaded rolling diameter', legend: true, plot: { zero: true, minSpan: 1, dec: 1, sfx: ' mph', series: [
        { name: 'Predicted top speed', color: 'var(--front)', pts: pts('top') },
        { name: 'RPM ceiling', color: 'var(--muted)', dash: true, pts: pts('ceiling') },
      ] } },
      ...(c.cvt ? [{ title: 'Launch tire force, N', label: 'Launch tire force versus loaded rolling diameter', plot: { zero: true, minSpan: 10, dec: 0, sfx: ' N', series: [{ name: 'Launch force', color: 'var(--rear)', pts: pts('force') }] } }] : []),
    ];
  }, [c, curve]);
  return <>
    <DrivePlots plots={plots} xLabel="Loaded rolling diameter" xUnit="in" xFmt={inText} fixedX={RANGE} />
    {!c.cvt && <p className="drive-provenance">Launch force is unavailable in fixed-gear mode without a clutch model.</p>}
  </>;
}

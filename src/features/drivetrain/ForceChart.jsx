import { fixed as f } from '../../lib/format.js';
import { useDrive } from './DriveWorkspace.jsx';
import { DriveChart } from './Visuals.jsx';

// The compared profile's force and road resistance (DriveWorkspace `compared`) are dotted under the design's.
const forceSeries = (result) => [
  { name: 'Available force', pts: result.samples.filter(p => p.valid).map(p => [p.mph, p.force]) },
  { name: 'Road resistance', pts: result.samples.map(p => [p.mph, p.force - p.net]) },
];
export function ForceChart({ c, result }) {
  const compared = useDrive().compared;
  const top = result.samples.find(p => p.mph === result.top && p.valid && p.net >= 0);
  const marks = [
    ...(c.cvt && result.launch.valid ? [{ x: 0, y: result.launch.force, color: 'var(--front)', label: `Launch tire force ${f(result.launch.force, 0)} N`, below: true }] : []),
    ...(top ? [{ x: top.mph, y: top.force, color: 'var(--front)', label: `Predicted top speed ${f(result.top)} mph`, below: true }] : []),
  ];
  return <>
    <DriveChart title="Tractive force and road resistance" unit="N" marks={marks} xRefs={[{ x: result.ceiling, label: `RPM ceiling ${f(result.ceiling)} mph` }]} series={forceSeries(result)}
      compare={compared && { name: compared.name, series: forceSeries(compared.result) }} />
    {!c.cvt && <p className="drive-provenance">Launch tire force needs a clutch model.</p>}
    {c.cvt && !result.launch.valid && <p className="drive-provenance">Launch tire force unavailable: engine data and RPM limit must cover engagement RPM.</p>}
    {!top && <p className="drive-provenance">No sustainable speed within the modeled range.</p>}
  </>;
}

import { useMemo } from 'react';
import { Chart } from '../../components/charts/Chart.jsx';
import { horsepower, torqueAt } from '../../engine/drivetrain.js';
import { DRIVE_H, DriveLegend } from './DrivePlots.jsx';

const rpmText = x => `${Math.round(x)} rpm`;

// Torque (N·m) and power (hp) on one scale against engine RPM: for a Baja engine both run 0 to about 20, so each reads
// straight off the same ticks, and the hover chip gives each its unit.
export function EngineChart({ curve }) {
  const plot = useMemo(() => {
    const start = curve[0][0], end = curve.at(-1)[0];
    const rows = Array.from({ length: 201 }, (_, i) => {
      const rpm = start + (end - start) * i / 200, torque = torqueAt(curve, rpm);
      return [rpm, torque, horsepower(torque, rpm)];
    });
    return { zero: true, minSpan: 1, series: [
      { name: 'Torque (N·m)', color: 'var(--front)', sfx: ' N·m', dec: 1, pts: rows.map(r => [r[0], r[1]]) },
      { name: 'Power (hp)', color: 'var(--rear)', sfx: ' hp', dec: 2, dash: true, pts: rows.map(r => [r[0], r[2]]) },
    ] };
  }, [curve]);
  return <>
    <DriveLegend series={plot.series} />
    <Chart fill height={DRIVE_H} label="Engine torque and power versus RPM" plot={plot} xUnit="rpm" xFmt={rpmText} />
  </>;
}

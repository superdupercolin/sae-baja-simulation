import { useMemo } from 'react';
import { Chart } from '../../components/charts/Chart.jsx';
import { horsepower, torqueAt } from '../../engine/drivetrain.js';
import { comparedSeries, DRIVE_H, DriveLegend } from './DrivePlots.jsx';
import { useDrive } from './DriveWorkspace.jsx';

const rpmText = x => `${Math.round(x)} rpm`;

// Torque (N·m, left axis) and power (hp, right axis) against engine RPM, as on a dyno sheet: the power scale's ticks sit
// on the torque gridlines, and the hover chip gives each its unit.
// The compared profile's curve (DriveWorkspace `compared`) is dotted under it.
const curveRows = (curve) => {
  const start = curve[0][0], end = curve.at(-1)[0];
  return Array.from({ length: 201 }, (_, i) => {
    const rpm = start + (end - start) * i / 200, torque = torqueAt(curve, rpm);
    return [rpm, torque, horsepower(torque, rpm)];
  });
};
export function EngineChart({ curve }) {
  const compared = useDrive()?.compared;
  const plot = useMemo(() => {
    const rows = curveRows(curve);
    const own = [
      { name: 'Torque (N·m)', color: 'var(--front)', sfx: ' N·m', dec: 1, pts: rows.map(r => [r[0], r[1]]) },
      { name: 'Power (hp)', color: 'var(--rear)', sfx: ' hp', dec: 2, dash: true, right: true, pts: rows.map(r => [r[0], r[2]]) },
    ];
    const other = compared && curveRows(compared.curve);
    return { zero: true, minSpan: 1, right: { zero: true, minSpan: 1 }, series: [
      ...(other ? comparedSeries(compared.name, own, [{ pts: other.map(r => [r[0], r[1]]) }, { pts: other.map(r => [r[0], r[2]]) }]) : []),
      ...own,
    ] };
  }, [curve, compared]);
  return <>
    <DriveLegend series={plot.series} />
    <Chart fill height={DRIVE_H} label="Engine torque and power versus RPM" plot={plot} xLabel="Engine speed" xUnit="rpm" xFmt={rpmText} />
  </>;
}

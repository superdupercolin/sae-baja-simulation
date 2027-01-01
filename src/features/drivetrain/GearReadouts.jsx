import { CompareTable, Group, Row } from '../../components/ui/CompareTable.jsx';
import { Tile } from '../../components/layout/Bento.jsx';
import { Status } from '../../components/ui/display.jsx';
import { useDriveAnalysis } from '../../hooks/useDriveAnalysis.js';
import { axleMetrics } from '../../lib/driveSims.js';
import { fixed as f } from '../../lib/format.js';
import { useStore } from '../../state/store.js';
import { useDrive } from './DriveWorkspace.jsx';

const LIMITED_BY = { engine: 'Engine', grip: 'Tire grip' };
// Per stage: the strength checks and the gear sizes. Then the whole design's performance (one value each, from the
// same runs as Simulation's acceleration test); the Size gears tab compares other gearboxes.
export function GearReadouts({ gears, comparisons, landing, c }) {
  const { curve, suspension } = useDrive();
  const analysis = useDriveAnalysis('events', c, curve, suspension);
  const events = analysis?.result?.[c.stages - 1];
  const perf = comparisons[c.stages - 1];
  const dropHeight = useStore(s => s.sim.H);
  const axle = c.axle === 'locking' && suspension && axleMetrics(c, suspension.driveAxle, suspension.p.track, suspension.p.R, landing);
  const columns = gears.map((_, index) => [`Stage ${index + 1}`, index === 0 ? 'var(--front)' : 'var(--rear)']);
  const row = (label, value) => <Row label={label} values={gears.map(value)} />;
  const pending = analysis?.error ? '—' : 'Calculating…';
  const grade = events?.steepest && `${events.steepest.capped ? 'Over ' : ''}${f(events.steepest.grade, 0)} (${LIMITED_BY[events.steepest.limit]?.toLowerCase() ?? '—'} limit)`;
  return <Tile title="Design summary" className="drive-readouts" data-focus="drive-summary" flush hint={`Strength: a preliminary Lewis bending screen. Margin is the allowable bending stress divided by the tooth's bending stress, and passes at 1× or more; each stage's stress is on its tooth loads. Full throttle is peak engine torque (and, with the CVT, its largest reduction), with the load factor. Landing: the car lands with the driven wheels turning at a different speed from the ground, so the tires slip under the peak tire load of the suspension's ${f(dropHeight, 1)} ft drop simulation and drive the gearbox backwards with grip × load × rolling radius: an upper bound, with no load factor because the shock is the load. Landing torque is on the gearbox output shaft, against the most the engine puts there at full throttle. Contact fatigue, bearings, shafts and keys need separate checks, and so does the case: Case stress shows saved results for a separate case designed for the built-in gears (the Gearbox view's case is schematic). ${axle ? 'Turn scrub measures the difference in wheel paths. It adds no tire drag or yaw moment. The differential check warns above the 2,400 N·m tested load. Add the mass to vehicle weight yourself. ' : ''}Performance: this design at full throttle on level ground, from the acceleration run; Size gears (Settings) searches other gearboxes, single or double reduction.`}>
    <CompareTable columns={columns}>
      <Group colSpan={gears.length + 1}>Strength checks</Group>
      {row('Margin at full throttle', g => { const low = g.safety < 1; return <span className="drive-check">{f(g.safety, 2)}×<Status size="sm" state={low ? 'crit' : 'good'} label={low ? 'Bending stress above the allowable' : 'Bending stress within the allowable'} /></span>; })}
      {landing && row(`Margin at ${f(dropHeight, 1)} ft landing`, (g, i) => { const low = landing.stages[i].safety < 1; return <span className="drive-check">{f(landing.stages[i].safety, 2)}×<Status size="sm" state={low ? 'warn' : 'good'} label={low ? 'Landing shock above the allowable' : 'Landing shock within the allowable'} /></span>; })}
      {landing && <Row label="Landing torque (N·m)" wide={`${f(landing.torque, 0)} (${f(landing.ratio, 1)}× full throttle)`} />}
      {row('Undercut risk', g => <span className="drive-check">{g.undercut ? 'Yes' : 'No'}<Status size="sm" state={g.undercut ? 'warn' : 'good'} label={g.undercut ? 'Undercut risk: under 18 teeth' : 'No undercut: 18 teeth or more'} /></span>)}
      <Group colSpan={gears.length + 1}>Packaging</Group>
      {row('Pinion outside Ø (mm)', g => f(g.outerP))}
      {row('Gear outside Ø (mm)', g => f(g.outerG))}
      {axle && <>
        <Group colSpan={gears.length + 1}>Driven axle</Group>
        <Row label="Scrub in the turn (%)" wide={f(axle.scrub)} />
        <Row label="Added mass (kg)" wide={f(axle.axleMass)} />
        <Row label="Tested torque / landing torque" wide={axle.diffCheck[0] === null ? '–' : <span className="drive-check">
          {f(axle.diffCheck[0], 2)}×
          <Status size="sm" state={axle.diffCheck[1]} label={axle.diffCheck[1] === 'warn' ? 'Landing torque exceeds the tested 2,400 N·m' : 'Landing torque at or below the tested 2,400 N·m'} />
        </span>} />
      </>}
      <Group colSpan={gears.length + 1}>Performance</Group>
      <Row label="Gearbox reduction" wide={`${f(perf.box.ratio, 2)}:1`} />
      <Row label="Top speed (mph)" wide={f(perf.top)} />
      <Row label="Launch force (N)" wide={c.cvt && perf.launch.valid ? f(perf.launch.force, 0) : '—'} />
      <Row label="100 ft from rest (s)" wide={events ? f(events.t100, 2) : pending} />
      <Row label="150 ft from rest (s)" wide={events ? f(events.t150, 2) : pending} />
      <Row label="Steepest launch grade (%)" wide={events ? grade ?? '—' : pending} />
    </CompareTable>
  </Tile>;
}

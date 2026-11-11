import { useState } from 'react';
import { Bento, PageHeader, Section, Tile } from '../../components/layout/Bento.jsx';
import { Switch } from '../../components/ui/fields.jsx';
import { loadJSON, saveJSON } from '../../lib/format.js';
import { Button } from '../../components/ui/Button.jsx';
import { CompareTable, Group, Row } from '../../components/ui/CompareTable.jsx';
import { Status } from '../../components/ui/display.jsx';
import { useStore } from '../../state/store.js';
import { useDriveAnalysis } from '../../hooks/useDriveAnalysis.js';
import { ReductionSweep } from './ReductionSweep.jsx';
import { EngineChart } from './EngineChart.jsx';
import { DriveChart, TradeCurves, PowerFlow, ToothLoads } from './Visuals.jsx';
import { GearDiagram } from './GearDiagram.jsx';
import { rowAt } from '../../lib/driveSims.js';
import { DiameterSweep } from './DiameterSweep.jsx';
import { useDrive } from './DriveWorkspace.jsx';
import './drivetrain.css';

const f = (value, digits = 1) => Number.isFinite(value) ? value.toFixed(digits) : '—';
export const DRIVE_SECTIONS = [['drive-gears', 'Gearbox'], ['drive-performance', 'Performance'], ['drive-shafts', 'Shafts'], ['drive-tradeoffs', 'Tradeoffs']];
export function DrivetrainNav() {
  return <nav className="subnav subnav__links" aria-label="Drivetrain sections">
    {DRIVE_SECTIONS.map(([id, label]) => <a key={id} href={`#${id}`}>{label}</a>)}
  </nav>;
}

const LIMITED_BY = { engine: 'Engine', grip: 'Tire grip' };
// Per stage: the strength checks and the gear sizes. Then the whole design's performance (one value each, from the
// same runs as Simulation's acceleration test); the Size gears tab compares other gearboxes.
function GearReadouts({ gears, comparisons, landing, c }) {
  const { curve, suspension } = useDrive();
  const analysis = useDriveAnalysis('events', c, curve, suspension);
  const events = analysis?.result?.[c.stages - 1];
  const perf = comparisons[c.stages - 1];
  const dropHeight = useStore(s => s.sim.H);
  const columns = gears.map((_, index) => [`Stage ${index + 1}`, index === 0 ? 'var(--front)' : 'var(--rear)']);
  const row = (label, value) => <Row label={label} values={gears.map(value)} />;
  const pending = analysis?.error ? '—' : 'Calculating…';
  const grade = events?.steepest && `${events.steepest.capped ? 'Over ' : ''}${f(events.steepest.grade, 0)} (${LIMITED_BY[events.steepest.limit]?.toLowerCase() ?? '—'} limit)`;
  return <Tile title="Design summary" className="drive-readouts" data-focus="drive-summary" flush hint={`Strength: a preliminary Lewis bending screen. Margin is the allowable bending stress divided by the tooth's bending stress, and passes at 1× or more; each stage's stress is on its tooth loads. Full throttle is peak engine torque (and, with the CVT, its largest reduction), with the load factor. Landing: the car lands with the driven wheels turning at a different speed from the ground, so the tires slip under the peak tire load of the suspension's ${f(dropHeight, 1)} ft drop simulation and drive the gearbox backwards with grip × load × rolling radius: an upper bound, with no load factor because the shock is the load. Landing torque is on the gearbox output shaft, against the most the engine puts there at full throttle. Contact fatigue, bearings, shafts, keys and housing need separate checks. Performance: this design at full throttle on level ground, from the acceleration run; Size gears (Settings) searches other gearboxes, single or double reduction.`}>
    <CompareTable columns={columns}>
      <Group colSpan={gears.length + 1}>Strength checks</Group>
      {row('Margin at full throttle', g => { const low = g.safety < 1; return <span className="drive-check">{f(g.safety, 2)}×<Status size="sm" state={low ? 'crit' : 'good'} label={low ? 'Bending stress above the allowable' : 'Bending stress within the allowable'} /></span>; })}
      {landing && row(`Margin at ${f(dropHeight, 1)} ft landing`, (g, i) => { const low = landing.stages[i].safety < 1; return <span className="drive-check">{f(landing.stages[i].safety, 2)}×<Status size="sm" state={low ? 'warn' : 'good'} label={low ? 'Landing shock above the allowable' : 'Landing shock within the allowable'} /></span>; })}
      {landing && <Row label="Landing torque (N·m)" wide={`${f(landing.torque, 0)} (${f(landing.ratio, 1)}× full throttle)`} />}
      {row('Undercut risk', g => <span className="drive-check">{g.undercut ? 'Yes' : 'No'}<Status size="sm" state={g.undercut ? 'warn' : 'good'} label={g.undercut ? 'Undercut risk: under 18 teeth' : 'No undercut: 18 teeth or more'} /></span>)}
      <Group colSpan={gears.length + 1}>Packaging</Group>
      {row('Pinion outside Ø (mm)', g => f(g.outerP))}
      {row('Gear outside Ø (mm)', g => f(g.outerG))}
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

export default function Drivetrain() {
  const [showDrivetrain, setShowDrivetrain] = useState(() => loadJSON('baja-drivetrain-context-v1', true) !== false);
  function toggleDrivetrain(value) {
    setShowDrivetrain(value);
    saveJSON('baja-drivetrain-context-v1', value);
  }
  const { c, curve, result, comparisons, landing, compared, preview, applyPreview, discardPreview } = useDrive();
  return <main className="page drive-page" id="drivetrain-content" aria-label="Drivetrain">
    <PageHeader title="Drivetrain" />
    {preview && <div className="drive-preview glass" role="status"><span><strong>Previewing gear candidate.</strong> Page results show this candidate; your saved design is unchanged.</span><div className="actions"><Button size="sm" variant="primary" onClick={applyPreview}>Apply design</Button><Button size="sm" onClick={discardPreview}>Discard preview</Button></div></div>}
    <div className="drive-layout">
      <Section id="drive-gears" title="Gearbox" hint="Pitch circles share a common scale. Edit dimensions in Settings (Design tab) or size gears from performance and packaging targets (Size gears tab).">
        <Bento className="drive-gear-grid">
          <Tile title="Shaft layout" data-focus="drive-shaft-layout" unit={`${f(result.box.ratio, 2)}:1 reduction`} className="drive-gear-view" hint="Gear pitch circles to scale in mm. Seen from the side, shafts into the page. Engine, CVT, connections and the wheel are schematic; component locations do not define packaging. The CVT is shown at its launch ratio; animated playback is on Simulation. Pulley sizes are schematic. Collinear shaft layout. Numbers under the drawing are stage center distances. Two-stage gears share an intermediate shaft in separate axial planes. Reduction is for the gearbox alone, excluding the CVT." actions={<Switch checked={showDrivetrain} onChange={toggleDrivetrain}>Show drivetrain</Switch>}>
            <GearDiagram box={result.box} c={c} showDrivetrain={showDrivetrain} />
          </Tile>
          <div className="drive-tooth-loads">
            {result.box.gears.map((gear, index) => <Tile key={index} data-focus={`drive-tooth-loads-${index + 1}`} title={`Stage ${index + 1} tooth loads`} unit={`${f(gear.sigma, 0)} MPa bending, ${f(c.allowable, 0)} allowable`} hint="Tangential force is twice the shaft torque divided by pitch diameter. Radial force uses a 20° pressure angle. Loads are before the service factor; face width runs into the page. Bending stress is the Lewis stress at full throttle with the load factor; the allowable is in Settings (Design tab)."><ToothLoads gear={gear} stage={index + 1} /></Tile>)}
          </div>
          <GearReadouts gears={result.box.gears} comparisons={comparisons} landing={landing} c={c} />
        </Bento>
      </Section>
      <Section id="drive-performance" title="Performance" hint="Preliminary estimates using the current vehicle, engine and gearing. Settings holds the engine curve and RPM limits.">
        <Bento className="drive-chart-grid">
          <Tile span={6} title="Tractive force versus speed" data-focus="drive-force" className="drive-chart-tile" hint="Available tire force after traction limiting, compared with rolling resistance and aerodynamic drag. Predicted top speed is the highest sampled speed with enough force to overcome resistance within the engine data. The RPM speed ceiling comes from the RPM limit and gearing; it may not be reachable."><ForceChart c={c} result={result} /></Tile>
          <Tile span={6} title="Engine torque and power" data-focus="drive-engine" className="drive-chart-tile" hint="Torque in N·m on the left axis and power in horsepower on the right, against engine RPM; pointing at the chart gives each with its unit. Edit the curve in Settings."><EngineChart curve={curve} /></Tile>
          <Tile span={6} title={c.cvt ? 'CVT ratio versus speed' : 'Fixed coupling ratio'} data-focus="drive-cvt" className="drive-chart-tile" hint="Input RPM divided by output RPM. The ideal CVT shift model holds target engine RPM within its configured ratio range."><DriveChart title="Transmission ratio" unit=":1" yUnit="input ÷ output" series={[{ name: c.cvt ? 'CVT' : 'Fixed coupling', pts: result.samples.map(p => [p.mph, p.cvt]) }]} compare={compared && { name: compared.name, series: [{ pts: compared.result.samples.map(p => [p.mph, p.cvt]) }] }} /></Tile>
          <Tile span={6} title="Acceleration time versus reduction" data-focus="drive-reduction" className="drive-chart-tile" hint="Seconds from rest to 100 ft and 150 ft at full throttle on level ground, for gearbox reductions from half to twice this design's, everything else unchanged (the acceleration simulation, run once per reduction). Too little reduction and the car is short of force off the line; too much and it runs out of engine speed before the finish."><ReductionSweep c={c} curve={curve} /></Tile>
        </Bento>
      </Section>
      <Section id="drive-shafts" title="Shaft comparison" hint="Each shaft toggle controls both aligned plots. Torque is before the tire grip limit; gaps indicate RPM outside engine data. During clutch slip, downstream RPM follows wheel speed.">
        <Tile title="Shaft RPM and torque" data-focus="drive-shaft-rpm"><PowerFlow c={c} curve={curve} result={result} /></Tile>
      </Section>
      <Section id="drive-tradeoffs" title="Tire and gear tradeoffs" hint="Explore alternative tire sizes and gear dimensions. These sweeps leave the shared vehicle and saved design unchanged.">
        <Bento className="drive-trade-grid">
          <Tile span={6} title="Rolling diameter sweep" data-focus="drive-diameter-sweep" className="drive-chart-tile" hint="Loaded rolling diameter comes from the shared Vehicle settings. Speed above and launch tire force below, against the same diameter."><DiameterSweep c={c} curve={curve} /></Tile>
          <TradeCurves c={c} curve={curve} Tile={Tile} />
        </Bento>
      </Section>
    </div>
  </main>;
}

// The shaft layout with its CVT at the ratio of the selected run at the dock's playback time, or at its launch ratio
// in a test without one (always one ratio, so the drawing keeps its size from test to test).
export function LiveGearDiagram(props) {
  const t = useStore(s => s.pb.t);
  const run = useStore(s => s.sims.powertrain?.[s.scenario]);
  return <GearDiagram {...props} ratio={rowAt(run, t)?.cvt ?? props.c.low} />;
}

// The compared profile's force and road resistance (DriveWorkspace `compared`) are dotted under the design's.
const forceSeries = (result) => [
  { name: 'Available force', pts: result.samples.filter(p => p.valid).map(p => [p.mph, p.force]) },
  { name: 'Road resistance', pts: result.samples.map(p => [p.mph, p.force - p.net]) },
];
function ForceChart({ c, result }) {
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

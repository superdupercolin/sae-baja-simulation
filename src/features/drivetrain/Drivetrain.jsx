import { useState } from 'react';
import { Bento, Section, Tile } from '../../components/layout/Bento.jsx';
import { Switch } from '../../components/ui/fields.jsx';
import { loadJSON, saveJSON } from '../../lib/format.js';
import { Button } from '../../components/ui/Button.jsx';
import { CompareTable, Group, Row } from '../../components/ui/CompareTable.jsx';
import { Status } from '../../components/ui/display.jsx';
import { InfoTip } from '../../components/ui/InfoTip.jsx';
import { useStore } from '../../state/store.js';
import { DriveDock } from './DriveDock.jsx';
import { DriveSimulations } from './DriveSims.jsx';
import { ReductionSweep } from './ReductionSweep.jsx';
import { EngineChart } from './EngineChart.jsx';
import { DriveChart, TradeCurves, PowerFlow, ToothLoads } from './Visuals.jsx';
import { GearDiagram } from './GearDiagram.jsx';
import { rowAt } from '../../lib/driveSims.js';
import { useDriveSims } from '../../state/driveSims.js';
import { DiameterSweep } from './DiameterSweep.jsx';
import { openDriveSettings, useDrive } from './DriveWorkspace.jsx';
import './drivetrain.css';

const f = (value, digits = 1) => Number.isFinite(value) ? value.toFixed(digits) : '—';
export const DRIVE_SECTIONS = [['drive-gears', 'Gearbox'], ['drive-performance', 'Performance'], ['drive-sims', 'Simulations'], ['drive-shafts', 'Shafts'], ['drive-tradeoffs', 'Tradeoffs']];
export function DrivetrainNav() {
  return <nav className="subnav subnav__links" aria-label="Drivetrain sections">
    {DRIVE_SECTIONS.map(([id, label]) => <a key={id} href={`#${id}`}>{label}</a>)}
  </nav>;
}

const LIMITED_BY = { engine: 'Engine torque', grip: 'Tire grip' };
function GearReadouts({ gears, comparisons, events, landing, c }) {
  const dropHeight = useStore(s => s.sim.H);
  const columns = gears.map((_, index) => [`Stage ${index + 1}`, index === 0 ? 'var(--front)' : 'var(--rear)']);
  const row = (label, value) => <Row label={label} values={gears.map(value)} />;
  return <Tile title="Design summary" className="drive-readouts" flush hint="Preliminary Lewis bending screen using peak engine torque and, when enabled, maximum CVT reduction. Stress includes the load factor. Margin is allowable stress divided by factored bending stress. The landing margin is the same screen for a car that lands with the driven wheels turning at a different speed from the ground: the tires slip under the peak tire load of the suspension's drop simulation and drive the gearbox backwards with grip × load × rolling radius. It is an upper bound (all of that torque is taken to reach every stage) and it carries no load factor, because the shock is the load. Contact fatigue, bearings, shafts, keys and housing need separate checks.">
    <CompareTable columns={columns}>
      <Group colSpan={gears.length + 1}>Strength checks</Group>
      {row('Bending margin, 1× min', g => <span className="drive-check">{f(g.safety, 2)}×<Status size="sm" state={g.safety < 1 ? 'crit' : 'good'} label={g.safety < 1 ? 'Below allowable bending margin' : 'Meets entered bending allowable'} /></span>)}
      {landing && row(`Bending margin, ${f(dropHeight, 1)} ft landing`, (g, i) => { const low = landing.stages[i].safety < 1; return <span className="drive-check">{f(landing.stages[i].safety, 2)}×<Status size="sm" state={low ? 'warn' : 'good'} label={low ? 'Landing shock is above the allowable bending stress' : 'Landing shock is within the allowable bending stress'} /></span>; })}
      {landing && <Row label="Landing torque on the output (N·m)" wide={`${f(landing.torque, 0)}, ${f(landing.ratio, 1)}× the engine's most`} />}
      {row('Factored bending stress (MPa)', g => f(g.sigma))}
      {row('Undercut risk', g => <span className="drive-check">{g.undercut ? 'Risk' : 'None'}<Status size="sm" state={g.undercut ? 'warn' : 'good'} label={g.undercut ? 'Undercut risk below 18 teeth' : 'No undercut risk in the standard tooth-count screen'} /></span>)}
      <Group colSpan={gears.length + 1}>Packaging</Group>
      {row('Pinion outside Ø (mm)', g => f(g.outerP))}
      {row('Gear outside Ø (mm)', g => f(g.outerG))}
    </CompareTable>
    <section className="drive-architecture" aria-label="Architecture comparison">
      <div className="drive-architecture__head"><h4>Architecture comparison</h4><InfoTip label="Architecture comparison">Single and double reduction using the current tooth counts. This comparison does not resize either design.</InfoTip></div>
      <CompareTable columns={comparisons.map((_, index) => [`${index + 1} stage${index ? 's' : ''}${c.stages === index + 1 ? ' · current' : ''}`, 'var(--muted)'])}>
        <Row label="Reduction" values={comparisons.map(r => `${f(r.box.ratio, 2)}:1`)} />
        <Row label="Top speed (mph)" values={comparisons.map(r => f(r.top))} />
        <Row label="Launch force (N)" values={comparisons.map(r => c.cvt && r.launch.valid ? f(r.launch.force, 0) : '—')} />
        <Row label="100 ft from rest (s)" values={events.map(e => f(e.t100, 2))} />
        <Row label="150 ft from rest (s)" values={events.map(e => f(e.t150, 2))} />
        <Row label="Steepest launch grade (%)" values={events.map(e => e.steepest ? `${e.steepest.capped ? 'Over ' : ''}${f(e.steepest.grade, 0)}` : '—')} />
        <Row label="Launch grade set by" values={events.map(e => LIMITED_BY[e.steepest?.limit] ?? '—')} />
      </CompareTable>
    </section>
  </Tile>;
}

export default function Drivetrain() {
  const [showDrivetrain, setShowDrivetrain] = useState(() => loadJSON('baja-drivetrain-context-v1', true) !== false);
  function toggleDrivetrain(value) {
    setShowDrivetrain(value);
    saveJSON('baja-drivetrain-context-v1', value);
  }
  const { c, curve, result, comparisons, events, landing, compared, customCurve, preview, applyPreview, discardPreview } = useDrive();
  const edit = <Button size="sm" aria-controls="vehicle-setup-drawer" onClick={() => openDriveSettings()}>Edit design</Button>;
  return <main className="page drive-page" id="drivetrain-content" aria-label="Drivetrain">
    <header className="drive-heading"><h1>Drivetrain</h1><span className="drive-provenance">{customCurve ? 'Custom engine curve' : 'Illustrative engine curve'} · {c.cvt ? 'Ideal CVT' : 'Fixed coupling'}</span></header>
    {preview && <div className="drive-preview glass" role="status"><span><strong>Previewing gear candidate</strong> · Page results reflect this candidate; your saved design is unchanged.</span><div className="actions"><Button size="sm" variant="primary" onClick={applyPreview}>Apply design</Button><Button size="sm" onClick={discardPreview}>Discard preview</Button></div></div>}
    <div className="drive-layout">
      <Section id="drive-gears" title="Gearbox" hint="Pitch circles share a common scale. Edit dimensions in Settings or size gears from performance and packaging targets." actions={<>{edit}<Button size="sm" aria-controls="vehicle-setup-drawer" onClick={() => openDriveSettings('drive-sizing')}>Size gears</Button></>}>
        <Bento className="drive-gear-grid">
          <Tile title="Shaft layout" unit={`${f(result.box.ratio, 2)}:1 reduction`} className="drive-gear-view" hint="Gear pitch circles to scale in mm. Seen from the side, shafts into the page. Engine, CVT, connections and the wheel are schematic; component locations do not define packaging. The CVT's belt sits at the ratio the selected simulation has at the dock's time, so playing or scrubbing a run moves it in on one pulley and out on the other; the pulley sizes are those of a belt of constant length, not your CVT's dimensions. Collinear shaft layout. Numbers under the drawing are stage center distances. Two-stage gears share an intermediate shaft in separate axial planes. Reduction is for the gearbox alone, excluding the CVT." actions={<Switch checked={showDrivetrain} onChange={toggleDrivetrain}>Show drivetrain</Switch>}>
            <LiveGearDiagram box={result.box} c={c} showDrivetrain={showDrivetrain} />
          </Tile>
          <div className="drive-tooth-loads">
            {result.box.gears.map((gear, index) => <Tile key={index} title={`Stage ${index + 1} tooth loads`} hint="Tangential force is twice the shaft torque divided by pitch diameter. Radial force uses a 20° pressure angle. Loads are before the service factor; face width runs into the page."><ToothLoads gear={gear} stage={index + 1} /></Tile>)}
          </div>
          <GearReadouts gears={result.box.gears} comparisons={comparisons} events={events} landing={landing} c={c} />
        </Bento>
      </Section>
      <Section id="drive-performance" title="Performance" hint="Preliminary estimates using the current vehicle, engine and gearing. Settings holds the engine curve and RPM limits.">
        <Bento className="drive-chart-grid">
          <Tile span={6} title="Tractive force versus speed" className="drive-chart-tile" hint="Available tire force after traction limiting, compared with rolling resistance and aerodynamic drag. Predicted top speed is the highest sampled speed with enough force to overcome resistance within the engine data. The RPM speed ceiling comes from the RPM limit and gearing; it may not be reachable."><ForceChart c={c} result={result} /></Tile>
          <Tile span={6} title="Engine torque and power" className="drive-chart-tile" hint="Torque in N·m and power in horsepower on one scale against engine RPM; pointing at the chart gives each with its unit. Edit the curve in Settings."><EngineChart curve={curve} /></Tile>
          <Tile span={6} title={c.cvt ? 'CVT ratio versus speed' : 'Fixed coupling ratio'} className="drive-chart-tile" hint="Input RPM divided by output RPM. The ideal CVT shift model holds target engine RPM within its configured ratio range."><DriveChart title="Transmission ratio" unit=":1" series={[{ name: c.cvt ? 'CVT' : 'Fixed coupling', pts: result.samples.map(p => [p.mph, p.cvt]) }]} compare={compared && { name: compared.name, series: [{ pts: compared.result.samples.map(p => [p.mph, p.cvt]) }] }} /></Tile>
          <Tile span={6} title="Acceleration time versus reduction" className="drive-chart-tile" hint="Seconds from rest to 100 ft and 150 ft at full throttle on level ground, for gearbox reductions from half to twice this design's, everything else unchanged (the acceleration simulation, run once per reduction). Too little reduction and the car is short of force off the line; too much and it runs out of engine speed before the finish."><ReductionSweep c={c} curve={curve} /></Tile>
        </Bento>
      </Section>
      <DriveSimulations />
      <Section id="drive-shafts" title="Shaft comparison" hint="Each shaft toggle controls both aligned plots. Torque is before the tire grip limit; gaps indicate RPM outside engine data. During clutch slip, downstream RPM follows wheel speed.">
        <Tile title="Shaft RPM and torque"><PowerFlow c={c} curve={curve} result={result} /></Tile>
      </Section>
      <Section id="drive-tradeoffs" title="Tire and gear tradeoffs" hint="Explore alternative tire sizes and gear dimensions. These sweeps leave the shared vehicle and saved design unchanged.">
        <Bento className="drive-trade-grid">
          <Tile span={6} title="Rolling diameter sweep" className="drive-chart-tile" hint="Loaded rolling diameter comes from the shared Vehicle settings. Speed above and launch tire force below, against the same diameter."><DiameterSweep c={c} curve={curve} /></Tile>
          <TradeCurves c={c} curve={curve} Tile={Tile} />
        </Bento>
      </Section>
    </div>
    <DriveDock />
  </main>;
}

// The shaft layout with its CVT at the ratio of the selected run at the dock's playback time.
function LiveGearDiagram(props) {
  const t = useDriveSims(s => s.pb.t);
  const run = useDrive().sims[useDriveSims(s => s.scenario)];
  return <GearDiagram {...props} ratio={rowAt(run, t)?.cvt} />;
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

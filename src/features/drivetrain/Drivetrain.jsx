import { useState } from 'react';
import { Bento, Section, Tile } from '../../components/layout/Bento.jsx';
import { Switch } from '../../components/ui/fields.jsx';
import { loadJSON, saveJSON } from '../../lib/format.js';
import { Button } from '../../components/ui/Button.jsx';
import { CompareTable, Group, Row } from '../../components/ui/CompareTable.jsx';
import { KeyValues, Status } from '../../components/ui/display.jsx';
import { Acceleration } from './Acceleration.jsx';
import { EngineChart } from './EngineChart.jsx';
import { DriveChart, TradeCurves, PowerFlow, GearDiagram, ToothLoads } from './Visuals.jsx';
import { DiameterSweep } from './DiameterSweep.jsx';
import { openDriveSettings, useDrive } from './DriveWorkspace.jsx';
import './drivetrain.css';

const f = (value, digits = 1) => Number.isFinite(value) ? value.toFixed(digits) : '—';
export const DRIVE_SECTIONS = [['drive-gears', 'Gearbox'], ['drive-performance', 'Performance'], ['drive-shafts', 'Shafts'], ['drive-tradeoffs', 'Tradeoffs']];
export function DrivetrainNav() {
  return <nav className="subnav subnav__links" aria-label="Drivetrain sections">
    {DRIVE_SECTIONS.map(([id, label]) => <a key={id} href={`#${id}`}>{label}</a>)}
  </nav>;
}

function GearReadouts({ gears }) {
  const columns = gears.map((_, index) => [`Stage ${index + 1}`, index === 0 ? 'var(--front)' : 'var(--rear)']);
  const row = (label, value) => <Row label={label} values={gears.map(value)} />;
  return <Tile title="Design summary" className="drive-readouts" flush hint="Preliminary Lewis bending screen using peak engine torque and, when enabled, maximum CVT reduction. Stress includes the load factor. Margin is allowable stress divided by factored bending stress. Contact fatigue, bearings, shafts, keys and housing need separate checks.">
    <CompareTable columns={columns}>
      <Group colSpan={gears.length + 1}>Strength checks</Group>
      {row('Bending margin, 1× min', g => <span className="drive-check">{f(g.safety, 2)}×<Status size="sm" state={g.safety < 1 ? 'crit' : 'good'} label={g.safety < 1 ? 'Below allowable bending margin' : 'Meets entered bending allowable'} /></span>)}
      {row('Factored bending stress (MPa)', g => f(g.sigma))}
      {row('Undercut risk', g => <span className="drive-check">{g.undercut ? 'Risk' : 'None'}<Status size="sm" state={g.undercut ? 'warn' : 'good'} label={g.undercut ? 'Undercut risk below 18 teeth' : 'No undercut risk in the standard tooth-count screen'} /></span>)}
      <Group colSpan={gears.length + 1}>Packaging</Group>
      {row('Pinion outside Ø (mm)', g => f(g.outerP))}
      {row('Gear outside Ø (mm)', g => f(g.outerG))}
    </CompareTable>
    <p className="note tile__foot">Preliminary bending screen</p>
  </Tile>;
}

export default function Drivetrain() {
  const [showDrivetrain, setShowDrivetrain] = useState(() => loadJSON('baja-drivetrain-context-v1', true) !== false);
  function toggleDrivetrain(value) {
    setShowDrivetrain(value);
    saveJSON('baja-drivetrain-context-v1', value);
  }
  const { c, curve, result, comparisons, duration, customCurve, preview, applyPreview, discardPreview } = useDrive();
  const edit = <Button size="sm" aria-controls="vehicle-setup-drawer" onClick={() => openDriveSettings()}>Edit design</Button>;
  return <main className="page drive-page" id="drivetrain-content" aria-label="Drivetrain">
    <Tile className="drive-overview" title={<h1>Drivetrain</h1>} actions={<span className="drive-provenance">{customCurve ? 'Custom engine curve' : 'Illustrative engine curve'} · {c.cvt ? 'Ideal CVT' : 'Fixed coupling'}</span>}>
      <KeyValues items={[
        ['Gearbox reduction', `${f(result.box.ratio, 2)}:1`],
        ['Predicted top speed', `${f(result.top)} mph`],
        ['RPM speed ceiling', `${f(result.ceiling)} mph`],
        ['Launch tire force', c.cvt ? `${f(result.launch.force, 0)} N` : 'Clutch model needed'],
      ]} />
    </Tile>
    {preview && <div className="drive-preview glass" role="status"><span><strong>Previewing gear candidate</strong> · Page results reflect this candidate; your saved design is unchanged.</span><div className="actions"><Button size="sm" variant="primary" onClick={applyPreview}>Apply design</Button><Button size="sm" onClick={discardPreview}>Discard preview</Button></div></div>}
    <div className="drive-layout">
      <Section id="drive-gears" title="Gearbox" hint="Pitch circles share a common scale. Edit dimensions in Settings or size gears from performance and packaging targets." actions={<>{edit}<Button size="sm" aria-controls="vehicle-setup-drawer" onClick={() => openDriveSettings('drive-sizing')}>Size gears</Button></>}>
        <Bento className="drive-gear-grid">
          <Tile title="Shaft layout" className="drive-gear-view" hint="Collinear shaft layout. Two-stage gears share an intermediate shaft in separate axial planes. The drivetrain overlay shows connections schematically; component locations do not define packaging." actions={<Switch checked={showDrivetrain} onChange={toggleDrivetrain}>Show drivetrain</Switch>}>
            <GearDiagram box={result.box} c={c} showDrivetrain={showDrivetrain} />
          </Tile>
          <div className="drive-tooth-loads">
            {result.box.gears.map((gear, index) => <Tile key={index} title={`Stage ${index + 1} tooth loads`} hint="Tangential force is twice the shaft torque divided by pitch diameter. Radial force uses a 20° pressure angle. Loads are before the service factor; face width runs into the page."><ToothLoads gear={gear} stage={index + 1} /></Tile>)}
          </div>
          <GearReadouts gears={result.box.gears} />
        </Bento>
        <Tile title="Architecture comparison" hint="Single and double reduction using the current tooth counts. This comparison does not resize either design.">
          <div className="drive-table" tabIndex={0} role="region" aria-label="Architecture comparison table"><table><thead><tr><th>Layout</th><th>Reduction</th><th>Top speed</th><th>Launch force</th></tr></thead><tbody>{comparisons.map((r, index) => <tr key={index}><th scope="row">{index + 1} stage{index ? 's' : ''}{c.stages === index + 1 ? ' · current' : ''}</th><td>{f(r.box.ratio, 2)}:1</td><td>{f(r.top)} mph</td><td>{c.cvt ? `${f(r.launch.force, 0)} N` : '—'}</td></tr>)}</tbody></table></div>
        </Tile>
      </Section>
      <Section id="drive-performance" title="Performance" hint="Preliminary estimates using the current vehicle, engine and gearing. Settings holds the engine curve, RPM limits and acceleration run duration.">
        <Bento className="drive-chart-grid">
          <Tile span={6} title="Speed versus time" className="drive-chart-tile" hint="Full throttle on level ground from rest, with ideal CVT shifting. Excludes rotating inertia, weight transfer and engine spool-up."><Acceleration c={c} curve={curve} duration={duration} /></Tile>
          <Tile span={6} title="Tractive force versus speed" className="drive-chart-tile" hint="Available tire force after traction limiting, compared with rolling resistance and aerodynamic drag."><DriveChart title="Tractive force and road resistance" unit="N" series={[{ name: 'Available force', pts: result.samples.filter(p => p.valid).map(p => [p.mph, p.force]) }, { name: 'Road resistance', pts: result.samples.map(p => [p.mph, p.force - p.net]) }]} /></Tile>
          <Tile span={6} title="Engine torque and power" className="drive-chart-tile" hint="Torque uses the left axis in N·m; horsepower uses the right axis. Both share engine RPM. Edit the curve in Settings."><EngineChart curve={curve} /></Tile>
          <Tile span={6} title={c.cvt ? 'CVT ratio versus speed' : 'Fixed coupling ratio'} className="drive-chart-tile" hint="Input RPM divided by output RPM. The ideal CVT shift model holds target engine RPM within its configured ratio range."><DriveChart title="Transmission ratio" unit=":1" series={[{ name: c.cvt ? 'CVT' : 'Fixed coupling', pts: result.samples.map(p => [p.mph, p.cvt]) }]} /></Tile>
        </Bento>
      </Section>
      <Section id="drive-shafts" title="Shaft comparison" hint="Each shaft toggle controls both aligned plots. Torque is before the tire grip limit; gaps indicate RPM outside engine data. During clutch slip, downstream RPM follows wheel speed.">
        <Tile title="Shaft RPM and torque"><PowerFlow c={c} curve={curve} result={result} /></Tile>
      </Section>
      <Section id="drive-tradeoffs" title="Tire and gear tradeoffs" hint="Explore alternative tire sizes and gear dimensions. These sweeps leave the shared vehicle and saved design unchanged.">
        <Bento className="drive-trade-grid">
          <Tile span={6} title="Rolling diameter sweep" hint="Loaded rolling diameter comes from the shared Vehicle settings. Speed is on the left axis; launch force on the right."><DiameterSweep c={c} curve={curve} /></Tile>
          <TradeCurves c={c} curve={curve} Tile={Tile} />
        </Bento>
      </Section>
    </div>
  </main>;
}

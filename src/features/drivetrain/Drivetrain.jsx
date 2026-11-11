// The Drivetrain page: the gearbox (shaft layout, tooth loads, design summary), performance charts, shaft comparison
// and the tire and gear tradeoffs, for the design DriveWorkspace provides.
import { useState } from 'react';
import { Bento, PageHeader, Section, Tile } from '../../components/layout/Bento.jsx';
import { Switch } from '../../components/ui/fields.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { fixed as f, loadJSON, saveJSON } from '../../lib/format.js';
import { DiameterSweep } from './DiameterSweep.jsx';
import { useDrive } from './DriveWorkspace.jsx';
import { EngineChart } from './EngineChart.jsx';
import { ForceChart } from './ForceChart.jsx';
import { GearDiagram } from './GearDiagram.jsx';
import { GearReadouts } from './GearReadouts.jsx';
import { ReductionSweep } from './ReductionSweep.jsx';
import { DriveChart, PowerFlow, ToothLoads, TradeCurves } from './Visuals.jsx';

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

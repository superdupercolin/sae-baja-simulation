import { gearbox } from '../../engine/drivetrain.js';
import { useEffect, useMemo } from 'react';
import { Bento, Section, Tile } from '../../components/layout/Bento.jsx';
import { CompareTable, Row } from '../../components/ui/CompareTable.jsx';
import { Note } from '../../components/ui/display.jsx';
import { useCurrents, useRollAxis } from '../../hooks/useSuspension.js';
import { SCENARIOS } from '../../lib/scenarios.js';
import { fmt } from '../../lib/format.js';
import { useStore } from '../../state/store.js';
import { CarView } from '../car/CarView.jsx';
import { MotionDock } from '../car/MotionDock.jsx';
import { DriveSimulations } from '../drivetrain/DriveSims.jsx';
import { LiveGearDiagram } from '../drivetrain/Drivetrain.jsx';
import { useDrive } from '../drivetrain/DriveWorkspace.jsx';
import { LinkLoads } from '../loads/LinkLoads.jsx';
import { Simulations } from './Simulations.jsx';
import './simulation.css';

export function SimulationPage() {
  const scenario = useStore(s => s.scenario);
  const sims = useStore(s => s.sims);
  const height = useStore(s => s.sim.H);
  const cur = useCurrents(), ra = useRollAxis(cur);
  const { base: c, curve } = useDrive();
  const powered = scenario === 'accel' || scenario === 'hill';
  const name = SCENARIOS.find(s => s.value === scenario)?.label;
  const landing = sims.landing;
  // A deep link from the gearbox's landing check opens that test.
  useEffect(() => {
    if (location.hash === '#sim-landing') useStore.getState().setMotion('drop');
  }, []);
  return <main className="page simulation-page" aria-label="Simulation">
    <header className="drive-heading"><h1>Simulation</h1><span>{name}</span><div className="actions"><a href="#suspension">Edit suspension</a><a href="#drivetrain">Edit drivetrain</a></div></header>
    <Section title="Vehicle response" hint="The selected test uses the current saved vehicle and both applied designs. Acceleration and hill climb solve suspension motion and powertrain forces together. Other tests prescribe their road, braking or cornering input. Geometry and CVT animation share the plots' timeline.">
      <Bento className="simulation-views">
        <CarView cur={cur} ra={ra} simulation />
        {powered && <PowertrainView c={c} curve={curve} />}
      </Bento>
    </Section>
    {powered && <DriveSimulations />}
    {sims.scenarios?.[scenario] && <Simulations />}
    {scenario === 'drop' && <Section id="sim-landing" title="Gearbox landing load" hint="Upper-bound backdrive load for a speed mismatch at touchdown: tire friction times the driven tires' peak normal load times rolling radius. This is a strength screen, not a wheelspin or belt-slip impact model. No additional service factor is applied.">
      <Tile title={`${fmt(height, 1)} ft drop`} flush>
        {landing ? <CompareTable columns={landing.stages.map((_, i) => [`Stage ${i + 1}`, 'var(--muted)'])}>
          <Row label="Landing bending margin (×)" values={landing.stages.map(s => fmt(s.safety, 2))} />
          <Row label="Peak output torque (N·m)" wide={fmt(landing.torque, 0)} />
          <Row label="Relative to engine torque" wide={`${fmt(landing.ratio, 1)}×`} />
        </CompareTable> : <Note>Landing response unavailable. Check the vehicle and suspension settings.</Note>}
      </Tile>
    </Section>}
    {sims.scenarios?.[scenario] && <LinkLoads />}
    {sims.error && <Note>{sims.error}</Note>}
    <MotionDock />
  </main>;
}

// Use the applied design; a candidate preview on Drivetrain never changes a test.
function PowertrainView({ c, curve }) {
  const box = useMemo(() => gearbox(c, curve), [c, curve]);
  return <Tile title="Powertrain" span={4} hint="CVT belt position follows the selected run at the playback time. Gears are to scale; engine, pulleys, connections and wheel are schematic."><LiveGearDiagram box={box} c={c} showDrivetrain /></Tile>;
}

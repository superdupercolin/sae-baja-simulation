import { gearbox } from '../../engine/drivetrain.js';
import { useEffect, useMemo } from 'react';
import { Bento, Section, Tile } from '../../components/layout/Bento.jsx';
import { Note } from '../../components/ui/display.jsx';
import { useCurrents, useRollAxis } from '../../hooks/useSuspension.js';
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
  const cur = useCurrents(), ra = useRollAxis(cur);
  const { base: c, curve } = useDrive();
  const powered = scenario === 'accel' || scenario === 'hill';
  // A deep link from the gearbox's landing check opens that test.
  useEffect(() => {
    if (location.hash === '#sim-landing') useStore.getState().setMotion('drop');
  }, []);
  return <main className="page simulation-page" aria-label="Simulation">
    {/* on a wide screen the animated car stays pinned in the left column while the charts scroll beside it; the
        wrapper ends the columns, so the pinned car stops above the link loads */}
    <div className="simulation-columns">
    <header className="drive-heading"><h1>Simulation</h1></header>
    <div className="simulation-side"><Section title="Vehicle response" hint="The selected test uses the current saved vehicle and both applied designs. Acceleration and hill climb solve suspension motion and powertrain forces together. Other tests prescribe their road, braking or cornering input. Geometry and CVT animation share the plots' timeline.">
      <Bento className="simulation-views">
        <CarView cur={cur} ra={ra} simulation />
        {powered && <PowertrainView c={c} curve={curve} />}
      </Bento>
    </Section></div>
    <div className="simulation-main">
    {powered && <DriveSimulations />}
    {sims.scenarios?.[scenario] && <Simulations />}
    {sims.error && <Note>{sims.error}</Note>}
    </div>
    </div>
    {/* below both columns on a wide screen, so the front and rear loads have the whole width */}
    {sims.scenarios?.[scenario] && <LinkLoads />}
    <MotionDock />
  </main>;
}

// Use the applied design; a candidate preview on Drivetrain never changes a test.
function PowertrainView({ c, curve }) {
  const box = useMemo(() => gearbox(c, curve), [c, curve]);
  return <Tile title="Powertrain" span={4} hint="CVT belt position follows the selected run at the playback time. Gears are to scale; engine, pulleys, connections and wheel are schematic."><LiveGearDiagram box={box} c={c} showDrivetrain /></Tile>;
}

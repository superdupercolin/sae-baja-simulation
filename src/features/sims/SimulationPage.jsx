import { gearbox } from '../../engine/drivetrain.js';
import { useEffect, useMemo } from 'react';
import { Bento, PageHeader, Section, Tile } from '../../components/layout/Bento.jsx';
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

// The page's sections, as the navbar's second row links to them (as on Suspension and Drivetrain, so the page title
// and the first row sit at the same height on every design page and on this one).
export const SIM_SECTIONS = [['sec-vehicle', 'Vehicle response'], ['sec-sims', 'Suspension response'], ['drive-sims', 'Speed and powertrain'], ['sec-loads', 'Link loads']];

// Second row of the navbar on this page: links to its sections.
export function SimulationNav() {
  return <nav className="subnav subnav__links" aria-label="Simulation sections">
    {SIM_SECTIONS.map(([id, label]) => <a key={id} href={`#${id}`}>{label}</a>)}
  </nav>;
}

export function SimulationPage() {
  const scenario = useStore(s => s.scenario);
  const sims = useStore(s => s.sims);
  const cur = useCurrents(), ra = useRollAxis(cur);
  const { base: c, curve } = useDrive();
  // a test with a CVT ratio over time (the full-throttle runs and the held speeds) moves the belt; the rest show launch
  const shifting = useStore(s => s.sims.powertrain?.[s.scenario]?.final?.cvt != null);
  // A deep link from the gearbox's landing check opens that test.
  useEffect(() => {
    if (location.hash === '#sim-landing') useStore.getState().setMotion('drop');
  }, []);
  return <main className="page simulation-page" aria-label="Simulation">
    <PageHeader title="Simulation" />
    {/* on a wide screen the two columns share one grid of rows (simulation.css): the car beside the first three rows of
        charts, the powertrain beside the last */}
    <div className="simulation-columns">
    <div className="simulation-side"><Section id="sec-vehicle" title="Vehicle response" hint="The selected test uses the current saved vehicle and both applied designs. Acceleration and hill climb solve suspension motion and powertrain forces together. Other tests prescribe their road, braking or cornering input. Geometry and CVT animation share the plots' timeline.">
      <Bento className="simulation-views">
        <CarView cur={cur} ra={ra} simulation />
        <PowertrainView c={c} curve={curve} shifting={shifting} />
      </Bento>
    </Section></div>
    <div className="simulation-main">
    {/* every test has a suspension response, so it comes first; then its powertrain (a plot it doesn't model is empty) */}
    {sims.scenarios?.[scenario] && <Simulations />}
    <DriveSimulations />
    {sims.error && <Note>{sims.error}</Note>}
    </div>
    </div>
    {/* below both columns on a wide screen, so the front and rear loads have the whole width */}
    {sims.scenarios?.[scenario] && <LinkLoads />}
    <MotionDock />
  </main>;
}

// Use the applied design; a candidate preview on Drivetrain never changes a test.
// Always shown, so the layout doesn't change with the test; a test with no CVT ratio (at rest, braking, a drop) leaves
// the CVT at its launch ratio.
function PowertrainView({ c, curve, shifting }) {
  const box = useMemo(() => gearbox(c, curve), [c, curve]);
  return <Tile title="Powertrain" data-focus="sim-powertrain" unit={shifting ? undefined : 'Launch ratio'} span={4} hint="The CVT belt position follows the test at the playback time: the full-throttle run in Acceleration and Hill climb, the shift law at the test speed in Bump, Roll and Corner. Static, Brake and Drop have no ratio to follow and show it at its launch ratio. Gears are to scale; engine, pulleys, connections and wheel are schematic."><LiveGearDiagram box={box} c={c} showDrivetrain fit /></Tile>;
}

import { gearbox } from '../../engine/drivetrain.js';
import { useEffect, useMemo } from 'react';
import { Bento, PageHeader } from '../../components/layout/Bento.jsx';
import { Viewer } from '../../components/viewer/Viewer.jsx';
import { Note } from '../../components/ui/display.jsx';
import { useCurrents, useRollAxis } from '../../hooks/useSuspension.js';
import { useStore } from '../../state/store.js';
import { DEMO } from '../../lib/demo.js';
import { CAR_VIEWS, CarScene, DriverSwitch, ORBIT_HELP } from '../car/CarView.jsx';
import { MotionDock } from '../car/MotionDock.jsx';
import { DriveSimulations } from '../drivetrain/DriveSims.jsx';
import { LiveGearDiagram } from '../drivetrain/LiveGearDiagram.jsx';
import { useDrive } from '../drivetrain/DriveWorkspace.jsx';
import { FrameLine } from '../frame/FrameLine.jsx';
import { LinkLoads } from '../loads/LinkLoads.jsx';
import { Simulations } from './Simulations.jsx';

// The page's sections, as the navbar's second row links to them (as on Suspension and Drivetrain, so the page title
// and the first row sit at the same height on every design page and on this one).
export const SIM_SECTIONS = [['sec-vehicle', 'Vehicle response'], ['sec-sims', 'Suspension response'], ['drive-sims', 'Speed and powertrain'], ['sec-loads', 'Link loads']];

const VIEWS = [{ options: CAR_VIEWS }];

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
  const carView = useStore(s => s.carView), carZoom = useStore(s => s.carZoom), { setCarView, setCarZoom } = useStore.getState();
  const { base: c, curve } = useDrive();
  // a test with a CVT ratio over time (the full-throttle runs and the held speeds) moves the belt; the rest show launch
  const shifting = useStore(s => s.sims.powertrain?.[s.scenario]?.final?.cvt != null);
  // A deep link from the gearbox's landing check opens that test.
  useEffect(() => {
    if (location.hash === '#sim-landing') useStore.getState().setMotion('drop');
  }, []);
  return <main className="page simulation-page" aria-label="Simulation">
    <PageHeader title="Simulation" hint="Pick a test in the bar at the bottom. It uses the current saved vehicle and both applied designs. Acceleration and hill climb solve suspension motion and powertrain forces together; the other tests prescribe their road, braking or cornering input. The car, the CVT and the plots share one timeline." />
    {/* on a wide screen the two columns share one grid of rows (simulation.css): the car beside the first three rows of
        charts, the powertrain beside the last */}
    <div className="simulation-columns">
    <div className="simulation-side"><section id="sec-vehicle" className="section" aria-label="Vehicle response">
      <h2 className="visually-hidden">Vehicle response</h2>
      <Bento className="simulation-views">
        <Viewer label="Whole car" className="car-view" data-focus="sim-car" views={VIEWS} view={carView} onView={setCarView} zoom={carZoom} onZoom={setCarZoom}
          settings={<DriverSwitch />} help={`${ORBIT_HELP} Axes as in ISO 8855: X forward, Y left, Z up.`}>
          <CarScene cur={cur} ra={ra}>{!DEMO && <FrameLine />}</CarScene>
        </Viewer>
        <PowertrainView c={c} curve={curve} shifting={shifting} />
      </Bento>
    </section></div>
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
  return <LiveGearDiagram label="Powertrain" className="drive-powertrain" data-focus="sim-powertrain" box={box} c={c} showDrivetrain
    note={shifting || !c.cvt ? undefined : 'CVT at launch ratio'}
    help="The CVT follows the test's ratio; Static, Brake and Drop show it at launch. Shaft rotation is slowed for playback." />;
}

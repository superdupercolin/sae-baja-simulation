import { MotionDock } from './features/car/MotionDock.jsx';
import { WholeCar } from './features/car/WholeCar.jsx';
import { Geometry } from './features/geometry/Geometry.jsx';
import { LinkLoads } from './features/loads/LinkLoads.jsx';
import { Simulations } from './features/sims/Simulations.jsx';
import { DesignChecks } from './features/summary/DesignChecks.jsx';
import { TravelCurves } from './features/travel/TravelCurves.jsx';

const SECTIONS = [['sec-travel', 'Travel curves'], ['sec-geo', 'Geometry'], ['sec-car', 'Whole car'], ['sec-sims', 'Simulations'], ['sec-loads', 'Link loads']];

// Second row of the navbar on this page: links to its sections.
export function SuspensionNav() {
  return (
    <nav className="subnav subnav__links" aria-label="Sections">
      {SECTIONS.map(([id, label]) => <a key={id} href={`#${id}`}>{label}</a>)}
    </nav>
  );
}

// The suspension page. Assumptions and sources is its own page (features/notes).
export default function App() {
  return (
    <div className="page">
      <main className="page__body">
        <DesignChecks />
        <TravelCurves />
        <Geometry />
        <WholeCar />
        <Simulations />
        <LinkLoads />
      </main>
      <MotionDock />
    </div>
  );
}

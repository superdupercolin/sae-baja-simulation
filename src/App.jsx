import { MotionDock } from './features/car/MotionDock.jsx';
import { WholeCar } from './features/car/WholeCar.jsx';
import { Geometry } from './features/geometry/Geometry.jsx';
import { LinkLoads } from './features/loads/LinkLoads.jsx';
import { Simulations } from './features/sims/Simulations.jsx';
import { Summary } from './features/summary/Summary.jsx';
import { TravelCurves } from './features/travel/TravelCurves.jsx';

const SECTIONS = [['sec-car', 'Whole car'], ['sec-geo', 'Geometry'], ['sec-travel', 'Travel curves'], ['sec-sims', 'Simulations'], ['sec-loads', 'Link loads']];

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
      <header className="page__head">
        <h1>Baja A-arm kinematics</h1>
        <p>Front and rear double A-arm suspensions, each designed on its own. Fox Float 3 air shocks set the travel. Inches and degrees.</p>
      </header>
      <main className="page__body">
        <Summary />
        <WholeCar />
        <Geometry />
        <TravelCurves />
        <Simulations />
        <LinkLoads />
      </main>
      <MotionDock />
    </div>
  );
}

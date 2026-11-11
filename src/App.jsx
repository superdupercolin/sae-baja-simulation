import { PageHeader } from './components/layout/Bento.jsx';
import { Geometry } from './features/geometry/Geometry.jsx';
import { TravelCurves } from './features/travel/TravelCurves.jsx';

const SECTIONS = [['sec-travel', 'Travel curves'], ['sec-ride', 'Ride and roll'], ['sec-geo', 'Geometry']];

// Second row of the navbar on this page: links to its sections.
export function SuspensionNav() {
  return (
    <nav className="subnav subnav__links" aria-label="Sections">
      {SECTIONS.map(([id, label]) => <a key={id} href={`#${id}`}>{label}</a>)}
    </nav>
  );
}

// The suspension page: geometry and travel only (link loads, static included, are on Simulation). Assumptions and sources is its own page (features/notes).
export default function App() {
  return (
    <div className="page suspension-page">
      <main className="page__body">
        <PageHeader title="Suspension" />
        <TravelCurves />
        <Geometry />
      </main>
    </div>
  );
}

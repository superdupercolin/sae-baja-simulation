import { Geometry } from './features/geometry/Geometry.jsx';
import { LinkLoads } from './features/loads/LinkLoads.jsx';
import { TravelCurves } from './features/travel/TravelCurves.jsx';

const SECTIONS = [['sec-travel', 'Travel curves'], ['sec-geo', 'Geometry'], ['sec-loads', 'Link loads']];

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
    <div className="page suspension-page">
      <main className="page__body">
        <header className="drive-heading"><h1>Suspension</h1></header>
        <TravelCurves />
        <Geometry />
        <LinkLoads />
      </main>
    </div>
  );
}

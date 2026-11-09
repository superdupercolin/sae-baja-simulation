import { Segmented } from './components/ui/Segmented.jsx';
import { MotionDock } from './features/car/MotionDock.jsx';
import { WholeCar } from './features/car/WholeCar.jsx';
import { Geometry } from './features/geometry/Geometry.jsx';
import { LinkLoads } from './features/loads/LinkLoads.jsx';
import { Notes } from './features/notes/Notes.jsx';
import { Simulations } from './features/sims/Simulations.jsx';
import { Summary } from './features/summary/Summary.jsx';
import { TravelCurves } from './features/travel/TravelCurves.jsx';
import { useStore } from './state/store.js';

const SECTIONS = [['sec-car', 'Whole car'], ['sec-geo', 'Geometry'], ['sec-travel', 'Travel curves'], ['sec-sims', 'Simulations'], ['sec-loads', 'Link loads']];
const TABS = [
  { value: 'design', label: 'Design', id: 'tabBtnDesign', controls: 'tabDesign' },
  { value: 'notes', label: 'Assumptions and sources', id: 'tabBtnNotes', controls: 'tabNotes' },
];

// Second row of the navbar on this page: section links and the Design / Assumptions tabs.
export function SuspensionNav() {
  const tab = useStore((s) => s.tab);
  const setTab = useStore((s) => s.setTab);

  // switching tabs scrolls back up to the top of the panel if the page is below it
  const changeTab = (t) => {
    setTab(t);
    requestAnimationFrame(() => {
      const bar = document.querySelector('.navbar-wrap'), el = document.getElementById(t === 'notes' ? 'tabNotes' : 'tabDesign');
      const sticky = bar && getComputedStyle(bar).position === 'sticky';
      const y = el.getBoundingClientRect().top + window.scrollY - (sticky ? bar.offsetHeight : 0) - 8;
      if (window.scrollY > y) window.scrollTo(0, y);
    });
  };
  // section links work from either tab
  const jump = (e, id) => {
    if (tab === 'design') return;
    e.preventDefault();
    setTab('design');
    requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView());
  };

  return (
    <div className="subnav">
      <nav className="subnav__links" aria-label="Sections">
        {SECTIONS.map(([id, label]) => <a key={id} href={`#${id}`} onClick={(e) => jump(e, id)}>{label}</a>)}
      </nav>
      <Segmented tabs className="subnav__tabs" label="Page sections" options={TABS} value={tab} onChange={changeTab} />
    </div>
  );
}

export default function App() {
  const tab = useStore((s) => s.tab);
  return (
    <div className="page">
      <header className="page__head">
        <h1>Baja A-arm kinematics</h1>
        <p>Front and rear double A-arm suspensions, each designed on its own. Fox Float 3 air shocks set the travel. Inches and degrees.</p>
      </header>
      <main id="tabDesign" role="tabpanel" aria-labelledby="tabBtnDesign" className="tabpanel" hidden={tab !== 'design'}>
        <Summary />
        <WholeCar />
        <Geometry />
        <TravelCurves />
        <Simulations />
        <LinkLoads />
      </main>
      <div id="tabNotes" role="tabpanel" aria-labelledby="tabBtnNotes" className="tabpanel" hidden={tab !== 'notes'}>
        <Notes />
      </div>
      {tab === 'design' && <MotionDock />}
    </div>
  );
}

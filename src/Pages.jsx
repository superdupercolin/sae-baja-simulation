import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import App, { SuspensionNav } from './App.jsx';
import { Navbar } from './components/layout/Navbar.jsx';
import { VehicleSetup } from './features/vehicle/VehicleSetup.jsx';
import { SimulationPage } from './features/sims/SimulationPage.jsx';
import { useStore } from './state/store.js';
import { useSettingsDrawer } from './state/settingsDrawer.js';
import Drivetrain, { DrivetrainNav, DRIVE_SECTIONS } from './features/drivetrain/Drivetrain.jsx';
import { DriveWorkspace } from './features/drivetrain/DriveWorkspace.jsx';
import { Notes } from './features/notes/Notes.jsx';
import { Compare } from './features/compare/Compare.jsx';
import { ProfilesMenu } from './features/profiles/ProfilesMenu.jsx';

// Section links retain their owning page, including direct links and browser history.
const pageOf = (hash) => (['#simulation', '#sec-sims', '#drive-sims', '#sim-landing', '#sec-loads'].includes(hash) ? 'simulation' : hash === '#drivetrain' || DRIVE_SECTIONS.some(([id]) => hash === `#${id}`) ? 'drivetrain' : hash === '#assumptions' ? 'assumptions' : hash === '#compare' ? 'compare' : 'suspension');

// The navbar's order, which sets the way a page change slides: to a page further right, the page moves left.
const ORDER = ['suspension', 'drivetrain', 'simulation', 'compare', 'assumptions'];
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// Changing page is a view transition (layout.css "page transitions"): the old page slides and fades out as the new one
// comes in, while the navbar, dock and Settings drawer stay in place. Section links within a page, browsers without
// view transitions and reduced motion change at once.
function turnPage(from, to, change) {
  if (from === to || !document.startViewTransition || calm()) return change();
  const root = document.documentElement, dir = ORDER.indexOf(to) > ORDER.indexOf(from) ? 'forward' : 'back';
  root.dataset.pageTurn = dir;
  const t = document.startViewTransition(() => flushSync(change));
  t.ready.catch(() => {}); // a quicker second change skips this one's animation (its page still changes)
  t.finished.finally(() => { if (root.dataset.pageTurn === dir) delete root.dataset.pageTurn; });
}

export default function Pages() {
  const setupOpen=useSettingsDrawer(s=>s.open);
  const [hash, setHash] = useState(() => location.hash);
  const page = pageOf(hash);
  useEffect(() => {
    let at = location.hash;
    const update = () => { const from = at; at = location.hash; turnPage(pageOf(from), pageOf(at), () => setHash(at)); };
    window.addEventListener('hashchange', update); return () => window.removeEventListener('hashchange', update);
  }, []);
  // switching pages starts at the top (section links within a page keep their own scrolling); before paint, so a
  // page transition captures the new page where it will be
  const shown = useRef(page);
  useLayoutEffect(() => {
    const section = hash.startsWith('#drive-') || hash.startsWith('#sec-') ? document.getElementById(hash.slice(1)) : null;
    if (section) section.scrollIntoView();
    else if (shown.current !== page || hash === '#drivetrain') window.scrollTo(0, 0);
    shown.current = page;
  }, [page, hash]);
  useEffect(() => {
    useStore.setState(s => ({ simulationView: page === 'simulation', pb: { ...s.pb, playing: false } }));
  }, [page]);
  const pages = [
    { href: '#suspension', label: 'Suspension', current: page === 'suspension' },
    { href: '#drivetrain', label: 'Drivetrain', current: page === 'drivetrain' },
    { href: '#simulation', label: 'Simulation', current: page === 'simulation' },
    { href: '#compare', label: 'Compare', current: page === 'compare' },
    { href: '#assumptions', label: 'Assumptions and sources', short: 'Assumptions', current: page === 'assumptions' },
  ];
  const content = <><div className={setupOpen?'vehicle-workspace vehicle-workspace--open':'vehicle-workspace'}><Navbar pages={pages} settings={page !== 'simulation'} tools={<ProfilesMenu />}>{page === 'suspension' ? <SuspensionNav /> : page === 'drivetrain' ? <DrivetrainNav /> : null}</Navbar>{page === 'simulation' ? <SimulationPage /> : page === 'drivetrain' ? <Drivetrain /> : page === 'assumptions' ? <Notes /> : page === 'compare' ? <Compare /> : <App />}</div><VehicleSetup page={page}/></>;
  return <DriveWorkspace>{content}</DriveWorkspace>;
}

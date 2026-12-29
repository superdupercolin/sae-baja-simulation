import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import App, { SuspensionNav } from './App.jsx';
import { Navbar } from './components/layout/Navbar.jsx';
import { VehicleSetup } from './features/vehicle/VehicleSetup.jsx';
import { SIM_SECTIONS, SimulationNav, SimulationPage } from './features/sims/SimulationPage.jsx';
import { useStore } from './state/store.js';
import { useCompareDrawer, useSettingsDrawer } from './state/settingsDrawer.js';
import Drivetrain from './features/drivetrain/Drivetrain.jsx';
import { DrivetrainNav, DRIVE_SECTIONS } from './features/drivetrain/DrivetrainNav.jsx';
import { DriveWorkspace } from './features/drivetrain/DriveWorkspace.jsx';
import { Notes, ReferenceNav } from './features/notes/Notes.jsx';
import { TOPICS } from './lib/assumptions.js';
import { DEMO } from './lib/demo.js';
import { FRAME_SECTIONS, FrameNav, FramePage } from './features/frame/FramePage.jsx';
import { CompareButton } from './features/compare/CompareButton.jsx';
import { CompareDrawer } from './features/compare/CompareDrawer.jsx';
import { ProfilesMenu } from './features/profiles/ProfilesMenu.jsx';

// Section links retain their owning page, including direct links and browser history.
const pageOf = (hash) => (hash === '#frame' || FRAME_SECTIONS.some(([id]) => hash === `#${id}`) ? 'frame' : ['#simulation', '#sim-landing'].includes(hash) || SIM_SECTIONS.some(([id]) => hash === `#${id}`) ? 'simulation' : hash === '#drivetrain' || DRIVE_SECTIONS.some(([id]) => hash === `#${id}`) ? 'drivetrain' : ['#resources', '#assumptions'].includes(hash) || TOPICS.some((t) => hash === `#${t.anchor}`) ? 'resources' : 'suspension');

// #compare (an old Compare page link, a proposal's link, an agent's show_on_screen) opens the Compare drawer over the
// page in use, and the address goes back to that page's. The demo only restores the address.
function openCompare(back) {
  if (location.hash !== '#compare') return false;
  useCompareDrawer.getState().setOpen(true);
  history.replaceState(history.state, '', location.pathname + location.search + back);
  return true;
}

// The navbar's order, which sets the way a page change slides: to a page further right, the page moves left.
const ORDER = ['suspension', 'frame', 'drivetrain', 'simulation', 'resources'];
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
  const settingsOpen = useSettingsDrawer((s) => s.open), compareOpen = useCompareDrawer((s) => s.open);
  const drawerOpen = settingsOpen || compareOpen;
  const [hash, setHash] = useState(() => { openCompare(''); return location.hash; });
  const page = pageOf(hash);
  useEffect(() => {
    let at = location.hash;
    const update = () => { if (openCompare(at)) return; const from = at; at = location.hash; turnPage(pageOf(from), pageOf(at), () => setHash(at)); };
    window.addEventListener('hashchange', update); return () => window.removeEventListener('hashchange', update);
  }, []);
  // switching pages starts at the top (section links within a page keep their own scrolling), and so does each topic
  // of the Resources page (#ref-*: one topic on screen at a time); before paint, so a page transition captures the
  // new page where it will be
  const shown = useRef(page);
  useLayoutEffect(() => {
    const section = hash.startsWith('#drive-') || hash.startsWith('#sec-') || hash.startsWith('#frame-') ? document.getElementById(hash.slice(1)) : null;
    if (section) section.scrollIntoView();
    else if (shown.current !== page || hash === '#drivetrain' || page === 'resources') window.scrollTo(0, 0);
    shown.current = page;
  }, [page, hash]);
  useEffect(() => {
    useStore.setState(s => ({ simulationView: page === 'simulation', pb: { ...s.pb, playing: false } }));
  }, [page]);
  const pages = [
    { href: '#suspension', label: 'Suspension', current: page === 'suspension' },
    { href: '#frame', label: 'Frame', current: page === 'frame' },
    { href: '#drivetrain', label: 'Drivetrain', current: page === 'drivetrain' },
    { href: '#simulation', label: 'Simulation', current: page === 'simulation' },
    { href: '#resources', label: 'Resources', current: page === 'resources' },
  ];
  const tools = DEMO ? <a className="btn btn--quiet navbar__about" href="../">About</a> : <><CompareButton /><ProfilesMenu /></>;
  return <DriveWorkspace>
    <div className={drawerOpen ? 'vehicle-workspace vehicle-workspace--open' : 'vehicle-workspace'}>
      <Navbar pages={pages} tools={tools}>
        {page === 'suspension' ? <SuspensionNav /> : page === 'drivetrain' ? <DrivetrainNav /> : page === 'simulation' ? <SimulationNav /> : page === 'frame' ? <FrameNav /> : page === 'resources' ? <ReferenceNav hash={hash} /> : null}
      </Navbar>
      {page === 'simulation' ? <SimulationPage /> : page === 'frame' ? <FramePage /> : page === 'drivetrain' ? <Drivetrain /> : page === 'resources' ? <Notes hash={hash} /> : <App />}
    </div>
    <VehicleSetup page={page} />
    {!DEMO && <CompareDrawer />}
  </DriveWorkspace>;
}

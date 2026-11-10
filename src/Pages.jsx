import { useEffect, useRef, useState } from 'react';
import App, { SuspensionNav } from './App.jsx';
import { Navbar } from './components/layout/Navbar.jsx';
import { VehicleSetup } from './features/vehicle/VehicleSetup.jsx';
import { useSettingsDrawer } from './state/settingsDrawer.js';
import Drivetrain, { DrivetrainNav, DRIVE_SECTIONS } from './features/drivetrain/Drivetrain.jsx';
import { DriveWorkspace } from './features/drivetrain/DriveWorkspace.jsx';
import { Notes } from './features/notes/Notes.jsx';
import { Compare } from './features/compare/Compare.jsx';
import { ProfilesMenu } from './features/profiles/ProfilesMenu.jsx';

// Section links retain their owning page, including direct links and browser history.
const pageOf = (hash) => (hash === '#drivetrain' || DRIVE_SECTIONS.some(([id]) => hash === `#${id}`) ? 'drivetrain' : hash === '#assumptions' ? 'assumptions' : hash === '#compare' ? 'compare' : 'suspension');

export default function Pages() {
  const setupOpen=useSettingsDrawer(s=>s.open);
  const [hash, setHash] = useState(() => location.hash);
  const page = pageOf(hash);
  useEffect(() => { const update = () => setHash(location.hash); window.addEventListener('hashchange', update); return () => window.removeEventListener('hashchange', update); }, []);
  // switching pages starts at the top (section links within a page keep their own scrolling)
  const shown = useRef(page);
  useEffect(() => {
    const section = hash.startsWith('#drive-') || hash.startsWith('#sec-') ? document.getElementById(hash.slice(1)) : null;
    if (section) section.scrollIntoView();
    else if (shown.current !== page || hash === '#drivetrain') window.scrollTo(0, 0);
    shown.current = page;
  }, [page, hash]);
  const pages = [
    { href: '#suspension', label: 'Suspension', current: page === 'suspension' },
    { href: '#drivetrain', label: 'Drivetrain', current: page === 'drivetrain' },
    { href: '#compare', label: 'Compare', current: page === 'compare' },
    { href: '#assumptions', label: 'Assumptions and sources', short: 'Assumptions', current: page === 'assumptions' },
  ];
  const content = <><div className={setupOpen?'vehicle-workspace vehicle-workspace--open':'vehicle-workspace'}><Navbar pages={pages} settings={page === 'assumptions' || page === 'compare'} tools={<ProfilesMenu />}>{page === 'suspension' ? <SuspensionNav /> : page === 'drivetrain' ? <DrivetrainNav /> : null}</Navbar>{page === 'drivetrain' ? <Drivetrain /> : page === 'assumptions' ? <Notes /> : page === 'compare' ? <Compare /> : <App />}</div><VehicleSetup page={page}/></>;
  return page === 'drivetrain' ? <DriveWorkspace>{content}</DriveWorkspace> : content;
}

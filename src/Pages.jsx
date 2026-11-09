import { useEffect, useRef, useState } from 'react';
import App, { SuspensionNav } from './App.jsx';
import { Navbar } from './components/layout/Navbar.jsx';
import { VehicleSetup } from './features/vehicle/VehicleSetup.jsx';
import { useVehicleSetup } from './state/vehicleSetup.js';
import Drivetrain from './features/drivetrain/Drivetrain.jsx';
import { Notes } from './features/notes/Notes.jsx';

// #drivetrain and #assumptions are pages; anything else (including section anchors) is the suspension page.
const pageOf = (hash) => (hash === '#drivetrain' ? 'drivetrain' : hash === '#assumptions' ? 'assumptions' : 'suspension');

export default function Pages() {
  const setupOpen=useVehicleSetup(s=>s.open);
  const [page, setPage] = useState(() => pageOf(location.hash));
  useEffect(() => { const update = () => setPage(pageOf(location.hash)); window.addEventListener('hashchange', update); return () => window.removeEventListener('hashchange', update); }, []);
  // switching pages starts at the top (section links within a page keep their own scrolling)
  const shown = useRef(page);
  useEffect(() => { if (shown.current !== page) { shown.current = page; window.scrollTo(0, 0); } }, [page]);
  const pages = [
    { href: '#suspension', label: 'Suspension', current: page === 'suspension' },
    { href: '#drivetrain', label: 'Drivetrain', current: page === 'drivetrain' },
    { href: '#assumptions', label: 'Assumptions and sources', short: 'Assumptions', current: page === 'assumptions' },
  ];
  return <><div className={setupOpen?'vehicle-workspace--open':undefined}><Navbar pages={pages}>{page === 'suspension' ? <SuspensionNav /> : null}</Navbar>{page === 'drivetrain' ? <Drivetrain /> : page === 'assumptions' ? <Notes /> : <App />}</div><VehicleSetup/></>;
}

import { useEffect, useRef, useState } from 'react';
import App, { SuspensionNav } from './App.jsx';
import { Navbar } from './components/layout/Navbar.jsx';
import Drivetrain from './features/drivetrain/Drivetrain.jsx';

export default function Pages() {
  const [drive,setDrive]=useState(()=>location.hash==='#drivetrain');
  useEffect(()=>{const update=()=>setDrive(location.hash==='#drivetrain');window.addEventListener('hashchange',update);return()=>window.removeEventListener('hashchange',update);},[]);
  // switching pages starts at the top (section links within a page keep their own scrolling)
  const shown = useRef(drive);
  useEffect(() => { if (shown.current !== drive) { shown.current = drive; window.scrollTo(0, 0); } }, [drive]);
  const pages = [
    { href: '#suspension', label: 'Suspension', current: !drive },
    { href: '#drivetrain', label: 'Drivetrain', current: drive },
  ];
  return <><Navbar pages={pages}>{drive ? null : <SuspensionNav />}</Navbar>{drive?<Drivetrain/>:<App/>}</>;
}

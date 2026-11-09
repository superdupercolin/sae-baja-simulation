import { useEffect, useState } from 'react';
import App from './App.jsx';
import Drivetrain from './features/drivetrain/Drivetrain.jsx';

export default function Pages() {
  const [drive,setDrive]=useState(()=>location.hash==='#drivetrain');
  useEffect(()=>{const update=()=>setDrive(location.hash==='#drivetrain');window.addEventListener('hashchange',update);return()=>window.removeEventListener('hashchange',update);},[]);
  return <><nav className="discipline-nav" aria-label="Engineering pages"><a href="#suspension" aria-current={!drive?'page':undefined}>Suspension</a><a href="#drivetrain" aria-current={drive?'page':undefined}>Drivetrain</a></nav>{drive?<Drivetrain/>:<App/>}</>;
}

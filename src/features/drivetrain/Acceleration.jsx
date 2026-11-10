import { useMemo } from 'react';
import { acceleration } from '../../engine/drivetrain.js';
import { DriveChart } from './Visuals.jsx';
export function Acceleration({c,curve,duration=30}){
 const sim=useMemo(()=>acceleration(c,curve,{duration}),[c,curve,duration]);
 return <>
 {sim.error?<p role="status">{sim.error}</p>:<><DriveChart title="Vehicle speed versus time" unit="mph" xUnit="s" series={[{name:'Vehicle speed',pts:sim.rows.map(p=>[p.time,p.mph])}]}/>{sim.reason==='engine-data-limit'&&<p>Run stopped at the end of the engine data. Extend the torque curve to simulate further.</p>}</>}
 <p className="drive-provenance">{duration} s · Full throttle · Level ground</p></>;
}

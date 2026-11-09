import { useMemo, useState } from 'react';
import { NumberField } from '../../components/ui/fields.jsx';
import { acceleration } from '../../engine/drivetrain.js';
import { DriveChart } from './Visuals.jsx';
export function Acceleration({c,curve}){
 const [duration,setDuration]=useState(30);
 const sim=useMemo(()=>acceleration(c,curve,{duration}),[c,curve,duration]);
 return <><div className="drive-acceleration-controls"><NumberField label="Run duration" unit="s" value={duration} min={5} max={120} step={5} onCommit={v=>{if(v<5||v>120)return 'Enter 5–120 seconds.';setDuration(v);}}/><span>Full throttle · level ground · from rest</span></div>
 {sim.error?<p role="status">{sim.error}</p>:<><DriveChart title="Vehicle speed versus time" unit="mph" xUnit="s" series={[{name:'Vehicle speed',pts:sim.rows.map(p=>[p.time,p.mph])}]}/>{sim.reason==='engine-data-limit'&&<p>Run stopped at the end of the engine data. Extend the torque curve to simulate further.</p>}</>}
 <p className="drive-provenance">Rough estimate using the illustrative engine curve and ideal CVT shift response.</p></>;
}

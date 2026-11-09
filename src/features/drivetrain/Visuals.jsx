import { useMemo, useState } from 'react';
import { PanelChart } from '../../components/charts/PanelChart.jsx';
import { gearbox, operatingPoint, performance, torqueAt } from '../../engine/drivetrain.js';
const f=(x,n=1)=>Number.isFinite(x)?x.toFixed(n):'—';
const colors=['var(--front)','var(--rear)','var(--muted)'];
export function DriveChart({title,unit,xUnit='mph',series,reference}) {
 return <><div className="drive-legend">{series.map((s,i)=><span key={s.name}><i style={{background:colors[i]}}/>{s.name}</span>)}</div><PanelChart label={title} panels={[{title,unit,dec:1,sfx:` ${unit}`,series:series.map((s,i)=>({...s,color:colors[i]})),refs:reference===undefined?[]:[{y:reference,color:'var(--muted)',label:'Minimum margin'}]}]} cols={series.map(s=>s.name)} colColors={colors} colsFor={()=>1} xUnit={xUnit} tipX={x=>`${f(x)} ${xUnit}`}/></>;
}
export function TradeCurves({c,curve,result,Tile,Bento}) {
 const tires=useMemo(()=>Array.from({length:41},(_,i)=>{const d=16+i*.5;return [d,performance(c,curve,c.stages,d)];}),[c,curve]);
 const margins=(key,start,step)=>[1,2].slice(0,c.stages).map((n)=>({name:`Stage ${n}`,pts:Array.from({length:41},(_,i)=>{const x=start+i*step;return [x,gearbox({...c,[`${key}${n}`]:x},curve).gears[n-1].safety];})}));
 return <Bento>
 <Tile span={6} title="Engine RPM versus vehicle speed" hint="The engagement region assumes clutch slip. These are ideal scheduled RPM, not a transient simulation."><DriveChart title="Engine RPM versus vehicle speed" unit="rpm" series={[{name:'Engine',pts:result.samples.map(p=>[p.mph,p.rpm])}]}/></Tile>
 <Tile span={6} title="CVT ratio versus vehicle speed" hint="Input speed divided by output speed. Fixed mode is unity; CVT ratio is bounded by your settings."><DriveChart title="CVT ratio versus vehicle speed" unit=":1" series={[{name:c.cvt?'CVT':'Fixed coupling',pts:result.samples.map(p=>[p.mph,p.cvt])}]}/></Tile>
 <Tile span={6} title="Top speed versus rolling diameter"><DriveChart title="Top speed versus rolling diameter" unit="mph" xUnit="in" series={[{name:'Predicted',pts:tires.map(([d,r])=>[d,r.top])},{name:'RPM ceiling',pts:tires.map(([d,r])=>[d,r.ceiling])}]}/></Tile>
 <Tile span={6} title="Launch force versus rolling diameter" hint="Includes the tire traction cap. Launch is unavailable without a CVT clutch model.">{c.cvt?<DriveChart title="Launch force versus rolling diameter" unit="N" xUnit="in" series={[{name:'At tires',pts:tires.map(([d,r])=>[d,r.launch.force])}]}/>:<p>Enable the CVT to evaluate launch force.</p>}</Tile>
 <Tile span={6} title="Bending margin versus module" hint="Sweeps each stage’s module independently, holding its tooth counts, face width and load assumptions fixed. A margin of 1 meets the entered allowable stress."><DriveChart title="Bending margin versus module" unit="×" xUnit="mm module" series={margins('module',1,.225)} reference={1}/></Tile>
 <Tile span={6} title="Bending margin versus face width" hint="Sweeps each stage’s width independently, holding its tooth counts, module and load assumptions fixed; excludes contact fatigue and load distribution changes."><DriveChart title="Bending margin versus face width" unit="×" xUnit="mm face width" series={margins('face',5,2.375)} reference={1}/></Tile>
 </Bento>;
}
export function PowerFlow({c,curve,result}) {
 const [speed,setSpeed]=useState(10), mph=Math.min(speed,result.ceiling),p=operatingPoint(c,curve,result.box,mph);
 const t=p.valid?torqueAt(curve,p.rpm):null;
 let rpm=p.rpm,torque=t;
 const nodes=[['Engine',rpm,torque]];
 if(c.cvt){rpm=mph*.44704/(Math.PI*c.diameter*.0254)*60*result.box.ratio;torque=torque===null?null:torque*p.cvt*c.efficiency;nodes.push(['CVT output',rpm,torque]);}
 result.box.gears.forEach((g,i)=>{rpm/=g.g/g.p;torque=torque===null?null:torque*g.g/g.p*c.mesh;nodes.push([`Stage ${i+1} output`,rpm,torque]);});
 return <><label className="drive-scrub">Operating speed: {f(mph)} mph<input aria-label="Operating speed" type="range" min="0" max={result.ceiling} step="0.1" value={mph} onChange={e=>setSpeed(+e.target.value)}/></label><div className="drive-flow">{nodes.map(([name,n,t],i)=><div className="drive-flow__node" key={name}><strong>{name}</strong><span>{f(n,0)} rpm</span><span>{t===null?'Outside engine data':`${f(t)} N·m`}</span>{i<nodes.length-1&&<b aria-hidden="true">→</b>}</div>)}<div className="drive-flow__node"><strong>Wheels</strong><span>Ø {f(c.diameter)} in</span><span>{f(p.force,0)} N at tires</span></div></div>{c.cvt&&p.rpm===c.engagement&&<p>Clutch-slip region: engine RPM is held at engagement; downstream shaft speeds follow wheel speed. Torque uses the ideal clutch approximation.</p>}<p>Axle torque shown is before the traction cap. Wheel force is capped by tire grip.</p></>;
}
export function GearDiagram({box}) {
 const positions=[0];box.gears.forEach(g=>positions.push(positions.at(-1)+g.center));
 const radius=Math.max(...box.gears.map(g=>g.outerG/2),...box.gears.map(g=>g.outerP/2));
 const w=positions.at(-1)+100,h=2*radius+100,y=radius+25;
 return <><svg className="drive-diagram" viewBox={`-50 0 ${w} ${h}`} role="img" aria-label="Gearbox pitch circles drawn to a common millimeter scale">
 {box.gears.map((g,i)=><g key={i} className={`drive-stage-${i}`}>
 {[{x:positions[i],d:g.dp,z:g.p},{x:positions[i+1],d:g.dg,z:g.g}].map((q,j)=><g key={j}><circle cx={q.x} cy={y} r={q.d/2} fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray={i?'5 3':undefined}/><circle cx={q.x} cy={y} r="3" fill="currentColor"/><text x={q.x} y={y+(j?g.dg/2:-g.dp/2)+(j?16:-10)} textAnchor="middle">{q.z}T · Ø{f(q.d,0)}</text></g>)}
 <line x1={positions[i]} x2={positions[i+1]} y1={h-30-i*20} y2={h-30-i*20} stroke="currentColor"/><text x={(positions[i]+positions[i+1])/2} y={h-35-i*20} textAnchor="middle">Stage {i+1}: {f(g.center)} mm</text></g>)}
 </svg><p>Pitch circles to scale; collinear shaft layout. Two-stage gears share the intermediate shaft in separate axial planes. Tooth profiles and housing are omitted.</p></>;
}
export function CvtDiagram({c}) {
 return <><div className="drive-cvt">{[['Launch',c.low],['Maximum speed',c.high]].map(([name,ratio])=>{const a=55/Math.sqrt(ratio),b=55*Math.sqrt(ratio);return <figure key={name}><svg viewBox="-70 -10 460 270" role="img" aria-label={`${name}: CVT ratio ${f(ratio,2)} to one`}><circle cx="65" cy="125" r={a} className="drive-pulley"/><circle cx="245" cy="125" r={b} className="drive-pulley"/><path d={`M65 ${125-a} L245 ${125-b} M65 ${125+a} L245 ${125+b}`} className="drive-belt"/><circle cx="65" cy="125" r="4"/><circle cx="245" cy="125" r="4"/><text x="65" y="235" textAnchor="middle">Driver</text><text x="245" y="235" textAnchor="middle">Driven</text></svg><figcaption>{name}: {f(ratio,2)} : 1</figcaption></figure>;})}</div><p>Illustrative belt pitch radii: ratio = driven radius / driver radius. Pulley sizes, belt length and tangent geometry are schematic.</p></>;
}
export function ToothLoads({gear}) {
 return <><svg className="drive-diagram drive-loads" viewBox="0 0 500 250" role="img" aria-label="Spur gear tooth with tangential and radial force arrows"><defs><marker id="drive-arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0 0 L8 4 L0 8" fill="currentColor"/></marker></defs><path d="M60 210 L170 210 L190 80 L230 80 L250 210 L330 210" fill="none" stroke="currentColor" strokeWidth="3"/><line x1="90" x2="320" y1="130" y2="130" stroke="var(--muted)" strokeDasharray="5 5"/><text x="60" y="115">Pitch line</text><g stroke="var(--front)" color="var(--front)" markerEnd="url(#drive-arrow)"><line x1="225" y1="130" x2="380" y2="130"/><line x1="225" y1="130" x2="225" y2="35"/></g><text x="300" y="155">Fₜ {f(gear.ft,0)} N</text><text x="240" y="45">Fᵣ {f(gear.fr,0)} N</text><text x="60" y="245">20° pressure angle · Tooth section schematic</text></svg><p>Fₜ = 2T / pitch diameter; Fᵣ = Fₜ tan(20°). Shown for stage 1, before the service factor. Face width runs into the page.</p></>;
}

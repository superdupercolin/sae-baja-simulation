import { useId, useMemo, useState } from 'react';
import { ShaftChart } from './ShaftChart.jsx';
import { Segmented } from '../../components/ui/Segmented.jsx';
import { PanelChart } from '../../components/charts/PanelChart.jsx';
import { gearbox, shaftPoints } from '../../engine/drivetrain.js';
const f=(x,n=1)=>Number.isFinite(x)?x.toFixed(n):'—';
const colors=['var(--front)','var(--rear)','var(--muted)'];
const chartHeight=()=>270;
export function DriveChart({title,unit,xUnit='mph',series,reference}) {
 return <><div className="drive-legend">{series.map((s,i)=><span key={s.name}><i style={{background:colors[i]}}/>{s.name}</span>)}</div><PanelChart noTitle ph={chartHeight} label={title} panels={[{title,unit,minSpan:.1,dec:1,sfx:` ${unit}`,series:series.map((s,i)=>({...s,color:colors[i]})),refs:reference===undefined?[]:[{y:reference,color:'var(--muted)',label:'Minimum margin'}]}]} cols={series.map(s=>s.name)} colColors={colors} colsFor={()=>1} xUnit={xUnit} tipX={x=>`${f(x)} ${xUnit}`}/></>;
}
export function TradeCurves({c,curve,Tile}) {
 const [dimension,setDimension]=useState('module');
 const start=dimension==='module'?1:5,step=dimension==='module'?.225:2.375;
 const series=[1,2].slice(0,c.stages).map(n=>({name:`Stage ${n}`,pts:Array.from({length:41},(_,i)=>{const x=start+i*step;return [x,gearbox({...c,[`${dimension}${n}`]:x},curve).gears[n-1].safety];})}));
 return <Tile span={6} title="Gear sizing sensitivity" hint="Sweeps one dimension for each stage independently while holding its other inputs fixed. Margin 1 meets the entered allowable bending stress; contact fatigue is not included." actions={<Segmented label="Gear dimension to sweep" value={dimension} onChange={setDimension} options={[{value:'module',label:'Module'},{value:'face',label:'Face width'}]}/>}><DriveChart title="Bending margin" unit="×" xUnit={dimension==='module'?'mm module':'mm face width'} series={series} reference={1}/></Tile>;
}
export function PowerFlow({c,curve,result}) {
 const [hidden,setHidden]=useState({});
 const shafts=useMemo(()=>[
  {id:'engine',label:'Engine',color:'var(--front)'},
  ...(c.cvt?[{id:'cvt',label:'CVT output',color:'var(--shaft-cvt)',dash:'8 3'}]:[]),
  ...(c.stages===2?[{id:'intermediate',label:'Intermediate',color:'var(--shaft-intermediate)',dash:'3 3'}]:[]),
  {id:'axle',label:'Axle',color:'var(--rear)',dash:'10 3 2 3'},
 ].map(s=>({...s,points:shaftPoints(c,curve,result,s.id)})),[c,curve,result]);
 const visible=shafts.filter(s=>!hidden[s.id]);
 return <><div className="drive-shafts" role="group" aria-label="Visible shafts in both plots">{shafts.map(s=><button key={s.id} type="button" className="btn" aria-pressed={!hidden[s.id]} onClick={()=>setHidden(h=>({...h,[s.id]:!h[s.id]}))}><svg width="22" height="12" aria-hidden="true"><line x1="0" x2="22" y1="6" y2="6" stroke={s.color} strokeWidth="2.5" strokeDasharray={s.dash}/></svg>{s.label}</button>)}</div><ShaftChart series={visible} end={result.ceiling}/></>;
}
// Context components are schematic; gear circles retain their common millimeter scale.
export function GearDiagram({box,c,showDrivetrain=false}) {
 const positions=[0];box.gears.forEach(g=>positions.push(positions.at(-1)+g.center));
 const radius=Math.max(...box.gears.map(g=>g.outerG/2),...box.gears.map(g=>g.outerP/2));
 const gearLeft=Math.min(...box.gears.flatMap((g,i)=>[positions[i]-Math.max(45,g.outerP/2),positions[i+1]-Math.max(45,g.outerG/2)]))-24;
 const gearRight=Math.max(...box.gears.flatMap((g,i)=>[positions[i]+Math.max(45,g.outerP/2),positions[i+1]+Math.max(45,g.outerG/2)]))+24;
 const right=showDrivetrain?Math.max(gearRight,185,positions.at(-1)+75):gearRight;
 const left=showDrivetrain?Math.min(gearLeft,-145):gearLeft;
 const top=showDrivetrain?130:0, gearHeight=2*radius+80+24*box.gears.length;
 const h=top+gearHeight+(showDrivetrain?90:0),y=top+radius+25,output=positions.at(-1);
 const axleY=top+gearHeight+35;
 return <><svg className={`drive-diagram${showDrivetrain?' drive-diagram--context':''}`} viewBox={`${left} 0 ${right-left} ${h}`} role="img" aria-label={showDrivetrain?`Drivetrain layout: engine, ${c.cvt?'CVT':'fixed coupling'}, ${box.gears.length}-stage gearbox and driven wheels`:'Gearbox pitch circles drawn to a common millimeter scale'}>
 {showDrivetrain && <g className="drive-context">
   <path className="drive-connection" d={`M0 94 V${y} M${output} ${y} V${y+box.gears.at(-1).dg/2+4} M${output} ${y+box.gears.at(-1).dg/2+26} V${axleY}`} />
   {c.cvt ? <>
     <text x="-85" y="20" textAnchor="middle">Engine</text>
     <path className="drive-connection" d="M-85 26 V65" />
     <path className="drive-context-belt" d="M-85 43 L0 35 A30 30 0 0 1 0 95 L-85 87 A22 22 0 0 1 -85 43 Z" />
     <circle className="drive-context-pulley" cx="-85" cy="65" r="22" />
     <circle className="drive-context-pulley" cx="0" cy="65" r="30" />
     <circle cx="-85" cy="65" r="3" fill="currentColor" /><circle cx="0" cy="65" r="3" fill="currentColor" />
     <text x="45" y="60">CVT</text><text x="45" y="79">{f(c.low,2)}–{f(c.high,2)} : 1</text>
   </> : <>
     <rect className="drive-context-engine" x="-36" y="35" width="72" height="44" rx="8" />
     <text x="0" y="61" textAnchor="middle">Engine</text>
     <path className="drive-connection" d="M0 79 V94" />
     <text x="12" y="110">Fixed coupling</text>
   </>}
   <path className="drive-connection" d={`M${output-50} ${axleY} H${output+50}`} />
   {[-50,50].map(offset=><g key={offset} transform={`translate(${output+offset} ${axleY})`}><rect className="drive-context-wheel" x="-9" y="-20" width="18" height="40" rx="5" /><path className="drive-wheel-tread" d="M-4 -13 V13 M4 -13 V13" /></g>)}
   <text x={output} y={axleY+40} textAnchor="middle">Driven wheels</text>
 </g>}
 {box.gears.map((g,i)=><g key={i} className={`drive-stage-${i}`}>
 {[{x:positions[i],d:g.dp,z:g.p},{x:positions[i+1],d:g.dg,z:g.g}].map((q,j)=>{
   const input=showDrivetrain&&i===0&&j===0;
   return <g key={j}><circle cx={q.x} cy={y} r={q.d/2} fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray={i?'5 3':undefined}/><circle cx={q.x} cy={y} r="3" fill="currentColor"/><text x={input?q.x-8:q.x} y={y+(j?g.dg/2:-g.dp/2)+(j?16:-10)} textAnchor={input?'end':'middle'}>{q.z}T · Ø{f(q.d,0)}</text></g>;
 })}
 <line x1={positions[i]} x2={positions[i+1]} y1={top+2*radius+65+i*24} y2={top+2*radius+65+i*24} stroke="currentColor"/><text x={(positions[i]+positions[i+1])/2} y={top+2*radius+60+i*24} textAnchor="middle">Stage {i+1}: {f(g.center)} mm</text></g>)}
 </svg><p className="drive-provenance">{showDrivetrain?'Gear pitch circles to scale in mm. Engine, transmission connections and wheels are schematic.':'Pitch circles to scale · Dimensions in mm'}</p></>;
}
export function ToothLoads({gear,stage=1}) {
 const arrow=useId();
 return <><svg className="drive-diagram drive-loads" viewBox="40 0 380 265" role="img" aria-label={`Stage ${stage} spur gear tooth with tangential and radial force arrows`}><defs><marker id={arrow} markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0 0 L8 4 L0 8" fill="currentColor"/></marker></defs><path d="M60 210 L170 210 L190 80 L230 80 L250 210 L330 210" fill="none" stroke="currentColor" strokeWidth="3"/><line x1="90" x2="320" y1="130" y2="130" stroke="var(--muted)" strokeDasharray="5 5"/><text x="60" y="115">Pitch line</text><g stroke="var(--front)" color="var(--front)" markerEnd={`url(#${arrow})`}><line x1="225" y1="130" x2="380" y2="130"/><line x1="225" y1="130" x2="225" y2="35"/></g><text x="300" y="155">Fₜ {f(gear.ft,0)} N</text><text x="240" y="45">Fᵣ {f(gear.fr,0)} N</text><text x="60" y="245">20° pressure angle</text></svg></>;
}

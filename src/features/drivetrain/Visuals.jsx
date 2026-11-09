import { useMemo, useState } from 'react';
import { ShaftChart } from './ShaftChart.jsx';
import { Segmented } from '../../components/ui/Segmented.jsx';
import { PanelChart } from '../../components/charts/PanelChart.jsx';
import { gearbox, shaftPoints } from '../../engine/drivetrain.js';
const f=(x,n=1)=>Number.isFinite(x)?x.toFixed(n):'—';
const colors=['var(--front)','var(--rear)','var(--muted)'];
export function DriveChart({title,unit,xUnit='mph',series,reference}) {
 return <><div className="drive-legend">{series.map((s,i)=><span key={s.name}><i style={{background:colors[i]}}/>{s.name}</span>)}</div><PanelChart label={title} panels={[{title,unit,dec:1,sfx:` ${unit}`,series:series.map((s,i)=>({...s,color:colors[i]})),refs:reference===undefined?[]:[{y:reference,color:'var(--muted)',label:'Minimum margin'}]}]} cols={series.map(s=>s.name)} colColors={colors} colsFor={()=>1} xUnit={xUnit} tipX={x=>`${f(x)} ${xUnit}`}/></>;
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
 return <><div className="drive-shafts" role="group" aria-label="Visible shafts in both plots">{shafts.map(s=><button key={s.id} type="button" className="btn" aria-pressed={!hidden[s.id]} onClick={()=>setHidden(h=>({...h,[s.id]:!h[s.id]}))}><svg width="22" height="12" aria-hidden="true"><line x1="0" x2="22" y1="6" y2="6" stroke={s.color} strokeWidth="2.5" strokeDasharray={s.dash}/></svg>{s.label}</button>)}</div><ShaftChart series={visible} end={result.ceiling}/><p>Each shaft toggle controls both plots. Torque is before the tire grip limit; gaps indicate RPM outside the engine data. During CVT clutch slip, downstream RPM follows wheel speed.</p></>;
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

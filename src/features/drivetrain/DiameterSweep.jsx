import { useMemo, useRef, useState } from 'react';
import { useElementWidth } from '../../hooks/useElementWidth.js';
import { performance } from '../../engine/drivetrain.js';
export function DiameterSweep({c,curve}){
 const points=useMemo(()=>Array.from({length:41},(_,i)=>{const diameter=16+i*.5,r=performance(c,curve,c.stages,diameter);return {diameter,ceiling:r.ceiling,top:r.top,force:c.cvt&&r.launch.valid?r.launch.force:null};}),[c,curve]);
 const ref=useRef(null),width=useElementWidth(ref),[index,setIndex]=useState(null);
 const w=Math.max(width,340),left=52,right=w-62,top=30,bottom=240;
 const speedMax=Math.max(1,Math.ceil(Math.max(...points.map(p=>p.ceiling))/10)*10),forceMax=Math.max(100,Math.ceil(Math.max(...points.map(p=>p.force??0))/100)*100);
 const x=d=>left+(d-16)/20*(right-left),y=(v,max)=>bottom-v/max*(bottom-top);
 const series=[{key:'ceiling',name:'RPM ceiling',unit:'mph',color:'var(--muted)',max:speedMax,dash:'4 4'},{key:'top',name:'Predicted top speed',unit:'mph',color:'var(--front)',max:speedMax},{key:'force',name:'Launch force',unit:'N',color:'var(--rear)',max:forceMax}];
 const path=s=>{let active=false;return points.map(p=>{if(p[s.key]===null){active=false;return '';}const cmd=active?'L':'M';active=true;return `${cmd}${x(p.diameter)},${y(p[s.key],s.max)}`;}).join(' ');};
 const p=index===null?null:points[index];
 return <div ref={ref} className="engine-chart"><div className="drive-legend">{series.map(s=><span key={s.key}><i style={{background:s.color}}/>{s.name} ({s.unit})</span>)}</div>
 <svg viewBox={`0 0 ${w} 290`} role="img" aria-label="Rolling diameter sweep: speed ceiling and predicted speed on the left axis, launch force on the right. Arrow keys inspect values." tabIndex={0} onFocus={()=>setIndex(0)} onBlur={()=>setIndex(null)} onPointerLeave={()=>setIndex(null)} onPointerMove={e=>{const r=e.currentTarget.getBoundingClientRect();setIndex(Math.max(0,Math.min(40,Math.round(((e.clientX-r.left)*w/r.width-left)/(right-left)*40))));}} onKeyDown={e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();setIndex(Math.max(0,Math.min(40,(index??0)+(e.key==='ArrowRight'?1:-1))));}}}>
 <text x={left} y="17" fill="var(--ink-2)">Speed (mph)</text><text x={right} y="17" textAnchor="end" fill="var(--rear)">Force (N)</text>
 {[0,1,2,3,4].map(i=><g key={i}><line x1={left} x2={right} y1={y(i/4,1)} y2={y(i/4,1)} stroke="var(--line)"/><text x={left-8} y={y(i/4,1)} textAnchor="end" dominantBaseline="middle" fill="var(--ink-2)">{(speedMax*i/4).toFixed(0)}</text><text x={right+8} y={y(i/4,1)} dominantBaseline="middle" fill="var(--ink-2)">{(forceMax*i/4).toFixed(0)}</text><text x={x(16+i*5)} y={bottom+20} textAnchor="middle" fill="var(--ink-2)">{16+i*5}</text></g>)}
 <text x={w/2} y="285" textAnchor="middle" fill="var(--ink-2)">Loaded rolling diameter (in)</text>
 {series.map(s=><path key={s.key} d={path(s)} fill="none" stroke={s.color} strokeWidth="2.5" strokeDasharray={s.dash}/>)}
 {p&&<g><line x1={x(p.diameter)} x2={x(p.diameter)} y1={top} y2={bottom} stroke="var(--ink-2)" strokeDasharray="3 3"/>{series.filter(s=>p[s.key]!==null).map(s=><circle key={s.key} cx={x(p.diameter)} cy={y(p[s.key],s.max)} r="4" fill={s.color}/>)}</g>}
 </svg>
 <div className="drive-sweep-readout">{p?`${p.diameter.toFixed(1)} in — ${p.ceiling.toFixed(1)} mph ceiling · ${p.top.toFixed(1)} mph predicted · ${p.force===null?'launch unavailable':p.force.toFixed(0)+' N launch'}`:'Hover or focus to compare speed and launch force.'}</div>
 {!c.cvt&&<p>Launch force is unavailable in fixed-gear mode without a clutch model.</p>}</div>;
}

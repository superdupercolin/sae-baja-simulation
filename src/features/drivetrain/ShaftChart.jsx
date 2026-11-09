import { useRef, useState } from 'react';
import { useElementWidth } from '../../hooks/useElementWidth.js';

// Aligned plots share a speed cursor and shaft identities, but have separate units.
export function ShaftChart({series,end}) {
 const ref=useRef(null),width=useElementWidth(ref),[index,setIndex]=useState(null);
 const w=Math.max(340,width),left=64,right=w-18,height=590;
 const count=series[0]?.points.length||241;
 const activeIndex=index===null?null:Math.min(index,count-1);
 const speed=activeIndex===null?null:(series[0]?.points[activeIndex]?.speed??0);
 const x=v=>left+v/Math.max(end,.001)*(right-left);
 const panels=[{key:'rpm',unit:'rpm',title:'Shaft speed (RPM)',top:50,bottom:230,dec:0},{key:'torque',unit:'N·m',title:'Shaft torque (N·m)',top:360,bottom:540,dec:1}];
 const move=e=>{const box=e.currentTarget.getBoundingClientRect();setIndex(Math.max(0,Math.min(count-1,Math.round(((e.clientX-box.left)*w/box.width-left)/(right-left)*(count-1)))));};
 return <div ref={ref} className="engine-chart">
 <svg viewBox={`0 0 ${w} ${height}`} role="img" aria-label="Shaft RPM above and torque below, versus vehicle speed. Shaft colors match across both plots. Use arrow keys to inspect values." tabIndex={0} onPointerMove={move} onPointerLeave={()=>setIndex(null)} onFocus={()=>setIndex(0)} onBlur={()=>setIndex(null)} onKeyDown={e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();setIndex(Math.max(0,Math.min(count-1,(index??0)+(e.key==='ArrowRight'?1:-1))));}}}>
 {panels.map(p=>{
  const peak=Math.max(1,...series.flatMap(s=>s.points.map(q=>q[p.key]??0)));
  const step=10**Math.floor(Math.log10(peak))/2,max=Math.ceil(peak*1.08/step)*step;
  const y=v=>p.bottom-v/max*(p.bottom-p.top);
  const path=s=>{let active=false;return s.points.map(q=>{const v=q[p.key];if(v===null||!Number.isFinite(v)){active=false;return '';}const cmd=active?'L':'M';active=true;return `${cmd}${x(q.speed)},${y(v)}`;}).join(' ');};
  const marks=activeIndex===null?[]:series.flatMap(s=>{const value=s.points[activeIndex]?.[p.key];return value===null||!Number.isFinite(value)?[]:[{...s,value,cy:y(value)}];}).sort((a,b)=>a.cy-b.cy);
  // Keep all value pills inside their panel and separated, even where curves cross.
  marks.forEach((m,i)=>{m.labelY=Math.max(p.top,m.cy-28,i?marks[i-1].labelY+26:p.top);});
  if(marks.length){const overflow=marks.at(-1).labelY+24-p.bottom;if(overflow>0)marks.forEach(m=>m.labelY-=overflow);}
  return <g key={p.key}>
   <text x={left} y={p.top-28} fill="var(--ink)" fontSize="17" fontWeight="600">{p.title}</text>
   <text x={(left+right)/2} y={p.bottom+40} textAnchor="middle" fill="var(--ink-2)" fontSize="12">{speed===null?'Vehicle speed (mph)':`Vehicle speed: ${speed.toFixed(1)} mph`}</text>
   {[0,1,2,3,4].map(i=><g key={i}><line x1={left} x2={right} y1={y(max*i/4)} y2={y(max*i/4)} stroke="var(--line)"/><text x={left-8} y={y(max*i/4)} textAnchor="end" dominantBaseline="middle" fill="var(--ink-2)">{(max*i/4).toFixed(p.dec)}</text><text x={x(end*i/4)} y={p.bottom+18} textAnchor={i===0?'start':i===4?'end':'middle'} fill="var(--ink-2)">{(end*i/4).toFixed(1)}</text></g>)}
   {series.map(s=><path key={s.id} d={path(s)} fill="none" stroke={s.color} strokeWidth="2.2" strokeDasharray={s.dash}/>)}
   {speed!==null&&<line x1={x(speed)} x2={x(speed)} y1={p.top} y2={p.bottom} stroke="var(--ink-2)" strokeDasharray="3 3"/>}
   {marks.map(m=>{const label=`${m.label}: ${m.value.toFixed(p.dec)} ${p.unit}`,pw=label.length*6.5+18,px=Math.max(4,Math.min(w-pw-4,x(speed)+12));return <g key={m.id} className="engine-chart__pill"><circle cx={x(speed)} cy={m.cy} r="4" fill={m.color}/><line x1={x(speed)} y1={m.cy} x2={px} y2={m.labelY+12} stroke={m.color} strokeOpacity=".6"/><rect x={px} y={m.labelY} width={pw} height="24" rx="12" fill="var(--surface)" stroke={m.color}/><text x={px+9} y={m.labelY+12} dominantBaseline="middle" fill="var(--ink)">{label}</text></g>;})}
   {!series.length&&<text x={(left+right)/2} y={(p.top+p.bottom)/2} textAnchor="middle" fill="var(--ink-2)">Select a shaft above to show its curves.</text>}
  </g>;
 })}
 <line x1={left} x2={right} y1="300" y2="300" stroke="var(--rule)"/>
 </svg></div>;
}

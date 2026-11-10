import { useMemo, useRef, useState } from 'react';
import { useElementWidth } from '../../hooks/useElementWidth.js';
import { horsepower, torqueAt } from '../../engine/drivetrain.js';

export function EngineChart({curve}) {
  const ref=useRef(null),width=useElementWidth(ref),[hover,setHover]=useState(null);
  const start=curve[0][0],end=curve.at(-1)[0];
  const points=useMemo(()=>Array.from({length:201},(_,i)=>{
    const rpm=start+(end-start)*i/200,torque=torqueAt(curve,rpm);
    return {rpm,torque,hp:horsepower(torque,rpm)};
  }),[curve,start,end]);
  const w=Math.max(width,300),h=300,left=48,right=w-48,top=35,bottom=250;
  const torqueMax=Math.max(1,Math.ceil(Math.max(...points.map(p=>p.torque))*1.1/4)*4);
  const hpMax=Math.max(1,Math.ceil(Math.max(...points.map(p=>p.hp))*1.1/4)*4);
  const x=n=>left+(n-start)/(end-start)*(right-left),y=(v,max)=>bottom-v/max*(bottom-top);
  const path=(key,max)=>points.map((p,i)=>`${i?'L':'M'}${x(p.rpm)},${y(p[key],max)}`).join(' ');
  const rpm=hover===null?null:Math.max(start,Math.min(end,hover));
  const torque=rpm===null?null:torqueAt(curve,rpm);
  const pill=(label,cx,cy,color)=>{
    const pw=Math.max(72,label.length*7+20), px=Math.max(4,Math.min(w-pw-4,cx-pw/2));
    return <g className="engine-chart__pill" transform={`translate(${px},${cy})`}><rect width={pw} height="24" rx="12" fill="var(--surface)" stroke={color}/><text x={pw/2} y="12" textAnchor="middle" dominantBaseline="middle" fill="var(--ink)">{label}</text></g>;
  };
  const torqueY=rpm===null?0:y(torque,torqueMax), powerY=rpm===null?0:y(horsepower(torque,rpm),hpMax);
  let torqueLabelY=Math.max(top,torqueY-32),powerLabelY=Math.max(top,powerY-32);
  if(Math.abs(torqueLabelY-powerLabelY)<28){
    if(torqueY<=powerY)powerLabelY=Math.min(bottom-24,Math.max(powerY+8,torqueLabelY+28));
    else torqueLabelY=Math.min(bottom-24,Math.max(torqueY+8,powerLabelY+28));
  }
  const move=e=>{const r=e.currentTarget.getBoundingClientRect();setHover(start+(((e.clientX-r.left)*w/r.width-left)/(right-left))*(end-start));};
  return <div ref={ref} className="engine-chart">
    <div className="drive-legend"><span><i style={{background:'var(--front)'}}/>Torque (N·m), left axis</span><span><i style={{background:'var(--rear)'}}/>Power (hp), right axis</span></div>
    <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label="Engine torque in newton meters and power in horsepower versus RPM. Use left and right arrow keys to inspect values." tabIndex={0} onPointerMove={move} onPointerLeave={()=>setHover(null)} onFocus={()=>setHover(start)} onBlur={()=>setHover(null)} onKeyDown={e=>{if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();setHover(Math.max(start,Math.min(end,(rpm??start)+(e.key==='ArrowRight'?1:-1)*(end-start)/100)));}}}>
      <text x={left} y="18" fill="var(--front)">N·m</text><text x={right} y="18" textAnchor="end" fill="var(--rear)">hp</text>
      {[0,1,2,3,4].map(i=><g key={i}><line x1={left} x2={right} y1={y(i/4,1)} y2={y(i/4,1)} stroke="var(--line)"/><text x={left-8} y={y(i/4,1)} textAnchor="end" dominantBaseline="middle" fill="var(--ink-2)">{(i*torqueMax/4).toFixed(0)}</text><text x={right+8} y={y(i/4,1)} dominantBaseline="middle" fill="var(--ink-2)">{(i*hpMax/4).toFixed(0)}</text><text x={x(start+(end-start)*i/4)} y={bottom+20} textAnchor="middle" fill="var(--ink-2)">{Math.round(start+(end-start)*i/4)}</text></g>)}
      <text x={(left+right)/2} y="292" textAnchor="middle" fill="var(--ink-2)">Engine speed (rpm)</text>
      <path d={path('torque',torqueMax)} fill="none" stroke="var(--front)" strokeWidth="2.5"/>
      <path d={path('hp',hpMax)} fill="none" stroke="var(--rear)" strokeWidth="2.5" strokeDasharray="7 3"/>
      {rpm!==null&&<g><line x1={x(rpm)} x2={x(rpm)} y1={top} y2={bottom} stroke="var(--ink-2)" strokeDasharray="3 3"/><circle cx={x(rpm)} cy={y(torque,torqueMax)} r="4" fill="var(--front)"/><circle cx={x(rpm)} cy={y(horsepower(torque,rpm),hpMax)} r="4" fill="var(--rear)"/>{pill(`${torque.toFixed(2)} N·m`,x(rpm),torqueLabelY,'var(--front)')}{pill(`${(torque*rpm/7120.91).toFixed(2)} hp`,x(rpm),powerLabelY,'var(--rear)')}{pill(`${Math.round(rpm)} rpm`,x(rpm),bottom+4,'var(--rule)')}</g>}
    </svg>
  </div>;
}

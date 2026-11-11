import { useId, useMemo, useRef, useState } from 'react';
import { useElementSize } from '../../hooks/useElementWidth.js';
import { ShaftChart } from './ShaftChart.jsx';
import { Chart } from '../../components/charts/Chart.jsx';
import { comparedSeries, DRIVE_H, DriveLegend } from './DrivePlots.jsx';
import { gearbox, gearMass, shaftPoints } from '../../engine/drivetrain.js';
const f=(x,n=1)=>Number.isFinite(x)?x.toFixed(n):'—';
const colors=['var(--front)','var(--rear)','var(--muted)'];
const none=[];
// One chart in a tile: a legend over a plot that fills the tile when its row is stretched.
// compare: { name, series: [{ pts }] in the order of series }, the compared profile's lines (DrivePlots comparedSeries).
// series may set their own color (else by order); reference: a y line, labelled referenceLabel. right: a second y axis
// (Chart plot.right) for the series marked right; weights: legend keys for line weights (DriveLegend).
export function DriveChart({title,unit,yUnit,xLabel='Vehicle speed',xUnit='mph',series,reference,referenceLabel,marks=none,xRefs=none,compare,right,weights}) {
 const plot=useMemo(()=>{
  const own=series.map((s,i)=>({...s,color:s.color??colors[i]}));
  return {minSpan:.1,marks,xRefs,dec:1,sfx:` ${unit}`,yUnit,right,series:[...(compare?comparedSeries(compare.name,own,compare.series):[]),...own],refs:reference===undefined?[]:[{y:reference,color:'var(--muted)',label:referenceLabel,end:true}]};
 },[series,marks,xRefs,unit,yUnit,reference,referenceLabel,compare,right]);
 return <><DriveLegend series={plot.series} weights={weights}/><Chart fill height={DRIVE_H} label={title} plot={plot} xLabel={xLabel} xUnit={xUnit} xFmt={x=>`${f(x)} ${xUnit}`}/></>;
}
// Bending margin of each stage with its module or its face width scaled from this design's, one at a time with
// everything else held (Lewis: margin grows about with the square of the module, larger teeth on a larger pitch
// circle, and in proportion to face width), against what it costs: the gears' mass (engine/drivetrain gearMass) on a
// second axis, as a trade study is drawn. Heavy lines are margin (left), light lines in the same color mass (right).
const SCALES=Array.from({length:31},(_,i)=>0.5+i*0.05);
const DIMENSIONS=[['module','module'],['face','face width']];
const RIGHT={yUnit:'gear mass, kg',zero:true};
const WEIGHTS=[{label:'Bending margin'},{label:'Gear mass',light:true}];
export function TradeCurves({c,curve,Tile}) {
 const series=useMemo(()=>{
  const lines=[1,2].slice(0,c.stages).flatMap(n=>DIMENSIONS.flatMap(([key,label])=>{
   const boxes=SCALES.map(k=>[k,gearbox({...c,[`${key}${n}`]:c[`${key}${n}`]*k},curve)]);
   const line={color:n===1?'var(--front)':'var(--rear)',dash:key==='face'};
   return [
    {...line,name:`Stage ${n} ${label}`,sfx:'×',dec:2,pts:boxes.map(([k,b])=>[k,b.gears[n-1].safety])},
    {...line,name:`Stage ${n} ${label}, gear mass`,sfx:' kg',dec:1,right:true,light:true,noKey:true,pts:boxes.map(([k,b])=>[k,gearMass(b.gears)])},
   ];
  }));
  return [...lines.filter(s=>!s.right),...lines.filter(s=>s.right)];
 },[c,curve]);
 return <Tile span={6} title="Gear sizing sensitivity" data-focus="drive-gear-sensitivity" hint="Each line scales one stage's module (solid) or face width (dashed) from this design's value, 0.5× to 2×, holding everything else. Heavy lines are the bending margin (left axis): the allowable bending stress divided by the tooth's bending stress at full throttle; at 1× (the Allowable stress line) the tooth is at the allowable, below it overstressed. Light lines in the same color are what it costs, the gears' mass (right axis), each gear a solid steel disc of its outside diameter and face width: an upper bound, for comparing. A bigger module raises the margin about with its square and the mass about with its square too; a wider face raises both in proportion. Contact fatigue is not included."><DriveChart title="Bending margin and gear mass" unit="×" yUnit="margin" xLabel="Size against this design" xUnit="×" series={series} right={RIGHT} weights={WEIGHTS} reference={1} referenceLabel="Allowable stress" xRefs={[{x:1,label:'This design'}]}/></Tile>;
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
// The tooth drawn to its box, whatever its shape, with text at one screen size: the tooth's size follows the height,
// the base line, pitch line and tangential force run the whole width. Coordinates are screen pixels.
export function ToothLoads({gear,stage=1}) {
 const arrow=useId(), box=useRef(null);
 const {width,height}=useElementSize(box);
 const W=width||400,H=height||200,pad=8;
 // room for the "Pitch line" label left of the tooth and the tangential force's label right of it
 const left=pad+76,right=W-pad-96,base=H-30;
 const th=Math.max(40,Math.min((base-pad-10)*0.78,(right-left)/0.72)); // tooth height
 const pitch=base-th*0.5,top=base-th,cx=Math.max(left+th*0.36,Math.min(W*0.42,right-th*0.36));
 const t2=th*0.17,b2=th*0.36,contact=cx+th*0.12; // half the top and base widths (a 20° tooth), contact on the pitch line
 return <div className="drive-loads" ref={box}><svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Stage ${stage} spur gear tooth with tangential and radial force arrows`}>
  <defs><marker id={arrow} markerUnits="userSpaceOnUse" markerWidth="10" markerHeight="10" refX="9" refY="5" orient="auto"><path d="M0 0 L10 5 L0 10" fill="currentColor"/></marker></defs>
  <path d={`M${pad} ${base} L${cx-b2} ${base} L${cx-t2} ${top} L${cx+t2} ${top} L${cx+b2} ${base} L${W-pad} ${base}`} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round"/>
  <line x1={pad} x2={W-pad-70} y1={pitch} y2={pitch} stroke="var(--muted)" strokeDasharray="5 5"/>
  <text x={pad} y={pitch-8}>Pitch line</text>
  <g stroke="var(--front)" color="var(--front)" strokeWidth="2" markerEnd={`url(#${arrow})`}><line x1={contact} y1={pitch} x2={W-pad} y2={pitch}/><line x1={contact} y1={pitch} x2={contact} y2={pad+2}/></g>
  <text x={W-pad} y={pitch+20} textAnchor="end">Fₜ {f(gear.ft,0)} N</text>
  <text x={contact+10} y={pad+14}>Fᵣ {f(gear.fr,0)} N</text>
  <text x={pad} y={H-8}>20° pressure angle</text>
 </svg></div>;
}

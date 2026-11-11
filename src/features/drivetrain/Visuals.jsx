import { useId, useMemo, useState } from 'react';
import { ShaftChart } from './ShaftChart.jsx';
import { Segmented } from '../../components/ui/Segmented.jsx';
import { Chart } from '../../components/charts/Chart.jsx';
import { comparedSeries, DRIVE_H, DriveLegend } from './DrivePlots.jsx';
import { gearbox, shaftPoints } from '../../engine/drivetrain.js';
const f=(x,n=1)=>Number.isFinite(x)?x.toFixed(n):'—';
const colors=['var(--front)','var(--rear)','var(--muted)'];
const none=[];
// One chart in a tile: a legend over a plot that fills the tile when its row is stretched.
// compare: { name, series: [{ pts }] in the order of series }, the compared profile's lines (DrivePlots comparedSeries).
export function DriveChart({title,unit,yUnit,xLabel='Vehicle speed',xUnit='mph',series,reference,marks=none,xRefs=none,compare}) {
 const plot=useMemo(()=>{
  const own=series.map((s,i)=>({...s,color:colors[i]}));
  return {minSpan:.1,marks,xRefs,dec:1,sfx:` ${unit}`,yUnit,series:[...(compare?comparedSeries(compare.name,own,compare.series):[]),...own],refs:reference===undefined?[]:[{y:reference,color:'var(--muted)',label:'Minimum margin'}]};
 },[series,marks,xRefs,unit,yUnit,reference,compare]);
 return <><DriveLegend series={plot.series}/><Chart fill height={DRIVE_H} label={title} plot={plot} xLabel={xLabel} xUnit={xUnit} xFmt={x=>`${f(x)} ${xUnit}`}/></>;
}
export function TradeCurves({c,curve,Tile}) {
 const [dimension,setDimension]=useState('module');
 const start=dimension==='module'?1:5,step=dimension==='module'?.225:2.375;
 const series=[1,2].slice(0,c.stages).map(n=>({name:`Stage ${n}`,pts:Array.from({length:41},(_,i)=>{const x=start+i*step;return [x,gearbox({...c,[`${dimension}${n}`]:x},curve).gears[n-1].safety];})}));
 return <Tile span={6} title="Gear sizing sensitivity" hint="Sweeps one dimension for each stage independently while holding its other inputs fixed. Margin 1 meets the entered allowable bending stress; contact fatigue is not included." actions={<Segmented label="Gear dimension to sweep" value={dimension} onChange={setDimension} options={[{value:'module',label:'Module'},{value:'face',label:'Face width'}]}/>}><DriveChart title="Bending margin" unit="×" yUnit="× allowable" xLabel={dimension==='module'?'Module':'Face width'} xUnit="mm" series={series} reference={1}/></Tile>;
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
export function ToothLoads({gear,stage=1}) {
 const arrow=useId();
 return <><svg className="drive-diagram drive-loads" viewBox="40 0 380 265" role="img" aria-label={`Stage ${stage} spur gear tooth with tangential and radial force arrows`}><defs><marker id={arrow} markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0 0 L8 4 L0 8" fill="currentColor"/></marker></defs><path d="M60 210 L170 210 L190 80 L230 80 L250 210 L330 210" fill="none" stroke="currentColor" strokeWidth="3"/><line x1="90" x2="320" y1="130" y2="130" stroke="var(--muted)" strokeDasharray="5 5"/><text x="60" y="115">Pitch line</text><g stroke="var(--front)" color="var(--front)" markerEnd={`url(#${arrow})`}><line x1="225" y1="130" x2="380" y2="130"/><line x1="225" y1="130" x2="225" y2="35"/></g><text x="300" y="155">Fₜ {f(gear.ft,0)} N</text><text x="240" y="45">Fᵣ {f(gear.fr,0)} N</text><text x="60" y="245">20° pressure angle</text></svg></>;
}

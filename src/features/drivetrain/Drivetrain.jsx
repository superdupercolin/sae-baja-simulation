import { useMemo, useState, useEffect, useId, useRef } from 'react';
import { Bento, Section as BaseSection, Tile as BaseTile } from '../../components/layout/Bento.jsx';
import { NumberField, SelectField } from '../../components/ui/fields.jsx';
import { Acceleration } from './Acceleration.jsx';
import { EngineChart } from './EngineChart.jsx';
import { defaults, defaultCurve, performance } from '../../engine/drivetrain.js';
import { DriveChart, TradeCurves, PowerFlow, GearDiagram, CvtDiagram, ToothLoads } from './Visuals.jsx';
import { GearSizing } from './GearSizing.jsx';
import { DiameterSweep } from './DiameterSweep.jsx';
import { VehicleSetupButton } from '../vehicle/VehicleSetup.jsx';
import { useSharedDriveInputs } from '../../state/vehicleSetup.js';
import './drivetrain.css';
function Info({ label, children }) {
 const id=useId(), ref=useRef(null), button=useRef(null), timer=useRef(null);
 const position=()=>{
  const panel=ref.current, anchor=button.current;
  if(!panel||!anchor||!panel.matches(':popover-open'))return;
  const r=anchor.getBoundingClientRect(), width=panel.offsetWidth, height=panel.offsetHeight;
  panel.style.left=`${Math.max(8,Math.min(r.left,window.innerWidth-width-8))}px`;
  panel.style.top=`${r.bottom+8+height<=window.innerHeight-8?r.bottom+8:Math.max(8,r.top-height-8)}px`;
 };
 const show=()=>{clearTimeout(timer.current);ref.current?.showPopover();position();};
 const hide=()=>{timer.current=setTimeout(()=>{if(!ref.current?.matches(':focus-within'))ref.current?.hidePopover();},180);};
 useEffect(()=>{
  window.addEventListener('resize',position);window.addEventListener('scroll',position,true);
  return()=>{clearTimeout(timer.current);window.removeEventListener('resize',position);window.removeEventListener('scroll',position,true);};
 },[]);
 return <span className="drive-info" onMouseEnter={show} onMouseLeave={hide}>
  <button ref={button} type="button" className="drive-info__button" aria-label={`About ${label}`} popoverTarget={id} onClick={e=>{e.preventDefault();show();}} onFocus={show} onBlur={hide}>i</button>
  <div id={id} ref={ref} popover="auto" className="drive-info__panel" onMouseEnter={()=>clearTimeout(timer.current)} onMouseLeave={hide}><strong>{label}</strong><p>{children}</p></div>
 </span>;
}
function Section({hint,title,...props}) {
 return <BaseSection {...props} title={<span className="drive-title">{title}{hint&&<Info label={title}>{hint}</Info>}</span>}/>;
}
function Tile({hint,title,...props}) {
 return <BaseTile {...props} title={<h3 className="drive-title">{title}{hint&&<Info label={title}>{hint}</Info>}</h3>}/>;
}
const f=(v,d=1)=>Number.isFinite(v)?v.toFixed(d):'—';
function load(){try {const raw=localStorage.getItem('baja-drivetrain-v1'), s=JSON.parse(raw);if(s&&['mass','diameter','driven','mu'].some(k=>k in s)&&!localStorage.getItem('baja-drivetrain-before-shared-vehicle'))localStorage.setItem('baja-drivetrain-before-shared-vehicle',raw);return {...defaults,...s};}catch{return defaults;}}
export default function Drivetrain(){
 const [local,setC]=useState(load),[curve,setCurve]=useState(defaultCurve),[text,setText]=useState(defaultCurve.map(p=>p.join(', ')).join('\n')),[error,setError]=useState('');
 const shared=useSharedDriveInputs();
 const c=useMemo(()=>({...local,...shared}),[local,shared.mass,shared.diameter,shared.driven,shared.mu,shared.mismatchedAWD,shared.rolling,shared.cdA]);
 useEffect(()=>{try{const {mass,diameter,driven,mu,mismatchedAWD,rolling,cdA,...settings}=local;localStorage.setItem('baja-drivetrain-v1',JSON.stringify(settings));}catch{/* storage unavailable */}},[local]);
 const [gearMode,setGearMode]=useState('manual');
 const result=useMemo(()=>performance(c,curve),[c,curve]);
 const field=(key,label,unit,min,max,step=1)=><NumberField key={key} label={label} unit={unit} value={c[key] ?? (key.startsWith('module')?c.module:key.startsWith('face')?c.face:undefined)} min={min} max={max} step={step} onCommit={v=>{if(v<min||v>max|| (step===1&&!Number.isInteger(v)))return `Enter ${min}–${max}${step===1?' as a whole number':''}.`; if(key==='low'&&v<c.high||key==='high'&&v>c.low)return 'Low ratio must be at least high ratio.';setC(s=>({...s,[key]:v}));}}/>;
 const apply=()=>{try{const rows=text.trim().split('\n').map(l=>l.trim().split(/[,\s]+/).map(Number));if(rows.length<2||rows.some((p,i)=>p.length!==2||!p.every(Number.isFinite)||p[0]<=0||p[1]<=0||i>0&&p[0]<=rows[i-1][0]))throw Error('Use at least two increasing RPM, positive torque (N·m) rows.');setCurve(rows);setError('');}catch(e){setError(e.message);}};
 return <div className="page drive-page"><header className="page__head"><h1>Baja drivetrain</h1><p>Engine → optional CVT → spur reduction → wheels. Explore gearing, packaging and tire tradeoffs.</p></header>

 <Section title="Performance envelope" actions={<VehicleSetupButton section="road">Vehicle and road setup</VehicleSetupButton>} hint="Preliminary estimates using the current vehicle, engine and gearing."><Bento>
 {[['Gearbox reduction',`${f(result.box.ratio,2)} : 1`],['Predicted top speed',`${f(result.top)} mph`],['RPM speed ceiling',`${f(result.ceiling)} mph`],['Launch tire force',c.cvt?`${f(result.launch.force,0)} N`:'Clutch model needed']].map(([label,value])=><Tile key={label} span={3} spanMd={6} title={label}><strong className="drive-stat">{value}</strong></Tile>)}
<Tile span={6} title="Speed versus time" hint="Full-throttle acceleration on level ground. Uses tire force, road resistance and vehicle mass with ideal CVT shifting. Excludes rotating inertia, weight transfer and engine spool-up."><Acceleration c={c} curve={curve}/></Tile>
<Tile span={6} title="Tractive force versus speed" hint="Available tire force after traction limit; sampled to the governor speed ceiling."><DriveChart title="Tractive force and road resistance" unit="N" series={[{name:'Available force',pts:result.samples.filter(p=>p.valid).map(p=>[p.mph,p.force])},{name:'Road resistance',pts:result.samples.map(p=>[p.mph,p.force-p.net])}]}/></Tile>
 </Bento></Section>
 <p className="drive-provenance">Engine curve: illustrative data · Gear strength: preliminary bending screen</p>
 <Section title="Engine and CVT" hint="Engine output and CVT shifting determine available wheel torque across vehicle speed."><Bento>
<Tile span={6} title="Engine torque and power" hint="Torque uses the left axis in N·m; horsepower uses the right axis. Both share engine RPM. Power is derived from interpolated torque, consistent with the drivetrain model."><EngineChart curve={curve}/><details className="drive-engine-data"><summary>Engine data and RPM limit</summary><div><p>“10 hp” is a gross rating, not a flat power curve. Enter dyno or digitized data as RPM, torque in N·m. Power is calculated as T × RPM / 7120.91 hp.</p><label htmlFor="engine-data">Engine curve (RPM, N·m)</label><textarea id="engine-data" rows={7} value={text} onChange={e=>setText(e.target.value)}/><button className="btn" onClick={apply}>Apply curve</button>{error&&<p role="alert">{error}</p>}{field('governor','Operating RPM limit','rpm',1800,4500)}</div></details></Tile>
<Tile span={6} title="CVT ratio versus vehicle speed" hint="Input RPM divided by output RPM. The ideal shift model holds target engine RPM between the configured ratio limits."><DriveChart title="CVT ratio" unit=":1" series={[{name:c.cvt?'CVT':'Fixed coupling',pts:result.samples.map(p=>[p.mph,p.cvt])}]}/></Tile>
<Tile span={6} title="Optional belt CVT" hint="Ideal shift law: i = clamp(target RPM / gearbox input RPM, minimum, maximum). Below engagement the model allows clutch slip; above the ratio range RPM rises to the governor. Fixed mode assumes an engaged clutch and omits launch."><SelectField label="Transmission" value={c.cvt?'cvt':'fixed'} options={[["cvt","CVT + gearbox"],["fixed","Fixed gearbox (locked clutch)"]]} onChange={v=>setC(s=>({...s,cvt:v==='cvt'}))}/><div className="drive-fields">{field('low','Maximum reduction','ratio',1,5,.05)}{field('high','Minimum reduction','ratio',.4,1.5,.05)}{field('efficiency','CVT efficiency','',.5,1,.01)}{field('engagement','Engagement RPM','rpm',1800,3800)}{field('shift','Target shift RPM','rpm',1800,3800)}</div><p>These defaults are assumptions, not GX9 specifications. Calibrate ratios and efficiency with engine/driven RPM, wheel speed and torque. A dynamic model would add flyweight and spring forces, helix backshift, belt slip, shift lag and heat.</p></Tile>
{c.cvt&&<Tile span={6} title="CVT belt positions" hint="Launch and high-speed pulley configurations reflect your current ratio limits."><CvtDiagram c={c}/></Tile>}
 </Bento></Section>
 <Section title="Shaft comparison" hint="Each shaft toggle controls both aligned plots."><Bento><Tile title="Shaft RPM and torque"><PowerFlow c={c} curve={curve} result={result}/></Tile></Bento></Section>
 <Section title="Reduction and spur gears" hint="Standard 20° full-depth, unshifted spur gears. Each stage has its own module and face width."><Bento>
<Tile span={gearMode==='targets'?12:6} title="Gear design workflow" hint="Size from performance and packaging targets, then use Specify gears to refine tooth counts, module and face width. Pitch diameters are derived, so dimensions remain consistent."><SelectField label="Design mode" value={gearMode} options={[["manual","Specify gears"],["targets","Size from targets"]]} onChange={setGearMode}/>{gearMode==='targets'&&<GearSizing c={c} curve={curve} onApply={design=>{setC(design);setGearMode('manual');}}/>}</Tile>
<Tile span={gearMode==='targets'?12:6} title="Gear inputs"><SelectField label="Architecture" value={String(c.stages)} options={[["1","Single reduction"],["2","Double reduction"]]} onChange={v=>setC(s=>({...s,stages:+v}))}/><div className="drive-fields">{field('p1','Stage 1 pinion','teeth',12,100)}{field('g1','Stage 1 gear','teeth',12,240)}{c.stages===2&&field('p2','Stage 2 pinion','teeth',12,100)}{c.stages===2&&field('g2','Stage 2 gear','teeth',12,240)}{field('module1','Stage 1 module','mm',1,10,.25)}{field('face1','Stage 1 face width','mm',5,100,.5)}{c.stages===2&&field('module2','Stage 2 module','mm',1,10,.25)}{c.stages===2&&field('face2','Stage 2 face width','mm',5,100,.5)}{field('mesh','Efficiency per mesh','',.7,1,.01)}{field('service','Load factor','',1,5,.1)}{field('allowable','Allowable bending stress','MPa',20,1000)}</div></Tile>
<Tile span={6} title="Gearbox shaft layout" hint="Pitch circles share a common scale. Two-stage gearing uses a compound intermediate shaft."><GearDiagram box={result.box}/></Tile>
<Tile span={6} title="Gear dimensions and strength" hint="Loads use peak engine torque and maximum CVT reduction, with preceding mesh losses. Lewis screening: σ = K Fₜ / (b m Y), Y = 0.484 − 2.87/z; both gears checked. Margin = user allowable / factored stress. This is a preliminary bending screen. Contact fatigue, tooth quality, impact, bearings, shafts, keys, lubrication and housing stiffness still need design checks. Allowable stress must reflect material, heat treatment and life."><div className="drive-table"><table><thead><tr>{['Stage','Pitch Ø pinion / gear','Outside Ø','Centers','Tangential / radial load','Bending','Margin'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{result.box.gears.map((g,i)=><tr key={i}><th>{i+1}</th><td>{f(g.dp)} / {f(g.dg)} mm</td><td>{f(g.outerP)} / {f(g.outerG)} mm</td><td>{f(g.center)} mm</td><td>{f(g.ft,0)} / {f(g.fr,0)} N</td><td>{f(g.sigma)} MPa</td><td>{f(g.safety,2)}× {g.undercut?' · Undercut risk':''}</td></tr>)}</tbody></table></div>
 <h4>Architecture comparison with these tooth counts</h4><div className="drive-table"><table><thead><tr><th>Layout</th><th>Reduction</th><th>Top speed</th><th>Launch force</th></tr></thead><tbody>{[1,2].map(n=>{const r=performance(c,curve,n);return <tr key={n}><th>{n} stage</th><td>{f(r.box.ratio,2)}:1</td><td>{f(r.top)} mph</td><td>{c.cvt?f(r.launch.force,0)+' N':'—'}</td></tr>;})}</tbody></table></div></Tile>
 </Bento></Section>
 <Section title="Tire and gear tradeoffs" hint="Compare wheel-size performance with gear sizing and strength."><Bento>
<Tile span={6} title="Rolling diameter sweep" hint="The wheel diameter is the loaded rolling diameter. The current diameter comes from shared Vehicle setup; this sweep explores alternatives without changing that setup."><DiameterSweep c={c} curve={curve}/></Tile>
<TradeCurves c={c} curve={curve} Tile={Tile}/>
<Tile span={6} title="Stage 1 tooth loads"><ToothLoads gear={result.box.gears[0]}/></Tile>
 </Bento></Section>
 </div>;
}

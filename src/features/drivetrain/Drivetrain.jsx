import { useMemo, useState, useEffect, useId, useRef } from 'react';
import { Bento, Section as BaseSection, Tile as BaseTile } from '../../components/layout/Bento.jsx';
import { NumberField, SelectField } from '../../components/ui/fields.jsx';
import { PanelChart } from '../../components/charts/PanelChart.jsx';
import { defaults, defaultCurve, performance } from '../../engine/drivetrain.js';
import { DriveChart, TradeCurves, PowerFlow, GearDiagram, CvtDiagram, ToothLoads } from './Visuals.jsx';
import { GearSizing } from './GearSizing.jsx';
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
const one=()=>1;
function load(){try {const s=JSON.parse(localStorage.getItem('baja-drivetrain-v1'));return {...defaults,...s};}catch{return defaults;}}
export default function Drivetrain(){
 const [c,setC]=useState(load),[curve,setCurve]=useState(defaultCurve),[text,setText]=useState(defaultCurve.map(p=>p.join(', ')).join('\n')),[error,setError]=useState('');
 useEffect(()=>{localStorage.setItem('baja-drivetrain-v1',JSON.stringify(c));},[c]);
 const [gearMode,setGearMode]=useState('manual');
 const result=useMemo(()=>performance(c,curve),[c,curve]);
 const field=(key,label,unit,min,max,step=1)=><NumberField key={key} label={label} unit={unit} value={c[key] ?? (key.startsWith('module')?c.module:key.startsWith('face')?c.face:undefined)} min={min} max={max} step={step} onCommit={v=>{if(v<min||v>max|| (step===1&&!Number.isInteger(v)))return `Enter ${min}–${max}${step===1?' as a whole number':''}.`; if(key==='low'&&v<c.high||key==='high'&&v>c.low)return 'Low ratio must be at least high ratio.';setC(s=>({...s,[key]:v}));}}/>;
 const chart=(title,unit,pts,color='var(--front)')=><PanelChart label={title} panels={[{title,unit,dec:1,sfx:` ${unit}`,series:[{name:'Model',color,pts}]}]} cols={['Model']} colColors={[color]} colsFor={one} xUnit={title.includes('Engine')?'rpm':'mph'} tipX={x=>f(x)} />;
 const apply=()=>{try{const rows=text.trim().split('\n').map(l=>l.trim().split(/[,\s]+/).map(Number));if(rows.length<2||rows.some((p,i)=>p.length!==2||!p.every(Number.isFinite)||p[0]<=0||p[1]<=0||i>0&&p[0]<=rows[i-1][0]))throw Error('Use at least two increasing RPM, positive torque (N·m) rows.');setCurve(rows);setError('');}catch(e){setError(e.message);}};
 return <div className="page drive-page"><header className="page__head"><h1>Baja drivetrain</h1><p>Engine → optional CVT → spur reduction → wheels. Explore gearing, packaging and tire tradeoffs.</p><a href="#suspension">Suspension design</a></header>
 <Section title="Performance envelope" hint="Preliminary steady-state model. Ratios are input RPM ÷ output RPM; vehicle mass includes the driver."><Bento>
 {[['Gearbox reduction',`${f(result.box.ratio,2)} : 1`],['Predicted top speed',`${f(result.top)} mph`],['RPM speed ceiling',`${f(result.ceiling)} mph`],['Launch tire force',c.cvt?`${f(result.launch.force,0)} N`:'Clutch model needed']].map(([label,value])=><Tile key={label} span={3} spanMd={6} title={label}><strong className="drive-stat">{value}</strong></Tile>)}
 <Tile span={5} title="Vehicle and road" hint="Force is capped by μ × driven normal load. No weight transfer, wheel inertia or terrain sinkage. Top speed includes rolling and aerodynamic resistance."><div className="drive-fields">{field('diameter','Loaded rolling diameter','in',16,36,.1)}{field('mass','Vehicle + driver','kg',100,800)}{field('mu','Tire friction coefficient','',.1,1.5,.05)}{field('driven','Weight on driven tires','fraction',.1,1,.05)}{field('rolling','Rolling resistance','',0,.3,.01)}{field('cdA','Drag area CdA','m²',.1,3,.1)}</div></Tile>
 <Tile span={7} title="Tractive force versus speed" hint="Available tire force after traction limit; sampled to the governor speed ceiling."><DriveChart title="Tractive force and road resistance" unit="N" series={[{name:'Available force',pts:result.samples.filter(p=>p.valid).map(p=>[p.mph,p.force])},{name:'Road resistance',pts:result.samples.map(p=>[p.mph,p.force-p.net])}]}/></Tile>
 </Bento></Section>
 <Section title="Power flow and operating curves" hint="Scrub operating speed to inspect shaft speeds and torque. Curves use the current ideal shift schedule."><Bento><Tile title="Drivetrain schematic"><PowerFlow c={c} curve={curve} result={result}/></Tile></Bento><TradeCurves c={c} curve={curve} result={result} Tile={Tile} Bento={Bento}/></Section>
 <Section title="Gearbox and CVT diagrams"><Bento><Tile span={7} title="Gearbox shaft layout" hint="Pitch circles share a common scale. Two-stage gearing uses a compound intermediate shaft."><GearDiagram box={result.box}/></Tile><Tile span={5} title="Stage 1 tooth loads"><ToothLoads gear={result.box.gears[0]}/></Tile>{c.cvt&&<Tile title="CVT belt positions" hint="Launch and high-speed pulley configurations reflect your current ratio limits."><CvtDiagram c={c}/></Tile>}</Bento></Section>
 <p className="drive-provenance">Engine curve: illustrative data · Gear strength: preliminary bending screen</p>
 <Section title="Briggs 10 hp engine" hint="Historical Model 19 reference. The default points are illustrative engineering assumptions, not digitized manufacturer data."><Bento>
 <Tile span={4} title="Torque data" hint="Interpolation only within the entered range; no extrapolation. Data are session-only; drivetrain settings are saved locally."><p>“10 hp” is a gross rating, not a flat power curve. Enter dyno or digitized data as RPM, torque in N·m. Power is calculated as T × RPM / 7120.91 hp.</p><label htmlFor="engine-data">Engine curve (RPM, N·m)</label><textarea id="engine-data" rows={7} value={text} onChange={e=>setText(e.target.value)}/><button className="btn" onClick={apply}>Apply curve</button>{error&&<p role="alert">{error}</p>}{field('governor','Operating RPM limit','rpm',1800,4500)}</Tile>
 <Tile span={4} title="Engine torque">{chart('Engine torque','N·m',curve)}</Tile><Tile span={4} title="Engine power">{chart('Engine power','hp',curve.map(([n,t])=>[n,t*n/7120.91]),'var(--rear)')}</Tile>
 </Bento></Section>
 <Section title="Reduction and spur gears" hint="Standard 20° full-depth, unshifted spur teeth. Each stage has its own module and face width; mating gears share a module. Diameters follow module × tooth count."><Bento>
 <Tile title="Gear design workflow" hint="Size from performance and packaging targets, then use Specify gears to refine tooth counts, module and face width. Pitch diameters are derived, so dimensions remain consistent."><SelectField label="Design mode" value={gearMode} options={[["manual","Specify gears"],["targets","Size from targets"]]} onChange={setGearMode}/>{gearMode==='targets'&&<GearSizing c={c} curve={curve} onApply={design=>{setC(design);setGearMode('manual');}}/>}</Tile>
 <Tile span={4} title="Specify gears"><SelectField label="Architecture" value={String(c.stages)} options={[["1","Single reduction"],["2","Double reduction"]]} onChange={v=>setC(s=>({...s,stages:+v}))}/><div className="drive-fields">{field('p1','Stage 1 pinion','teeth',12,100)}{field('g1','Stage 1 gear','teeth',12,240)}{c.stages===2&&field('p2','Stage 2 pinion','teeth',12,100)}{c.stages===2&&field('g2','Stage 2 gear','teeth',12,240)}{field('module1','Stage 1 module','mm',1,10,.25)}{field('face1','Stage 1 face width','mm',5,100,.5)}{c.stages===2&&field('module2','Stage 2 module','mm',1,10,.25)}{c.stages===2&&field('face2','Stage 2 face width','mm',5,100,.5)}{field('mesh','Efficiency per mesh','',.7,1,.01)}{field('service','Load factor','',1,5,.1)}{field('allowable','Allowable bending stress','MPa',20,1000)}</div></Tile>
 <Tile span={8} title="Gear geometry and load screening" hint="Loads use peak engine torque and maximum CVT reduction, with preceding mesh losses. Lewis screening: σ = K Fₜ / (b m Y), Y = 0.484 − 2.87/z; both gears checked. Margin = user allowable / factored stress. This is a preliminary bending screen. Contact fatigue, tooth quality, impact, bearings, shafts, keys, lubrication and housing stiffness still need design checks. Allowable stress must reflect material, heat treatment and life."><div className="drive-table"><table><thead><tr>{['Stage','Pitch Ø pinion / gear','Outside Ø','Module / face','Centers','Tangential / radial load','Bending','Margin'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{result.box.gears.map((g,i)=><tr key={i}><th>{i+1}</th><td>{f(g.dp)} / {f(g.dg)} mm</td><td>{f(g.outerP)} / {f(g.outerG)} mm</td><td>{f(g.module,2)} / {f(g.face)} mm</td><td>{f(g.center)} mm</td><td>{f(g.ft,0)} / {f(g.fr,0)} N</td><td>{f(g.sigma)} MPa</td><td>{f(g.safety,2)}× {g.undercut?' · Undercut risk':''}</td></tr>)}</tbody></table></div>
 <h4>Architecture comparison with these tooth counts</h4><div className="drive-table"><table><thead><tr><th>Layout</th><th>Reduction</th><th>Top speed</th><th>Launch force</th></tr></thead><tbody>{[1,2].map(n=>{const r=performance(c,curve,n);return <tr key={n}><th>{n} stage</th><td>{f(r.box.ratio,2)}:1</td><td>{f(r.top)} mph</td><td>{c.cvt?f(r.launch.force,0)+' N':'—'}</td></tr>;})}</tbody></table></div></Tile>
 </Bento></Section>
 <Section title="Tire and CVT tradeoffs" hint="Larger tires increase speed per RPM and reduce force per unit axle torque."><Bento>
 <Tile span={5} title="Optional belt CVT" hint="Ideal shift law: i = clamp(target RPM / gearbox input RPM, minimum, maximum). Below engagement the model allows clutch slip; above the ratio range RPM rises to the governor. Fixed mode assumes an engaged clutch and omits launch."><SelectField label="Transmission" value={c.cvt?'cvt':'fixed'} options={[["cvt","CVT + gearbox"],["fixed","Fixed gearbox (locked clutch)"]]} onChange={v=>setC(s=>({...s,cvt:v==='cvt'}))}/><div className="drive-fields">{field('low','Maximum reduction','ratio',1,5,.05)}{field('high','Minimum reduction','ratio',.4,1.5,.05)}{field('efficiency','CVT efficiency','',.5,1,.01)}{field('engagement','Engagement RPM','rpm',1800,3800)}{field('shift','Target shift RPM','rpm',1800,3800)}</div><p>These defaults are assumptions, not GX9 specifications. Calibrate ratios and efficiency with engine/driven RPM, wheel speed and torque. A dynamic model would add flyweight and spring forces, helix backshift, belt slip, shift lag and heat.</p></Tile>
 <Tile span={7} title="Rolling diameter sweep" hint="The wheel diameter is the loaded rolling diameter. These drivetrain settings are independent of the suspension model."><div className="drive-table"><table><thead><tr><th>Diameter</th><th>Speed ceiling</th><th>Predicted top speed</th><th>Launch force</th></tr></thead><tbody>{[20,22,23,24,26,28].map(d=>{const r=performance(c,curve,c.stages,d);return <tr key={d}><th>{d} in</th><td>{f(r.ceiling)} mph</td><td>{f(r.top)} mph</td><td>{c.cvt?f(r.launch.force,0)+' N':'—'}</td></tr>;})}</tbody></table></div></Tile>
 </Bento></Section>
 <Section title="Research and sources"><Tile title="What is established and what needs measurement"><p>The historical Briggs Model 19 / 19L232-0054-G1 is documented in the <a href="https://www.bajasae.net/content/2017_BAJA_Rules_11_21_16.pdf">2017 SAE rules</a>. This reference is not a claim of current eligibility; confirm your event’s engine rules before choosing hardware.</p><p><a href="https://drc.libraries.uc.edu/server/api/core/bitstreams/1dbcd3ec-f0ca-4974-8fed-f0fd2489c280/content">University of Cincinnati’s 2013 drivetrain report, Appendix H</a> reproduces historical Briggs power and torque plots. It is a historical reference, not a validated curve for your particular Model 19 engine. The starter curve above has not been digitized from that plot.</p><p><a href="https://www.gagedengineering.com/gx9-specifications/">Gaged Engineering still lists the GX9</a>, including 15–18 lb assembled weight and pulley dimensions. Its public specifications do not provide a complete ratio or efficiency map, so those remain editable assumptions. This confirms a current product listing, not competition prevalence or stock availability.</p><p><a href="https://khkgears.net/pdf/spur-tech.pdf">KHK spur gear technical information</a> provides manufacturer guidance for geometry and strength selection. The Lewis screen here does not implement the full KHK/JGMA calculation.</p></Tile></Section>
 </div>;
}

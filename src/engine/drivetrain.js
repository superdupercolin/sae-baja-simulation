import { responseSystem, rk4 } from './response.js';
// SI internally. Ratios always mean input speed / output speed.
export const defaultCurve = [[1800,17],[2200,18.2],[2600,18.8],[3000,18.6],[3400,18.1],[3800,17.5]];
// The drivetrain design. A model input `c` is this plus the vehicle (lib/vehicle vehicleDriveInputs): mass (kg),
// diameter (driven tire rolling diameter, in), driven (share of weight on the driven tires), mu, rolling (rolling
// resistance coefficient), cdA (m²), cgRatio (CG height / wheelbase) and transfer (how load moves onto the driven
// tires under acceleration: 1 rear drive, −1 front drive, 0 all-wheel drive).
// engineInertia: engine and primary clutch (kg·m²); wheelInertia: one wheel and tire (kg·m²). Both are estimates.
// The default gearbox passes the bending and landing shock checks (lib/checks): each stage has its own module and
// face width (module1 / face1, module2 / face2; module and face are both stages' for a save without its own), from the
// Size gears search at a 2.2× bending target with a 3.0 low ratio (1.7× at the Gaged GX9's 3.9, for which they were not re-sized; the CVT's
// low and high are its 8 in driven pulley's nominal 3.90 and 0.90), and allowable is a carburized, case-hardened alloy gear steel
// (AGMA grade 1, 380 MPa), the usual choice for Baja gearboxes.
export const defaults = { stages:2, p1:20, g1:66, p2:18, g2:48, module:3, face:30, module1:2, face1:41, module2:4, face2:39, allowable:380, service:2, mesh:.97, cvt:true, axle:'solid', axleLocked:false, low:3.9, high:.9, efficiency:.85, engagement:1800, shift:3400, governor:3800, engineInertia:.03, wheelInertia:.35 };
const MPH=.44704, INCH=.0254, GRAV=9.80665, FT=.3048; // m/s per mph, m per in, m/s², m per ft
// Wheel speed (rpm) at a road speed (mph) on a rolling diameter (in), and the road speed back from wheel rpm.
export const wheelRpm=(mph,diameter)=>mph*MPH/(Math.PI*diameter*INCH)*60;
export const mphAtWheelRpm=(rpm,diameter)=>rpm*Math.PI*diameter*INCH/60/MPH;
// Power (hp) from torque (N·m) at a shaft speed (rpm).
export const horsepower=(torque,rpm)=>torque*rpm*2*Math.PI/60/745.6999;
// Most force (N) the driven tires can put down, from the static load on them.
export const tractionLimit=c=>c.mu*c.mass*GRAV*c.driven;
// Road load (N) at a speed (m/s) on a slope (rad): rolling resistance, the weight along the slope and aerodynamic drag.
export const roadLoad=(c,speed,slope=0)=>c.mass*GRAV*(c.rolling*Math.cos(slope)+Math.sin(slope))+.5*1.225*c.cdA*speed*speed;
// Lewis bending stress (MPa) of a tangential tooth load (N) on a tooth of z teeth: face width and module in mm.
const lewis=(load,face,m,z)=>load/(face*m*(.484-2.87/z));
export function torqueAt(curve,rpm) {
  if (rpm < curve[0][0] || rpm > curve.at(-1)[0]) return null;
  for(let i=1;i<curve.length;i++) if(rpm<=curve[i][0]) { const [a,b]=curve[i-1], [c,d]=curve[i]; return b+(d-b)*(rpm-a)/(c-a); }
  return curve.at(-1)[1];
}
// The driven gear's body, radii in mm: a full-width rim under the teeth (in to `inner`), a thin web in the middle of the
// face and a hub on a 45 mm spline. A small gear's hub shrinks with it, and where the rim reaches the hub (inner = hub)
// there is no web. `pocket` says whether the drawing has room to show it (mass needs no such test: a pocket with no depth
// or width weighs nothing).
// The web has SPOKES swept windows from radius `from` to `to`, lib/drive3d/gear windowOutline. `open` (0 to 1) shrinks them
// to nothing as the web runs out of depth or the pocket out of width, so the mass has no steps.
// The sizes come from a stress study of the default gears at the 2 ft landing load (one tooth loaded, linear static, 12
// positions of the windows): the windows are for looks and about 0.25 kg. They raise the root stress of the gear up to 18%
// over a plain web's, to about its pinion's by the Lewis form factors here, so the margins still hold. They are a shape to
// draw and weigh, not a strength check of another design.
export const SPOKES=7;
const OPEN=.54; // share of the ring between `from` and `to` that the windows take, corners rounded
export function gearBody(d,module,face) {
  const root=d/2-1.25*module, hub=Math.min(32,0.85*root);
  const inner=Math.max(hub,root-Math.max(8,2.75*module)), web=Math.min(4+module/2,face), depth=inner-hub;
  const from=hub+Math.min(8,depth/4), to=inner-Math.min(6,depth/5);
  return {hub,bore:hub*22.5/32,inner,web,pocket:depth>0.5&&face-web>0.5,from,to,open:Math.max(0,Math.min(1,(to-from-.275)/10,(face-web-.5)/4.5))};
}
// The gears' mass in steel, kg. Teeth fill about half their height, so each counts as a disc of its pitch diameter: the
// pinions solid (they are cut in one piece with their shafts), the driven gears with their body.
const STEEL=7850; // kg/m³
// The area of the web the seven windows take out, mm²: the drawn outline's area (lib/drive3d/gear windowOutline) is this.
export const windowArea=({from,to,open})=>Math.PI*OPEN*open*(to**2-from**2);
export const gearMass=gears=>gears.reduce((s,{dp,dg,module,face})=>{
  const body=gearBody(dg,module,face), {hub,bore,inner,web}=body;
  const driven=Math.PI*(((dg/2)**2-inner**2+hub**2-bore**2)*face+(inner**2-hub**2)*web)-windowArea(body)*web;
  return s+STEEL*(Math.PI*(dp/2)**2*face+driven)*1e-9;
},0);
export function gearbox(c,curve,stages=c.stages) {
  let torque=Math.max(...curve.map(p=>p[1]))*(c.cvt?c.low*c.efficiency:1);
  let ratio=1;
  const gears=Array.from({length:stages},(_,i)=> {
    const p=c[`p${i+1}`], g=c[`g${i+1}`], m=c[`module${i+1}`] ?? c.module, face=c[`face${i+1}`] ?? c.face, dp=p*m, dg=g*m;
    const ft=2*torque*1000/dp, fr=ft*Math.tan(Math.PI/9);
    const stress=z=>lewis(c.service*ft,face,m,z);
    const sigma=Math.max(stress(p),stress(g));
    const r={p,g,module:m,face,dp,dg,outerP:dp+2*m,outerG:dg+2*m,center:(dp+dg)/2,ft,fr,sigma,safety:c.allowable/sigma,undercut:Math.min(p,g)<18};
    ratio*=g/p; torque*=g/p*c.mesh; return r;
  });
  return {ratio,gears,torque,efficiency:c.mesh**stages*(c.cvt?c.efficiency:1)};
}
// An open differential gives both tires the same torque, so the weaker side sets the limit for both.
// Grip (N) on one driven axle, from the left and right tires' grip (N).
export const openAxle=c=>c.axle==='locking'&&!c.axleLocked;
export const axleGrip=(c,left,right)=>openAxle(c)?2*Math.min(left,right):left+right;
// Difference in wheel paths as a percentage of the center path. Track in inches, turn radius in feet.
export const axleScrub=(c,track,radius)=>openAxle(c)?0:100*track*INCH/(radius*FT);
// Added mass (kg) over a solid shaft, from the CAD design with its case, lock and servo: one unit per driven axle.
export const axleMass=(c,axles=1)=>c.axle==='locking'?2.1*axles:0;
// Torque (N·m) on the output shaft when the driven tires slip under a vertical load (N): grip × load × rolling radius.
// Longitudinal force (N) the tires can still take while each also carries lateral g (its load × lateral g sideways):
// the friction circle, load × √(μ² − a_y²), never below 0. load in N.
export const cornerGrip=(mu,load,lateral=0)=>load*Math.sqrt(Math.max(0,mu*mu-lateral*lateral));
export const gripTorque=(c,load)=>c.mu*load*c.diameter*INCH/2;
// Each stage's tooth load and bending margin when a torque (N·m) on the output shaft drives the gearbox backwards.
// It passes up through every mesh with no losses, so upstream stages see the most they could. The margin is the
// allowable stress over the Lewis stress of that load itself: no load factor, because the shock is the load.
export function backdriven(c,box,torque) {
  const stages=[];
  for(let i=box.gears.length-1;i>=0;i--) {
    const g=box.gears[i], ft=2*torque*1000/g.dg;
    const sigma=Math.max(lewis(ft,g.face,g.module,g.p),lewis(ft,g.face,g.module,g.g));
    stages[i]={ft,sigma,safety:c.allowable/sigma};
    torque/=g.g/g.p;
  }
  return stages;
}
export function operatingPoint(c,curve,box,mph,diameter=c.diameter) {
  const speed=mph*MPH, radius=diameter*INCH/2;
  const wheel=wheelRpm(mph,diameter);
  const cvt=c.cvt?Math.max(c.high,Math.min(c.low,c.shift/Math.max(wheel*box.ratio,1e-9))):1;
  const rpm=wheel*box.ratio*cvt;
  // Low-speed points assume clutch slip at engagement; not a thermal clutch model.
  const engineRpm=c.cvt?Math.max(c.engagement,rpm):rpm;
  const torque=engineRpm>c.governor?null:torqueAt(curve,engineRpm);
  const raw=torque===null?0:torque*box.ratio*cvt*box.efficiency/radius;
  const force=Math.min(raw,tractionLimit(c));
  const resistance=roadLoad(c,speed);
  // drive: tire force before the grip limit. phase: what the CVT is doing ('slip': clutch slipping at the engagement
  // RPM; 'low': locked in the lowest ratio; 'shift': holding the target RPM while the ratio changes; 'high': shifted
  // out; 'fixed' without a CVT). tied: engine speed follows wheel speed at a fixed ratio (every phase but slip and
  // shift), so the engine's inertia speeds up with the car.
  const phase=!c.cvt?'fixed':rpm<c.engagement?'slip':cvt===c.low?'low':cvt===c.high?'high':'shift';
  return {rpm:engineRpm,cvt,phase,force,drive:raw,tied:phase!=='slip'&&phase!=='shift',net:force-resistance,valid:torque!==null};
}
export function performance(c,curve,stages=c.stages,diameter=c.diameter) {
  const box=gearbox(c,curve,stages);
  const ceiling=mphAtWheelRpm(c.governor/(box.ratio*(c.cvt?c.high:1)),diameter);
  const samples=Array.from({length:241},(_,i)=>{const mph=ceiling*i/240;return {mph,...operatingPoint(c,curve,box,mph,diameter)};});
  const feasible=samples.filter(p=>p.valid&&p.net>=0);
  return {box,ceiling,samples,top:feasible.length?feasible.at(-1).mph:0,launch:operatingPoint(c,curve,box,0,diameter)};
}

export const standardModules = [1,1.25,1.5,2,2.5,3,4,5,6,8,10];
export const sizingDefaults = { speed:30, launch:900, grade:20, maxDiameter:250, maxCenter:180, maxSpan:350, maxFace:50, margin:1.5, architecture:'both' };
// Bounded enumeration of integer teeth, standard modules and 1 mm face widths.
// This is a preliminary bending/packaging screen, not a global optimizer.
export function sizeGears(c,curve,target) {
 const nominal=c.governor/(wheelRpm(target.speed,c.diameter)*(c.cvt?c.high:1));
 const slope=Math.atan(target.grade/100);
 const gradeForce=roadLoad(c,0,slope);
 const demand=Math.max(target.launch,gradeForce);
 const traction=tractionLimit(c);
 if(c.cvt && demand>traction) return {candidates:[],reason:'Launch/grade demand exceeds the current tire traction cap.',nominal,demand};
 const found=new Map();
 const counts=target.architecture==='both'?[1,2]:[+target.architecture];
 for(const stages of counts) for(const factor of [.7,.8,.9,1,1.1,1.2]) {
  const ratio=nominal*factor;
  for(const split of (stages===1?[1]:[.35,.45,.5,.55,.65])) {
   const r1=stages===1?ratio:ratio**split, r2=ratio/r1;
   for(let p1=18;p1<=30;p1+=2) for(let p2=18;p2<=(stages===2?30:18);p2+=2) {
    const design={...c,stages,p1,g1:Math.round(p1*r1),p2,g2:Math.round(p2*r2)};
    if([1,...(stages===2?[2]:[])].some(i=>design[`g${i}`]<design[`p${i}`]||design[`g${i}`]>240)) continue;
    let fits=true;
    for(let i=1;i<=stages;i++) {
     let best=null;
     for(const module of standardModules) {
      const probe={...design,[`module${i}`]:module,[`face${i}`]:1};
      const g=gearbox(probe,curve).gears[i-1];
      const face=Math.max(5,Math.ceil(target.margin/g.safety));
      if(g.outerG>target.maxDiameter||g.outerP>target.maxDiameter||g.center>target.maxCenter||face>target.maxFace)continue;
      const score=g.outerG**2*face;
      if(!best||score<best.score)best={module,face,score};
     }
     if(!best){fits=false;break;}
     design[`module${i}`]=best.module;design[`face${i}`]=best.face;
    }
    if(!fits)continue;
    const box=gearbox(design,curve);
    if(box.gears.reduce((s,g)=>s+g.center,0)>target.maxSpan)continue;
    const atSpeed=operatingPoint(design,curve,box,target.speed);
    const launch=operatingPoint(design,curve,box,0);
    if(!atSpeed.valid||atSpeed.net<0||c.cvt&&(!launch.valid||launch.force<demand))continue;
    const key=[stages,design.p1,design.g1,design.p2,design.g2].join('-');
    const volume=box.gears.reduce((s,g)=>s+(g.outerP**2+g.outerG**2)*g.face,0);
    found.set(key,{key,design,box,volume,launch:launch.force});
   }
  }
 }
 const candidates=[...found.values()].sort((a,b)=>a.volume-b.volume).slice(0,12).map(x=>({...x,top:performance(x.design,curve).top}));
 return {candidates,nominal,demand,reason:candidates.length?'':'No candidates in this bounded search meet all enabled targets. Relax speed, force or packaging limits.'};
}

// Shaft speeds follow wheel speed downstream of a slipping CVT clutch.
// Torque is before tire traction clipping; unavailable engine data stays null.
export function shaftPoints(c,curve,result,shaft){
 return result.samples.map(p=>{
  let rpm=p.rpm,torque=p.valid?torqueAt(curve,p.rpm):null;
  if(shaft!=='engine'){
   if(c.cvt){rpm=wheelRpm(p.mph,c.diameter)*result.box.ratio;torque=torque===null?null:torque*p.cvt*c.efficiency;}
   const count=shaft==='axle'?c.stages:shaft==='intermediate'?1:0;
   for(let i=0;i<count;i++){const g=result.box.gears[i],ratio=g.g/g.p;rpm/=ratio;torque=torque===null?null:torque*ratio*c.mesh;}
  }
  return {speed:p.mph,rpm,torque};
 });
}

// ---- Full-throttle runs: acceleration event, hill climb ----
// Top of the modeled speed range (m/s): the RPM limit (or the end of the engine data) in the highest ratio.
const speedCeiling=(c,curve,box)=>mphAtWheelRpm(Math.min(c.governor,curve.at(-1)[0])/(box.ratio*(c.cvt?c.high:1)),c.diameter)*MPH;
// The car at one speed (m/s) on a slope (rad), full throttle: acceleration a (m/s²), the driven tires' force, the
// vertical load on them and what limits the car ('engine' or 'grip').
// Rotating parts add mass: each wheel as inertia / radius² (all four on the driven tires' radius), and the engine
// while its speed is tied to wheel speed. Accelerating (and the slope) moves load onto the rear tires by
// force × CG height / wheelbase. When the tires are the limit the car takes what the grip gives, and that grip
// depends on the acceleration through the load, so the two are solved together. Wheelspin itself isn't tracked.
function launchState(c,curve,box,v,slope,ceiling,normalLoad) {
 const op=operatingPoint(c,curve,box,Math.min(v,ceiling*(1-1e-12))/MPH);
 const r=c.diameter*INCH/2, weight=c.mass*GRAV, resist=roadLoad(c,v,slope);
 const hL=c.cgRatio??0, shift=(c.transfer??0)*c.mass*hL; // load onto the driven tires per m/s²
 const wheel=(c.wheelInertia??0)/(r*r), free=(c.transfer?2:0)*wheel, driven=4*wheel-free;
 const engine=op.tied?(c.engineInertia??0)*(box.ratio*op.cvt)**2*box.efficiency/(r*r):0;
 const level=weight*(Math.cos(slope)*c.driven+(c.transfer??0)*Math.sin(slope)*hL), all=weight*Math.cos(slope);
 const loadAt=a=>normalLoad ?? Math.max(0,Math.min(all,level+shift*a));
 let a=(op.drive-resist)/(c.mass+free+driven+engine), load=loadAt(a), force=resist+(c.mass+free)*a, limit='engine';
 if(force>c.mu*load) {
  limit='grip';
  if (normalLoad !== undefined) {
   load=normalLoad; force=c.mu*load; a=(force-resist)/(c.mass+free);
  } else {
  const den=c.mass+free-c.mu*shift;
  a=den>0?(c.mu*level-resist)/den:Infinity;
  // every bit of weight on the driven tires (the other axle lifting), or none
  if(level+shift*a>all) a=(c.mu*all-resist)/(c.mass+free);
  else if(level+shift*a<0) a=-resist/(c.mass+free);
  load=loadAt(a); force=c.mu*load;
  }
 }
 return {a,force,load,grip:c.mu*load,limit,lift:load>=all&&c.driven<1,rpm:op.rpm,cvt:op.cvt,phase:op.phase};
}
const runError=(c,curve)=>!c.cvt?'Launch simulation needs the CVT clutch model. Enable the CVT to simulate from rest.'
 :c.engagement<curve[0][0]||Math.max(c.engagement,c.shift)>Math.min(c.governor,curve.at(-1)[0])?'Engine data and RPM limit must cover both engagement and target shift RPM.':'';
// Full throttle on a constant grade (%), from an entry speed (mph). Midpoint integration; the CVT law supplies the
// quasi-static ratio and clutch-slip torque, launchState the rotating inertia, load transfer and grip limit.
// until (ft) ends the run at that distance; splits (ft) are timed on the way; ratio replaces the gearbox reduction.
// rows: { time (s), mph, distance (m), feet, rpm, cvt (ratio), phase (operatingPoint's), force and grip (N), accel (g), limit }.
// reason: 'duration', 'distance', 'engine-data-limit' or 'stalled' (stopped, and can't pull away: see stall).
export function acceleration(c,curve,{duration=30,dt=.02,grade=0,entry=0,until,splits=[100,150],ratio,suspension}={}) {
 const error=runError(c,curve);
 if(error)return {error};
 if(!(duration>0&&duration<=120&&dt>0&&dt<=1&&grade>=0&&entry>=0))return {error:'Invalid simulation duration, time step, grade or entry speed.'};
 const built=gearbox(c,curve),box=ratio?{...built,ratio}:built,ceiling=speedCeiling(c,curve,box),slope=Math.atan(grade/100);
 const dataLimited=curve.at(-1)[0]<c.governor;
 // Integrate body and wheels with speed. Each RK stage uses the current tire
 // loads for grip and the resulting acceleration for the body's pitch moment.
 const system=suspension && responseSystem('drive',suspension.v,suspension.ax,suspension.p);
 let q=Array(14).fill(0);
 const normal=Math.cos(slope), along=Math.sin(slope);
 if(system) {
  dt=Math.min(dt,.001);
  // Start on the grade in settled equilibrium, held by the brakes.
  if(grade) for(let t=0;t<4;t+=dt) q=rk4(q,dt,q=>system.deriv(q,0,along,normal).d);
 }
 const body=(q,a=0)=>system.deriv(q,0,a/GRAV+along,normal);
 const at=(v,position=q)=>{
  const tire=system ? body(position).tire : null;
  const load=tire ? tire.reduce((sum,f,i)=>sum+((suspension.driveAxle==='all'||(suspension.driveAxle==='front'?i<2:i>=2))?f:0),0)*4.4482216152605 : undefined;
  return launchState(c,curve,box,v,slope,ceiling,load);
 };
 const times={10:null,20:null,30:null},marks=splits.map(feet=>({feet,time:null,mph:null}));
 let time=0,v=Math.min(entry*MPH,ceiling),distance=0,reason='duration',state=at(v),stall=null;
 const actualAcceleration=()=>v===0&&state.a<0||system&&v>=ceiling&&state.a>0?0:state.a;
 const row=()=>({time,mph:v/MPH,distance,feet:distance/FT,rpm:state.rpm,cvt:state.cvt,phase:state.phase,force:state.force,grip:state.grip,accel:actualAcceleration()/GRAV,limit:state.limit,lift:state.lift});
 const samples=[];
 const record=()=>{ if(system) { const b=body(q,actualAcceleration()); samples.push({t:time,travel:b.travel,tire:b.tire,nz:b.nz,z:q[0],pitch:q[1],roll:q[2]}); } };
 const rows=[row()]; record();
 while(time<duration-1e-9){
  if(v===0&&!(state.a>0)){reason='stalled';stall={time,feet:distance/FT,limit:state.limit};break;}
  const h=Math.min(dt,duration-time);
  const mid=Math.max(0,Math.min(ceiling,v+state.a*h/2));
  let next;
  if(system) {
   const integrated=rk4([...q,v],h,y=>{
    const speed=Math.max(0,Math.min(ceiling,y[14])), a=at(speed,y).a;
    const actual=(speed<=0&&a<0)||(speed>=ceiling&&a>0)?0:a;
    return [...body(y,actual).d,actual];
   });
   q=integrated.slice(0,14); next=Math.max(0,Math.min(ceiling,integrated[14]));
  } else next=Math.max(0,Math.min(ceiling,v+at(mid).a*h));
  const previousMph=v/MPH,mph=next/MPH,step=(v+next)*h/2;
  for(const target of [10,20,30])if(times[target]===null&&previousMph<target&&mph>=target)times[target]=time+h*(target-previousMph)/(mph-previousMph);
  for(const mark of marks)if(mark.time===null&&distance<mark.feet*FT&&distance+step>=mark.feet*FT){const part=(mark.feet*FT-distance)/step;mark.time=time+h*part;mark.mph=previousMph+(mph-previousMph)*part;}
  distance+=step;time+=h;v=next;state=at(v);
  if(!system || time-rows.at(-1).time>=.01-1e-9) { rows.push(row()); record(); }
  if(dataLimited&&v>=ceiling){reason='engine-data-limit';break;}
  if(until&&distance>=until*FT){reason='distance';break;}
 }
 if(time>rows.at(-1).time+1e-9) { rows.push(row()); record(); }
 return {rows,times,splits:marks,reason,stall,final:rows.at(-1),ceiling:ceiling/MPH,...(system?{suspension:samples}:{})};
}
// The steepest grade the car can pull away on from rest, and what sets it: { grade (%), degrees, limit, capped }.
// capped: still pulling away at 60°, the steepest slope tried. null without a clutch model or engine data at engagement.
export function steepestGrade(c,curve) {
 if(runError(c,curve))return null;
 const box=gearbox(c,curve),at=slope=>launchState(c,curve,box,0,slope,speedCeiling(c,curve,box));
 const result=(slope,capped=false)=>({grade:Math.tan(slope)*100,degrees:slope*180/Math.PI,limit:at(slope).limit,capped});
 let low=0,high=Math.PI/3;
 if(!(at(low).a>0))return result(0);
 if(at(high).a>0)return result(high,true);
 for(let i=0;i<50;i++){const mid=(low+high)/2;if(at(mid).a>0)low=mid;else high=mid;}
 return result(low);
}
// Acceleration event times against gearbox reduction, everything else as designed: { ratio (the design's), rows:
// [{ ratio, t100, t150 }] (s, null when the distance isn't reached in 60 s), best (the row with the quickest 150 ft) }.
// The default span and count put one row on the design's own reduction.
export function reductionSweep(c,curve,{span=[.5,2],count=46,suspension}={}) {
 if(runError(c,curve))return {error:runError(c,curve)};
 const ratio=gearbox(c,curve).ratio;
 const rows=Array.from({length:count},(_,i)=>{
  const x=ratio*(span[0]+(span[1]-span[0])*i/(count-1));
  const [t100,t150]=acceleration(c,curve,{suspension,duration:60,dt:.01,until:150,ratio:x}).splits.map(s=>s.time);
  return {ratio:x,t100,t150};
 });
 const best=rows.reduce((b,r)=>r.t150!==null&&(!b||r.t150<b.t150)?r:b,null);
 return {ratio,rows,best};
}

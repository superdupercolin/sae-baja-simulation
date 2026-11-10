// SI internally. Ratios always mean input speed / output speed.
export const defaultCurve = [[1800,17],[2200,18.2],[2600,18.8],[3000,18.6],[3400,18.1],[3800,17.5]];
export const defaults = { stages:2, p1:18, g1:54, p2:18, g2:54, module:3, face:30, allowable:180, service:2, mesh:.97, diameter:23, mass:300, mu:.7, driven:.6, rolling:.04, cdA:1, cvt:true, low:3, high:.9, efficiency:.85, engagement:1800, shift:3400, governor:3800 };
const MPH=.44704, INCH=.0254, GRAV=9.80665; // m/s per mph, m per in, m/s²
// Wheel speed (rpm) at a road speed (mph) on a rolling diameter (in), and the road speed back from wheel rpm.
export const wheelRpm=(mph,diameter)=>mph*MPH/(Math.PI*diameter*INCH)*60;
export const mphAtWheelRpm=(rpm,diameter)=>rpm*Math.PI*diameter*INCH/60/MPH;
// Power (hp) from torque (N·m) at a shaft speed (rpm).
export const horsepower=(torque,rpm)=>torque*rpm*2*Math.PI/60/745.6999;
// Most force (N) the driven tires can put down, from the static load on them.
export const tractionLimit=c=>c.mu*c.mass*GRAV*c.driven;
export function torqueAt(curve,rpm) {
  if (rpm < curve[0][0] || rpm > curve.at(-1)[0]) return null;
  for(let i=1;i<curve.length;i++) if(rpm<=curve[i][0]) { const [a,b]=curve[i-1], [c,d]=curve[i]; return b+(d-b)*(rpm-a)/(c-a); }
  return curve.at(-1)[1];
}
export function gearbox(c,curve,stages=c.stages) {
  let torque=Math.max(...curve.map(p=>p[1]))*(c.cvt?c.low*c.efficiency:1);
  let ratio=1;
  const gears=Array.from({length:stages},(_,i)=> {
    const p=c[`p${i+1}`], g=c[`g${i+1}`], m=c[`module${i+1}`] ?? c.module, face=c[`face${i+1}`] ?? c.face, dp=p*m, dg=g*m;
    const ft=2*torque*1000/dp, fr=ft*Math.tan(Math.PI/9);
    const stress=z=>c.service*ft/(face*m*(.484-2.87/z));
    const sigma=Math.max(stress(p),stress(g));
    const r={p,g,module:m,face,dp,dg,outerP:dp+2*m,outerG:dg+2*m,center:(dp+dg)/2,ft,fr,sigma,safety:c.allowable/sigma,undercut:Math.min(p,g)<18};
    ratio*=g/p; torque*=g/p*c.mesh; return r;
  });
  return {ratio,gears,torque,efficiency:c.mesh**stages*(c.cvt?c.efficiency:1)};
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
  const resistance=c.rolling*c.mass*GRAV+.5*1.225*c.cdA*speed*speed;
  return {rpm:engineRpm,cvt,force,net:force-resistance,valid:torque!==null};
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
 const gradeForce=c.mass*GRAV*(Math.sin(slope)+c.rolling*Math.cos(slope));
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

// Full-throttle, level-ground point-mass acceleration. Midpoint integration;
// the existing CVT law supplies quasi-static ratio and clutch-slip torque.
export function acceleration(c,curve,{duration=30,dt=.02}={}) {
 if(!c.cvt)return {error:'Launch simulation needs the CVT clutch model. Enable the CVT to simulate from rest.'};
 const upper=Math.min(c.governor,curve.at(-1)[0]);
 if(c.engagement<curve[0][0]||Math.max(c.engagement,c.shift)>upper)return {error:'Engine data and RPM limit must cover both engagement and target shift RPM.'};
 if(!(duration>0&&duration<=120&&dt>0&&dt<=1))return {error:'Invalid simulation duration or time step.'};
 const box=gearbox(c,curve),ceiling=mphAtWheelRpm(upper/(box.ratio*c.high),c.diameter)*MPH;
 const dataLimited=curve.at(-1)[0]<c.governor;
 const at=v=>operatingPoint(c,curve,box,Math.min(v,ceiling*(1-1e-12))/MPH);
 const rows=[{time:0,mph:0,distance:0}],times={10:null,20:null,30:null};
 let time=0,v=0,distance=0,reason='duration';
 while(time<duration-1e-9){
  const h=Math.min(dt,duration-time),a=at(v).net/c.mass;
  const mid=Math.max(0,Math.min(ceiling,v+a*h/2));
  const next=Math.max(0,Math.min(ceiling,v+at(mid).net/c.mass*h));
  const previousMph=v/MPH,mph=next/MPH;
  for(const target of [10,20,30])if(times[target]===null&&previousMph<target&&mph>=target)times[target]=time+h*(target-previousMph)/(mph-previousMph);
  distance+=(v+next)*h/2;time+=h;v=next;
  rows.push({time,mph,distance});
  if(dataLimited&&v>=ceiling){reason='engine-data-limit';break;}
 }
 return {rows,times,reason,final:rows.at(-1),ceiling:ceiling/MPH};
}

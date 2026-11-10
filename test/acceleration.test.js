import test from 'node:test';
import assert from 'node:assert/strict';
import { acceleration, backdriven, defaults as design, defaultCurve, gearbox, gripTorque, operatingPoint, reductionSweep, roadLoad, steepestGrade, torqueAt } from '../src/engine/drivetrain.js';
import { VEH_DEF } from '../src/lib/constants.js';
import { vehicleDriveInputs } from '../src/lib/vehicle.js';
// a model input: the drivetrain design on the default car
const defaults = { ...design, ...vehicleDriveInputs(VEH_DEF) };
test('traction-limited acceleration matches constant-force solution',()=>{
 // a point mass: no load transfer, no rotating inertia
 const c={...defaults,mu:.05,rolling:0,cdA:0,cgRatio:0,wheelInertia:0,engineInertia:0};
 const r=acceleration(c,defaultCurve,{duration:2});
 const a=c.mu*9.80665*c.driven;
 assert.ok(Math.abs(r.final.mph-a*2/.44704)<1e-8);
 assert.ok(Math.abs(r.final.distance-.5*a*4)<1e-8);
});
test('acceleration is stable under time-step refinement and respects governor',()=>{
 const a=acceleration(defaults,defaultCurve),b=acceleration(defaults,defaultCurve,{dt:.01});
 assert.ok(Math.abs(a.final.mph-b.final.mph)<.05);
 assert.ok(a.rows.every(p=>p.mph>=0&&p.mph<=a.ceiling+1e-8));
 assert.ok(a.times[10]>0);
});
test('no grip prevents launch and missing engine/clutch models are explicit',()=>{
 const r=acceleration({...defaults,mu:0},defaultCurve);
 assert.equal(r.final.mph,0);assert.equal(r.times[10],null);
 assert.ok(acceleration({...defaults,cvt:false},defaultCurve).error);
 assert.ok(acceleration({...defaults,shift:4000},defaultCurve).error);
});
test('simulation stops at the engine data boundary instead of extrapolating',()=>{
 const r=acceleration({...defaults,governor:4200,rolling:0,cdA:0},defaultCurve,{duration:120});
 assert.equal(r.reason,'engine-data-limit');
 assert.ok(r.final.time<120);
});

// ---- load transfer, rotating inertia, grades, event times ----
const G=9.80665,MPH=.44704,FT=.3048;
const radius=c=>c.diameter*.0254/2;
const speedAt=(r,t)=>{const i=r.rows.findIndex(p=>p.time>=t),a=r.rows[i-1],b=r.rows[i];return a.mph+(b.mph-a.mph)*(t-a.time)/(b.time-a.time);};
test('the vehicle gives CG height over wheelbase and the direction load moves under acceleration',()=>{
 assert.equal(defaults.cgRatio,VEH_DEF.cgh/VEH_DEF.wb);
 assert.equal(defaults.transfer,1);
 assert.equal(vehicleDriveInputs({...VEH_DEF,driveAxle:'front'}).transfer,-1);
 assert.equal(vehicleDriveInputs({...VEH_DEF,driveAxle:'all'}).transfer,0);
});
test('grip-limited launch: load transfer helps rear drive, hurts front drive, and the undriven wheels add mass',()=>{
 // moments about the other axle's contact patch: N = W·share ± m·a·h/L, with m·a = μN − (I/r²)·a for the two free wheels
 const rear={...defaults,mu:.3,rolling:0,cdA:0},free=2*rear.wheelInertia/radius(rear)**2;
 const expect=(c,sign)=>c.mu*c.mass*G*c.driven/(c.mass+free-sign*c.mu*c.mass*c.cgRatio);
 const front={...rear,...vehicleDriveInputs({...VEH_DEF,driveAxle:'front'}),mu:.3,rolling:0,cdA:0};
 for(const [c,sign] of [[rear,1],[front,-1]]){
  const r=acceleration(c,defaultCurve,{duration:1}),a=expect(c,sign);
  assert.ok(r.rows.every(p=>p.limit==='grip'));
  assert.ok(Math.abs(r.final.mph-a/MPH)<1e-8,`${sign}: ${r.final.mph} ${a/MPH}`);
  assert.ok(Math.abs(r.rows[0].grip-c.mu*(c.mass*G*c.driven+sign*c.mass*a*c.cgRatio))<1e-8);
 }
 assert.ok(expect(rear,1)>rear.mu*G*rear.driven*rear.mass/(rear.mass+free));
 // all-wheel drive: all the weight, no free wheels
 const all={...rear,...vehicleDriveInputs({...VEH_DEF,driveAxle:'all'}),mu:.3,rolling:0,cdA:0};
 assert.ok(Math.abs(acceleration(all,defaultCurve,{duration:.5}).final.mph-all.mu*G*.5/MPH)<1e-8);
});
test('event splits match constant acceleration, and until ends the run there',()=>{
 const c={...defaults,mu:.05,rolling:0,cdA:0,cgRatio:0,wheelInertia:0};
 const a=c.mu*G*c.driven,r=acceleration(c,defaultCurve,{duration:20,until:150});
 for(const s of r.splits){
  assert.ok(Math.abs(s.time-Math.sqrt(2*s.feet*FT/a))<1e-4,`${s.feet} ft: ${s.time}`);
  assert.ok(Math.abs(s.mph-Math.sqrt(2*a*s.feet*FT)/MPH)<1e-3);
 }
 assert.equal(r.reason,'distance');
 assert.ok(r.final.feet>=150&&r.final.feet<151);
 assert.equal(acceleration(c,defaultCurve,{duration:2}).splits[0].time,null);
});
test('rotating inertia: energy balance while the CVT holds engine speed, and the engine adds mass in low ratio',()=>{
 // no grip limit, no road load; a flat torque curve makes each phase a constant force
 const flat=[[1800,18],[3800,18]];
 const c={...defaults,mu:50,rolling:0,cdA:0};
 const box=gearbox(c,flat),r=radius(c),wheels=4*c.wheelInertia/r**2;
 const run=acceleration(c,flat,{duration:6,dt:.002});
 // shifting: engine speed is constant, so its power (less losses) all goes to the car and the wheels
 const shifting=run.rows.filter(p=>p.rpm===c.shift&&p.cvt<c.low&&p.cvt>c.high),a=shifting[5],b=shifting.at(-5);
 const ke=p=>.5*(c.mass+wheels)*(p.mph*MPH)**2,power=18*c.shift*2*Math.PI/60*box.efficiency;
 assert.ok(shifting.length>100);
 assert.ok(Math.abs((ke(b)-ke(a))/(power*(b.time-a.time))-1)<1e-3,`${ke(b)-ke(a)} ${power*(b.time-a.time)}`);
 // low ratio with the clutch locked: the engine speeds up with the car, as inertia × (overall ratio)² × efficiency
 const force=18*box.ratio*c.low*box.efficiency/r,overall=box.ratio*c.low;
 const slip=force/(c.mass+wheels),locked=force/(c.mass+wheels+c.engineInertia*overall**2*box.efficiency/r**2);
 const vLock=c.engagement/overall*2*Math.PI/60*r,vShift=c.shift/overall*2*Math.PI/60*r;
 const tLock=vLock/slip,t=tLock+.5*(vShift-vLock)/locked;
 assert.ok(Math.abs(speedAt(run,t)*MPH-(vLock+locked*(t-tLock)))<2e-3,`${speedAt(run,t)*MPH} ${vLock+locked*(t-tLock)}`);
 assert.ok(locked<slip*.75,'the engine is a large share of the effective mass in low ratio');
 assert.ok(acceleration({...c,engineInertia:0},flat).times[10]<acceleration(c,flat).times[10]);
});
test('road load is one formula: the force chart, the run and the grade target agree',()=>{
 const box=gearbox(defaults,defaultCurve),p=operatingPoint(defaults,defaultCurve,box,20);
 assert.ok(Math.abs(p.force-p.net-roadLoad(defaults,20*MPH))<1e-9);
 const slope=Math.atan(.2);
 assert.ok(Math.abs(roadLoad(defaults,0,slope)-defaults.mass*G*(Math.sin(slope)+defaults.rolling*Math.cos(slope)))<1e-9);
});
test('hill climb: grip-limited climbing and the steepest launch grade match their closed forms',()=>{
 // on a slope the weight along it also loads the rear tires: N = W(cosθ·share + sinθ·h/L) + m·a·h/L
 const c={...defaults,mu:.5,rolling:0,cdA:0,wheelInertia:0};
 const slope=Math.atan(.1),W=c.mass*G;
 const a=(c.mu*W*(Math.cos(slope)*c.driven+Math.sin(slope)*c.cgRatio)-W*Math.sin(slope))/(c.mass*(1-c.mu*c.cgRatio));
 assert.ok(Math.abs(acceleration(c,defaultCurve,{duration:.5,grade:10}).final.mph-a*.5/MPH)<1e-8);
 // a = 0: tanθ = μ·share / (1 − μ·h/L)
 const steep=steepestGrade(c,defaultCurve);
 assert.equal(steep.limit,'grip');
 assert.ok(Math.abs(steep.grade/100-c.mu*c.driven/(1-c.mu*c.cgRatio))<1e-9,`${steep.grade}`);
 assert.ok(Math.abs(Math.tan(steep.degrees*Math.PI/180)*100-steep.grade)<1e-9);
 // with grip to spare the engine sets it: launch force = weight along the slope + rolling resistance
 const strong={...defaults,mu:5},box=gearbox(strong,defaultCurve),by=steepestGrade(strong,defaultCurve);
 const launch=torqueAt(defaultCurve,strong.engagement)*box.ratio*strong.low*box.efficiency/radius(strong);
 assert.equal(by.limit,'engine');
 assert.ok(Math.abs(roadLoad(strong,0,Math.atan(by.grade/100))-launch)<1e-6);
});
test('a grade too steep stalls the car, from rest or after it runs out of speed',()=>{
 const steep=steepestGrade(defaults,defaultCurve);
 assert.ok(steep.grade>20&&steep.grade<100&&!steep.capped);
 const over=acceleration(defaults,defaultCurve,{grade:steep.grade+1});
 assert.equal(over.reason,'stalled');assert.equal(over.stall.time,0);assert.equal(over.final.mph,0);
 assert.ok(acceleration(defaults,defaultCurve,{grade:steep.grade-1,duration:5}).final.mph>0);
 const carried=acceleration(defaults,defaultCurve,{grade:steep.grade+10,entry:20,duration:60});
 assert.equal(carried.reason,'stalled');
 assert.ok(carried.stall.feet>5&&carried.stall.time>0);
 assert.ok(carried.rows.every((p,i)=>!i||p.mph<=carried.rows[i-1].mph+1e-9));
 assert.equal(steepestGrade({...defaults,cvt:false},defaultCurve),null);
 assert.ok(steepestGrade({...defaults,mu:50,engineInertia:0,low:5,p1:12,g1:100,p2:12,g2:100},defaultCurve).capped);
});
test('reduction sweep: the design\'s own reduction gives the event run\'s times, and the best is the quickest 150 ft',()=>{
 const sweep=reductionSweep(defaults,defaultCurve),run=acceleration(defaults,defaultCurve,{dt:.01});
 const own=sweep.rows.find(r=>Math.abs(r.ratio-sweep.ratio)<1e-9);
 assert.equal(sweep.ratio,gearbox(defaults,defaultCurve).ratio);
 assert.ok(Math.abs(own.t100-run.splits[0].time)<1e-9&&Math.abs(own.t150-run.splits[1].time)<1e-9);
 assert.ok(sweep.rows.every(r=>r.t150>=sweep.best.t150));
 assert.ok(run.splits[0].time>3&&run.splits[0].time<7,'default car: 100 ft in a believable time');
 assert.ok(reductionSweep({...defaults,cvt:false},defaultCurve).error);
});
test('back-driven gearbox: the engine\'s own output torque gives the same tooth loads as the forward calculation',()=>{
 const c={...defaults,mesh:1},box=gearbox(c,defaultCurve),back=backdriven(c,box,box.torque);
 box.gears.forEach((g,i)=>{
  assert.ok(Math.abs(back[i].ft/g.ft-1)<1e-12);
  assert.ok(Math.abs(back[i].safety/(g.safety*c.service)-1)<1e-12,'no load factor on a shock load');
 });
 assert.ok(Math.abs(gripTorque(c,1000)-c.mu*1000*radius(c))<1e-12);
 const twice=backdriven(c,box,2*box.torque);
 assert.ok(Math.abs(twice[0].safety*2-back[0].safety)<1e-12);
});
test('CVT phases of a run: slipping, lowest ratio, shifting, shifted out, in that order',()=>{
 const c=defaults,run=acceleration(c,defaultCurve,{duration:12});
 const order=run.rows.map(p=>p.phase).filter((p,i,all)=>p!==all[i-1]);
 assert.deepEqual(order,['slip','low','shift','high']);
 for(const p of run.rows){
  if(p.phase==='slip')assert.ok(p.cvt===c.low&&p.rpm===c.engagement);
  if(p.phase==='low')assert.ok(p.cvt===c.low&&p.rpm>=c.engagement&&p.rpm<=c.shift+1e-9);
  if(p.phase==='shift')assert.ok(p.cvt<c.low&&p.cvt>c.high&&Math.abs(p.rpm-c.shift)<1e-6);
  if(p.phase==='high')assert.ok(p.cvt===c.high&&p.rpm>=c.shift-1e-6);
 }
 // the ratio only ever falls as the car gains speed
 assert.ok(run.rows.every((p,i,all)=>!i||p.cvt<=all[i-1].cvt));
 assert.equal(operatingPoint({...c,cvt:false},defaultCurve,gearbox(c,defaultCurve),10).phase,'fixed');
});

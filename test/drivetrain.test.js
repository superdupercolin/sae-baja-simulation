import test from 'node:test';
import assert from 'node:assert/strict';
import { defaults as design, defaultCurve, torqueAt, gearbox, performance, operatingPoint } from '../src/engine/drivetrain.js';
import { VEH_DEF } from '../src/lib/constants.js';
import { vehicleDriveInputs } from '../src/lib/vehicle.js';
// a model input: the drivetrain design on the default car
const defaults = { ...design, ...vehicleDriveInputs(VEH_DEF) };
test('torque interpolates without extrapolation',()=>{
 assert.equal(torqueAt([[2000,20],[3000,10]],2500),15);
 assert.equal(torqueAt(defaultCurve,1000),null);
});
test('compound reduction propagates torque through each mesh',()=>{
 const c={...defaults,p1:18,g1:54,p2:18,g2:54,module1:3,module2:3,cvt:false,mesh:1};const b=gearbox(c,[[1800,20],[3800,20]]);
 assert.equal(b.ratio,9);assert.equal(b.torque,180);
 assert.ok(Math.abs(b.gears[1].ft/b.gears[0].ft-3)<1e-10);
});
test('tire radius exchanges speed for force before traction saturation',()=>{
 const c={...defaults,mu:10};const a=performance(c,defaultCurve,2,20),b=performance(c,defaultCurve,2,28);
 assert.ok(Math.abs(b.ceiling/a.ceiling-1.4)<1e-10);
 assert.ok(Math.abs(a.launch.force/b.launch.force-1.4)<1e-10);
});
test('CVT respects ratio bounds and traction limit',()=>{
 const b=gearbox(defaults,defaultCurve);
 for(const mph of [0,5,15,30]){const p=operatingPoint(defaults,defaultCurve,b,mph);assert.ok(p.cvt>=defaults.high&&p.cvt<=defaults.low);assert.ok(p.force<=defaults.mu*defaults.mass*9.80665*defaults.driven);}
});

test('stage geometry can vary independently without changing reduction',()=>{
 const a=gearbox(defaults,defaultCurve);
 const b=gearbox({...defaults,module2:4,face2:40},defaultCurve);
 assert.equal(a.ratio,b.ratio);
 assert.equal(a.gears[0].sigma,b.gears[0].sigma);
 assert.equal(b.gears[1].dp,72);
 assert.ok(b.gears[1].sigma<a.gears[1].sigma);
});

test('shaft curves preserve wheel speed through clutch slip and mesh power losses',async()=>{
 const {shaftPoints}=await import('../src/engine/drivetrain.js');
 const result=performance(defaults,defaultCurve);
 const engine=shaftPoints(defaults,defaultCurve,result,'engine');
 const cvt=shaftPoints(defaults,defaultCurve,result,'cvt');
 const axle=shaftPoints(defaults,defaultCurve,result,'axle');
 assert.equal(engine[0].rpm,defaults.engagement);
 assert.equal(cvt[0].rpm,0);assert.equal(axle[0].rpm,0);
 const i=100;
 const expected=axle[i].speed*.44704/(Math.PI*defaults.diameter*.0254)*60;
 assert.ok(Math.abs(axle[i].rpm-expected)<1e-9);
 assert.ok(Math.abs(axle[i].torque/cvt[i].torque-result.box.ratio*defaults.mesh**defaults.stages)<1e-9);
});
test('shaft curves retain unavailable torque outside engine data',async()=>{
 const {shaftPoints}=await import('../src/engine/drivetrain.js');
 const c={...defaults,cvt:false};
 const pts=shaftPoints(c,defaultCurve,performance(c,defaultCurve),'axle');
 assert.equal(pts[0].torque,null);
});

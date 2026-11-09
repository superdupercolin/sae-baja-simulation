import test from 'node:test';
import assert from 'node:assert/strict';
import { acceleration, defaults, defaultCurve } from '../src/engine/drivetrain.js';
test('traction-limited acceleration matches constant-force solution',()=>{
 const c={...defaults,mu:.05,rolling:0,cdA:0};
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

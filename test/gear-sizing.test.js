import test from 'node:test';
import assert from 'node:assert/strict';
import { defaults as design, defaultCurve, sizeGears, sizingDefaults, operatingPoint } from '../src/engine/drivetrain.js';
import { VEH_DEF } from '../src/lib/constants.js';
import { vehicleDriveInputs } from '../src/lib/vehicle.js';
// a model input: the drivetrain design on the default car
const defaults = { ...design, ...vehicleDriveInputs(VEH_DEF) };
test('candidate designs meet performance, dimensions and bending constraints',()=>{
 const target={...sizingDefaults,speed:20,launch:500,grade:10};
 const result=sizeGears(defaults,defaultCurve,target);
 assert.ok(result.candidates.length>0);
 for(const x of result.candidates){
  assert.ok(operatingPoint(x.design,defaultCurve,x.box,target.speed).net>=0);
  assert.ok(x.launch>=result.demand);
  assert.ok(x.box.gears.reduce((n,g)=>n+g.center,0)<=target.maxSpan);
  for(const g of x.box.gears){assert.ok(g.safety>=target.margin);assert.ok(g.outerG<=target.maxDiameter);assert.ok(g.center<=target.maxCenter);assert.ok(g.face<=target.maxFace);assert.ok(Number.isInteger(g.p)&&Number.isInteger(g.g));}
 }
});
test('unreachable traction and packaging limits yield no candidates',()=>{
 assert.equal(sizeGears(defaults,defaultCurve,{...sizingDefaults,launch:5000}).candidates.length,0);
 assert.equal(sizeGears(defaults,defaultCurve,{...sizingDefaults,maxDiameter:10}).candidates.length,0);
});

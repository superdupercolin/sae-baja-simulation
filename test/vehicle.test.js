import test from 'node:test';
import assert from 'node:assert/strict';
import { vehicleDriveInputs } from '../src/lib/vehicle.js';
const veh={weight:600,fpct:42},geo={front:{tireDia:23},rear:{tireDia:24}};
const setup={driveAxle:'rear',frontRolling:1,rearRolling:.95,longitudinal:null};
test('shared mass, rear weight and rolling diameter drive the drivetrain',()=>{
 const d=vehicleDriveInputs(veh,geo,.8,setup);
 assert.ok(Math.abs(d.mass-272.155422)<1e-6);
 assert.ok(Math.abs(d.driven-.58)<1e-9);
 assert.ok(Math.abs(d.diameter-22.8)<1e-9);
 assert.equal(d.mu,.8);
});
test('drive layout selects axle weight and longitudinal override is independent',()=>{
 const front=vehicleDriveInputs(veh,geo,.8,{...setup,driveAxle:'front',longitudinal:.6});
 assert.equal(front.driven,.42);assert.equal(front.diameter,23);assert.equal(front.mu,.6);
 const all=vehicleDriveInputs(veh,geo,.8,{...setup,driveAxle:'all'});
 assert.equal(all.driven,1);assert.equal(all.mismatchedAWD,true);
});

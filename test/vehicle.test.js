// The shared vehicle: what the drivetrain takes from it, and reading it from older saves.
import test from 'node:test';
import assert from 'node:assert/strict';
import { VEH_DEF } from '../src/lib/constants.js';
import { readVehicle, rollingDiameter, vehicleDriveInputs } from '../src/lib/vehicle.js';

const car = (patch = {}, tires = {}) => ({
  ...VEH_DEF, weight: 600, fpct: 42, ...patch,
  tires: { front: { ...VEH_DEF.tires.front, tireDia: 23, ...tires.front }, rear: { ...VEH_DEF.tires.rear, tireDia: 24, rollFactor: 0.95, ...tires.rear } },
});

test('shared mass, rear weight and rolling diameter drive the drivetrain', () => {
  const d = vehicleDriveInputs(car({ mu: 0.8 }));
  assert.ok(Math.abs(d.mass - 272.155422) < 1e-6);
  assert.ok(Math.abs(d.driven - 0.58) < 1e-9);
  assert.ok(Math.abs(d.diameter - 22.8) < 1e-9);
  assert.equal(d.mu, 0.8);
  assert.equal(d.rolling, VEH_DEF.crr);
  assert.equal(d.cdA, VEH_DEF.cdA);
});

test('drive layout selects axle weight and diameter', () => {
  const front = vehicleDriveInputs(car({ driveAxle: 'front' }));
  assert.equal(front.driven, 0.42); assert.equal(front.diameter, 23);
  const all = vehicleDriveInputs(car({ driveAxle: 'all' }));
  assert.equal(all.driven, 1); assert.equal(all.mismatchedAWD, true);
  assert.equal(rollingDiameter(car(), 'rear'), 24 * 0.95);
});

test('a first load gathers the vehicle from the older saves', () => {
  const v = readVehicle({ weight: 550, fpct: 40, cgh: 22, wb: 60 }, {
    sim: { wuF: 20, wuR: 35, kt: 180, mu: 0.6, H: 3 },
    setup: { driveAxle: 'all', frontRolling: 0.98, rearRolling: 0.96, longitudinal: 0.7, rolling: 0.05, cdA: 1.2 },
    drive: { rolling: 0.09, cdA: 2 },
    geo: { front: { tireDia: 22, tireW: 7.5, rimDia: 10 }, rear: { tireDia: 25, tireW: 9, rimDia: 12 } },
  });
  assert.deepEqual(
    { weight: v.weight, wuF: v.wuF, wuR: v.wuR, kt: v.kt, driveAxle: v.driveAxle, crr: v.crr, cdA: v.cdA },
    { weight: 550, wuF: 20, wuR: 35, kt: 180, driveAxle: 'all', crr: 0.05, cdA: 1.2 },
  );
  assert.equal(v.mu, 0.7, 'the longitudinal override was the value the drivetrain used');
  assert.deepEqual(v.tires.front, { tireDia: 22, tireW: 7.5, rimDia: 10, rollFactor: 0.98 });
  assert.deepEqual(v.tires.rear, { tireDia: 25, tireW: 9, rimDia: 12, rollFactor: 0.96 });
  assert.equal(readVehicle({}, { sim: { mu: 0.6 }, setup: { longitudinal: null } }).mu, 0.6);
  assert.equal(readVehicle({}, { drive: { rolling: 0.09 } }).crr, 0.09, 'road load from before it was shared');
});

test('saved values win over older ones, and bad values fall back to the defaults', () => {
  const v = readVehicle({ wuF: 40, mu: 0.9, tires: { rear: { tireDia: 26 } }, driveAxle: 'front' },
    { sim: { wuF: 20, mu: 0.6 }, setup: { driveAxle: 'all' }, geo: { rear: { tireDia: 21 } } });
  assert.equal(v.wuF, 40); assert.equal(v.mu, 0.9); assert.equal(v.tires.rear.tireDia, 26); assert.equal(v.driveAxle, 'front');
  const bad = readVehicle({ weight: -5, kt: 'x', driveAxle: 'six', tires: { front: { tireDia: 99 } } });
  assert.equal(bad.weight, VEH_DEF.weight); assert.equal(bad.kt, VEH_DEF.kt); assert.equal(bad.driveAxle, VEH_DEF.driveAxle);
  assert.equal(bad.tires.front.tireDia, VEH_DEF.tires.front.tireDia);
  assert.deepEqual(readVehicle(null), VEH_DEF);
});

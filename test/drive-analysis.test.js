import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULTS, SIM_DEF, VEH_DEF } from '../src/lib/constants.js';
import { buildCar } from '../src/lib/compare.js';
import { readProfile } from '../src/lib/profiles.js';
import { defaults, defaultCurve, reductionSweep } from '../src/engine/drivetrain.js';
import { driveEvents } from '../src/lib/driveSims.js';
import { driveAnalysisInput, runDriveAnalysis } from '../src/lib/driveAnalysis.js';

test('background analysis reconstructs the coupled suspension without changing event or sweep results', () => {
  const car = buildCar(readProfile({ vehicle: VEH_DEF, designs: DEFAULTS, drive: { settings: defaults, curve: defaultCurve } }), SIM_DEF);
  const { c, curve } = car.drive, suspension = car.sims.suspension;
  const input = structuredClone(driveAnalysisInput(c, curve, suspension));
  assert.deepEqual(runDriveAnalysis('events', input), [1, 2].map(stages => driveEvents({ ...c, stages }, curve, suspension)));
  assert.deepEqual(runDriveAnalysis('sweep', input), reductionSweep(c, curve, { suspension }));
});

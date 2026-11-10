import Sim from '../engine/simcore.js';
import { reductionSweep } from '../engine/drivetrain.js';
import { driveEvents } from './driveSims.js';

// Workers receive the axle model's original inputs, not its force/interpolation closures.
export function driveAnalysisInput(c, curve, suspension) {
  return { c, curve, suspension: suspension ? {
    ...suspension, ax: Object.fromEntries(Object.entries(suspension.ax).map(([key, model]) => [key, model.o])),
  } : null };
}

export function runDriveAnalysis(task, input) {
  const { c, curve } = input;
  const suspension = input.suspension ? {
    ...input.suspension, ax: Object.fromEntries(Object.entries(input.suspension.ax).map(([key, options]) => [key, Sim.axleModel(options)])),
  } : undefined;
  if (task === 'sweep') return reductionSweep(c, curve, { suspension });
  if (task === 'events') return [1, 2].map(stages => driveEvents({ ...c, stages }, curve, suspension));
  throw new Error('Unknown drivetrain analysis.');
}

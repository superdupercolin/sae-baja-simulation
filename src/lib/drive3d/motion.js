import { wheelRpm } from '../../engine/drivetrain.js';

// The wheels drive the indicated shaft speeds even during clutch slip.
// Use one slowdown for the whole train, capped per frame so a delayed
// paint never jumps to the next tooth. Angles are about the world Y axis.
export function driveStep(gears, diameter, row, elapsed) {
  const speeds = [wheelRpm(row.mph, diameter)];
  let teethPerMinute = 0;
  for (const { p, g } of [...gears].reverse()) {
    teethPerMinute = Math.max(teethPerMinute, Math.abs(speeds[0]) * g);
    speeds.unshift(-speeds[0] * g / p);
  }
  const direction = gears.length === 1 ? -1 : 1;
  const scale = direction * 2 * Math.PI * Math.min(elapsed / (60 * 300), 0.2 / teethPerMinute);
  return { shafts: speeds.map(rpm => rpm * scale), engine: (row.rpm ?? 0) * Math.abs(scale) };
}

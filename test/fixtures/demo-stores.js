// The stores as test/demo.test.js opens them in the demo, and the car on screen as they opened.
import { baselineSource } from '../../src/hooks/useBaseline.js';
import { currentProfile } from '../../src/state/profiles.js';
import { useDriver } from '../../src/state/driver.js';
import { useFrame } from '../../src/state/frame.js';
import { useStore } from '../../src/state/store.js';

export const opened = currentProfile();
export { baselineSource, currentProfile, useDriver, useFrame, useStore };

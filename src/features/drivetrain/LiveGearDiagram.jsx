import { useSyncExternalStore } from 'react';
import { rowAt } from '../../lib/driveSims.js';
import { useStore } from '../../state/store.js';
import { playbackMotion } from '../../lib/drive3d/motion.js';
import { DriveView } from './DriveView.jsx';

const preference = () => window.matchMedia('(prefers-reduced-motion: reduce)');
const reduced = () => preference().matches;
function subscribe(notify) {
  const media = preference();
  media.addEventListener('change', notify);
  return () => media.removeEventListener('change', notify);
}

// Only the dock advances shaft angles. Scrubbing still sets the sheaves
// to the recorded ratio, including when reduced motion is enabled.
export function LiveGearDiagram(props) {
  const { t, playing } = useStore(s => s.pb);
  const run = useStore(s => s.sims.powertrain?.[s.scenario]);
  const still = useSyncExternalStore(subscribe, reduced);
  const row = rowAt(run, t);
  const motion = playbackMotion({ playing, still, run, row, time: t, diameter: props.c.diameter });
  return <DriveView {...props} ratio={row?.cvt ?? props.c.low} motion={motion} />;
}

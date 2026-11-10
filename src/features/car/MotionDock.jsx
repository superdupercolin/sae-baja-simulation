// Floating bar at the bottom of the suspension page: what the car does (bump, roll, drop, corner), play/pause and reset.
// Bump and roll move both front views, the travel-curve marks and the readouts; drop and corner play the sim in the
// 3D view and on the sim chart. Kept in reach while scrolling anywhere on the page.
import { IconButton } from '../../components/ui/Button.jsx';
import { RangeInput } from '../../components/ui/fields.jsx';
import { Segmented } from '../../components/ui/Segmented.jsx';
import { fmt } from '../../lib/format.js';
import { playbackRange } from '../../lib/sims.js';
import { useStore } from '../../state/store.js';

const MOTIONS = [
  { value: 'heave', label: 'Bump', title: 'Left and right wheels move together' },
  { value: 'roll', label: 'Roll', title: 'Left and right wheels move opposite each other' },
  { value: 'drop', label: 'Drop', title: 'Play the drop sim' },
  { value: 'corner', label: 'Corner', title: 'Play the cornering sim' },
];
const SPEEDS = [{ value: 0.1, label: '0.1×' }, { value: 0.25, label: '0.25×' }, { value: 1, label: '1×' }];

export function MotionDock() {
  const mode = useStore((s) => s.mode);
  const playing = useStore((s) => s.playing);
  const pb = useStore((s) => s.pb);
  const { setMotion, playMotion, toRideHeight } = useStore.getState();
  const motion = pb.on ? pb.kind : mode;
  const running = pb.on ? pb.playing : playing;

  return (
    <div className="dock glass" role="toolbar" aria-label="Car motion">
      <Segmented label="Car motion" options={MOTIONS} value={motion} onChange={setMotion} />
      <IconButton variant="primary" icon={running ? 'pause' : 'play'} label={running ? 'Pause' : 'Play'} onClick={playMotion} />
      <IconButton icon="reset" label="Back to ride height" onClick={toRideHeight} />
      {pb.on && <PlaybackControls />}
    </div>
  );
}

// Scrubber, position readout and speed for a sim playing in 3D.
function PlaybackControls() {
  const pb = useStore((s) => s.pb);
  const sims = useStore((s) => s.sims);
  const { pbSeek, pbSetSpeed } = useStore.getState();
  const rg = playbackRange(pb.kind, sims);
  if (!rg) return null;
  return (
    <div className="dock__playback">
      <RangeInput
        className="dock__range"
        min={0}
        max={1000}
        value={Math.round(((pb.t - rg[0]) / (rg[1] - rg[0])) * 1000)}
        color="var(--shock)"
        label={pb.kind === 'drop' ? 'Drop playback position' : 'Cornering playback position'}
        onChange={(v) => pbSeek(rg[0] + (v / 1000) * (rg[1] - rg[0]))}
      />
      <output>{pb.kind === 'drop' ? `${fmt(pb.t, 3, true)} s` : `${fmt(pb.t, 1)} mph`}</output>
      <Segmented label="Playback speed" options={SPEEDS} value={pb.speed} onChange={pbSetSpeed} />
    </div>
  );
}

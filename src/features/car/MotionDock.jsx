// Global scenario selection and playback, kept in reach while scrolling, and the page's Settings button.
import { IconButton } from '../../components/ui/Button.jsx';
import { RangeInput } from '../../components/ui/fields.jsx';
import { Segmented } from '../../components/ui/Segmented.jsx';
import { fmt } from '../../lib/format.js';
import { playbackRange } from '../../lib/sims.js';
import { SCENARIOS } from '../../lib/scenarios.js';
import { useStore } from '../../state/store.js';
import { SettingsButton } from '../vehicle/VehicleSetup.jsx';

const SPEEDS = [{ value: 0.1, label: '0.1×' }, { value: 0.25, label: '0.25×' }, { value: 1, label: '1×' }];

export function MotionDock() {
  const scenario = useStore((s) => s.scenario);
  const playing = useStore((s) => s.playing);
  const pb = useStore((s) => s.pb);
  const { setMotion, playMotion, toRideHeight } = useStore.getState();
  const running = pb.on ? pb.playing : playing;

  return (
    <div className="dock glass" role="toolbar" aria-label="Global scenario">
      <Segmented className="dock__scenarios" label="Scenario" options={SCENARIOS} value={scenario} onChange={setMotion} />
      <div className="dock__actions">
        <IconButton variant="primary" icon={running ? 'pause' : 'play'} label={running ? 'Pause' : 'Play'} onClick={playMotion} />
        <IconButton icon="reset" label="Back to ride height" onClick={toRideHeight} />
        <SettingsButton className="dock__settings" />
      </div>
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
        value={rg[1] > rg[0] ? Math.round(((pb.t - rg[0]) / (rg[1] - rg[0])) * 1000) : 0}
        color="var(--shock)"
        label="Playback position"
        onChange={(v) => pbSeek(rg[0] + (v / 1000) * (rg[1] - rg[0]))}
      />
      <output>{fmt(pb.t, 2)} s</output>
      <Segmented label="Playback speed" options={SPEEDS} value={pb.speed} onChange={pbSetSpeed} />
    </div>
  );
}

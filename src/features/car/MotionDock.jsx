// Global scenario selection and playback, kept in reach while scrolling, and the page's Settings button.
import { Dock, DockPlayback } from '../../components/layout/Dock.jsx';
import { fmt } from '../../lib/format.js';
import { playbackRange } from '../../lib/sims.js';
import { SCENARIOS } from '../../lib/scenarios.js';
import { useStore } from '../../state/store.js';
import { SettingsButton } from '../vehicle/VehicleSetup.jsx';

const SPEEDS = [{ value: 0.1, label: '0.1×' }, { value: 0.25, label: '0.25×' }, { value: 1, label: '1×' }];

export function MotionDock() {
  const scenario = useStore((s) => s.scenario);
  const playing = useStore((s) => s.playing);
  const on = useStore((s) => s.pb.on);
  const pbPlaying = useStore((s) => s.pb.playing);
  const { setMotion, playMotion } = useStore.getState();

  return (
    <Dock scenarios={SCENARIOS} scenario={scenario} onScenario={setMotion} running={on ? pbPlaying : playing} onPlay={playMotion}
      resetLabel="Back to the start" onReset={() => useStore.getState().pbStart(scenario, false)} settings={<SettingsButton className="dock__settings" />}>
      {on && <PlaybackControls />}
    </Dock>
  );
}

// Scrubber, position readout and speed for a sim playing in 3D.
function PlaybackControls() {
  const pb = useStore((s) => s.pb);
  const sims = useStore((s) => s.sims);
  const { pbSeek, pbSetSpeed } = useStore.getState();
  const rg = playbackRange(pb.kind, sims);
  if (!rg || rg[1] <= rg[0]) return null;
  return <DockPlayback range={rg} t={pb.t} onSeek={pbSeek} readout={`${fmt(pb.t, 2)} s`} speeds={SPEEDS} speed={pb.speed} onSpeed={pbSetSpeed} />;
}

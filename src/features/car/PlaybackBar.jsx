// Transport controls for playing a sim in the whole-car view.
import { IconButton } from '../../components/ui/Button.jsx';
import { RangeInput } from '../../components/ui/fields.jsx';
import { Segmented } from '../../components/ui/Segmented.jsx';
import { fmt } from '../../lib/format.js';
import { playbackRange } from '../../lib/sims.js';
import { useStore } from '../../state/store.js';

const SPEEDS = [{ value: 0.1, label: '0.1×' }, { value: 0.25, label: '0.25×' }, { value: 1, label: '1×' }];

export function PlaybackBar() {
  const pb = useStore((s) => s.pb);
  const sims = useStore((s) => s.sims);
  const sim = useStore((s) => s.sim);
  const { pbToggle, pbSeek, pbSetSpeed, pbExit } = useStore.getState();
  const rg = playbackRange(pb.kind, sims);
  if (!rg) return null;
  const pos = Math.round(((pb.t - rg[0]) / (rg[1] - rg[0])) * 1000);

  return (
    <div className="playback">
      <span className="playback__tag">{pb.kind === 'drop' ? `Drop from ${fmt(sim.H, 2)} ft` : `Cornering on a ${fmt(sim.R, 0)} ft radius`}</span>
      <IconButton variant="primary" size="sm" icon={pb.playing ? 'pause' : 'play'} label={pb.playing ? 'Pause' : 'Play'} onClick={pbToggle} />
      <RangeInput
        className="playback__range"
        min={0}
        max={1000}
        value={pos}
        color="var(--shock)"
        label="Simulation playback position"
        onChange={(v) => pbSeek(rg[0] + (v / 1000) * (rg[1] - rg[0]))}
      />
      <output>{pb.kind === 'drop' ? `${fmt(pb.t, 3, true)} s` : `${fmt(pb.t, 1)} mph`}</output>
      <Segmented label="Playback speed" options={SPEEDS} value={pb.speed} onChange={pbSetSpeed} />
      <IconButton size="sm" icon="close" label="Back to designs" onClick={pbExit} />
    </div>
  );
}

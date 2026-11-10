// The floating bar at the bottom of a page: one scenario selector, play / pause, a reset, the page's Settings button,
// and (as children) playback controls. Every page with simulations uses this one, so they read the same.
import { IconButton } from '../ui/Button.jsx';
import { RangeInput } from '../ui/fields.jsx';
import { Segmented } from '../ui/Segmented.jsx';

// scenarios: Segmented options; settings: the page's Settings button; children: <DockPlayback /> while there is a run.
export function Dock({ label = 'Global scenario', scenarios, scenario, onScenario, running, onPlay, resetLabel, onReset, settings, children }) {
  return (
    <div className="dock glass" role="toolbar" aria-label={label}>
      <Segmented className="dock__scenarios" label="Scenario" options={scenarios} value={scenario} onChange={onScenario} />
      <div className="dock__actions">
        <IconButton variant="primary" icon={running ? 'pause' : 'play'} label={running ? 'Pause' : 'Play'} onClick={onPlay} />
        <IconButton icon="reset" label={resetLabel} onClick={onReset} />
        {settings}
      </div>
      {children}
    </div>
  );
}

// Scrubber, position readout and speed for a run being played. range: [start, end] in the run's own units.
export function DockPlayback({ range, t, onSeek, readout, speeds, speed, onSpeed }) {
  const [a, b] = range;
  return (
    <div className="dock__playback">
      <RangeInput
        className="dock__range"
        min={0}
        max={1000}
        value={b > a ? Math.round(((t - a) / (b - a)) * 1000) : 0}
        color="var(--shock)"
        label="Playback position"
        onChange={(v) => onSeek(a + (v / 1000) * (b - a))}
      />
      <output>{readout}</output>
      <Segmented label="Playback speed" options={speeds} value={speed} onChange={onSpeed} />
    </div>
  );
}

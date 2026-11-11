// The frame's least margin to yield in the test on screen, with its check, for the Simulation page's Whole car title
// row (as the charts' headers give their limits); its tube and when in the tooltip. A link to the Frame page showing that test, the tube picked. The numbers are the
// Frame page's own (state/frame results); without them it says why.
import { useMemo } from 'react';
import { Status } from '../../components/ui/display.jsx';
import { FRAME_WARN, checkFrame } from '../../lib/checks.js';
import { fmt } from '../../lib/format.js';
import { placeFrame } from '../../lib/frame.js';
import { resultsCurrent, useFrame } from '../../state/frame.js';
import { useStore } from '../../state/store.js';

export function FrameLine() {
  const frame = useFrame((s) => s.frame), status = useFrame((s) => s.status), analysis = useFrame((s) => s.analysis);
  const results = useFrame((s) => s.results), resultsFor = useFrame((s) => s.resultsFor);
  const geo = useStore((s) => s.geo), veh = useStore((s) => s.veh), sims = useStore((s) => s.sims), scenario = useStore((s) => s.scenario);
  const placed = useMemo(() => placeFrame(frame, geo, veh.wb), [frame, geo, veh.wb]);
  const current = resultsCurrent({ frame, analysis, resultsFor }, { geo, veh, sims });
  const r = current ? results[scenario] : null;
  // short beside the title, as the charts' limits are; the tooltip says which tube and when
  let text = '–', state = null, title;
  if (placed.error) title = `The frame can't be placed on this car: ${placed.error}`;
  else if (status === 'offline') title = 'The frame solver isn\'t running: start it with docker compose up -d frame.';
  else if (status === 'error') title = 'The frame wasn\'t solved: see the Frame page.';
  else if (!r) { text = '…'; title = 'Solving the frame.'; }
  else if (r.error) title = r.error;
  else {
    const m = placed.members[r.worst], w = r.members[r.worst];
    [, state] = checkFrame(w.margin);
    text = `${fmt(w.margin, 2)}×`;
    title = `The frame's least margin to yield in this test: ${m.group || 'tube'} ${m.id}${w.t !== null ? ` at ${fmt(w.t, 2)} s` : ''}. Open it on the Frame page.`;
  }
  const show = () => {
    const { setShown, setPick } = useFrame.getState();
    setShown(scenario);
    if (r && !r.error) setPick(placed.members[r.worst].id);
  };
  return <a className="sim-limits frame-line" href="#frame-view" onClick={show} title={title}>
    <span>Frame margin</span><span className="sim-limit">{text}{state && <Status size="sm" state={state} label={state === 'crit' ? 'Yields' : state === 'warn' ? `Under ${FRAME_WARN}×` : 'Holds'} />}</span>
  </a>;
}

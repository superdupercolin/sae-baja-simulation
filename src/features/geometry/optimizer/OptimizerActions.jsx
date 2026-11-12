import { Button } from '../../../components/ui/Button.jsx';
import { Message } from '../../../components/ui/display.jsx';
import { plural } from '../../../lib/format.js';
import { useStore } from '../../../state/store.js';
import { usePlan } from './usePlan.js';

// The drawer's footer on the Optimize tab: what a run will do (or what the last one did), and the actions.
export function OptimizerActions() {
  const ax = useStore((s) => s.edit.ax);
  const canUndo = useStore((s) => s.hist[ax].tag === 'optimizer');
  const { opt, active, limits, targets } = usePlan(ax);
  const { runOptimizer, undoOptimizer, applyCandidate, discardCandidate, minimizeBumpSteer, setCompare } = useStore.getState();
  const cand = opt.candidate;
  const trailing = useStore((s) => s.models[ax].arch === 'trailing-links');
  if (trailing) return <footer className="vehicle-drawer__actions"><p className="opt-status">No search for a trailing arm here: see above.</p></footer>;
  const plan = `A run moves ${plural(active.length, 'variable')} to hold ${plural(limits, 'limit')} and aim for ${plural(targets, 'target')}.`;
  return (
    <footer className="vehicle-drawer__actions">
      <p className="opt-status" aria-live="polite">{opt.running || cand ? opt.msg || (cand ? 'The result is drawn dashed until you apply or discard it.' : 'Searching…') : plan}</p>
      {!opt.running && !cand && <Message>{opt.msg}</Message>}
      <div className="actions">
        {cand ? (
          <>
            <Button variant="primary" onClick={() => applyCandidate(ax)}>{cand.broken.length ? 'Apply anyway' : 'Apply result'}</Button>
            <Button onClick={() => discardCandidate(ax)}>Discard</Button>
            <Button disabled={opt.running} onClick={() => runOptimizer(ax)}>Run again</Button>
          </>
        ) : (
          <>
            <Button variant="primary" disabled={opt.running} onClick={() => runOptimizer(ax)}>{opt.running ? 'Running…' : 'Run optimizer'}</Button>
            <Button disabled={opt.running} onClick={() => minimizeBumpSteer(ax)}>Fix bump steer only</Button>
            {canUndo && <Button onClick={() => undoOptimizer(ax)}>Undo run</Button>}
            {canUndo && <Button onClick={() => setCompare(ax, 'optimizer')}>Compare with before</Button>}
          </>
        )}
      </div>
    </footer>
  );
}

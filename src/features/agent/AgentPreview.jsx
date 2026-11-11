// The agent's preview over every page (state/preview): what the agent is showing beside the car on screen and why, and
// for a search how it is going (its score, lower is better, from the car as given to the best so far). The user can
// stop a search, hide or show its car, open Compare, save the car as a proposal once the search ends, or close it.
// Mounted once, from main.jsx.
import { Button } from '../../components/ui/Button.jsx';
import { fmt } from '../../lib/format.js';
import { useOverlay } from '../../state/overlay.js';
import { usePreview } from '../../state/preview.js';
import { useCompareDrawer } from '../../state/settingsDrawer.js';

const SEARCHING = new Set(['queued', 'running']);

// The banner's first line: what is happening, before the name.
function headline(p) {
  if (p.status === 'shown') return 'An agent shows';
  if (p.status === 'queued') return 'Waiting to start';
  if (p.status === 'running') return p.source === 'optimize_axle' ? 'An agent is optimizing' : 'An agent is searching';
  if (p.status === 'cancelled') return 'Stopped';
  if (p.status === 'failed') return 'The search failed';
  return p.improved === false ? 'Found nothing better' : 'Search finished';
}

// How a search is going, in a sentence: its score from the car as given to the best so far, cars tried and time.
function progressLine(g) {
  if (!g || !g.start) return null;
  const score = g.best ? `Score ${fmt(g.start.score, 2)} → ${fmt(g.best.score, 2)} (lower is better)` : `Score ${fmt(g.start.score, 2)}`;
  const tried = `${g.evals.toLocaleString()} cars in ${Math.round(g.seconds)} s`;
  return `${score}, ${tried}.${g.best && g.best.broken ? ' The best car still breaks a limit.' : ''}`;
}

export function AgentPreview() {
  const p = usePreview((s) => s.preview), hidden = usePreview((s) => s.hidden), msg = usePreview((s) => s.msg);
  if (!p) return null;
  const a = usePreview.getState();
  const searching = SEARCHING.has(p.status);
  const progress = progressLine(p.progress);
  const close = async () => {
    const saved = p.savedAs;
    await a.close();
    if (saved) useOverlay.getState().show(saved.id); // it stays drawn, as the saved proposal it is now
  };
  return (
    <section className="agent-request agent-preview glass glass--strong" aria-label="The agent's preview" aria-live="polite">
      <p className="agent-request__title">{headline(p)}: <b>{p.label}</b></p>
      {p.note && <p className="agent-request__note agent-preview__note">{p.note}</p>}
      {progress && <p className="agent-preview__progress">{progress}</p>}
      {p.profile && !hidden && <p className="agent-preview__drawn"><i className="legend__dash" aria-hidden="true" />Drawn dashed and dotted beside the car on screen</p>}
      {searching && !p.profile && <p className="agent-preview__drawn">Its car is drawn once it finds a better one</p>}
      {p.error && <p className="agent-request__msg">{p.error}</p>}
      {p.savedAs && <p className="agent-request__msg">Saved as “{p.savedAs.name}”.</p>}
      <div className="agent-request__actions">
        {p.profile && (
          <Button size="sm" aria-pressed={!hidden} onClick={() => a.setHidden(!hidden)}>Show car</Button>
        )}
        {p.profile && <Button size="sm" onClick={() => { a.setHidden(false); useCompareDrawer.getState().setOpen(true); }}>Compare</Button>}
        {searching && p.jobId && <Button size="sm" variant="primary" onClick={() => a.stop()}>Stop</Button>}
        {!searching && p.profile && !p.savedAs && <Button size="sm" variant="primary" onClick={() => a.save()}>Save as proposal</Button>}
        {!searching && <Button size="sm" onClick={close}>Close</Button>}
      </div>
      {msg && <p className="agent-request__msg" role="status">{msg}</p>}
    </section>
  );
}

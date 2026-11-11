// A search an agent shows on the pages (state/preview), in the navbar while it runs: what it is after, its score from
// the car as given to the best so far (lower is better), and Stop. Its best car is drawn dashed beside the car on
// screen; when it ends, the agent's result is a saved proposal shown in its place, and the agent says so in the chat.
import { Button } from '../../components/ui/Button.jsx';
import { fmt } from '../../lib/format.js';
import { usePreview } from '../../state/preview.js';

export function AgentSearch() {
  const p = usePreview((s) => s.preview), hidden = usePreview((s) => s.hidden);
  if (!p) return null;
  const g = p.progress;
  const score = g && g.start && g.best ? `${fmt(g.start.score, 1)} → ${fmt(g.best.score, 1)}` : null;
  const about = [
    p.note,
    score && `Score ${score}, lower is better: ${g.evals.toLocaleString()} cars in ${Math.round(g.seconds)} s.`,
    p.profile && !hidden ? 'Its best car so far is drawn dashed beside the car on screen.' : null,
  ].filter(Boolean).join(' ');
  return (
    <div className="agent-search" role="status" aria-label="Agent search" title={about || undefined}>
      {p.profile && !hidden && <i className="legend__dash" aria-hidden="true" />}
      <span className="agent-search__what">Searching: <b>{p.label}</b></span>
      {score && <span className="agent-search__score">{score}</span>}
      {p.jobId && <Button size="sm" onClick={() => usePreview.getState().stop()}>Stop</Button>}
    </div>
  );
}

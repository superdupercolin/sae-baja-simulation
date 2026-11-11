// While an agent designs on the user's screen (state/working: it said so with show_on_screen working) or a search it
// shows runs (state/preview): an accent border pulses round the window and a pill above the dock says what it is doing,
// with a search's score, so the user keeps hands off. Take over ends it (and stops the search); the agent is told.
// Mounted once, from main.jsx.
import { useEffect, useRef } from 'react';
import { Button } from '../../components/ui/Button.jsx';
import { fmt } from '../../lib/format.js';
import { usePreview } from '../../state/preview.js';
import { useWorking } from '../../state/working.js';

// keeps the pill above the page's dock, whatever its height (it wraps on narrow screens) and on whichever page
function useAboveDock(ref, on) {
  useEffect(() => {
    if (!on) return undefined;
    let ro = null, t = 0;
    const attach = () => {
      if (ro) ro.disconnect();
      const dock = document.querySelector('.dock');
      const put = () => ref.current && ref.current.style.setProperty('--dock-h', `${dock ? dock.offsetHeight + 16 : 0}px`);
      put();
      if (dock) { ro = new ResizeObserver(put); ro.observe(dock); }
    };
    const later = () => { clearTimeout(t); t = setTimeout(attach, 350); }; // after a page change's slide
    attach();
    window.addEventListener('hashchange', later);
    return () => { if (ro) ro.disconnect(); clearTimeout(t); window.removeEventListener('hashchange', later); };
  }, [ref, on]);
}

export function AgentWorking() {
  const work = useWorking((s) => s.work);
  const search = usePreview((s) => s.preview), hidden = usePreview((s) => s.hidden);
  const pill = useRef(null);
  const on = Boolean(work || search);
  useAboveDock(pill, on);
  if (!on) return null;
  const g = search && search.progress;
  const score = g && g.start && g.best ? `${fmt(g.start.score, 1)} → ${fmt(g.best.score, 1)}` : null;
  const about = [
    search && search.note,
    score && `Score ${score}, lower is better: ${g.evals.toLocaleString()} cars in ${Math.round(g.seconds)} s.`,
    search && search.profile && !hidden ? 'Its best car so far is drawn dashed beside the car on screen.' : null,
    'Take over stops the agent here; it is told you took the screen back.',
  ].filter(Boolean).join(' ');
  return (
    <>
      <div className="agent-working" aria-hidden="true" />
      <div ref={pill} className="agent-working__pill glass glass--strong" role="status" aria-label="Agent designing" title={about}>
        <i className="agent-working__dot" aria-hidden="true" />
        <span className="agent-working__what"><b>Agent designing</b>{work && <>: {work.note}</>}</span>
        {search && (
          <span className="agent-working__search">
            {search.profile && !hidden && <i className="legend__dash" aria-hidden="true" />}
            Searching {search.label}{score && <span className="agent-working__score">{score}</span>}
          </span>
        )}
        <Button size="sm" onClick={() => useWorking.getState().takeOver()}>Take over</Button>
      </div>
    </>
  );
}

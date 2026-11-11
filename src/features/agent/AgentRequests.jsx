// An agent's request to load a car, over every page: what it is, why (the agent's note) and exactly what would change,
// with Compare (look first: the Compare panel and dashed on the charts, beside the car on screen), Load and Dismiss. Nothing changes without a
// click here. Mounted once, from main.jsx; requests come from state/agent.
import { Button } from '../../components/ui/Button.jsx';
import { HARDPOINTS, NAME } from '../../lib/constants.js';
import { PARAMETERS } from '../../lib/evaluate.js';
import { fmt } from '../../lib/format.js';
import { useAgent } from '../../state/agent.js';
import { useOverlay } from '../../state/overlay.js';
import { useCompareDrawer } from '../../state/settingsDrawer.js';

const SHOWN = 8; // change lines before "and n more"
const pointName = (ax, key) => `${NAME[ax]} ${(HARDPOINTS(ax).find(([k]) => k === key) || [key, key])[1].toLowerCase()}`;
const delta = (d) => d.map((v, i) => (Math.abs(v) >= 0.005 ? `${'XYZ'[i]} ${fmt(v, 2, true)}` : null)).filter(Boolean).join(', ');
const setting = (path) => PARAMETERS.find((p) => p.path === path)?.label || path;
const value = (v) => (typeof v !== 'number' ? (v === null ? '—' : String(v)) : Number.isInteger(v) ? String(v) : fmt(v, Math.abs(v) < 10 ? 3 : 2));

// The change summary as lines a person reads.
export function changeLines(s) {
  return [
    ...s.moved.map((m) => `${pointName(m.axle, m.key)}: ${delta(m.d)} in`),
    ...s.settings.map((x) => `${setting(x.path)}: ${value(x.from)} → ${value(x.to)}`),
    ...(s.curve ? ['The engine torque curve'] : []),
  ];
}

export function AgentRequests() {
  const pending = useAgent((s) => s.pending), msg = useAgent((s) => s.msg);
  const shown = useOverlay((s) => s.id);
  const req = pending[0];
  if (!req && !msg) return null;
  if (!req) {
    return (
      <div className="agent-request glass glass--strong" role="status">
        <p className="agent-request__msg">{msg}</p>
        <div className="agent-request__actions"><Button size="sm" onClick={() => useAgent.getState().clearMsg()}>OK</Button></div>
      </div>
    );
  }
  const lines = changeLines(req.summary);
  const a = useAgent.getState();
  return (
    <section className="agent-request glass glass--strong" aria-label="An agent's request" aria-live="polite">
      <p className="agent-request__title">An agent asks to load <b>{req.name}</b>{pending.length > 1 && <span className="note"> ({pending.length - 1} more waiting)</span>}</p>
      {req.note && <p className="agent-request__note">{req.note}</p>}
      <p className="saved-menu__label">What would change</p>
      <ul className="agent-request__changes">
        {lines.slice(0, SHOWN).map((l) => <li key={l}>{l}</li>)}
        {lines.length > SHOWN && <li className="note">and {lines.length - SHOWN} more</li>}
      </ul>
      <div className="agent-request__actions">
        <Button size="sm" aria-pressed={shown === req.profileId} onClick={() => { if (shown === req.profileId) useOverlay.getState().show(null); else { useOverlay.getState().show(req.profileId); useCompareDrawer.getState().setOpen(true); } }}>
          {shown === req.profileId ? 'Comparing' : 'Compare first'}
        </Button>
        <Button size="sm" variant="primary" onClick={() => a.load(req)}>Load</Button>
        <Button size="sm" onClick={() => a.dismiss(req)}>Dismiss</Button>
      </div>
      {msg && <p className="agent-request__msg" role="status">{msg}</p>}
    </section>
  );
}

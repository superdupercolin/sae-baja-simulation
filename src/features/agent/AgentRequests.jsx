// An agent's request to load a car, over every page: what it is, why (the agent's note) and exactly what would change,
// with Compare (look first: the Compare panel and dashed on the charts, beside the car on screen), Load and Dismiss. Nothing changes without a
// click here. A forced load (load_car force) has already happened: AgentLoaded says so in a modal, with what changed
// and Undo load. Both mounted once, from main.jsx; requests come from state/agent.
import { useLayoutEffect, useRef } from 'react';
import { Button } from '../../components/ui/Button.jsx';
import { HARDPOINTS, NAME } from '../../lib/constants.js';
import { ARCHITECTURES, TRAILING_POINTS } from '../../lib/suspensionArchitecture.js';
import { PARAMETERS } from '../../lib/evaluate.js';
import { fmt } from '../../lib/format.js';
import { useAgent } from '../../state/agent.js';
import { useOverlay } from '../../state/overlay.js';
import { useCompareDrawer } from '../../state/settingsDrawer.js';

const SHOWN = 8; // change lines before "and n more"
const pointName = (ax, key) => `${NAME[ax]} ${([...HARDPOINTS(ax), ...TRAILING_POINTS].find(([k]) => k === key) || [key, key])[1].toLowerCase()}`;
// a change of layout (an A-arm to a trailing arm) moves no point: it says what the layout becomes
const layoutLine = (m) => `${NAME[m.axle]} suspension: ${ARCHITECTURES[m.from]?.label || m.from} → ${(ARCHITECTURES[m.to]?.label || m.to).toLowerCase()}`;
const delta = (d) => d.map((v, i) => (Math.abs(v) >= 0.005 ? `${'XYZ'[i]} ${fmt(v, 2, true)}` : null)).filter(Boolean).join(', ');
const setting = (path) => PARAMETERS.find((p) => p.path === path)?.label || path;
const value = (v) => (typeof v !== 'number' ? (v === null ? '—' : String(v)) : Number.isInteger(v) ? String(v) : fmt(v, Math.abs(v) < 10 ? 3 : 2));

// The change summary as lines a person reads. The frame's nodes and tubes are compared one list entry at a time, so
// their changes read as one line; its tube sizes (frame.types) are settings like any other.
const layout = (path) => /^frame\.(nodes|members)\b/.test(path);
export function changeLines(s) {
  return [
    ...s.moved.map((m) => (m.key === 'layout' ? layoutLine(m) : `${pointName(m.axle, m.key)}: ${delta(m.d)} in`)),
    ...s.settings.filter((x) => !layout(x.path)).map((x) => `${setting(x.path)}: ${value(x.from)} → ${value(x.to)}`),
    ...(s.settings.some((x) => layout(x.path)) ? ['The frame\'s tubes and nodes'] : []),
    ...(s.curve ? ['The engine torque curve'] : []),
  ];
}

// A car an agent loaded on the screen without asking first (the user had asked it to): a modal that says so, the car's
// name and the agent's note, everything that changed, and Undo load (the profiles store's restoreBefore).
export function AgentLoaded() {
  const req = useAgent((s) => s.loaded);
  const ref = useRef(null);
  useLayoutEffect(() => { const d = ref.current; if (req && d && !d.open) d.showModal(); }, [req]);
  if (!req) return null;
  const lines = changeLines(req.summary);
  const a = useAgent.getState();
  return (
    <dialog ref={ref} className="agent-loaded glass glass--strong" aria-labelledby="agent-loaded-title" onClose={() => a.closeLoaded()}>
      <p className="agent-loaded__notice">Loaded on your screen by an agent</p>
      <h2 id="agent-loaded-title" className="agent-loaded__title">{req.name}</h2>
      {req.note && <p className="agent-loaded__note">{req.note}</p>}
      <p className="saved-menu__label">What changed</p>
      <ul className="agent-request__changes agent-loaded__changes">{lines.map((l) => <li key={l}>{l}</li>)}</ul>
      <div className="agent-request__actions">
        <Button size="sm" onClick={() => a.undoLoaded()}>Undo load</Button>
        <Button size="sm" variant="primary" autoFocus onClick={() => ref.current?.close()}>OK</Button>
      </div>
    </dialog>
  );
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

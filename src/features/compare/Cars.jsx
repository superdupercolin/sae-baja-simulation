// The Compare drawer's Cars card: the car on screen and the compared car (picked here), and the objective to score
// them against.
import { useId, useMemo } from 'react';
import { SelectField } from '../../components/ui/fields.jsx';
import { Status } from '../../components/ui/display.jsx';
import { overallState } from '../../lib/compare.js';
import { sameProfile } from '../../lib/profiles.js';
import { useCompare } from '../../state/compare.js';
import { useObjectives } from '../../state/objectives.js';
import { useOverlay, useOverlayEntry } from '../../state/overlay.js';
import { PREVIEW_ID, usePreview } from '../../state/preview.js';
import { useProfiles } from '../../state/profiles.js';

const when = (t) => new Date(t).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
// a car's worst check (lib/compare overallState) in words, beside its marker
const CHECKS = { good: 'Passes every check', warn: 'Warns on a check', crit: 'Fails a check' };
function Checks({ state }) {
  return state ? <p className="compare-car__checks"><Status size="sm" state={state} />{CHECKS[state]}</p> : null;
}

// The two cars side by side (one above the other in a narrow drawer), each with the line it is drawn in on the
// charts, its name, where it came from and its worst check (lib/compare overallState, as in the Results header);
// then the objective both are scored against.
export function Cars({ columns }) {
  const id = useOverlay((s) => s.id);
  const list = useProfiles((s) => s.list), offline = useProfiles((s) => s.offline), loading = useProfiles((s) => s.loading);
  const loadedId = useProfiles((s) => s.current);
  const results = useCompare((s) => s.results);
  const pickId = useId();
  const [onScreen, other] = columns;
  const entry = useOverlayEntry();
  // a search the agent shows, while it runs: its best car is a choice here even while another is picked
  const preview = usePreview((s) => (s.preview && s.preview.profile ? s.preview : null));
  // the car on screen: the profile last saved or loaded, and whether it has changed since (as the Profiles menu says)
  const from = list.find((p) => p.id === loadedId);
  const changed = useMemo(() => !!from && !sameProfile(from.profile, onScreen.profile), [from, onScreen.profile]);
  const chosen = entry && entry.preview ? entry : list.find((p) => p.id === id);
  const state = (c) => { const m = c && results[c.sig]; return m && !m.error ? overallState(m) : null; };
  const options = [['', 'Nothing'], ...(preview ? [[PREVIEW_ID, `${preview.label} (agent search, running)`]] : []), ...[...list].sort((a, b) => b.at - a.at).map((p) => [p.id, p.author === 'agent' ? `${p.name} (agent proposal)` : p.name])];
  return (
    <div className="compare-picker">
      {/* each car is four rows (role, name, about, checks) that line up across the two when they sit side by side */}
      <div className="compare-cars">
        <section className="compare-car" aria-label="Car on screen">
          <p className="compare-car__role"><i className="legend__line" />Car on screen<span className="visually-hidden">, drawn solid</span></p>
          <p className="compare-car__name">{from ? from.name : 'Not saved'}</p>
          <div className="compare-car__about">
            {from && <p className="compare-car__meta">{changed ? 'Changed since saved' : 'As saved'}</p>}
          </div>
          <Checks state={state(onScreen)} />
        </section>
        <section className="compare-car" aria-label="Compared car">
          <p className="compare-car__role"><i className="legend__dash" /><label htmlFor={pickId}>Compared with</label><span className="visually-hidden">, drawn dashed or dotted</span></p>
          {/* the picked name wraps (a select can't): it is shown as text, with the select laid over it, invisible but
              still the control that is clicked, focused and read out */}
          <span className="ctl-wrap ctl-wrap--select compare-car__pick">
            <span className="compare-car__picked" aria-hidden="true">{chosen ? chosen.name : 'Nothing'}</span>
            <select className="ctl" id={pickId} value={chosen ? chosen.id : ''} onChange={(e) => (e.target.value === PREVIEW_ID ? usePreview.getState().setHidden(false) : useOverlay.getState().show(e.target.value || null))}>
              {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </span>
          <div className="compare-car__about">
            {chosen && (
              <p className="compare-car__meta">
                {chosen.preview ? <span className="compare-car__tag">Agent search, running</span>
                  : <>{chosen.author === 'agent' ? <span className="compare-car__tag">Agent proposal</span> : 'Saved '}{when(chosen.at)}</>}
              </p>
            )}
            {chosen && chosen.note && <blockquote className="compare-car__note">{chosen.note}</blockquote>}
            {offline && <p className="compare-car__meta" role="status">Can't reach the server</p>}
            {!offline && !loading && !list.length && <p className="compare-car__meta">No saved profiles yet</p>}
          </div>
          {chosen && <Checks state={state(other)} />}
        </section>
      </div>
      <ObjectivePicker />
    </div>
  );
}

// The team objective to score the cars against (state/objectives), when the team has saved one.
function ObjectivePicker() {
  const list = useObjectives((s) => s.list), chosen = useCompare((s) => s.objective);
  if (!list.length) return null;
  const o = list.find((x) => x.name === chosen);
  return (
    <div className="compare-objective">
      <SelectField row label="Score against" value={o ? o.name : ''} options={[['', 'No objective'], ...list.map((x) => [x.name, x.name])]}
        onChange={(v) => useCompare.getState().setObjective(v)} />
      {o && o.note && <p className="note">{o.note}</p>}
    </div>
  );
}

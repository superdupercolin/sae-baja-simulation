// Compare: the car on screen against one saved car, under the same tests, for design trade-offs. A drawer that slides
// out at the right edge over any page (in the Settings drawer's slot; opening one closes the other), so the numbers sit
// beside the charts and drawings the compared car is drawn on. Picking the car here (or Compare in the Profiles menu)
// is the one choice that also draws it on every chart and drawing (state/overlay); each number shows its difference
// from the car on screen, and the better of the two is marked where more or less is clearly better. The results come
// from lib/compare (the same models, sims and checks the pages use), in state/compare.
import { useEffect, useId, useMemo } from 'react';
import { Button, IconButton } from '../../components/ui/Button.jsx';
import { InfoTip } from '../../components/ui/InfoTip.jsx';
import { SelectField } from '../../components/ui/fields.jsx';
import { Status } from '../../components/ui/display.jsx';
import { bestColumns, COMPARE_GROUPS, overallState, signature } from '../../lib/compare.js';
import { scoreMetrics } from '../../lib/evaluate.js';
import { useObjectives } from '../../state/objectives.js';
import { fmt } from '../../lib/format.js';
import { profileOf, sameProfile } from '../../lib/profiles.js';
import { useCompare } from '../../state/compare.js';
import { useCompareDrawer } from '../../state/settingsDrawer.js';
import { useDrawer } from '../../hooks/useDrawer.js';
import { useDriveStore } from '../../state/drive.js';
import { useOverlay, useOverlayEntry } from '../../state/overlay.js';
import { PREVIEW_ID, usePreview } from '../../state/preview.js';
import { useProfiles } from '../../state/profiles.js';
import { useStore } from '../../state/store.js';

const when = (t) => new Date(t).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const CURRENT = 'current';
// a car's worst check (lib/compare overallState) in words, beside its marker
const CHECKS = { good: 'Passes every check', warn: 'Warns on a check', crit: 'Fails a check' };
function Checks({ state }) {
  return state ? <p className="compare-car__checks"><Status size="sm" state={state} />{CHECKS[state]}</p> : null;
}

// The columns: the car on screen, then the compared car if one is picked. [{ key, name, profile, sig }]
function useColumns() {
  const other = useOverlayEntry();
  const veh = useStore((s) => s.veh), geo = useStore((s) => s.geo), sim = useStore((s) => s.sim);
  const settings = useDriveStore((s) => s.settings), curve = useDriveStore((s) => s.curve);
  const current = useMemo(() => profileOf({ veh, geo, drive: { settings, curve } }), [veh, geo, settings, curve]);
  return useMemo(() => [{ key: CURRENT, name: 'Car on screen', profile: current }, ...(other ? [{ key: other.id, name: other.name, profile: other.profile }] : [])]
    .map((c) => ({ ...c, sig: signature(c.profile, sim) })), [current, other, sim]);
}

// The two cars side by side (one above the other in a narrow drawer), each with the line it is drawn in on the
// charts, its name, where it came from and its worst check (lib/compare overallState, as in the Results header);
// then the objective both are scored against.
function Cars({ columns }) {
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

// One value cell: the number (or text), its difference from the baseline, and whether it is the row's best.
function Cell({ row, m, base, isBase, best }) {
  if (!m) return <td className="compare__pending">…</td>;
  if (m.error) return <td>–</td>;
  if (row.check) {
    const [v, state] = row.check(m);
    return <td>{row.show(v, fmt)}<Status size="sm" state={state} /></td>;
  }
  const v = row.get(m);
  if (typeof v !== 'number') return <td className="compare__text">{v ?? (row.none || '–')}</td>;
  const b = base && !base.error ? row.get(base) : null;
  const d = !isBase && typeof b === 'number' ? v - b : null;
  const shown = d !== null && Math.abs(d) >= 0.5 * 10 ** -row.dec;
  return (
    <td className={best ? 'is-best' : undefined}>
      {fmt(v, row.dec)}
      {best && <span className="visually-hidden"> (best)</span>}
      {shown && <span className="compare__delta">{fmt(d, row.dec, true)}</span>}
    </td>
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

// The objective's rows: each car's score (lower is better; the best among those that break no limit is marked) and
// the limits it breaks. Scores are lib/evaluate scoreMetrics on the column's results.
function ObjectiveRows({ columns, ms }) {
  const list = useObjectives((s) => s.list), chosen = useCompare((s) => s.objective);
  const o = list.find((x) => x.name === chosen);
  const scores = useMemo(() => (o ? ms.map((m) => (m && !m.error ? scoreMetrics(m, o.objective) : null)) : null), [o, ms]);
  if (!o) return null;
  const label = (id) => COMPARE_GROUPS.flatMap((g) => g.rows).find((r) => r.id === id)?.label.toLowerCase() || id;
  const ok = scores.map((s, i) => [s, i]).filter(([s]) => s && !s.broken.length);
  const best = ok.length > 1 ? ok.reduce((a, b) => (b[0].score < a[0].score ? b : a))[1] : -1;
  return [
    <tr key="obj-group" className="table__group"><th colSpan={columns.length + 1} scope="colgroup"><span className="compare__group">Objective: {o.name}</span></th></tr>,
    <tr key="obj-score">
      <th scope="row">Score (lower is better)</th>
      {columns.map((c, i) => <td key={c.key} className={i === best ? 'is-best' : undefined}>{scores[i] ? fmt(scores[i].score, scores[i].score < 10 ? 2 : 0) : '…'}{i === best && <span className="visually-hidden"> (best)</span>}</td>)}
    </tr>,
    <tr key="obj-broken">
      <th scope="row">Limits broken</th>
      {columns.map((c, i) => <td key={c.key} className="compare__broken">{!scores[i] ? '…' : scores[i].broken.length ? <><Status size="sm" state="crit" /> {scores[i].broken.map(label).join(', ')}</> : <><Status size="sm" state="good" /> None</>}</td>)}
    </tr>,
  ];
}

function Table({ columns }) {
  const results = useCompare((s) => s.results);
  const ms = columns.map((c) => results[c.sig]);
  const bi = 0; // differences are from the car on screen
  const n = columns.length;
  return (
    <div className="table-wrap">
      <table className="table table--readout compare-table" style={{ '--cols': n }}>
        <thead>
          <tr>
            <th scope="col"><span className="visually-hidden">Result</span></th>
            {columns.map((c, i) => (
              <th scope="col" key={c.key} title={i ? c.name : undefined}>
                {ms[i] && !ms[i].error && <Status size="sm" state={overallState(ms[i])} />}
                {/* the Cars card above names the compared car; here its name is for screen readers and the tooltip */}
                {i ? <>Compared car<span className="visually-hidden">: {c.name}</span></> : c.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {ms.some((m) => m && m.error) && (
            <tr className="table__remark"><td colSpan={n + 1}>{columns.map((c, i) => ms[i]?.error && `${c.name}: ${ms[i].error}`).filter(Boolean).join(' ')}</td></tr>
          )}
          <ObjectiveRows columns={columns} ms={ms} />
          {COMPARE_GROUPS.map((g) => [
            <tr key={g.title} className="table__group"><th colSpan={n + 1} scope="colgroup"><span className="compare__group">{g.title}</span></th></tr>,
            ...g.rows.map((row) => {
              const values = ms.map((m) => (m && !m.error && row.get ? row.get(m) : null));
              const best = bestColumns(values, row.better, row.dec);
              return (
                <tr key={row.id} data-focus={row.id}>
                  <th scope="row">{row.label}{row.unit && !row.check ? ` (${row.unit})` : ''}</th>
                  {columns.map((c, i) => <Cell key={c.key} row={row} m={ms[i]} base={ms[bi]} isBase={i === bi} best={best.has(i)} />)}
                </tr>
              );
            }),
          ])}
        </tbody>
      </table>
    </div>
  );
}

const HINT = 'The car on screen against one saved car (or an agent\'s proposal); cars are saved from the Profiles menu. Every car runs the same tests: the shared suspension test inputs (Simulation Settings, Tests tab) and fixed-distance coupled acceleration events. Each number shows its difference from the car on screen; the better of the two is in gold where more or less is clearly better. The car picked here is also drawn dashed and dotted on every chart and drawing; Nothing turns both off.';

// The navbar's Compare button: opens or closes the drawer. While a car is compared, its dashed line shows on the button.
export function CompareButton() {
  const open = useCompareDrawer((s) => s.open), comparing = !!useOverlayEntry();
  return (
    <Button size="sm" className="compare-button" aria-expanded={open} aria-controls="compare-drawer" title={comparing ? 'Compare: another car is drawn dashed beside the car on screen' : undefined}
      onClick={() => useCompareDrawer.getState().setOpen(!open)}>
      {comparing && <i className="legend__dash" aria-hidden="true" />}Compare
    </Button>
  );
}

export function CompareDrawer() {
  const open = useCompareDrawer((s) => s.open);
  const close = () => useCompareDrawer.getState().setOpen(false);
  const { shown, closing, closeRef } = useDrawer(open, close);
  return (
    <aside id="compare-drawer" className={`vehicle-drawer compare-drawer glass${open ? ' is-open' : ''}${closing ? ' is-closing' : ''}`} role="dialog" aria-label="Compare" hidden={!shown} inert={closing || undefined}>
      <header className="vehicle-drawer__head">
        <div className="vehicle-drawer__title"><h2>Compare</h2><InfoTip label="Compare">{HINT}</InfoTip></div>
        <IconButton ref={closeRef} icon="close" label="Close compare" onClick={close} />
      </header>
      {shown && <CompareBody />}
    </aside>
  );
}

// The drawer's contents, worked out only while it is shown.
function CompareBody() {
  const columns = useColumns();
  const sim = useStore((s) => s.sim);
  // fetch the saved profiles; then work out each column that isn't known yet
  useEffect(() => { useProfiles.getState().refresh(); useObjectives.getState().refresh(); }, []);
  const sigs = columns.map((c) => c.sig).join();
  useEffect(() => { useCompare.getState().request(columns.map((c) => ({ sig: c.sig, profile: c.profile, sim }))); }, [sigs]); // eslint-disable-line react-hooks/exhaustive-deps -- the signatures stand for the columns
  return (
    <div className="vehicle-drawer__body">
      <section className="card setting-group">
        <header className="setting-group__head"><h3>Cars</h3></header>
        <Cars columns={columns} />
      </section>
      <section className="card setting-group compare-results">
        <header className="setting-group__head"><h3>Results</h3></header>
        <Table columns={columns} />
        <p className="note compare__tests">Tests for every car: a {fmt(sim.H, 1)} ft drop, a {fmt(sim.R, 0)} ft turn at {fmt(sim.V, 0)} mph, and full throttle from rest timed at 100 and 150 ft.</p>
      </section>
    </div>
  );
}

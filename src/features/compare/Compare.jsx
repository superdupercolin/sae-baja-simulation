// Compare: saved profiles (and the setup on screen) side by side under the same tests, for design trade-offs. One
// column per car; each number shows its difference from the chosen baseline column, and the best of a row is marked.
// The results come from lib/compare (the same models, sims and checks the pages use), worked out in state/compare.
// A saved car's column can also be shown on the other pages' charts and drawings (state/overlay).
import { useEffect, useMemo } from 'react';
import { Bento, Section, Tile } from '../../components/layout/Bento.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Checkbox, SelectField } from '../../components/ui/fields.jsx';
import { Status } from '../../components/ui/display.jsx';
import { bestColumns, COMPARE_GROUPS, overallState, signature } from '../../lib/compare.js';
import { scoreMetrics } from '../../lib/evaluate.js';
import { useObjectives } from '../../state/objectives.js';
import { fmt } from '../../lib/format.js';
import { profileOf } from '../../lib/profiles.js';
import { MAX_COLUMNS, useCompare } from '../../state/compare.js';
import { useDriveStore } from '../../state/drive.js';
import { useOverlay } from '../../state/overlay.js';
import { useProfiles } from '../../state/profiles.js';
import { useStore } from '../../state/store.js';

const when = (t) => new Date(t).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const CURRENT = 'current';

// The cars picked, in order: [{ key, name, profile, sig }]
function useColumns() {
  const picked = useCompare((s) => s.picked);
  const list = useProfiles((s) => s.list);
  const veh = useStore((s) => s.veh), geo = useStore((s) => s.geo), sim = useStore((s) => s.sim);
  const settings = useDriveStore((s) => s.settings), curve = useDriveStore((s) => s.curve);
  const current = useMemo(() => (picked.includes(CURRENT) ? profileOf({ veh, geo, drive: { settings, curve } }) : null), [picked, veh, geo, settings, curve]);
  return useMemo(() => picked.flatMap((key) => {
    const p = key === CURRENT ? { name: 'Current setup', profile: current } : list.find((x) => x.id === key);
    return p && p.profile ? [{ key, name: p.name, profile: p.profile, sig: signature(p.profile, sim) }] : [];
  }), [picked, list, current, sim]);
}

function Picker({ columns }) {
  const picked = useCompare((s) => s.picked);
  const list = useProfiles((s) => s.list), offline = useProfiles((s) => s.offline), loading = useProfiles((s) => s.loading);
  const toggle = (key, on) => useCompare.getState().setPicked(on ? [...picked, key] : picked.filter((k) => k !== key));
  const full = picked.length >= MAX_COLUMNS;
  const items = [{ key: CURRENT, name: 'Current setup', note: 'what the pages show now' }, ...list.map((p) => ({ key: p.id, name: p.name, note: `${p.author === 'agent' ? 'agent proposal' : 'saved'} ${when(p.at)}`, why: p.note }))];
  const baseline = useCompare((s) => s.baseline);
  return (
    <div className="compare-picker">
      <ul className="compare-picker__list" aria-label="Cars to compare">
        {items.map((it) => {
          const on = picked.includes(it.key);
          return (
            <li key={it.key}>
              <label>
                <Checkbox checked={on} disabled={!on && full} label={it.name} onChange={(v) => toggle(it.key, v)} />
                <span><b>{it.name}</b><span className="note">{it.note}</span>{it.why && <span className="saved-menu__note" title={it.why}>{it.why}</span>}</span>
              </label>
            </li>
          );
        })}
      </ul>
      {offline && <p className="saved-menu__offline" role="status">Can't reach the server, so saved profiles can't be listed. The current setup still compares.</p>}
      {!offline && !loading && !list.length && <p className="note">No saved profiles yet. Save one from the Profiles menu, change the car, and compare the two here.</p>}
      {full && <p className="note">Up to {MAX_COLUMNS} cars at a time.</p>}
      <ObjectivePicker />
      {columns.length > 1 && (
        <SelectField row label="Differences from" value={baseline && columns.some((c) => c.key === baseline) ? baseline : columns[0].key}
          options={columns.map((c) => [c.key, c.name])} onChange={(v) => useCompare.getState().setBaseline(v)} />
      )}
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
  if (typeof v !== 'number') return <td>{v ?? (row.none || '–')}</td>;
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
    <>
      <SelectField row label="Score against" value={o ? o.name : ''} options={[['', 'No objective'], ...list.map((x) => [x.name, x.name])]}
        onChange={(v) => useCompare.getState().setObjective(v)} />
      {o && o.note && <p className="note">{o.note}</p>}
    </>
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
  const baselineKey = useCompare((s) => s.baseline);
  const shown = useOverlay((s) => s.id);
  const ms = columns.map((c) => results[c.sig]);
  const bi = Math.max(0, columns.findIndex((c) => c.key === baselineKey));
  const n = columns.length;
  return (
    <div className="table-wrap">
      <table className="table table--readout compare-table" style={{ '--cols': n }}>
        <thead>
          <tr>
            <th scope="col"><span className="visually-hidden">Result</span></th>
            {columns.map((c, i) => (
              <th scope="col" key={c.key}>
                {ms[i] && !ms[i].error && <Status size="sm" state={overallState(ms[i])} />}
                {c.name}{i === bi && n > 1 && <span className="compare__tag">baseline</span>}
                {c.key !== CURRENT && (
                  <Button size="sm" className="compare__show" aria-pressed={shown === c.key}
                    title="Draw this car on the suspension and drivetrain pages, dashed and dotted beside the setup on screen"
                    onClick={() => useOverlay.getState().show(shown === c.key ? null : c.key)}>
                    {shown === c.key ? 'Shown on the pages' : 'Show on the pages'}
                  </Button>
                )}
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
                <tr key={row.id}>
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

export function Compare() {
  const columns = useColumns();
  const sim = useStore((s) => s.sim);
  // fetch the saved profiles; then work out each column that isn't known yet
  useEffect(() => { useProfiles.getState().refresh(); useObjectives.getState().refresh(); }, []);
  const sigs = columns.map((c) => c.sig).join();
  useEffect(() => { useCompare.getState().request(columns.map((c) => ({ sig: c.sig, profile: c.profile, sim }))); }, [sigs]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <main className="page compare-page" id="compare-content" aria-label="Compare">
      <Section title="Compare profiles" hint="Saved profiles and the setup on screen, side by side. Every car runs the same tests: the suspension sims' test inputs (Settings, Sims tab on the suspension page) and the drivetrain's event runs. Each number shows its difference from the baseline column; the best of a row is in gold where more or less is clearly better. Show on the pages draws a saved car on the suspension and drivetrain pages, dashed and dotted beside the setup on screen.">
        <Bento>
          <Tile span={12} title="Cars"><Picker columns={columns} /></Tile>
          <Tile span={12} title="Results" flush>
            {columns.length ? <Table columns={columns} /> : <p className="note compare__empty">Pick at least one car.</p>}
            <p className="note compare__tests">Tests for every car: a {fmt(sim.H, 1)} ft drop, a {fmt(sim.R, 0)} ft turn at {fmt(sim.V, 0)} mph, and full throttle from rest timed at 100 and 150 ft.</p>
          </Tile>
        </Bento>
      </Section>
    </main>
  );
}

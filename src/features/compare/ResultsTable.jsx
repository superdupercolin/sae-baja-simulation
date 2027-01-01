// The Compare drawer's Results: a row per number (lib/compare COMPARE_GROUPS), a column per car, each value with its
// difference from the car on screen and the better one marked; the objective's score and broken limits first.
import { useMemo } from 'react';
import { Status } from '../../components/ui/display.jsx';
import { Group, Remark, Table } from '../../components/ui/Table.jsx';
import { bestColumns, COMPARE_GROUPS, overallState, rowShown } from '../../lib/compare.js';
import { scoreMetrics } from '../../lib/evaluate.js';
import { fmt } from '../../lib/format.js';
import { useCompare } from '../../state/compare.js';
import { useObjectives } from '../../state/objectives.js';

// One value cell: the number (or text), its difference from the baseline, and whether it is the row's best.
function Cell({ row, m, base, isBase, best }) {
  // a frame row waits for the frame solver (state/compare)
  if (!m || (row.frame && !m.error && !m.frame)) return <td className="compare__pending">…</td>;
  if (m.error) return <td>–</td>;
  if (row.check) {
    const [v, state] = row.check(m);
    return <td>{row.show(v, fmt, m)}<Status size="sm" state={state} /></td>;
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
    <Group key="obj-group" colSpan={columns.length + 1}><span className="compare__group">Objective: {o.name}</span></Group>,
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

export function ResultsTable({ columns }) {
  const results = useCompare((s) => s.results);
  const ms = columns.map((c) => results[c.sig]);
  const bi = 0; // differences are from the car on screen
  const n = columns.length;
  return (
    <Table variant="readout" className="compare-table" style={{ '--cols': n }}>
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
          <Remark colSpan={n + 1}>{columns.map((c, i) => ms[i]?.error && `${c.name}: ${ms[i].error}`).filter(Boolean).join(' ')}</Remark>
        )}
        <ObjectiveRows columns={columns} ms={ms} />
        {COMPARE_GROUPS.map((g) => [
          <Group key={g.title} colSpan={n + 1}><span className="compare__group">{g.title}</span></Group>,
          // why a car's frame has no stresses (the solver isn't running, or refused the frame)
          ...(g.title === 'Frame' && ms.some((m) => m?.frame?.error) ? [
            <Remark key="frame-error" colSpan={n + 1}>{columns.map((c, i) => ms[i]?.frame?.error && `${n > 1 ? `${i ? 'Compared car' : c.name}: ` : ''}${ms[i].frame.error}`).filter(Boolean).join(' ')}</Remark>,
          ] : []),
          ...g.rows.filter((row) => rowShown(row, ms)).map((row) => {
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
    </Table>
  );
}

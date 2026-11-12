// Hardpoints of one design grouped by part, with each part's ride-height facts and the change from the baseline
// (Compare), for the Design tab of Settings. Selecting a row highlights the point in the drawing; a point selected in
// the drawing scrolls into view here.
import { Fragment, useEffect, useMemo, useRef } from 'react';
import { NumberInput } from '../../components/ui/fields.jsx';
import { Table } from '../../components/ui/Table.jsx';
import { useBaseline } from '../../hooks/useBaseline.js';
import { PARTS, SHORT_LABEL, TRAILING_LABEL, TRAILING_PARTS } from '../../lib/constants.js';
import { overlaps } from '../../lib/editPoints.js';
import { fmt } from '../../lib/format.js';
import { rideFacts } from '../../lib/geometry.js';
import { useStore } from '../../state/store.js';

export const HARDPOINT_HINT = "Left corner; the right corner mirrors it. X forward, Y outboard from the centerline, Z up from the ground at ride height, all in inches. The wheel center's height is set by the tire radius. With Compare on, the change from that design shows under each moved point; while an optimizer result is shown, the move it would make.";

const deg = (v) => `${fmt(Math.abs(v), 1)}° ${v >= 0 ? 'up' : 'down'}`;

// Ride-height facts shown on each part's header row.
function partFacts(id, F, fr) {
  switch (id) {
    case 'lower': return [`${fmt(F.lowerLen, 2)} in long`, deg(F.lowerAng)];
    case 'upper': return [`${fmt(F.upperLen, 2)} in long`, deg(F.upperAng)];
    case 'steer': return [`${fr ? 'Tie rod' : 'Link'} ${fmt(F.tieRod, 2)} in`, `bump steer ${fmt(F.toeRange, 2)}°`];
    case 'shock': return [`${fmt(F.shockRide, 2)} in at ride`, `${fmt(F.sag, 0)}% sag`];
    case 'arm': return [`${fmt(F.armLen, 2)} in to the wheel center`, `bump steer ${fmt(F.toeRange, 2)}°`];
    case 'link1': return [`${fmt(F.link1Len, 2)} in long`];
    case 'link2': return [`${fmt(F.link2Len, 2)} in long`];
    default: return [];
  }
}

export function HardpointTable({ ax }) {
  const fr = ax === 'front';
  const g = useStore((s) => s.geo[ax]);
  const M = useStore((s) => s.models[ax]);
  const sel = useStore((s) => s.edit.sel);
  const { setHardpoint, setEdit } = useStore.getState();
  const compared = useBaseline(ax), base = compared && compared.arch === 'aarm' ? compared : null; // a trailing arm's points aren't these
  const F = useMemo(() => rideFacts(g, M), [g, M]);
  // a trailing arm (rear) lists its own points
  const trailing = M.arch === 'trailing-links';
  const parts = trailing ? TRAILING_PARTS : PARTS(ax), labels = trailing ? TRAILING_LABEL : SHORT_LABEL(ax);
  const body = useRef(null);

  // bring a point selected in the drawing into view in the table
  useEffect(() => {
    const row = sel && body.current && body.current.querySelector('tr.is-selected');
    if (row && !row.contains(document.activeElement)) row.scrollIntoView({ block: 'nearest' });
  }, [sel]);

  // Change under each point: from the compared design to this one, or for an optimizer result, the move it would make
  const delta = (k) => {
    if (!base) return null;
    const a = k === 'wc' ? g.wc : g.pts[k], b = k === 'wc' ? base.g.wc : base.g.pts[k];
    const d = a.map((v, i) => (base.candidate ? b[i] - v : v - b[i]));
    return d.some((v) => Math.abs(v) >= 0.005) ? d : null;
  };
  const deltaLabel = base && base.candidate ? 'Result Δ' : 'Δ';

  return (
      <div className="hp-panel" ref={body}>
        <Table wrap={false} variant="inputs" className="hp-table">
          <thead><tr><th scope="col">Point</th><th scope="col">X</th><th scope="col">Y</th><th scope="col">Z</th></tr></thead>
          <tbody>
            {parts.map((part) => (
              <Fragment key={part.id}>
                <tr className="hp-table__part">
                  <th colSpan={4} scope="colgroup">
                    <span>{part.title}</span>
                    <span className="hp-table__facts">{partFacts(part.id, F, fr).map((t) => <span key={t}>{t}</span>)}</span>
                  </th>
                </tr>
                {part.keys.map((k) => {
                  const p = k === 'wc' ? g.wc : g.pts[k], d = delta(k), on = overlaps(sel, k);
                  return (
                    <tr key={k} className={on ? 'is-selected' : undefined} onPointerDown={() => setEdit({ sel: k })} onFocus={() => setEdit({ sel: k })}>
                      <th scope="row" className="table__label">
                        {labels[k]}
                        {d && <span className="hp-table__delta">{deltaLabel} {d.map((v) => fmt(v, 2, true)).join(', ')}</span>}
                      </th>
                      {[0, 1, 2].map((i) => (
                        <td key={i}>
                          {k === 'wc' && i === 2
                            ? <span className="hp-table__locked" title="Set by the tire radius">{fmt(p[2], 2)}</span>
                            : <NumberInput solo id={`${ax}-hp-${k}-${i}`} step={0.05} value={+p[i].toFixed(3)} label={`${part.title}, ${labels[k]} ${'XYZ'[i]}`} onCommit={(v) => setHardpoint(ax, k, i, v)} />}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </Fragment>
            ))}
          </tbody>
        </Table>
        <dl className="kv hp-panel__facts">
          {(trailing ? [['Track', `${fmt(F.track, 2)} in`], ['Arm, joint to wheel center', `${fmt(F.armLen, 2)} in`]] : [
            ['Track', `${fmt(F.track, 2)} in`], ['Kingpin inclination', `${fmt(F.kpi, 1)}°`], ['Caster', `${fmt(F.caster, 1)}°`],
            ['Scrub radius', `${fmt(F.scrub, 2)} in`], ['Mechanical trail', `${fmt(F.trail, 2)} in`], [fr ? 'Steering arm' : 'Toe arm', `${fmt(F.steerArm, 2)} in`],
          ]).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
        </dl>
      </div>
  );
}

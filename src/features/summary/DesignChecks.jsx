// Pass / warn / fail checks at the top of the suspension page: does the design meet the rule and avoid the usual
// mistakes? Each tile shows its worst status and the front and rear values.
import { Bento, Tile } from '../../components/layout/Bento.jsx';
import { Status, Swatch } from '../../components/ui/display.jsx';
import { AXES } from '../../lib/constants.js';
import { fmt } from '../../lib/format.js';
import { axleWidth } from '../../lib/geometry.js';
import { useStore } from '../../state/store.js';

const RANK = { good: 0, warn: 1, crit: 2 };
const worst = (...states) => states.filter(Boolean).reduce((a, b) => (RANK[b] > RANK[a] ? b : a), 'good');

// One check: title, hint (info button), overall status and per-axle (or single) lines.
function Check({ title, hint, state, lines, sub }) {
  return (
    <Tile span={2} spanMd={4} className="check-tile" title={title} hint={hint}>
      <div className="check-tile__body">
        <Status state={state} label={{ good: 'Pass', warn: 'Check', crit: 'Fail' }[state]} />
        <div className="check-tile__lines">
          {lines.map(([name, value, st]) => (
            <span key={name || 'all'} className="check-tile__line">
              {name && <><Swatch color={`var(--${name.toLowerCase()})`} /><span className="check-tile__axle">{name}</span></>}
              <b>{value}</b>
              {st && st !== 'good' && <Status size="sm" state={st} />}
            </span>
          ))}
        </div>
      </div>
      {sub && <span className="check-tile__sub">{sub}</span>}
    </Tile>
  );
}

export function DesignChecks() {
  const geo = useStore((s) => s.geo);
  const models = useStore((s) => s.models);
  const sims = useStore((s) => s.sims);
  const sim = useStore((s) => s.sim);
  const per = (fn) => AXES.map((ax) => fn(ax, geo[ax], models[ax]));

  const width = per((ax, g, M) => { const W = axleWidth(g, M); return [W, W <= 64 ? 'good' : 'crit']; });
  const sag = per((ax, g, M) => { const s = (g.shock.ext - M.S.shockStatic) / g.shock.stroke * 100; return [s, s < 0 || s > 100 ? 'crit' : s < 18 || s > 45 ? 'warn' : 'good']; });
  const limit = per((ax, g, M) => { const linkage = M.sw.lim.bump.limited !== 'shock' || M.sw.lim.droop.limited !== 'shock'; return [linkage ? 'linkage' : 'shock', linkage ? 'warn' : 'good']; });
  const steer = per((ax, g, M) => [M.toeRange, M.toeRange < 0.5 ? 'good' : M.toeRange < 1.5 ? 'warn' : 'crit']);
  const axLines = (vals, show) => AXES.map((ax, i) => [ax === 'front' ? 'Front' : 'Rear', show(vals[i][0]), vals[i][1]]);

  const drop = sims.drop;
  const dropAx = drop && AXES.map((ax) => [drop[ax].xMaxPct, drop[ax].overtravel > 0.005 ? 'crit' : drop[ax].xMaxPct > 90 ? 'warn' : 'good']);
  const corner = sims.corner && sims.corner.rows.length ? sims.corner : null;
  const lift = corner && (corner.lift.front !== null || corner.lift.rear !== null);
  const last = corner && corner.rows[corner.rows.length - 1];

  return (
    <Bento className="checks" aria-label="Design checks">
      <Check title="Width" hint="Overall width over the tires at ride height, wheels straight. Baja SAE limits it to 64 in (tech sheet B1.1.2)." state={worst(...width.map((w) => w[1]))} lines={axLines(width, (v) => `${fmt(v, 1)} in`)} sub="64 in max" />
      <Check title="Sag" hint="Shock compression at ride height as a share of stroke. 18 to 45% leaves travel for both bump and droop." state={worst(...sag.map((s) => s[1]))} lines={axLines(sag, (v) => `${fmt(v, 0)}%`)} sub="18 to 45% of stroke" />
      <Check title="Travel limit" hint="What stops the wheel at full bump and droop. The shock should; if the linkage runs out first, the shock's travel goes unused." state={worst(...limit.map((l) => l[1]))} lines={axLines(limit, (v) => v)} sub="Shock should set the travel" />
      <Check title="Bump steer" hint="Toe change from full droop to full bump. Under 0.5° is good; over 1.5° is a problem." state={worst(...steer.map((s) => s[1]))} lines={axLines(steer, (v) => `${fmt(v, 2)}°`)} sub="Toe swing through travel" />
      <Check
        title={`${fmt(sim.H, 1)} ft drop`}
        hint="Peak shock stroke used in the drop sim. Over 100% means the shock bottoms out; over 90% leaves little margin."
        state={dropAx ? worst(...dropAx.map((d) => d[1])) : 'warn'}
        lines={dropAx ? axLines(dropAx, (v) => `${fmt(Math.min(v, 999), 0)}%`) : [[null, '–']]}
        sub={drop ? `Stroke used, ${fmt(drop.nz.max, 1)} g peak` : sims.error}
      />
      <Check
        title="Cornering"
        hint={`Whether an inside wheel lifts in the steady turn: up to ${fmt(sim.V, 0)} mph on a ${fmt(sim.R, 0)} ft radius.`}
        state={corner ? (lift ? 'crit' : 'good') : 'warn'}
        lines={[[null, corner ? (lift ? 'Inside wheel lifts' : 'No wheel lift') : '–']]}
        sub={last ? `${fmt(last.ay, 2)} g, ${fmt(last.phi, 1)}° roll at ${fmt(sim.V, 0)} mph` : sims.error}
      />
    </Bento>
  );
}

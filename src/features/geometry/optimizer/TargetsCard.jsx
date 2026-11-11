import { Button } from '../../../components/ui/Button.jsx';
import { Note, Status } from '../../../components/ui/display.jsx';
import { NumberField, Select, SelectField, Switch } from '../../../components/ui/fields.jsx';
import { cx, plural } from '../../../lib/format.js';
import { OPT, canChange, useStore } from '../../../state/store.js';
import { SettingGroup } from '../../vehicle/SettingGroup.jsx';
import { HINT, KIND_OPTIONS, NEEDS, PRI_OPTIONS, ruleText, stepOf, valueText } from './text.js';

// One target in use: its name and current value (and the result's, with a result), its rule under them. Opens to edit.
function TargetItem({ ax, t, fixed, now, result, hasResult, open, onToggle }) {
  const set = (patch) => useStore.getState().setOptTarget(ax, t.id, patch);
  const unit = t.unit === '' ? undefined : t.unit;
  const shown = hasResult ? result : now;
  const ok = !fixed && shown !== null && shown !== undefined && isFinite(shown) ? OPT.met(t, shown) : null;
  const panel = `${ax}-opt-${t.id}`;
  return (
    <li className={cx('opt-item', open && 'is-open', fixed && 'is-fixed')}>
      <button type="button" className="opt-item__head" aria-expanded={open} aria-controls={panel} onClick={onToggle}>
        <span className="opt-item__name">{t.label}</span>
        <span className="opt-item__val">
          <span>{hasResult && !fixed ? `${valueText(t, now)} → ${valueText(t, result)}` : valueText(t, now)}</span>
          {ok !== null && <Status size="sm" state={ok ? 'good' : t.hard ? 'crit' : 'warn'} label={ok ? 'met' : t.hard ? 'breaks this limit' : 'outside tolerance'} />}
        </span>
        <span className="opt-item__rule">{fixed ? `Can't change until ${NEEDS[t.needs]} may move` : ruleText(t)}</span>
      </button>
      {open && (
        <div className="opt-item__edit" id={panel}>
          {t.kinds.length > 1 && <SelectField row label="Kind" value={t.kind} options={t.kinds.map((k) => [k, KIND_OPTIONS[k]])} onChange={(kind) => set({ kind })} />}
          {t.kind !== 'minimize' && <NumberField row label={t.kind === 'goal' ? 'Goal' : 'Limit'} step={stepOf(t)} value={t.goal} unit={unit} onCommit={(goal) => set({ goal })} />}
          <NumberField
            row
            label={t.kind === 'minimize' ? 'Good enough at' : 'Tolerance'}
            step={stepOf(t) / 2}
            min={0}
            value={t.tol}
            unit={unit}
            onCommit={(tol) => { if (!(tol > 0)) return 'Must be more than 0'; set({ tol }); return null; }}
          />
          <SelectField row label="Priority" value={t.pri} options={PRI_OPTIONS} onChange={(pri) => set({ pri })} />
          {!t.stage2 && <Switch checked={t.hard} onChange={(hard) => set({ hard })}>Hard limit</Switch>}
          <div className="opt-item__foot"><Button size="sm" onClick={() => set({ on: false })}>Remove</Button></div>
        </div>
      )}
    </li>
  );
}

// The targets in use that are hard limits, or the ones that are soft targets, with a menu to add another.
export function TargetsCard({ ax, hard, opt, active, metrics, cand, openId, setOpenId }) {
  const rows = opt.targets.filter((t) => t.on && !!t.hard === hard);
  const off = opt.targets.filter((t) => !t.on && !(hard && t.stage2));
  const word = hard ? 'limit' : 'target';
  // the count is what a run uses, as in the footer; the ones the free variables can't change are named apart
  const fixed = rows.filter((t) => !canChange(t, active)).length;
  const tag = rows.length ? `${plural(rows.length - fixed, word)}${fixed ? `, ${fixed} fixed` : ''}` : null;
  const add = (id) => {
    if (!id) return;
    useStore.getState().setOptTarget(ax, id, { on: true, hard });
    setOpenId(id);
  };
  return (
    <SettingGroup title={hard ? 'Limits it must hold' : 'Targets to aim for'} hint={hard ? HINT.limits : HINT.targets} tag={tag}>
      {rows.length ? (
        <ul className="opt-list">
          {rows.map((t) => (
            <TargetItem
              key={t.id}
              ax={ax}
              t={t}
              fixed={!canChange(t, active)}
              now={metrics ? metrics[t.id] : undefined}
              result={cand && cand.metrics ? cand.metrics[t.id] : undefined}
              hasResult={!!cand}
              open={openId === t.id}
              onToggle={() => setOpenId(openId === t.id ? null : t.id)}
            />
          ))}
        </ul>
      ) : <Note>{hard ? 'No limits yet. Add one below, or turn on Hard limit on a target.' : 'No targets yet. Add one below.'}</Note>}
      {off.length > 0 && (
        <div className="opt-add">
          <Select
            value=""
            label={`Add a ${word}`}
            options={[['', `Add a ${word}…`], ...off.map((t) => [t.id, canChange(t, active) ? t.label : `${t.label} (fixed until ${NEEDS[t.needs]} may move)`])]}
            onChange={add}
          />
        </div>
      )}
    </SettingGroup>
  );
}

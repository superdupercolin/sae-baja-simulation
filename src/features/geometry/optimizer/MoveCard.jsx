import { useMemo } from 'react';
import { Disclosure, Status } from '../../../components/ui/display.jsx';
import { Checkbox, NumberInput, SelectField, Switch } from '../../../components/ui/fields.jsx';
import { cx, fmt, plural } from '../../../lib/format.js';
import { OPT, useStore } from '../../../state/store.js';
import { SettingGroup } from '../../vehicle/SettingGroup.jsx';
import { HINT } from './text.js';

// What the search may move: a preset, or each variable and its range by part. An arm's "pivots move together"
// switch hides or shows its pivot-axis tilts.
export function MoveCard({ ax, opt, active, cand }) {
  const { setOptVar, setOptPair, setOptPreset } = useStore.getState();
  const id = (n) => `${ax}-opt-${n}`;
  const parts = useMemo(() => {
    const out = [];
    opt.vars.forEach((v) => { const last = out[out.length - 1]; if (last && last.part === v.part) last.rows.push(v); else out.push({ part: v.part, rows: [v] }); });
    return out;
  }, [opt.vars]);
  const preset = OPT.PRESETS.find((p) => opt.vars.every((v) => v.on === p.on.includes(v.id)) && opt.pairs.upper === p.pair && opt.pairs.lower === p.pair);
  return (
    <SettingGroup title="Points it may move" hint={HINT.vars(ax)} tag={`${plural(active.length, 'variable')} free`}>
      <SelectField
        row
        label="Preset"
        value={preset ? preset.id : 'custom'}
        options={[...OPT.PRESETS.map((p) => [p.id, p.label]), ...(preset ? [] : [['custom', 'Custom']])]}
        onChange={(v) => { if (v !== 'custom') setOptPreset(ax, v); }}
      />
      <Disclosure className="opt-vars" summary="Choose each point and its range">
        {parts.map(({ part, rows }) => {
          const arm = part === 'upper' || part === 'lower';
          return (
            <div key={part} className="opt-vars__part" role="group" aria-label={OPT.VAR_PARTS[part]}>
              <div className="opt-vars__head">
                <h4>{OPT.VAR_PARTS[part]}</h4>
                {arm && <Switch checked={opt.pairs[part]} onChange={(on) => setOptPair(ax, part, on)}>Pivots move together</Switch>}
              </div>
              {rows.filter((v) => !(v.tilt && opt.pairs[part])).map((v) => {
                const mv = cand && cand.varMoves[v.id], deg = v.unit === '°';
                const name = `${OPT.VAR_PARTS[part]}: ${v.label}`;
                return (
                  <div key={v.id} className={cx('opt-var', !v.on && 'is-off')}>
                    <Checkbox id={id(`v-${v.id}`)} checked={v.on} label={`Allow moving ${name}`} onChange={(on) => setOptVar(ax, v.id, { on })} />
                    <label htmlFor={id(`v-${v.id}`)}>
                      {v.label}
                      {mv && <span className="opt-var__moved">Result {fmt(mv.d, deg ? 1 : 2, true)}{deg ? '°' : ' in'}{mv.lim && <Status size="sm" state="warn" label="hit its range limit" />}</span>}
                    </label>
                    <NumberInput
                      size="sm"
                      step={deg ? 1 : 0.25}
                      min={deg ? 1 : 0.25}
                      max={deg ? 20 : 6}
                      value={v.range}
                      unit={`± ${v.unit}`}
                      label={`${name}, range`}
                      onCommit={(range) => { if (!(range > 0 && range <= (deg ? 20 : 6))) return `Between 0 and ${deg ? '20°' : '6 in'}`; setOptVar(ax, v.id, { range }); return null; }}
                    />
                  </div>
                );
              })}
            </div>
          );
        })}
      </Disclosure>
    </SettingGroup>
  );
}

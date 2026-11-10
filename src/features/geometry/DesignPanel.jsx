// The Design tab of Settings: every input of one axle's design. Pick front or rear (the same choice as the drawing
// in Geometry), undo / redo, saved designs and files, then the hardpoints, shock and wheel. The drawing and all
// results stay on the page beside the drawer.
import { IconButton } from '../../components/ui/Button.jsx';
import { Swatch } from '../../components/ui/display.jsx';
import { Segmented } from '../../components/ui/Segmented.jsx';
import { NAME } from '../../lib/constants.js';
import { useStore } from '../../state/store.js';
import { SettingGroup } from '../vehicle/SettingGroup.jsx';
import { AlignmentFields, SHOCK_HINT, ShockFields, TUNING_HINT, TuningFields, WHEEL_HINT } from './DesignSettings.jsx';
import { DesignsMenu } from './DesignsMenu.jsx';
import { HARDPOINT_HINT, HardpointTable } from './HardpointTable.jsx';

export const AXLES = [
  { value: 'front', label: <><Swatch color="var(--front)" />Front</>, ariaLabel: 'Front' },
  { value: 'rear', label: <><Swatch color="var(--rear)" />Rear</>, ariaLabel: 'Rear' },
];

export function DesignPanel() {
  const ax = useStore((s) => s.edit.ax);
  const hist = useStore((s) => s.hist[ax]);
  const { setEdit, undo, redo } = useStore.getState();
  return (
    <div className="design-panel" style={{ '--axle': `var(--${ax})` }}>
      <div className="design-panel__bar">
        <Segmented label="Design to edit" options={AXLES} value={ax} onChange={(v) => setEdit({ ax: v, sel: null })} />
        <div className="actions">
          <IconButton size="sm" icon="undo" label={`Undo (${hist.past.length})`} disabled={!hist.past.length} onClick={() => undo(ax)} />
          <IconButton size="sm" icon="redo" label={`Redo (${hist.future.length})`} disabled={!hist.future.length} onClick={() => redo(ax)} />
          <DesignsMenu ax={ax} />
        </div>
      </div>
      <SettingGroup title={`${NAME[ax]} hardpoints`} swatch={`var(--${ax})`} hint={HARDPOINT_HINT}><HardpointTable ax={ax} /></SettingGroup>
      <SettingGroup title="Shock" hint={SHOCK_HINT}><ShockFields ax={ax} /></SettingGroup>
      <SettingGroup title="Spring and damping" hint={TUNING_HINT}><TuningFields ax={ax} /></SettingGroup>
      <SettingGroup title="Wheel alignment" hint={WHEEL_HINT}><AlignmentFields ax={ax} /></SettingGroup>
    </div>
  );
}

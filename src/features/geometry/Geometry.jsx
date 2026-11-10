// Geometry: the whole car in 3D, or one axle's design drawing (2D), where points can be dragged and nudged. Both
// views are the same size, with Readouts beside them. Typed design inputs (hardpoints, shock, wheel) are in the Design tab
// of Settings and the optimizer in its Optimize tab, which the Optimize button here opens beside the drawing.
// Cmd/Ctrl+Z and Shift+Cmd/Ctrl+Z undo and redo design edits.
import { useEffect } from 'react';
import { Bento, Section } from '../../components/layout/Bento.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Segmented } from '../../components/ui/Segmented.jsx';
import { useCurrents } from '../../hooks/useSuspension.js';
import { useStore } from '../../state/store.js';
import { useSettingsDrawer } from '../../state/settingsDrawer.js';
import { Readouts } from '../car/Readouts.jsx';
import { WholeCar } from '../car/WholeCar.jsx';
import { DesignView } from './DesignView.jsx';
import { AXLES } from './DesignPanel.jsx';

const VIEWS = [{ value: 'car', label: 'Whole car' }, { value: '2d', label: '2D' }];

const openOptimizer = () => { const s = useSettingsDrawer.getState(); s.setSection('optimize'); s.setOpen(true); };

const typing = (el) => el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));

function useUndoKeys(ax) {
  useEffect(() => {
    const onKey = (e) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || typing(e.target)) return;
      const k = e.key.toLowerCase();
      if (k !== 'z' && k !== 'y') return;
      const st = useStore.getState(), redo = k === 'y' || e.shiftKey;
      if (redo ? st.redo(ax) : st.undo(ax)) e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [ax]);
}

function SuspensionEditor({ ax, viewControls, axleControls }) {
  const cur = useCurrents();
  useUndoKeys(ax);
  return (
    <Bento className="geo-main" style={{ '--axle': `var(--${ax})` }} aria-label={`${ax === 'front' ? 'Front' : 'Rear'} suspension design`}>
      <DesignView ax={ax} cur={cur[ax]} viewControls={viewControls} axleControls={axleControls} />
      <Readouts />
    </Bento>
  );
}

export function Geometry() {
  const view = useStore((s) => s.edit.show);
  const ax = useStore((s) => s.edit.ax);
  const setEdit = useStore((s) => s.setEdit);
  const viewControls = <Segmented label="Geometry view" options={VIEWS} value={view} onChange={(v) => setEdit({ show: v })} />;
  return (
    <Section
      id="sec-geo"
      title="Geometry"
      actions={<Button size="sm" aria-controls="vehicle-setup-drawer" onClick={openOptimizer}>Optimize</Button>}
      hint={view === 'car'
        ? 'Both suspensions on one chassis, with the roll axis and CG. Move each axle with its slider, or use the bar at the bottom of the page to play bump, roll, the drop or the turn. Vehicle weight and CG are in Settings (the gear in the bottom bar). Switch to 2D to edit the front or rear suspension.'
        : 'Front and rear are separate designs; pick one to edit. Drag points in the drawing, or open Settings (the gear in the bottom bar) to type hardpoints and set the shock and wheel; the drawer opens beside the drawing. Undo and redo cover every design change (Cmd or Ctrl+Z, Shift for redo). Saved designs and files are in the Designs menu in Settings. Optimize searches for hardpoints that meet your targets.'}
    >
      {view === 'car' ? <WholeCar viewControls={viewControls} /> : <SuspensionEditor
        ax={ax}
        viewControls={viewControls}
        axleControls={<Segmented label="Design to edit" options={AXLES} value={ax} onChange={(v) => setEdit({ ax: v, sel: null })} />}
      />}
    </Section>
  );
}

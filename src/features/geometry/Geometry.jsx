// The design editor: pick an axle, then edit it in the drawing or the hardpoint table, set the shock and
// alignment, or let the optimizer move points. Cmd/Ctrl+Z and Shift+Cmd/Ctrl+Z undo and redo design edits.
import { useEffect } from 'react';
import { Bento, Section } from '../../components/layout/Bento.jsx';
import { Swatch } from '../../components/ui/display.jsx';
import { Segmented } from '../../components/ui/Segmented.jsx';
import { useCurrents } from '../../hooks/useSuspension.js';
import { useStore } from '../../state/store.js';
import { AlignmentTile, ShockTile } from './DesignSettings.jsx';
import { DesignView } from './DesignView.jsx';
import { HardpointEditor } from './HardpointEditor.jsx';
import { OptimizerTile } from './OptimizerTile.jsx';

const AXLES = [
  { value: 'front', label: <><Swatch color="var(--front)" />Front</> , ariaLabel: 'Front' },
  { value: 'rear', label: <><Swatch color="var(--rear)" />Rear</>, ariaLabel: 'Rear' },
];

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

export function Geometry() {
  const cur = useCurrents();
  const ax = useStore((s) => s.edit.ax);
  const setEdit = useStore((s) => s.setEdit);
  useUndoKeys(ax);
  return (
    <Section
      id="sec-geo"
      title="Geometry"
      hint="Front and rear are separate designs; pick one to edit. Drag points in the drawing or type them in the table. Undo and redo cover every design change (Cmd or Ctrl+Z, Shift for redo). Save versions and compare them from the Designs menu."
      actions={<Segmented label="Design to edit" options={AXLES} value={ax} onChange={(v) => setEdit({ ax: v, sel: null })} />}
    >
      <Bento className="geo" style={{ '--axle': `var(--${ax})` }} aria-label={`${ax === 'front' ? 'Front' : 'Rear'} suspension design`}>
        <DesignView ax={ax} cur={cur[ax]} />
        <HardpointEditor ax={ax} />
        <ShockTile ax={ax} />
        <AlignmentTile ax={ax} />
        <OptimizerTile ax={ax} />
      </Bento>
    </Section>
  );
}

// The Optimize tab of Settings: a target-based hardpoint search for one axle (the same choice as the drawing in
// Geometry). It reads top to bottom as the question a run answers: which points may move, which limits it must hold,
// which targets it aims for. Only targets in use are listed, each as one line (rule and current value) that opens to
// edit; the rest are added from a menu. OptimizerActions is the drawer's footer on this tab: one line on what a run
// will do or did, with run / apply / discard always in reach. A result is previewed (dashed in the 2D drawing and
// the travel curves, and as the Result card at the top) until it is applied or discarded.
// One file per card: ResultCard, MoveCard, TargetsCard (limits and targets), RollAxisCard; their words in text.js.
import { useEffect, useRef, useState } from 'react';
import { Segmented } from '../../../components/ui/Segmented.jsx';
import { useOptMetrics } from '../../../hooks/useSuspension.js';
import { TRAILING_OPT, useStore } from '../../../state/store.js';
import { SettingGroup } from '../../vehicle/SettingGroup.jsx';
import { AXLES } from '../DesignPanel.jsx';
import { MoveCard } from './MoveCard.jsx';
import { ResultCard } from './ResultCard.jsx';
import { RollAxisCard } from './RollAxisCard.jsx';
import { TargetsCard } from './TargetsCard.jsx';
import { usePlan } from './usePlan.js';

export function OptimizerPanel() {
  const ax = useStore((s) => s.edit.ax);
  const { opt, active } = usePlan(ax);
  const [openId, setOpenId] = useState(null);
  const metrics = useOptMetrics(ax);
  const cand = opt.candidate;
  // a new result is shown at the top: bring it into view
  const top = useRef(null), had = useRef(!!cand);
  useEffect(() => {
    if (cand && !had.current) top.current?.parentElement?.scrollTo({ top: 0 });
    had.current = !!cand;
  }, [cand]);
  const lists = { ax, opt, active, metrics, cand, openId, setOpenId };
  const trailing = useStore((s) => s.models[ax].arch === 'trailing-links');
  return (
    <div className="design-panel opt-panel" style={{ '--axle': `var(--${ax})` }} ref={top}>
      <div className="design-panel__bar">
        <Segmented label="Design to optimize" options={AXLES} value={ax} onChange={(v) => useStore.getState().setEdit({ ax: v, sel: null })} />
      </div>
      {trailing ? <SettingGroup title="Trailing arm"><p className="note">{TRAILING_OPT}</p></SettingGroup> : (
        <>
          {cand && <ResultCard ax={ax} cand={cand} />}
          <MoveCard ax={ax} opt={opt} active={active} cand={cand} />
          <TargetsCard hard {...lists} />
          <TargetsCard hard={false} {...lists} />
          <RollAxisCard />
        </>
      )}
    </div>
  );
}

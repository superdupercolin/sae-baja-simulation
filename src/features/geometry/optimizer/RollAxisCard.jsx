import { useMemo, useState } from 'react';
import { Button } from '../../../components/ui/Button.jsx';
import { KeyValues, Message } from '../../../components/ui/display.jsx';
import { NumberField } from '../../../components/ui/fields.jsx';
import { useRideRollCenters } from '../../../hooks/useSuspension.js';
import { fmt } from '../../../lib/format.js';
import { heightsForRollAxis, rollAxisFromHeights } from '../../../lib/geometry.js';
import { useStore } from '../../../state/store.js';
import { SettingGroup } from '../../vehicle/SettingGroup.jsx';
import { HINT } from './text.js';

// Sets both axles' roll center goals from a roll axis slope and roll moment arm
export function RollAxisCard() {
  const veh = useStore((s) => s.veh);
  const rc = useRideRollCenters();
  const now = useMemo(() => rollAxisFromHeights(rc.front, rc.rear, veh), [rc, veh]);
  const [slope, setSlope] = useState(null);
  const [arm, setArm] = useState(null);
  const [msg, setMsg] = useState('');
  // until edited, the fields follow the current design
  const sl = slope ?? +now.slope.toFixed(2), am = arm ?? +now.arm.toFixed(2);
  const h = heightsForRollAxis(sl, am, veh);
  const apply = () => {
    const { setOptTarget } = useStore.getState();
    setOptTarget('front', 'rch', { goal: +h.rf.toFixed(2), on: true });
    setOptTarget('rear', 'rch', { goal: +h.rr.toFixed(2), on: true });
    setMsg(`Roll center goals set: front ${fmt(h.rf, 2)} in, rear ${fmt(h.rr, 2)} in. Run each axle to reach them.`);
  };
  return (
    <SettingGroup title="Roll axis, both axles" hint={HINT.axis}>
      <NumberField row label="Roll axis slope" unit="°" step={0.25} value={sl} onCommit={(v) => { setSlope(v); setMsg(''); }} />
      <NumberField row label="Roll moment arm" unit="in" step={0.25} value={am} onCommit={(v) => { setArm(v); setMsg(''); }} />
      <KeyValues items={[
        ['The car now', `${fmt(now.slope, 2, true)}° and ${fmt(now.arm, 2)} in`],
        ['Front roll center needed', `${fmt(h.rf, 2)} in (now ${fmt(rc.front, 2)})`],
        ['Rear roll center needed', `${fmt(h.rr, 2)} in (now ${fmt(rc.rear, 2)})`],
      ]} />
      <div className="opt-item__foot"><Button size="sm" onClick={apply}>Set both roll center goals</Button></div>
      <Message>{msg}</Message>
    </SettingGroup>
  );
}

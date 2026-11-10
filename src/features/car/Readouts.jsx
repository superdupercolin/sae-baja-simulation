// Numbers not shown elsewhere: shock use and clearances at the current travel, total wheel travel, and the vehicle
// and roll axis figures. Current camber, toe, motion ratio and roll center are on the travel-curve tiles; the
// design checks are at the top of the page.
import { Tile } from '../../components/layout/Bento.jsx';
import { CompareTable, Group, Row, Txt } from '../../components/ui/CompareTable.jsx';
import { Status } from '../../components/ui/display.jsx';
import { AXES } from '../../lib/constants.js';
import { fmt } from '../../lib/format.js';
import { wheelTravel } from '../../lib/geometry.js';
import { useStore } from '../../state/store.js';
import { VehicleSetupButton } from '../vehicle/VehicleSetup.jsx';

export function Readouts({ cur, ra }) {
  const geo = useStore((s) => s.geo);
  const models = useStore((s) => s.models);
  const mode = useStore((s) => s.mode);
  const veh = useStore((s) => s.veh);
  const roll = mode === 'roll';

  // one cell per axle: fn(ax, cur, geo, model)
  const row = (label, fn) => {
    const [front, rear] = AXES.map((ax) => fn(ax, cur[ax], geo[ax], models[ax]));
    return <Row label={label} front={front} rear={rear} />;
  };
  const strokeUsed = (c, g) => (g.shock.ext - c.L.shockLen) / g.shock.stroke * 100;

  return (
    <Tile span={4} spanMd={12} title="Readouts" flush actions={<VehicleSetupButton section="vehicle">Edit vehicle</VehicleSetupButton>}>
      <CompareTable>
        <Group>{roll ? 'At current travel, left wheel' : 'At current travel'}</Group>
        {row('Shock stroke used', (ax, c, g) => { const p = strokeUsed(c, g); return <>{p > 90 && <Status state={p > 100 ? 'crit' : 'warn'} />}{fmt(p, 0)}%</>; })}
        {row('Ground clearance (in)', (ax, c, g) => fmt(Math.min(g.pts.lcaF[2], g.pts.lcaR[2]) - Math.min(c.L.cp[2], c.R.cp[2]), 1))}
        {row('Half-track change (in)', (ax, c, g, M) => fmt(c.L.cp[1] - M.sw.s0.cp[1], 2, true))}

        <Group>Design</Group>
        {row('Wheel travel (in)', (ax, c, g, M) => fmt(wheelTravel(M), 1))}

        <Group>Whole car</Group>
        <Row label="Weight with driver" wide={`${fmt(veh.weight, 0)} lb, ${fmt(veh.fpct, 0)}% front`} />
        <Row label="Wheelbase, CG height" wide={`${fmt(veh.wb, 1)} in, ${fmt(veh.cgh, 1)} in`} />
        <Row label="Roll axis slope" wide={ra ? <>{fmt(ra.slope, 1, true)}° <Txt>{ra.rf[1] >= ra.rr[1] ? 'front up' : 'rear up'}</Txt></> : '–'} />
        <Row label="Roll moment arm" wide={ra ? `${fmt(ra.arm, 1)} in` : '–'} />
      </CompareTable>
    </Tile>
  );
}

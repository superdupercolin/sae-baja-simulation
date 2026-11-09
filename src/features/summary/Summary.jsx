// Key results at a glance: travel and roll center per axle, overall width, drop and cornering.
import { Bento, Tile } from '../../components/layout/Bento.jsx';
import { Stat } from '../../components/ui/display.jsx';
import { fmt } from '../../lib/format.js';
import { axleWidth, mirrorState, rcOf, wheelTravel } from '../../lib/geometry.js';
import { useStore } from '../../state/store.js';

export function Summary() {
  const geo = useStore((s) => s.geo);
  const models = useStore((s) => s.models);
  const sims = useStore((s) => s.sims);
  const sim = useStore((s) => s.sim);

  const width = Math.max(axleWidth(geo.front, models.front), axleWidth(geo.rear, models.rear));
  const rideRC = (ax) => { const s0 = models[ax].sw.s0, rc = rcOf({ L: s0, R: mirrorState(s0) }); return rc ? rc[1] : null; };
  const axle = (ax, label) => (
    <Stat label={`${label} wheel travel`} color={`var(--${ax})`} value={`${fmt(wheelTravel(models[ax]), 1)} in`} sub={`Roll center ${fmt(rideRC(ax), 1)} in at ride height`} />
  );

  const drop = sims.drop, corner = sims.corner && sims.corner.rows.length ? sims.corner : null;
  const bottomed = drop && (drop.front.overtravel > 0.005 || drop.rear.overtravel > 0.005);
  const last = corner && corner.rows[corner.rows.length - 1];
  const lifts = corner && (corner.lift.front !== null || corner.lift.rear !== null);

  return (
    <Bento className="summary" aria-label="Key results">
      <Tile span={3} spanMd={6}>{axle('front', 'Front')}</Tile>
      <Tile span={3} spanMd={6}>{axle('rear', 'Rear')}</Tile>
      <Tile span={2} spanMd={4}>
        <Stat label="Overall width" value={`${fmt(width, 1)} in`} state={width <= 64 ? 'good' : 'crit'} sub="Baja SAE limit is 64 in" />
      </Tile>
      <Tile span={2} spanMd={4}>
        <Stat label={`${fmt(sim.H, 1)} ft drop`} value={drop ? `${fmt(drop.nz.max, 1)} g` : '–'} state={drop ? (bottomed ? 'crit' : 'good') : null} sub={drop ? (bottomed ? 'Peak load, bottoms out' : 'Peak load, no bottom-out') : sims.error} />
      </Tile>
      <Tile span={2} spanMd={4}>
        <Stat
          label={`${fmt(sim.V, 0)} mph, ${fmt(sim.R, 0)} ft turn`}
          value={last ? `${fmt(last.ay, 2)} g` : '–'}
          state={last ? (lifts ? 'crit' : 'good') : null}
          sub={last ? `${fmt(last.phi, 1)}° body roll${lifts ? ', inside wheel lifts' : ''}` : sims.error}
        />
      </Tile>
    </Bento>
  );
}

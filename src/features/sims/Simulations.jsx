import { VehicleSetupButton } from '../vehicle/VehicleSetup.jsx';
// Drop and cornering sims using both designs and the vehicle weight and CG, with 3D playback.
import { PanelChart } from '../../components/charts/PanelChart.jsx';
import { Bento, Section, Tile } from '../../components/layout/Bento.jsx';
import { IconButton } from '../../components/ui/Button.jsx';
import { CompareTable, Group, Row, Txt } from '../../components/ui/CompareTable.jsx';
import { Disclosure, KeyValues, Message, Note, Status } from '../../components/ui/display.jsx';
import { Field, NumberField } from '../../components/ui/fields.jsx';
import { Segmented } from '../../components/ui/Segmented.jsx';
import { usePalette } from '../../hooks/useTheme.js';
import { SIM_LIMITS } from '../../lib/constants.js';
import { fmt } from '../../lib/format.js';
import { latG, mphAt } from '../../lib/sims.js';
import { useStore } from '../../state/store.js';

const TABS = [{ value: 'drop', label: 'Drop' }, { value: 'corner', label: 'Cornering' }];
const one = () => 1;
// taller panels when the chart tile sits beside the inputs and results (desktop)
const height = (cols, W) => (W >= 640 ? 168 : 118);

// Number input bound to one sim setting.
function SimField({ k, label, unit, step, width = 's' }) {
  const v = useStore((s) => s.sim[k]);
  const setSim = useStore((s) => s.setSim);
  return <NumberField id={`sim-${k}`} label={label} unit={unit} step={step} min={SIM_LIMITS[k][0]} max={SIM_LIMITS[k][1]} width={width} value={v} onCommit={(x) => setSim(k, x)} />;
}


// Hovering a sim chart while that sim plays in 3D moves the playback to the hovered time.
function usePlaybackFollow(kind) {
  const pb = useStore((s) => s.pb);
  const pbSeek = useStore((s) => s.pbSeek);
  const following = pb.on && pb.kind === kind;
  return { cursorX: following ? pb.t : null, onHoverX: (x) => { if (following && x !== null) pbSeek(x); } };
}

export function Simulations() {
  const simTab = useStore((s) => s.simTab);
  const setSimTab = useStore((s) => s.setSimTab);
  const sims = useStore((s) => s.sims);
  return (
    <Section
      id="sec-sims"
      title="Simulations"
      hint="A drop onto flat ground and a steady turn, using both designs and the vehicle weight and CG."
      actions={<Segmented label="Simulation" options={TABS} value={simTab} onChange={setSimTab} />}
    >
      <Bento>
        {simTab === 'drop' ? <DropSim /> : <CornerSim />}
        <SimSettings />
      </Bento>
      {sims.error && <Message>{sims.error}</Message>}
    </Section>
  );
}

function DropSim() {
  const sims = useStore((s) => s.sims);
  const sim = useStore((s) => s.sim);
  const C = usePalette();
  const follow = usePlaybackFollow('drop');
  const r = sims.drop;
  const panels = r ? dropPanels(r, sims.ax, C) : null;
  return (
    <>
      <Tile span={4} spanMd={5} title="Drop test" hint="The car lands flat from the set height and pitch. To watch it in 3D, choose Drop in the bar at the bottom of the page and press play.">
        <div className="field-grid">
          <SimField k="H" label="Drop height" unit="ft" step={0.5} />
          <SimField k="pitch0" label="Nose-up pitch" unit="°" step={1} />
        </div>
      </Tile>
      <Tile span={8} spanMd={7} rows={2} title="Wheel travel and chassis load" unit="time from touchdown">
        {panels && (
          <PanelChart
            label="Drop test: wheel travel and chassis load over time"
            panels={panels}
            colColors={[C.front, C.rear]}
            xUnit="s"
            fixedX={[0, r.rec.t[r.rec.t.length - 1]]}
            colsFor={one}
            ph={height}
            tipX={(x) => `${fmt(x, 3)} s after touchdown`}
            {...follow}
          />
        )}
      </Tile>
      <Tile span={4} spanMd={5} title="Results" flush>
        {r && <DropTable r={r} H={sim.H} />}
      </Tile>
    </>
  );
}

function dropPanels(r, ax, C) {
  const rec = r.rec;
  const ser = (key) => rec.t.map((t, i) => [t, rec[key][i]]);
  const peak = (key, col, sfx, dec) => {
    let k = 0;
    rec[key].forEach((v, i) => { if (v > rec[key][k]) k = i; });
    return { x: rec.t[k], y: rec[key][k], color: col, label: `${fmt(rec[key][k], dec, sfx === ' in')}${sfx}` };
  };
  return [
    {
      title: 'Wheel travel', unit: 'in, + is bump', short: 'in', dec: 2, sign: true, sfx: ' in', minSpan: 4, zero: true,
      series: [{ name: 'Rear', color: C.rear, pts: ser('sr') }, { name: 'Front', color: C.front, pts: ser('sf') }],
      refs: [{ y: ax.front.sMax, color: C.front }, { y: ax.rear.sMax, color: C.rear, label: 'full bump' }],
      marks: [peak('sr', C.rear, ' in', 1), peak('sf', C.front, ' in', 1)],
    },
    {
      title: 'Chassis load', unit: 'g felt by the driver', short: 'g', dec: 2, sign: false, sfx: ' g', minSpan: 2, zero: true,
      series: [{ name: 'Car', color: C.ink, pts: ser('nz') }],
      marks: [peak('nz', C.ink, ' g', 1)],
    },
  ];
}

// Rows most people won't need, folded under the main results table.
function MoreResults({ children }) {
  return (
    <Disclosure summary="More results" className="tile__more">
      <CompareTable head={false} live={false}>{children}</CompareTable>
    </Disclosure>
  );
}

function DropTable({ r, H }) {
  const bottomed = r.front.overtravel > 0.005 || r.rear.overtravel > 0.005;
  const used = (a) => <><Status state={a.overtravel > 0.005 ? 'crit' : a.xMaxPct > 90 ? 'warn' : 'good'} />{fmt(Math.min(a.xMaxPct, 999), 0)}%</>;
  const row = (label, f) => <Row label={label} front={f(r.front)} rear={f(r.rear)} />;
  return (
    <>
    <CompareTable>
      <Group>Drop from {fmt(H, 2)} ft</Group>
      <Row label="Peak chassis load" wide={`${fmt(r.nz.max, 1)} g`} />
      <Row label="Bottomed out" wide={<><Status state={bottomed ? 'crit' : 'good'} /><Txt>{bottomed ? 'yes' : 'no'}</Txt></>} />
      <Group>Per axle, at the worst moment</Group>
      {row('Max bump travel (in)', (a) => fmt(a.sMax, 2, true))}
      {row('Shock stroke used', used)}
      {row('Peak shock force (lb)', (a) => fmt(a.shockMax, 0))}
      {row('Peak tire load (lb)', (a) => fmt(a.tireMax, 0))}
      {row('Camber at max bump (°)', (a) => fmt(a.camber, 1, true))}
    </CompareTable>
    <MoreResults>
      <Row label="Touchdown speed" wide={`${fmt(r.v0 / 12, 1)} ft/s`} />
      <Row label="Pitch range" wide={`${fmt(r.pitch.min, 1, true)} to ${fmt(r.pitch.max, 1, true)}°`} />
      {row('Wheels off ground (s)', (a) => (a.air > 0.005 ? fmt(a.air, 2) : '0'))}
    </MoreResults>
    </>
  );
}

function CornerSim() {
  const sims = useStore((s) => s.sims);
  const sim = useStore((s) => s.sim);
  const geo = useStore((s) => s.geo);
  const C = usePalette();
  const follow = usePlaybackFollow('corner');
  const r = sims.corner && sims.corner.rows.length ? sims.corner : null;
  const last = r && r.rows[r.rows.length - 1];
  return (
    <>
      <Tile span={4} spanMd={5} title="Steady turn" hint="Speed sweeps from standstill to the set value. To watch it in 3D, choose Corner in the bar at the bottom of the page and press play.">
        <div className="field-grid">
          <SimField k="R" label="Turn radius" unit="ft" step={5} />
          <SimField k="V" label="Speed" unit="mph" step={1} />
          <Field label="Grip (μ)"><span className="readout readout--action">{fmt(sim.mu, 2)}<VehicleSetupButton section="traction">Edit</VehicleSetupButton></span></Field>
          <Field label="Lateral g"><span className="readout">{fmt(latG(sim.V, sim.R), 2)} g</span></Field>
        </div>
      </Tile>
      <Tile span={8} spanMd={7} rows={2} title="Outside camber and inside tire load" unit="against speed">
        {r && (
          <PanelChart
            label="Cornering: outside tire camber and inside tire load versus speed"
            panels={cornerPanels(r, C)}
            colColors={[C.front, C.rear]}
            xUnit="mph"
            fixedX={[0, Math.max(last.v, 0.5)]}
            colsFor={one}
            ph={height}
            tipX={(x) => `${fmt(x, 1)} mph, ${fmt(latG(x, sim.R), 2)} g`}
            {...follow}
          />
        )}
      </Tile>
      <Tile span={4} spanMd={5} title="Results" flush>
        {r && <CornerTable r={r} sim={sim} geo={geo} />}
      </Tile>
    </>
  );
}

function cornerPanels(r, C) {
  const rows = r.rows, last = rows[rows.length - 1];
  const ser = (fn) => rows.map((w) => [w.v, fn(w)]);
  const end = (fn, col, lab) => ({ x: last.v, y: fn(last), color: col, label: lab });
  return [
    {
      title: 'Outside tire camber', unit: 'deg to ground, top in is −', short: '°', dec: 2, sign: true, sfx: '°', minSpan: 3, zero: true,
      series: [{ name: 'Rear', color: C.rear, pts: ser((w) => w.rear.camO) }, { name: 'Front', color: C.front, pts: ser((w) => w.front.camO) }],
      marks: [end((w) => w.rear.camO, C.rear, `${fmt(last.rear.camO, 1, true)}°`), end((w) => w.front.camO, C.front, `${fmt(last.front.camO, 1, true)}°`)],
    },
    {
      title: 'Inside tire load', unit: 'lb, 0 means it lifts', short: 'lb', dec: 0, sign: false, sfx: ' lb', minSpan: 100, zero: true,
      series: [{ name: 'Rear', color: C.rear, pts: ser((w) => w.rear.inn) }, { name: 'Front', color: C.front, pts: ser((w) => w.front.inn) }],
      refs: [{ y: 0, color: C.crit, label: 'lift' }],
      marks: [end((w) => w.rear.inn, C.rear, `${fmt(last.rear.inn, 0)} lb`), end((w) => w.front.inn, C.front, `${fmt(last.front.inn, 0)} lb`)],
    },
  ];
}

function CornerTable({ r, sim, geo }) {
  const rows = r.rows, last = rows[rows.length - 1];
  const liftAy = [r.lift.front, r.lift.rear].filter((x) => x !== null);
  const liftEnd = r.lift.rear !== null && (r.lift.front === null || r.lift.rear <= r.lift.front) ? 'rear' : 'front';
  let liftV = last.v;
  if (liftAy.length && rows.length > 1) {
    const a = rows[rows.length - 2][liftEnd].inn, b = last[liftEnd].inn, va = rows[rows.length - 2].v;
    liftV = b < a ? va + (a / (a - b)) * (last.v - va) : last.v;
  }
  const slideV = mphAt(sim.mu, sim.R), rollV = mphAt(r.ssf, sim.R);
  const pair = (a, b, dec, sign) => `${fmt(a, dec, sign)} / ${fmt(b, dec, sign)}`;
  const row = (label, f) => <Row label={label} front={f(last.front, 'front')} rear={f(last.rear, 'rear')} />;
  const strokePct = (a, ax) => { const pct = a.xo / geo[ax].shock.stroke * 100; return <>{pct > 90 && <Status state={pct > 100 ? 'crit' : 'warn'} />}{fmt(pct, 0)}%</>; };
  return (
    <>
    <CompareTable>
      <Group>{fmt(last.v, 1)} mph on a {fmt(sim.R, 0)} ft radius</Group>
      <Row label="Lateral g" wide={`${fmt(last.ay, 2)} g`} />
      <Row label="Body roll" wide={`${fmt(last.phi, 1)}°`} />
      <Row label="Tires start to slide" wide={<><Status state={slideV < sim.V ? 'warn' : 'good'} />{fmt(slideV, 1)} mph</>} />
      <Row label="Inside wheel lifts" wide={liftAy.length ? <><Status state="crit" /><Txt>{liftEnd}</Txt> {fmt(liftV, 1)} mph</> : <><Status state="good" /><Txt>no</Txt></>} />
      <Group>Per axle, outside / inside wheel</Group>
      {row('Wheel travel (in)', (a) => pair(a.so, a.si, 1, true))}
      {row('Camber to ground (°)', (a) => pair(a.camO, a.camI, 1, true))}
      {row('Tire load (lb)', (a) => <>{a.inn <= 0 ? <Status state="crit" /> : a.inn < 25 ? <Status state="warn" /> : null}{pair(a.out, Math.max(0, a.inn), 0, false)}</>)}
      {row('Outside shock stroke', strokePct)}
    </CompareTable>
    <MoreResults>
      <Row label="Rigid rollover speed" wide={<>{rollV < sim.V && <Status state="crit" />}{fmt(rollV, 1)} mph</>} />
      <Row label="Front share of load transfer" wide={`${fmt(last.lltdF, 0)}%`} />
      {row('Roll center (in)', (a) => fmt(a.rc, 1))}
    </MoreResults>
    </>
  );
}

function SimSettings() {
  const ax = useStore((s) => s.sims.ax);
  const resetSim = useStore((s) => s.resetSim);
  const derived = ax ? [
    ['Wheel rate, F / R (lb/in)', `${fmt(ax.front.kw, 1)} / ${fmt(ax.rear.kw, 1)}`],
    ['Ride frequency, F / R (Hz)', `${fmt(ax.front.freq, 2)} / ${fmt(ax.rear.freq, 2)}`],
    ['Shock force at sag, F / R (lb)', `${fmt(ax.front.Fsag, 0)} / ${fmt(ax.rear.Fsag, 0)}`],
    ['Compression, F / R (lb·s/in)', `${fmt(ax.front.cComp, 1)} / ${fmt(ax.rear.cComp, 1)}`],
    ['Rebound, F / R (lb·s/in)', `${fmt(ax.front.cReb, 1)} / ${fmt(ax.rear.cReb, 1)}`],
  ] : [];
  return (
    <Tile span={12} flush>
      <Disclosure size="lg" summary="Sim settings" hint="Unsprung weights, tire rate, spring progression and damping">
        <div className="field-grid field-grid--wide">
          <SimField k="wuF" label="Front unsprung, per corner" unit="lb" step={1} width={null} />
          <SimField k="wuR" label="Rear unsprung, per corner" unit="lb" step={1} width={null} />
          <SimField k="kt" label="Tire rate" unit="lb/in" step={10} width={null} />
          <SimField k="prog" label="Spring progression" unit="×" step={0.1} width={null} />
          <SimField k="zc" label="Compression damping" unit="ζ" step={0.05} width={null} />
          <SimField k="zr" label="Rebound damping" unit="ζ" step={0.05} width={null} />
          <div className="field-grid__end"><IconButton icon="reset" label="Reset sim settings" onClick={resetSim} /></div>
        </div>
        <Note>Progression is the shock's spring force at full stroke compared with a straight line through its ride-height force. Damping is given as a ratio (ζ) of critical damping at ride height. All six are estimates; replace them with shock dyno and scale data when you have it.</Note>
        <KeyValues stacked items={derived} />
      </Disclosure>
    </Tile>
  );
}

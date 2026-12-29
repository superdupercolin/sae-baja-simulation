// The Frame page: the chassis frame in 3D colored by each tube's margin to yield, what it weighs and how stiff it is
// in twist, every test's most stressed tube, and every tube. The frame's tubes and nodes are edited in the Settings
// drawer's Frame tab; the analysis is the frame solver's (state/frame).
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Bento, PageHeader, Section, Stack, Tile } from '../../components/layout/Bento.jsx';
import { IconButton } from '../../components/ui/Button.jsx';
import { KeyValues, Legend, Message, Status } from '../../components/ui/display.jsx';
import { Select } from '../../components/ui/fields.jsx';
import { Table } from '../../components/ui/Table.jsx';
import { ZOOM_MAX, ZOOM_MIN, ZOOM_RESET, useOrbit, zoomAbout } from '../../hooks/useCanvas.js';
import { ORBIT_KEYS, useSolidViewport } from '../../hooks/useSolidViewport.js';
import { usePalette } from '../../hooks/useTheme.js';
import { checkFrame, FRAME_WARN } from '../../lib/checks.js';
import { DEMO, README, serverOnly } from '../../lib/demo.js';
import { pickDot, pickMember, renderFrame } from '../../lib/draw/frame3d.js';
import { fmt } from '../../lib/format.js';
import { frameSummary, marginsAlong, placeFrame } from '../../lib/frame.js';
import { freeLabel } from '../../lib/frameCar.js';
import { RULEBOOK, frameRules, ruleSeat } from '../../lib/frameRules.js';
import { seatedDriver } from '../../lib/driver.js';
import { useDriver } from '../../state/driver.js';
import { SCENARIOS } from '../../lib/scenarios.js';
import { resultsCurrent, useFrame } from '../../state/frame.js';
import { useSettingsDrawer } from '../../state/settingsDrawer.js';
import { useStore } from '../../state/store.js';

export const FRAME_SECTIONS = [['frame-view', DEMO ? 'Layout' : 'Stress'], ...serverOnly(['frame-tests', 'Tests']), ['frame-rules', 'Rules'], ['frame-tubes', 'Tubes']];
export function FrameNav() {
  return <nav className="subnav subnav__links" aria-label="Frame sections">
    {FRAME_SECTIONS.map(([id, label]) => <a key={id} href={`#${id}`}>{label}</a>)}
  </nav>;
}

// What the pointer is over in the drawing, named: a tube (its group, id and ends) or a node (its id, what it is, where).
const xyzText = (p) => `(${p.map((v) => fmt(v, 1)).join(', ')}) in`;
// margins: the drawing's (lib/frame marginsAlong); a tube's is read at the station nearest the pointer (h.u, 0 at end i).
function hoverText(placed, h, margins) {
  if (h.kind === 'member') {
    const m = placed.members[h.k], along = margins?.[h.k];
    const here = along ? `; ${fmt(h.u * m.length, 1)} in from ${placed.nodes[m.i].id}, margin ${fmt(along[Math.round(h.u * (along.length - 1))], 2)}×` : '';
    return `${m.group || 'Tube'} ${m.id}: ${placed.nodes[m.i].id} to ${placed.nodes[m.j].id}, ${fmt(m.length, 1)} in, ${m.type}${here}`;
  }
  const n = h.kind === 'node' ? placed.nodes[h.k] : placed.brackets[h.k];
  const what = n.pickup ? `${n.pickup.axle} ${n.pickup.point}, ${n.pickup.side}${h.kind === 'bracket' ? `, on a bracket to ${placed.nodes[n.on].id}` : ''}` : 'free node';
  return `${n.id}${n.point ? ` (point ${n.point[0]})` : ''}: ${what} ${xyzText(n.xyz)}`;
}

const testLabel = (test) => SCENARIOS.find((s) => s.value === test)?.label || test;
const ksi = (psi) => fmt(psi / 1000, 1);

// The frame on the car on screen, its analysis and results (current or not), and every test together.
export function useFrameState() {
  const frame = useFrame((s) => s.frame), status = useFrame((s) => s.status), message = useFrame((s) => s.message);
  const analysis = useFrame((s) => s.analysis), results = useFrame((s) => s.results), resultsFor = useFrame((s) => s.resultsFor);
  const geo = useStore((s) => s.geo), veh = useStore((s) => s.veh), sims = useStore((s) => s.sims);
  const placed = useMemo(() => placeFrame(frame, geo, veh.wb), [frame, geo, veh.wb]);
  const current = resultsCurrent({ frame, analysis, resultsFor }, { geo, veh, sims });
  const summary = useMemo(() => (current && !placed.error ? frameSummary(placed, results) : null), [current, placed, results]);
  return { frame, status, message, analysis, results, placed, current, summary };
}

// The rules checks for the frame on screen, with the seat as drawn.
function useRules(placed) {
  const driver = useDriver((s) => s.settings);
  return useMemo(() => (placed.error ? null : frameRules(placed, ruleSeat(driver))), [placed, driver]);
}

// What the page says when there are no results to show (yet).
function statusText({ status, message, current, placed }) {
  if (placed.error) return placed.error;
  if (status === 'offline' || status === 'error') return message;
  if (!current && !DEMO) return 'Solving the frame…';
  return '';
}

export function FramePage() {
  return <main className="page frame-page" id="frame-content" aria-label="Frame">
    <PageHeader title="Frame" hint={DEMO ? "Edit the frame tubes and nodes in Settings." : "The chassis frame as a 3D frame of round steel tubes, solved by OpenSees (the frame solver container). The suspension's pickups are frame nodes, loaded by the link loads of every simulation test at all four corners and held by the body's own inertia. Edit the tubes and nodes in Settings."} />
    <Section id="frame-view" title={DEMO ? "Layout" : "Stress"} hint={DEMO ? "Tube widths follow their outside diameters. Dots are suspension pickups." : "Each tube colored along its length by its margin to yield over the test shown: yield stress over the peak von Mises stress at each point (the bending moment runs straight between the tube's two end moments, as the solver's beam elements assume). Paler is more margin. Tube widths follow their outside diameters. Dots are suspension pickups."}>
      <Bento>
        <FrameView />
        {/* beside the drawing on a wide screen, its height (frame.css); else the summary beside it, the tables under */}
        <Stack span={4} className="frame-side">
          <FrameSummaryTile />
          {!DEMO && <FrameTests />}
          <FrameRules />
        </Stack>
      </Bento>
    </Section>
    <Section id="frame-tubes" title="Tubes" hint={DEMO ? "Pick a row to find the tube in the drawing." : "Every tube's peak stress over all tests, least margin first. Pick a row to find the tube in the drawing."}>
      <Bento><FrameTubes /></Bento>
    </Section>
  </main>;
}

function FrameView() {
  const st = useFrameState();
  const { placed, current, summary, results } = st;
  const shown = useFrame((s) => s.shown), pick = useFrame((s) => s.pick), cam = useFrame((s) => s.cam), zoom = useFrame((s) => s.zoom);
  const { setShown, setPick, setCam, setZoom } = useFrame.getState();
  const C = usePalette();
  const drawn = useRef({ segs: [], dots: [] });
  const driverSettings = useDriver((s) => s.settings);
  const driver = useMemo(() => (driverSettings.show ? seatedDriver(driverSettings) : null), [driverSettings]);
  const [hover, setHover] = useState(null);   // { kind, k, x, y }
  const margins = useMemo(() => {
    if (!current || placed.error) return null;
    if (shown === 'all') return summary ? marginsAlong(placed, summary.members) : null;
    const r = results[shown];
    return r && !r.error ? marginsAlong(placed, r.members) : null;
  }, [current, placed, shown, summary, results]);
  const pickIndex = placed.error ? -1 : placed.members.findIndex((m) => m.id === pick);
  const hoverOn = hover && !placed.error && (hover.kind === 'member' ? hover.k < placed.members.length : hover.kind === 'node' ? hover.k < placed.nodes.length : hover.k < (placed.brackets?.length ?? 0)) ? hover : null;
  const ref = useRef(null);
  const { view, size } = useSolidViewport(ref);
  useLayoutEffect(() => {
    if (!size.width) return;
    if (placed.error) view?.hide();
    drawn.current = renderFrame(ref.current, cam, placed, margins, C, { solid: view, zoom, pick: pickIndex, hover: hoverOn, driver });
  }, [size, view, placed, margins, cam, zoom, C, pickIndex, hoverOn, driver]);
  const local = (e) => { const r = ref.current.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const at = (e) => pickMember(drawn.current.segs, ...local(e));
  const over = (e) => {
    if (!e) { setHover(null); return; }
    const [x, y] = local(e), d = pickDot(drawn.current.dots, x, y), k = d ? null : pickMember(drawn.current.segs, x, y);
    let u = 0;
    if (k !== null) { const s = drawn.current.segs.find((g) => g.k === k), dx = s.b[0] - s.a[0], dy = s.b[1] - s.a[1]; u = Math.max(0, Math.min(1, ((x - s.a[0]) * dx + (y - s.a[1]) * dy) / (dx * dx + dy * dy || 1))); }
    const next = d ? { kind: d.kind, k: d.k, x, y } : k !== null ? { kind: 'member', k, x, y, u } : null;
    setHover((h) => (h && next && h.kind === next.kind && h.k === next.k && Math.abs(h.x - x) < 2 && Math.abs(h.y - y) < 2) || (!h && !next) ? h : next);
  };
  useOrbit(ref, cam, setCam, { view: zoom, onZoom: setZoom, onHover: over, onTap: (e) => { const k = at(e); setPick(k === null ? null : placed.members[k].id); } });
  const zoomBy = (f) => { const cv = ref.current; setZoom(zoomAbout(zoom, f, cv.clientWidth / 2, cv.clientHeight / 2, cv.clientWidth, cv.clientHeight)); };
  const tests = Object.keys(results).length ? Object.keys(results) : SCENARIOS.map((s) => s.value);
  const options = [['all', 'All tests'], ...tests.map((t) => [t, testLabel(t)])];
  const legend = <Legend small items={[
    { kind: 'line', color: 'var(--crit)', label: 'Yields' },
    { kind: 'line', color: 'var(--warn)', label: `Under ${FRAME_WARN}×` },
    { kind: 'line', color: 'var(--good)', label: 'Margin' },
  ]} />;
  const note = statusText(st);
  return <Tile span={8} className="frame-view tile--open" data-focus="frame-view" as="figure" title="Frame"
    actions={!DEMO && <div className="frame-view__controls glass">
      {legend}
      <Select label="Test shown" size="sm" value={shown} onChange={setShown} options={options} />
    </div>}
    hint="Drag to orbit, scroll or pinch to zoom, shift-drag to pan. Point at a tube or node for its name; tap a tube to pick it. Axes as in ISO 8855: X forward, Y left, Z up.">
    <div className="viewport viewport--fill">
      <canvas ref={ref} tabIndex={0} className="drawing drawing--orbit" role="img"
        aria-label={DEMO ? "The frame in 3D" : "The frame in 3D, tubes colored by margin to yield"}
        aria-description={`${ORBIT_KEYS} ${driver ? `The ${driver.size.label.toLowerCase()} seated in the cage, in a helmet.` : ''}`} />
      {hoverOn && <div className="frame-view__hover glass" style={{ left: hoverOn.x, top: hoverOn.y }}>{hoverText(placed, hoverOn, margins)}</div>}
      <div className="viewport__tools glass" role="group" aria-label="Zoom">
        <IconButton size="sm" icon="plus" label="Zoom in" disabled={zoom.z >= ZOOM_MAX} onClick={() => zoomBy(1.25)} />
        <IconButton size="sm" icon="minus" label="Zoom out" disabled={zoom.z <= ZOOM_MIN} onClick={() => zoomBy(0.8)} />
        <IconButton size="sm" icon="fit" label="Reset zoom" disabled={zoom.z === 1 && !zoom.px && !zoom.py} onClick={() => setZoom(ZOOM_RESET)} />
      </div>
    </div>
    {note && <p className="frame-view__note">{note}</p>}
  </Tile>;
}

function FrameSummaryTile() {
  const st = useFrameState();
  const { placed, analysis, current, summary } = st;
  const note = statusText(st);
  const worst = summary?.worst ?? null;
  const w = worst !== null ? summary.members[worst] : null;
  const [margin, state] = checkFrame(w ? w.margin : null);
  const rules = useRules(placed);
  const failing = rules ? rules.filter((r) => r.state !== 'good').length : 0;
  const items = placed.error ? [] : [
    ['Baja SAE rules', rules ? <>{failing ? `${failing} of ${rules.length} not met` : `All ${rules.length} checks met`} <Status size="sm" state={rules.some((r) => r.state === 'crit') ? 'crit' : failing ? 'warn' : 'good'} /></> : '–'],
    ['Tubes', `${placed.members.length} (${placed.members.filter((m) => m.type === 'primary').length} primary)`],
    ['Nodes', `${placed.nodes.length} (${placed.nodes.filter((n) => n.pickup).length} suspension pickups)`],
    ['Tube weight', `${fmt(placed.weight, 1)} lb`],
    ...serverOnly(
      ['Torsional stiffness', current && analysis?.twist ? `${fmt(analysis.twist.stiffness, 0)} lb·ft/°` : '–'],
      ['Least margin to yield', w ? <>{fmt(margin, 2)}× <Status size="sm" state={state} /></> : '–'],
      ['Where', w ? `${placed.members[worst].group || 'Tube'} ${placed.members[worst].id}, ${testLabel(w.test)}` : '–'],
      ['Off the frame', summary ? (summary.free.length ? summary.free.map(freeLabel).join(', ') : 'None') : '–'],
      ['Solver', analysis?.solver ? `${analysis.solver.name} ${analysis.solver.version}` : '–'],
    ),
  ];
  const open = () => { useSettingsDrawer.getState().setSection('frame'); useSettingsDrawer.getState().setOpen(true); };
  return <Tile span={4} title="Frame summary" className="frame-summary"
    hint={DEMO ? "Tube weight is the tubes alone (no welds, tabs or brackets)." : "Tube weight is the tubes alone (no welds, tabs or brackets). Torsional stiffness: the rear pivots and shock tops held, the front ones pushed up on one side and down on the other. The margin is yield over the peak von Mises stress in the tube's wall, in any test. Off the frame: loaded suspension points with no frame node, free in space, so their loads aren't applied to the frame."}
    actions={<IconButton size="sm" icon="settings" label="Edit the frame" onClick={open} />}>
    {placed.error ? <Message>{placed.error}</Message> : <KeyValues items={items} />}
    {!placed.error && (DEMO
      ? <Message>Stress results need the frame solver, which comes with <a href={README}>running the app yourself</a>.</Message>
      : note && <Message>{note}</Message>)}
  </Tile>;
}

function FrameTests() {
  const st = useFrameState();
  const { placed, summary } = st;
  const setPick = useFrame((s) => s.setPick), setShown = useFrame((s) => s.setShown);
  const note = statusText(st);
  return <Tile span={12} id="frame-tests" title="Most stressed tube in each test" unit="ksi" hint="Each simulation test's most stressed tube, over every recorded moment of the test. The loads are the link loads at the frame pickups of all four corners; inertia relief balances them with the sprung mass's acceleration, so no support carries load. Pick a row to show that test in the drawing." flush>
    <Table className="frame-table">
      <thead><tr><th scope="col">Test</th><th scope="col">Tube</th><th scope="col">Group</th><th scope="col" className="num">Peak stress</th><th scope="col" className="num">At</th><th scope="col" className="num">Margin</th></tr></thead>
      <tbody>
        {summary ? summary.tests.map((r) => {
          if (r.error) return <tr key={r.test}><th scope="row">{testLabel(r.test)}</th><td colSpan={5}>{r.error}</td></tr>;
          const m = placed.members[r.member], [, state] = checkFrame(r.margin);
          return <tr key={r.test} className="frame-table__row" onClick={() => { setPick(m.id); setShown(r.test); }}>
            <th scope="row">{testLabel(r.test)}</th><td>{m.id}</td><td>{m.group}</td>
            <td className="num">{ksi(r.vonMises)}</td><td className="num">{fmt(r.t, 2)} s</td>
            <td className="num">{fmt(r.margin, 2)}× <Status size="sm" state={state} /></td>
          </tr>;
        }) : <tr><td colSpan={6}>{note || 'No results yet.'}</td></tr>}
      </tbody>
    </Table>
  </Tile>;
}

function FrameTubes() {
  const st = useFrameState();
  const { placed, summary, frame } = st;
  const pick = useFrame((s) => s.pick), setPick = useFrame((s) => s.setPick);
  const rows = useMemo(() => {
    if (placed.error) return [];
    const list = placed.members.map((m, k) => ({ m, r: summary?.members[k] }));
    return summary ? list.sort((a, b) => a.r.margin - b.r.margin) : list;
  }, [placed, summary]);
  return <Tile span={12} title="Every tube" className="frame-tubes" flush>
    <Table className="frame-table frame-table--tubes">
      <thead><tr><th scope="col">Tube</th><th scope="col">Group</th><th scope="col">Size</th><th scope="col" className="num">Length</th><th scope="col" className="num">Weight</th>{!DEMO && <><th scope="col" className="num">Peak stress</th><th scope="col">Test</th><th scope="col" className="num">Margin</th></>}</tr></thead>
      <tbody>
        {rows.map(({ m, r }) => {
          const t = frame.types[m.type], has = r && r.test;
          return <tr key={m.id} className={pick === m.id ? 'frame-table__row is-picked' : 'frame-table__row'} onClick={() => setPick(pick === m.id ? null : m.id)}>
            <th scope="row">{m.id}</th><td>{m.group}</td><td>{t.label}, {fmt(t.od, 3)} × {fmt(t.wall, 3)} in</td>
            <td className="num">{fmt(m.length, 1)} in</td><td className="num">{fmt(m.weight, 2)} lb</td>
            {!DEMO && <>
              <td className="num">{has ? `${ksi(r.vonMises)} ksi` : '–'}</td><td>{has ? testLabel(r.test) : '–'}</td>
              <td className="num">{has ? <>{fmt(r.margin, 2)}× <Status size="sm" state={checkFrame(r.margin)[1]} /></> : '–'}</td>
            </>}
          </tr>;
        })}
      </tbody>
    </Table>
  </Tile>;
}

function FrameRules() {
  const frame = useFrame((s) => s.frame), geo = useStore((s) => s.geo), veh = useStore((s) => s.veh);
  const placed = useMemo(() => placeFrame(frame, geo, veh.wb), [frame, geo, veh.wb]);
  const rules = useRules(placed);
  return <Tile span={12} id="frame-rules" className="frame-rules-tile" title="Roll cage rules" unit={`${RULEBOOK.title}, ${RULEBOOK.revision}`} hint={`The roll cage rules of the ${RULEBOOK.title} (${RULEBOOK.revision}), Article B.3, checked on this frame with the seat as set (Settings, Vehicle: driver illustration). The driver clearances (B.3.3) are checked for both ends of the rules' range of drivers, the 95th percentile man and the 5th percentile woman, helmet on, in that seat: the clearance to a straight edge laid on the cage is to the cage's convex hull, of the rules' members only. A rule that can't be checked because a named point or member isn't marked in the frame is a warning. Not checked: gussets at point C, welds and joints, material paperwork.`} flush>
    <Table className="frame-table frame-rules">
      <thead><tr><th scope="col">Rule</th><th scope="col">Check</th><th scope="col" className="num">This frame</th><th scope="col" className="num">Required</th><th scope="col"><span className="visually-hidden">Status</span></th></tr></thead>
      <tbody>
        {rules ? rules.map((r) => <tr key={r.id}><td>{r.rule}</td><th scope="row">{r.label}</th><td className="num">{r.value}</td><td className="num">{r.limit}</td><td><Status size="sm" state={r.state} /></td></tr>)
          : <tr><td colSpan={5}>{placed.error}</td></tr>}
      </tbody>
    </Table>
  </Tile>;
}

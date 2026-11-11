// The Frame page: the chassis frame in 3D colored by each tube's margin to yield, what it weighs and how stiff it is
// in twist, every test's most stressed tube, and every tube. The frame's tubes and nodes are edited in the Settings
// drawer's Frame tab; the analysis is the frame solver's (state/frame).
import { useMemo, useRef } from 'react';
import { Bento, PageHeader, Section, Tile } from '../../components/layout/Bento.jsx';
import { IconButton } from '../../components/ui/Button.jsx';
import { KeyValues, Legend, Message, Status } from '../../components/ui/display.jsx';
import { Select } from '../../components/ui/fields.jsx';
import { Table } from '../../components/ui/Table.jsx';
import { ZOOM_MAX, ZOOM_MIN, ZOOM_RESET, useCanvas, useOrbit, zoomAbout } from '../../hooks/useCanvas.js';
import { usePalette } from '../../hooks/useTheme.js';
import { checkFrame, FRAME_WARN } from '../../lib/checks.js';
import { pickMember, renderFrame } from '../../lib/draw/frame3d.js';
import { fmt } from '../../lib/format.js';
import { frameSummary, placeFrame } from '../../lib/frame.js';
import { RULEBOOK, frameRules } from '../../lib/frameRules.js';
import { seatReference } from '../../lib/driver.js';
import { useDriver } from '../../state/driver.js';
import { SCENARIOS } from '../../lib/scenarios.js';
import { resultsCurrent, useFrame } from '../../state/frame.js';
import { useSettingsDrawer } from '../../state/settingsDrawer.js';
import { useStore } from '../../state/store.js';

export const FRAME_SECTIONS = [['frame-view', 'Stress'], ['frame-rules', 'Rules'], ['frame-tests', 'Tests'], ['frame-tubes', 'Tubes']];
export function FrameNav() {
  return <nav className="subnav subnav__links" aria-label="Frame sections">
    {FRAME_SECTIONS.map(([id, label]) => <a key={id} href={`#${id}`}>{label}</a>)}
  </nav>;
}

const testLabel = (test) => SCENARIOS.find((s) => s.value === test)?.label || test;
const ksi = (psi) => fmt(psi / 1000, 1);

// The frame on the car on screen, its analysis and results (current or not), and every test together.
function useFrameState() {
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
  return useMemo(() => (placed.error ? null : frameRules(placed, seatReference(driver))), [placed, driver]);
}

// What the page says when there are no results to show (yet).
function statusText({ status, message, current, placed }) {
  if (placed.error) return placed.error;
  if (status === 'offline' || status === 'error') return message;
  if (!current) return 'Solving the frame…';
  return '';
}

export function FramePage() {
  return <main className="page frame-page" id="frame-content" aria-label="Frame">
    <PageHeader title="Frame" hint="The chassis frame as a 3D frame of round steel tubes, solved by OpenSees (the frame solver container). The suspension's pickups are frame nodes, loaded by the link loads of every simulation test at all four corners and held by the body's own inertia. Edit the tubes and nodes in Settings." />
    <Section id="frame-view" title="Stress" hint="Each tube colored by its least margin to yield over the test shown: yield stress over its peak von Mises stress. Primary tubes are drawn heavier. Dots are suspension pickups.">
      <Bento>
        <FrameView />
        <FrameSummaryTile />
      </Bento>
    </Section>
    <Section id="frame-rules" title="Rules" hint={`The roll cage rules of the ${RULEBOOK.title} (${RULEBOOK.revision}), Article B.3, checked on this frame with the seat and driver as drawn (Settings, Vehicle: driver illustration). A rule that can't be checked because a named point or member isn't marked in the frame is a warning. Not checked: driver clearances, gussets at point C, welds and joints, material paperwork.`}>
      <Bento><FrameRules /></Bento>
    </Section>
    <Section id="frame-tests" title="Tests" hint="Each simulation test's most stressed tube, over every recorded moment of the test. The loads are the link loads at the frame pickups of all four corners; inertia relief balances them with the sprung mass's acceleration, so no support carries load.">
      <Bento><FrameTests /></Bento>
    </Section>
    <Section id="frame-tubes" title="Tubes" hint="Every tube's peak stress over all tests, least margin first. Pick a row to find the tube in the drawing.">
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
  const segs = useRef([]);
  const margins = useMemo(() => {
    if (!current || placed.error) return null;
    if (shown === 'all') return summary?.members.map((m) => (m.test ? m.margin : null)) ?? null;
    const r = results[shown];
    return r && !r.error ? r.members.map((m) => m.margin) : null;
  }, [current, placed, shown, summary, results]);
  const pickIndex = placed.error ? -1 : placed.members.findIndex((m) => m.id === pick);
  const ref = useCanvas((cv) => { segs.current = placed.error ? [] : renderFrame(cv, cam, placed, margins, C, { zoom, pick: pickIndex }); }, [placed, margins, cam, zoom, C, pickIndex]);
  const at = (e) => { const r = ref.current.getBoundingClientRect(); return pickMember(segs.current, e.clientX - r.left, e.clientY - r.top); };
  useOrbit(ref, cam, setCam, { view: zoom, onZoom: setZoom, onTap: (e) => { const k = at(e); setPick(k === null ? null : placed.members[k].id); } });
  const zoomBy = (f) => { const cv = ref.current; setZoom(zoomAbout(zoom, f, cv.clientWidth / 2, cv.clientHeight / 2, cv.clientWidth, cv.clientHeight)); };
  const tests = Object.keys(results).length ? Object.keys(results) : SCENARIOS.map((s) => s.value);
  const options = [['all', 'All tests'], ...tests.map((t) => [t, testLabel(t)])];
  const legend = <Legend small items={[
    { kind: 'line', color: 'var(--crit)', label: 'Yields' },
    { kind: 'line', color: 'var(--warn)', label: `Under ${FRAME_WARN}×` },
    { kind: 'line', color: 'var(--good)', label: 'Margin' },
  ]} />;
  const note = statusText(st);
  return <Tile span={8} className="frame-view" data-focus="frame-view" as="figure" title="Frame"
    actions={<>{legend}<Select label="Test shown" size="sm" value={shown} onChange={setShown} options={options} /></>}
    hint="Drag to orbit, scroll or pinch to zoom, shift-drag to pan. Tap a tube to pick it. Axes as in ISO 8855: X forward, Y left, Z up.">
    <div className="viewport viewport--fill">
      <canvas ref={ref} className="drawing drawing--orbit" role="img" aria-label="The frame in 3D, tubes colored by margin to yield" />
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
    ['Torsional stiffness', current && analysis?.twist ? `${fmt(analysis.twist.stiffness, 0)} lb·ft/°` : '–'],
    ['Least margin to yield', w ? <>{fmt(margin, 2)}× <Status size="sm" state={state} /></> : '–'],
    ['Where', w ? `${placed.members[worst].group || 'Tube'} ${placed.members[worst].id}, ${testLabel(w.test)}` : '–'],
    ['Solver', analysis?.solver ? `${analysis.solver.name} ${analysis.solver.version}` : '–'],
  ];
  const open = () => { useSettingsDrawer.getState().setSection('frame'); useSettingsDrawer.getState().setOpen(true); };
  return <Tile span={4} title="Frame summary" className="frame-summary"
    hint="Tube weight is the tubes alone (no welds, tabs or brackets). Torsional stiffness: the rear pivots and shock tops held, the front ones pushed up on one side and down on the other. The margin is yield over the peak von Mises stress in the tube's wall, in any test."
    actions={<IconButton size="sm" icon="settings" label="Edit the frame" onClick={open} />}>
    {placed.error ? <Message>{placed.error}</Message> : <KeyValues items={items} />}
    {!placed.error && note && <Message>{note}</Message>}
  </Tile>;
}

function FrameTests() {
  const st = useFrameState();
  const { placed, summary } = st;
  const setPick = useFrame((s) => s.setPick), setShown = useFrame((s) => s.setShown);
  const note = statusText(st);
  return <Tile span={12} title="Most stressed tube in each test" unit="ksi" flush>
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
      <thead><tr><th scope="col">Tube</th><th scope="col">Group</th><th scope="col">Size</th><th scope="col" className="num">Length</th><th scope="col" className="num">Weight</th><th scope="col" className="num">Peak stress</th><th scope="col">Test</th><th scope="col" className="num">Margin</th></tr></thead>
      <tbody>
        {rows.map(({ m, r }) => {
          const t = frame.types[m.type], has = r && r.test;
          return <tr key={m.id} className={pick === m.id ? 'frame-table__row is-picked' : 'frame-table__row'} onClick={() => setPick(pick === m.id ? null : m.id)}>
            <th scope="row">{m.id}</th><td>{m.group}</td><td>{t.label}, {fmt(t.od, 3)} × {fmt(t.wall, 3)} in</td>
            <td className="num">{fmt(m.length, 1)} in</td><td className="num">{fmt(m.weight, 2)} lb</td>
            <td className="num">{has ? `${ksi(r.vonMises)} ksi` : '–'}</td><td>{has ? testLabel(r.test) : '–'}</td>
            <td className="num">{has ? <>{fmt(r.margin, 2)}× <Status size="sm" state={checkFrame(r.margin)[1]} /></> : '–'}</td>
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
  return <Tile span={12} title="Roll cage rules" unit={`${RULEBOOK.title}, ${RULEBOOK.revision}`} flush>
    <Table className="frame-table frame-rules">
      <thead><tr><th scope="col">Rule</th><th scope="col">Check</th><th scope="col" className="num">This frame</th><th scope="col" className="num">Required</th><th scope="col"><span className="visually-hidden">Status</span></th></tr></thead>
      <tbody>
        {rules ? rules.map((r) => <tr key={r.id}><td>{r.rule}</td><th scope="row">{r.label}</th><td className="num">{r.value}</td><td className="num">{r.limit}</td><td><Status size="sm" state={r.state} /></td></tr>)
          : <tr><td colSpan={5}>{placed.error}</td></tr>}
      </tbody>
    </Table>
  </Tile>;
}

// Case stress: the gearbox case's saved stress study (lib/caseStress), as a drawing colored by stress beside each load
// case's numbers. Nothing here is solved in the app and nothing follows the design on screen: the section says so.
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Bento, Section, Tile } from '../../components/layout/Bento.jsx';
import { Disclosure, Message, Status } from '../../components/ui/display.jsx';
import { Field, RangeField, SelectField } from '../../components/ui/fields.jsx';
import { Segmented } from '../../components/ui/Segmented.jsx';
import { Table } from '../../components/ui/Table.jsx';
import { Viewer, ViewerCorner, ViewerNote } from '../../components/viewer/Viewer.jsx';
import { useOrbit } from '../../hooks/useCanvas.js';
import { ORBIT_KEYS, useSolidViewport } from '../../hooks/useSolidViewport.js';
import { usePalette } from '../../hooks/useTheme.js';
import { ALONG, UP, eyeOf, outerEnd, projectCase } from '../../lib/caseStress/view.js';
import { RAMP_CSS, stressScale } from '../../lib/caseStress/ramp.js';
import { sameGears, studyGears } from '../../lib/caseStress/study.js';
import { ZOOM_RESET } from '../../lib/draw/canvas.js';
import { CAMERAS } from '../../lib/drive3d/layout.js';
import { cx, fixed as f, fmt } from '../../lib/format.js';
import { useCaseStudy, useNear } from './caseStudy.js';
import { useDrive } from './DriveWorkspace.jsx';

const VIEWS = [{ options: [{ value: 'iso', label: 'Iso' }, { value: 'side', label: 'Side' }, { value: 'top', label: 'Top' }] }];
const SCALES = [{ value: 'all', label: 'All cases' }, { value: 'case', label: 'This case' }];
const MOVES = [{ value: 0, label: 'Actual' }, { value: 20, label: '20×' }, { value: 100, label: '100×' }];
const CUTS = [{ value: 'off', label: 'Off' }, { value: 'along', label: 'Along' }, { value: 'across', label: 'Across' }];
const AXIS = { along: UP, across: ALONG };
const ROOM = { left: 20, right: 56, top: 84, bottom: 24 };   // px clear of the key and the rail
const HINT = 'How hard the gearbox\'s case works, solved ahead of time by finite elements and saved with the app. It is the case drawn for the built-in gears, and it does not follow a change to them. The gears\' own strength is in the Design summary.';
const HELP = 'Drag to orbit, scroll or pinch to zoom, Shift-drag to pan, double-click to reset. Point at the case for the stress there. A section cut takes away the side facing you, along or across the shafts. Saved results: solved ahead of time with CalculiX for the built-in gears, the two halves as one piece.';
const mpa = (x) => fmt(x, x < 10 ? 1 : 0);
const stageText = (g) => `${g.p}:${g.g} at module ${+f(g.module, 2)}, ${+f(g.face, 1)} mm wide`;

const hardest = ({ cases }) => cases.reduce((most, c, i) => (c.peak.stress > cases[most].peak.stress ? i : most), 0);

export function CaseStress() {
  const root = useRef(null), near = useNear(root);
  const loaded = useCaseStudy(near), { study, error } = loaded;
  // it opens on the hardest case
  const [picked, setCase] = useState(null), k = picked ?? (study ? hardest(study) : 0);
  const [drawn, setDrawn] = useState(true);
  return <Section id="drive-case" title="Case stress" hint={HINT}>
    <div ref={root} className="case-stress" data-focus="drive-case-stress">
      {error ? <Tile><Message>{error}</Message></Tile> : <Bento className="viewer-grid">
        {drawn && <StressView {...loaded} k={k} setCase={setCase} near={near} onNever={setDrawn} />}
        <CaseNumbers study={study} k={k} setCase={setCase} drawn={drawn} />
      </Bento>}
    </div>
  </Section>;
}

function StressView({ study, surface, cutFaces, picker, k, setCase, near, onNever }) {
  const ref = useRef(null);
  const { view, size, never, lost } = useSolidViewport(ref, near);
  const C = usePalette();
  const [cam, setCam] = useState(CAMERAS.iso), [zoom, setZoom] = useState(ZOOM_RESET), [pointer, setPointer] = useState(null);
  const [scale, setScale] = useState('all'), [amplify, setAmplify] = useState(0), [apart, setApart] = useState(0);
  const [cutting, setCutting] = useState('off'), [places, setPlaces] = useState({});
  useLayoutEffect(() => { if (never) onNever(false); }, [never, onNever]);

  const place = (e) => { if (!e) { setPointer(null); return; } const r = ref.current.getBoundingClientRect(); setPointer({ x: e.clientX - r.left, y: e.clientY - r.top }); };
  useOrbit(ref, cam, setCam, { view: zoom, onZoom: setZoom, minPitch: -89, onHover: place, onTap: place });

  const load = study?.cases[k];
  const key = useMemo(() => study && (scale === 'all' ? stressScale(study.cases.map((c) => c.peak.stress), study.cases[k].stressMax) : stressScale([study.cases[k].peak.stress], study.cases[k].stressMax)), [study, scale, k]);
  // a cut's own axis and its slider, mm: up and down from the shafts' plane, or in from the front, from a third of the way
  const axis = AXIS[cutting];
  const reach = useMemo(() => {
    if (!surface || axis === undefined) return null;
    const { min, max, shafts } = surface, deep = Math.floor(max[axis] - min[axis]) - 1;
    if (axis === ALONG) return { from: max[axis], way: -1, low: 1, high: deep, start: Math.round(deep / 3) };
    const from = shafts[0].at[axis];
    return { from, way: 1, low: Math.ceil(min[axis] - from) + 1, high: Math.floor(max[axis] - from) - 1, start: 0 };
  }, [surface, axis]);
  const at = reach && (places[cutting] ?? reach.start);
  const side = axis !== undefined && eyeOf(cam)[axis] < 0 ? -1 : 1;   // what is taken away is on the eye's side
  const cut = useMemo(() => reach && { axis, at: reach.from + reach.way * at, side }, [reach, axis, at, side]);
  const faces = useMemo(() => (cut ? cutFaces(surface, cut) : null), [cutFaces, surface, cut]);
  const shown = useMemo(() => key && { k, top: key.top, amplify, apart, cut, faces }, [k, key, amplify, apart, cut, faces]);
  const projection = useMemo(() => (surface && size.width && size.height ? projectCase(surface, { cam, zoom, width: size.width, height: size.height, apart, room: ROOM }) : null), [surface, cam, zoom, size, apart]);
  const look = useMemo(() => (view && projection ? picker(surface, projection, shown) : null), [picker, view, surface, projection, shown]);
  const peak = useMemo(() => look?.sees(surface.peaks[k]), [look, surface, k]);
  const under = useMemo(() => (look && pointer ? look.at(pointer.x, pointer.y) : null), [look, pointer]);
  useLayoutEffect(() => { if (view && projection) view.draw({ ...projection, C, surface, shown }); }, [view, projection, C, surface, shown]);

  const solid = !!(view && surface);
  return <Viewer label="Case stress" className="case-stress__view" views={VIEWS} view={VIEWS[0].options.find((v) => CAMERAS[v.value] === cam)?.value}
    onView={(v) => { setCam(CAMERAS[v]); setZoom(ZOOM_RESET); }} zoom={zoom} onZoom={setZoom} disabled={!solid} help={HELP}
    settings={study && <>
      <SelectField row label="Load case" size="sm" value={String(k)} onChange={(v) => setCase(+v)} options={study.cases.map((c, i) => [String(i), c.label])} />
      <Field row label="Color scale"><Segmented label="Color scale" options={SCALES} value={scale} onChange={setScale} /></Field>
      <Field row label="Movement"><Segmented label="Movement, exaggerated" options={MOVES} value={amplify} onChange={setAmplify} /></Field>
      <RangeField label="Halves apart" min={0} max={1} step={0.02} value={apart} onChange={setApart} output={`${Math.round(apart * 100)}%`} />
      <Field row label="Section cut"><Segmented label="Section cut, against the shafts" options={CUTS} value={cutting} onChange={setCutting} /></Field>
      {reach && <RangeField label="Cut at" min={reach.low} max={reach.high} step={1} value={at} onChange={(v) => setPlaces({ ...places, [cutting]: v })} output={`${fmt(at, 0)} mm`} />}
    </>}>
    <div className="viewer__drawing">
      <svg ref={ref} className="drawing drawing--orbit case-stress__marks" role="img" tabIndex={solid ? 0 : undefined}
        aria-label={load ? `The gearbox case in ${load.label.toLowerCase()}, colored by stress. Peak ${mpa(load.peak.stress)} MPa on the ${partLabel(study, load)}.` : 'The gearbox case, colored by stress'} aria-description={ORBIT_KEYS}>
        {solid && projection && <Marks surface={surface} projection={projection} shown={shown} peak={peak} load={load} width={size.width} />}
      </svg>
      {under && <div className={cx('viewer__hover glass glass--strong', pointer.x > size.width / 2 && 'viewer__hover--left')} style={{ left: pointer.x, top: pointer.y }}>
        {under.stress === undefined ? 'Cut face' : `${mpa(under.stress)} MPa, ${study.parts[under.part].label}`}</div>}
    </div>
    {solid && <ViewerCorner><StressKey load={load} scale={key} amplify={amplify} /></ViewerCorner>}
    <ViewerNote role="status">{!study ? 'Loading the saved results…' : lost ? 'The drawing has stopped: WebGL failed. The numbers beside it still hold.' : !solid ? 'Loading the drawing…' : ''}</ViewerNote>
  </Viewer>;
}

const partLabel = (study, { peak }) => study.parts.find((p) => p.id === peak.part).label;

function StressKey({ load, scale: { top, ticks, over }, amplify }) {
  return <div className="stress-key">
    <span className="stress-key__case">{load.label}</span>
    <span className="stress-key__ramp" style={{ background: RAMP_CSS }} />
    <span className="stress-key__ticks">{ticks.map((t) => <span key={t} style={{ left: `${t / top * 100}%` }}>{t}{over && t === top ? '+' : ''}</span>)}</span>
    <span>Von Mises stress, MPa</span>
    {amplify > 0 && <span>Movement exaggerated {amplify} times</span>}
  </div>;
}

const SHAFTS = { input: 'Input shaft', middle: 'Middle shaft', intermediate: 'Middle shaft', output: 'Output shaft' };
// The shafts' places, named off the front of the case, and the peak: ringed where it is, dashed where something hides it.
function Marks({ surface, projection, shown, peak, load, width }) {
  const { way, at: front } = outerEnd(surface, shown, eyeOf(projection.cam));
  const words = `${mpa(load.peak.stress)} MPa peak${peak.gone ? ', cut away' : peak.hidden ? ', behind' : ''}${load.peak.settled ? '' : ', not settled'}`;
  // beside the ring where there is room (clear of the rail on the right), else over it, inside the box
  const wide = 6.8 * words.length, right = peak.x + 31 + wide < width - 56, left = !right && peak.x - 31 - wide > 8, dx = left ? -1 : 1;
  const inside = (x, half) => Math.max(half + 6, Math.min(width - half - 6, x));
  return <>
    {surface.shafts.map(({ id, at: [x, , z] }) => {
      const [a, b] = projection.Pw([x, front + 2 * way, z]), [c, d] = projection.Pw([x, front + 26 * way, z]);
      if (c < 0 || c > width) return null;   // zoomed past
      return <g key={id} className="case-stress__shaft"><line x1={a} y1={b} x2={c} y2={d} /><circle cx={c} cy={d} r="2.5" /><text x={inside(c, 40)} y={d + 16} textAnchor="middle">{SHAFTS[id] ?? id}</text></g>;
    })}
    <g className={cx('case-stress__peak', peak.hidden && 'is-hidden')}>
      <circle className="case-stress__halo" cx={peak.x} cy={peak.y} r="7" />
      <circle cx={peak.x} cy={peak.y} r="7" />
      {right || left ? <>
        <path d={`M${peak.x + 5 * dx} ${peak.y - 5}l${14 * dx} -14h${8 * dx}`} />
        <text x={peak.x + 31 * dx} y={peak.y - 19} dy=".34em" textAnchor={left ? 'end' : 'start'}>{words}</text>
      </> : <text x={inside(peak.x - 26, wide / 2)} y={peak.y - 18} textAnchor="middle">{words}</text>}
    </g>
  </>;
}

function CaseNumbers({ study, k, setCase, drawn }) {
  const { result } = useDrive();
  if (!study) return <Tile title="Load cases" className="case-stress__numbers"><Message>Loading the saved results…</Message></Tile>;
  const load = study.cases[k], { peak, raw } = load, gears = result.box.gears, same = sameGears(study, gears);
  const rough = study.cases.some((c) => !c.peak.settled);
  return <Tile title="Load cases" className={cx('case-stress__numbers', !drawn && 'is-alone')} flush
    hint={`Peak: the highest von Mises stress that holds as the mesh is made finer. Factor: the yield stress of ${study.material.name}, ${study.material.yield} MPa, over that peak. Moves: the farthest any point goes. Solved with ${study.solver}.`}>
    {!same && <div className="case-stress__other" role="status"><Status state="warn" label="Different gears" /><p>These numbers are not for this car's gears. The case was solved for {studyGears(study).map(stageText).join(', and ')}. The car has {gears.map(stageText).join(', and ')}.</p></div>}
    <Table className="frame-table" wrap={false}>
      <thead><tr><th scope="col">Load case</th><th scope="col" className="num">Peak, MPa</th><th scope="col" className="num">Factor</th><th scope="col" className="num">Moves, mm</th></tr></thead>
      <tbody>
        {study.cases.map((c, i) => <tr key={c.id} className={cx('frame-table__row', i === k && 'is-picked')} onClick={() => setCase(i)}>
          <th scope="row"><button type="button" className="case-stress__pick" aria-pressed={i === k}>{c.label}</button></th>
          <td className="num">{mpa(c.peak.stress)}{!c.peak.settled && <Status size="sm" state="warn" label="Not settled: this peak was still changing as the mesh was made finer" />}</td>
          <td className="num">{fmt(c.factor, 1)}×</td>
          <td className="num">{fmt(c.movement, 2)}</td>
        </tr>)}
      </tbody>
    </Table>
    <div className="case-stress__words">
      {rough && <p><Status size="sm" state="warn" label="Not settled" /> Not settled: this peak was still changing as the mesh was made finer.</p>}
      <p><strong>{load.label}.</strong> {load.what} The peak is on the {partLabel(study, load)}.</p>
      {raw && raw.stress > peak.stress * 1.02 && <p>One spot reads {mpa(raw.stress)} MPa and is not used. {raw.why}</p>}
      <p>Saved results for the case drawn for the built-in gears, solved ahead of time with CalculiX, its two halves as one piece. They don't change with the gears, and a case you mean to make needs its own checks.</p>
      {!drawn && <p>The drawing needs WebGL, which this browser doesn't have or has turned off.</p>}
      {study.assumes.length > 0 && <Disclosure summary="What the study assumes"><ul>{study.assumes.map((a) => <li key={a}>{a}</li>)}</ul></Disclosure>}
    </div>
  </Tile>;
}

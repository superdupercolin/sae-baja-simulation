import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Field, Switch } from '../../components/ui/fields.jsx';
import { Segmented } from '../../components/ui/Segmented.jsx';
import { Viewer, ViewerCorner } from '../../components/viewer/Viewer.jsx';
import { useOrbit } from '../../hooks/useCanvas.js';
import { ZOOM_RESET } from '../../lib/draw/canvas.js';
import { ORBIT_KEYS, useSolidViewport } from '../../hooks/useSolidViewport.js';
import { useSaved } from '../../hooks/useSaved.js';
import { usePalette } from '../../hooks/useTheme.js';
import { CAMERAS, cvtLabel, drivable, driveLayout, driveProjection } from '../../lib/drive3d/layout.js';
import { GearDiagram, diagramName } from './GearDiagram.jsx';

const VIEWS = [{ options: [{ value: 'iso', label: 'Iso' }, { value: 'side', label: 'Side' }, { value: 'top', label: 'Top' }] }];
const CASES = [{ value: 'hidden', label: 'Hidden' }, { value: 'glass', label: 'See-through' }, { value: 'solid', label: 'Solid' }];
const RAIL = 48;   // px at each side for the viewer's rail
const HELP = 'Drag to orbit, scroll or pinch to zoom, Shift-drag to pan, double-click to reset. Gears are to scale: labels give teeth, pitch diameter and shaft spacing in mm. Stage 1 is blue and stage 2 is green. The case, engine, pulleys, connections and wheel are schematic.';

function Labels({ projection, layout, labels }) {
  const { Pw } = projection;
  const { tire, engine, belt } = layout;
  function link(a, b) {
    const start = Pw([a.x, a.y, 0]), end = Pw([b.x, b.y, 0]);
    const length = Math.hypot(end[0] - start[0], end[1] - start[1]) / projection.sc;
    if (length < a.r + b.r) return null;
    const pos = (i, t) => start[i] + t * (end[i] - start[i]) / length;
    return <line className="drive-link" x1={pos(0, a.r)} y1={pos(1, a.r)}
      x2={pos(0, length - b.r)} y2={pos(1, length - b.r)} />;
  }
  return <>
    {tire && link(layout.wheels.at(-1), tire)}
    {engine && !belt && link(layout.wheels[0], engine)}
    {labels.map(({ x, y, target, ty, side, stage, leader }, i) => leader &&
      <g key={i} className={stage == null ? 'drive-link-end' : `drive-stage-${stage}`}>
        <line x1={x} y1={y - side * 8} x2={target} y2={ty} stroke="currentColor" />
        <circle cx={target} cy={ty} r="3" fill="currentColor" />
      </g>)}
    {labels.map(({ text, x, y, width, stage, dimension }, i) =>
      <g key={i} className={stage == null ? undefined : `drive-stage-${stage}`}>
        {dimension && <path d={`M${x - width / 2} ${y - 3}v6m0 -3h12m0 -3v6`} stroke="currentColor" />}
        <text textAnchor="middle" x={dimension ? x + 6 : x} y={y} dy=".34em">{text}</text>
      </g>)}
  </>;
}

// Keep the overlay mounted through context loss so the restored renderer
// still has the same size, camera and pointer listeners.
// note: a line in the corner. settings: this page's own options; every drivetrain has Show labels.
export function DriveView({ box, c, showDrivetrain, ratio, motion, note, settings, help, ...viewer }) {
  const ref = useRef(null);
  const { view, size } = useSolidViewport(ref);
  const C = usePalette();
  const [cam, setCam] = useState(CAMERAS.iso);
  const [zoom, setZoom] = useState(ZOOM_RESET), [showLabels, setShowLabels] = useState(true);
  const [casing, setCasing] = useSaved('baja-drivetrain-case-v1', CASES.map(o => o.value));
  useOrbit(ref, cam, setCam, { view: zoom, onZoom: setZoom, minPitch: -89 });
  // A design the model can't be built from safely (see drivable) is drawn as the 2D diagram.
  const buildable = drivable(box.gears, c.cvt, c.low, c.high);
  const layout = useMemo(() => buildable ? driveLayout(box.gears, showDrivetrain, c.cvt, c.low, c.high, { axle: c.axle, axleLocked: c.axleLocked }) : null,
    [buildable, box.gears, showDrivetrain, c.cvt, c.low, c.high, c.axle, c.axleLocked]);
  const solid = view && layout;
  const live = Number.isFinite(ratio);
  const projection = useMemo(() => solid && size.width && size.height
    ? driveProjection(layout, cam, zoom, size.width, size.height, C.fs.small, live, RAIL, casing !== 'hidden') : null,
  [solid, size, layout, cam, zoom, C, live, casing]);
  useLayoutEffect(() => {
    if (!view) return;
    if (!layout) view.hide();
    else if (projection) view.draw({ ...projection, layout, C, ratio: ratio ?? c.low, motion, casing });
  }, [projection, layout, C, ratio, c.low, motion, casing, view]);
  const labels = projection?.marks.map(l => live && l.key === 'cvt' ? { ...l, text: cvtLabel(ratio) } : l);
  const description = box.gears.map((g, i) =>
    `Stage ${i + 1}, ${g.p} and ${g.g} teeth, pitch diameters ${g.dp} and ${g.dg} mm, centers ${g.center} mm apart.`).join(' ');
  return <Viewer {...viewer} views={VIEWS} view={solid ? VIEWS[0].options.find(v => CAMERAS[v.value] === cam)?.value : null}
    onView={key => { setCam(CAMERAS[key]); setZoom(ZOOM_RESET); }} zoom={zoom} onZoom={setZoom} disabled={!solid}
    settings={<>{settings}
      <Field label="Case"><Segmented label="Case" options={CASES} value={casing} onChange={setCasing} disabled={!solid} /></Field>
      <Switch checked={showLabels} onChange={setShowLabels} disabled={!solid}>Show labels</Switch></>} help={`${HELP} ${help}`}>
    <div className="viewer__drawing drive-viewport">
      <svg ref={ref} className="drawing drawing--orbit drive-labels" role="img" aria-hidden={!solid} tabIndex={solid ? 0 : undefined}
        aria-label={diagramName(box, c, showDrivetrain)}
        aria-description={labels && `${description} ${labels.find(l => l.key === 'cvt')?.text ?? ''} ${ORBIT_KEYS}`}>
        {projection && showLabels && <Labels projection={projection} layout={layout} labels={labels} />}
      </svg>
      {!solid && <GearDiagram box={box} c={c} showDrivetrain={showDrivetrain} ratio={ratio} fit />}
    </div>
    {note && <ViewerCorner><span>{note}</span></ViewerCorner>}
  </Viewer>;
}

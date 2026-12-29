import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Tile } from '../../components/layout/Bento.jsx';
import { Segmented } from '../../components/ui/Segmented.jsx';
import { ZoomTools } from '../../components/ui/ZoomTools.jsx';
import { useOrbit, ZOOM_RESET } from '../../hooks/useCanvas.js';
import { ORBIT_KEYS, useSolidViewport } from '../../hooks/useSolidViewport.js';
import { usePalette } from '../../hooks/useTheme.js';
import { CAMERAS, cvtLabel, drivable, driveLayout, driveProjection } from '../../lib/drive3d/layout.js';
import { GearDiagram, diagramName } from './GearDiagram.jsx';

const views = [{ value: 'iso', label: 'Iso' }, { value: 'side', label: 'Side' }, { value: 'top', label: 'Top' }];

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
    {layout.broken && link({ x: 0, y: layout.shafts[0].back - 2.1 * layout.shafts[0].r, r: 0 }, { x: 0, y: belt.y, r: belt.span * 0.1 })}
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
export function DriveView({ box, c, showDrivetrain, ratio, motion, actions, ...tile }) {
  const ref = useRef(null);
  const { view, size } = useSolidViewport(ref);
  const C = usePalette();
  const [cam, setCam] = useState(CAMERAS.iso);
  const [zoom, setZoom] = useState(ZOOM_RESET);
  useOrbit(ref, cam, setCam, { view: zoom, onZoom: setZoom, minPitch: -89 });
  // A design the model can't be built from safely (see drivable) is drawn as the 2D diagram.
  const buildable = drivable(box.gears, c.cvt, c.low, c.high);
  const layout = useMemo(() => buildable ? driveLayout(box.gears, showDrivetrain, c.cvt, c.low, c.high) : null,
    [buildable, box.gears, showDrivetrain, c.cvt, c.low, c.high]);
  const solid = view && layout;
  const live = Number.isFinite(ratio);
  const projection = useMemo(() => solid && size.width && size.height
    ? driveProjection(layout, cam, zoom, size.width, size.height, C.fs.small, live) : null,
  [solid, size, layout, cam, zoom, C, live]);
  useLayoutEffect(() => {
    if (!view) return;
    if (!layout) view.hide();
    else if (projection) view.draw({ ...projection, layout, C, ratio: ratio ?? c.low, motion });
  }, [projection, layout, C, ratio, c.low, motion, view]);
  const labels = projection?.marks.map(l => live && l.key === 'cvt' ? { ...l, text: cvtLabel(ratio) } : l);
  const description = box.gears.map((g, i) =>
    `Stage ${i + 1}, ${g.p} and ${g.g} teeth, pitch diameters ${g.dp} and ${g.dg} mm, centers ${g.center} mm apart.`).join(' ');
  const controls = solid && <>
    <Segmented label="Drivetrain view" className="glass" options={views} value={views.find(v => CAMERAS[v.value] === cam)?.value}
      onChange={key => { setCam(CAMERAS[key]); setZoom(ZOOM_RESET); }} />
    <ZoomTools zoom={zoom} onZoom={setZoom} />
  </>;
  return <Tile {...tile} actions={<>{controls}{actions}</>}>
    <div className="viewport drive-viewport">
      <svg ref={ref} className="drawing drawing--orbit drive-labels" role="img" aria-hidden={!solid} tabIndex={solid ? 0 : undefined}
        aria-label={diagramName(box, c, showDrivetrain)}
        aria-description={labels && `${description} ${labels.find(l => l.key === 'cvt')?.text ?? ''} ${ORBIT_KEYS}`}>
        {projection && <Labels projection={projection} layout={layout} labels={labels} />}
      </svg>
      {!solid && <GearDiagram box={box} c={c} showDrivetrain={showDrivetrain} ratio={ratio} fit />}
    </div>
  </Tile>;
}

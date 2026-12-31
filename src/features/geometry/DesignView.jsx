// What the Suspension viewer shows of one axle in 2D, where it is edited: the front view (both corners) or the side view
// (left corner). Points can be grabbed and dragged, or selected and nudged with the arrow keys; a drag anywhere else
// pans. A baseline design (Compare) draws as a ghost.
import { useMemo, useRef, useState } from 'react';
import { Legend } from '../../components/ui/display.jsx';
import { SelectField, Switch } from '../../components/ui/fields.jsx';
import { ViewerCorner, ViewerNote } from '../../components/viewer/Viewer.jsx';
import { useBaseline } from '../../hooks/useBaseline.js';
import { useCanvas, useOrbit } from '../../hooks/useCanvas.js';
import { usePalette } from '../../hooks/useTheme.js';
import { NAME } from '../../lib/constants.js';
import { drawCornerSide, sideBounds, sideHandles } from '../../lib/draw/cornerSide.js';
import { drawFrontView, frontHandles } from '../../lib/draw/frontView.js';
import { movedBy } from '../../lib/editPoints.js';
import { clone } from '../../lib/format.js';
import { stateAtTravel } from '../../lib/geometry.js';
import { useStore } from '../../state/store.js';

const SNAP = 0.05; // drag moves in 0.05 in steps
const step = (e) => (e.shiftKey ? 0.25 : e.altKey ? 0.01 : 0.05);

export function DesignScene({ ax, cur, zoom, onZoom }) {
  const g = useStore((s) => s.geo[ax]);
  const models = useStore((s) => s.models);
  const showRC = useStore((s) => s.showRC[ax]);
  const view = useStore((s) => s.edit.view);
  const sel = useStore((s) => s.edit.sel);
  const compare = useStore((s) => s.compare[ax]);
  const { setEdit } = useStore.getState();
  const C = usePalette(ax);
  // a compared design of either layout is drawn as the ghost (a trailing arm by its members)
  const base = useBaseline(ax);
  const [hover, setHover] = useState(null);
  const [msg, setMsg] = useState('');
  const xfRef = useRef(null);
  const drag = useRef(null);
  const side = view === 'side';

  const ghost = useMemo(() => (base ? stateAtTravel(base.M, cur.L.travel, cur.Rraw.travel) : null), [base, cur]);

  // front view: one scale for both designs (and the baseline), so front and rear compare directly
  const Bf = models.front.bounds, Br = models.rear.bounds, Bb = base ? base.M.bounds : Bf;
  const B = { yMax: Math.max(Bf.yMax, Br.yMax, Bb.yMax), zMin: Math.min(Bf.zMin, Br.zMin, Bb.zMin), zMax: Math.max(Bf.zMax, Br.zMax, Bb.zMax) };
  const SB = useMemo(() => {
    const a = sideBounds(g), b = base ? sideBounds(base.g) : a;
    return { xMin: Math.min(a.xMin, b.xMin), xMax: Math.max(a.xMax, b.xMax), zMax: Math.max(a.zMax, b.zMax) };
  }, [g, base]);

  const ref = useCanvas((cv) => {
    const opts = { g, cur, C, ghost, ghostG: base && base.g, sel, hover, zoom, xf: drag.current && drag.current.xf };
    xfRef.current = side ? drawCornerSide(cv, { ...opts, B: SB }) : drawFrontView(cv, { ...opts, B, showRC });
  }, [g, cur, B.yMax, B.zMin, B.zMax, SB, showRC, C, ghost, base, sel, hover, side, zoom]);

  // ---------- pointer: grab, drag, hover ----------
  const local = (e) => { const r = ref.current.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const hit = (e) => {
    if (!xfRef.current) return null;
    const [x, y] = local(e), reach = e.pointerType === 'touch' ? 22 : 12;
    let best = null, bd = reach;
    (side ? sideHandles(cur, xfRef.current) : frontHandles(cur, xfRef.current)).forEach((h) => {
      const d = Math.hypot(h.at[0] - x, h.at[1] - y);
      if (d < bd) { bd = d; best = h; }
    });
    return best;
  };
  // a press on a point, a drag under way and the selected point's arrow keys are this drawing's; the rest move the view
  // A second finger turns a drag on a point into a pinch: the point goes back to where it was pressed.
  const giveUp = () => {
    const d = drag.current;
    drag.current = null;
    if (d?.moved) useStore.getState().restoreEdit(ax, d.g0, d.hist0);
  };
  useOrbit(ref, null, null, { view: zoom, onZoom, onPinch: giveUp, own: (e) => (e.type === 'keydown' ? !!sel && e.key.startsWith('Arrow') : !!hit(e)) });
  const onPointerDown = (e) => {
    if (!e.isPrimary) return;   // a second finger is a pinch, never a grab
    const h = hit(e);
    if (!h) { setEdit({ sel: null }); return; }
    e.preventDefault();
    ref.current.focus({ preventScroll: true });
    ref.current.setPointerCapture(e.pointerId);
    const st = useStore.getState();
    st.beginEdit(ax);
    setEdit({ sel: h.key });
    setMsg('');
    drag.current = { h, pid: e.pointerId, hist0: useStore.getState().hist[ax], at: local(e), xf: xfRef.current, g0: clone(useStore.getState().geo[ax]), tag: `drag-${Date.now()}`, moved: false };
  };
  const onPointerMove = (e) => {
    const d = drag.current;
    if (d && e.pointerId !== d.pid) return;   // only the finger that grabbed the point moves it
    if (!d) { const h = hit(e); const k = h ? h.key : null; if (k !== hover) setHover(k); return; }
    const [x, y] = local(e), dx = x - d.at[0], dy = y - d.at[1];
    if (!d.moved && Math.hypot(dx, dy) < 3) return;
    d.moved = true;
    const sc = d.xf.sc;
    const delta = side ? [-dx / sc, 0, -dy / sc] : [0, (d.h.side === 'R' ? -1 : 1) * dx / sc, -dy / sc];
    const r = useStore.getState().movePoints(ax, movedBy(d.g0, d.h.key, delta, e.altKey ? 0.01 : SNAP), { tag: d.tag, merge: Infinity, sims: false });
    setMsg(r.ok ? '' : 'The linkage does not assemble there.');
  };
  const endDrag = (e) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.pid) return;
    drag.current = null;
    if (d.moved) useStore.getState().flushSims();
  };

  // ---------- keyboard: arrows nudge the selected point ----------
  const onKeyDown = (e) => {
    if (e.key === 'Escape') { setEdit({ sel: null }); return; }
    if (!sel || !e.key.startsWith('Arrow')) return;
    e.preventDefault();
    const s = step(e), dir = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: 1, ArrowDown: -1 }[e.key];
    const vertical = e.key === 'ArrowUp' || e.key === 'ArrowDown';
    const d = vertical ? [0, 0, dir * s] : side ? [-dir * s, 0, 0] : [0, dir * s, 0];
    const st = useStore.getState();
    st.beginEdit(ax);
    const r = st.movePoints(ax, movedBy(st.geo[ax], sel, d), { tag: `nudge-${sel}` });
    setMsg(r.ok ? '' : 'The linkage does not assemble there.');
  };

  return <>
    <div className="viewer__drawing">
      <canvas
        ref={ref}
        className={['drawing', 'drawing--edit', hover ? 'is-grab' : ''].join(' ')}
        tabIndex={0}
        role="application"
        aria-roledescription="design drawing"
        aria-label={`${NAME[ax]} suspension, ${side ? 'side view of the left corner' : 'front view of both corners'}. ${sel ? 'Arrow keys move the selected point.' : 'Select a point to nudge it with the arrow keys; type exact values in Settings.'}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onPointerLeave={() => { if (!drag.current) setHover(null); }}
        onKeyDown={onKeyDown}
      />
    </div>
    <ViewerCorner>
      <Legend small items={[
        { kind: 'line', color: `var(--${ax})`, label: `${NAME[ax]} suspension, ${side ? 'side' : 'front'}` },
        ...(base ? [{ kind: 'dash', label: base.label }] : []),
      ]} />
    </ViewerCorner>
    <ViewerNote role="status">{msg || (compare && !base ? 'That design does not assemble, so it can\'t be drawn.'
      : base?.candidate ? `Showing the optimizer result${compare ? ' instead of the compared design' : ''} until you apply or discard it.` : '')}</ViewerNote>
  </>;
}

// The 2D drawing's own options.
export function DesignOptions({ ax }) {
  const showRC = useStore((s) => s.showRC[ax]), side = useStore((s) => s.edit.view === 'side');
  const compare = useStore((s) => s.compare[ax]), library = useStore((s) => s.library), optBase = useStore((s) => s.optBase[ax]);
  const { setShowRC, setCompare } = useStore.getState();
  const base = useBaseline(ax);
  const options = [
    ['', base && base.profile ? `Compared profile: ${base.label}` : 'Nothing'], ['default', 'Default design'],
    ...(optBase ? [['optimizer', 'Before last optimizer run']] : []),
    ...library.filter((d) => d.ax === ax).map((d) => [d.id, d.name]),
  ];
  return <>
    {!side && <Switch checked={showRC} onChange={(on) => setShowRC(ax, on)}>Show roll center</Switch>}
    <SelectField row label="Compare with" size="sm" value={compare || ''} options={options} onChange={(v) => setCompare(ax, v)} />
  </>;
}

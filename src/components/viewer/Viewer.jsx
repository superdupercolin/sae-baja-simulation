// The one viewer behind every drawing that can be turned or zoomed: the whole car, the 2D suspension drawings, the frame
// and the drivetrain. It owns the box (one height, set by the page's grid) and one rail of controls inside its top right
// corner, always in this order: the view, zoom in, zoom out, fit, settings, full page. A control a drawing can't use is
// disabled, never left out, so nothing moves when the drawing changes.
// Full page is the same box, drawing and all, lifted into the browser's top layer over the page (a manual popover, which
// no ancestor clips or contains); its slot keeps its place in the page meanwhile. Escape, the button or a click outside
// puts it back.
//
// children: the drawing (a canvas or svg filling the box), with ViewerCorner (top left: what is shown and its key) and
//   ViewerNote (bottom: a message) where it needs them. Both lie over the drawing, so they never resize it.
// views: [{ label?, options: [{ value, label }] }], the groups of the view menu. view: the one shown, or null.
// settings: this drawing's own options (Switch, SelectField, ...). help: how to use it, under them.
// foot: a bar under the drawing (the travel sliders), inside the box. fullFoot: one only the full page needs, for what it
//   covers (the simulation dock).
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { ZOOM_MAX, ZOOM_MIN, ZOOM_RESET, zoomAbout } from '../../lib/draw/canvas.js';
import { cx } from '../../lib/format.js';
import { IconButton } from '../ui/Button.jsx';
import { Flyout } from './Flyout.jsx';
import { ViewIcon } from './ViewIcon.jsx';

export function Viewer({ label, className, views, view, onView, zoom, onZoom, settings, help, foot, fullFoot, disabled, children, ...rest }) {
  const [open, setOpen] = useState(null);   // the rail's one open panel (see Flyout)
  const panel = { open, setOpen };
  const slot = useRef(null), box = useRef(null), fullButton = useRef(null);
  const [full, setFull] = useState(null);   // the slot's height while the box is off it, or null
  useLayoutEffect(() => { if (full !== null) box.current.showPopover?.(); }, [full]);   // leaving, the attribute goes and with it the popover; without the API the fixed box still covers the page
  // back to the page; a focused control that leaves with the box (the dock's) hands the focus to the button
  const leave = () => {
    setFull(null);
    requestAnimationFrame(() => { if (document.activeElement === document.body) fullButton.current?.focus(); });
  };
  const onKey = useEffectEvent((e) => {
    if (e.key === 'Escape' && !open) { e.preventDefault(); leave(); return; }
    if (e.key !== 'Tab') return;
    // focus stays in the box
    const all = [...box.current.querySelectorAll('button, input, select, a[href], [tabindex="0"]')].filter((el) => !el.disabled && (el.checkVisibility ? el.checkVisibility() : el.getClientRects().length > 0));
    const out = !box.current.contains(document.activeElement), last = document.activeElement === (e.shiftKey ? all[0] : all.at(-1));
    if (out || last) { e.preventDefault(); all.at(e.shiftKey ? -1 : 0).focus(); }
  });
  useEffect(() => {
    if (full === null) return undefined;
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [full]);
  const expand = () => (full === null ? setFull(slot.current.offsetHeight) : leave());
  const by = (factor) => onZoom(zoomAbout(zoom, factor, 0, 0, 0, 0));
  return (
    <div ref={slot} className={cx('viewer-slot', className)} style={full === null ? undefined : { height: full }} {...rest}>
    <figure ref={box} className="viewer" aria-label={label} onPointerDown={(e) => { if (full !== null && e.target === box.current) leave(); }}
      {...(full !== null && { popover: 'manual', role: 'dialog', 'aria-modal': true })}>
      <div className="viewer__stage">
        {children}
        <div className="viewer__rail glass" role="toolbar" aria-label={`${label} view controls`} aria-orientation="vertical">
          <ViewMenu views={views} view={view} onView={onView} disabled={disabled} {...panel} />
          <IconButton size="sm" icon="plus" label="Zoom in" disabled={disabled || zoom.z >= ZOOM_MAX} onClick={() => by(1.25)} />
          <IconButton size="sm" icon="minus" label="Zoom out" disabled={disabled || zoom.z <= ZOOM_MIN} onClick={() => by(0.8)} />
          <IconButton size="sm" icon="fit" label="Reset zoom" disabled={disabled || (zoom.z === 1 && !zoom.px && !zoom.py)} onClick={() => onZoom(ZOOM_RESET)} />
          <Flyout name="settings" {...panel} icon="settings" label="View settings" className="viewer__settings">
            {settings}
            {help && <p>{help}</p>}
          </Flyout>
          <button ref={fullButton} type="button" className="btn btn--icon btn--sm" aria-label={full === null ? 'Full page' : 'Leave full page'} title={full === null ? 'Full page' : 'Leave full page (Esc)'} onClick={expand}>
            <ViewIcon name={full === null ? 'expand' : 'collapse'} />
          </button>
        </div>
      </div>
      {foot}
      {full !== null && fullFoot}
    </figure>
    </div>
  );
}

function ViewMenu({ views, view, onView, disabled, ...panel }) {
  const all = views.flatMap((g) => g.options), current = all.find((o) => o.value === view);
  // arrows move through the whole list, both groups, wrapping at the ends; Home and End go to its first and last
  const onKeyDown = (e) => {
    const items = [...e.currentTarget.querySelectorAll('[role="menuitemradio"]')], at = items.indexOf(document.activeElement);
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: items.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    items[(to + items.length) % items.length].focus();
  };
  return (
    <Flyout name="view" {...panel} icon={<ViewIcon name={view ?? 'iso'} />} label={current ? `View: ${current.name ?? current.label}` : 'View'} role="menu" className="viewer__views" disabled={disabled} onKeyDown={onKeyDown}>
      {views.map((group, i) => (
        <div key={group.label ?? i} role="group" aria-label={group.label}>
          {group.label && <span className="viewer__group" aria-hidden="true">{group.label}</span>}
          {group.options.map((o) => (
            <button key={o.value} type="button" role="menuitemradio" aria-checked={o.value === view} onClick={() => onView(o.value)}><ViewIcon name={o.value} />{o.label}</button>
          ))}
        </div>
      ))}
    </Flyout>
  );
}

export const ViewerCorner = ({ children }) => <div className="viewer__corner">{children}</div>;
export const ViewerNote = ({ children, ...rest }) => (children ? <div className="viewer__note glass" {...rest}>{children}</div> : null);

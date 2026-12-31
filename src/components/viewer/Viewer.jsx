// The one viewer behind every drawing that can be turned or zoomed: the whole car, the 2D suspension drawings, the frame
// and the drivetrain. It owns the box (one height, set by the page's grid) and one rail of controls at its top right,
// always in this order: the view, zoom in, zoom out, fit, settings. A control a drawing can't use is disabled, never
// left out, so nothing moves when the drawing changes.
//
// children: the drawing (a canvas or svg filling the box), with ViewerCorner (top left: what is shown and its key) and
//   ViewerNote (bottom: a message) where it needs them. Both lie over the drawing, so they never resize it.
// views: [{ label?, options: [{ value, label }] }], the groups of the view menu. view: the one shown, or null.
// settings: this drawing's own options (Switch, SelectField, ...). help: how to use it, under them.
// foot: a bar under the drawing (the travel sliders), inside the box.
import { useState } from 'react';
import { ZOOM_MAX, ZOOM_MIN, ZOOM_RESET, zoomAbout } from '../../lib/draw/canvas.js';
import { cx } from '../../lib/format.js';
import { IconButton } from '../ui/Button.jsx';
import { Flyout } from './Flyout.jsx';

export function Viewer({ label, className, views, view, onView, zoom, onZoom, settings, help, foot, disabled, children, ...rest }) {
  const [open, setOpen] = useState(null);   // the rail's one open panel (see Flyout)
  const panel = { open, setOpen };
  const by = (factor) => onZoom(zoomAbout(zoom, factor, 0, 0, 0, 0));
  return (
    <figure className={cx('viewer', className)} aria-label={label} {...rest}>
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
        </div>
      </div>
      {foot}
    </figure>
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
    <Flyout name="view" {...panel} icon="view" label={current ? `View: ${current.name ?? current.label}` : 'View'} role="menu" className="viewer__views" disabled={disabled} onKeyDown={onKeyDown}>
      {views.map((group, i) => (
        <div key={group.label ?? i} role="group" aria-label={group.label}>
          {group.label && <span className="viewer__group" aria-hidden="true">{group.label}</span>}
          {group.options.map((o) => (
            <button key={o.value} type="button" role="menuitemradio" aria-checked={o.value === view} onClick={() => onView(o.value)}>{o.label}</button>
          ))}
        </div>
      ))}
    </Flyout>
  );
}

export const ViewerCorner = ({ children }) => <div className="viewer__corner">{children}</div>;
export const ViewerNote = ({ children, ...rest }) => (children ? <div className="viewer__note glass" {...rest}>{children}</div> : null);

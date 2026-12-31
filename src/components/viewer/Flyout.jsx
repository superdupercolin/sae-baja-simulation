// A rail button whose panel opens beside it: on hover with a mouse, on a click or tap, or from the keyboard. Which panel
// of the rail is open is the Viewer's one state (open: null | { name, mode: 'hover' | 'held', keyed }), so opening or
// hovering one closes the other. A hovered panel closes when the pointer leaves it, a menu once something is chosen; one
// that was clicked, or whose controls are in use, stays until Escape, a click elsewhere, focus moving off it or its button.
// keyed: this opening came from the keyboard (a click with no detail), so focus goes into a menu and back to the button.
import { useEffect, useId, useLayoutEffect, useRef } from 'react';
import { Icon } from '../ui/Icon.jsx';
import { cx } from '../../lib/format.js';

export function Flyout({ name, open, setOpen, icon, label, role = 'dialog', className, disabled, onKeyDown, children }) {
  const id = useId(), root = useRef(null), timer = useRef(null);
  const mine = open?.name === name ? open : null;
  const mode = mine?.mode, keyed = mine?.keyed;
  const button = () => root.current?.querySelector('button');
  const close = () => setOpen((o) => (o?.name === name ? null : o));
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (!mode) return undefined;
    const away = (e) => { if (!root.current?.contains(e.target)) close(); };
    const key = (e) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      close();
      if (root.current?.contains(document.activeElement)) button().focus();
    };
    document.addEventListener('pointerdown', away, true);
    document.addEventListener('keydown', key, true);
    return () => { document.removeEventListener('pointerdown', away, true); document.removeEventListener('keydown', key, true); };
  }, [mode]); // eslint-disable-line react-hooks/exhaustive-deps -- close only reads name and setOpen
  // from the keyboard a menu opens on its chosen item
  useEffect(() => {
    if (mode === 'held' && keyed && role === 'menu') (root.current.querySelector('[aria-checked="true"]') ?? root.current.querySelector('[role="menuitemradio"]')).focus();
  }, [mode, keyed, role]);
  // a panel that closes (another opened, say) with focus inside it gives the focus back to its button
  const was = useRef(null);
  useLayoutEffect(() => {
    if (was.current && !mode && root.current.querySelector('.flyout__panel').contains(document.activeElement)) button().focus();
    was.current = mode;
  }, [mode]);
  const enter = (e) => {
    if (e.pointerType !== 'mouse' || disabled) return;
    clearTimeout(timer.current);
    setOpen((o) => (o?.name === name ? o : { name, mode: 'hover', keyed: false }));
  };
  const leave = (e) => {
    if (e.pointerType !== 'mouse') return;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setOpen((o) => (o?.name === name && o.mode === 'hover' ? null : o)), 200);
  };
  const toggle = (e) => setOpen((o) => (o?.name === name && o.mode === 'held' ? null : { name, mode: 'held', keyed: !e.detail }));
  const hold = () => setOpen((o) => (o?.name === name ? { name, mode: 'held', keyed: false } : o));
  // focus moved to another control: the panel is done with
  const onBlur = (e) => { if (mode === 'held' && e.relatedTarget && !root.current.contains(e.relatedTarget)) close(); };
  return (
    <div ref={root} className="flyout" onPointerEnter={enter} onPointerLeave={leave} onBlur={onBlur}>
      <button type="button" className="btn btn--icon btn--sm" aria-label={label} title={mine ? undefined : label} disabled={disabled} aria-haspopup={role} aria-expanded={!!mine} aria-controls={id}
        onClick={toggle}>
        {typeof icon === 'string' ? <Icon name={icon} /> : icon}
      </button>
      <div id={id} className={cx('flyout__panel', className)} role={role} aria-label={label} hidden={!mine} onPointerDown={hold} onKeyDown={onKeyDown}
        onClick={(e) => { if (role === 'menu' && e.target.closest('[role="menuitemradio"]')) { close(); if (keyed) button().focus(); } }}>
        {children}
      </div>
    </div>
  );
}

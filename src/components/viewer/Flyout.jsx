// A rail button whose panel opens beside it: on hover with a mouse, on a click or tap, or from the keyboard. A hovered
// panel closes when the pointer leaves it, a menu once something is chosen; one that was clicked, or whose controls are in use, stays until Escape, a
// click elsewhere or its button.
import { useEffect, useId, useRef, useState } from 'react';
import { IconButton } from '../ui/Button.jsx';
import { cx } from '../../lib/format.js';

export function Flyout({ icon, label, role = 'dialog', className, disabled, children }) {
  const id = useId(), root = useRef(null), timer = useRef(null), keyed = useRef(false);
  const [open, setOpen] = useState(false);     // false | 'hover' | 'held'
  const close = () => {
    setOpen(false);
    if (keyed.current) root.current?.querySelector('button').focus();
  };
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (!root.current?.contains(e.target)) setOpen(false); };
    const key = (e) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      setOpen(false);
      if (root.current?.contains(document.activeElement)) root.current.querySelector('button').focus();
    };
    document.addEventListener('pointerdown', away, true);
    document.addEventListener('keydown', key, true);
    return () => { document.removeEventListener('pointerdown', away, true); document.removeEventListener('keydown', key, true); };
  }, [open]);
  // from the keyboard (a click with no detail) a menu opens on its chosen item
  useEffect(() => {
    if (open === 'held' && keyed.current && role === 'menu') (root.current.querySelector('[aria-checked="true"]') ?? root.current.querySelector('[role="menuitemradio"]')).focus();
  }, [open, role]);
  const enter = (e) => {
    if (e.pointerType !== 'mouse' || disabled) return;
    clearTimeout(timer.current);
    setOpen((o) => o || 'hover');
  };
  const leave = (e) => {
    if (e.pointerType !== 'mouse') return;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setOpen((o) => (o === 'hover' ? false : o)), 200);
  };
  return (
    <div ref={root} className="flyout" onPointerEnter={enter} onPointerLeave={leave}>
      <IconButton size="sm" icon={icon} label={label} title={open ? undefined : label} disabled={disabled} aria-haspopup={role} aria-expanded={!!open} aria-controls={id}
        onClick={(e) => { keyed.current = !e.detail; setOpen((o) => (o === 'held' ? false : 'held')); }} />
      <div id={id} className={cx('flyout__panel', className)} role={role} aria-label={label} hidden={!open} onPointerDown={() => setOpen('held')}
        onClick={(e) => { if (role === 'menu' && e.target.closest('[role="menuitemradio"]')) close(); }}>
        {children}
      </div>
    </div>
  );
}

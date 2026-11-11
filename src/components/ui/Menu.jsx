// Button that opens a panel (native popover, light dismiss and Escape close it), placed under the button and
// kept inside the window. children may be a function of close(). onOpen runs each time the panel opens.
import { useEffect, useEffectEvent, useId, useRef } from 'react';
import { Icon } from './Icon.jsx';

export function MenuButton({ label, icon, children, className, panelClassName, align = 'end', onOpen }) {
  const id = useId(), button = useRef(null), panel = useRef(null);
  const position = useEffectEvent(() => {
    const p = panel.current, b = button.current;
    if (!p || !b || !p.matches(':popover-open')) return;
    const r = b.getBoundingClientRect(), w = p.offsetWidth, h = p.offsetHeight;
    const left = align === 'end' ? r.right - w : r.left;
    p.style.left = `${Math.max(8, Math.min(left, window.innerWidth - w - 8))}px`;
    p.style.top = `${r.bottom + 6 + h <= window.innerHeight - 8 ? r.bottom + 6 : Math.max(8, r.top - h - 6)}px`;
  });
  const opened = useEffectEvent(() => onOpen?.());
  useEffect(() => {
    const p = panel.current;
    const onToggle = (e) => { if (e.newState === 'open') { position(); opened(); } };
    p.addEventListener('toggle', onToggle);
    const place = () => position();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => { p.removeEventListener('toggle', onToggle); window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true); };
  }, []);
  const close = () => document.getElementById(id)?.hidePopover();
  return (
    <>
      <button ref={button} type="button" className={['btn btn--sm', className].filter(Boolean).join(' ')} popoverTarget={id} aria-haspopup="dialog">
        {icon && <Icon name={icon} />}{label}
      </button>
      <div id={id} ref={panel} popover="auto" role="dialog" aria-label={label} className={['menu glass glass--strong', panelClassName].filter(Boolean).join(' ')}>
        {typeof children === 'function' ? children(close) : children}
      </div>
    </>
  );
}

// "i" button that shows a short explanation in a popover (native Popover API): on hover, focus or click.
// Used for section and tile subtitles so headers stay compact. Same behavior as the drivetrain page's Info.
import { useEffect, useId, useRef } from 'react';

export function InfoTip({ label, children }) {
  const id = useId(), panel = useRef(null), button = useRef(null), timer = useRef(null);

  // place the panel under the button (or above it if there's no room), inside the window
  const position = () => {
    const p = panel.current, b = button.current;
    if (!p || !b || !p.matches(':popover-open')) return;
    const r = b.getBoundingClientRect(), w = p.offsetWidth, h = p.offsetHeight;
    p.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - w - 8))}px`;
    p.style.top = `${r.bottom + 8 + h <= window.innerHeight - 8 ? r.bottom + 8 : Math.max(8, r.top - h - 8)}px`;
  };
  const show = () => {
    clearTimeout(timer.current);
    const p = panel.current;
    if (p && !p.matches(':popover-open')) p.showPopover();
    position();
  };
  const hide = () => {
    timer.current = setTimeout(() => {
      const p = panel.current;
      if (p && p.matches(':popover-open') && !p.matches(':focus-within')) p.hidePopover();
    }, 180);
  };
  useEffect(() => {
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    return () => {
      clearTimeout(timer.current);
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
    };
  }, []);

  return (
    <span className="info" onMouseEnter={show} onMouseLeave={hide}>
      <button
        ref={button}
        type="button"
        className="info__button"
        aria-label={`About ${label}`}
        popoverTarget={id}
        onClick={(e) => { e.preventDefault(); show(); }}
        onFocus={show}
        onBlur={hide}
      >
        i
      </button>
      <div id={id} ref={panel} popover="auto" className="info__panel glass glass--strong" onMouseEnter={() => clearTimeout(timer.current)} onMouseLeave={hide}>
        <strong>{label}</strong>
        <p>{children}</p>
      </div>
    </span>
  );
}

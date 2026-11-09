// One-of-many selector. As toggle buttons (aria-pressed) by default, or as tabs (role="tab").
// options: [{ value, label, title?, ariaLabel?, controls? }]; label may be an icon, then give ariaLabel
export function Segmented({ options, value, onChange, label, tabs = false, className, id }) {
  return (
    <div className={['seg', className].filter(Boolean).join(' ')} role={tabs ? 'tablist' : 'group'} aria-label={label} id={id}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={String(o.value)}
            type="button"
            title={o.title}
            aria-label={o.ariaLabel}
            onClick={() => onChange(o.value)}
            {...(tabs ? { role: 'tab', 'aria-selected': on, 'aria-controls': o.controls, id: o.id } : { 'aria-pressed': on })}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

// Display components: status icon, swatch, legend, note and message text, disclosure, stat tile.

const cx = (...c) => c.filter(Boolean).join(' ');
const STATUS = { good: ['✓', 'OK'], warn: ['!', 'check'], crit: ['×', 'problem'] };

// Round good / warn / crit marker. Pass label to override the accessible name.
export function Status({ state, label, size }) {
  if (!state) return null;
  const [icon, name] = STATUS[state];
  return <span className={cx('status', `status--${state}`, size === 'sm' && 'status--sm')} role="img" aria-label={label || name} title={label}>{icon}</span>;
}

export function Swatch({ color }) {
  return <i className="swatch" style={{ background: color }} />;
}

// items: [{ kind: 'line' | 'dot' | 'ring' | 'arrow', color?, label, weight? }]
export function Legend({ items, label = 'Legend', small }) {
  return (
    <div className={cx('legend', small && 'legend--sm')} aria-label={label}>
      {items.map((it) => (
        <span className="legend__item" key={it.label} title={it.title}>
          <i className={`legend__${it.kind}`} style={!it.color ? undefined : it.kind === 'dash' || it.kind === 'dots' ? { borderTopColor: it.color } : { background: it.color, height: it.weight }} />
          {it.label}
        </span>
      ))}
    </div>
  );
}

export function Note({ children, id, className }) {
  return <p className={cx('note', className)} id={id}>{children}</p>;
}

// Live status line for action results.
export function Message({ children }) {
  return <p className="msg" aria-live="polite">{children}</p>;
}

// Collapsible block. size 'lg' gives a heading with a hint line.
export function Disclosure({ summary, hint, size, open, onToggle, children, className }) {
  return (
    <details className={cx('disclosure', size === 'lg' && 'disclosure--lg', className)} open={open} onToggle={onToggle && ((e) => onToggle(e.currentTarget.open))}>
      <summary>
        {size === 'lg'
          ? <span><span className="disclosure__title">{summary}</span>{hint && <span className="disclosure__hint">{hint}</span>}</span>
          : summary}
      </summary>
      <div className="disclosure__body">{children}</div>
    </details>
  );
}

// Key number tile: label, big value, optional status and detail line.
export function Stat({ label, value, sub, state, color }) {
  return (
    <div className="stat" style={color ? { '--stat-c': color } : undefined}>
      <span className="stat__label">{color && <Swatch color={color} />}{label}</span>
      <span className="stat__value"><Status state={state} />{value}</span>
      {sub && <span className="stat__sub">{sub}</span>}
    </div>
  );
}

// Label + value list for derived numbers.
export function KeyValues({ items, stacked }) {
  return (
    <dl className={cx('kv', stacked && 'kv--stacked')}>
      {items.map(([k, v]) => (
        <div key={k}><dt>{k}</dt><dd>{v}</dd></div>
      ))}
    </dl>
  );
}

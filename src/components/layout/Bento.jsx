// Page structure: sections that hold a bento grid of tiles.

const cx = (...c) => c.filter(Boolean).join(' ');

// A titled page section. actions sit to the right of the title on wide screens.
export function Section({ id, title, hint, actions, children, label }) {
  return (
    <section className="section" id={id} aria-label={label || title}>
      <header className="section__head">
        <div className="section__title">
          <h2>{title}</h2>
          {hint && <p>{hint}</p>}
        </div>
        {actions && <div className="section__actions">{actions}</div>}
      </header>
      {children}
    </section>
  );
}

// 12-column grid. Tiles choose their span; on narrow screens every tile is full width.
export function Bento({ children, className, as: Tag = 'div', ...rest }) {
  return <Tag className={cx('bento', className)} {...rest}>{children}</Tag>;
}

// A card in the grid. span: columns at desktop width (1–12); spanMd: columns at tablet width; rows: row span.
// title/hint/actions render a header; flush removes the body padding (for tables and stacks).
export function Tile({ span = 12, spanMd, rows, title, hint, actions, children, className, flush, as: Tag = 'div', accent, ...rest }) {
  return (
    <Tag
      className={cx('tile', `span-${span}`, spanMd && `md-span-${spanMd}`, rows && `rows-${rows}`, flush && 'tile--flush', className)}
      style={accent ? { '--tile-accent': accent } : undefined}
      {...rest}
    >
      {(title || actions) && (
        <div className="tile__head">
          <div className="tile__title">
            {typeof title === 'string' ? <h3>{title}</h3> : title}
            {hint && <span className="tile__hint">{hint}</span>}
          </div>
          {actions && <div className="tile__actions">{actions}</div>}
        </div>
      )}
      {children}
    </Tag>
  );
}

// Vertical stack of tiles that acts as one grid cell (e.g. one design column).
export function Stack({ span = 12, spanMd, children, className, ...rest }) {
  return <div className={cx('stack', `span-${span}`, spanMd && `md-span-${spanMd}`, className)} {...rest}>{children}</div>;
}

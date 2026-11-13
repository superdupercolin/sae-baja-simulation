// Page structure: sections that hold a bento grid of tiles.
import { InfoTip } from '../ui/InfoTip.jsx';
import { cx } from '../../lib/format.js';

// The page's title, the one h1: first on every page and full width, named as in the navbar. hint as on Section.
export function PageHeader({ title, hint }) {
  return (
    <header className="page__head">
      <h1>{title}</h1>
      {hint && <InfoTip label={title}>{hint}</InfoTip>}
    </header>
  );
}

// A titled page section. hint is the explanation behind the title's info button; actions sit to the right.
export function Section({ id, title, hint, actions, children, label, className }) {
  return (
    <section className={cx('section', className)} id={id} aria-label={label || (typeof title === 'string' ? title : undefined)}>
      <header className="section__head">
        <div className="section__title">
          <h2>{title}</h2>
          {hint && <InfoTip label={typeof title === 'string' ? title : label}>{hint}</InfoTip>}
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
// Header: title, unit (shown inline, e.g. a chart's units), hint (behind an info button; infoLabel names it when
// the title isn't plain text) and actions. flush removes the body padding (for tables and stacks).
export function Tile({ span = 12, spanMd, rows, title, unit, hint, infoLabel, actions, children, className, flush, as: Tag = 'div', accent, ...rest }) {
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
            {unit && <span className="tile__unit">{unit}</span>}
            {hint && <InfoTip label={infoLabel || (typeof title === 'string' ? title : 'this view')}>{hint}</InfoTip>}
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

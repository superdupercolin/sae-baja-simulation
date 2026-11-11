// The one table: .table (styles/components/table.css) in a wrap that scrolls sideways when the tile is too narrow.
// variant: one name or a list, each a .table--<name> style: readout (a label column, then numbers), compact (the
// optimizer's), inputs (the hardpoint table), numeric, loads. wrap={false} leaves out the wrap (a table that sits in
// its own scrolling panel or card). Other props go on the <table>.
import { cx } from '../../lib/format.js';

export function Table({ variant, className, wrap = true, children, ...rest }) {
  const variants = [].concat(variant || []).map((v) => `table--${v}`);
  const table = <table className={cx('table', ...variants, className)} {...rest}>{children}</table>;
  return wrap ? <div className="table-wrap">{table}</div> : table;
}

// A group's heading row, across the whole table (colSpan: the table's column count).
export function Group({ children, colSpan = 3 }) {
  return <tr className="table__group"><th colSpan={colSpan} scope="colgroup">{children}</th></tr>;
}

// A sentence across the whole table, under the row it explains.
export function Remark({ children, colSpan = 3 }) {
  return <tr className="table__remark"><td colSpan={colSpan}>{children}</td></tr>;
}

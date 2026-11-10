// Grouped comparison table; defaults to front and rear axle columns.
import { Swatch } from './display.jsx';

// Fixed column widths, so stacked tables (e.g. a "More results" table under the main one) line up.
// head={false} hides the column header row.
export function CompareTable({ children, columns = [['Front', 'var(--front)'], ['Rear', 'var(--rear)']], live = true, head = true }) {
  return (
    <div className="table-wrap">
      <table className="table table--readout" aria-live={live ? 'polite' : undefined}>
        <colgroup><col />{columns.map(([name]) => <col key={name} className="table__value-col" />)}</colgroup>
        {head && (
          <thead>
            <tr>
              <th />
              {columns.map(([name, color]) => <th scope="col" key={name}><Swatch color={color} />{name}</th>)}
            </tr>
          </thead>
        )}
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

export function Group({ children, colSpan = 3 }) {
  return <tr className="table__group"><th colSpan={colSpan} scope="colgroup">{children}</th></tr>;
}

// Supply values for custom columns; defaults to front/rear. wide spans both default columns.
export function Row({ label, front, rear, wide, values }) {
  return (
    <tr>
      <th scope="row">{label}</th>
      {wide !== undefined ? <td colSpan={2}>{wide}</td> : (values ?? [front, rear]).map((value, index) => <td key={index}>{value}</td>)}
    </tr>
  );
}

// A sentence across the whole table, under the row it explains.
export function Remark({ children }) {
  return <tr className="table__remark"><td colSpan={3}>{children}</td></tr>;
}

// Secondary text inside a value cell.
export const Txt = ({ children }) => <span className="table__text">{children}</span>;

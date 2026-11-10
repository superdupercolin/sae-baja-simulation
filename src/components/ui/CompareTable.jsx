// Front-vs-rear readout table: grouped rows with one value per axle, or one value across both.
import { Swatch } from './display.jsx';

// Fixed column widths, so stacked tables (e.g. a "More results" table under the main one) line up.
// head={false} hides the column header row.
export function CompareTable({ children, columns = [['Front', 'var(--front)'], ['Rear', 'var(--rear)']], live = true, head = true }) {
  return (
    <div className="table-wrap">
      <table className="table table--readout" aria-live={live ? 'polite' : undefined}>
        <colgroup><col /><col className="table__value-col" /><col className="table__value-col" /></colgroup>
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

export function Group({ children }) {
  return <tr className="table__group"><th colSpan={3} scope="colgroup">{children}</th></tr>;
}

// Two values (front, rear) or, with `wide`, one value spanning both columns.
export function Row({ label, front, rear, wide }) {
  return (
    <tr>
      <th scope="row">{label}</th>
      {wide !== undefined ? <td colSpan={2}>{wide}</td> : <><td>{front}</td><td>{rear}</td></>}
    </tr>
  );
}

// Secondary text inside a value cell.
export const Txt = ({ children }) => <span className="table__text">{children}</span>;

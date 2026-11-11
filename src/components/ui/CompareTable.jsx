// Grouped comparison table (a readout Table); defaults to front and rear axle columns.
import { Swatch } from './display.jsx';
import { Group, Remark, Table } from './Table.jsx';

export { Group, Remark };

// Fixed column widths, so stacked tables (e.g. a "More results" table under the main one) line up.
// head={false} hides the column header row.
export function CompareTable({ children, columns = [['Front', 'var(--front)'], ['Rear', 'var(--rear)']], live = true, head = true }) {
  return (
    <Table variant="readout" aria-live={live ? 'polite' : undefined}>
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
    </Table>
  );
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

// Secondary text inside a value cell.
export const Txt = ({ children }) => <span className="table__text">{children}</span>;

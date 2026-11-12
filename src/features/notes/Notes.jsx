// The Assumptions and sources page (#assumptions): How to (HowTo: the common jobs, step by step), the Terms (Glossary:
// what each term means, with a picture of it on the car), then one section per model, from lib/assumptions REFERENCE, each with its equations (or definitions, or a
// table) beside what it assumes, what it leaves out and its sources.
import { Bento, PageHeader, Section, Tile } from '../../components/layout/Bento.jsx';
import { Table } from '../../components/ui/Table.jsx';
import { REFERENCE } from '../../lib/assumptions.js';
import { Glossary } from './Glossary.jsx';
import { HowTo } from './HowTo.jsx';
import { Equation, RichText } from './Tex.jsx';

// The page's section anchors: [id, the navbar's label], How to and the Terms first. Pages.jsx routes them to this page.
export const REFERENCE_SECTIONS = [['ref-howto', 'How to'], ['ref-terms', 'Terms'], ...REFERENCE.map((s) => [`ref-${s.id}`, s.nav])];

// Second row of the navbar on this page: links to its sections.
export function ReferenceNav() {
  return (
    <nav className="subnav subnav__links" aria-label="Sections">
      {REFERENCE_SECTIONS.map(([id, label]) => <a key={id} href={`#${id}`}>{label}</a>)}
    </nav>
  );
}

// Named rows: an equation with what its symbols are, or a term with its definition.
function Rows({ equations, terms }) {
  return (
    <dl className={terms ? 'eqs eqs--terms' : 'eqs'}>
      {equations?.map((e) => (
        <div className="eq" key={e.name}>
          <dt>{e.name}</dt>
          <dd><Equation tex={e.tex} /><p className="eq__where"><RichText text={e.where} /></p></dd>
        </div>
      ))}
      {terms?.map(([term, text]) => (
        <div className="eq" key={term}>
          <dt>{term}</dt>
          <dd><p className="eq__text"><RichText text={text} /></p></dd>
        </div>
      ))}
    </dl>
  );
}

function RefTable({ head, rows }) {
  return (
    <Table className="ref-table">
      <thead><tr>{head.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
      <tbody>
        {rows.map(([name, ...cells]) => (
          <tr key={name}>
            <th scope="row">{name}</th>
            {cells.map((c, i) => <td key={i}>{c || <span className="ref-table__none" aria-label="None">–</span>}</td>)}
          </tr>
        ))}
      </tbody>
    </Table>
  );
}

function NoteList({ title, items }) {
  if (!items?.length) return null;
  return (
    <div>
      <h4>{title}</h4>
      <ul>{items.map((t, i) => <li key={i}><RichText text={t} /></li>)}</ul>
    </div>
  );
}

export function Notes() {
  return (
    <div className="page page__body reference-page">
      <PageHeader title="Assumptions and sources" hint="How to do the common jobs and what each term means, then for each model: its equations, what it assumes, what it leaves out and where its numbers come from." />
      <HowTo />
      <Glossary />
      {REFERENCE.map((s) => (
        <Section key={s.id} id={`ref-${s.id}`} title={s.title}>
          <p className="ref-lead"><RichText text={s.summary} /></p>
          <Bento>
            <Tile span={7} title={s.terms ? 'Definitions' : s.table ? s.table.title : 'Equations'}>
              {s.table ? <RefTable {...s.table} /> : <Rows equations={s.equations} terms={s.terms} />}
            </Tile>
            <Tile span={5} title="Assumptions and limits" className="ref-notes">
              <NoteList title="Assumes" items={s.assumes} />
              <NoteList title="Not modeled" items={s.omits} />
              <NoteList title="Sources" items={s.sources} />
            </Tile>
          </Bento>
        </Section>
      ))}
    </div>
  );
}

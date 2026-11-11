// What each part of the Design tab assumes, and where the numbers come from (the text: lib/assumptions).
import { DrivetrainNotes } from './DrivetrainNotes.jsx';
import { Bento, PageHeader, Section, Tile } from '../../components/layout/Bento.jsx';
import { ASSUMPTIONS } from '../../lib/assumptions.js';
import { AssumptionText } from './AssumptionText.jsx';

// Its own page, linked from the navbar (#assumptions).
export function Notes() {
  return (
    <div className="page page__body">
    <PageHeader title="Assumptions and sources" hint="Model assumptions and references for suspension and drivetrain." />
    <Section title="Car and suspension">
      <Bento>
        {ASSUMPTIONS.map((g) => (
          <Tile key={g.title} span={g.span} title={g.title} className="prose">
            <ul>{g.items.map((it, i) => <li key={i}><AssumptionText text={it} /></li>)}</ul>
          </Tile>
        ))}
      </Bento>
    </Section>
    <DrivetrainNotes />
    </div>
  );
}

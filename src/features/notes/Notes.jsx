// What each part of the Design tab assumes, and where the numbers come from (the text: lib/assumptions).
import { DrivetrainNotes } from './DrivetrainNotes.jsx';
import { Bento, Section, Tile } from '../../components/layout/Bento.jsx';
import { ASSUMPTIONS, textParts } from '../../lib/assumptions.js';

// A source in the text, [label](url), as a link that opens in a new tab.
const Text = ({ text }) => textParts(text).map((p, i) => (typeof p === 'string' ? p : <a key={i} href={p.href} target="_blank" rel="noreferrer">{p.label}</a>));

// Its own page, linked from the navbar (#assumptions).
export function Notes() {
  return (
    <div className="page page__body">
    <Section title="Assumptions and sources" hint="Model assumptions and references for suspension and drivetrain.">
      <Bento>
        {ASSUMPTIONS.map((g) => (
          <Tile key={g.title} span={g.span} title={g.title} className="prose">
            <ul>{g.items.map((it, i) => <li key={i}><Text text={it} /></li>)}</ul>
          </Tile>
        ))}
      </Bento>
    </Section>
    <DrivetrainNotes />
    </div>
  );
}

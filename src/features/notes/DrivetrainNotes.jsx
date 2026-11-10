// The drivetrain's research and sources on the Assumptions page; the text is lib/assumptions DRIVETRAIN_ASSUMPTIONS,
// which describe_model also hands to agents.
import { Section, Tile } from '../../components/layout/Bento.jsx';
import { DRIVETRAIN_ASSUMPTIONS } from '../../lib/assumptions.js';
import { AssumptionText } from './AssumptionText.jsx';

export function DrivetrainNotes() {
  return (
    <Section title="Drivetrain research and sources">
      {DRIVETRAIN_ASSUMPTIONS.map((g) => (
        <Tile key={g.title} title={g.title}>
          {g.items.map((t, i) => <p key={i}><AssumptionText text={t} /></p>)}
        </Tile>
      ))}
    </Section>
  );
}

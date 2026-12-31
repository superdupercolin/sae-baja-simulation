// The Resources page's How to section (lib/howto): the common jobs, a tile each, their steps numbered. A step's
// Show me takes the user to what it is about, the way an agent points at things (state/live applyShow): a chart or
// view pulses on its page, a Settings tab or the Compare drawer opens, the Profiles menu opens.
import { Bento, Section, Tile } from '../../components/layout/Bento.jsx';
import { HAS_STUDY } from '../drivetrain/caseStudy.js';
import { DEMO, README } from '../../lib/demo.js';
import { HOWTO } from '../../lib/howto.js';
import { applyShow } from '../../state/live.js';
import { useCompareDrawer, useSettingsDrawer } from '../../state/settingsDrawer.js';
import { RichText } from './Tex.jsx';

const go = (anchor) => { if (location.hash !== `#${anchor}`) location.hash = `#${anchor}`; };

// One step's place (lib/howto `show`)
function showStep(at) {
  if (at.focus) applyShow({ focus: at.focus });
  else if (at.compare) useCompareDrawer.getState().setOpen(true);
  else if (at.menu === 'profiles') document.querySelector('.profiles-button')?.click();
  else if (at.settings) {
    const drawer = useSettingsDrawer.getState();
    drawer.setSection(at.settings); // first, so the page it opens on shows that tab
    if (at.page) go(at.page);
    drawer.setOpen(true);
  } else go(at.section || at.page);
}

export function HowTo() {
  return (
    <Section id="ref-howto" title="How to">
      <p className="ref-lead">The common jobs, a few steps each. <strong>Show me</strong> takes you to the place a step is about.
        {DEMO && <> When you <a href={README}>run the app yourself</a>, you can save and compare whole cars and work with an AI agent.</>}
      </p>
      <Bento className="howto">
        {HOWTO.map((g) => (
          <Tile key={g.id} span={6} id={`howto-${g.id}`} title={g.title} className="howto__guide">
            <p className="howto__when">{g.when}</p>
            <ol className="howto__steps">
              {g.steps.map((s, i) => (
                <li key={i}>
                  <RichText text={s.text} />
                  {s.show && (HAS_STUDY || s.show.focus !== 'drive-case-stress') && <> <button type="button" className="howto__show" aria-label={`Show me ${s.show.label}`} onClick={() => showStep(s.show)}>Show me</button></>}
                </li>
              ))}
            </ol>
          </Tile>
        ))}
      </Bento>
    </Section>
  );
}

// The Assumptions page's Terms section (lib/glossary): every term with what it is and why it matters on dirt, and
// beside the list a picture of the picked one on the car on screen (ConceptView), with its limits and this car's
// numbers. The picture stays in view while the list scrolls.
import { useMemo, useState } from 'react';
import { Bento, Section, Tile } from '../../components/layout/Bento.jsx';
import { KeyValues } from '../../components/ui/display.jsx';
import { useOptMetrics, useRideRollAxis } from '../../hooks/useSuspension.js';
import { AXES } from '../../lib/constants.js';
import { axleGuides, checkDrop, checkRollCamber, checkSag, checkWidth } from '../../lib/checks.js';
import { GLOSSARY, GLOSSARY_SOURCES, TERMS } from '../../lib/glossary.js';
import { useStore } from '../../state/store.js';
import { useFrameState } from '../frame/FramePage.jsx';
import { ConceptView, useDriveModel } from './ConceptView.jsx';
import { RichText } from './Tex.jsx';

// The car on screen as the glossary's numbers read it (lib/glossary `now`)
function useGlossaryCar() {
  const geo = useStore((s) => s.geo), models = useStore((s) => s.models), veh = useStore((s) => s.veh), sims = useStore((s) => s.sims);
  const metF = useOptMetrics('front'), metR = useOptMetrics('rear');
  const ra = useRideRollAxis();
  const drive = useDriveModel();
  const { current, summary, analysis } = useFrameState();
  // the frame's numbers once the solver has answered for this car
  const frame = useMemo(() => (current && summary ? {
    margin: summary.worst === null ? null : summary.members[summary.worst].margin, stiffness: analysis?.twist?.stiffness ?? null,
  } : null), [current, summary, analysis]);
  return useMemo(() => {
    const ok = sims && !sims.error, metrics = { front: metF || {}, rear: metR || {} };
    const values = Object.fromEntries(AXES.map((ax) => [ax, {
      width: checkWidth(geo[ax], models[ax])[0], sag: checkSag(geo[ax], models[ax])[0], steer: models[ax].toeRange, toe: models[ax].sw0.s0.toe,
      drop: ok ? checkDrop(sims, ax)[0] : null, rollCamber: ok ? checkRollCamber(sims, ax)[0] : null,
    }]));
    const guides = Object.fromEntries(AXES.map((ax) => [ax, axleGuides(ax, metrics[ax], ok ? sims.ax[ax].freq : null, veh)]));
    return { values, guides, metrics, sims: ok ? sims : null, veh, rollArm: ra ? ra.arm : null, drive, frame };
  }, [geo, models, veh, sims, metF, metR, ra, drive, frame]);
}

// Narrower than two columns the picture sits above the list: picking a term brings it back into view
const pick = (setId, id) => {
  setId(id);
  if (!window.matchMedia('(max-width: 1099px)').matches) return;
  const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  document.getElementById('term-picture')?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' });
};

export function Glossary() {
  const [id, setId] = useState('camber');
  const t = TERMS.find((x) => x.id === id) || TERMS[0];
  const car = useGlossaryCar();
  const now = useMemo(() => { try { return t.now?.(car) ?? null; } catch { return null; } }, [t, car]);
  return (
    <Section id="ref-terms" title="Terms">
      <p className="ref-lead">What each number on the pages means and why it matters on a dirt car. Pick a term to see it on the car on screen.</p>
      <Bento className="glossary">
        <Tile span={7} title="Glossary" className="glossary__list">
          {GLOSSARY.map((g) => (
            <div className="glossary__group" key={g.group} role="group" aria-labelledby={`terms-${g.group}`}>
              <h4 id={`terms-${g.group}`}>{g.group}</h4>
              <ul>
                {g.terms.map((x) => (
                  <li key={x.id}>
                    <button type="button" className="term" aria-label={x.term} aria-describedby={`term-${x.id}-what term-${x.id}-dirt`} aria-pressed={x.id === t.id} aria-controls="term-picture" onClick={() => pick(setId, x.id)}>
                      <span className="term__name">{x.term}</span>
                      <span className="term__what" id={`term-${x.id}-what`}>{x.what}</span>
                      <span className="term__dirt" id={`term-${x.id}-dirt`}>{x.dirt}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <div className="glossary__sources">
            <h4>Where the limits come from</h4>
            <ul>{GLOSSARY_SOURCES.map((s, i) => <li key={i}><RichText text={s} /></li>)}</ul>
          </div>
        </Tile>
        <Tile span={5} as="figure" id="term-picture" className="concept" title={t.term}
          actions={<a className="concept__ref" href={`#ref-${t.ref}`}>Equations</a>}>
          <div className="concept__view"><ConceptView view={t.view} /></div>
          <figcaption aria-live="polite">
            <KeyValues stacked items={[['Limits', t.limits ? t.limits(car) : 'None: a design choice.'], ...(now ? [['This car', now]] : [])]} />
          </figcaption>
        </Tile>
      </Bento>
    </Section>
  );
}

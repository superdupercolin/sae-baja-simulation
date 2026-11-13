// The Resources page's Terms topic (lib/glossary): every term with what it is and why it matters on dirt, and
// a picture of the picked one on the car on screen (ConceptView), with its limits and this car's numbers. With room
// for two columns (`split`: the page then takes the window under the navbar, assumptions.css "Terms") the list
// scrolls in its own tile beside the picture, which is as tall as the window allows. Without (a phone, a short
// window) the page scrolls and the picture opens in the list, under the picked term. The topic's title heads the
// list's tile, so the list, the picture and the sidebar start on one line.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Tile } from '../../components/layout/Bento.jsx';
import { KeyValues } from '../../components/ui/display.jsx';
import { useOptMetrics, useRideRollAxis } from '../../hooks/useSuspension.js';
import { AXES } from '../../lib/constants.js';
import { axleGuides, checkDrop, checkRollCamber, checkSag, checkWidth } from '../../lib/checks.js';
import { cx } from '../../lib/format.js';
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

// The picked term, kept while the app is open: coming back from a term's equations finds it again
let picked = 'camber';

// split: two columns (the list in its own scrolling tile, the picture beside it), else the picture is in the list
// under its term; footer: what sits under the list (the page's previous / next links)
export function Glossary({ split, footer }) {
  const [id, setId] = useState(picked);
  const t = TERMS.find((x) => x.id === id) || TERMS[0];
  const car = useGlossaryCar();
  const now = useMemo(() => { try { return t.now?.(car) ?? null; } catch { return null; } }, [t, car]);
  const list = useRef(null);
  // two columns: the list opens on the picked term
  useEffect(() => {
    const box = list.current, on = box?.querySelector('[aria-pressed="true"]');
    if (on && box.scrollHeight > box.clientHeight) box.scrollTop = Math.max(0, on.offsetTop - box.clientHeight / 3);
  }, [split]);
  // in the list: the picture leaves its old place and opens under the picked term, so the page is moved to keep that
  // term where it was tapped, then far enough to show the picture
  const tapped = useRef(null);
  const pick = (e, x) => {
    tapped.current = split ? null : { el: e.currentTarget, top: e.currentTarget.getBoundingClientRect().top };
    setId(x);
  };
  useEffect(() => { picked = id; }, [id]);
  useLayoutEffect(() => {
    const was = tapped.current;
    tapped.current = null;
    if (!was) return;
    window.scrollBy(0, was.el.getBoundingClientRect().top - was.top);
    const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.getElementById('term-picture')?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'nearest' });
  }, [id]);
  const picture = (
    <Tile as="figure" id="term-picture" className={cx('concept', !split && 'concept--inline')} title={split ? t.term : undefined} aria-label={split ? undefined : t.term}
      actions={<a className="concept__ref" href={`#ref-${t.ref}`}>Equations</a>}>
      <div className="concept__view"><ConceptView view={t.view} /></div>
      <figcaption aria-live="polite">
        <KeyValues stacked items={[['Limits', t.limits ? t.limits(car) : 'None: a design choice.'], ...(now ? [['This car', now]] : [])]} />
      </figcaption>
    </Tile>
  );
  return (
    <section id="ref-terms" aria-label="Terms" className={cx('section terms', split && 'terms--split')}>
      <Tile flush className="terms__list" title={<h2 className="tile__title-lg">Terms</h2>} infoLabel="Terms"
        hint="What each number on the pages means and why it matters on a dirt car. Pick a term to see it on the car on screen.">
        <div className="terms__scroll" ref={list}>
          {GLOSSARY.map((g) => (
            <div className="glossary__group" key={g.group} role="group" aria-labelledby={`terms-${g.group}`}>
              <h3 id={`terms-${g.group}`}>{g.group}</h3>
              <ul>
                {g.terms.map((x) => (
                  <li key={x.id}>
                    <button type="button" className="term" aria-label={x.term} aria-describedby={`term-${x.id}-what term-${x.id}-dirt`} aria-pressed={x.id === t.id} aria-controls="term-picture" onClick={(e) => pick(e, x.id)}>
                      <span className="term__name">{x.term}</span>
                      <span className="term__what" id={`term-${x.id}-what`}>{x.what}</span>
                      <span className="term__dirt" id={`term-${x.id}-dirt`}>{x.dirt}</span>
                    </button>
                    {!split && x.id === t.id && picture}
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <div className="glossary__sources">
            <h3>Where the limits come from</h3>
            <ul>{GLOSSARY_SOURCES.map((s, i) => <li key={i}><RichText text={s} /></li>)}</ul>
          </div>
        </div>
      </Tile>
      {split && picture}
      {footer}
    </section>
  );
}

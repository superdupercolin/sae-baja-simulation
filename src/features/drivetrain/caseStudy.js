// The gearbox case's saved stress study, if this build has one: its two files in src/assets/gearbox-stress, fetched the
// first time the section comes near the screen and kept for the next visit. No files, no section.
import { useEffect, useState } from 'react';
import { readStudy } from '../../lib/caseStress/study.js';

const files = import.meta.glob('../../assets/gearbox-stress/*.{json,bin}', { query: '?url&no-inline', import: 'default', eager: true });
const urlOf = (name) => files[`../../assets/gearbox-stress/${name}`];
export const HAS_STUDY = !!(urlOf('study.json') && urlOf('surface.bin'));

async function get(name) {
  const answer = await fetch(urlOf(name));
  if (!answer.ok) throw new Error(`The saved case study didn't load (${answer.status}).`);
  return answer;
}
// The numbers need only study.json. The surface, with the three.js code that reads it, comes after, and only to a browser
// whose viewport can draw (useSurface), so a browser that can't draw it downloads none of it and a surface that won't
// read leaves the numbers standing.
let facts, drawing;
const readFacts = () => (facts ??= get('study.json').then((r) => r.json()).then(readStudy).catch((error) => { facts = undefined; throw error; }));
const readDrawing = (study) => (drawing ??= Promise.all([import('../../lib/caseStress/surface.js'), get('surface.bin').then((r) => r.arrayBuffer())])
  .then(([{ cutFaces, openStudy, picker }, buffer]) => ({ ...openStudy(study, buffer), cutFaces, picker }))
  .catch((error) => { drawing = undefined; throw error; }));

// Whether an element has come within a little of the window; once it has, it stays so.
export function useNear(ref) {
  const [near, setNear] = useState(false);
  useEffect(() => {
    const watch = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) { setNear(true); watch.disconnect(); } }, { rootMargin: '200px 0px' });
    watch.observe(ref.current);
    return () => watch.disconnect();
  }, [ref]);
  return near;
}

// { study } once study.json has loaded, or { error }; {} until then.
export function useCaseStudy(near) {
  const [state, setState] = useState({});
  useEffect(() => {
    if (!near) return undefined;
    let current = true;
    readFacts().then((study) => { if (current) setState({ study }); }, (error) => { if (current) setState({ error: error.message }); });
    return () => { current = false; };
  }, [near]);
  return state;
}

// { surface, cutFaces, picker } once the surface has loaded, or { error }; {} until then, and while it isn't wanted.
export function useSurface(study, wanted) {
  const [state, setState] = useState({});
  useEffect(() => {
    if (!wanted || !study) return undefined;
    let current = true;
    readDrawing(study).then((found) => { if (current) setState(found); }, (error) => { if (current) setState({ error: error.message }); });
    return () => { current = false; };
  }, [wanted, study]);
  return state;
}

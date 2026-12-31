// The gearbox case's saved stress study, if this build has one: its two files in src/assets/gearbox-stress, fetched the
// first time the section comes near the screen and kept for the next visit. No files, no section.
import { useEffect, useState } from 'react';

const files = import.meta.glob('../../assets/gearbox-stress/*.{json,bin}', { query: '?url&no-inline', import: 'default', eager: true });
const urlOf = (name) => files[`../../assets/gearbox-stress/${name}`];
export const HAS_STUDY = !!(urlOf('study.json') && urlOf('surface.bin'));

async function get(name) {
  const answer = await fetch(urlOf(name));
  if (!answer.ok) throw new Error(`The saved case study didn't load (${answer.status}).`);
  return answer;
}
async function load() {
  const [{ cutFaces, openStudy, picker }, raw, buffer] = await Promise.all([
    import('../../lib/caseStress/surface.js'), get('study.json').then((r) => r.json()), get('surface.bin').then((r) => r.arrayBuffer()),
  ]);
  return { ...openStudy(raw, buffer), cutFaces, picker };
}
let opened;
const open = () => (opened ??= load().catch((error) => { opened = undefined; throw error; }));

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

// { study, surface, cutFaces, picker } once loaded, or { error }; {} until then.
export function useCaseStudy(near) {
  const [state, setState] = useState({});
  useEffect(() => {
    if (!near) return undefined;
    let current = true;
    open().then((found) => { if (current) setState(found); }, (error) => { if (current) setState({ error: error.message }); });
    return () => { current = false; };
  }, [near]);
  return state;
}

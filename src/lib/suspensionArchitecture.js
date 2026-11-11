// The architecture discriminator is optional only for legacy A-arm data. Unknown values never become A-arms.
export const ARCHITECTURES = Object.freeze({
  aarm: Object.freeze({ label: 'Double A-arm', points: ['lcaF', 'lcaR', 'ucaF', 'ucaR', 'lbj', 'ubj', 'tri', 'tro', 'shkL', 'shkU'] }),
  'trailing-links': Object.freeze({ label: 'Trailing arm with lateral links', points: ['pivot', 'link1I', 'link1O', 'link2I', 'link2O', 'shkL', 'shkU'] }),
});

export function architectureOf(g) {
  const arch = g?.arch === undefined ? 'aarm' : g.arch;
  if (!Object.hasOwn(ARCHITECTURES, arch)) throw new Error(`Unknown suspension architecture: ${String(arch)}.`);
  return arch;
}

export const pointKeys = (g) => ARCHITECTURES[architectureOf(g)].points;
// A linked trailing arm's hardpoints, by name (the A-arm's are lib/constants HARDPOINTS)
export const TRAILING_POINTS = [
  ['pivot', 'Trailing arm, chassis joint'], ['link1I', 'Lateral link 1, inner (frame)'], ['link1O', 'Lateral link 1, outer (arm)'],
  ['link2I', 'Lateral link 2, inner (frame)'], ['link2O', 'Lateral link 2, outer (arm)'], ['shkL', 'Shock, lower eye (on arm)'], ['shkU', 'Shock, upper eye (frame)'],
];

// The pages edit A-arm designs only: a trailing-arm design is compared, studied and saved as a profile (Compare,
// the charts, agents) but never put on the pages (the store) or in the legacy localStorage keys.
export function assertAppDesign(g, axle) {
  if (architectureOf(g) !== 'aarm') throw new Error(`the ${axle || 'selected'} suspension is a trailing arm: compare it (Compare, the charts), but the pages can't load or edit one yet.`);
}

export function assertDesignAxle(g, axle) {
  if (axle && !['front', 'rear'].includes(axle)) throw new Error('Axle must be front or rear.');
  if (axle === 'front' && architectureOf(g) === 'trailing-links') throw new Error('Trailing arms with lateral links are supported on the rear axle only.');
}

// Adapt the editor/file hardpoint dictionary to the standalone engine's assembled-pose contract.
export function trailingInput(g) {
  const P = g.pts;
  return { pivot: P.pivot, wc: g.wc, shkL: P.shkL, shkU: P.shkU,
    links: [{ inner: P.link1I, outer: P.link1O }, { inner: P.link2I, outer: P.link2O }],
    shock: g.shock, tireDia: g.tireDia, staticCamber: g.staticCamber, staticToe: g.staticToe };
}

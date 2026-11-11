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

// Temporary release boundary: engine/schema support does not imply that the live editor/optimizer supports it.
// Do not write experimental designs to the legacy localStorage keys or the shared profile database.
export function assertAppDesign(g, axle) {
  if (architectureOf(g) !== 'aarm') throw new Error(`The ${axle || 'selected'} trailing-arm design is supported by the engine but not yet by the live editor or shared profiles. Keep it as a version 2 design file.`);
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

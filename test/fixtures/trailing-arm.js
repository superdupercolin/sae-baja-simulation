// Illustrative engine fixture, NOT a packaged or strength-validated vehicle design.
export const trailingArm = {
  pivot: [22, 21, 12], wc: [0, 27, 11.5],
  links: [
    { inner: [-1, 7, 10], outer: [-1, 25, 8] },
    { inner: [2, 9, 18], outer: [2, 24, 17] },
  ],
  shkL: [10, 23, 11], shkU: [12, 19, 27.8],
  shock: { ext: 20.06, stroke: 5.65 }, tireDia: 23, staticCamber: -1, staticToe: 0.5,
};

// Exactly soluble fixture: both link inner ends lie on a transverse rotation axis through the pivot.
// This is a linked mechanism with independent constraints, not an added physical hinge.
export const circularArm = {
  pivot: [0, 0, 12], wc: [-20, 5, 12],
  links: [
    { inner: [0, -8, 12], outer: [-18, 4, 9] },
    { inner: [0, -10, 12], outer: [-17, 6, 16] },
  ],
  shkL: [-10, 3, 12], shkU: [-10, 3, 30],
  shock: { ext: 30, stroke: 25 }, tireDia: 24, staticCamber: 0, staticToe: 0,
};

// Versioned application/file shape: named hardpoints, with tires supplied by the vehicle when persisted.
export const trailingDesign = {
  arch: 'trailing-links',
  pts: {
    pivot: [...trailingArm.pivot], link1I: [...trailingArm.links[0].inner], link1O: [...trailingArm.links[0].outer],
    link2I: [...trailingArm.links[1].inner], link2O: [...trailingArm.links[1].outer],
    shkL: [...trailingArm.shkL], shkU: [...trailingArm.shkU],
  },
  wc: [...trailingArm.wc], staticCamber: trailingArm.staticCamber, staticToe: trailingArm.staticToe,
  shock: { ...trailingArm.shock }, shockId: 'custom', sagTarget: 30,
  tireDia: 23, tireW: 8, rimDia: 10, prog: 1.6, zetaC: 0.3, zetaR: 0.6,
};

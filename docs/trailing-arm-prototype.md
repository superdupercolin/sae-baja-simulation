# Linked trailing-arm engine prototype

This is the first implementation slice of [the delivery plan](trailing-arm-plan.md), informed by [the Opus review](trailing-arm-review.md). It proves a mechanism and numerical interface independently of the application. It does not yet enable a rear suspension option in the UI.

## Mechanism and assumptions

Each side has one rigid trailing-arm/carrier body, a spherical chassis joint, two lateral links with spherical joints at both ends, and a direct-mounted shock. The hub carrier does not articulate separately from the arm. Wheel spin is outside the suspension pose solve.

```mermaid
flowchart LR
  C[Chassis] --- P[Spherical front joint]
  P --- A[Rigid trailing arm and wheel carrier]
  C --- L1[Lateral link 1: spherical ends]
  C --- L2[Lateral link 2: spherical ends]
  L1 --- A
  L2 --- A
  C --- S[Shock]
  S --- A
  A --- W[Wheel center and spin axis]
```

The front joint removes three of the carrier's six degrees of freedom. Each lateral link contributes one independent distance constraint, leaving one suspension degree of freedom. The shock supplies force and stroke limits, not a fixed-length kinematic constraint. A half shaft must accommodate plunge; the prototype does not add a fixed-length axle constraint.

This is an ideal rigid mechanism. Real joint articulation, collision envelopes, differential location, CV angle/plunge, material strength, and chassis packaging have not been validated. The front spherical joint is not a fixed hinge.

## Input contract

`src/engine/trailingArm.js` exports `prepare`, `solveAtTravel`, `trace`, `sweep`, `carry`, `geometryFacts`, and `solveLoads`. Units and signs match the existing engine: inches, pounds, degrees; X forward, Y left, Z up; positive wheel travel is bump; negative camber is top inward; positive toe is toe-in. The solver models the left corner only.

The input defines an assembled ride pose:

| Input | Meaning |
| --- | --- |
| `pivot` | Spherical chassis joint, XYZ |
| `wc` | Ride-height wheel center, XYZ |
| `links[0..1].inner` | Fixed lateral-link chassis attachment, XYZ |
| `links[0..1].outer` | Attachment rigidly fixed to the arm/carrier, XYZ |
| `shkL` | Shock eye rigidly fixed to the arm, XYZ |
| `shkU` | Fixed chassis shock eye, XYZ |
| `shock.ext`, `shock.stroke` | Maximum eye-to-eye length and available stroke |
| `tireDia` | Unloaded tire diameter |
| `staticCamber`, `staticToe` | Ride alignment |

Link lengths are derived from the assembled ride pose; they are not independently adjustable constraints in this prototype. `prepare` owns a copy of the input and throws a `TrailingArmError` with a reason when the input or ride pose is invalid. Prepared models and returned states should be treated as read-only.

```js
import { prepare, solveAtTravel, sweep } from '../src/engine/trailingArm.js';
import { trailingArm } from '../test/fixtures/trailing-arm.js';

const model = prepare(trailingArm);
const result = solveAtTravel(model, 3); // three inches of bump
if (result.ok) console.log(result.state.wc, result.state.mr);
else console.log(result.reason, result.lastState);

const curve = sweep(model, { min: -6, max: 6, step: 0.25 });
console.log(curve.lim); // first stop in each direction, with a reason
```

The fixture import is for development/testing, not an application default.

## Solver and numerical gates

Wheel-center travel is the public coordinate. The internal orientation is a unit quaternion. Starting from the ride pose, the solver predicts local motion and corrects two link-length residuals and wheel height with an analytic 3×3 Jacobian. A bounded line search and adaptive continuation reduce steps near difficult poses.

For a link attached at `a`, with unit direction `u` and chassis joint `p`, the instantaneous constraint is `((a − p) × u) · omega = 0`. The cross product of the two link moment directions gives the instantaneous axis. This is the mechanism-specific application of velocity constraints and Jacobian statics described by [Northwestern's Modern Robotics, constrained dynamics](https://modernrobotics.northwestern.edu/nu-gm-book-resource/8-7-constrained-dynamics/) and [velocity kinematics and statics](https://modernrobotics.northwestern.edu/nu-gm-book-resource/velocity-kinematics-and-statics/).

The production solver uses:

- At most 0.25 in per continuation step, with reduction down to 1e-6 in on failure.
- Constraint residual tolerance of 1e-11 in.
- Dimensionless lateral-constraint conditioning threshold of 1e-7.
- Wheel-height coordinate conditioning threshold of 1e-5, to reject nearly horizontal wheel velocity before height inversion loses accuracy.
- A signed Jacobian branch check and a maximum accepted orientation increment of 0.1 rad.

These are numerical thresholds, not component safety factors or universal convergence guarantees. A step that cannot be solved is reported as such; nonconvergence is not proof that no physical configuration exists.

Failure reasons distinguish invalid inputs, globally unreachable wheel height, singular linkage geometry, a wheel-height turning point, lost branch, nonconvergence, tire orientation degeneracy, and either shock stop. A sweep's `search-bound` explicitly means that the requested search ended before a modeled physical stop. Joint misalignment and CV limits are not included yet, so a shock-bounded sweep is not a certification of physically usable travel.

## Geometry and load outputs

Solved poses contain the wheel center and axis, camber/toe, both link endpoints, shock eyes/length, travel, quaternion, instantaneous angular velocity per inch of travel, analytic motion ratio, and a conditioning measure. `carry` transforms any point fixed to the carrier.

`geometryFacts` reports a roll-center height for a mirrored axle at equal left/right travel. It uses the velocity of the instantaneous contact point **carried with the rigid carrier**, not the derivative of the tire's lowest-point locus. A degenerate front-view velocity returns `null`. Unequal-wheel-travel roll-center construction remains integration work.

The anti-squat readout is explicitly the existing app's wheel-center-path convention for inboard drive: `−(dx/dz) × wheelbase / cgHeight × 100`. It requires positive wheelbase and CG height; otherwise it returns `null`. It is a geometry readout, not an anti-squat force or jacking term added to the vehicle dynamics.

`solveLoads` accepts forces at explicit solved-world-coordinate application points and an optional free moment. It solves three chassis-joint reactions, two axial link forces, and one shock force from six equilibrium equations. All returned vectors act on the moving arm/carrier assembly; axial forces are positive in tension, while `shockCompression` is positive in compression.

The caller must explicitly supply tire forces, unsprung weight and its application point, and any drive/brake torque. The function does not assume a brake location or silently equate tire contact-patch force with hub force. A force shifted between contact patch and hub must include the corresponding moment. The zero-shock-leverage case returns `singular-load` rather than an infinite reaction.

## Evidence and remaining gates

Run `node --test test/trailing-arm.test.js` for the targeted checks:

- Rigid-body distances and link lengths within 1e-9 in throughout the sweep.
- Agreement within 1e-8 in with a separately implemented Euler-angle solver using finite-difference derivatives and Cramer's rule.
- Agreement within 1e-8 in with exact circular motion for a transverse-axis fixture.
- Analytic motion ratio within 1e-7 of a central difference.
- Contact/wheel velocities and derived geometry readouts checked against independent displacement differences.
- Forward/reverse continuation returns the same poses within 1e-8 in.
- Shock-stop location within 1e-6 in of its eye-to-eye limit, including oversized sweep requests.
- Force residuals within 1e-8 lb and moment residuals within 1e-8 lb in for vertical, lateral, longitudinal and combined loads.
- Shock force within 0.01 lb of virtual work using the independent Euler solver.
- Explicit failures for malformed, singular, near-singular, unreachable, turning-point and zero-shock-leverage cases.

The illustrative nonplanar fixture currently yields about 11.13 in total shock-bounded travel, ride motion ratio 0.505, and symmetric ride roll-center height 4.04 in. Its toe curve is illustrative, not optimized. These numbers describe the fixture, not the team's vehicle.

Milestone 1 remains open for real component dimensions, mounting geometry, joint articulation, CV constraints, and packaging. Milestone 2 now has independent numerical validation; CAD correlation of representative real geometry is still outstanding. No existing app solver, simulation, profile schema, or default has been replaced.

Before UI integration, settle the architecture discriminator/version and non-destructive rollback behavior, map the application onto a common pose/sweep interface, and define capability handling for metrics and optimization. Preserve missing-architecture legacy data as A-arm; never merge dissimilar hardpoint dictionaries.

## Verification recorded on 2026-11-11

- `node --test test/trailing-arm.test.js`: 12 passed.
- `npm test`: 183 passed. The first sandboxed run could not bind localhost ports for the HTTP integration tests; the rerun with local server access passed.
- `npm run lint`: passed.
- `npm run build`: passed, with the existing large-bundle advisory; this engine is not imported into the browser bundle yet.
- Browser end-to-end tests were not run for this isolated engine slice; no browser flow changed. The full merge gate has not been run and no commit or push was made.

The code has not been independently reviewed by Claude; the existing Claude review covers the earlier plan only.

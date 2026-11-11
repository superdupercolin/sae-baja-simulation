# Rear trailing arm with lateral links: delivery plan

Status (2026-11-11): the engine prototype is implemented and independently tested (see [the prototype specification and evidence](trailing-arm-prototype.md)). A trailing-arm rear now works as a **trade-off**: a saved profile with one is compared (Compare drawer, every chart's comparison, a dashed 3D ghost), simulated in every test, checked and studied by agents (evaluate, compare, sweep, optimize_car with point paths), with its own rows (layout, front joint tilt, member loads) and the A-arm-only rows empty. The pages can't load or edit one yet (milestone 3's editor and drawings), and the Optimize tab's search is the A-arm's. Real component packaging and CAD correlation remain open; the six-milestone feature is not complete.

## Objective and scope

Add a rear trailing-arm suspension with separate lateral links to the Baja suspension design tool. The new architecture must eventually work across geometry editing, drawings, travel curves, vehicle simulations, load analysis, saved designs/profiles, comparisons, optimization, and agent/API workflows.

The front retains its existing double A-arm model. The new rear work covers one linked trailing-arm architecture only; pure rigid trailing-arm and standalone semi-trailing-arm variants are not part of this delivery. Preserve compatibility with existing double A-arm designs and saved profiles rather than silently converting them.

Planning assumptions come from the repository defaults: 600 lb including driver, 62 in wheelbase, 23 in tires, and approximately 12 in rear travel. These are representative defaults, not confirmed dimensions of the team's actual vehicle.

## Milestone 1: define the exact mechanism

Proposed starting mechanism, per side:

- One rigid trailing-arm and wheel-carrier assembly.
- One spherical joint connecting the front of the arm to the chassis.
- Two lateral links, each with spherical joints at both ends.
- A shock mounted directly between the arm and chassis.
- Mirrored left and right geometry.

The front joint and two lateral links collectively control wheel position and orientation. Do not add a separate toe link by default. This is not a rigid arm rotating about a fixed hinge axis with extra links attached.

If the intended wheel carrier articulates separately from the trailing arm, resolve that before implementing the solver: it changes the mechanism and its constraints.

**Deliverables**

- A labeled mechanism diagram showing rigid bodies, joints, and link connections.
- A hardpoint list with coordinate and sign conventions.
- One representative starting geometry and its intended bump/droop range.
- A decision on automated CV articulation/plunge checks and the required drivetrain inputs.

**Acceptance gate**

The mechanism has exactly one suspension degree of freedom away from singular configurations. Its intended chassis, hub, shock, and axle packaging is plausible. Required inputs and joint types are explicit.

## Milestone 2: prove the kinematics independently

Build a solver separately from the UI. It must return:

- Wheel position, orientation, camber, and toe.
- Shock length and motion ratio.
- Bump/droop limits and the reason for each limit.
- Fore/aft and lateral wheel displacement.
- Explicit failures for impossible or singular geometry.

**Acceptance gate**

- Link lengths remain constant throughout the travel sweep.
- The trailing-arm/carrier assembly remains rigid.
- The solution stays on the intended assembly branch without discontinuous jumps.
- Motion ratio agrees with an independent numerical check.
- Selected poses agree with CAD or a separately formulated calculation.
- Invalid geometry fails clearly rather than returning plausible-looking results.

This is the main technical uncertainty. Complete this gate before treating the remaining integration work as predictable or committing to a firm schedule.

**Prototype progress (2026-11-11):** `src/engine/trailingArm.js` now implements wheel-travel-based pose solving, adaptive continuation, typed failures, shock-limited sweeps, instantaneous geometry readouts, and explicit-force equilibrium. `test/trailing-arm.test.js` checks a nonplanar fixture against an independent pose formulation and a special-case fixture against exact circular motion. The common application interface must build on this contract; it must not expose an artificial lower-arm angle for this architecture. The vertical-load prototype was pulled forward from milestone 5 to independently check virtual work. This does not complete the real-vehicle validation gate.

## Milestone 3: deliver an editable rear design

Introduce a common suspension-model interface so consumers request wheel states or drawable members without assuming upper and lower A-arms. Connect the new solver to:

- Rear architecture selection and appropriate hardpoint inputs.
- Point dragging and selection.
- 2D and 3D drawings.
- Travel curves and shock settings.
- Undo/redo.
- Saved designs, profiles, and import/export.

**Acceptance gate**

A user can create, edit, save, reload, and animate a trailing-arm design through its full travel. Existing saved profiles still load correctly. Unsupported calculations show an explicit unavailable state rather than running A-arm formulas or reporting fabricated zeros.

This is the first usable milestone. It is an intermediate release, not completion of the full feature.

## Milestone 4: integrate simulation and design checks

Feed the new geometry and shock curves into the existing spring/damper and vehicle simulations. Implement or adapt:

- Roll-center and roll-axis calculations.
- Width, ground clearance, shock travel, and geometry checks.
- Simulation playback.
- Appropriate anti-squat reporting.

The simulation layer already consumes wheel-travel, shock-length, and motion-ratio tables. Reuse that machinery where its assumptions hold, while replacing direct A-arm geometry dependencies.

Displaying anti-squat geometry and modeling its effects on vehicle dynamics are distinct capabilities. State which is supported; do not imply a geometry readout adds those effects to the dynamic equations.

**Acceptance gate**

Static, bump, roll, drop, corner, brake, acceleration, and hill scenarios run with the new rear. They use its actual geometry and shock curves and produce finite, consistent results. Invalid or unsupported calculations remain explicit. Existing A-arm behavior retains its regression coverage.

## Milestone 5: add trustworthy loads

Implement equilibrium for the rigid trailing-arm assembly, lateral links, shock, and chassis joint. Update member naming, load tables, load ranges, and force diagrams for this architecture.

**Acceptance gate**

- Reactions balance applied forces and moments.
- Vertical-load shock force agrees with virtual work.
- Tests cover representative vertical, braking/drive, lateral, and combined loading cases.
- Singular or unsolvable load cases are reported explicitly.

The output is joint and member loading. Arm bending stresses, weld sizing, and fatigue life require additional structural modeling and are not implied by these results.

Milestone 5 delivers manual design and simulation with load analysis.

## Milestone 6: complete optimization and comparison

Add architecture-specific optimizer variables and constraints, comparison handling, and agent/API support. Audit hardpoint differences and metrics when comparing unlike rear architectures.

**Acceptance gate**

- Optimized results remain valid mechanisms.
- Candidates use the same checks as manually edited designs.
- Preview and discard work without changing the saved design.
- Apply is one undoable edit.
- Editing the source design invalidates stale candidates.
- Saved profiles and agent/API workflows retain the architecture and its inputs.
- Comparisons do not equate unrelated hardpoints or treat unsupported metrics as zero.

## Repository integration map

This is a starting map, not an exhaustive file list:

| Area | Existing modules to inspect or adapt |
| --- | --- |
| Kinematics and model interface | `src/engine/kin.js`, `src/lib/geometry.js` |
| Defaults and design schemas | `src/lib/constants.js`, `src/lib/designs.js`, `src/lib/profiles.js` |
| Editing and persistence | `src/lib/editPoints.js`, `src/state/store.js`, `src/features/geometry/` |
| Drawings | `src/lib/draw/frontView.js`, `sideView.js`, `cornerSide.js`, `scene3d.js`, `loadsDiagram.js` |
| Simulation and playback | `src/lib/sims.js`, `src/lib/scenarioResults.js`, `src/engine/simcore.js`, `src/engine/response.js` |
| Loads | `src/engine/loads.js`, `src/features/loads/LinkLoads.jsx` |
| Checks and optimization | `src/lib/checks.js`, `src/engine/optcore.js`, `src/lib/optimizer.js`, `src/lib/carOptimizer.js` |
| Comparisons and agent workflows | `src/lib/compare.js`, `src/lib/evaluate.js`, `server/study.js`, `server/mcp.js` |
| Worker reconstruction | `src/workers/driveAnalysis.js`, `server/optimize-worker.js`, `server/car-optimize-worker.js` |
| Documentation and validation | `src/lib/assumptions.js`, `test/physics.test.js`, existing regression tests and `e2e/` |

Keep equations in engine/lib modules, derived state computed once, and design edits on the existing undoable store path. Update assumptions and reference material as calculations change.

## Release and validation strategy

Implement in milestone order. Each milestone needs a reviewable change and evidence that its gate passes before dependent work proceeds.

- Prove mechanics with independent constraint, motion, and equilibrium checks rather than only stored expected numbers.
- Exercise save/load migrations and preservation of existing A-arm profiles.
- Add end-to-end coverage for architecture selection, editing, undo, persistence, and applicable playback/optimization flows.
- Run appropriate lint, unit/integration, build, and end-to-end checks for each implementation change; complete the repository merge gate before delivery.
- An intermediate release must handle unsupported capabilities consistently across UI, simulations, comparisons, and APIs.

Full delivery means milestones 1–6 are complete. A geometry-only demonstration does not satisfy the complete objective.

## Exclusions and open decisions

Excluded from the initial delivery:

- Automatic choice or optimization of suspension architecture.
- Additional new rear suspension architectures.
- Structural FEA, weld sizing, and fatigue analysis.
- Bushing compliance.
- A new tire model.

CV articulation and plunge remain required physical-design checks. Automating them needs differential-output locations and actual joint limits; decide their software scope in milestone 1.

Resolve in milestone 1:

1. Confirm the rigid carrier/arm arrangement and exact joint topology.
2. Confirm target travel, packaging envelope, and actual component dimensions.
3. Define the joint articulation and travel-stop assumptions.
4. Decide automated CV-check scope and required inputs.
5. Define initial-release selection/default behavior while preserving existing A-arm data.

## Schedule confidence

The earlier estimate of 3–5 weeks for full support is provisional, assuming one developer familiar with the repository and the current simulation fidelity. It is not a delivery commitment. Re-estimate after milestone 2 using the proven solver and an audited list of integration dependencies.

The mechanism diagram, engine contract, numerical tolerances, and test evidence are now recorded in [the prototype specification](trailing-arm-prototype.md). The next integration decisions are the design discriminator/version and rollback policy, capability handling, and actual joint/CV/brake packaging inputs. Treat the former 3–5 week estimate as unvalidated; the review considers it optimistic for full integration.

## Requested independent review

Reviewer requested: Claude Opus, high effort, through the installed Claude Code CLI.

Status: completed on 2026-11-11 after the user explicitly authorized sending this plan and relevant source/tests to Anthropic. The CLI reported model `claude-opus-5-5`; the requested effort was `high`. See [Claude's full review](trailing-arm-review.md). The review was read-only. Its engine-interface, numerical-validation and early vertical-load recommendations are addressed in the prototype; migration, rollback, integration sequencing and physical packaging decisions remain open. The prototype itself has not received that independent review.

Requested review coverage: mechanism topology, solver feasibility, branch/singularity handling, validation gates, load equilibrium, roll-center and anti-squat assumptions, simulation limitations, data migration, UI/API/optimizer/worker dependencies, release sequencing, and schedule risk. The report identifies which sources were inspected and distinguishes verified code findings from engineering inferences and unresolved decisions.

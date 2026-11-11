<!-- Review provenance
Reviewer: Anthropic Claude Opus via Claude Code CLI
Requested model: opus
Reported model: claude-opus-5-5
Requested effort: high
Date: 2026-11-11
Repository access: Read, Glob, Grep only; no shell, editing, or delegated agents
User explicitly authorized sending the plan and relevant source/tests to Anthropic.
Report below is the returned reviewer text, preserved without substantive edits.
-->

# Review: rear trailing-arm delivery plan (`docs/trailing-arm-plan.md`)

**Scope.** This is a read-only review of the plan against the repository on branch `agent-focus`. I read the plan, `CLAUDE.md`, the kinematics, loads, simulation, optimizer and response engines, the geometry, design, profile and simulation libraries, the store's design loading, and `test/physics.test.js`. I did not read the server worker sources, the drawing modules or the e2e specs; claims about them come from `CLAUDE.md`. No code was run. This is a plan review, not engineering validation.

**Labels.** **[Code]** means verified in source. **[Inference]** means engineering reasoning that was not checked numerically. **[Decision]** means something unresolved that the plan must settle.

---

## Overall verdict

**Conditionally ready.** Milestones 1 and 2 can start now as an engine-only slice. Integration work (milestone 3 onward) and the schedule are not ready to commit to.

The topology is sound and the gates are pointed at the right risks. But the plan postpones three decisions to milestone 3 or later that change what milestone 2 must produce:

- the motion coordinate and model interface
- how saved data identifies its architecture and survives a rollback
- the path that reacts drive and brake torque

---

## Mechanism topology and degrees of freedom (plan §M1)

**[Inference]** The proposed mechanism has one degree of freedom: one rigid body (6) minus a spherical joint (3) minus two spherical-spherical links (1 each) = 1. Each link also spins freely about its own axis, which doesn't matter. The plan is right to exclude a fixed hinge plus extra links, which would be over-constrained.

Because the front joint is fixed, every motion is a pure rotation about its center S. That gives a closed-form instantaneous axis:

- ω is parallel to m₁ × m₂, where mᵢ = (aᵢ − S) × uᵢ is each link line's moment about S.
- The mechanism is singular when m₁ ∥ m₂: both link lines lie in one plane through S, or one link line passes through S.

The plan says "away from singular configurations" but never states this condition. It should, because it gives:

- a numeric conditioning measure (|m₁ × m₂| normalized)
- named singular test fixtures
- an analytic, independent check of motion ratio, roll center and anti-squat

**[Decision]** A half shaft of fixed length would become a third constraint and leave the mechanism with zero degrees of freedom. Milestone 1 must state that the CV joints plunge. Otherwise the 1-DOF claim depends on an unstated assumption.

---

## Findings by severity

### High

**H1. No motion coordinate or model contract before the solver is built (§M2, §M3).**
**[Code]** The whole app is driven by the lower A-arm's rotation angle `theta`:
- `src/engine/kin.js:110-113`, `:157-183`
- `src/lib/geometry.js:116-153` (`thetaAt` assumes travel rises steadily with theta)
- `src/lib/sims.js:48`, `:136`
- `src/engine/optcore.js:24-67` (scans theta up to 75°)

Corner states carry A-arm keys (`mirrorState`, `geometry.js:52-58`). The plan only introduces a "common suspension-model interface" in milestone 3. If milestone 2 is built without that contract, it will need rework.

*Amendment:* in milestone 2, define the interface: `prepare`, `solveAtTravel(t)`, `sweep`, limits with reasons, and a generic list of drawable members. Use wheel travel (or arc length) as the public coordinate and keep any angle internal. Add a gate requiring travel to rise steadily with that coordinate over the design range.

**H2. Saved data has no architecture field, and rollback is not covered (§M3, "Release and validation").**
**[Code]**
- `readDesign` requires all ten A-arm points and merges the file onto `base` (`src/lib/designs.js:6`, `:21-35`). Loading a design of one architecture over the other would produce a mix of both point sets.
- `readProfile` runs `readDesign` for both axles (`src/lib/profiles.js:37-39`), and the server validates with the same reader (`server/profiles.js:19`).
- `readProfileEntry` silently drops any profile that fails to read (`profiles.js:50-52`).
- On startup, the store silently falls back to the defaults if the saved design doesn't assemble (`src/state/store.js:43-56`).
- `pointMoves` would throw on designs with different keys (`designs.js:64-66`, `b.map` on `undefined`). That function feeds Compare and the agents' change summaries.

**[Inference]** After a rollback to an older build, a trailing-arm design in localStorage would be replaced by the defaults, probably permanently at the next save. Saved trailing-arm profiles would disappear from the list without being deleted.

*Amendment:* add `arch` to each design, with a missing field meaning `aarm`. Make reading, writing and file/profile versions architecture-aware. Specify how two unlike architectures are compared and what `pointMoves` does with them. Add rollback behavior to milestone 3's gate: either a feature flag, or trailing-arm designs stay out of the shared profiles until the format is stable.

**H3. Drive and brake reaction path is undefined, and the repo is already inconsistent (§M4 anti-squat, §M5).**
**[Code]** The model reference contradicts itself:
- `assumptions.js:211`: anti-squat assumes inboard drive with the force at the wheel center (implemented at `optcore.js:146-147`).
- `assumptions.js:482`: link loads put drive and brake forces at the contact patch, as for outboard brakes.

`loads.js:36` applies the moment `cp × F`, and `sims.js:135` builds the driving force on that basis.

**[Inference]** On a rigid trailing arm the carrier pitches with the arm, so wheel-center and contact-patch reactions differ by roughly the tire radius times the arm's pitch rotation. That difference sets anti-squat and anti-lift and dominates arm and joint loads under drive and braking.

*Amendment:* make it a milestone 1 decision: inboard or outboard rear brakes, a chassis-mounted differential, and plunging half shafts. Milestone 5 must then use one consistent force path, and both the anti-squat readout and the loads must follow it.

### Medium

**M1. The current roll-center method cannot be reused (§M4).**
**[Code]** `rollCenter` intersects arm-plane lines built from A-arm pivot keys (`geometry.js:38-65`). There are no arm planes here. A velocity-based check already exists in tests (`test/physics.test.js:42-48`).

**[Code]** `rcAtSim` returns `0` when the solve fails (`sims.js:49`, `:51`). That is exactly the "fabricated zero" the plan forbids.

*Amendment:* compute the roll center from the instantaneous axis or contact-patch velocity, and fix `rcAtSim` so a failure is explicit.

**M2. The plan doesn't say what the dynamic simulations leave out (§M4).**
**[Code]**
- Pitch uses `v.W·cgh·a` with no anti-squat or anti-dive term (`src/engine/response.js:41`).
- Wheel fore/aft positions and track are fixed (`response.js:12`, `:15`; `sims.js:53`).

**[Inference]** Total load transfer will be right, but squat attitude, wheelbase change and jacking will not. The milestone 4 gate wording "use its actual geometry" could be read as more than this.

*Amendment:* list these exclusions in the milestone 4 gate and in `assumptions.js`.

**M3. Branch and singularity handling: don't copy the existing pattern (§M2).**
**[Code]** `kin.js:119` and `:132` fall back to `solsU[0]` / `solsT[0]` when the branch test fails. `travelLimits` labels any solve failure `'geometry'` (`kin.js:166`).

*Amendment:* use continuation from the ride-height pose with step control. Check branch identity with a signed invariant. Fail with typed reasons: unreachable, singular, branch lost, joint limit. Require that sweeping forward and then backward gives the same poses.

**M4. The milestone 2 gates have no numbers.**
*Amendment:* state tolerances:
- link-length error ≤ 1e-9 in (as `physics.test.js:61`)
- virtual-work shock force within 0.01 lb (as `physics.test.js:108`)
- motion ratio against the analytic axis within a stated percentage

Name the fixtures: nominal, near-singular, exactly singular, unreachable. Name the second formulation: for example, Newton on the full 6-DOF pose with quaternions, compared with the production solver.

**M5. Front-joint articulation needs more inputs (§M1 item 3).**
**[Inference]** With 12 in of travel and an arm of about 24 in, the front joint rotates roughly 29°. A rod end allows that only about its bore axis.

*Amendment:* the hardpoint list should include the bore axis of each spherical joint. Limit reasons should include joint misalignment as well as shock stroke.

**M6. The milestone 3 interim release gates too much (§M3, "Release").**
**[Code]** The simulations need only the sweep table, plus `rcAt` and track (`sims.js:21-32`). The drivetrain worker rebuilds `Sim.axleModel` from those same options (`src/lib/driveAnalysis.js:15`). Simulations rerun on every change, and `buildCar` builds every compared or studied car (`compare.js:31`).

**[Inference]** Showing "unavailable" across simulations, Compare, studies and MCP may cost more than supporting them.

*Amendment:* connect the sweep table to the simulations in milestone 3. Gate only link loads, the optimizer, and the A-arm-specific geometry metrics.

### Low

**L1. A-arm assumptions in other consumers (§M6, integration map).**
**[Code]**
- Optimizer: variables (`optcore.js:192-220`), the tie-rod stage 2 (`optcore.js:380-387`), and arm gap, caster and rim-room metrics (`optcore.js:88-100`, `157-178`).
- Agent API: the `shockOn` parameter (`evaluate.js:62`) and the `fitTieRod` op (`evaluate.js:149`; `store.js:337`).
- Ground clearance points (`geometry.js:187-193`).
- Edit handles (`editPoints.js:4-6`) and hardpoint labels (`constants.js:37-55`).

Add these to the integration map. The worker files (`server/*-worker.js`) were not read. Since they call `optimizeCar`, they probably inherit the optimizer's A-arm assumptions.

**L2. The review-status section of the plan (§"Requested independent review") is stale.** Update it to reference this review.

---

## Load equilibrium (§M5)

**[Inference]** The assembly is statically determinate: 3 reactions at the front joint, 2 link forces and 1 shock force are 6 unknowns for 6 equations. That makes it simpler than the current two-stage A-arm solve (`loads.js:25-53`). The 6×6 system goes singular at the same configurations as the kinematics, and the shock force becomes unbounded where the shock line meets the instantaneous axis.

*Recommendation:* prototype the vertical-load 6×6 inside milestone 2 as a virtual-work cross-check, following `physics.test.js:100-112`. Keep the scope note that this gives no bending, weld or fatigue results.

---

## Schedule realism (§"Schedule confidence")

**[Code]** A-arm keys appear about 139 times across 14 `src/` files (grep), plus the MCP and study descriptions and the golden-number test.

**[Inference]** The 3–5 week estimate is plausible for milestones 1–3 alone. Milestones 1–6 with e2e, MCP and golden coverage look nearer 2× that. The plan's re-estimate after milestone 2 is the right control. Also re-estimate after the data-format decision in H2.

---

## Unresolved decisions to close in milestone 1

1. Whether the carrier is rigid with the arm (already listed in the plan).
2. CV plunge, rear brake location and differential mounting (H3).
3. The public motion coordinate and model interface (H1).
4. The `arch` field, the version and rollback policy, and the policy for comparing unlike architectures (H2).
5. Joint bore axes and misalignment limits (M5).
6. Whether the interim release is behind a feature flag, and what it gates (M6).

---

## Smallest credible first slice

A new engine module with no UI, store or schema changes:

1. `prepare` / `solveAtTravel` / `sweep`, using continuation, a singularity measure and typed failures.
2. The analytic instantaneous axis, and from it: motion ratio, roll center (from contact-patch velocity) and anti-squat (from the wheel-center path, given the decision in H3).
3. The static vertical 6×6 shock force.
4. Tests in `test/physics.test.js` style:
   - link-length and rigid-body invariants
   - motion ratio against both the instantaneous axis and finite differences
   - shock force against virtual work
   - the forward/backward branch check
   - singular and unreachable fixtures failing explicitly
   - agreement with a second formulation
5. One representative geometry, checked against CAD at three poses.

The slice ships nothing to users, so it carries no data or rollback risk, and it settles the plan's main technical uncertainty.

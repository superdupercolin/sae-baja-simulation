# Phase 2: a real optimizer

Status: steps 1–4 (preview, targets, hard limits, variables) done, and a cheaper version of step 6; step 5 (layout) waits for the layout work. Phase 1 (editing workflow: draggable drawing, grouped hardpoints, undo/redo, saved
designs, compare ghost, tire grounding) is done and is what this builds on.

## Problems with the current optimizer (`src/engine/optcore.js`, `features/geometry/OptimizerTile.jsx`)

- Five targets only: camber at full bump and droop, RC height at ride, total travel, bump steer.
- Four coarse variables (`uz`, `uy`, `lz`, `sy`), each moving both pivots of an arm together; ball joints never move,
  so KPI, scrub and caster can't change; front and rear pivots can't move separately (no arm sweep).
- No priorities or tolerances in the UI (`scale` is hard-coded per target); every target is weighted 1.
- No hard limits: it can return a layout with poor clearance, the shock out of stroke, or the shock's upper eye
  anywhere above the frame (`fitShock` sets its Z with no bound).
- It applies the result immediately. Results show as a moved distance per variable, not per point.
- One axle at a time; nothing for the front/rear relationship (roll-axis slope).
- A run takes 40–60 ms (about 0.1 ms per layout evaluated, ~450 layouts), so it could run live or return several
  candidates.

## What the design can and can't change

These come from the solver (`kin.js` `prepare`/`solve`) and decide which targets and limits make sense:

- **Width and track** depend only on the wheel center, tire size and static camber (`axleWidth`). No hardpoint
  variable changes them. They only change if the wheel center's Y is a variable.
- **Wheel center Z** is set by the tire (`setTire`, `groundDesign`). It is never a variable.
- **Static camber and toe** are inputs; camber at bump and droop is static camber plus camber change.
- **Scrub, KPI, caster, trail** at ride depend only on the ball joints and wheel center, so they are constant unless
  ball joints may move.
- **Sag** always equals `sagTarget`, because `fitShock` refits the upper eye on every layout.
- **Inner tie rod** only affects toe; stage 2 sets it after stage 1.

## Plan

### 1. Preview instead of auto-apply (store + UI) — done

First because it works with today's five targets, it is small, and it makes every later step safe to try.

- `runOptimizer` stores the result as `opt[ax].candidate = { g, base, metrics, moved }` and does **not** call
  `editGeo`. Candidates are not persisted.
- **Staleness:** any `editGeo`, `setTire` or design load on that axle discards the candidate. As a second guard,
  Apply compares `base` with the current design and refuses (with a message) if they differ, since applying copies
  the whole design.
- While a candidate exists, `useBaseline` returns it ahead of the user's `compare` choice (a separate candidate layer,
  not a new `compare` value), so the drawing ghost and dashed travel curves show it. Discard or Apply falls back to
  whatever the user was comparing with.
- The targets table gets Before / Candidate columns with pass/fail.
- A per-point change table: point, ΔX, ΔY, ΔZ (extend `maxMove` in `lib/designs.js` to return per-point deltas),
  flagging any at their range limit.
- Buttons: **Apply** (one `editGeo` with tag `optimizer`, so it's one undo step), **Discard**, **Run again**.
- After Apply, `optBase` keeps the layout from before the run, so "Compare with before" and "Undo run" keep working.
  Before Apply there is nothing to undo: the current design is the "before".
- After the search, run the drop and cornering sims (`runSims`) on the candidate and show its design checks (sag,
  travel limit, bump steer, drop bottom-out, cornering lift) next to the current design's. Too slow per layout, cheap
  once per candidate.
- Optional: return the best 3 distinct candidates (different local minima) as tabs; falls out of random restarts in 3.

### 2. Targets (engine: `metrics(g)`; UI: targets table) — done

As built: `metrics(g, ctx)` takes the vehicle numbers (`optContext` in the store) for anti-dive / anti-squat and shock
force. Targets that can't change with the variables switched on (`needs: 'bj' | 'sv'`: scrub, KPI, caster, trail,
anti-dive / anti-squat, caster change) show greyed out and are left out of runs until step 4 adds variables that
`provides` them. The hard limits of 3 are rows in the same table rather than a separate list.

Add to `metrics`, all from the straight-ahead sweep:

| id | Target | Unit | Notes |
|---|---|---|---|
| camB, camD | Camber at full bump / droop | ° | existing |
| camGain | Camber gain near ride | °/in | slope over ±1 in (bisect theta for ±1 in travel) |
| rch | Roll center height at ride | in | existing |
| rcMove | RC height change over ±2 in heave | in | lower is steadier |
| rcLat | RC lateral shift at 2° roll | in | solve the left wheel, then bisect the right wheel's theta for the opposite travel; don't build a full model (`currentState` needs `buildModel`, ~4× the cost of a layout) |
| travel | Total wheel travel | in | existing |
| mr, mrProg | Motion ratio at ride, progression (bump ÷ ride) | – | from the sweep's `mr` |
| toe | Bump steer (toe swing) | ° | existing, stage 2 |
| scrub, kpi, caster, trail | Ride-height steering geometry | in, ° | from `rideFacts`; greyed out unless ball joints may move |
| antiDive / antiSquat, casterChange | Side-view geometry | %, ° | only meaningful when front and rear pivots move apart; front anti-dive, rear anti-squat; caster change over travel |
| halfTrack | Half-track change over travel | in | contact patch Y through travel |
| clearance | Ground clearance at full bump | in | lowest inboard pivot Z − bump travel (the chassis drops toward the ground in bump) |
| shockForce | Shock force at sag | lb | `sprungCorner / mr0`; a proxy for air pressure, which rises as motion ratio falls |

Each target row gets: on/off, kind, tolerance and priority (low / medium / high → weight 1 / 4 / 16, so high
priority counts an error as 4 tolerances' worth of a low one). Tolerance replaces the hidden `scale`. Cost per kind:

- `goal`: w·((v − goal)/tol)²
- `min`: w·(max(0, min − v)/tol)²
- `max`: w·(max(0, v − max)/tol)²
- `minimize`: w·(v/tol)²; the tolerance is the value counted as good enough.

Any target can be switched to a **hard limit** (see 3).

Persist in `baja-aarm-opt-v1` (same key). Migrate old saves: `on` and `goals` carry over; old `von` / `range` for
`uz`, `uy`, `lz`, `sy` map onto the "Inboard pivots, height and width" preset (see 4) with the same ranges.

### 3. Hard limits — done

As built: every limit is a target row with its Hard box ticked (on by default for unused shock stroke, clearance,
shock upper eye height, shock clearance to the upper arm and arm gap). The penalty starts at 1000·(overshoot/tol)² and
is raised 10× and the search restarted while the best layout still breaks a limit; the search aims 10% of the
tolerance inside each limit so rounding to 0.01 in keeps it met. While bump steer is a target, every layout is judged
with the inner tie rod placed for about zero bump steer (`placeTieRod`, the instant-center construction); without it,
moved arms gave up to 12° of toe swing during the search and stage 2 shifted the other numbers afterwards. The ball
joints-inside-the-rim limit waits for step 4 (ball joints can't move yet).

Default rear design: its shock centerline passes 0.11 in from the upper arm's front leg, so it starts out breaking the
1.25 in shock clearance limit, and today's variables can't fix it (the closest layout reaches 1.02 in by giving up
camber and roll center). Step 4's shock-mount variables (upper eye X and Y) are the real fix.

Evaluated in `metrics` as a violation amount for each limit. Cost adds a penalty that grows with the amount
(1000·(violation/tol)²), not a flat 1e9, so the search can climb out when the start already violates a limit.
Layouts that don't assemble or can't fit the shock keep the flat penalty.

- Ground clearance ≥ user minimum.
- Shock: sits inside its stroke at ride height (already: `quickLimits` returns null).
- Shock upper eye Z ≤ user maximum (frame height); `fitShock` otherwise has no bound.
- Travel limited by the shock, not the linkage (`limited === 'shock'` at both ends).
- Arms don't cross **through the whole travel**, not just at ride: upper ball joint above lower, and the upper and lower
  arm lines don't intersect between pivot and joint.
- Shock clears the upper arm through travel when it is mounted on the lower arm (minimum distance from the shock axis
  to the upper arm lines ≥ shock body radius + margin).
- Ball joints stay inside the rim when they may move (distance from the wheel center in the wheel plane ≤ rim
  radius − margin).
- Any target the user flagged as a hard limit.

Width ≤ 64 in is only a limit if the wheel center's Y is a variable (see 4); otherwise it is fixed by the design and
is already a design check.

**Result:** the returned layout is checked separately against every limit. If none of the layouts tried meets them all,
the result is the closest one, labelled as infeasible, naming the limits it breaks. The message names binding limits
either way ("clearance limit is binding").

### 4. Variables (engine: `applyVars`; UI: "Points it may move") — done

As built: 18 variables in five parts (upper arm, lower arm, ball joints, shock, wheel) and four presets (arm heights
and width, the old behaviour and the default; all arm angles; ball joints too; shock mounts). Pivot tilts are about the
pivot-axis midpoint and only count while that arm's "pivots move together" switch is off. Caster swings the upper ball
joint about the lower one. Track moves the whole upright and wheel out together (so scrub holds); it unlocks the 64 in
width limit. Moving ball joints unlocks the ball-joint-room-inside-the-rim limit (rim width taken as the tire width).
Shock lower eye X was added (the plan had only the upper eye in X); it is what clears the default rear shock off the
upper arm. Search: movement cost 0.01·Σu², seeded random restarts (alternately random and near the best) until a budget
of min(6000, 1200 + 250·n) layouts, about 0.2–0.6 s; afterwards each variable whose move barely helps is put back, and
the tie rod is kept where it was if bump steer still meets its target there. `tieRodSearch` in `lib/geometry.js` is the
one grid search, used by stage 2 and "Fix bump steer only".

Raw X/Y/Z per point leaves directions that do nothing (both pivots slid along the pivot axis; the upper eye's Z, which
`fitShock` overwrites; the inner tie rod, which stage 2 overwrites). Nelder-Mead wastes effort on them and reports
meaningless moves. Use structured variables instead:

- **Arms** (each of upper and lower): pivot-axis midpoint Y and Z; and, when the arm's "move pivots together" toggle is
  off, the pivot axis's side-view angle (anti-dive / anti-squat) and top-view angle (sweep). The toggle defaults on, so
  the old behaviour is one click.
- **Ball joints** (optional): Y and Z of each, with the inside-the-rim limit from 3. X only via caster, as an angle
  about the lower ball joint.
- **Shock**: lower eye position along its arm (today's `sy`), and upper eye X and Y. The upper eye's Z always comes from
  `fitShock`.
- **Track** (optional, off by default): wheel center Y, which moves the wheel (and width). Wheel center Z is never a
  variable.
- The inner tie rod / toe link end is never a stage 1 variable; it stays the stage 2 grid search for bump steer.

Presets so the table isn't intimidating: "Inboard pivots, height and width" (today's behaviour), "Inboard pivots, all
angles" (allows sweep and anti-dive), "Ball joints too (changes KPI and scrub)", "Shock mounts".

Search:

- Variables are normalized u ∈ [−1, 1] × range, so Nelder-Mead still works.
- Add a small cost for movement (Σ u², weight ~0.01) so the result is the smallest change that hits the targets and
  directions that don't matter stay put.
- For > ~8 variables, use random-restart Nelder-Mead (or CMA-ES-lite). At ~0.1 ms per layout that's ~10k layouts per
  second; keep a run under ~1 s, still pure JS in `optcore.js`.
- Merge stage 2's tie-rod search: `optcore.js` `minimizeToe` and `bestInnerTieRod` in `lib/geometry.js` are the same
  grid search.

### 5. UI layout

- Optimizer tile: three columns on wide screens (Targets | Points it may move | Result), stacked on phones.
- Targets table columns: on, target, kind, goal / limit, tolerance, priority, now, candidate.
- Keep "Fix bump steer only" as a quick action.
- Progress: "Searching: N layouts tried" (exists) plus a Cancel button (the runner already works in chunks).

### 6. Both axles (later)

Done instead, for now: a cheaper version. The result's design checks add a whole-car group (roll axis slope and roll
moment arm with the result on this axle and the other axle as it is), and a roll axis helper turns a target slope and
moment arm into front and rear roll center goals (`rollAxisFromHeights` / `heightsForRollAxis` in `lib/geometry.js`).
Since the roll axis depends only on the two ride-height roll centers, the wheelbase and the CG, per-axle roll center
goals reach any roll axis; a joint run would only add value when the car-level number is fixed and each axle's roll
center may float. The full version below stays planned.

- "Optimize both" runs front and rear together with car-level targets: roll-axis slope (front RC vs rear RC with
  `veh.wb`), roll moment arm, and front/rear camber-gain balance. Uses `rollAxis` from `lib/geometry.js`.
- Undo history is per axle, so Apply is two undo steps (one per axle). Either accept that and say so in the result
  message, or add a linked undo that steps both axles together.

### 7. Tests (`test/optimizer.test.js`)

- Each new metric against a hand-checked value on the default design.
- Hard limits: a run started below the clearance minimum comes back at or above it, or is labelled infeasible naming
  clearance.
- A run whose limits can't all be met returns a result labelled infeasible, never a "best".
- Pair toggle off lets the front and rear pivots move apart (sweep and anti-dive change).
- Movement cost: with targets already met, a run moves no point by more than a small amount.
- Apply is one undo step; Discard leaves the design untouched.
- Editing the design while a candidate exists discards it; Apply refuses if the base changed.
- Old `baja-aarm-opt-v1` saves load without errors and map to the "Inboard pivots, height and width" preset.

## Suggested order

1 (preview) → 2 + 3 together (they share `metrics`) → 4 → 5 → 6. Each step is shippable on its own.

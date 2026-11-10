# Phase 2: a real optimizer

Status: planned, not started. Phase 1 (editing workflow: draggable drawing, grouped hardpoints, undo/redo, saved
designs, compare ghost, tire grounding) is done and is what this builds on.

## Problems with the current optimizer (`src/engine/optcore.js`, `features/geometry/OptimizerTile.jsx`)

- Five targets only: camber at full bump and droop, RC height at ride, total travel, bump steer.
- Four coarse variables (`uz`, `uy`, `lz`, `sy`), each moving both pivots of an arm together; ball joints never move,
  so KPI, scrub and caster can't change; front and rear pivots can't move separately (no arm sweep).
- No priorities or tolerances in the UI (`scale` is hard-coded per target); every target is weighted 1.
- No hard limits: it can return a layout over the 64 in width, with poor clearance, or with the shock out of stroke.
- It applies the result immediately. Results show as a moved distance per variable, not per point.
- One axle at a time; nothing for the front/rear relationship (roll-axis slope).
- A run takes about 0.1 s, so it could run live or return several candidates.

## Plan

### 1. Targets (engine: `metrics(g)`; UI: targets table)

Add to `metrics`, all from the straight-ahead sweep:

| id | Target | Unit | Notes |
|---|---|---|---|
| camB, camD | Camber at full bump / droop | ° | existing |
| camGain | Camber gain near ride | °/in | slope over ±1 in |
| rch | Roll center height at ride | in | existing |
| rcMove | RC height change over ±2 in heave | in | lower is steadier |
| rcLat | RC lateral shift at 2° roll | in | needs roll states (`currentState` in roll mode) |
| travel | Total wheel travel | in | existing |
| mr, mrProg | Motion ratio at ride, progression (bump ÷ ride) | – | from `sw.pts[].mr` |
| toe | Bump steer (toe swing) | ° | existing, stage 2 |
| scrub, kpi, caster, trail | Ride-height steering geometry | in, ° | from `rideFacts` |
| halfTrack | Half-track change over travel | in | scrub through travel |
| clearance | Min ground clearance at full bump | in | lowest inboard pivot − ground |
| width | Overall width | in | `axleWidth` |

Each target row gets: on/off, kind (`goal` value, `min`, `max`, or `minimize`), tolerance, and priority
(low / medium / high → weight 1 / 4 / 16). Tolerance replaces the hidden `scale` (cost = weight·((v − goal)/tol)²).
Any target can be switched to a **hard limit** (see 3). Persist all of it in `baja-aarm-opt-v1` (migrate old saves:
`on` and `goals` carry over).

### 2. Variables (engine: `applyVars`; UI: "Points it may move")

Replace the four fixed variables with per-point, per-axis variables:

- A list of every hardpoint (reuse `PARTS` / `SHORT_LABEL` from constants) × X / Y / Z checkboxes with a ± range.
- Presets for the common cases so the table isn't intimidating: "Inboard pivots, height and width" (today's
  behaviour), "Inboard pivots, all axes" (allows sweep), "Ball joints too (changes KPI and scrub)", "Shock mounts".
- Keep a "move pivot pairs together" toggle per arm (default on), so the old behaviour is one click.
- Ball joint moves show a packaging warning (must still fit inside the rim: check against `rimDia` and
  the upright).
- Keep the shock upper-eye refit to hold sag (existing `fitShock`) and the stage-2 inner tie-rod search for bump steer.
- Variables are normalized u ∈ [−1, 1] × range, so Nelder-Mead still works; for > ~8 variables switch to a
  random-restart Nelder-Mead or CMA-ES-lite (still pure JS in `optcore.js`, still under ~1 s).

### 3. Hard limits

Evaluated in `metrics`; a violating layout gets a large penalty and is never returned as "best":

- Width ≤ 64 in (Baja rule; `axleWidth`).
- Ground clearance ≥ user minimum.
- Shock: sits inside its stroke at ride height and sag stays within target ± tolerance.
- Travel limited by the shock, not the linkage (`lim.*.limited === 'shock'`).
- Arms don't cross: upper ball joint above lower; upper and lower arm lines don't intersect between pivot and joint.
- Any target the user flagged as a hard limit.

The result message names the active limits ("width limit is binding").

### 4. Preview instead of auto-apply (store + UI)

- `runOptimizer` stores the result as `opt[ax].candidate = { g, metrics, moved }` and does **not** call `editGeo`.
- While a candidate exists: the drawing ghost shows the candidate (reuse the Phase 1 ghost: add `compare: 'candidate'`
  in `useBaseline`), travel curves show it dashed, and the targets table gets Before / Candidate columns with pass/fail.
- A per-point change table: point, ΔX, ΔY, ΔZ (reuse `maxMove`-style diff from `lib/designs.js`), flagging any at
  their range limit.
- Buttons: **Apply** (one `editGeo` with tag `optimizer`, so it's one undo step), **Discard**, **Run again**.
- Optional: return the best 3 distinct candidates (different local minima) as tabs.

### 5. Both axles (later)

- "Optimize both" runs front and rear together with car-level targets: roll-axis slope (front RC vs rear RC with
  `veh.wb`), roll moment arm, and front/rear camber-gain balance. Needs `rollAxis` from `lib/geometry.js`.

### 6. UI layout

- Optimizer tile: three columns on wide screens (Targets | Points it may move | Result), stacked on phones.
- Targets table columns: on, target, kind, goal / limit, tolerance, priority, now, candidate.
- Keep "Fix bump steer only" as a quick action.
- Progress: "Searching: N layouts tried" (exists) plus a Cancel button.

### 7. Tests (`test/optimizer.test.js`)

- Each new metric against a hand-checked value on the default design.
- Hard limits: a run with a too-wide start comes back ≤ 64 in.
- Pair toggle off lets the front and rear pivots move apart (sweep changes).
- Apply is one undo step; Discard leaves the design untouched.
- Old `baja-aarm-opt-v1` saves load without errors.

## Suggested order

1 → 3 → 4 (the biggest usability win) → 2 → 6 → 5. Each step is shippable on its own.

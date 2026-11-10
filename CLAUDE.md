# Baja SAE suspension design tool

A browser tool for a Baja SAE team's suspension lead. It models front and rear double A-arm (double wishbone) suspensions as independent designs on Fox Float 3 air shocks, and shows:

- **Whole car** – 3D orbit view (iso / front / side / top / roll axis) with both axles, bump and roll playback, and readouts (with the ride-height design checks).
- **Geometry** – the whole car in 3D, or one axle's front or side drawing (2D) where points can be dragged or nudged,
  with a compare ghost; both are the same size (`--geo-view-h`, canvases fill it) with Readouts beside. The view choice
  is `edit.show`. The **optimizer** is the Optimize tab of the Settings drawer (the Geometry section's Optimize button
  opens it), so it sits beside the drawing: cards for the points it may move (preset, or each variable and range), the
  limits it must hold and the targets it aims for (only targets in use are listed, one line each that opens to edit;
  others are added from a menu), and the roll axis helper; a pinned footer says what a run will do and holds run /
  apply / discard; a result is the first card (moves, checks before and after). Every typed input (hardpoints grouped by part, shock, spring and damping, wheel alignment, undo/redo,
  saved designs) is in the Design tab of the Settings drawer, which opens beside the page from the motion dock's gear.
  Suspension Settings tabs: Design | Optimize | Vehicle (car, unsprung, tires, traction, road) | Sims (scenario test inputs).
  Drivetrain has Design | Size gears | Vehicle; Assumptions shows only Vehicle.
- **Travel curves** – camber, toe, motion ratio and roll center from full droop to full bump, front and rear overlaid.
- **Simulations** – a 1–3 ft drop (RK4 pitch-plane half car) and steady cornering from speed and turn radius (quasi-static roll).
- **Link loads** – forces at every joint of one corner for static, drop, corner and braking cases, with a 3D force diagram.
- A second tab, **Assumptions and sources**, documents every model assumption.

Units are inches, pounds, degrees. Axes: X forward, Y left (outboard for the left corner), Z up; origin on the ground at the axle centerline. Only the left corner is solved; the right is mirrored.

## Layout

```
index.html              Vite entry (fonts, #root)
src/main.jsx            mounts <App/>, imports the global stylesheet
src/Pages.jsx           hash routing between pages (#suspension, #drivetrain, #assumptions) under one Navbar
                        and their section anchors (#sec-* and #drive-*); drivetrain wraps page and drawer in DriveWorkspace
src/App.jsx             suspension page sections and the motion dock; exports SuspensionNav (section links), shown as
                        the navbar's second row

src/engine/             calculation engines, plain ES modules with no DOM use (default export each):
  kin.js                kinematic solver: prepare, solve(S, theta, rack), carry (upright-fixed point), sweep, travelLimits,
                        measure (the roll center lives in lib/geometry.js)
  optcore.js            optimizer: metrics(g, ctx) for ~23 targets and hard limits (goal / at least / at most / minimize,
                        tolerance, priority, hard); 18 variables in presets (arm pivots and tilts, ball joints, shock
                        mounts, track); Nelder-Mead with random restarts and an escalating hard-limit penalty; stage 2
                        grid-searches the inner tie rod (lib/geometry tieRodSearch)
  simcore.js            axleModel (cubic air spring with progression, digressive damper, bottom-out cup), drop(), corner(),
                        sprung() (sprung weight and its CG) and tireDamping(), shared with response.js
  response.js           seven-degree-of-freedom response (bump, roll, brake, static); START and brakeLevel(p, t)
  loads.js              link loads: 6x6 linear system on the upright, then the shock-carrying arm about its pivot axis

src/lib/                pure functions on top of the engines (no React, no DOM except draw/):
  constants.js          shock presets, default designs, vehicle/sim defaults and limits, camera presets, storage keys
  format.js             fmt (true minus, fixed decimals), ticks, clone/clamp, localStorage helpers
  geometry.js           buildModel (sweep + view bounds), corner states for a slider position, roll center/axis,
                        rideFacts, bump-steer search, shock refit helpers, groundDesign/shiftZ, armInfo, sweep and
                        hardpoint CSV
  editPoints.js         grab handles of the design drawing and how a selection (point or pivot pair) maps to points
  history.js            undo/redo stacks (pure); designs.js: saved-design and design-file helpers, pointMoves; download.js
  checks.js             design-check rules (width, sag, travel limit, bump steer, drop, cornering lift), shared by
                        Readouts (width, sag, travel limit) and the optimizer's before / after table
  sims.js               runSims -> { ax, drop, corner, scenarios } or { error }; scenarioLoad (the one link-load path:
                        the loads at a moment of a scenario); playback range and frames for the 3D view
  chartLayout.js        small-multiple chart layout (cells, scales, ticks, mark labels) and pointer -> x
  draw/                 canvas renderers: frontView (editable, ghost), cornerSide (one corner from the side), scene3d
                        (orbit view), sideView (roll axis), loadsDiagram; canvas.js helpers

src/state/store.js      zustand store: designs + models, rack, slider positions, mode, vehicle, sim settings and results,
                        playback, link-load UI, optimizer (a run's result is `opt[ax].candidate`, previewed until applied or discarded), design editing (hist, edit, library, loaded, compare, optBase); all actions; animation loops (play, playback, optimizer);
                        sims rerun on the next frame after any design/vehicle/sim change. Persists to localStorage.
src/hooks/              useCurrents/useRollAxis (derived corner states), useBaseline (the compared design and its model), usePalette (CSS variables, follows light/dark),
                        useCanvas (redraw on deps and resize), useOrbit (drag to orbit, tap, hover; optional zoom/pan:
                        wheel or pinch zooms at the pointer, shift/two-finger drag pans, double-click resets), useElementWidth

src/components/         reusable UI, no app state:
  layout/Bento.jsx      Section (title, hint, actions), Bento (12-col grid), Tile (span/spanMd/rows, title, unit, hint,
                        actions, flush), Stack. A hint is never shown inline: it sits behind an InfoTip "i" button
  layout/Navbar.jsx     sticky glass app bar: brand, page links, Settings gear (pages without the motion dock only), theme switch (system/light/dark, localStorage `baja-theme`,
                        applied before paint by index.html), optional second row for the current page
  ui/                   MenuButton (button + popover panel), InfoTip ("i" button + native popover on hover/focus/click), Button, IconButton, Icon, Segmented (toggle group or tabs), fields (Field, NumberInput/NumberField,
                        Select/SelectField, Switch, Checkbox, RangeInput/RangeField), display (Status, Swatch, Legend, Note,
                        Message, Disclosure, Stat, KeyValues), CompareTable (front vs rear readout table: Group, Row, Txt)
  charts/PanelChart.jsx SVG small multiples with hover tooltip, drag-to-scrub and a playback cursor

src/features/           one folder per page section: car (CarView, Readouts, MotionDock),
                        geometry (DesignView; DesignPanel = the Settings Design tab: HardpointTable,
                        DesignSettings (ShockFields, TuningFields, AlignmentFields), DesignsMenu; Optimizer = the
                        Settings Optimize tab: OptimizerPanel and its footer OptimizerActions), vehicle (the
                        Settings drawer: VehicleSetup, SettingGroup, SimInputs), travel, sims, loads, notes
src/features/drivetrain/ DriveWorkspace owns saved gear inputs, applied engine curve, run duration and gear search/preview;
                        provides one performance model to Drivetrain and the drawer. DriveDesign holds typed inputs;
                        GearSizing and GearSizingActions hold targets, candidate cards and pinned preview/apply/discard
                        actions. Changes to search inputs invalidate candidates. Preview never writes saved settings.
                        Drivetrain shows gearbox + per-stage readouts, four performance charts, shaft comparison and
                        tire/gear sweeps. At 1800+ available pixels, two columns; smaller workspaces stack sections.
src/styles/             global CSS only (no CSS modules): tokens.css, base.css, layout.css (page, sections, bento, tiles),
                        components.css; index.css imports them in that order
docs/optimizer-plan.md  Phase 2 plan: optimizer targets, variables, hard limits, preview
docs/screenshots.mjs    regenerates the README's screenshots (docs/images/*.png) from the default designs, against the
                        running dev server: node docs/screenshots.mjs. Rerun after a visible change to a pictured view
test/defaults.test.js   default-design numbers below (npm test); editing.test.js: tire grounding, undo/redo, saved
                        designs and files; optimizer.test.js: result preview, apply / discard, stale results
e2e/                    end-to-end specs (Playwright, *.spec.js so node --test skips them; npm run test:e2e): layout
                        (every page loads with no errors or sideways scroll at 1440 / 1900 / 390 px, sections and
                        default readouts shown, dock inside the window), settings (each tab, Escape, a vehicle edit
                        persists, theme persists), editing (typed hardpoint, undo / redo buttons and Cmd/Ctrl+Z in 2D,
                        reload keeps the design, 2D axle switch), optimizer (run then apply = one undo step; discard
                        leaves no undo step). playwright.config.js builds and serves production on port 4173.
server.js               Express 5 (ESM). Dev: Vite as middleware on the same port with HMR. NODE_ENV=production: static dist/.
                        JSON routes under /api (GET /api/health), unknown /api -> 404 JSON. PORT env, default 3000.
                        npm run dev (nodemon: watches server.js, server/, vite.config.js), npm run build, npm start
```

MotionDock is a fixed bar at the bottom of the suspension page: one selector for bump / roll / drop / corner, play/pause for
the selected motion, back to ride height (which also leaves sim playback), and the Settings gear: the only button
that opens the shared Settings drawer (features/vehicle) on this page, apart from Geometry's Optimize button, which opens
it on the Optimize tab. The drawer is a floating glass panel: tabs, then
one `SettingGroup` card per group of settings, each a list of label / control rows (`row` on NumberField / SelectField) with
derived values as a KeyValues list under them. Drop and corner add a scrubber and speed.
The scroll wheel zooms the 3D car view when the pointer is over it.

Suspension page order: travel curves (current values in each tile header, left / right in roll or when steered; the
compared design dashed; the bump steer band on toe) → geometry (whole car or 2D, Readouts beside) →
simulations → link loads. Wide screens (layout.css, workspace container): 1400+ puts simulations beside geometry
(1800+) or below it as a row of four; 1800+ also moves the travel curves down beside link loads as a 2x2. Each value has
one home: tire sizes, tire rate, grip and unsprung weights live in the shared Settings drawer and show read-only
here (stored in `veh` / `sim`); spring progression and damping are per axle on each design (`prog`, `zetaC`,
`zetaR`), edited in the Shock tile with undo; the scenarios' test inputs (drop, road bump, corner, brake;
`SCENARIO_INPUTS` in lib/scenarios.js) are in the drawer's Sims tab, so Simulations is just the four charts; sims are played from
the motion dock only; the steering rack slider sits with the travel sliders under the 3D view.

Readouts (the tile titled "Design summary") answers "does this design work?" with fixed numbers for the design as drawn: the ride-height checks (a failed
travel limit says which end and why, `limitFaults`), wheel travel and its bump / droop split, ground clearance at full
bump, half-track change over the travel, and the roll axis at ride height. Nothing in it follows the travel slider
(current values are on the travel-curve tiles) and it doesn't echo inputs from Settings.

Design editing: every design change goes through `editGeo`, which records an undo step per axle (`hist`). Pass a `tag`
so a run of small edits (typing one field, one drag, arrow nudges) is one step; drags pass `sims: false` and call
`flushSims` at the end. Dragging or nudging first calls `beginEdit` (that axle to ride height, wheels straight). The
wheel center's Z is set by the tire: `setTire` moves the whole design by the change in radius so the contact patch stays
on the ground, and loading a design re-grounds it. An optimizer run doesn't change the design: its result is
drawn as the ghost (ahead of Compare) until Apply (one `editGeo`, tag `optimizer`) or Discard; any change to that
axle's design discards it, and a run whose design changed mid-search is dropped. Saved designs (`baja-aarm-designs-v1`) are per axle; Compare draws one
(or the default, or the layout before the last optimizer run) as a dashed ghost in the drawing and the travel curves.

Conventions: components read the store with narrow selectors (`useStore((s) => s.x)`) and call actions from
`useStore.getState()`; heavy work stays in the store or `src/lib`, never in render. Number inputs keep what the user is
typing and only take store changes while unfocused; `onCommit` may return an error string to show as the browser's
validation bubble. Their arrows step to multiples of `step` from zero (the input is `step="any"`, so typed values
are never flagged off-step). New styling goes in the global stylesheets, as a component class or a token, not inline.

## Things that must stay true

- One home per calculation: equations live in `src/engine` and `src/lib` only, each formula once (roll center: lib/geometry `rollCenter`; sag and stroke used: `strokeUsedPct`; ground clearance at full bump: `bumpClearance`; sprung CG: `Sim.sprung`; brake ramp: `brakeLevel`; check thresholds: lib/checks). Components format numbers, they don't derive them. The store builds `models` and `sims` once per change and everything reads those. `test/physics.test.js` checks the equations against independent methods (link lengths, virtual work, contact-patch velocity, equilibrium residuals, moment balances) and that values derived in two places agree; extend it when adding a calculation.
- Roll center: each arm's front-view line is its plane cut at the contact patch's station (not the pivots' midpoint), so tilted pivot axes are right.
- Kinematics: lower arm rotated by theta (Rodrigues); upper ball joint by circle–sphere intersection; tie rod end by a circle about the kingpin axis. Camber = −asin(a_z), toe = atan2(a_x, a_y) from the spin axis. Motion ratio = −d(shock)/d(wheel).
- Sign conventions shown to users: camber negative = top in; toe positive = toe-in; loads + = tension, − = compression; wheel travel + = bump.
- Known check: default front static shock force is 228.7 lb, matching a virtual-work check of 228.6 lb. Keep a test for this.
- Default results to sanity-check after refactors: front ≈10.3 in wheel travel, RC 6.6 in; rear ≈11.8 in, RC 5.2 in; overall width 62.4 in (64 in rule); 2 ft drop ≈5.0 g; 30 ft radius at 20 mph ≈0.89 g, 3.0° roll.
- State (geometry, vehicle, sim settings, optimizer settings, saved designs) persists in localStorage keys `baja-aarm-*` (same keys as the old single-file version).

## Design system

Tokens and the design brief are at the top of src/styles/tokens.css. Bento layout: each section is a title row over a 12-column grid of rounded white tiles on the paper background. Design checks have no tiles of their own: width, sag and travel limit are pass / warn / fail rows in Readouts; bump steer is a band on the toe curve, drop bottom-out (full bump) and wheel lift (0 lb) are dashed lines on the sim charts. Palette: paper and white drawing sheets, chromoly-slate ink (#1f2a33), Kashima gold (#c8962e) as the only UI accent; data colors front #2a78d6, rear #eb6834, tension blue / compression red. Glass: every bento tile is glass (`--tile-tint`, heavier than floating bars so tables and drawings keep contrast) over a fixed `--backdrop` of soft palette washes; floating surfaces (navbar, motion dock, Settings drawer, 3D zoom buttons, chart tooltips) use `.glass` / `.glass--strong`. Canvases are transparent so the tile shows through. It falls back to solid without backdrop-filter or with prefers-reduced-transparency. Barlow Semi Condensed for headings, IBM Plex Sans for everything else. Sentence case, no all-caps labels, no "A · B" meta strings. Light and dark mode.

## Verification so far

`npm test` (node --test, test/) runs the unit and integration tests: the engines and lib directly, and the store's
actions without rendering. `npm run test:e2e` (Playwright, e2e/) drives the built app in Chromium; run
`npx playwright install chromium` once first. Add an e2e spec when adding a page-level interaction. Git hooks in .githooks/ (turned on per clone with
`git config core.hooksPath .githooks`): pre-commit runs `npm test`, pre-push runs `npm run test:e2e`.
.github/workflows/test.yml runs both on pull requests and pushes to main.

`npm test` checks the default-design numbers above. The React port was checked in Chrome (Playwright) against the old
single-file page: readouts, drop, cornering and link-load tables match exactly; interaction checks cover play, sliders,
roll mode, views, orbit, chart scrub, field edits, optimizer and undo, bump steer, shock presets, copy/load JSON, sim
playback, sim settings, load table pinning, tabs and persistence. Screenshots at 1360 px light, 900 px dark and 390 px
dark; no page errors or horizontal overflow.

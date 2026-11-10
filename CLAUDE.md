# Baja SAE suspension design tool

A browser tool for a Baja SAE team's suspension lead. It models front and rear double A-arm (double wishbone) suspensions as independent designs on Fox Float 3 air shocks, and shows:

- **Whole car** – 3D orbit view (iso / front / side / top / roll axis) with both axles, bump and roll playback, readouts and design checks.
- **Geometry** – the design editor for one axle at a time: a front or side view where points can be dragged or nudged, the
  hardpoints grouped by part, shock and wheel settings, undo/redo, saved designs with a compare ghost, and the optimizer.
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
src/App.jsx             suspension page sections and the motion dock; exports SuspensionNav (section links), shown as
                        the navbar's second row

src/engine/             calculation engines, plain ES modules with no DOM use (default export each):
  kin.js                kinematic solver: prepare, solve(S, theta, rack), carry (upright-fixed point), sweep, travelLimits,
                        rollCenter, measure
  optcore.js            optimizer: metrics(g, ctx) for ~23 targets and hard limits (goal / at least / at most / minimize,
                        tolerance, priority, hard); 18 variables in presets (arm pivots and tilts, ball joints, shock
                        mounts, track); Nelder-Mead with random restarts and an escalating hard-limit penalty; stage 2
                        grid-searches the inner tie rod (lib/geometry tieRodSearch)
  simcore.js            axleModel (cubic air spring with progression, digressive damper, bottom-out cup), drop(), corner()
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
                        DesignChecks and the optimizer's before / after table
  sims.js               runSims -> { ax, drop, corner, loads } or { error }; playback range and frames for the 3D view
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
  layout/Navbar.jsx     sticky glass app bar: brand, page links, theme switch (system/light/dark, localStorage `baja-theme`,
                        applied before paint by index.html), optional second row for the current page
  ui/                   MenuButton (button + popover panel), InfoTip ("i" button + native popover on hover/focus/click), Button, IconButton, Icon, Segmented (toggle group or tabs), fields (Field, NumberInput/NumberField,
                        Select/SelectField, Switch, Checkbox, RangeInput/RangeField), display (Status, Swatch, Legend, Note,
                        Message, Disclosure, Stat, KeyValues), CompareTable (front vs rear readout table: Group, Row, Txt)
  charts/PanelChart.jsx SVG small multiples with hover tooltip, drag-to-scrub and a playback cursor

src/features/           one folder per page section: summary (DesignChecks), car (CarView, Readouts, MotionDock),
                        geometry (DesignView, HardpointEditor, DesignsMenu,
                        DesignSettings: ShockTile and AlignmentTile, OptimizerTile), travel, sims, loads, notes
src/styles/             global CSS only (no CSS modules): tokens.css, base.css, layout.css (page, sections, bento, tiles),
                        components.css; index.css imports them in that order
docs/optimizer-plan.md  Phase 2 plan: optimizer targets, variables, hard limits, preview
test/defaults.test.js   default-design numbers below (npm test); editing.test.js: tire grounding, undo/redo, saved
                        designs and files; optimizer.test.js: result preview, apply / discard, stale results
server.js               Express 5 (ESM). Dev: Vite as middleware on the same port with HMR. NODE_ENV=production: static dist/.
                        JSON routes under /api (GET /api/health), unknown /api -> 404 JSON. PORT env, default 3000.
                        npm run dev (nodemon: watches server.js, server/, vite.config.js), npm run build, npm start
```

MotionDock is a fixed bar at the bottom of the suspension page: one selector for bump / roll / drop / corner, play/pause for
the selected motion, and back to ride height (which also leaves sim playback). Drop and corner add a scrubber and speed.
The scroll wheel zooms the 3D car view when the pointer is over it.

Suspension page order: design checks (width rule, sag, travel limit, bump steer, drop bottom-out, cornering lift) →
travel curves (current values in each tile header, left / right in roll or when steered; the compared design
dashed) → geometry (axle switch; drawing beside the hardpoint table, then shock, wheel, optimizer) → whole car
(3D view, readouts not shown elsewhere) → simulations (rare rows under "More results") → link loads. Each value has
one home: tire sizes and grip live in the shared Vehicle setup drawer and show read-only here; sims are played from
the motion dock only; the steering rack slider sits with the travel sliders under the 3D view.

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
validation bubble. New styling goes in the global stylesheets, as a component class or a token, not inline.

## Things that must stay true

- Kinematics: lower arm rotated by theta (Rodrigues); upper ball joint by circle–sphere intersection; tie rod end by a circle about the kingpin axis. Camber = −asin(a_z), toe = atan2(a_x, a_y) from the spin axis. Motion ratio = −d(shock)/d(wheel).
- Sign conventions shown to users: camber negative = top in; toe positive = toe-in; loads + = tension, − = compression; wheel travel + = bump.
- Known check: default front static shock force is 228.7 lb, matching a virtual-work check of 228.6 lb. Keep a test for this.
- Default results to sanity-check after refactors: front ≈10.3 in wheel travel, RC 6.6 in; rear ≈11.8 in, RC 5.2 in; overall width 62.4 in (64 in rule); 2 ft drop ≈5.0 g; 30 ft radius at 20 mph ≈0.89 g, 3.0° roll.
- State (geometry, vehicle, sim settings, optimizer settings, saved designs) persists in localStorage keys `baja-aarm-*` (same keys as the old single-file version).

## Design system

Tokens and the design brief are at the top of src/styles/tokens.css. Bento layout: each section is a title row over a 12-column grid of rounded white tiles on the paper background, with a row of pass / warn / fail design-check tiles at the top of the suspension page. Palette: paper and white drawing sheets, chromoly-slate ink (#1f2a33), Kashima gold (#c8962e) as the only UI accent; data colors front #2a78d6, rear #eb6834, tension blue / compression red. Glass: every bento tile is glass (`--tile-tint`, heavier than floating bars so tables and drawings keep contrast) over a fixed `--backdrop` of soft palette washes; floating surfaces (navbar, motion dock, 3D zoom buttons, chart tooltips) use `.glass` / `.glass--strong`. Canvases are transparent so the tile shows through. It falls back to solid without backdrop-filter or with prefers-reduced-transparency. Barlow Semi Condensed for headings, IBM Plex Sans for everything else. Sentence case, no all-caps labels, no "A · B" meta strings. Light and dark mode.

## Verification so far

`npm test` checks the default-design numbers above. The React port was checked in Chrome (Playwright) against the old
single-file page: readouts, drop, cornering and link-load tables match exactly; interaction checks cover play, sliders,
roll mode, views, orbit, chart scrub, field edits, optimizer and undo, bump steer, shock presets, copy/load JSON, sim
playback, sim settings, load table pinning, tabs and persistence. Screenshots at 1360 px light, 900 px dark and 390 px
dark; no page errors or horizontal overflow.

# Baja SAE suspension design tool

A browser tool for a Baja SAE team's suspension lead. It models front and rear double A-arm (double wishbone) suspensions as independent designs on Fox Float 3 air shocks, and shows:

- **Whole car** – 3D orbit view (iso / front / side / top / roll axis) with both axles, bump and roll playback, readouts and design checks.
- **Geometry** – per-axle front view, a hardpoint optimizer, and all design inputs (shock, wheel, steering, hardpoint table).
- **Travel curves** – camber, toe, motion ratio and roll center from full droop to full bump, front and rear overlaid.
- **Simulations** – a 1–3 ft drop (RK4 pitch-plane half car) and steady cornering from speed and turn radius (quasi-static roll).
- **Link loads** – forces at every joint of one corner for static, drop, corner and braking cases, with a 3D force diagram.
- A second tab, **Assumptions and sources**, documents every model assumption.

Units are inches, pounds, degrees. Axes: X forward, Y left (outboard for the left corner), Z up; origin on the ground at the axle centerline. Only the left corner is solved; the right is mirrored.

## Layout

```
index.html              Vite entry (fonts, #root)
src/main.jsx            mounts <App/>, imports the global stylesheet
src/Pages.jsx           hash routing between pages (#suspension, #drivetrain) under one Navbar
src/App.jsx             suspension page: header and the two tab panels; exports SuspensionNav (section links + Design /
                        Assumptions tabs), shown as the navbar's second row

src/engine/             calculation engines, plain ES modules with no DOM use (default export each):
  kin.js                kinematic solver: prepare, solve(S, theta, rack), sweep, travelLimits, rollCenter, measure
  optcore.js            optimizer: Nelder-Mead over upper pivot z/y, lower pivot z, shock eye; stage 2 grid-searches the inner tie rod
  simcore.js            axleModel (cubic air spring with progression, digressive damper, bottom-out cup), drop(), corner()
  loads.js              link loads: 6x6 linear system on the upright, then the shock-carrying arm about its pivot axis

src/lib/                pure functions on top of the engines (no React, no DOM except draw/):
  constants.js          shock presets, default designs, vehicle/sim defaults and limits, camera presets, storage keys
  format.js             fmt (true minus, fixed decimals), ticks, clone/clamp, localStorage helpers
  geometry.js           buildModel (sweep + view bounds), corner states for a slider position, roll center/axis,
                        derived values, bump-steer search, shock refit helpers, sweep CSV
  sims.js               runSims -> { ax, drop, corner, loads } or { error }; playback range and frames for the 3D view
  chartLayout.js        small-multiple chart layout (cells, scales, ticks, mark labels) and pointer -> x
  draw/                 canvas renderers: frontView, scene3d (orbit view), sideView (roll axis), loadsDiagram; canvas.js helpers

src/state/store.js      zustand store: designs + models, rack, slider positions, mode, vehicle, sim settings and results,
                        playback, link-load UI, optimizer, tab; all actions; animation loops (play, playback, optimizer);
                        sims rerun on the next frame after any design/vehicle/sim change. Persists to localStorage.
src/hooks/              useCurrents/useRollAxis (derived corner states), usePalette (CSS variables, follows light/dark),
                        useCanvas (redraw on deps and resize), useOrbit (drag to orbit, tap, hover; optional zoom/pan:
                        wheel or pinch zooms at the pointer, shift/two-finger drag pans, double-click resets), useElementWidth

src/components/         reusable UI, no app state:
  layout/Bento.jsx      Section (title, hint, actions), Bento (12-col grid), Tile (span/spanMd/rows, header, flush), Stack
  layout/Navbar.jsx     sticky glass app bar: brand, page links, theme switch (system/light/dark, localStorage `baja-theme`,
                        applied before paint by index.html), optional second row for the current page
  ui/                   Button, IconButton, Icon, Segmented (toggle group or tabs), fields (Field, NumberInput/NumberField,
                        Select/SelectField, Switch, Checkbox, RangeInput/RangeField), display (Status, Swatch, Legend, Note,
                        Message, Disclosure, Stat, KeyValues), CompareTable (front vs rear readout table: Group, Row, Txt)
  charts/PanelChart.jsx SVG small multiples with hover tooltip, drag-to-scrub and a playback cursor

src/features/           one folder per page section: summary, car (CarView, Readouts, VehicleTile, MotionDock),
                        geometry (FrontViewTile, OptimizerTile, DesignInputsTile), travel, sims, loads, notes
src/styles/             global CSS only (no CSS modules): tokens.css, base.css, layout.css (page, sections, bento, tiles),
                        components.css; index.css imports them in that order
test/defaults.test.js   default-design numbers below (npm test)
server.js               Express 5 (ESM). Dev: Vite as middleware on the same port with HMR. NODE_ENV=production: static dist/.
                        JSON routes under /api (GET /api/health), unknown /api -> 404 JSON. PORT env, default 3000.
                        npm run dev (nodemon: watches server.js, server/, vite.config.js), npm run build, npm start
```

MotionDock is a fixed bar at the bottom of the Design tab: one selector for bump / roll / drop / corner, play/pause for
the selected motion, and back to ride height (which also leaves sim playback). Drop and corner add a scrubber and speed.
The scroll wheel zooms the 3D car view when the pointer is over it.

Conventions: components read the store with narrow selectors (`useStore((s) => s.x)`) and call actions from
`useStore.getState()`; heavy work stays in the store or `src/lib`, never in render. Number inputs keep what the user is
typing and only take store changes while unfocused; `onCommit` may return an error string to show as the browser's
validation bubble. New styling goes in the global stylesheets, as a component class or a token, not inline.

## Things that must stay true

- Kinematics: lower arm rotated by theta (Rodrigues); upper ball joint by circle–sphere intersection; tie rod end by a circle about the kingpin axis. Camber = −asin(a_z), toe = atan2(a_x, a_y) from the spin axis. Motion ratio = −d(shock)/d(wheel).
- Sign conventions shown to users: camber negative = top in; toe positive = toe-in; loads + = tension, − = compression; wheel travel + = bump.
- Known check: default front static shock force is 228.7 lb, matching a virtual-work check of 228.6 lb. Keep a test for this.
- Default results to sanity-check after refactors: front ≈10.3 in wheel travel, RC 6.6 in; rear ≈11.8 in, RC 5.2 in; overall width 62.4 in (64 in rule); 2 ft drop ≈5.0 g; 30 ft radius at 20 mph ≈0.89 g, 3.0° roll.
- State (geometry, vehicle, sim settings, optimizer settings) persists in localStorage keys `baja-aarm-*` (same keys as the old single-file version).

## Design system

Tokens and the design brief are at the top of src/styles/tokens.css. Bento layout: each section is a title row over a 12-column grid of rounded white tiles on the paper background, with a row of key-number stat tiles at the top of the Design tab. Palette: paper and white drawing sheets, chromoly-slate ink (#1f2a33), Kashima gold (#c8962e) as the only UI accent; data colors front #2a78d6, rear #eb6834, tension blue / compression red. Glass: every bento tile is glass (`--tile-tint`, heavier than floating bars so tables and drawings keep contrast) over a fixed `--backdrop` of soft palette washes; floating surfaces (navbar, motion dock, 3D zoom buttons, chart tooltips) use `.glass` / `.glass--strong`. Canvases are transparent so the tile shows through. It falls back to solid without backdrop-filter or with prefers-reduced-transparency. Barlow Semi Condensed for headings, IBM Plex Sans for everything else. Sentence case, no all-caps labels, no "A · B" meta strings. Light and dark mode.

## Verification so far

`npm test` checks the default-design numbers above. The React port was checked in Chrome (Playwright) against the old
single-file page: readouts, drop, cornering and link-load tables match exactly; interaction checks cover play, sliders,
roll mode, views, orbit, chart scrub, field edits, optimizer and undo, bump steer, shock presets, copy/load JSON, sim
playback, sim settings, load table pinning, tabs and persistence. Screenshots at 1360 px light, 900 px dark and 390 px
dark; no page errors or horizontal overflow.

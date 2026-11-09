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
src/kin.js      kinematic solver: prepare, solve(S, theta, rack), sweep, travelLimits, rollCenter, measure
src/optcore.js  optimizer: Nelder-Mead over upper pivot z/y, lower pivot z, shock eye; stage 2 grid-searches the inner tie rod for least toe swing
src/simcore.js  axleModel (cubic air spring with progression, digressive damper, bottom-out cup), drop(), corner()
src/loads.js    link loads: 6x6 linear system on the upright, then the shock-carrying arm about its pivot axis
src/app.html    the UI: HTML, CSS and all UI JavaScript; /*__KIN__*/ marks where the four modules are inlined
build.py        python3 build.py (or npm run build)  ->  dist/index.html (single self-contained file)
dist/index.html the current built page, identical to the published artifact; committed, served as-is
server.js       Express 5 (ESM): static dist/, JSON routes under /api (GET /api/health), unknown /api -> 404 JSON,
                everything else -> dist/index.html. PORT env, default 3000. npm start / npm run dev (nodemon, config in nodemon.json:
                watches server.js and server/, ignores src/ and dist/ since static files need no restart)
```

The four engine files are plain JS with a UMD-style footer (`module.exports` in Node, globals `Kin`, `Opt`, `Sim`, `Loads` in the browser), so they can be required from Node for tests.

## Things that must stay true

- Kinematics: lower arm rotated by theta (Rodrigues); upper ball joint by circle–sphere intersection; tie rod end by a circle about the kingpin axis. Camber = −asin(a_z), toe = atan2(a_x, a_y) from the spin axis. Motion ratio = −d(shock)/d(wheel).
- Sign conventions shown to users: camber negative = top in; toe positive = toe-in; loads + = tension, − = compression; wheel travel + = bump.
- Known check: default front static shock force is 228.7 lb, matching a virtual-work check of 228.6 lb. Keep a test for this.
- Default results to sanity-check after refactors: front ≈10.3 in wheel travel, RC 6.6 in; rear ≈11.8 in, RC 5.2 in; overall width 62.4 in (64 in rule); 2 ft drop ≈5.0 g; 30 ft radius at 20 mph ≈0.89 g, 3.0° roll.
- State (geometry, vehicle, sim settings) persists in localStorage keys `baja-aarm-*`.

## Design system

Defined in the `:root` comment at the top of the stylesheet in src/app.html: paper and white drawing sheets, chromoly-slate ink (#1f2a33), Kashima gold (#c8962e) as the only UI accent; data colors front #2a78d6, rear #eb6834, tension blue / compression red. Barlow Semi Condensed for headings, IBM Plex Sans for everything else. Sentence case, no all-caps labels, no "A · B" meta strings. Light and dark mode.

## Verification so far

Done with Playwright screenshots at 1360 px desktop and 390 px phone (dark mode), checking for page errors and horizontal overflow. There is no automated test suite yet.

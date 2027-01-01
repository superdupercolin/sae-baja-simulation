# Baja SAE suspension design tool

**[Try it in your browser](https://superdupercolin.github.io/sae-baja-simulation/)**, no install needed.

A browser tool for a Baja SAE team's suspension lead. It models front and rear double A-arm suspensions on Fox Float 3
air shocks and answers the questions that come before CAD: where the hardpoints go, what the wheel does through its
travel, whether the car survives a drop or a hard corner, and what load each link carries. Separate design pages cover suspension and drivetrain (engine, CVT, gear reduction), and a shared Simulation page tests the whole car.

Everything is computed in the browser. There is no account and no database.

![The suspension design page: the whole car in 3D, the design summary, travel curves, and ride and roll curves](docs/images/suspension.png)

## Contents

- [Quick start](#quick-start)
- [What it does](#what-it-does)
- [How far to trust it](#how-far-to-trust-it)
- [Architecture](#architecture)
- [Testing](#testing)
- [Contributing](#contributing)
- [Deployment and data](#deployment-and-data)
- [Working with an AI agent](#working-with-an-ai-agent)
- [Further reading](#further-reading)
- [License](#license)

## Quick start

Requires Node 22.13 or newer.

```sh
git clone https://github.com/superdupercolin/sae-baja-simulation.git
cd sae-baja-simulation
npm install
npm run dev        # http://localhost:3000 with hot reload
docker compose up -d frame   # the frame solver (OpenSees), for its tests and the frame analysis; needs Docker
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Express with Vite as middleware on one port. nodemon restarts the server when server code changes. |
| `npm test` | Unit and integration tests (`node --test`, a few seconds). |
| `npm run test:e2e` | End-to-end tests in Chromium against a production build on port 4173. |
| `npm run verify` | The merge gate by hand: every test on the current commit as it would merge into `main` (see Testing). |
| `npm run build` | Vite build into `dist/`. |
| `npm start` | Serves `dist/` in production mode. Set `PORT` to change the port (default 3000). |

`npm install` turns on the git hooks in `.githooks/`: the unit tests before each commit, and the merge gate before
each push. Once per machine, install the test browser and sign in the GitHub CLI, which records the gate's result:

```sh
npx playwright install chromium
gh auth login
```

## What it does

### Suspension

Suspension opens on the whole car. Choose a camera from the view menu at the top right of the drawing, and use the travel and steering sliders under it.
Pick a 2D view from the menu at the top right of the drawing to edit an axle. The Design summary sits beside the drawing or below it on narrow screens.

Front and rear are independent designs. The solver mirrors the left corner to get the right corner.

| Section | What it shows |
| --- | --- |
| Geometry | The whole car in 3D, or one axle as a 2D front or side drawing whose points can be dragged, nudged or typed. Undo and redo, saved designs, and a dashed ghost of a compared design. |
| Design summary | Pass, warn or fail for overall width (64 in rule), sag and what limits travel, then wheel travel, ground clearance at full bump, half-track change and the roll axis. |
| Travel curves | Camber, toe, half-track change and caster from full droop to full bump, front and rear overlaid, with the allowed bump steer drawn as a band on the toe curve. |
| Ride and roll | Motion ratio, wheel rate and roll center from full droop to full bump, and camber to the ground as the body rolls, with the Corner test's roll angle marked. |

**Optimizer.** You choose which hardpoints may move and by how much, which limits must hold and which targets to aim
for. A run never changes the design: the result is drawn dashed over the current design with the points it moved and
the checks before and after, until you apply it (one undo step) or discard it.

![A previewed optimizer result: the 2D drawing with the result dashed, beside the points it moves and the checks before and after](docs/images/optimizer.png)

### Simulation

One page owns Static, Bump, Roll, Drop, Corner, Brake, Acceleration and Hill climb, with shared test inputs,
scenario selection and playback. The 3D car and drivetrain, response charts and dynamic link loads use one clock.
Link loads are here only, front and rear side by side (Static gives the ride-height loads). Design pages retain geometry inspection, strength checks and tradeoff sweeps. Switching pages pauses playback and
preserves its position; design travel sliders do not change the selected test.

Acceleration and hill climb integrate speed and the seven suspension degrees of freedom together. Suspension tire
loads set available grip; acceleration feeds back into pitch and tire loading. The RK4 time step is 1 ms, with
results recorded every 10 ms. Both axles' springs, dampers, tires and rotating inertia participate. Drop includes the
existing upper-bound gearbox backdrive strength check. Bump, roll, corner and braking retain prescribed test inputs;
this does not add tire slip curves, wheelspin dynamics or a fully coupled lateral handling model.

Test conditions are in Simulation Settings under **Tests**. Suspension and Drivetrain keep their design tools and
shared Vehicle settings.

![The shared Simulation page: suspension response charts for a 2 ft drop](docs/images/sims.png)

### Drivetrain

Gear reduction, top speed and launch force from an engine torque curve, a CVT and one or two gear stages, with tooth
bending margins, shaft speed and torque, and tire and gear tradeoff sweeps. Gear sizing proposes candidates and previews
one in the page's diagrams and charts before Apply saves it. The design summary includes coupled 100/150 ft event
times, the equilibrium steepest launch grade and the drop test's landing bending margin.
Force-versus-speed, engine/CVT curves and acceleration-versus-reduction remain here to support design decisions.
Vehicle mass, weight split and tires are shared with Suspension and Simulation.

**Driven axle** defaults to a solid axle. Choose **Locking differential** to compare open and locked grip in Roll
and Corner. Open limits both wheels to the weaker tire’s grip. Locked behaves like a solid axle. The design summary
shows turn scrub, added mass and the ratio of tested torque to landing torque for a locking unit. Add 5 lb to the
vehicle weight for the differential. [Settings and metrics](docs/driven-axle.md)

**Shaft layout** shows the live gearbox in 3D. Pitch diameters, face widths and shaft center distances share a
millimeter scale. Blue marks stage 1 and green marks stage 2. **Show drivetrain** adds the engine, CVT or fixed
coupling and driven wheel. These parts and their connections are schematic. The design view shows the launch ratio.
On Simulation, **Powertrain** tracks the test ratio during playback and scrubbing. Shaft rotation follows the run at
reduced speed and stops on pause or with reduced motion. Resources keeps the 2D pitch circles for comparing sizes.

**Case stress** shows a saved finite element study of a gearbox case designed for the built-in gears (not the schematic case the Gearbox view draws): its stress in each
load case, its movement, and the case with its halves apart or cut through. It was solved ahead of time with CalculiX, so
it needs no solver to look at and doesn't follow a change to the gears. It is not a check of a case you mean to make.

### 3D controls

Whole car, Frame and the drivetrain open as solid models on browsers with WebGL2. During loading or WebGL loss,
the car and frame show interactive wireframes and the drivetrain shows its 2D shaft diagram. The drivetrain has
Iso, Side and Top presets in the view menu at the top right of each drawing, above zoom, fit and settings. Drag to orbit, Shift-drag to pan, and scroll or pinch to zoom. With the
drawing focused, use the arrow keys to orbit, Shift and arrows to pan, plus and minus to zoom, and Home to reset
zoom and pan. The driver's suit, belts and helmet details are illustrative, and so are the engine, CVT and gearbox
behind the seat: no result uses them. They sit inside a frame long enough for them, else behind the axle, and are left
out where a tube is in the way.
Clearance checks use the seated body and helmet dimensions in Vehicle settings.

### Frame

The chassis frame as a 3D frame of round steel tubes, solved by [OpenSees](https://opensees.berkeley.edu) in its own
container. The suspension's pickups are frame nodes and move with the hardpoints. Every simulation test loads them at
all four corners through the link loads, and the sprung mass's inertia balances those loads, so no artificial support
carries any. The page shows the frame colored by each tube's margin to yield, the tube weight, torsional stiffness,
each test's most stressed tube and every tube, and checks the roll cage against the 2026 Baja SAE rules (Article B.3:
tube material, member lengths, roll hoop size and lean, overhead height, side impact height, bracing) from the frame's
named points and member roles and the seated driver. Settings has the two tube sizes and their steel, the nodes, each
tube's size, and frame files (CSV for a spreadsheet or CAD export, or JSON). The default frame is a simple cage,
braced behind the rear roll hoop and ahead of it, built to those rules around the default car: open your own before trusting a number. Needs the frame solver running (`docker compose up -d frame`).

### Vehicle and profiles

The car (weight and CG, unsprung weights, tire sizes and rate, driven axles, friction and road load) is one set of
values, edited in the Settings drawer's Vehicle tab on every page. Tire sizes belong to the car, so loading a saved
axle design puts it on the car's tires. **Profiles** in the navbar save the whole car under one name: the vehicle, the
front and rear designs, and the drivetrain with its engine curve. Profiles are saved on the server, so the whole team
sees them. Load one (the previous setup can be put back), or download it as a file. Simulation test inputs and optimizer settings are not part of a profile.

Once the team has saved an objective (what a car should do, with weights; see "Working with an AI agent"), the
Compare drawer's **Score against** gives every car a score and lists the limits it breaks.

**Compare** (in the navbar on every page) slides out a drawer at the right edge, beside the page, that puts the car on
screen beside one saved car (or an agent's proposal), picked from a dropdown, for design trade-offs. It stays open as
you change page, so the numbers sit next to the charts the compared car is drawn on; Settings takes its place when
opened, and Escape closes it. Both run through the same models and tests (the simulations' test inputs and the drivetrain's event runs).
Each number shows its difference from the car on screen, the better of the two is marked, and the design checks pass,
warn or fail per car. Rows cover the car, suspension geometry, rates, the simulations, drivetrain performance and gear
margins, and the checks.

Picking the car to compare (in the Compare drawer, or **Compare** beside it in the Profiles menu, which opens the drawer) also draws it on the pages themselves: it is
drawn dashed in the 3D car view, the geometry drawing and the travel and ride curves, and dotted on the simulation charts and the drivetrain's force,
ratio, engine and reduction charts, until you stop comparing.

The Drivetrain design summary lists bending and landing margins, undercut checks and outside diameters for packaging. Tooth loads, center distances and
gearbox reduction stay with the shaft and tooth diagrams. The force-versus-speed graph labels launch tire force,
predicted top speed and the RPM speed ceiling directly.

![The 3D shaft layout beside the drivetrain design summary, with tooth loads below](docs/images/drivetrain.png)

### Resources

The page reads like a manual. A sidebar lists the topics in groups, and a click shows one topic at a time, with
previous and next links at its end. Each topic has its own address (`#ref-terms`, `#ref-drop` and so on), so a link
opens the page on that topic. On a phone a topic picker replaces the sidebar.

New to the tool? Start at **How to**, the first topic: short guides to the common jobs (setting up the car, moving a
hardpoint, running the optimizer and the tests, comparing cars, sizing gears, checking the frame, working with an
agent), where each step's Show me button opens the place it describes. **Terms** follows: what each number means and
why it matters on a dirt car, drawn on your own car. Terms fills the window. The list of terms scrolls on its own
beside the picture, which stays in view and is as tall as the window allows. On a phone the picture opens under the
term you tap.

After those comes a reference with one topic per model, from the linkage solver to the gear checks. Each topic shows the
equations the tool uses, typeset, beside short lists of what the model assumes, what it leaves out, and the source of
every default number (shock dimensions, CG heights from published Baja reports, tire rate, the width rule). The design
checks' pass, warning and fail thresholds are listed there too. Read it before relying on a result.

## How far to trust it

This is a design aid for comparing layouts, not a validated vehicle model. The limits that matter most:

- **Not measured against a car.** The default hardpoints are a representative Baja layout, not a specific team's car,
  and no result has been correlated with test data.
- **Rigid links, spherical joints, no compliance.** Bushing and frame flex are not modeled.
- **Estimated inertias.** Pitch and roll inertia come from the sprung mass and the wheelbase or track, not from
  measurement.
- **Simple tires.** A vertical spring that only pushes. No slip model; the grip coefficient you enter only sets the
  drivetrain's traction limit.
- **Cornering is steady state.** It is a quasi-static speed sweep at a fixed radius, not a transient maneuver. There
  are no anti-roll bars.
- **Link loads are quasi-static.** Unsprung inertia is ignored and brakes are assumed outboard.
- **The optimizer finds a starting point for CAD.** It does not check part strength or packaging beyond the clearances
  it lists.
- **Drivetrain defaults are illustrative.** The starter engine curve is not a measured curve, the CVT is ideal, and gear
  sizing is a preliminary bending and packaging screen.

Units are inches, pounds and degrees for suspension (the drivetrain engine works in SI). Axes: X forward, Y left, Z up,
origin on the ground at the axle centerline. Signs: camber negative is top in, toe positive is toe-in, wheel travel
positive is bump, link load positive is tension.

## Architecture

The physics has no dependency on React or the DOM, so it runs unchanged in Node, which is how it is tested.

```mermaid
flowchart LR
  E["src/engine<br/>kinematics, optimizer,<br/>simulations, link loads, drivetrain"]
  L["src/lib<br/>models, checks, scenarios,<br/>canvas renderers"]
  S["src/state<br/>one store: designs, models,<br/>sim results, undo history"]
  F["src/features<br/>one folder per page section"]
  C["src/components<br/>reusable UI, no app state"]
  E --> L --> S --> F
  C --> F
```

| Layer | Role |
| --- | --- |
| `src/engine` | Plain ES modules. `kin.js` solves the linkage, `simcore.js` and `response.js` integrate the drop and the seven-degree-of-freedom response with RK4, `loads.js` solves a 6×6 system on the upright, `optcore.js` runs Nelder-Mead with restarts and hard-limit penalties, `drivetrain.js` does gearing and performance. |
| `src/lib` | Pure functions on top of the engines: building a model from a design, roll center and axis, design-check rules, scenario playback, canvas drawings and three.js models. |
| `src/state` | A zustand store. It builds the models and simulation results once per change; everything else reads them. It also owns undo history and persistence. |
| `src/features` | The page sections. They format numbers and never derive them. |
| `src/components` | Layout, fields, tables and the chart component. |
| `server.js` | Express 5. Vite middleware in development, static `dist/` in production, `GET /api/health`. |
| `frame/` | The frame solver, in its own container: [OpenSees](https://opensees.berkeley.edu) behind a small HTTP service. `solver.py` is the whole translation between the app's frame (nodes, round tubes, supports, loads) and OpenSees, documented at its top for review. The server reaches it through `server/frame.js`; `src/engine/frame.js` holds the tube formulas (section properties, stress, inertia relief, node masses) and `src/lib/frame.js` the frame on the car (the default frame, pickups, solver requests, superposition); the Frame page reads them. |

Design decisions that hold the codebase together:

- **One home per calculation.** Each formula exists once, in `src/engine` or `src/lib`. A number shown in two places
  comes from the same function, and a test asserts that the optimizer, the checks and the simulations agree.
- **Derived state is computed once.** Components read the store through narrow selectors, and heavy work never runs in
  render. Simulations rerun on the next frame after a design, vehicle or setting change.
- **Every design edit is one path.** All edits go through a single store action that records an undo step, so undo,
  saved designs and the optimizer's apply behave the same way.
- **Preview before commit.** Optimizer and gear-sizing results are previewed and never written until applied. Editing
  the design invalidates a pending result.

`CLAUDE.md` is the detailed map: every module, the conventions, and the invariants. It is written for AI coding
assistants and is accurate for people too.

## Testing

| Suite | Command | Covers |
| --- | --- | --- |
| Unit and integration | `npm test` | The engines and `src/lib` directly, and the store's actions without rendering. |
| Frame solver | `node --test test/frame.test.js test/frame-car.test.js` | OpenSees in the `frame` container against hand-worked answers (each stiffness term in its place, cantilevers at any angle, bending with torsion, a fixed-fixed beam, a symmetric frame's reactions, superposition) and the frames it must refuse; then the frame on the car: pickups at the hardpoints, node masses at the sprung CG, inertia relief in equilibrium, the four corners' loads, superposition against a direct solve. Part of `npm test`; the solver parts skip when the container isn't running. |
| End to end | `npm run test:e2e` | The built app in Chromium at desktop, wide and phone widths: every page loads without errors or sideways scroll, settings, design editing and undo, an optimizer run. |

The physics tests check each calculation against an independent method rather than against a stored number:

- every rigid link keeps its length through the whole travel
- the roll center construction matches the contact patch's actual motion
- static shock force equals the virtual-work value (228.7 lb on the default front design, within 0.01 lb)
- the upright and both arms are each in force and moment equilibrium
- braking settles on the load transfer W · h · a ÷ wheelbase
- results do not move when the time step is made four times smaller

`test/defaults.test.js` pins the default design's headline numbers as a regression check after refactors:

| Default design | Front | Rear |
| --- | --- | --- |
| Wheel travel | 10.3 in | 12.0 in |
| Roll center height | 6.6 in | 6.05 in |
| Overall width | 62.4 in | 62.4 in |

A 2 ft drop peaks near 5.0 g, and a 30 ft radius at 20 mph gives 0.89 g and 2.95° of roll.

### The merge gate runs on your machine

A pull request merges into `main` on one check, `local`, and your own machine records it. GitHub does not test pull
requests.

- **On `git push`:** the pre-push hook (`scripts/verify.mjs`) takes the commit being pushed, merges it with `main` as
  the pull request would, and exports that to a temporary folder, so uncommitted work is never what gets tested. There
  it runs the unit tests, the end-to-end tests, builds the Docker image and checks it answers, and builds the frame
  solver's image and runs its tests against it (both skipped with a note when Docker isn't running). All of it takes about 80 seconds. If anything fails, the push stops.
- **The check:** once the push lands, the `local` check appears on the commit. Content that has already passed is
  remembered, so pushing it again runs nothing.
- **A commit without the check** (pushed with `--no-verify`, or made on GitHub, such as with "Update branch") can't
  merge until someone checks it out and runs `npm run verify`.
- **After the merge:** GitHub Actions (`.github/workflows/test.yml`) runs everything again on `main`, on Linux and
  Windows, as parallel jobs (`suite.yml`). Nobody waits for it. A failure there means `main` is broken by something
  your machine couldn't see: Windows, a skipped Docker build, or two pull requests that only fail together.

The `local` check is recorded by whoever pushes, so it is as trustworthy as the people with push access.

## Contributing

- Put a new equation in `src/engine` or `src/lib`, once, and add a check for it to `test/physics.test.js`.
- Add an end-to-end spec when adding a page-level interaction.
- Keep components to formatting. Read the store with narrow selectors.
- Styling goes in the global stylesheets under `src/styles`, as a component class or a token. No inline styles.
- Labels are sentence case.
- After a refactor, confirm the default-design numbers above still hold (`npm test` does this).
- After a visible change, regenerate this page's screenshots: with `npm run dev` running, `node docs/screenshots.mjs`.

## Deployment and data

Run it with Docker Compose, not a bare `docker build` / `docker run`: it is two containers, the app (the page and the
API on port 3000) and the frame solver (`frame`, OpenSees; the app finds it at `FRAME_URL`), and compose starts both
and connects them.

```sh
docker compose up -d --build                 # http://localhost:3000, and the frame solver beside it
docker compose up -d frame                   # just the frame solver, on 127.0.0.1:3010, for npm run dev and npm test
docker compose exec app node server/backup.js # copy of the profiles database to /data/backups/
```

The frame solver image is `linux/amd64`, because OpenSeesPy only ships x86-64 Linux builds; on Apple silicon Docker
runs it emulated, which is fast enough for a frame. OpenSeesPy is free for research, education and internal use; a
commercial product or service built on it needs a licence from its authors.

Profiles are shared by everyone using the same server. They are kept in SQLite at `/data/baja.db` in the container, on
the `baja-data` volume, so they survive rebuilds. Without Docker, `npm start` keeps them in `./data/` (set `DATA_DIR`
to move it). The server only accepts connections from this machine (`HOST`, default `127.0.0.1`; compose publishes
on `127.0.0.1` too). There is no login, so before opening it to a network, put it behind one.
Two people saving the same profile can't overwrite each other; the second is told it changed and can load it first.

Designs, vehicle settings, simulation settings and saved axle designs are stored in the browser's `localStorage` (keys
prefixed `baja-`) and never leave the device. Designs and profiles export and import as JSON files, and hardpoints and
travel sweeps export as CSV. The page loads its fonts from Google Fonts; it makes no other outside request.

## Working with an AI agent

The server offers design study tools over [MCP](https://modelcontextprotocol.io) at `/mcp`, so an agent such as
Claude Code or Codex can reason about trade-offs with the same models the pages use, instead of its own equations.

| Tool | What it does |
| --- | --- |
| `describe_model` | Every setting a change can name (path, unit, limits or allowed values), the test inputs, and every metric: what it means, which way is better, where it is calculated |
| `list_profiles`, `get_profile` | The team's saved profiles |
| `evaluate_car` | One car, optionally changed (`{ path, value }`, `{ path, by }`, `{ op: "variable", axle, id, by }` to move one of the optimizer's variables such as both lower pivots or the track, or `{ op: "fitTieRod", axle }` to re-solve bump steer as the Design tab does), through the geometry, sims, drivetrain runs and checks; lists the hardpoints the changes moved; `history` adds one scenario over time (drop, corner…) with its peaks |
| `compare_cars` | Up to 8 cars side by side: values, differences from a baseline car, the best of each row |
| `sweep_setting` | One setting (or a test input) through up to 25 values, everything else held, with the metrics you ask for; `after` changes (such as `fitTieRod`) are made at every point |
| `optimize_axle` | Runs the app's own hardpoint optimizer on one axle with the targets and variables the agent picks (from the Optimize tab's defaults); returns each target before and after, any hard limit still broken, and the points moved; can save the result as a proposal |
| `optimize_car`, `check_job`, `cancel_job` | Searches the whole car against an objective over the variables the agent picks (geometry on both axles and number settings), as a background job: progress, then the score and each term before and after, and changes that reproduce the car |
| `size_gears` | The drivetrain page's Size gears search on a car: gearboxes that meet speed, launch, grade, packaging and bending targets, smallest first, each judged on the whole car including the landing shock check |
| `list_objectives`, `save_objective` | The team's objectives: what a whole car should do, as weighted terms over the metrics (the optimizer's cost formula). `evaluate_car`, `compare_cars` and `sweep_setting` take `objective` and give each car a score and the limits it breaks. An agent saves one only with the goals and weights you give it |
| `show_on_screen` | Changes what your open pages show: a page or section, a saved car drawn beside yours, the Compare drawer's cars, a simulation scenario playing, `focus`: the one chart or Compare row it is talking about, scrolled into view and pulsing in the accent until you click, scroll or type, and `working`: a note of what it is doing, with a pulsing border round the window so you keep hands off. Never your car |
| `load_car`, `check_request` | Asks you to load a saved car: a banner says what it is, why and exactly what would change, with Show on the pages, Load and Dismiss. Nothing changes unless you click Load (and the previous setup can be put back) |
| `propose_car` | Saves a design as a new profile, "Proposal: …", marked as an agent's with its reasoning, and returns links that open the app with it beside your car |

A car an agent puts on your screen is saved first, as a proposal, and the agent says so in the chat: its name, what it
changes and what it costs. The screen only draws it beside yours; change or clear the comparison in the Compare drawer,
and delete proposals you don't want from the Profiles menu.

To watch an agent work, ask it to show you: `optimize_car` and `optimize_axle` with `show` draw the search's best car
so far beside yours as it improves (about once a second), on every chart and in the Compare drawer. While an agent
designs on your screen (a search it shows, or a note it sends with `working`), an accent border pulses round the window and
a pill above the dock says what it is doing, with Take over: that ends it, stops the search, and the agent is told you
took the screen back. It also ends by itself 90 s after the agent's last call. When a search ends, or you take over, a
better car is saved as a proposal and shown in its place.

A car can be `"current"`, the car on your screen: an open page sends it to the server as it changes and when you
switch to it, so with several pages open it is the one in use. Every tool but
`propose_car` only reads; `propose_car` adds a profile and never changes or deletes one, or anything on your screen. A
proposal shows up in the Profiles menu and in the Compare drawer at once, marked "Agent proposal" with its note; delete
it there when you're done. The same studies are plain HTTP too:
`GET /api/study/model`, `POST /api/study/evaluate`, `/compare`, `/sweep` (see `server/study.js`).

With the server running (`npm run dev`), Claude Code in this folder picks up `.mcp.json` and asks once to connect.
Elsewhere, `claude mcp add --transport http baja http://127.0.0.1:3000/mcp`. For Codex, add to `~/.codex/config.toml`:

```toml
[mcp_servers.baja]
url = "http://127.0.0.1:3000/mcp"
```

Use the port the server runs on (Docker compose: `PORT`, default 3000). `/mcp` answers requests from this machine
only, and refuses browser requests from other sites.

## Further reading

- [`CLAUDE.md`](CLAUDE.md): module map, conventions and invariants
- [`docs/optimizer-plan.md`](docs/optimizer-plan.md): the optimizer's design and what remains
- The Resources page in the app (its Models topics): each model's equations, assumptions and references

## License

[MIT](LICENSE). The dependencies keep their own licenses. OpenSeesPy, which the frame solver installs (and Docker
Compose builds by default), is free for research, education and internal use; a commercial product or service built on
it needs a licence from its authors (see [Deployment and data](#deployment-and-data)).

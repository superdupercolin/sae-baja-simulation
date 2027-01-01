# Baja SAE suspension design tool

A browser tool for a Baja SAE team's suspension lead. It models front and rear double A-arm (double wishbone) suspensions as independent designs on Fox Float 3 air shocks, and shows:

- **The viewer** (components/viewer `Viewer`) – the one box behind every 3D and 2D drawing: the car, the suspension
  drawings, the frame and the drivetrain. It is in the same place at the same height (`--viewer-h`) on every design page,
  right under the navbar (which marks the page: a page's h1, layout/Bento `PageTitle`, is for screen readers only), and has
  one rail of controls inside its top right corner, always in this order: view (one button showing the view's icon,
  viewer/ViewIcon; its list opens on hover, click or Enter), zoom in, zoom out, fit, settings (the drawing's own options,
  then how to use it), full page. Full page lifts the same box, drawing and all, over the page in the browser's top layer
  (nothing remounts; `fullFoot` brings what it covers, the simulation dock). A control a drawing can't use is disabled,
  never left out, and what a drawing says (its key, a message) lies over it (ViewerCorner, ViewerNote), so nothing moves
  when the view changes. A new drawing goes in a Viewer; a new option goes in its settings, not in a row above it.
  e2e/viewer.spec.js holds all of this.
- **Whole car** – 3D orbit view (iso / front / side / top / roll axis) with both axles, bump and roll playback, and readouts (with the ride-height design checks).
- **Geometry** – the whole car in 3D, or one axle's front or side drawing (2D) where points can be dragged or nudged
  (a drag elsewhere pans), with a compare ghost, all from the one view menu; the travel sliders under the viewer stay for
  both. The view choice is `edit.show`, `edit.ax` and `edit.view`. The **optimizer** is the Optimize tab of the Settings drawer beside the drawing. It holds cards for the points it may move (preset, or each variable and range), the
  limits it must hold and the targets it aims for (only targets in use are listed, one line each that opens to edit;
  others are added from a menu), and the roll axis helper; a pinned footer says what a run will do and holds run /
  apply / discard; a result is the first card (moves, checks before and after). Every typed input (hardpoints grouped by part, shock, spring and damping, wheel alignment, undo/redo,
  saved designs) is in the Design tab of the Settings drawer, which opens beside the page from the navbar's Settings gear.
  Suspension Settings tabs: Design | Optimize | Vehicle (car, unsprung, tires, traction, road) | Sims (scenario test inputs).
  Drivetrain has Design | Size gears | Vehicle | Sims (run duration, hill grade / length / entry speed, and the
  suspension drop height for the landing check); Resources shows only Vehicle.
- **Travel curves** – the wheel's alignment from full droop to full bump: camber, toe, half-track change and caster, front and rear
  overlaid. **Ride and roll** – motion ratio, wheel rate (lib/sims wheelRateSeries: the air spring through the motion
  ratio) and roll center through travel, and camber against body roll (lib/geometry rollCamber: pure roll about the axle
  centerline, no heave; the Corner test's roll angle marked). lib/constants CURVES lists the eight plots and their section.
- **Simulations** – a 1–3 ft drop (RK4 pitch-plane half car) and steady cornering from speed and turn radius (quasi-static roll).
- **Link loads** – forces at every joint of the front and rear left corners for the selected test, each with a 3D force diagram;
  hovering a member or orbiting picks it out on both. Rows of front then rear (diagram, table); at 1800+ px the section
  spans the page under both Simulation columns, one row of four from a 2190 px section (a 2250 px window: tables at full size, every range on one line).
- **Compare** – a drawer (the navbar's Compare button, on every page) in the Settings drawer's slot at the right edge:
  the car on screen against one saved car (a dropdown), for design trade-offs: each number's difference from the car
  on screen, the better of the two highlighted, checks with pass / warn / fail. The same choice draws the car dashed and
  dotted on every chart and drawing, so the drawer stays open across pages, beside them. Opening Settings closes it
  and the other way round (state/settingsDrawer); `#compare` (old links, proposals' compare links, show_on_screen
  page compare) opens it over the page in use and the address goes back to that page's. It is wider than Settings
  (`--compare-w` in styles/pages/compare.css: 600 px from a 1430 px window, never under 420 px): the width at which the longest row
  label is one line beside both cars' values. A text value wraps inside its own column. Each car's frame is judged
  after its other numbers (state/compare: the frame solver through /api/frame/analyze, then lib/frameCar
  frameMetrics): its Frame rows wait with "…", and a solver that isn't running is said under the Frame heading.
- **Frame** – the chassis frame (lib/frame, state/frame) as a 3D frame of round tubes solved by OpenSees in the frame
  container: the frame in 3D colored by each tube's margin to yield (a test, or all), a summary (tubes, nodes, tube
  weight, torsional stiffness, least margin and where, the rules), the roll cage rules (lib/frameRules: the 2026 Baja
  SAE Rules' Article B.3, each check pass / can't check / fail), the driver clearances of B.3.3 among them: the 95th
  percentile man and the 5th percentile woman (lib/driver seatedDriver), helmet on, in the seat as set (frameRules
  ruleSeat), measured to the convex hull of the rules' members (helmet 6 in and body 3 in to its sides, helmet 6 in
  under the RHO/BLC/CLC roof, everything inside the side-view outline), each test's most stressed tube, and every tube. The
  default frame is a simple cage, braced behind the rear roll hoop and ahead of it, built to those rules around the default car and the rules' range of drivers in the default seat,
  not the team's: it meets every check. Its front is a box: the front arms' rear pivots on the bulkhead's straight vertical
  (FBM-low, point F the lower rear pivot: a node may be both a pickup and a named point, up to D); the lower front
  pivot is the box's bottom front corner and its front vertical leans forward through the upper front pivot; the
  front shock top is on a rigid bracket to a node of the top rail (a pickup with `on`: its force and the moment of
  its offset go into that node, no tube). The rear arms' front pivots are on the RRH's side legs between A and S (the
  firewall), their rear pivots on one straight rear vertical up to R, with engine-bay rails between them; the rear
  shock top is on a short post to the S–R bar (primary). The RRH is flat (one plane through A and S), flares out to the shoulder belt bar and angles in to
  B; the SIM flares out at its middle for the knees, with posts up to C and down to the LFS. The tie rod and toe link
  inner ends aren't frame nodes: free in space, their loads aren't applied (lib/frame testStress `free`, listed on
  the page). Simulation's Whole car title row gives the frame's least margin in the test on screen with its check, as the
  charts' headers give their limits: a link to it
  (features/frame FrameLine). Each tube is colored along its length (lib/frame testStress `along`: the stress at 9 stations, the moment
  linear between the end moments; engine stressAlong). Pointing at a tube or node in the drawing names it, and a tube's margin there. Its Settings tab (Frame | Vehicle)
  holds the two tube types (shown in in, Msi, ksi; kept in psi), free node coordinates, the layout (split a tube at a
  node, add a tube or a free node; both sides at once by default, at the twin node or tube), each tube's type and a
  delete button, and frame files (CSV or JSON: open, download, default frame). Every saved car carries its frame, and
  Compare judges each car's (lib/frameCar): its Frame rows and the frame yield and roll cage rules checks. Pickup nodes are suspension hardpoints (front shifted by the
  wheelbase, right mirrored) and move with them. The Whole car view draws the frame's tubes.
- A further tab, **Resources**, is a document (features/notes Notes): a sidebar of topics in groups
  (lib/assumptions TOPIC_GROUPS: Get started, Basics, Suspension, Simulation, Frame, Drivetrain, Checks and optimizers;
  glass, sticky under the navbar) beside the one topic on screen, with previous / next links at its end (the sidebar's
  order). Each topic has its address, `#ref-<id>`, and `#resources` (or `#assumptions`, its old name; agents' page
  `assumptions` too) opens the first; a topic opens at the top of the
  page, and a topic change (not the first load) puts the focus on its title. Where the workspace is under 1100 px (a phone, a drawer open) a framed topic picker (a select) stands in for
  the sidebar. The navbar's second row links to the page's three parts, How to, Terms and Models (the first model), the
  one in use marked (not the groups: four of them share a page link's name), so the title lines up with the one on Drivetrain. From 1800 px the page is as wide as the navbar and a model's tiles stop at 1680 px.
  It opens with **How to** (lib/howto; features/notes HowTo): the common jobs (set
  up the car, move a hardpoint, optimize, test, compare, size gears, check the frame, work with an agent), a tile each
  of numbered steps. A step's Show me goes where it means, as an agent points (state/live applyShow for a lib/focus
  chart; a Settings tab on its page; the Compare drawer; the Profiles menu), and test/learn.test.js finds each **bold**
  control label in src/, so a renamed button fails it. Then **Terms** (lib/glossary; features/notes Glossary): each term on
  the pages (camber, scrub radius, motion ratio, CVT, margin to yield, ...) in a sentence, why it matters on a dirt car,
  its limits from lib/checks and the car on screen's number, with a picture of the picked term
  (features/notes ConceptView: lib/draw/concepts poses the car, frames the Whole car renderer on the part and draws the
  angle, point or path on it; the drivetrain's terms keep the 2D pitch circles and belt for direct size comparisons, the frame's the Frame page's drawing).
  Each view's focus frames it for a squarish picture; drawConcept then zooms it (up to 1.8×) and centers it on what it
  draws on the canvas over its loop's poses (scene3d renderScene's `box` and the kit's marks), once per view, car and
  size, so a tall or wide picture fills; a view that crops the car keeps its crop.
  Terms takes the window when its column has room for two (Notes useRoom: 720 px wide, 460 px of window under it;
  `reference-page--fill`, `terms--split`): the workspace is one window tall and the page fills what the navbar leaves,
  so nothing scrolls but the list in its tile, which the topic's title heads (so the list, the picture and the sidebar
  start on one line), and the picture beside it runs from there to the foot of the window (its canvas fills its box, lib/draw/canvas fitCanvas; the caption has one height, so the drawing keeps
  its size from term to term; from 1800 px the list stops at 620 px and the picture takes the rest, to 1280 px).
  Without that room (a phone, a short window) the page scrolls and the picture opens in the list under the picked
  term, the page moved so that term stays where it was tapped. The picked term is kept while the app is open.
  Then it is the model reference: one topic per model (conventions, vehicle,
  linkage, roll center, spring and damper, road response, drop, cornering, link loads, frame, driver, design checks, optimizer,
  whole-car optimizer, engine and CVT, acceleration, powertrain in the other tests, gears), each with its equations typeset (KaTeX) beside short lists of what it assumes, what it
  doesn't model and its sources (the lists stay in view beside longer equations; stacked in a column under 860 px).

The rear can also be a **trailing arm with two lateral links** (engine/trailingArm, docs/trailing-arm-plan.md), for a
layout trade-off: a saved car (profile) with one is compared, simulated and studied like any other, by agents too, and
the pages load one (store `assertAppDesign`: a trailing arm on the rear only): the 3D car and Geometry's 2D views draw
it (the arm filled in the axle's color, its links, the shock on the arm; drag handles are its own points, editPoints
`handlesFor`), the Design tab lists its points (constants TRAILING_PARTS) to type into, link loads draw its members,
the frame takes its pickups (pivot, link1I, link2I, shkU); the Optimize tab's search and Fix bump steer are the
A-arm's and say so (store TRAILING_OPT). Compared, it is drawn dashed in
the 3D car (heavier, the arm filled, so it reads through the car's own A-arm) and in Geometry's 2D front and side
views (lib/suspensionModel modelMembers); the 3D car leaves out an axle the compared car shares (lib/designs sameGeometry); its points aren't in the
hardpoint table's differences.

Units are inches, pounds, degrees. Axes: X forward, Y left (outboard for the left corner), Z up; origin on the ground at the axle centerline. Only the left corner is solved; the right is mirrored.

## Shared simulation workspace

The main pages are Suspension (design), Drivetrain (design), Simulation (tests) and Resources; Compare is a drawer over any of them.
Simulation owns the only playback dock and the Tests settings tab (suspension and drivetrain test conditions together).
`src/features/sims/SimulationPage.jsx` renders the animated car, powertrain, both response chart
sections and link loads (the only place they are shown; Static is the ride-height case). Every test shows the same tiles
(no tile or section appears or disappears with the test): every test has powertrain plots (`sims.powertrain`: the
full-throttle runs, and lib/driveSims `powertrainTraces` for the rest: Static at rest, Bump and Roll at the road speed,
Corner over its speed sweep with the friction circle's grip left for drive, Brake from its initial speed to a stop,
Drop's landing shock); a plot a test doesn't model (engine speed at rest, braking or in a drop; a drop's speed and
distance) is empty with a line saying why, at a drawn plot's height. The CVT belt follows any test with a ratio, else
it is drawn at its launch ratio; Suspension response comes first. The gearbox landing check lives only in the Drivetrain design summary (#sim-landing, for old links and agents, still opens Simulation on Drop). Every page opens Settings from the navbar's gear (the dock has none). Design pages have static diagrams;
suspension travel sliders remain available. `simulationView` gates playback in geometry hooks, preserving the
selected scenario and clock when switching pages. Old `#sec-sims` and `#drive-sims` links open Simulation. Its navbar's
second row links to its sections (SimulationPage SIM_SECTIONS: #sec-vehicle, #sec-sims, #drive-sims, #sec-loads), as
the design pages do.
The eight plots (Suspension response, then Speed and powertrain) are one size (tiles as tall as a DRIVE_H plot's;
SIM_PLOT_MIN is their least height) and follow the same column rules. With 1800+ px available (the Settings drawer excluded), Simulation and its navbar take the whole window: the
animated views in a left column (`.simulation-side`) and the charts in the right one (`.simulation-main`), two equal
columns 28 px apart as on Drivetrain (the car where the gearbox sits), share one grid
of rows (`.simulation-columns`; every level down to the tiles is a subgrid, so `#drive-sims` drops its size
containment there): plots two to a row, Whole car spans the first three rows of plots and Powertrain the last (its
DriveView fits the projected model and labels to the row). The rows share the window's height (`--sim-row`, 220 to 310 px), so on
a 32-inch monitor every row is in view above the dock. Past 3628 px of page (an 1800 px chart column) plots are four to a
row, the car beside Suspension response and the powertrain beside its own. Each section's messages are one `.sim-notes`
row. Wheel travel's and Tire load's headers give each axle's most stroke used and least tire load in the test on
screen (lib/sims scenarioLimits), marked when lib/checks warns or fails; the drop's tires aren't judged for lift. Link loads (underneath) span both columns. Below 1800 px the wrappers are
`display: contents` and the sections stack.

`lib/sims.runSims` accepts optional `{ c, curve, inputs }` drivetrain inputs and returns one `{ scenarios, runs,
powertrain, landing, suspension, ax, drop, corner }` result (`runs`: accel and hill only, which link loads read;
`powertrain`: every test's powertrain plots). The vehicle store computes this once per change and subscribes to
changes in the saved drivetrain and drivetrain test inputs. `state/driveSims` now holds test inputs only;
`state/store` owns all scenario selection and playback. There is no separate DriveDock.

Acceleration accepts an optional suspension context. With it, the longitudinal speed and 14 suspension state
variables are integrated together at 1 ms with RK4. `engine/response.responseSystem` supplies the same force
and motion equations as the road tests. Each stage reads normal loads for grip and feeds longitudinal acceleration
into pitch; hill runs settle on the slope before release. `launchState` retains an equilibrium fallback for static
tradeoff calculations. Event comparisons and reduction sweeps use the coupled context. `buildCar` uses the same
runner for overlays, profile metrics and study histories; powered histories include powertrain channels.

Drivetrain architecture event times and reduction sweeps run in `workers/driveAnalysis.js`, using the same
coupled engine with axle models reconstructed from their original inputs. `useDriveAnalysis` caches completed
results across page visits and terminates outdated work; no full sweep runs during React rendering.
Simulation's link load table shows current values and signed (min, max) over every recorded sample of the selected
test, using `lib/sims.scenarioLoadRanges`; ranges recalculate for design/test/axle changes, never for playback time.

The older module descriptions below describe the original design and may mention the former per-page docks.

Settings' Vehicle tab, Driver illustration, holds Show driver (it turns the Whole car view to the Side camera), the
driver's size (95th percentile man, the default; median man; 5th percentile woman: US adults, NHANES 2015–2018; or
Custom: typing a stature or weight makes it Custom), and the seat: hip position ahead of the rear axle, hip height at
ride height, and recline from vertical (Reset puts back only the seat), and the helmet, one size for every driver
(width and height, crown to chin bar; 10.5 by 11.5 in is a placeholder until the team measures its largest helmet); the Whole car view has no driver controls of
its own. The driver follows orbit and the Roll axis view (its side outline there). The Whole
car view's and the link-load diagrams' axis triads are labeled X, Y, Z (ISO 8855, the app's own axes: X forward, Y
left, Z up), drawn in a fixed corner of the canvas; playback draws no
time or load text over the car (those are on the dock and the charts). The CG labels stay with their markers. `lib/driver.seatedDriver` supplies the 3D body
(tapered capsules sized from stature and weight, posed in the seat, and the helmet as set), its side outline and an explicitly
illustrative segment-weighted CG (Dempster's shares); accent diamond = estimated driver CG, quartered circle = whole-car
CG. The driver and both markers follow the chassis transform in simulations. `state/driver` persists these view
preferences only (`baja-driver-view-v2`; the driver is shown by default, a v1 save brings only its seat and recline,
and a v2 save from before sizes gets the default size); they do not change vehicle weight/CG, profiles or simulation results.

## Layout

```
index.html              Vite entry (fonts, #root)
src/main.jsx            mounts <App/>, imports the global stylesheet
src/Pages.jsx           hash routing between pages (#suspension, #frame, #drivetrain, #simulation, #resources (#assumptions, its old name); #compare opens the Compare drawer) under one Navbar
                        and their section anchors (#sec-*, #drive-*; the Resources page's #ref-* are its topics, one on
                        screen at a time: lib/assumptions topicOf); drivetrain wraps page and drawer in DriveWorkspace.
                        A page change is a view transition (turnPage; layout.css "page transitions"): the page slides
                        toward the chosen page in navbar order and cross-fades in 220 ms; navbar, dock and Settings
                        drawer have their own transition names and stay put. Section links, reduced motion and browsers
                        without document.startViewTransition change at once
src/App.jsx             suspension page sections in reading order. Exports SuspensionNav (section links), shown as
                        the navbar's second row

src/engine/             calculation engines, plain ES modules with no DOM use (default export each):
  kin.js                kinematic solver: prepare, solve(S, theta, rack), carry (upright-fixed point), sweep, travelLimits,
                        measure (the roll center lives in lib/geometry.js)
  optcore.js            optimizer: metrics(g, ctx) for ~23 targets and hard limits (goal / at least / at most / minimize,
                        tolerance, priority, hard); 18 variables in presets (arm pivots and tilts, ball joints, shock
                        mounts, track); engine/search's multistart Nelder-Mead; stage 2 grid-searches the inner tie rod
                        (lib/geometry tieRodSearch)
  trailingArm.js        the linked trailing arm (rear): one rigid arm and carrier on a spherical front joint, two lateral
                        links with ball joints at both ends, the shock on the arm; solved by wheel travel (prepare,
                        solveAtTravel, sweep with typed stops, carry) and its 6x6 equilibrium (solveLoads)
  search.js             the search both optimizers share: NM (Nelder-Mead, stepped) and multistart (restarts while they
                        help, an escalating hard-limit penalty, new runs from random points or near the best, seeded;
                        optional patience); optcore's results are byte-identical to before it was split out
  simcore.js            axleModel (cubic air spring with progression, digressive damper, bottom-out cup), drop(), corner(),
                        sprung() (sprung weight and its CG) and tireDamping(), shared with response.js
  response.js           seven-degree-of-freedom response (bump, roll, brake, static); START and brakeLevel(p, t)
  loads.js              link loads: 6x6 linear system on the upright, then the shock-carrying arm about its pivot axis
  frame.js              the frame's round tubes around the frame solver (frame/): tube (A, I, J = 2I from OD and wall),
                        section (what the solver takes), memberForces (a member's local end forces read as axial + tension,
                        torque, shear, larger end moment) and stress (|N|/A + Mc/I with Tc/J, von Mises);
                        inertiaRelief (the rigid-body acceleration that balances loads on a free frame), sprungCG,
                        nodeMasses (the sprung weight on the nodes, centered on the sprung CG), torsionalStiffness
  drivetrain.js         SI. gearbox (ratios, tooth loads, Lewis bending), gearBody (the driven gears' rim, thin web with seven swept windows and hub, from a stress study of the default gears; drawn by lib/drive3d and weighed by gearMass), operatingPoint / performance (ideal CVT, force
                        against speed), sizeGears, shaftPoints; full-throttle runs: acceleration(c, curve, { duration,
                        grade, entry, until, splits, ratio }) is the one run model (launchState: rotating inertia,
                        load transfer onto the driven tires, grip limit solved with the acceleration) behind the
                        acceleration event, the hill climb, steepestGrade and reductionSweep; roadLoad; gripTorque and
                        backdriven (the landing shock through the gears)
                        Driven axle settings are axle (solid by default or locking) and axleLocked (false for open).
                        axleGrip combines tire grip per driven axle. axleScrub and axleMass feed lib/driveSims
                        axleMetrics with lib/checks checkDiff. Compare names them scrub, axlemass and diffcheck.

src/lib/                pure functions on top of the engines (no React, no DOM except draw/ and car3d/viewport.js):
  constants.js          shock presets, default designs, vehicle/sim defaults and limits, camera presets, storage keys
  format.js             fmt (true minus, fixed decimals), fixed (plain toFixed, em dash), ticks, clone/clamp, cx (class
                        names), plural, localStorage helpers
  vehicle.js            readVehicle (the vehicle from its save and the older keys), rollingDiameter, vehicleDriveInputs
                        (what the drivetrain takes from the vehicle)
  driveSettings.js      the saved drivetrain design: readDriveSettings, validCurve / readCurve, storage keys
  driveSims.js          the drivetrain page's simulations: DRIVE_SCENARIOS and their test inputs (defaults, limits,
                        `baja-drivetrain-sims-v1`), runDriveSims (both runs), powertrainTraces (the other tests'
                        powertrain plots, POWERTRAIN_HINT; corner grip is engine/drivetrain cornerGrip), driveEvents (100 / 150 ft times and
                        steepest launch grade of one design), landingLoad / landingCheck (the suspension drop sim's
                        peak tire load back through the gears), playback clock (advance, rowAt), the shaft layout's
                        CVT belt (beltRadii: one belt length at every ratio, schematic proportions; sheaveRadii)
  assumptions.js        the model reference, REFERENCE: per model { id, nav, title, summary, one body (terms = definitions,
                        table = the design checks' thresholds from lib/checks, or equations: { name, tex (LaTeX; \qquad
                        separates the parts the page may wrap), where (what the symbols are), home (file#function that
                        holds the calculation) }), assumes, omits, sources }. Text is plain: [label](url) for a source,
                        $LaTeX$ for inline math, **bold** for a control's label, backticks for a command (textParts).
                        The Resources page (features/notes: Notes, ReferenceNav; Tex.jsx sets the math with KaTeX)
                        renders it and describe_model hands it to agents
                        (referenceText). It documents the equations; it never computes with them. A change to a
                        model's equation or constant changes its entry here too (test/reference.test.js).
                        TOPIC_GROUPS / TOPICS / topicOf: the page's topics (How to, Terms, then each model by id) in the
                        sidebar's groups and reading order, and the topic an address opens; a new model needs a group
  howto.js              the How to guides: HOWTO (per job: title, when, steps; a step's text names controls in **bold**
                        and commands in backticks, and its show is where Show me goes)
  glossary.js           the Terms: GLOSSARY (per group, each term's what / dirt text, limits from lib/checks, the car's
                        number, its picture (a lib/draw/concepts id, or cvt / gears / frame) and reference section),
                        glossaryText (describe_model's glossary), GLOSSARY_SOURCES
  frameRules.js         the Baja SAE roll cage rules (2026, Rev A; RULEBOOK, RULES: one home for their numbers) checked on a
                        placed frame through its named points (node point AL, BR, …) and member roles (RRH, RHO, FBM-up,
                        …): materials (primaryStrength: Kb = E·I, Sb = Sy·I/c), member lengths between named points
                        (a longer one needs a 'support' tube from its middle, or its bend, to a named point),
                        cross members, the RRH with its cross members, LDB and belt bar in one plane (and the roof in one), RRH
                        lean / width / seat ahead, LDB, RHO height and C ahead of the seat, SIM height,
                        D and F past the feet, the shoes 1 in behind the front (under that a warning: more structure over the toes), FBM angle, fore-aft bracing (rear: point R, the B–R–S or A triangle and the
                        RLC; front: point P, a FAB member from the FBM up within 5 in of C down to P on the SIM, P held up
                        to Q on the LFS, its triangle with the FBM and SIM, and then no FBM angle limit; or both), UST; the
                        seat from lib/driver seatReference. A
                        'nose' design (points E and G marked: the SIM carried on past D to G, the LFS past F to E, GLC and
                        ELC) judges the feet by the nose's planes (behind G–E, below G–D; seatReference feet) instead, so D
                        may sit over the legs, the DLC is optional and the SIM's height holds only from S to D
  driver.js             the seated driver: DRIVER_SIZES (NHANES 2015–2018 presets), readDriver, driverSize,
                        seatedDriver (segments: tapered capsules and the helmet, what the 3D views draw and the
                        clearances measure; seat as 3D quads; side-view shapes; joints; an illustrative CG), seatReference
                        (where the roll cage rules measure from: seat bottom, template point, heels, toes and feet, seat back, and the seat position the drivers are placed at)
  frame.js              the chassis frame: FRAME_DEF (the default frame, a rules-built cage), ROLE_INFO, TYPES_DEF, readFrame, placeFrame (nodes placed: pickups
                        from the hardpoints), frameMasses, unitRequest (a unit load per pickup and direction with its
                        inertia relief, on 3-2-1 supports), twistRequest / readTwist, unitTable + testStress (a test's peak
                        stress per tube by superposition over its samples), frameSummary, frameCSV / readFrameFile;
                        the layout's edits (splitTube, addTube, removeTube, placeNode, with mirrorNode / mirrorTube for
                        both sides), the Settings Frame tab's and agents' frame ops alike
  frameCar.js           a saved car's frame judged as the Frame page judges the car on screen: frameRequest (the
                        /api/frame/analyze body for a buildCar car), frameMetrics (tube weight, tubes, rules verdict, and
                        from the solver's answer torsional stiffness, least margin and where, loads off the frame, the
                        checkFrame state; the layout's numbers alone when the solver isn't running), freeLabel
  profiles.js           profile format { vehicle, designs (no tires), drive, frame (default when missing), seat (only for a
                        car whose cockpit isn't where the default seat is; loading one keeps this browser's own seat and
                        puts it back with the next car, state/driver takeSeat) }: profileOf, readProfile, sameProfile, files
  templates.js          the app's starting cars, TEMPLATES (templates/*.js, one profile each): one per layout, the rear
                        (double A-arm or trailing arm) against the cage's bracing (rear or front), and one with the engine inside the
                        frame (6 in longer behind the seat, wider rear arms, the shock on the upper arm); each passing every design
                        check, roll cage rule and frame margin on the default tests and drivetrain (test/templates.test.js);
                        the Profiles menu's Start from, and agents' car "template:<id>" (server/study)
  compare.js            buildCar (a profile's designs on its tires, models and sims: the one way a saved car is put
                        together, for Compare columns, studies and the charts' compared profile), driveOf (its drivetrain
                        inputs), profileMetrics (one profile's whole car through the pages' own models, sims, checks and drivetrain
                        runs, ~0.2 s; with `need` (metric ids) it leaves out what they don't use: the response tests,
                        full-throttle runs, event times and link loads, ~30 ms for a geometry or cornering objective),
                        COMPARE_GROUPS (the table's rows: value, unit, which way is better), bestColumns
                        (judged at shown precision), signature, statusBy (worst check of front / rear / drivetrain),
                        checkList (every check by state, for agents: crit, warn, and unchecked with why: the frame,
                        tests a request's metrics skipped, a failed sim; evaluate, compare, sweep and both optimizers give it).
                        A check row with a number (`num`: width, sag, steer, droplimit, bottomout, wheellift, gears) can
                        be an objective term. Simulations has every test's worst per axle (strokemax, tiremin, and the
                        test and moment of each); Checks has bottomout and wheellift over every test.
                        Rates: wheel rate and ride frequency per axle (simcore axleModel), roll gradient and front
                        share of load transfer (simcore corner).
                        Frame (frameweight, frametubes, framestiff, framemargin, framewhere, framefree: `frame: true`,
                        read from m.frame, which profileMetrics leaves out: lib/frameCar adds it once the solver
                        answers; keepCar returns the built car for it) and the checks framecheck and rulescheck.
                        Groups include Geometry detail (geo-*: engine/optcore metrics per axle, with each axle's Optimize
                        tab default in the about text), Link loads (load-<member>-<axle>: each member's peak force over
                        every sample of every test, peakLoads on lib/sims scenarioLoadRanges; loadtest-<axle>: the
                        largest and its test) and per-stage gear margins. Each row also says what it is (`about`) and where
                        it is calculated (`source`), which /api/study/model hands to agents
  evaluate.js           design studies on profileMetrics, for agents and scripts: applyChanges (edit a profile by setting
                        path, { path, value } or { path, by }, checked against limits and read back, or by an op: OPS
                        fitTieRod = lib/geometry bestInnerTieRod on the car as changed so far, variable = one optimizer
                        variable via optcore applyVars, e.g. lz both lower pivots; sweepCar takes `variable` too), movedPoints, evaluateCar,
                        compareCars, sweepCar (one setting, or a test input as tests.H, through up to 25 values),
                        scenarioHistory (one scenario over time, thinned, every peak kept, with stroke used per wheel
                        and the test's limits; evaluate's `history`), testLimits (every test's extremes against
                        LIMIT_THRESHOLDS; evaluate's `limits`),
                        optimizeCar (one axle of a profile through lib/optimizer, back in the profile's coordinates,
                        from the user's shared Optimize settings or the defaults), readObjective / scoreMetrics (a
                        whole-car objective scored with optcore softCost; evaluate, compare and sweep take `objective`),
                        PARAMETERS / TESTS / describeModel, GUIDANCE (how the settings behave, each checked in study.test.js;
                        also the MCP instructions)
  optimizer.js          the optimizer as the app runs it, for the Optimize tab and the optimize tool: OPT (engine/optcore
                        with the geometry helpers), optContext, activeVars, canChange, initOpt (settings from a save or
                        the defaults), runPlan / runBudget, finishRun (a result rounded, shock refit, model built, moves),
                        optimizeDesign (a whole run at once), optSettings (a request's preset / variables / targets),
                        describeOptimizer (cost, presets, variables, targets for describe_model)
  carOptimizer.js       the whole-car optimizer, for agents (optimize_car): readCarVariables (optimizer variables per axle
                        and number settings by path, at most 10, each scaled to [-1, 1] with 0 the car as given),
                        carOptimizer (tick / stop / result: cost = the objective's score + hard terms and failing checks
                        as engine/search's escalating penalty; tie rod placed each candidate, grid-fitted at the end;
                        profileMetrics with `need`); a result's `changes` reproduce its car through applyChanges
  gearSizing.js         sizeCarGears: the Size gears search (engine/drivetrain sizeGears) on a car, each candidate as
                        drive.settings changes judged on the whole car (landing included), optional minLanding;
                        SIZING_LIMITS (the form's and the tool's target ranges)
  suspensionArchitecture.js  a design's layout (`arch`: 'aarm', the default for every older save, or
                        'trailing-links', rear only), its point keys and names (TRAILING_POINTS), assertAppDesign (what the pages hold: a trailing arm on the rear only)
  suspensionModel.js    the one model interface over both layouts, by wheel travel (prepareModel, solveModelTravel,
                        modelMembers for drawings); geometry, sims and loads use it
  geometry.js           buildModel (sweep + view bounds), corner states for a slider position, roll center/axis,
                        rideFacts, bump-steer search, shock refit helpers, groundDesign/shiftZ, armInfo, sweep and
                        hardpoint CSV; bumpClearancePoint (which point sets bumpClearance); trailingMetrics (optcore's
                        measurements that apply to a trailing arm, and pivotTilt: its front joint's tilt off a bolt across the car)
  editPoints.js         grab handles of the design drawing and how a selection (point or pivot pair) maps to points
  history.js            undo/redo stacks (pure); designs.js: saved-design and design-file helpers, pointMoves; download.js
  checks.js             design-check rules (width, sag, travel limit, bump steer, toe near ride height (checkToeSlope on
                        lib/geometry toeNearRide: the steepest slope within TOE_SPAN in, the rear toeing out into bump),
                        camber in the corner (checkRollCamber: the corner sim's outside tire camO), drop, cornering lift;
                        GUIDES: the rules of thumb for a dirt car (camber gain and at full bump, caster, trail, scrub, KPI,
                        motion ratio and its progression, half-track change, clearance at full bump, roll center, ride
                        frequency, roll gradient) as one-sided levels: judgeGuide judges, guideLimits draws, guideText
                        words them; they count in a car's status and a 'crit' one is a broken limit to the optimizers; over every test
                        (lib/sims axleEnvelope): checkBottom (stroke used, the drop's thresholds) and checkWheelLift (0 lb
                        in any test but the drop, a warning), [null, null] when the tests weren't run; gear bending and
                        landing shock, checkBending / checkLanding, which Compare and studies count in a car's status), shared by
                        Readouts (width, sag, travel limit) and the optimizer's before / after table
  sims.js               runSims -> { ax, drop, corner, scenarios } or { error }; scenarioLoad (the one link-load path:
                        the loads at a moment of a scenario); playback range and frames for the 3D view; scenarioLimits
                        (every test's extremes per axle: stroke used (strokeAt, as the drop's), wheel travel, tire load,
                        camber, with time and wheel) and axleEnvelope (an axle's worst over them), read by the checks,
                        Compare's every-test rows, agents' limits and Simulation's wheel travel and tire load headers
  chartLayout.js        layout of one line chart (plot box, scales, ticks, mark labels), pointer -> x, hover chip placement
  caseStress/           the gearbox case's saved stress study, solved ahead of time (src/assets/gearbox-stress: study.json and
                        surface.bin, both needed or the section is absent; found by features/drivetrain/caseStudy, so Vite
                        puts them in the app and the demo alike; the numbers need only study.json, the surface is fetched
                        once the viewport can draw, and a surface that won't read leaves the numbers standing). study.js reads and checks both files; ramp.js is the stress
                        color scale; view.js the projection (the study's axes stood up in drive3d's); and, loaded with
                        three.js: surface.js (openStudy, cutFaces, picker), section.js (a cut's closed outlines, filled),
                        model.js (stress, movement, slide and cut are shader numbers; a setting never rebuilds a mesh).
                        Nothing in the app reads its numbers as a check (test/case-stress.test.js, on a made-up study)
  car3d/                lazy three.js views for Whole car, Frame, the drivetrain and Case stress (hooks/useSolidViewport). viewport.js draws on
                        demand behind the orbit canvas. model.js places the body with playbackFrame's xform. Chassis,
                        driver, wheels and suspension use the same inches and axes as the solver. Frame shows the
                        stress stations on the tubes. The canvas retains labels, ghosts, picking and the fallback.
                        powertrain.js draws the engine, CVT and gearbox behind the firewall on Whole car, for looks: no
                        model reads them
  powertrain.js         where that drawing stands: LAYOUTS (inside the frame over the axle, its output shaft above the wheel centers so the case clears the lower rails, or behind it), the SPACE each
                        shape takes in its own axes, and layoutFor, the first layout with no frame tube's centerline
                        through it, or null (the trailing-arm templates' narrow rear, an edited frame: no engine). Changing
                        the drawing changes SPACE (test/powertrain.test.js holds one inside the other)
  drive3d/              layout.js places the shafts and gear planes in mm, fits the projection and packs SVG labels
                        into screen-space rows. The lazy viewport imports model.js, gear.js (phased involute teeth),
                        cvt.js (belt sections and sheaves) and motion.js (slowed shaft rotation from run speeds).
                        Playback updates transforms only. The 2D GearDiagram covers loading, WebGL loss, draw errors and any design `drivable`
                        refuses (a tooth count outside 8-240 or a module, face width or CVT ratio outside the design tools' limits, e.g.
                        from an imported profile: the model's size follows the tooth count); the saved values stay. Each stage has its own
                        plane, the first beside the CVT and the last nearest the eye, so the input shaft passes no other gear.
                        case.js is the optional case (viewer settings, Case: hidden, see-through or solid; useSaved keeps
                        the choice): one casting swept round the shafts and gears of any drivable design, built the
                        first time it is shown and only shown or hidden after that. A picture: nothing reads it.
  draw/                 canvas renderers: frontView (editable, ghost), cornerSide (one corner from the side), scene3d
                        (orbit view; the frame's tubes when given; focus frames one place; returns its projection),
                        sideView (roll axis), loadsDiagram, frame3d (the Frame page's view, pickMember), concepts (the
                        Terms' pictures: CONCEPTS per term, conceptPose, drawConcept over scene3d); canvas.js helpers

src/state/store.js      zustand store: designs + models, rack, slider positions, mode, vehicle, sim settings and results,
                        playback, link-load UI, optimizer (a run's result is `opt[ax].candidate`, previewed until applied or discarded), design editing (hist, edit, library, loaded, compare, optBase); all actions; animation loops (play, playback, optimizer);
                        sims rerun on the next frame after any design/vehicle/sim change. Persists to localStorage.
src/state/startCar.js   START, the car a browser opens with and Default design / Default frame go back to: the built-in one, or
                        in the public demo (lib/demo) the starting car with its engine inside the frame, unless that visitor
                        had already changed the built-in car (test/demo.test.js)
src/state/settingsDrawer.js  whether the Settings drawer (and its tab) or the Compare drawer is open: one at a time (UI only)
src/state/drive.js      the saved drivetrain design (settings, engine curve), shared by the drivetrain page and profiles
src/state/driveSims.js  drivetrain test inputs (saved separately from profiles). The shared store owns playback.
src/state/profiles.js   the team's profiles, from /api/profiles (fetched when the menu opens): save / update (with
                        the version, so a newer save isn't overwritten) / load (store `loadCar`: one undo step per axle,
                        tag `profile`) / put back what was there before / delete / file export and import / loadTemplate
                        (a starting car from lib/templates, unsaved, with the same way back)
src/state/driver.js     the driver illustration's view preferences (`baja-driver-view-v2`: show, size, seat), never physics
src/state/frame.js      the frame (`baja-frame-v1`, and in profiles), its edits, and its analysis: startFrame (main.jsx) posts
                        to /api/frame/analyze half a second after the frame, a hardpoint or the vehicle changes, then sums
                        each test (lib/frame testStress) one per tick off the render; resultsCurrent says if they fit the car
src/state/compare.js    Compare page results by signature (the car on screen and the compared car, state/overlay), worked out
                        one per tick off the render, rerun only when a profile or the test inputs change; the objective
src/state/live.js       started by main.jsx: sends the car on screen with its Optimize settings and test inputs (PUT
                        /api/current, 0.5 s after a change), refreshes
                        the profiles on the server's events, applies a link's ?show= / ?compare= then drops them,
                        applies agents' view changes (applyShow: page, section, the car shown, Compare picks, scenario);
                        checkBuild: when the stream reconnects or the page gets focus again and the server serves another
                        build (its entry script differs), the page reloads onto it (not while a field is being typed in)
                        and follows the agent's preview; each time the event stream (re)connects it fetches requests,
                        the preview and the profiles again, so nothing sent while the server was away is missed
src/state/agent.js      agents' load requests for the banner (features/agent AgentRequests, mounted by main.jsx): Show on
                        the pages, Load (the profiles store's load, so it can be put back) or Dismiss. A forced request
                        (load_car force) is loaded by every page open when it was made, once per tab (sessionStorage), and
                        AgentLoaded then says so in a modal: the car, the agent's note, what changed, Undo load and OK
src/state/preview.js    a search an agent shows on the pages (server/live's preview), from the `preview` events: while it
                        runs, its best car so far (not saved) is the compared car unless the user picks another (state/overlay
                        useOverlayEntry, id PREVIEW_ID: every chart, and the Compare drawer, which lists it as "(agent
                        search, running)"), and the screen says an agent is designing (features/agent AgentWorking, with
                        its score). When it ends the server saves a better car as a proposal and shows it in its place,
                        so there is nothing for the user to save or close: the agent says in the chat what it saved
src/state/working.js    what an agent says it is doing on the screen (show_on_screen working; server/live work, lasting 90 s
                        past its last /mcp call), from the `agent` events. While it or a shown search is up, features/agent
                        AgentWorking pulses an accent border round the window and a pill above the dock (its note, a search's
                        score, Take over: POST /api/agent/stop ends it and stops the search; the agent hears tookOver)
src/state/objectives.js the team's objectives for the Compare page's "Score against" (its rows: score, limits broken)
src/state/overlay.js    the car compared with the car on screen (`baja-overlay-v1`): picked on the Compare page or with
                        Compare in the Profiles menu, the one choice behind the Compare table and every chart overlay:
                        useOverlayCar (its car, built once per profile version and test inputs). Suspension: each axle's
                        compared design (2D drawing, dashed in the 3D car view on its own wheelbase, travel curves) unless the Geometry Compare menu or an optimizer result picks another, and dotted
                        lines on the simulation charts. Drivetrain: DriveWorkspace `compared` (its performance and runs),
                        dotted on force, CVT ratio, engine, reduction sweep and simulation charts (DrivePlots comparedSeries)
src/hooks/              useCurrents/useRollAxis (derived corner states; useSuspension also has useOptMetrics, one
                        axle's optimizer metrics, and useRideRollCenters), useBaseline (the compared design and its model, on the car's tires; else the compared profile's, on its own), useDriveInputs (the vehicle as the drivetrain takes it), usePalette (CSS variables, follows light/dark),
                        useCanvas (redraw on deps and resize), useOrbit (drag to orbit, tap, hover; optional zoom/pan:
                        wheel or pinch zooms at the pointer, shift/two-finger drag pans, double-click resets), useElementWidth

src/components/         reusable UI, no app state:
  layout/Bento.jsx      PageTitle (the page's one h1, named as in the navbar, for screen readers only),
                        Section (title, hint, actions), Bento (12-col grid), Tile (span/spanMd/rows, title, unit, hint,
                        actions, flush), Stack. A hint is never shown inline: it sits behind an InfoTip "i" button
  layout/Dock.jsx       the floating bottom bar both pages use: Dock (scenario selector, play / pause, reset) and
                        DockPlayback (scrubber, clock, speed)
  layout/Navbar.jsx     sticky glass app bar: brand, page links, `tools` (Compare and the Profiles menu), the Settings gear (every page), theme switch (system/light/dark, localStorage `baja-theme`, applied before
                        paint by index.html), optional second row for the current page; every control in the bar is one height (`--ctl-h`)
  ui/                   MenuButton (button + popover panel), InfoTip ("i" button + native popover on hover/focus/click), Button, IconButton, Icon, Segmented (toggle group or tabs), fields (Field, NumberInput/NumberField, TextInput,
                        Select/SelectField, Switch, Checkbox, RangeInput/RangeField), display (Status, Swatch, Legend, Note,
                        Message, Disclosure, Stat, KeyValues), Table (the one table: .table in its scrolling wrap, `variant` per
                        style, `wrap={false}` inside a panel; Group and Remark rows), CompareTable (front vs rear readout
                        Table: Row, Txt)
  charts/Chart.jsx      the one line chart (SVG), one plot per tile: series, marks, reference lines, bands, drag-to-scrub, a
                        playback cursor. Hover (or focus + arrow keys) reads every series as a chip in the strip above the plot
                        and x as a chip on the axis, never over the data; hoverX / onHoverX link the crosshair across tiles
                        limits: thresholds (lib/checks guideLimits), a dashed line in the status color with the bad side
                        faintly shaded and its words at the line's end; the travel curves draw camber at full bump,
                        motion ratio, roll center and camber in roll's corner check, and half-track change an allowance band.
                        Axis titles: the y unit turned on its side, beside the tick labels (the margin fits the widest) and centered on the plot
                        (plot.yUnit or the series' units); the x quantity and unit centered under the plot (xLabel, xUnit: "Time (s)"). A compared car's legend
                        key says Comparison, with its name as the tooltip. A second y axis (plot.right, series right: true) is the
                        conventional engineering chart for two measures against one x (engine torque and power, margin against
                        its cost): its title reads down the right edge, in its line's color when it carries one, and its ticks
                        sit on the left axis's gridlines (lib/chartLayout rightScale); light: true draws a secondary line

src/features/           one folder per page section: car (CarView, CarViewport, Readouts, MotionDock),
                        geometry (DesignView; DesignPanel = the Settings Design tab: HardpointTable,
                        DesignSettings (ShockFields, TuningFields, AlignmentFields), DesignsMenu; optimizer/ = the
                        Settings Optimize tab: OptimizerPanel, a file per card (ResultCard, MoveCard, TargetsCard,
                        RollAxisCard), its words in text.js, usePlan, and the footer OptimizerActions), vehicle (the
                        Settings drawer: VehicleSetup, SettingGroup, SimInputs), travel, sims, loads, notes
src/features/profiles/  ProfilesMenu, in the navbar on every page (Navbar `tools`). Its panel and Designs' (geometry
                        DesignsMenu) are one layout (`.saved-menu`, styles/components/menu.css): a title row (the explanation behind
                        an "i", Open file), a card for what is on screen (name, Unsaved changes, Update, download, save
                        under a new name, what it is compared with), the saved items one to a row (name gives way with
                        an ellipsis; Load, then icon buttons: compare, download, delete, never wrapping; e2e/profiles
                        checks a phone), and the last action's message (a load keeps Undo load beside it). The Profiles
                        menu also has Start from: one row, a list of the starting cars (lib/templates) and Load
src/features/compare/   Compare drawer (CompareDrawer, with Cars and ResultsTable; CompareButton in the navbar's tools; hooks/useDrawer shares the slide-out, Escape
                        and focus with VehicleSetup): Cars (the car on screen and the compared car side by side in one card, their rows
                        lined up by a subgrid, one above the other under 420 px of card; each with the line it is
                        drawn in, its name, where it came from and its worst check; the compared car is picked from a
                        dropdown of saved cars, an agent proposal shows its note; Score against under them) and
                        Results (two columns named by role, the compared car's name in the Cars card above;
                        differences from the car on screen; the header stays in view while the rows scroll)
src/features/drivetrain/ DriveWorkspace reads the saved design from state/drive, owns gear search/preview and computes the
                        simulations (`sims`, `events`, `landing`) once per change;
                        provides one performance model to Drivetrain and the drawer. DriveDesign holds typed inputs;
                        GearSizing and GearSizingActions hold targets, candidate cards and pinned preview/apply/discard
                        actions. Changes to search inputs invalidate candidates. Preview never writes saved settings.
                        CaseStress is the saved study's section: its own Viewer beside the load cases' peak, factor and
                        movement, on a row of its own on a wide page. It loads when it comes near the screen, says when the
                        car's gears are not the study's, and never calls the case safe: the factor is headed as leaving out sharp
                        corners; the words say what it leaves out in every load case. A case whose highest reading is at
                        one (study.json raw) also has it marked on the model, and the table has a Highest column only
                        while some case has one.
                        Drivetrain opens on the frameless DriveView with its solid Design summary, followed by
                        tooth loads, four performance charts, shaft comparison and
                        tire/gear sweeps, all on charts/Chart (DriveChart: one plot; DrivePlots: plots stacked on one x
                        with a linked crosshair); engine torque (left) and power (right) on two y axes, as on a dyno sheet,
                        and gear sizing's bending margin (left) against the gears' mass (right, engine/drivetrain gearMass). At
                        1800+ available pixels, two columns whose side-by-side sections are the same height (charts
                        fill stretched tiles; a gearbox under 1100 px puts the summary beside the drawing and the
                        tooth loads below); smaller workspaces stack sections.
                        Simulation shows the applied gearbox in LiveGearDiagram. rowAt supplies the ratio at the
                        dock time, including while scrubbing. Shaft angles advance only during playback, unless
                        reduced motion is set. The design view shows the launch ratio and previews candidates. The Design summary
                        (GearReadouts) has per stage the strength checks (full-throttle and landing margins, landing
                        torque, undercut) and packaging, then this design's Performance (reduction, top speed, launch
                        force, 100 / 150 ft, steepest launch grade and its limit): Size gears compares other gearboxes.
                        Each stage's bending stress is its tooth-loads tile's unit; ToothLoads draws the tooth to its
                        tile in screen pixels (text one size). Gear sizing sensitivity is one plot: each stage's module
                        (solid) and face width (dashed) scaled 0.5–2× from this design, against the 1× allowable line, and ReductionSweep (event time against gearbox
                        reduction) is the fourth Performance chart. DriveSimInputs is the drawer's Sims tab.
src/styles/             global CSS only (no CSS modules, no stylesheet imported by a component): index.css imports, after
                        KaTeX's stylesheet (the math on the Resources page), tokens.css (every color, type size
                        --fs-*, space --space-N = N × 2 px, radius --radius-*, shadow), base.css, layout.css (page,
                        navbar, sections, bento, tiles, wide-screen rules, page transitions), components/ (one file per
                        component: glass, info, button, segmented, fields, disclosure, display, table, chart, dock,
                        viewer, menu, agent) and pages/ (one file per page or drawer: settings-drawer, geometry,
                        optimizer, assumptions, compare, drivetrain, simulation), in that order
docs/optimizer-plan.md  Phase 2 plan: optimizer targets, variables, hard limits, preview
scripts/verify.mjs      the merge gate (the pre-push hook, npm run verify): see Verification so far
scripts/pr-description.mjs  the pull request description check (npm run pr:check, the "description" check): see Pull requests
docs/screenshots.mjs    regenerates the README's screenshots (docs/images/*.png) from the default designs, against the
                        running dev server: node docs/screenshots.mjs. Rerun after a visible change to a pictured view
test/defaults.test.js   default-design numbers below (npm test); learn.test.js: the rules of thumb (levels, the default
                        car passes them, a broken one fails the car and the optimizer names it), checkList's unchecked
                        reasons, the glossary against the code, every picture posing every starting car; vehicle.test.js: drive inputs and reading older saves;
                        golden.test.js: every Compare row of the default car (the numbers evaluate_car gives agents)
                        against test/golden/default-car.json, within 1e-6 relative; a failure lists each number that
                        moved, old -> new. A change meant to move them: npm run golden:update, commit the file with it
                        (its diff is the record of what moved, for the pull request);
                        compare.test.js: compared numbers equal the pages' own, move the right way, best as shown;
                        profiles.test.js: profile files, the store against a real API (save / load / put back,
                        conflicts, server down); server.test.js: the API routes and the SQLite store;
                        reference.test.js: the model reference (every equation sets in KaTeX and names a function that
                        exists; the thresholds and constants it quotes are the code's own);
                        study.test.js: changes by path, evaluate / compare / sweep against the Compare numbers, /api/study;
                        car-optimizer.test.js: the whole-car optimizer lowers the score inside hard limits and checks,
                        repairs a failing check, its changes reproduce its car, refusals; profileMetrics `need` equals
                        a full run; jobs outlive a restart;
                        size-gears.test.js: the sizing tool's candidates hold their targets, filters, refusals, route, MCP;
                        mcp.test.js: an MCP client over /mcp (tools, numbers, tool errors, local-only requests);
                        frame-car.test.js: the frame on the car (pickups at the hardpoints, node masses at the sprung CG,
                        inertia relief in equilibrium, four-corner loads against the link loads and the tires, superposition
                        against a direct solve, the twist test); its solver part skips like frame.test.js;
                        frame-compare.test.js: the frame's layout edits (twins, split, add, remove, nodes, refusals), the
                        same as agents' frame ops, frameMetrics without a solver, and with one: the default car judged,
                        evaluate / compare judging each car's frame (its solver part skips like frame.test.js);
                        frame.test.js: the frame solver against hand-worked answers (each of A, E, G, J, Iy, Iz in its
                        place, cantilevers at any angle, a bent cantilever in bending and torsion, a fixed-fixed beam, a
                        symmetric frame's reactions, superposition) and the frames it must refuse; skipped without the
                        service unless FRAME_REQUIRED (verify and CI start the container and set it);
                        acceleration.test.js: the full-throttle run against closed forms (load transfer, rotating
                        inertia, grades, splits); drive-sims.test.js: the page's runs, landing check, dock playback;
                        editing.test.js: tire grounding (tires stay with the vehicle), undo/redo, saved
                        designs and files; optimizer.test.js: result preview, apply / discard, stale results
e2e/                    end-to-end specs (Playwright, *.spec.js so node --test skips them; npm run test:e2e; the server has no
                        frame solver, FRAME_URL port 9, unless E2E_FRAME_URL): frame (the page without a solver, a tube
                        type edit kept across a reload, the default frame back, the layout card's split and remove on
                        both sides, Compare's frame rows without a solver), layout
                        (every page loads with no errors or sideways scroll at 1440 / 1900 / 390 px, the Compare drawer fits over each, both rows of suspension curves below Geometry, sections and
                        default readouts shown, dock inside the window), settings (each tab, Escape, a vehicle edit
                        persists, theme persists), editing (typed hardpoint, undo / redo buttons and Cmd/Ctrl+Z in 2D,
                        reload keeps the design, 2D axle switch), optimizer (run then apply = one undo step; discard
                        leaves no undo step), charts (hover chips on all four charts of a section, clear of the plots; arrow keys; drivetrain pairs share a crosshair; side-by-side drivetrain sections match in height), vehicle (a tire size is the same on both pages and survives a reload; older saves carry over), compare (the drawer: the car on screen against a saved car from the dropdown, differences, the charts beside it follow, it stays open across pages and gives way to Settings, #compare opens it), overlay (a profile compared on both pages' charts, kept across a reload, stopped),
                        profiles (save on one
                        page, load on another, put back, reload; another browser loads it; a downloaded profile opens), objectives (a team objective saved through the API appears in Score against and scores the cars), screen (an agent moves the open page and shows its proposal; its load request is a banner that loads only on a click, or is dismissed; a forced one loads at once, its modal says what changed and Undo load puts it back; a search it shows puts "Agent designing" on the screen while it runs, its best car compared,
                        taken over from there, and its best car saved and compared in its place; focus on a chart opens its page and pulses it until the user clicks, on a metric its Compare row; working puts a border and its note up until false or Take over, which the agent hears; and every chart id is on its page; runs alone in its own project), proposals (an agent's proposal over /mcp appears on an open Compare page, marked with its note; its link shows it; "current" is the car on screen), rebuild (a page reloads onto a rebuilt app when it comes back into use, and only then), page-transitions (a page change slides toward the chosen page, section links don't, a quick second change lands
                        without errors, reduced motion changes at once), reference (the Resources page: a model's equations set as math beside its assumptions, the sidebar's topic links each showing one topic with previous / next, every #ref-* address opening its topic, Terms filling the window with its picture in view while the list scrolls, a phone's topic picker and the picture opening under the tapped term, equations fit a phone), drive-sims (the drivetrain dock is the suspension dock, play / pause / scrub, the shaft layout's CVT belt follows the clock, hill inputs and stall message, landing check follows the drop height, wheel travel and tire load headers give each axle's limits and flag a lifting wheel). playwright.config.js builds and serves production on port 4173 (E2E_PORT to run beside another checkout's specs: an existing server on the port is reused), with a fresh profiles database in .e2e-data/.
server.js               Express 5 (ESM). Dev: Vite as middleware on the same port with HMR. NODE_ENV=production: static dist/.
                        /api from server/api.js. HOST (default 127.0.0.1: local only), PORT (3000); DATA_DIR (./data) holds baja.db.
                        npm run dev (nodemon: watches server.js, server/, vite.config.js), npm run build, npm start
server/api.js           /api: GET /health, /profiles, /study, GET /events (server-sent `profiles` after any profile change),
                        GET / PUT /current (the car on screen, its Optimize settings and test inputs, sent by the
                        browser), GET /preview and POST /preview/stop (a search shown on the pages, for the navbar: stop
                        it), JSON 404 and error handler
server/objectives.js    /api/objectives: the team's objectives (GET, PUT /:name checked by readObjective, DELETE), in the
                        objectives table (db.js migration 3); a change sends the `objectives` event
server/frame.js         the solver client (solveFrame, frameHealth) and /api/frame: GET /health, POST /analyze { frame, designs,
                        vehicle } (unit cases and twist test built here with lib/frame, the last 16 answers kept; no solver or
                        an unsolvable frame is a 200 { error, offline }, so the pages log no errors)
server/sizing.js        POST /api/study/size-gears (sizeCarGears), shared with the MCP tool size_gears
src/lib/focus.js        what an agent can point at (show_on_screen focus): FOCUS, each chart or view by id with its page and
                        section (the element carries data-focus="<id>"; a chart added to Simulation or Drivetrain gets an
                        entry, e2e/screen checks each is on its page), and FOCUS_ROWS, the Compare drawer's rows by metric
                        id (each <tr data-focus>). state/live focusOn scrolls it into view and pulses it in the accent (.is-focus,
                        styles/components/agent.css; held still with reduced motion) until the user clicks, types, scrolls or touches,
                        or the agent points at something else: one at a time. Every page's charts: Suspension's travel curves
                        (TRAVEL_FOCUS by CURVES key) and Geometry views (an entry's `edit` sets the whole car or one axle's
                        2D drawing first), Simulation's and Drivetrain's
server/screen.js        what agents may do to the user's screen: readView (a view change, checked), loadRequest (a load
                        request with lib/evaluate carDiff's summary of what would change); for show_on_screen / load_car
server/live.js          asLive(store): the profiles store sending events on each change, and the car on screen with
                        its Optimize settings and test inputs (the last browser to send wins; kept in the database, so
                        "current" is the car as the user left it with no page open), shared by /api and /mcp; the
                        agent's preview (a search shown on the pages: its best car, not saved, in memory, a `preview`
                        event per change; endShown saves a better result as a proposal and shows it in its place) and
                        propose (a car saved as an agent's proposal)
server/study.js         /api/study: GET /model, POST /evaluate, /compare, /sweep (lib/evaluate). A car is "default", a
                        saved profile's id or a profile; `changes` edit it first. Results list the hardpoints the changes moved;
                        a sweep's `after` changes are made at every point. `tests` change the page's own test inputs
                        (else, or with testBase "defaults", the defaults; `testsFrom` says which), for every car, so
                        results match the screen. POST /optimize runs optimizeCar in a worker
                        thread (server/optimize-worker.js, 30 s limit). POST /optimize-car starts lib/carOptimizer as a
                        job (202); GET /jobs, GET / DELETE /jobs/:id read and cancel jobs. studyHandlers is shared with MCP.
                        evaluate and compare are async: when metrics is left out or names a frame row they judge each
                        car's frame (analyzeFrame, lib/frameCar; kept by car and tests; the rules measure from the car's own
                        seat, else the default one),
                        and statusBy.frame and the status count it. Changes take the frame ops (frameSplit, frameAdd,
                        frameRemove, frameNode; lib/evaluate FRAME_OPS on lib/frame's edits)
server/jobs.js          background jobs (createJobs, on server/live as `jobs`): each in a worker thread
                        (server/car-optimize-worker.js), at most 2 at once and 8 waiting, progress about once a second,
                        cancel through a shared flag (the best car so far is the result); written to the jobs table
                        when they start and finish, so results outlive a restart and an interrupted job is failed
server/mcp.js           /mcp: MCP (Streamable HTTP, stateless, JSON responses) for agents: describe_model, list_profiles,
                        get_profile, evaluate_car, compare_cars, sweep_setting, optimize_axle, optimize_car / check_job /
                        cancel_job (server/jobs.js; optimize_car waits up to `wait` s, can propose when done), size_gears, list_objectives,
                        save_objective (only with the user's weights) on studyHandlers, and
                        propose_car (the one that writes, as optimize_axle can with `propose`: a new profile "Proposal: …", author agent, with its note and links ?show= / ?compare=);
                        optimize_car and optimize_axle with `show` (label, note) draw the search in the agent's preview
                        (optimize_car: its best car about once a second as it improves, carOptimizer best(); a user's
                        Stop is the job's cancelledBy "user") and save a better result as a proposal (propose's name
                        and note, else label and note), shown in its place. A car an agent shows is always saved:
                        propose_car, then show_on_screen show, then it says so in the chat;
                        a car may be "current" (the screen's). show_on_screen pushes a view change to every open page
                        (never the car); load_car asks the user to load a saved car (banner; only their click loads it), or with
                        force (only when the user asked the agent to load cars for them) every open page loads it at once and
                        shows what was loaded (waits up to 5 s for a page to answer); check_request reads their answer. INSTRUCTIONS tell the model how to work. Host and browser Origin must be this machine. .mcp.json connects Claude Code
server/profiles.js      /api/profiles CRUD; validates with lib/profiles readProfile (the browser's own check); PUT needs
                        the version it changed (409 with the current entry if someone else saved first); names unique
server/db.js            SQLite via node:sqlite (Node >= 22.13, no native module): profiles (profile as JSON text,
                        version per row, note and author for agent proposals), objectives, current_car (one row: the
                        car on screen), jobs (the newest 200); migrations by PRAGMA user_version, WAL; server/backup.js: VACUUM INTO
Dockerfile              two stages on node:24-alpine (build dist/, then prod deps + server + src/lib + src/engine);
                        runs as node, HOST=0.0.0.0, data on the /data volume, health check on /api/health. docker-compose.yml:
                        app published on 127.0.0.1 only, volume baja-data; frame beside it. CI builds the image and checks its health
                        Run the whole thing with docker compose (up -d --build), not the app image alone with docker run: the
                        frame solver is a second container, which compose starts and connects (FRAME_URL)
frame/                  the frame solver, its own container (`frame` in docker-compose.yml, linux/amd64: OpenSeesPy ships
                        x86-64 Linux only, emulated on Apple silicon): OpenSees 3.8 (OpenSeesPy, pinned by hash in
                        requirements.txt; free for education and internal use) behind a standard-library HTTP service
                        (server.py: GET /health, POST /solve; load cases in parallel, one process each). solver.py is the
                        whole mapping between the app's frame and OpenSees, documented at its top for review; it refuses
                        frames it can't solve honestly (a part its supports don't hold against all six rigid-body motions,
                        coincident nodes, loose nodes, ...) and checks every result's equilibrium (overall and at each node,
                        1e-6 of the loads). The app reaches it at FRAME_URL (compose: http://frame:8080; else 127.0.0.1:3010,
                        where compose publishes it) through server/frame.js (solveFrame, frameHealth)
```

MotionDock is a fixed bar at the bottom of the suspension page: one selector for bump / roll / drop / corner, play/pause for
the selected motion, back to ride height (which also leaves sim playback). The shared Settings drawer (features/vehicle) opens from the
navbar's gear, or from Geometry's Optimize button on the Optimize tab. The drawer is a floating glass panel: tabs, then
one `SettingGroup` card per group of settings, each a list of label / control rows (`row` on NumberField / SelectField) with
derived values as a KeyValues list under them. Drop and corner add a scrubber and speed.
Every viewer shares useOrbit; a flat drawing passes no onOrbit, and drags pan it (lib/draw/canvas `zoomed`). Drag or use the arrow keys to orbit,
hold Shift to pan, scroll or pinch to zoom, or use plus and minus. Home resets zoom and pan. WebGL2 is
transparent with a pixel ratio capped at two. The car and frame keep interactive canvas wireframes as
fallbacks. An incompatible frame keeps the pickup outline in Whole car. Roll axis stays on the canvas.
Shaft layout and Powertrain have Iso, Side and Top views, and Case and Show labels settings. Gear pitch diameters, center distances and face
widths share one scale. The case, engine, drive connections, CVT and wheel are schematic. Stage 1 uses front
blue and stage 2 rear green. The belt uses shock violet. The simulation clock drives both 3D views.

Suspension opens with Geometry, then Travel curves, then Ride and roll. The section links follow that order.
A single glass bar under the viewer holds both travel sliders and steering, in 3D and 2D alike. From 900 px of available workspace the Design summary sits to the right. Below that it follows the
drawing. The layout uses the width left after opening Settings or Compare. Each group of curves runs four across
from 1100 px, two from 700 px and one below that. Each plot marks the current position (camber in roll only in
roll mode), shows values on hover and draws the comparison dashed. Toe has a bump steer band. Plots against
wheel travel in both sections share a crosshair.

Each value has
one home: the whole car (weight and CG, unsprung weights, tire sizes and rate, drive axle, friction, road load) is the
store's `veh` (`VEH_DEF`, saved as `baja-aarm-veh`; `lib/vehicle` `readVehicle` gathers it once from the older keys),
edited in the drawer's Vehicle tab on every page and read by the drivetrain through `useDriveInputs`; `sim` holds only
the scenario test inputs; spring progression and damping are per axle on each design (`prog`, `zetaC`,
`zetaR`), edited in the Shock tile with undo; the scenarios' test inputs (drop, road bump, corner, brake;
`SCENARIO_INPUTS` in lib/scenarios.js) are in the drawer's Sims tab, so Simulations is just the four charts; sims are played from
the motion dock only; the steering rack slider sits with the travel sliders under the 3D view.

Readouts (the tile titled "Design summary") answers "does this design work?" with fixed numbers for the design as drawn: the ride-height checks (a failed
travel limit says which end and why, `limitFaults`), wheel travel and its bump / droop split, ground clearance at full
bump, half-track change over the travel, the rules of thumb on dirt (only those that warn or fail, the rest behind
Show, so the tile stays the drawing's height), and the roll axis at ride height. Nothing in it follows the travel slider
(the travel curves show the current position and read values on hover) and it doesn't echo inputs from Settings.

Design editing: every design change goes through `editGeo`, which records an undo step per axle (`hist`). Pass a `tag`
so a run of small edits (typing one field, one drag, arrow nudges) is one step; drags pass `sims: false` and call
`flushSims` at the end. Dragging or nudging first calls `beginEdit` (that axle to ride height, wheels straight). The
wheel center's Z is set by the tire. Tire sizes belong to the vehicle (`veh.tires`), not to a design: each axle design
carries a copy for the engines and drawings, written only by `fitTires` (lib/geometry) whenever a design is put in
place, so `setTire` (no undo step) moves the whole design by the change in radius so the contact patch stays
on the ground, and loading a design re-grounds it. An optimizer run doesn't change the design: its result is
drawn as the ghost (ahead of Compare) until Apply (one `editGeo`, tag `optimizer`) or Discard; any change to that
axle's design discards it, and a run whose design changed mid-search is dropped. Saved designs (`baja-aarm-designs-v1`) are per axle and,
like design files, have no tire sizes (`designOnly`): loading one puts it on the car's tires; Compare draws one
(or the default, or the layout before the last optimizer run) as a dashed ghost in the drawing and the travel curves.

Conventions: components read the store with narrow selectors (`useStore((s) => s.x)`) and call actions from
`useStore.getState()`; heavy work stays in the store or `src/lib`, never in render. Number inputs keep what the user is
typing and only take store changes while unfocused; `onCommit` may return an error string to show as the browser's
validation bubble. Their arrows step to multiples of `step` from zero (the input is `step="any"`, so typed values
are never flagged off-step). New styling goes in the global stylesheets, as a component class or a token, not inline: a
reusable control's rules in styles/components/<name>.css, a page's in styles/pages/<page>.css; sizes, spacing, radii
and colors from tokens.css (a literal only for a one-off optical nudge). Canvas and SVG drawings take their font from
the palette (hooks/useTheme: `C.family`, `C.fs`; lib/draw/canvas `font(C, size, weight)`), never a hard-coded size.

## Things that must stay true

- One home per calculation: equations live in `src/engine` and `src/lib` only, each formula once (roll center: lib/geometry `rollCenter`; sag and stroke used: `strokeUsedPct`; ground clearance at full bump: `bumpClearance`; sprung CG: `Sim.sprung`; brake ramp: `brakeLevel`; check thresholds: lib/checks; drivetrain road load: `roadLoad`; full-throttle run: `acceleration` / `launchState`; Lewis bending: `lewis`). Components format numbers, they don't derive them. The store builds `models` and `sims` once per change and everything reads those. `test/physics.test.js` checks the equations against independent methods (link lengths, virtual work, contact-patch velocity, equilibrium residuals, moment balances) and that values derived in two places agree; extend it when adding a calculation.
- Roll center: each arm's front-view line is its plane cut at the contact patch's station (not the pivots' midpoint), so tilted pivot axes are right.
- Kinematics: lower arm rotated by theta (Rodrigues); upper ball joint by circle–sphere intersection; tie rod end by a circle about the kingpin axis. Camber = −asin(a_z), toe = atan2(a_x, a_y) from the spin axis. Motion ratio = −d(shock)/d(wheel).
- Sign conventions shown to users: camber negative = top in; toe positive = toe-in; loads + = tension, − = compression; wheel travel + = bump.
- Known check: default front static shock force is 228.7 lb, matching a virtual-work check of 228.6 lb. Keep a test for this.
- Default results to sanity-check after refactors: front ≈10.3 in wheel travel, RC 6.6 in; rear ≈12.0 in, RC 6.05 in; overall width 62.4 in (64 in rule); 2 ft drop ≈5.0 g; 30 ft radius at 20 mph ≈0.89 g, 2.95° roll; drivetrain: 100 ft in ≈4.62 s, 150 ft in ≈5.97 s, steepest launch grade ≈57% (grip-limited), 2 ft landing ≈3.3× the engine's output torque.
- The default car passes every design check, the rules of thumb included (test/defaults.test.js, test/learn.test.js);
  the trailing-arm starting cars fail none and warn on four of the rear's rules of thumb, traits of that layout
  (test/templates.test.js names them). Front spring progression 1.7 keeps the 2 ft drop under 90% of
  stroke (88.8%); the gearbox (20:66 at module 2, 41 mm face; 18:48 at module 4, 39 mm; 8.8:1) in a 380 MPa carburized steel has
  a 1.7× bending and 1.09× landing shock margin. A change to the defaults keeps them passing. Shared drivetrain `module` /
  `face` are both stages' (setting one sets module1 and module2); a save without per-stage values keeps its shared ones.
- State (geometry, vehicle, sim settings, optimizer settings, saved designs) persists in localStorage keys `baja-aarm-*` (same keys as the old single-file version); drivetrain `baja-drivetrain-*`. Profiles are the one thing kept on the server (SQLite, server/db.js).

## Design system

Tokens and the design brief are at the top of src/styles/tokens.css. Most sections have a title row over a 12-column grid of rounded tiles. The viewers are a bordered box with a faint sheen (styles/components/viewer.css), not a tile; the travel sliders' glass bar sits under it. Design checks have no tiles of their own: width, sag and travel limit are pass / warn / fail rows in Readouts; bump steer is a band on the toe curve (toe near ride height and camber in the corner are rows in Compare and the optimizer's result table), drop bottom-out (full bump) and wheel lift (0 lb) are dashed lines on the sim charts. Palette (the project page's, pages/; dark first: the app opens dark until the user picks light or the system): warm brown from page to ink, dark #1a110a on #2a1e14, light sand #eedfbd on #fffaf0; the race orange of the car's frame (#ff7a33 dark, #b8420c light) is the only UI accent (primary actions, the current page, focus, selection, the playback cursor) and never a data color: a red-green color-blind reader can't tell it from the rear's lime. Data colors front blue #3f93f7 / #156cdd, rear lime #79a431 / #578c19, the shock, the CVT belt and the concept drawings' marks (Resources) violet #a991f9 / #6741ca, tension blue / compression rose, shaft plot amber and rose (status green / amber / red stays fixed, always with its icon and label). Keep the orange saturated: a muted clay or gold on warm paper reads as another product's brand. The backdrop is fixed with light from the top left. The Drivetrain design summary and data tiles on Suspension, Simulation and Frame use a solid `--surface` tint. Other tiles use the heavier `--tile-tint`. Floating surfaces (navbar, motion dock, Settings drawer, camera and zoom controls, slider bar, chart tooltips) use `.glass` / `.glass--strong`. Canvases are transparent. It falls back to solid without backdrop-filter or with prefers-reduced-transparency. Familjen Grotesk for headings, IBM Plex Sans for everything else. Sentence case, no all-caps labels, no "A · B" meta strings. Dark and light mode.

## Verification so far

`npm test` (node --test, test/) runs the unit and integration tests: the engines and lib directly, and the store's
actions without rendering. `npm run test:e2e` (Playwright, e2e/) drives the built app in Chromium; run
`npx playwright install chromium` once first. Add an e2e spec when adding a page-level interaction.
`npm run lint` (eslint.config.js, about 2 s, no warnings allowed): ESLint's recommended rules everywhere and React's
hooks rules on src/, the React Compiler's checks included (no refs read or written during render: `useEffectEvent`
for the latest callback, a layout effect for values the listeners read; no state reset in an effect: adjust it while
rendering, as DriveWorkspace does). Then Stylelint on src/**/*.css (stylelint.config.js): the recommended rules (unknown
properties, units and pseudo-classes, invalid values, a selector repeated in one file: add to its first rule instead),
without no-descending-specificity. No formatting rules. A rule disabled on a line says why.

The merge gate runs on the machine that pushes, not on GitHub. Git hooks in .githooks/ (npm install turns them on:
package.json `prepare` sets core.hooksPath unless it is already set): pre-commit runs `npm run lint` and `npm test`; pre-push runs
scripts/verify.mjs, which tests the pushed commit merged with origin/main (a tree exported to a temporary folder, never
the working files): lint, unit tests, end-to-end tests on a free port (three browsers at once, one retry: a test that
passes only on its retry is listed as flaky), and when Docker is running the Docker image and the frame
solver (its image built, test/frame.test.js against it), about 80 s. It then records the `local` check on the commit (`gh`, once the push lands; .git/verify.log), the one check the
"main pr" ruleset requires. So: push, and the pull request can merge as soon as `local` shows (there is no CI to wait
for on a pull request). A commit pushed with --no-verify or made on GitHub has no check: `npm run verify` on it records
one. A tree that passed is remembered in .git/verified-trees. .github/workflows/test.yml runs every test again after
each merge into main, on Linux and Windows, as suite.yml's parallel jobs (lint and unit, and the end-to-end tests in four parts
by Playwright project: a new project needs a part there), plus the Docker image; a failure there means main is broken.

`npm test` checks the default-design numbers above, and test/golden.test.js holds every other number the default car
shows: a change that moves any of them fails until test/golden/default-car.json is rewritten (npm run golden:update)
and committed with it, so a pull request's diff shows every number it moved. The React port was checked in Chrome (Playwright) against the old
single-file page: readouts, drop, cornering and link-load tables match exactly; interaction checks cover play, sliders,
roll mode, views, orbit, chart scrub, field edits, optimizer and undo, bump steer, shock presets, copy/load JSON, sim
playback, sim settings, load table pinning, tabs and persistence. Screenshots at 1360 px light, 900 px dark and 390 px
dark; no page errors or horizontal overflow.

## Pull requests

The description has the four sections of .github/pull_request_template.md, each with real content: Why
(the problem, for a reader who wasn't there), What changed (the approach and the alternatives turned down), Risk (what
could break and how to undo it: numbers moved, saved data and migrations, the agents' API, layout) and Testing (what
was run and what it showed, and what wasn't tested). Other sections may sit between them. `gh pr create --body-file`
doesn't fill in the template: start from it, and `npm run pr:check -- body.md` before opening. The `description` check
(.github/workflows/pr.yml, pull_request_target: the checker comes from main) runs scripts/pr-description.mjs on each
pull request, again when its description is edited.

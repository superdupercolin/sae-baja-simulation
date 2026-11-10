// The model's assumptions and sources, one home for the Assumptions page (features/notes) and for agents
// (lib/evaluate describeModel, the MCP describe_model tool). Plain text; a source is [label](url).
// ASSUMPTIONS: the whole car and suspension; DRIVETRAIN_ASSUMPTIONS: the drivetrain.
// [{ title, span (the page's tile width), items: [text] }]
export const ASSUMPTIONS = [
  {
    title: "Whole car",
    span: 6,
    items: [
      "The whole-car view places the rear axle line at the origin and the front axle one wheelbase ahead (62 in by default, editable). Frame rails between the axles are schematic. The roll axis joins the front and rear roll centers at each design's current travel; the roll moment arm is the CG height minus the roll axis height directly under the CG.",
      "CG height from Baja reports: University of Akron targeted an 18 in CG and measured 23 in (2014) and 18.5 in (2015) ([Akron 2015 powertrain report](https://core.ac.uk/download/232670538.pdf)); another team measured 25.3 in with 54.3% rear bias on a 60 in wheelbase ([Design Review #2](https://www.scribd.com/doc/229366111/dr2)). Teams commonly target 40/60 to 45/55 front/rear ([NMT](https://www.nmt.edu/academics/mecheng/dc_posters_fall2020/baja_fall2020.pdf), [GCC](https://www.gcc.edu/Portals/0/SAE_Baja_Car_2016-17.pdf)).",
    ],
  },
  {
    title: "Geometry",
    span: 6,
    items: [
      "Each design has its own hardpoints, shock, tire and travel. Changing one never changes the other.",
      "Starting hardpoints are a representative Baja layout, not a specific team's car: 55 in front and 54 in rear track (center to center), 23 in tires, about 10 to 11 in of ground clearance at the lower pivots. Each design's overall width is checked against the Baja SAE 64 in limit, with wheels straight at static ride height.",
      "Rigid links and spherical joints, no compliance. Front steering is a rack moving the inner tie rod ends sideways; the rear uses a fixed toe link. Camber is the wheel plane's lean in front view (− = top in). Toe is the wheel's heading in plan view (+ = toe-in). Motion ratio is shock length change divided by wheel travel. The roll center uses each arm's front-view line, taken where the arm's plane (its two pivots and its ball joint) crosses the contact patch's station, so arms with tilted pivot axes are handled; the tie rod's small effect on it is left out.",
      "Width rule: [Baja SAE tech sheet B1.1.2](https://www.bajasae.net/content/BSAE_TechSheet_1-12-2017_RevA.pdf).",
    ],
  },
  {
    title: "Shocks",
    span: 6,
    items: [
      "Front default shock: Fox Factory Float 3 Evol R, 16.5 in extended, 11.8 in compressed, 4.7 in travel ([Fox 830-19-301](https://ridefox.com/products/factory-series-1-5-float-3-evol-r-shock-pair)). Rear default: Float 3 Evol R at 18.24 in extended, 12.9 in compressed, 5.35 in travel ([YFZ450R front fitment](https://shop.motoneiges.ca/collections/vendors/products/fox-atv-shocks-float-3-evol-r-shocks)). Other presets: 15.6 × 4.3 in ([830-19-111](https://au.ridefox.com/products/factory-series-1-5-float-3-evol-r-shock-pair-58d1405d)) and Float 3 Evol RC2 at 20.06 × 5.65 in ([830-24-003](https://www.autobarn.net/products/fox-powersports-fox-factory-race-series-float-3-evol-rc2-20-06-5-65-t14-779573)).",
      "The hatched end of each shock gauge marks the last 25% of stroke, where the Float 3's secondary piston enters the bottom-out cup.",
    ],
  },
  {
    title: "Optimizer",
    span: 6,
    items: [
      "The optimizer runs a Nelder-Mead search over the hardpoints you allow, then grid-searches the inner tie rod or toe link end for the least toe swing. Each target scores priority × (miss ÷ tolerance)², where priority is 1, 4 or 16; at least and at most targets only score past their limit. Hard limits add a penalty that grows with the overshoot and is raised tenfold while the best layout still breaks one, and the search aims 10% of the tolerance inside each so rounding to 0.01 in keeps it met. While bump steer is a target, each layout is judged with the tie rod already placed for about zero bump steer (front view: on the line through the inboard pivots, pointing at the arms' instant center), since a tie rod left in place steers the wheel through travel and shifts the other numbers. It is a starting point for CAD, not a final answer: check part strength after every run.",
      "Target definitions: camber gain is the camber change per inch over ±1 in of travel; roll center movement is its height range over ±2 in of heave; the sideways shift is with one wheel up and the other down by half-track × tan 2°. Ground clearance is the lowest arm point (inboard pivots or ball joints) above the ground at full bump. Shock clearance is the shortest distance between the shock's centerline and the upper arm's legs (pivot to ball joint) through travel, for a shock on the lower arm; it does not include tube or shock body radius, so the 1.25 in default leaves room for both. Shock force is the sprung corner weight ÷ motion ratio at ride height.",
      "What it may move: arm pivots in Y and Z, and with an arm's pivots no longer moving together, the pivot axis tilted about its midpoint in side view (anti-dive, anti-squat) and top view; ball joints in Y and Z, and caster by swinging the upper joint about the lower one; the shock's lower eye along its arm and fore-aft, and its upper eye in X and Y, with the upper eye's height refit to hold sag; and track, which moves the whole upright and wheel out together. The wheel center's height is never moved (the tire sets it). Ball joint room inside the rim counts only joints within the tire's width of the wheel center, measured from the spin axis to the rim's radius.",
      "Anti-dive (front) assumes outboard brakes, with the front share of braking equal to the front axle's load share while braking at the Simulations braking g: anti-dive % = tan(side-view angle of the contact patch's path) × wheelbase ÷ CG height × front share × 100. Anti-squat (rear) assumes inboard drive through half shafts, so it uses the wheel center's path: tan(angle) × wheelbase ÷ CG height × 100.",
    ],
  },
  {
    title: "Travel curves",
    span: 12,
    items: [
      "The x axis is wheel-center travel from ride height (+ is bump), from full shock extension to full compression, with both wheels moving together.",
    ],
  },
  {
    title: "Simulations",
    span: 12,
    items: [
      "All eight vehicle scenarios use the same camber, vertical tire load, wheel travel and chassis load plots, with playback time in seconds. Static holds equilibrium for 3 s. Chassis load is the magnitude of support acceleration: 1 g at rest, including longitudinal acceleration for braking and lateral acceleration for cornering.",
      "Bump, roll and braking: a seven-degree-of-freedom vertical response model integrates body heave, pitch and roll plus four unsprung masses with RK4 at 0.5 ms. It uses the same nonlinear shock spring and damper model as the drop test, and tires support compression only. Bump applies a smooth sine-squared road rise to both sides; roll applies an equal rise on the left and dip on the right. Rear road input is delayed by wheelbase divided by speed. Braking ramps to the chosen deceleration and holds, applying a nose-down moment from total weight, CG height and deceleration. Tire force is distributed in proportion to the instantaneous normal load; no longitudinal tire-slip model is included.",
      "The vertical response assumes small body angles, rigid links and a rigid chassis. Pitch inertia is sprung mass times its distances to the front and rear axles; roll inertia is sprung mass times average half-track squared. These are estimates, not measured inertias. The model omits anti-roll bars, lateral translation and rollover. Kinematic camber is clamped to the solved geometry range when the spring model compresses beyond a travel stop.",
      "Drop: the car falls with the suspension fully extended and lands on flat ground; time starts at touchdown and runs 1.2 s. Model: a pitch-plane half-car model (body heave and pitch, front and rear axle masses, tires as one-sided springs) stepped every 0.1 ms. Each shock is a progressive air spring set to hold the car at its design sag, a digressive compression and near-linear rebound damper, extra damping in the last 25% of stroke for the bottom-out cup, and a hard stop at full stroke. Pitch inertia assumes a dynamic index of 1, and the body pitches about the sprung mass's CG (the whole car's CG with the unsprung weights taken off the axles), the same as in the bump, roll and braking model. Tire rate defaults to 200 lb/in, the top of the 160 to 200 lb/in an ATV tire patent gives ([US 5,879,482](https://patents.justia.com/patent/5879482)).",
      "Cornering: a 3 s playback of a steady-state speed sweep, not a transient steering simulation. It models a steady right turn at the set radius, with speed swept from standstill to the value set; grip doesn't limit the sweep, and the sweep stops if an inside wheel lifts. Model: quasi-static roll. Lateral acceleration comes from speed and turn radius as v² ÷ (g × R). Cornering remains a prescribed speed sweep without a lateral tire slip model. In acceleration and hill climb, friction caps drive force using the suspension's dynamic tire loads. Each axle's spring forces come from the same air spring model and that design's kinematics; lateral load transfer is split into the part carried through the links (roll center) and the part through the springs. Camber to the ground adds body roll to the design's camber at that wheel travel.",
    ],
  },
  {
    title: "Link loads",
    span: 12,
    items: [
      "The upright and wheel are one rigid body. The arm without the shock is two two-force legs; with the tie rod (or toe link) and the three ball-joint force components of the shock-carrying arm, that is six unknowns, solved from six equilibrium equations as a 6×6 matrix (A·f = −F). The shock-carrying arm is then solved on its own: the moment about its pivot axis gives the shock force, and the rest gives the two pivot loads, with the load along the pivot axis split evenly. Loads are quasi-static: the unsprung weight hangs at the wheel center, unsprung inertia is ignored, and brakes are taken as outboard so the braking force acts at the contact patch. Signs: + is tension and − is compression for the shock, arm legs and tie rod; ball-joint and pivot loads are sizes. Fx, Fy and Fz are the force each part puts on the frame at chassis mounts, or on the upright at ball joints, for the left corner with x forward, y outboard and z up (flip Fy for the right corner). The force diagram follows the selected scenario and playback time, using the simulated tire load and wheel position. Cornering side force is tire load × lateral g; braking force is tire load × current braking g. The design checks retain their separate peak-load cases.",
    ],
  },
];

// The drivetrain's assumptions and sources (the Assumptions page's Drivetrain research and sources section).
export const DRIVETRAIN_ASSUMPTIONS = [
  {
    title: "What is established and what needs measurement",
    items: [
      "The historical Briggs Model 19 / 19L232-0054-G1 is documented in the [2017 SAE rules](https://www.bajasae.net/content/2017_BAJA_Rules_11_21_16.pdf). This reference is not a claim of current eligibility; confirm your event’s engine rules before choosing hardware.",
      "[University of Cincinnati’s 2013 drivetrain report, Appendix H](https://drc.libraries.uc.edu/server/api/core/bitstreams/1dbcd3ec-f0ca-4974-8fed-f0fd2489c280/content) reproduces historical Briggs power and torque plots. It is a historical reference, not a validated curve for your particular Model 19 engine. The starter curve above has not been digitized from that plot.",
      "[Gaged Engineering still lists the GX9](https://www.gagedengineering.com/gx9-specifications/), including 15–18 lb assembled weight and pulley dimensions. Its public specifications do not provide a complete ratio or efficiency map, so those remain editable assumptions. This confirms a current product listing, not competition prevalence or stock availability.",
      "[KHK spur gear technical information](https://khkgears.net/pdf/spur-tech.pdf) provides manufacturer guidance for geometry and strength selection. The Lewis screen here does not implement the full KHK/JGMA calculation.",
    ],
  },
  {
    title: "Drivetrain simulations: what the model does and leaves out",
    items: [
      "Acceleration and hill climb integrate vehicle speed together with seven suspension degrees of freedom (body heave, pitch and roll, and four unsprung masses), using RK4 at 0.001 s and recording at 0.01 s. Hill climbs start from a four-second settling period on the grade, with the vehicle held before release. The CVT is ideal: below engagement speed the clutch slips and passes the engine's torque at the engagement RPM; then the lowest ratio holds until the engine reaches the target shift RPM, the CVT holds that RPM while it shifts, and the highest ratio holds after that.",
      "The Simulation page's powertrain view draws that ratio as the belt on the CVT's two pulleys, at the dock's playback time. It is schematic: the two belt radii are those of an open belt of constant length between two shafts (secondary radius ÷ primary radius = the ratio), with proportions picked to look like a typical CVT, not taken from yours. Real sheave diameters, center distance and belt length are not inputs.",
      "Rotating inertia is counted as extra mass: each wheel and tire as inertia ÷ rolling radius² (all four, on the driven tires' radius), and the engine with its primary clutch as inertia × (overall ratio)² × driveline efficiency ÷ radius², but only while engine speed rises with the car (clutch locked in the lowest ratio, or shifted out to the highest). While the CVT holds engine speed the engine's energy doesn't change, so it costs nothing. The two inertia values in Settings are estimates, not measurements.",
      "At each integration stage, suspension tire normal loads set available drive grip. The resulting acceleration and grade apply a pitch moment about the sprung body; nonlinear springs, dampers and unilateral tire contact determine subsequent normal loads. Normal gravity is scaled by the slope cosine. The drivetrain uses the selected driven axles' combined tire load. Aerodynamic drag acts through the simplified longitudinal balance; separate drag-height moments and anti-squat force paths are omitted. The static performance charts and steepest launch grade retain the equilibrium load-transfer calculation; event times and reduction sweeps use the coupled suspension.",
      "Not modeled: wheelspin itself (when grip is the limit the car accelerates at the grip limit, and the engine speed shown follows road speed), tire slip curves, engine spool-up, belt slip and heat, geometric anti-squat, aerodynamic lift or downforce, and rolling back on a hill (a car that can't pull away is reported as stopped). The steepest launch grade is the slope where full throttle from rest gives exactly zero acceleration; a car carrying speed can get over a short steeper section.",
      "Landing check: if the car lands with the driven wheels turning at a different speed from the ground, the tires slip and drive the gearbox backwards. The torque on the output shaft is taken as friction × the peak load on the driven tires in the suspension's drop simulation × rolling radius, passed up through every stage with no losses and screened with the same Lewis bending formula, without the load factor (the shock is the load). This is an upper bound: it needs a speed mismatch at the moment of peak load, it ignores the share of the torque that only spins the wheels up or down, and a slipping belt would limit what reaches the gears. It shows as a warning, not a failure, because the allowable stress entered is usually a fatigue value and a rare shock is more fairly judged against yield.",
    ],
  },
];

// A text's parts: plain strings and { label, href } links, for rendering or for stripping to plain text.
export const textParts = (text) => text.split(/(\[[^\]]+\]\([^)\s]+\))/).filter(Boolean)
  .map((p) => { const m = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(p); return m ? { label: m[1], href: m[2] } : p; });

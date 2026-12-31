// The How to section of the Resources page (features/notes HowTo): the common jobs, a few steps each, for a new
// team member. A step's text is plain (lib/assumptions textParts): **a control's label** as the pages write it
// (test/learn.test.js finds each in src/), `a command`. Its `show` is where Show me takes the user:
//   { focus }                a chart or view by its lib/focus id (state/live applyShow: its page, scrolled to, pulsing)
//   { section } | { page }   a section or a page, by its anchor
//   { settings, page? }      the Settings drawer at that tab, on that page (the Vehicle tab is on every page)
//   { compare: true }        the Compare drawer
//   { menu: 'profiles' }     the navbar's Profiles menu, opened
// and `label` names it for a screen reader ("Show me <label>").
import { BENDING_MIN, DROP_WARN, STEER_OK } from './checks.js';
import { serverOnly } from './demo.js';

export const HOWTO = [
  {
    id: 'car',
    title: 'Set up the car',
    when: 'Do this first. Every page and every test reads these numbers.',
    steps: [
      { text: 'Open **Settings** (the gear in the navbar) and pick **Vehicle**. Enter the weight with the driver, the front weight, the CG height and the wheelbase.', show: { settings: 'vehicle', label: 'the Vehicle settings' } },
      { text: 'Set both tire sizes in the same tab. A new diameter moves that axle\'s design up or down with the tire, so the tire stays on the ground.' },
      ...serverOnly(
        { text: 'To begin from one of the app\'s cars instead, open **Profiles**, pick it under **Start from** and press **Load**.', show: { menu: 'profiles', label: 'the Profiles menu' } },
        { text: 'Name your car in the same menu and press **Save as new**, so you can load it again or compare against it.', show: { menu: 'profiles', label: 'the Profiles menu' } },
      ),
    ],
  },
  {
    id: 'points',
    title: 'Move a hardpoint and see what changes',
    when: 'The everyday loop of suspension design.',
    steps: [
      { text: 'On Suspension, open the view menu on the drawing and pick a 2D view, such as **Front suspension, front**. Drag a point, or click it and nudge it with the arrow keys: 0.05 in a press, Shift for 0.25, Alt for 0.01.', show: { focus: 'geo-front', label: 'the front suspension drawing' } },
      { text: 'To type exact coordinates, open **Settings**, **Design**. The shock, spring, damping and wheel alignment are there too.', show: { page: 'suspension', settings: 'design', label: 'the Design settings' } },
      { text: 'The **Design summary** beside the drawing judges the car at ride height and names any rule of thumb it breaks.', show: { focus: 'geo-summary', label: 'the Design summary' } },
      { text: `Then read the travel curves. Toe should stay inside its shaded band, which allows ${STEER_OK}° of bump steer from droop to bump. Cmd or Ctrl+Z undoes a change.`, show: { focus: 'travel-toe', label: 'the toe curve' } },
    ],
  },
  {
    id: 'optimize',
    title: 'Let the optimizer place the points',
    when: 'When you know the numbers you want and need the points that give them.',
    steps: [
      { text: 'Open **Settings**, **Optimize** and pick the axle. Under **Points it may move**, pick a preset or tick each point and give it a range.', show: { page: 'suspension', settings: 'optimize', label: 'the Optimize settings' } },
      { text: 'Under **Limits it must hold** and **Targets to aim for**, add the numbers you care about, each with a goal and a tolerance.' },
      { text: 'Press **Run optimizer**. The result is drawn dashed in the 2D drawing and the travel curves, with each check before and after.' },
      { text: '**Apply result** keeps it as one undo step, and **Discard** drops it. **Fix bump steer only** moves just the inner tie rod end.' },
    ],
  },
  {
    id: 'tests',
    title: 'Test the car',
    when: 'To see whether the suspension survives a landing and keeps its wheels on the ground.',
    steps: [
      { text: 'Open Simulation and pick a test in the bar at the bottom: Static, Bump, Roll, Drop, Corner or Brake. **Play** runs it on the car and on every chart.', show: { page: 'simulation', label: 'the Simulation page' } },
      { text: `The wheel travel chart's header gives each axle's most stroke used. Over ${DROP_WARN}% warns and past full stroke fails. The tire load chart's gives the least load, and 0 lb means a wheel is in the air.`, show: { focus: 'sim-wheel-travel', label: 'the wheel travel chart' } },
      { text: 'Set the drop height, the bump, the turn and the braking in **Settings**, **Tests**.', show: { page: 'simulation', settings: 'sim', label: 'the Tests settings' } },
      { text: 'Link loads, under the charts, give the force in each arm, link and shock, with its range over the test. Size tubes and rod ends from them.', show: { focus: 'loads-front-table', label: 'the front link loads' } },
    ],
  },
  ...serverOnly({
    id: 'compare',
    title: 'Compare two cars',
    when: 'For a trade-off: your change against the car before it, or this year\'s car against last year\'s.',
    steps: [
      { text: 'Save the car you start from (**Profiles**, **Save as new**), then make your change.', show: { menu: 'profiles', label: 'the Profiles menu' } },
      { text: 'Open **Compare** in the navbar and pick the saved car. Each row shows how far it is from yours and which is better. Check rows say pass, warn or fail.', show: { compare: true, label: 'the Compare drawer' } },
      { text: 'Until you stop comparing, every chart and drawing on every page draws the compared car dashed or dotted.' },
      { text: 'Pick a team objective under **Score against** to give each car one score and list the limits it breaks. An agent can save an objective from the goals and weights you give it.', show: { compare: true, label: 'the Compare drawer' } },
    ],
  }),
  {
    id: 'gears',
    title: 'Size the gearbox',
    when: 'When the speed or launch targets change, or a gear fails its margin.',
    steps: [
      { text: 'On Drivetrain, **Settings**, **Design** holds the engine curve, the CVT, the gears and the gear steel.', show: { page: 'drivetrain', settings: 'drive-design', label: 'the drivetrain Design settings' } },
      { text: 'In **Size gears**, set the targets (top speed, launch force, starting grade and the space the gears must fit) and press **Find candidates**.', show: { page: 'drivetrain', settings: 'drive-sizing', label: 'the Size gears settings' } },
      { text: '**Preview design** puts a candidate on the page. **Apply design** keeps it, and **Discard preview** goes back to yours.' },
      { text: `The **Design summary** gives each stage's bending margin at full throttle and in the drop's landing. Under ${BENDING_MIN} fails at full throttle and warns in the landing.`, show: { focus: 'drive-summary', label: 'the gearbox Design summary' } },
      { text: '**Case stress** shows where a case designed for the built-in gears works hardest. Its results are saved: they stay the same when you change the gears.', show: { focus: 'drive-case-stress', label: 'the case\'s stress' } },
    ],
  },
  {
    id: 'frame',
    title: 'Check the frame',
    when: 'After you move a pickup point, change a tube or move the seat.',
    steps: [
      ...serverOnly(
        { text: 'The frame is solved by a separate solver. Start it with `docker compose up -d frame` in the project folder; until then the Frame page says it isn\'t running.', show: { page: 'frame', label: 'the Frame page' } },
        { text: 'Each tube is colored by its margin to yield in the test you pick. The tables under the drawing list each test\'s most stressed tube, then every tube.', show: { section: 'frame-view', label: 'the frame drawing' } },
      ),
      { text: '**Roll cage rules** checks the frame against Article B.3 of the Baja SAE rules. A rule it can\'t check, because a point or member isn\'t marked, is a warning.', show: { section: 'frame-rules', label: 'the roll cage rules' } },
      { text: 'Change the two tube sizes, the nodes and which size each tube is in **Settings**, **Frame**.', show: { page: 'frame', settings: 'frame', label: 'the Frame settings' } },
    ],
  },
  ...serverOnly({
    id: 'agent',
    title: 'Work with an AI agent',
    when: 'To try many cars quickly, or to ask why a number is what it is.',
    steps: [
      { text: 'With the app running, start Claude Code in the project folder. It reads `.mcp.json` and asks once to connect. The README covers other agents.' },
      { text: 'Ask in plain words, such as "lower the front roll center an inch without failing a check". Its numbers come from the same models as the pages.' },
      { text: 'A car it shows you is saved as "Proposal: …" and drawn beside yours in **Compare**. Your car changes only if you press **Load**.', show: { compare: true, label: 'the Compare drawer' } },
      { text: 'While it works on your screen, a border pulses round the window. **Take over** stops it.' },
    ],
  }),
];

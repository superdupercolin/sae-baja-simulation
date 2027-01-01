// The model reference: for each model, what it is, its equations, what it assumes, what it leaves out and its sources.
// One home for the Resources page (features/notes) and for agents (lib/evaluate describeModel, the MCP
// describe_model tool). This documents the calculations; the calculations themselves live in src/engine and src/lib,
// and each equation's `home` names the function that holds it (test/reference.test.js checks that it exists).
//
// REFERENCE: [{ id (the topic's address is #ref-<id>), nav (its short name in the sidebar), title, summary,
//   terms: [[term, text]]                   definitions (the conventions), or
//   table: { title, head: [], rows: [[]] }  a table (the design checks), or
//   equations: [{ name, tex, where, home }]  tex is LaTeX; where says what the symbols are,
//   assumes: [text], omits: [text], sources: [text] }]
// Text is plain: a source is [label](url), inline math is $LaTeX$ (textParts splits them).
import { BENDING_MIN, DROP_WARN, FRAME_WARN, GUIDES, guideLevels, levelText, limitValue, REAR_TOE_OUT, ROLL_CAMBER_OK, ROLL_CAMBER_WARN, SAG_OK, STEER_FAIL, STEER_OK, TOE_SLOPE_FAIL, TOE_SLOPE_OK, WIDTH_MAX } from './checks.js';
import { DEMO, serverOnly } from './demo.js';
import { TOE_SPAN } from './geometry.js';

const T = String.raw;

// A rule of thumb's row of the checks table: [check, pass, warning, fail], the levels in words (lib/checks GUIDES)
function guideRow(id) {
  const G = GUIDES[id], ls = guideLevels(id), words = (st) => ls.filter((l) => l.state === st).map((l) => levelText(id, l).replace(/^(warns|fails) /, '')).join(', or ');
  const name = `${G.label}${G.axles ? `, ${G.axles.join(' and ')}` : ''} (rule of thumb)`;
  // passes between the innermost levels: the highest 'below' and the lowest 'above'
  const lo = ls.filter((l) => l.side === 'below').sort((a, b) => b.at - a.at)[0], hi = ls.filter((l) => l.side === 'above').sort((a, b) => (a.at ?? Infinity) - (b.at ?? Infinity))[0];
  const v = (l) => (l.at === null ? l.text : limitValue(id, l.at));
  const pass = lo && hi ? `${v(lo)} to ${v(hi)}` : lo ? `${v(lo)} or more` : `${v(hi)} or less`;
  const cap = (t) => (t ? `${t[0].toUpperCase()}${t.slice(1)}` : '');
  return [name, pass, cap(words('warn')), cap(words('crit'))];
}

export const REFERENCE = [
  {
    id: 'conventions',
    nav: 'Conventions',
    title: 'Units and conventions',
    summary: DEMO ? 'Every page and export uses the same units, axes and signs.' : 'The same units, axes and signs are used on every page, in every export and in what agents read.',
    terms: [
      ['Units', 'Inches, pounds and degrees. The drivetrain works in SI (N, N·m, MPa, gear sizes in mm), with road speed in mph and distance in ft.'],
      ['Axes', 'X forward, Y to the left (outboard for the left corner), Z up. The origin is on the ground at the axle centerline.'],
      ['Camber', 'Negative when the top of the wheel leans in.'],
      ['Toe', 'Positive is toe-in.'],
      ['Wheel travel', 'Height of the wheel center from ride height. Positive is bump.'],
      ['Motion ratio', 'Shock travel ÷ wheel travel.'],
      ['Link loads', 'Positive is tension, negative is compression. Ball joint and pivot loads are magnitudes.'],
      ['Gear ratios', 'Input speed ÷ output speed, so a reduction is greater than 1.'],
      ['Chassis load', 'In g. 1 g at rest.'],
    ],
    assumes: [
      'Only the left corner is solved. The right corner is its mirror image.',
      'Front and rear are separate designs, each with its own hardpoints, shock and travel. Changing one never changes the other.',
      'The default hardpoints are a representative Baja layout, not a specific team\'s car: 55 in front and 54 in rear track, 23 in tires, about 10 to 11 in of ground clearance at the lower pivots.',
      'In the whole-car view the rear axle is at the origin and the front axle one wheelbase ahead. The frame rails between them are schematic.',
    ],
  },
  {
    id: 'vehicle',
    nav: 'Vehicle',
    title: 'Vehicle',
    summary: 'One set of vehicle values (Settings, Vehicle tab) feeds every model: weight with driver, front weight share, CG height, wheelbase, unsprung weights and tires.',
    equations: [
      {
        name: 'Axle and tire loads',
        tex: T`W_f = p_f\,W \qquad W_r = (1-p_f)\,W \qquad W_c = \tfrac{1}{2}\,W_{\text{axle}}`,
        where: T`$W$ is the weight with driver, $p_f$ the front weight share and $W_c$ the load on one tire.`,
        home: 'src/lib/sims.js#cornerWeight',
      },
      {
        name: 'Sprung weight',
        tex: T`W_s = W - 2\,W_{uf} - 2\,W_{ur} \qquad W_{sc} = W_c - W_u`,
        where: T`$W_u$ is the unsprung weight at one corner and $W_{sc}$ the sprung weight that corner's spring carries.`,
        home: 'src/engine/simcore.js#sprung',
      },
      {
        name: 'Sprung CG',
        tex: T`a = L\left(1-\frac{W_f-2\,W_{uf}}{W_s}\right) \qquad b = L-a`,
        where: T`$a$ and $b$ are the distances from the sprung CG to the front and rear axles, $L$ the wheelbase. Taking the unsprung weights off the axles moves it away from the whole car's CG.`,
        home: 'src/engine/simcore.js#sprung',
      },
      {
        name: 'Rolling diameter',
        tex: T`D_r = k_r\,D`,
        where: T`$D$ is the nominal tire diameter and $k_r$ the rolling diameter factor (1 by default). The drivetrain uses $r = D_r/2$ of the driven tires.`,
        home: 'src/lib/vehicle.js#rollingDiameter',
      },
    ],
    assumes: [
      'The CG is on the car\'s centerline, so left and right tire loads are equal at rest.',
      'The sprung mass sits at the whole car\'s CG height.',
      'A tire is a vertical spring that only pushes (200 lb/in by default), with damping at 5% of critical on its unsprung mass.',
      'For geometry the tire is a rigid circle of its nominal diameter. It sets the wheel center\'s height above the ground.',
    ],
    omits: [
      'Tire sidewall deflection in the geometry, and tire rate changing with pressure or load.',
      'A CG off the centerline.',
    ],
    sources: [
      'CG height: University of Akron targeted 18 in and measured 23 in (2014) and 18.5 in (2015) ([Akron 2015 powertrain report](https://core.ac.uk/download/232670538.pdf)). Another team measured 25.3 in with 54.3% rear bias on a 60 in wheelbase ([Design Review #2](https://www.scribd.com/doc/229366111/dr2)).',
      'Weight split: teams commonly target 40/60 to 45/55 front/rear ([NMT](https://www.nmt.edu/academics/mecheng/dc_posters_fall2020/baja_fall2020.pdf), [GCC](https://www.gcc.edu/Portals/0/SAE_Baja_Car_2016-17.pdf)).',
      'Tire rate: 200 lb/in is the top of the 160 to 200 lb/in an ATV tire patent gives ([US 5,879,482](https://patents.justia.com/patent/5879482)).',
    ],
  },
  {
    id: 'linkage',
    nav: 'Linkage',
    title: 'Linkage and travel',
    summary: 'Each corner is a three-dimensional double A-arm linkage, solved in closed form at every arm angle. The travel curves are that solution at 121 positions from full droop to full bump.',
    equations: [
      {
        name: 'Lower arm',
        tex: T`\mathbf{p}' = \mathbf{o} + \mathbf{v}\cos\theta + (\hat{\mathbf{u}}\times\mathbf{v})\sin\theta + \hat{\mathbf{u}}\,(\hat{\mathbf{u}}\cdot\mathbf{v})(1-\cos\theta) \qquad \mathbf{v}=\mathbf{p}-\mathbf{o}`,
        where: T`Rodrigues rotation of the lower ball joint $\mathbf{p}$ by the arm angle $\theta$ about the pivot axis $\hat{\mathbf{u}}$ through the pivot $\mathbf{o}$.`,
        home: 'src/engine/kin.js#rot',
      },
      {
        name: 'Upper ball joint and tie rod',
        tex: T`\lVert\mathbf{x}_{U}-\mathbf{x}_{L}\rVert = \ell_{kp} \qquad \lVert\mathbf{x}_{T}-\mathbf{x}_{R}\rVert = \ell_{tr}`,
        where: T`The upper ball joint $\mathbf{x}_U$ lies on its circle about the upper pivot axis, a kingpin length $\ell_{kp}$ from the lower joint $\mathbf{x}_L$. The outer tie rod end $\mathbf{x}_T$ lies on its circle about the kingpin axis, a tie rod length $\ell_{tr}$ from the inner end $\mathbf{x}_R$, which the rack moves sideways. Each is a circle and sphere intersection, taking the solution on the side it was on at ride height.`,
        home: 'src/engine/kin.js#circleSphere',
      },
      {
        name: 'Camber and toe',
        tex: T`\gamma = -\arcsin a_z \qquad \delta = \operatorname{atan2}(a_x,\,a_y)`,
        where: T`$\hat{\mathbf{a}}$ is the unit spin axis of the left wheel, carried with the upright.`,
        home: 'src/engine/kin.js#measure',
      },
      {
        name: 'Wheel travel and motion ratio',
        tex: T`s = z_{wc}(\theta) - z_{wc}(0) \qquad MR = -\frac{dL_s}{ds}`,
        where: T`$z_{wc}$ is the wheel center's height and $L_s$ the shock's length. The derivative is a central difference between neighboring positions.`,
        home: 'src/engine/kin.js#sweep',
      },
      {
        name: 'Ends of travel',
        tex: T`L_s(\theta_{\text{droop}}) = L_{\text{ext}} \qquad L_s(\theta_{\text{bump}}) = L_{\text{ext}} - S`,
        where: T`Travel ends where the shock reaches its extended length $L_{\text{ext}}$ or has used its stroke $S$.`,
        home: 'src/engine/kin.js#travelLimits',
      },
      {
        name: 'Sag',
        tex: T`\text{sag} = \frac{L_{\text{ext}} - L_s(0)}{S}\times 100\%`,
        where: 'The share of the stroke used at ride height. It comes from the shock mounts, not from a setting.',
        home: 'src/lib/geometry.js#strokeUsedPct',
      },
      {
        name: 'Half-track change',
        tex: T`\Delta y_{cp}(s) = y_{cp}(s) - y_{cp}(0)`,
        where: T`The contact patch's sideways move from ride height, + outboard (tire scrub).`,
        home: 'src/lib/geometry.js#halfTrackChange',
      },
      {
        name: 'Camber in roll',
        tex: T`\gamma_g(\phi) = \gamma(s) + \phi \qquad s = \tfrac{t}{2}\tan\phi \qquad |s| \le \min(s_{\text{bump}},\, s_{\text{droop}})`,
        where: T`The left wheel's camber to the ground as the body rolls $\phi$ toward it about the axle's centerline on the ground, with no heave: it moves $s$ into bump and the right wheel as far into droop. $t$ is the ride-height track. Negative $\phi$ is the inside wheel.`,
        home: 'src/lib/geometry.js#rollCamber',
      },
      {
        name: 'Bump steer',
        tex: T`\Delta\delta = \max_s\,\delta(s) - \min_s\,\delta(s)`,
        where: 'The toe swing over the whole travel with the rack held still.',
        home: 'src/lib/geometry.js#buildModel',
      },
      {
        name: 'Ground clearance at full bump',
        tex: T`c = \min\!\left(z_{\text{pivots}},\; z_{\text{ball joints}}^{\,\text{bump}}\right) - z_{cp}^{\,\text{bump}}`,
        where: T`The lowest arm point above the ground under the tire, which has risen by the bump travel. $z_{cp}$ is the contact patch's height.`,
        home: 'src/lib/geometry.js#bumpClearance',
      },
    ],
    assumes: [
      'Links are rigid and every joint is an ideal spherical joint.',
      'Front steering is a rack that moves the inner tie rod ends sideways. The rear uses a fixed toe link.',
      'On the travel curves both wheels move together, except camber in roll, where they move opposite as the body rolls about the axle\'s centerline (no heave, tires rigid).',
      'The contact patch is the lowest point of the tire\'s circle in the wheel plane.',
    ],
    omits: [
      'Compliance in bushings, rod ends, the frame and the tire.',
      'Steering geometry beyond rack travel, such as Ackermann and steering ratio.',
    ],
  },
  {
    id: 'rollcenter',
    nav: 'Roll center',
    title: 'Roll center and steering axis',
    summary: 'Front-view and side-view geometry read from the solved linkage: roll center, roll axis, steering axis, and anti-dive or anti-squat.',
    equations: [
      {
        name: 'Roll center',
        tex: T`IC = \ell_{\text{lower}}\cap\ell_{\text{upper}} \qquad RC = \overline{CP_L\,IC_L}\;\cap\;\overline{CP_R\,IC_R}`,
        where: T`Each arm's front-view line $\ell$ is where the arm's plane (its two pivots and its ball joint) cuts the transverse plane at the contact patch $CP$, so tilted pivot axes are handled. The instant center $IC$ is where the two lines meet.`,
        home: 'src/lib/geometry.js#rollCenter',
      },
      {
        name: 'Roll axis',
        tex: T`h_{ra} = h_r + (h_f - h_r)\,p_f \qquad h_{\text{arm}} = h_{cg} - h_{ra}`,
        where: T`$h_f$ and $h_r$ are the front and rear roll center heights, $h_{ra}$ the roll axis height under the CG and $h_{\text{arm}}$ the roll moment arm. The slope is $\arctan\big((h_f-h_r)/L\big)$.`,
        home: 'src/lib/geometry.js#rollAxis',
      },
      {
        name: 'Kingpin inclination and caster',
        tex: T`\text{KPI} = \operatorname{atan2}(-k_y,\,k_z) \qquad \text{caster} = \operatorname{atan2}(-k_x,\,k_z) \qquad \mathbf{k} = \mathbf{x}_U - \mathbf{x}_L`,
        where: T`$\mathbf{k}$ runs from the lower ball joint to the upper one.`,
        home: 'src/lib/geometry.js#kingpinFacts',
      },
      {
        name: 'Scrub radius and trail',
        tex: T`\mathbf{g} = \mathbf{x}_L - \frac{z_L}{k_z}\,\mathbf{k} \qquad r_s = y_{cp} - g_y \qquad t_m = g_x - x_{cp}`,
        where: T`$\mathbf{g}$ is where the steering axis meets the ground, $r_s$ the scrub radius and $t_m$ the mechanical trail.`,
        home: 'src/lib/geometry.js#kingpinFacts',
      },
      {
        name: 'Camber gain',
        tex: T`\frac{d\gamma}{ds} \approx \frac{\gamma(+1) - \gamma(-1)}{s(+1) - s(-1)}`,
        where: 'Degrees per inch, between 1 in of droop and 1 in of bump.',
        home: 'src/engine/optcore.js#metrics',
      },
      {
        name: 'Roll center movement',
        tex: T`\Delta h_{rc} = \max h_{rc} - \min h_{rc} \quad \text{over } s = -2 \ldots 2 \qquad y_{rc}\ \text{at}\ s = \pm\tfrac{t}{2}\tan 2^\circ`,
        where: T`The height range in heave, and the sideways shift with one wheel up and the other down as in 2° of roll. $t$ is the track.`,
        home: 'src/engine/optcore.js#metrics',
      },
      {
        name: 'Anti-dive, front',
        tex: T`\text{anti-dive} = \frac{\Delta x_{cp}}{\Delta z_{cp}}\cdot\frac{L}{h_{cg}}\cdot\beta_f\times 100\% \qquad \beta_f = p_f + \frac{h_{cg}}{L}\,a_b`,
        where: T`The contact patch's side-view path over ±0.5 in of travel, carried as a point fixed to the upright. $\beta_f$ is the front share of braking, taken as the front axle's load share at the braking test's $a_b$ (g).`,
        home: 'src/engine/optcore.js#metrics',
      },
      {
        name: 'Anti-squat, rear',
        tex: T`\text{anti-squat} = -\frac{\Delta x_{wc}}{\Delta z_{wc}}\cdot\frac{L}{h_{cg}}\times 100\%`,
        where: 'The wheel center\'s side-view path over ±0.5 in of travel.',
        home: 'src/engine/optcore.js#metrics',
      },
    ],
    assumes: [
      'The roll center is the kinematic one, from the arms alone. The tie rod\'s small effect on it is left out.',
      'Anti-dive assumes outboard front brakes, so the brake torque is reacted at the upright.',
      'Anti-squat assumes inboard rear drive through half shafts, so the drive force acts at the wheel center.',
    ],
    omits: [
      'A force-based roll center and jacking forces.',
    ],
  },
  {
    id: 'shock',
    nav: 'Spring and damper',
    title: 'Spring and damper',
    summary: 'Each air shock is a progressive spring fitted to hold the car at its ride height, with a two-slope damper and a bottom-out cup. Every simulation uses this one model through the motion ratio.',
    equations: [
      {
        name: 'Static shock force',
        tex: T`F_{\text{sag}} = \frac{W_{sc}}{MR_0}`,
        where: T`$MR_0$ is the motion ratio at ride height.`,
        home: 'src/engine/simcore.js#axleModel',
      },
      {
        name: 'Air spring',
        tex: T`F_s(x) = a\,x + b\,x^3 \qquad k_0 = \frac{F_{\text{sag}}}{x_s} \qquad b = \frac{(p-1)\,k_0}{S^2 - x_s^2} \qquad a = k_0 - b\,x_s^2`,
        where: T`$x$ is the shock's compression from full extension, $x_s$ its compression at ride height and $p$ the progression: the force at full stroke is $p$ times the straight line through zero and the ride-height point.`,
        home: 'src/engine/simcore.js#axleModel',
      },
      {
        name: 'End stops',
        tex: T`\Delta F_s = k_h\,(x - S)\ \ \text{for } x > S \qquad F_s = k_h\,x\ \ \text{for } x < 0 \qquad k_h = 6000\ \text{lb/in}`,
        where: 'Added past full compression (metal to metal), and the whole force past full extension (top-out).',
        home: 'src/engine/simcore.js#axleModel',
      },
      {
        name: 'Wheel rate and ride frequency',
        tex: T`F_w(s) = F_{\text{shock}}\,MR(s) \qquad k_w = \left.\frac{dF_w}{ds}\right|_{s=0} \qquad f = \frac{1}{2\pi}\sqrt{\frac{k_w\,g}{W_{sc}}}`,
        where: T`$F_w$ is the force at the wheel. The wheel rate $k_w$ is taken at ride height.`,
        home: 'src/engine/simcore.js#axleModel',
      },
      {
        name: 'Wheel rate through travel',
        tex: T`k_w(s_i) = \frac{d}{ds}\,P_i(s)\Big|_{s_i} \qquad P_i \text{ through } \big(s_j,\,F_w(s_j)\big),\ j = i-1,\,i,\,i+1`,
        where: T`The Ride and roll wheel rate: at each position of the sweep, the slope of the parabola $P_i$ through $F_w$ there and at its neighbors (the first or last three at the ends). Damping and the tire are left out.`,
        home: 'src/lib/sims.js#wheelRateSeries',
      },
      {
        name: 'Damping coefficients',
        tex: T`c_{\text{crit}} = 2\sqrt{k_w\,m_{sc}} \qquad c_{\text{comp}} = \frac{\zeta_c\,c_{\text{crit}}}{MR_0^{\,2}} \qquad c_{\text{reb}} = \frac{\zeta_r\,c_{\text{crit}}}{MR_0^{\,2}}`,
        where: T`$\zeta_c$ and $\zeta_r$ are the compression and rebound damping ratios, $m_{sc} = W_{sc}/g$. The coefficients are at the shock.`,
        home: 'src/engine/simcore.js#axleModel',
      },
      {
        name: 'Damper force',
        tex: T`F_d = c\,\min(|v|,\,v_k) + \eta\,c\,\max(0,\,|v| - v_k) \qquad v = MR\,\dot{s} \qquad v_k = 10\ \text{in/s}`,
        where: T`$v$ is the shock's speed. Above the knee $v_k$ the slope falls to $\eta = 0.6$ of $c$ in compression (digressive) and $0.9$ in rebound.`,
        home: 'src/engine/simcore.js#axleModel',
      },
      {
        name: 'Bottom-out cup',
        tex: T`F_d \leftarrow F_d\,(1 + 5\,r^2) \qquad r = \min\!\left(1,\ \frac{x - 0.75\,S}{0.25\,S}\right)`,
        where: 'Compression damping rises through the last 25% of stroke, the hatched end of each shock gauge.',
        home: 'src/engine/simcore.js#axleModel',
      },
      {
        name: 'Fit shock',
        tex: T`L_s = L_{\text{ext}} - \text{sag}\cdot S \qquad z_U = z_L + \sqrt{L_s^{\,2} - \Delta x^2 - \Delta y^2}`,
        where: 'The Design tab\'s Fit shock moves the upper eye\'s height so the shock sits at the sag target.',
        home: 'src/lib/geometry.js#fitShock',
      },
    ],
    assumes: [
      'The spring curve is a cubic fitted to ride height and progression, not a gas-law model. Air pressures are not inputs.',
      'Damping ratios are set against the wheel rate and sprung corner mass at ride height.',
      'Progression and damping are per axle, on each design.',
    ],
    omits: [
      'Seal friction, heat, and the Evol chamber\'s separate pressure.',
      'Damper adjuster positions. Enter damping ratios instead.',
    ],
    sources: [
      'Front default: Fox Factory Float 3 Evol R, 16.5 in extended, 4.7 in travel ([Fox 830-19-301](https://ridefox.com/products/factory-series-1-5-float-3-evol-r-shock-pair)).',
      'Rear default: Float 3 Evol R, 18.24 in extended, 5.35 in travel ([YFZ450R front fitment](https://shop.motoneiges.ca/collections/vendors/products/fox-atv-shocks-float-3-evol-r-shocks)).',
      'Other presets: 15.6 × 4.3 in ([830-19-111](https://au.ridefox.com/products/factory-series-1-5-float-3-evol-r-shock-pair-58d1405d)) and Float 3 Evol RC2, 20.06 × 5.65 in ([830-24-003](https://www.autobarn.net/products/fox-powersports-fox-factory-race-series-float-3-evol-rc2-20-06-5-65-t14-779573)).',
    ],
  },
  {
    id: 'response',
    nav: 'Road response',
    title: 'Bump, roll and braking response',
    summary: 'A seven-degree-of-freedom model: body heave, pitch and roll on four unsprung masses, integrated with RK4 at 0.5 ms. Static, bump, roll and brake use it directly, and the acceleration and hill climb runs integrate it together with speed.',
    equations: [
      {
        name: 'Wheel travel',
        tex: T`z_i = z + x_i\,\theta + y_i\,\varphi \qquad s_i = z_{u,i} - z_i`,
        where: T`$z$, $\theta$ and $\varphi$ are the body's heave, pitch and roll at the sprung CG. $z_i$ is the body's height over wheel $i$ at $(x_i, y_i)$ and $z_{u,i}$ that wheel's height.`,
        home: 'src/engine/response.js#responseSystem',
      },
      {
        name: 'Body',
        tex: T`m_s\,\ddot{z} = \sum_i F_{w,i} - m_s\,g \qquad I_\theta\,\ddot{\theta} = \sum_i x_i\,F_{w,i} + W h_{cg}\,a_x \qquad I_\varphi\,\ddot{\varphi} = \sum_i y_i\,F_{w,i}`,
        where: T`$F_{w,i}$ is the spring and damper force at wheel $i$ from the model above, $a_x$ the longitudinal acceleration in g (negative when braking).`,
        home: 'src/engine/response.js#responseSystem',
      },
      {
        name: 'Wheels and tires',
        tex: T`m_{u,i}\,\ddot{z}_{u,i} = F_{t,i} - F_{w,i} - m_{u,i}\,g \qquad F_{t,i} = \max\!\big(0,\ W_{c,i} + k_t\,(r_i - z_{u,i}) + c_t\,(\dot{r}_i - \dot{z}_{u,i})\big)`,
        where: T`$r_i$ is the road height under wheel $i$, $k_t$ the tire rate and $c_t = 2\,(0.05)\sqrt{k_t\,m_u}$ its damping.`,
        home: 'src/engine/response.js#responseSystem',
      },
      {
        name: 'Inertias',
        tex: T`I_\theta = m_s\,a\,b \qquad I_\varphi = m_s\left(\frac{t_f + t_r}{4}\right)^{2}`,
        where: T`Estimates from the wheelbase split and the average half-track, not measured values.`,
        home: 'src/engine/response.js#responseSystem',
      },
      {
        name: 'Road bump',
        tex: T`r(t) = h\,\sin^2\!\left(\pi\,\frac{t - t_0}{T}\right) \quad \text{for } 0 < t - t_0 < T \qquad t_{0,\text{rear}} = t_0 + \frac{L}{v}`,
        where: T`$h$ is the bump height, $T$ its duration, $v$ the road speed and $t_0 = 0.3$ s. In roll the right wheels meet $-h$.`,
        home: 'src/engine/response.js#responseSystem',
      },
      {
        name: 'Braking',
        tex: T`a_b(t) = a_{b,\max}\,\min\!\left(1,\ \frac{t - t_0}{t_{\text{rise}}}\right)`,
        where: 'Deceleration ramps up over the apply time, then holds.',
        home: 'src/engine/response.js#brakeLevel',
      },
      {
        name: 'Chassis load',
        tex: T`n = \sqrt{\left(\frac{\sum_i F_{w,i}}{W_s}\right)^{2} + a_x^{\,2}}`,
        where: 'The size of the support acceleration on the body, in g.',
        home: 'src/engine/response.js#responseSystem',
      },
    ],
    assumes: [
      'Small body angles, a rigid chassis and rigid links.',
      'Camber to the ground is the kinematic camber at that wheel\'s travel plus or minus body roll. Past a travel stop it holds the last solved value.',
      'Braking and drive apply a pitch moment from total weight, CG height and acceleration, whatever the anti-dive or anti-squat.',
      'Static holds equilibrium for 3 s on the same timeline.',
    ],
    omits: [
      'Anti-roll bars, lateral motion and rollover.',
      'Longitudinal tire slip. Braking force is shared in proportion to tire load.',
      'Anti-dive and anti-squat force paths through the links.',
    ],
  },
  {
    id: 'drop',
    nav: 'Drop',
    title: 'Drop',
    summary: 'The car falls with the suspension fully extended and lands on flat ground. A pitch-plane half-car model (body heave and pitch, front and rear axle masses) is integrated with RK4 at 0.1 ms for 1.2 s from touchdown.',
    equations: [
      {
        name: 'Touchdown speed',
        tex: T`v_0 = \sqrt{2\,g\,H}`,
        where: T`$H$ is the drop height.`,
        home: 'src/engine/simcore.js#drop',
      },
      {
        name: 'Body',
        tex: T`m_s\,\ddot{z} = F_f + F_r - m_s\,g \qquad I\,\ddot{\theta} = a\,F_f - b\,F_r \qquad I = m_s\,a\,b`,
        where: T`$F_f$ and $F_r$ are each axle's two wheel forces together. $I = m_s\,a\,b$ is a dynamic index of 1.`,
        home: 'src/engine/simcore.js#drop',
      },
      {
        name: 'Axles and tires',
        tex: T`m_u\,\ddot{z}_u = T - F - m_u\,g \qquad T = 2\max\!\big(0,\ k_t\,(\delta_0 - z_u) - c_t\,\dot{z}_u\big) \qquad \delta_0 = \frac{W_c}{k_t}`,
        where: T`$m_u$ is the axle's unsprung mass, $T$ the axle's tire load and $\delta_0$ the tire's deflection at rest.`,
        home: 'src/engine/simcore.js#drop',
      },
      {
        name: 'Chassis load and stroke used',
        tex: T`n_z = \frac{F_f + F_r}{W_s} \qquad \text{stroke used} = \frac{x_{\max}}{S}\times 100\%`,
        where: T`The peak $n_z$ is the drop's g. $x_{\max}$ is the most the shock compresses.`,
        home: 'src/engine/simcore.js#drop',
      },
    ],
    assumes: [
      'Left and right land together, so there is no roll.',
      'The ground is flat and rigid. The first tire to touch sets the starting height, and a nose-up pitch can be set.',
      'The body pitches about the sprung CG, as in the response model.',
    ],
    omits: [
      'Forward speed: no wheel spin-up and no horizontal landing loads.',
      'Landing on a slope or on one wheel, and frame flex.',
    ],
  },
  {
    id: 'cornering',
    nav: 'Cornering',
    title: 'Cornering',
    summary: 'Steady cornering at a set radius, solved as quasi-static roll at each speed from standstill to the speed set. The 3 s playback is that speed sweep, not a transient steering maneuver.',
    equations: [
      {
        name: 'Lateral acceleration',
        tex: T`a_y = \frac{v^2}{g\,R}`,
        where: T`In g, from the speed $v$ and turn radius $R$.`,
        home: 'src/lib/sims.js#latG',
      },
      {
        name: 'Axle heave',
        tex: T`F_w(h + c) + F_w(h - c) = W_{s,\text{axle}} \qquad c = \tfrac{t}{2}\tan\varphi`,
        where: T`At roll angle $\varphi$ the outside wheel is at travel $h + c$ and the inside at $h - c$. The axle's heave $h$ is solved so its two springs still carry its sprung weight.`,
        home: 'src/engine/simcore.js#corner',
      },
      {
        name: 'Roll balance',
        tex: T`\sum_{\text{axles}} (F_o - F_i)\,\frac{t}{2} = W_s\,(a_y\cos\varphi + \sin\varphi)\,(h_{cg} - h_{ra})`,
        where: T`The springs' roll moment equals the sprung weight's moment about the roll axis. Solved for $\varphi$, with the roll centers found again at the rolled position.`,
        home: 'src/engine/simcore.js#corner',
      },
      {
        name: 'Tire loads',
        tex: T`F_{\text{out,in}} = F_{o,i} + W_u \pm \left(\frac{W_{s,\text{axle}}\,a_y\,h_{rc}}{t} + \frac{2\,W_u\,a_y\,r_t}{t}\right)`,
        where: T`Spring force, unsprung weight, then the load transfer carried through the links at the roll center height $h_{rc}$ and by the unsprung mass at the tire radius $r_t$.`,
        home: 'src/engine/simcore.js#corner',
      },
      {
        name: 'Front share of load transfer',
        tex: T`\text{front share} = \frac{\Delta F_f}{\Delta F_f + \Delta F_r} \qquad \Delta F = \tfrac{1}{2}\,(F_{\text{out}} - F_{\text{in}})`,
        where: 'How much of the total lateral load transfer the front axle takes.',
        home: 'src/engine/simcore.js#corner',
      },
      {
        name: 'Roll gradient and stability',
        tex: T`\text{roll gradient} = \left.\frac{\varphi}{a_y}\right|_{a_y = 0.5} \qquad SSF = \frac{t_{\min}}{2\,h_{cg}}`,
        where: 'Degrees of roll per g at 0.5 g, and the static stability factor from the narrower track.',
        home: 'src/engine/simcore.js#corner',
      },
    ],
    assumes: [
      'Each speed is a steady state. Grip does not limit the sweep.',
      'The sweep stops when an inside wheel lifts, since past that the car is on two wheels.',
      'Camber to the ground adds body roll to the kinematic camber at each wheel\'s travel.',
    ],
    omits: [
      'A lateral tire model: slip angles, grip limit and tire deflection.',
      'Anti-roll bars, steering and transient response.',
    ],
  },
  {
    id: 'loads',
    nav: 'Link loads',
    title: 'Link loads',
    summary: DEMO ? 'The link load table shows the force on each member and its range over the selected test.' : 'Static equilibrium of the upright, then of the arm that carries the shock, at the selected moment of the selected test. Compare and design studies read each member\'s peak over every test. The default front static shock force, 228.7 lb, agrees with a virtual-work check to within 0.01 lb.',
    equations: [
      {
        name: 'Tire force',
        tex: T`\mathbf{F}_t = (F_x,\ -F_z\,a_y,\ F_z) \qquad F_x = -F_z\,a_b \ \ \text{or}\ \ F_{\text{drive}}\,\frac{F_z}{\sum_{\text{driven}} F_z}`,
        where: T`$F_z$ is the simulated tire load. Side force is tire load × lateral g, braking force is tire load × braking g, and drive force is shared among the driven tires by load.`,
        home: 'src/lib/sims.js#loadSampler',
      },
      {
        name: 'Upright',
        tex: T`A\,\mathbf{f} = -\begin{bmatrix}\mathbf{F}_e\\ \mathbf{M}_e\end{bmatrix} \qquad \mathbf{F}_e = \mathbf{F}_t - W_u\,\hat{\mathbf{z}} \qquad \mathbf{M}_e = \mathbf{x}_{cp}\times\mathbf{F}_t - \mathbf{x}_{wc}\times W_u\,\hat{\mathbf{z}}`,
        where: T`Six equilibrium equations for six unknowns $\mathbf{f}$: the axial force in each leg of the arm without the shock, the tie rod's axial force, and the three components of the other arm's ball joint force. Each column of $A$ is a unit force and its moment, $[\hat{\mathbf{u}};\ \mathbf{r}\times\hat{\mathbf{u}}]$.`,
        home: 'src/engine/loads.js#linkLoads',
      },
      {
        name: 'Shock',
        tex: T`F_{\text{shock}} = \frac{(\mathbf{r}_B\times\mathbf{B})\cdot\hat{\mathbf{u}}}{(\mathbf{r}_S\times\hat{\mathbf{s}})\cdot\hat{\mathbf{u}}}`,
        where: T`Moments about the pivot axis $\hat{\mathbf{u}}$ of the arm that carries the shock. $\mathbf{B}$ is the ball joint force on the upright, $\hat{\mathbf{s}}$ the shock's direction, and $\mathbf{r}_B$, $\mathbf{r}_S$ run from the rear pivot to the ball joint and the shock's lower eye.`,
        home: 'src/engine/loads.js#linkLoads',
      },
      {
        name: 'Pivots',
        tex: T`\mathbf{P}_f + \mathbf{P}_r = \mathbf{B} - F_{\text{shock}}\,\hat{\mathbf{s}}`,
        where: 'The two pivot loads follow from force and moment balance of that arm, with the load along the pivot axis split evenly.',
        home: 'src/engine/loads.js#linkLoads',
      },
      ...serverOnly({
        name: 'Peak load',
        tex: T`P_m = \max_{\text{tests}}\ \max_{t}\ \lvert F_m(t)\rvert`,
        where: T`$F_m(t)$ is member $m$'s force at each recorded sample $t$ of a test, from the signed (min, max) range that Simulation's link load table shows. Tests are static, bump, roll, drop, corner, brake, acceleration and hill climb. Members are the shock, the other arm's front and rear legs and ball joint, the shock arm's ball joint and two pivots, and the tie rod or toe link; $F_m$ is the axial force (+ tension) for the shock, the legs and the tie rod, and the joint force's magnitude for a ball joint or pivot. The test that sets each peak is kept, and Compare shows the member with the largest peak and its test.`,
        home: 'src/lib/compare.js#peakLoads',
      }),
    ],
    assumes: [
      'The upright and wheel are one rigid body. The arm without the shock is two two-force legs.',
      'Loads are quasi-static: the unsprung weight hangs at the wheel center and unsprung inertia is ignored.',
      'Braking and drive forces act at the contact patch, as for outboard brakes. A half shaft\'s drive torque is not treated separately.',
      'Fx, Fy and Fz are the force each part puts on the frame at chassis mounts, or on the upright at ball joints, for the left corner. Flip Fy for the right corner.',
    ],
    omits: [
      'Stress and strength of the parts. These are joint forces for sizing them.',
      'Joint friction and compliance.',
      'Load cycles for fatigue: a peak is one magnitude, at the recorded samples only.',
    ],
  },
  {
    id: 'frame',
    nav: 'Frame',
    title: 'Frame',
    summary: DEMO ? 'The frame model uses round tubes and checks how much room the driver has inside the roll cage.' : 'The chassis frame as a 3D frame of round steel tubes (beam elements), solved by OpenSees in the frame solver container. The suspension pickups are frame nodes, loaded by every test\'s link loads at all four corners; the sprung mass\'s acceleration balances them (inertia relief), so nothing holds the frame but its own inertia. A test\'s stresses are unit loads at the pickups, solved once per frame, summed over every recorded moment.',
    equations: [
      {
        name: 'Tube section',
        tex: T`A = \tfrac{\pi}{4}(D^2 - d^2) \qquad I = \tfrac{\pi}{64}(D^4 - d^4) \qquad J = 2I`,
        where: T`$D$ is the outside diameter and $d = D - 2t$ the inside, for wall $t$. A round tube's $I$ is the same about every axis, so how a member's local axes turn doesn't change any result; $J = 2I$ is exact for a circular tube.`,
        home: 'src/engine/frame.js#tube',
      },
      ...serverOnly({
        name: 'Beam element',
        tex: T`\mathbf{K}\,\mathbf{u} = \mathbf{P}`,
        where: T`OpenSees's linear elastic beam-column element (elasticBeamColumn, Euler–Bernoulli, six degrees of freedom at each end, axial $EA$, bending $EI$ about both axes, torsion $GJ$), rigidly joined at the nodes. One linear static step solves it. frame/solver.py maps each input to OpenSees's arguments and checks every result's equilibrium: overall and at every node, to within $10^{-6}$ of the loads.`,
        home: 'src/lib/frame.js#unitRequest',
      },
      {
        name: 'Pickup loads',
        tex: T`\mathbf{F}_{p}(t) = \text{the link loads at the frame mount } p \text{ of each corner}`,
        where: T`From the link load solver at each recorded moment of a test, at the left corners and at the right corners solved as their mirror image (each with its own tire load, travel and the lateral force turned round). Each point with a frame node takes its load there; a point the frame leaves out is free in space and its load isn't applied (the default frame's tie rod and toe link inner ends: the page lists them).`,
        home: 'src/lib/sims.js#frameLoadSampler',
      },
      {
        name: 'Inertia relief',
        tex: T`\sum_i m_i\,\mathbf{a}_i = \mathbf{F} \qquad \sum_i \mathbf{r}_i\times m_i\,\mathbf{a}_i = \mathbf{M} \qquad \mathbf{a}_i = \mathbf{a}_0 + \boldsymbol{\alpha}\times\mathbf{r}_i`,
        where: T`$\mathbf{F}$, $\mathbf{M}$ are the pickup loads' net force and moment. Each node $i$ gets the load $-m_i\mathbf{a}_i$, so the frame is in equilibrium; three nodes hold it against rigid motion (3-2-1) and their reactions are zero (the solver reports them, a check). Gravity accelerates every node alike and drops out.`,
        home: 'src/engine/frame.js#inertiaRelief',
      },
      {
        name: 'Node masses',
        tex: T`m_i = \tfrac12\textstyle\sum_{\text{tubes at } i} w + p_i \qquad p_i = u + \lambda_0 + \boldsymbol{\lambda}\cdot(\mathbf{r}_i - \mathbf{c}) \qquad \sum_i m_i = W_s \qquad \sum_i m_i(\mathbf{r}_i - \mathbf{c}) = 0`,
        where: T`Each tube's weight $w$ goes half to each end; the rest of the sprung weight $W_s$ (engine, driver, body) is shared equally ($u$ each) plus the smallest change, linear in position, that puts the center of the node masses at the sprung CG $\mathbf{c}$. Its height: $W_s z_c = W h - \sum W_u z_{wc}$, the unsprung weights at their wheel centers.`,
        home: 'src/engine/frame.js#nodeMasses',
      },
      {
        name: 'Tube stress',
        tex: T`\sigma = \frac{\lvert N\rvert}{A} + \frac{M c}{I} \qquad \tau = \frac{T c}{J} \qquad \sigma_{vm} = \sqrt{\sigma^2 + 3\tau^2} \qquad \text{margin} = \frac{\sigma_y}{\sigma_{vm}}`,
        where: T`At the worst point of the tube's outer wall ($c = D/2$): $N$ the axial force, $M$ the larger end's bending moment (the vector sum of both components; with loads only at nodes the largest is at an end), $T$ the torque. The drawing colors each tube along its length: at 9 points, the moment there is the straight line between the end moments, $\mathbf{M}(s) = (1-s)(-\mathbf{M}_i) + s\,\mathbf{M}_j$, as the solver's elements assume (a test splits every tube in four and checks the solver agrees). A test's peak is the largest $\sigma_{vm}$ over its moments, each the unit cases summed: $\mathbf{f}(t) = \sum_{p,k} F_{p,k}(t)\,\mathbf{f}_{p,k}$.`,
        home: 'src/engine/frame.js#stress',
      },
      {
        name: 'Torsional stiffness',
        tex: T`k = \frac{T}{\theta} \qquad \theta = \arctan\frac{\bar u_L - \bar u_R}{y_L - y_R}`,
        where: T`The rear arm pivots and shock tops held; the front ones pushed up on the left and down on the right, a torque $T$; $\bar u$ the mean vertical movement of each side's loaded nodes, $y_L - y_R$ the distance between them. In lb·ft per degree.`,
        home: 'src/engine/frame.js#torsionalStiffness',
      }),
      {
        name: 'Driver clearance (B.3.3)',
        tex: T`c = \min_{\text{segments},\,s}\big(d(\mathbf{x}(s),\, \partial H) - r(s)\big) + r_t`,
        where: T`The rules measure from a straight edge laid on any two points of the cage, so the cage is its convex hull $H$, of the rules' members only (not the front box, engine bay or suspension). $\mathbf{x}(s)$ runs along a body segment's axis and $r(s)$ is its radius there; $r_t$ is the smallest counted tube's outer radius, as the hull is of the tube centerlines. Lateral (B.3.3.1): the hull's sides (facets facing at least 30° sideways), helmet 6 in, shoulders, torso, hips, thighs, arms and hands 3 in. Vertical (B.3.3.2): the helmet 6 in under the surface the RHO, BLC and CLC members span. Side view (B.3.3.2): every segment, feet included, inside the cage's outline. Checked for the 95th percentile man and the 5th percentile woman in the seat as set.`,
        home: 'src/lib/frameRules.js#driverClearance',
      },
    ],
    assumes: [
      ...serverOnly(
        'Linear elastic, small deflections: no buckling, no yield (a margin under 1 says where the model stops being valid).',
        'Every joint is rigid and welded at the node; a pickup sits on a node, with no tab or bracket between.',
      ),
      'Tubes are straight and round, each one of two sizes; the steel\'s yield is the parent metal\'s.',
      'Driver clearances are to the cage\'s convex hull: a straight edge laid on the outside of the cage lies on its surface, and that surface also covers points no such edge reaches (across a face whose corners no tube joins), so a clearance can be understated, never overstated. The tube walls count by the smallest counted tube\'s radius, also never overstating.',
      ...serverOnly(
        'The sprung mass is spread over the nodes as above, not where the engine, driver and fuel actually sit; the frame\'s rotary inertia follows from those node masses, not from the response model\'s.',
        'Pickup loads come from the link loads, which are quasi-static at each moment of the simulated test.',
        'The frame margin is on the Frame page; it isn\'t yet counted in a car\'s status or on Compare.',
      ),
    ],
    omits: [
      'Stress concentration and the weaker heat-affected metal at welds; tube wall crushing at a pickup.',
      'Buckling of a tube in compression, and the frame\'s own buckling.',
      'Crash and rollover loads, and the rules\' required strength of roll cage members.',
      'Loads at suspension points that aren\'t frame nodes: in the default frame, the tie rod forces into the steering rack\'s mounts and the toe link forces.',
      'Fatigue: a peak is one stress, at the recorded samples only.',
      'The default frame is a simple cage, braced behind the rear roll hoop and ahead of it, built to the 2026 Baja SAE rules around the default car and the rules\' range of drivers in the default seat, not the team\'s: open the team\'s frame (Settings, Frame) before trusting a number.',
    ],
    sources: [
      ...serverOnly(
        'Solver: [OpenSees](https://opensees.berkeley.edu), through [OpenSeesPy](https://openseespydoc.readthedocs.io).',
        'Inertia relief: the standard free-body method for unsupported structures, as in MSC Nastran\'s INREL.',
      ),
      'Roll cage rules: [Baja SAE Rules 2026, Revision A](https://www.bajasae.net/cdsweb/gen/DownloadDocument.aspx?DocumentID=cd82c643-bb41-4c95-8cca-cbb19d8f2d95), Article B.3 (checked on the Frame page). Steel: AISI 4130, normalized (yield about 63 ksi).',
    ],
  },
  {
    id: 'driver',
    nav: 'Driver',
    title: 'Driver',
    summary: 'The seated driver drawn in the car and measured by the Frame page\'s clearance checks: a 3D body of tapered round segments and a helmet, sized from stature and weight and posed in the seat (hip joint, recline, feet on the pedals, hands on the wheel). The presets are US adults: the 95th percentile man, the median man and the 5th percentile woman. Its CG is an estimate for the drawing; the vehicle\'s weight and CG are their own inputs.',
    equations: [
      {
        name: 'Sizes',
        tex: T`(H, W) = \begin{cases} (73.8\text{ in},\ 287.2\text{ lb}) & \text{95th percentile man} \\ (69.1\text{ in},\ 192.6\text{ lb}) & \text{median man} \\ (59.0\text{ in},\ 109.7\text{ lb}) & \text{5th percentile woman} \end{cases}`,
        where: T`Stature $H$ and weight $W$ of US adults aged 20 and over (NHANES 2015–2018), each its own percentile; Custom takes any $H$ from 54 to 80 in and $W$ from 80 to 400 lb.`,
        home: 'src/lib/driver.js#driverSize',
      },
      {
        name: 'Segment lengths',
        tex: T`l_i = f_i\,H \qquad f_{\text{trunk}} = 0.288 \quad f_{\text{thigh}} = 0.245 \quad f_{\text{shank}} = 0.246 \quad f_{\text{upper arm}} = 0.186 \quad f_{\text{forearm}} = 0.146 \quad f_{\text{foot}} = 0.11`,
        where: T`Drillis and Contini's fractions of stature: the trunk from hip joint to shoulder joint, the foot from ankle to toe. The joints' spacing across the car is a fraction of $H$ too (hips $\pm 0.06H$, shoulders $\pm 0.11H$).`,
        home: 'src/lib/driver.js#seatedDriver',
      },
      {
        name: 'Girth',
        tex: T`g = H\sqrt{\min\!\big(2,\ \max(0.6,\ \mathrm{BMI}/24)\big)} \qquad \mathrm{BMI} = \frac{703\,W}{H^2} \qquad r_j = k_j\,g \qquad z_{\text{helmet}} = (0.288 + 0.182)H + 1.75\text{ in}`,
        where: T`Each segment's radius $r_j$ is a fraction $k_j$ of $g$ at each end (the spine $0.072g$, a thigh $0.05g$ at the hip, at most the seat's 3 in under the hip joint), so a heavier driver of the same stature is wider and deeper. The helmet's crown sits $z_{\text{helmet}}$ above the hip joint along the trunk: 1.75 in over the top of the head (the shoulder joint plus $0.182H$). Its width and height are the settings', the same for every driver.`,
        home: 'src/lib/driver.js#seatedDriver',
      },
      {
        name: 'Knees and elbows',
        tex: T`a = \frac{l_1^2 - l_2^2 + d^2}{2d} \qquad h = \sqrt{l_1^2 - a^2} \qquad \mathbf{k} = \mathbf{p} + a\,\hat{\mathbf{u}} + h\,\hat{\mathbf{b}} \qquad d_{\text{leg}} = \min\!\big(\lvert\mathbf{e}\rvert,\ 0.95\,(l_{\text{thigh}} + l_{\text{shank}})\big)`,
        where: T`Two links $l_1$, $l_2$ from the root $\mathbf{p}$ (hip, shoulder) toward the end a distance $d$ away along $\hat{\mathbf{u}}$, bent toward $\hat{\mathbf{b}}$ (up for the knees, down and out for the elbows). The heels go to the pedals, $\mathbf{e}$ = 30 in ahead of the hip and 2.5 in down whoever drives, or as far as 95% of a shorter leg reaches; the hands reach $0.78\,(l_{\text{upper arm}} + l_{\text{forearm}})$ forward and down to the wheel.`,
        home: 'src/lib/driver.js#joint',
      },
      {
        name: 'Driver CG',
        tex: T`\mathbf{r}_{cg} = \frac{\sum_i m_i\,\mathbf{r}_i}{\sum_i m_i}`,
        where: T`Dempster's mass shares at each segment's midpoint $\mathbf{r}_i$: head and neck 0.081, trunk 0.497, and on each side thigh 0.100, shank 0.0465, foot 0.0145, upper arm 0.028, forearm and hand 0.022.`,
        home: 'src/lib/driver.js#seatedDriver',
      },
    ],
    assumes: [
      'A body of tapered capsules (round segments with rounded ends), not a scanned manikin: close enough to measure clearances in inches, not to fit a seat.',
      'One posture: hip joint where the seat puts it, trunk reclined as set, feet on pedals fixed in the car, hands on the wheel ahead of the chest.',
      'Each preset\'s stature and weight are separate percentiles: a 95th percentile stature with a 95th percentile weight is a large driver, not a typical one.',
      'The helmet is one size for every driver (Settings: width and height; a placeholder 10.5 in wide and 11.5 in tall, crown to chin bar, until the team measures its largest helmet), round in plan, its crown 1.75 in over the top of the head ($z_{\\text{helmet}}$ above the hip joint along the trunk). The rules\' 6 in helmet clearance is measured from it.',
      'The CG is illustrative: segment shares at segment midpoints, not measured.',
    ],
    omits: [
      'The vehicle\'s weight and CG: they already include the driver and stay as entered (Settings, Vehicle).',
      'Reach to the controls (B.1.2) and comfort: the rules\' fit check is done with the drivers in the car.',
      'Seat padding, the harness and the driver\'s other gear besides the helmet.',
    ],
    sources: [
      'Sizes: [Anthropometric Reference Data for Children and Adults: United States, 2015–2018](https://stacks.cdc.gov/view/cdc/100478), CDC NCHS Vital and Health Statistics Series 3, No. 46 (2021), tables 4, 6, 10 and 12.',
      'Segment lengths and mass shares: D. A. Winter, Biomechanics and Motor Control of Human Movement, 4th ed. (Wiley, 2009), figure 4.1 (Drillis and Contini) and table 4.1 (Dempster).',
      'The size range: [Baja SAE Rules 2026, Revision A](https://www.bajasae.net/cdsweb/gen/DownloadDocument.aspx?DocumentID=cd82c643-bb41-4c95-8cca-cbb19d8f2d95), B.1.2 (the 95th percentile man to the 5th percentile woman) and B.3.3 (driver clearance).',
    ],
  },
  {
    id: 'checks',
    nav: 'Checks',
    title: 'Design checks',
    summary: 'A car\'s status is the worst of its checks. Width, sag and travel limit are judged at ride height with the wheels straight, the rest from the simulations and the gearbox.',
    table: {
      title: 'Thresholds',
      head: ['Check', 'Pass', 'Warning', 'Fail'],
      rows: [
        ['Width over the tires', `${WIDTH_MAX} in or less`, '', `Over ${WIDTH_MAX} in`],
        ['Sag', `${SAG_OK[0]} to ${SAG_OK[1]}% of stroke`, 'Outside that', 'Below 0 or above 100%'],
        ['Travel limit', 'The shock ends the travel both ways', 'The links run out first', ''],
        ['Bump steer', `Under ${STEER_OK}° of toe swing`, `${STEER_OK}° to ${STEER_FAIL}°`, `${STEER_FAIL}° or more`],
        ['Toe near ride height', `Steepest under ${TOE_SLOPE_OK}°/in within ${TOE_SPAN} in`, `${TOE_SLOPE_OK} to ${TOE_SLOPE_FAIL}°/in, or the rear toeing out into bump faster than ${REAR_TOE_OUT}°/in`, `${TOE_SLOPE_FAIL}°/in or more`],
        ['Camber in the corner (outside tire, to the ground)', `${ROLL_CAMBER_OK[0]}° to +${ROLL_CAMBER_OK[1]}°`, `Out to ${ROLL_CAMBER_WARN[0]}° or +${ROLL_CAMBER_WARN[1]}°`, 'Beyond that'],
        ['Drop, stroke used', `${DROP_WARN}% or less`, `Over ${DROP_WARN}%`, 'Past full stroke'],
        ['Bottom-out, every test', `${DROP_WARN}% of stroke or less`, `Over ${DROP_WARN}%`, 'Past full stroke'],
        ['Cornering', 'No wheel lifts', '', 'An inside wheel lifts'],
        ['Wheel lift, every test but the drop', 'Every tire carries load', 'A tire reaches 0 lb', ''],
        ['Gear bending margin', `${BENDING_MIN} or more`, '', `Under ${BENDING_MIN}`],
        ['Differential landing torque', 'At or below 2,400 N·m', 'Above the tested torque', ''],
        ['Landing shock margin', `${BENDING_MIN} or more`, `Under ${BENDING_MIN}`, ''],
        ...serverOnly(['Frame tube margin to yield', `${FRAME_WARN} or more`, `1 to ${FRAME_WARN}`, 'Under 1']),
        // the rules of thumb for a dirt car, from their one home (lib/checks GUIDES)
        ...Object.keys(GUIDES).map((id) => guideRow(id)),
      ],
    },
    assumes: [
      'Width is over the outside of the tires at ride height with the wheels straight.',
      'The landing shock only warns: the allowable stress entered is usually a fatigue value, and a rare shock is more fairly judged against yield.',
      'A check with no simulation result shows as a warning.',
      'Bottom-out and wheel lift over every test read the recorded samples of every test (static, bump, roll, drop, corner, brake, acceleration, hill climb), each axle\'s worse wheel; stroke used is the shock compression at that wheel travel, past full bump too, as in the drop. The drop is left out of wheel lift: its wheels start in the air.',
      'Wheel lift in any test only warns: a wheel may leave the ground over a bump or in a launch and land again. The test turn\'s inside wheel lifting fails Cornering.',
      'The rows marked rule of thumb judge a Baja car on dirt (long travel, knobby tires at low pressure, no power steering). They count in a car\'s status like the other checks, though none is a Baja SAE rule and a team may tune them. Only a failure stops the optimizers. Terms, at the top of this page, explains each one.',
      'Toe near ride height and camber in the corner are rules of thumb for a dirt car on knobby tires at low pressure, not rule requirements: tune them with the driver\'s feel and tire wear. Toe near ride height is the steepest slope between neighbouring sweep points, wheels straight. Camber in the corner is the outside tire\'s to the ground at the corner test\'s end speed, as the cornering model gives it (the body\'s roll and the camber at that wheel\'s travel in the turn), so it can differ a little from the Camber in roll chart, which is pure roll with no heave.',
    ],
    sources: [
      'Width rule: [Baja SAE tech sheet B1.1.2](https://www.bajasae.net/content/BSAE_TechSheet_1-12-2017_RevA.pdf).',
    ],
  },
  {
    id: 'optimizer',
    nav: 'Optimizer',
    title: 'Optimizer',
    summary: 'A Nelder-Mead search with restarts over the hardpoints you allow, then a grid search of the inner tie rod or toe link end for the least toe swing. It is a starting point for CAD, not a final answer: check part strength after every run.',
    equations: [
      {
        name: 'Cost',
        tex: T`J = \sum_{\text{targets}} w\,e^2 \;+\; \lambda\sum_{\text{hard}}\left(\frac{d}{\tau}\right)^{2} \;+\; \sum_{k}\Big(0.01\,u_k^{\,2} + 100\,\max(0,\ |u_k| - 1)^2\Big)`,
        where: T`$w$ is the priority (1, 4 or 16), $\tau$ the tolerance, $d$ a hard limit's overshoot and $u_k$ each variable's move as a share of its range. $\lambda$ starts at 1000 and is raised tenfold while the best layout still breaks a hard limit.`,
        home: 'src/engine/optcore.js#cost',
      },
      {
        name: 'Miss',
        tex: T`e = \frac{v - v^*}{\tau}\ \ \text{(goal)} \qquad e = \frac{\max(0,\ v^* - v)}{\tau}\ \ \text{(at least)} \qquad e = \frac{\max(0,\ v - v^*)}{\tau}\ \ \text{(at most)} \qquad e = \frac{v}{\tau}\ \ \text{(minimize)}`,
        where: T`$v$ is the design's value and $v^*$ the goal. At least and at most only score past their limit.`,
        home: 'src/engine/optcore.js#softCost',
      },
      {
        name: 'Shock force target',
        tex: T`F_{\text{shock}} = \frac{W_{sc}}{MR_0}`,
        where: 'The static shock force at ride height.',
        home: 'src/engine/optcore.js#metrics',
      },
    ],
    assumes: [
      'The search aims 10% of the tolerance inside each hard limit, so rounding the result to 0.01 in keeps it met.',
      'While bump steer is a target, each layout is judged with the tie rod already placed for about zero bump steer: on the line through the inboard pivots, pointing at the arms\' instant center.',
      'It may move arm pivots in Y and Z and tilt a pivot axis in side view and top view, ball joints in Y and Z, caster by swinging the upper joint about the lower one, the shock\'s eyes (the upper eye\'s height refit to hold sag), and track. The wheel center\'s height never moves, since the tire sets it.',
      'Shock clearance is between the shock\'s centerline and the upper arm\'s legs through travel, for a shock on the lower arm. It leaves out tube and shock body radius, so the 1.25 in default leaves room for both.',
      'Ball joint room inside the rim counts only joints within the tire\'s width of the wheel center, measured from the spin axis to the rim\'s radius.',
    ],
    omits: [
      'Part strength, weight and packaging against the frame.',
      'A guarantee of the global best: a different start can end elsewhere.',
    ],
  },
  ...serverOnly({
    id: 'caroptimizer',
    nav: 'Whole-car optimizer',
    title: 'Whole-car optimizer',
    summary: 'For agents: a search over hardpoints and number settings of the whole car against a team objective, judging every candidate with the same models, simulations and checks as the Compare drawer. It is bounded multistart Nelder-Mead, like the per-axle optimizer, and runs to a time budget (120 s by default, 5 to 900 s).',
    equations: [
      {
        name: 'Variables',
        tex: T`x_k = x_k^0 + u_k\,(x_k^0 - x_k^{\min})\ \ (u_k < 0) \qquad x_k = x_k^0 + u_k\,(x_k^{\max} - x_k^0)\ \ (u_k \ge 0) \qquad \delta_k = u_k\,r_k`,
        where: T`Every variable is scaled to $u_k \in [-1, 1]$, with $u = 0$ the car as given. A number setting $x_k$ runs from $x_k^0$ to each end of its range (the request's, cut to the setting's own limits); gear teeth and stages are rounded to whole numbers. A geometry variable (one of the per-axle optimizer's) moves its points by $\delta_k$, its range $r_k$ times $u_k$, together with that axle's others.`,
        home: 'src/lib/carOptimizer.js#pathValue',
      },
      {
        name: 'Whole-car cost',
        tex: T`J(u) = \sum_i w_i\,e_i^{\,2} \;+\; W\sum_j h_j^{\,2} \;+\; \sum_k\Big(0.01\,u_k^{\,2} + 100\,\max(0,\ |u_k| - 1)^2\Big)`,
        where: T`The first sum is the objective's score, as Compare's Score against gives it: each term's priority $w_i$ (1, 4 or 16) times its miss $e_i$ in tolerances, squared (the optimizer's miss). $h_j$ is how far past a hard term's limit the car is, in tolerances, with the limit aimed 10% of the tolerance inside; with checks held it is also $\max(0,\ c_j + 0.1)$ for each design check's distance $c_j$ past failing. $W$ starts at 1000 and is raised tenfold, up to $10^7$, while the best point still breaks a limit. The last sum favors the smallest change that does the job.`,
        home: 'src/lib/carOptimizer.js#carOptimizer',
      },
      {
        name: 'Check distances',
        tex: T`c_{\text{width}} = \frac{B - ${WIDTH_MAX}}{0.25} \qquad c_{\text{sag}} = \frac{\max(-s,\ s - 100)}{5} \qquad c_{\text{steer}} = \frac{\Delta_{\text{toe}} - ${STEER_FAIL}}{0.25} \qquad c_{\text{drop}} = \frac{s_d - 100}{5} \qquad c_{\text{gear}} = \frac{${BENDING_MIN} - m_b}{0.1} \qquad c_{\text{lift}} = 1 + \frac{\max(0,\ a_t - a_{\text{lift}})}{0.05}`,
        where: T`Positive means the check fails, in rough tolerances, from each check's own threshold. $B$ is the width over the tires (in), $s$ the sag and $s_d$ the drop's stroke used (% of stroke; at least 0.5 once the drop check fails), $\Delta_{\text{toe}}$ the toe swing (°), $m_b$ the smallest gear bending margin, and $a_t$, $a_{\text{lift}}$ the test turn's lateral g and the g at which the inside wheel lifts ($c_{\text{lift}} = -1$ with no lift). Width, sag, bump steer, drop and lift are per axle.`,
        home: 'src/lib/carOptimizer.js#checkExcess',
      },
    ],
    assumes: [
      'Each candidate goes through the same models as Compare (lib/compare profileMetrics), limited to what the objective needs: geometry, drop, cornering and gear checks always; every test\'s run when it names a link load; the full-throttle runs when it names an event time or the steepest grade.',
      'Geometry variables are those of the per-axle optimizer, applied per axle as the Optimize tab applies them. At every candidate the tie rod (front) or toe link (rear) is placed for about zero bump steer and the shock\'s upper eye refit to hold sag; the result has its points rounded to 0.01 in, the shock refit, and the tie rod or toe link inner end fitted by grid search for the least toe swing.',
      'Checks held (checks "pass", the default) makes every failing design check a broken limit. The travel limit and landing shock checks only warn, so they are never held.',
      'The search restarts from its best point while that helps, then starts new runs from random points or near the best one. It settles after 4 runs in a row find nothing better, or stops with its best so far when the time budget runs out.',
      'At the end, any variable whose move barely helps is put back (smallest move first) if that raises the cost by no more than 0.01%.',
      'A result is kept only if it is better than the car as given: fewer broken limits, or as many and a lower score. Otherwise the car comes back unchanged.',
    ],
    omits: [
      'A guarantee of the global best: it is a local search, and a different seed or start can end elsewhere.',
      'Exact check margins: the check distances are scaled by rough tolerances to steer the search, not to rank how badly two cars fail.',
      'The per-axle optimizer\'s own geometry targets (camber gain, roll center, packaging): they count only if the objective names their Geometry detail metrics.',
      'Part strength, weight and packaging against the frame, as in the per-axle optimizer.',
    ],
  }),
  {
    id: 'powertrain',
    nav: 'Engine and CVT',
    title: 'Engine and CVT',
    summary: 'Tire force against road speed from the engine\'s torque curve, an ideal CVT and the gearbox reduction. These equations are in SI.',
    equations: [
      {
        name: 'Speeds',
        tex: T`n_w = \frac{60\,v}{\pi\,D_r} \qquad i_g = \prod_{\text{stages}}\frac{z_{\text{gear}}}{z_{\text{pinion}}} \qquad n_e = \max\!\big(n_{\text{engage}},\ n_w\,i_g\,i_{cvt}\big)`,
        where: T`$n_w$ is wheel speed (rpm) at road speed $v$, $i_g$ the gearbox reduction and $n_e$ engine speed. Below engagement the clutch slips at the engagement RPM.`,
        home: 'src/engine/drivetrain.js#operatingPoint',
      },
      {
        name: 'CVT ratio',
        tex: T`i_{cvt} = \min\!\left(i_{\text{low}},\ \max\!\left(i_{\text{high}},\ \frac{n_{\text{shift}}}{n_w\,i_g}\right)\right)`,
        where: T`The lowest ratio holds until the engine reaches the target shift RPM $n_{\text{shift}}$, the CVT holds that RPM while it shifts, then the highest ratio holds.`,
        home: 'src/engine/drivetrain.js#operatingPoint',
      },
      {
        name: 'Tire force',
        tex: T`F = \min\!\left(\frac{T_e(n_e)\,i_g\,i_{cvt}\,\eta}{r},\ \mu\,W_d\right) \qquad \eta = \eta_{cvt}\,\eta_{\text{mesh}}^{\,\text{stages}}`,
        where: T`$T_e$ is engine torque, interpolated between the curve's points, and $\mu\,W_d$ the grip of the static load on the driven tires.`,
        home: 'src/engine/drivetrain.js#operatingPoint',
      },
      {
        name: 'Road load',
        tex: T`R = m\,g\,(C_{rr}\cos\alpha + \sin\alpha) + \tfrac{1}{2}\,\rho\,C_dA\,v^2`,
        where: T`Rolling resistance, the weight along a slope $\alpha$ and aerodynamic drag, with $\rho = 1.225\ \text{kg/m}^3$.`,
        home: 'src/engine/drivetrain.js#roadLoad',
      },
      {
        name: 'Top speed',
        tex: T`v_{\text{top}} = \max\{\,v : F(v) \ge R(v)\,\} \qquad v \le \frac{\pi\,D_r\,n_{\text{gov}}}{60\,i_g\,i_{\text{high}}}`,
        where: 'The fastest speed the tire force still covers the road load, up to the RPM limit in the highest ratio.',
        home: 'src/engine/drivetrain.js#performance',
      },
      {
        name: 'Power',
        tex: T`P = T\,\omega = \frac{2\pi\,n\,T}{60}`,
        where: 'Shown in hp (745.7 W).',
        home: 'src/engine/drivetrain.js#horsepower',
      },
    ],
    assumes: [
      'The CVT is ideal: it follows the shift law above exactly, with one fixed efficiency.',
      'The default torque curve is a starter curve, not digitized from a dyno plot. Enter your engine\'s.',
      'The CVT ratio range defaults to Gaged\'s nominal GX9 figures (3.90 to 0.90 with the 8 in driven pulley), and is editable. The efficiency and the two inertia values are editable estimates, not GX9 specifications.',
      'The CVT belt in the powertrain drawing is schematic: an open belt of constant length at the current ratio, not your sheave sizes.',
    ],
    omits: [
      'Belt slip and heat, back-shifting under load and clutch heat.',
      'Engine spool-up and throttle. Every run is at full throttle.',
    ],
    sources: [
      'Engine: the historical Briggs Model 19 (19L232-0054-G1) is documented in the [2017 SAE rules](https://www.bajasae.net/content/2017_BAJA_Rules_11_21_16.pdf). This is not a claim of current eligibility: confirm your event\'s engine rules.',
      'Torque curve: [University of Cincinnati\'s 2013 drivetrain report, Appendix H](https://drc.libraries.uc.edu/server/api/core/bitstreams/1dbcd3ec-f0ca-4974-8fed-f0fd2489c280/content) reproduces historical Briggs power and torque plots. It is a reference, not a validated curve for your engine.',
      'CVT: [Gaged Engineering lists the GX9](https://www.gagedengineering.com/gx9-specifications/) at 15 to 18 lb assembled, with pulley dimensions. Its [systems page](https://www.gagedengineering.com/gx9-systems/) gives the nominal starting and ending ratios: 3.90 to 1 and 0.90 to 1 with the 8 in driven pulley, the defaults here (3.50 to 1 and 0.85 to 1 with the 7.5 in). It gives no efficiency map.',
    ],
  },
  {
    id: 'acceleration',
    nav: 'Acceleration',
    title: 'Acceleration and hill climb',
    summary: 'Full throttle from rest, or up a constant grade from an entry speed. Speed is integrated together with the seven-degree-of-freedom suspension model (RK4 at 1 ms), so grip follows the tire loads as the car squats.',
    equations: [
      {
        name: 'Acceleration',
        tex: T`a = \frac{F_{\text{drive}} - R}{m + m_{\text{rot}}} \qquad m_{\text{rot}} = \frac{4\,I_w}{r^2} + \frac{I_e\,(i_g\,i_{cvt})^2\,\eta}{r^2}`,
        where: T`$I_w$ is one wheel and tire's inertia and $I_e$ the engine's with its primary clutch. The engine term counts only while engine speed rises with the car, in the lowest or the highest ratio.`,
        home: 'src/engine/drivetrain.js#launchState',
      },
      {
        name: 'Grip limit',
        tex: T`F_t = R + (m + m_{\text{free}})\,a \le \mu\,N_d \quad\Rightarrow\quad a = \frac{\mu\,N_d - R}{m + m_{\text{free}}}`,
        where: T`$F_t$ is the force at the driven tires, $N_d$ their load from the suspension model at that instant and $m_{\text{free}}$ the undriven wheels' inertia as mass. When grip is the limit the car accelerates at it.`,
        home: 'src/engine/drivetrain.js#launchState',
      },
      {
        name: 'Body',
        tex: T`a_x = \frac{a}{g} + \sin\alpha \qquad g \rightarrow g\cos\alpha`,
        where: T`The acceleration and the slope $\alpha$ pitch the body through the response model's $a_x$, and gravity normal to the road is scaled by the slope.`,
        home: 'src/engine/drivetrain.js#acceleration',
      },
      {
        name: 'Load transfer at equilibrium',
        tex: T`N_d = m\,g\left(d\cos\alpha + \kappa\,\frac{h_{cg}}{L}\sin\alpha\right) + \kappa\,m\,\frac{h_{cg}}{L}\,a \qquad a = \frac{\mu\,N_d\big|_{a=0} - R}{m + m_{\text{free}} - \mu\,\kappa\,m\,h_{cg}/L}`,
        where: T`Used for the steepest launch grade, in place of the suspension model. $d$ is the static share of weight on the driven tires and $\kappa$ is 1 for rear drive, −1 for front drive and 0 for all-wheel drive.`,
        home: 'src/engine/drivetrain.js#launchState',
      },
      {
        name: 'Steepest launch grade',
        tex: T`a(v = 0,\ \alpha^*) = 0 \qquad \text{grade} = 100\,\tan\alpha^*`,
        where: 'The slope where full throttle from rest gives exactly zero acceleration. A car carrying speed can get over a short steeper section.',
        home: 'src/engine/drivetrain.js#steepestGrade',
      },
    ],
    assumes: [
      'Hill climbs start settled on the grade for 4 s, held before release.',
      'Rotating parts count as extra mass. While the CVT holds engine speed the engine\'s energy doesn\'t change, so it costs nothing.',
      'Event times and the reduction sweep use the coupled suspension. Results are recorded every 0.01 s.',
      'A car that can\'t pull away is reported as stopped.',
    ],
    omits: [
      'Wheelspin itself and tire slip curves. The engine speed shown follows road speed.',
      'Anti-squat force paths, a drag-height moment and aerodynamic lift.',
      'Rolling back on a hill.',
    ],
  },
  {
    id: 'heldspeed',
    nav: 'Other tests',
    title: 'Powertrain in the other tests',
    summary: 'The powertrain plots of Static, Bump, Roll, Corner, Brake and Drop, on each test\'s own clock. The suspension response supplies the tire loads; the speed is the test\'s own, not integrated from the drivetrain\'s force.',
    equations: [
      {
        name: 'Held speed',
        tex: T`F = R(v) \qquad n_e,\ i_{cvt} \text{ from the shift law at } v \qquad F_{\text{grip}} = \sum_{\text{axles}} F_{\text{axle}}`,
        where: T`Bump and Roll hold the road speed and Corner its speed sweep. $F$ is the force the driven tires need against road load, and each tire has grip $F_i = \mu N_i(t)$ from its load in the suspension response. The axle combines the two sides as below. Where $F > F_{\text{grip}}$ the tires would spin.`,
        home: 'src/lib/driveSims.js#powertrainTraces',
      },
      {
        name: 'Grip left for drive in a corner',
        tex: T`F_i = N_i\,\sqrt{\max\!\left(0,\ \mu^2 - a_y^2\right)}`,
        where: T`The friction circle: each tire carries its load times the lateral acceleration $a_y$ (g) sideways, and what grip is left can drive.`,
        home: 'src/engine/drivetrain.js#cornerGrip',
      },
      {
        name: 'Driven axle grip',
        tex: T`F_{\text{axle}} = \begin{cases}F_L+F_R & \text{solid or locked}\\2\min(F_L,F_R)&\text{open}\end{cases}`,
        where: 'The two tires can use their own grip on a solid or locked axle. An open differential gives both sides equal torque, so the weaker tire limits both.',
        home: 'src/engine/drivetrain.js#axleGrip',
      },
      {
        name: 'Turn scrub',
        tex: T`S = 100\,t/R \quad \text{(solid or locked)} \qquad S = 0 \quad \text{(open)}`,
        where: 'The difference in the paths of the two wheels as a percentage of the center path, with track and radius in the same units. All-wheel drive shows the larger value. This geometry adds no drag or yaw moment.',
        home: 'src/engine/drivetrain.js#axleScrub',
      },
      {
        name: 'Braking',
        tex: T`v(t) = \max\!\left(0,\ v_0 - g\int_0^t a_b\,dt\right) \qquad F_b = a_b\,m\,g \le \mu \sum_{i=1}^{4} N_i`,
        where: T`$a_b$ is the test's braking (g), ramped as the suspension response applies it, from the initial speed $v_0$ until the car stops.`,
        home: 'src/lib/driveSims.js#powertrainTraces',
      },
      {
        name: 'Landing shock',
        tex: T`F(t) = \mu\,N_d(t)`,
        where: T`In a drop the driven tires slip under their landing load and drive the gearbox backwards. Its peak is the load of the gearbox landing check.`,
        home: 'src/lib/driveSims.js#powertrainTraces',
      },
    ],
    assumes: [
      'Static, full throttle, hill and brake use symmetric loads, so the lock does not change those tests.',
      'All-wheel drive adds the grip of each axle separately. With a locking differential the model assumes one on each axle and ties the axles together.',
      'At a held speed the throttle is just enough to hold it, and the engine and CVT sit where the full-throttle shift law puts them at that speed.',
      'Static is at rest with the clutch open. Brake has the throttle closed. A drop is vertical, with no forward speed.',
    ],
    omits: [
      'Part-throttle shifting, idle and engine braking.',
      'Cornering drag (tire slip angles) in the force to hold speed, and wheelspin or locked wheels themselves.',
      'Brake bias: the braking force is compared with all four tires\' grip together.',
    ],
  },
  {
    id: 'gears',
    nav: 'Gears',
    title: 'Gears',
    summary: 'Spur gear geometry, tooth loads and a Lewis bending screen at peak engine torque, plus the landing shock driven back through the gearbox. These equations are in SI, with gear sizes in mm.',
    equations: [
      {
        name: 'Geometry',
        tex: T`d = m\,z \qquad d_o = m\,(z + 2) \qquad C = \frac{m\,(z_p + z_g)}{2}`,
        where: T`Pitch diameter, outside diameter and center distance from the module $m$ and tooth counts $z$. Under 18 teeth is flagged for undercut.`,
        home: 'src/engine/drivetrain.js#gearbox',
      },
      {
        name: 'Design torque',
        tex: T`T_1 = T_{e,\max}\,i_{\text{low}}\,\eta_{cvt} \qquad T_{k+1} = T_k\,\frac{z_g}{z_p}\,\eta_{\text{mesh}}`,
        where: 'Peak engine torque through the CVT\'s lowest ratio, then through each stage.',
        home: 'src/engine/drivetrain.js#gearbox',
      },
      {
        name: 'Tooth loads',
        tex: T`F_t = \frac{2\,T}{d_p} \qquad F_r = F_t\tan 20^\circ`,
        where: T`Tangential and radial load at the pinion's pitch diameter $d_p$.`,
        home: 'src/engine/drivetrain.js#gearbox',
      },
      {
        name: 'Lewis bending',
        tex: T`\sigma = \frac{K_s\,F_t}{b\,m\,Y} \qquad Y = 0.484 - \frac{2.87}{z} \qquad \text{margin} = \frac{\sigma_{\text{allow}}}{\sigma}`,
        where: T`$K_s$ is the service factor, $b$ the face width and $Y$ the form factor. The stress is the weaker of pinion and gear.`,
        home: 'src/engine/drivetrain.js#lewis',
      },
      {
        name: 'Landing shock',
        tex: T`T_{\text{land}} = \mu\,N_{\text{peak}}\,r \qquad F_t = \frac{2\,T}{d_g} \qquad T_{k-1} = T_k\,\frac{z_p}{z_g}`,
        where: T`$N_{\text{peak}}$ is the drop's peak load on the driven tires. The torque passes up through every stage with no losses and is screened with the Lewis formula at $K_s = 1$, since the shock is the load.`,
        home: 'src/engine/drivetrain.js#backdriven',
      },
      {
        name: 'Differential mass',
        tex: T`\Delta m = 2.1\,\text{kg}`,
        where: 'Added mass of one locking unit over a solid shaft, with one unit on each axle in all-wheel drive. The CAD design has 16 and 10 tooth bevel gears inside a 48 tooth gear, and includes the case, lock and servo. Add the weight to the car yourself.',
        home: 'src/engine/drivetrain.js#axleMass',
      },
      {
        name: 'Differential landing torque',
        tex: T`M = 2400\,\text{N}\,\text{m}/T_{\text{land}}`,
        where: 'The last gear carries both wheels’ torque in every lock state. The CAD design was tested at 2,400 N·m in a linear static study. Its weakest part, a housing, reached a factor of 1.3 on yield. The study excluded the bolts, bearings, locking collar and the fitted case. The model warns above the tested torque.',
        home: 'src/lib/checks.js#checkDiff',
      },
      {
        name: 'Size gears',
        tex: T`i_{\text{nom}} = \frac{n_{\text{gov}}}{n_w(v_{\text{target}})\,i_{\text{high}}} \qquad b = \left\lceil\frac{\text{target margin}}{\text{margin at } b = 1\ \text{mm}}\right\rceil \qquad \text{volume} \propto \sum\,(d_{o,p}^{\,2} + d_{o,g}^{\,2})\,b`,
        where: 'The search tries reductions from 0.7 to 1.2 times the nominal, even pinions of 18 to 30 teeth and standard modules, gives each stage the narrowest face that meets the bending target (5 mm at least), and lists the smallest by volume.',
        home: 'src/engine/drivetrain.js#sizeGears',
      },
    ],
    assumes: [
      'A 20° pressure angle and full-depth spur teeth.',
      'Driven gears are drawn and weighed with a full-width rim, a thin web with seven swept windows and a hub on a 45 mm spline, and pinions as one piece with their shafts. The body was sized for the default gears in a separate stress study, where the windows left the driven gears\' teeth about as strong as their pinions\' (an estimate by two methods, not a measured result). It does not change the margins here.',
      'The landing shock is an upper bound: it needs a speed mismatch at the moment of peak load, ignores the torque that only spins the wheels up or down, and a slipping belt would limit what reaches the gears.',
      'Size gears is a bounded search for a first layout, not a global optimum.',
      'Case stress on the Drivetrain page is a separate, saved result: a case designed for the built-in gears (the Gearbox view\'s case is schematic, not this one), solved ahead of time with finite elements (CalculiX), its two halves as one piece. It shows where that case works hardest in each load case. Its factor leaves out sharp inside corners, where this kind of model has no true answer, so the strength there is not known. It is not solved in the app, does not follow a change to the gears, and takes no part in the margins here, which cover only the bending of the gear teeth.',
    ],
    omits: [
      'Contact (pitting) stress, dynamic and load-distribution factors: this is not the full AGMA or KHK/JGMA calculation.',
      'Rim, web and hub stress: a body for other gears, loads or steel needs its own check.',
      'Shafts, bearings and keys, and the case for any other gears. The saved case results are not a check of a case you mean to make: its joint, screws, bearing fits, finish and fatigue need their own.',
    ],
    sources: [
      'Gear strength: [KHK spur gear technical information](https://khkgears.net/pdf/spur-tech.pdf) gives manufacturer guidance for geometry and strength.',
    ],
  },
];

// A text's parts: plain strings, { label, href } links, { tex } inline math, { strong } (**a control's label**, in
// lib/howto) and { code } (`a command`), for rendering or for plain text.
export const textParts = (text) => text.split(/(\$[^$]+\$|\[[^\]]+\]\([^)\s]+\)|\*\*[^*]+\*\*|`[^`]+`)/).filter(Boolean).map((p) => {
  if (p.length > 2 && p.startsWith('$') && p.endsWith('$')) return { tex: p.slice(1, -1) };
  if (p.length > 4 && p.startsWith('**') && p.endsWith('**')) return { strong: p.slice(2, -2) };
  if (p.length > 2 && p.startsWith('`') && p.endsWith('`')) return { code: p.slice(1, -1) };
  const m = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(p);
  return m ? { label: m[1], href: m[2] } : p;
});

// Plain text for agents: a source as "label (url)", inline math left as $LaTeX$, a label plain, a command in backticks.
export const plainText = (text) => textParts(text).map((p) => (typeof p === 'string' ? p : p.tex ? `$${p.tex}$` : p.strong ? p.strong : p.code ? `\`${p.code}\`` : `${p.label} (${p.href})`)).join('');

// The reference as plain data, for describe_model: every section with its text flattened.
export const referenceText = () => REFERENCE.map((s) => ({
  id: s.id,
  title: s.title,
  summary: plainText(s.summary),
  ...(s.terms ? { conventions: s.terms.map(([term, text]) => ({ term, text })) } : {}),
  ...(s.table ? { table: s.table } : {}),
  equations: (s.equations || []).map((e) => ({ name: e.name, latex: e.tex, where: plainText(e.where), source: e.home.replace(/^src\//, '').replace('#', ' ') })),
  assumes: (s.assumes || []).map(plainText),
  notModeled: (s.omits || []).map(plainText),
  sources: (s.sources || []).map(plainText),
}));

// The Resources page as a document: its topics in the sidebar's groups, which is also the reading order (previous /
// next). How to and Terms (features/notes) come first, then every model of REFERENCE by id, grouped by the page it
// serves. A model added to REFERENCE needs a place here (test/reference.test.js).
const GROUPS = [
  ['start', 'Get started', ['howto', 'terms']],
  ['basics', 'Basics', ['conventions', 'vehicle']],
  ['suspension', 'Suspension', ['linkage', 'rollcenter', 'shock']],
  ['simulation', 'Simulation', ['response', 'drop', 'cornering', 'loads']],
  ['frame', 'Frame', ['frame', 'driver']],
  ['drivetrain', 'Drivetrain', ['powertrain', 'acceleration', 'heldspeed', 'gears']],
  ['checks', 'Checks and optimizers', ['checks', 'optimizer', ...serverOnly('caroptimizer')]],
];
const OWN_TOPICS = { howto: { nav: 'How to', title: 'How to' }, terms: { nav: 'Terms', title: 'Terms' } };
// TOPIC_GROUPS: [{ id, title, topics: [{ id, anchor (ref-<id>, its address), nav (short name), title, group }] }]
export const TOPIC_GROUPS = GROUPS.map(([id, title, ids]) => ({
  id, title,
  topics: ids.map((t) => { const s = OWN_TOPICS[t] || REFERENCE.find((r) => r.id === t); return { id: t, anchor: `ref-${t}`, nav: s.nav, title: s.title, group: id }; }),
}));
export const TOPICS = TOPIC_GROUPS.flatMap((g) => g.topics);
// The topic an address opens: #ref-<id> its own, anything else (#resources, #assumptions) the first.
export const topicOf = (hash) => TOPICS.find((t) => hash === `#${t.anchor}`) || TOPICS[0];

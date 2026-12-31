// The app's starting cars: one per layout, the rear suspension (double A-arm or a trailing arm with two lateral
// links) against the cage's fore-aft bracing (rear or front, B.3.2.13), and one long enough behind the seat to hold the
// engine inside its frame (lib/powertrain). Each fails no design check and meets every roll cage rule and the frame's
// yield margin with the default test inputs and drivetrain (test/templates.test.js); the trailing arm's rear warns on
// three rules of thumb for a dirt car (camber gain and at full bump, a falling motion ratio), traits of the layout.
// They share a front suspension, double A-arms with the shock on the lower arm. Each hoop lies in one plane with its
// cross members, diagonal and belt bar (B.3.2.6). The rear braced ones have a nose (B.3.2.9, B.3.2.10): the upper front
// bracing runs from C down to D over the lower rear pivots, which keeps the SIM and LFS under 40 in, and they carry on
// to G and E, the SIM straight, with the shock's top on it. The front braced cars' upper front bracing runs from C
// through a joint braced to the SIM, which the shock's top is on, to D at the front of the box. The roof is high enough
// for the rules' tall driver. Loaded from the Profiles menu's Start from (state/profiles loadTemplate), and by agents as
// the car "template:<id>" (server/study).
import { readProfile } from './profiles.js';
import trailingFront from './templates/trailing-front-braced.js';
import trailingRear from './templates/trailing-rear-braced.js';
import wishboneInside from './templates/wishbone-engine-inside.js';
import wishboneFront from './templates/wishbone-front-braced.js';
import wishboneRear from './templates/wishbone-rear-braced.js';

export const TEMPLATES = [
  { id: 'wishbone-rear-braced', name: 'Wishbone rear, rear braced', profile: wishboneRear,
    about: 'Double A-arms front and rear; the cage braced behind the rear roll hoop (the B–R–S triangle and the RLC), with a nose ahead of the front bracing. The rear arms\' front pivots on the hoop, their rear pivots on a rear vertical up to R; the hoop straight from S through the rear shock top to B.' },
  { id: 'trailing-rear-braced', name: 'Trailing arm, rear braced', profile: trailingRear,
    about: 'A trailing arm with two lateral links at the rear, its chassis joint on the lower frame side and the links on a rear vertical up to R; the cage braced behind the rear roll hoop, with a nose ahead of the front bracing.' },
  { id: 'wishbone-front-braced', name: 'Wishbone rear, front braced', profile: wishboneFront,
    about: 'The wishbone car braced ahead of the hoop instead (B.3.2.13.1): each side a tube from C down to P on the SIM and P down to Q on the lower frame side, no B–R tubes. The rear vertical is tied to S and to the shoulder belt bar.' },
  { id: 'trailing-front-braced', name: 'Trailing arm, front braced', profile: trailingFront,
    about: 'The trailing-arm car braced ahead of the hoop (C to P on the SIM, P to Q), no B–R tubes, the rear vertical tied to S and the shoulder belt bar. The lightest frame of the four, and the stiffest in twist.' },
  { id: 'wishbone-engine-inside', name: 'Wishbone rear, engine inside', profile: wishboneInside,
    about: 'The rear braced wishbone car, 6 in longer behind the seat: the engine sits over the gearbox against the firewall, both inside the frame, the muffler facing back. The rear arms are wider at the base, their front pivots still on the hoop, and the shock runs from the upper arm to the hoop.' },
].map((t) => ({ ...t, profile: readProfile(t.profile) }));

export const templateById = (id) => TEMPLATES.find((t) => t.id === id) || null;

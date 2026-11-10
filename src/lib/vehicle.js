// The vehicle: reading it from a save (and from the older places its values lived), and what the drivetrain takes
// from it. Units as in VEH_DEF (lb, in); the drivetrain gets SI mass.
import { AXES, DRIVE_AXLES, TIRE_LIMITS, VEH_DEF, VEH_LIMITS } from './constants.js';

const inRange = (x, [lo, hi]) => Number.isFinite(x) && x >= lo && x <= hi;
const first = (lim, ...xs) => xs.find((x) => inRange(x, lim));

// The vehicle from its saved object. Each field missing (or out of range) there comes from the older saves, then the
// default. legacy: { sim: 'baja-aarm-sim' (unsprung weights, tire rate, friction), setup: 'baja-vehicle-setup-v1'
// (drive axle, rolling factors, longitudinal friction, rolling resistance, CdA), drive: 'baja-drivetrain-v1' (rolling
// resistance, CdA before those were shared), geo: 'baja-aarm-kin-v1' (tire sizes on each axle design) }.
// Friction: only the drivetrain ever read it, using the longitudinal override when one was set, so that value wins.
export function readVehicle(saved, legacy = {}) {
  const obj = (x) => (x && typeof x === 'object' ? x : {});
  const s = obj(saved), sim = obj(legacy.sim), setup = obj(legacy.setup), drive = obj(legacy.drive), geo = obj(legacy.geo);
  const old = { wuF: sim.wuF, wuR: sim.wuR, kt: sim.kt, mu: setup.longitudinal ?? sim.mu, crr: setup.rolling ?? drive.rolling, cdA: setup.cdA ?? drive.cdA };
  const v = { ...VEH_DEF };
  for (const k of Object.keys(VEH_LIMITS)) v[k] = first(VEH_LIMITS[k], s[k], old[k]) ?? VEH_DEF[k];
  v.driveAxle = [s.driveAxle, setup.driveAxle].find((x) => DRIVE_AXLES.includes(x)) ?? VEH_DEF.driveAxle;
  v.tires = Object.fromEntries(AXES.map((ax) => {
    const st = obj(obj(s.tires)[ax]), gt = { ...obj(geo[ax]), rollFactor: setup[`${ax}Rolling`] };
    return [ax, Object.fromEntries(Object.keys(TIRE_LIMITS).map((k) => [k, first(TIRE_LIMITS[k], st[k], gt[k]) ?? VEH_DEF.tires[ax][k]]))];
  }));
  return v;
}

// Effective rolling diameter of one axle's tires (in): nominal diameter times the rolling diameter factor.
export const rollingDiameter = (veh, ax) => veh.tires[ax].tireDia * veh.tires[ax].rollFactor;

// What the drivetrain model takes from the vehicle: mass (kg), driven-tire rolling diameter (in), share of the weight
// on the driven tires, friction, road load, CG height over wheelbase with the way accelerating moves load onto the
// driven tires (1 rear drive, −1 front drive, 0 all-wheel drive), and whether AWD tire diameters differ.
export function vehicleDriveInputs(veh) {
  const front = rollingDiameter(veh, 'front'), rear = rollingDiameter(veh, 'rear');
  return {
    mass: veh.weight * 0.45359237,
    diameter: veh.driveAxle === 'front' ? front : rear,
    driven: veh.driveAxle === 'all' ? 1 : veh.driveAxle === 'front' ? veh.fpct / 100 : 1 - veh.fpct / 100,
    mu: veh.mu,
    rolling: veh.crr,
    cdA: veh.cdA,
    cgRatio: veh.cgh / veh.wb,
    transfer: veh.driveAxle === 'all' ? 0 : veh.driveAxle === 'front' ? -1 : 1,
    mismatchedAWD: veh.driveAxle === 'all' && Math.abs(front - rear) > 0.05,
  };
}
// The keys vehicleDriveInputs gives, which a drivetrain design never stores.
export const DRIVE_VEHICLE_KEYS = ['mass', 'diameter', 'driven', 'mu', 'rolling', 'cdA', 'cgRatio', 'transfer', 'mismatchedAWD'];

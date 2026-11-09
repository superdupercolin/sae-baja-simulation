import { create } from 'zustand';
import { loadJSON, saveJSON } from '../lib/format.js';
import { useStore } from './store.js';
import { vehicleDriveInputs } from '../lib/vehicle.js';
const key='baja-vehicle-setup-v1';
const legacy=loadJSON('baja-drivetrain-v1',{})||{};
const initial={driveAxle:'rear',frontRolling:1,rearRolling:1,longitudinal:null,rolling:Number.isFinite(legacy.rolling)?legacy.rolling:.04,cdA:Number.isFinite(legacy.cdA)?legacy.cdA:1};
const saved=loadJSON(key,null);
// Persist newly shared road settings before the drivetrain drops its old copies.
if(!saved || !Number.isFinite(saved.rolling) || !Number.isFinite(saved.cdA))saveJSON(key,{...initial,...saved});
// Keep existing suspension vehicle/tire settings authoritative. Preserve old drive
// settings in their original storage key until a drivetrain edit saves new settings.
export const useVehicleSetup=create((set,get)=>({
 ...initial,...saved,open:false,section:'vehicle',
 setSection:section=>set({section}),
 setOpen:open=>set({open}),
 update:(name,value)=>{set({[name]:value});const s=get();saveJSON(key,Object.fromEntries(Object.keys(initial).map(k=>[k,s[k]])));},
}));
export function useSharedDriveInputs(){
 const veh=useStore(s=>s.veh),geo=useStore(s=>s.geo),mu=useStore(s=>s.sim.mu);
 const driveAxle=useVehicleSetup(s=>s.driveAxle),frontRolling=useVehicleSetup(s=>s.frontRolling),rearRolling=useVehicleSetup(s=>s.rearRolling),longitudinal=useVehicleSetup(s=>s.longitudinal);
 const rolling=useVehicleSetup(s=>s.rolling),cdA=useVehicleSetup(s=>s.cdA);
 return {...vehicleDriveInputs(veh,geo,mu,{driveAxle,frontRolling,rearRolling,longitudinal}),rolling,cdA};
}

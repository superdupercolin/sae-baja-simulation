import { useEffect, useRef } from 'react';
import { IconButton } from '../../components/ui/Button.jsx';
import { InfoTip } from '../../components/ui/InfoTip.jsx';
import { Segmented } from '../../components/ui/Segmented.jsx';
import { KeyValues, Status } from '../../components/ui/display.jsx';
import { NumberField, SelectField, Switch } from '../../components/ui/fields.jsx';
import { useStore } from '../../state/store.js';
import { useVehicleSetup, useSharedDriveInputs } from '../../state/vehicleSetup.js';
import { SIM_LIMITS, VEH_LIMITS } from '../../lib/constants.js';
import { SettingGroup } from './SettingGroup.jsx';
import { SimInputs } from './SimInputs.jsx';
import { DesignPanel } from '../geometry/DesignPanel.jsx';
import { OptimizerActions, OptimizerPanel } from '../geometry/Optimizer.jsx';
import { DriveDesign } from '../drivetrain/DriveDesign.jsx';
import { GearSizing, GearSizingActions } from '../drivetrain/GearSizing.jsx';
import './vehicleSetup.css';
// The one Settings button on a page (in the motion dock on the suspension page, the navbar elsewhere): opens or closes
// the drawer.
export function SettingsButton({className}){
 const open=useVehicleSetup(s=>s.open);
 return <IconButton className={className} icon="settings" label={open?'Close settings':'Settings'} aria-expanded={open} aria-controls="vehicle-setup-drawer" onClick={()=>useVehicleSetup.getState().setOpen(!open)}/>;
}
export function VehicleSummary(){
 const veh=useStore(s=>s.veh),input=useSharedDriveInputs();
 return <div className="vehicle-summary"><p>{veh.weight.toFixed(0)} lb / {input.mass.toFixed(1)} kg with driver · {input.diameter.toFixed(1)} in rolling Ø · {(input.driven*100).toFixed(0)}% on driven tires · μ {input.mu.toFixed(2)}</p>{input.mismatchedAWD&&<p>AWD rolling diameters differ. Drivetrain uses the rear diameter; front/rear gearing compatibility needs a separate check.</p>}</div>;
}
// What each tab holds, for the title's info tip; the groups on the Vehicle tab carry their own.
const TAB_HELP = {
 design: 'One axle\'s design: hardpoints, shock, spring and damping, and wheel alignment. Front and rear are separate designs; every change can be undone, and versions saved from the Designs menu. The drawing and results stay on the page beside this panel.',
 optimize: 'Searches for hardpoints of one axle that hold your limits and come as close as they can to your targets, moving only the points you allow. Set those three things, then run. The result is drawn dashed in the 2D drawing and the travel curves until you apply it (one undo step) or discard it.',
 vehicle: 'The car shared by both pages: weight and CG, unsprung weight, tires, traction and road load.',
 sim: 'Test conditions for the suspension simulations. The car itself comes from the Vehicle and Design tabs.',
 'drive-design': 'Engine curve, CVT, gears and strength settings. Applied design changes save on this device; acceleration run duration lasts for this visit.',
 'drive-sizing': 'Find gears for performance and packaging targets. Preview a candidate on the page, then apply it to save or discard it to return to your design.',
};
const HELP = {
 vehicle: 'Weight includes the driver. Front weight determines the rear weight and static load on the driven tires. Unsprung weight (wheel, tire, upright, brake and about half the arms and shock) is per corner and used by the suspension sims.',
 tires: 'Nominal dimensions define suspension geometry. The rolling diameter factor adjusts the effective diameter used for drivetrain speed; it does not move suspension hardpoints. Tire rate is the vertical stiffness of one tire, used by the suspension sims.',
 traction: 'Suspension uses baseline friction for lateral grip. Drivetrain uses the same value unless longitudinal grip is overridden. Driven-tire load is derived from axle selection and weight distribution.',
 road: 'Rolling resistance and drag area determine road load in the drivetrain speed model. Air density is held at 1.225 kg/m³.',
};
// Page-specific design tools share the same Vehicle settings.
const SECTIONS = [{value:'design',label:'Design'},{value:'optimize',label:'Optimize'},{value:'vehicle',label:'Vehicle'},{value:'sim',label:'Sims'}];
const DRIVE_SECTIONS = [{value:'drive-design',label:'Design'},{value:'drive-sizing',label:'Size gears'},{value:'vehicle',label:'Vehicle'}];
const VEHICLE_FIELDS = [['weight','Weight with driver','lb',5],['fpct','Front weight','%',.5],['cgh','CG height','in',.5],['wb','Wheelbase','in',.5]];
const AXLES = [['front','Front','var(--front)'],['rear','Rear','var(--rear)']];
const TIRE_FIELDS = [['tireDia','Nominal diameter',10,40],['tireW','Tire width',3,16],['rimDia','Rim diameter',5,25]];

// One setting row: label left, number right. commit may return an error string.
function Num({ label, value, unit, limits: [min, max], step, commit }) {
  return <NumberField row label={label} value={value} unit={unit} min={min} max={max} step={step}
    onCommit={(v) => {
      if (!Number.isFinite(v) || v < min || v > max) return `Enter ${min}–${max}.`;
      const r = commit(v);
      return typeof r === 'string' ? r : '';
    }} />;
}
const Warn = ({ children }) => <p className="setting-group__warn"><Status state="warn" size="sm" />{children}</p>;

export function VehicleSetup({ page }){
 const setup=useVehicleSetup(),veh=useStore(s=>s.veh),geo=useStore(s=>s.geo),sim=useStore(s=>s.sim),mu=sim.mu;
 const shared=useSharedDriveInputs(),closeRef=useRef(null),bodyRef=useRef(null);
 const close=()=>useVehicleSetup.getState().setOpen(false);
 useEffect(()=>{
  if(!setup.open)return;
  const previous=document.activeElement;
  closeRef.current?.focus();
  const escape=e=>{if(e.key==='Escape'){e.preventDefault();close();}};
  window.addEventListener('keydown',escape);
  return()=>{window.removeEventListener('keydown',escape);if(previous?.isConnected)previous.focus();};
 },[setup.open]);
 const setSim = (k) => (v) => useStore.getState().setSim(k, v);
 const setTire = (ax, key) => (v) => { const r = useStore.getState().setTire(ax, key, v); return r.ok ? '' : r.error || 'Could not update tire geometry.'; };
 const suspension = page === 'suspension';
 const drivetrain = page === 'drivetrain';
 const sections = suspension ? SECTIONS : drivetrain ? DRIVE_SECTIONS : [];
 const tab = sections.some((o) => o.value === setup.section) ? setup.section : suspension ? 'design' : drivetrain ? 'drive-design' : 'vehicle';
 useEffect(() => { if (bodyRef.current) bodyRef.current.scrollTop = 0; }, [tab]);
 return <aside id="vehicle-setup-drawer" className={`vehicle-drawer glass${setup.open?' is-open':''}`} role="dialog" aria-label="Settings" hidden={!setup.open}>
  <header className="vehicle-drawer__head">
   <div className="vehicle-drawer__title"><h2>Settings</h2><InfoTip label="Settings">Vehicle settings are shared by both pages. {TAB_HELP[tab]}</InfoTip></div>
   <IconButton ref={closeRef} icon="close" label="Close settings" onClick={close} />
  </header>
  {sections.length > 0 && <div className="vehicle-drawer__sections"><Segmented label="Setup section" value={tab} onChange={setup.setSection} options={sections} /></div>}
  <div className="vehicle-drawer__body" ref={bodyRef}>
   {drivetrain && <><div hidden={tab !== 'drive-design'}><DriveDesign /></div><div hidden={tab !== 'drive-sizing'}><GearSizing /></div></>}
   {tab === 'design' && <DesignPanel />}
   {tab === 'optimize' && <OptimizerPanel />}
   {tab === 'vehicle' && <>
    <SettingGroup title="Whole car" hint={HELP.vehicle}>
     {VEHICLE_FIELDS.map(([k, label, unit, step]) => <Num key={k} label={label} value={veh[k]} unit={unit} limits={VEH_LIMITS[k]} step={step} commit={(v) => useStore.getState().setVeh(k, v)} />)}
     <KeyValues items={[['Total mass', `${shared.mass.toFixed(1)} kg`], ['Rear weight', `${(100 - veh.fpct).toFixed(1)}%`]]} />
    </SettingGroup>
    <SettingGroup title="Unsprung weight, per corner">
     <Num label="Front" value={sim.wuF} unit="lb" limits={SIM_LIMITS.wuF} step={1} commit={setSim('wuF')} />
     <Num label="Rear" value={sim.wuR} unit="lb" limits={SIM_LIMITS.wuR} step={1} commit={setSim('wuR')} />
    </SettingGroup>
    {AXLES.map(([ax, title, color]) => <SettingGroup key={ax} title={`${title} tires`} swatch={color} hint={HELP.tires}>
     {TIRE_FIELDS.map(([key, label, min, max]) => <Num key={key} label={label} value={geo[ax][key]} unit="in" limits={[min, max]} step={.1} commit={setTire(ax, key)} />)}
     <Num label="Rolling diameter factor" value={setup[`${ax}Rolling`]} unit="×" limits={[.7, 1.05]} step={.01} commit={(v) => setup.update(`${ax}Rolling`, v)} />
     <KeyValues items={[['Effective rolling diameter', `${(geo[ax].tireDia * setup[`${ax}Rolling`]).toFixed(2)} in`]]} />
    </SettingGroup>)}
    <SettingGroup title="Tire rate, both axles">
     <Num label="Vertical rate" value={sim.kt} unit="lb/in" limits={SIM_LIMITS.kt} step={10} commit={setSim('kt')} />
    </SettingGroup>
    <SettingGroup title="Drive" hint={HELP.traction}>
     <SelectField row label="Driven axles" value={setup.driveAxle} options={[['rear','Rear-wheel drive'],['front','Front-wheel drive'],['all','All-wheel drive']]} onChange={(v) => setup.update('driveAxle', v)} />
     <KeyValues items={[['Load on driven tires', `${(shared.driven * 100).toFixed(1)}% · ${(veh.weight * shared.driven).toFixed(0)} lb`]]} />
     {shared.mismatchedAWD && <Warn>AWD tire rolling diameters differ. The current drivetrain model uses the rear tire diameter.</Warn>}
    </SettingGroup>
    <SettingGroup title="Grip">
     <Num label="Tire / surface friction" value={mu} unit="μ" limits={[.1, 1.5]} step={.05} commit={setSim('mu')} />
     <Switch checked={setup.longitudinal !== null} onChange={(on) => setup.update('longitudinal', on ? mu : null)}>Use different longitudinal grip</Switch>
     {setup.longitudinal !== null && <Num label="Longitudinal friction" value={setup.longitudinal} unit="μ" limits={[.1, 1.5]} step={.05} commit={(v) => setup.update('longitudinal', v)} />}
    </SettingGroup>
    <SettingGroup title="Road load" hint={HELP.road}>
     <Num label="Rolling resistance" value={setup.rolling} limits={[0, .3]} step={.01} commit={(v) => setup.update('rolling', v)} />
     <Num label="Drag area CdA" value={setup.cdA} unit="m²" limits={[.1, 3]} step={.1} commit={(v) => setup.update('cdA', v)} />
    </SettingGroup>
   </>}
   {tab === 'sim' && <SimInputs />}
  </div>
  {tab === 'optimize' && <OptimizerActions />}
  {tab === 'drive-sizing' && <GearSizingActions />}
 </aside>;
}

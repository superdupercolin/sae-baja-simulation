import { useEffect, useRef } from 'react';
import { useDrawer } from '../../hooks/useDrawer.js';
import { useDriveSims } from '../../state/driveSims.js';
import { Button, IconButton } from '../../components/ui/Button.jsx';
import { InfoTip } from '../../components/ui/InfoTip.jsx';
import { Segmented } from '../../components/ui/Segmented.jsx';
import { KeyValues, Status } from '../../components/ui/display.jsx';
import { NumberField, SelectField } from '../../components/ui/fields.jsx';
import { useStore } from '../../state/store.js';
import { useSettingsDrawer } from '../../state/settingsDrawer.js';
import { useDriveInputs } from '../../hooks/useDriveInputs.js';
import { TIRE_LIMITS, VEH_LIMITS } from '../../lib/constants.js';
import { rollingDiameter } from '../../lib/vehicle.js';
import { SettingGroup } from './SettingGroup.jsx';
import { SimInputs } from './SimInputs.jsx';
import { DesignPanel } from '../geometry/DesignPanel.jsx';
import { OptimizerActions } from '../geometry/optimizer/OptimizerActions.jsx';
import { OptimizerPanel } from '../geometry/optimizer/OptimizerPanel.jsx';
import { DriveDesign } from '../drivetrain/DriveDesign.jsx';
import { GearSizing, GearSizingActions } from '../drivetrain/GearSizing.jsx';
import { DriveSimInputs } from '../drivetrain/DriveSimInputs.jsx';
import { DriverSettings } from '../car/DriverSettings.jsx';
import { FrameSettings } from '../frame/FrameSettings.jsx';
// The one Settings button on a page (in the bottom dock on the suspension and drivetrain pages, the navbar on
// Assumptions): opens or closes
// the drawer.
export function SettingsButton({className}){
 const open=useSettingsDrawer(s=>s.open);
 return <IconButton className={className} icon="settings" label={open?'Close settings':'Settings'} aria-expanded={open} aria-controls="vehicle-setup-drawer" onClick={()=>useSettingsDrawer.getState().setOpen(!open)}/>;
}
// What each tab holds, for the title's info tip; the groups on the Vehicle tab carry their own.
const TAB_HELP = {
 design: 'One axle\'s design: hardpoints, shock, spring and damping, and wheel alignment. Front and rear are separate designs; every change can be undone, and versions saved from the Designs menu. The drawing and results stay on the page beside this panel.',
 optimize: 'Searches for hardpoints of one axle that hold your limits and come as close as they can to your targets, moving only the points you allow. Set those three things, then run. The result is drawn dashed in the 2D drawing and the travel curves until you apply it (one undo step) or discard it.',
 vehicle: 'The car shared by every page: weight and CG, unsprung weight, tires, drive, grip and road load. Tire sizes belong to the car, not to an axle design: saved and loaded designs use these tires.',
 sim: 'One set of test conditions for the vehicle simulations. Designs are edited on Suspension and Drivetrain.',
 'drive-design': 'Engine curve, CVT, gears and strength settings. Applied design changes save on this device.',
 'drive-sim': 'Test conditions for the drivetrain simulations and the landing check. The car itself comes from the Vehicle and Design tabs.',
 frame: 'The chassis frame: its two tube sizes and their steel, the nodes and which size each tube is. Pickup nodes are the suspension\'s hardpoints and move with them. The analysis on the page reruns after every change.',
 'drive-sizing': 'Find gears for performance and packaging targets. Preview a candidate on the page, then apply it to save or discard it to return to your design.',
};
const HELP = {
 vehicle: 'Weight includes the driver. Front weight determines the rear weight and static load on the driven tires. Unsprung weight (wheel, tire, upright, brake and about half the arms and shock) is per corner and used by the suspension sims.',
 tires: 'Nominal sizes set the suspension geometry: a new diameter moves the whole axle design with the tire, so the contact patch stays on the ground and the wheel travel is unchanged. This is a vehicle setting, so the design\'s undo doesn\'t step it back. The rolling diameter factor sets the effective diameter used for drivetrain speed; it does not move hardpoints.',
 drive: 'Driven-tire load comes from the driven axles and the weight distribution.',
 grip: 'Sets the drivetrain\'s traction limit (launch force and acceleration). The suspension sims don\'t model tire grip: cornering is set by speed and turn radius.',
 road: 'Rolling resistance and drag area determine road load in the drivetrain speed model. Air density is held at 1.225 kg/m³.',
};
// Page-specific design tools share the same Vehicle settings.
const SECTIONS = [{value:'design',label:'Design'},{value:'optimize',label:'Optimize'},{value:'vehicle',label:'Vehicle'}];
// Simulation: the vehicle and the test inputs every run (and every compared car) uses.
const TEST_SECTIONS = [{value:'vehicle',label:'Vehicle'},{value:'sim',label:'Tests'}];
const FRAME_SECTIONS = [{value:'frame',label:'Frame'},{value:'vehicle',label:'Vehicle'}];
const DRIVE_SECTIONS = [{value:'drive-design',label:'Design'},{value:'drive-sizing',label:'Size gears'},{value:'vehicle',label:'Vehicle'}];
const VEHICLE_FIELDS = [['weight','Weight with driver','lb',5],['fpct','Front weight','%',.5],['cgh','CG height','in',.5],['wb','Wheelbase','in',.5]];
const AXLES = [['front','Front','var(--front)'],['rear','Rear','var(--rear)']];
const TIRE_FIELDS = [['tireDia','Nominal diameter','in',.1],['tireW','Tire width','in',.1],['rimDia','Rim diameter','in',.1],['rollFactor','Rolling diameter factor','×',.01]];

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
 const setup=useSettingsDrawer(),veh=useStore(s=>s.veh);
 const drive=useDriveInputs(),bodyRef=useRef(null);
 const close=()=>useSettingsDrawer.getState().setOpen(false);
 const {shown,closing,closeRef}=useDrawer(setup.open,close);
 const setVeh = (k) => (v) => useStore.getState().setVeh(k, v);
 const setTire = (ax, key) => (v) => { const r = useStore.getState().setTire(ax, key, v); return r.ok ? '' : r.error || 'Could not update tire geometry.'; };
 const vehNum = (k, label, unit, step) => <Num key={k} label={label} value={veh[k]} unit={unit} limits={VEH_LIMITS[k]} step={step} commit={setVeh(k)} />;
 const suspension = page === 'suspension';
 const drivetrain = page === 'drivetrain';
 const framePage = page === 'frame';
 const sections = suspension ? SECTIONS : drivetrain ? DRIVE_SECTIONS : page === 'simulation' ? TEST_SECTIONS : framePage ? FRAME_SECTIONS : [];
 const tab = sections.some((o) => o.value === setup.section) ? setup.section : suspension ? 'design' : drivetrain ? 'drive-design' : page === 'simulation' ? 'sim' : framePage ? 'frame' : 'vehicle';
 useEffect(() => {
  const body = bodyRef.current;
  if (!body || !shown || !setup.open) return;
  const target = setup.target && document.getElementById(setup.target);
  body.scrollTop = target && body.contains(target) ? body.scrollTop + target.getBoundingClientRect().top - body.getBoundingClientRect().top - 14 : 0;
 }, [tab, setup.target, setup.open, shown]);
 return <aside id="vehicle-setup-drawer" className={`vehicle-drawer glass${setup.open?' is-open':''}${closing?' is-closing':''}`} role="dialog" aria-label="Settings" hidden={!shown} inert={closing||undefined}>
  <header className="vehicle-drawer__head">
   <div className="vehicle-drawer__title"><h2>Settings</h2><InfoTip label="Settings">Vehicle settings are shared by every page. {TAB_HELP[tab]}</InfoTip></div>
   <IconButton ref={closeRef} icon="close" label="Close settings" onClick={close} />
  </header>
  {sections.length > 0 && <div className="vehicle-drawer__sections"><Segmented label="Setup section" value={tab} onChange={setup.setSection} options={sections} /></div>}
  <div className="vehicle-drawer__body" ref={bodyRef}>
   {drivetrain && <><div hidden={tab !== 'drive-design'}><DriveDesign /></div><div hidden={tab !== 'drive-sizing'}><GearSizing /></div></>}
   {tab === 'design' && <DesignPanel />}
   {tab === 'optimize' && <OptimizerPanel />}
   {tab === 'frame' && <FrameSettings />}
   {tab === 'vehicle' && <>
    <SettingGroup title="Whole car" hint={HELP.vehicle}>
     {VEHICLE_FIELDS.map(([k, label, unit, step]) => vehNum(k, label, unit, step))}
     <KeyValues items={[['Total mass', `${drive.mass.toFixed(1)} kg`], ['Rear weight', `${(100 - veh.fpct).toFixed(1)}%`]]} />
    </SettingGroup>
    <SettingGroup title="Unsprung weight, per corner">
     {vehNum('wuF', 'Front', 'lb', 1)}
     {vehNum('wuR', 'Rear', 'lb', 1)}
    </SettingGroup>
    <DriverSettings />
    {AXLES.map(([ax, title, color]) => <SettingGroup key={ax} title={`${title} tires`} swatch={color} hint={HELP.tires}>
     {TIRE_FIELDS.map(([key, label, unit, step]) => <Num key={key} label={label} value={veh.tires[ax][key]} unit={unit} limits={TIRE_LIMITS[key]} step={step} commit={setTire(ax, key)} />)}
     <KeyValues items={[['Effective rolling diameter', `${rollingDiameter(veh, ax).toFixed(2)} in`]]} />
    </SettingGroup>)}
    <SettingGroup title="Tire rate, both axles">
     {vehNum('kt', 'Vertical rate', 'lb/in', 10)}
    </SettingGroup>
    <SettingGroup title="Drive" hint={HELP.drive}>
     <SelectField row label="Driven axles" value={veh.driveAxle} options={[['rear','Rear-wheel drive'],['front','Front-wheel drive'],['all','All-wheel drive']]} onChange={setVeh('driveAxle')} />
     <KeyValues items={[['Load on driven tires', `${(drive.driven * 100).toFixed(1)}% · ${(veh.weight * drive.driven).toFixed(0)} lb`]]} />
     {drive.mismatchedAWD && <Warn>AWD tire rolling diameters differ. The current drivetrain model uses the rear tire diameter.</Warn>}
    </SettingGroup>
    <SettingGroup title="Grip" hint={HELP.grip}>
     {vehNum('mu', 'Tire / surface friction', 'μ', .05)}
    </SettingGroup>
    <SettingGroup title="Road load" hint={HELP.road}>
     {vehNum('crr', 'Rolling resistance', '', .01)}
     {vehNum('cdA', 'Drag area CdA', 'm²', .1)}
    </SettingGroup>
   </>}
   {tab === 'sim' && <><SimInputs reset={false} /><DriveSimInputs reset={false} />
    <div className="vehicle-drawer__foot"><Button size="sm" onClick={() => { useStore.getState().resetSim(); useDriveSims.getState().resetInputs(); }}>Reset test inputs</Button></div></>}
  </div>
  {tab === 'optimize' && <OptimizerActions />}
  {tab === 'drive-sizing' && <GearSizingActions />}
 </aside>;
}

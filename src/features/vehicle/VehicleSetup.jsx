import { useEffect, useRef } from 'react';
import { InfoTip } from '../../components/ui/InfoTip.jsx';
import { Segmented } from '../../components/ui/Segmented.jsx';
import { NumberField, SelectField } from '../../components/ui/fields.jsx';
import { useStore } from '../../state/store.js';
import { useVehicleSetup, useSharedDriveInputs } from '../../state/vehicleSetup.js';
import { VEH_LIMITS } from '../../lib/constants.js';
import './vehicleSetup.css';
export function VehicleSetupButton({children='Vehicle setup',section}){
 const open=useVehicleSetup(s=>s.open);
 return <button type="button" className="btn" aria-expanded={open} aria-controls="vehicle-setup-drawer" onClick={()=>{if(section)useVehicleSetup.getState().setSection(section);useVehicleSetup.getState().setOpen(true);}}>{children}</button>;
}
export function VehicleSummary(){
 const veh=useStore(s=>s.veh),input=useSharedDriveInputs();
 return <div className="vehicle-summary"><p>{veh.weight.toFixed(0)} lb / {input.mass.toFixed(1)} kg with driver · {input.diameter.toFixed(1)} in rolling Ø · {(input.driven*100).toFixed(0)}% on driven tires · μ {input.mu.toFixed(2)}</p><VehicleSetupButton>Edit vehicle setup</VehicleSetupButton>{input.mismatchedAWD&&<p>AWD rolling diameters differ. Drivetrain uses the rear diameter; front/rear gearing compatibility needs a separate check.</p>}</div>;
}
const HELP = {
 vehicle: 'Weight includes the driver. Front weight determines the rear weight and static load on the driven tires.',
 tires: 'Nominal dimensions define suspension geometry. The rolling diameter factor adjusts the effective diameter used for drivetrain speed; it does not move suspension hardpoints.',
 traction: 'Suspension uses baseline friction for lateral grip. Drivetrain uses the same value unless longitudinal grip is overridden. Driven-tire load is derived from axle selection and weight distribution.',
 road: 'Rolling resistance and drag area determine road load in the drivetrain speed model. Air density is held at 1.225 kg/m³.',
};
export function VehicleSetup(){
 const setup=useVehicleSetup(),veh=useStore(s=>s.veh),geo=useStore(s=>s.geo),mu=useStore(s=>s.sim.mu);
 const shared=useSharedDriveInputs(),closeRef=useRef(null);
 const close=()=>useVehicleSetup.getState().setOpen(false);
 useEffect(()=>{
  if(!setup.open)return;
  const previous=document.activeElement;
  closeRef.current?.focus();
  const escape=e=>{if(e.key==='Escape'){e.preventDefault();close();}};
  window.addEventListener('keydown',escape);
  return()=>{window.removeEventListener('keydown',escape);if(previous?.isConnected)previous.focus();};
 },[setup.open]);
 const number=(label,value,unit,min,max,step,commit)=><NumberField label={label} value={value} unit={unit} min={min} max={max} step={step} onCommit={v=>{if(!Number.isFinite(v)||v<min||v>max)return `Enter ${min}–${max}.`;return commit(v);}}/>;
 const tire=(ax,key,label,min,max)=>number(label,geo[ax][key],'in',min,max,.1,v=>{const r=useStore.getState().editGeo(ax,g=>{g[key]=v;});return r.ok?'':r.error||'Could not update tire geometry.';});
 return <aside id="vehicle-setup-drawer" className={`vehicle-drawer${setup.open?' is-open':''}`} role="dialog" aria-label="Vehicle setup" hidden={!setup.open}>
  <header className="vehicle-drawer__head"><div className="vehicle-drawer__title"><h2>Vehicle setup</h2><InfoTip label="Vehicle setup">Changes apply to both pages immediately and save on this device. {HELP[setup.section]}</InfoTip></div><button ref={closeRef} className="btn" aria-label="Close vehicle setup" onClick={close}>Close</button></header>
  <div className="vehicle-drawer__sections"><Segmented label="Setup section" value={setup.section} onChange={setup.setSection} options={[{value:'vehicle',label:'Vehicle'},{value:'tires',label:'Tires'},{value:'traction',label:'Traction'},{value:'road',label:'Road'}]}/></div>
  <div className="vehicle-drawer__body">
  <section hidden={setup.section!=='vehicle'}><div className="vehicle-fields">{[['weight','Weight with driver','lb',5],['wb','Wheelbase','in',.5],['cgh','CG height','in',.5],['fpct','Front weight','%',.5]].map(([k,label,unit,step])=><div key={k}>{number(label,veh[k],unit,...VEH_LIMITS[k],step,v=>useStore.getState().setVeh(k,v))}</div>)}</div><p>{shared.mass.toFixed(1)} kg total · {(100-veh.fpct).toFixed(1)}% rear weight</p></section>
  {['front','rear'].map(ax=><section key={ax} hidden={setup.section!=='tires'}><h3>{ax==='front'?'Front':'Rear'}</h3><div className="vehicle-fields">{tire(ax,'tireDia','Nominal diameter',10,40)}{tire(ax,'tireW','Tire width',3,16)}{tire(ax,'rimDia','Rim diameter',5,25)}{number('Rolling diameter factor',setup[`${ax}Rolling`],'×',.7,1.05,.01,v=>setup.update(`${ax}Rolling`,v))}</div><p>Effective rolling Ø: {(geo[ax].tireDia*setup[`${ax}Rolling`]).toFixed(2)} in</p></section>)}
  <section hidden={setup.section!=='traction'}><SelectField label="Driven axles" value={setup.driveAxle} options={[["rear","Rear-wheel drive"],["front","Front-wheel drive"],["all","All-wheel drive"]]} onChange={v=>setup.update('driveAxle',v)}/><div className="vehicle-fields">{number('Tire / surface friction',mu,'μ',.1,1.5,.05,v=>useStore.getState().setSim('mu',v))}</div><label className="vehicle-check"><input type="checkbox" checked={setup.longitudinal!==null} onChange={e=>setup.update('longitudinal',e.target.checked?mu:null)}/>Use different longitudinal grip</label>{setup.longitudinal!==null&&number('Longitudinal friction',setup.longitudinal,'μ',.1,1.5,.05,v=>setup.update('longitudinal',v))}<p>Driven load: {(shared.driven*100).toFixed(1)}% · {(veh.weight*shared.driven).toFixed(0)} lb</p>{shared.mismatchedAWD&&<p>AWD tire rolling diameters differ. The current drivetrain model uses the rear tire diameter.</p>}</section>
  <section hidden={setup.section!=='road'}><div className="vehicle-fields">{number('Rolling resistance',setup.rolling,'',0,.3,.01,v=>setup.update('rolling',v))}{number('Drag area CdA',setup.cdA,'m²',.1,3,.1,v=>setup.update('cdA',v))}</div></section>
  </div>
 </aside>;
}

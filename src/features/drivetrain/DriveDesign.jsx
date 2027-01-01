import { useRef } from 'react';
import { NumberField, SelectField } from '../../components/ui/fields.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Disclosure, Message } from '../../components/ui/display.jsx';
import { SettingGroup } from '../vehicle/SettingGroup.jsx';
import { useDrive } from './DriveWorkspace.jsx';

export function DriveDesign() {
  const { base: c, update, text, setText, error, applyCurve, notice } = useDrive();
  const curveInput = useRef(null);
  const field = (key, label, unit, min, max, step = 1) => <NumberField row key={key} label={label} unit={unit}
    value={c[key] ?? (key.startsWith('module') ? c.module : key.startsWith('face') ? c.face : undefined)} min={min} max={max} step={step}
    onCommit={value => {
      if (!Number.isFinite(value) || value < min || value > max || (step === 1 && !Number.isInteger(value))) return `Enter ${min}–${max}${step === 1 ? ' as a whole number' : ''}.`;
      if ((key === 'low' && value < c.high) || (key === 'high' && value > c.low)) return 'Low ratio must be at least high ratio.';
      update(key, value);
    }} />;
  return <div className="drive-settings">
    <SettingGroup title="Engine" hint="Enter dyno or digitized torque data. Power is derived from torque and RPM. The initial curve is illustrative; a gross horsepower rating is not a flat power curve.">
      {field('governor', 'Operating RPM limit', 'rpm', 1800, 4500)}
      <Disclosure summary="Engine curve data">
        <label htmlFor="engine-data">RPM, torque (N·m), one pair per line</label>
        <textarea ref={curveInput} id="engine-data" name="engine-curve" className="drive-curve-input" rows={7} spellCheck={false} autoComplete="off"
          value={text} onChange={event => setText(event.target.value)} aria-invalid={!!error} aria-describedby={error ? 'engine-data-error' : undefined} />
        {error && <p id="engine-data-error" role="alert" className="msg">{error}</p>}
        <div className="actions"><Button onClick={() => { if (!applyCurve()) curveInput.current?.focus(); }}>Apply curve</Button></div>
      </Disclosure>
    </SettingGroup>
    <SettingGroup title="Transmission" hint="The ideal CVT shift law holds target engine RPM within the ratio limits. The ratio limits default to the GX9's nominal 3.90 to 0.90 (8 in driven pulley); efficiency and inertias are assumptions. Fixed coupling assumes a locked clutch and cannot model launch.">
      <SelectField row label="Transmission" value={c.cvt ? 'cvt' : 'fixed'} options={[["cvt", "CVT + gearbox"], ["fixed", "Fixed gearbox"]]} onChange={value => update('cvt', value === 'cvt')} />
      {c.cvt && <>
        {field('low', 'Maximum reduction', ':1', 1, 5, .05)}
        {field('high', 'Minimum reduction', ':1', .4, 1.5, .05)}
        {field('efficiency', 'CVT efficiency', '', .5, 1, .01)}
        {field('engagement', 'Engagement RPM', 'rpm', 1800, 3800)}
        {field('shift', 'Target shift RPM', 'rpm', 1800, 3800)}
      </>}
    </SettingGroup>
    <SettingGroup title="Gearbox" hint="Standard 20° full-depth, unshifted spur gears. Pitch diameter follows tooth count and module. Each stage has its own module and face width.">
      <SelectField row label="Architecture" value={String(c.stages)} options={[["1", "Single reduction"], ["2", "Double reduction"]]} onChange={value => update('stages', +value)} />
      {field('mesh', 'Efficiency per mesh', '', .7, 1, .01)}
    </SettingGroup>
    {Array.from({ length: c.stages }, (_, index) => {
      const stage = index + 1;
      return <SettingGroup key={stage} title={`Stage ${stage}`}>
        {field(`p${stage}`, `Stage ${stage} pinion`, 'teeth', 12, 100)}
        {field(`g${stage}`, `Stage ${stage} gear`, 'teeth', 12, 240)}
        {field(`module${stage}`, `Stage ${stage} module`, 'mm', 1, 10, .25)}
        {field(`face${stage}`, `Stage ${stage} face width`, 'mm', 5, 100, .5)}
      </SettingGroup>;
    })}
    <SettingGroup title="Driven axle" hint="Open lets the wheels turn at different speeds and limits both to the weaker tire’s grip. Locked ties the wheels together like a solid axle. Add 2.1 kg (5 lb) to the vehicle weight for the differential.">
      <SelectField row label="Axle" value={c.axle} options={[['solid', 'Solid axle'], ['locking', 'Locking differential']]} onChange={value => update('axle', value)} />
      {c.axle === 'locking' && <SelectField row label="Lock" value={c.axleLocked ? 'locked' : 'open'} options={[['open', 'Open'], ['locked', 'Locked']]} onChange={value => update('axleLocked', value === 'locked')} />}
    </SettingGroup>
    <SettingGroup title="Strength screen" hint="Preliminary Lewis bending screen only. Allowable stress must reflect material, heat treatment and life. Contact fatigue, shafts, bearings, keys and the housing need separate checks.">
      {field('service', 'Load factor', '', 1, 5, .1)}
      {field('allowable', 'Allowable bending stress', 'MPa', 20, 1000)}
    </SettingGroup>
    <SettingGroup title="Rotating inertia" hint="Used by the acceleration and hill climb simulations. The engine value covers the crankshaft, flywheel and primary clutch; it only costs acceleration while engine speed is rising with the car (clutch locked in the lowest ratio, or shifted out). The wheel value is one wheel with its tire; all four count. Both defaults are estimates: measure or calculate your own.">
      {field('engineInertia', 'Engine and primary clutch', 'kg·m²', 0, .5, .005)}
      {field('wheelInertia', 'Each wheel and tire', 'kg·m²', 0, 3, .05)}
    </SettingGroup>
    {notice && <Message>{notice}</Message>}
  </div>;
}

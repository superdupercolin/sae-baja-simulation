import { Button } from '../../components/ui/Button.jsx';
import { KeyValues, Note } from '../../components/ui/display.jsx';
import { NumberField, SelectField, Switch } from '../../components/ui/fields.jsx';
import { DRIVER_LIMITS, DRIVER_SIZES, driverSize, seatedDriver } from '../../lib/driver.js';
import { fmt } from '../../lib/format.js';
import { useDriver } from '../../state/driver.js';
import { useStore } from '../../state/store.js';
import { SettingGroup } from '../vehicle/SettingGroup.jsx';

export function showDriver(show) {
  useDriver.getState().update({ show });
  if (show) useStore.getState().setCarView('side');
}

const SIZE_OPTIONS = Object.entries(DRIVER_SIZES).map(([key, { label }]) => [key, label]);
const range = (key, value) => {
  const [min, max] = DRIVER_LIMITS[key];
  return value < min || value > max ? `Enter ${min}–${max}.` : '';
};

export function DriverSettings() {
  const { settings, update, reset } = useDriver();
  const { cg } = seatedDriver(settings);
  const size = driverSize(settings);
  // Stature and weight show the preset's; typing either makes the driver Custom from there.
  const sizeField = (key, label, unit) => <NumberField row label={label} unit={unit} value={size[key]} min={DRIVER_LIMITS[key][0]} max={DRIVER_LIMITS[key][1]} step={key === 'stature' ? 0.5 : 5} onCommit={value => {
    const error = range(key, value);
    if (error) return error;
    update({ size: 'custom', stature: size.stature, weight: size.weight, [key]: value });
  }} />;
  return <SettingGroup id="driver-illustration" title="Driver illustration" hint="A 3D body sized from stature and weight; the presets are US adults (NHANES 2015–2018). The 2026 Baja SAE rules (B.1.2) ask the car to fit the 95th percentile man to the 5th percentile woman: the Frame page checks the B.3.3 clearances for both, whatever size is shown. The helmet is one size for every driver (crown to chin bar; a placeholder until the team's largest helmet is measured). The estimated CG uses illustrative segment mass shares and follows the posture. Seat coordinates locate the hip joint at ride height.">
    <Switch checked={settings.show} onChange={showDriver}>Show driver</Switch>
    <SelectField row label="Size" value={settings.size} options={SIZE_OPTIONS} onChange={key => update({ size: key, ...(key === 'custom' ? { stature: size.stature, weight: size.weight } : {}) })} />
    {sizeField('stature', 'Stature', 'in')}
    {sizeField('weight', 'Driver weight', 'lb')}
    {[
      ['helmetWidth', 'Helmet width', 'in', 0.5], ['helmetHeight', 'Helmet height', 'in', 0.5],
      ['seatX', 'Seat ahead of rear axle', 'in', 1], ['seatZ', 'Seat hip height', 'in', 1], ['recline', 'Recline from vertical', '°', 1],
    ].map(([key, label, unit, step]) => <NumberField key={key} row label={label} unit={unit} value={settings[key]} min={DRIVER_LIMITS[key][0]} max={DRIVER_LIMITS[key][1]} step={step} onCommit={value => {
      const error = range(key, value);
      if (error) return error;
      update({ [key]: value });
    }} />)}
    <KeyValues items={[
      ['Estimated driver CG ahead of rear axle', `${fmt(cg[0], 1)} in`], ['Estimated driver CG height', `${fmt(cg[2], 1)} in`],
    ]} />
    <Note>Illustration only. Vehicle weight already includes the driver; this drawing does not change the vehicle CG or simulation.</Note>
    <Button size="sm" onClick={reset}>Reset driver position</Button>
  </SettingGroup>;
}

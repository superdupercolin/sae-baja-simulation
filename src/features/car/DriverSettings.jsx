import { Button } from '../../components/ui/Button.jsx';
import { KeyValues, Note } from '../../components/ui/display.jsx';
import { NumberField, Switch } from '../../components/ui/fields.jsx';
import { DRIVER_LIMITS, seatedDriver } from '../../lib/driver.js';
import { fmt } from '../../lib/format.js';
import { useDriver } from '../../state/driver.js';
import { useStore } from '../../state/store.js';
import { SettingGroup } from '../vehicle/SettingGroup.jsx';

export function showDriver(show) {
  useDriver.getState().update({ show });
  if (show) useStore.getState().setCarView('side');
}

export function DriverSettings() {
  const { settings, update, reset } = useDriver();
  const { cg } = seatedDriver(settings);
  return <SettingGroup id="driver-illustration" title="Driver illustration" hint="A flat silhouette with generic adult proportions. The estimated CG uses illustrative body segment mass shares and follows the posture. It is not a measured driver CG or a seat-fit check. Seat coordinates locate the hip joint in the chassis at ride height.">
    <Switch checked={settings.show} onChange={showDriver}>Show driver</Switch>
    {[
      ['seatX', 'Seat ahead of rear axle', 'in'], ['seatZ', 'Seat hip height', 'in'], ['recline', 'Recline from vertical', '°'],
    ].map(([key, label, unit]) => <NumberField key={key} row label={label} unit={unit} value={settings[key]} min={DRIVER_LIMITS[key][0]} max={DRIVER_LIMITS[key][1]} step={1} onCommit={value => {
      const [min, max] = DRIVER_LIMITS[key];
      if (value < min || value > max) return `Enter ${min}–${max}.`;
      update({ [key]: value });
    }} />)}
    <KeyValues items={[
      ['Estimated driver CG ahead of rear axle', `${fmt(cg[0], 1)} in`], ['Estimated driver CG height', `${fmt(cg[2], 1)} in`],
    ]} />
    <Note>Illustration only. Vehicle weight already includes the driver; this drawing does not change the vehicle CG or simulation.</Note>
    <Button size="sm" onClick={reset}>Reset driver position</Button>
  </SettingGroup>;
}

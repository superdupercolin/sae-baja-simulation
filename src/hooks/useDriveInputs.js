// What the drivetrain takes from the shared vehicle (mass, driven tire diameter and load, friction, road load).
import { useMemo } from 'react';
import { vehicleDriveInputs } from '../lib/vehicle.js';
import { useStore } from '../state/store.js';

export function useDriveInputs() {
  const veh = useStore((s) => s.veh);
  return useMemo(() => vehicleDriveInputs(veh), [veh]);
}

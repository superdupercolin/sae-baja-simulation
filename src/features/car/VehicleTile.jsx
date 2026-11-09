import { Tile } from '../../components/layout/Bento.jsx';
import { KeyValues } from '../../components/ui/display.jsx';
import { VehicleSummary } from '../vehicle/VehicleSetup.jsx';
import { useStore } from '../../state/store.js';
export function VehicleTile() {
 const veh=useStore(s=>s.veh);
 return <Tile span={4} spanMd={6} title="Vehicle weight and CG"><VehicleSummary/><KeyValues items={[["Wheelbase", `${veh.wb.toFixed(1)} in`], ["CG height", `${veh.cgh.toFixed(1)} in`]]}/></Tile>;
}

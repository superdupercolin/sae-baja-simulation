// Shared vehicle state uses the suspension's existing lb/in convention.
export function vehicleDriveInputs(veh,geo,mu,setup){
 const front=geo.front.tireDia*setup.frontRolling,rear=geo.rear.tireDia*setup.rearRolling;
 return {
  mass:veh.weight*.45359237,
  diameter:setup.driveAxle==='front'?front:rear,
  driven:setup.driveAxle==='all'?1:setup.driveAxle==='front'?veh.fpct/100:1-veh.fpct/100,
  mu:setup.longitudinal??mu,
  mismatchedAWD:setup.driveAxle==='all'&&Math.abs(front-rear)>.05,
 };
}

// The rear A-arms as the default car had them before their front pivots moved onto the rear roll hoop (the firewall):
// front pivots on the engine bay, and the shock 0.107 in from the upper arm, a hard limit the optimizer repairs.
export const ENGINE_BAY_REAR = {
  lcaF: [5, 7, 10.2], ucaF: [4.5, 9.5, 17.9], tri: [-4.5, 8.4, 14.05], shkL: [3.5, 15, 9.6], shkU: [3.5, 10.5, 25.62],
};
// the same as changes to a profile
export const engineBayRear = Object.entries(ENGINE_BAY_REAR).map(([k, v]) => ({ path: `designs.rear.pts.${k}`, value: v }));

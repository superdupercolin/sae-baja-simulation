// The drivetrain page's simulations as the dock drives them: the selected scenario, the test inputs (saved on this
// device; like the suspension sims' inputs they are test conditions, not part of the car) and playback.
// The runs themselves are computed in DriveWorkspace from the design, the vehicle and these inputs.
import { create } from 'zustand';
import { loadJSON, saveJSON } from '../lib/format.js';
import { advance, DRIVE_SIM_DEF, DRIVE_SIMS_KEY, readDriveSimInputs } from '../lib/driveSims.js';

let raf = 0, last = 0; // animation loop handle and its last timestamp (not state: they never render)

export const useDriveSims = create((set, get) => {
  const tick = (ts) => {
    raf = 0;
    const { pb, end } = get();
    if (!pb.playing) { last = 0; return; }
    const dt = last ? Math.min(0.05, (ts - last) / 1000) : 0;
    last = ts;
    const next = advance(pb, dt, end);
    set({ pb: next });
    if (next.playing) raf = requestAnimationFrame(tick); else last = 0;
  };
  const pause = (patch) => set((s) => ({ pb: { ...s.pb, ...patch, playing: false } }));
  return {
    scenario: 'accel',
    inputs: readDriveSimInputs(loadJSON(DRIVE_SIMS_KEY, null)),
    pb: { t: 0, playing: false, speed: 1 },
    end: 0, // length of the selected run (s), set by the page whenever that run changes

    setScenario: (scenario) => { set({ scenario }); pause({ t: 0 }); },
    setInput: (k, v) => {
      const inputs = { ...get().inputs, [k]: v };
      set({ inputs }); saveJSON(DRIVE_SIMS_KEY, inputs);
    },
    resetInputs: () => { set({ inputs: { ...DRIVE_SIM_DEF } }); saveJSON(DRIVE_SIMS_KEY, DRIVE_SIM_DEF); },
    // A new run (other inputs, another design, another scenario): playback stops, inside the new run.
    setEnd: (end) => { set({ end }); pause({ t: Math.min(get().pb.t, end) }); },
    // Play or pause; playing from the end starts over.
    togglePlay: () => {
      const { pb, end } = get();
      if (pb.playing) { pause({}); return; }
      if (!(end > 0)) return;
      set({ pb: { ...pb, playing: true, t: pb.t >= end - 1e-9 ? 0 : pb.t } });
      if (!raf) raf = requestAnimationFrame(tick);
    },
    seek: (t) => pause({ t: Math.max(0, Math.min(get().end, t)) }),
    setSpeed: (speed) => set((s) => ({ pb: { ...s.pb, speed } })),
    toStart: () => pause({ t: 0 }),
  };
});

// The two drawers that slide out at the right edge, sharing its one slot: Settings (and which tab it shows) and
// Compare. Opening one closes the other. UI only: the settings themselves live in the app store (vehicle, sims,
// designs, optimizer) or in DriveWorkspace (drivetrain design), and the compared car in state/overlay.
import { create } from 'zustand';
import { DEMO } from '../lib/demo.js';

export const useSettingsDrawer = create((set) => ({
  open: false,
  section: 'design',
  target: null,
  setSection: (section, target = null) => set({ section, target }),
  setOpen: (open) => { if (open) useCompareDrawer.setState({ open: false }); set({ open }); },
}));

export const useCompareDrawer = create((set) => ({
  open: false,
  setOpen: (open) => {
    if (DEMO) return;
    if (open) useSettingsDrawer.setState({ open: false });
    set({ open });
  },
}));

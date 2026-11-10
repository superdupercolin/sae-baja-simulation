// Whether the shared Settings drawer is open and which tab it shows. UI only: the settings themselves live in the
// app store (vehicle, sims, designs, optimizer) or in DriveWorkspace (drivetrain design).
import { create } from 'zustand';

export const useSettingsDrawer = create((set) => ({
  open: false,
  section: 'design',
  setSection: (section) => set({ section }),
  setOpen: (open) => set({ open }),
}));

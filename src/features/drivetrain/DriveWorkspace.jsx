import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { defaultCurve, performance, sizeGears, sizingDefaults } from '../../engine/drivetrain.js';
import { driveEvents, landingCheck, runDriveSims } from '../../lib/driveSims.js';
import { useDriveSims } from '../../state/driveSims.js';
import { useStore } from '../../state/store.js';
import { useDriveInputs } from '../../hooks/useDriveInputs.js';
import { readDriveSettings, validCurve } from '../../lib/driveSettings.js';
import { useDriveStore } from '../../state/drive.js';
import { useSettingsDrawer } from '../../state/settingsDrawer.js';
import { useOverlayEntry } from '../../state/overlay.js';
import { driveOf } from '../../lib/compare.js';

const DriveContext = createContext(null);
const curveText = (curve) => curve.map(p => p.join(', ')).join('\n');

export function openDriveSettings(section = 'drive-design') {
  const setup = useSettingsDrawer.getState();
  setup.setSection(section);
  setup.setOpen(true);
}

// One model shared by the page and its drawer. The saved design is the drive store's; search previews never enter it.
export function DriveWorkspace({ children }) {
  const settings = useDriveStore(s => s.settings), curve = useDriveStore(s => s.curve);
  const [text, setText] = useState(() => curveText(curve));
  const [error, setError] = useState('');
  const [target, setTarget] = useState(sizingDefaults);
  const [search, setSearch] = useState(null);
  const [selected, setSelected] = useState(null);
  const [notice, setNotice] = useState('');
  const vehicle = useDriveInputs();
  const base = useMemo(() => ({ ...settings, ...vehicle }), [settings, vehicle]);
  const signature = JSON.stringify([base, curve, target]);
  const stale = !!search && search.signature !== signature;
  const preview = !stale && search?.result.candidates.find(candidate => candidate.key === selected);
  const c = useMemo(() => preview ? { ...base, ...readDriveSettings(preview.design) } : base, [base, preview]);
  const result = useMemo(() => performance(c, curve), [c, curve]);
  const comparisons = useMemo(() => [1, 2].map(stages => performance(c, curve, stages)), [c, curve]);
  // simulations: both runs for the charts and the dock, each architecture's event numbers, and the landing check
  // against the suspension's drop sim
  const simInputs = useDriveSims(s => s.inputs);
  const sims = useMemo(() => runDriveSims(c, curve, simInputs), [c, curve, simInputs]);
  const events = useMemo(() => [1, 2].map(stages => driveEvents({ ...c, stages }, curve)), [c, curve]);
  const drop = useStore(s => s.sims.drop), driveAxle = useStore(s => s.veh.driveAxle);
  const landing = useMemo(() => landingCheck(c, result.box, drop, driveAxle), [c, result, drop, driveAxle]);
  // the profile shown on the charts (state/overlay): its own drivetrain and vehicle, under the same test inputs
  const shown = useOverlayEntry();
  const compared = useMemo(() => {
    if (!shown) return null;
    const { c: oc, curve: ocurve } = driveOf(shown.profile);
    return { name: shown.name, c: oc, curve: ocurve, result: performance(oc, ocurve), sims: runDriveSims(oc, ocurve, simInputs) };
  }, [shown, simInputs]);
  useEffect(() => setSelected(null), [signature]);
  // a curve put in place elsewhere (a profile) shows in the curve editor
  useEffect(() => { setText(curveText(curve)); setError(''); }, [curve]);

  const update = (name, value) => {
    useDriveStore.getState().setDrive(name, value);
    setSelected(null);
    setNotice('');
  };
  const applyCurve = () => {
    const rows = text.trim().split('\n').map(line => line.trim().split(/[,\s]+/).map(Number));
    if (!validCurve(rows)) { setError('Use at least two increasing RPM, positive torque (N·m) rows.'); return false; }
    useDriveStore.getState().replaceDrive({ curve: rows }); setSelected(null); setError(''); setNotice('Engine curve applied.');
    return true;
  };
  const runSearch = () => {
    setSearch({ signature, result: sizeGears(base, curve, target) });
    setSelected(null); setNotice('');
  };
  const applyPreview = () => {
    if (!preview) return;
    useDriveStore.getState().replaceDrive({ settings: preview.design });
    setSearch(null); setSelected(null); setNotice('Gear design applied and saved.');
  };
  return <DriveContext.Provider value={{ c, base, curve, result, comparisons, sims, events, landing, compared, text, setText, error, applyCurve, update,
    target, setTarget, search, stale, preview, setSelected, runSearch, applyPreview, notice,
    discardPreview: () => { setSelected(null); setNotice('Preview discarded.'); },
    customCurve: JSON.stringify(curve) !== JSON.stringify(defaultCurve),
  }}>{children}</DriveContext.Provider>;
}

export const useDrive = () => useContext(DriveContext);

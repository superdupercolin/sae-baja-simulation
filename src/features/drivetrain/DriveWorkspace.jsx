import { createContext, useContext, useMemo, useState } from 'react';
import { performance, sizeGears, sizingDefaults } from '../../engine/drivetrain.js';
import { landingCheck } from '../../lib/driveSims.js';
import { useStore } from '../../state/store.js';
import { useDriveInputs } from '../../hooks/useDriveInputs.js';
import { readDriveSettings, validCurve } from '../../lib/driveSettings.js';
import { useDriveStore } from '../../state/drive.js';
import { useSettingsDrawer } from '../../state/settingsDrawer.js';
import { useOverlayCar } from '../../state/overlay.js';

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
  // when the inputs change, a candidate picked for the old ones is dropped, and a curve put in place elsewhere (a
  // profile) shows in the curve editor
  const [seen, setSeen] = useState({ signature, curve });
  if (seen.signature !== signature || seen.curve !== curve) {
    setSeen({ signature, curve });
    if (seen.signature !== signature) setSelected(null);
    if (seen.curve !== curve) { setText(curveText(curve)); setError(''); }
  }
  const stale = !!search && search.signature !== signature;
  const preview = !stale && search?.result.candidates.find(candidate => candidate.key === selected);
  const c = useMemo(() => preview ? { ...base, ...readDriveSettings(preview.design) } : base, [base, preview]);
  const result = useMemo(() => performance(c, curve), [c, curve]);
  const comparisons = useMemo(() => [1, 2].map(stages => performance(c, curve, stages)), [c, curve]);
  const vehicleSims = useStore(s => s.sims);
  const suspension = vehicleSims.suspension;
  const drop = vehicleSims.drop, driveAxle = useStore(s => s.veh.driveAxle);
  const landing = useMemo(() => landingCheck(c, result.box, drop, driveAxle), [c, result, drop, driveAxle]);
  const overlay = useOverlayCar();
  const compared = useMemo(() => {
    if (!overlay || overlay.error) return null;
    const { c: oc, curve: ocurve } = overlay.drive;
    return { name: overlay.name, c: oc, curve: ocurve, result: performance(oc, ocurve), sims: overlay.sims.powertrain, suspension: overlay.sims.suspension };
  }, [overlay]);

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
  return <DriveContext.Provider value={{ c, base, curve, result, comparisons, suspension, landing, compared, text, setText, error, applyCurve, update,
    target, setTarget, search, stale, preview, setSelected, runSearch, applyPreview, notice,
    discardPreview: () => { setSelected(null); setNotice('Preview discarded.'); },
  }}>{children}</DriveContext.Provider>;
}

export const useDrive = () => useContext(DriveContext);

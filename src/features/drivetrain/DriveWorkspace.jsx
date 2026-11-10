import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { defaults, defaultCurve, performance, sizeGears, sizingDefaults } from '../../engine/drivetrain.js';
import { loadJSON, saveJSON } from '../../lib/format.js';
import { useSharedDriveInputs, useVehicleSetup } from '../../state/vehicleSetup.js';

const DriveContext = createContext(null);
const key = 'baja-drivetrain-v1';
const curveKey = 'baja-drivetrain-curve-v1';
const localSettings = ({ mass, diameter, driven, mu, mismatchedAWD, rolling, cdA, ...settings }) => settings;
const validCurve = (rows) => Array.isArray(rows) && rows.length >= 2 && rows.every((p, i) =>
  Array.isArray(p) && p.length === 2 && p.every(Number.isFinite) && p[0] > 0 && p[1] > 0 && (!i || p[0] > rows[i - 1][0]));

function loadSettings() {
  const saved = loadJSON(key, {});
  if (saved && ['mass', 'diameter', 'driven', 'mu'].some(k => k in saved) && !loadJSON('baja-drivetrain-before-shared-vehicle', null)) {
    saveJSON('baja-drivetrain-before-shared-vehicle', saved);
  }
  return localSettings({ ...defaults, ...saved });
}

export function openDriveSettings(section = 'drive-design') {
  const setup = useVehicleSetup.getState();
  setup.setSection(section);
  setup.setOpen(true);
}

// One model shared by the page and its drawer. Search previews never enter saved settings.
export function DriveWorkspace({ children }) {
  const [settings, setSettings] = useState(loadSettings);
  const [curve, setCurve] = useState(() => { const saved = loadJSON(curveKey, null); return validCurve(saved) ? saved : defaultCurve; });
  const [text, setText] = useState(() => curve.map(p => p.join(', ')).join('\n'));
  const [error, setError] = useState('');
  const [duration, setDuration] = useState(30);
  const [target, setTarget] = useState(sizingDefaults);
  const [search, setSearch] = useState(null);
  const [selected, setSelected] = useState(null);
  const [notice, setNotice] = useState('');
  const shared = useSharedDriveInputs();
  const base = useMemo(() => ({ ...settings, ...shared }), [settings, shared.mass, shared.diameter, shared.driven, shared.mu, shared.mismatchedAWD, shared.rolling, shared.cdA]);
  const signature = JSON.stringify([base, curve, target]);
  const stale = !!search && search.signature !== signature;
  const preview = !stale && search?.result.candidates.find(candidate => candidate.key === selected);
  const c = useMemo(() => preview ? { ...base, ...localSettings(preview.design) } : base, [base, preview]);
  const result = useMemo(() => performance(c, curve), [c, curve]);
  const comparisons = useMemo(() => [1, 2].map(stages => performance(c, curve, stages)), [c, curve]);
  useEffect(() => saveJSON(key, settings), [settings]);
  useEffect(() => saveJSON(curveKey, curve), [curve]);
  useEffect(() => setSelected(null), [signature]);

  const update = (name, value) => {
    setSettings(s => ({ ...s, [name]: value }));
    setSelected(null);
    setNotice('');
  };
  const applyCurve = () => {
    const rows = text.trim().split('\n').map(line => line.trim().split(/[,\s]+/).map(Number));
    if (!validCurve(rows)) { setError('Use at least two increasing RPM, positive torque (N·m) rows.'); return false; }
    setCurve(rows); setSelected(null); setError(''); setNotice('Engine curve applied.');
    return true;
  };
  const runSearch = () => {
    setSearch({ signature, result: sizeGears(base, curve, target) });
    setSelected(null); setNotice('');
  };
  const applyPreview = () => {
    if (!preview) return;
    setSettings(localSettings(preview.design));
    setSearch(null); setSelected(null); setNotice('Gear design applied and saved.');
  };
  return <DriveContext.Provider value={{ c, base, curve, result, comparisons, text, setText, error, applyCurve, update,
    duration, setDuration, target, setTarget, search, stale, preview, setSelected, runSearch, applyPreview, notice,
    discardPreview: () => { setSelected(null); setNotice('Preview discarded.'); },
    customCurve: JSON.stringify(curve) !== JSON.stringify(defaultCurve),
  }}>{children}</DriveContext.Provider>;
}

export const useDrive = () => useContext(DriveContext);

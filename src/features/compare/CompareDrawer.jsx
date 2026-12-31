// Compare: the car on screen against one saved car, under the same tests, for design trade-offs. A drawer that slides
// out at the right edge over any page (in the Settings drawer's slot; opening one closes the other), so the numbers sit
// beside the charts and drawings the compared car is drawn on. Picking the car here (or Compare in the Profiles menu)
// is the one choice that also draws it on every chart and drawing (state/overlay); each number shows its difference
// from the car on screen, and the better of the two is marked where more or less is clearly better. The results come
// from lib/compare (the same models, sims and checks the pages use), in state/compare.
// Its parts: Cars (the two cars and the objective), ResultsTable; CompareButton opens it from the navbar.
import { useEffect, useMemo } from 'react';
import { IconButton } from '../../components/ui/Button.jsx';
import { InfoTip } from '../../components/ui/InfoTip.jsx';
import { useDrawer } from '../../hooks/useDrawer.js';
import { signature } from '../../lib/compare.js';
import { fmt } from '../../lib/format.js';
import { ruleSeat } from '../../lib/frameRules.js';
import { profileOf } from '../../lib/profiles.js';
import { carSeat, settingsFor, useDriver } from '../../state/driver.js';
import { useFrame } from '../../state/frame.js';
import { useCompare } from '../../state/compare.js';
import { useDriveStore } from '../../state/drive.js';
import { useObjectives } from '../../state/objectives.js';
import { useOverlayEntry } from '../../state/overlay.js';
import { useProfiles } from '../../state/profiles.js';
import { useCompareDrawer } from '../../state/settingsDrawer.js';
import { useStore } from '../../state/store.js';
import { Cars } from './Cars.jsx';
import { ResultsTable } from './ResultsTable.jsx';

const CURRENT = 'current';

// The columns: the car on screen, then the compared car if one is picked. [{ key, name, profile, sig, seat }]. The
// seat is the car's own if it carries one, else the one set (Settings, Vehicle): the frame's rules measure from it, so
// it is part of the signature.
function useColumns() {
  const other = useOverlayEntry();
  const veh = useStore((s) => s.veh), geo = useStore((s) => s.geo), sim = useStore((s) => s.sim);
  const settings = useDriveStore((s) => s.settings), curve = useDriveStore((s) => s.curve);
  const frame = useFrame((s) => s.frame), driver = useDriver((s) => s.settings), car = useDriver((s) => s.car);
  const seat = useMemo(() => carSeat({ car, settings: driver }), [car, driver]);
  const current = useMemo(() => profileOf({ veh, geo, drive: { settings, curve }, frame, seat }), [veh, geo, settings, curve, frame, seat]);
  return useMemo(() => [{ key: CURRENT, name: 'Car on screen', profile: current }, ...(other ? [{ key: other.id, name: other.name, profile: other.profile }] : [])]
    .map((c) => {
      const at = ruleSeat(c.key === CURRENT ? driver : settingsFor({ car, settings: driver }, c.profile.seat));
      return { ...c, seat: at, sig: `${signature(c.profile, sim)}-${signature(at, null)}` };
    }), [current, other, sim, driver, car]);
}

const HINT = 'The car on screen against one saved car (or an agent\'s proposal); cars are saved from the Profiles menu. Every car runs the same tests: the shared suspension test inputs (Simulation Settings, Tests tab) and fixed-distance coupled acceleration events. Each number shows its difference from the car on screen; the better of the two is highlighted where more or less is clearly better. The car picked here is also drawn dashed and dotted on every chart and drawing; Nothing turns both off.';

export function CompareDrawer() {
  const open = useCompareDrawer((s) => s.open);
  const close = () => useCompareDrawer.getState().setOpen(false);
  const { shown, closing, closeRef } = useDrawer(open, close);
  return (
    <aside id="compare-drawer" className={`vehicle-drawer compare-drawer glass${open ? ' is-open' : ''}${closing ? ' is-closing' : ''}`} role="dialog" aria-label="Compare" hidden={!shown} inert={closing || undefined}>
      <header className="vehicle-drawer__head">
        <div className="vehicle-drawer__title"><h2>Compare</h2><InfoTip label="Compare">{HINT}</InfoTip></div>
        <IconButton ref={closeRef} icon="close" label="Close compare" onClick={close} />
      </header>
      {shown && <CompareBody />}
    </aside>
  );
}

// The drawer's contents, worked out only while it is shown.
function CompareBody() {
  const columns = useColumns();
  const sim = useStore((s) => s.sim);
  // fetch the saved profiles; then work out each column that isn't known yet
  useEffect(() => { useProfiles.getState().refresh(); useObjectives.getState().refresh(); }, []);
  const sigs = columns.map((c) => c.sig).join();
  useEffect(() => { useCompare.getState().request(columns.map((c) => ({ sig: c.sig, profile: c.profile, sim, seat: c.seat }))); }, [sigs]); // eslint-disable-line react-hooks/exhaustive-deps -- the signatures stand for the columns
  return (
    <div className="vehicle-drawer__body">
      <section className="card setting-group">
        <header className="setting-group__head"><h3>Cars</h3></header>
        <Cars columns={columns} />
      </section>
      <section className="card setting-group compare-results">
        <header className="setting-group__head"><h3>Results</h3></header>
        <ResultsTable columns={columns} />
        <p className="note compare__tests">Tests for every car: a {fmt(sim.H, 1)} ft drop, a {fmt(sim.R, 0)} ft turn at {fmt(sim.V, 0)} mph, and full throttle from rest timed at 100 and 150 ft.</p>
      </section>
    </div>
  );
}

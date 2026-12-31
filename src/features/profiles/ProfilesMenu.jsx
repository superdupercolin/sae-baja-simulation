// Profiles: the whole car (vehicle settings, front and rear designs, drivetrain) saved under one name on the team's
// server, from the navbar on every page. Save, update, load (with a way back), delete, profile files, and the profile
// shown on the charts for comparison (state/overlay). The list is fetched each time the menu opens, and whenever the
// server says it changed (state/live). An agent's proposal is marked, with its note.
// The panel: a title row (what a profile is behind the "i", open a file), the car on screen (its name and whether it
// has unsaved changes, update, download, save under a new name, what it is compared with), the saved profiles one to
// a row (Load, then icons: compare, download, delete), and the last action's message with a way back from a load.
// Start from: one of the app's starting cars (lib/templates, one per layout), picked from a list and loaded.
import { useMemo, useRef, useState } from 'react';
import { Button, IconButton } from '../../components/ui/Button.jsx';
import { Message } from '../../components/ui/display.jsx';
import { Select, TextInput } from '../../components/ui/fields.jsx';
import { InfoTip } from '../../components/ui/InfoTip.jsx';
import { MenuButton } from '../../components/ui/Menu.jsx';
import { safeFileName } from '../../lib/designs.js';
import { downloadText } from '../../lib/download.js';
import { profileOf, sameProfile } from '../../lib/profiles.js';
import { TEMPLATES } from '../../lib/templates.js';
import { useFrame } from '../../state/frame.js';
import { useDriveStore } from '../../state/drive.js';
import { carSeat, useDriver } from '../../state/driver.js';
import { useOverlay } from '../../state/overlay.js';
import { useCompareDrawer } from '../../state/settingsDrawer.js';
import { useProfiles } from '../../state/profiles.js';
import { useStore } from '../../state/store.js';

const ABOUT = 'The whole car under one name: vehicle and tires, both suspension designs, the frame, and the drivetrain with its engine curve. Everyone using this server shares the list. Test inputs and optimizer settings are not part of a profile.';
const when = (t) => new Date(t).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export function ProfilesMenu() {
  const list = useProfiles((s) => s.list);
  const currentId = useProfiles((s) => s.current);
  const before = useProfiles((s) => s.before);
  const offline = useProfiles((s) => s.offline), loading = useProfiles((s) => s.loading);
  const [busy, setBusy] = useState(false);
  const veh = useStore((s) => s.veh), geo = useStore((s) => s.geo);
  const settings = useDriveStore((s) => s.settings), curve = useDriveStore((s) => s.curve);
  const frame = useFrame((s) => s.frame);
  const driver = useDriver((s) => s.settings), car = useDriver((s) => s.car);
  const st = useProfiles.getState;
  const shownId = useOverlay((s) => s.id);
  const shown = list.find((p) => p.id === shownId);
  const show = useOverlay.getState().show;
  const [name, setName] = useState('');
  const [msg, setMsg] = useState('');
  const [confirm, setConfirm] = useState(null);
  const [start, setStart] = useState(TEMPLATES[0].id);
  const startWith = TEMPLATES.find((t) => t.id === start);
  const file = useRef(null);
  const saved = [...list].sort((a, b) => b.at - a.at);
  const current = list.find((p) => p.id === currentId);
  const changed = useMemo(() => !!current && !sameProfile(current.profile, profileOf({ veh, geo, drive: { settings, curve }, frame, seat: carSeat({ car, settings: driver }) })),
    [current, veh, geo, settings, curve, frame, car, driver]);

  // Runs a server action once at a time and shows its message.
  const act = async (fn) => {
    if (busy) return;
    setBusy(true);
    try { setMsg(await fn()); } finally { setBusy(false); }
  };
  const save = (e) => {
    e.preventDefault();
    act(async () => { const m = await st().saveProfile(name); if (m.startsWith('Saved')) setName(''); return m; });
  };
  const download = (id) => { const { name: n, text } = st().exportProfile(id); downloadText(`${safeFileName(n)}.json`, text, 'application/json'); };
  const upload = async (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (f) { const text = await f.text(); act(() => st().importProfile(text, f.name.replace(/\.json$/i, ''))); }
  };

  return (
    <MenuButton label="Profiles" className="profiles-button" panelClassName="saved-menu" onOpen={() => { setMsg(''); setConfirm(null); st().refresh(); }}>
      <div className="saved-menu__head">
        <h2 className="saved-menu__title">Profiles</h2>
        <InfoTip label="Profiles">{ABOUT}</InfoTip>
        <span className="saved-menu__tools">
          <Button size="sm" icon="upload" className="btn--quiet" disabled={busy} title="Add a profile from a file" onClick={() => file.current.click()}>Open file</Button>
          <input ref={file} type="file" accept=".json,application/json" hidden onChange={upload} />
        </span>
      </div>
      <div className="saved-menu__now">
        <div className="saved-menu__current">
          <span className="saved-menu__label">On screen{changed && <span className="saved-menu__state">Unsaved changes</span>}</span>
          <b>{current ? current.name : 'Unsaved setup'}</b>
        </div>
        <span className="saved-menu__actions">
          {changed && <Button size="sm" variant="primary" disabled={busy} title={`Save these changes to "${current.name}"`} onClick={() => act(() => st().updateProfile(current.id))}>Update</Button>}
          <IconButton size="sm" icon="download" className="btn--quiet" label="Download current setup" onClick={() => download(null)} />
        </span>
        <form className="saved-menu__save" onSubmit={save}>
          <TextInput size="sm" value={name} onChange={setName} placeholder="Name a new profile" label="Name for the profile" maxLength={60} />
          <Button size="sm" type="submit" variant={current ? undefined : 'primary'} disabled={busy}>Save as new</Button>
        </form>
        {shown && (
          <div className="saved-menu__compared" title="Drawn dashed and dotted on every chart and drawing, and beside this car in Compare">
            <span className="legend__dash" aria-hidden="true" />
            <span className="saved-menu__label">Compared with</span>
            <b>{shown.name}</b>
            <IconButton size="sm" icon="close" className="btn--quiet" label="Stop comparing" onClick={() => show(null)} />
          </div>
        )}
      </div>
      <div className="saved-menu__start" title={startWith.about}>
        <span className="saved-menu__label">Start from</span>
        <Select size="sm" label="Starting car" value={start} onChange={setStart} options={TEMPLATES.map((t) => [t.id, t.name])} />
        <Button size="sm" disabled={busy} title={`Put "${startWith.name}" on screen (Undo load puts this car back)`} onClick={() => setMsg(st().loadTemplate(start))}>Load</Button>
      </div>
      {offline && <p className="saved-menu__notice" role="status">Can't reach the server. Downloading a file still works.</p>}
      {saved.length > 0 ? (
        <ul className="saved-menu__list" aria-label="Saved profiles">
          {saved.map((p) => (
            <li key={p.id} className={p.id === currentId ? 'is-current' : undefined}>
              <span className="saved-menu__name">
                <b>{p.name}</b>
                <span className="saved-menu__meta">{p.author === 'agent' && <span className="saved-menu__tag">Agent proposal</span>}<time>{when(p.at)}</time></span>
                {p.note && <span className="saved-menu__note" title={p.note}>{p.note}</span>}
              </span>
              {confirm === p.id ? (
                <span className="saved-menu__actions">
                  <Button size="sm" className="btn--danger" disabled={busy} onClick={() => { setConfirm(null); if (shownId === p.id) show(null); act(() => st().deleteProfile(p.id)); }}>Delete</Button>
                  <Button size="sm" autoFocus onClick={() => setConfirm(null)}>Keep</Button>
                </span>
              ) : (
                <span className="saved-menu__actions">
                  <Button size="sm" disabled={busy} onClick={() => act(() => st().loadProfile(p.id))}>Load</Button>
                  <IconButton size="sm" icon="compare" className="btn--quiet" aria-pressed={shownId === p.id} label={shownId === p.id ? 'Comparing' : 'Compare'}
                    title={shownId === p.id ? 'Stop comparing' : 'Compare with the car on screen'}
                    onClick={() => { if (shownId === p.id) show(null); else { show(p.id); useCompareDrawer.getState().setOpen(true); } }} />
                  <IconButton size="sm" icon="download" className="btn--quiet" label={`Download ${p.name}`} title="Download as a file" onClick={() => download(p.id)} />
                  <IconButton size="sm" icon="trash" className="btn--quiet btn--danger" label={`Delete ${p.name}`} title="Delete" onClick={() => setConfirm(p.id)} />
                </span>
              )}
            </li>
          ))}
        </ul>
      ) : !offline && (
        <p className="saved-menu__empty" role="status">{loading ? 'Loading profiles…' : 'No saved profiles yet.'}</p>
      )}
      <div className="saved-menu__foot">
        <Message>{msg || (before ? `Loaded "${before.name}".` : '')}</Message>
        {before && <Button size="sm" icon="undo" title={`Put back what was on screen before loading "${before.name}"`} onClick={() => setMsg(st().restoreBefore())}>Undo load</Button>}
      </div>
    </MenuButton>
  );
}

// Profiles: the whole car (vehicle settings, front and rear designs, drivetrain) saved under one name on the team's
// server, from the navbar on every page. Save, update, load (with a way back), delete, profile files, and the profile
// shown on the charts for comparison (state/overlay). The list is fetched each time the menu opens, and whenever the
// server says it changed (state/live). An agent's proposal is marked, with its note.
import { useMemo, useRef, useState } from 'react';
import { Button } from '../../components/ui/Button.jsx';
import { Message } from '../../components/ui/display.jsx';
import { MenuButton } from '../../components/ui/Menu.jsx';
import { safeFileName } from '../../lib/designs.js';
import { downloadText } from '../../lib/download.js';
import { profileOf, sameProfile } from '../../lib/profiles.js';
import { useDriveStore } from '../../state/drive.js';
import { useOverlay } from '../../state/overlay.js';
import { useCompareDrawer } from '../../state/settingsDrawer.js';
import { useProfiles } from '../../state/profiles.js';
import { useStore } from '../../state/store.js';

const when = (t) => new Date(t).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export function ProfilesMenu() {
  const list = useProfiles((s) => s.list);
  const currentId = useProfiles((s) => s.current);
  const before = useProfiles((s) => s.before);
  const offline = useProfiles((s) => s.offline), loading = useProfiles((s) => s.loading);
  const [busy, setBusy] = useState(false);
  const veh = useStore((s) => s.veh), geo = useStore((s) => s.geo);
  const settings = useDriveStore((s) => s.settings), curve = useDriveStore((s) => s.curve);
  const st = useProfiles.getState;
  const shownId = useOverlay((s) => s.id);
  const shown = list.find((p) => p.id === shownId);
  const show = useOverlay.getState().show;
  const [name, setName] = useState('');
  const [msg, setMsg] = useState('');
  const [confirm, setConfirm] = useState(null);
  const file = useRef(null);
  const saved = [...list].sort((a, b) => b.at - a.at);
  const current = list.find((p) => p.id === currentId);
  const changed = useMemo(() => !!current && !sameProfile(current.profile, profileOf({ veh, geo, drive: { settings, curve } })),
    [current, veh, geo, settings, curve]);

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
    <MenuButton label="Profiles" panelClassName="saved-menu" onOpen={() => { setMsg(''); st().refresh(); }}>
      <div className="saved-menu__now">
        <span className="saved-menu__label">Current setup</span>
        <b>{current ? current.name : 'Unsaved setup'}</b>
        {changed && <span className="note">changed since saved</span>}
        {changed && <Button size="sm" disabled={busy} onClick={() => act(() => st().updateProfile(current.id))}>Update “{current.name}”</Button>}
      </div>
      {shown && (
        <div className="saved-menu__now">
          <span className="saved-menu__label">Compared with the car on screen (in Compare, and dashed and dotted on the charts)</span>
          <b>{shown.name}</b>
          <Button size="sm" onClick={() => show(null)}>Stop comparing</Button>
        </div>
      )}
      <p className="note">A profile is the whole car: vehicle settings and tires, the front and rear designs, and the drivetrain with its engine curve. Profiles are shared with everyone using this server. Simulation test inputs and optimizer settings stay as they are.</p>
      {offline && <p className="saved-menu__offline" role="status">Can't reach the server, so team profiles are unavailable. Profile files still download and open here once it's back.</p>}
      <form className="saved-menu__save" onSubmit={save}>
        <input className="ctl" value={name} onChange={(e) => setName(e.target.value)} placeholder="Profile name" aria-label="Name for the profile" maxLength={60} />
        <Button size="sm" type="submit" variant="primary" disabled={busy}>Save as new</Button>
      </form>
      {loading && !saved.length && <p className="note" role="status">Loading profiles…</p>}
      {saved.length > 0 && (
        <ul className="saved-menu__list" aria-label="Saved profiles">
          {saved.map((p) => (
            <li key={p.id} className={p.id === currentId ? 'is-current' : undefined}>
              <span className="saved-menu__name">
                <b>{p.name}</b>
                <span className="note">{p.author === 'agent' ? <><span className="saved-menu__tag">Agent proposal</span> {when(p.at)}</> : when(p.at)}</span>
                {p.note && <span className="saved-menu__note" title={p.note}>{p.note}</span>}
              </span>
              {confirm === p.id ? (
                <>
                  <Button size="sm" disabled={busy} onClick={() => { setConfirm(null); if (shownId === p.id) show(null); act(() => st().deleteProfile(p.id)); }}>Delete</Button>
                  <Button size="sm" onClick={() => setConfirm(null)}>Keep</Button>
                </>
              ) : (
                <>
                  <Button size="sm" disabled={busy} onClick={() => act(() => st().loadProfile(p.id))}>Load</Button>
                  <Button size="sm" aria-pressed={shownId === p.id} title="Compare it with the car on screen: opens Compare, and draws it dashed and dotted on every chart and drawing"
                    onClick={() => { if (shownId === p.id) show(null); else { show(p.id); useCompareDrawer.getState().setOpen(true); } }}>{shownId === p.id ? 'Comparing' : 'Compare'}</Button>
                  <Button size="sm" aria-label={`Download ${p.name}`} onClick={() => download(p.id)}>Download</Button>
                  <Button size="sm" className="btn--quiet" aria-label={`Delete ${p.name}`} onClick={() => setConfirm(p.id)}>Delete</Button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      {before && (
        <div className="saved-menu__files">
          <Button size="sm" icon="reset" title={`What was in place before loading "${before.name}"`} onClick={() => setMsg(st().restoreBefore())}>Put back the previous setup</Button>
        </div>
      )}
      <div className="saved-menu__files">
        <span className="saved-menu__label">Files</span>
        <Button size="sm" onClick={() => download(null)}>Download current setup</Button>
        <Button size="sm" disabled={busy} onClick={() => file.current.click()}>Open profile file</Button>
        <input ref={file} type="file" accept=".json,application/json" hidden onChange={upload} />
      </div>
      <Message>{msg}</Message>
    </MenuButton>
  );
}

// Saved designs and files for one axle: save, update, load, delete; download / upload a design file; hardpoint
// CSV for CAD and the travel sweep CSV; back to the default design.
import { useRef, useState } from 'react';
import { Button, IconButton } from '../../components/ui/Button.jsx';
import { Message } from '../../components/ui/display.jsx';
import { TextInput } from '../../components/ui/fields.jsx';
import { MenuButton } from '../../components/ui/Menu.jsx';
import { HARDPOINTS, NAME } from '../../lib/constants.js';
import { designOnly, safeFileName } from '../../lib/designs.js';
import { downloadText } from '../../lib/download.js';
import { hardpointCsv, sweepCsv } from '../../lib/geometry.js';
import { useStore } from '../../state/store.js';

const when = (t) => new Date(t).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export function DesignsMenu({ ax }) {
  const g = useStore((s) => s.geo[ax]);
  const library = useStore((s) => s.library);
  const loadedId = useStore((s) => s.loaded[ax]);
  const compared = useStore((s) => s.compare[ax]);
  const st = useStore.getState;
  const [name, setName] = useState('');
  const [msg, setMsg] = useState('');
  const [confirm, setConfirm] = useState(null);
  const file = useRef(null);
  const mine = library.filter((d) => d.ax === ax).sort((a, b) => b.at - a.at);
  const loaded = mine.find((d) => d.id === loadedId);
  // a saved design has no tire sizes (they are the vehicle's), so compare without them
  const changed = loaded && JSON.stringify(loaded.g) !== JSON.stringify(designOnly(g));

  const save = (e) => {
    e.preventDefault();
    const id = st().saveDesign(ax, name);
    setMsg(`Saved "${st().library.find((d) => d.id === id).name}".`);
    setName('');
  };
  const upload = async (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (f) setMsg(st().importDesign(ax, await f.text(), f.name.replace(/\.json$/i, '')));
  };

  return (
    <MenuButton label="Designs" panelClassName="saved-menu" onOpen={() => { setMsg(''); setConfirm(null); }}>
      <div className="saved-menu__head">
        <h2 className="saved-menu__title">{NAME[ax]} designs</h2>
        <span className="saved-menu__tools">
          <Button size="sm" icon="upload" className="btn--quiet" title="Add a design from a file" onClick={() => file.current.click()}>Open file</Button>
          <input ref={file} type="file" accept=".json,application/json" hidden onChange={upload} />
          <Button size="sm" icon="reset" className="btn--quiet" title="Back to the default design (undo puts yours back)" onClick={() => { st().resetDesign(ax); setMsg('Back to the default design. Undo puts yours back.'); }}>Default design</Button>
        </span>
      </div>
      <div className="saved-menu__now">
        <div className="saved-menu__current">
          <span className="saved-menu__label">Now editing{changed && <span className="saved-menu__state">Unsaved changes</span>}</span>
          <b>{loaded ? loaded.name : `Unsaved ${ax} design`}</b>
        </div>
        <span className="saved-menu__actions">
          {changed && <Button size="sm" variant="primary" title={`Save these changes to "${loaded.name}"`} onClick={() => { st().updateDesign(loaded.id); setMsg(`Updated "${loaded.name}".`); }}>Update</Button>}
          <IconButton size="sm" icon="download" className="btn--quiet" label="Download design" onClick={() => { const { name: n, text } = st().exportDesign(ax); downloadText(`${safeFileName(n)}.json`, text, 'application/json'); }} />
        </span>
        <form className="saved-menu__save" onSubmit={save}>
          <TextInput size="sm" value={name} onChange={setName} placeholder={`Name a new ${ax} design`} label="Name for the saved design" maxLength={60} />
          <Button size="sm" type="submit" variant={loaded ? undefined : 'primary'}>Save as new</Button>
        </form>
      </div>
      {mine.length > 0 ? (
        <ul className="saved-menu__list" aria-label={`Saved ${ax} designs`}>
          {mine.map((d) => (
            <li key={d.id} className={d.id === loadedId ? 'is-current' : undefined}>
              <span className="saved-menu__name"><b>{d.name}</b><span className="saved-menu__meta"><time>{when(d.at)}</time></span></span>
              {confirm === d.id ? (
                <span className="saved-menu__actions">
                  <Button size="sm" className="btn--danger" onClick={() => { st().deleteDesign(d.id); setConfirm(null); setMsg(`Deleted "${d.name}".`); }}>Delete</Button>
                  <Button size="sm" autoFocus onClick={() => setConfirm(null)}>Keep</Button>
                </span>
              ) : (
                <span className="saved-menu__actions">
                  <Button size="sm" onClick={() => setMsg(st().loadDesign(d.id))}>Load</Button>
                  <IconButton size="sm" icon="compare" className="btn--quiet" aria-pressed={compared === d.id} label={compared === d.id ? 'Comparing' : 'Compare'}
                    title={compared === d.id ? 'Stop comparing' : 'Draw it dashed behind this design'}
                    onClick={() => { st().setCompare(ax, compared === d.id ? null : d.id); setMsg(compared === d.id ? '' : `Comparing with "${d.name}".`); }} />
                  <IconButton size="sm" icon="trash" className="btn--quiet btn--danger" label={`Delete ${d.name}`} title="Delete" onClick={() => setConfirm(d.id)} />
                </span>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="saved-menu__empty">No saved {ax} designs yet.</p>
      )}
      <div className="saved-menu__exports">
        <span className="saved-menu__label">Export</span>
        <Button size="sm" icon="download" title="Hardpoint coordinates for CAD" onClick={() => downloadText(`${ax}-hardpoints.csv`, hardpointCsv(g, ax, HARDPOINTS(ax)), 'text/csv')}>Hardpoints CSV</Button>
        <Button size="sm" icon="download" title="The wheel's alignment at every step of travel" onClick={() => downloadText(`${ax}-travel-sweep.csv`, sweepCsv(st().models[ax]), 'text/csv')}>Travel sweep CSV</Button>
      </div>
      <div className="saved-menu__foot"><Message>{msg}</Message></div>
    </MenuButton>
  );
}

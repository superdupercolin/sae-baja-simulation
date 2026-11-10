// Saved designs and files for one axle: save, update, load, delete; download / upload a design file; hardpoint
// CSV for CAD and the travel sweep CSV; back to the default design.
import { useRef, useState } from 'react';
import { Button } from '../../components/ui/Button.jsx';
import { Message } from '../../components/ui/display.jsx';
import { MenuButton } from '../../components/ui/Menu.jsx';
import { HARDPOINTS, NAME } from '../../lib/constants.js';
import { safeFileName } from '../../lib/designs.js';
import { downloadText } from '../../lib/download.js';
import { hardpointCsv, sweepCsv } from '../../lib/geometry.js';
import { useStore } from '../../state/store.js';

const when = (t) => new Date(t).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export function DesignsMenu({ ax }) {
  const g = useStore((s) => s.geo[ax]);
  const library = useStore((s) => s.library);
  const loadedId = useStore((s) => s.loaded[ax]);
  const st = useStore.getState;
  const [name, setName] = useState('');
  const [msg, setMsg] = useState('');
  const [confirm, setConfirm] = useState(null);
  const file = useRef(null);
  const mine = library.filter((d) => d.ax === ax).sort((a, b) => b.at - a.at);
  const loaded = mine.find((d) => d.id === loadedId);
  const changed = loaded && JSON.stringify(loaded.g) !== JSON.stringify(g);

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
    <MenuButton label="Designs" panelClassName="designs-menu">
      <div className="designs-menu__now">
        <span className="designs-menu__label">Now editing</span>
        <b>{loaded ? loaded.name : `Unsaved ${ax} design`}</b>
        {changed && <span className="note">changed since saved</span>}
        {loaded && changed && <Button size="sm" onClick={() => { st().updateDesign(loaded.id); setMsg(`Updated "${loaded.name}".`); }}>Update “{loaded.name}”</Button>}
      </div>
      <form className="designs-menu__save" onSubmit={save}>
        <input className="ctl" value={name} onChange={(e) => setName(e.target.value)} placeholder={`${NAME[ax]} design name`} aria-label="Name for the saved design" maxLength={60} />
        <Button size="sm" type="submit" variant="primary">Save as new</Button>
      </form>
      {mine.length > 0 && (
        <ul className="designs-menu__list" aria-label={`Saved ${ax} designs`}>
          {mine.map((d) => (
            <li key={d.id} className={d.id === loadedId ? 'is-current' : undefined}>
              <span className="designs-menu__name"><b>{d.name}</b><span className="note">{when(d.at)}</span></span>
              {confirm === d.id ? (
                <>
                  <Button size="sm" onClick={() => { st().deleteDesign(d.id); setConfirm(null); setMsg(`Deleted "${d.name}".`); }}>Delete</Button>
                  <Button size="sm" onClick={() => setConfirm(null)}>Keep</Button>
                </>
              ) : (
                <>
                  <Button size="sm" onClick={() => setMsg(st().loadDesign(d.id))}>Load</Button>
                  <Button size="sm" onClick={() => { st().setCompare(ax, d.id); setMsg(`Comparing with "${d.name}".`); }}>Compare</Button>
                  <Button size="sm" className="btn--quiet" aria-label={`Delete ${d.name}`} onClick={() => setConfirm(d.id)}>Delete</Button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="designs-menu__files">
        <span className="designs-menu__label">Files</span>
        <Button size="sm" onClick={() => { const { name: n, text } = st().exportDesign(ax); downloadText(`${safeFileName(n)}.json`, text, 'application/json'); }}>Download design</Button>
        <Button size="sm" onClick={() => file.current.click()}>Open design file</Button>
        <input ref={file} type="file" accept=".json,application/json" hidden onChange={upload} />
        <Button size="sm" onClick={() => downloadText(`${ax}-hardpoints.csv`, hardpointCsv(g, ax, HARDPOINTS(ax)), 'text/csv')}>Hardpoints CSV (CAD)</Button>
        <Button size="sm" onClick={() => downloadText(`${ax}-travel-sweep.csv`, sweepCsv(st().models[ax]), 'text/csv')}>Travel sweep CSV</Button>
      </div>
      <div className="designs-menu__files">
        <Button size="sm" icon="reset" onClick={() => { st().resetDesign(ax); setMsg('Back to the default design. Undo puts yours back.'); }}>Default design</Button>
      </div>
      <Message>{msg}</Message>
    </MenuButton>
  );
}

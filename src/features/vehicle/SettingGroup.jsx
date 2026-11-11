// One titled card of settings in the Settings drawer: rows of label / control, then any derived readouts.
// hint sits behind an "i"; swatch is an axle color; tag is a short status at the right of the title; current gives
// the card the accent edge.
import { InfoTip } from '../../components/ui/InfoTip.jsx';
import { Swatch } from '../../components/ui/display.jsx';

export function SettingGroup({ id, title, hint, swatch, tag, current, children }) {
  return (
    <section id={id} className={current ? 'card setting-group setting-group--current' : 'card setting-group'} aria-current={current || undefined}>
      <header className="setting-group__head">
        <h3>{swatch && <Swatch color={swatch} />}{title}</h3>
        {hint && <InfoTip label={title}>{hint}</InfoTip>}
        {tag && <span className="setting-group__tag">{tag}</span>}
      </header>
      {children}
    </section>
  );
}

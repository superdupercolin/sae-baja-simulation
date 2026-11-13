// The Resources page (#resources), laid out as a document: a sidebar of topics (lib/assumptions
// TOPIC_GROUPS) beside the one topic on screen. How to (HowTo: the common jobs, step by step) and Terms (Glossary: what
// each term means, with a picture of it on the car) come first, then one topic per model, from lib/assumptions
// REFERENCE, each with its equations (or definitions, or a table) beside what it assumes, what it leaves out and its
// sources. Every topic keeps its address, #ref-<id>; #resources (and #assumptions, its old name) opens the first.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Bento, PageHeader, Section, Tile } from '../../components/layout/Bento.jsx';
import { Icon } from '../../components/ui/Icon.jsx';
import { Table } from '../../components/ui/Table.jsx';
import { REFERENCE, TOPIC_GROUPS, TOPICS, topicOf } from '../../lib/assumptions.js';
import { cx } from '../../lib/format.js';
import { Glossary } from './Glossary.jsx';
import { HowTo } from './HowTo.jsx';
import { Equation, RichText } from './Tex.jsx';

// Second row of the navbar on this page: its three parts (the sidebar has every topic). Models opens the first model.
const PARTS = [['howto', 'How to'], ['terms', 'Terms'], ['models', 'Models']];
export function ReferenceNav({ hash }) {
  const topic = topicOf(hash), part = topic.id === 'howto' || topic.id === 'terms' ? topic.id : 'models';
  const first = TOPICS.find((t) => t.id !== 'howto' && t.id !== 'terms');
  return (
    <nav className="subnav subnav__links" aria-label="Sections">
      {PARTS.map(([id, label]) => <a key={id} href={`#${id === 'models' ? first.anchor : `ref-${id}`}`} aria-current={id === part ? 'true' : undefined}>{label}</a>)}
    </nav>
  );
}

// The topics: a sidebar beside the topic, or where there is no room for one (a phone, a drawer open) a picker above it.
function TopicNav({ topic }) {
  return (
    <>
      <nav className="glass ref-side" aria-label="Topics">
        {TOPIC_GROUPS.map((g) => (
          <div className="ref-side__group" key={g.id} role="group" aria-labelledby={`ref-group-${g.id}`}>
            <span className="ref-side__title" id={`ref-group-${g.id}`}>{g.title}</span>
            <ul>
              {g.topics.map((t) => <li key={t.id}><a href={`#${t.anchor}`} aria-current={t === topic ? 'page' : undefined}>{t.nav}</a></li>)}
            </ul>
          </div>
        ))}
      </nav>
      <div className="ref-pick">
        <label className="field__label" htmlFor="ref-topic">Topic</label>
        <span className="ctl-wrap ctl-wrap--select">
          <select className="ctl" id="ref-topic" value={topic.id} onChange={(e) => { location.hash = `#ref-${e.target.value}`; }}>
            {TOPIC_GROUPS.map((g) => (
              <optgroup key={g.id} label={g.title}>
                {g.topics.map((t) => <option key={t.id} value={t.id}>{t.nav}</option>)}
              </optgroup>
            ))}
          </select>
        </span>
      </div>
    </>
  );
}

// The topics before and after this one, in the sidebar's order. The first topic's Previous cell stays, empty.
function Pager({ topic }) {
  const i = TOPICS.indexOf(topic), prev = TOPICS[i - 1], next = TOPICS[i + 1];
  return (
    <nav className="ref-pager" aria-label="Previous and next topic">
      {prev ? <a className="ref-pager__link" href={`#${prev.anchor}`}><Icon name="chevronLeft" /><span><small>Previous</small><b>{prev.title}</b></span></a> : <span />}
      {next ? <a className="ref-pager__link ref-pager__link--next" href={`#${next.anchor}`}><span><small>Next</small><b>{next.title}</b></span><Icon name="chevronRight" /></a> : <span />}
    </nav>
  );
}

// Named rows: an equation with what its symbols are, or a term with its definition.
function Rows({ equations, terms }) {
  return (
    <dl className={terms ? 'eqs eqs--terms' : 'eqs'}>
      {equations?.map((e) => (
        <div className="eq" key={e.name}>
          <dt>{e.name}</dt>
          <dd><Equation tex={e.tex} /><p className="eq__where"><RichText text={e.where} /></p></dd>
        </div>
      ))}
      {terms?.map(([term, text]) => (
        <div className="eq" key={term}>
          <dt>{term}</dt>
          <dd><p className="eq__text"><RichText text={text} /></p></dd>
        </div>
      ))}
    </dl>
  );
}

function RefTable({ head, rows }) {
  return (
    <Table className="ref-table">
      <thead><tr>{head.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
      <tbody>
        {rows.map(([name, ...cells]) => (
          <tr key={name}>
            <th scope="row">{name}</th>
            {cells.map((c, i) => <td key={i}>{c || <span className="ref-table__none" aria-label="None">–</span>}</td>)}
          </tr>
        ))}
      </tbody>
    </Table>
  );
}

function NoteList({ title, items }) {
  if (!items?.length) return null;
  return (
    <div>
      <h4>{title}</h4>
      <ul>{items.map((t, i) => <li key={i}><RichText text={t} /></li>)}</ul>
    </div>
  );
}

// One model: its equations (or definitions, or a table) beside what it assumes, leaves out and cites.
function Model({ s }) {
  return (
    <Section id={`ref-${s.id}`} title={s.title} className="ref-topic">
      <p className="ref-lead"><RichText text={s.summary} /></p>
      <Bento>
        <Tile span={7} title={s.terms ? 'Definitions' : s.table ? s.table.title : 'Equations'}>
          {s.table ? <RefTable {...s.table} /> : <Rows equations={s.equations} terms={s.terms} />}
        </Tile>
        <Tile span={5} title="Assumptions and limits" className="ref-notes">
          <NoteList title="Assumes" items={s.assumes} />
          <NoteList title="Not modeled" items={s.omits} />
          <NoteList title="Sources" items={s.sources} />
        </Tile>
      </Bento>
    </Section>
  );
}

// The room an element has: its width, and the height of the window under its top edge with the page scrolled to the
// top (px). Kept up to date as the element or the window changes size (a navbar that wraps moves the element down).
function useRoom(ref) {
  const [room, setRoom] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    const read = () => {
      const r = el.getBoundingClientRect(), width = Math.round(r.width), height = Math.round(window.innerHeight - r.top - window.scrollY);
      setRoom((s) => (s.width === width && s.height === height ? s : { width, height }));
    };
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    window.addEventListener('resize', read);
    return () => { ro.disconnect(); window.removeEventListener('resize', read); };
  }, [ref]);
  return room;
}

// Terms in two columns, the list beside its picture, needs this much of the topic column and of the window under it
// (px): a list wide enough to read, and a picture with a drawing over its caption
const SPLIT_WIDTH = 720, SPLIT_HEIGHT = 460;

// hash: the address, which names the topic (lib/assumptions topicOf). With room for its two columns Terms takes the
// whole window under the navbar (reference-page--fill: nothing scrolls but its list, so its picture stays put and is
// as tall as the window allows), and its pager sits under its list.
export function Notes({ hash }) {
  const topic = topicOf(hash);
  const main = useRef(null);
  const room = useRoom(main);
  const split = topic.id === 'terms' && room.width >= SPLIT_WIDTH && room.height >= SPLIT_HEIGHT;
  const pager = <Pager topic={topic} />;
  // a new topic takes the focus to its title, so a keyboard or screen reader starts there (not on first load)
  const shown = useRef(topic.id);
  useEffect(() => {
    if (shown.current === topic.id) return;
    shown.current = topic.id;
    const h = main.current?.querySelector('h2');
    if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
  }, [topic.id]);
  return (
    <div className={cx('page reference-page', split && 'reference-page--fill')}>
      <PageHeader title="Resources" hint="How to do the common jobs and what each term means, then for each model: its equations, what it assumes, what it leaves out and where its numbers come from." />
      <div className="ref-doc">
        <TopicNav topic={topic} />
        <div className="ref-doc__main" ref={main}>
          {topic.id === 'howto' ? <HowTo /> : topic.id === 'terms' ? <Glossary split={split} footer={pager} /> : <Model s={REFERENCE.find((s) => s.id === topic.id)} />}
          {topic.id !== 'terms' && pager}
        </div>
      </div>
    </div>
  );
}

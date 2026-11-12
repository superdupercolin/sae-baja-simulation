// Math and text of the Assumptions page: LaTeX set by KaTeX (its stylesheet is imported by styles/index.css), and a
// text of lib/assumptions with its sources as links and its $inline math$ set.
import katex from 'katex';
import { textParts } from '../../lib/assumptions.js';

// Each string is set once: the page is static, so the markup is kept for the next visit.
const set = new Map();
function markup(tex, display) {
  const key = (display ? 'd' : 'i') + tex;
  if (!set.has(key)) set.set(key, katex.renderToString(tex, { displayMode: display, throwOnError: false }));
  return set.get(key);
}

// One piece of math. display: set large, as an equation on its own line.
export const Tex = ({ tex, display = false }) => <span className={display ? 'tex tex--display' : 'tex'} dangerouslySetInnerHTML={{ __html: markup(tex, display) }} />;

// An equation of several parts (split where its LaTeX says \qquad), which wrap onto more lines in a narrow tile
// instead of running off its edge.
export function Equation({ tex }) {
  return <div className="eq__math">{tex.split(/\s*\\qquad\s*/).map((part, i) => <Tex key={i} tex={part} display />)}</div>;
}

// One text: a source, [label](url), opens in a new tab; a control's label is bold, a command in code type.
export const RichText = ({ text }) => textParts(text).map((p, i) => (typeof p === 'string' ? p
  : p.tex ? <Tex key={i} tex={p.tex} />
  : p.strong ? <strong key={i}>{p.strong}</strong>
  : p.code ? <code key={i}>{p.code}</code>
  : <a key={i} href={p.href} target="_blank" rel="noreferrer">{p.label}</a>));

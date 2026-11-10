// One assumption's text (lib/assumptions), with each source, [label](url), as a link that opens in a new tab.
import { textParts } from '../../lib/assumptions.js';

export const AssumptionText = ({ text }) => textParts(text).map((p, i) => (typeof p === 'string' ? p : <a key={i} href={p.href} target="_blank" rel="noreferrer">{p.label}</a>));

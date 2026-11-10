// Undo / redo stacks for one design. Pure: every function returns a new history.
// An entry is the design as it was before an edit. `tag` names the edit. With `merge` (ms), a run of small edits
// (a drag, arrow-key nudges, typing into one field) shares one entry: a push with the same tag as the last push,
// within `merge` ms of it, is skipped.
export const HISTORY_MAX = 100;
export const emptyHistory = () => ({ past: [], future: [], tag: null, at: 0 });

export function pushHistory(h, before, { tag = null, now = Date.now(), merge = 0 } = {}) {
  if (merge && tag && h.tag === tag && now - h.at < merge && h.past.length) return { ...h, at: now };
  const past = [...h.past, before];
  if (past.length > HISTORY_MAX) past.shift();
  return { past, future: [], tag, at: now };
}

// Returns { history, design } or null when there is nothing to undo. `current` is the design now.
export function undoHistory(h, current) {
  if (!h.past.length) return null;
  const design = h.past[h.past.length - 1];
  return { design, history: { past: h.past.slice(0, -1), future: [current, ...h.future], tag: null, at: 0 } };
}

export function redoHistory(h, current) {
  if (!h.future.length) return null;
  const [design, ...future] = h.future;
  return { design, history: { past: [...h.past, current], future, tag: null, at: 0 } };
}

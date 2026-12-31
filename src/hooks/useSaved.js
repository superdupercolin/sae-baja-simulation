import { useState } from 'react';
import { loadJSON, saveJSON } from '../lib/format.js';

// A page's own choice, kept in this browser. allowed: the values it may have; anything else saved reads as the first.
export function useSaved(key, allowed) {
  const [value, setValue] = useState(() => {
    const saved = loadJSON(key, null);
    return allowed.includes(saved) ? saved : allowed[0];
  });
  return [value, next => { setValue(next); saveJSON(key, next); }];
}

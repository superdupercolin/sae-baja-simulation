export const DEMO = import.meta.env?.MODE === 'demo';
export const README = 'https://github.com/superdupercolin/sae-baja-simulation#readme';

// Items in lists shared by the full app and the static demo.
export const serverOnly = (...items) => DEMO ? [] : items;

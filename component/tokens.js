// The single source of truth for <verified-tape>'s default palette and type.
// Plain ESM so both the browser component AND a Node-side card renderer
// (e.g. a future og-card generator) can import the same values — this is
// what collapses "colors defined once in JS, once in CSS" down to one place.
export const TOKENS = {
  '--rt-ink': '#26201C',
  '--rt-paper': '#E9DFC9',
  '--rt-muted': '#6b6355',
  '--rt-rule': '#d7ccae',
  '--rt-rule-base': '#9a8f78',
  '--rt-up': '#9DBB72',
  '--rt-up-edge': '#587A40',
  '--rt-down': '#B23A2E',
  '--rt-down-edge': '#B23A2E',
  '--rt-flat': '#C9BD9E',
  '--rt-flat-edge': '#6b6355',
  '--rt-font-mono': '"Special Elite", "Courier New", monospace',
  '--rt-font-display': '"Alfa Slab One", Georgia, serif',
  '--rt-radius': '3px',
  '--rt-band-bg': '#26201C',
  '--rt-band-fg': '#E9DFC9',
};

export const DARK_THEME = {
  '--rt-ink': '#E9DFC9',
  '--rt-paper': '#181410',
  '--rt-muted': '#a49c88',
  '--rt-rule': '#3a332a',
  '--rt-rule-base': '#544a3c',
  '--rt-band-bg': '#0e0b09',
  '--rt-band-fg': '#E9DFC9',
};

// C7 — the closed schema (C1) is the real sanitization mechanism: an OHLC
// float has nowhere to put a symbol. This check covers the two places the
// schema CAN'T help, because they're prose: the record's own free-text
// fields, and the rest of the repository. See SPEC.md §8 and THREAT-MODEL.md
// ("slip a symbol into a free-text field").
const CURRENCY_RE = /[$€£]\s?\d/;
const TICKER_RE = /\b[A-Z]{2,10}(USDT?|USD|PERP|-PERP)\b/;
const IP_RE = /\b\d{1,3}(\.\d{1,3}){3}\b/;
const HOME_PATH_RE = /\/(home|Users)\/[a-z0-9_.\-]+/i;
const SECRET_KEY_RE = /\b(api|secret|access)[_-]?key\b|AKIA[0-9A-Z]{16}|BEGIN [A-Z ]*PRIVATE KEY/i;
const CADENCE_TELL_RE = /\b(hourly|minutely|secondly)\b|\b(marked|updated|sampled)\s+(each|every|per)\s+(hour|minute|second)\b|\bper\s+(hour|minute|second)\b/i;
const PNL_COMPONENT_TELL_RE = /\bfunding\b|\bborrow(ing)?\b|\brebate\b/i;

const FREE_TEXT_PATHS = ['basis.pnl', 'basis.scope', 'basis.note', 'basis.drawdown', 'basis.day_return'];

function get(obj, path) {
  return path.split('.').reduce((o, k) => (o == null ? o : o[k]), obj);
}

/** Scans the record's own free-text fields. */
export function checkSanitizeRecord(record, denylist = []) {
  const findings = [];
  if (!record) return findings;
  for (const path of FREE_TEXT_PATHS) {
    const val = get(record, path);
    if (typeof val !== 'string') continue;
    if (CURRENCY_RE.test(val)) findings.push(mk(path, 'error', 'contains what looks like an absolute currency figure'));
    if (TICKER_RE.test(val)) findings.push(mk(path, 'error', 'contains what looks like a trading pair / ticker'));
    if (IP_RE.test(val)) findings.push(mk(path, 'error', 'contains what looks like an IP address'));
    if (SECRET_KEY_RE.test(val)) findings.push(mk(path, 'error', 'contains what looks like a credential or key'));
    if (CADENCE_TELL_RE.test(val)) findings.push(mk(path, 'warn', 'names a marking cadence ("marked each hour…") — discloses operating tempo; see SPEC.md §8'));
    if (PNL_COMPONENT_TELL_RE.test(val)) findings.push(mk(path, 'warn', 'names a P&L component more specific than realized/unrealized/fees (e.g. "funding") — discloses instrument class; see SPEC.md §8'));
    for (const term of denylist) {
      if (term && val.toLowerCase().includes(term.toLowerCase())) findings.push(mk(path, 'error', `contains a denylisted term ("${term}")`));
    }
  }
  return findings;
}

function mk(path, severity, message) {
  return { id: `C7-${path}`, check: 'C7', severity, message: `SANITIZE-FREETEXT: ${path} ${message}.`, evidence: [] };
}

/**
 * Scans arbitrary repo-tree file contents (paths + text) for leaks unrelated
 * to the record schema — a stray .env, a key in a script, a hostname.
 * @param {Array<{path:string, content:string}>} files
 */
export function checkSanitizeTree(files, denylist = []) {
  const findings = [];
  for (const f of files) {
    if (SECRET_KEY_RE.test(f.content)) findings.push(mkTree(f.path, 'warn', 'contains what looks like a credential or key'));
    if (HOME_PATH_RE.test(f.content)) findings.push(mkTree(f.path, 'warn', 'contains a /home or /Users path — a possible box/host leak'));
    if (IP_RE.test(f.content)) findings.push(mkTree(f.path, 'note', 'contains what looks like an IP address'));
    if (/\.env$/.test(f.path)) findings.push(mkTree(f.path, 'warn', 'is a .env file — should not be committed'));
    for (const term of denylist) {
      if (term && f.content.toLowerCase().includes(term.toLowerCase())) findings.push(mkTree(f.path, 'warn', `contains a denylisted term ("${term}")`));
    }
  }
  return findings;
}

function mkTree(path, severity, message) {
  return { id: `C7-tree-${path}`, check: 'C7', severity, message: `SANITIZE-TREE: ${path} ${message}.`, evidence: [] };
}

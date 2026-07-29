// A hand-rolled validator for record.v1 and amendments.v1 — deliberately not
// a general JSON-Schema engine. The closed-allow-list rule (SPEC.md §3) is
// the actual sanitization mechanism: an unrecognized key is a conformance
// failure, not a warning. This file must stay in lockstep with
// spec/record.v1.schema.json / spec/amendments.v1.schema.json, which are the
// normative documents; this is a fast, dependency-free, hand-auditable
// implementation of the same rules for use in both Node and the browser.

import { within, tolerance, inferDecimals, isSortedUnique } from './canon.js';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_RE = /^\d{4}-\d{2}$/;

function err(errors, path, message) {
  errors.push({ path, message });
}

function checkKeys(obj, allowed, path, errors) {
  for (const k of Object.keys(obj)) {
    if (!allowed.has(k)) err(errors, path, `unknown field "${k}" — record.v1 is a closed schema; remove it or it does not conform`);
  }
}

const BASIS_KEYS = new Set(['pnl', 'scope', 'returns', 'drawdown', 'day_return', 'note']);
const SUMMARY_KEYS = new Set(['cumulative_return_pct', 'max_drawdown_pct', 'sharpe', 'best_day_pct', 'worst_day_pct']);
const CANDLE_KEYS = new Set(['date', 'open', 'high', 'low', 'close', 'value']);
const MONTH_KEYS = new Set(['month', 'return_pct']);
const DATA_QUALITY_KEYS = new Set(['realized_reconciles']);
const RECORD_KEYS = new Set([
  'spec', 'generated_at', 'since', 'as_of', 'days_live', 'published_since',
  'basis', 'summary', 'equity_curve', 'monthly_returns_pct', 'data_quality', 'amendments_url',
]);
const NO_DATA_KEYS = new Set(['spec', 'generated_at', 'status', 'note']);

/** @returns {{valid: boolean, errors: Array<{path:string,message:string}>}} */
export function validateRecord(obj) {
  const errors = [];
  if (typeof obj !== 'object' || obj === null || Array.isArray(obj)) {
    return { valid: false, errors: [{ path: '', message: 'record must be a JSON object' }] };
  }

  if (obj.spec !== 'record.v1') err(errors, 'spec', 'must be exactly "record.v1"');

  if (obj.status !== undefined) {
    // no_data shape
    checkKeys(obj, NO_DATA_KEYS, '', errors);
    if (obj.status !== 'no_data') err(errors, 'status', 'must be "no_data" if present');
    if (typeof obj.generated_at !== 'string') err(errors, 'generated_at', 'required, ISO 8601 datetime string');
    return { valid: errors.length === 0, errors };
  }

  checkKeys(obj, RECORD_KEYS, '', errors);
  // 'spec' is checked explicitly above (covers both "missing" and "wrong value" via !== 'record.v1');
  // don't re-report it here too.
  for (const req of ['generated_at', 'since', 'as_of', 'days_live', 'basis', 'summary', 'equity_curve', 'data_quality']) {
    if (obj[req] === undefined) err(errors, req, 'required field missing');
  }
  if (typeof obj.generated_at !== 'string') err(errors, 'generated_at', 'must be an ISO 8601 datetime string');
  if (typeof obj.since !== 'string' || !DATE_RE.test(obj.since)) err(errors, 'since', 'must be an ISO 8601 date (YYYY-MM-DD)');
  if (typeof obj.as_of !== 'string' || !DATE_RE.test(obj.as_of)) err(errors, 'as_of', 'must be an ISO 8601 date (YYYY-MM-DD)');
  if (!Number.isInteger(obj.days_live) || obj.days_live < 1) err(errors, 'days_live', 'must be a positive integer');
  if (obj.published_since !== undefined && (typeof obj.published_since !== 'string' || !DATE_RE.test(obj.published_since))) {
    err(errors, 'published_since', 'must be an ISO 8601 date (YYYY-MM-DD)');
  }
  if (obj.amendments_url !== undefined && typeof obj.amendments_url !== 'string') err(errors, 'amendments_url', 'must be a string');

  // basis
  if (obj.basis && typeof obj.basis === 'object') {
    checkKeys(obj.basis, BASIS_KEYS, 'basis', errors);
    for (const req of ['pnl', 'scope', 'returns']) {
      if (typeof obj.basis[req] !== 'string') err(errors, `basis.${req}`, 'required string field missing');
    }
    if (obj.basis.drawdown !== undefined && !['close', 'high'].includes(obj.basis.drawdown)) {
      err(errors, 'basis.drawdown', 'must be "close" or "high" if present');
    }
    if (obj.basis.day_return !== undefined && !['percent', 'index_points'].includes(obj.basis.day_return)) {
      err(errors, 'basis.day_return', 'must be "percent" or "index_points" if present');
    }
  } else if (obj.basis !== undefined) {
    err(errors, 'basis', 'must be an object');
  }

  // summary
  if (obj.summary && typeof obj.summary === 'object') {
    checkKeys(obj.summary, SUMMARY_KEYS, 'summary', errors);
    for (const req of ['cumulative_return_pct', 'max_drawdown_pct', 'sharpe', 'best_day_pct', 'worst_day_pct']) {
      const v = obj.summary[req];
      if (v !== null && typeof v !== 'number') err(errors, `summary.${req}`, 'required field missing (number or null)');
    }
    if (typeof obj.summary.max_drawdown_pct === 'number' && obj.summary.max_drawdown_pct > 0) {
      err(errors, 'summary.max_drawdown_pct', 'must be <= 0');
    }
    if (typeof obj.summary.worst_day_pct === 'number' && obj.summary.worst_day_pct > 0) {
      err(errors, 'summary.worst_day_pct', 'must be <= 0');
    }
  } else if (obj.summary !== undefined) {
    err(errors, 'summary', 'must be an object');
  }

  // equity_curve
  if (Array.isArray(obj.equity_curve)) {
    if (obj.equity_curve.length < 1) err(errors, 'equity_curve', 'must have at least one candle');
    const dates = [];
    obj.equity_curve.forEach((c, i) => {
      const p = `equity_curve[${i}]`;
      if (typeof c !== 'object' || c === null) { err(errors, p, 'must be an object'); return; }
      checkKeys(c, CANDLE_KEYS, p, errors);
      for (const req of ['date', 'open', 'high', 'low', 'close', 'value']) {
        if (c[req] === undefined) err(errors, `${p}.${req}`, 'required field missing');
      }
      if (typeof c.date !== 'string' || !DATE_RE.test(c.date)) err(errors, `${p}.date`, 'must be an ISO 8601 date');
      else dates.push(c.date);
      for (const k of ['open', 'high', 'low', 'close', 'value']) {
        if (typeof c[k] !== 'number' || !(c[k] > 0)) err(errors, `${p}.${k}`, 'must be a positive number');
      }
      if (typeof c.open === 'number' && typeof c.high === 'number' && typeof c.low === 'number' && typeof c.close === 'number') {
        const tau = tolerance(inferDecimals([c.open, c.high, c.low, c.close]));
        if (c.low > Math.min(c.open, c.close) + tau) err(errors, `${p}.low`, 'must be <= min(open, close)');
        if (c.high < Math.max(c.open, c.close) - tau) err(errors, `${p}.high`, 'must be >= max(open, close)');
      }
      if (typeof c.close === 'number' && typeof c.value === 'number') {
        const tau = tolerance(inferDecimals([c.close, c.value]));
        if (!within(c.close, c.value, tau)) err(errors, `${p}.value`, 'must equal close');
      }
    });
    if (!isSortedUnique(dates)) err(errors, 'equity_curve', 'dates must be strictly increasing and unique');
    if (dates.length && obj.since !== dates[0]) err(errors, 'since', `must equal equity_curve[0].date ("${dates[0]}")`);
    if (dates.length && obj.as_of !== dates[dates.length - 1]) err(errors, 'as_of', `must equal equity_curve[-1].date ("${dates[dates.length - 1]}")`);
    if (obj.days_live !== obj.equity_curve.length) err(errors, 'days_live', `must equal equity_curve.length (${obj.equity_curve.length})`);
    if (obj.equity_curve[0] && typeof obj.equity_curve[0].open === 'number') {
      const tau = tolerance(inferDecimals([obj.equity_curve[0].open]));
      if (!within(obj.equity_curve[0].open, 100, Math.max(tau, 1e-6))) err(errors, 'equity_curve[0].open', 'must equal the index base, 100');
    }
  } else {
    err(errors, 'equity_curve', 'required array field missing');
  }

  // monthly_returns_pct (optional, non-normative)
  if (obj.monthly_returns_pct !== undefined) {
    if (!Array.isArray(obj.monthly_returns_pct)) err(errors, 'monthly_returns_pct', 'must be an array');
    else obj.monthly_returns_pct.forEach((m, i) => {
      const p = `monthly_returns_pct[${i}]`;
      if (typeof m !== 'object' || m === null) { err(errors, p, 'must be an object'); return; }
      checkKeys(m, MONTH_KEYS, p, errors);
      if (typeof m.month !== 'string' || !MONTH_RE.test(m.month)) err(errors, `${p}.month`, 'must be "YYYY-MM"');
      if (m.return_pct !== null && typeof m.return_pct !== 'number') err(errors, `${p}.return_pct`, 'must be a number or null');
    });
  }

  // data_quality
  if (obj.data_quality && typeof obj.data_quality === 'object') {
    checkKeys(obj.data_quality, DATA_QUALITY_KEYS, 'data_quality', errors);
    if (typeof obj.data_quality.realized_reconciles !== 'boolean') {
      err(errors, 'data_quality.realized_reconciles', 'required boolean field missing');
    }
  } else if (obj.data_quality !== undefined) {
    err(errors, 'data_quality', 'must be an object');
  }

  return { valid: errors.length === 0, errors };
}

const AMENDMENT_TYPES = new Set(['backfill', 'trim', 'rebase', 'rescale', 'correction', 'schema']);
const AMENDMENT_KEYS = new Set(['date', 'commit', 'type', 'affects', 'summary', 'reason', 'link']);
const AFFECTS_KEYS = new Set(['from', 'to']);
const AMENDMENTS_TOP_KEYS = new Set(['spec', 'record', 'note', 'amendments']);
const COMMIT_RE = /^[0-9a-f]{7,40}$/;

export function validateAmendments(obj) {
  const errors = [];
  if (typeof obj !== 'object' || obj === null) return { valid: false, errors: [{ path: '', message: 'must be a JSON object' }] };
  checkKeys(obj, AMENDMENTS_TOP_KEYS, '', errors);
  if (obj.spec !== 'amendments.v1') err(errors, 'spec', 'must be exactly "amendments.v1"');
  if (typeof obj.record !== 'string') err(errors, 'record', 'required string field missing');
  if (!Array.isArray(obj.amendments)) {
    err(errors, 'amendments', 'required array field missing');
    return { valid: errors.length === 0, errors };
  }
  obj.amendments.forEach((a, i) => {
    const p = `amendments[${i}]`;
    if (typeof a !== 'object' || a === null) { err(errors, p, 'must be an object'); return; }
    checkKeys(a, AMENDMENT_KEYS, p, errors);
    if (typeof a.date !== 'string' || !DATE_RE.test(a.date)) err(errors, `${p}.date`, 'must be an ISO 8601 date');
    if (typeof a.commit !== 'string' || !COMMIT_RE.test(a.commit)) err(errors, `${p}.commit`, 'must be a 7-40 char hex commit SHA');
    if (!AMENDMENT_TYPES.has(a.type)) err(errors, `${p}.type`, `must be one of ${[...AMENDMENT_TYPES].join('|')}`);
    if (a.affects && typeof a.affects === 'object') {
      checkKeys(a.affects, AFFECTS_KEYS, `${p}.affects`, errors);
      if (typeof a.affects.from !== 'string' || !DATE_RE.test(a.affects.from)) err(errors, `${p}.affects.from`, 'must be an ISO 8601 date');
      if (typeof a.affects.to !== 'string' || !DATE_RE.test(a.affects.to)) err(errors, `${p}.affects.to`, 'must be an ISO 8601 date');
    } else {
      err(errors, `${p}.affects`, 'required object field missing');
    }
    if (typeof a.summary !== 'string') err(errors, `${p}.summary`, 'required string field missing');
    if (typeof a.reason !== 'string') err(errors, `${p}.reason`, 'required string field missing');
  });
  return { valid: errors.length === 0, errors };
}

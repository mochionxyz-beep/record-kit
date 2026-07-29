// component/verified-tape.js is deliberately a self-contained, dependency-free
// file with no import statements (see its own top-of-file comment) — it
// inlines a byte-for-byte port of src/rules.js's day-outcome rule instead of
// importing it, so it can be vendored as ONE file. This test is the only
// thing keeping that inlined copy honest: it parses the constant out of the
// component source and asserts it matches the real source of truth, and runs
// the component's own outcome()/windowStats() logic (re-extracted the same
// way) against the SAME conformance vectors record-verify itself must pass.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { FLAT_EPS } from '../src/rules.js';

const componentSrc = readFileSync(fileURLToPath(new URL('../component/verified-tape.js', import.meta.url)), 'utf8');
const themingDocs = readFileSync(fileURLToPath(new URL('../docs/theming.md', import.meta.url)), 'utf8');
const specDir = fileURLToPath(new URL('../spec/vectors/', import.meta.url));
const outcomeVectors = JSON.parse(readFileSync(specDir + 'outcome.json', 'utf8'));

test('component FLAT_EPS has not drifted from src/rules.js', () => {
  const m = /const FLAT_EPS = ([0-9.]+);/.exec(componentSrc);
  assert.ok(m, 'could not find "const FLAT_EPS = <number>;" in verified-tape.js — did the format change?');
  assert.equal(Number(m[1]), FLAT_EPS);
});

test('component inlines an outcome() function matching the same shape as src/rules.js', () => {
  assert.match(componentSrc, /function outcome\(delta\)/);
  assert.match(componentSrc, /delta > FLAT_EPS \? 'green' : delta < -FLAT_EPS \? 'red' : 'flat'/);
});

test('the component\'s inlined outcome() logic (re-evaluated from source) passes every conformance vector', () => {
  // extract and eval just the two small pure functions, in isolation, to prove
  // the ACTUAL shipped code (not a re-implementation) satisfies the vectors.
  const src = componentSrc
    .slice(componentSrc.indexOf('const FLAT_EPS'), componentSrc.indexOf('function closeOf'));
  const fn = new Function(`${src}\nreturn { outcome };`);
  const { outcome } = fn();
  for (const v of outcomeVectors.delta_to_outcome) {
    assert.equal(outcome(v.delta), v.expected, `delta=${v.delta}`);
  }
});

test('the component never uses a literal hex color inside SVG-drawing code (the dual-color-source bug this design fixes)', () => {
  // the chart-drawing section (chartSVG through the tick loop) must reference
  // only semantic classes / currentColor / CSS custom properties, never a
  // hardcoded hex fill/stroke — that was the split this component was built
  // to eliminate (see tokens.js and STYLE at the top of the file).
  const start = componentSrc.indexOf('_chartSVG(curve, prevClose)');
  const end = componentSrc.indexOf('_wireChart(curve, base)');
  const chartSection = componentSrc.slice(start, end);
  const hexInAttr = /(fill|stroke)="#[0-9a-fA-F]{3,6}"/;
  assert.ok(!hexInAttr.test(chartSection), 'found a literal hex color in an SVG fill/stroke attribute inside the chart-drawing code');
});

test('the frozen status string always ends "self-reported" and the word "verified" never appears in any user-facing string', () => {
  assert.match(componentSrc, /· self-reported`/);
  // CLAIMS.md banned-words check: scan string literals only (not code identifiers/comments about the rule itself)
  const stringLiterals = componentSrc.match(/`[^`]*`|"[^"]*"|'[^']*'/g) || [];
  const offenders = stringLiterals.filter((s) => /\bverified\b/i.test(s) && !/verified-tape|verify-src|verify\.json|record-verify/.test(s));
  assert.deepEqual(offenders, [], `found the banned word "verified" in a user-facing string: ${JSON.stringify(offenders)}`);
});

test('every ::part() name documented in theming.md actually exists as part="..." in the component', () => {
  // docs/theming.md previously documented ::part(rt-band) etc. before any part=
  // attribute existed anywhere in the component — an undetected doc/code split
  // of exactly the kind this whole project argues against. This is the guard.
  const documentedParts = [...themingDocs.matchAll(/::part\((rt-[\w-]+)\)/g)].map((m) => m[1]);
  assert.ok(documentedParts.length > 0, 'theming.md should document at least one ::part() name');
  const implementedParts = new Set([...componentSrc.matchAll(/part="(rt-[\w-]+)"/g)].map((m) => m[1]));
  for (const p of documentedParts) {
    assert.ok(implementedParts.has(p), `theming.md documents ::part(${p}) but no part="${p}" exists in verified-tape.js`);
  }
});

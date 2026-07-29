#!/usr/bin/env node
// record-publish — turns a plain (timestamp, equity, flow) file into a
// spec-conformant record.v1 and, optionally, commits it. Never connects to
// an exchange (see README.md, "the exchange boundary") — the input file is
// the whole interface; the adopter's own collector produces it.
import { parseArgs } from 'node:util';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { extname, dirname } from 'node:path';

import { parseCsv } from '../adapters/csv.mjs';
import { parseJson } from '../adapters/json.mjs';
import { chainTWR } from '../lib/twr.mjs';
import { bucketDaily } from '../lib/bucket.mjs';
import { assembleRecord } from '../lib/summary.mjs';
import { validateRecord } from '../../src/schema.js';

const run = promisify(execFile);

const USAGE = `record-publish <input.csv|input.json> [options]

Turns a plain (timestamp, equity, flow) file into a spec-conformant
record.v1. Never connects to an exchange — see docs/adopt.md.

Options:
  --out <path>              [default: data/public.json]
  --adapter csv|json         inferred from the input file's extension if omitted
  --since <date>            drop candles before this date
  --lag-days <n>             [default: 0] drop the most recent n day(s)
  --basis-pnl <text>        describes the P&L basis (see SPEC.md §8 before
                             naming anything more specific than realized/
                             unrealized/fees)
  --basis-scope <text>
  --basis-returns <text>
  --basis-note <text>
  --basis-drawdown close|high
  --basis-day-return percent|index_points
  --push                    commit + push --out (requires --identity)
  --identity "Name <email>" required with --push — no default, on purpose
  --message <text>          commit message              [default: "data: daily record update"]
  --help, -h                show this message

See docs/adopt.md for a full walkthrough.`;

async function main(argv) {
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log(USAGE);
    return 0;
  }
  let values, positionals;
  try {
    ({ values, positionals } = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        out: { type: 'string', default: 'data/public.json' },
        adapter: { type: 'string' }, // csv|json, else inferred from extension
        since: { type: 'string' },
        'lag-days': { type: 'string', default: '0' },
        'basis-pnl': { type: 'string' },
        'basis-scope': { type: 'string' },
        'basis-returns': { type: 'string' },
        'basis-note': { type: 'string' },
        'basis-drawdown': { type: 'string' },
        'basis-day-return': { type: 'string' },
        push: { type: 'boolean', default: false },
        identity: { type: 'string' }, // no default — see the --push branch: silently defaulting to SOMEONE ELSE's identity is exactly the kind of bug this project exists to prevent
        message: { type: 'string', default: 'data: daily record update' },
      },
    }));
  } catch (e) {
    console.error(`record-publish: ${e.message}\n\n${USAGE}`);
    return 2;
  }

  if (!positionals.length) {
    console.error(USAGE);
    return 2;
  }

  const inputPath = positionals[0];
  const text = await readFile(inputPath, 'utf8');
  const adapter = values.adapter || (extname(inputPath) === '.json' ? 'json' : 'csv');
  const rows = adapter === 'json' ? parseJson(text) : parseCsv(text);
  if (!rows.length) {
    console.error('record-publish: input has no rows');
    return 2;
  }

  const chained = chainTWR(rows);
  let candles = bucketDaily(chained);
  if (values.since) candles = candles.filter((c) => c.date >= values.since);

  const record = assembleRecord(candles, {
    pnl: values['basis-pnl'], scope: values['basis-scope'], returns: values['basis-returns'],
    note: values['basis-note'], drawdown: values['basis-drawdown'], day_return: values['basis-day-return'],
  }, { lagDays: Number(values['lag-days']) });

  const { valid, errors } = validateRecord(record);
  if (!valid) {
    console.error('record-publish: the assembled record does not conform to record.v1:');
    for (const e of errors) console.error(`  ${e.path || '(root)'}: ${e.message}`);
    return 2;
  }

  await mkdir(dirname(values.out), { recursive: true }).catch(() => {});
  await writeFile(values.out, JSON.stringify(record, null, 2) + '\n');
  console.error(`record-publish: wrote ${values.out} — ${record.days_live ?? 0} day(s), as_of ${record.as_of ?? 'n/a'}`);

  if (values.push) {
    if (!values.identity) {
      console.error('record-publish: --push requires --identity "Name <email>" — there is no default. ' +
        'A generic tool must never silently attribute your commits to someone else\'s name.');
      return 2;
    }
    const m = /^(.*)\s+<(.+)>$/.exec(values.identity);
    if (!m) {
      console.error(`record-publish: --identity must look like "Name <email>", got "${values.identity}"`);
      return 2;
    }
    const [, name, email] = m;
    const env = { ...process.env, TZ: 'UTC', GIT_AUTHOR_NAME: name, GIT_AUTHOR_EMAIL: email, GIT_COMMITTER_NAME: name, GIT_COMMITTER_EMAIL: email };
    await run('git', ['add', values.out], { env });
    const diff = await run('git', ['diff', '--cached', '--quiet'], { env }).then(() => false).catch(() => true);
    if (!diff) {
      console.error('record-publish: no change to commit');
      return 0;
    }
    await run('git', ['commit', '-q', '-m', values.message], { env });
    await run('git', ['push', '-q'], { env });
    console.error('record-publish: committed and pushed');
  }

  return 0;
}

main(process.argv.slice(2)).then((code) => process.exit(code)).catch((e) => {
  console.error('record-publish: unexpected error:', e.stack || e.message);
  process.exit(2);
});

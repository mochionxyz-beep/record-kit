// Parses a JSON array of {timestamp, equity, flow?} into the same row shape as csv.mjs.
export function parseJson(text) {
  const data = JSON.parse(text);
  if (!Array.isArray(data)) throw new Error('json adapter: expected a top-level array of {timestamp, equity, flow?}');
  const rows = data.map((r) => {
    const timestamp = new Date(r.timestamp);
    if (isNaN(timestamp.getTime())) throw new Error(`json: unparseable timestamp "${r.timestamp}"`);
    if (!isFinite(r.equity) || r.equity <= 0) throw new Error(`json: invalid equity "${r.equity}" at ${r.timestamp}`);
    return { timestamp, equity: Number(r.equity), flow: r.flow != null ? Number(r.flow) : 0 };
  });
  return rows.sort((a, b) => a.timestamp - b.timestamp);
}

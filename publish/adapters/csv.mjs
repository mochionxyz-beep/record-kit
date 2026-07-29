// Parses `timestamp,equity,flow` rows (header optional, flow optional -> 0).
export function parseCsv(text) {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const rows = [];
  for (const line of lines) {
    const parts = line.split(',').map((p) => p.trim());
    if (parts[0].toLowerCase() === 'timestamp') continue; // skip a header row
    const [ts, equity, flow] = parts;
    const timestamp = new Date(ts);
    if (isNaN(timestamp.getTime())) throw new Error(`csv: unparseable timestamp "${ts}"`);
    const equityNum = Number(equity);
    if (!isFinite(equityNum) || equityNum <= 0) throw new Error(`csv: invalid equity "${equity}" at ${ts}`);
    rows.push({ timestamp, equity: equityNum, flow: flow != null && flow !== '' ? Number(flow) : 0 });
  }
  return rows.sort((a, b) => a.timestamp - b.timestamp);
}

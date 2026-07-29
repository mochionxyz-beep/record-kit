// Flow-adjusted time-weighted return. Without this, a deposit reads as a
// spectacular winning day and a withdrawal reads as a crash — every real
// adopter hits this within weeks of using raw equity deltas. See SPEC.md §5.
//
// Model: each row is (timestamp, equity, flow) where `flow` is the signed
// cash flow (deposit positive, withdrawal negative) that occurred AT that
// timestamp, and `equity` is measured AFTER that flow was applied. The
// sub-period return excludes the flow's own effect:
//
//   r_i = (equity_i - flow_i) / equity_{i-1} - 1
//
// Cumulative growth is the chain-link product of (1 + r_i). The first row
// establishes the base (index 100) and contributes no return of its own —
// it IS the initial capital, not a period against a prior one.

/**
 * @param {Array<{timestamp: Date, equity: number, flow: number}>} rows sorted ascending by timestamp
 * @returns {Array<{timestamp: Date, index: number, rawEquity: number, flow: number}>}
 */
export function chainTWR(rows) {
  if (!rows.length) return [];
  const out = [{ timestamp: rows[0].timestamp, index: 100, rawEquity: rows[0].equity, flow: rows[0].flow || 0 }];
  let index = 100;
  for (let i = 1; i < rows.length; i++) {
    const prev = rows[i - 1];
    const cur = rows[i];
    const flow = cur.flow || 0;
    const preFlowEquity = cur.equity - flow;
    if (prev.equity <= 0) throw new Error(`chainTWR: non-positive equity (${prev.equity}) at ${prev.timestamp.toISOString()} — cannot compute a return from it`);
    const r = preFlowEquity / prev.equity - 1;
    index = index * (1 + r);
    out.push({ timestamp: cur.timestamp, index, rawEquity: cur.equity, flow });
  }
  return out;
}

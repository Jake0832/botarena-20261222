// replay-log.js — deterministic seed, duel-log hash, JSON export / import.
// Same seed + same two bots always produce the same log and the same hash.

export function hashSeedToInt(seed) {
  const text = String(seed);
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function makeSeededRng(seed) {
  let state = hashSeedToInt(seed) || 1;
  return function nextRandom() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// cyrb53-style hash of the canonical log JSON, shown as 12 hex chars.
export function hashDuelLog(log) {
  const text = canonicalLogText(log);
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const hex = (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
  return hex.slice(0, 12);
}

export function canonicalLogText(log) {
  return JSON.stringify({
    seed: log.seed,
    botA: log.botA,
    botB: log.botB,
    orders: log.orders,
    legs: log.legs.map((leg) => ({
      seatA: leg.seatA,
      seatB: leg.seatB,
      rows: leg.rows.map((r) => [r.bidA, r.bidB, r.winnerSeat, r.profit]),
    })),
    totals: log.totals,
    winner: log.winner,
  });
}

export function exportDuelLogJson(log) {
  return JSON.stringify({ app: 'BotArena', version: 1, hash: hashDuelLog(log), log }, null, 2);
}

export function importDuelLogJson(text) {
  const parsed = JSON.parse(text);
  const log = parsed && parsed.log ? parsed.log : parsed;
  if (!log || !Array.isArray(log.orders) || log.orders.length !== 30 || !Array.isArray(log.legs)) {
    throw new Error('Not a BotArena duel log: expected 30 orders and 2 legs.');
  }
  if (parsed.hash && parsed.hash !== hashDuelLog(log)) {
    throw new Error('Hash mismatch: this log was edited after export.');
  }
  return log;
}

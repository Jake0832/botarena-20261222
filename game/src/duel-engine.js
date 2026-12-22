// duel-engine.js — the sealed-bid duel engine. Every screen is driven by
// runDuel(); nothing is hard-coded. Rules: 30 orders (size 1-5, ceiling
// 8-28), 24 capacity per bot per leg, cost 3/unit, a bid is valid only if
// cost < bid <= ceiling with enough capacity, lowest valid bid wins, ties
// go to Seat A (fixed seat priority), winner spends capacity and earns
// bid - cost, no valid bid = order to nobody. The same order sequence is
// played twice with seats swapped; higher total wins, equal totals draw.

import { BUILT_IN_BOTS, ORDERS_PER_DUEL, START_CAPACITY, isValidBid, orderCost } from './bot-interface.js';
import { hashDuelLog, makeSeededRng } from './replay-log.js';

export function generateOrders(seed) {
  const rng = makeSeededRng('botarena-orders:' + seed);
  return Array.from({ length: ORDERS_PER_DUEL }, (_, index) => ({
    index,
    size: 1 + Math.floor(rng() * 5),
    ceiling: 8 + Math.floor(rng() * 21),
  }));
}

export function explainBid(bid, order, capacityLeft) {
  if (bid === null || bid === undefined) return 'pass';
  if (!Number.isInteger(bid)) return 'invalid: not an integer';
  if (capacityLeft < order.size) return 'invalid: not enough capacity';
  if (bid <= orderCost(order)) return 'invalid: at/below cost';
  if (bid > order.ceiling) return 'invalid: above ceiling';
  return 'valid';
}

export function explainOrder(row) {
  const a = explainBid(row.bidA, row.order, row.capacityAbefore);
  const b = explainBid(row.bidB, row.order, row.capacityBbefore);
  if (row.winnerSeat === null) return 'No valid bid — order goes to nobody.';
  const winnerName = row.winnerSeat === 'A' ? row.seatAName : row.seatBName;
  const winBid = row.winnerSeat === 'A' ? row.bidA : row.bidB;
  const loseBid = row.winnerSeat === 'A' ? row.bidB : row.bidA;
  const loseWhy = row.winnerSeat === 'A' ? b : a;
  if (loseWhy !== 'valid') {
    return `${winnerName} wins with ${winBid} — the only valid bid (opponent: ${loseWhy}). Profit +${row.profit}.`;
  }
  if (winBid === loseBid) {
    return `Tie at ${winBid} → Seat A priority: ${winnerName} wins. Profit +${row.profit}.`;
  }
  return `${winnerName} wins: lower bid ${winBid} beats ${loseBid}. Profit +${row.profit}.`;
}

function runLeg(orders, botSeatA, botSeatB, legIndex, scoreBefore) {
  let capacityA = START_CAPACITY;
  let capacityB = START_CAPACITY;
  let scoreA = scoreBefore[botSeatA.id] || 0;
  let scoreB = scoreBefore[botSeatB.id] || 0;
  const rows = [];
  orders.forEach((order, i) => {
    const historyFor = (mine) => rows.map((r) => ({
      order: r.order,
      myBid: mine === 'A' ? r.bidA : r.bidB,
      oppBid: mine === 'A' ? r.bidB : r.bidA,
      winnerSeat: r.winnerSeat,
    }));
    const stateA = {
      order, ordersLeft: orders.length - i, capacityLeft: capacityA,
      myScore: scoreA, oppScore: scoreB, seat: 'A', history: historyFor('A'),
    };
    const stateB = {
      order, ordersLeft: orders.length - i, capacityLeft: capacityB,
      myScore: scoreB, oppScore: scoreA, seat: 'B', history: historyFor('B'),
    };
    const bidA = botSeatA.bid(stateA);
    const bidB = botSeatB.bid(stateB);
    const validA = isValidBid(bidA, order, capacityA);
    const validB = isValidBid(bidB, order, capacityB);
    let winnerSeat = null;
    if (validA && validB) winnerSeat = bidA <= bidB ? 'A' : 'B'; // tie → Seat A priority
    else if (validA) winnerSeat = 'A';
    else if (validB) winnerSeat = 'B';
    const capacityAbefore = capacityA;
    const capacityBbefore = capacityB;
    let profit = 0;
    if (winnerSeat === 'A') { capacityA -= order.size; profit = bidA - orderCost(order); scoreA += profit; }
    if (winnerSeat === 'B') { capacityB -= order.size; profit = bidB - orderCost(order); scoreB += profit; }
    rows.push({
      leg: legIndex, order, bidA, bidB, validA, validB, winnerSeat, profit,
      seatAName: botSeatA.name, seatBName: botSeatB.name,
      capacityAbefore, capacityBbefore, capacityA, capacityB, scoreA, scoreB,
    });
  });
  return { seatA: botSeatA.id, seatB: botSeatB.id, seatAName: botSeatA.name, seatBName: botSeatB.name, rows, scoreA, scoreB };
}

// runDuel(botA, botB, seed): leg 1 botA in Seat A, leg 2 seats swapped,
// capacity reset to 24 each leg, same 30 orders both legs.
export function runDuel(botA, botB, seed) {
  if (botA.id === botB.id) botB = { ...botB, id: botB.id + '-mirror', name: botB.name + ' (mirror)' };
  const orders = generateOrders(seed);
  const leg1 = runLeg(orders, botA, botB, 0, {});
  const leg2 = runLeg(orders, botB, botA, 1, { [botA.id]: leg1.scoreA, [botB.id]: leg1.scoreB });
  const totalA = leg1.scoreA + (leg2.scoreB - leg1.scoreA);
  const totalB = leg1.scoreB + (leg2.scoreA - leg1.scoreB);
  const log = {
    seed: String(seed), botA: botA.id, botB: botB.id,
    botAName: botA.name, botBName: botB.name,
    orders, legs: [leg1, leg2],
    totals: { [botA.id]: totalA, [botB.id]: totalB },
    winner: totalA === totalB ? 'draw' : totalA > totalB ? botA.id : botB.id,
  };
  log.hash = hashDuelLog(log);
  return log;
}

// Round-robin: every pair meets in one duel = both seat orders (2 legs).
export function runRoundRobin(seedBase = 7000) {
  const table = new Map(BUILT_IN_BOTS.map((bot) => [bot.id, {
    bot, played: 0, wins: 0, draws: 0, losses: 0, leaguePoints: 0, scoreFor: 0,
  }]));
  const duels = [];
  let pair = 0;
  for (let i = 0; i < BUILT_IN_BOTS.length; i++) {
    for (let j = i + 1; j < BUILT_IN_BOTS.length; j++) {
      const a = BUILT_IN_BOTS[i];
      const b = BUILT_IN_BOTS[j];
      const log = runDuel(a, b, seedBase + pair * 37);
      pair++;
      duels.push(log);
      const rowA = table.get(a.id);
      const rowB = table.get(b.id);
      rowA.played++; rowB.played++;
      rowA.scoreFor += log.totals[a.id];
      rowB.scoreFor += log.totals[b.id];
      if (log.winner === 'draw') {
        rowA.draws++; rowB.draws++; rowA.leaguePoints += 1; rowB.leaguePoints += 1;
      } else if (log.winner === a.id) {
        rowA.wins++; rowB.losses++; rowA.leaguePoints += 3;
      } else {
        rowB.wins++; rowA.losses++; rowB.leaguePoints += 3;
      }
    }
  }
  const standings = [...table.values()]
    .map((row) => ({ ...row, avgScore: row.scoreFor / row.played }))
    .sort((x, y) => y.leaguePoints - x.leaguePoints || y.avgScore - x.avgScore);
  return { standings, duels };
}

// Version comparison: version X and version Y face the SAME three opponents
// on the SAME seeds; changedOrders lists every order whose outcome for the
// version bot flipped (won / lost / nobody) between X and Y.
export function compareBotVersions(versionX, versionY, opponents, seeds) {
  const perOpponent = [];
  const changedOrders = [];
  let totalsX = { wins: 0, draws: 0, losses: 0, score: 0 };
  let totalsY = { wins: 0, draws: 0, losses: 0, score: 0 };
  for (const opponent of opponents) {
    let scoreX = 0;
    let scoreY = 0;
    let recordX = '0-0-0';
    let recordY = '0-0-0';
    const tally = (log, version) => {
      const mine = log.totals[version.id];
      const theirs = log.totals[opponent.id];
      return mine > theirs ? 'W' : mine < theirs ? 'L' : 'D';
    };
    const counts = { X: { W: 0, D: 0, L: 0 }, Y: { W: 0, D: 0, L: 0 } };
    for (const seed of seeds) {
      const logX = runDuel(versionX, opponent, seed);
      const logY = runDuel(versionY, opponent, seed);
      scoreX += logX.totals[versionX.id];
      scoreY += logY.totals[versionY.id];
      counts.X[tally(logX, versionX)]++;
      counts.Y[tally(logY, versionY)]++;
      for (let leg = 0; leg < 2; leg++) {
        for (let i = 0; i < ORDERS_PER_DUEL; i++) {
          const rx = logX.legs[leg].rows[i];
          const ry = logY.legs[leg].rows[i];
          const outcome = (log, row, versionId) => {
            if (row.winnerSeat === null) return 'nobody';
            const winnerId = row.winnerSeat === 'A' ? log.legs[leg].seatA : log.legs[leg].seatB;
            return winnerId === versionId ? 'won' : 'lost';
          };
          const ox = outcome(logX, rx, versionX.id);
          const oy = outcome(logY, ry, versionY.id);
          if (ox !== oy) {
            changedOrders.push({
              opponent: opponent.name, seed: String(seed), leg: leg + 1,
              orderIndex: i, size: rx.order.size, ceiling: rx.order.ceiling,
              bidX: leg === 0 ? rx.bidA : rx.bidB, outcomeX: ox,
              bidY: leg === 0 ? ry.bidA : ry.bidB, outcomeY: oy,
            });
          }
        }
      }
    }
    recordX = `${counts.X.W}-${counts.X.D}-${counts.X.L}`;
    recordY = `${counts.Y.W}-${counts.Y.D}-${counts.Y.L}`;
    totalsX.wins += counts.X.W; totalsX.draws += counts.X.D; totalsX.losses += counts.X.L; totalsX.score += scoreX;
    totalsY.wins += counts.Y.W; totalsY.draws += counts.Y.D; totalsY.losses += counts.Y.L; totalsY.score += scoreY;
    perOpponent.push({ opponent, scoreX, scoreY, recordX, recordY });
  }
  return { versionX, versionY, opponents, seeds, perOpponent, changedOrders, totalsX, totalsY };
}

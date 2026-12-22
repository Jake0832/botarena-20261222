// bot-interface.js — the BotArena bot interface and the built-in bots.
//
// A bot is a plain function:  makeBotBid(visibleState) -> integer bid | null (pass)
// visibleState = {
//   order: { index, size, ceiling },  // this delivery order (size 1-5, ceiling 8-28)
//   ordersLeft,                       // orders remaining in this leg, including this one
//   capacityLeft,                     // your capacity left in this leg (starts at 24)
//   myScore, oppScore,                // running duel totals
//   seat,                             // 'A' or 'B' — Seat A wins ties
//   history,                          // past rows of this leg: {order, myBid, oppBid, winnerSeat}
// }
// A bid is valid only if: cost < bid <= ceiling and capacityLeft >= size,
// where cost = 3 points per capacity unit. Lowest valid bid wins the order.

export const COST_PER_UNIT = 3;
export const START_CAPACITY = 24;
export const ORDERS_PER_DUEL = 30;

export function orderCost(order) {
  return COST_PER_UNIT * order.size;
}

export function isValidBid(bid, order, capacityLeft) {
  return Number.isInteger(bid) && bid > orderCost(order) && bid <= order.ceiling && capacityLeft >= order.size;
}

function clampBid(wanted, state) {
  const { order, capacityLeft } = state;
  if (capacityLeft < order.size) return null;
  const bid = Math.min(order.ceiling, Math.max(orderCost(order) + 1, Math.round(wanted)));
  return bid > orderCost(order) ? bid : null;
}

// Sprint: bids just above cost to win volume, whatever the size.
export function sprintBot(state) {
  return clampBid(orderCost(state.order) + 2, state);
}

// Marge: bids for margin — wants about 2.2 points of profit per unit.
export function margeBot(state) {
  return clampBid(orderCost(state.order) + Math.ceil(state.order.size * 2.2), state);
}

// Taktik: adapts to remaining capacity and orders left. Capacity is scarce
// early (24 units for 30 orders), so it charges more per unit and skips
// thin orders; late, with capacity to spare, it drops toward cost + 1.
export function taktikBot(state) {
  const { order, ordersLeft, capacityLeft } = state;
  if (capacityLeft < order.size) return null;
  const spareRatio = capacityLeft / Math.max(1, ordersLeft); // units per order left
  const maxProfitPerUnit = (order.ceiling - orderCost(order)) / order.size;
  if (spareRatio < 0.9 && maxProfitPerUnit < 1.2) return null; // save capacity
  let profitPerUnit = 2.6 - spareRatio * 1.1;
  if (ordersLeft <= 4) profitPerUnit = Math.min(profitPerUnit, 0.6);
  if (state.myScore < state.oppScore && ordersLeft <= 8) profitPerUnit -= 0.5;
  return clampBid(orderCost(order) + Math.max(1, Math.ceil(order.size * profitPerUnit)), state);
}

// Taktik v1 (the older version, kept for version comparison): fixed markup.
export function taktikV1Bot(state) {
  return clampBid(orderCost(state.order) + state.order.size + 1, state);
}

// Zufall-fix: seeded pseudo-random. The "random" draw is a pure hash of the
// visible state, so the same duel always replays identically.
export function zufallFixBot(state) {
  const { order, capacityLeft, myScore, oppScore } = state;
  if (capacityLeft < order.size) return null;
  let h = (order.index + 1) * 2654435761 ^ order.size * 40503 ^ order.ceiling * 65599;
  h ^= capacityLeft * 97 ^ myScore * 131 ^ oppScore * 17 ^ (state.seat === 'A' ? 7 : 13);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  const roll = ((h ^ (h >>> 13)) >>> 0) / 4294967296;
  if (roll < 0.12) return null;
  const low = orderCost(order) + 1;
  if (low > order.ceiling) return null;
  return low + Math.floor(roll * (order.ceiling - low + 1));
}

// Sniper: hoards capacity, only strikes on big or rich orders, then bids keen.
export function sniperBot(state) {
  const { order, ordersLeft, capacityLeft } = state;
  const rich = (order.ceiling - orderCost(order)) / order.size >= 2.4;
  if (order.size < 4 && !rich && ordersLeft > 5) return null;
  if (capacityLeft < order.size) return null;
  return clampBid(orderCost(order) + Math.ceil(order.size * 1.1), state);
}

// Echo: undercuts the opponent's last revealed bid by one when it can.
export function echoBot(state) {
  const past = [...state.history].reverse().find((row) => row.oppBid !== null);
  if (!past) return clampBid(orderCost(state.order) + state.order.size, state);
  return clampBid(past.oppBid - 1, state);
}

export const BUILT_IN_BOTS = [
  { id: 'sprint', name: 'Sprint', color: '#ffcf4d', style: 'low bid, win volume', bid: sprintBot },
  { id: 'marge', name: 'Marge', color: '#4dd8ff', style: 'bids for margin', bid: margeBot },
  { id: 'taktik', name: 'Taktik', color: '#7dff8a', style: 'adapts to capacity + orders left', bid: taktikBot },
  { id: 'zufall-fix', name: 'Zufall-fix', color: '#ff8ad8', style: 'seeded pseudo-random', bid: zufallFixBot },
  { id: 'sniper', name: 'Sniper', color: '#ff9a5c', style: 'hoards capacity, strikes big orders', bid: sniperBot },
  { id: 'echo', name: 'Echo', color: '#b49aff', style: 'undercuts your last bid', bid: echoBot },
];

export const BOT_VERSIONS = [
  { id: 'taktik-v1', name: 'Taktik v1', note: 'fixed markup: cost + size + 1', bid: taktikV1Bot },
  { id: 'taktik-v2', name: 'Taktik v2', note: 'adaptive: capacity / orders-left aware', bid: taktikBot },
  { id: 'marge-v1', name: 'Marge v1', note: 'margin 1.4 / unit', bid: (s) => clampBid(orderCost(s.order) + Math.ceil(s.order.size * 1.4), s) },
  { id: 'marge-v2', name: 'Marge v2', note: 'margin 2.2 / unit', bid: margeBot },
];

export function findBot(id) {
  return BUILT_IN_BOTS.find((bot) => bot.id === id) || BUILT_IN_BOTS[0];
}

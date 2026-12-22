# BotArena — Replayable Duel Arena for Autonomous Bots

[![competition](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/Jake0832/botarena-20261222/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/Jake0832/botarena-20261222/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

Bounty: https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b

Two autonomous bot strategies duel over 30 sealed-bid delivery orders.
Each order needs 1–5 capacity units with a price ceiling of 8–28 points;
each bot starts with 24 capacity. A bid is valid only above cost
(3 points per unit), at or below the ceiling, with enough capacity left.
The lowest valid bid wins, ties go to Seat A (fixed priority, shown in
the app), the winner spends the capacity and earns bid minus cost, and
an order with no valid bid goes to nobody. The same order sequence is
played twice with seats swapped; the higher total wins.

## Screens

- **Arena** — pick bot A, bot B and a seed; play, pause and step the
  duel order by order with both bids, the winner, capacity left and the
  running score visible.
- **Replay** — reopen any finished duel from its seed and step through
  every order, with why each order was won or lost. The seed and a
  short hash of the duel log are shown large.
- **Leaderboard** — round-robin of all six built-in bots (each pair,
  both seat orders) with wins, draws, losses, league points
  (3 per win, 1 per draw) and average score.
- **Version comparison** — run bot version X and Y against the same
  three opponents on the same seeds, see the difference and the orders
  where the result changed.
- **Developer** — the bot interface plus JSON export and import of a
  full duel log (import verifies the log hash).

Built-in bots: Sprint, Marge, Taktik, Zufall-fix, Sniper and Echo —
all deterministic. The same seed and the same two bots always produce
exactly the same duel log.

## Run it

Static files, no build step, no network requests. Serve `game/` with
any static HTTP server and open it in desktop Chrome:

```sh
cd game && python3 -m http.server 8080
# then open http://localhost:8080
```

URL parameters deep-link a state, e.g.
`?screen=replay&a=marge&b=taktik&seed=2026&step=10`.

## Bot interface

A bot is a JavaScript function that receives the visible state and
returns an integer bid, or `null` to pass:

```js
function myBot(state) {
  // state: { order: {size, ceiling}, ordersLeft, capacityLeft,
  //          myScore, oppScore, seat, history }
  const cost = 3 * state.order.size;
  if (state.capacityLeft < state.order.size) return null;
  return Math.min(state.order.ceiling, cost + 4);
}
```

See `game/src/bot-interface.js` for the full interface and the
built-in bots, `game/src/duel-engine.js` for `runDuel`,
`runRoundRobin` and `compareBotVersions`, and
`game/src/replay-log.js` for `hashDuelLog`, `exportDuelLogJson` and
`importDuelLogJson`. To add a bot, add an entry to the bot registry in
`bot-interface.js` with a name, a blurb and a `bid(state)` function.

## License

MIT — see LICENSE.

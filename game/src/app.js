// app.js — BotArena screens: Arena (live duel), Replay (step a finished
// duel from its seed), Leaderboard (round-robin), Version comparison and
// the Developer page (bot interface + duel-log JSON export/import).
// Every number on every screen comes from duel-engine.js runDuel().

import { BOT_VERSIONS, BUILT_IN_BOTS, findBot, orderCost } from './bot-interface.js';
import { compareBotVersions, explainBid, explainOrder, runDuel, runRoundRobin } from './duel-engine.js';
import { exportDuelLogJson, hashDuelLog, importDuelLogJson } from './replay-log.js';

const params = new URLSearchParams(location.search);
const state = {
  screen: params.get('screen') || 'arena',
  arena: makeDuelState(params.get('a') || 'taktik', params.get('b') || 'sprint',
    params.get('seed') || '4242', params.get('leg'), params.get('step')),
  replay: makeDuelState(params.get('a') || 'taktik', params.get('b') || 'marge',
    params.get('seed') || '4242', params.get('leg'), params.get('step')),
  leagueSeed: Number(params.get('seed') || 7000),
  compareX: params.get('x') || 'taktik-v1',
  compareY: params.get('y') || 'taktik-v2',
  compareSeed: Number(params.get('cseed') || 101),
  importError: '',
};
let playTimer = null;

function makeDuelState(a, b, seed, leg, step) {
  const duel = { a, b, seed: String(seed), leg: clampLeg(leg), step: clampStep(step), playing: false };
  duel.log = runDuel(findBot(a), findBot(b), duel.seed);
  return duel;
}
function clampLeg(v) { return Math.min(1, Math.max(0, Number(v || 0))); }
function clampStep(v) { return Math.min(30, Math.max(0, Number(v || 0))); }
function botColor(id) { const bot = BUILT_IN_BOTS.find((x) => x.id === id); return bot ? bot.color : '#9fb4ff'; }
function botStyle(id) { const bot = BUILT_IN_BOTS.find((x) => x.id === id); return bot ? bot.style : ''; }
function esc(text) { return String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

function headerHtml() {
  const tab = (id, label) => `<button data-screen="${id}" class="${state.screen === id ? 'on' : ''}">${label}</button>`;
  return `<header class="top">
    <div><div class="logo">BOT<span class="vs">⚔</span>ARENA</div>
    <div class="tagline">Sealed-bid delivery duels · deterministic replays · lowest valid bid wins</div></div>
    <nav class="tabs">${tab('arena', 'Arena')}${tab('replay', 'Replay')}${tab('leaderboard', 'Leaderboard')}${tab('compare', 'Version compare')}${tab('developer', 'Developer')}</nav>
  </header>`;
}

function seedStripHtml(log, note) {
  return `<div class="seedstrip">
    <div><div class="lab">SEED</div><div class="big">${esc(log.seed)}</div></div>
    <div><div class="lab">DUEL-LOG HASH</div><div class="big hash">#${hashDuelLog(log)}</div></div>
    <div class="note">${note}</div>
  </div>`;
}

function botOptions(selected) {
  return BUILT_IN_BOTS.map((bot) =>
    `<option value="${bot.id}" ${bot.id === selected ? 'selected' : ''}>${bot.name}</option>`).join('');
}

function duelControlsHtml(kind, duel) {
  const playLabel = duel.playing ? '❚❚ Pause' : '▶ Play';
  return `<div class="controls">
    <label>Bot A <select id="${kind}-a">${botOptions(duel.a)}</select></label>
    <label>Bot B <select id="${kind}-b">${botOptions(duel.b)}</select></label>
    <label>Seed <input class="seed" id="${kind}-seed" type="text" value="${esc(duel.seed)}"></label>
    <button class="btn primary" id="${kind}-new">${kind === 'replay' ? 'Open replay from seed' : 'New duel'}</button>
    <span class="spacer"></span>
    <button class="btn" id="${kind}-back">◀ Step back</button>
    <button class="btn" id="${kind}-play">${playLabel}</button>
    <button class="btn" id="${kind}-fwd">Step forward ▶</button>
  </div>`;
}

function botCardHtml(seat, name, botId, score, capacity, bid, why, isWinner, profit) {
  const color = botColor(botId);
  const bidText = bid === undefined ? '?' : bid === null ? 'PASS' : bid;
  return `<section class="botcard ${isWinner ? 'winner' : ''}">
    ${isWinner ? '<div class="crown">★ WINS ORDER</div>' : ''}
    <div class="seat">SEAT ${seat}${seat === 'A' ? ' · <span class="tie">tie priority</span>' : ''}</div>
    <div class="name" style="color:${color}">${esc(name)}</div>
    <div class="style">${esc(botStyle(botId))}</div>
    <div class="scoreline"><span class="score">${score}</span><span class="unit">points (duel total)</span></div>
    <div class="capbar"><div style="width:${(capacity / 24) * 100}%;background:${color}"></div></div>
    <div class="captext"><span>capacity left</span><span>${capacity} / 24 units</span></div>
    <div class="bidbubble"><span class="bid">${bidText}</span>
      <span class="why">sealed bid<br>${esc(why)}</span>
      ${isWinner ? `<span class="profit">+${profit} profit</span>` : ''}</div>
  </section>`;
}

// One leg of a duel at `step` revealed orders: two bot cards + order card.
function duelViewHtml(duel) {
  const log = duel.log;
  const leg = log.legs[duel.leg];
  const row = duel.step > 0 ? leg.rows[duel.step - 1] : null;
  const order = row ? row.order : leg.rows[0].order;
  const startScoreA = duel.leg === 0 ? 0 : log.legs[0].scoreA;
  const startScoreB = duel.leg === 0 ? 0 : log.legs[0].scoreB;
  const scoreA = row ? row.scoreA : startScoreA;
  const scoreB = row ? row.scoreB : startScoreB;
  const capA = row ? row.capacityA : 24;
  const capB = row ? row.capacityB : 24;
  const finished = duel.leg === 1 && duel.step === 30;
  let verdict;
  if (finished) {
    verdict = log.winner === 'draw'
      ? `Duel drawn ${log.totals[log.botA]} – ${log.totals[log.botB]}.`
      : `${log.winner === log.botA ? log.botAName : log.botBName} wins the duel ` +
        `${Math.max(log.totals[log.botA], log.totals[log.botB])} – ${Math.min(log.totals[log.botA], log.totals[log.botB])}.`;
  } else if (row) verdict = explainOrder(row);
  else verdict = 'Sealed bids in — step forward to reveal.';
  const cells = leg.rows.map((r, i) => {
    const shown = i < duel.step;
    const bg = !shown ? '' : r.winnerSeat === 'A' ? botColor(leg.seatA)
      : r.winnerSeat === 'B' ? botColor(leg.seatB) : '';
    const cls = shown && r.winnerSeat === null ? 'cell none' : 'cell';
    const cur = i === Math.max(0, duel.step - 1) && duel.step > 0 ? ' cur' : '';
    return `<div class="${cls}${cur}" ${bg ? `style="background:${bg};color:#101736"` : ''}>${i + 1}</div>`;
  }).join('');
  return `
  <div class="duel">
    ${botCardHtml('A', leg.seatAName, leg.seatA, scoreA, capA,
      row ? row.bidA : undefined,
      row ? explainBid(row.bidA, order, row.capacityAbefore) : 'hidden',
      row && row.winnerSeat === 'A', row ? row.profit : 0)}
    <section class="ordercard">
      <div class="ono">LEG ${duel.leg + 1} / 2 · ORDER ${order.index + 1} / 30${duel.leg === 1 ? ' · SEATS SWAPPED' : ''}</div>
      <div class="boxes">${'▣'.repeat(order.size)}</div>
      <div class="size">delivery order · size ${order.size}</div>
      <div class="ordernums">
        <div class="cell"><div class="v">${order.ceiling}</div><div class="k">PRICE CEILING</div></div>
        <div class="cell"><div class="v">${orderCost(order)}</div><div class="k">COST (3 × ${order.size})</div></div>
      </div>
      <div class="verdict">${esc(verdict)}</div>
    </section>
    ${botCardHtml('B', leg.seatBName, leg.seatB, scoreB, capB,
      row ? row.bidB : undefined,
      row ? explainBid(row.bidB, order, row.capacityBbefore) : 'hidden',
      row && row.winnerSeat === 'B', row ? row.profit : 0)}
  </div>
  <div class="progress">${cells}</div>`;
}

function rulesHtml() {
  return `<div class="rules">
    <span>30 orders · size 1–5 · ceiling 8–28</span>
    <span>capacity <b>24</b> per leg, reset for leg 2</span>
    <span>valid bid: <b>cost &lt; bid ≤ ceiling</b></span>
    <span>lowest valid bid wins · <b>tie → Seat A priority</b></span>
    <span>winner earns bid − cost</span>
    <span>same orders twice, seats swapped</span>
  </div>`;
}

function arenaHtml() {
  const duel = state.arena;
  return headerHtml() +
    seedStripHtml(duel.log, 'Same seed + same two bots ⇒<br>exactly the same duel log.') +
    duelControlsHtml('arena', duel) + duelViewHtml(duel) + rulesHtml();
}

function replayHtml() {
  const duel = state.replay;
  const leg = duel.log.legs[duel.leg];
  const row = duel.step > 0 ? leg.rows[duel.step - 1] : null;
  const why = row ? `<div class="panel" style="margin-top:8px;padding:12px 20px">
      <span class="bigresult">Why: </span><span style="font-size:21px;font-weight:700">${esc(explainOrder(row))}</span>
      <span class="muted" style="font-size:17px"> &nbsp;·&nbsp; ${esc(leg.seatAName)}: ${esc(explainBid(row.bidA, row.order, row.capacityAbefore))}` +
      ` &nbsp;·&nbsp; ${esc(leg.seatBName)}: ${esc(explainBid(row.bidB, row.order, row.capacityBbefore))}</span></div>`
    : `<div class="panel" style="margin-top:8px"><span class="bigresult">Why:</span> step forward — every order explains itself (lower bid / tie → Seat A / invalid / pass).</div>`;
  return headerHtml() +
    seedStripHtml(duel.log, 'Replay opened from seed alone.<br>Hash proves the log is identical.') +
    duelControlsHtml('replay', duel) + duelViewHtml(duel) + why;
}

function leaderboardHtml() {
  const { standings, duels } = runRoundRobin(state.leagueSeed);
  const rows = standings.map((row, i) => `<tr class="${i === 0 ? 'first' : ''}">
    <td>${i + 1}</td>
    <td><span class="dot" style="background:${row.bot.color}"></span>${row.bot.name}
      <span class="muted" style="font-size:15px"> ${row.bot.style}</span></td>
    <td>${row.played}</td><td>${row.wins}</td><td>${row.draws}</td><td>${row.losses}</td>
    <td style="font-size:26px">${row.leaguePoints}</td><td>${row.avgScore.toFixed(1)}</td></tr>`).join('');
  const chips = duels.map((log) =>
    `<span>${esc(log.botAName)} <b>${log.totals[log.botA]}–${log.totals[log.botB]}</b> ${esc(log.botBName)}</span>`).join('');
  return headerHtml() + `
  <div class="controls" style="margin-top:14px">
    <span class="bigresult">Round-robin leaderboard</span>
    <span class="muted" style="font-size:16px">every pair, both seats · 2 legs × 30 orders · 3/1/0 pts</span>
    <span class="spacer"></span>
    <label>League seed <input class="seed" id="league-seed" type="text" value="${state.leagueSeed}"></label>
    <button class="btn primary" id="league-run">Re-run league</button>
  </div>
  <table class="board compact"><thead><tr><th>#</th><th>BOT</th><th>PLAYED</th><th>W</th><th>D</th><th>L</th>
    <th>LEAGUE PTS</th><th>AVG SCORE / DUEL</th></tr></thead><tbody>${rows}</tbody></table>
  <h3 style="color:#ffcf4d;margin:16px 0 4px">All 15 duels (real engine results)</h3>
  <div class="rules" style="margin-top:4px">${chips}</div>
  <div class="panel" style="margin-top:14px;padding:12px 20px">
    <span class="bigresult">★ Champion: <span style="color:${standings[0].bot.color}">${standings[0].bot.name}</span></span>
    <span style="font-size:19px;font-weight:700"> — ${standings[0].leaguePoints} league points, ${standings[0].wins}W-${standings[0].draws}D-${standings[0].losses}L, avg ${standings[0].avgScore.toFixed(1)} pts/duel.</span>
    <span class="muted" style="font-size:16px"> Change the league seed and re-run: same seed always gives the same table.</span>
  </div>`;
}

function compareHtml() {
  const versionX = BOT_VERSIONS.find((v) => v.id === state.compareX);
  const versionY = BOT_VERSIONS.find((v) => v.id === state.compareY);
  const opponents = ['sprint', 'marge', 'zufall-fix'].map(findBot);
  const seeds = [state.compareSeed, state.compareSeed + 111, state.compareSeed + 222];
  const result = compareBotVersions(versionX, versionY, opponents, seeds);
  const delta = result.totalsY.score - result.totalsX.score;
  const versionOptions = (selected) => BOT_VERSIONS.map((v) =>
    `<option value="${v.id}" ${v.id === selected ? 'selected' : ''}>${v.name}</option>`).join('');
  const rows = result.perOpponent.map((row) => `<tr>
    <td><span class="dot" style="background:${row.opponent.color}"></span>vs ${row.opponent.name}</td>
    <td>${row.scoreX} <span class="muted">(${row.recordX})</span></td>
    <td>${row.scoreY} <span class="muted">(${row.recordY})</span></td>
    <td class="${row.scoreY - row.scoreX >= 0 ? 'delta-pos' : 'delta-neg'}">${row.scoreY - row.scoreX >= 0 ? '+' : ''}${row.scoreY - row.scoreX}</td></tr>`).join('');
  const gains = result.changedOrders.filter((c) => c.outcomeY === 'won');
  const losses = result.changedOrders.filter((c) => c.outcomeY !== 'won');
  const changed = [...gains.slice(0, 3), ...losses.slice(0, 2)].map((c) => `<tr>
    <td>seed ${c.seed} · leg ${c.leg} · order ${c.orderIndex + 1}</td>
    <td>size ${c.size}, ceiling ${c.ceiling}</td>
    <td>${versionX.name} bid ${c.bidX ?? 'PASS'} → ${c.outcomeX}</td>
    <td>${versionY.name} bid ${c.bidY ?? 'PASS'} → <b>${c.outcomeY}</b></td></tr>`).join('');
  return headerHtml() + `
  <div class="controls" style="margin-top:14px">
    <span class="bigresult">Version comparison</span>
    <label>X <select id="cmp-x">${versionOptions(state.compareX)}</select></label>
    <label>Y <select id="cmp-y">${versionOptions(state.compareY)}</select></label>
    <label>Seed <input class="seed" id="cmp-seed" type="text" value="${state.compareSeed}"></label>
    <button class="btn primary" id="cmp-run">Compare</button>
    <span class="muted" style="font-size:15px">same 3 opponents · seeds ${seeds.join('/')}</span>
  </div>
  <div style="font-size:23px;font-weight:800">
    ${versionX.name}: ${result.totalsX.score} pts (${result.totalsX.wins}W-${result.totalsX.draws}D-${result.totalsX.losses}L)
    &nbsp;→&nbsp; ${versionY.name}: ${result.totalsY.score} pts (${result.totalsY.wins}W-${result.totalsY.draws}D-${result.totalsY.losses}L)
    &nbsp;<span class="${delta >= 0 ? 'delta-pos' : 'delta-neg'}">(${delta >= 0 ? '+' : ''}${delta})</span>
    <span class="muted" style="font-size:16px"> ${esc(versionX.note)} → ${esc(versionY.note)}</span>
  </div>
  <table class="board compact" style="font-size:19px"><thead><tr><th>OPPONENT</th><th>${versionX.name.toUpperCase()}</th>
    <th>${versionY.name.toUpperCase()}</th><th>Δ</th></tr></thead><tbody>${rows}</tbody></table>
  <h3 style="color:#ffcf4d;margin:14px 0 2px">Orders where the result changed (${result.changedOrders.length} of ${3 * 3 * 60} · ${gains.length} gained, ${losses.length} lost — showing 3 + 2)</h3>
  <div class="changed"><table>${changed || '<tr><td>No order changed outcome.</td></tr>'}</table></div>
  <div class="devstrip">
    <pre class="code">// Developer: a bot is one function — visible state in, bid or pass out
export function myBot({ order, ordersLeft, capacityLeft, seat, history }) {
  const cost = 3 * order.size;              // valid: cost &lt; bid ≤ ceiling
  if (capacityLeft &lt; order.size) return null; // pass
  return Math.min(order.ceiling, cost + 2);
}</pre>
    <div class="panel" style="margin-top:0;padding:12px 16px">
      <b style="font-size:18px">Duel-log JSON</b>
      <div style="display:flex;gap:8px;margin:8px 0">
        <button class="btn" id="cmp-export">Export log</button>
        <button class="btn" id="cmp-import">Import &amp; replay</button>
      </div>
      <textarea class="json" id="cmp-json" style="height:46px" placeholder="Export fills this; paste a log and import to replay it."></textarea>
      ${state.importError ? `<div class="err">${esc(state.importError)}</div>` : ''}
    </div>
  </div>`;
}

function developerHtml() {
  const duel = state.arena;
  return headerHtml() + `
  <div class="panel">
    <h2>Developer page — write a bot in one function</h2>
    <p>A bot receives only the <b>visible state</b> and returns an integer bid, or <code>null</code> to pass.
    It never sees the opponent's current bid. A bid is valid only if <code>cost &lt; bid ≤ ceiling</code>
    (cost = 3 × size) and the bot has enough capacity left. Lowest valid bid wins; ties go to Seat A.</p>
    <pre class="code">// game/src/bot-interface.js — makeBotBid(visibleState) -&gt; integer bid | null
export function myBot({ order, ordersLeft, capacityLeft, myScore, oppScore, seat, history }) {
  const cost = 3 * order.size;
  if (capacityLeft &lt; order.size) return null;        // pass: not enough capacity
  if (ordersLeft &lt;= 3) return cost + 1;              // spend spare capacity late
  return Math.min(order.ceiling, cost + order.size); // steady margin
}
// Add it to BUILT_IN_BOTS in bot-interface.js and it joins Arena + Leaderboard.</pre>
    <h3>Built-in bots</h3>
    <p>${BUILT_IN_BOTS.map((bot) => `<span class="dot" style="background:${bot.color}"></span><b>${bot.name}</b> — ${bot.style}`).join(' &nbsp;·&nbsp; ')}</p>
    <h3>Duel-log JSON export / import</h3>
    <p>Export the current Arena duel (${esc(duel.log.botAName)} vs ${esc(duel.log.botBName)},
    seed ${esc(duel.log.seed)}, hash #${hashDuelLog(duel.log)}), or paste a log to import and replay it.
    Import re-checks the hash, so an edited log is refused.</p>
    <div class="controls">
      <button class="btn primary" id="dev-export">Export duel log JSON</button>
      <button class="btn" id="dev-import">Import &amp; open in Replay</button>
      ${state.importError ? `<span class="err">${esc(state.importError)}</span>` : ''}
    </div>
    <textarea class="json" id="dev-json" placeholder="Duel-log JSON appears here on export; paste one here to import."></textarea>
  </div>`;
}

function render() {
  const screens = { arena: arenaHtml, replay: replayHtml, leaderboard: leaderboardHtml,
    compare: compareHtml, developer: developerHtml };
  document.getElementById('app').innerHTML = (screens[state.screen] || arenaHtml)();
  bind();
}

function stepDuel(duel, delta) {
  let total = duel.leg * 30 + duel.step + delta;
  total = Math.min(60, Math.max(0, total));
  duel.leg = total === 60 ? 1 : Math.floor(total / 30);
  duel.step = total === 60 ? 30 : total % 30;
  if (total >= 60) stopPlaying(duel);
}

function stopPlaying(duel) {
  duel.playing = false;
  if (playTimer) { clearInterval(playTimer); playTimer = null; }
}

function bindDuel(kind) {
  const duel = state[kind];
  const on = (id, fn) => { const el = document.getElementById(id); if (el) el.addEventListener('click', fn); };
  on(`${kind}-new`, () => {
    stopPlaying(duel);
    state[kind] = makeDuelState(document.getElementById(`${kind}-a`).value,
      document.getElementById(`${kind}-b`).value,
      document.getElementById(`${kind}-seed`).value || '4242', 0, kind === 'replay' ? 1 : 0);
    render();
  });
  on(`${kind}-fwd`, () => { stepDuel(duel, 1); render(); });
  on(`${kind}-back`, () => { stopPlaying(duel); stepDuel(duel, -1); render(); });
  on(`${kind}-play`, () => {
    if (duel.playing) { stopPlaying(duel); render(); return; }
    if (duel.leg === 1 && duel.step === 30) { duel.leg = 0; duel.step = 0; }
    duel.playing = true;
    playTimer = setInterval(() => { stepDuel(duel, 1); render(); }, 650);
    render();
  });
}

function bindExportImport(prefix) {
  const area = document.getElementById(`${prefix}-json`);
  const exportBtn = document.getElementById(`${prefix}-export`);
  const importBtn = document.getElementById(`${prefix}-import`);
  if (exportBtn) exportBtn.addEventListener('click', () => {
    area.value = exportDuelLogJson(state.arena.log);
    state.importError = '';
  });
  if (importBtn) importBtn.addEventListener('click', () => {
    try {
      const log = importDuelLogJson(area.value);
      state.replay = { a: log.botA, b: log.botB, seed: log.seed, leg: 0, step: 1, playing: false, log };
      state.importError = '';
      state.screen = 'replay';
    } catch (err) {
      state.importError = err.message;
    }
    render();
  });
}

function bind() {
  document.querySelectorAll('nav.tabs button').forEach((button) => {
    button.addEventListener('click', () => {
      stopPlaying(state.arena); stopPlaying(state.replay);
      state.screen = button.dataset.screen;
      render();
    });
  });
  if (state.screen === 'arena') bindDuel('arena');
  if (state.screen === 'replay') bindDuel('replay');
  if (state.screen === 'leaderboard') {
    document.getElementById('league-run').addEventListener('click', () => {
      state.leagueSeed = Number(document.getElementById('league-seed').value || 7000);
      render();
    });
  }
  if (state.screen === 'compare') {
    document.getElementById('cmp-run').addEventListener('click', () => {
      state.compareX = document.getElementById('cmp-x').value;
      state.compareY = document.getElementById('cmp-y').value;
      state.compareSeed = Number(document.getElementById('cmp-seed').value || 101);
      render();
    });
    bindExportImport('cmp');
  }
  if (state.screen === 'developer') bindExportImport('dev');
}

render();

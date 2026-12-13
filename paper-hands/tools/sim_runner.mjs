// @ts-check
/**
 * Headless balance runner. Plays full runs with bot strategies and prints a table.
 *   node tools/sim_runner.mjs --seeds 1-20 --years 5 [--bots idle,buyhold]
 */
import { newGame } from '../src/sim/state.js';
import { applyCommand } from '../src/sim/commands.js';
import { advanceTick } from '../src/sim/day.js';
import { netWorth, qtyOf, avgCost, buyingPower } from '../src/sim/portfolio.js';
import { quote, dayChange } from '../src/sim/market.js';
import { skillLevel } from '../src/sim/progression.js';
import { rentOf } from '../src/sim/life.js';
import { eventDef } from '../src/sim/events.js';
import { STOCK_IDS } from '../src/content/tickers.js';
import { T } from '../src/sim/tuning.js';
import { makeRng, rand, pick } from '../src/sim/rng.js';

/** @typedef {import('../src/sim/state.js').State} State */

const args = process.argv.slice(2);
/** @param {string} k @param {string} d */
const arg = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const [s0, s1] = arg('seeds', '1-20').split('-').map(Number);
const years = Number(arg('years', '5'));
const botNames = arg('bots', 'idle,buyhold,random,momentum,yolo').split(',');

/** @param {State} s @param {string} sym @param {'buy'|'sell'} side @param {number} qty */
const market = (s, sym, side, qty) => qty > 0 && applyCommand(s, { type: 'order', sym, side, kind: 'market', qty }).ok;

/** Move bank money above a safety buffer into the broker account. @param {State} s */
function sweep(s) {
  const keep = rentOf(s) * 2 + 50000;
  if (s.bank - keep > 20000) applyCommand(s, { type: 'transfer', amt: s.bank - keep, to: 'broker' });
}

/** @param {State} s @param {string} sym */
function sellAll(s, sym) {
  const q = qtyOf(s, sym);
  if (q > 0) market(s, sym, 'sell', q);
  if (q < 0) market(s, sym, 'buy', -q);
}

/** @type {Record<string, {morning?: (s: State, r: number[]) => void, tick?: (s: State, r: number[]) => void}>} */
const BOTS = {
  idle: {},
  buyhold: {
    morning: (s) => { if (s.day % 7 === 0) sweep(s); },
    tick: (s) => {
      if (s.tick !== T.LUNCH_START) return;
      const n = Math.floor(s.cash / quote(s, 'MKT').ask);
      market(s, 'MKT', 'buy', n);
    },
  },
  random: {
    morning: (s) => { if (s.day % 7 === 0) sweep(s); },
    tick: (s, r) => {
      if (s.tick < T.LUNCH_START || s.tick >= T.LUNCH_END || rand(r) > 0.05) return;
      const sym = pick(r, STOCK_IDS);
      if (qtyOf(s, sym) > 0 && rand(r) < 0.6) sellAll(s, sym);
      else market(s, sym, 'buy', Math.floor((s.cash * 0.3) / quote(s, sym).ask));
    },
  },
  momentum: {
    morning: (s) => { if (s.day % 7 === 0) sweep(s); },
    tick: (s) => {
      if (s.tick === T.LUNCH_START) {
        for (const id of STOCK_IDS) {
          const q = qtyOf(s, id);
          if (q > 0 && (s.tickers[id].px < avgCost(s, id) * 0.97 || s.tickers[id].px > avgCost(s, id) * 1.08)) sellAll(s, id);
        }
        const best = STOCK_IDS.slice().sort((a, b) => dayChange(s, b) - dayChange(s, a))[0];
        if (dayChange(s, best) > 0.012 && qtyOf(s, best) === 0) {
          market(s, best, 'buy', Math.floor((s.cash * 0.5) / quote(s, best).ask));
        }
      }
    },
  },
  fade: {
    morning: (s) => { if (s.day % 7 === 0) sweep(s); },
    tick: (s) => {
      if (s.tick !== T.LUNCH_START + 5) return;
      for (const id of STOCK_IDS) {
        const q = qtyOf(s, id);
        if (q > 0 && (s.tickers[id].px > avgCost(s, id) * 1.04 || s.tickers[id].px < avgCost(s, id) * 0.92)) sellAll(s, id);
      }
      const worst = STOCK_IDS.slice().sort((a, b) => dayChange(s, a) - dayChange(s, b))[0];
      if (dayChange(s, worst) < -0.025 && qtyOf(s, worst) === 0) {
        market(s, worst, 'buy', Math.floor((s.cash * 0.5) / quote(s, worst).ask));
      }
    },
  },
  yolo: {
    morning: (s) => {
      sweep(s);
      if (!s.marginOn && skillLevel(s) >= 4) applyCommand(s, { type: 'margin', on: true });
    },
    tick: (s, r) => {
      if (s.tick !== T.LUNCH_START + 5 && s.tick !== T.LUNCH_START + 35) return;
      for (const id of Object.keys(s.positions).sort()) {
        const a = avgCost(s, id);
        if (s.tickers[id].px > a * 1.2 || s.tickers[id].px < a * 0.85) sellAll(s, id);
      }
      if (Object.keys(s.positions).length === 0) {
        const sym = pick(r, ['QBIT', 'ZIPP', 'HELX', ...(skillLevel(s) >= 6 ? ['BLIP'] : [])]);
        market(s, sym, 'buy', Math.floor((buyingPower(s) * 0.95) / quote(s, sym).ask));
      }
    },
  },
};

/** Shared evening life policy for all bots. @param {State} s */
function evening(s) {
  let guard = 0;
  while (s.phase === 'evening' && guard++ < 20) {
    if (s.pendingEvent) {
      const e = eventDef(s.pendingEvent.id);
      let best = 0, cost = Infinity;
      e?.choices.forEach((c, i) => { const v = -(c.fx.bank || 0) + (c.fx.stress || 0) * 50; if (v < cost) { cost = v; best = i; } });
      applyCommand(s, { type: 'event', choice: best });
      continue;
    }
    const l = s.life;
    if (s.debt > 0 && s.cash > 0 && guard === 1) {
      applyCommand(s, { type: 'transfer', amt: Math.min(s.cash, s.debt + rentOf(s)), to: 'bank' });
    }
    if (s.debt > 0 && s.bank > rentOf(s) * 2) applyCommand(s, { type: 'repay', amt: s.bank - rentOf(s) * 2 });
    const id = l.stress > 55 && l.energy >= 15 ? 'gym' : l.energy < 45 ? 'rest' : !l.job && l.energy >= 10 ? 'hunt' : 'study';
    if (!applyCommand(s, { type: 'action', id }).ok) applyCommand(s, { type: 'sleep' });
  }
}

/** @param {string} bot @param {number} seed */
function play(bot, seed) {
  const s = newGame(seed);
  const r = makeRng(seed, 99);
  const b = BOTS[bot];
  const days = Math.min(T.RUN_DAYS, years * 365);
  const mkt0 = s.tickers.MKT.px;
  while (s.phase !== 'over' && s.day < days) {
    if (s.phase === 'morning') { b.morning?.(s, r); applyCommand(s, { type: 'openMarket' }); }
    while (s.phase === 'market') { b.tick?.(s, r); advanceTick(s); }
    evening(s);
    if (s.phase === 'summary') applyCommand(s, { type: 'nextDay' });
  }
  const mktRet = Math.pow(s.tickers.MKT.px / mkt0, 1 / years) - 1;
  return { net: netWorth(s), over: s.over ? s.over.reason : '', skill: skillLevel(s), fired: !s.life.job, mktRet, burn: s.life.burnouts.length };
}

/** @param {number[]} a @param {number} p */
const q = (a, p) => { const b = a.slice().sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(p * b.length))]; };
const usd = (/** @type {number} */ c) => `$${Math.round(c / 100).toLocaleString('en-US')}`;

const t0 = Date.now();
console.log(`seeds ${s0}-${s1}, ${years} years`);
console.log('bot        p10        median     p90        bust%  burnouts  skill  jobless%  index/yr');
for (const bot of botNames) {
  const rows = [];
  for (let seed = s0; seed <= s1; seed++) rows.push(play(bot, seed));
  const nets = rows.map((x) => x.net);
  const bust = rows.filter((x) => x.over && x.over !== 'done').length / rows.length;
  const reasons = rows.filter((x) => x.over && x.over !== 'done').map((x) => x.over);
  console.log(
    `${bot.padEnd(10)} ${usd(q(nets, 0.1)).padEnd(10)} ${usd(q(nets, 0.5)).padEnd(10)} ${usd(q(nets, 0.9)).padEnd(10)} ${String(Math.round(bust * 100)).padEnd(6)} ${(rows.reduce((a, x) => a + x.burn, 0) / rows.length).toFixed(1).padEnd(9)} ${String(q(rows.map((x) => x.skill), 0.5)).padEnd(6)} ${String(Math.round((rows.filter((x) => x.fired).length / rows.length) * 100)).padEnd(9)} ${(q(rows.map((x) => x.mktRet), 0.5) * 100).toFixed(1)}%${reasons.length ? `  [${reasons.join(',')}]` : ''}`,
  );
}
console.log(`done in ${((Date.now() - t0) / 1000).toFixed(0)} s`);

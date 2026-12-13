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
import { stockIds, pennyIds } from '../src/sim/listings.js';
import { strikes, expiryDay, optQuote } from '../src/sim/options.js';
import { T } from '../src/sim/tuning.js';
import { makeRng, rand, pick } from '../src/sim/rng.js';
import { dateOf } from '../src/sim/clock.js';

/** @typedef {import('../src/sim/state.js').State} State */

const args = process.argv.slice(2);
/** @param {string} k @param {string} d */
const arg = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const [s0, s1] = arg('seeds', '1-20').split('-').map(Number);
const years = Number(arg('years', '5'));
const trace = args.includes('--trace');
const botNames = arg('bots', 'idle,buyhold,random,momentum,fade,yolo,career,gambler,options,fadeopt,pennydip,pennynews').split(',');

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

/**
 * @typedef {{morning?: (s: State, r: number[]) => void, tick?: (s: State, r: number[]) => void,
 *   evening?: (s: State, r: number[]) => void, act?: (s: State) => string|null}} Bot
 */
/** @type {Record<string, Bot>} */
const BOTS = {
  idle: {},
  // Life path: school on a loan, switch to tech, save, buy businesses and a home. Never trades.
  career: {
    evening: (s) => {
      const f = s.fin;
      if (!s.certs.bootcamp && !s.edu.course) applyCommand(s, { type: 'enroll', course: 'bootcamp', loan: true });
      if (s.certs.bootcamp && !s.certs.degree && !s.edu.course && s.bank > 2500000) applyCommand(s, { type: 'enroll', course: 'degree', loan: false });
      if (s.certs.bootcamp && s.life.job?.career !== 'tech') applyCommand(s, { type: 'apply', career: 'tech' });
      if (s.debt > 0) applyCommand(s, { type: 'repay', amt: Math.min(s.debt, s.bank) });
      const buf = 400000;
      const E = s.empire;
      for (const id of ['vending', 'cafe', 'laundromat', 'gym', 'carwash', 'restaurant']) {
        const b = { vending: 800000, cafe: 6000000, laundromat: 18000000, gym: 40000000, carwash: 45000000, restaurant: 90000000 }[id];
        if (!E.chains.some((x) => x.id === id) && s.bank > b * s.world.cpi + buf) applyCommand(s, { type: 'chain', act: 'buy', id });
      }
      // Save for the next business first; grow the ones you own with what is left over.
      const PRICE = { vending: 800000, cafe: 6000000, laundromat: 18000000, gym: 40000000, carwash: 45000000, restaurant: 90000000 };
      const next = Object.entries(PRICE).find(([id]) => !E.chains.some((x) => x.id === id));
      const keep = next ? next[1] * s.world.cpi * 0.6 : 0;
      for (const x of E.chains) {
        while (x.managers.length < Math.ceil(x.locations / 3) && x.locations >= 3) if (!applyCommand(s, { type: 'chain', act: 'hire', id: x.id }).ok) break;
        if (s.bank > keep + 3000000) applyCommand(s, { type: 'chain', act: x.locations < 3 || x.level >= 2 ? 'expand' : 'upgrade', id: x.id });
      }
      if (!f.homes.length && s.bank > 4500000 && f.credit >= 640) {
        if (applyCommand(s, { type: 'home', act: 'buy', id: 'condo', loan: true }).ok) applyCommand(s, { type: 'home', act: 'live', id: 'condo' });
      }
    },
    act: (s) => (s.edu.course ? 'class' : s.life.job ? 'worklate' : null),
  },
  // Studies to skill 3, then every Monday lunch puts 15% of the account into a slightly out-of-the-money weekly call or put.
  options: {
    morning: (s) => { if (s.day % 7 === 0) sweep(s); },
    tick: (s, r) => {
      if (s.tick !== T.LUNCH_START + 1 || dateOf(s.day).weekday !== 0 || skillLevel(s) < T.OPT_SKILL) return;
      const sym = pick(r, ['QBIT', 'ZIPP', 'HELX', 'PIXL', 'SUNR']);
      const kind = rand(r) < 0.6 ? 'call' : 'put';
      const ks = strikes(s, sym);
      const strike = kind === 'call' ? ks[4] : ks[2];
      const exp = expiryDay(s, 0);
      const ask = optQuote(s, sym, kind, strike, exp).ask;
      const n = Math.floor((s.cash * 0.15) / Math.max(1, ask));
      if (n > 0) applyCommand(s, { type: 'opt', act: 'buy', sym, kind, strike, exp, qty: n });
    },
  },
  // Like fade, with options: buys next-Friday calls on the day's worst loser, sells at +80% / −50% or the day before expiry.
  fadeopt: {
    morning: (s) => { if (s.day % 7 === 0) sweep(s); },
    tick: (s) => {
      if (s.tick !== T.LUNCH_START + 1) return;
      for (const o of s.opts.slice()) {
        const v = optQuote(s, o.sym, o.kind, o.strike, o.exp).bid * o.qty;
        if (v > o.cost * 1.8 || v < o.cost * 0.5 || o.exp - s.day <= 1) applyCommand(s, { type: 'opt', act: 'sell', id: o.id, qty: o.qty });
      }
      if (skillLevel(s) < T.OPT_SKILL || s.opts.length) return;
      const worst = stockIds(s).slice().sort((a, b) => dayChange(s, a) - dayChange(s, b))[0];
      if (dayChange(s, worst) > -0.025) return;
      const strike = strikes(s, worst)[3];
      const exp = expiryDay(s, 1);
      const ask = optQuote(s, worst, 'call', strike, exp).ask;
      const n = Math.floor((s.cash * 0.2) / Math.max(1, ask));
      if (n > 0) applyCommand(s, { type: 'opt', act: 'buy', sym: worst, kind: 'call', strike, exp, qty: n });
    },
  },
  // Buys a penny stock at lunch after a crash day (−15% or worse), sells at +25% / −30%.
  pennydip: {
    morning: (s) => { if (s.day % 7 === 0) sweep(s); },
    tick: (s) => {
      if (s.tick !== T.LUNCH_START + 1) return;
      for (const id of pennyIds(s)) {
        const q = qtyOf(s, id);
        if (q > 0 && (s.tickers[id].px > avgCost(s, id) * 1.25 || s.tickers[id].px < avgCost(s, id) * 0.7)) sellAll(s, id);
      }
      const worst = pennyIds(s).slice().sort((a, b) => dayChange(s, a) - dayChange(s, b))[0];
      if (dayChange(s, worst) < -0.15 && qtyOf(s, worst) === 0 && s.cash > 50000) {
        market(s, worst, 'buy', Math.floor((s.cash * 0.3) / quote(s, worst).ask));
      }
    },
  },
  // Skilled penny trader: at lunch, buys a penny stock within 2 minutes of good news, sells at +30% / −15% or the next lunch.
  pennynews: {
    morning: (s) => { if (s.day % 7 === 0) sweep(s); },
    tick: (s) => {
      if (s.tick < T.LUNCH_START || s.tick >= T.LUNCH_END) return;
      for (const id of pennyIds(s)) {
        const p = s.positions[id];
        if (!p || p.qty <= 0) continue;
        const a = avgCost(s, id), px = s.tickers[id].px;
        if (px > a * 1.3 || px < a * 0.85 || (s.tick === T.LUNCH_END - 1 && p.day !== s.day)) sellAll(s, id);
      }
      for (const n of s.news) {
        if (n.vis < s.tick - 2 || n.vis > s.tick || n.day !== s.day || !n.sym || !pennyIds(s).includes(n.sym) || n.I < 0.06) continue;
        if (qtyOf(s, n.sym) === 0 && s.cash > 50000) {
          market(s, n.sym, 'buy', Math.floor((s.cash * 0.3) / quote(s, n.sym).ask));
          const p = s.positions[n.sym];
          if (p) /** @type {any} */ (p).day = s.day;
        }
      }
    },
  },
  // Works the office job, plays slots every night and bets on sports.
  gambler: {
    evening: (s, r) => {
      if (s.bank > 30000) for (let i = 0; i < 5; i++) applyCommand(s, { type: 'casino', game: 'slots', bet: 2000 });
      if (s.bank > 30000 && dateOf(s.day).weekday === 2) applyCommand(s, { type: 'bet', game: Math.floor(rand(r) * 5), side: rand(r) < 0.5 ? 0 : 1, amt: 5000 });
    },
  },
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
      const sym = pick(r, stockIds(s));
      if (qtyOf(s, sym) > 0 && rand(r) < 0.6) sellAll(s, sym);
      else market(s, sym, 'buy', Math.floor((s.cash * 0.3) / quote(s, sym).ask));
    },
  },
  momentum: {
    morning: (s) => { if (s.day % 7 === 0) sweep(s); },
    tick: (s) => {
      if (s.tick === T.LUNCH_START) {
        for (const id of stockIds(s)) {
          const q = qtyOf(s, id);
          if (q > 0 && (s.tickers[id].px < avgCost(s, id) * 0.97 || s.tickers[id].px > avgCost(s, id) * 1.08)) sellAll(s, id);
        }
        const best = stockIds(s).slice().sort((a, b) => dayChange(s, b) - dayChange(s, a))[0];
        if (dayChange(s, best) > 0.012 && qtyOf(s, best) === 0) {
          market(s, best, 'buy', Math.floor((s.cash * 0.5) / quote(s, best).ask));
        }
      }
    },
  },
  fade: {
    morning: (s) => { if (s.day % 7 === 0) sweep(s); },
    tick: (s) => {
      if (s.tick !== T.LUNCH_START + 1) return;
      for (const id of stockIds(s)) {
        const q = qtyOf(s, id);
        if (q > 0 && (s.tickers[id].px > avgCost(s, id) * 1.04 || s.tickers[id].px < avgCost(s, id) * 0.92)) sellAll(s, id);
      }
      const worst = stockIds(s).slice().sort((a, b) => dayChange(s, a) - dayChange(s, b))[0];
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
      if (s.tick !== T.LUNCH_START + 1 && s.tick !== T.LUNCH_START + 7) return;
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

/** Shared evening life policy for all bots. @param {State} s @param {Bot} b @param {number[]} r */
function evening(s, b, r) {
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
    if (guard <= 2) b.evening?.(s, r);
    if (!l.job && s.appliedDay !== s.day) applyCommand(s, { type: 'apply', career: 'office' });
    const own = b.act?.(s);
    const id = (l.stress > 55 || l.health < 45) && l.energy >= 15 ? 'gym' : l.energy < 45 ? 'rest' : own && l.energy >= 30 ? own : 'study';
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
  /** @type {Record<string, number>} */
  const ledger = {};
  while (s.phase !== 'over' && s.day < days) {
    if (trace && s.phase === 'morning' && s.day % 182 === 0) {
      const j = s.life.job;
      console.log(`  ${bot} s${seed} d${s.day}: net ${usd(netWorth(s))} bank ${usd(s.bank)} loans ${usd(s.fin.loans.reduce((a, l) => a + l.bal, 0))} job ${j ? `${j.career} L${j.level}` : '-'} health ${Math.round(s.life.health)} chains ${s.empire.chains.map((c) => `${c.id}×${c.locations} L${c.level} ${usd(c.last || 0)}`).join(', ') || '-'} homes ${s.fin.homes.length}`);
    }
    if (s.phase === 'morning') { b.morning?.(s, r); applyCommand(s, { type: 'openMarket' }); }
    while (s.phase === 'market') { b.tick?.(s, r); advanceTick(s); }
    evening(s, b, r);
    if (trace) {
      for (const x of s.today.bills) ledger[x.label.replace(/[:\d].*$/, '')] = (ledger[x.label.replace(/[:\d].*$/, '')] || 0) - x.amt;
      for (const x of s.today.income) ledger[x.label.replace(/[:\d].*$/, '')] = (ledger[x.label.replace(/[:\d].*$/, '')] || 0) + x.amt;
    }
    if (s.phase === 'summary') applyCommand(s, { type: 'nextDay' });
  }
  if (trace) {
    console.log(Object.entries(ledger).sort((x, y) => Math.abs(y[1]) - Math.abs(x[1])).slice(0, 18).map(([k, v]) => `    ${k.padEnd(28)} ${usd(v)}`).join('\n'));
  }
  const mktRet = Math.pow(s.tickers.MKT.px / mkt0, 1 / years) - 1;
  return { net: netWorth(s), over: s.over ? s.over.reason : '', skill: skillLevel(s), fired: !s.life.job, mktRet, burn: s.life.burnouts.length };
}

/** @param {number[]} a @param {number} p */
const q = (a, p) => { const b = a.slice().sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(p * b.length))]; };
const usd = (/** @type {number} */ c) => `$${Math.round(c / 100).toLocaleString('en-US')}`;

const t0 = Date.now();
console.log(`seeds ${s0}-${s1}, ${years} years`);
console.log('bot        p10        median     p90        bust%  burnouts  level  jobless%  index/yr');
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

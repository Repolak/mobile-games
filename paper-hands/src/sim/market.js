// @ts-check
/**
 * Price model v2 (DESIGN §3). Per ticker: log price = true value (lf) + deviation (D).
 *   lf: random walk with drift; takes the permanent part of every move.
 *   D:  mean-reverting swing around the true value; flow M feeds it, so trends build and then fade.
 * One tick = 5 game minutes; the session is T.MARKET_TICKS ticks.
 */
import { T } from './tuning.js';
import { normal, rand } from './rng.js';
import { TICKERS, SECTORS } from '../content/tickers.js';
import { defKey, allHours } from './listings.js';
import { worldPush, flashAt, absTick } from './world.js';

/** @typedef {import('../content/tickers.js').TickerDef} TickerDef */

/** @typedef {import('./state.js').State} State */
/** @typedef {import('./state.js').TickerState} TickerState */

/** Ticks per hourly candle. The last candle of the day is half an hour. */
export const HOUR_TICKS = 60 / T.TICK_MIN;
/** Hourly candles per session (09:30, 10:30 … 15:30). */
export const HOURS_PER_DAY = Math.ceil(T.MARKET_TICKS / HOUR_TICKS);
const H1_CAP = HOURS_PER_DAY * 30;

/** U-shaped intraday volatility, mean 1. High at the open and close, quiet at lunch. */
export const VOL_CURVE = (() => {
  /** @type {number[]} */
  const a = [];
  const n = T.MARKET_TICKS;
  for (let t = 0; t < n; t++) a.push(0.7 + 0.9 * Math.exp(-t / (n * 0.064)) + 0.55 * Math.exp(-(n - 1 - t) / (n * 0.077)));
  const mean = a.reduce((x, y) => x + y, 0) / n;
  return a.map((x) => x / mean);
})();

/** Long-run share of time in each regime, E[vol²] across regimes, and E[curve²]. */
const REG_STATS = (() => {
  const names = Object.keys(T.REGIME);
  /** @type {Record<string, number>} */
  let p = Object.fromEntries(names.map((n) => [n, 1 / names.length]));
  for (let i = 0; i < 500; i++) {
    /** @type {Record<string, number>} */
    const q = Object.fromEntries(names.map((n) => [n, 0]));
    for (const from of names) {
      let stay = 1;
      for (const [to, pr] of Object.entries(T.REGIME[from].next)) { q[to] += p[from] * pr; stay -= pr; }
      q[from] += p[from] * stay;
    }
    p = q;
  }
  const ev2 = names.reduce((a, n) => a + p[n] * T.REGIME[n].vol ** 2, 0);
  const vc2 = VOL_CURVE.reduce((a, x) => a + x * x, 0) / VOL_CURVE.length;
  /** Average market drift per tick across regimes (calm drifts up, panic down). */
  const drift = names.reduce((a, n) => a + p[n] * T.REGIME[n].drift, 0);
  return { p, ev2, vc2, drift };
})();

/** E[I²] of a news impact sign·(floor + |N|·σ) with floor = σ/4. @param {number} sig */
export const newsVar = (sig) => { const f = sig / 4; return f * f + 2 * f * sig * 0.7979 + sig * sig; };

/**
 * Company news per trading day for a ticker: during the session and overnight.
 * @param {TickerDef} c @returns {{intra:number, night:number}}
 */
export function newsPerDay(c) {
  if (T.CLASS[c.cls].news <= 0) return { intra: 0, night: 0 };
  if (c.cls === 'penny') return { intra: T.PENNY_NEWS_PER_DAY / N_PENNY, night: 0 };
  if (c.cls === 'coin') return { intra: T.COIN_NEWS_PER_DAY / N_COIN, night: 0 };
  return { intra: T.NEWS_PER_DAY / N_NEWS, night: T.OVERNIGHT_NEWS / N_NEWS };
}

/** Each ticker's share of the news flow is fixed by the launch line-up, so listings never change it. */
const LAUNCH = Object.values(TICKERS);
export const N_NEWS = LAUNCH.filter((c) => SECTORS.includes(c.sector) && T.CLASS[c.cls].news > 0).length || 1;
export const N_PENNY = LAUNCH.filter((c) => c.cls === 'penny').length || 1;
export const N_COIN = LAUNCH.filter((c) => c.cls === 'coin').length || 1;

/**
 * Daily variance of the permanent part (true value), averaged over regimes. Used to remove the
 * volatility drag so the true value's average yearly return equals the ticker's `g`.
 * @param {TickerDef} c
 */
export function permVarDaily(c) {
  const C = T.CLASS[c.cls];
  const intraday = T.MARKET_TICKS * REG_STATS.ev2 * REG_STATS.vc2 *
    ((c.beta * T.MKT_SIGMA * T.MKT_PERM) ** 2 + (c.gamma * T.SECTOR_SIGMA * T.SECTOR_PERM) ** 2 + C.sF ** 2);
  const gap = REG_STATS.ev2 * ((c.beta * T.GAP_MKT * T.MKT_PERM) ** 2 + (C.gap * 0.5) ** 2);
  const perDay = C.news <= 0 ? 0 : c.cls === 'penny' ? T.PENNY_NEWS_PER_DAY / N_PENNY
    : c.cls === 'coin' ? T.COIN_NEWS_PER_DAY / N_COIN : (T.NEWS_PER_DAY + T.OVERNIGHT_NEWS) / N_NEWS;
  const news = perDay * newsVar(C.news) * C.perm ** 2;
  const earn = c.earnMult > 0 ? ((C.earn * c.earnMult) ** 2 * C.perm ** 2) / T.EARN_EVERY : 0;
  const macro = T.MACRO_PER_DAY * newsVar(T.MACRO_SIGMA) * (c.beta * T.MKT_PERM) ** 2;
  return intraday + gap + news + earn + macro;
}

/** Keyed by `defKey`. @type {Record<string, number>} */
const DRIFT_CACHE = {};
/**
 * Daily drift of the log true value. Stocks: ln(1+g)/252 minus half the daily variance, so the
 * average (arithmetic) yearly return is g, however wild the stock is (the typical path is lower).
 * The index fund: no drag, so its typical path grows at g: buy-and-hold is the steady road.
 * @param {TickerDef} c
 */
export function dailyDrift(c) {
  const key = defKey(c);
  if (DRIFT_CACHE[key] === undefined) {
    const regimeDrift = c.beta * T.MKT_PERM * REG_STATS.drift * T.MARKET_TICKS;
    const drag = c.cls === 'index' ? 0 : 0.5 * permVarDaily(c);
    DRIFT_CACHE[key] = Math.log(1 + c.g) / 252 - drag - regimeDrift;
  }
  return DRIFT_CACHE[key];
}

/** @param {number} lp */
const toPx = (lp) => Math.max(1, Math.round(Math.exp(lp)));

/** Shares outstanding from the starting market cap. @param {TickerDef} c */
export function sharesOf(c) {
  return c.capM > 0 ? Math.round((c.capM * 1e8) / c.px) : 0;
}

/** @param {TickerDef} c @returns {TickerState} */
export function initTicker(c) {
  const lf = Math.log(c.px);
  return {
    lf, D: 0, M: 0, H: c.h0 ?? 30, SI: T.CLASS[c.cls].si, pool: 0,
    eI: null, eL: 0, run: 0, sq: null,
    px: c.px, o: c.px, h: c.px, l: c.px, pc: c.px, v: 0,
    m5: [], h1: [], d1: [], shares: sharesOf(c),
  };
}

/** Daily Markov step of the market mood. @param {State} s */
export function regimeStep(s) {
  const next = T.REGIME[s.market.regime].next;
  let u = rand(s.rng.market);
  for (const [to, p] of Object.entries(next)) {
    if (u < p) { s.market.regime = to; return; }
    u -= p;
  }
}

/** Overnight: drift, gaps, overnight news. Starts a fresh session. @param {State} s */
export function openDay(s) {
  const rs = s.rng.market;
  const reg = T.REGIME[s.market.regime];
  const mg = normal(rs) * T.GAP_MKT * reg.vol + s.market.pool;
  s.market.pool = 0;
  for (const id of s.ids) {
    const c = s.defs[id];
    const C = T.CLASS[c.cls];
    const k = s.tickers[id];
    if (allHours(c)) {
      // Coins and futures already moved off-hours (offHoursStep); the day starts where they are.
      k.pc = k.d1.length ? k.d1[k.d1.length - 1][3] : k.px;
    } else {
      const e1 = normal(rs);
      const e2 = normal(rs);
      const news = k.pool;
      k.pool = 0;
      k.lf += dailyDrift(c) + c.beta * mg * T.MKT_PERM + e1 * C.gap * 0.5 * reg.vol + news * C.perm;
      k.D = k.D * Math.pow(1 - C.kappa, 30) + c.beta * mg * (1 - T.MKT_PERM) + e2 * C.gap * 0.5 * reg.vol + news * (1 - C.perm);
      k.M *= 0.5;
      k.pc = k.px;
      k.px = toPx(k.lf + k.D);
    }
    k.o = k.h = k.l = k.px;
    // Overnight: hype cools for ~17 hours; a big gap heats it.
    const zg = Math.abs(Math.log(k.px / k.pc)) / (Math.max(C.gap, 0.004) * reg.vol);
    k.H = clampH(k.H * T.HYPE_DECAY_HOUR ** 17.5 + Math.min(T.HYPE_MOVE_CAP, T.HYPE_MOVE * Math.max(0, zg - 1) ** 2));
    k.v = 0;
    k.m5 = [];
  }
}

/**
 * Crypto and futures move outside market hours (DESIGN §2.3): one step after each close
 * (the weeknight) and one on each weekend day or holiday. Same size as an overnight gap.
 * @param {State} s @param {boolean} weeknight the step after a close (carries the daily drift)
 */
export function offHoursStep(s, weeknight) {
  const rs = s.rng.market;
  const reg = T.REGIME[s.market.regime];
  const mg = normal(rs) * T.GAP_MKT * reg.vol;
  for (const id of s.ids) {
    const c = s.defs[id];
    if (!allHours(c)) continue;
    const C = T.CLASS[c.cls];
    const k = s.tickers[id];
    const e1 = normal(rs);
    const e2 = normal(rs);
    const news = k.pool;
    k.pool = 0;
    k.lf += (weeknight ? dailyDrift(c) : 0) + c.beta * mg * T.MKT_PERM + e1 * C.gap * 0.5 * reg.vol + news * C.perm;
    k.D = k.D * Math.pow(1 - C.kappa, 30) + c.beta * mg * (1 - T.MKT_PERM) + e2 * C.gap * 0.5 * reg.vol + news * (1 - C.perm);
    k.M *= 0.5;
    k.px = toPx(k.lf + k.D);
  }
}

/** One 5-minute tick for every ticker. Uses s.tick for the vol curve and hourly candles. @param {State} s */
export function marketTick(s) {
  const rs = s.rng.market;
  const reg = T.REGIME[s.market.regime];
  const vc = VOL_CURVE[Math.min(s.tick, T.MARKET_TICKS - 1)];
  const sc = reg.vol * vc;
  const mShock = s.market.pool * T.SHOCK_RATE;
  s.market.pool -= mShock;
  const m = reg.drift + normal(rs) * T.MKT_SIGMA * sc + mShock;
  /** @type {Record<string, number>} */
  const sec = {};
  for (const name of SECTORS) sec[name] = normal(rs) * T.SECTOR_SIGMA * sc;
  const newHour = s.tick % HOUR_TICKS === 0;
  const flash = flashAt(s, absTick(s));

  for (const id of s.ids) {
    const c = s.defs[id];
    const C = T.CLASS[c.cls];
    const k = s.tickers[id];
    const shock = k.pool * T.SHOCK_RATE;
    k.pool -= shock;
    const fm = c.beta * m;
    const fs = c.gamma * (sec[c.sector] || 0);
    const eF = normal(rs);
    const eD = normal(rs);
    const eM = normal(rs);
    const wp = worldPush(s, id);
    k.lf += k.run + fm * T.MKT_PERM + fs * T.SECTOR_PERM + C.sF * sc * eF + shock * C.perm + wp.f + c.beta * flash;
    k.M = C.rho * k.M + C.sM * sc * eM + hypePush(k.H, C.sM, reg.vol);
    k.D = k.D * (1 - C.kappa) + k.M + fm * (1 - T.MKT_PERM) + fs * (1 - T.SECTOR_PERM) + C.sD * sc * eD + shock * (1 - C.perm) + squeezeStep(k) + wp.d;

    const o = k.px;
    const px = toPx(k.lf + k.D);
    const wig = Math.abs(normal(rs)) * C.sD * sc * 0.5;
    const hi = Math.max(o, px, Math.round(Math.max(o, px) * (1 + wig)));
    const lo = Math.max(1, Math.min(o, px, Math.round(Math.min(o, px) * (1 - wig))));
    const vol = Math.round(C.vol * vc * (1 + Math.min(4, Math.abs(shock) * 50)) * Math.exp(normal(rs) * 0.35));
    k.px = px;
    if (hi > k.h) k.h = hi;
    if (lo < k.l) k.l = lo;
    k.v += vol;
    k.m5.push([o, hi, lo, px, vol]);
    if (newHour || !k.h1.length) {
      k.h1.push([o, hi, lo, px, vol, s.tradingDay * HOURS_PER_DAY + Math.floor(s.tick / HOUR_TICKS), r5(k.lf)]);
      if (k.h1.length > H1_CAP) k.h1.splice(0, k.h1.length - H1_CAP);
    } else {
      const b = k.h1[k.h1.length - 1];
      if (b[1] < hi) b[1] = hi;
      if (b[2] > lo) b[2] = lo;
      b[3] = px;
      b[4] += vol;
      b[6] = r5(k.lf);
    }
  }
  if ((s.tick + 1) % HOUR_TICKS === 0 || s.tick === T.MARKET_TICKS - 1) hourEnd(s);
}

/** @param {number} x */
const r5 = (x) => Math.round(x * 1e5) / 1e5;
/** @param {number} h */
const clampH = (h) => Math.max(0, Math.min(100, h));

/** Flow added by hype above HYPE_PUSH_AT (crowds pile in). @param {number} H @param {number} sM @param {number} vol */
export const hypePush = (H, sM, vol) => (H > T.HYPE_PUSH_AT ? T.HYPE_PUSH * sM * ((H - T.HYPE_PUSH_AT) / 40) * vol : 0);

/** This tick's slice of a squeeze (or the dump after it), added to D. @param {TickerState} k */
function squeezeStep(k) {
  const q = k.sq;
  if (!q) return 0;
  const x = q.left / q.n;
  q.left -= x;
  q.n--;
  if (q.n <= 0) {
    if (q.up) {
      // The squeeze ends: the crowd leaves and the price dumps most of the run.
      k.sq = { up: false, left: -q.tot * q.dump, n: T.MARKET_TICKS, tot: q.tot, dump: q.dump };
      k.H = 25;
    } else k.sq = null;
  }
  return x;
}

/** End of each hourly candle: hype, short interest, squeeze trigger. @param {State} s */
function hourEnd(s) {
  const rs = s.rng.market;
  for (const id of s.ids) {
    const c = s.defs[id];
    const C = T.CLASS[c.cls];
    const k = s.tickers[id];
    const b = k.h1[k.h1.length - 1];
    // Typical hourly move: the class's median day (tuned) as a σ, spread over the session.
    const sigH = ((T.CLASS_TARGET[c.cls] / 0.6745) * T.REGIME[s.market.regime].vol) / Math.sqrt(HOURS_PER_DAY);
    const z = Math.abs(Math.log(b[3] / b[0])) / sigH;
    const sdM = C.sM / Math.sqrt(1 - C.rho ** 2);
    k.H = clampH(k.H * T.HYPE_DECAY_HOUR + T.HYPE_BASE_HOUR
      + Math.min(T.HYPE_MOVE_CAP, T.HYPE_MOVE * Math.max(0, z - 1) ** 2)
      + Math.min(T.HYPE_FLOW_CAP, T.HYPE_FLOW * Math.max(0, k.M / sdM - 1)));
    k.SI = Math.max(0, Math.min(0.5, k.SI + (C.si - k.SI) * T.SI_PULL_HOUR + normal(rs) * T.SI_NOISE_HOUR));
    const u = rand(rs);
    if (c.cls === 'index' || k.sq || k.SI <= T.SQ_SI || k.H <= T.SQ_H || k.d1.length < 2) continue;
    if (k.px / k.d1[k.d1.length - 2][3] - 1 <= T.SQ_RUN || u >= T.SQ_CHANCE) continue;
    const tot = 0.4 + rand(rs) * 1.1;
    const n = Math.round(T.MARKET_TICKS * (1 + rand(rs) * 4));
    k.sq = { up: true, left: tot, n, tot, dump: 0.5 + rand(rs) * 0.3 };
    k.SI /= 2;
    // Squeeze Shield (NV18): shorts cover at the next tick's price.
    const p = s.positions[id];
    if (s.nodes.NV18 && p && p.qty < 0) s.orders.push({ id: s.nextId++, sym: id, side: 'buy', type: 'market', qty: -p.qty, price: 0 });
  }
}

/** Store today's daily candle; penny and coin reverse splits. @param {State} s */
export function closeDay(s) {
  for (const id of s.ids) {
    const k = s.tickers[id];
    const cls = s.defs[id].cls;
    if ((cls === 'penny' || cls === 'coin') && k.px < T.PENNY_SPLIT_BELOW) reverseSplit(s, id);
    k.d1.push([k.o, k.h, k.l, k.px, k.v, r5(k.lf)]);
    if (k.d1.length > T.D1_CAP) k.d1.splice(0, k.d1.length - T.D1_CAP);
  }
}

/**
 * 1-for-10 reverse split: price ×10, shares ÷10 (fractions paid in cash). Keeps penny stocks tradable.
 * @param {State} s @param {string} id
 */
function reverseSplit(s, id) {
  const k = s.tickers[id];
  k.lf += Math.log(10);
  for (const key of /** @type {const} */ (['px', 'o', 'h', 'l', 'pc'])) k[key] *= 10;
  for (const arr of [k.m5, k.h1, k.d1]) for (const b of arr) for (let i = 0; i < 4; i++) b[i] *= 10;
  for (const b of k.h1) b[6] = r5(b[6] + Math.log(10));
  for (const b of k.d1) b[5] = r5(b[5] + Math.log(10));
  k.shares = Math.round(k.shares / 10);
  const p = s.positions[id];
  if (p) {
    const q = Math.trunc(p.qty / 10);
    const left = p.qty - q * 10;
    s.cash += left * Math.round(k.px / 10);
    p.cost = p.qty ? Math.round((p.cost * q * 10) / p.qty) : 0;
    p.qty = q;
    if (q === 0) delete s.positions[id];
  }
  s.orders = s.orders.filter((o) => o.sym !== id);
  s.news.push({ id: s.nextId++, day: s.day, tick: s.tick, vis: -1, sym: id, text: `${s.defs[id].name} does a 1-for-10 reverse split`, I: 0, kind: 'news' });
}

/**
 * Current bid/ask in cents.
 * @param {State} s
 * @param {string} id
 */
export function quote(s, id) {
  const c = s.defs[id];
  const k = s.tickers[id];
  const reg = T.REGIME[s.market.regime];
  const bps = T.CLASS[c.cls].bps * reg.spread * (1 + Math.min(3, Math.abs(k.pool) * 15)) * (1 + (k.H / 100) * 0.3);
  const spread = Math.max(1, Math.round((k.px * bps) / 10000));
  const bid = Math.max(1, k.px - Math.floor(spread / 2));
  return { bid, ask: bid + spread, mid: k.px, spread };
}

/**
 * Extra cents per share for a big order against thin volume.
 * @param {State} s
 * @param {string} id
 * @param {number} qty
 */
export function slippage(s, id, qty) {
  const k = s.tickers[id];
  const C = T.CLASS[s.defs[id].cls];
  const mv = k.m5.length ? k.m5[k.m5.length - 1][4] : Math.round(C.vol * VOL_CURVE[0]);
  const ratio = Math.min(T.SLIP_CAP, qty / Math.max(1, mv * T.SLIP_DEPTH));
  if (ratio < 0.2) return 0;
  return Math.round(quote(s, id).spread * ratio);
}

/** Percent change vs previous close. @param {State} s @param {string} id */
export function dayChange(s, id) {
  const k = s.tickers[id];
  return k.pc ? (k.px - k.pc) / k.pc : 0;
}

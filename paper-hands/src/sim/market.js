// @ts-check
/** Price model: factor returns + mean reversion to fair value + news shocks. */
import { T } from './tuning.js';
import { normal, rand } from './rng.js';
import { TICKERS, TICKER_IDS, SECTORS } from '../content/tickers.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {import('./state.js').TickerState} TickerState */

/** U-shaped intraday volatility, mean 1. High at the open and close, quiet at lunch. */
export const VOL_CURVE = (() => {
  /** @type {number[]} */
  const a = [];
  for (let t = 0; t < T.MARKET_TICKS; t++) {
    a.push(0.7 + 0.9 * Math.exp(-t / 25) + 0.55 * Math.exp(-(T.MARKET_TICKS - 1 - t) / 30));
  }
  const mean = a.reduce((x, y) => x + y, 0) / a.length;
  return a.map((x) => x / mean);
})();

/** @param {number} lp */
const toPx = (lp) => Math.max(1, Math.round(Math.exp(lp)));

/** @param {string} id @returns {TickerState} */
export function initTicker(id) {
  const c = TICKERS[id];
  const lp = Math.log(c.px);
  return { lp, lf: lp, pool: 0, px: c.px, o: c.px, h: c.px, l: c.px, pc: c.px, v: 0, m1: [], d1: [] };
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

/** Overnight: growth, gaps, and any overnight news pools. Starts a fresh session. @param {State} s */
export function openDay(s) {
  const rs = s.rng.market;
  const reg = T.REGIME[s.market.regime];
  const mg = normal(rs) * T.GAP_SIGMA * reg.vol + s.market.pool;
  s.market.pool = 0;
  for (const id of TICKER_IDS) {
    const c = TICKERS[id];
    const k = s.tickers[id];
    k.lf += c.growth / 252 + c.beta * mg * T.MKT_PERM;
    k.lp += c.beta * mg + normal(rs) * T.GAP_SIGMA * c.gap * reg.vol * 0.7 + k.pool;
    k.pool = 0;
    k.pc = k.px;
    k.px = toPx(k.lp);
    k.o = k.h = k.l = k.px;
    k.v = 0;
    k.m1 = [];
  }
}

/** One market minute for every ticker. Uses s.tick for the vol curve. @param {State} s */
export function marketTick(s) {
  const rs = s.rng.market;
  const reg = T.REGIME[s.market.regime];
  const vc = VOL_CURVE[Math.min(s.tick, T.MARKET_TICKS - 1)];
  const scale = reg.vol * vc * T.VOL_MULT;
  const mShock = s.market.pool * T.SHOCK_RATE;
  s.market.pool -= mShock;
  const m = reg.drift + normal(rs) * T.MKT_SIGMA * scale + mShock;
  /** @type {Record<string, number>} */
  const sec = {};
  for (const name of SECTORS) sec[name] = normal(rs) * T.SECTOR_SIGMA * scale;

  for (const id of TICKER_IDS) {
    const c = TICKERS[id];
    const k = s.tickers[id];
    const shock = k.pool * T.SHOCK_RATE;
    k.pool -= shock;
    const fm = c.beta * m;
    const fs = c.gamma * (sec[c.sector] || 0);
    k.lf += fm * T.MKT_PERM + fs * T.SECTOR_PERM;
    const idio = normal(rs) * c.sigma * scale;
    k.lp += fm + fs + idio + T.KAPPA * c.kappa * (k.lf - k.lp) + shock;

    const o = k.px;
    const px = toPx(k.lp);
    const wig = Math.abs(normal(rs)) * c.sigma * scale * 0.6;
    const hi = Math.max(o, px, Math.round(Math.max(o, px) * (1 + wig)));
    const lo = Math.max(1, Math.min(o, px, Math.round(Math.min(o, px) * (1 - wig))));
    const vol = Math.round(c.vol * vc * (1 + Math.min(4, Math.abs(shock) * 200)) * Math.exp(normal(rs) * 0.35));
    k.px = px;
    if (hi > k.h) k.h = hi;
    if (lo < k.l) k.l = lo;
    k.v += vol;
    k.m1.push([o, hi, lo, px, vol]);
  }
}

/** Store today's daily candle. @param {State} s */
export function closeDay(s) {
  for (const id of TICKER_IDS) {
    const k = s.tickers[id];
    if (TICKERS[id].sector === 'penny' && k.px < T.PENNY_SPLIT_BELOW) reverseSplit(s, id);
    k.d1.push([k.o, k.h, k.l, k.px, k.v]);
    if (k.d1.length > T.D1_CAP) k.d1.splice(0, k.d1.length - T.D1_CAP);
  }
}

/**
 * 1-for-10 reverse split: price ×10, shares ÷10 (fractions paid in cash). Keeps penny stocks tradable.
 * @param {State} s @param {string} id
 */
function reverseSplit(s, id) {
  const k = s.tickers[id];
  const f = Math.log(10);
  k.lp += f; k.lf += f;
  for (const key of /** @type {const} */ (['px', 'o', 'h', 'l', 'pc'])) k[key] *= 10;
  for (const b of k.m1) for (let i = 0; i < 4; i++) b[i] *= 10;
  for (const b of k.d1) for (let i = 0; i < 4; i++) b[i] *= 10;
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
  s.news.push({ id: s.nextId++, day: s.day, tick: s.tick, vis: -1, sym: id, text: `${TICKERS[id].name} does a 1-for-10 reverse split`, I: 0, kind: 'news' });
}

/**
 * Current bid/ask in cents.
 * @param {State} s
 * @param {string} id
 */
export function quote(s, id) {
  const c = TICKERS[id];
  const k = s.tickers[id];
  const reg = T.REGIME[s.market.regime];
  const bps = c.bps * reg.spread * (1 + Math.min(3, Math.abs(k.pool) * 60));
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
  const c = TICKERS[id];
  const mv = k.m1.length ? k.m1[k.m1.length - 1][4] : Math.round(c.vol * VOL_CURVE[0]);
  const ratio = Math.min(T.SLIP_CAP, qty / Math.max(1, mv * T.SLIP_DEPTH));
  if (ratio < 0.2) return 0;
  return Math.round(quote(s, id).spread * ratio);
}

/** Percent change vs previous close. @param {State} s @param {string} id */
export function dayChange(s, id) {
  const k = s.tickers[id];
  return k.pc ? (k.px - k.pc) / k.pc : 0;
}

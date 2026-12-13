// @ts-check
/** Positions, equity, buying power, margin math. All money in int cents. */
import { T } from './tuning.js';
import { TICKER_IDS } from '../content/tickers.js';
import { assetValue, loanTotal } from './finance.js';
import { optionsValue } from './options.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {{qty:number, cost:number}} Position */

/**
 * Apply a signed fill (+buy, -sell) to a position. Returns realized P&L in cents.
 * `cost` is the signed basis: qty 10 at $5 = 5000; short 10 at $5 = -5000.
 * @param {Position} p
 * @param {number} signed
 * @param {number} px
 */
export function applyFill(p, signed, px) {
  let realized = 0;
  let rest = Math.abs(signed);
  const dir = Math.sign(signed);
  if (p.qty !== 0 && Math.sign(p.qty) !== dir) {
    const close = Math.min(rest, Math.abs(p.qty));
    const basis = Math.round((p.cost * close) / Math.abs(p.qty));
    realized = Math.sign(p.qty) * close * px - basis;
    p.qty -= Math.sign(p.qty) * close;
    p.cost -= basis;
    if (p.qty === 0) p.cost = 0;
    rest -= close;
  }
  if (rest > 0) {
    p.qty += dir * rest;
    p.cost += dir * rest * px;
  }
  return realized;
}

/** @param {State} s @param {string} id */
export const qtyOf = (s, id) => (s.positions[id] ? s.positions[id].qty : 0);

/** @param {State} s */
export function longMV(s) {
  let v = 0;
  for (const id of TICKER_IDS) { const q = qtyOf(s, id); if (q > 0) v += q * s.tickers[id].px; }
  return v;
}

/** Absolute value of short positions. @param {State} s */
export function shortMV(s) {
  let v = 0;
  for (const id of TICKER_IDS) { const q = qtyOf(s, id); if (q < 0) v -= q * s.tickers[id].px; }
  return v;
}

/** Broker account value. @param {State} s */
export const equity = (s) => s.cash + longMV(s) - shortMV(s) + optionsValue(s);

/** @param {State} s */
export const pendingTransfers = (s) => s.transfers.reduce((a, t) => a + t.amt, 0);

/** Everything you own minus what you owe. @param {State} s */
export const netWorth = (s) => s.bank + equity(s) + pendingTransfers(s) - s.debt + assetValue(s) - loanTotal(s);

/** @param {State} s */
export const gross = (s) => longMV(s) + shortMV(s);

/** @param {State} s */
export function buyingPower(s) {
  if (!s.marginOn) return Math.max(0, s.cash);
  return Math.max(0, T.MARGIN_INIT * equity(s) - gross(s));
}

/** Equity needed to avoid a margin call. @param {State} s */
export const maintenance = (s) => Math.round(T.MAINT_LONG * longMV(s) + T.MAINT_SHORT * shortMV(s));

/**
 * Can this trade go through? Trades that shrink exposure are always allowed.
 * @param {State} s @param {string} id @param {number} signed @param {number} px
 * @returns {string|null} error text, or null when OK
 */
export function tradeError(s, id, signed, px) {
  const q = qtyOf(s, id);
  const after = q + signed;
  const shrinks = Math.abs(after) <= Math.abs(q) && Math.sign(after) !== -Math.sign(q);
  if (shrinks) return null;
  if (!s.marginOn) {
    if (after < 0) return 'Short selling needs margin';
    if (signed * px > s.cash) return 'Not enough cash';
    return null;
  }
  const g = gross(s) - Math.abs(q) * px + Math.abs(after) * px;
  if (g > T.MARGIN_INIT * equity(s)) return 'Not enough buying power';
  return null;
}

/** Average cost per share in cents (0 if flat). @param {State} s @param {string} id */
export function avgCost(s, id) {
  const p = s.positions[id];
  return p && p.qty ? Math.round(p.cost / p.qty) : 0;
}

/** Unrealized P&L in cents. @param {State} s @param {string} id */
export function unrealized(s, id) {
  const p = s.positions[id];
  return p && p.qty ? p.qty * s.tickers[id].px - p.cost : 0;
}

// @ts-check
/** Positions, equity, buying power, margin math. All money in int cents. */
import { T } from './tuning.js';
import { assetValue, loanTotal } from './finance.js';
import { optionsValue, optReserve, coveredShares } from './options.js';

/** @typedef {import('./state.js').State} State */
/**
 * Futures positions also keep `mark`: the price their P&L was last settled at (DESIGN §5.6).
 * @typedef {{qty:number, cost:number, mark?:number}} Position
 */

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

/** Is it a futures contract? @param {State} s @param {string} id */
export const isFut = (s, id) => s.defs[id].cls === 'fut';

/** Value of long stock and coin positions (futures excluded). @param {State} s */
export function longMV(s) {
  let v = 0;
  for (const id of s.ids) { const q = qtyOf(s, id); if (q > 0 && !isFut(s, id)) v += q * s.tickers[id].px; }
  return v;
}

/** Absolute value of short stock positions. @param {State} s */
export function shortMV(s) {
  let v = 0;
  for (const id of s.ids) { const q = qtyOf(s, id); if (q < 0 && !isFut(s, id)) v -= q * s.tickers[id].px; }
  return v;
}

/** Futures P&L since the last settlement (it sits outside cash until the close). @param {State} s */
export function futOpen(s) {
  let v = 0;
  for (const id of s.ids) {
    const p = s.positions[id];
    if (p && p.qty && isFut(s, id)) v += p.qty * s.defs[id].mult * (s.tickers[id].px - (p.mark ?? s.tickers[id].px));
  }
  return v;
}

/** Face value of all futures held (absolute). @param {State} s */
export function futNotional(s) {
  let v = 0;
  for (const id of s.ids) { const q = qtyOf(s, id); if (q && isFut(s, id)) v += Math.abs(q) * s.defs[id].mult * s.tickers[id].px; }
  return v;
}

/** Stock leverage: 2×, 3× with NV11, 4× with NV16. @param {State} s */
export const leverage = (s) => T.LEVERAGE[s.nodes.NV16 ? 2 : s.nodes.NV11 ? 1 : 0];

/** Futures leverage: 10×, 15× with NV17. Futures Margin (NV15) cuts margin 20%. @param {State} s */
export const futLeverage = (s) => (s.nodes.NV17 ? T.FUT_LEV_PRO : T.FUT_LEV) / (s.nodes.NV15 ? 0.8 : 1);

/** Margin the futures tie up. @param {State} s @param {number} [notional] */
export const futMargin = (s, notional = futNotional(s)) => Math.round(notional / futLeverage(s));

/** Broker account value. @param {State} s */
export const equity = (s) => s.cash + longMV(s) - shortMV(s) + optionsValue(s) + futOpen(s);

/** @param {State} s */
export const pendingTransfers = (s) => s.transfers.reduce((a, t) => a + t.amt, 0);

/** Everything you own minus what you owe. @param {State} s */
export const netWorth = (s) => s.bank + equity(s) + pendingTransfers(s) - s.debt + assetValue(s) - loanTotal(s);

/** @param {State} s */
export const gross = (s) => longMV(s) + shortMV(s);

/** Cash or margin free for new stock buys. @param {State} s */
export function buyingPower(s) {
  if (!s.marginOn) return Math.max(0, s.cash - futMargin(s) - optReserve(s));
  return Math.max(0, leverage(s) * (equity(s) - futMargin(s) - optReserve(s)) - gross(s));
}

/** Equity needed to avoid a margin call. @param {State} s */
export const maintenance = (s) => Math.round(T.MAINT_LONG * longMV(s) + T.MAINT_SHORT * shortMV(s) + T.FUT_MAINT * futMargin(s));

/**
 * Can this trade go through? Trades that shrink exposure are always allowed.
 * @param {State} s @param {string} id @param {number} signed @param {number} px
 * @returns {string|null} error text, or null when OK
 */
export function tradeError(s, id, signed, px) {
  const q = qtyOf(s, id);
  const after = q + signed;
  if (signed < 0 && q > 0 && after < coveredShares(s, id)) return 'Those shares cover calls you sold. Buy the calls back first.';
  const shrinks = Math.abs(after) <= Math.abs(q) && Math.sign(after) !== -Math.sign(q);
  if (shrinks) return null;
  if (isFut(s, id)) {
    // Closing or shrinking a futures position is always allowed.
    if (Math.abs(after) <= Math.abs(q) && Math.sign(after) !== -Math.sign(q)) return null;
    if (equity(s) < T.FUT_MIN_EQUITY) return 'Futures need $25,000 in your broker account';
    const mult = s.defs[id].mult;
    const n = futNotional(s) + (Math.abs(after) - Math.abs(q)) * mult * px;
    const stocks = s.marginOn ? gross(s) / leverage(s) : longMV(s);
    if (stocks + futMargin(s, n) > equity(s)) return 'Not enough margin for this many contracts';
    return null;
  }
  if (!s.marginOn) {
    if (after < 0) return 'Short selling needs margin';
    if (signed * px > s.cash - futMargin(s) - optReserve(s)) return 'Not enough cash';
    return null;
  }
  if (after < 0 && s.tickers[id].SI > T.HTB_SI && !s.nodes.NV7) return 'Hard to borrow: too many shorts already';
  const g = gross(s) - Math.abs(q) * px + Math.abs(after) * px;
  if (g > leverage(s) * (equity(s) - futMargin(s) - optReserve(s))) return 'Not enough buying power';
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
  if (!p || !p.qty) return 0;
  return (p.qty * s.tickers[id].px - p.cost) * (s.defs[id].cls === 'fut' ? s.defs[id].mult : 1);
}

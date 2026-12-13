// @ts-check
/** Order execution: market fills, pending limit/stop orders, margin calls. */
import { T } from './tuning.js';
import { TICKERS, TICKER_IDS } from '../content/tickers.js';
import { quote, slippage } from './market.js';
import { applyFill, tradeError, equity, maintenance, qtyOf, shortMV } from './portfolio.js';
import { dateOf } from './clock.js';
import { tradeXp, first } from './progression.js';
import { msg, clamp, fmtUsd, clampE } from './life.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {import('./state.js').Order} Order */

/**
 * Fill price for a market order, slippage included.
 * @param {State} s @param {string} id @param {'buy'|'sell'} side @param {number} qty
 */
export function fillPrice(s, id, side, qty) {
  const q = quote(s, id);
  const slip = slippage(s, id, qty);
  return side === 'buy' ? q.ask + slip : Math.max(1, q.bid - slip);
}

/**
 * Execute now at `px` (or the market price). Returns an error or null.
 * @param {State} s @param {string} id @param {'buy'|'sell'} side @param {number} qty
 * @param {{px?:number, force?:boolean, label?:string}} [opt]
 */
export function execute(s, id, side, qty, opt = {}) {
  const px = opt.px ?? fillPrice(s, id, side, qty);
  const signed = side === 'buy' ? qty : -qty;
  if (!opt.force) {
    const err = tradeError(s, id, signed, px);
    if (err) return err;
  }
  const p = s.positions[id] || (s.positions[id] = { qty: 0, cost: 0 });
  // Cost of the part being closed (for trade XP).
  const closing = p.qty !== 0 && Math.sign(p.qty) !== Math.sign(signed) ? Math.min(qty, Math.abs(p.qty)) : 0;
  const closedBasis = closing ? Math.abs(Math.round((p.cost * closing) / p.qty)) : 0;
  const opensShort = signed < 0 && p.qty - closing <= 0 && qty > closing;
  const r = applyFill(p, signed, px);
  if (p.qty === 0) delete s.positions[id];
  s.cash -= signed * px;
  const year = String(dateOf(s.day).year);
  s.realized[year] = (s.realized[year] || 0) + r;
  s.today.realized += r;
  s.today.trades++;
  s.life.energy = clampE(s, s.life.energy - T.TRADE_ENERGY);
  if (closing) tradeXp(s, r, closedBasis, 'stock');
  first(s, 'trade', 'trade');
  if (opensShort) first(s, 'short', 'short sale');
  if (TICKERS[id].cls === 'penny') first(s, 'penny', 'penny stock trade');
  const verb = side === 'buy' ? 'Bought' : 'Sold';
  const tail = r ? ` (${r > 0 ? '+' : '−'}${fmtUsd(Math.abs(r))})` : '';
  msg(s, r < 0 ? 'bad' : 'good', `${opt.label || ''}${verb} ${qty} ${id} @ ${fmtUsd(px)}${tail}`);
  return null;
}

/**
 * Check pending orders against current quotes. Fills or cancels them.
 * @param {State} s
 */
export function checkOrders(s) {
  if (!s.orders.length) return;
  /** @type {Order[]} */
  const keep = [];
  for (const o of s.orders.slice().sort((a, b) => a.id - b.id)) {
    const q = quote(s, o.sym);
    let px = 0;
    if (o.type === 'limit') {
      if (o.side === 'buy' && q.ask <= o.price) px = Math.min(o.price, fillPrice(s, o.sym, 'buy', o.qty));
      if (o.side === 'sell' && q.bid >= o.price) px = Math.max(o.price, fillPrice(s, o.sym, 'sell', o.qty));
    } else {
      if (o.side === 'sell' && q.bid <= o.price) px = fillPrice(s, o.sym, 'sell', o.qty);
      if (o.side === 'buy' && q.ask >= o.price) px = fillPrice(s, o.sym, 'buy', o.qty);
    }
    if (!px) { keep.push(o); continue; }
    const err = execute(s, o.sym, o.side, o.qty, { px, label: o.type === 'stop' ? 'Stop hit: ' : 'Limit filled: ' });
    if (err) msg(s, 'bad', `Order canceled (${o.side} ${o.qty} ${o.sym}): ${err}`);
  }
  s.orders = keep;
}

/** @param {State} s @param {string} why */
export function cancelAll(s, why) {
  if (s.orders.length) msg(s, 'info', `${s.orders.length} open order(s) expired ${why}`);
  s.orders = [];
}

/** Margin call check, once per tick. @param {State} s */
export function marginCheck(s) {
  if (s.cash >= 0 && shortMV(s) === 0) { s.callTicks = 0; return; }
  const eq = equity(s);
  if (eq >= maintenance(s)) { s.callTicks = 0; return; }
  s.callTicks++;
  if (s.callTicks === 1) msg(s, 'bad', `Margin call! Add cash or cut positions within ${T.MARGIN_GRACE} minutes.`);
  if (s.callTicks <= T.MARGIN_GRACE && eq > 0) return;
  // Force-close the biggest position.
  let best = '';
  let size = 0;
  for (const id of TICKER_IDS) {
    const v = Math.abs(qtyOf(s, id) * s.tickers[id].px);
    if (v > size) { size = v; best = id; }
  }
  if (!best) return;
  const q = qtyOf(s, best);
  execute(s, best, q > 0 ? 'sell' : 'buy', Math.abs(q), { force: true, label: 'Margin call: ' });
}

/** Overnight interest on margin debt and short borrow fees. @param {State} s */
export function chargeFinancing(s) {
  let fee = 0;
  if (s.cash < 0) fee += Math.round((-s.cash * T.MARGIN_RATE * (s.nodes.NV6 ? 0.75 : 1)) / 252);
  fee += Math.round((shortMV(s) * T.BORROW_RATE * (s.nodes.NV7 ? 0.7 : 1)) / 252);
  if (fee > 0) {
    s.cash -= fee;
    s.today.bills.push({ label: 'Margin interest and fees', amt: fee });
  }
}

/** @param {string} id */
export const unlockOf = (id) => TICKERS[id].unlock;

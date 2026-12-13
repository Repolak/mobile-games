// @ts-check
/** Order execution: market fills, pending limit/stop orders, margin calls. */
import { T } from './tuning.js';
import { quote, slippage } from './market.js';
import { applyFill, tradeError, equity, maintenance, qtyOf, shortMV, isFut, futMargin, futLeverage, futNotional, unrealized } from './portfolio.js';
import { dateOf } from './clock.js';
import { tradeXp, first } from './progression.js';
import { msg, clamp, fmtUsd, clampE } from './life.js';
import { tradeImpact } from './capital.js';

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
 * @param {{px?:number, force?:boolean, noImpact?:boolean, label?:string}} [opt]  noImpact: a fixed-price block (tender) that skips the big-buy price push
 */
export function execute(s, id, side, qty, opt = {}) {
  const signed = side === 'buy' ? qty : -qty;
  // A big trade pays the average of the price before and after its own push (DESIGN §14.4).
  const impact = opt.noImpact || isFut(s, id) ? 1 : tradeImpact(s, id, signed, false);
  const px = Math.max(1, Math.round((opt.px ?? fillPrice(s, id, side, qty)) * (1 + impact) / 2));
  if (!opt.force) {
    const err = tradeError(s, id, signed, px);
    if (err) return err;
  }
  if (isFut(s, id)) return executeFut(s, id, side, qty, px, opt.label || '');
  const p = s.positions[id] || (s.positions[id] = { qty: 0, cost: 0 });
  // Cost of the part being closed (for trade XP).
  const closing = p.qty !== 0 && Math.sign(p.qty) !== Math.sign(signed) ? Math.min(qty, Math.abs(p.qty)) : 0;
  const closedBasis = closing ? Math.abs(Math.round((p.cost * closing) / p.qty)) : 0;
  const opensShort = signed < 0 && p.qty - closing <= 0 && qty > closing;
  const r = applyFill(p, signed, px);
  if (p.qty === 0) delete s.positions[id];
  s.cash -= signed * px;
  if (impact !== 1) tradeImpact(s, id, signed, true);
  const year = String(dateOf(s.day).year);
  s.realized[year] = (s.realized[year] || 0) + r;
  s.today.realized += r;
  s.today.trades++;
  s.life.energy = clampE(s, s.life.energy - T.TRADE_ENERGY);
  if (closing) tradeXp(s, r, closedBasis, 'stock');
  first(s, 'trade', 'trade');
  if (opensShort) first(s, 'short', 'short sale');
  if (s.defs[id].cls === 'penny') first(s, 'penny', 'penny stock trade');
  const verb = side === 'buy' ? 'Bought' : 'Sold';
  const tail = r ? ` (${r > 0 ? '+' : '−'}${fmtUsd(Math.abs(r))})` : '';
  msg(s, r < 0 ? 'bad' : 'good', `${opt.label || ''}${verb} ${qty} ${id} @ ${fmtUsd(px)}${tail}`);
  return null;
}

/** @param {State} s @param {number} r */
function book(s, r) {
  const year = String(dateOf(s.day).year);
  s.realized[year] = (s.realized[year] || 0) + r;
  s.today.realized += r;
}

/**
 * Settle a futures position's P&L into cash at price px (DESIGN §5.6: marked to market).
 * @param {State} s @param {string} id @param {number} px
 */
function settle(s, id, px) {
  const p = s.positions[id];
  if (!p || !p.qty) return 0;
  const d = p.qty * s.defs[id].mult * (px - (p.mark ?? px));
  s.cash += d;
  book(s, d);
  p.mark = px;
  return d;
}

/**
 * Futures fill: no cash changes hands, only margin. The position is settled to the fill price
 * first, so every contract carries one mark.
 * @param {State} s @param {string} id @param {'buy'|'sell'} side @param {number} qty @param {number} px @param {string} label
 */
function executeFut(s, id, side, qty, px, label) {
  const signed = side === 'buy' ? qty : -qty;
  const mult = s.defs[id].mult;
  const p = s.positions[id] || (s.positions[id] = { qty: 0, cost: 0, mark: px });
  settle(s, id, px);
  const closing = p.qty !== 0 && Math.sign(p.qty) !== Math.sign(signed) ? Math.min(qty, Math.abs(p.qty)) : 0;
  const closedBasis = closing ? Math.abs(Math.round((p.cost * closing) / p.qty)) : 0;
  const r = applyFill(p, signed, px) * mult;
  p.mark = px;
  if (p.qty === 0) delete s.positions[id];
  s.today.trades++;
  s.life.energy = clampE(s, s.life.energy - T.TRADE_ENERGY);
  // XP counts the gain on the margin put up, like any leveraged trade.
  if (closing) tradeXp(s, r, Math.round((closedBasis * mult) / futLeverage(s)), 'stock');
  first(s, 'futures', 'futures trade');
  const tail = r ? ` (${r > 0 ? '+' : '−'}${fmtUsd(Math.abs(r))} since entry)` : '';
  msg(s, r < 0 ? 'bad' : 'good', `${label}${side === 'buy' ? 'Bought' : 'Sold'} ${qty} ${id} contract${qty > 1 ? 's' : ''} @ ${fmtUsd(px)}${tail}`);
  return null;
}

/** At the close: every futures position settles into cash. @param {State} s */
export function settleFutures(s) {
  for (const id of s.ids) if (isFut(s, id) && qtyOf(s, id)) settle(s, id, s.tickers[id].px);
}

/**
 * Check pending orders against current quotes. Fills or cancels them.
 * @param {State} s
 */
export function checkOrders(s) {
  if (!s.orders.length) return;
  /** @type {Order[]} */
  const keep = [];
  /** Orders canceled because their bracket partner filled. */
  const gone = new Set();
  for (const o of s.orders.slice().sort((a, b) => a.id - b.id)) {
    if (gone.has(o.id)) continue;
    // Bracket legs only close what you still hold.
    if (o.reduce) {
      const held = qtyOf(s, o.sym);
      const n = o.side === 'sell' ? Math.max(0, held) : Math.max(0, -held);
      if (n === 0) { if (o.oco) gone.add(o.oco); continue; }
      o.qty = Math.min(o.qty, n);
    }
    const q = quote(s, o.sym);
    let px = 0;
    if (o.type === 'market') px = fillPrice(s, o.sym, o.side, o.qty);
    else if (o.type === 'limit') {
      if (o.side === 'buy' && q.ask <= o.price) px = Math.min(o.price, fillPrice(s, o.sym, 'buy', o.qty));
      if (o.side === 'sell' && q.bid >= o.price) px = Math.max(o.price, fillPrice(s, o.sym, 'sell', o.qty));
    } else {
      if (o.side === 'sell' && q.bid <= o.price) px = fillPrice(s, o.sym, 'sell', o.qty);
      if (o.side === 'buy' && q.ask >= o.price) px = fillPrice(s, o.sym, 'buy', o.qty);
    }
    if (!px) { keep.push(o); continue; }
    const err = execute(s, o.sym, o.side, o.qty, { px, force: o.type === 'market', label: o.type === 'stop' ? 'Stop hit: ' : o.type === 'market' ? 'Squeeze Shield: ' : o.reduce ? 'Target hit: ' : 'Limit filled: ' });
    if (err) msg(s, 'bad', `Order canceled (${o.side} ${o.qty} ${o.sym}): ${err}`);
    else {
      if (o.oco) gone.add(o.oco);
      if (o.br) keep.push(...bracketLegs(s, o.sym, o.side, o.qty, o.br.stop, o.br.target));
    }
  }
  s.orders = keep.filter((o) => !gone.has(o.id));
}

/**
 * Bracket legs (NV2) for an entry: a stop and a target on the other side, each canceling the
 * other, and each only closing what you still hold. Either price may be 0 (none).
 * @param {State} s @param {string} sym @param {'buy'|'sell'} entry @param {number} qty @param {number} stop @param {number} target
 * @returns {Order[]}
 */
export function bracketLegs(s, sym, entry, qty, stop, target) {
  const side = entry === 'buy' ? 'sell' : 'buy';
  /** @type {Order[]} */
  const out = [];
  const a = stop ? { id: s.nextId++, sym, side, type: /** @type {const} */ ('stop'), qty, price: stop, reduce: true } : null;
  const b = target ? { id: s.nextId++, sym, side, type: /** @type {const} */ ('limit'), qty, price: target, reduce: true } : null;
  if (a && b) { a.oco = b.id; b.oco = a.id; }
  if (a) out.push(a);
  if (b) out.push(b);
  return /** @type {Order[]} */ (out);
}

/** @param {State} s @param {string} why */
export function cancelAll(s, why) {
  if (s.orders.length) msg(s, 'info', `${s.orders.length} open order(s) expired ${why}`);
  s.orders = [];
}

/**
 * Margin call check, once per tick (and after off-hours moves, with no grace).
 * @param {State} s @param {boolean} [now] skip the grace period
 */
export function marginCheck(s, now = false) {
  if (s.allIn && s.allIn.day === s.day) { s.callTicks = 0; return; }
  if (s.cash >= 0 && shortMV(s) === 0 && futNotional(s) === 0) { s.callTicks = 0; return; }
  const eq = equity(s);
  if (eq >= maintenance(s)) { s.callTicks = 0; return; }
  s.callTicks++;
  if (s.callTicks === 1 && !now) msg(s, 'bad', `Margin call! Add cash or cut positions within ${T.MARGIN_GRACE * T.TICK_MIN} minutes.`);
  if (!now && s.callTicks <= T.MARGIN_GRACE && eq > 0) return;
  // Force-close the biggest position. Risk Manager (NV25): the smallest loser goes first instead.
  let best = '';
  let score = -Infinity;
  for (const id of s.ids) {
    const q = qtyOf(s, id);
    if (!q) continue;
    const v = s.nodes.NV25 ? unrealized(s, id) : Math.abs(q * s.tickers[id].px * (isFut(s, id) ? s.defs[id].mult : 1));
    if (v > score) { score = v; best = id; }
  }
  if (!best) return;
  const q = qtyOf(s, best);
  execute(s, best, q > 0 ? 'sell' : 'buy', Math.abs(q), { force: true, label: 'Margin call: ' });
}

/** Overnight interest on margin debt and short borrow fees. @param {State} s */
export function chargeFinancing(s) {
  let fee = 0;
  if (s.cash < 0) fee += Math.round((-s.cash * T.MARGIN_RATE * (s.nodes.NV6 ? 0.75 : 1)) / 252);
  for (const id of s.ids) {
    const q = qtyOf(s, id);
    if (q >= 0 || isFut(s, id)) continue;
    const rate = (T.BORROW_BASE + T.BORROW_SI * s.tickers[id].SI) * (s.nodes.NV7 ? 0.7 : 1);
    fee += Math.round((-q * s.tickers[id].px * rate) / 252);
  }
  if (fee > 0) {
    s.cash -= fee;
    s.today.bills.push({ label: 'Margin interest and fees', amt: fee });
  }
}


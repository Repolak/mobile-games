// @ts-check
/**
 * Stock options (DESIGN §5.3). One contract = 100 shares. Calls pay if the price ends above the
 * strike, puts if it ends below. Expiries: this Friday, next Friday, month-end Friday; they settle
 * in cash at that close. Priced with Black-Scholes on the price model's own variance.
 * Positions carry a signed qty: negative = sold (written). `cost` is signed the same way.
 */
import { T } from './tuning.js';
import { optionIds } from './listings.js';
import { modelVar, ticksDone, estimate, forecast } from './forecast.js';
import { dateOf, isTradingDay } from './clock.js';
import { skillLevel, tradeXp, first } from './progression.js';
import { msg, clamp, fmtUsd, clampE } from './life.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {import('./state.js').OptPos} OptPos */

/** Standard normal CDF (Abramowitz-Stegun). @param {number} x */
export function ncdf(x) {
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const d = 0.3989422804 * Math.exp((-x * x) / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return x > 0 ? 1 - p : p;
}

/** Daily volatility (log) of a ticker over the next `days` in the current market mood: the price model's own. @param {State} s @param {string} sym @param {number} [days] */
export const dailyVol = (s, sym, days = 1) => Math.sqrt(modelVar(s, sym, Math.max(days, 0.05), ticksDone(s)) / Math.max(days, 0.05));

/** The Friday that ends this week (n=0) or next week (n=1). @param {State} s @param {number} n */
export function expiryDay(s, n) {
  const wd = dateOf(s.day).weekday;
  let fri = s.day + (4 - wd);
  if (wd > 4) fri += 7;
  return fri + 7 * n;
}

/** Trading days left until the expiry close, counting the rest of today. @param {State} s @param {number} exp */
export function daysLeft(s, exp) {
  let n = 0;
  for (let d = s.day + 1; d <= exp; d++) if (isTradingDay(d)) n++;
  const today = s.phase === 'market' ? (T.MARKET_TICKS - s.tick) / T.MARKET_TICKS : s.phase === 'morning' ? 1 : 0;
  return n + (isTradingDay(s.day) ? today : 0);
}

/** @type {Map<string, number>} */
const FWD = new Map();
/**
 * Where the market maker expects the price at expiry (log move, partly weighted): they read the
 * same dips and pops you do, so a crushed stock's calls are not on sale.
 * @param {State} s @param {string} sym @param {number} days
 */
function fwdMove(s, sym, days) {
  const t0 = ticksDone(s);
  const h = Math.max(1, Math.round(days * T.MARKET_TICKS));
  const key = `${s.day}|${t0}|${sym}|${h}`;
  let m = FWD.get(key);
  if (m === undefined) {
    if (FWD.size > 5000) FWD.clear();
    m = T.OPT_FWD_W * forecast(s, sym, h, estimate(s, sym, T.OPT_FWD_NOISE, t0), t0).mu;
    FWD.set(key, m);
  }
  return m;
}

/**
 * Fair value per share, in cents (float). Black-Scholes around the market maker's forward.
 * @param {State} s @param {string} sym @param {'call'|'put'} kind @param {number} strike @param {number} exp
 */
export function fairValue(s, sym, kind, strike, exp) {
  const S0 = s.tickers[sym].px;
  const days = daysLeft(s, exp);
  const intrinsic = kind === 'call' ? Math.max(0, S0 - strike) : Math.max(0, strike - S0);
  if (days <= 0) return intrinsic;
  // Implied vol rises after a big day: the market maker expects more of the same.
  const k = s.tickers[sym];
  const z = k.pc ? Math.abs(Math.log(k.px / k.pc)) / T.CLASS_TARGET[s.defs[sym].cls] : 0;
  const bump = Math.min(T.OPT_MOVE_IV_CAP, 1 + T.OPT_MOVE_IV * Math.max(0, z - 1));
  const v = dailyVol(s, sym, days) * T.OPT_VOL_MARKUP * bump * Math.sqrt(days);
  const F = S0 * Math.exp(fwdMove(s, sym, days));
  const d1 = (Math.log(F / strike) + (v * v) / 2) / v;
  const d2 = d1 - v;
  const call = F * ncdf(d1) - strike * ncdf(d2);
  return kind === 'call' ? Math.max(intrinsic, call) : Math.max(intrinsic, call - F + strike);
}

/** Bid and ask per contract (100 shares), int cents. @param {State} s @param {string} sym @param {'call'|'put'} kind @param {number} strike @param {number} exp */
export function optQuote(s, sym, kind, strike, exp) {
  const f = fairValue(s, sym, kind, strike, exp) * 100;
  const edge = Math.max(T.OPT_MIN_EDGE, f * T.OPT_SPREAD);
  return { bid: Math.max(0, Math.round(f - edge)), ask: Math.max(T.OPT_MIN_EDGE, Math.round(f + edge)), fair: Math.round(f) };
}

/**
 * Seven strikes around the price (DESIGN §5.3): 2.5% apart for the index and blue chips,
 * 5% for everything wilder, rounded to a clean step.
 * @param {State} s @param {string} sym
 */
export function strikes(s, sym) {
  const px = s.tickers[sym].px;
  const cls = s.defs[sym].cls;
  const raw = px * (cls === 'index' || cls === 'blue' ? 0.025 : 0.05);
  const mag = Math.pow(10, Math.floor(Math.log10(Math.max(1, raw))));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((x) => x >= raw * 0.8) || 10 * mag;
  const atm = Math.round(px / step) * step;
  return [-3, -2, -1, 0, 1, 2, 3].map((i) => Math.round(atm + i * step)).filter((k) => k > 0);
}

/** Open expiries: this Friday, next Friday, and the month-end Friday after them. @param {State} s */
export function expiries(s) {
  const a = expiryDay(s, 0), b = expiryDay(s, 1);
  let m = b + 7;
  while (dateOf(m + 7).month === dateOf(m).month) m += 7;
  return [a, b, m];
}

/** What closing a position now gets you (negative = it costs you), cents. Spread legs use the package price. @param {State} s @param {OptPos} o */
export function closeValue(s, o) {
  if (o.grp) {
    const other = s.opts.find((x) => x.grp === o.grp && x !== o);
    if (other) {
      const lg = o.qty > 0 ? o : other, sh = o.qty > 0 ? other : o;
      const p = spreadPx(s, o.sym, o.kind, lg.strike, sh.strike, o.exp, false);
      return (o.qty > 0 ? p.long : p.short) * o.qty;
    }
  }
  const q = optQuote(s, o.sym, o.kind, o.strike, o.exp);
  return o.qty > 0 ? q.bid * o.qty : q.ask * o.qty;
}

/** Value of all option positions at the fair price. @param {State} s */
export function optionsValue(s) {
  let v = 0;
  for (const o of s.opts) v += optQuote(s, o.sym, o.kind, o.strike, o.exp).fair * o.qty;
  return v;
}

/** @param {State} s @param {number} r */
function book(s, r) {
  const year = String(dateOf(s.day).year);
  s.realized[year] = (s.realized[year] || 0) + r;
  s.today.realized += r;
}

/** Cash locked by cash-secured puts (DESIGN §5.3). @param {State} s */
export function optReserve(s) {
  let v = 0;
  for (const o of s.opts) if (o.qty < 0 && o.kind === 'put' && !o.grp) v += o.strike * 100 * -o.qty;
  return v;
}

/** Shares of `sym` that back covered calls. @param {State} s @param {string} sym */
export function coveredShares(s, sym) {
  let n = 0;
  for (const o of s.opts) if (o.sym === sym && o.qty < 0 && o.kind === 'call' && !o.grp) n += -o.qty * 100;
  return n;
}

/** Checks shared by every option trade. @param {State} s @param {string} sym @param {'call'|'put'} kind @param {number} strike @param {number} exp @param {number} qty */
function openError(s, sym, kind, strike, exp, qty) {
  if (skillLevel(s) < T.OPT_SKILL) return `Options unlock at level ${T.OPT_SKILL}`;
  if (!optionIds(s).includes(sym)) return 'No options on this stock';
  if (s.phase !== 'market') return 'Options trade while the market is open';
  if (kind !== 'call' && kind !== 'put') return 'Pick call or put';
  if (!Number.isInteger(qty) || qty < 1 || qty > 1000) return 'Pick how many contracts';
  if (!expiries(s).includes(exp)) return 'That expiry is not open';
  if (!strikes(s, sym).includes(strike) && !s.opts.some((o) => o.sym === sym && o.strike === strike)) return 'That strike is not open';
  return null;
}

/**
 * Trade `signed` contracts (+buy at the ask, −sell at the bid) of one contract line. Buying
 * against a short (or selling against a long) closes it first. Returns realized P&L.
 * @param {State} s @param {string} sym @param {'call'|'put'} kind @param {number} strike @param {number} exp
 * @param {number} signed @param {number} [grp] spread group @param {number} [at] price per contract (spreads)
 */
function fill(s, sym, kind, strike, exp, signed, grp, at) {
  const q = optQuote(s, sym, kind, strike, exp);
  const px = at ?? (signed > 0 ? q.ask : q.bid);
  let pos = s.opts.find((o) => o.sym === sym && o.kind === kind && o.strike === strike && o.exp === exp && (o.grp || 0) === (grp || 0));
  if (!pos) { pos = { id: s.nextId++, sym, kind, strike, exp, qty: 0, cost: 0, ...(grp ? { grp } : {}) }; s.opts.push(pos); }
  let r = 0;
  let rest = signed;
  if (pos.qty && Math.sign(pos.qty) !== Math.sign(signed)) {
    const n = Math.min(Math.abs(signed), Math.abs(pos.qty)) * Math.sign(signed);
    const basis = Math.round((pos.cost * -n) / pos.qty);
    // Closing n contracts: cash moves by −n×px, basis leaves the position.
    r = -n * px - basis;
    tradeXp(s, r, Math.abs(basis), 'option');
    pos.qty += n;
    pos.cost -= basis;
    rest -= n;
    book(s, r);
  }
  pos.qty += rest;
  pos.cost += rest * px;
  s.cash -= signed * px;
  if (pos.qty === 0) s.opts = s.opts.filter((o) => o !== pos);
  s.today.trades++;
  s.life.energy = clampE(s, s.life.energy - T.TRADE_ENERGY);
  return { r, px };
}

/**
 * Buy contracts (or buy back short ones). Returns an error or null.
 * @param {State} s @param {string} sym @param {'call'|'put'} kind @param {number} strike @param {number} exp @param {number} qty
 */
export function buyOption(s, sym, kind, strike, exp, qty) {
  const err = openError(s, sym, kind, strike, exp, qty);
  if (err) return err;
  const cost = optQuote(s, sym, kind, strike, exp).ask * qty;
  if (cost > s.cash - optReserve(s)) return 'Not enough cash in the broker account';
  fill(s, sym, kind, strike, exp, qty);
  first(s, 'option', 'option');
  msg(s, 'good', `Bought ${qty} ${sym} ${fmtUsd(strike)} ${kind}${qty > 1 ? 's' : ''} for ${fmtUsd(cost)}`);
  return null;
}

/**
 * Sell to open (Option Writer, NV12): covered calls need 100 shares per contract; cash-secured
 * puts lock strike × 100 in cash until they expire or you buy them back.
 * @param {State} s @param {string} sym @param {'call'|'put'} kind @param {number} strike @param {number} exp @param {number} qty
 */
export function writeOption(s, sym, kind, strike, exp, qty) {
  if (!s.nodes.NV12) return 'Selling options needs Option Writer (Nerve tree)';
  const err = openError(s, sym, kind, strike, exp, qty);
  if (err) return err;
  if (kind === 'call') {
    const shares = s.positions[sym]?.qty || 0;
    if (shares - coveredShares(s, sym) < qty * 100) return `Covered calls need ${qty * 100} free shares of ${sym}`;
  } else if (s.cash - optReserve(s) < strike * 100 * qty) return `Cash-secured puts lock ${fmtUsd(strike * 100 * qty)} of cash`;
  const got = optQuote(s, sym, kind, strike, exp).bid * qty;
  fill(s, sym, kind, strike, exp, -qty);
  first(s, 'write', 'option sold');
  msg(s, 'good', `Sold ${qty} ${sym} ${fmtUsd(strike)} ${kind}${qty > 1 ? 's' : ''} for ${fmtUsd(got)}`);
  return null;
}

/**
 * A spread trades as one package: one dealer edge on the net price, not one per leg.
 * Returns per-contract prices for the long and short leg when buying (open) or selling (close).
 * @param {State} s @param {string} sym @param {'call'|'put'} kind @param {number} longK @param {number} shortK @param {number} exp @param {boolean} buying
 */
export function spreadPx(s, sym, kind, longK, shortK, exp, buying) {
  const fl = optQuote(s, sym, kind, longK, exp).fair;
  const fs = optQuote(s, sym, kind, shortK, exp).fair;
  const edge = Math.round(Math.max(T.OPT_MIN_EDGE, (fl - fs) * T.OPT_SPREAD));
  const long = buying ? fl + edge : Math.max(fs, fl - edge);
  return { long, short: fs, net: long - fs };
}

/**
 * Debit spread (Spreads, NV8): buy one strike and sell a further one, same kind and expiry.
 * The most you can lose is what you pay. Returns an error or null.
 * @param {State} s @param {string} sym @param {'call'|'put'} kind @param {number} buyK @param {number} sellK @param {number} exp @param {number} qty
 */
export function buySpread(s, sym, kind, buyK, sellK, exp, qty) {
  if (!s.nodes.NV8) return 'Spreads need the Spreads node (Nerve tree)';
  const err = openError(s, sym, kind, buyK, exp, qty) || openError(s, sym, kind, sellK, exp, qty);
  if (err) return err;
  if (kind === 'call' ? sellK <= buyK : sellK >= buyK) return kind === 'call' ? 'Sell a higher strike than you buy' : 'Sell a lower strike than you buy';
  const p = spreadPx(s, sym, kind, buyK, sellK, exp, true);
  const debit = p.net * qty;
  if (debit > s.cash - optReserve(s)) return 'Not enough cash in the broker account';
  const grp = s.nextId++;
  fill(s, sym, kind, buyK, exp, qty, grp, p.long);
  fill(s, sym, kind, sellK, exp, -qty, grp, p.short);
  first(s, 'spread', 'spread');
  msg(s, 'good', `${sym} ${fmtUsd(buyK)}/${fmtUsd(sellK)} ${kind} spread ×${qty} for ${fmtUsd(debit)}. Max loss ${fmtUsd(debit)}, max gain ${fmtUsd(Math.abs(sellK - buyK) * 100 * qty - debit)}.`);
  return null;
}

/**
 * Close contracts from a position (sell longs, buy back shorts). A spread leg closes the whole
 * spread. Returns an error or null.
 * @param {State} s @param {number} id @param {number} qty
 */
export function sellOption(s, id, qty) {
  const pos = s.opts.find((o) => o.id === id);
  if (!pos) return 'No such option';
  if (s.phase !== 'market') return 'Options trade while the market is open';
  const legs = pos.grp ? s.opts.filter((o) => o.grp === pos.grp) : [pos];
  const n = Math.min(qty, Math.abs(pos.qty));
  if (!Number.isInteger(n) || n < 1) return 'Pick how many contracts';
  const lg = legs.find((o) => o.qty > 0), sh = legs.find((o) => o.qty < 0);
  const sp = pos.grp && lg && sh ? spreadPx(s, pos.sym, pos.kind, lg.strike, sh.strike, pos.exp, false) : null;
  const cost = sp ? -sp.net * n : pos.qty < 0 ? optQuote(s, pos.sym, pos.kind, pos.strike, pos.exp).ask * n : 0;
  if (cost > s.cash) return 'Not enough cash to buy them back';
  let r = 0;
  // Close the short leg first so the long leg is never left selling into nothing.
  for (const o of legs.slice().sort((a, b) => a.qty - b.qty)) r += fill(s, o.sym, o.kind, o.strike, o.exp, o.qty < 0 ? n : -n, o.grp, sp ? (o.qty < 0 ? sp.short : sp.long) : undefined).r;
  const what = pos.grp ? 'spread' : `${pos.kind}${n > 1 ? 's' : ''}`;
  msg(s, r >= 0 ? 'good' : 'bad', `Closed ${n} ${pos.sym} ${what} (${r >= 0 ? '+' : '−'}${fmtUsd(Math.abs(r))})`);
  return null;
}

/** A delisted stock: its options settle now at their value at `px`. @param {State} s @param {string} sym @param {number} px */
export function settleSym(s, sym, px) {
  for (const o of s.opts.filter((x) => x.sym === sym)) {
    const per = o.kind === 'call' ? Math.max(0, px - o.strike) : Math.max(0, o.strike - px);
    const pay = per * 100 * o.qty;
    s.cash += pay;
    book(s, pay - o.cost);
    msg(s, pay - o.cost >= 0 ? 'good' : 'bad', `${sym} ${o.kind}s settled at ${fmtUsd(Math.abs(pay))} (stock delisted)`);
  }
  s.opts = s.opts.filter((x) => x.sym !== sym);
}

/** At the close: options that expire today (or earlier, after a holiday) pay out. @param {State} s */
export function expireOptions(s) {
  const keep = [];
  for (const o of s.opts.slice().sort((a, b) => a.id - b.id)) {
    if (o.exp > s.day) { keep.push(o); continue; }
    const px = s.tickers[o.sym].px;
    const per = o.kind === 'call' ? Math.max(0, px - o.strike) : Math.max(0, o.strike - px);
    // Shorts (qty < 0) pay what the option is worth.
    const pay = per * 100 * o.qty;
    const pnl = pay - o.cost;
    s.cash += pay;
    book(s, pnl);
    tradeXp(s, pnl, Math.abs(o.cost), 'option');
    const tag = `${o.qty < 0 ? 'short ' : ''}${o.sym} ${fmtUsd(o.strike)} ${o.kind}s`;
    if (pay !== 0) msg(s, pnl >= 0 ? 'good' : 'bad', `${tag} settled at ${fmtUsd(Math.abs(pay))} (${pnl >= 0 ? '+' : '−'}${fmtUsd(Math.abs(pnl))})`);
    else msg(s, pnl >= 0 ? 'good' : 'bad', `${tag} expired worthless (${pnl >= 0 ? '+' : '−'}${fmtUsd(Math.abs(pnl))})`);
    s.today.notes.push(`${tag} expired: ${pnl >= 0 ? '+' : '−'}${fmtUsd(Math.abs(pnl))}`);
  }
  s.opts = keep;
}

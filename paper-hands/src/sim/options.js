// @ts-check
/**
 * Weekly stock options. One contract = 100 shares. Calls pay if the price ends above the strike,
 * puts if it ends below. They expire at the Friday close and pay what they're worth then, or nothing.
 * Priced with Black-Scholes on the ticker's own volatility, plus a dealer markup.
 */
import { T } from './tuning.js';
import { TICKERS, OPTION_IDS } from '../content/tickers.js';
import { dateOf, isTradingDay } from './clock.js';
import { skillLevel } from './progression.js';
import { msg, clamp, fmtUsd } from './life.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {import('./state.js').OptPos} OptPos */

/** Standard normal CDF (Abramowitz-Stegun). @param {number} x */
export function ncdf(x) {
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const d = 0.3989422804 * Math.exp((-x * x) / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return x > 0 ? 1 - p : p;
}

/** Daily volatility (log) of a ticker in the current market mood. @param {State} s @param {string} sym */
export function dailyVol(s, sym) {
  const c = TICKERS[sym];
  const reg = T.REGIME[s.market.regime];
  const tick = Math.hypot(c.beta * T.MKT_SIGMA, c.gamma * T.SECTOR_SIGMA, c.sigma) * T.VOL_MULT * reg.vol;
  const gap = Math.hypot(c.beta * T.GAP_SIGMA, T.GAP_SIGMA * c.gap * 0.7) * reg.vol;
  return Math.sqrt(tick * tick * T.MARKET_TICKS + gap * gap);
}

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

/**
 * Fair value per share, in cents (float).
 * @param {State} s @param {string} sym @param {'call'|'put'} kind @param {number} strike @param {number} exp
 */
export function fairValue(s, sym, kind, strike, exp) {
  const S0 = s.tickers[sym].px;
  const days = daysLeft(s, exp);
  const intrinsic = kind === 'call' ? Math.max(0, S0 - strike) : Math.max(0, strike - S0);
  if (days <= 0) return intrinsic;
  const v = dailyVol(s, sym) * T.OPT_VOL_MARKUP * Math.sqrt(days);
  const d1 = (Math.log(S0 / strike) + (v * v) / 2) / v;
  const d2 = d1 - v;
  const call = S0 * ncdf(d1) - strike * ncdf(d2);
  return kind === 'call' ? Math.max(intrinsic, call) : Math.max(intrinsic, call - S0 + strike);
}

/** Bid and ask per contract (100 shares), int cents. @param {State} s @param {string} sym @param {'call'|'put'} kind @param {number} strike @param {number} exp */
export function optQuote(s, sym, kind, strike, exp) {
  const f = fairValue(s, sym, kind, strike, exp) * 100;
  const edge = Math.max(T.OPT_MIN_EDGE, f * T.OPT_SPREAD);
  return { bid: Math.max(0, Math.round(f - edge)), ask: Math.max(T.OPT_MIN_EDGE, Math.round(f + edge)), fair: Math.round(f) };
}

/** Five strikes around the price, on round steps. @param {State} s @param {string} sym */
export function strikes(s, sym) {
  const px = s.tickers[sym].px;
  const raw = px * 0.03;
  const mag = Math.pow(10, Math.floor(Math.log10(Math.max(1, raw))));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((x) => x >= raw) || 10 * mag;
  const atm = Math.round(px / step) * step;
  return [-2, -1, 0, 1, 2].map((i) => Math.round(atm + i * step)).filter((k) => k > 0);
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

/**
 * Buy contracts. Returns an error or null.
 * @param {State} s @param {string} sym @param {'call'|'put'} kind @param {number} strike @param {number} exp @param {number} qty
 */
export function buyOption(s, sym, kind, strike, exp, qty) {
  if (skillLevel(s) < T.OPT_SKILL) return `Options unlock at skill ${T.OPT_SKILL}`;
  if (!OPTION_IDS.includes(sym)) return 'No options on this stock';
  if (s.phase !== 'market') return 'Options trade while the market is open';
  if (kind !== 'call' && kind !== 'put') return 'Pick call or put';
  if (!Number.isInteger(qty) || qty < 1 || qty > 1000) return 'Pick how many contracts';
  if (exp !== expiryDay(s, 0) && exp !== expiryDay(s, 1)) return 'That expiry is not open';
  if (!strikes(s, sym).includes(strike) && !s.opts.some((o) => o.sym === sym && o.strike === strike)) return 'That strike is not open';
  const q = optQuote(s, sym, kind, strike, exp);
  const cost = q.ask * qty;
  if (cost > s.cash) return 'Not enough cash in the broker account';
  s.cash -= cost;
  let pos = s.opts.find((o) => o.sym === sym && o.kind === kind && o.strike === strike && o.exp === exp);
  if (!pos) { pos = { id: s.nextId++, sym, kind, strike, exp, qty: 0, cost: 0 }; s.opts.push(pos); }
  pos.qty += qty;
  pos.cost += cost;
  s.today.trades++;
  s.life.energy = clamp(s.life.energy - T.TRADE_ENERGY);
  if (s.life.tradeXpToday < T.TRADE_XP_CAP) { s.life.xp++; s.life.tradeXpToday++; }
  msg(s, 'good', `Bought ${qty} ${sym} ${fmtUsd(strike)} ${kind}${qty > 1 ? 's' : ''} for ${fmtUsd(cost)}`);
  return null;
}

/** Sell contracts back. @param {State} s @param {number} id @param {number} qty */
export function sellOption(s, id, qty) {
  const pos = s.opts.find((o) => o.id === id);
  if (!pos) return 'No such option';
  if (s.phase !== 'market') return 'Options trade while the market is open';
  const n = Math.min(qty, pos.qty);
  if (!Number.isInteger(n) || n < 1) return 'Pick how many contracts';
  const q = optQuote(s, pos.sym, pos.kind, pos.strike, pos.exp);
  const got = q.bid * n;
  const basis = Math.round((pos.cost * n) / pos.qty);
  s.cash += got;
  pos.qty -= n;
  pos.cost -= basis;
  if (pos.qty === 0) s.opts = s.opts.filter((o) => o !== pos);
  book(s, got - basis);
  s.today.trades++;
  msg(s, got >= basis ? 'good' : 'bad', `Sold ${n} ${pos.sym} ${pos.kind}${n > 1 ? 's' : ''} for ${fmtUsd(got)} (${got >= basis ? '+' : '−'}${fmtUsd(Math.abs(got - basis))})`);
  return null;
}

/** At the close: options that expire today (or earlier, after a holiday) pay out. @param {State} s */
export function expireOptions(s) {
  const keep = [];
  for (const o of s.opts.slice().sort((a, b) => a.id - b.id)) {
    if (o.exp > s.day) { keep.push(o); continue; }
    const px = s.tickers[o.sym].px;
    const per = o.kind === 'call' ? Math.max(0, px - o.strike) : Math.max(0, o.strike - px);
    const pay = per * 100 * o.qty;
    s.cash += pay;
    book(s, pay - o.cost);
    if (pay > 0) msg(s, pay >= o.cost ? 'good' : 'bad', `${o.sym} ${o.kind}s paid ${fmtUsd(pay)} at expiry (${pay >= o.cost ? '+' : '−'}${fmtUsd(Math.abs(pay - o.cost))})`);
    else msg(s, 'bad', `${o.sym} ${fmtUsd(o.strike)} ${o.kind}s expired worthless (−${fmtUsd(o.cost)})`);
    s.today.notes.push(`${o.sym} ${o.kind}s expired: ${pay >= o.cost ? '+' : '−'}${fmtUsd(Math.abs(pay - o.cost))}`);
  }
  s.opts = keep;
}

// @ts-check
/** One-tap plays from the Nerve tree: All In (NV21) and Hedger (NV24). DESIGN §9.4. */
import { execute, fillPrice } from './orders.js';
import { equity, qtyOf } from './portfolio.js';
import { buyOption, strikes, expiries, optQuote } from './options.js';
import { access, msg, fmtUsd } from './life.js';
import { dateOf } from './clock.js';

/** @typedef {import('./state.js').State} State */

/** Leverage for All In. */
export const ALL_IN_LEV = 10;

/**
 * All In (NV21): once per game year, one stock or coin position at 10× your equity. No margin
 * call until the close; then normal margin rules apply (so close it by 4:00 or it gets sold).
 * @param {State} s @param {string} sym @param {'buy'|'sell'} side
 */
export function allIn(s, sym, side) {
  if (!s.nodes.NV21) return 'All In needs the All In node (Nerve tree)';
  if (s.phase !== 'market') return 'All In works while the market is open';
  const a = access(s);
  if (a.mode !== 'yes') return 'All In needs your full attention: not at work';
  if (!s.marginOn) return 'Turn margin on first';
  const year = dateOf(s.day).year;
  if (s.allIn && s.allIn.year === year) return 'All In is once per game year';
  const cls = s.defs[sym]?.cls;
  if (!s.ids.includes(sym) || cls === 'fut') return 'All In works on stocks and coins';
  if (qtyOf(s, sym)) return 'Close your position in this one first';
  const eq = equity(s);
  if (eq <= 0) return 'No equity';
  const px = s.tickers[sym].px;
  let qty = Math.floor((ALL_IN_LEV * eq) / px);
  // Size against the fill price so the notional stays at 10×.
  qty = Math.floor((ALL_IN_LEV * eq) / fillPrice(s, sym, side, qty));
  if (qty < 1) return 'Not enough equity';
  const e = execute(s, sym, side, qty, { force: true, label: 'ALL IN: ' });
  if (e) return e;
  s.allIn = { sym, day: s.day, year };
  msg(s, 'bad', `All in: ${qty} ${sym} (${fmtUsd(qty * px)}). Close it before 4:00 or margin rules sell it.`);
  return null;
}

/** Beta-weighted dollars of everything you hold but futures (shorts count against). @param {State} s */
export function betaExposure(s) {
  let v = 0;
  for (const id of s.ids) {
    if (s.defs[id].cls === 'fut') continue;
    const q = qtyOf(s, id);
    if (!q) continue;
    v += q * s.tickers[id].px * (id === 'MKT' ? 1 : s.defs[id].beta);
  }
  return Math.round(v);
}

/**
 * Hedger (NV24): buy index (MKT) puts one strike below the money, next Friday's expiry,
 * enough contracts to cover your beta-weighted holdings.
 * @param {State} s
 */
export function hedge(s) {
  if (!s.nodes.NV24) return 'Hedging needs the Hedger node (Nerve tree)';
  const x = betaExposure(s);
  if (x <= 0) return 'Nothing to hedge: you hold no stocks';
  const mkt = s.tickers.MKT.px;
  const n = Math.max(1, Math.round(x / (mkt * 100)));
  const ks = strikes(s, 'MKT');
  const k = ks.filter((v) => v <= mkt).slice(-2)[0] ?? ks[0];
  const exp = expiries(s)[1];
  const cost = optQuote(s, 'MKT', 'put', k, exp).ask * n;
  const e = buyOption(s, 'MKT', 'put', k, exp, n);
  if (e) return e;
  msg(s, 'info', `Hedged ${fmtUsd(x)} of stock with ${n} MKT puts for ${fmtUsd(cost)}`);
  return null;
}


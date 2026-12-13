// @ts-check
/** "Coming up" chips: rent, payday, sports games, earnings for stocks you hold. */
import { dateOf } from '../sim/clock.js';
import { rentOf } from '../sim/life.js';
import { earningsIn } from '../sim/news.js';
import { STOCK_IDS } from '../content/tickers.js';
import { qtyOf } from '../sim/portfolio.js';
import { usdShort, esc } from './fmt.js';

/** @typedef {import('../sim/state.js').State} State */

/** @param {number} n */
const inDays = (n) => (n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`);

/** @param {State} S */
export function upcomingHtml(S) {
  /** @type {[string, string][]} */
  const out = [];
  let rentIn = 0;
  while (dateOf(S.day + rentIn).dom !== 1 || rentIn === 0) { rentIn++; if (rentIn > 40) break; }
  const rent = rentOf(S);
  if (rent > 0) out.push([rentIn <= 5 ? (S.bank < rent ? 'due' : '') : '', `Rent ${usdShort(rent)} ${inDays(rentIn)}${S.bank < rent ? ' ⚠️' : ''}`]);
  const j = S.life.job;
  if (j) {
    let n = 1;
    while (n < 15 && !(dateOf(S.day + n).weekday === 5 && Math.floor((S.day + n) / 7) % 2 === 1)) n++;
    out.push(['good', `Payday ${inDays(n)}`]);
  }
  if (S.gamble.bets.length) {
    const wd = dateOf(S.day).weekday;
    out.push(['', `${S.gamble.bets.length} bet${S.gamble.bets.length > 1 ? 's' : ''} play ${inDays((5 - wd + 7) % 7)}`]);
  }
  for (const id of STOCK_IDS) {
    if (qtyOf(S, id) === 0) continue;
    const d = earningsIn(S, id);
    if (d >= 0 && d <= 5) out.push(['due', `${id} earnings ${d === 0 ? 'today' : `in ${d} trading day${d > 1 ? 's' : ''}`}`]);
  }
  if (S.edu.course) out.push(['', 'Class tonight?']);
  return out.length ? `<div class="upcoming">${out.map(([c, t]) => `<span class="${c}">${esc(t)}</span>`).join('')}</div>` : '';
}

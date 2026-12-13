// @ts-check
/** Company news, macro news, earnings and tip shocks. */
import { T } from './tuning.js';
import { rand, normal, pick } from './rng.js';
import { stockIds, pennyIds, coinIds } from './listings.js';
import { N_NEWS, N_PENNY, N_COIN } from './market.js';
import { HEADLINES, MACRO, EARN_TEXT } from '../content/headlines.js';
import { skillLevel } from './progression.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {import('./state.js').News} News */

/** Ticks between a headline and when you see it. The chart moves first; headlines explain it. @param {State} s */
export function newsDelay(s) {
  const lv = skillLevel(s);
  const cut = s.life.upgrades.phone ? T.PHONE_DELAY_CUT : 0;
  return Math.max(0, Math.round(T.NEWS_DELAY - Math.floor(lv / T.NEWS_DELAY_LEVELS) - cut));
}

/** @param {State} s @param {News} n */
function push(s, n) {
  s.news.push(n);
  if (s.news.length > T.NEWS_CAP) s.news.splice(0, s.news.length - T.NEWS_CAP);
}

/**
 * A company-specific shock. It flows into the price over the next ticks; the class's `perm`
 * share moves the true value, the rest fades (DESIGN §3.2).
 * @param {State} s @param {string} sym @param {number} I log impact
 * @param {string} text @param {string} kind @param {number} vis
 */
export function companyNews(s, sym, I, text, kind, vis) {
  const k = s.tickers[sym];
  k.pool += I;
  // Good news heats the crowd; bad news brings short sellers (DESIGN §3.6).
  if (I > 0) k.H = Math.min(100, k.H + Math.min(T.HYPE_NEWS_CAP, (T.HYPE_NEWS * I) / (T.CLASS[s.defs[sym].cls].news || 0.1)));
  else k.SI = Math.min(0.5, k.SI + Math.min(T.SI_NEWS_CAP, -I * T.SI_NEWS));
  push(s, { id: s.nextId++, day: s.day, tick: s.tick, vis, sym, text, I, kind });
}

/** Regular stocks that get company news. @param {State} s */
const newsIds = (s) => stockIds(s).filter((id) => T.CLASS[s.defs[id].cls].news > 0);
/** Company news size for a ticker's class. @param {State} s @param {string} sym */
const classImpact = (s, sym) => { const sig = T.CLASS[s.defs[sym].cls].news; return impact(s, sig, sig / 4); };

/** @param {State} s @param {number} I @param {string} text @param {number} vis */
export function macroNews(s, I, text, vis) {
  s.market.pool += I;
  push(s, { id: s.nextId++, day: s.day, tick: s.tick, vis, sym: null, text, I, kind: 'macro' });
}

/** @param {State} s @param {number} sigma @param {number} floor */
function impact(s, sigma, floor) {
  const n = normal(s.rng.news);
  return Math.sign(n || 1) * (floor + Math.abs(n) * sigma);
}

/** @param {State} s @param {string} sym @param {boolean} up */
export function headline(s, sym, up) {
  const c = s.defs[sym];
  const set = HEADLINES[c.sector];
  return pick(s.rng.news, up ? set.up : set.down).replace('{n}', c.name);
}

/** Random news during the session. @param {State} s */
export function rollTickNews(s) {
  const rs = s.rng.news;
  // Each ticker keeps the same news rate however many are listed (the forecasts assume it).
  const ni = newsIds(s), pi = pennyIds(s), ci = coinIds(s);
  if (ni.length && rand(rs) < (T.NEWS_PER_DAY * ni.length) / N_NEWS / T.MARKET_TICKS) {
    const sym = pick(rs, ni);
    const I = classImpact(s, sym);
    companyNews(s, sym, I, headline(s, sym, I > 0), 'news', s.tick + newsDelay(s));
  }
  if (pi.length && rand(rs) < (T.PENNY_NEWS_PER_DAY * pi.length) / N_PENNY / T.MARKET_TICKS) {
    const sym = pick(rs, pi);
    const I = classImpact(s, sym);
    companyNews(s, sym, I, headline(s, sym, I > 0), 'news', s.tick + newsDelay(s));
  }
  if (ci.length && rand(rs) < (T.COIN_NEWS_PER_DAY * ci.length) / N_COIN / T.MARKET_TICKS) {
    const sym = pick(rs, ci);
    const I = classImpact(s, sym);
    companyNews(s, sym, I, headline(s, sym, I > 0), 'news', s.tick + newsDelay(s));
  }
  if (rand(rs) < T.MACRO_PER_DAY / T.MARKET_TICKS) {
    const I = impact(s, T.MACRO_SIGMA, T.MACRO_SIGMA / 4);
    macroNews(s, I, pick(rs, I > 0 ? MACRO.up : MACRO.down), s.tick + newsDelay(s));
  }
}

/** Earnings, overnight headlines and scheduled tip shocks, before the open. @param {State} s */
export function overnightNews(s) {
  const rs = s.rng.news;
  for (const sym of stockIds(s)) {
    const c = s.defs[sym];
    if (c.earnMult <= 0) continue;
    const k = s.tickers[sym];
    const sig = T.CLASS[c.cls].earn * c.earnMult;
    const d = earningsIn(s, sym);
    k.run = 0;
    // The surprise is decided EARN_LEAD days ahead and leaks into the true value: the run-up.
    if (d === T.EARN_LEAD && k.eI === null) k.eI = normal(rs) * sig + T.EARN_BIAS;
    if (d === 0) {
      const I = k.eI === null ? normal(rs) * sig + T.EARN_BIAS : k.eI;
      const key = I > sig * 0.2 ? 'beat' : I < -sig * 0.2 ? 'miss' : 'flat';
      companyNews(s, sym, I - k.eL, EARN_TEXT[key].replace('{n}', c.name), 'earnings', -1);
      k.eI = null;
      k.eL = 0;
    } else if (k.eI !== null && d <= T.EARN_LEAD) {
      k.run = (k.eI * T.EARN_LEAK) / T.MARKET_TICKS;
      k.eL += k.eI * T.EARN_LEAK;
    }
  }
  const ni = newsIds(s);
  const count = ni.length ? Math.floor((T.OVERNIGHT_NEWS * ni.length) / N_NEWS + rand(rs)) : 0;
  for (let i = 0; i < count; i++) {
    const sym = pick(rs, ni);
    const I = classImpact(s, sym);
    companyNews(s, sym, I, headline(s, sym, I > 0), 'news', -1);
  }
  for (const sc of s.scheduled) if (sc.day === s.day) companyNews(s, sc.sym, sc.I, sc.text, 'news', -1);
  s.scheduled = s.scheduled.filter((sc) => sc.day > s.day);
}

/** @param {number} a @param {number} n */
const mod = (a, n) => ((a % n) + n) % n;

/** Trading days until a ticker's next earnings (0 = today). @param {State} s @param {string} sym */
export function earningsIn(s, sym) {
  const c = s.defs[sym];
  if (c.earnMult <= 0) return -1;
  return mod(-(s.tradingDay + c.earnOff), T.EARN_EVERY);
}

/** News the player can see right now, newest first. @param {State} s */
export function visibleNews(s) {
  const live = s.phase === 'market';
  return s.news
    .filter((n) => n.day < s.day || n.vis < 0 || !live || n.vis <= s.tick)
    .slice()
    .reverse();
}

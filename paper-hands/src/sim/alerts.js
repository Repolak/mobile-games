// @ts-check
/** Setup alerts log: fire at each game hour, then score each one when its horizon ends (DESIGN §4.5). */
import { T } from './tuning.js';
import { HOUR_TICKS } from './market.js';
import { setupsFor, toolLevel, ALERT_NODES, alertNoise } from './forecast.js';
import { TICKER_IDS } from '../content/tickers.js';

/** @typedef {import('./state.js').State} State */

const ALERT_CAP = 40;

/** Absolute market tick (counts only market ticks). @param {State} s */
export const absTick = (s) => s.tradingDay * T.MARKET_TICKS + s.tick;

/**
 * Called before each market tick. Scores alerts whose horizon is up; at the top of each hour,
 * logs new setups (one open alert per ticker and setup).
 * @param {State} s
 */
export function trackAlerts(s) {
  const now = absTick(s);
  for (const a of s.alerts) {
    if (a.hit >= 0 || now < a.end) continue;
    const px = s.tickers[a.sym].px;
    a.hit = (a.dir > 0 ? px >= a.tgt : px <= a.tgt) ? 1 : 0;
  }
  if (s.tick % HOUR_TICKS !== 0) return;
  const lv = toolLevel(s, ALERT_NODES);
  if (!lv) return;
  const n = alertNoise(s);
  for (const id of TICKER_IDS) {
    for (const a of setupsFor(s, id, lv, n, s.tick)) {
      if (s.alerts.some((x) => x.sym === id && x.setup === a.setup && x.hit < 0)) continue;
      s.alerts.push({ sym: id, setup: a.setup, dir: a.dir, p: Math.round(a.p * 100) / 100, tgt: a.tgt, px: s.tickers[id].px, at: now, end: now + a.h, hit: -1 });
    }
  }
  if (s.alerts.length > ALERT_CAP) s.alerts.splice(0, s.alerts.length - ALERT_CAP);
}

/** Your alerts' record: how many hit vs how many the odds said would. @param {State} s */
export function alertRecord(s) {
  const done = s.alerts.filter((a) => a.hit >= 0);
  return { n: done.length, hits: done.reduce((x, a) => x + a.hit, 0), expected: done.reduce((x, a) => x + a.p, 0) };
}

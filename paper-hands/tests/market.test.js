// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { T } from '../src/sim/tuning.js';
import { TICKERS, TICKER_IDS } from '../src/content/tickers.js';
import { newGame } from '../src/sim/state.js';
import { regimeStep, openDay, marketTick, closeDay, offHoursStep, dailyDrift, permVarDaily, HOURS_PER_DAY } from '../src/sim/market.js';
import { overnightNews, rollTickNews } from '../src/sim/news.js';
import { tickTime } from '../src/sim/clock.js';

/** Run `days` market-only sessions and record each ticker's true value at every open. @param {number} seed @param {number} days */
function runLf(seed, days) {
  const s = newGame(seed);
  /** @type {Record<string, number[]>} */
  const lf = Object.fromEntries(TICKER_IDS.map((id) => [id, []]));
  for (let d = 0; d < days; d++) {
    s.tradingDay++;
    regimeStep(s);
    overnightNews(s);
    openDay(s);
    for (const id of TICKER_IDS) lf[id].push(s.tickers[id].lf);
    for (let t = 0; t < T.MARKET_TICKS; t++) { s.tick = t; rollTickNews(s); marketTick(s); }
    s.tick = 0;
    closeDay(s);
    offHoursStep(s, true);
  }
  return { s, lf };
}

test('clock: 78 five-minute ticks from 9:30 to 16:00', () => {
  assert.equal(T.MARKET_TICKS, 78);
  assert.equal(tickTime(0), '9:30');
  assert.equal(tickTime(30), '12:00');
  assert.equal(tickTime(78), '16:00');
});

test('true value drift and variance match the model (so the average return is g)', () => {
  const split = T.PENNY_SPLIT_BELOW;
  T.PENNY_SPLIT_BELOW = 0;
  /** @type {Record<string, {sum:number, sq:number, n:number}>} */
  const acc = {};
  try {
    for (let seed = 1; seed <= 6; seed++) {
      const { lf } = runLf(500 + seed, 300);
      for (const id of TICKER_IDS) {
        const a = (acc[id] ||= { sum: 0, sq: 0, n: 0 });
        for (let i = 1; i < lf[id].length; i++) { const r = lf[id][i] - lf[id][i - 1]; a.sum += r; a.sq += r * r; a.n++; }
      }
    }
  } finally { T.PENNY_SPLIT_BELOW = split; }
  for (const id of TICKER_IDS) {
    const a = acc[id];
    const mean = a.sum / a.n;
    const v = a.sq / a.n - mean * mean;
    const model = permVarDaily(TICKERS[id]);
    assert.ok(v > model * 0.75 && v < model * 1.3, `${id} variance ${v.toFixed(5)} vs model ${model.toFixed(5)}`);
    const se = Math.sqrt(v / a.n);
    assert.ok(Math.abs(mean - dailyDrift(TICKERS[id])) < 4 * se, `${id} drift ${mean.toFixed(5)} vs ${dailyDrift(TICKERS[id]).toFixed(5)} (se ${se.toFixed(5)})`);
  }
});

test('volatility classes: median daily moves near the arcade targets', () => {
  const { s } = runLf(77, 250);
  /** @type {Record<string, number[]>} */
  const moves = {};
  for (const id of TICKER_IDS) {
    const d = s.tickers[id].d1.slice(-250);
    for (let i = 1; i < d.length; i++) (moves[TICKERS[id].cls] ||= []).push(Math.abs(d[i][3] / d[i - 1][3] - 1));
  }
  for (const [cls, m] of Object.entries(moves)) {
    m.sort((a, b) => a - b);
    const med = m[m.length >> 1];
    const target = T.CLASS_TARGET[cls];
    assert.ok(med > target * 0.7 && med < target * 1.35, `${cls} median ${med.toFixed(3)} vs target ${target}`);
  }
});

test('hourly candles: 7 per session, last one is the close', () => {
  const { s } = runLf(9, 3);
  const k = s.tickers.NOVA;
  const today = k.h1.slice(-HOURS_PER_DAY);
  assert.equal(HOURS_PER_DAY, 7);
  assert.equal(today[today.length - 1][3], k.d1[k.d1.length - 1][3]);
  assert.equal(today[0][5] + 6, today[6][5]);
});

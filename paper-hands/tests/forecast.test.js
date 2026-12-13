// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { T } from '../src/sim/tuning.js';
import { isTradingDay } from '../src/sim/clock.js';
import { TICKER_IDS } from '../src/content/tickers.js';
import { newGame } from '../src/sim/state.js';
import { regimeStep, openDay, marketTick, closeDay, offHoursStep } from '../src/sim/market.js';
import { overnightNews, rollTickNews } from '../src/sim/news.js';
import { estimate, forecast, fcdf, setupsFor, infoErr, quantile } from '../src/sim/forecast.js';

/**
 * Run market-only days. Every `every` ticks call `ask(s, t)` which returns predictions
 * {end (abs tick), check(s) → number}; each is resolved when its tick comes.
 * @param {number} seeds @param {number} days @param {number} every
 * @param {(s: any, t: number) => {h:number, done:(s:any)=>void}[]} ask
 */
function run(seeds, days, every, ask) {
  const split = T.PENNY_SPLIT_BELOW;
  T.PENNY_SPLIT_BELOW = 0; // reverse splits are bookkeeping, not price moves
  try {
    for (let seed = 1; seed <= seeds; seed++) {
      const s = newGame(900 + seed);
      /** @type {{end:number, done:(s:any)=>void}[]} */
      let pend = [];
      let abs = 0;
      for (let d = 0; d < days; d++) {
        s.tradingDay++; regimeStep(s); overnightNews(s); openDay(s);
        for (let t = 0; t < T.MARKET_TICKS; t++) {
          if (t % every === 3) for (const p of ask(s, t)) pend.push({ end: abs + p.h, done: p.done });
          s.tick = t; rollTickNews(s); marketTick(s); abs++;
          pend = pend.filter((p) => { if (p.end !== abs) return true; p.done(s); return false; });
        }
        s.tick = 0; closeDay(s);
        // Nights and weekends, as the real day loop runs them.
        offHoursStep(s, true);
        s.day++;
        while (!isTradingDay(s.day)) { offHoursStep(s, false); s.day++; }
      }
    }
  } finally { T.PENNY_SPLIT_BELOW = split; }
}

test('info noise: a standard normal that drifts from hour to hour', () => {
  let sum = 0, sq = 0, lag = 0, prev = 0;
  const N = 4000;
  for (let h = 0; h < N; h++) { const e = infoErr(7, 'NOVA', h, 0); sum += e; sq += e * e; lag += e * prev; prev = e; }
  assert.ok(Math.abs(sum / N) < 0.1);
  assert.ok(Math.abs(sq / N - 1) < 0.12, `var ${sq / N}`);
  assert.ok(Math.abs(lag / N - 0.8) < 0.1, `lag-1 corr ${lag / N}`);
});

test('forecasts are calibrated at every tool level (PIT deciles near 10%)', () => {
  for (const n of [0, 0.04, 0.12]) {
    const bins = new Array(10).fill(0);
    let N = 0;
    run(2, 90, 12, (s, t) => TICKER_IDS.flatMap((id) => [12, 78].map((h) => {
      const e = estimate(s, id, n, t);
      const f = forecast(s, id, h, e, t);
      return { h, done: (s2) => { bins[Math.min(9, Math.floor(fcdf(f, Math.log(s2.tickers[id].px) - e.lnP) * 10))]++; N++; } };
    })));
    for (let i = 0; i < 10; i++) {
      const pct = (bins[i] / N) * 100;
      assert.ok(Math.abs(pct - 10) < 1.6, `n=${n} decile ${i}: ${pct.toFixed(1)}%`);
    }
  }
});

test('setup alerts hit as often as they say (each 10% bucket, within sampling error)', () => {
  /** @type {Record<number, [number, number, number]>} */
  const B = {};
  /** @type {Record<string, number>} */
  const open = {};
  let abs = 0;
  run(5, 150, 12, (s, t) => {
    abs = s.tradingDay * 1000 + t;
    return TICKER_IDS.flatMap((id) => setupsFor(s, id, 2, 0.04, t)
      .filter((a) => !(open[id + a.setup] > abs))
      .map((a) => {
        open[id + a.setup] = abs + a.h * 1000 / T.MARKET_TICKS;
        return { h: a.h, done: (s2) => {
          const px = s2.tickers[id].px;
          const b = Math.min(9, Math.floor(a.p * 10));
          (B[b] ||= [0, 0, 0]);
          B[b][0] += (a.dir > 0 ? px >= a.tgt : px <= a.tgt) ? 1 : 0;
          B[b][1]++;
          B[b][2] += a.p;
        } };
      }));
  });
  let total = 0;
  for (const [b, [hit, n, ps]] of Object.entries(B)) {
    total += n;
    if (n < 150) continue;
    const rate = (hit / n) * 100;
    const said = (ps / n) * 100;
    const tol = 1 + 250 * Math.sqrt(((said / 100) * (1 - said / 100)) / n);
    assert.ok(Math.abs(rate - said) < tol, `bucket ${b}0%: said ${said.toFixed(1)}%, hit ${rate.toFixed(1)}% over ${n}`);
  }
  assert.ok(total > 300, `only ${total} alerts`);
});

test('cone quantiles bracket the median', () => {
  const s = newGame(5);
  const e = estimate(s, 'NOVA', 0.04, 0);
  const f = forecast(s, 'NOVA', 78, e, 0);
  const lo = quantile(e.lnP, f, -1.2816), mid = quantile(e.lnP, f, 0), hi = quantile(e.lnP, f, 1.2816);
  assert.ok(lo < mid && mid < hi);
  assert.ok(Math.abs(fcdf(f, Math.log(hi) - e.lnP) - 0.9) < 0.01);
});

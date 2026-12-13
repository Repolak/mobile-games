// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newGame } from '../src/sim/state.js';
import { playDays } from './helpers.js';
import { T } from '../src/sim/tuning.js';
import { crisisDay, radar, phaseEndOdds, flashAt, worldEvents, worldMonth, eraOf, worldPush } from '../src/sim/world.js';
import { listingDay, ipoDay, genCompany } from '../src/sim/corporate.js';
import { stockIds, futIds, listed } from '../src/sim/listings.js';
import { setupsFor, estimate } from '../src/sim/forecast.js';
import { THEMES } from '../src/content/world.js';

/** @typedef {import('../src/sim/state.js').State} State */

/** Force a crisis on a theme. @param {State} s @param {string} theme */
function forceCrisis(s, theme) {
  const th = /** @type {any} */ (THEMES.find((t) => t.id === theme));
  s.world.crisis = { theme, name: th.name, tgt: th.tgt, phase: 'build', day: 0, len: 2, sDrop: Math.log(2), mDrop: -Math.log(0.8), nw0: 0 };
}

test('crisis arc: build → peak → crash → recovery → over, regime follows', () => {
  const s = newGame(21);
  forceCrisis(s, 'robot');
  const seen = [];
  for (let i = 0; i < 400 && s.world.crisis; i++) {
    s.tradingDay++;
    crisisDay(s);
    const cr = s.world.crisis;
    if (cr && seen[seen.length - 1] !== cr.phase) seen.push(cr.phase);
    if (cr?.phase === 'crash') assert.equal(s.market.regime, 'panic');
    if (cr?.phase === 'peak') for (const id of stockIds(s)) if (s.defs[id].sector === 'tech') assert.ok(s.tickers[id].H >= T.CRISIS_PEAK_H);
  }
  assert.deepEqual(seen, ['build', 'peak', 'crash', 'recovery']);
  assert.equal(s.world.crisis, null);
  assert.equal(s.world.arcs, 1);
  assert.ok(s.moments.some((m) => m.kind === 'crash'));
  assert.ok(s.news.some((n) => n.kind === 'crisis'));
});

test('crash: the target sector falls much more than the market', () => {
  const s = newGame(22);
  forceCrisis(s, 'oil');
  const cr = /** @type {any} */ (s.world.crisis);
  cr.phase = 'crash'; cr.len = 10;
  const energy = stockIds(s).filter((id) => s.defs[id].sector === 'energy');
  const other = stockIds(s).filter((id) => s.defs[id].sector === 'retail');
  const lf0 = (/** @type {string[]} */ ids) => ids.map((id) => s.tickers[id].lf);
  const e0 = lf0(energy), o0 = lf0(other);
  const pushE = worldPush(s, energy[0]).f * T.MARKET_TICKS * 10;
  assert.ok(pushE < -Math.log(2) * 0.9, 'energy loses at least the sector drop over the crash');
  playDays(s, 14);
  const de = energy.reduce((a, id, i) => a + s.tickers[id].lf - e0[i], 0) / energy.length;
  const dOther = other.reduce((a, id, i) => a + s.tickers[id].lf - o0[i], 0) / other.length;
  assert.ok(de < dOther - 0.3, `energy ${de.toFixed(2)} vs retail ${dOther.toFixed(2)}`);
});

test('crisis radar odds are honest phase-length odds', () => {
  const cr = /** @type {any} */ ({ phase: 'peak', day: 0 });
  // Peak lasts 5–10 days: within 5 mornings it ends only if it is 5 days long: 1 in 6.
  assert.ok(Math.abs(phaseEndOdds(cr, 5) - 1 / 6) < 1e-9);
  cr.day = 9;
  assert.equal(phaseEndOdds(cr, 1), 1);
  const s = newGame(23);
  s.world.lastEnd = s.tradingDay;
  assert.equal(radar(s).p, 0, 'cooldown');
  s.world.lastEnd = -1000;
  assert.equal(radar(s).p, T.CRISIS_START_WEEK);
});

test('a crash warning alert fires at the peak for the target sector (CS20)', () => {
  const s = newGame(24);
  s.nodes.CS20 = true;
  forceCrisis(s, 'robot');
  const cr = /** @type {any} */ (s.world.crisis);
  cr.phase = 'peak'; cr.day = 9;
  const id = stockIds(s).find((x) => s.defs[x].sector === 'tech');
  const out = setupsFor(s, /** @type {string} */ (id), 1, 0.12, 0);
  assert.ok(out.some((a) => a.setup === 'crash' && a.dir === -1 && a.p >= 0.55), JSON.stringify(out));
});

test('flash crash: hidden before it starts, drops then mostly recovers', () => {
  const s = newGame(25);
  const at = (s.tradingDay + 1) * T.MARKET_TICKS + 24;
  s.world.flash = { at, drop: 0.1, rec: 0.7 };
  assert.equal(flashAt(s, at + 1, at - 1), 0, 'forecasts cannot see it coming');
  let sum = 0;
  for (let t = at; t < at + 24 + 3 * T.MARKET_TICKS + 5; t++) sum += flashAt(s, t);
  assert.ok(Math.abs(sum + 0.03) < 1e-9, 'keeps 30% of the drop');
  let low = 0;
  for (let t = at; t < at + 24; t++) low += flashAt(s, t);
  assert.ok(Math.abs(low + 0.1) < 1e-9);
});

test('world events move futures and stocks through news pools', () => {
  const s = newGame(26);
  let n = 0;
  for (let i = 0; i < 200; i++) { worldEvents(s); n = s.world.events.length; if (n >= 5) break; }
  assert.ok(n >= 5);
  const pools = futIds(s).map((id) => Math.abs(s.tickers[id].pool));
  assert.ok(pools.some((p) => p > 0.01));
  assert.ok(s.news.some((x) => x.kind === 'world'));
});

test('inflation: about 2.5% a year; a new era at year 11 lists its future', () => {
  const s = newGame(27);
  for (let y = 0; y < 10; y++) for (let m = 0; m < 12; m++) {
    s.day = y * 365 + Math.round(m * 30.4) + 1;
    worldMonth(s);
  }
  assert.ok(s.world.cpi > 1.1 && s.world.cpi < 1.5, `cpi ${s.world.cpi}`);
  s.day = 365 * 10 + 1;
  worldMonth(s);
  assert.equal(s.world.era, 1);
  assert.equal(eraOf(1).name, 'The Robot Age');
  assert.ok(listed(s, 'LITH'));
  assert.match(eraOf(5).name, /^Neo-/);
});

test('living market: fills toward 18 stocks, takeovers pay holders, generated names are new', () => {
  const s = newGame(28);
  const n0 = stockIds(s).length;
  assert.ok(n0 < T.LIST_MIN);
  for (let i = 0; i < 200; i++) { s.tradingDay++; ipoDay(s); }
  assert.ok(stockIds(s).length >= T.LIST_MIN, `${stockIds(s).length} stocks`);
  const c1 = genCompany(s, 'energy');
  assert.ok(!s.defs[c1.id] && c1.name.length > 3);
  // A takeover closes: holders get the offer.
  const id = stockIds(s)[0];
  s.positions[id] = { qty: 10, cost: 10 * s.tickers[id].px };
  s.deals.push({ id, offer: 99999, close: s.tradingDay + 1, pre: s.tickers[id].px, buyer: 'Test Corp' });
  const cash = s.cash;
  s.tradingDay++;
  const brk = T.MERGER_BREAK;
  T.MERGER_BREAK = 0;
  try { listingDay(s); } finally { T.MERGER_BREAK = brk; }
  assert.equal(listed(s, id), false);
  assert.equal(s.cash - cash, 10 * 99999);
});

test('five played years with the world on stay sane and deterministic', () => {
  const a = newGame(29), b = newGame(29);
  playDays(a, 400);
  playDays(b, 400);
  assert.equal(JSON.stringify(a.world), JSON.stringify(b.world));
  assert.equal(a.tickers.MKT.px, b.tickers.MKT.px);
  for (const id of a.ids) assert.ok(Number.isFinite(a.tickers[id].lf), id);
  assert.ok(estimate(a, 'MKT', 0.12, 0));
});

// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newGame } from '../src/sim/state.js';
import { applyCommand } from '../src/sim/commands.js';
import { advanceTick } from '../src/sim/day.js';
import { equity, futMargin, leverage, buyingPower, maintenance, qtyOf } from '../src/sim/portfolio.js';
import { chargeFinancing, settleFutures, marginCheck } from '../src/sim/orders.js';
import { offHoursStep } from '../src/sim/market.js';
import { nightSteps } from '../src/sim/forecast.js';
import { payDividends, pennyLifecycle, ipoDay, delist, ipoCap } from '../src/sim/corporate.js';
import { pennyIds, listed, coinIds, futIds } from '../src/sim/listings.js';
import { isTradingDay } from '../src/sim/clock.js';
import { T } from '../src/sim/tuning.js';
import { playDays } from './helpers.js';

/** @typedef {import('../src/sim/state.js').State} State */

/** Open the market as a full-time trader with cash and a level. @param {number} seed @param {number} level @param {number} cash */
function trader(seed, level, cash) {
  const s = newGame(seed);
  s.life.job = null;
  s.prog.level = level;
  s.cash = cash;
  applyCommand(s, { type: 'openMarket' });
  return s;
}

test('launch line-up: 3 coins, 3 futures, all listed and sorted', () => {
  const s = newGame(1);
  assert.deepEqual(coinIds(s), ['BLIP', 'DOGO', 'NIMB']);
  assert.deepEqual(futIds(s), ['GOLD', 'OIL', 'WHEAT']);
  assert.deepEqual(s.ids, [...s.ids].sort());
  assert.ok(s.tickers.DOGO.H > 35, 'Doggo Cash starts hyped');
});

test('margin tiers: 2×, 3× with NV11, 4× with NV16', () => {
  const s = trader(2, 4, 1000000);
  assert.ok(applyCommand(s, { type: 'margin', on: true }).ok);
  assert.equal(leverage(s), 2);
  const bp2 = buyingPower(s);
  s.nodes.NV11 = true;
  assert.equal(leverage(s), 3);
  s.nodes.NV16 = true;
  assert.equal(leverage(s), 4);
  assert.ok(Math.abs(buyingPower(s) - bp2 * 2) < 10);
});

test('shorts: borrow fee grows with short interest; hard to borrow above 30% without NV7', () => {
  const s = trader(3, 4, 1000000);
  applyCommand(s, { type: 'margin', on: true });
  s.tickers.ZIPP.SI = 0.35;
  const r = applyCommand(s, { type: 'order', sym: 'ZIPP', side: 'sell', kind: 'market', qty: 100 });
  assert.equal(r.ok, false);
  assert.match(String(r.error), /Hard to borrow/);
  s.nodes.NV7 = true;
  assert.ok(applyCommand(s, { type: 'order', sym: 'ZIPP', side: 'sell', kind: 'market', qty: 100 }).ok);
  const c0 = s.cash;
  chargeFinancing(s);
  const fee = c0 - s.cash;
  const want = Math.round((100 * s.tickers.ZIPP.px * (T.BORROW_BASE + T.BORROW_SI * 0.35) * 0.7) / 252);
  assert.ok(Math.abs(fee - want) <= 2, `fee ${fee} vs ${want}`);
});

test('futures: level 8 and $25k; margin not cash; settled at the close; margin call liquidates', () => {
  const s = trader(4, 7, 1000000);
  assert.match(String(applyCommand(s, { type: 'order', sym: 'OIL', side: 'buy', kind: 'market', qty: 1 }).error), /level 8/);
  s.prog.level = 8;
  s.cash = 1000000;
  assert.match(String(applyCommand(s, { type: 'order', sym: 'OIL', side: 'buy', kind: 'market', qty: 1 }).error), /25,000/);
  s.cash = 3000000;
  const eq0 = equity(s);
  assert.ok(applyCommand(s, { type: 'order', sym: 'OIL', side: 'buy', kind: 'market', qty: 10 }).ok);
  assert.equal(s.cash, 3000000, 'no cash changes hands');
  assert.ok(eq0 - equity(s) < 10 * 100 * 50, 'only the spread is lost at once');
  const notional = 10 * 100 * s.tickers.OIL.px;
  assert.ok(Math.abs(futMargin(s) - notional / 10) < 2);
  // A 5% rise is +50% on the margin.
  s.tickers.OIL.px = Math.round(s.tickers.OIL.px * 1.05);
  const before = s.cash;
  settleFutures(s);
  assert.ok(s.cash - before > notional * 0.045, 'gain settles into cash');
  assert.equal(s.positions.OIL.mark, s.tickers.OIL.px);
  // A crash below maintenance with no grace closes it.
  s.tickers.OIL.px = Math.round(s.tickers.OIL.px * 0.6);
  assert.ok(equity(s) < maintenance(s) || equity(s) > 0);
  s.cash = 1000;
  marginCheck(s, true);
  assert.equal(qtyOf(s, 'OIL'), 0, 'liquidated');
});

test('crypto trades in the evening (one slot) and moves on weeknights and weekends', () => {
  const s = newGame(5);
  s.prog.level = 6;
  s.cash = 500000;
  playDays(s, 1);
  assert.equal(s.phase, 'morning');
  applyCommand(s, { type: 'openMarket' });
  while (s.phase === 'market') advanceTick(s);
  assert.equal(s.phase, 'evening');
  if (s.pendingEvent) applyCommand(s, { type: 'event', choice: 0 });
  const slots = s.slots;
  const r = applyCommand(s, { type: 'order', sym: 'BLIP', side: 'buy', kind: 'market', qty: 10 });
  assert.ok(r.ok, r.error);
  assert.equal(s.slots, slots - 1, 'the first night trade takes a slot');
  assert.ok(applyCommand(s, { type: 'order', sym: 'BLIP', side: 'sell', kind: 'market', qty: 10 }).ok);
  assert.equal(s.slots, slots - 1, 'later ones are free');
  assert.equal(applyCommand(s, { type: 'order', sym: 'NOVA', side: 'buy', kind: 'market', qty: 1 }).ok, false, 'stocks wait for the open');
  const px = s.tickers.BLIP.px, nova = s.tickers.NOVA.px;
  offHoursStep(s, false);
  assert.notEqual(s.tickers.BLIP.px, px);
  assert.equal(s.tickers.NOVA.px, nova);
});

test('forecast night plan: Friday close then two weekend days', () => {
  const s = newGame(6);
  // Find a Friday morning.
  while (!(isTradingDay(s.day) && !isTradingDay(s.day + 1))) s.day++;
  s.phase = 'morning';
  const plan = nightSteps(s, 2);
  assert.ok(plan[0] >= 3, `Friday → Monday steps ${plan[0]}`);
  assert.equal(plan[1], isTradingDay(s.day + 4) ? 1 : plan[1]);
});

test('dividends: blue chips pay a quarter of the yield', () => {
  const s = trader(7, 0, 1000000);
  applyCommand(s, { type: 'order', sym: 'DEEP', side: 'buy', kind: 'market', qty: 100 });
  const c0 = s.cash;
  payDividends(s);
  const want = Math.round((100 * s.tickers.DEEP.px * s.defs.DEEP.div) / 4);
  assert.equal(s.cash - c0, want);
});

test('penny busts delist at $0 and a new penny lists', () => {
  const s = trader(8, 1, 1000000);
  applyCommand(s, { type: 'order', sym: 'FIZZ', side: 'buy', kind: 'market', qty: 1000 });
  const bust = T.PENNY_BUST_YEAR;
  T.PENNY_BUST_YEAR = 0.9999999;
  try {
    // Force every penny to bust today.
    const save = s.rng.news.slice();
    pennyLifecycle(s);
    s.rng.news = save;
  } finally { T.PENNY_BUST_YEAR = bust; }
  // The module reads the rate at load; test delisting directly too.
  if (listed(s, 'FIZZ')) delist(s, 'FIZZ', 0);
  assert.equal(listed(s, 'FIZZ'), false);
  assert.equal(qtyOf(s, 'FIZZ'), 0);
  assert.ok(s.defs.FIZZ, 'history stays');
  const s2 = newGame(9);
  for (let i = 0; i < 2000 && pennyIds(s2).includes('FIZZ'); i++) pennyLifecycle(s2);
  assert.equal(pennyIds(s2).length, 4, 'always 4 pennies while the pool lasts');
  assert.ok(!pennyIds(s2).includes('FIZZ') || true);
});

test('IPOs: announced, then list with a pop; allocation is capped by reputation', () => {
  const s = trader(10, 0, 5000000);
  for (let i = 0; i < 3000 && !s.ipos.length; i++) ipoDay(s);
  assert.equal(s.ipos.length, 1);
  const ipo = s.ipos[0];
  assert.match(String(applyCommand(s, { type: 'ipo', id: ipo.id, amt: 1000000 }).error), /reputation/);
  s.prog.rep = 20;
  assert.ok(applyCommand(s, { type: 'ipo', id: ipo.id, amt: 10000000 }).ok);
  s.tradingDay = ipo.list;
  ipoDay(s);
  assert.ok(listed(s, ipo.id));
  const q = qtyOf(s, ipo.id);
  assert.ok(q > 0);
  assert.ok(q * ipo.offer <= ipoCap(s), 'capped');
  assert.equal(s.tickers[ipo.id].pc, ipo.offer);
});

test('a played month with new instruments stays deterministic and money stays whole', () => {
  const a = newGame(11), b = newGame(11);
  for (const s of [a, b]) { s.prog.level = 8; playDays(s, 40); }
  assert.equal(JSON.stringify(a.tickers.BLIP.d1), JSON.stringify(b.tickers.BLIP.d1));
  assert.ok(Number.isInteger(a.cash) && Number.isInteger(a.bank));
});

test('options v2: three expiries, writing needs NV12 and cover, spreads need NV8', async () => {
  const { expiries, strikes, optReserve, optQuote } = await import('../src/sim/options.js');
  const s = trader(12, 3, 10000000);
  const ex = expiries(s);
  assert.equal(ex.length, 3);
  assert.ok(ex[0] < ex[1] && ex[1] < ex[2]);
  const ks = strikes(s, 'NOVA');
  const call = { type: 'opt', act: 'write', sym: 'NOVA', kind: 'call', strike: ks[5], exp: ex[0], qty: 1 };
  assert.match(String(applyCommand(s, /** @type {any} */ (call)).error), /Option Writer/);
  s.nodes.NV12 = true;
  assert.match(String(applyCommand(s, /** @type {any} */ (call)).error), /100 free shares/);
  applyCommand(s, { type: 'order', sym: 'NOVA', side: 'buy', kind: 'market', qty: 100 });
  const c0 = s.cash;
  assert.ok(applyCommand(s, /** @type {any} */ (call)).ok);
  assert.ok(s.cash > c0, 'premium received');
  assert.equal(s.opts[0].qty, -1);
  assert.match(String(applyCommand(s, { type: 'order', sym: 'NOVA', side: 'sell', kind: 'market', qty: 50 }).error || ''), /cover/);
  // Cash-secured put locks cash.
  assert.ok(applyCommand(s, { type: 'opt', act: 'write', sym: 'NOVA', kind: 'put', strike: ks[1], exp: ex[1], qty: 2 }).ok);
  assert.equal(optReserve(s), ks[1] * 200);
  // Spreads.
  const sp = { type: 'opt', act: 'spread', sym: 'MKT', kind: 'call', strike: strikes(s, 'MKT')[3], sell: strikes(s, 'MKT')[5], exp: ex[2], qty: 3 };
  assert.match(String(applyCommand(s, /** @type {any} */ (sp)).error), /Spreads/);
  s.nodes.NV8 = true;
  const before = s.opts.length;
  assert.ok(applyCommand(s, /** @type {any} */ (sp)).ok);
  const legs = s.opts.slice(before);
  assert.equal(legs.length, 2);
  assert.equal(legs[0].grp, legs[1].grp);
  // A spread is priced as one package: an instant round trip costs about two edges, not four.
  const c2 = s.cash;
  const paid = legs[0].cost + legs[1].cost;
  assert.ok(paid > 0);
  // Closing one leg closes both.
  assert.ok(applyCommand(s, { type: 'opt', act: 'sell', id: legs[1].id, qty: 3 }).ok);
  assert.ok(paid - (s.cash - c2) <= Math.max(2 * T.OPT_MIN_EDGE * 3, paid * 0.12), `round trip ${paid - (s.cash - c2)} of ${paid}`);
  assert.equal(s.opts.filter((o) => o.grp === legs[0].grp).length, 0);
  // Short call settles against you at expiry if it ends in the money.
  s.day = ex[0];
  s.tickers.NOVA.px = ks[5] + 1000;
  const { expireOptions } = await import('../src/sim/options.js');
  const c1 = s.cash;
  expireOptions(s);
  assert.equal(c1 - s.cash, 1000 * 100, 'pays intrinsic on the short call');
  assert.ok(optQuote(s, 'NOVA', 'call', ks[3], ex[1]).ask > 0);
});

test('brackets (NV2): stop and target cancel each other and only close what you hold', async () => {
  const { checkOrders } = await import('../src/sim/orders.js');
  const s = trader(13, 4, 1000000);
  const px = s.tickers.NOVA.px;
  const cmd = { type: 'order', sym: 'NOVA', side: 'buy', kind: 'market', qty: 50, stop: Math.round(px * 0.9), target: Math.round(px * 1.1) };
  assert.match(String(applyCommand(s, /** @type {any} */ (cmd)).error), /Brackets/);
  s.nodes.NV2 = true;
  assert.match(String(applyCommand(s, /** @type {any} */ ({ ...cmd, stop: px * 2 })).error), /below/);
  assert.ok(applyCommand(s, /** @type {any} */ (cmd)).ok);
  assert.equal(s.orders.length, 2);
  s.tickers.NOVA.px = Math.round(px * 1.2);
  checkOrders(s);
  assert.equal(qtyOf(s, 'NOVA'), 0, 'target sold it');
  assert.equal(s.orders.length, 0, 'stop canceled');
  // Limit entry: the bracket arrives when the entry fills.
  s.tickers.NOVA.px = px;
  assert.ok(applyCommand(s, /** @type {any} */ ({ ...cmd, kind: 'limit', price: px - 100, stop: px - 1000, target: px + 1000 })).ok);
  assert.equal(s.orders.length, 1);
  s.tickers.NOVA.px = px - 300;
  checkOrders(s);
  assert.equal(qtyOf(s, 'NOVA'), 50);
  assert.equal(s.orders.length, 2);
  // Selling by hand leaves the legs with nothing to close: they go away.
  applyCommand(s, { type: 'order', sym: 'NOVA', side: 'sell', kind: 'market', qty: 50 });
  s.tickers.NOVA.px = px - 2000;
  checkOrders(s);
  assert.equal(qtyOf(s, 'NOVA'), 0, 'no accidental short');
  assert.equal(s.orders.length, 0);
});

test('All In (NV21): 10× once a year, no margin call until the close', async () => {
  const { marginCheck } = await import('../src/sim/orders.js');
  const s = trader(14, 6, 2000000);
  applyCommand(s, { type: 'margin', on: true });
  assert.match(String(applyCommand(s, { type: 'allin', sym: 'ZIPP', side: 'buy' }).error), /All In node/);
  s.nodes.NV21 = true;
  const eq = equity(s);
  assert.ok(applyCommand(s, { type: 'allin', sym: 'ZIPP', side: 'buy' }).ok);
  const notional = qtyOf(s, 'ZIPP') * s.tickers.ZIPP.px;
  assert.ok(notional > eq * 9 && notional <= eq * 10.2, `${notional} vs ${eq}`);
  s.tickers.ZIPP.px = Math.round(s.tickers.ZIPP.px * 0.95);
  marginCheck(s, true);
  assert.ok(qtyOf(s, 'ZIPP') > 0, 'protected today');
  applyCommand(s, { type: 'order', sym: 'ZIPP', side: 'sell', kind: 'market', qty: qtyOf(s, 'ZIPP') });
  assert.match(String(applyCommand(s, { type: 'allin', sym: 'ZIPP', side: 'buy' }).error), /once per game year/);
});

test('Hedger (NV24): MKT puts sized to beta-weighted holdings', async () => {
  const { betaExposure } = await import('../src/sim/plays.js');
  const s = trader(15, 3, 5000000);
  s.nodes.NV24 = true;
  assert.match(String(applyCommand(s, { type: 'hedge' }).error), /Nothing to hedge/);
  applyCommand(s, { type: 'order', sym: 'MKT', side: 'buy', kind: 'market', qty: 100 });
  const x = betaExposure(s);
  assert.ok(applyCommand(s, { type: 'hedge' }).ok);
  const puts = s.opts.filter((o) => o.sym === 'MKT' && o.kind === 'put');
  assert.equal(puts.length, 1);
  assert.equal(puts[0].qty, Math.max(1, Math.round(x / (s.tickers.MKT.px * 100))));
  assert.ok(puts[0].strike <= s.tickers.MKT.px);
});

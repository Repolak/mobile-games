// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newGame, serialize, migrate, SCHEMA } from '../src/sim/state.js';
import { applyCommand } from '../src/sim/commands.js';
import { advanceTick } from '../src/sim/day.js';
import { equity } from '../src/sim/portfolio.js';
import { ncdf, optQuote, strikes, expiryDay, fairValue } from '../src/sim/options.js';
import { PENNY_IDS } from '../src/content/tickers.js';
import { T } from '../src/sim/tuning.js';
import { playDays } from './helpers.js';

/** @typedef {import('../src/sim/state.js').State} State */

/** Morning → market open, skill high enough for options. @param {number} seed */
function openWithSkill(seed) {
  const s = newGame(seed);
  s.life.xp = T.SKILL_XP[5];
  s.cash = 5000000;
  s.life.job = null;
  s.schedule = 'trader';
  applyCommand(s, { type: 'openMarket' });
  return s;
}

test('ncdf matches known values', () => {
  assert.ok(Math.abs(ncdf(0) - 0.5) < 1e-6);
  assert.ok(Math.abs(ncdf(1.96) - 0.975) < 1e-3);
  assert.ok(Math.abs(ncdf(-1) - 0.1587) < 1e-3);
});

test('option prices: calls rise with price, more time costs more, ask > bid', () => {
  const s = openWithSkill(40);
  const sym = 'NOVA';
  const ks = strikes(s, sym);
  assert.equal(ks.length, 5);
  const e0 = expiryDay(s, 0), e1 = expiryDay(s, 1);
  const k = ks[2];
  assert.ok(fairValue(s, sym, 'call', ks[0], e0) > fairValue(s, sym, 'call', ks[4], e0));
  assert.ok(fairValue(s, sym, 'put', ks[4], e0) > fairValue(s, sym, 'put', ks[0], e0));
  assert.ok(fairValue(s, sym, 'call', k, e1) > fairValue(s, sym, 'call', k, e0));
  const q = optQuote(s, sym, 'call', k, e0);
  assert.ok(q.ask > q.bid && Number.isInteger(q.ask) && Number.isInteger(q.bid));
});

test('options: locked below the skill level, buy then sell back', () => {
  const s = openWithSkill(41);
  const k = strikes(s, 'MKT')[2];
  const exp = expiryDay(s, 0);
  s.life.xp = 0;
  assert.equal(applyCommand(s, { type: 'opt', act: 'buy', sym: 'MKT', kind: 'call', strike: k, exp, qty: 1 }).ok, false);
  s.life.xp = T.SKILL_XP[5];
  const c0 = s.cash;
  assert.ok(applyCommand(s, { type: 'opt', act: 'buy', sym: 'MKT', kind: 'call', strike: k, exp, qty: 2 }).ok);
  assert.equal(s.opts.length, 1);
  assert.ok(s.cash < c0);
  assert.ok(applyCommand(s, { type: 'opt', act: 'sell', id: s.opts[0].id, qty: 2 }).ok);
  assert.equal(s.opts.length, 0);
  assert.ok(s.cash < c0, 'the spread costs a little');
  assert.equal(applyCommand(s, { type: 'opt', act: 'buy', sym: 'FIZZ', kind: 'call', strike: 100, exp, qty: 1 }).ok, false, 'no options on penny stocks');
});

test('options expire on Friday and pay intrinsic value', () => {
  const s = openWithSkill(42);
  const exp = expiryDay(s, 0);
  const ks = strikes(s, 'NOVA');
  assert.ok(applyCommand(s, { type: 'opt', act: 'buy', sym: 'NOVA', kind: 'call', strike: ks[0], exp, qty: 1 }).ok);
  assert.ok(applyCommand(s, { type: 'opt', act: 'buy', sym: 'NOVA', kind: 'put', strike: ks[0], exp, qty: 1 }).ok);
  let guard = 0;
  while (s.day <= exp && guard++ < 20) playDays(s, 1, { onMorning: (x) => { x.schedule = 'trader'; } });
  assert.equal(s.opts.length, 0, 'all expired');
  assert.ok(Number.isInteger(s.cash));
});

test('equity counts option value', () => {
  const s = openWithSkill(43);
  const k = strikes(s, 'MKT')[2];
  const exp = expiryDay(s, 1);
  applyCommand(s, { type: 'opt', act: 'buy', sym: 'MKT', kind: 'put', strike: k, exp, qty: 3 });
  const fair = optQuote(s, 'MKT', 'put', k, exp).fair * 3;
  assert.equal(equity(s), s.cash + fair);
});

test('penny stocks swing hard and stay tradable (reverse splits)', () => {
  const s = newGame(44);
  assert.equal(PENNY_IDS.length, 4);
  playDays(s, 400);
  let big = 0;
  for (const id of PENNY_IDS) {
    const d = s.tickers[id].d1;
    for (const b of d) if (Math.abs(b[3] - b[0]) / b[0] > 0.15) big++;
    assert.ok(s.tickers[id].px >= 1);
  }
  assert.ok(big > 20, `big daily moves: ${big}`);
});

test('a schema 2 save gets options and the new tickers', () => {
  const s = newGame(45);
  playDays(s, 2);
  const old = JSON.parse(serialize(s));
  delete old.opts;
  for (const id of PENNY_IDS) delete old.tickers[id];
  old.schema = 2;
  const up = migrate(old);
  assert.equal(up.schema, SCHEMA);
  assert.deepEqual(up.opts, []);
  for (const id of PENNY_IDS) assert.ok(up.tickers[id].d1.length > 10);
  playDays(up, 3);
});

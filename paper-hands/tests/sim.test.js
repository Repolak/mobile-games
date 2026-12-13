// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeRng, rand, normal } from '../src/sim/rng.js';
import { newGame, serialize, deserialize, migrate, SCHEMA } from '../src/sim/state.js';
import { applyCommand } from '../src/sim/commands.js';
import { advanceTick } from '../src/sim/day.js';
import { applyFill, equity, netWorth } from '../src/sim/portfolio.js';
import { quote } from '../src/sim/market.js';
import { dateOf, isTradingDay } from '../src/sim/clock.js';
import { T } from '../src/sim/tuning.js';
import { playDays, moneyIsInt } from './helpers.js';

test('rng: same seed, same numbers; normal has mean ~0, sd ~1', () => {
  const a = makeRng(42, 1), b = makeRng(42, 1), c = makeRng(42, 2);
  const xa = [rand(a), rand(a), rand(a)];
  assert.deepEqual(xa, [rand(b), rand(b), rand(b)]);
  assert.notDeepEqual(xa, [rand(c), rand(c), rand(c)]);
  const r = makeRng(7, 0);
  let sum = 0, sq = 0;
  const n = 20000;
  for (let i = 0; i < n; i++) { const x = normal(r); sum += x; sq += x * x; }
  assert.ok(Math.abs(sum / n) < 0.03);
  assert.ok(Math.abs(Math.sqrt(sq / n) - 1) < 0.03);
});

test('clock: day 0 is Monday Jan 4, weekends closed', () => {
  assert.deepEqual(dateOf(0), { year: 1, month: 0, dom: 4, doy: 3, weekday: 0 });
  assert.equal(isTradingDay(0), true);
  assert.equal(isTradingDay(5), false);
  assert.equal(dateOf(362).year, 2);
});

test('new game: morning of day 0 with 60 days of history', () => {
  const s = newGame(1);
  assert.equal(s.phase, 'morning');
  assert.equal(s.tickers.MKT.d1.length, T.HISTORY_DAYS);
  assert.equal(s.news.filter((n) => n.day < 0).length, 0);
  assert.ok(moneyIsInt(s));
});

test('determinism: same seed and commands give an identical save after 30 days', () => {
  const run = () => {
    const s = newGame(99);
    playDays(s, 30, {
      onTick: (st) => {
        if (st.tick === 160) applyCommand(st, { type: 'order', sym: 'NOVA', side: 'buy', kind: 'market', qty: 2 });
        if (st.tick === 200) applyCommand(st, { type: 'order', sym: 'NOVA', side: 'sell', kind: 'market', qty: 2 });
      },
    });
    return serialize(s);
  };
  assert.equal(run(), run());
});

test('fills: buy at the ask, sell at the bid, money stays int', () => {
  const s = newGame(3);
  applyCommand(s, { type: 'schedule', value: 'sick' });
  applyCommand(s, { type: 'openMarket' });
  advanceTick(s);
  const q = quote(s, 'MKT');
  const cash0 = s.cash;
  assert.ok(applyCommand(s, { type: 'order', sym: 'MKT', side: 'buy', kind: 'market', qty: 3 }).ok);
  assert.equal(s.cash, cash0 - 3 * q.ask);
  assert.equal(s.positions.MKT.qty, 3);
  assert.ok(applyCommand(s, { type: 'order', sym: 'MKT', side: 'sell', kind: 'market', qty: 3 }).ok);
  assert.equal(s.cash, cash0 - 3 * q.ask + 3 * q.bid);
  assert.equal(s.positions.MKT, undefined);
  assert.ok(moneyIsInt(s));
});

test('fills: no cash, no buy; no margin, no short', () => {
  const s = newGame(3);
  applyCommand(s, { type: 'schedule', value: 'sick' });
  applyCommand(s, { type: 'openMarket' });
  assert.equal(applyCommand(s, { type: 'order', sym: 'NOVA', side: 'buy', kind: 'market', qty: 1000 }).ok, false);
  assert.equal(applyCommand(s, { type: 'order', sym: 'NOVA', side: 'sell', kind: 'market', qty: 1 }).ok, false);
});

test('applyFill: long and short P&L', () => {
  const p = { qty: 0, cost: 0 };
  assert.equal(applyFill(p, 10, 500), 0);
  assert.equal(applyFill(p, -4, 600), 400);
  assert.deepEqual(p, { qty: 6, cost: 3000 });
  assert.equal(applyFill(p, -10, 700), 1200);
  assert.deepEqual(p, { qty: -4, cost: -2800 });
  assert.equal(applyFill(p, 4, 650), 200);
  assert.deepEqual(p, { qty: 0, cost: 0 });
});

test('limit orders fill only across their price; morning blocks market orders', () => {
  const s = newGame(5);
  assert.equal(applyCommand(s, { type: 'order', sym: 'MKT', side: 'buy', kind: 'market', qty: 1 }).ok, false);
  const px = s.tickers.MKT.px;
  assert.ok(applyCommand(s, { type: 'order', sym: 'MKT', side: 'buy', kind: 'limit', qty: 1, price: Math.round(px * 0.5) }).ok);
  assert.ok(applyCommand(s, { type: 'order', sym: 'MKT', side: 'buy', kind: 'limit', qty: 1, price: Math.round(px * 1.5) }).ok);
  applyCommand(s, { type: 'openMarket' });
  advanceTick(s);
  assert.equal(s.positions.MKT.qty, 1, 'only the high limit fills');
  assert.ok(s.positions.MKT.cost <= Math.round(px * 1.5));
  while (s.phase === 'market') advanceTick(s);
  assert.equal(s.orders.length, 0, 'day orders expire at the close');
});

test('transfers arrive the next day', () => {
  const s = newGame(8);
  const bank0 = s.bank, cash0 = s.cash;
  assert.ok(applyCommand(s, { type: 'transfer', amt: 30000, to: 'broker' }).ok);
  assert.equal(s.bank, bank0 - 30000);
  assert.equal(s.cash, cash0);
  playDays(s, 1);
  assert.equal(s.cash, cash0 + 30000);
});

test('save round-trips and a schema 0 save migrates', () => {
  const s = newGame(11);
  playDays(s, 3);
  const back = deserialize(serialize(s));
  assert.equal(serialize(back), serialize(s));
  const old = JSON.parse(serialize(s));
  delete old.marginOn; delete old.callTicks; old.schema = 0;
  const up = migrate(old);
  assert.equal(up.schema, SCHEMA);
  assert.equal(up.marginOn, false);
  assert.throws(() => migrate({ ...old, schema: SCHEMA + 1 }));
});

test('two missed rents in a row: evicted', () => {
  const s = newGame(2);
  s.life.job = null;
  s.bank = 0;
  s.cash = 0;
  s.life.quit = true;
  playDays(s, 70);
  assert.equal(s.phase, 'over');
  assert.equal(s.over?.reason, 'evicted');
});

test('stress 100 at bedtime: burnout and hospital', () => {
  const s = newGame(4);
  playDays(s, 0);
  applyCommand(s, { type: 'openMarket' });
  while (s.phase === 'market') advanceTick(s);
  s.pendingEvent = null;
  s.life.stress = 100;
  assert.ok(applyCommand(s, { type: 'sleep' }).ok);
  assert.equal(s.life.hospital, T.HOSPITAL_DAYS);
  assert.equal(s.life.burnouts.length, 1);
  assert.ok(s.life.stress <= T.BURNOUT_RESET, 'stress resets, then sleep lowers it a bit');
});

test('net worth adds bank, broker and pending transfers, minus debt', () => {
  const s = newGame(6);
  s.debt = 5000;
  applyCommand(s, { type: 'transfer', amt: 10000, to: 'broker' });
  assert.equal(netWorth(s), s.bank + equity(s) + 10000 - 5000);
});

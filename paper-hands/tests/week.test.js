// @ts-check
/** M6: week budget, weekend screen, CPI prices, rehire, gear, luxury, vacations, donations. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newGame } from '../src/sim/state.js';
import { applyCommand } from '../src/sim/commands.js';
import { advanceTick } from '../src/sim/day.js';
import { dateOf } from '../src/sim/clock.js';
import { rentOf } from '../src/sim/life.js';
import { dayPay } from '../src/sim/career.js';
import { netWorth } from '../src/sim/portfolio.js';
import { T } from '../src/sim/tuning.js';

/** @typedef {import('../src/sim/state.js').State} State */

/** Run to the next evening. @param {State} s */
function toEvening(s) {
  let guard = 0;
  while (s.phase !== 'evening' && guard++ < 5000) {
    if (s.phase === 'morning') applyCommand(s, { type: 'openMarket' });
    else if (s.phase === 'market') advanceTick(s);
    else if (s.phase === 'summary') applyCommand(s, { type: 'nextDay' });
  }
  s.pendingEvent = null;
}

/** Sleep and start the next day. @param {State} s */
function next(s) {
  applyCommand(s, { type: 'sleep' });
  applyCommand(s, { type: 'nextDay' });
}

test('week budget: 1 slot a weeknight, saved slots grow the weekend, Sunday is folded in', () => {
  const s = newGame(61);
  s.bank = 1000000;
  toEvening(s);
  assert.equal(dateOf(s.day).weekday, 0);
  assert.equal(s.slots, 1, 'Monday night: 1 slot');
  assert.ok(applyCommand(s, { type: 'action', id: 'save' }).ok);
  assert.equal(s.life.saved, 1);
  for (let i = 0; i < 2; i++) {
    next(s); toEvening(s);
    const r = applyCommand(s, { type: 'action', id: 'save' });
    assert.ok(r.ok, r.error);
  }
  next(s); toEvening(s);
  assert.equal(dateOf(s.day).weekday, 3);
  assert.equal(applyCommand(s, { type: 'action', id: 'save' }).ok, false, 'saving caps at 3');
  assert.equal(s.life.saved, 3);
  next(s); toEvening(s);
  assert.equal(dateOf(s.day).weekday, 4, 'Friday');
  assert.equal(applyCommand(s, { type: 'action', id: 'save' }).ok, false, 'no saving on Friday');
  assert.equal(applyCommand(s, { type: 'action', id: 'worklate' }).ok, false, 'no working late on Friday');
  next(s);
  assert.equal(dateOf(s.day).weekday, 5, 'Saturday');
  assert.equal(s.phase, 'evening');
  assert.equal(s.slots, T.WEEKEND_BASE + 3, 'weekend: 4 + 3 saved');
  assert.equal(s.life.saved, 0, 'saved slots are spent');
  next(s);
  assert.equal(dateOf(s.day).weekday, 0, 'Sunday resolves with Saturday: next stop is Monday');
  assert.equal(s.phase, 'morning');
});

test('weekend without a job: +4 slots', () => {
  const s = newGame(62);
  applyCommand(s, { type: 'quit' });
  while (dateOf(s.day).weekday !== 5 || s.phase !== 'evening') { toEvening(s); if (dateOf(s.day).weekday !== 5) next(s); }
  assert.equal(s.slots, T.WEEKEND_BASE + T.WEEKEND_NO_JOB);
});

test('prices and pay follow CPI', () => {
  const s = newGame(63);
  const rent = rentOf(s);
  const pay = dayPay(s);
  s.world.cpi = 2;
  assert.equal(rentOf(s), rent * 2);
  assert.ok(Math.abs(dayPay(s) - pay * 2) <= 1);
  s.bank = 100000000;
  const b0 = s.bank;
  assert.ok(applyCommand(s, { type: 'car', act: 'buy', id: 'beater', loan: false }).ok);
  assert.equal(b0 - s.bank, 700000, 'beater at 2× CPI');
  s.nodes.CH8 = true;
  applyCommand(s, { type: 'car', act: 'sell' });
  const b1 = s.bank;
  assert.ok(applyCommand(s, { type: 'car', act: 'buy', id: 'beater', loan: false }).ok);
  assert.equal(b1 - s.bank, Math.round(700000 * 0.92), 'Haggler −8%');
});

test('going back: rehired at your old level within a year', () => {
  const s = newGame(64);
  s.life.job = { ...s.life.job, career: 'office', level: 2 };
  applyCommand(s, { type: 'quit' });
  assert.deepEqual(s.life.past, { career: 'office', level: 2, day: s.day });
  let hired = false;
  for (let i = 0; i < 20 && !hired; i++) {
    toEvening(s);
    applyCommand(s, { type: 'apply', career: 'office' });
    hired = s.life.job?.career === 'office';
    next(s);
  }
  assert.ok(hired);
  assert.equal(s.life.job?.level, 2);
});

test('vacation: stress gone, Monday is a sick day', () => {
  const s = newGame(65);
  s.bank = 10000000;
  while (!(dateOf(s.day).weekday === 5 && s.phase === 'evening')) { toEvening(s); if (dateOf(s.day).weekday !== 5) next(s); }
  s.life.stress = 70;
  assert.ok(applyCommand(s, { type: 'vacation', id: 'beach' }).ok);
  assert.equal(s.life.stress, 0);
  assert.equal(s.slots, 0);
  next(s);
  assert.equal(s.phase, 'morning');
  assert.equal(s.schedule, 'sick');
  assert.equal(s.life.vacation, false);
});

test('gear: rigs, weekly feed bill, feed stops when broke', () => {
  const s = newGame(66);
  s.bank = 5000000;
  assert.ok(applyCommand(s, { type: 'gear', kind: 'rig', lv: 2 }).ok);
  assert.equal(s.gear.monitors, 2);
  assert.equal(applyCommand(s, { type: 'gear', kind: 'rig', lv: 1 }).ok, false);
  assert.ok(applyCommand(s, { type: 'gear', kind: 'feed', lv: 2 }).ok);
  assert.equal(s.gear.feed, 2);
  s.bank = 0;
  for (let i = 0; i < 8; i++) { toEvening(s); next(s); }
  assert.equal(s.gear.feed, 0, 'no money on Monday: feed stops');
});

test('luxury: buy, resell 60–120%, art drifts; counts in net worth', () => {
  const s = newGame(67);
  s.bank = 40000000;
  const n0 = netWorth(s);
  assert.ok(applyCommand(s, { type: 'lux', act: 'buy', id: 'art' }).ok);
  assert.ok(Math.abs(netWorth(s) - n0) < 1000, 'art counts at its value');
  assert.ok(applyCommand(s, { type: 'lux', act: 'buy', id: 'watch' }).ok);
  const b = s.bank;
  assert.ok(applyCommand(s, { type: 'lux', act: 'sell', id: 'watch' }).ok);
  const got = s.bank - b;
  assert.ok(got >= 300000 && got <= 600000, `watch resold for ${got}`);
  const v0 = s.life.lux[0].value;
  for (let i = 0; i < 70; i++) { toEvening(s); next(s); }
  assert.notEqual(s.life.lux[0].value, v0, 'art value moved');
});

test('donations need Philanthropist; reputation capped at +5 a quarter', () => {
  const s = newGame(68);
  s.bank = 1000000000;
  while (!(dateOf(s.day).weekday === 5 && s.phase === 'evening')) { toEvening(s); if (dateOf(s.day).weekday !== 5) next(s); }
  assert.equal(applyCommand(s, { type: 'donate', amt: 10000000 }).ok, false);
  s.nodes.CH24 = true;
  const r0 = s.prog.repBase;
  assert.ok(applyCommand(s, { type: 'donate', amt: 10000000 }).ok);
  assert.ok(Math.abs(s.prog.repBase - r0 - 2) < 0.01, '$100k → +2');
  assert.ok(applyCommand(s, { type: 'donate', amt: 500000000 }).ok);
  assert.ok(s.prog.repBase - r0 <= 5.01, 'capped at +5 a quarter');
});

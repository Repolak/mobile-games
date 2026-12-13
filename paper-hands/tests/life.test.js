// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newGame, serialize, deserialize, migrate, SCHEMA } from '../src/sim/state.js';
import { applyCommand } from '../src/sim/commands.js';
import { advanceTick } from '../src/sim/day.js';
import { netWorth } from '../src/sim/portfolio.js';
import { access, rentOf } from '../src/sim/life.js';
import { handTotal } from '../src/sim/gamble.js';
import { payment, loanTotal } from '../src/sim/finance.js';
import { T } from '../src/sim/tuning.js';
import { playDays } from './helpers.js';

/** @typedef {import('../src/sim/state.js').State} State */

/** Go to the next evening. @param {State} s */
function toEvening(s) {
  let guard = 0;
  while (s.phase !== 'evening' && guard++ < 5000) {
    if (s.phase === 'morning') applyCommand(s, { type: 'openMarket' });
    else if (s.phase === 'market') advanceTick(s);
    else if (s.phase === 'summary') applyCommand(s, { type: 'nextDay' });
  }
  s.pendingEvent = null;
}

/** Every money field, including the new ones, is an int. @param {State} s */
function allInt(s) {
  const f = s.fin;
  const vals = [s.bank, s.cash, s.debt, f.savings, ...f.loans.flatMap((l) => [l.bal, l.pay]), ...(f.car ? [f.car.value] : []),
    ...f.homes.map((h) => h.value), ...f.biz.map((b) => b.invested), s.gamble.net, ...(s.life.job ? [s.life.job.accrued] : [])];
  return vals.every(Number.isInteger);
}

test('jobs: apply once a day; night shift frees market hours', () => {
  const s = newGame(21);
  s.bank = 1000000;
  let hired = false;
  for (let i = 0; i < 40 && !hired; i++) {
    toEvening(s);
    const r = applyCommand(s, { type: 'apply', career: 'health' });
    assert.ok(r.ok);
    assert.equal(applyCommand(s, { type: 'apply', career: 'health' }).ok, false, 'second application the same day');
    hired = s.life.job?.career === 'health';
    applyCommand(s, { type: 'sleep' });
    applyCommand(s, { type: 'nextDay' });
  }
  assert.ok(hired, 'hired within 40 tries');
  while (s.phase !== 'morning') { if (s.phase === 'evening') applyCommand(s, { type: 'sleep' }); applyCommand(s, { type: 'nextDay' }); }
  applyCommand(s, { type: 'openMarket' });
  advanceTick(s);
  assert.equal(access(s).mode, 'yes', 'night-shift worker trades freely in the day');
  while (s.phase === 'market') advanceTick(s);
  assert.equal(s.slots, 1, 'night shift leaves one evening slot');
});

test('school: enroll on a student loan, finish classes, get the cert', () => {
  const s = newGame(22);
  toEvening(s);
  assert.ok(applyCommand(s, { type: 'enroll', course: 'license', loan: true }).ok);
  assert.equal(s.fin.loans.length, 1);
  assert.equal(s.fin.loans[0].bal, 150000);
  s.edu.done = 19;
  assert.ok(applyCommand(s, { type: 'action', id: 'class' }).ok);
  assert.equal(s.certs.license, true);
  assert.equal(s.edu.course, null);
});

test('promotion needs performance, time and certificates', () => {
  const s = newGame(23);
  const j = /** @type {NonNullable<State['life']['job']>} */ (s.life.job);
  j.level = 1; j.perf = 140; j.days = T.PROMO_DAYS + 1;
  playDays(s, 3);
  assert.equal(j.level, 1, 'office manager needs a degree');
  s.certs.degree = true;
  j.perf = 140;
  playDays(s, 3);
  assert.equal(j.level, 2);
});

test('savings earn interest on the 1st; net worth counts them', () => {
  const s = newGame(24);
  s.bank = 1000000;
  const n0 = netWorth(s);
  assert.ok(applyCommand(s, { type: 'savings', amt: 600000 }).ok);
  assert.equal(netWorth(s), n0);
  assert.equal(applyCommand(s, { type: 'savings', amt: -700000 }).ok, false);
  playDays(s, 30);
  assert.ok(s.fin.savings > 600000, 'interest added');
  assert.ok(allInt(s));
});

test('mortgage: buy, move in, no more rent; sell pays the loan off', () => {
  const s = newGame(25);
  s.fin.credit = 760;
  s.bank = 5000000;
  assert.ok(applyCommand(s, { type: 'home', act: 'buy', id: 'condo', loan: true }).ok);
  assert.equal(s.fin.loans.length, 1);
  const owed = loanTotal(s);
  assert.equal(owed, 16000000 - 3200000);
  assert.ok(applyCommand(s, { type: 'home', act: 'live', id: 'condo' }).ok);
  assert.equal(rentOf(s), 0);
  assert.equal(applyCommand(s, { type: 'home', act: 'sell', id: 'condo' }).ok, false, 'move out first');
  assert.ok(applyCommand(s, { type: 'move', id: 'studio' }).ok);
  assert.ok(applyCommand(s, { type: 'home', act: 'sell', id: 'condo' }).ok);
  assert.equal(s.fin.loans.length, 0);
  assert.ok(allInt(s));
});

test('loans: low credit is denied; payment math', () => {
  const s = newGame(26);
  s.fin.credit = 500;
  assert.equal(applyCommand(s, { type: 'loan', amt: 100000 }).ok, false);
  s.fin.credit = 720;
  assert.ok(applyCommand(s, { type: 'loan', amt: 100000 }).ok);
  assert.equal(payment(1200000, 0, 12), 100000);
  assert.ok(Math.abs(payment(10000000, 0.06, 360) - 59955) < 2);
});

test('business pays monthly; car loan and sale', () => {
  const s = newGame(27);
  s.bank = 4000000;
  assert.ok(applyCommand(s, { type: 'biz', act: 'buy', id: 'foodtruck' }).ok);
  assert.ok(applyCommand(s, { type: 'car', act: 'buy', id: 'sedan', loan: true }).ok);
  playDays(s, 31);
  assert.ok(s.fin.biz[0].last !== 0, 'business reported a month');
  assert.ok(applyCommand(s, { type: 'car', act: 'sell' }).ok);
  assert.equal(s.fin.loans.length, 0);
  assert.ok(allInt(s));
});

test('casino: evening only, uses one slot per night, pays back less than it takes', () => {
  const s = newGame(28);
  assert.equal(applyCommand(s, { type: 'casino', game: 'slots', bet: 1000 }).ok, false, 'closed in the morning');
  toEvening(s);
  s.bank = 100000000;
  const slots = s.slots;
  const b0 = s.bank;
  for (let i = 0; i < 4000; i++) assert.ok(applyCommand(s, { type: 'casino', game: 'roulette', bet: 1000, pick: i % 2 ? 'red' : 'black' }).ok);
  assert.equal(s.slots, slots - 1);
  const ret = (s.bank - b0 + 4000 * 1000) / (4000 * 1000);
  assert.ok(ret > 0.85 && ret < 1.03, `roulette return ${ret}`);
  assert.ok(s.gamble.habit > 0);
  assert.ok(allInt(s));
});

test('blackjack: totals, a full hand settles', () => {
  assert.equal(handTotal([1, 13]), 21);
  assert.equal(handTotal([1, 1, 9]), 21);
  assert.equal(handTotal([10, 9, 5]), 24);
  const s = newGame(29);
  toEvening(s);
  const b0 = s.bank;
  assert.ok(applyCommand(s, { type: 'bj', act: 'deal', bet: 1000 }).ok);
  if (s.gamble.bj && !s.gamble.bj.done) applyCommand(s, { type: 'bj', act: 'stand' });
  assert.equal(s.gamble.bj?.done, true);
  assert.ok([b0 - 1000, b0, b0 + 1000, b0 + 1500].includes(s.bank));
});

test('sports bets settle on Saturday', () => {
  const s = newGame(30);
  s.bank = 1000000;
  assert.ok(applyCommand(s, { type: 'bet', game: 0, side: 0, amt: 10000 }).ok);
  assert.equal(s.bank, 990000);
  playDays(s, 6);
  assert.equal(s.gamble.bets.length, 0);
  assert.equal(s.gamble.results.length, 5);
});

test('people: partner moves in and pays half the rent; breakup when love runs out', () => {
  const s = newGame(31);
  s.social.partner = { name: 'Sam', trait: 'chill', love: 65, stage: 'dating', since: 0, lastDate: 0 };
  const full = rentOf(s);
  assert.ok(applyCommand(s, { type: 'partner', act: 'movein' }).ok);
  assert.equal(rentOf(s), Math.round(full / 2));
  s.social.partner.love = 5;
  playDays(s, 2);
  assert.equal(s.social.partner, null);
});

test('a schema 1 save migrates to the new systems', () => {
  const s = newGame(32);
  playDays(s, 2);
  const old = JSON.parse(serialize(s));
  for (const k of ['certs', 'edu', 'appliedDay', 'fin', 'gamble', 'social']) delete old[k];
  old.life.job = { level: 2, warnings: 1, sickUsed: 0, sickYear: 1, worked: 50, accrued: 1234 };
  old.schema = 1;
  const up = migrate(old);
  assert.equal(up.schema, SCHEMA);
  assert.equal(up.life.job?.career, 'office');
  assert.equal(up.life.job?.accrued, 1234);
  assert.equal(up.gamble.games.length, 5);
  playDays(up, 5);
  assert.equal(serialize(deserialize(serialize(up))), serialize(up));
});

test('long run: a year of play keeps money as ints and stays deterministic', () => {
  const a = newGame(33), b = newGame(33);
  playDays(a, 365);
  playDays(b, 365);
  assert.equal(serialize(a), serialize(b));
  assert.ok(allInt(a));
});

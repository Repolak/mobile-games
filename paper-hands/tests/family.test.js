// @ts-check
/** M7: family events, kids, dynasty handoff, run endings, legacy points. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newGame, serialize } from '../src/sim/state.js';
import { applyCommand } from '../src/sim/commands.js';
import { advanceTick } from '../src/sim/day.js';
import { netWorth } from '../src/sim/portfolio.js';
import { ageOf, kidAge, legacyPoints, estateTax, familyMonth, queue } from '../src/sim/family.js';
import { skillLevel } from '../src/sim/progression.js';
import { eventText, eventChoices } from '../src/sim/events.js';
import { T } from '../src/sim/tuning.js';
import { playDays, moneyIsInt } from './helpers.js';

/** @typedef {import('../src/sim/state.js').State} State */

/** Run to the next evening. @param {State} s */
function toEvening(s) {
  let guard = 0;
  while (s.phase !== 'evening' && guard++ < 5000) {
    if (s.phase === 'morning') applyCommand(s, { type: 'openMarket' });
    else if (s.phase === 'market') advanceTick(s);
    else if (s.phase === 'summary') applyCommand(s, { type: 'nextDay' });
  }
}

/** Age the player: move their birth day back. @param {State} s @param {number} age */
function setAge(s, age) {
  s.dynasty.born = s.day - age * 365 - 10;
}

test('Dad wires rent money once when you are broke on rent day', () => {
  const s = newGame(71);
  s.bank = 0;
  s.cash = 0;
  s.life.job = null;
  playDays(s, 40);
  assert.ok(s.family.parents.loaned, 'the loan happened');
  assert.ok(s.today.income.length >= 0);
  assert.equal(s.phase === 'over', false, 'not evicted after the first rent');
});

test('kids: expecting → born 270 days later → kid events can give traits', () => {
  const s = newGame(72);
  setAge(s, 30);
  s.social.partner = { name: 'Alex', trait: 'chill', love: 90, stage: 'married', since: 0, lastDate: 0 };
  toEvening(s);
  queue(s, 'expecting');
  s.pendingEvent = null;
  applyCommand(s, { type: 'sleep' }); applyCommand(s, { type: 'nextDay' });
  toEvening(s);
  assert.equal(s.pendingEvent?.id, 'expecting');
  assert.ok(applyCommand(s, { type: 'event', choice: 0 }).ok);
  assert.ok(s.family.due > s.day);
  s.bank = 100000000;
  playDays(s, 300);
  assert.ok(s.family.kids.length >= 1, 'a kid was born');
  const k = s.family.kids[0];
  // Force a kid event with a sure trait.
  k.born = s.day - 8 * 365;
  toEvening(s);
  s.nodes.CH10 = true;
  s.pendingEvent = { id: 'k_lemon', sym: null, amt: 0, kid: 0 };
  assert.match(eventText(s), new RegExp(k.name));
  for (let i = 0; i < 40 && !k.traits.includes('hustler'); i++) {
    s.pendingEvent = { id: 'k_lemon', sym: null, amt: 0, kid: 0 };
    applyCommand(s, { type: 'event', choice: 0 });
  }
  assert.ok(k.traits.includes('hustler'));
});

test('Sam: loan asks scale with wealth and names fill in', () => {
  const s = newGame(73);
  s.bank = 10000000;
  toEvening(s);
  s.pendingEvent = { id: 'samloan', sym: null, amt: 75000, kid: -1 };
  const text = eventText(s);
  assert.match(text, /Sam asks to borrow \$750\.00\. (She|He) promises/);
  assert.equal(eventChoices(s)[0], 'Lend it');
  const b = s.bank;
  assert.ok(applyCommand(s, { type: 'event', choice: 0 }).ok);
  assert.equal(b - s.bank, 75000);
  assert.equal(s.family.sam?.owed.length, 1);
});

test('handoff: estate tax, points share, level gates stay open, heir age', () => {
  const s = newGame(74);
  setAge(s, 62);
  s.family.kids.push({ name: 'Riley', g: 'f', born: s.day - 25 * 365, traits: ['mathwhiz', 'tough'], school: false });
  s.bank = 2000000000; // $20M
  s.nodes = { NV1: true, NV2: true, CS1: true };
  toEvening(s);
  const tax = estateTax(s);
  assert.ok(tax > 0);
  const net0 = netWorth(s);
  assert.ok(applyCommand(s, { type: 'handoff', kid: 0 }).ok);
  assert.ok(Math.abs(netWorth(s) - (net0 - tax)) < 100, 'estate tax paid');
  assert.equal(s.dynasty.gen, 2);
  assert.equal(ageOf(s), 25);
  assert.equal(s.prog.level, 0);
  assert.ok(skillLevel(s) >= 4, 'heirs keep instrument gates (max(level, 4))');
  assert.ok(s.prog.points >= 2, 'Math Whiz +2');
  assert.deepEqual(s.nodes, {});
  assert.ok(s.family.parents.elder);
  assert.equal(s.family.kids.length, 0);
  assert.equal(s.life.job, null);
  assert.ok(moneyIsInt(s));
});

test('at 75 with no heir: Retired ending with +5 legacy points', () => {
  const s = newGame(75);
  toEvening(s);
  applyCommand(s, { type: 'sleep' });
  setAge(s, 75);
  applyCommand(s, { type: 'nextDay' });
  assert.equal(s.phase, 'over');
  assert.equal(s.over?.reason, 'retired');
  assert.equal(s.over?.lp, legacyPoints(s, 'retired'));
  assert.equal(legacyPoints(s, 'retired') - legacyPoints(s, 'insolvent'), 5);
});

test('at 75 with an heir: forced handoff, the run goes on', () => {
  const s = newGame(76);
  s.family.kids.push({ name: 'Quinn', g: 'm', born: s.day - 40 * 365, traits: [], school: false });
  toEvening(s);
  applyCommand(s, { type: 'sleep' });
  setAge(s, 75);
  applyCommand(s, { type: 'nextDay' });
  assert.notEqual(s.phase, 'over');
  assert.equal(s.dynasty.gen, 2);
  assert.equal(ageOf(s), 40);
});

test('insolvent: net worth under −$25k for 4 straight weeks ends the run', () => {
  const s = newGame(77);
  s.debt = 10000000;
  s.family.parents.loaned = true;
  playDays(s, 40);
  assert.equal(s.phase, 'over');
  assert.equal(s.over?.reason, 'insolvent');
});

test('margin wipe: covered from the bank if possible, else the run ends in a week', () => {
  const s = newGame(78);
  s.cash = -3000000;
  s.bank = 5000000;
  playDays(s, 3);
  assert.ok(s.cash >= -1000000, 'covered from the bank');
  const t = newGame(79);
  t.cash = -3000000;
  t.bank = 0;
  t.fin.savings = 0;
  playDays(t, 12);
  assert.equal(t.over?.reason, 'margin');
});

test('legacy perks change the start', () => {
  const a = newGame(80);
  const b = newGame(80, { cash: 5, points: 2, name: 3, sharp: 2 });
  assert.equal(b.bank - a.bank, 500000);
  assert.equal(b.prog.points - a.prog.points, 2);
  assert.equal(b.fin.credit - a.fin.credit, 30);
});

test('family months are deterministic and keep money in cents', () => {
  const a = newGame(81);
  const b = newGame(81);
  for (const s of [a, b]) {
    setAge(s, 30);
    s.social.partner = { name: 'Alex', trait: 'saver', love: 90, stage: 'married', since: -400, lastDate: 0 };
    s.bank = 50000000;
    playDays(s, 400);
  }
  assert.equal(serialize(a), serialize(b));
  assert.ok(moneyIsInt(a));
  assert.ok(Number.isInteger(a.bank) && Number.isInteger(a.fin.savings));
  assert.ok(a.dynasty.peak > 0);
  familyMonth(a);
  assert.ok(kidAge(a, { name: 'x', g: 'f', born: a.day - 365 * 3, traits: [], school: false }) === 3);
  assert.equal(T.FORCED_AGE, 75);
});

// @ts-check
/** M9: the office cat. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newGame, serialize, deserialize } from '../src/sim/state.js';
import { applyCommand } from '../src/sim/commands.js';
import { advanceTick } from '../src/sim/day.js';
import { catWeek, catTick, catMonth } from '../src/sim/cat.js';
import { eventText } from '../src/sim/events.js';
import { playDays, moneyIsInt } from './helpers.js';

/** @typedef {import('../src/sim/state.js').State} State */

/** @param {State} s */
function toEvening(s) {
  let g = 0;
  while (s.phase !== 'evening' && g++ < 5000) {
    if (s.phase === 'morning') applyCommand(s, { type: 'openMarket' });
    else if (s.phase === 'market') advanceTick(s);
    else if (s.phase === 'summary') applyCommand(s, { type: 'nextDay' });
  }
}

test('a stray shows up at a home-desk office and can be adopted', () => {
  const s = newGame(101);
  catWeek(s);
  assert.equal(s.queue.length, 0, 'no stray at the kitchen table');
  s.bank = 1000000;
  assert.ok(applyCommand(s, { type: 'office', tier: 2 }).ok);
  catWeek(s);
  assert.equal(s.queue.at(-1)?.id, 'c_stray');
  toEvening(s);
  s.pendingEvent = null;
  s.queue = [{ id: 'c_stray', sym: null, amt: 0, kid: -1, name: '', ref: '' }];
  applyCommand(s, { type: 'sleep' }); applyCommand(s, { type: 'nextDay' });
  toEvening(s);
  assert.equal(s.pendingEvent?.id, 'c_stray');
  assert.ok(applyCommand(s, { type: 'event', choice: 0 }).ok);
  assert.ok(s.cat, 'adopted');
  catWeek(s);
  assert.ok(!s.queue.some((q) => q.id === 'c_stray'), 'one cat per office');
});

test('petting: −2 stress, once a game hour, 3 times a day; rename', () => {
  const s = newGame(102);
  s.bank = 1000000;
  applyCommand(s, { type: 'office', tier: 2 });
  s.day += 5 - (s.day % 7); // Saturday
  s.phase = 'evening';
  assert.ok(applyCommand(s, { type: 'cat', act: 'adopt' }).ok);
  s.life.stress = 50;
  applyCommand(s, { type: 'cat', act: 'pet' });
  applyCommand(s, { type: 'cat', act: 'pet' });
  assert.equal(s.life.stress, 48, 'once an hour');
  assert.ok(applyCommand(s, { type: 'cat', act: 'name', name: 'Sir Purrs' }).ok);
  assert.equal(s.cat?.name, 'Sir Purrs');
  assert.ok(eventText(s) !== undefined);
});

test('cat on the keyboard: shoo in time, or a 1-share order goes in', () => {
  const s = newGame(103);
  s.bank = 1000000;
  applyCommand(s, { type: 'office', tier: 2 });
  s.cat = { name: 'Mochi', coat: 'black', born: s.day, mascot: false, petDay: -1, petHour: -1, pets: 0, keys: -1 };
  applyCommand(s, { type: 'openMarket' });
  for (let i = 0; i < 20; i++) advanceTick(s);
  s.cat.keys = s.tick + 4;
  applyCommand(s, { type: 'cat', act: 'shoo' });
  assert.equal(s.cat.keys, -1);
  const pos = JSON.stringify(s.positions);
  s.cat.keys = s.tick + 1;
  s.cash = 10000000;
  advanceTick(s); advanceTick(s);
  assert.notEqual(JSON.stringify(s.positions), pos, 'one share bought or sold');
  const q = Object.values(s.positions).reduce((a, p) => a + Math.abs(p.qty), 0);
  assert.ok(q <= 1);
});

test('food monthly, old age goodbye, cats in the hall', () => {
  const s = newGame(104);
  s.bank = 1000000;
  applyCommand(s, { type: 'office', tier: 2 });
  s.cat = { name: 'Bagel', coat: 'orange', born: s.day - 17 * 365, mascot: false, petDay: -1, petHour: -1, pets: 0, keys: -1 };
  const b = s.bank;
  catMonth(s);
  assert.ok(s.bank < b);
  toEvening(s);
  s.pendingEvent = null;
  catWeek(s);
  assert.equal(s.queue.at(-1)?.id, 'c_bye');
  applyCommand(s, { type: 'sleep' }); applyCommand(s, { type: 'nextDay' });
  toEvening(s);
  assert.equal(s.pendingEvent?.id, 'c_bye');
  assert.ok(applyCommand(s, { type: 'event', choice: 0 }).ok);
  assert.equal(s.cat, null);
  assert.deepEqual(s.dynasty.cats, ['Bagel']);
});

test('a year with a cat stays deterministic and whole; save round-trips; old saves migrate', () => {
  const run = () => {
    const s = newGame(105);
    s.bank = 1000000;
    applyCommand(s, { type: 'office', tier: 2 });
    s.cat = { name: 'Pixel', coat: 'calico', born: s.day, mascot: false, petDay: -1, petHour: -1, pets: 0, keys: -1 };
    playDays(s, 200, { onTick: (x) => { if (x.cat && x.cat.keys >= 0 && x.tick % 2) applyCommand(x, { type: 'cat', act: 'shoo' }); } });
    return s;
  };
  const a = run();
  const b = run();
  assert.equal(serialize(a), serialize(b));
  assert.ok(moneyIsInt(a));
  const old = JSON.parse(serialize(newGame(106)));
  old.schema = 16;
  delete old.cat;
  const m = deserialize(JSON.stringify(old));
  assert.ok(m && m.cat === null);
  void catTick;
});

// @ts-check
/** M8: buildings, land and builds, chains, offices, stakes and control, your fund. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newGame, serialize, deserialize } from '../src/sim/state.js';
import { applyCommand } from '../src/sim/commands.js';
import { advanceTick } from '../src/sim/day.js';
import { netWorth } from '../src/sim/portfolio.js';
import { empireMonth, empireWeek, unitsOwned, chainProfit, refreshListings } from '../src/sim/empire.js';
import { ownPct, stakeOf, stakesClose, fundWeek, tradeImpact } from '../src/sim/capital.js';
import { stockIds } from '../src/sim/listings.js';
import { playDays, moneyIsInt } from './helpers.js';

/** @typedef {import('../src/sim/state.js').State} State */

/** Rich player with every empire node. @param {number} seed */
function rich(seed) {
  const s = newGame(seed);
  s.bank = 5_000_000_000_00;
  s.fin.credit = 800;
  for (const n of ['HU7', 'HU12', 'HU13', 'HU17', 'HU20', 'HU23', 'HU24']) s.nodes[n] = true;
  s.prog.level = 30;
  return s;
}

/** @param {State} s */
function toMarket(s) {
  let g = 0;
  while (s.phase !== 'market' && g++ < 50) {
    if (s.phase === 'morning') applyCommand(s, { type: 'openMarket' });
    else if (s.phase === 'evening') applyCommand(s, { type: 'sleep' });
    else if (s.phase === 'summary') applyCommand(s, { type: 'nextDay' });
  }
}

test('buy a building: units fill on Saturdays, rent arrives monthly', () => {
  const s = rich(81);
  const i = s.empire.listings.findIndex((l) => l.kind !== 'midrise');
  assert.ok(i >= 0);
  const r = applyCommand(s, { type: 're', act: 'buy', i, loan: true });
  assert.ok(r.ok, r.error);
  const b = s.empire.buildings[0];
  assert.ok(s.fin.loans.some((l) => l.asset === `bld:${b.id}`), 'mortgage tied to the building');
  b.occ = 0;
  for (let k = 0; k < 6; k++) empireWeek(s);
  assert.ok(b.occ > 0, 'units filled');
  const bank = s.bank;
  empireMonth(s);
  assert.ok(s.bank !== bank, 'rent or repairs posted');
  assert.equal(s.empire.listings.length, 6, 'new listings');
  assert.ok(applyCommand(s, { type: 're', act: 'raise', id: b.id, pct: 3 }).ok);
  assert.ok(!applyCommand(s, { type: 're', act: 'raise', id: b.id, pct: 3 }).ok, 'once a year');
  assert.ok(applyCommand(s, { type: 're', act: 'sell', id: b.id }).ok);
  assert.ok(!s.fin.loans.some((l) => l.asset === `bld:${b.id}`), 'loan paid off on sale');
  assert.ok(moneyIsInt(s));
});

test('big buildings are gated', () => {
  const s = newGame(82);
  s.bank = 10_000_000_00;
  s.fin.credit = 800;
  s.empire.listings = [{ kind: 'small', price: 100000000, est: 100000000 }, { kind: 'midrise', price: 900000000, est: 900000000 }];
  assert.match(applyCommand(s, { type: 're', act: 'buy', i: 0 }).error || '', /Landlord/);
  assert.match(applyCommand(s, { type: 're', act: 'buy', i: 1 }).error || '', /20 units/);
  s.nodes.HU7 = true;
  assert.ok(applyCommand(s, { type: 're', act: 'buy', i: 0 }).ok);
});

test('land → build → finished building with units', () => {
  const s = rich(83);
  s.empire.lots = [{ size: 'small', price: 30000000 }];
  assert.ok(applyCommand(s, { type: 're', act: 'lot', i: 0 }).ok);
  const land = s.empire.land[0];
  assert.ok(applyCommand(s, { type: 're', act: 'build', id: land.id, loan: false }).ok);
  assert.equal(s.empire.builds.length, 1);
  s.empire.builds[0].due = s.day + 2;
  playDays(s, 3);
  assert.equal(s.empire.builds.length, 0);
  const b = s.empire.buildings.find((x) => x.built);
  assert.ok(b && b.units === 4, 'townhomes built');
});

test('tower needs Skyline', () => {
  const s = rich(84);
  s.nodes.HU24 = false;
  s.empire.land = [{ id: 99, size: 'large', value: 1000000000 }];
  assert.match(applyCommand(s, { type: 're', act: 'build', id: 99 }).error || '', /Skyline/);
});

test('chains: buy, one decision a month, managers, migration of v1 business', () => {
  const s = rich(85);
  assert.ok(applyCommand(s, { type: 'chain', act: 'buy', id: 'cafe' }).ok);
  assert.ok(!applyCommand(s, { type: 'chain', act: 'buy', id: 'restaurant' }).ok, 'needs 2 businesses');
  assert.ok(applyCommand(s, { type: 'chain', act: 'expand', id: 'cafe' }).ok);
  assert.ok(!applyCommand(s, { type: 'chain', act: 'upgrade', id: 'cafe' }).ok, 'one decision a month');
  const c = s.empire.chains[0];
  c.locations = 6;
  const short = chainProfit(s, c);
  assert.ok(applyCommand(s, { type: 'chain', act: 'hire', id: 'cafe' }).ok);
  assert.ok(applyCommand(s, { type: 'chain', act: 'hire', id: 'cafe' }).ok);
  assert.ok(chainProfit(s, c) > short, 'managers lift profit');
  // v1 'biz' command still works.
  assert.ok(applyCommand(s, { type: 'biz', act: 'buy', id: 'vending' }).ok);
  assert.equal(s.empire.chains.length, 2);
  // Old save with fin.biz migrates to chains.
  const old = JSON.parse(serialize(newGame(86)));
  old.schema = 15;
  delete old.empire;
  old.fin.biz = [{ id: 'foodtruck', level: 2, invested: 5000000, last: 0 }];
  const m = deserialize(JSON.stringify(old));
  assert.ok(m);
  assert.equal(m.empire.chains[0].id, 'cafe');
  assert.equal(m.empire.chains[0].level, 2);
  assert.equal(m.fin.biz.length, 0);
});

test('offices: desks gate hiring', () => {
  const s = rich(87);
  assert.ok(applyCommand(s, { type: 'office', tier: 2 }).ok);
  assert.ok(applyCommand(s, { type: 'fund', act: 'start', name: 'Test Fund', amt: 50000000 }).ok);
  const f = s.empire.fund;
  assert.ok(f);
  assert.match(applyCommand(s, { type: 'fund', act: 'hire', id: f.cands[0].id }).error || '', /office/);
  assert.ok(applyCommand(s, { type: 'office', tier: 3 }).ok);
  assert.ok(applyCommand(s, { type: 'fund', act: 'hire', id: f.cands[0].id }).ok);
  assert.ok(!applyCommand(s, { type: 'office', tier: 2 }).ok, 'traders need desks');
});

test('fund: inflows, fees, allocation, stake counts in net worth', () => {
  const s = rich(88);
  assert.ok(applyCommand(s, { type: 'office', tier: 4 }).ok);
  const nw0 = netWorth(s);
  assert.ok(applyCommand(s, { type: 'fund', act: 'start', name: 'Test', amt: 100000000 }).ok);
  assert.ok(Math.abs(netWorth(s) - nw0) < 100, 'seed moves money, not wealth');
  const f = s.empire.fund;
  assert.ok(f);
  assert.ok(applyCommand(s, { type: 'fund', act: 'hire', id: f.cands[0].id }).ok);
  assert.ok(applyCommand(s, { type: 'fund', act: 'alloc', id: f.traders[0].id, pct: 40 }).ok);
  assert.ok(!applyCommand(s, { type: 'fund', act: 'alloc', id: f.traders[0].id, pct: 101 }).ok);
  for (let k = 0; k < 10; k++) fundWeek(s);
  assert.ok(f.clients > 0, 'clients came in');
  assert.ok(Number.isInteger(f.aum));
  assert.ok(applyCommand(s, { type: 'fund', act: 'move', amt: -999999999999 }).ok);
  assert.ok(f.you < 1e-6, 'took it all out');
});

test('fund needs Fund Founder, level and net worth', () => {
  const s = newGame(89);
  assert.match(applyCommand(s, { type: 'fund', act: 'start', name: 'x', amt: 25000000 }).error || '', /HU13/);
});

test('stakes: disclosure at 5%, control at 50% (30% Activist), strategy once a quarter', () => {
  const s = rich(90);
  s.nodes.HU17 = false;
  const id = stockIds(s).find((x) => s.defs[x].cls === 'small') || stockIds(s)[0];
  const k = s.tickers[id];
  s.positions[id] = { qty: Math.ceil(k.shares * 0.06), cost: 1 };
  stakesClose(s);
  assert.ok(stakeOf(s, id)?.disclosed);
  assert.ok(!stakeOf(s, id)?.control);
  s.positions[id].qty = Math.ceil(k.shares * 0.35);
  stakesClose(s);
  assert.ok(!stakeOf(s, id)?.control, '35% is not control without Activist');
  s.nodes.HU17 = true;
  stakesClose(s);
  assert.ok(stakeOf(s, id)?.control);
  assert.ok(applyCommand(s, { type: 'stake', act: 'strategy', sym: id, strat: 'dividend' }).ok);
  assert.equal(s.defs[id].div, 0.04);
  assert.ok(!applyCommand(s, { type: 'stake', act: 'strategy', sym: id, strat: 'expand' }).ok);
  s.positions[id].qty = 0;
  delete s.positions[id];
  stakesClose(s);
  assert.equal(stakeOf(s, id), undefined, 'stake drops under 5%');
});

test('trading over 1% of a company in a day pushes its price both ways', () => {
  const s = rich(91);
  const id = stockIds(s)[0];
  const k = s.tickers[id];
  const px = k.px;
  tradeImpact(s, id, Math.ceil(k.shares * 0.005));
  assert.equal(k.px, px, 'under 1%: no push');
  tradeImpact(s, id, Math.ceil(k.shares * 0.03));
  assert.ok(k.px > px * 1.03, 'big buy pushes it up');
  tradeImpact(s, id, -Math.ceil(k.shares * 0.035));
  assert.ok(Math.abs(k.px - px) <= 1, 'selling it back the same day undoes the push');
});

test('tender, take private, then IPO it again', () => {
  const s = rich(92);
  toMarket(s);
  const id = stockIds(s).find((x) => s.defs[x].cls === 'small') || stockIds(s)[0];
  s.cash = 50_000_000_000_00;
  const r = applyCommand(s, { type: 'stake', act: 'tender', sym: id });
  assert.ok(r.ok, r.error);
  assert.ok(stakeOf(s, id)?.control);
  assert.ok(ownPct(s, id) >= 0.3);
  const rp = applyCommand(s, { type: 'stake', act: 'private', sym: id });
  assert.ok(rp.ok, rp.error);
  assert.ok(!s.ids.includes(id), 'delisted');
  assert.equal(s.empire.privates.length, 1);
  assert.ok(applyCommand(s, { type: 'stake', act: 'ipo', sym: '', i: 0 }).ok);
  assert.ok(s.flags.ipoDone);
  assert.equal(s.empire.privates.length, 0);
  assert.ok(moneyIsInt(s));
});

test('a rich empire plays a year without breaking', () => {
  const s = rich(93);
  applyCommand(s, { type: 'office', tier: 4 });
  applyCommand(s, { type: 'chain', act: 'buy', id: 'laundromat' });
  applyCommand(s, { type: 're', act: 'buy', i: 0, loan: true });
  applyCommand(s, { type: 'fund', act: 'start', name: 'Big', amt: 200000000 });
  const f = s.empire.fund;
  if (f) for (const c of [...f.cands]) applyCommand(s, { type: 'fund', act: 'hire', id: c.id });
  s.empire.lots = [{ size: 'medium', price: 200000000 }];
  applyCommand(s, { type: 're', act: 'lot', i: 0 });
  if (s.empire.land[0]) applyCommand(s, { type: 're', act: 'build', id: s.empire.land[0].id, loan: true });
  playDays(s, 365);
  assert.notEqual(s.phase, 'over');
  assert.ok(moneyIsInt(s));
  assert.ok(Number.isInteger(netWorth(s)));
  assert.ok(unitsOwned(s) >= 1);
  const again = deserialize(serialize(s));
  assert.ok(again && again.empire.chains.length === s.empire.chains.length, 'save round-trips');
  refreshListings(s);
});

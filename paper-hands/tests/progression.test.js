// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newGame, migrate } from '../src/sim/state.js';
import { applyCommand } from '../src/sim/commands.js';
import { reqXp, gainXp, tradeXp, spentIn, nodeBlock, checkDreams, nextDreams, tierOpen, newTradingWeek, closeTradingDay } from '../src/sim/progression.js';
import { NODES, NODE_IDS, TIER_GATE } from '../src/content/tree.js';
import { DREAMS } from '../src/content/dreams.js';
import { netWorth } from '../src/sim/portfolio.js';
import { access } from '../src/sim/life.js';
import { T } from '../src/sim/tuning.js';
import { playDays } from './helpers.js';

/** @typedef {import('../src/sim/state.js').State} State */

test('tree: 100 nodes, 25 per branch, 5 per tier, prereqs inside the branch and not in a later tier', () => {
  assert.equal(NODE_IDS.length, 100);
  let total = 0;
  for (const b of ['CS', 'NV', 'HU', 'CH']) {
    for (let t = 1; t <= 5; t++) assert.equal(NODE_IDS.filter((id) => NODES[id].branch === b && NODES[id].tier === t).length, 5, `${b} tier ${t}`);
  }
  for (const id of NODE_IDS) {
    const n = NODES[id];
    total += n.cost;
    if (n.key) assert.equal(n.cost, 3, `${id} keystone costs 3`);
    if (!n.pre) continue;
    assert.ok(NODES[n.pre], `${id} prereq exists`);
    assert.equal(NODES[n.pre].branch, n.branch);
    assert.ok(NODES[n.pre].tier <= n.tier, `${id} prereq is not in a later tier`);
  }
  assert.equal(total, 190, 'the full tree costs 190 points (DESIGN §8.2)');
  assert.equal(new Set(DREAMS.map((d) => d.id)).size, DREAMS.length, 'dream ids are unique');
});

test('levels: req(L) = round(150 × (L+1)^1.25); each level gives one point', () => {
  assert.equal(reqXp(0), 150);
  assert.equal(reqXp(9), Math.round(150 * 10 ** 1.25));
  const s = newGame(1);
  gainXp(s, reqXp(0) + reqXp(1) + reqXp(2) + 5);
  assert.equal(s.prog.level, 3);
  assert.equal(s.prog.points, 3);
  assert.equal(s.prog.xp, 5);
});

test('trade XP: wins scale with the gain, capped per day; small trades give none', () => {
  const s = newGame(2);
  tradeXp(s, 2000, 10000, 'stock'); // +20% on $100
  assert.equal(s.prog.xpTotal, 80);
  tradeXp(s, 500, 9000, 'stock'); // under $100 basis
  assert.equal(s.prog.xpTotal, 80);
  for (let i = 0; i < 10; i++) tradeXp(s, 100000, 100000, 'stock'); // +100%, capped at 0.5 → 200 each
  assert.equal(s.prog.xpTotal, T.XP_TRADE_CAP, 'daily cap');
  assert.ok(s.flags.tenBagger, 'a +100% trade sets the ten-bagger flag');
  tradeXp(s, -5000, 10000, 'stock'); // −50% lesson
  tradeXp(s, -5000, 10000, 'stock');
  assert.equal(s.prog.xpTotal, T.XP_TRADE_CAP + T.XP_LESSON_CAP, 'lesson XP capped at 40');
});

test('a closed stock trade pays XP through the real order path', () => {
  const s = newGame(3);
  s.life.job = null;
  s.cash = 1000000;
  applyCommand(s, { type: 'openMarket' });
  assert.ok(applyCommand(s, { type: 'order', sym: 'MKT', side: 'buy', kind: 'market', qty: 20 }).ok);
  s.tickers.MKT.px = Math.round(s.tickers.MKT.px * 1.2);
  assert.ok(applyCommand(s, { type: 'order', sym: 'MKT', side: 'sell', kind: 'market', qty: 20 }).ok);
  assert.ok(s.prog.xpTotal > T.XP_FIRST, `got ${s.prog.xpTotal} XP`);
  assert.ok(s.prog.firsts.trade !== undefined);
});

test('nodes: tier gates, prereqs, points; respec once a year', () => {
  const s = newGame(4);
  assert.match(String(nodeBlock(s, 'NV1')), /Costs 1 point/);
  s.prog.points = 40;
  assert.match(String(nodeBlock(s, 'NV6')), /Tier 2 opens after 5/);
  for (const id of ['NV1', 'NV2', 'NV3', 'NV4', 'NV5']) assert.ok(applyCommand(s, { type: 'node', id }).ok, id);
  assert.equal(spentIn(s, 'NV'), 5);
  assert.equal(nodeBlock(s, 'NV6'), null);
  assert.ok(applyCommand(s, { type: 'node', id: 'NV6' }).ok);
  assert.ok(applyCommand(s, { type: 'node', id: 'NV8' }).ok);
  assert.ok(applyCommand(s, { type: 'node', id: 'NV7' }).ok);
  assert.ok(applyCommand(s, { type: 'node', id: 'NV9' }).ok);
  assert.equal(spentIn(s, 'NV'), 13);
  assert.match(String(nodeBlock(s, 'NV16')), /Tier 4/);
  assert.equal(nodeBlock(s, 'NV11'), null, 'NV11 needs NV6, owned');
  assert.equal(applyCommand(s, { type: 'node', id: 'NV1' }).ok, false, 'no double buy');
  const pts = s.prog.points;
  s.bank = 10000000;
  assert.ok(applyCommand(s, { type: 'respec' }).ok);
  assert.equal(s.prog.points, pts + 13);
  assert.deepEqual(s.nodes, {});
  assert.equal(applyCommand(s, { type: 'respec' }).ok, false, 'once per year');
  assert.deepEqual(TIER_GATE, [0, 5, 12, 20, 30]);
});

test('node effects: Long Lunch adds 30 minutes', () => {
  const s = newGame(5);
  applyCommand(s, { type: 'openMarket' });
  s.tick = T.LUNCH_END + 2;
  assert.notEqual(access(s).mode, 'yes');
  s.nodes.NV5 = true;
  assert.equal(access(s).mode, 'yes');
});

test('dreams: pay once, open tiers by 3s, net worth dreams use the price level', () => {
  const s = newGame(6);
  assert.deepEqual(nextDreams(s).map((d) => d.tier), ['Starter', 'Starter', 'Starter']);
  s.flags.tenBagger = true;
  s.fin.savings = 600000;
  s.flags.greenWeek = true;
  checkDreams(s, netWorth(s));
  assert.ok(s.prog.dreams.tenBagger !== undefined && s.prog.dreams.rainyDay !== undefined && s.prog.dreams.greenWeek !== undefined);
  const xp = s.prog.xpTotal;
  checkDreams(s, netWorth(s));
  assert.equal(s.prog.xpTotal, xp, 'no double pay');
  assert.ok(tierOpen(s, 'Rising') && !tierOpen(s, 'Big'), 'Rising opens after 3 Starter dreams');
  checkDreams(s, 10000000);
  assert.ok(s.prog.dreams.paperGold !== undefined, '$100k');
});

test('green week pays XP the next Monday', () => {
  const s = newGame(7);
  newTradingWeek(s, 500000);
  closeTradingDay(s, 25000); // +5%
  const before = s.prog.xpTotal;
  newTradingWeek(s, 525000);
  assert.equal(s.prog.xpTotal - before, T.XP_WEEK_BASE + 50);
  assert.ok(s.flags.greenWeek);
});

test('a played month earns XP and stays deterministic', () => {
  const a = newGame(8), b = newGame(8);
  for (const s of [a, b]) playDays(s, 30, { onMorning: (x) => { x.schedule = 'sick'; } });
  assert.equal(JSON.stringify(a.prog), JSON.stringify(b.prog));
  const s = newGame(9);
  playDays(s, 21);
  assert.ok(s.phase !== 'over');
});

test('schema 10 saves gain progression data', () => {
  const s = /** @type {any} */ (newGame(10));
  s.schema = 10;
  delete s.prog; delete s.flags; delete s.moments;
  s.milestones = {}; s.life.xp = 40;
  const m = migrate(s);
  assert.equal(m.prog.level, 0);
  assert.deepEqual(m.flags, {});
  assert.equal(/** @type {any} */ (m).milestones, undefined);
});

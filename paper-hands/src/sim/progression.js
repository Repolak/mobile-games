// @ts-check
/**
 * XP, levels, skill points, reputation, the skill tree and dreams (DESIGN §8–10).
 * Level gates instruments (§5.1); nodes unlock tools and perks; dreams are the big goals.
 */
import { T } from './tuning.js';
import { NODES, TIER_GATE } from '../content/tree.js';
import { DREAMS } from '../content/dreams.js';
import { dateOf } from './clock.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {import('../content/tree.js').Branch} Branch */

// ---------- Levels ----------

/** XP needed to go from level L to L+1. @param {number} L */
export const reqXp = (L) => Math.round(T.XP_REQ_BASE * (L + 1) ** T.XP_REQ_EXP);

/** @param {State} s */
export const skillLevel = (s) => Math.max(s.prog.level, (s.dynasty?.gen || 1) > 1 ? 4 : 0);

/** Level gate. @param {State} s @param {number} lv */
export const has = (s, lv) => skillLevel(s) >= lv;

/** Owns a skill tree node. @param {State} s @param {string} id */
export const node = (s, id) => !!s.nodes[id];

/** Price level for CPI-scaled thresholds (inflation arrives with the world model). @param {State} s */
export const cpi = (s) => /** @type {any} */ (s).world?.cpi || 1;
/** A year-1 price in cents, inflated to today. @param {import('./state.js').State} s @param {number} cents */
export const cpx = (s, cents) => Math.round(cents * cpi(s));

/** What each level gate opens (DESIGN §5.1). */
export const UNLOCKS = [
  { lv: 0, text: 'Stocks, the index fund, limit and stop orders' },
  { lv: 1, text: 'Penny stocks' },
  { lv: 3, text: 'Weekly options' },
  { lv: 4, text: 'Margin and short selling (with $5,000 in your broker)' },
  { lv: 6, text: 'Crypto' },
  { lv: 8, text: 'Futures' },
];

/**
 * Add XP (boosts applied), level up and grant points.
 * @param {State} s @param {number} n @param {string} [why]
 */
export function gainXp(s, n, why) {
  if (!(n > 0)) return;
  const p = s.prog;
  let mult = 1;
  if (node(s, 'CH7')) mult += 0.1;
  if (s.dynasty?.traits.includes('driven')) mult += 0.1;
  if (node(s, 'NV19') && s.day < p.boostUntil) mult += 0.5;
  const got = Math.round(n * mult);
  p.xp += got;
  p.xpTotal += got;
  if (why) s.today.xp += got;
  while (p.xp >= reqXp(p.level)) {
    p.xp -= reqXp(p.level);
    p.level++;
    p.points++;
    s.moments.push({ kind: 'level', id: String(p.level) });
    const opens = UNLOCKS.find((u) => u.lv === p.level);
    s.msgs.push({ t: 'good', text: `Level ${p.level}! +1 skill point.${opens ? ` Unlocked: ${opens.text}.` : ''}` });
    s.today.notes.push(`Reached level ${p.level}`);
  }
}

/**
 * XP for a closed trade (DESIGN §8.1). Wins scale with the gain; losses give a little "lesson" XP.
 * @param {State} s @param {number} pnl realized (cents) @param {number} basis cost of the closed part (cents)
 * @param {'stock'|'option'} kind
 */
export function tradeXp(s, pnl, basis, kind) {
  basis = Math.abs(basis);
  if (basis < T.XP_MIN_BASIS * cpi(s)) return;
  const g = pnl / basis;
  const p = s.prog;
  if (g >= 1) s.flags.tenBagger = true;
  if (pnl > 0) {
    const xp = kind === 'option' ? Math.round(T.XP_OPT * Math.min(g, T.XP_OPT_MAXG)) : Math.round(T.XP_TRADE * Math.min(g, T.XP_TRADE_MAXG));
    const n = Math.min(Math.max(0, T.XP_TRADE_CAP - p.tradeXp), xp);
    p.tradeXp += n;
    gainXp(s, n, 'trade');
  } else if (pnl < 0) {
    const xp = Math.round(T.XP_LESSON * Math.min(-g, T.XP_TRADE_MAXG));
    const n = Math.min(Math.max(0, T.XP_LESSON_CAP - p.lessonXp), xp);
    p.lessonXp += n;
    gainXp(s, n, 'lesson');
  }
}

/** A small first (first option, first short…): 100 XP once. @param {State} s @param {string} key @param {string} label */
export function first(s, key, label) {
  if (s.prog.firsts[key] !== undefined) return;
  s.prog.firsts[key] = s.day;
  gainXp(s, T.XP_FIRST, 'first');
  s.msgs.push({ t: 'good', text: `First ${label}! +${T.XP_FIRST} XP` });
}

/** Start of a day: reset the daily XP caps. @param {State} s */
export function progressDay(s) {
  s.prog.tradeXp = 0;
  s.prog.lessonXp = 0;
}

/**
 * New trading week: pays the green-week bonus for the week before, then resets.
 * @param {State} s @param {number} equityNow broker equity now (cents)
 */
export function newTradingWeek(s, equityNow) {
  const w = s.prog.wk;
  if (w.eq0 >= T.XP_MIN_BASIS && w.days > 0) {
    const ret = w.pnl / w.eq0;
    if (ret > 0) {
      gainXp(s, T.XP_WEEK_BASE + Math.round(T.XP_WEEK_MULT * Math.min(ret, 0.5)), 'week');
      s.flags.greenWeek = true;
      if (/** @type {any} */ (s).world?.crisis?.phase === 'crash') s.flags.crashGreen = true;
    }
    if (ret <= -0.3 && node(s, 'NV19')) s.prog.boostUntil = s.day + 14;
  }
  s.prog.wk = { pnl: 0, eq0: equityNow, days: 0 };
}

/** At the close: add the day's broker P&L to the week. @param {State} s @param {number} pnl */
export function closeTradingDay(s, pnl) {
  s.prog.wk.pnl += pnl;
  s.prog.wk.days++;
}

// ---------- Reputation (DESIGN §8.3) ----------

/** @param {State} s @param {number} n */
export function addRep(s, n) {
  s.prog.repBase += n > 0 && node(s, 'CH12') ? n * 1.2 : n;
  updateRep(s, null);
}

/**
 * Reputation 0–100: the wealth part (log-scaled, max 40) plus everything earned.
 * @param {State} s @param {number|null} net net worth (cents) to refresh the wealth part, or null
 */
export function updateRep(s, net) {
  const p = s.prog;
  if (net !== null) p.repWealth = Math.min(40, Math.max(0, 3 * Math.log10(Math.max(1, net / cpi(s)) / 10000000)));
  p.rep = Math.max(0, Math.min(100, Math.round((p.repWealth + p.repBase) * 10) / 10));
}

// ---------- Tree ----------

/** Points spent in a branch. @param {State} s @param {Branch} b */
export function spentIn(s, b) {
  let n = 0;
  for (const id of Object.keys(s.nodes)) if (s.nodes[id] && NODES[id] && NODES[id].branch === b) n += NODES[id].cost;
  return n;
}

/** Why a node can't be bought now, or null. @param {State} s @param {string} id */
export function nodeBlock(s, id) {
  const d = NODES[id];
  if (!d) return 'No such node';
  if (s.nodes[id]) return 'Already learned';
  const gate = TIER_GATE[d.tier - 1];
  const spent = spentIn(s, d.branch);
  if (spent < gate) return `Tier ${d.tier} opens after ${gate} points in this branch (${spent} so far)`;
  if (d.pre && !s.nodes[d.pre]) return `Needs ${NODES[d.pre].name} first`;
  if (s.prog.points < d.cost) return `Costs ${d.cost} point${d.cost > 1 ? 's' : ''}; you have ${s.prog.points}`;
  return null;
}

/** @param {State} s @param {string} id */
export function buyNode(s, id) {
  const err = nodeBlock(s, id);
  if (err) return err;
  s.prog.points -= NODES[id].cost;
  s.nodes[id] = true;
  s.msgs.push({ t: 'good', text: `Learned ${NODES[id].name}.` });
  return null;
}

/** Respec price: 10% of net worth, at least $100 (DESIGN §19). @param {number} net */
export const respecCost = (net) => Math.max(10000, Math.round(net * T.RESPEC_SHARE));

/** Refund every point, once per game year. Paid from the bank. @param {State} s @param {number} net */
export function respec(s, net) {
  const year = dateOf(s.day).year;
  if (s.prog.respecYear === year) return 'One respec per game year';
  if (!Object.keys(s.nodes).length) return 'Nothing to refund';
  const cost = respecCost(net);
  if (s.bank < cost) return 'Not enough in your bank for the respec';
  s.bank -= cost;
  let back = 0;
  for (const id of Object.keys(s.nodes)) if (NODES[id]) back += NODES[id].cost;
  s.nodes = {};
  s.prog.points += back;
  s.prog.respecYear = year;
  s.msgs.push({ t: 'good', text: `Respec done: ${back} points back.` });
  return null;
}

// ---------- Dreams (DESIGN §10) ----------

/**
 * Award any dream whose condition is met. Called each night and at the close.
 * @param {State} s @param {number} net
 */
export function checkDreams(s, net) {
  const ctx = { net: net / cpi(s), cpi: cpi(s) };
  for (const d of DREAMS) {
    if (s.prog.dreams[d.id] !== undefined) continue;
    if (!d.when(s, ctx)) continue;
    s.prog.dreams[d.id] = s.day;
    gainXp(s, d.xp, 'dream');
    s.prog.points += d.pts;
    if (d.rep) addRep(s, d.rep);
    s.moments.push({ kind: 'dream', id: d.id });
    s.msgs.push({ t: 'good', text: `Dream come true: ${d.name}!` });
    s.today.notes.push(`Dream: ${d.name}`);
  }
}

/** Dream tiers in order; a tier's cards show once 3 dreams of the tier before are done. */
export const DREAM_TIERS = ['Starter', 'Rising', 'Big', 'Mogul', 'Legend', 'Dynasty'];

/** Is a dream tier visible yet? @param {State} s @param {string} tier */
export function tierOpen(s, tier) {
  const i = DREAM_TIERS.indexOf(tier);
  if (i <= 0) return true;
  const prev = DREAM_TIERS[i - 1];
  return DREAMS.filter((d) => d.tier === prev && s.prog.dreams[d.id] !== undefined).length >= 3;
}

/** The next 3 dreams to chase: open, not done, in list order. @param {State} s */
export function nextDreams(s) {
  return DREAMS.filter((d) => s.prog.dreams[d.id] === undefined && tierOpen(s, d.tier)).slice(0, 3);
}

/**
 * Life rating A-F from current stats.
 * @param {State} s
 */
export function lifeRating(s) {
  const l = s.life;
  const v = (l.mood + l.health + (100 - l.stress)) / 3;
  return v >= 75 ? 'A' : v >= 62 ? 'B' : v >= 50 ? 'C' : v >= 38 ? 'D' : 'F';
}

export const ENDINGS = {
  insolvent: 'Insolvent. Four weeks deep in the red.',
  margin: 'Margin wipe. The broker account stayed underwater.',
  evicted: 'Evicted. Two missed rent payments in six months.',
  retired: 'Retired at 75 with no heir. A quiet ending.',
  done: 'Five years are up.',
  bankrupt: 'Bankrupt. The debt got too big.',
  burnout: 'Burned out three times in one year.',
};

// @ts-check
/** Life stats, job, bills, evening actions. */
import { gainXp } from './progression.js';
import { T } from './tuning.js';
import { chance, pick, rand } from './rng.js';
import { HOUSING, FOOD, ACTIONS } from '../content/life.js';
import { stockIds } from './listings.js';
import { addTradingDays } from './clock.js';
import { headline } from './news.js';
import { careerOf, levelOf, sneakRisk, attendClass } from './career.js';
import { ownHome } from './finance.js';
import { goOut, dateNight, seeFriends, dateCost } from './people.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {import('../content/life.js').Fx} Fx */

/** @param {number} v */
export const clamp = (v) => Math.max(0, Math.min(100, Math.round(v * 10) / 10));
/** Energy cap: 100, or 110 with Cold Showers (NV3). @param {State} s */
export const eMax = (s) => (s.nodes.NV3 ? 110 : 100);
/** Stress cap and burnout point: 100, or 115 with Iron Stomach (NV13). @param {State} s */
export const sMax = (s) => (s.nodes.NV13 ? 115 : 100);
/** @param {State} s @param {number} v */
export const clampE = (s, v) => Math.max(0, Math.min(eMax(s), Math.round(v * 10) / 10));
/** @param {State} s @param {number} v */
export const clampS = (s, v) => Math.max(0, Math.min(sMax(s), Math.round(v * 10) / 10));
/** Last lunch tick + 1: Long Lunch (NV5) adds 30 minutes. @param {State} s */
export const lunchEnd = (s) => T.LUNCH_END + (s.nodes.NV5 ? 6 : 0);
/** Sick days a year: +2 with Sick Day Pro (NV4). @param {State} s */
export const sickDays = (s) => T.SICK_DAYS + (s.nodes.NV4 ? 2 : 0);
/** Food and bills multiplier: Thrifty (HU5) −10%. @param {State} s */
export const thrift = (s) => (s.nodes.HU5 ? 0.9 : 1);
/** Tired trading: clumsy trade sheet under 20 energy, unless Tilt Guard (NV9). @param {State} s */
export const tilted = (s) => s.life.energy < T.TILT_ENERGY && !s.nodes.NV9;

/** Where you live: an owned home (no rent) or a rental. @param {State} s */
export function housingOf(s) {
  const own = ownHome(s);
  if (own) return { id: own.id, name: own.name, rent: 0, sleep: own.sleep, calm: own.calm, mood: own.mood };
  return HOUSING.find((h) => h.id === s.life.housing) || HOUSING[0];
}
/** Does your partner live with you (they pay half the rent)? @param {State} s */
export const sharing = (s) => !!s.social.partner && s.social.partner.stage !== 'dating';
/** @param {State} s */
export const foodOf = (s) => FOOD.find((f) => f.id === s.life.food) || FOOD[1];
/** @param {State} s */
export const rentOf = (s) => Math.round((housingOf(s).rent * s.life.rentMult) / (sharing(s) ? 2 : 1));

/** @param {State} s @param {string} t @param {string} text */
export function msg(s, t, text) {
  s.msgs.push({ t, text });
  if (s.msgs.length > 20) s.msgs.shift();
}

/**
 * Pay from the bank. Anything the bank can't cover goes on the credit card (debt).
 * @param {State} s @param {number} amt @param {string} label
 */
export function payBill(s, amt, label) {
  if (amt <= 0) return;
  const fromBank = Math.min(Math.max(0, s.bank), amt);
  s.bank -= fromBank;
  if (amt > fromBank) {
    s.debt += amt - fromBank;
    msg(s, 'bad', `${label}: ${fmtUsd(amt - fromBank)} went on your credit card`);
  }
  s.today.bills.push({ label, amt });
}

/** @param {State} s @param {number} amt @param {string} label */
export function addIncome(s, amt, label) {
  if (amt <= 0) return;
  s.bank += amt;
  s.today.income.push({ label, amt });
}

/** @param {number} c */
export const fmtUsd = (c) => `$${(c / 100).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`;

/**
 * Can the player trade right now?
 * 'yes' = free to trade, 'sneak' = at work (boss may notice), 'no' = can't.
 * @param {State} s
 * @returns {{mode:'yes'|'sneak'|'no', why:string}}
 */
export function access(s) {
  if (s.phase === 'morning') return { mode: 'yes', why: 'Pre-market: limit and stop orders only' };
  if (s.phase !== 'market') return { mode: 'no', why: 'Market closed' };
  switch (s.schedule) {
    case 'hospital': return { mode: 'no', why: 'In hospital' };
    case 'trader': return { mode: 'yes', why: 'Trading full time' };
    case 'sick': return { mode: 'yes', why: 'Home sick (wink)' };
    case 'part':
      return s.tick < T.PART_END ? { mode: 'yes', why: 'Morning off (part-time)' } : { mode: 'sneak', why: 'At work: boss may notice' };
    default: {
      const c = careerOf(s);
      if (!c) return { mode: 'yes', why: 'Trading full time' };
      if (levelOf(s)?.tradeAtWork) return { mode: 'yes', why: 'Trading is your job' };
      if (c.hours === 'night' || c.hours === 'evening') return { mode: 'yes', why: 'Free until your shift' };
      if (s.tick >= T.LUNCH_START && s.tick < lunchEnd(s)) return { mode: 'yes', why: 'Lunch break' };
      return { mode: 'sneak', why: c.hours === 'remote' ? 'Working from home' : 'At work: boss may notice' };
    }
  }
}

/** Boss check after a sneaky trade. @param {State} s */
export function sneakCheck(s) {
  if (access(s).mode !== 'sneak' || !s.life.job) return;
  if (!chance(s.rng.life, sneakRisk(s))) return;
  s.today.notes.push('Caught trading at work');
  warn(s, 'Your boss saw you trading at your desk.');
}

/** @param {State} s @param {string} why */
export function warn(s, why) {
  const j = s.life.job;
  if (!j) return;
  j.warnings++;
  j.perf = Math.max(0, j.perf - 20);
  if (j.warnings >= T.WARN_LIMIT) {
    addIncome(s, j.accrued, 'Final paycheck');
    s.life.job = null;
    if (s.phase === 'market') s.schedule = 'trader';
    msg(s, 'bad', `${why} You're fired.`);
    s.today.notes.push('Fired from your job');
  } else {
    msg(s, 'bad', `${why} Warning ${j.warnings} of ${T.WARN_LIMIT - 1}.`);
  }
}

/** Default schedule for a new market day. @param {State} s */
export function defaultSchedule(s) {
  if (s.life.hospital > 0) return 'hospital';
  return s.life.job ? 'work' : 'trader';
}

/**
 * Apply an effect bundle (actions, events).
 * @param {State} s @param {Fx} fx @param {string} label
 */
export function applyFx(s, fx, label) {
  const l = s.life;
  if (fx.bank) { if (fx.bank > 0) addIncome(s, fx.bank, label); else payBill(s, -fx.bank, label); }
  if (fx.energy) l.energy = clampE(s, l.energy + fx.energy);
  if (fx.stress) l.stress = clampS(s, l.stress + fx.stress);
  if (fx.health) l.health = clamp(l.health + fx.health);
  if (fx.mood) l.mood = clamp(l.mood + fx.mood);
  if (fx.xp) gainXp(s, fx.xp, label);
  if (fx.habit) s.gamble.habit = Math.max(0, Math.min(100, s.gamble.habit + fx.habit));
  if (fx.love && s.social.partner) s.social.partner.love = clamp(s.social.partner.love + fx.love);
  if (fx.friends) s.social.friends = clamp(s.social.friends + fx.friends);
  if (fx.rentUp) l.rentMult = Math.round(l.rentMult * (1 + fx.rentUp / 100) * 1000) / 1000;
}

/**
 * Schedule a tip shock: comes true with chance `p`, 1-3 trading days from now.
 * @param {State} s @param {string} sym @param {number} p
 */
export function scheduleTip(s, sym, p) {
  const rs = s.rng.life;
  const up = chance(rs, p);
  const I = (up ? 1 : -1) * (0.03 + T.TIP_SIGMA * (0.5 + rand(rs)));
  const day = addTradingDays(s.day, 1 + Math.floor(rand(rs) * 3));
  s.scheduled.push({ day, sym, I, text: headline(s, sym, up) });
}

/** @param {State} s */
export function randomStock(s) {
  return pick(s.rng.life, stockIds(s));
}

/** @param {State} s @param {string} sym */
export const nameOf = (s, sym) => s.defs[sym].name;

/**
 * Evening action. Returns an error string or null.
 * @param {State} s @param {string} id
 */
export function doAction(s, id) {
  const a = ACTIONS.find((x) => x.id === id);
  if (!a) return 'Unknown action';
  if (s.phase !== 'evening') return 'Only in the evening';
  if (s.pendingEvent) return 'Answer the event first';
  if (s.slots <= 0) return 'No time left today';
  const why = needWhy(s, a.need);
  if (why) return why;
  if (a.energy > s.life.energy) return 'Too tired';
  const cost = id === 'date' ? dateCost(s) : a.cost || 0;
  if (cost > s.bank) return 'Not enough money in the bank';
  s.slots--;
  s.life.energy = clampE(s, s.life.energy - a.energy);
  if (cost) payBill(s, cost, a.name);
  const fx = { ...a.fx };
  if (id === 'study' && s.life.upgrades.course) fx.xp = Math.round((fx.xp || 0) * 1.5);
  if (id === 'study' && s.nodes.HU4) fx.xp = Math.round((fx.xp || 0) * 1.25);
  if (id === 'gig' && s.nodes.HU3 && fx.bank) fx.bank = Math.round(fx.bank * 1.5);
  applyFx(s, fx, a.name);
  if (id === 'class') attendClass(s);
  else if (id === 'worklate' && s.life.job) s.life.job.perf = Math.min(150, s.life.job.perf + 5);
  else if (id === 'social') seeFriends(s);
  else if (id === 'goout') goOut(s);
  else if (id === 'date') dateNight(s);
  return null;
}

/** Why an action with this need can't be done now, or ''. @param {State} s @param {string} [need] */
export function needWhy(s, need) {
  if (need === 'job' && !s.life.job) return 'You need a job';
  if (need === 'course' && !s.edu.course) return 'Enroll in a course first (City tab)';
  if (need === 'single' && s.social.partner) return 'You are seeing someone';
  if (need === 'partner' && !s.social.partner) return 'You are single';
  return '';
}

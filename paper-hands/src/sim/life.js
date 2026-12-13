// @ts-check
/** Life stats, job, bills, evening actions. */
import { T } from './tuning.js';
import { chance, pick, rand } from './rng.js';
import { HOUSING, FOOD, ACTIONS } from '../content/life.js';
import { STOCK_IDS, TICKERS } from '../content/tickers.js';
import { dateOf, addTradingDays } from './clock.js';
import { headline } from './news.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {import('../content/life.js').Fx} Fx */

/** @param {number} v */
export const clamp = (v) => Math.max(0, Math.min(100, Math.round(v * 10) / 10));

/** @param {State} s */
export const housingOf = (s) => HOUSING.find((h) => h.id === s.life.housing) || HOUSING[0];
/** @param {State} s */
export const foodOf = (s) => FOOD.find((f) => f.id === s.life.food) || FOOD[1];
/** @param {State} s */
export const rentOf = (s) => Math.round(housingOf(s).rent * s.life.rentMult);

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

/** Daily pay for a full work day at the current job level. @param {State} s */
export function dayPay(s) {
  const j = s.life.job;
  return j ? Math.round((T.PAY_MONTHLY[j.level] * 12) / 252) : 0;
}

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
    default:
      if (s.tick >= T.LUNCH_START && s.tick < T.LUNCH_END) return { mode: 'yes', why: 'Lunch break' };
      return { mode: 'sneak', why: 'At work: boss may notice' };
  }
}

/** Boss check after a sneaky trade. @param {State} s */
export function sneakCheck(s) {
  if (access(s).mode !== 'sneak' || !s.life.job) return;
  if (!chance(s.rng.life, T.SNEAK_RISK)) return;
  warn(s, 'Your boss saw you trading at your desk.');
}

/** @param {State} s @param {string} why */
export function warn(s, why) {
  const j = s.life.job;
  if (!j) return;
  j.warnings++;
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
  if (fx.energy) l.energy = clamp(l.energy + fx.energy);
  if (fx.stress) l.stress = clamp(l.stress + fx.stress);
  if (fx.health) l.health = clamp(l.health + fx.health);
  if (fx.mood) l.mood = clamp(l.mood + fx.mood);
  if (fx.xp) l.xp += fx.xp;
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
  return pick(s.rng.life, STOCK_IDS);
}

/** @param {string} sym */
export const nameOf = (sym) => TICKERS[sym].name;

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
  if (a.noJob && s.life.job) return 'You already have a job';
  if (a.energy > s.life.energy) return 'Too tired';
  if (a.cost && a.cost > s.bank) return 'Not enough money in the bank';
  s.slots--;
  s.life.energy = clamp(s.life.energy - a.energy);
  if (a.cost) payBill(s, a.cost, a.name);
  const fx = { ...a.fx };
  if (id === 'study' && s.life.upgrades.course) fx.xp = Math.round((fx.xp || 0) * 1.5);
  applyFx(s, fx, a.name);
  if (id === 'hunt') {
    if (chance(s.rng.life, T.HUNT_CHANCE)) {
      s.life.job = { level: 0, warnings: 0, sickUsed: 0, sickYear: dateOf(s.day).year, worked: 0, accrued: 0 };
      msg(s, 'good', `Hired! You start Monday as ${T.JOB_TITLES[0]}.`);
    } else {
      msg(s, 'info', 'No luck with the job hunt today.');
    }
  }
  return null;
}

/** End-of-session effects: work energy/stress, pay accrual, trading mood. @param {State} s */
export function afterMarket(s) {
  const l = s.life;
  const j = l.job;
  const sched = s.schedule;
  if (sched === 'work' && j) {
    j.accrued += dayPay(s); j.worked++;
    l.energy = clamp(l.energy - T.WORK_ENERGY); l.stress = clamp(l.stress + T.WORK_STRESS);
  } else if (sched === 'part' && j) {
    j.accrued += Math.round(dayPay(s) / 2); j.worked++;
    l.energy = clamp(l.energy - T.PART_ENERGY); l.stress = clamp(l.stress + T.PART_STRESS);
  } else if (sched !== 'hospital') {
    l.energy = clamp(l.energy - T.HOME_ENERGY);
  }
  if (j && j.worked > 0 && j.worked % T.RAISE_DAYS === 0 && j.level < T.PAY_MONTHLY.length - 1) {
    if (j.warnings < 2) {
      j.level++; j.warnings = 0;
      msg(s, 'good', `Promoted to ${T.JOB_TITLES[j.level]}!`);
      s.today.notes.push(`Promoted to ${T.JOB_TITLES[j.level]}`);
    }
  }
}

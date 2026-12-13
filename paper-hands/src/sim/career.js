// @ts-check
/** Careers: pay, hours, performance, promotions, applying for jobs, school. */
import { T } from './tuning.js';
import { chance, rand } from './rng.js';
import { CAREERS, COURSES } from '../content/careers.js';
import { dateOf } from './clock.js';
import { skillLevel, cpi, cpx } from './progression.js';
import { msg, addIncome, payBill, clamp, fmtUsd, clampE, clampS } from './life.js';
import { carOf, addLoan, loanRate } from './finance.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {import('../content/careers.js').Career} Career */
/** @typedef {import('../content/careers.js').Level} Level */

/** @param {State} s @returns {Career|null} */
export const careerOf = (s) => (s.life.job ? CAREERS[s.life.job.career] || null : null);

/** @param {State} s @returns {Level|null} */
export function levelOf(s) {
  const c = careerOf(s);
  const j = s.life.job;
  return c && j ? c.levels[Math.min(j.level, c.levels.length - 1)] : null;
}

/** Job title or 'Unemployed'. @param {State} s */
export const jobTitle = (s) => levelOf(s)?.title || 'Unemployed';

/** Base pay for one full work day. @param {State} s */
export function dayPay(s) {
  const lv = levelOf(s);
  return lv ? Math.round((lv.pay * 12 * (s.nodes.HU1 ? 1.15 : 1) * cpi(s)) / 252) : 0;
}

/** Does the player meet a level's school and skill needs? @param {State} s @param {Level} lv */
export function meets(s, lv) {
  if (lv.req && !s.certs[lv.req]) return false;
  if (lv.skill && skillLevel(s) < lv.skill) return false;
  return true;
}

/** What a level still needs, as text. @param {State} s @param {Level} lv */
export function needsText(s, lv) {
  const out = [];
  if (lv.req && !s.certs[lv.req]) out.push(COURSES[lv.req].name);
  if (lv.skill && skillLevel(s) < lv.skill) out.push(`level ${lv.skill}`);
  return out.join(' and ');
}

/** The level you'd be hired at: the best of the first two levels you qualify for. @param {State} s @param {string} id */
export function entryLevel(s, id) {
  const c = CAREERS[id];
  if (!c) return -1;
  let best = 0;
  if (c.levels[1] && meets(s, c.levels[1]) && c.levels[1].req) best = 1;
  // Going back: your old career keeps your level for a year after you leave.
  const p = s.life.past;
  if (p && p.career === id && s.day - p.day <= T.REHIRE_DAYS) best = Math.max(best, p.level);
  return best;
}

/** @param {State} s @param {string} id @param {number} level */
export function hire(s, id, level) {
  s.life.job = { career: id, level, perf: 0, days: 0, warnings: 0, sickUsed: 0, sickYear: dateOf(s.day).year, worked: 0, accrued: 0 };
  s.life.quit = false;
}

/**
 * Apply for a job. One application a day. Returns an error or null.
 * @param {State} s @param {string} id
 */
export function applyJob(s, id) {
  const c = CAREERS[id];
  if (!c) return 'Unknown career';
  if (s.phase === 'market') return 'Apply before or after market hours';
  if (s.appliedDay === s.day) return 'You already applied today. Try again tomorrow.';
  const cur = s.life.job;
  if (cur && cur.career === id) return 'You already work there';
  s.appliedDay = s.day;
  const lv = entryLevel(s, id);
  const back = s.life.past && s.life.past.career === id && lv === s.life.past.level && lv > 0;
  const odds = back ? T.REHIRE_ODDS : 0.55 + (s.life.mood > 60 ? 0.1 : 0) + (lv > 0 ? 0.1 : 0) + (s.social.friends > 60 ? 0.05 : 0) + (s.nodes.HU2 ? 0.15 : 0) + (s.nodes.CH4 ? 0.1 : 0) + 0.03 * (s.perks.name || 0);
  if (!chance(s.rng.life, odds)) {
    msg(s, 'bad', `${c.name}: they went with someone else. Try again tomorrow.`);
    return null;
  }
  if (cur) addIncome(s, cur.accrued, 'Final paycheck');
  hire(s, id, lv);
  msg(s, 'good', `Hired as ${c.levels[lv].title}! You start next work day.`);
  s.today.notes.push(`New job: ${c.levels[lv].title}`);
  return null;
}

/** Boss risk for a sneaky trade right now. @param {State} s */
export const sneakRisk = (s) => careerOf(s)?.sneak ?? 0;

/** Shift work (night or evening hours) uses the weeknights. @param {State} s */
export const shiftWork = (s) => { const c = careerOf(s); return !!c && (c.hours === 'night' || c.hours === 'evening'); };

/**
 * Free slots tonight (DESIGN §11.4). Weeknights 1 (0 on shift work); the weekend screen gets
 * 4 + saved (max 3) + Socialite (CH15) + 4 with no job + 2 on shift work.
 * @param {State} s @param {boolean} weekend
 */
export function eveningSlots(s, weekend) {
  if (weekend) {
    return T.WEEKEND_BASE + Math.min(T.SAVED_MAX, s.life.saved) + (s.nodes.CH15 ? 1 : 0)
      + (s.life.job ? 0 : T.WEEKEND_NO_JOB) + (shiftWork(s) ? T.WEEKEND_SHIFT : 0);
  }
  return shiftWork(s) && s.schedule === 'work' ? 0 : T.WEEKNIGHT_SLOTS;
}

/** After the session on a work day: tiredness, pay, performance, promotions. @param {State} s */
export function afterWork(s) {
  const l = s.life;
  const j = l.job;
  const c = careerOf(s);
  const car = carOf(s);
  const carSave = car ? car.energy : 0;
  if (j && c && s.schedule === 'sick' && s.nodes.NV4 && j.sickUsed <= 2) j.accrued += dayPay(s);
  if (!j || !c || (s.schedule !== 'work' && s.schedule !== 'part')) {
    if (s.schedule !== 'hospital') l.energy = clampE(s, l.energy - T.HOME_ENERGY);
    return;
  }
  const part = s.schedule === 'part';
  const pay = part ? Math.round(dayPay(s) / 2) : dayPay(s);
  j.accrued += pay;
  j.worked++;
  j.days++;
  l.energy = clampE(s, l.energy - (part ? c.energy * 0.7 : c.energy) + carSave);
  l.stress = clampS(s, l.stress + (part ? c.stress * 0.6 : c.stress) * (s.dynasty?.traits.includes('calm') ? 0.9 : 1));
  let gain = (part ? 1 : 2) + (l.energy > 50 ? 1 : 0) + (l.mood > 60 ? 1 : 0) - (l.stress > 80 ? 2 : 0);
  if (s.today.notes.some((n) => n.startsWith('Caught'))) gain -= 6;
  j.perf = Math.max(0, Math.min(150, j.perf + (gain > 0 && s.nodes.HU10 ? gain * 1.3 : gain)));
  if (c.tips) {
    const tips = Math.round(dayPay(s) * 0.35 * (0.6 + rand(s.rng.life) * 0.8) * (1 + l.mood / 200));
    addIncome(s, tips, 'Tips');
  }
  promoteCheck(s);
}

/** @param {State} s */
export function promoteCheck(s) {
  const j = s.life.job;
  const c = careerOf(s);
  if (!j || !c || j.level >= c.levels.length - 1) return;
  if (j.perf < T.PROMO_PERF * (s.nodes.CH4 ? 0.9 : 1) || j.days < T.PROMO_DAYS || j.warnings >= 2) return;
  const next = c.levels[j.level + 1];
  if (!meets(s, next)) {
    if (j.days % 20 === 0) msg(s, 'info', `Your boss wants to promote you, but ${next.title} needs ${needsText(s, next)}.`);
    return;
  }
  j.level++;
  j.perf = 0;
  j.days = 0;
  j.warnings = 0;
  msg(s, 'good', `Promoted to ${next.title}! Now ${fmtUsd(next.pay)} a month.`);
  s.today.notes.push(`Promoted to ${next.title}`);
}

/** Paycheck day: pay out accrued wages (plus sales commission). @param {State} s */
export function payday(s) {
  const j = s.life.job;
  const c = careerOf(s);
  if (!j || j.accrued <= 0) return;
  addIncome(s, j.accrued, 'Paycheck');
  if (c && c.commission) {
    const f = Math.max(0, j.perf / 100 + s.life.mood / 200 - 0.3) * (0.5 + rand(s.rng.life));
    const bonus = Math.round(j.accrued * 0.6 * f);
    if (bonus > 0) addIncome(s, bonus, 'Sales commission');
  }
  j.accrued = 0;
}

/**
 * Enroll in a course. Pay now, or with a student loan.
 * @param {State} s @param {string} id @param {boolean} loan
 */
export function enroll(s, id, loan) {
  const c = COURSES[id];
  if (!c) return 'Unknown course';
  if (s.certs[id]) return 'You already have this';
  if (s.edu.course) return `Finish ${COURSES[s.edu.course].name} first`;
  const cost = cpx(s, c.cost);
  if (loan) {
    const rate = loanRate(s, 'student');
    if (rate === null) return 'Loan denied: credit score too low';
    addLoan(s, 'student', `Student loan: ${c.name}`, cost, 120, rate, null);
  } else {
    if (cost > s.bank) return 'Not enough in the bank. Try a student loan.';
    payBill(s, cost, c.name);
  }
  s.edu = { course: id, done: 0 };
  msg(s, 'good', `Enrolled in ${c.name}. Attend class in the evenings.`);
  return null;
}

/** One evening class. @param {State} s */
export function attendClass(s) {
  const id = s.edu.course;
  if (!id) return;
  const c = COURSES[id];
  s.edu.done++;
  if (s.edu.done >= (s.nodes.HU4 ? Math.ceil(c.sessions * 0.75) : c.sessions)) {
    s.certs[id] = true;
    s.edu = { course: null, done: 0 };
    msg(s, 'good', `You earned your ${c.name}!`);
    s.today.notes.push(`Graduated: ${c.name}`);
    promoteCheck(s);
  }
}

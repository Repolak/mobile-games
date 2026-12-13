// @ts-check
/** Friends, dating and your partner. */
import { T } from './tuning.js';
import { chance, pick } from './rng.js';
import { NAMES, TRAITS, TRAIT_IDS } from '../content/social.js';
import { msg, payBill, addIncome, clamp, fmtUsd, clampS } from './life.js';
import { cpx } from './progression.js';

/** @typedef {import('./state.js').State} State */

/** @param {number} v */
const pct = (v) => Math.max(0, Math.min(100, Math.round(v * 10) / 10));

/** Cost of a date night with your partner. @param {State} s */
export const dateCost = (s) => (s.social.partner?.trait === 'spender' ? 9600 : 8000);

/** Partner support (DESIGN §12.1): love/100, ×1.5 with Power Couple (CH20); 0 when single. @param {State} s */
export const partnerSup = (s) => { const p = s.social.partner; return p ? (p.love / 100) * (s.nodes.CH20 ? 1.5 : 1) : 0; };

/** Evening: go out and maybe meet someone. @param {State} s */
export function goOut(s) {
  const so = s.social;
  so.friends = pct(so.friends + 3);
  if (so.partner) return;
  const p = (0.18 + s.life.mood / 500 + so.friends / 600 + (s.fin.car ? 0.04 : 0)) * (s.nodes.CH1 ? 1.2 : 1);
  if (!chance(s.rng.life, p)) { msg(s, 'info', 'Fun night out. Nobody special, though.'); return; }
  const name = pick(s.rng.life, NAMES);
  const trait = pick(s.rng.life, TRAIT_IDS);
  so.partner = { name, trait, love: 35, stage: 'dating', since: s.day, lastDate: s.day };
  msg(s, 'good', `You met ${name}! They seem ${TRAITS[trait].name}. Take them on dates to grow closer.`);
  s.today.notes.push(`Met ${name}`);
}

/** Evening: date night. @param {State} s */
export function dateNight(s) {
  const p = s.social.partner;
  if (!p) return;
  p.love = pct(p.love + (p.trait === 'spender' ? 10 : 8));
  p.lastDate = s.day;
}

/** Evening: see friends. @param {State} s */
export function seeFriends(s) {
  s.social.friends = pct(s.social.friends + 8);
}

/**
 * Relationship steps. Returns an error or null.
 * @param {State} s @param {'movein'|'propose'|'breakup'} act @param {boolean} [big] big wedding
 */
export function partnerAct(s, act, big) {
  const p = s.social.partner;
  if (!p) return 'You are single';
  if (act === 'breakup') {
    endRelationship(s, `You broke up with ${p.name}.`);
    return null;
  }
  if (act === 'movein') {
    if (p.stage !== 'dating') return 'You already live together';
    if (p.love < 60) return `${p.name} isn't ready yet (needs love 60)`;
    p.stage = 'living';
    msg(s, 'good', `${p.name} moved in! They pay half the rent.`);
    s.today.notes.push(`Moved in with ${p.name}`);
    return null;
  }
  if (act === 'propose') {
    if (p.stage === 'married') return 'Already married';
    if (p.stage !== 'living') return 'Live together first';
    if (p.love < 80) return `${p.name} isn't ready yet (needs love 80)`;
    const cost = cpx(s, big ? T.WEDDING_BIG : T.WEDDING_SMALL);
    if (cost > s.bank) return `The wedding costs ${fmtUsd(cost)}. Not enough in the bank.`;
    payBill(s, cost, big ? 'Big wedding' : 'Small wedding');
    p.stage = 'married';
    p.love = pct(p.love + (big ? 15 : 6));
    s.life.mood = clamp(s.life.mood + (big ? 25 : 15));
    s.life.stress = clampS(s, s.life.stress - 15);
    msg(s, 'good', `You married ${p.name}! 💍`);
    s.today.notes.push(`Married ${p.name}`);
    return null;
  }
  return 'Unknown';
}

/** Low-risk breakups (DESIGN §12.1): no money split. @param {State} s @param {string} text @param {number} [hit] */
function endRelationship(s, text, hit = 25) {
  const p = s.social.partner;
  if (!p) return;
  s.social.partner = null;
  s.life.mood = clamp(s.life.mood - hit);
  s.life.stress = clampS(s, s.life.stress + 15);
  msg(s, 'bad', text);
  s.today.notes.push('Breakup');
}

/** Every night. @param {State} s */
export function nightly(s) {
  const so = s.social;
  so.friends = pct(so.friends - T.FRIEND_DECAY * (s.nodes.CH2 ? 0.6 : 1));
  if (so.friends < 20) s.life.mood = clamp(s.life.mood - 0.5);
  if (so.friends > 70) s.life.mood = clamp(s.life.mood + 0.4);
  const p = so.partner;
  if (!p) return;
  let d = -T.LOVE_DECAY * (s.nodes.CH6 ? 0.6 : 1);
  if (p.trait === 'spender' && s.day - p.lastDate > 7) d -= 0.5;
  if (p.trait === 'chill' && s.life.stress > 70) d -= 0.6;
  if (p.stage !== 'dating') d += 0.2;
  p.love = pct(p.love + d);
  s.life.mood = clamp(s.life.mood + (p.love > 60 ? 0.6 : p.love < 30 ? -0.5 : 0.2));
  if (p.love < 30 && s.life.stress > 0) s.life.stress = clampS(s, s.life.stress + 0.5);
  // Support: stress −3 a day at full love.
  s.life.stress = clampS(s, s.life.stress - 3 * partnerSup(s));
  // Love under 10 for 8 weeks: they leave.
  p.low = p.love < 10 ? (p.low || 0) + 1 : 0;
  if (p.low >= 56) endRelationship(s, `${p.name} left you. Things had been bad for a while.`, 30);
}

/** On the 1st: what your partner thinks of this month, and household money. @param {State} s */
export function monthlyPartner(s) {
  const p = s.social.partner;
  if (!p) return;
  const g = s.gamble;
  let d = 0;
  if (p.trait === 'saver') {
    if (s.fin.savings > (s.social.lastSavings || 0)) d += 4;
    if (g.habit > 30 || s.debt > 0) d -= 7;
  }
  if (p.trait === 'ambitious') {
    if (!s.life.job && s.history.length > 1 && s.history[s.history.length - 1] <= s.history[Math.max(0, s.history.length - 31)]) d -= 6;
    if (s.life.job && s.life.job.level >= 2) d += 3;
  }
  if (g.habit > 60) d -= 5;
  if (d) {
    p.love = pct(p.love + d);
    if (d < 0) msg(s, 'bad', `${p.name} is unhappy: they hate ${TRAITS[p.trait].hates}.`);
  }
  s.social.lastSavings = s.fin.savings;
  if (p.stage === 'married') addIncome(s, cpx(s, T.PARTNER_INCOME), `Household money from ${p.name}`);
}

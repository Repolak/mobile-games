// @ts-check
/** Skill level, unlocks, milestones, endings. */
import { T } from './tuning.js';

/** @typedef {import('./state.js').State} State */

/** @param {number} xp */
export function levelFromXp(xp) {
  let lv = 0;
  for (let i = 0; i < T.SKILL_XP.length; i++) if (xp >= T.SKILL_XP[i]) lv = i;
  return lv;
}

/** @param {State} s */
export const skillLevel = (s) => levelFromXp(s.life.xp);

/** What each skill level gives. */
export const UNLOCKS = [
  { lv: 0, text: 'Market and limit orders' },
  { lv: 1, text: 'Volume bars, penny stocks' },
  { lv: 2, text: 'Moving average line, stop orders' },
  { lv: 3, text: 'Weekly options, part-time job' },
  { lv: 4, text: 'Margin and short selling' },
  { lv: 5, text: 'RSI strength meter' },
  { lv: 6, text: 'Blip Coin' },
  { lv: 7, text: 'News impact hints' },
  { lv: 8, text: 'Six months of daily chart history' },
  { lv: 9, text: 'Instant news' },
  { lv: 10, text: 'No slippage on big orders' },
];

/** @param {State} s @param {number} lv */
export const has = (s, lv) => skillLevel(s) >= lv;

/** @type {{id:string, label:string}[]} */
export const MILESTONES = [
  { id: 'first100', label: 'First $100 trading day' },
  { id: 'net10k', label: 'Net worth $10,000' },
  { id: 'year1', label: 'Richer after year one' },
  { id: 'quit', label: 'Quit the day job' },
  { id: 'net100k', label: 'Net worth $100,000' },
  { id: 'loft', label: 'Move into a loft' },
  { id: 'homeowner', label: 'Buy a home' },
  { id: 'boss', label: 'Own a business' },
  { id: 'topjob', label: 'Top of your career' },
  { id: 'married', label: 'Get married' },
  { id: 'jackpot', label: 'Win $10,000 gambling in a day' },
  { id: 'net1m', label: 'Millionaire' },
];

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
  done: 'Five years are up.',
  evicted: 'Evicted. Two missed rent payments.',
  bankrupt: 'Bankrupt. The debt got too big.',
  burnout: 'Burned out three times in one year.',
};

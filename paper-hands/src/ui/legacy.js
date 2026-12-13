// @ts-check
/**
 * Legacy bank (DESIGN §13.3): legacy points, perks bought for the next run, Hall of Fame.
 * Lives outside the run save in localStorage `ph.legacy.v1`.
 */
import { PERKS } from '../content/family.js';

const KEY = 'ph.legacy.v1';

/**
 * @typedef {{lp:number, next:Record<string, number>, hall:{gen:number, peak:number, net:number, reason:string, dreams:number, age:number, lp:number, day:number, cats?:string[]}[], banked:string[]}} Legacy
 */

/** @returns {Legacy} */
export function readLegacy() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (v && typeof v.lp === 'number') return { lp: v.lp, next: v.next || {}, hall: v.hall || [], banked: v.banked || [] };
  } catch { /* storage can be missing */ }
  return { lp: 0, next: {}, hall: [], banked: [] };
}

/** @param {Legacy} g */
function writeLegacy(g) {
  try { localStorage.setItem(KEY, JSON.stringify(g)); } catch { /* ignore */ }
}

/** Bank a finished run once: add its legacy points and a Hall of Fame row. @param {import('../sim/state.js').State} S */
export function bankRun(S) {
  const o = S.over;
  if (!o || o.lp === undefined) return;
  const g = readLegacy();
  const id = `${S.seed}:${o.day}`;
  if (g.banked.includes(id)) return;
  g.banked = [...g.banked.slice(-49), id];
  g.lp += o.lp;
  g.hall.push({ gen: o.gen || 1, peak: o.peak || o.net, net: o.net, reason: o.reason, dreams: o.dreams || 0, age: o.age || 0, lp: o.lp, day: o.day, cats: o.cats || [] });
  g.hall.sort((a, b) => b.peak - a.peak);
  g.hall = g.hall.slice(0, 50);
  writeLegacy(g);
}

/** Buy one rank of a perk for the next run. Returns an error or ''. @param {string} id */
export function buyPerk(id) {
  const p = PERKS.find((x) => x.id === id);
  if (!p) return 'Unknown perk';
  const g = readLegacy();
  const have = g.next[id] || 0;
  if (have >= p.max) return 'Maxed out';
  if (g.lp < p.cost) return 'Not enough legacy points';
  g.lp -= p.cost;
  g.next[id] = have + 1;
  writeLegacy(g);
  return '';
}

/** Refund the perks queued for the next run. */
export function refundPerks() {
  const g = readLegacy();
  for (const p of PERKS) g.lp += (g.next[p.id] || 0) * p.cost;
  g.next = {};
  writeLegacy(g);
}

/** Take the queued perks for a new run (they are spent). @returns {Record<string, number>} */
export function takePerks() {
  const g = readLegacy();
  const next = g.next;
  g.next = {};
  writeLegacy(g);
  return next;
}

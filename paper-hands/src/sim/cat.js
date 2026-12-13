// @ts-check
/**
 * Office cat (DESIGN §16.4). Small, honest effects: stress −1 a day, pets (−2, once a game hour,
 * up to −6 a day), trader poach risk −10%. Lives about 15 years. It costs food every month.
 */
import { T } from './tuning.js';
import { chance, pick, rand, randInt } from './rng.js';
import { CAT_NAMES, CAT_COATS } from '../content/empire.js';
import { msg, payBill, clampS, isWeekend } from './life.js';
import { cpx, addRep } from './progression.js';
import { queue } from './family.js';
import { execute } from './orders.js';
import { HOUR_TICKS } from './market.js';
import { stockIds } from './listings.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {{name:string, coat:string, born:number, mascot:boolean, petDay:number, petHour:number, pets:number, keys:number}} Cat */

/** A new cat with a random name and coat. @param {State} s */
function newCat(s) {
  const rs = s.rng.empire;
  return { name: pick(rs, CAT_NAMES), coat: pick(rs, CAT_COATS), born: s.day - randInt(rs, 3 * 365), mascot: false, petDay: -1, petHour: -1, pets: 0, keys: -1 };
}

/** Adopt a cat: free from the stray event, or $150 × CPI on a weekend. @param {State} s @param {boolean} stray */
export function adoptCat(s, stray) {
  if (s.cat) return 'You already have a cat';
  if (s.empire.office < 2) return 'Cats need an office (Home desk or better)';
  if (!stray) {
    if (!isWeekend(s)) return 'Adopt on a weekend';
    const c = cpx(s, T.CAT_ADOPT);
    if (c > s.bank) return 'Not enough in the bank';
    payBill(s, c, 'Cat adoption');
  }
  s.cat = newCat(s);
  msg(s, 'good', `Meet ${s.cat.name}, your office cat.`);
  return null;
}

/** Rename your cat. @param {State} s @param {string} name */
export function nameCat(s, name) {
  if (!s.cat) return 'No cat';
  const n = String(name || '').trim().slice(0, 14);
  if (!n) return 'Give it a name';
  s.cat.name = n;
  return null;
}

/** Pet the cat: stress −2, once per game hour, −6 a day at most. @param {State} s */
export function petCat(s) {
  const c = s.cat;
  if (!c) return 'No cat';
  const hour = s.phase === 'market' ? Math.floor(s.tick / HOUR_TICKS) : -2;
  if (c.petDay !== s.day) { c.petDay = s.day; c.pets = 0; c.petHour = -9; }
  if (c.keys >= 0) { c.keys = -1; msg(s, 'good', `You lift ${c.name} off the keyboard.`); }
  if (c.pets >= 3 || c.petHour === hour) return null;
  c.pets++;
  c.petHour = hour;
  s.life.stress = clampS(s, s.life.stress - 2);
  return null;
}

/** Each market tick: the cat may walk on your keyboard; miss the 4-tick window and a 1-share order goes in. @param {State} s */
export function catTick(s) {
  const c = s.cat;
  if (!c) return;
  if (c.keys >= 0) {
    if (s.tick < c.keys) return;
    c.keys = -1;
    const ids = stockIds(s).filter((id) => s.defs[id].unlock <= 0);
    if (!ids.length) return;
    const id = ids[randInt(s.rng.empire, ids.length)];
    const side = s.positions[id]?.qty > 0 && rand(s.rng.empire) < 0.5 ? 'sell' : 'buy';
    if (!execute(s, id, side, 1, { label: `${c.name} pressed a key: ` })) return;
    msg(s, 'info', `${c.name} walked off your keyboard.`);
    return;
  }
  // About once in 4 months of market days.
  if (s.tick > 2 && s.tick < T.MARKET_TICKS - 8 && rand(s.rng.empire) < 1 / (84 * T.MARKET_TICKS)) {
    c.keys = s.tick + 4;
    msg(s, 'bad', `${c.name} is walking on your keyboard! Tap the cat.`);
  }
}

/** Every day: stress −1 with a cat. @param {State} s */
export function catDay(s) {
  if (s.cat) s.life.stress = clampS(s, s.life.stress - 1);
}

/** Saturday: stray offers, cat events (~1 per 2 months), old age. @param {State} s */
export function catWeek(s) {
  const rs = s.rng.empire;
  const c = s.cat;
  if (!c) {
    if (s.empire.office >= 2 && s.day >= (s.flags.strayDay || 0)) {
      s.flags.strayDay = s.day + 91;
      queue(s, 'c_stray');
    }
    return;
  }
  if (s.day - c.born >= 15 * 365 + randInt(rs, 365)) {
    queue(s, 'c_bye', { name: c.name });
    return;
  }
  if (!chance(rs, 0.12)) return;
  const r = rand(rs);
  if (r < 0.35) queue(s, 'c_vet', { name: c.name, amt: cpx(s, 20000 + randInt(rs, 130001)) });
  else if (r < 0.8) queue(s, 'c_gift', { name: c.name });
  else if (s.empire.fund && !c.mascot) queue(s, 'c_mascot', { name: c.name });
  else queue(s, 'c_gift', { name: c.name });
}

/** Monthly food. @param {State} s */
export function catMonth(s) {
  if (s.cat) payBill(s, cpx(s, T.CAT_FOOD), `Food for ${s.cat.name}`);
}

/** Event choices. @param {State} s @param {string} act @param {{amt:number}} ev */
export function catAct(s, act, ev) {
  if (act === 'cAdopt') adoptCat(s, true);
  else if (act === 'cVet') payBill(s, ev.amt, 'Vet visit');
  else if (act === 'cMascot' && s.cat) { s.cat.mascot = true; addRep(s, 1); }
  else if (act === 'cBye' && s.cat) {
    s.dynasty.cats = [...(s.dynasty.cats || []), s.cat.name];
    s.cat = null;
    s.flags.strayDay = s.day + 30;
  }
}

/** Trader poach risk multiplier: "nobody leaves the cat". @param {State} s */
export const catLoyal = (s) => (s.cat ? 0.9 : 1);


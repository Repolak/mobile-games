// @ts-check
/** Life-event engine: roll one per evening, wait for a choice, apply effects. */
import { T } from './tuning.js';
import { chance, pickWeighted } from './rng.js';
import { LIFE_EVENTS } from '../content/lifeEvents.js';
import { FAMILY_EVENTS, KID_EVENTS } from '../content/family.js';
import { EMPIRE_EVENTS } from '../content/empire.js';
import { buildAct } from './empire.js';
import { capitalAct } from './capital.js';
import { catAct } from './cat.js';
import { famText, familyAct, kidTrait } from './family.js';
import { cpx } from './progression.js';
import { fmtUsd } from './life.js';
import { applyFx, scheduleTip, randomStock, nameOf, msg } from './life.js';

/** @typedef {import('./state.js').State} State */

const BUILD_ACTS = new Set(['eOverrun', 'eDelay', 'ePermitPay', 'ePermitWait', 'ePermitFavor']);
const CAT_ACTS = new Set(['cAdopt', 'cVet', 'cMascot', 'cBye']);
const CAPITAL_ACTS = new Set(['eBoardBack', 'eBoardDiv', 'eFlip', 'eKeep', 'eLetGo', 'eSnub']);

/** @param {string} id */
export const eventDef = (id) => /** @type {{id:string, text:string, choices:{label:string, fx:import('../content/life.js').Fx, act?:string, trait?:[string, number]}[]}|undefined} */ (
  LIFE_EVENTS.find((e) => e.id === id) || FAMILY_EVENTS.find((e) => e.id === id) || KID_EVENTS.find((e) => e.id === id) || EMPIRE_EVENTS.find((e) => e.id === id));

/** Maybe start an event. @param {State} s @param {boolean} weekend */
export function rollEvent(s, weekend) {
  s.pendingEvent = null;
  // Family events wait in a queue and come first, one an evening.
  if (s.queue.length) { s.pendingEvent = /** @type {any} */ (s.queue.shift()); return; }
  if (!chance(s.rng.life, weekend ? T.EVENT_CHANCE_WEEKEND : T.EVENT_CHANCE)) return;
  const weights = LIFE_EVENTS.map((e) => {
    if ((s.cooldowns[e.id] ?? -1) > s.day) return 0;
    if (e.when && !e.when(s)) return 0;
    return e.w;
  });
  const i = pickWeighted(s.rng.life, weights);
  if (i < 0) return;
  const e = LIFE_EVENTS[i];
  s.pendingEvent = { id: e.id, sym: e.text.includes('{sym}') ? randomStock(s) : null };
}

/** Event text with the stock filled in. @param {State} s */
export function eventText(s) {
  const p = s.pendingEvent;
  const e = p && eventDef(p.id);
  if (!p || !e) return '';
  return famText(s, p.sym ? e.text.replace('{sym}', `${nameOf(s, p.sym)} (${p.sym})`) : e.text, p);
}

/** Choice labels with names and amounts filled in; fixed dollar amounts follow CPI. @param {State} s */
export function eventChoices(s) {
  const p = s.pendingEvent;
  const e = p && eventDef(p.id);
  if (!p || !e) return [];
  const infl = (/** @type {string} */ t) => t.replace(/\$([\d,]+)/g, (_m, n) => fmtUsd(cpx(s, Number(n.replaceAll(',', '')) * 100)).replace(/\.00$/, ''));
  return e.choices.map((c) => famText(s, infl(c.label), p));
}

/**
 * Resolve the pending event. Returns an error or null.
 * @param {State} s @param {number} choice
 */
export function chooseEvent(s, choice) {
  const p = s.pendingEvent;
  const e = p && eventDef(p.id);
  if (!p || !e) return 'No event';
  const c = e.choices[choice];
  if (!c) return 'Bad choice';
  applyFx(s, c.fx.bank ? { ...c.fx, bank: cpx(s, c.fx.bank) } : c.fx, famText(s, c.label, p));
  const ev = { amt: p.amt || 0, kid: p.kid ?? -1, ref: p.ref || '' };
  if (c.act) {
    if (BUILD_ACTS.has(c.act)) buildAct(s, c.act, ev);
    else if (CAPITAL_ACTS.has(c.act)) capitalAct(s, c.act, ev);
    else if (CAT_ACTS.has(c.act)) catAct(s, c.act, ev);
    else familyAct(s, c.act, ev);
  }
  if (c.trait && ev.kid >= 0) kidTrait(s, ev.kid, c.trait[0], c.trait[1]);
  if (c.fx.tip && p.sym) {
    scheduleTip(s, p.sym, c.fx.tip);
    msg(s, 'info', `You keep an eye on ${p.sym}.`);
  }
  s.cooldowns[e.id] = s.day + T.EVENT_COOLDOWN;
  s.pendingEvent = null;
  return null;
}

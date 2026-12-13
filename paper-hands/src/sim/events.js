// @ts-check
/** Life-event engine: roll one per evening, wait for a choice, apply effects. */
import { T } from './tuning.js';
import { chance, pickWeighted } from './rng.js';
import { LIFE_EVENTS } from '../content/lifeEvents.js';
import { applyFx, scheduleTip, randomStock, nameOf, msg } from './life.js';

/** @typedef {import('./state.js').State} State */

/** @param {string} id */
export const eventDef = (id) => LIFE_EVENTS.find((e) => e.id === id);

/** Maybe start an event. @param {State} s @param {boolean} weekend */
export function rollEvent(s, weekend) {
  s.pendingEvent = null;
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
  return p.sym ? e.text.replace('{sym}', `${nameOf(s, p.sym)} (${p.sym})`) : e.text;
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
  applyFx(s, c.fx, c.label);
  if (c.fx.tip && p.sym) {
    scheduleTip(s, p.sym, c.fx.tip);
    msg(s, 'info', `You keep an eye on ${p.sym}.`);
  }
  s.cooldowns[e.id] = s.day + T.EVENT_COOLDOWN;
  s.pendingEvent = null;
  return null;
}

// @ts-check
/** News helpers: impact hints and the crisis banner (Market → News page). */
import { has } from '../../sim/progression.js';
import { esc } from '../fmt.js';
import { radar } from '../../sim/world.js';

/** @typedef {import('../../sim/state.js').State} State */
/** @typedef {import('../../sim/state.js').News} News */

/** Impact hint at skill 7+. @param {State} S @param {News} n */
export function newsHint(S, n) {
  if (!has(S, 7)) return '';
  const a = Math.abs(n.I);
  const size = a > 0.06 ? 'Big' : a > 0.025 ? 'Medium' : 'Small';
  return ` <em class="${n.I > 0 ? 'up' : 'down'}">${size} ${n.I > 0 ? '▲' : '▼'}</em>`;
}

const PHASE_NAME = { build: 'Building up', peak: 'At the peak', crash: 'Crashing', recovery: 'Recovering', quiet: 'Quiet' };

/** Crisis banner; with Crisis Radar (CS20) also the honest odds of the next phase. @param {State} S */
export function crisisHtml(S) {
  const r = radar(S);
  const odds = S.nodes.CS20;
  if (r.phase === 'quiet') {
    return odds ? `<div class="crisis-banner recovery small"><b>Crisis Radar:</b> quiet. ${Math.round(r.p * 100)}% chance a bubble starts this week.</div>` : '';
  }
  const next = { build: 'peak', peak: 'crash', crash: 'recovery', recovery: 'end' }[r.phase];
  return `<div class="crisis-banner ${r.phase}"><b>${esc(r.name)}</b> · ${PHASE_NAME[r.phase]} <span class="small muted">(${esc(r.tgt)} hit hardest)</span>
    ${odds ? `<br><span class="small">Radar: <b>${Math.round(r.p * 100)}%</b> chance of the ${next} within a week</span>` : ''}</div>`;
}

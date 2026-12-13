// @ts-check
import { applyCommand } from '../src/sim/commands.js';
import { advanceTick } from '../src/sim/day.js';

/** @typedef {import('../src/sim/state.js').State} State */

/**
 * Play whole days with a simple policy: work, rest in the evening, pick the last event choice.
 * @param {State} s
 * @param {number} days
 * @param {{onTick?: (s: State) => void, onMorning?: (s: State) => void}} [hooks]
 */
export function playDays(s, days, hooks = {}) {
  for (let i = 0; i < days && s.phase !== 'over'; i++) {
    if (s.phase === 'morning') {
      hooks.onMorning?.(s);
      applyCommand(s, { type: 'openMarket' });
    }
    while (s.phase === 'market') {
      hooks.onTick?.(s);
      advanceTick(s);
    }
    let guard = 0;
    while (s.phase === 'evening' && guard++ < 20) {
      if (s.pendingEvent) { applyCommand(s, { type: 'event', choice: 99 }); applyCommand(s, { type: 'event', choice: 1 }); applyCommand(s, { type: 'event', choice: 0 }); continue; }
      if (!applyCommand(s, { type: 'action', id: 'rest' }).ok) applyCommand(s, { type: 'sleep' });
    }
    if (s.phase === 'summary') applyCommand(s, { type: 'nextDay' });
  }
}

/** Every money field is an int. @param {State} s */
export function moneyIsInt(s) {
  const vals = [s.bank, s.cash, s.debt, ...s.transfers.map((t) => t.amt), ...Object.values(s.positions).flatMap((p) => [p.qty, p.cost]),
    ...Object.values(s.tickers).map((k) => k.px)];
  return vals.every(Number.isInteger);
}

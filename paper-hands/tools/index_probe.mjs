// @ts-check
/**
 * Index check: plays idle runs and reports the index fund's yearly return, plus how much of
 * each year the market spent in a crisis. Target (DESIGN §3): about +9% a year with dividends.
 *   node tools/index_probe.mjs --seeds 1-10 --years 5
 */
import { newGame } from '../src/sim/state.js';
import { applyCommand } from '../src/sim/commands.js';
import { advanceTick } from '../src/sim/day.js';

const args = process.argv.slice(2);
/** @param {string} k @param {string} d */
const arg = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const [s0, s1] = arg('seeds', '1-10').split('-').map(Number);
const years = Number(arg('years', '5'));

const rets = [];
for (let seed = s0; seed <= s1; seed++) {
  const s = newGame(seed);
  const p0 = s.tickers.MKT.px;
  let crisisDays = 0, crashes = 0, flashes = 0, last = '';
  while (s.phase !== 'over' && s.day < years * 365) {
    if (s.phase === 'morning') applyCommand(s, { type: 'openMarket' });
    while (s.phase === 'market') advanceTick(s);
    let g = 0;
    while (s.phase === 'evening' && g++ < 20) {
      if (s.pendingEvent) { applyCommand(s, { type: 'event', choice: 0 }); continue; }
      applyCommand(s, { type: 'sleep' });
    }
    if (s.phase === 'summary') applyCommand(s, { type: 'nextDay' });
    const cr = s.world.crisis;
    if (cr) { crisisDays++; if (cr.phase === 'crash' && last !== 'crash') crashes++; }
    last = cr ? cr.phase : '';
    flashes = s.world.flash ? flashes + 0 : flashes;
  }
  const r = Math.pow(s.tickers.MKT.px / p0, 1 / years) - 1;
  rets.push(r);
  console.log(`seed ${seed}: index ${(r * 100).toFixed(1)}%/yr · crisis ${(crisisDays / (years * 365) * 100).toFixed(0)}% of days · crashes ${crashes} · era ${s.world.era}`);
}
rets.sort((a, b) => a - b);
console.log(`median ${(rets[Math.floor(rets.length / 2)] * 100).toFixed(1)}%/yr, mean ${(rets.reduce((a, b) => a + b, 0) / rets.length * 100).toFixed(1)}%/yr`);

// @ts-check
/**
 * Volatility tuner (DESIGN §3.3, §18.4). Simulates market-only years and fits each class's noise
 * (sF, sD, sM; the index uses MKT_SIGMA and GAP_MKT) so the median absolute daily move hits
 * T.CLASS_TARGET. Prints the fitted constants; with --write it updates src/sim/tuning.js.
 *
 *   node tools/tune_vol.mjs [--rounds 4] [--seeds 8] [--days 400] [--write]
 *   node tools/tune_vol.mjs --check     (measure only)
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { T } from '../src/sim/tuning.js';
import { TICKERS, TICKER_IDS } from '../src/content/tickers.js';
import { newGame } from '../src/sim/state.js';
import { pregenHistory } from '../src/sim/day.js';

const args = process.argv.slice(2);
/** @param {string} k @param {string} d */
const arg = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const ROUNDS = args.includes('--check') ? 0 : Number(arg('rounds', '4'));
const SEEDS = Number(arg('seeds', '8'));
const DAYS = Number(arg('days', '400'));
const RET = args.includes('--returns');
T.D1_CAP = DAYS + 100;

const CLASSES = Object.keys(T.CLASS);

function measure() {
  /** @type {Record<string, number[]>} */
  const moves = Object.fromEntries(CLASSES.map((c) => [c, []]));
  /** @type {Record<string, number[]>} */
  const yearly = Object.fromEntries(CLASSES.map((c) => [c, []]));
  /** @type {Record<string, number[]>} */
  const gs = Object.fromEntries(CLASSES.map((c) => [c, []]));
  for (let seed = 1; seed <= SEEDS; seed++) {
    const s = newGame(1000 + seed);
    const start = s.tickers.MKT.d1.length;
    pregenHistory(s, DAYS);
    for (const id of TICKER_IDS) {
      const c = TICKERS[id];
      const d = s.tickers[id].d1.slice(start - 1);
      for (let i = 1; i < d.length; i++) moves[c.cls].push(Math.abs(d[i][3] / d[i - 1][3] - 1));
      // Average return over whole years (simple, not compounded daily moves).
      for (let i = 0; i + 252 < d.length; i += 252) {
        yearly[c.cls].push(d[i + 252][3] / d[i][3] - 1);
        gs[c.cls].push(c.g);
      }
    }
  }
  /** @type {Record<string, {median:number, p95:number, ret:number, g:number}>} */
  const out = {};
  for (const c of CLASSES) {
    const m = moves[c].sort((a, b) => a - b);
    if (!m.length) continue;
    const avg = (/** @type {number[]} */ a) => a.reduce((x, y) => x + y, 0) / a.length;
    out[c] = { median: m[m.length >> 1], p95: m[Math.floor(m.length * 0.95)], ret: yearly[c].length ? avg(yearly[c]) : NaN, g: gs[c].length ? avg(gs[c]) : NaN };
  }
  return out;
}

/** @param {Record<string, {median:number, p95:number, ret:number, g:number}>} r */
function show(r) {
  console.log('class    median  target  p95     avg ret/yr  g');
  for (const c of CLASSES) {
    if (!r[c]) continue;
    const x = r[c];
    console.log(`${c.padEnd(8)} ${(x.median * 100).toFixed(2).padStart(5)}%  ${(T.CLASS_TARGET[c] * 100).toFixed(1).padStart(5)}%  ${(x.p95 * 100).toFixed(1).padStart(5)}%  ${(x.ret * 100).toFixed(1).padStart(8)}%  ${(x.g * 100).toFixed(0)}%`);
  }
}

let r = measure();
show(r);
for (let round = 1; round <= ROUNDS; round++) {
  // The index sets the market factor; every other class rides on it, so fit the index first.
  const ki = T.CLASS_TARGET.index / r.index.median;
  T.MKT_SIGMA *= ki; T.GAP_MKT *= ki;
  for (const c of CLASSES) {
    if (c === 'index' || !r[c]) continue;
    const k = Math.min(2, Math.max(0.5, T.CLASS_TARGET[c] / r[c].median));
    const C = T.CLASS[c];
    C.sF *= k; C.sD *= k; C.sM *= k;
  }
  r = measure();
  console.log(`\nround ${round}`);
  show(r);
}

const r6 = (/** @type {number} */ x) => Number(x.toPrecision(3));
console.log(`\nMKT_SIGMA: ${r6(T.MKT_SIGMA)}, GAP_MKT: ${r6(T.GAP_MKT)}`);
for (const c of CLASSES) console.log(`${c}: sF ${r6(T.CLASS[c].sF)}, sD ${r6(T.CLASS[c].sD)}, sM ${r6(T.CLASS[c].sM)}`);

if (args.includes('--write') && ROUNDS > 0) {
  const p = new URL('../src/sim/tuning.js', import.meta.url);
  let src = readFileSync(p, 'utf8');
  src = src.replace(/MKT_SIGMA: [0-9.e-]+,/, `MKT_SIGMA: ${r6(T.MKT_SIGMA)},`).replace(/GAP_MKT: [0-9.e-]+,/, `GAP_MKT: ${r6(T.GAP_MKT)},`);
  for (const c of CLASSES) {
    const C = T.CLASS[c];
    src = src.replace(new RegExp(`(\\n    ${c}: \\{ )sF: [0-9.e-]+, sD: [0-9.e-]+, sM: [0-9.e-]+,`), `$1sF: ${r6(C.sF)}, sD: ${r6(C.sD)}, sM: ${r6(C.sM)},`);
  }
  writeFileSync(p, src);
  console.log('wrote src/sim/tuning.js');
}

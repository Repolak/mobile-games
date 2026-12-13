// @ts-check
/**
 * Honest forecasts (DESIGN §4.2). The crystal-ball tools read the hidden market state through noisy
 * estimates and turn them into odds with the same model that moves prices, so a stated 70% wins
 * 70% of the time.
 *
 * - `horizon` walks the price model backward over the next h ticks and returns the exact mean and
 *   variance of the log price change given the true state (linear model, so this is closed-form).
 * - `estimate` adds tool noise: hidden D and M are seen through noise n, then combined with the
 *   model's own prior (Bayes), so the posterior is honest at every noise level.
 * - Estimate noise is a pure hash of (seed, ticker, game hour): it changes every game hour, needs no
 *   RNG stream, and the value line can be drawn for past candles too.
 */
import { T } from './tuning.js';
import { defKey, allHours } from './listings.js';
import { isTradingDay } from './clock.js';

/** @typedef {import('../content/tickers.js').TickerDef} TickerDef */
import { VOL_CURVE, HOUR_TICKS, HOURS_PER_DAY, dailyDrift, newsVar, newsPerDay, hypePush } from './market.js';
import { worldPush, flashAt, absTick, phaseEndOn, crashRate, inTarget } from './world.js';
import { earningsIn } from './news.js';

/** @typedef {import('./state.js').State} State */

// ---------- Tool levels (skill tree nodes, DESIGN §9.2) ----------

/** Value line levels and their base noise (log sd). Level 0 = no Value tool. */
export const VALUE_NODES = ['CS3', 'CS6', 'CS13', 'CS18', 'CS21'];
export const VALUE_N = [0.12, 0.08, 0.04, 0.02, 0.01, 0];
export const CONE_NODES = ['CS7', 'CS11', 'CS16'];
export const ALERT_NODES = ['CS8', 'CS12', 'CS17'];
export const HYPE_NODES = ['CS9', 'CS14', 'CS25'];
/** Data feed noise multipliers: none, Basic, Pro, Terminal, Quant cloud (DESIGN §4.2). */
export const FEED_MULT = [1, 0.8, 0.65, 0.5, 0.35];

/** How many of a tool's nodes you own, in order. @param {State} s @param {string[]} nodes */
export function toolLevel(s, nodes) {
  let lv = 0;
  for (const n of nodes) { if (!s.nodes[n]) break; lv++; }
  return lv;
}

/** Estimate noise n (log sd of the true-value estimate) for your tools, feed and legacy perks. @param {State} s */
export function infoNoise(s) {
  const base = VALUE_N[toolLevel(s, VALUE_NODES)];
  const legacy = Math.max(0.6, 1 - 0.05 * (s.perks.sharp || 0));
  return base * FEED_MULT[s.gear.feed] * legacy;
}

/** Alerts use the same noise, sharper with Pattern Savant (CS22). @param {State} s */
export const alertNoise = (s) => infoNoise(s) * (s.nodes.CS22 ? 0.7 : 1);

// ---------- Time ----------

/** Ticks done today: 0 before the open, T.MARKET_TICKS after the close. @param {State} s */
export function ticksDone(s) {
  if (s.phase === 'market') return s.tick;
  // The open has run (overnight moves applied) but no tick yet: a trading-day morning.
  return s.tickers.MKT.m5.length === 0 ? 0 : T.MARKET_TICKS;
}

/** Game hour index of the estimates in force (changes each game hour). @param {State} s @param {number} t0 */
export const infoHour = (s, t0) => s.tradingDay * HOURS_PER_DAY + Math.min(HOURS_PER_DAY - 1, Math.floor(t0 / HOUR_TICKS));

// ---------- Hash noise ----------

/** @param {string} id */
function idHash(id) {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Uniform in (0,1) from integers. @param {number} a @param {number} b @param {number} c */
function hashU(a, b, c) {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35) ^ Math.imul(c + 0x27d4eb2f, 0x165667b1);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return ((h >>> 0) + 0.5) / 4294967296;
}

/** Standard normal from a hash. @param {number} a @param {number} b @param {number} c */
function hashN(a, b, c) {
  const u1 = hashU(a, b, c * 2);
  const u2 = hashU(a, b, c * 2 + 1);
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

const PHI = 0.8;
const PHI_LAGS = 10;
const PHI_NORM = Math.sqrt((1 - PHI * PHI) / (1 - PHI ** (2 * PHI_LAGS)));

/**
 * Estimate error N(0,1) for a ticker and channel at a game hour. Errors drift from hour to hour
 * (AR, φ = 0.8) so averaging old readings barely helps.
 * @param {number} seed @param {string} id @param {number} hour @param {number} ch 0 value, 1 flow, 2 earnings
 */
export function infoErr(seed, id, hour, ch) {
  const a = (seed ^ idHash(id)) >>> 0;
  let e = 0;
  let w = 1;
  for (let i = 0; i < PHI_LAGS; i++) { e += w * hashN(a, ch, (hour - i) * 4 + ch); w *= PHI; }
  return e * PHI_NORM;
}

// ---------- Model walk ----------

/** Standard normal CDF. @param {number} x */
export function ncdf(x) {
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const d = 0.3989422804014327 * Math.exp((-x * x) / 2);
  const p = d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return x > 0 ? 1 - p : p;
}

/** @param {TickerDef} c @param {string} regime */
function consts(c, regime) {
  const C = T.CLASS[c.cls];
  const vol = T.REGIME[regime].vol;
  const nr = newsPerDay(c);
  return {
    c, C, vol, vol2: vol * vol, a: 1 - C.kappa, rho: C.rho, p: C.perm,
    bm2: (c.beta * T.MKT_SIGMA) ** 2, gs2: (c.gamma * T.SECTOR_SIGMA) ** 2,
    nv: newsVar(C.news), intra: nr.intra / T.MARKET_TICKS, night: nr.night,
    macroRate: T.MACRO_PER_DAY / T.MARKET_TICKS, mv: newsVar(T.MACRO_SIGMA) * c.beta ** 2,
    gapM2: (c.beta * T.GAP_MKT * vol) ** 2, gapI2: (C.gap * 0.5 * vol) ** 2,
  };
}

/** @type {Map<string, {vD:number[], vM:number[], cDM:number[]}>} */
const PRIOR_CACHE = new Map();

/**
 * Model (stationary) variance of D and M, and their covariance, at each point of the day
 * (index = ticks done, 0…T.MARKET_TICKS). The prior the estimates are combined with.
 * @param {TickerDef} c @param {string} regime
 */
export function priors(c, regime) {
  const key = `${defKey(c)}|${regime}`;
  const hit = PRIOR_CACHE.get(key);
  if (hit) return hit;
  const k = consts(c, regime);
  const Pm = T.MKT_PERM, Ps = T.SECTOR_PERM;
  let vD = 0, vM = 0, cDM = 0;
  /** @type {{vD:number[], vM:number[], cDM:number[]}} */
  const out = { vD: [], vM: [], cDM: [] };
  for (let day = 0; day < 14; day++) {
    // Overnight (openDay)
    vD = vD * k.a ** 60 + k.gapI2 + k.gapM2 * (1 - Pm) ** 2 + k.night * k.nv * (1 - k.p) ** 2;
    cDM *= k.a ** 30 * 0.5;
    vM *= 0.25;
    if (day === 13) { out.vD.push(vD); out.vM.push(vM); out.cDM.push(cDM); }
    for (let t = 0; t < T.MARKET_TICKS; t++) {
      const sc2 = k.vol2 * VOL_CURVE[t] ** 2;
      const vMn = k.rho * k.rho * vM + k.C.sM ** 2 * sc2;
      const cPrev = k.rho * cDM;
      vD = k.a * k.a * vD + vMn + 2 * k.a * cPrev + sc2 * (k.C.sD ** 2 + k.bm2 * (1 - Pm) ** 2 + k.gs2 * (1 - Ps) ** 2)
        + k.intra * k.nv * (1 - k.p) ** 2 + k.macroRate * k.mv * (1 - Pm) ** 2;
      cDM = k.a * cPrev + vMn;
      vM = vMn;
      if (day === 13) { out.vD.push(vD); out.vM.push(vM); out.cDM.push(cDM); }
    }
  }
  PRIOR_CACHE.set(key, out);
  return out;
}

/**
 * @typedef {Object} Horizon
 * @property {number} mu   mean log change from the known parts (drift, pending news, squeeze, hype)
 * @property {number} v    variance from future smooth shocks (given the true state)
 * @property {number} vJ   variance from future news jumps
 * @property {number} lam  expected number of news jumps
 * @property {number} gD   sensitivity of the change to today's D (already minus 1)
 * @property {number} gM   sensitivity to today's M
 * @property {number} gE   sensitivity to the next earnings surprise eI
 */

/**
 * Walk the model over the next h ticks (nights included, not counted). Exact for this linear model,
 * apart from news jumps being heavier-tailed than a normal.
 * @param {State} s @param {string} id @param {number} t0 ticks done today @param {number} h
 * @returns {Horizon}
 */
export function horizon(s, id, t0, h) {
  const k = consts(s.defs[id], s.market.regime);
  const tk = s.tickers[id];
  const Pm = T.MKT_PERM, Ps = T.SECTOR_PERM;
  const reg = T.REGIME[s.market.regime];
  // Forward schedule: tick indexes, with -d for the night before day d.
  /** @type {number[]} */
  const seq = [];
  let t = t0, day = 0;
  for (let j = 0; j < h; j++) {
    if (t >= T.MARKET_TICKS) { day++; seq.push(-day); t = 0; }
    seq.push(t++);
  }
  // Coins and futures step once after each close and once per weekend day or holiday.
  const steps = allHours(k.c) ? nightSteps(s, day) : null;
  // Known future inputs, forward in time: pending news, squeeze, hype push, earnings leak.
  const eIn = earningsIn(s, id);
  const hasE = s.defs[id].earnMult > 0 && eIn >= 0;
  // Leak days run from EARN_LEAD days before earnings, unless the surprise is drawn on the day itself (new game).
  const noLeak = tk.eI === null && eIn <= T.EARN_LEAD;
  const totalLeak = hasE && !noLeak ? T.EARN_LEAD : 0;
  /** @param {number} d future day */
  const leaks = (d) => hasE && !noLeak && eIn - d >= 1 && eIn - d <= T.EARN_LEAD;
  const n = seq.length;
  const pushD = new Float64Array(n); // known additions to D at each step
  const pushM = new Float64Array(n); // known additions to M
  const pushF = new Float64Array(n); // known additions to lf
  const eF = new Float64Array(n);    // coefficient of eI added to lf
  const eSplit = new Float64Array(n); // coefficient of eI delivered as news (split perm/temp)
  let pool = tk.pool, mpool = s.market.pool;
  let sq = tk.sq ? { ...tk.sq } : null;
  let H = tk.H;
  let d = 0;
  // World: era tilt and crisis phase (assumed to hold over the horizon), and a flash crash once it has begun.
  const wp = worldPush(s, id);
  const beta = s.defs[id].beta;
  const now = absTick(s);
  for (let j = 0; j < n; j++) {
    const st = seq[j];
    if (st < 0) {
      d = -st;
      pushF[j] += dailyDrift(s.defs[id]) + pool * k.p + s.defs[id].beta * mpool * Pm;
      pushD[j] += pool * (1 - k.p) + s.defs[id].beta * mpool * (1 - Pm);
      pool = 0; mpool = 0;
      H *= T.HYPE_DECAY_HOUR ** 17.5;
      if (hasE && eIn === d) eSplit[j] += 1 - T.EARN_LEAK * totalLeak;
      continue;
    }
    const sh = pool * T.SHOCK_RATE; pool -= sh;
    const ms = mpool * T.SHOCK_RATE * s.defs[id].beta; mpool -= mpool * T.SHOCK_RATE;
    pushF[j] += sh * k.p + ms * Pm + reg.drift * s.defs[id].beta * Pm + wp.f + beta * flashAt(s, (s.tradingDay + d) * T.MARKET_TICKS + st, now);
    pushD[j] += sh * (1 - k.p) + ms * (1 - Pm) + reg.drift * s.defs[id].beta * (1 - Pm) + wp.d;
    pushM[j] += hypePush(H, k.C.sM, k.vol);
    if (st % HOUR_TICKS === HOUR_TICKS - 1) H = H * T.HYPE_DECAY_HOUR + T.HYPE_BASE_HOUR;
    if (sq) {
      const x = sq.left / sq.n;
      pushD[j] += x; sq.left -= x; sq.n--;
      if (sq.n <= 0) sq = sq.up ? { up: false, left: -sq.tot * sq.dump, n: T.MARKET_TICKS, tot: sq.tot, dump: sq.dump } : null;
    }
    if (d === 0 ? hasE && tk.run !== 0 : leaks(d)) eF[j] += T.EARN_LEAK / T.MARKET_TICKS;
  }
  // Backward: G = ∂lnP_end/∂D, K = ∂lnP_end/∂M after each step.
  let G = 1, K = 0, v = 0, vJ = 0, lam = 0, mu = 0, gE = 0;
  for (let j = n - 1; j >= 0; j--) {
    const st = seq[j];
    if (st < 0) {
      const m = steps ? steps[-st - 1] : 1;
      vJ += k.night * k.nv * (k.p + (1 - k.p) * G) ** 2;
      lam += k.night;
      mu += pushF[j] + pushD[j] * G;
      gE += eSplit[j] * (k.p + (1 - k.p) * G);
      for (let i = 0; i < m; i++) {
        const fm = Pm + (1 - Pm) * G;
        v += k.gapM2 * fm * fm + k.gapI2 * (1 + G * G);
        G *= k.a ** 30;
        K *= 0.5;
      }
      continue;
    }
    const sc2 = k.vol2 * VOL_CURVE[st] ** 2;
    const fm = Pm + (1 - Pm) * G;
    const fs = Ps + (1 - Ps) * G;
    const fn = k.p + (1 - k.p) * G;
    v += sc2 * (k.C.sF ** 2 + k.C.sD ** 2 * G * G + k.C.sM ** 2 * (G + K) ** 2 + k.bm2 * fm * fm + k.gs2 * fs * fs);
    vJ += k.intra * k.nv * fn * fn + k.macroRate * k.mv * fm * fm;
    lam += k.intra + (k.mv > 0 ? k.macroRate : 0);
    mu += pushF[j] + pushD[j] * G + pushM[j] * (G + K);
    gE += eF[j];
    const Gn = k.a * G;
    K = k.rho * (G + K);
    G = Gn;
  }
  return { mu, v, vJ, lam, gD: G - 1, gM: K, gE };
}

/**
 * Off-hours steps before each of the next `nights` trading days, for coins and futures.
 * The step after today's close is still to come while today's session hasn't closed.
 * @param {State} s @param {number} nights
 */
export function nightSteps(s, nights) {
  /** @type {number[]} */
  const out = [];
  const open = isTradingDay(s.day) && (s.phase === 'market' || s.phase === 'morning');
  let day = s.day;
  for (let n = 0; n < nights; n++) {
    let m = n === 0 ? (open ? 1 : 0) : 1;
    day++;
    while (!isTradingDay(day)) { m++; day++; }
    out.push(m);
  }
  return out;
}

// ---------- Estimates ----------

/**
 * @typedef {Object} Estimate
 * @property {number} lnP log price now
 * @property {number} D  posterior mean of D (price minus true value, log)
 * @property {number} M  posterior mean of flow M
 * @property {number} vD posterior variance of D
 * @property {number} vM posterior variance of M
 * @property {number} cDM posterior covariance
 * @property {number} sdD prior sd of D (how big swings get)
 * @property {number} sdM prior sd of M
 * @property {number} eI posterior mean of the next earnings surprise
 * @property {number} veI its variance
 * @property {number} pBeat P(next earnings surprise > 0)
 */

/**
 * What your tools see. n = noise of the value estimate (log sd). Flow and earnings are seen with
 * noise scaled from n (n = 4% sees each about as well as its own spread).
 * @param {State} s @param {string} id @param {number} n @param {number} t0 @returns {Estimate}
 */
export function estimate(s, id, n, t0) {
  const tk = s.tickers[id];
  const pr = priors(s.defs[id], s.market.regime);
  const pD = pr.vD[t0], pM = pr.vM[t0], pc = pr.cDM[t0];
  const hr = infoHour(s, t0);
  const nM = (n / 0.04) * Math.sqrt(pM);
  // Raw readings: D̂ = D − n·e (the value line is lf + n·e), M̂ = M + nM·e.
  const yD = tk.D - n * infoErr(s.seed, id, hr, 0);
  const yM = tk.M + nM * infoErr(s.seed, id, hr, 1);
  // Bayes with prior N(0, Σ), Σ = [[pD, pc], [pc, pM]], noise R = diag(n², nM²).
  const a = pD + n * n, b = pc, d = pM + nM * nM;
  const det = a * d - b * b;
  const i00 = d / det, i01 = -b / det, i11 = a / det;
  // K = Σ·(Σ+R)^-1
  const k00 = pD * i00 + pc * i01, k01 = pD * i01 + pc * i11;
  const k10 = pc * i00 + pM * i01, k11 = pc * i01 + pM * i11;
  const D = k00 * yD + k01 * yM;
  const M = k10 * yD + k11 * yM;
  const vD = pD - (k00 * pD + k01 * pc);
  const cDM = pc - (k00 * pc + k01 * pM);
  const vM = pM - (k10 * pc + k11 * pM);
  // Earnings surprise
  const c = s.defs[id];
  let eI = 0, veI = 0, pBeat = 0.5;
  if (c.earnMult > 0) {
    const sig = T.CLASS[c.cls].earn * c.earnMult;
    if (tk.eI === null) { eI = T.EARN_BIAS; veI = sig * sig; }
    else ({ eI, veI } = earnRead(s, id, tk.eI, sig, (n / 0.04) * sig, hr));
    pBeat = veI > 0 ? 1 - ncdf(-eI / Math.sqrt(veI)) : eI > 0 ? 1 : 0;
  }
  return { lnP: Math.log(tk.px), D, M, vD: Math.max(0, vD), vM: Math.max(0, vM), cDM, sdD: Math.sqrt(pD), sdM: Math.sqrt(pM), eI, veI, pBeat };
}

/**
 * @typedef {Object} Forecast log price change over the horizon: a mix of "no news" and "news" normals
 * @property {number} mu  mean
 * @property {number} sd  overall sd
 * @property {number} w0  chance of no news jump
 * @property {number} sd0 sd without a jump
 * @property {number} sd1 sd with a jump
 */

/** @type {Map<string, {eI:number, veI:number}>} */
const EARN_CACHE = new Map();

/**
 * Earnings read: every hourly reading since the surprise was decided, combined (the noise drifts
 * hour to hour, so each new hour adds a little). Using all readings keeps alerts honest even
 * though they fire on the first good-looking hour.
 * @param {State} s @param {string} id @param {number} eI true surprise @param {number} sig prior sd
 * @param {number} nE reading noise @param {number} hr current game hour
 */
function earnRead(s, id, eI, sig, nE, hr) {
  const key = `${s.seed}|${id}|${hr}|${nE}|${eI}`;
  const hit = EARN_CACHE.get(key);
  if (hit) return hit;
  let out;
  if (nE <= 0) out = { eI, veI: 0 };
  else {
    const eIn = earningsIn(s, id);
    const first = (s.tradingDay - (T.EARN_LEAD - eIn)) * HOURS_PER_DAY;
    // Precision-weighted: first reading, then each new hour's innovation (y_t − φ·y_{t−1}).
    let prec = 1 / (sig * sig);
    let sum = T.EARN_BIAS * prec;
    let prev = 0;
    for (let t = first; t <= hr; t++) {
      const y = eI + nE * infoErr(s.seed, id, t, 2);
      if (t === first) { const p = 1 / (nE * nE); prec += p; sum += y * p; }
      else {
        const x = (y - PHI * prev) / (1 - PHI);
        const p = (1 - PHI) ** 2 / (nE * nE * (1 - PHI * PHI));
        prec += p; sum += x * p;
      }
      prev = y;
    }
    out = { eI: sum / prec, veI: 1 / prec };
  }
  if (EARN_CACHE.size > 5000) EARN_CACHE.clear();
  EARN_CACHE.set(key, out);
  return out;
}

/**
 * Forecast of the log price change over h ticks, from your estimates.
 * @param {State} s @param {string} id @param {number} h @param {Estimate} e @param {number} t0
 * @returns {Forecast}
 */
export function forecast(s, id, h, e, t0) {
  const z = horizon(s, id, t0, h);
  const mu = z.mu + z.gD * e.D + z.gM * e.M + z.gE * e.eI;
  const v0 = Math.max(1e-12, z.v + z.gD * z.gD * e.vD + 2 * z.gD * z.gM * e.cDM + z.gM * z.gM * e.vM + z.gE * z.gE * e.veI);
  const w0 = Math.exp(-z.lam);
  const v1 = w0 < 1 ? v0 + z.vJ / (1 - w0) : v0;
  return { mu, sd: Math.sqrt(v0 + z.vJ), w0, sd0: Math.sqrt(v0), sd1: Math.sqrt(v1) };
}

/** P(log change ≤ x). @param {Forecast} f @param {number} x */
export const fcdf = (f, x) => f.w0 * ncdf((x - f.mu) / f.sd0) + (1 - f.w0) * ncdf((x - f.mu) / f.sd1);

/** Log change at probability q (inverse of fcdf). @param {Forecast} f @param {number} q */
export function finv(f, q) {
  let lo = f.mu - 8 * f.sd1, hi = f.mu + 8 * f.sd1;
  for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if (fcdf(f, m) < q) lo = m; else hi = m; }
  return (lo + hi) / 2;
}

/** @type {Map<string, number>} */
const VAR_CACHE = new Map();
/**
 * True model variance of the log change over `days` trading days from now (no estimate error).
 * Depends only on regime, time of day and horizon, so it is cached. Used by options.
 * @param {State} s @param {string} id @param {number} days @param {number} t0
 */
export function modelVar(s, id, days, t0) {
  const h = Math.max(1, Math.round(days * T.MARKET_TICKS));
  const key = `${defKey(s.defs[id])}|${s.market.regime}|${t0}|${h}`;
  let v = VAR_CACHE.get(key);
  if (v === undefined) {
    if (VAR_CACHE.size > 20000) VAR_CACHE.clear();
    v = horizon(s, id, t0, h).v;
    VAR_CACHE.set(key, v);
  }
  return v;
}

/**
 * Chance the price ends at or beyond `target` (cents) after h ticks: above for target ≥ now, else below.
 * @param {State} s @param {string} id @param {number} h @param {number} target @param {Estimate} e @param {number} t0
 */
export function chanceBeyond(s, id, h, target, e, t0) {
  const f = forecast(s, id, h, e, t0);
  const c = fcdf(f, Math.log(target) - e.lnP);
  return target >= s.tickers[id].px ? 1 - c : c;
}

/** Price (cents) at the z-score's probability of the forecast (z = 0.674 → 75th percentile). @param {number} lnP @param {Forecast} f @param {number} z */
export const quantile = (lnP, f, z) => Math.max(1, Math.round(Math.exp(lnP + finv(f, ncdf(z)))));

// ---------- Tools ----------

/** Cone horizons and bands per level (DESIGN §4.4). */
export const CONE = [
  { h: [], z: [] },
  { h: [HOUR_TICKS], z: [0.674] },
  { h: [HOUR_TICKS, T.MARKET_TICKS], z: [0.674, 1.2816] },
  { h: [HOUR_TICKS, T.MARKET_TICKS, T.MARKET_TICKS * 5], z: [0.674, 1.2816, 1.96] },
];

/**
 * Swing cone for a ticker at your level: for each horizon, the price band edges for each band.
 * @param {State} s @param {string} id
 * @returns {{h:number, mid:number, bands:{z:number, lo:number, hi:number}[]}[]}
 */
export function cone(s, id) {
  const lv = toolLevel(s, CONE_NODES);
  if (!lv) return [];
  const t0 = ticksDone(s);
  const e = estimate(s, id, infoNoise(s), t0);
  return CONE[lv].h.map((h) => {
    const f = forecast(s, id, h, e, t0);
    return { h, mid: quantile(e.lnP, f, 0), bands: CONE[lv].z.map((z) => ({ z, lo: quantile(e.lnP, f, -z), hi: quantile(e.lnP, f, z) })) };
  });
}

/**
 * One point of the value line: the posterior true value (cents) and its ±1 sd band, from a past
 * candle's close and true value. Same noise and prior as the live estimate.
 * @param {State} s @param {string} id @param {number} close cents @param {number} lf true value (log)
 * @param {number} hour game hour of the reading @param {number} t0 time of day (ticks done) for the prior
 */
export function valuePoint(s, id, close, lf, hour, t0) {
  const n = infoNoise(s);
  const pD = priors(s.defs[id], s.market.regime).vD[t0];
  const lnP = Math.log(close);
  const y = lnP - lf - n * infoErr(s.seed, id, hour, 0);
  const w = pD / (pD + n * n);
  const D = w * y;
  const sd = Math.sqrt(w * n * n);
  return { v: Math.round(Math.exp(lnP - D)), lo: Math.round(Math.exp(lnP - D - sd)), hi: Math.round(Math.exp(lnP - D + sd)) };
}

/** The live value estimate (cents) and its ±1 sd band. @param {State} s @param {string} id */
export function valueNow(s, id) {
  const t0 = ticksDone(s);
  const e = estimate(s, id, infoNoise(s), t0);
  const sd = Math.sqrt(e.vD);
  return { v: Math.round(Math.exp(e.lnP - e.D)), lo: Math.round(Math.exp(e.lnP - e.D - sd)), hi: Math.round(Math.exp(e.lnP - e.D + sd)), e };
}

/** Hype reading (DESIGN §4.6). @param {State} s @param {string} id */
export function hype(s, id) {
  const k = s.tickers[id];
  const lv = toolLevel(s, HYPE_NODES);
  const word = k.H >= 65 ? 'Hot' : k.H >= 35 ? 'Warm' : 'Cold';
  const risk = k.SI > T.SQ_SI && k.H > 60 ? 'High' : k.SI > 0.14 && k.H > 45 ? 'Med' : 'Low';
  return { lv, H: Math.round(k.H), word, SI: k.SI, risk };
}

// ---------- Setup alerts (DESIGN §4.5) ----------

/** Alert target move as a share of the class's typical day, by horizon in days. */
const ALERT_SCALE = { 1: 0.5, 3: 0.8, 5: 1 };
export const ALERT_MIN_P = 0.55;

/**
 * @typedef {Object} Alert
 * @property {string} sym
 * @property {string} setup
 * @property {1|-1} dir long or short
 * @property {number} h horizon (ticks)
 * @property {number} tgt target price (cents)
 * @property {number} p honest chance of reaching the target by the horizon
 */

export const SETUPS = {
  dip: { name: 'Dip bounce', lv: 1 },
  hot: { name: 'Overcooked', lv: 1 },
  breakout: { name: 'Breakout', lv: 2 },
  breakdown: { name: 'Breakdown', lv: 2 },
  runup: { name: 'Earnings run-up', lv: 2 },
};

/**
 * Setups forming on one ticker right now, at your alert level, with honest odds.
 * @param {State} s @param {string} id @param {number} lv alert level @param {number} n noise @param {number} t0
 * @returns {Alert[]}
 */
export function setupsFor(s, id, lv, n, t0) {
  if (lv <= 0) return [];
  const c = s.defs[id];
  const tk = s.tickers[id];
  const e = estimate(s, id, n, t0);
  const day = T.MARKET_TICKS;
  const move = (days) => T.CLASS_TARGET[c.cls] * ALERT_SCALE[/** @type {1|3|5} */ (days)];
  /** @type {Alert[]} */
  const out = [];
  /** @param {string} setup @param {1|-1} dir @param {number} h @param {number} x */
  const add = (setup, dir, h, x) => {
    const tgt = Math.max(1, Math.round(tk.px * (1 + dir * x)));
    const p = chanceBeyond(s, id, h, tgt, e, t0);
    if (p >= ALERT_MIN_P) out.push({ sym: id, setup, dir, h, tgt, p });
  };
  if (e.D < -1.5 * e.sdD) add('dip', 1, day, move(1));
  if (e.D > 1.5 * e.sdD) add('hot', -1, day, move(1));
  if (lv >= 2) {
    const d1 = tk.d1.slice(-3);
    const hi3 = Math.max(tk.h, ...d1.map((b) => b[1]));
    const lo3 = Math.min(tk.l, ...d1.map((b) => b[2]));
    if (e.M > 1.2 * e.sdM && tk.px >= hi3) add('breakout', 1, day, move(1));
    if (e.M < -1.2 * e.sdM && tk.px <= lo3) add('breakdown', -1, day, move(1));
    const eIn = earningsIn(s, id);
    if (c.earnMult > 0 && eIn >= 1 && eIn <= T.EARN_LEAD) {
      const h = (eIn - 1) * day + (day - t0) + HOUR_TICKS;
      if (e.pBeat > 0.5) add('runup', 1, h, move(1));
    }
  }
  // Crash warning (CS20): a crisis at its peak; short the target over a week. The odds mix every
  // morning the crash could start on (honest phase-length odds) with the crash's average fall.
  const cr = s.world.crisis;
  if (s.nodes.CS20 && cr && cr.phase === 'peak' && inTarget(c, cr.tgt)) {
    const h = 5 * day;
    const tgt = Math.max(1, Math.round(tk.px * (1 - move(5))));
    const f = forecast(s, id, h, e, t0);
    const x = Math.log(tgt) - e.lnP;
    const rate = crashRate(s, id);
    let p = 0, left = 1;
    for (let kk = 1; kk <= 5; kk++) {
      const q = phaseEndOn(cr, kk);
      left -= q;
      p += q * fcdf({ ...f, mu: f.mu - rate * ((5 - kk) * day + t0) }, x);
    }
    p += left * fcdf(f, x);
    if (p >= ALERT_MIN_P) out.push({ sym: id, setup: 'crash', dir: -1, h, tgt, p });
  }
  return out;
}

/** All setups across tickers you can trade, best odds first. @param {State} s */
export function scan(s) {
  const lv = toolLevel(s, ALERT_NODES);
  if (!lv) return [];
  const t0 = ticksDone(s);
  const n = alertNoise(s);
  /** @type {Alert[]} */
  const out = [];
  for (const id of s.ids) out.push(...setupsFor(s, id, lv, n, t0));
  return out.sort((a, b) => b.p - a.p);
}

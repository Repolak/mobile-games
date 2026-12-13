// @ts-check
/**
 * The world around the market (DESIGN §6, §7): crisis arcs, flash crashes, world events,
 * eras and inflation. Prices feel them through `worldPush` (each market tick) and pools.
 */
import { T } from './tuning.js';
import { rand, normal, randInt, pick } from './rng.js';
import { dateOf } from './clock.js';
import { listTicker } from './corporate.js';
import { THEMES, WORLD_EVENTS, ERAS, ERA_HEAD } from '../content/world.js';
import { msg, clampS } from './life.js';
import { netWorth, longMV, shortMV } from './portfolio.js';
import { gainXp } from './progression.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {import('../content/tickers.js').TickerDef} TickerDef */
/** @typedef {'build'|'peak'|'crash'|'recovery'} Phase */

/**
 * @typedef {Object} Crisis
 * @property {string} theme theme id @property {string} name @property {string} tgt sector or class hit hardest
 * @property {Phase} phase @property {number} day trading days done in this phase @property {number} len this phase's length
 * @property {number} sDrop target log drop over the crash @property {number} mDrop market log drop over the crash
 * @property {number} nw0 net worth when the crash began
 */

/**
 * @typedef {Object} Flash
 * @property {number} at absolute market tick it starts @property {number} drop log drop (β = 1)
 * @property {number} rec share of the drop won back over FLASH_REC_DAYS
 */

/**
 * @typedef {Object} World
 * @property {number} cpi price level (1 at start) @property {number} infl this year's inflation
 * @property {number} era era index (0 = Y1–10)
 * @property {Crisis|null} crisis @property {number} lastEnd trading day the last arc ended
 * @property {number} arcs arcs finished
 * @property {Flash|null} flash
 * @property {{day:number, text:string}[]} events recent world events
 */

/** @returns {World} */
export function newWorld() {
  return { cpi: 1, infl: T.INFL_MU, era: 0, crisis: null, lastEnd: -T.CRISIS_GAP_DAYS, arcs: 0, flash: null, events: [] };
}

const PHASES = /** @type {Phase[]} */ (['build', 'peak', 'crash', 'recovery']);
const DAY = T.MARKET_TICKS;
const perTick = (/** @type {number} */ g) => Math.log(1 + g) / 252 / DAY;

/** @param {number[]} r @param {number} u */
const span = (r, u) => r[0] + (r[1] - r[0]) * u;

/** Is this ticker in the crisis target (a sector or a class)? @param {TickerDef} c @param {string} tgt */
export const inTarget = (c, tgt) => c.sector === tgt || c.cls === tgt;

/** The era for a game year (1-based), with its display name. @param {number} era */
export function eraOf(era) {
  const e = ERAS[era % ERAS.length];
  const neo = Math.floor(era / ERAS.length);
  return { ...e, name: neo ? `${'Neo-'.repeat(neo)}${e.name.replace(/^The /, '')}` : e.name };
}

/** Absolute market tick. @param {State} s */
export const absTick = (s) => s.tradingDay * DAY + s.tick;

// ---------- Price effects ----------

/**
 * Extra log moves per market tick for a ticker from the world: era tilt and the crisis phase.
 * `f` goes into true value, `d` into the swing D. Forecasts use the same numbers.
 * @param {State} s @param {string} id @returns {{f:number, d:number}}
 */
export function worldPush(s, id) {
  const c = s.defs[id];
  const w = s.world;
  let f = 0, d = 0;
  const era = eraOf(w.era);
  if (era.hot.includes(c.sector)) f += perTick(T.ERA_HOT_G);
  else if (era.fade.includes(c.sector)) f += perTick(T.ERA_FADE_G);
  const cr = w.crisis;
  if (cr) {
    const hit = inTarget(c, cr.tgt);
    if (cr.phase === 'build' && hit) f += perTick(T.CRISIS_BUILD_G);
    else if (cr.phase === 'peak' && hit) d += T.CLASS[c.cls].kappa * T.CRISIS_PEAK_Z * (T.CLASS_TARGET[c.cls] / 0.6745);
    else if (cr.phase === 'crash') f -= ((hit ? cr.sDrop : 0) + c.beta * cr.mDrop) / (cr.len * DAY);
    else if (cr.phase === 'recovery') f += (c.beta * cr.mDrop * T.CRISIS_REC_SHARE) / (cr.len * DAY) + (hit ? perTick(T.CRISIS_REC_SEC_G) : 0);
  }
  return { f, d };
}

/**
 * Market move (β = 1, log) a flash crash makes at an absolute tick. Before it starts it is
 * unknown, so forecasts pass `known` = the current tick.
 * @param {State} s @param {number} at @param {number} [known]
 */
export function flashAt(s, at, known = Infinity) {
  const fl = s.world.flash;
  if (!fl || known < fl.at) return 0;
  const i = at - fl.at;
  if (i < 0) return 0;
  if (i < T.FLASH_TICKS) return -fl.drop / T.FLASH_TICKS;
  const recTicks = T.FLASH_REC_DAYS * DAY;
  if (i < T.FLASH_TICKS + recTicks) return (fl.drop * fl.rec) / recTicks;
  return 0;
}

/** Each market tick, before prices move: the flash crash starts on time. @param {State} s */
export function worldTick(s) {
  const fl = s.world.flash;
  if (!fl) return;
  const now = absTick(s);
  if (now === fl.at) {
    headline(s, 'FLASH CRASH: the market drops in minutes as sell orders flood in', 'crisis');
    s.moments.push({ kind: 'flash', id: String(fl.at) });
    msg(s, 'bad', 'Flash crash! The whole market is falling fast.');
  }
  if (now > fl.at + T.FLASH_TICKS + T.FLASH_REC_DAYS * DAY) s.world.flash = null;
}

// ---------- Daily ----------

/** @param {State} s @param {string} text @param {string} kind */
function headline(s, text, kind) {
  s.news.push({ id: s.nextId++, day: s.day, tick: s.tick, vis: -1, sym: null, text, I: 0, kind });
  if (s.news.length > T.NEWS_CAP) s.news.splice(0, s.news.length - T.NEWS_CAP);
}

/** @param {State} s @param {Phase} phase */
function phaseLen(s, phase) {
  const [a, b] = T.CRISIS_LEN[phase];
  return a + randInt(s.rng.market, b - a + 1);
}

/** Pick a crisis theme: the era's hot sectors twice as likely, no repeat of the last one. @param {State} s */
function pickTheme(s) {
  const hot = eraOf(s.world.era).hot;
  const last = s.world.crisis?.theme;
  const pool = THEMES.filter((t) => t.id !== last);
  const wts = pool.map((t) => (hot.includes(t.tgt) ? 2 : 1));
  let u = rand(s.rng.market) * wts.reduce((a, b) => a + b, 0);
  for (let i = 0; i < pool.length; i++) { u -= wts[i]; if (u < 0) return pool[i]; }
  return pool[pool.length - 1];
}

/** @param {State} s @param {Crisis} cr */
function announce(s, cr) {
  const th = THEMES.find((t) => t.id === cr.theme);
  if (th) headline(s, th.head[cr.phase], 'crisis');
}

/**
 * Each trading morning, after the regime step: start, advance and apply crisis arcs; plan a
 * flash crash. Overrides the regime while an arc runs.
 * @param {State} s
 */
export function crisisDay(s) {
  const w = s.world;
  const rs = s.rng.market;
  if (!w.crisis) {
    const monday = dateOf(s.day).weekday === 0;
    if (monday && s.tradingDay - w.lastEnd >= T.CRISIS_GAP_DAYS && rand(rs) < T.CRISIS_START_WEEK) {
      const th = pickTheme(s);
      w.crisis = {
        theme: th.id, name: th.name, tgt: th.tgt, phase: 'build', day: 0, len: phaseLen(s, 'build'),
        sDrop: -Math.log(1 - span(T.CRISIS_SECTOR_DROP, rand(rs))), mDrop: -Math.log(1 - span(T.CRISIS_MKT_DROP, rand(rs))), nw0: 0,
      };
      announce(s, w.crisis);
    }
  } else {
    const cr = w.crisis;
    cr.day++;
    if (cr.day >= cr.len) nextPhase(s, cr);
  }
  const cr = w.crisis;
  if (cr) {
    const reg = s.market;
    if (cr.phase === 'crash') reg.regime = 'panic';
    else if (cr.phase === 'recovery') reg.regime = 'normal';
    else if (reg.regime === 'panic') reg.regime = cr.phase === 'build' && rand(rs) < 0.5 ? 'calm' : 'normal';
    for (const id of s.ids) {
      if (!inTarget(s.defs[id], cr.tgt)) continue;
      const k = s.tickers[id];
      if (cr.phase === 'build') k.H = Math.min(100, k.H + T.CRISIS_HYPE_DAY);
      else if (cr.phase === 'peak') k.H = Math.max(k.H, T.CRISIS_PEAK_H);
    }
  }
  // Flash crash: decided in the morning, unseen until it starts.
  if (!w.flash && rand(rs) < T.FLASH_DAY) {
    const hours = Math.ceil(DAY / 12);
    const at = s.tradingDay * DAY + randInt(rs, Math.max(1, hours - 2)) * 12;
    w.flash = { at, drop: -Math.log(1 - span(T.FLASH_DROP, rand(rs))), rec: span(T.FLASH_REC, rand(rs)) };
  }
}

/** @param {State} s @param {Crisis} cr */
function nextPhase(s, cr) {
  const i = PHASES.indexOf(cr.phase);
  if (cr.phase === 'crash') {
    // Survived it green: net worth at the end of the crash at least what it was at the start.
    if (netWorth(s) >= cr.nw0) {
      gainXp(s, T.CRISIS_XP, 'crisis');
      msg(s, 'good', `You came through ${cr.name} in the green!`);
      s.flags.crisisGreen = true;
    }
  }
  if (i === PHASES.length - 1) {
    s.world.crisis = null;
    s.world.lastEnd = s.tradingDay;
    s.world.arcs++;
    headline(s, `${cr.name} is behind us, say analysts`, 'crisis');
    return;
  }
  cr.phase = PHASES[i + 1];
  cr.day = 0;
  cr.len = phaseLen(s, cr.phase);
  announce(s, cr);
  if (cr.phase === 'crash') crashStart(s, cr);
}

/** Crash begins: the card, layoffs, home prices. @param {State} s @param {Crisis} cr */
function crashStart(s, cr) {
  const rs = s.rng.life;
  cr.nw0 = netWorth(s);
  s.moments.push({ kind: 'crash', id: cr.theme });
  const j = s.life.job;
  if (j && ['office', 'tech', 'sales', 'finance'].includes(j.career) && rand(rs) < T.CRISIS_LAYOFF) {
    s.life.past = { career: j.career, level: j.level, day: s.day };
    s.life.job = null;
    if (s.schedule === 'work') s.schedule = 'trader';
    msg(s, 'bad', `Layoffs: your company cut jobs in ${cr.name}. You're out of work.`);
    s.today.notes.push('Laid off');
  }
  const drop = span(T.CRISIS_HOME_DROP, rand(rs));
  s.fin.hpi = Math.round(s.fin.hpi * (1 - drop) * 10000) / 10000;
  for (const h of s.fin.homes) h.value = Math.round(h.value * (1 - drop));
  if (s.fin.homes.length) msg(s, 'bad', `Home prices fall ${Math.round(drop * 100)}% in the crash.`);
}

/** Each night during a crash: stress if most of your net worth is in the market. @param {State} s */
export function crisisNight(s) {
  const cr = s.world.crisis;
  if (!cr || cr.phase !== 'crash') return;
  const net = Math.max(1, netWorth(s));
  if ((longMV(s) + shortMV(s)) / net <= T.CRISIS_EXPOSURE) return;
  s.life.stress = clampS(s, s.life.stress + T.CRISIS_STRESS * (s.nodes.NV14 ? 0.5 : 1));
}

/**
 * Crisis Radar (CS20): the phase and honest odds it moves on within a week (5 trading days).
 * With no arc: the odds one starts this week.
 * @param {State} s @returns {{phase:Phase|'quiet', name:string, tgt:string, p:number}}
 */
export function radar(s) {
  const cr = s.world.crisis;
  if (!cr) {
    const ok = s.tradingDay - s.world.lastEnd >= T.CRISIS_GAP_DAYS;
    return { phase: 'quiet', name: '', tgt: '', p: ok ? T.CRISIS_START_WEEK : 0 };
  }
  return { phase: cr.phase, name: cr.name, tgt: cr.tgt, p: phaseEndOdds(cr, 5) };
}

/**
 * P(the phase ends within `n` more mornings), given `day` done, length uniform on its range.
 * @param {Crisis} cr @param {number} n
 */
export function phaseEndOdds(cr, n) {
  const [a, b] = T.CRISIS_LEN[cr.phase];
  let live = 0, end = 0;
  for (let L = Math.max(a, cr.day + 1); L <= b; L++) { live++; if (L <= cr.day + n) end++; }
  return live ? end / live : 1;
}

/** P(the phase ends on exactly the k-th next morning). @param {Crisis} cr @param {number} k */
export function phaseEndOn(cr, k) {
  return phaseEndOdds(cr, k) - phaseEndOdds(cr, k - 1);
}

/** Average crash drop per tick for a ticker (used by the crash warning). @param {State} s @param {string} id */
export function crashRate(s, id) {
  const cr = s.world.crisis;
  if (!cr) return 0;
  const c = s.defs[id];
  const days = (T.CRISIS_LEN.crash[0] + T.CRISIS_LEN.crash[1]) / 2;
  return ((inTarget(c, cr.tgt) ? cr.sDrop : 0) + c.beta * cr.mDrop) / (days * DAY);
}

/** World events (§6.3): before the open, about 0.8 a week. @param {State} s */
export function worldEvents(s) {
  const rs = s.rng.news;
  if (rand(rs) >= T.WORLD_EVENTS_WEEK / 5) return;
  const ev = pick(rs, WORLD_EVENTS);
  const lg = (/** @type {number} */ pct) => Math.log(1 + pct / 100);
  for (const fut of /** @type {const} */ (['OIL', 'GOLD', 'WHEAT'])) {
    const r = ev[fut];
    if (!r || !s.ids.includes(fut)) continue;
    s.tickers[fut].pool += lg(span(r, rand(rs)));
  }
  for (const [where, pct] of Object.entries(ev.stocks || {})) {
    if (where === 'market') s.market.pool += lg(pct);
    else for (const id of s.ids) if (s.defs[id].sector === where) s.tickers[id].pool += lg(pct);
  }
  s.world.events.push({ day: s.day, text: ev.text });
  if (s.world.events.length > 20) s.world.events.shift();
  headline(s, ev.text, 'world');
}

/**
 * On the 1st of each month: prices rise with inflation. In January a new yearly rate is drawn,
 * and every 10th year a new era begins.
 * @param {State} s @returns {boolean} a new era began
 */
export function worldMonth(s) {
  const w = s.world;
  const d = dateOf(s.day);
  if (d.month === 0 && d.year > 1) {
    w.infl = Math.max(0, Math.min(T.INFL_MAX, T.INFL_MU + normal(s.rng.life) * T.INFL_SD));
  }
  w.cpi = Math.round(w.cpi * (1 + w.infl) ** (1 / 12) * 1e6) / 1e6;
  const era = Math.floor((d.year - 1) / T.ERA_YEARS);
  if (d.month === 0 && era !== w.era) {
    w.era = era;
    const e = eraOf(era);
    for (const h of ERA_HEAD) headline(s, h.replace('{E}', e.name), 'world');
    s.moments.push({ kind: 'era', id: String(era) });
    if (e.fut && !s.defs[e.fut.id]) {
      const f = e.fut;
      listTicker(s, f.id, { name: f.name, sector: 'commodity', cls: 'fut', px: f.px, beta: f.beta, gamma: 0, g: 0.025, earnMult: 0, earnOff: 0, unlock: 8, capM: 0, div: 0, mult: f.mult, h0: 30 });
      headline(s, `${f.name} (${f.id}) start trading`, 'world');
    }
    return true;
  }
  return false;
}


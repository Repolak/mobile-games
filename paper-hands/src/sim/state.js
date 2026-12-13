// @ts-check
/** Game state shape, new game, and save migrations. */
import { T } from './tuning.js';
import { makeRng } from './rng.js';
import { newWorld } from './world.js';
import { TICKERS, TICKER_IDS } from '../content/tickers.js';
import { initTicker } from './market.js';
import { pregenHistory, beginDay } from './day.js';
import { newWeek } from './gamble.js';
import { TEAMS } from '../content/social.js';
import { newFamily, applyPerks } from './family.js';
import { newEmpire, refreshListings } from './empire.js';

export const SCHEMA = 17;

/**
 * @typedef {Object} TickerState
 * @property {number} lf  log true value (log of cents)
 * @property {number} D   log deviation of price from true value (temporary, mean-reverting)
 * @property {number} M   flow: per-tick drift feeding D (trends)
 * @property {number} H   hype 0-100
 * @property {number} SI  short interest, share of shares
 * @property {number} pool news shock still to flow into price (log)
 * @property {number} px  price, cents
 * @property {number} o @property {number} h @property {number} l
 * @property {number} pc  previous close
 * @property {number} v   shares traded today
 * @property {number[][]} m5 today's 5-minute candles [o,h,l,c,v]
 * @property {number[][]} h1 hourly candles [o,h,l,c,v,hourIndex,lf] (hourIndex = tradingDay × hours per day + hour; lf = true value at the bar close)
 * @property {number[][]} d1 daily candles [o,h,l,c,v,lf]
 * @property {number} shares shares outstanding
 * @property {number|null} eI next earnings surprise (log), decided EARN_LEAD days ahead
 * @property {number} eL part of eI already leaked into the true value
 * @property {number} run true-value drift per tick from the earnings run-up
 * @property {{up:boolean, left:number, n:number, tot:number, dump:number}|null} sq squeeze (or the dump after it) still to play out
 */

/**
 * @typedef {Object} Order
 * @property {number} id
 * @property {string} sym
 * @property {'buy'|'sell'} side
 * @property {'limit'|'stop'|'market'} type market = fill at the next tick (Squeeze Shield covers)
 * @property {number} [oco] bracket partner: when one fills, the other is canceled
 * @property {boolean} [reduce] only closes a position, never opens one
 * @property {{stop:number, target:number}} [br] bracket to add when this entry fills
 * @property {number} qty
 * @property {number} price
 */

/**
 * @typedef {Object} News
 * @property {number} id @property {number} day @property {number} tick
 * @property {number} vis tick it becomes visible (-1 = at once)
 * @property {string|null} sym @property {string} text @property {number} I @property {string} kind
 */

/**
 * @typedef {Object} Job
 * @property {string} career id in CAREERS
 * @property {number} level @property {number} perf 0-150, 100+ = ready for promotion
 * @property {number} days work days at this level
 * @property {number} warnings @property {number} sickUsed
 * @property {number} sickYear @property {number} worked @property {number} accrued
 */

/**
 * @typedef {Object} OptPos
 * @property {number} id @property {string} sym @property {'call'|'put'} kind
 * @property {number} strike cents @property {number} exp expiry day @property {number} qty contracts (negative = sold)
 * @property {number} cost total paid, cents (negative = premium received)
 * @property {number} [grp] spread group: legs open and close together
 */

/**
 * @typedef {Object} Loan
 * @property {number} id @property {'mortgage'|'auto'|'student'|'personal'} kind @property {string} label
 * @property {number} bal @property {number} rate yearly @property {number} pay monthly
 * @property {string|null} asset 'car', 'home:<id>' or null
 */

/**
 * @typedef {Object} Fin
 * @property {number} credit 300-850 @property {number} savings
 * @property {Loan[]} loans
 * @property {{id:string, value:number}|null} car
 * @property {{id:string, value:number, rented:boolean}[]} homes
 * @property {string|null} home id of the owned home you live in
 * @property {number} hpi house price index (1 at start)
 * @property {{id:string, level:number, invested:number, last:number}[]} biz
 */

/**
 * @typedef {Object} Gamble
 * @property {number} habit 0-100 @property {number} net lifetime gambling result
 * @property {number} visit day of the last casino visit
 * @property {{bet:number, p:number[], d:number[], done:boolean, out:string}|null} bj
 * @property {{label:string, net:number}|null} last
 * @property {number[]} ratings team strength
 * @property {{a:number, b:number, pa:number, oa:number, ob:number}[]} games this weekend
 * @property {{game:number, side:number, amt:number, odds:number}[]} bets
 * @property {string[]} results last weekend
 */

/**
 * @typedef {Object} Social
 * @property {number} friends 0-100
 * @property {{name:string, trait:string, love:number, stage:'dating'|'living'|'married', since:number, lastDate:number}|null} partner
 * @property {number} lastSavings
 */

/**
 * @typedef {Object} Life
 * @property {number} energy @property {number} stress @property {number} health @property {number} mood
 * @property {string} housing @property {string} food @property {number} rentMult
 * @property {number} missedRent @property {number} hospital
 * @property {number[]} burnouts days a burnout happened
 * @property {Job|null} job
 * @property {Record<string, boolean>} upgrades
 * @property {boolean} quit
 * @property {number} saved weeknight slots saved for the weekend (max 3)
 * @property {{id:string, value:number}[]} lux luxury items you own (value in cents)
 * @property {{career:string, level:number, day:number}|null} past the career you left (rehire at the same level for a year)
 * @property {boolean} vacation Monday off after a vacation weekend
 * @property {{q:number, rep:number}} given donation reputation this quarter
 */

/**
 * @typedef {Object} Today
 * @property {number} startNet @property {number} eq0 @property {number} xferOut
 * @property {number} pnl trading P&L for the session (set at the close)
 * @property {{label:string, amt:number}[]} bills
 * @property {{label:string, amt:number}[]} income
 * @property {number} trades @property {number} realized
 * @property {number} gamble gambling result today
 * @property {number} xp XP earned today
 * @property {{energy:number, stress:number, health:number, mood:number}} stats0
 * @property {string[]} notes
 */

/**
 * @typedef {Object} Prog
 * @property {number} xp XP toward the next level @property {number} xpTotal lifetime XP
 * @property {number} level @property {number} points unspent skill points
 * @property {number} rep reputation 0-100 @property {number} repBase earned rep @property {number} repWealth rep from net worth
 * @property {Record<string, number>} dreams day each dream came true
 * @property {Record<string, number>} firsts day of each small first
 * @property {number} tradeXp @property {number} lessonXp today's XP from trades (capped)
 * @property {{pnl:number, eq0:number, days:number, week:number}} wk this trading week
 * @property {number} boostUntil Comeback Kid XP boost ends (day) @property {number} respecYear
 */

/**
 * @typedef {Object} State
 * @property {number} schema @property {number} seed
 * @property {number} day @property {number} tradingDay
 * @property {'morning'|'market'|'evening'|'summary'|'over'} phase
 * @property {number} tick
 * @property {{market:number[], news:number[], life:number[], empire:number[]}} rng  empire: listings, fills, chains, fund (M8)
 * @property {{regime:string, pool:number}} market
 * @property {Record<string, TickerState>} tickers
 * @property {number} bank @property {number} cash broker cash (may go negative on margin)
 * @property {{amt:number, to:'bank'|'broker'}[]} transfers
 * @property {number} debt
 * @property {Record<string, {qty:number, cost:number}>} positions
 * @property {Order[]} orders
 * @property {OptPos[]} opts option positions
 * @property {number} nextId
 * @property {Record<string, number>} realized realized P&L per game year
 * @property {boolean} marginOn
 * @property {number} callTicks
 * @property {News[]} news
 * @property {{day:number, sym:string, I:number, text:string}[]} scheduled
 * @property {Life} life
 * @property {'work'|'sick'|'part'|'trader'|'hospital'} schedule
 * @property {number} slots
 * @property {{id:string, sym:string|null, amt?:number, kid?:number, name?:string, ref?:string}|null} pendingEvent
 * @property {{id:string, sym:string|null, amt:number, kid:number, name:string, ref:string}[]} queue family and empire events waiting their turn
 * @property {import('./cat.js').Cat|null} cat the office cat (M9)
 * @property {import('./empire.js').Empire} empire buildings, chains, stakes, fund, office (DESIGN §14)
 * @property {import('./family.js').Family} family parents, sibling, kids (DESIGN §12)
 * @property {import('./family.js').Dynasty} dynasty generation, birth day, peak net worth, traits
 * @property {{insolvent:number, wipe:number, misses:number[]}} risk run-ending counters (DESIGN §13.2)
 * @property {Record<string, number>} cooldowns
 * @property {Today} today
 * @property {Object|null} summary
 * @property {{t:string, text:string}[]} msgs
 * @property {{reason:string, day:number, net:number, lp?:number, gen?:number, peak?:number, dreams?:number, age?:number, cats?:string[]}|null} over
 * @property {number[]} history net worth at each day's end
 * @property {Record<string, boolean>} certs finished courses
 * @property {{course:string|null, done:number}} edu
 * @property {number} appliedDay
 * @property {Fin} fin
 * @property {Gamble} gamble
 * @property {Social} social
 * @property {Record<string, import('../content/tickers.js').TickerDef>} defs every ticker ever listed this run
 * @property {string[]} ids tickers trading now, sorted
 * @property {number} [nightTrade] last evening you traded crypto or futures
 * @property {import('./corporate.js').Ipo[]} ipos announced IPOs
 * @property {import('./world.js').World} world crises, eras, inflation
 * @property {import('./corporate.js').Deal[]} deals takeover offers waiting to close
 * @property {{sym:string, day:number, year:number}|null} [allIn] All In (NV21): no margin call on this day
 * @property {Record<string, boolean>} nodes skill tree nodes owned (DESIGN §9)
 * @property {Prog} prog XP, level, points, reputation, dreams
 * @property {Record<string, boolean>} flags one-off facts dreams look at (tenBagger, greenWeek, quitRich…)
 * @property {{kind:string, id:string}[]} moments big moments for the UI to show (level up, dream)
 * @property {{feed:number, monitors:number}} gear bought tool upgrades (data feed tier 0-4, monitors 0-3)
 * @property {Record<string, number>} perks legacy perk points spent (DESIGN §13.3)
 * @property {{sym:string, setup:string, dir:number, p:number, tgt:number, px:number, at:number, end:number, hit:number}[]} alerts setup alerts fired (hit: -1 open, 0 miss, 1 hit)
 */

/**
 * @param {number} seed
 * @param {Record<string, number>} [perks] legacy perks bought for this run (DESIGN §13.3)
 * @returns {State}
 */
export function newGame(seed, perks = {}) {
  /** @type {State} */
  const s = {
    schema: SCHEMA,
    seed,
    day: 0,
    tradingDay: -T.HISTORY_DAYS,
    phase: 'morning',
    tick: 0,
    rng: { market: makeRng(seed, 1), news: makeRng(seed, 2), life: makeRng(seed, 3), empire: makeRng(seed, 4) },
    market: { regime: 'normal', pool: 0 },
    tickers: {},
    bank: T.START_BANK,
    cash: T.START_BROKER,
    transfers: [],
    debt: 0,
    positions: {},
    orders: [],
    opts: [],
    nextId: 1,
    realized: {},
    marginOn: false,
    callTicks: 0,
    news: [],
    scheduled: [],
    life: {
      energy: 80, stress: 20, health: 70, mood: 50,
      housing: 'room', food: 'normal', rentMult: 1, missedRent: 0, hospital: 0, burnouts: [],
      job: { career: 'office', level: 0, perf: 0, days: 0, warnings: 0, sickUsed: 0, sickYear: 1, worked: 0, accrued: 0 },
      upgrades: {}, quit: false, saved: 0, lux: [], past: null, vacation: false, given: { q: -1, rep: 0 },
    },
    schedule: 'work',
    slots: 0,
    pendingEvent: null,
    cooldowns: {},
    today: { startNet: 0, eq0: 0, xferOut: 0, pnl: 0, bills: [], income: [], trades: 0, realized: 0, gamble: 0, xp: 0, stats0: { energy: 0, stress: 0, health: 0, mood: 0 }, notes: [] },
    summary: null,
    msgs: [],
    over: null,
    history: [],
    defs: structuredClone(TICKERS),
    ids: [...TICKER_IDS],
    ipos: [],
    deals: [],
    world: newWorld(),
    nodes: {},
    prog: { xp: 0, xpTotal: 0, level: 0, points: 0, rep: 0, repBase: 0, repWealth: 0, dreams: {}, firsts: {}, tradeXp: 0, lessonXp: 0, wk: { pnl: 0, eq0: 0, days: 0, week: -1 }, boostUntil: -1, respecYear: 0 },
    flags: {},
    moments: [],
    gear: { feed: 0, monitors: 0 },
    perks: {},
    alerts: [],
    ...lifeExtras(),
  };
  s.dynasty = { gen: 1, born: -T.START_AGE * 365, peak: 0, traits: [], inherit: 0, cats: [] };
  s.family = newFamily(s);
  s.queue = [];
  s.risk = { insolvent: 0, wipe: -1, misses: [] };
  s.empire = newEmpire();
  s.cat = null;
  for (const id of TICKER_IDS) s.tickers[id] = initTicker(s.defs[id]);
  pregenHistory(s, T.HISTORY_DAYS);
  // Meme coins start the game hyped (history cools everything down).
  for (const id of s.ids) if (s.defs[id].h0 > 30) s.tickers[id].H = s.defs[id].h0;
  applyPerks(s, perks);
  refreshListings(s);
  newWeek(s);
  beginDay(s);
  s.msgs = [];
  return s;
}

/** Fields added in schema 2 (careers, money, gambling, people). */
function lifeExtras() {
  return {
    certs: {},
    edu: { course: null, done: 0 },
    appliedDay: -1,
    fin: { credit: T.START_CREDIT, savings: 0, loans: [], car: null, homes: [], home: null, hpi: 1, biz: [] },
    gamble: { habit: 0, net: 0, visit: -1, bj: null, last: null, ratings: TEAMS.map((t) => Number(t[1])), games: [], bets: [], results: [] },
    social: { friends: 50, partner: null, lastSavings: 0 },
  };
}

/** Version-to-version upgrades within v2. Key = schema the save has; fn upgrades it by one. */
/** @type {Record<number, (s: any) => void>} */
const MIGRATIONS = {
  /** 10 → 11: XP, levels, tree points and dreams (M3). Old XP and milestones are dropped. */
  10: (/** @type {any} */ s) => {
    const fresh = newGame(1);
    s.prog = fresh.prog;
    s.flags = {};
    s.moments = [];
    s.today.xp = 0;
    delete s.milestones;
    delete s.life.xp;
    delete s.life.tradeXpToday;
  },
  /** 11 → 12: ticker definitions move into the save so tickers can list and delist (M4). */
  11: (/** @type {any} */ s) => {
    s.defs = structuredClone(TICKERS);
    s.ids = Object.keys(s.tickers).filter((id) => s.defs[id]).sort();
    s.ipos = [];
  },
  /** 12 → 13: the world (crises, eras, inflation) and takeover deals (M5). */
  12: (/** @type {any} */ s) => {
    s.world = newWorld();
    s.deals = [];
  },
  /** 13 → 14: life rework (M6): new home tiers, week budget, luxury, rehire. */
  13: (/** @type {any} */ s) => {
    const homes = /** @type {Record<string, string>} */ ({ condo: 'apt', townhouse: 'loft', villa: 'pent' });
    for (const h of s.fin.homes) h.id = homes[h.id] || h.id;
    if (s.fin.home) s.fin.home = homes[s.fin.home] || s.fin.home;
    s.fin.loans.forEach((/** @type {any} */ l) => { if (l.asset && l.asset.startsWith('home:')) l.asset = `home:${homes[l.asset.slice(5)] || l.asset.slice(5)}`; });
    if (s.life.housing === 'house') s.life.housing = 'loft';
    if (s.life.upgrades.monitor) { s.gear.monitors = Math.max(s.gear.monitors, 1); delete s.life.upgrades.monitor; }
    Object.assign(s.life, { saved: 0, lux: [], past: null, vacation: false, given: { q: -1, rep: 0 } });
  },
  /** 14 → 15: family, dynasty, endless run and the new endings (M7). */
  14: (/** @type {any} */ s) => {
    s.dynasty = { gen: 1, born: -T.START_AGE * 365, peak: Math.max(0, ...s.history), traits: [], inherit: 0 };
    s.family = newFamily(s);
    s.queue = [];
    s.risk = { insolvent: 0, wipe: -1, misses: [] };
    if (s.pendingEvent && s.pendingEvent.id === 'family') s.pendingEvent = null;
  },
  /** 15 → 16: the empire (M8). v1 businesses become one-location chains. */
  15: (/** @type {any} */ s) => {
    s.rng.empire = makeRng(s.seed ?? 1, 4);
    s.empire = newEmpire();
    s.empire.hpi = s.fin.hpi;
    const map = /** @type {Record<string, string>} */ ({ vending: 'vending', foodtruck: 'cafe', laundromat: 'laundromat', carwash: 'carwash' });
    for (const b of s.fin.biz) {
      const id = map[b.id];
      if (id) s.empire.chains.push({ id, locations: 1, opening: [], level: b.level || 1, managers: [], cutUntil: -1, cuts: 0, acted: '', invested: b.invested, last: b.last || 0 });
    }
    s.fin.biz = [];
    s.queue.forEach((/** @type {any} */ q) => { q.name = q.name || ''; q.ref = q.ref || ''; });
    refreshListings(s);
  },
  /** 16 → 17: office cat (M9). */
  16: (/** @type {any} */ s) => { s.cat = null; s.dynasty.cats = s.dynasty.cats || []; s.rng.empire = s.rng.empire || makeRng(s.seed ?? 1, 4); },
};

/** Oldest save this build can load. v1 saves (schema < 10) start a fresh run (DESIGN §18.1). */
export const MIN_SCHEMA = 10;

/**
 * Bring a save up to date. Throws on saves newer than this build, and on v1 saves
 * (error message 'old save'); the UI archives those and starts a new run.
 * @param {any} s
 * @returns {State}
 */
export function migrate(s) {
  if (!s || typeof s !== 'object') throw new Error('bad save');
  let v = typeof s.schema === 'number' ? s.schema : 0;
  if (v > SCHEMA) throw new Error('save is from a newer version');
  if (v < MIN_SCHEMA) throw new Error('old save');
  while (v < SCHEMA) {
    MIGRATIONS[v](s);
    v++;
    s.schema = v;
  }
  return s;
}

/** @param {State} s */
export const serialize = (s) => JSON.stringify(s);

/** @param {string} text @returns {State} */
export const deserialize = (text) => migrate(JSON.parse(text));

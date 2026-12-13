// @ts-check
/** Game state shape, new game, and save migrations. */
import { T } from './tuning.js';
import { makeRng, normal } from './rng.js';
import { TICKER_IDS } from '../content/tickers.js';
import { initTicker } from './market.js';
import { pregenHistory, beginDay } from './day.js';
import { newWeek } from './gamble.js';
import { TEAMS } from '../content/social.js';

export const SCHEMA = 3;

/**
 * @typedef {Object} TickerState
 * @property {number} lp  log price (log of cents)
 * @property {number} lf  log fair value
 * @property {number} pool news shock still to flow into price (log)
 * @property {number} px  price, cents
 * @property {number} o @property {number} h @property {number} l
 * @property {number} pc  previous close
 * @property {number} v   shares traded today
 * @property {number[][]} m1 today's 1-minute candles [o,h,l,c,v]
 * @property {number[][]} d1 daily candles [o,h,l,c,v]
 */

/**
 * @typedef {Object} Order
 * @property {number} id
 * @property {string} sym
 * @property {'buy'|'sell'} side
 * @property {'limit'|'stop'} type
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
 * @property {number} strike cents @property {number} exp expiry day @property {number} qty contracts
 * @property {number} cost total paid, cents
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
 * @property {number} xp
 * @property {string} housing @property {string} food @property {number} rentMult
 * @property {number} missedRent @property {number} hospital
 * @property {number[]} burnouts days a burnout happened
 * @property {Job|null} job
 * @property {Record<string, boolean>} upgrades
 * @property {number} tradeXpToday
 * @property {boolean} quit
 */

/**
 * @typedef {Object} Today
 * @property {number} startNet @property {number} eq0 @property {number} xferOut
 * @property {number} pnl trading P&L for the session (set at the close)
 * @property {{label:string, amt:number}[]} bills
 * @property {{label:string, amt:number}[]} income
 * @property {number} trades @property {number} realized
 * @property {number} gamble gambling result today
 * @property {{energy:number, stress:number, health:number, mood:number}} stats0
 * @property {string[]} notes
 */

/**
 * @typedef {Object} State
 * @property {number} schema @property {number} seed
 * @property {number} day @property {number} tradingDay
 * @property {'morning'|'market'|'evening'|'summary'|'over'} phase
 * @property {number} tick
 * @property {{market:number[], news:number[], life:number[]}} rng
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
 * @property {{id:string, sym:string|null}|null} pendingEvent
 * @property {Record<string, number>} cooldowns
 * @property {Today} today
 * @property {Object|null} summary
 * @property {{t:string, text:string}[]} msgs
 * @property {Record<string, number>} milestones day each was reached
 * @property {{reason:string, day:number, net:number}|null} over
 * @property {number[]} history net worth at each day's end
 * @property {Record<string, boolean>} certs finished courses
 * @property {{course:string|null, done:number}} edu
 * @property {number} appliedDay
 * @property {Fin} fin
 * @property {Gamble} gamble
 * @property {Social} social
 */

/** @param {number} seed @returns {State} */
export function newGame(seed) {
  /** @type {State} */
  const s = {
    schema: SCHEMA,
    seed,
    day: 0,
    tradingDay: -T.HISTORY_DAYS,
    phase: 'morning',
    tick: 0,
    rng: { market: makeRng(seed, 1), news: makeRng(seed, 2), life: makeRng(seed, 3) },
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
      energy: 80, stress: 20, health: 70, mood: 50, xp: 0,
      housing: 'room', food: 'normal', rentMult: 1, missedRent: 0, hospital: 0, burnouts: [],
      job: { career: 'office', level: 0, perf: 0, days: 0, warnings: 0, sickUsed: 0, sickYear: 1, worked: 0, accrued: 0 },
      upgrades: {}, tradeXpToday: 0, quit: false,
    },
    schedule: 'work',
    slots: 0,
    pendingEvent: null,
    cooldowns: {},
    today: { startNet: 0, eq0: 0, xferOut: 0, pnl: 0, bills: [], income: [], trades: 0, realized: 0, gamble: 0, stats0: { energy: 0, stress: 0, health: 0, mood: 0 }, notes: [] },
    summary: null,
    msgs: [],
    milestones: {},
    over: null,
    history: [],
    ...lifeExtras(),
  };
  for (const id of TICKER_IDS) s.tickers[id] = initTicker(id);
  pregenHistory(s, T.HISTORY_DAYS);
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

/** Version-to-version upgrades. Key = schema the save has; fn upgrades it by one. */
/** @type {Record<number, (s: any) => void>} */
const MIGRATIONS = {
  0: (s) => {
    // Schema 0 had no margin fields.
    if (s.marginOn === undefined) s.marginOn = false;
    if (s.callTicks === undefined) s.callTicks = 0;
  },
  1: (s) => {
    // Schema 1 had one office job ladder and no money, gambling or people systems.
    const j = s.life.job;
    if (j) s.life.job = { career: 'office', level: Math.min(3, j.level || 0), perf: 0, days: 0, ...j, level: Math.min(3, j.level || 0) };
    Object.assign(s, lifeExtras());
    s.today.gamble = 0;
    newWeek(s);
  },
  2: (s) => {
    // Schema 2 had no options and no penny stocks. New tickers get a made-up price history.
    s.opts = [];
    const rs = makeRng(s.seed, 77);
    for (const id of TICKER_IDS) {
      if (s.tickers[id]) continue;
      const k = initTicker(id);
      const days = s.tickers.MKT ? s.tickers.MKT.d1.length : 0;
      let px = k.px;
      for (let i = 0; i < days; i++) {
        const o = px;
        px = Math.max(5, Math.round(px * Math.exp(normal(rs) * 0.08)));
        k.d1.push([o, Math.max(o, px) + 1, Math.max(1, Math.min(o, px) - 1), px, 2000000]);
      }
      k.px = k.o = k.h = k.l = k.pc = px;
      k.lp = k.lf = Math.log(px);
      s.tickers[id] = k;
    }
  },
};

/**
 * Bring an old save up to date. Throws on saves newer than this build.
 * @param {any} s
 * @returns {State}
 */
export function migrate(s) {
  if (!s || typeof s !== 'object') throw new Error('bad save');
  let v = typeof s.schema === 'number' ? s.schema : 0;
  if (v > SCHEMA) throw new Error('save is from a newer version');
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

// @ts-check
/** Game state shape, new game, and save migrations. */
import { T } from './tuning.js';
import { makeRng } from './rng.js';
import { TICKER_IDS } from '../content/tickers.js';
import { initTicker } from './market.js';
import { pregenHistory, beginDay } from './day.js';

export const SCHEMA = 1;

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
 * @property {number} level @property {number} warnings @property {number} sickUsed
 * @property {number} sickYear @property {number} worked @property {number} accrued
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
    nextId: 1,
    realized: {},
    marginOn: false,
    callTicks: 0,
    news: [],
    scheduled: [],
    life: {
      energy: 80, stress: 20, health: 70, mood: 50, xp: 0,
      housing: 'room', food: 'normal', rentMult: 1, missedRent: 0, hospital: 0, burnouts: [],
      job: { level: 0, warnings: 0, sickUsed: 0, sickYear: 1, worked: 0, accrued: 0 },
      upgrades: {}, tradeXpToday: 0, quit: false,
    },
    schedule: 'work',
    slots: 0,
    pendingEvent: null,
    cooldowns: {},
    today: { startNet: 0, eq0: 0, xferOut: 0, pnl: 0, bills: [], income: [], trades: 0, realized: 0, stats0: { energy: 0, stress: 0, health: 0, mood: 0 }, notes: [] },
    summary: null,
    msgs: [],
    milestones: {},
    over: null,
    history: [],
  };
  for (const id of TICKER_IDS) s.tickers[id] = initTicker(id);
  pregenHistory(s, T.HISTORY_DAYS);
  beginDay(s);
  s.msgs = [];
  return s;
}

/** Version-to-version upgrades. Key = schema the save has; fn upgrades it by one. */
/** @type {Record<number, (s: any) => void>} */
const MIGRATIONS = {
  0: (s) => {
    // Schema 0 had no margin fields.
    if (s.marginOn === undefined) s.marginOn = false;
    if (s.callTicks === undefined) s.callTicks = 0;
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

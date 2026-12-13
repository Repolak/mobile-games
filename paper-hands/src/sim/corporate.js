// @ts-check
/**
 * Company life cycle (DESIGN §5.2, §5.7): dividends, penny stocks going bust and new ones
 * listing, and IPOs with reputation-based allocations.
 */
import { T } from './tuning.js';
import { rand, normal, randInt } from './rng.js';
import { PENNY_POOL, IPO_POOL } from '../content/tickers.js';
import { initTicker } from './market.js';
import { pennyIds } from './listings.js';
import { msg, fmtUsd } from './life.js';
import { first, cpi } from './progression.js';
import { dateOf } from './clock.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {import('../content/tickers.js').TickerDef} TickerDef */

/**
 * @typedef {Object} Ipo
 * @property {string} id @property {number} offer price per share (cents)
 * @property {number} list trading day it lists on @property {number} req requested dollars (cents)
 */

/** @param {State} s @param {string} text @param {string|null} sym */
function news(s, text, sym) {
  s.news.push({ id: s.nextId++, day: s.day, tick: s.tick, vis: -1, sym, text, I: 0, kind: 'news' });
  if (s.news.length > T.NEWS_CAP) s.news.splice(0, s.news.length - T.NEWS_CAP);
}

/** @param {State} s @param {number} r */
function book(s, r) {
  const year = String(dateOf(s.day).year);
  s.realized[year] = (s.realized[year] || 0) + r;
  s.today.realized += r;
}

/** Add a ticker to the market. @param {State} s @param {string} id @param {TickerDef} def */
export function listTicker(s, id, def) {
  s.defs[id] = def;
  s.tickers[id] = initTicker(def);
  s.ids = [...s.ids, id].sort();
}

/**
 * Take a ticker off the market at `px`: holders get px a share (shorts pay it), orders and
 * pending tips on it go away. Its definition and daily candles stay for history.
 * @param {State} s @param {string} id @param {number} px
 */
export function delist(s, id, px) {
  const p = s.positions[id];
  if (p && p.qty) {
    s.cash += p.qty * px;
    book(s, p.qty * px - p.cost);
  }
  delete s.positions[id];
  s.orders = s.orders.filter((o) => o.sym !== id);
  s.scheduled = s.scheduled.filter((x) => x.sym !== id);
  s.ids = s.ids.filter((x) => x !== id);
  const k = s.tickers[id];
  k.px = px;
  k.m5 = [];
  k.h1 = [];
}

/** Quarterly dividends on the 15th of Mar, Jun, Sep and Dec (shorts pay them). @param {State} s */
export function payDividends(s) {
  let got = 0;
  for (const id of s.ids) {
    const d = s.defs[id].div;
    const p = s.positions[id];
    if (!d || !p || !p.qty || s.defs[id].cls === 'fut') continue;
    got += Math.round((p.qty * s.tickers[id].px * d) / 4);
  }
  if (!got) return;
  s.cash += got;
  book(s, got);
  msg(s, got > 0 ? 'good' : 'bad', got > 0 ? `Dividends paid: +${fmtUsd(got)}` : `Dividends owed on your shorts: −${fmtUsd(-got)}`);
  s.today.notes.push(`Dividends ${got > 0 ? '+' : '−'}${fmtUsd(Math.abs(got))}`);
}

/** Daily chance a penny stock goes bust, from the yearly rate. */
const BUST_DAY = 1 - (1 - T.PENNY_BUST_YEAR) ** (1 / 252);

/**
 * Before each open: penny stocks may go bust (delisted at $0) and a new one lists in its place.
 * @param {State} s
 */
export function pennyLifecycle(s) {
  const rs = s.rng.news;
  for (const id of pennyIds(s)) {
    if (rand(rs) >= BUST_DAY) continue;
    const name = s.defs[id].name;
    const held = s.positions[id]?.qty || 0;
    delist(s, id, 0);
    news(s, `${name} files for bankruptcy. The stock is delisted.`, id);
    msg(s, 'bad', held ? `${name} (${id}) went bust. Your ${held} shares are worth $0.` : `${name} (${id}) went bust and was delisted.`);
    const next = PENNY_POOL.find(([pid]) => !s.defs[pid]);
    if (!next) continue;
    const [nid, nname] = next;
    const px = Math.round(50 + rand(rs) * 350);
    listTicker(s, nid, {
      name: nname, sector: 'penny', cls: 'penny', px, beta: 0.7 + rand(rs) * 0.6, gamma: 0, g: -0.2,
      earnMult: 0, earnOff: 0, unlock: 1, capM: Math.round(20 + rand(rs) * 60), div: 0, mult: 0, h0: 55,
    });
    news(s, `New penny stock ${nname} (${nid}) starts trading today at ${fmtUsd(px)}.`, nid);
  }
}

/** Allocation cap for an IPO (DESIGN §5.7). @param {State} s */
export function ipoCap(s) {
  const mult = s.nodes.CH16 ? 3 : s.nodes.CH12 ? 2 : 1;
  return Math.round(T.IPO_CAP * cpi(s) * 1.25 ** (s.prog.rep / 5) * mult);
}

/**
 * Each trading morning: maybe announce an IPO (listing IPO_LEAD trading days later), and list
 * any IPO due today. Runs after the open, so the first trade is today's open.
 * @param {State} s
 */
export function ipoDay(s) {
  const rs = s.rng.news;
  // List today's IPOs.
  for (const ipo of s.ipos.filter((x) => x.list === s.tradingDay)) listIpo(s, ipo);
  s.ipos = s.ipos.filter((x) => x.list > s.tradingDay);
  // Announce a new one.
  if (rand(rs) >= T.IPO_PER_YEAR / 252) return;
  const next = IPO_POOL.find((x) => !s.defs[x.id] && !s.ipos.some((y) => y.id === x.id));
  if (!next) return;
  const offer = Math.max(100, Math.round(next.px * (0.85 + rand(rs) * 0.15)));
  s.ipos.push({ id: next.id, offer, list: s.tradingDay + T.IPO_LEAD, req: 0 });
  news(s, `${next.name} (${next.id}) plans to go public in two weeks at ${fmtUsd(offer)} a share.`, null);
}

/** @param {State} s @param {Ipo} ipo */
function listIpo(s, ipo) {
  const rs = s.rng.news;
  const p = IPO_POOL.find((x) => x.id === ipo.id);
  if (!p) return;
  const beta = { blue: 0.9, growth: 1.2, small: 1.3 }[p.cls] || 1;
  /** @type {TickerDef} */
  const def = {
    name: p.name, sector: p.sector, cls: p.cls, px: p.px, beta, gamma: 1, g: p.g, earnMult: 1,
    earnOff: randInt(rs, T.EARN_EVERY), unlock: 0, capM: p.capM, div: p.cls === 'blue' ? 0.02 : 0, mult: 0, h0: 65,
  };
  listTicker(s, ipo.id, def);
  // First trade: offer × e^N(15%, 25%). The true value is the company's price; the pop fades back to it.
  const open = Math.max(1, Math.round(ipo.offer * Math.exp(T.IPO_POP_MU + normal(rs) * T.IPO_POP_SD)));
  const k = s.tickers[ipo.id];
  k.lf = Math.log(p.px);
  k.D = Math.log(open) - k.lf;
  k.px = k.o = k.h = k.l = open;
  k.pc = ipo.offer;
  // Your allocation, bought at the offer before the open.
  if (ipo.req > 0) {
    const want = Math.min(ipo.req, ipoCap(s), Math.max(0, s.cash));
    const qty = Math.floor(want / ipo.offer);
    if (qty > 0) {
      s.cash -= qty * ipo.offer;
      s.positions[ipo.id] = { qty, cost: qty * ipo.offer };
      first(s, 'ipo', 'IPO allocation');
      msg(s, 'good', `IPO: you got ${qty} ${ipo.id} at ${fmtUsd(ipo.offer)}. It opens at ${fmtUsd(open)}.`);
    } else msg(s, 'bad', `IPO: no ${ipo.id} shares for you (not enough cash in the broker account).`);
  }
  news(s, `${p.name} (${ipo.id}) opens at ${fmtUsd(open)}, ${open >= ipo.offer ? 'up' : 'down'} ${Math.abs(Math.round((open / ipo.offer - 1) * 100))}% from the ${fmtUsd(ipo.offer)} offer.`, ipo.id);
}

/**
 * Ask for IPO shares (dollars, cents). Needs reputation IPO_MIN_REP. Returns an error or null.
 * @param {State} s @param {string} id @param {number} amt
 */
export function requestIpo(s, id, amt) {
  const ipo = s.ipos.find((x) => x.id === id);
  if (!ipo) return 'No such IPO';
  if (s.prog.rep < T.IPO_MIN_REP) return `IPO shares go to traders with reputation ${T.IPO_MIN_REP}+`;
  if (!Number.isInteger(amt) || amt < 0) return 'Enter an amount';
  ipo.req = amt;
  msg(s, 'info', amt ? `Requested ${fmtUsd(amt)} of ${id}. You can get up to ${fmtUsd(ipoCap(s))}.` : `IPO request for ${id} canceled.`);
  return null;
}

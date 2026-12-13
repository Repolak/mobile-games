// @ts-check
/**
 * Company life cycle (DESIGN §5.2, §5.7): dividends, penny stocks going bust and new ones
 * listing, and IPOs with reputation-based allocations.
 */
import { T } from './tuning.js';
import { rand, normal, randInt } from './rng.js';
import { PENNY_POOL, IPO_POOL, SECTORS } from '../content/tickers.js';
import { NAME_PARTS } from '../content/world.js';
import { eraOf } from './world.js';
import { settleSym } from './options.js';
import { initTicker } from './market.js';
import { pennyIds, stockIds } from './listings.js';
import { msg, fmtUsd } from './life.js';
import { first, cpi, addRep } from './progression.js';
import { dateOf } from './clock.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {import('../content/tickers.js').TickerDef} TickerDef */

/**
 * @typedef {Object} Ipo
 * @property {string} id @property {number} offer price per share (cents)
 * @property {number} list trading day it lists on @property {number} req requested dollars (cents)
 * @property {Company} [co] the company (generated ones are not in IPO_POOL)
 */

/** @typedef {{id:string, name:string, sector:string, cls:string, px:number, g:number, capM:number}} Company */

/**
 * A takeover offer (DESIGN §7.1): price jumps near the offer; holders get the offer at the close.
 * @typedef {{id:string, offer:number, close:number, pre:number, buyer:string}} Deal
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
  settleSym(s, id, px);
  s.orders = s.orders.filter((o) => o.sym !== id);
  s.deals = s.deals.filter((d) => d.id !== id);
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

/** Made-up four-letter ticker from a name, not used before. @param {State} s @param {string} name */
export function tickerFor(s, name) {
  const L = name.toUpperCase().replace(/[^A-Z]/g, '');
  const tries = [L.slice(0, 4), L[0] + L.slice(2, 5), L.slice(0, 3) + L[L.length - 1], L[0] + L.slice(-3)];
  for (const t of tries) if (t.length === 4 && !s.defs[t]) return t;
  for (let i = 0; i < 26; i++) { const t = L.slice(0, 3) + String.fromCharCode(65 + i); if (!s.defs[t]) return t; }
  return L.slice(0, 2) + String(s.nextId % 100).padStart(2, '0');
}

/** A new made-up company in a sector, never a repeat name. @param {State} s @param {string} sector */
export function genCompany(s, sector) {
  const rs = s.rng.news;
  const parts = NAME_PARTS[/** @type {keyof typeof NAME_PARTS} */ (sector)] || NAME_PARTS.tech;
  const used = new Set(Object.values(s.defs).map((d) => d.name));
  let name = '';
  for (let i = 0; i < 40 && (!name || used.has(name)); i++) name = parts.a[randInt(rs, parts.a.length)] + parts.b[randInt(rs, parts.b.length)];
  if (used.has(name)) name += ` ${s.nextId}`;
  const cls = ['blue', 'growth', 'growth', 'small', 'small'][randInt(rs, 5)];
  const px = Math.round(1000 + rand(rs) * 7000);
  const g = { blue: 0.07, growth: 0.12, small: 0.1 }[cls] || 0.1;
  return { id: tickerFor(s, name), name, sector, cls, px, g, capM: cls === 'blue' ? 20000 : cls === 'growth' ? 4000 : 800 };
}

/** @param {State} s @param {string} id @param {string} text */
function bust(s, id, text) {
  const name = s.defs[id].name;
  const held = s.positions[id]?.qty || 0;
  if (s.empire?.stakes.some((x) => x.sym === id && x.control)) {
    addRep(s, -15);
    msg(s, 'bad', `Scandal: ${name}, a company you controlled, went bankrupt. Reputation −15.`);
  }
  if (s.empire) s.empire.stakes = s.empire.stakes.filter((x) => x.sym !== id);
  delist(s, id, 0);
  news(s, text.replace('{N}', name), id);
  msg(s, 'bad', held ? `${name} (${id}) went bust. Your ${held} shares are worth $0.` : `${name} (${id}) went bust and was delisted.`);
}

/**
 * Before each open (DESIGN §5.2, §7.1): penny busts (a new penny lists in place), regular stocks
 * under $1 for 20 days go bankrupt, takeover deals close or break, new takeover offers.
 * @param {State} s
 */
export function listingDay(s) {
  const rs = s.rng.news;
  for (const id of pennyIds(s)) {
    if (rand(rs) >= BUST_DAY) continue;
    bust(s, id, '{N} files for bankruptcy. The stock is delisted.');
    const left = PENNY_POOL.find(([pid]) => !s.defs[pid]);
    const co = left ? { id: left[0], name: left[1] } : (() => { const g = genCompany(s, 'tech'); return { id: g.id, name: g.name.replace(/ \w+$/, '') + ' Penny' }; })();
    const px = Math.round(50 + rand(rs) * 350);
    listTicker(s, co.id, {
      name: co.name, sector: 'penny', cls: 'penny', px, beta: 0.7 + rand(rs) * 0.6, gamma: 0, g: -0.2,
      earnMult: 0, earnOff: 0, unlock: 1, capM: Math.round(20 + rand(rs) * 60), div: 0, mult: 0, h0: 55,
    });
    news(s, `New penny stock ${co.name} (${co.id}) starts trading today at ${fmtUsd(px)}.`, co.id);
  }
  // Regular stocks under $1 for DELIST_DAYS closes in a row go bankrupt (fading sectors twice as fast).
  for (const id of stockIds(s)) {
    const k = s.tickers[id];
    const n = k.d1.length;
    if (n < T.DELIST_DAYS) continue;
    const fade = eraOf(s.world.era).fade.includes(s.defs[id].sector);
    const need = fade ? Math.ceil(T.DELIST_DAYS / 2) : T.DELIST_DAYS;
    if (k.d1.slice(-need).every((b) => b[3] < T.DELIST_BELOW)) bust(s, id, '{N} goes bankrupt after months under a dollar. The stock is delisted.');
  }
  // Deals.
  for (const dl of s.deals.filter((x) => x.close <= s.tradingDay)) {
    if (!s.ids.includes(dl.id)) continue;
    const name = s.defs[dl.id].name;
    if (rand(rs) < T.MERGER_BREAK) {
      s.tickers[dl.id].pool += Math.log(dl.pre / s.tickers[dl.id].px);
      news(s, `${dl.buyer}'s deal for ${name} falls apart. The stock drops back.`, dl.id);
      msg(s, 'bad', `The ${name} takeover broke.`);
    } else {
      const held = s.positions[dl.id]?.qty || 0;
      delist(s, dl.id, dl.offer);
      news(s, `${dl.buyer} completes its takeover of ${name} at ${fmtUsd(dl.offer)} a share.`, dl.id);
      if (held) msg(s, 'good', `${name} was bought out: ${held} shares paid ${fmtUsd(held * dl.offer)}.`);
    }
  }
  s.deals = s.deals.filter((x) => x.close > s.tradingDay);
  // New offers.
  if (rand(rs) < T.MERGERS_PER_YEAR / 252) {
    const ids = stockIds(s).filter((id) => !s.deals.some((d) => d.id === id) && s.tickers[id].d1.length > 20);
    if (ids.length > T.LIST_MIN - 4) {
      const id = ids[randInt(rs, ids.length)];
      const k = s.tickers[id];
      const prem = T.MERGER_PREM[0] + rand(rs) * (T.MERGER_PREM[1] - T.MERGER_PREM[0]);
      const offer = Math.round(k.px * (1 + prem));
      const days = T.MERGER_DAYS[0] + randInt(rs, T.MERGER_DAYS[1] - T.MERGER_DAYS[0] + 1);
      const others = stockIds(s).filter((x) => x !== id && s.defs[x].sector === s.defs[id].sector);
      const buyer = others.length ? s.defs[others[randInt(rs, others.length)]].name : 'A private fund';
      s.deals.push({ id, offer, close: s.tradingDay + days, pre: k.px, buyer });
      k.pool += Math.log((offer * 0.95) / k.px);
      news(s, `${buyer} offers ${fmtUsd(offer)} a share for ${s.defs[id].name}, ${Math.round(prem * 100)}% above the price. Closes in about ${Math.round(days / 5)} weeks.`, id);
    }
  }
}

/**
 * Next company to go public: from the pool while it lasts, then made up. The era's hot
 * sectors and a crisis build-up's target are twice as likely.
 * @param {State} s @returns {Company}
 */
function pickIpo(s) {
  const rs = s.rng.news;
  const hot = [...eraOf(s.world.era).hot];
  const cr = s.world.crisis;
  if (cr && cr.phase === 'build') hot.push(cr.tgt);
  const w = (/** @type {string} */ sec) => (hot.includes(sec) ? 2 : 1);
  const pool = IPO_POOL.filter((x) => !s.defs[x.id] && !s.ipos.some((y) => y.id === x.id));
  if (pool.length) {
    let u = rand(rs) * pool.reduce((a, x) => a + w(x.sector), 0);
    for (const x of pool) { u -= w(x.sector); if (u < 0) return x; }
    return pool[pool.length - 1];
  }
  const secs = SECTORS.flatMap((x) => Array(w(x)).fill(x));
  return genCompany(s, secs[randInt(rs, secs.length)]);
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
  // Announce a new one: always when the market is short of stocks, never when it is full.
  const count = stockIds(s).length + s.ipos.length;
  if (count >= T.LIST_MAX) return;
  const forced = count < T.LIST_MIN && !s.ipos.length;
  if (!forced && rand(rs) >= T.IPO_PER_YEAR / 252) return;
  const next = pickIpo(s);
  const offer = Math.max(100, Math.round(next.px * (0.85 + rand(rs) * 0.15)));
  s.ipos.push({ id: next.id, offer, list: s.tradingDay + T.IPO_LEAD, req: 0, co: next });
  news(s, `${next.name} (${next.id}) plans to go public in two weeks at ${fmtUsd(offer)} a share.`, null);
}

/** @param {State} s @param {Ipo} ipo */
function listIpo(s, ipo) {
  const rs = s.rng.news;
  const p = ipo.co || IPO_POOL.find((x) => x.id === ipo.id);
  if (!p || s.defs[ipo.id]) return;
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

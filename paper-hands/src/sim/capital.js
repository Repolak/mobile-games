// @ts-check
/**
 * Capital (DESIGN §14.4–14.5): big stakes in listed companies (disclosure, board, control,
 * strategy, tender, merge, flip, take private, IPO) and your own fund with hired traders.
 */
import { T } from './tuning.js';
import { chance, pick, rand, normal, randInt } from './rng.js';
import { STYLES, STYLE_IDS, SURNAMES } from '../content/empire.js';
import { SECTORS } from '../content/tickers.js';
import { NAMES } from '../content/social.js';
import { msg, payBill, addIncome, fmtUsd } from './life.js';
import { cpx, addRep } from './progression.js';
import { dateOf } from './clock.js';
import { companyNews } from './news.js';
import { execute } from './orders.js';
import { listTicker, delist, tickerFor } from './corporate.js';
import { queue } from './family.js';
import { chainDef, chainProfit } from './empire.js';
import { netWorth } from './portfolio.js';
import { catLoyal } from './cat.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {{sym:string, disclosed:boolean, board:boolean, control:boolean, strategy:string, setQ:number, g0:number, div0:number, rnd:boolean}} Stake */
/** @typedef {{name:string, sector:string, value:number}} Private */
/** @typedef {{id:number, name:string, style:string, skill:number, ego:number, pay:number, alloc:number, pnl:number, green:number, monthPnl:number}} Trader */
/**
 * @typedef {Object} Fund
 * @property {string} name @property {number} nav unit price (starts at 1) @property {number} peak @property {number} hwm
 * @property {number} you your units (1 unit = 1 cent at nav 1) @property {number} clients client units
 * @property {Trader[]} traders @property {Trader[]} cands hiring candidates
 * @property {number[]} hist weekly nav (last 13) @property {number[]} idx weekly index price (last 13)
 * @property {number} q0 nav at the quarter start @property {number} qIdx index at the quarter start
 * @property {number} weekR your sleeve's growth this week (1 = flat) @property {boolean} dd big drawdown already hit
 * @property {number} aum total assets (cents) @property {number} start day it opened @property {number} nextId
 */

/** Quarter number. @param {State} s */
const quarterOf = (s) => { const d = dateOf(s.day); return d.year * 4 + Math.floor(d.month / 3); };
/** Ownership share needed for control: 50%, Activist (HU17) 30%. @param {State} s */
export const controlAt = (s) => (s.nodes.HU17 ? 0.3 : 0.5);
/** Your share of a company. @param {State} s @param {string} sym */
export function ownPct(s, sym) {
  const k = s.tickers[sym];
  const q = s.positions[sym]?.qty || 0;
  return k && k.shares > 0 && q > 0 ? q / k.shares : 0;
}
/** @param {State} s @param {string} sym */
export const stakeOf = (s, sym) => /** @type {Stake|undefined} */ (s.empire.stakes.find((x) => x.sym === sym));

/**
 * Big trades in regular company stocks (not pennies, coins, index or futures) move the price (DESIGN §14.4): net shares traded today over 1% of the company push it
 * 0.5% × (% net)², up for buys and down for sells, so selling back the same day undoes the push.
 * Returns the price ratio after/before; apply = false only measures it.
 * @param {State} s @param {string} sym @param {number} signed +buy / −sell @param {boolean} [apply]
 */
export function tradeImpact(s, sym, signed, apply = true) {
  const k = s.tickers[sym];
  if (!k || !(k.shares > 0) || !signed || !SECTORS.includes(s.defs[sym]?.sector)) return 1;
  const t = /** @type {any} */ (s.today);
  const net = (t.bought && t.bought[sym]) || 0;
  const f = (/** @type {number} */ q) => { const p = Math.abs(q) / k.shares * 100; return p > 1 ? Math.sign(q) * 0.005 * p * p : 0; };
  const add = f(net + signed) - f(net);
  const dD = add ? Math.sign(add) * Math.log(1 + Math.abs(add)) : 0;
  if (!apply) return Math.exp(dD);
  t.bought = t.bought || {};
  t.bought[sym] = net + signed;
  if (!dD) return 1;
  k.D += dD;
  k.px = Math.max(1, Math.round(Math.exp(k.lf + k.D)));
  k.h = Math.max(k.h, k.px);
  k.l = Math.min(k.l, k.px);
  return Math.exp(dD);
}

/** After the close: disclosure (5%), board seat (10%), control (50%, Activist 30%). Regular companies only. @param {State} s */
export function stakesClose(s) {
  const e = s.empire;
  const cut = controlAt(s);
  for (const sym of s.ids) {
    if (!SECTORS.includes(s.defs[sym].sector)) continue;
    const pct = ownPct(s, sym);
    let st = stakeOf(s, sym);
    if (pct < 0.05) {
      if (st) e.stakes = e.stakes.filter((x) => x !== st);
      continue;
    }
    if (!st) {
      const d = s.defs[sym];
      st = { sym, disclosed: false, board: false, control: false, strategy: 'steady', setQ: -1, g0: d.g, div0: d.div || 0, rnd: false };
      e.stakes.push(st);
      e.stakes.sort((a, b) => (a.sym < b.sym ? -1 : 1));
    }
    if (!st.disclosed) {
      st.disclosed = true;
      companyNews(s, sym, 0.02 + rand(s.rng.news) * 0.03, `Filing: you now own ${Math.round(pct * 100)}% of ${s.defs[sym].name}. Traders pile in behind you.`, 'news', -1);
      addRep(s, 1);
    }
    if (pct >= 0.1 && !st.board) { st.board = true; msg(s, 'good', `You have a board seat at ${s.defs[sym].name}.`); }
    const was = st.control;
    st.control = pct >= cut;
    if (st.control && !was) { msg(s, 'good', `You control ${s.defs[sym].name}! Set its strategy on the Empire page.`); s.today.notes.push(`Control: ${sym}`); }
  }
}

/** Quarterly (on the 1st of Jan/Apr/Jul/Oct): board votes, flip offers, R&D bets, private profits. @param {State} s */
export function stakesQuarter(s) {
  const rs = s.rng.empire;
  for (const st of s.empire.stakes) {
    const k = s.tickers[st.sym];
    const d = s.defs[st.sym];
    if (!k || !d) continue;
    if (st.rnd) {
      st.rnd = false;
      const win = rand(rs) < 0.4;
      k.lf += Math.log(win ? 1.25 : 0.95);
      companyNews(s, st.sym, 0, `${d.name}'s R&D bet ${win ? 'pays off big' : 'falls flat'}.`, 'news', -1);
    }
    if (st.board && !st.control && chance(rs, 0.8)) queue(s, 'e_board', { name: d.name, ref: st.sym });
    if (st.control && chance(rs, 0.3)) {
      const prem = 0.1 + rand(rs) * 0.2 + (s.nodes.CH18 ? 0.1 : 0);
      const qty = s.positions[st.sym]?.qty || 0;
      queue(s, 'e_flip', { amt: Math.round(qty * k.px * (1 + prem)), name: d.name, ref: st.sym });
    }
  }
}

/** Monthly: private companies pay you 8% of value a year and grow. @param {State} s */
export function privatesMonth(s) {
  for (const p of s.empire.privates) {
    const got = Math.round((p.value * 0.08) / 12 * (s.nodes.HU21 ? 1.2 : 1));
    addIncome(s, got, `${p.name} profits`);
    p.value = Math.round(p.value * 1.004);
  }
}

/** Set a controlled company's strategy (once a quarter). @param {State} s @param {string} sym @param {string} strat */
export function setStrategy(s, sym, strat) {
  const st = stakeOf(s, sym);
  if (!st || !st.control) return 'You need control';
  const q = quarterOf(s);
  if (st.setQ === q) return 'One strategy change a quarter';
  const d = s.defs[sym];
  const k = s.tickers[sym];
  st.setQ = q;
  st.strategy = strat;
  d.g = st.g0;
  d.div = st.div0;
  if (strat === 'expand') { d.g = st.g0 + 0.04; d.div = 0; }
  else if (strat === 'cut') { k.lf += Math.log(1.05); d.g = st.g0 - 0.01; addRep(s, -1); }
  else if (strat === 'rnd') st.rnd = true;
  else if (strat === 'dividend') d.div = 0.04;
  else if (strat === 'steady') d.div = 0.02;
  else return 'Unknown strategy';
  return null;
}

/** Tender offer: buy up to control at once, at a 25–40% premium (Dealmaker CH18 −10 points). @param {State} s @param {string} sym */
export function tender(s, sym) {
  const k = s.tickers[sym];
  const d = s.defs[sym];
  if (!k || !d || !(k.shares > 0) || !s.ids.includes(sym) || !SECTORS.includes(d.sector)) return 'Not a listed company';
  if (s.phase !== 'market') return 'Tender offers run during market hours';
  const held = s.positions[sym]?.qty || 0;
  const need = Math.ceil(k.shares * controlAt(s)) - held;
  if (need <= 0) return 'You already have control';
  const prem = 0.25 + rand(s.rng.empire) * 0.15 - (s.nodes.CH18 ? 0.1 : 0);
  const px = Math.round(k.px * (1 + prem));
  if (need * px > s.cash) return `The tender needs ${fmtUsd(need * px)} in your broker account`;
  execute(s, sym, 'buy', need, { px, force: true, noImpact: true, label: 'Tender: ' });
  k.D += Math.log(1 + prem * 0.6);
  k.px = Math.max(1, Math.round(Math.exp(k.lf + k.D)));
  companyNews(s, sym, 0, `Tender offer: you buy control of ${d.name} at ${fmtUsd(px)} a share.`, 'news', -1);
  stakesClose(s);
  return null;
}

/** Take a controlled company private: buy the rest at +30%; it pays you profits monthly. @param {State} s @param {string} sym */
export function takePrivate(s, sym) {
  const st = stakeOf(s, sym);
  const k = s.tickers[sym];
  const d = s.defs[sym];
  if (!st?.control || !k || !d) return 'You need control';
  const held = s.positions[sym]?.qty || 0;
  const px = Math.round(k.px * 1.3);
  const cost = (k.shares - held) * px;
  if (cost > s.cash) return `Buying the rest needs ${fmtUsd(cost)} in your broker account`;
  s.cash -= cost;
  delete s.positions[sym];
  s.empire.privates.push({ name: d.name, sector: d.sector, value: k.shares * k.px });
  s.empire.stakes = s.empire.stakes.filter((x) => x !== st);
  delist(s, sym, px);
  msg(s, 'good', `${d.name} is now private. It pays you profits every month.`);
  return null;
}

/** Merge controlled company b into a (synergy 5–15%, Kingmaker HU22 +15 points, 3% fees). @param {State} s @param {string} a @param {string} b */
export function merge(s, a, b) {
  const sa = stakeOf(s, a);
  const sb = stakeOf(s, b);
  if (!sa?.control || !sb?.control || a === b) return 'You need control of both';
  const ka = s.tickers[a];
  const kb = s.tickers[b];
  const ratio = kb.px / ka.px;
  const qb = s.positions[b]?.qty || 0;
  const pa = s.positions[a];
  if (!pa) return 'You need control of both';
  pa.qty += Math.round(qb * ratio);
  pa.cost += s.positions[b]?.cost || 0;
  ka.shares += Math.round(kb.shares * ratio);
  delete s.positions[b];
  s.empire.stakes = s.empire.stakes.filter((x) => x !== sb);
  delist(s, b, kb.px);
  const syn = 0.05 + rand(s.rng.empire) * 0.1 + (s.nodes.HU22 ? 0.15 : 0);
  ka.lf += Math.log((1 + syn) * 0.97);
  s.flags.merged = true;
  companyNews(s, a, 0, `${s.defs[a].name} merges with ${s.defs[b].name}.`, 'news', -1);
  return null;
}

/**
 * Take your chain or a private company public (IPO Maker, HU23): it lists at $20; you keep 60%
 * and get 40% of the value in cash, less 7% fees.
 * @param {State} s @param {'chain'|'private'} kind @param {string|number} ref chain id or private index
 */
export function goPublic(s, kind, ref) {
  if (!s.nodes.HU23) return 'Needs IPO Maker (HU23)';
  const e = s.empire;
  let name = '';
  let sector = 'retail';
  let value = 0;
  if (kind === 'chain') {
    const c = e.chains.find((x) => x.id === ref);
    const d = chainDef(String(ref));
    if (!c || !d) return "You don't own that";
    if (c.locations < 20) return 'Needs 20 locations';
    name = `${d.name} Group`;
    sector = d.sector;
    value = chainProfit(s, c) * 12 * 12;
    e.chains = e.chains.filter((x) => x !== c);
  } else {
    const p = e.privates[Number(ref)];
    if (!p) return 'No such company';
    ({ name, sector, value } = p);
    e.privates.splice(Number(ref), 1);
  }
  const id = tickerFor(s, name);
  const px = 2000;
  const def = { name, sector, cls: /** @type {any} */ ('growth'), px, beta: 1, gamma: 1, g: 0.08, earnMult: 1, earnOff: randInt(s.rng.news, T.EARN_EVERY), unlock: 0, capM: Math.max(1, Math.round(value / 1e8)), div: 0, mult: 0, h0: 60 };
  listTicker(s, id, def);
  const k = s.tickers[id];
  const keep = Math.round(k.shares * 0.6);
  s.positions[id] = { qty: keep, cost: keep * px };
  s.cash += Math.round(value * 0.4 * 0.93);
  s.flags.ipoDone = true;
  stakesClose(s);
  msg(s, 'good', `${name} (${id}) is public! You keep 60% and banked ${fmtUsd(Math.round(value * 0.4 * 0.93))}.`);
  return null;
}

/** Event choices for stakes and the fund. @param {State} s @param {string} act @param {{amt:number, kid:number, ref?:string}} ev */
export function capitalAct(s, act, ev) {
  const f = s.empire.fund;
  const t = f?.traders.find((x) => x.id === ev.kid);
  if (act === 'eBoardBack') addRep(s, 0.5);
  else if (act === 'eBoardDiv' && ev.ref && s.defs[ev.ref]) s.defs[ev.ref].div = Math.min(0.04, (s.defs[ev.ref].div || 0) + 0.005);
  else if (act === 'eFlip' && ev.ref) {
    const q = s.positions[ev.ref]?.qty || 0;
    if (q > 0) execute(s, ev.ref, 'sell', q, { px: Math.max(1, Math.round(ev.amt / q)), force: true, label: 'Sold stake: ' });
    s.empire.stakes = s.empire.stakes.filter((x) => x.sym !== ev.ref);
  } else if (act === 'eKeep' && t) { t.pay = Math.round(t.pay * 1.2); t.green = 0; }
  else if (act === 'eLetGo' && f && t) fire(s, t.id);
  else if (act === 'eSnub' && t) { t.ego = Math.min(10, t.ego + 1); t.green = 0; }
}

// ---------- Fund ----------

/** Why you can't open a fund yet, or ''. @param {State} s */
export function fundWhy(s) {
  if (s.empire.fund) return 'You run a fund';
  if (!s.nodes.HU13) return 'Needs Fund Founder (HU13)';
  if (s.prog.level < T.FUND_LEVEL) return `Needs level ${T.FUND_LEVEL}`;
  if (netWorth(s) < cpx(s, T.FUND_NW)) return `Needs net worth ${fmtUsd(cpx(s, T.FUND_NW))}`;
  return '';
}

/** Open your fund with a seed from your bank. @param {State} s @param {string} name @param {number} seed */
export function fundStart(s, name, seed) {
  const why = fundWhy(s);
  if (why) return why;
  const min = cpx(s, T.FUND_SEED);
  if (!Number.isInteger(seed) || seed < min) return `Seed it with at least ${fmtUsd(min)}`;
  if (seed > s.bank) return 'Not enough in the bank';
  const nm = String(name || '').trim().slice(0, 28) || 'Paper Hands Capital';
  payBill(s, seed, `Seed: ${nm}`);
  const mkt = s.tickers.MKT?.px || 1;
  /** @type {Fund} */
  const f = { name: nm, nav: 1, peak: 1, hwm: 1, you: seed, clients: 0, traders: [], cands: [], hist: [1], idx: [mkt], q0: 1, qIdx: mkt, weekR: 1, dd: false, aum: seed, start: s.day, nextId: 1 };
  s.empire.fund = f;
  candidates(s);
  queue(s, 'e_fundname');
  msg(s, 'good', `${nm} is open with ${fmtUsd(seed)}.`);
  return null;
}

/** Your stake in the fund (cents). @param {State} s */
export const fundStake = (s) => (s.empire.fund ? Math.round(s.empire.fund.you * s.empire.fund.nav) : 0);

/** Move money between your bank and your fund stake. @param {State} s @param {number} amt +in, −out */
export function fundMove(s, amt) {
  const f = s.empire.fund;
  if (!f) return 'No fund';
  if (!Number.isInteger(amt) || !amt) return 'Enter an amount';
  if (amt > 0) {
    if (amt > s.bank) return 'Not enough in the bank';
    payBill(s, amt, `Into ${f.name}`);
    f.you += amt / f.nav;
  } else {
    const out = Math.min(-amt, fundStake(s));
    f.you -= out / f.nav;
    addIncome(s, out, `Out of ${f.name}`);
  }
  f.aum = Math.round(f.nav * (f.you + f.clients));
  return null;
}

/** Three new trader candidates. @param {State} s */
function candidates(s) {
  const f = s.empire.fund;
  if (!f) return;
  const rs = s.rng.empire;
  f.cands = [];
  for (let i = 0; i < 3; i++) {
    const skill = 1 + randInt(rs, 10);
    f.cands.push({ id: f.nextId++, name: `${pick(rs, NAMES)} ${pick(rs, SURNAMES)}`, style: pick(rs, STYLE_IDS), skill, ego: 1 + randInt(rs, 10), pay: cpx(s, T.TRADER_BASE + T.TRADER_SKILL * skill), alloc: 0, pnl: 0, green: 0, monthPnl: 0 });
  }
}

/** Hire candidate i (seats come from the office tier). @param {State} s @param {number} id */
export function hire(s, id) {
  const f = s.empire.fund;
  if (!f) return 'No fund';
  const seatsNow = [0, 0, 0, 4, 10, 25, 60][s.empire.office] || 0;
  if (f.traders.length >= seatsNow) return seatsNow ? 'No free desks: move to a bigger office' : 'Your traders need an office (tier 3+)';
  const c = f.cands.find((x) => x.id === id);
  if (!c) return 'That candidate is gone';
  f.cands = f.cands.filter((x) => x !== c);
  f.traders.push(c);
  return null;
}

/** @param {State} s @param {number} id */
export function fire(s, id) {
  const f = s.empire.fund;
  if (!f) return 'No fund';
  f.traders = f.traders.filter((x) => x.id !== id);
  return null;
}

/** Set a trader's share of the fund (%); the rest is yours to trade. @param {State} s @param {number} id @param {number} pct */
export function allocate(s, id, pct) {
  const f = s.empire.fund;
  const t = f?.traders.find((x) => x.id === id);
  if (!f || !t) return 'No such trader';
  if (!Number.isInteger(pct) || pct < 0 || pct > 100) return 'Pick 0–100%';
  const others = f.traders.reduce((a, x) => a + (x === t ? 0 : x.alloc), 0);
  if (others + pct > 100) return `Only ${100 - others}% is free`;
  t.alloc = pct;
  return null;
}

/** Your desk's share (%). @param {Fund} f */
export const yourAlloc = (f) => 100 - f.traders.reduce((a, t) => a + t.alloc, 0);

/**
 * After the close: your sleeve follows your own broker account's day (DESIGN decision: the fund
 * mirrors your personal trading, so the same skill drives both).
 * @param {State} s
 */
export function fundClose(s) {
  const f = s.empire.fund;
  if (!f) return;
  const eq0 = s.today.eq0;
  const r = eq0 > cpx(s, 100000) ? Math.max(-0.5, Math.min(0.5, s.today.pnl / eq0)) : 0;
  f.weekR *= 1 + r;
}

/** A trader's weekly return (style, skill, market mood, crisis phase). @param {State} s @param {Trader} t */
function traderWeek(s, t) {
  const st = STYLES[/** @type {keyof typeof STYLES} */ (t.style)];
  let mu = st.mu + (t.skill - 5) * 0.0008;
  const phase = s.world.crisis?.phase;
  if (t.style === 'scalper' && s.market.regime === 'panic') mu *= 0.5;
  if (t.style === 'value' && phase === 'recovery') mu *= 2;
  if (t.style === 'momentum' && phase === 'crash') mu -= 0.03;
  if (t.style === 'quant' && s.world.flash) mu -= 0.04;
  if (t.style === 'macro' && phase) mu += 0.01;
  return mu + st.sd * normal(s.rng.empire);
}

/** Saturday: returns, fees, client money in and out. @param {State} s */
export function fundWeek(s) {
  const f = s.empire.fund;
  if (!f) return;
  const aum0 = f.nav * (f.you + f.clients);
  let R = (yourAlloc(f) / 100) * (f.weekR - 1);
  for (const t of f.traders) {
    const r = traderWeek(s, t);
    const pnl = Math.round(aum0 * (t.alloc / 100) * r);
    t.pnl += pnl;
    t.monthPnl += pnl;
    R += (t.alloc / 100) * r;
  }
  f.weekR = 1;
  f.nav = Math.max(0.0001, Math.round(f.nav * (1 + R) * 1e6) / 1e6);
  // Management fee: 2% a year of client money, weekly.
  const fee = Math.round(f.clients * f.nav * T.FUND_MGMT / 52);
  if (fee > 0) { f.clients -= fee / f.nav; addIncome(s, fee, `${f.name}: management fee`); }
  // Drawdown over 25% from the peak: half the clients leave, reputation −5.
  if (f.nav > f.peak) { f.peak = f.nav; f.dd = false; }
  if (!f.dd && f.nav < f.peak * 0.75) {
    f.dd = true;
    f.clients *= 0.5;
    addRep(s, -5);
    msg(s, 'bad', `${f.name} is down 25% from its peak. Half your clients pulled out.`);
  }
  // Inflow from the 13-week record against the index.
  const mkt = s.tickers.MKT?.px || 1;
  f.hist.push(f.nav); f.idx.push(mkt);
  if (f.hist.length > 14) { f.hist.shift(); f.idx.shift(); }
  const r13 = f.nav / f.hist[0] - 1;
  const i13 = mkt / f.idx[0] - 1;
  const rep = s.prog.rep;
  const base = cpx(s, T.FUND_INFLOW) * (1 + rep / 10);
  const perf = Math.max(0, Math.min(3, 1 + 4 * (r13 - i13)));
  const inflow = Math.round(base * (1 + rep / 50) * perf * (s.nodes.HU14 ? 1.25 : 1) * (s.nodes.CH17 ? 1.15 : 1));
  if (inflow > 0) f.clients += inflow / f.nav;
  f.aum = Math.round(f.nav * (f.you + f.clients));
}

/** On the 1st: trader pay, poaching, rogue traders, streaks, new candidates; quarterly fees and redemptions. @param {State} s */
export function fundMonth(s) {
  const f = s.empire.fund;
  if (!f) return;
  const rs = s.rng.empire;
  const loyal = (s.nodes.CH13 ? 0.5 : 1) * catLoyal(s);
  for (const t of [...f.traders]) {
    payBill(s, Math.round(t.pay / 12 + Math.max(0, t.monthPnl) * 0.1), `${t.name}: pay`);
    t.green = t.monthPnl > 0 ? t.green + 1 : 0;
    t.monthPnl = 0;
    if ((t.style === 'yolo' || t.ego >= 8) && chance(rs, 0.005 * loyal)) {
      const loss = Math.round(f.aum * (t.alloc / 100) * (0.05 + rand(rs) * 0.25));
      f.nav = Math.max(0.0001, f.nav * (1 - loss / Math.max(1, f.aum)));
      addRep(s, -8);
      fire(s, t.id);
      queue(s, 'e_rogue', { amt: loss, name: t.name });
      continue;
    }
    if (t.ego >= 7 && chance(rs, 0.03 * loyal)) queue(s, 'e_poach', { kid: t.id, name: t.name });
    else if (t.green >= 3) queue(s, 'e_star', { kid: t.id, name: t.name });
  }
  candidates(s);
  const d = dateOf(s.day);
  if (d.month % 3 === 0) {
    // Performance fee: 20% of client gains above the high-water mark.
    if (f.nav > f.hwm) {
      const fee = Math.round(0.2 * (f.nav - f.hwm) * f.clients);
      if (fee > 0) { f.clients -= fee / f.nav; addIncome(s, fee, `${f.name}: performance fee`); }
      f.hwm = f.nav;
    }
    const mkt = s.tickers.MKT?.px || 1;
    if (f.nav / f.q0 - 1 < mkt / f.qIdx - 1 - 0.1) {
      f.clients *= 1 - 0.15 * (s.nodes.CH9 ? 0.75 : 1);
      msg(s, 'bad', `${f.name} lagged the index by 10+ points. Some clients redeemed.`);
    }
    f.q0 = f.nav;
    f.qIdx = mkt;
  }
  f.aum = Math.round(f.nav * (f.you + f.clients));
}

/** Private companies and your fund stake (stocks count in your broker equity). @param {State} s */
export function capitalValue(s) {
  const e = s.empire;
  if (!e) return 0;
  return e.privates.reduce((a, p) => a + p.value, 0) + fundStake(s);
}

// @ts-check
/**
 * Empire (DESIGN §14.1–14.3, 14.6): rental buildings, land and development, business chains, offices.
 * Weekly items post on Saturday, monthly items on the 1st. Stakes and the fund live in capital.js.
 */
import { T } from './tuning.js';
import { chance, pick, rand, randInt } from './rng.js';
import { RE_TYPES, LOTS, BUILDS, CHAINS, CHAIN_LEVELS, OFFICES, SURNAMES } from '../content/empire.js';
import { NAMES } from '../content/social.js';
import { msg, payBill, addIncome, fmtUsd } from './life.js';
import { cpx } from './progression.js';
import { dateOf } from './clock.js';
import { loanRate, addLoan, closeAssetLoan } from './finance.js';
import { eraOf } from './world.js';
import { queue } from './family.js';
import { capitalValue } from './capital.js';

/** @typedef {import('./state.js').State} State */
/**
 * @typedef {{id:number, kind:string, name:string, units:number, occ:number, rent:number, value:number, raise:number, raiseYear:number, refiYear:number, built:boolean}} Building
 * @typedef {{id:string, locations:number, opening:number[], level:number, managers:{name:string, skill:number, sam?:boolean}[], cutUntil:number, cuts:number, acted:string, invested:number, last:number}} Chain
 * @typedef {{id:number, kind:string, cost:number, due:number, hpi0:number, spent:number}} Build
 * @typedef {Object} Empire
 * @property {number} office office tier 1–6
 * @property {Building[]} buildings
 * @property {{kind:string, price:number, est:number}[]} listings
 * @property {{size:string, price:number}[]} lots lots for sale
 * @property {{id:number, size:string, value:number}[]} land land you own
 * @property {Build[]} builds
 * @property {Chain[]} chains
 * @property {any[]} stakes see capital.js
 * @property {any[]} privates see capital.js
 * @property {any} fund see capital.js
 * @property {number} chores repairs you do yourself (each costs a weekend slot)
 * @property {number} hpi housing index last month
 * @property {number} nextId
 */

/** @returns {Empire} */
export function newEmpire() {
  return { office: 1, buildings: [], listings: [], lots: [], land: [], builds: [], chains: [], stakes: [], privates: [], fund: null, chores: 0, hpi: 1, nextId: 1 };
}

/** @param {string} id */
export const reType = (id) => RE_TYPES.find((t) => t.id === id);
/** @param {string} id */
export const chainDef = (id) => CHAINS.find((c) => c.id === id);
/** Empire income multiplier: Mogul (HU21) +20%. @param {State} s */
const mogul = (s) => (s.nodes.HU21 ? 1.2 : 1);

/** Rental units you own (buildings + rented homes). @param {State} s */
export const unitsOwned = (s) => s.empire.buildings.reduce((a, b) => a + b.units, 0) + s.fin.homes.filter((h) => h.rented).length;
/** Rentals you own (buildings + rented homes). @param {State} s */
const rentalsOwned = (s) => s.empire.buildings.length + s.fin.homes.filter((h) => h.rented).length;

/** Why you can't buy this building type yet, or ''. @param {State} s @param {typeof RE_TYPES[number]} t */
export function reNeed(s, t) {
  if (t.build) return 'Build only';
  if (t.need === 'landlord' && !s.nodes.HU7 && rentalsOwned(s) < 2) return 'Needs Landlord (HU7) or 2 rentals';
  if (t.need === 'units20' && unitsOwned(s) < 20) return 'Needs 20 units owned';
  return '';
}

/** True value of a building type today (× housing index). @param {State} s @param {string} kind */
const trueValue = (s, kind) => Math.round((reType(kind)?.price || 0) * s.fin.hpi);

/** Monthly: 6 building listings (some bargains, some overpriced) and 2 land lots. @param {State} s */
export function refreshListings(s) {
  const rs = s.rng.empire;
  const e = s.empire;
  const kinds = RE_TYPES.filter((t) => !t.build);
  e.listings = [];
  for (let i = 0; i < 6; i++) {
    const t = kinds[randInt(rs, kinds.length)];
    const v = trueValue(s, t.id);
    e.listings.push({ kind: t.id, price: Math.round(v * (0.85 + rand(rs) * 0.3)), est: Math.round(v * (0.95 + rand(rs) * 0.1)) });
  }
  e.lots = [];
  if (s.nodes.HU12) for (let i = 0; i < 2; i++) { const l = pick(rs, LOTS); e.lots.push({ size: l.id, price: Math.round(l.price * s.fin.hpi * (0.9 + rand(rs) * 0.2)) }); }
}

/** Buy listing i, cash or mortgage (25% down). Returns an error or null. @param {State} s @param {number} i @param {boolean} loan */
export function reBuy(s, i, loan) {
  const e = s.empire;
  const li = e.listings[i];
  const t = li && reType(li.kind);
  if (!li || !t) return 'That listing is gone';
  const why = reNeed(s, t);
  if (why) return why;
  const price = Math.round(li.price * (s.nodes.HU8 ? 0.95 : 1));
  const fees = Math.round(price * 0.03);
  const id = e.nextId++;
  if (loan) {
    const rate = loanRate(s, 'mortgage');
    if (rate === null) return 'Mortgage denied: credit score too low';
    const down = Math.round(price * 0.25);
    if (down + fees > s.bank) return `You need ${fmtUsd(down + fees)} (25% down plus fees)`;
    payBill(s, down + fees, `${t.name}: down payment and fees`);
    addLoan(s, 'mortgage', `Mortgage: ${t.name}`, price - down, 360, rate, `bld:${id}`);
  } else {
    if (price + fees > s.bank) return 'Not enough in the bank';
    payBill(s, price + fees, t.name);
  }
  e.buildings.push({ id, kind: t.id, name: t.name, units: t.units, occ: Math.round(t.units * 0.75), rent: cpx(s, t.rent), value: trueValue(s, t.id), raise: 0, raiseYear: 0, refiYear: 0, built: false });
  e.listings.splice(i, 1);
  msg(s, 'good', `You own a ${t.name.toLowerCase()} (${t.units} unit${t.units > 1 ? 's' : ''}).`);
  return null;
}

/** @param {State} s @param {number} id */
const bld = (s, id) => s.empire.buildings.find((b) => b.id === id);

/** Sell a building (6% fees; its loans are paid off). @param {State} s @param {number} id */
export function reSell(s, id) {
  const b = bld(s, id);
  if (!b) return "You don't own that";
  const owed = closeAssetLoan(s, `bld:${id}`);
  const net = Math.round(b.value * 0.94) - owed;
  if (net >= 0) addIncome(s, net, `Sold ${b.name}`);
  else payBill(s, -net, `Loan left after selling ${b.name}`);
  s.empire.buildings = s.empire.buildings.filter((x) => x !== b);
  return null;
}

/** Yearly rent raise 0–5% (above 3% doubles move-outs this year). @param {State} s @param {number} id @param {number} pct */
export function reRaise(s, id, pct) {
  const b = bld(s, id);
  if (!b) return "You don't own that";
  if (!Number.isInteger(pct) || pct < 0 || pct > 5) return 'Pick 0–5%';
  const y = dateOf(s.day).year;
  if (b.raiseYear === y) return 'One rent change a year';
  b.rent = Math.round(b.rent * (1 + pct / 100));
  b.raise = pct;
  b.raiseYear = y;
  return null;
}

/** Yearly cash-out refinance up to 75% of value. @param {State} s @param {number} id */
export function reRefi(s, id) {
  const b = bld(s, id);
  if (!b) return "You don't own that";
  const y = dateOf(s.day).year;
  if (b.refiYear === y) return 'One refinance a year';
  const rate = loanRate(s, 'mortgage');
  if (rate === null) return 'Credit score too low';
  const owed = s.fin.loans.filter((l) => l.asset === `bld:${id}`).reduce((a, l) => a + l.bal, 0);
  const out = Math.round(b.value * 0.75) - owed;
  if (out < 100000) return 'Not enough equity to cash out';
  addLoan(s, 'mortgage', `Refinance: ${b.name}`, out, 360, rate, `bld:${id}`);
  addIncome(s, out, `Cash-out refinance: ${b.name}`);
  b.refiYear = y;
  return null;
}

/** Buy a land lot (needs Developer, HU12). @param {State} s @param {number} i */
export function lotBuy(s, i) {
  const e = s.empire;
  if (!s.nodes.HU12) return 'Needs Developer (HU12)';
  const l = e.lots[i];
  if (!l) return 'That lot is gone';
  if (l.price > s.bank) return 'Not enough in the bank';
  payBill(s, l.price, 'Land');
  e.land.push({ id: e.nextId++, size: l.size, value: l.price });
  e.lots.splice(i, 1);
  return null;
}

/**
 * Start building on your land. loan = take a construction loan for 70% (mortgage rate + 1).
 * @param {State} s @param {number} landId @param {boolean} loan
 */
export function buildStart(s, landId, loan) {
  const e = s.empire;
  const land = e.land.find((x) => x.id === landId);
  if (!land) return 'No such lot';
  const kind = LOTS.find((x) => x.id === land.size)?.build || '';
  const b = /** @type {Record<string, {name:string, units:number, cost:number, weeks:number}>} */ (BUILDS)[kind];
  if (!b) return 'Nothing fits there';
  if (kind === 'tower' && !s.nodes.HU24) return 'Towers need Skyline (HU24)';
  const cost = cpx(s, b.cost);
  const id = e.nextId++;
  const cash = loan ? Math.round(cost * 0.3) : cost;
  if (cash > s.bank) return `You need ${fmtUsd(cash)} in the bank`;
  if (loan) {
    const rate = loanRate(s, 'mortgage');
    if (rate === null) return 'Construction loan denied';
    addLoan(s, 'mortgage', `Construction loan: ${b.name}`, cost - cash, 360, rate + 0.01, `bld:${id}`);
  }
  payBill(s, cash, `Building: ${b.name}`);
  const weeks = Math.round(b.weeks * (s.nodes.HU20 ? 0.75 : 1));
  e.builds.push({ id, kind, cost, due: s.day + weeks * 7, hpi0: s.fin.hpi, spent: cost + land.value });
  e.land = e.land.filter((x) => x !== land);
  msg(s, 'good', `Construction started: ${b.name}. Done in about ${weeks} weeks.`);
  return null;
}

/** Buy a first business location. @param {State} s @param {string} type */
export function chainBuy(s, type) {
  const d = chainDef(type);
  if (!d) return 'Unknown business';
  const e = s.empire;
  if (e.chains.some((c) => c.id === type)) return 'You own one: expand it instead';
  if (e.chains.length < d.need) return `Own ${d.need} business${d.need > 1 ? 'es' : ''} first`;
  const cost = Math.round(cpx(s, d.first) * (s.nodes.HU8 ? 0.95 : 1));
  if (cost > s.bank) return 'Not enough in the bank';
  payBill(s, cost, d.name);
  e.chains.push({ id: type, locations: 1, opening: [], level: 1, managers: [], cutUntil: -1, cuts: 0, acted: '', invested: cost, last: 0 });
  msg(s, 'good', `You own a ${d.name.toLowerCase()}! Profits arrive on the 1st.`);
  return null;
}

/** Cost of the next location. @param {State} s @param {Chain} c */
export function expandCost(s, c) {
  const d = chainDef(c.id);
  return d ? Math.round(cpx(s, d.first) * (1 + 0.05 * (c.locations + c.opening.length)) * (s.nodes.HU11 ? 0.8 : 1)) : 0;
}
/** Cost to upgrade quality. @param {State} s @param {Chain} c */
export const upgradeCost = (s, c) => Math.round(cpx(s, chainDef(c.id)?.first || 0) * 0.75 * c.level * (c.locations + c.opening.length));
/** Managers needed: 1 per 3 locations from 3 locations. @param {Chain} c */
export const managersNeeded = (c) => (c.locations >= 3 ? Math.ceil(c.locations / 3) : 0);
/** Average profit a month (no luck), for cash-out and IPO value. @param {State} s @param {Chain} c */
export function chainProfit(s, c) {
  const d = chainDef(c.id);
  if (!d) return 0;
  const era = eraOf(s.world.era);
  const eraMult = era.hot.includes(d.sector) ? 1.15 : era.fade.includes(d.sector) ? 0.85 : 1;
  const skill = c.managers.length ? c.managers.reduce((a, m) => a + m.skill, 0) / c.managers.length : 5.5;
  const quality = Math.max(0.5, CHAIN_LEVELS[c.level - 1] * (1 + ((skill - 5.5) / 4.5) * 0.15) - 0.1 * c.cuts);
  const short = c.managers.length < managersNeeded(c) ? 0.7 : 1;
  const cut = s.day < c.cutUntil ? 1.15 : 1;
  return Math.round(cpx(s, d.profit) * c.locations * quality * eraMult * short * cut * (s.nodes.HU6 ? 1.15 : 1) * mogul(s));
}
/**
 * One manager's monthly wage: 35% of the base profit of the 3 locations they run (at least $1k),
 * × CPI (Manager HU9 −20%). Scales with the business so hiring never sinks a small chain.
 * @param {State} s @param {Chain} c
 */
export function managerWage(s, c) {
  const d = chainDef(c.id);
  return Math.round(cpx(s, Math.max(T.MANAGER_MIN, (d ? d.profit : 0) * 3 * T.MANAGER_SHARE)) * (s.nodes.HU9 ? 0.8 : 1));
}
/** Monthly pay for all of a chain's managers. @param {State} s @param {Chain} c */
export const managerPay = (s, c) => c.managers.length * managerWage(s, c);

/** Make a manager or trader: name, skill 1–10. @param {State} s */
export function person(s) {
  const rs = s.rng.empire;
  return { name: `${pick(rs, NAMES)} ${pick(rs, SURNAMES)}`, skill: 1 + randInt(rs, 10) };
}

/**
 * The monthly decision for a chain (one a month): expand, upgrade, cut costs, cash out.
 * @param {State} s @param {string} type @param {'expand'|'upgrade'|'cut'|'cashout'} act
 */
export function chainAct(s, type, act) {
  const e = s.empire;
  const c = e.chains.find((x) => x.id === type);
  const d = chainDef(type);
  if (!c || !d) return "You don't own that";
  const d0 = dateOf(s.day);
  const month = `${d0.year}-${d0.month}`;
  if (c.acted === month) return 'One decision a month per business';
  if (act === 'expand') {
    if (c.locations + c.opening.length >= d.max) return `${d.max} locations is the most`;
    const cost = expandCost(s, c);
    if (cost > s.bank) return 'Not enough in the bank';
    payBill(s, cost, `${d.name}: new location`);
    c.invested += cost;
    c.opening.push(s.day + 56);
    msg(s, 'good', `New ${d.name.toLowerCase()} location opens in 8 weeks.`);
  } else if (act === 'upgrade') {
    if (c.level >= 3) return 'Top quality already';
    const cost = upgradeCost(s, c);
    if (cost > s.bank) return 'Not enough in the bank';
    payBill(s, cost, `${d.name}: upgrade`);
    c.invested += cost;
    c.level++;
  } else if (act === 'cut') {
    c.cutUntil = s.day + 182;
    c.cuts++;
  } else if (act === 'cashout') {
    const got = Math.round(chainProfit(s, c) * 36 * (0.8 + rand(s.rng.empire) * 0.4));
    addIncome(s, got, `Sold ${d.name}`);
    e.chains = e.chains.filter((x) => x !== c);
    msg(s, 'good', `Sold your ${d.name.toLowerCase()} for ${fmtUsd(got)}.`);
    return null;
  } else return 'Unknown decision';
  c.acted = month;
  return null;
}

/** Hire a manager for a chain (or fire one: idx ≥ 0). @param {State} s @param {string} type @param {number} [fire] */
export function chainStaff(s, type, fire = -1) {
  const c = s.empire.chains.find((x) => x.id === type);
  if (!c) return "You don't own that";
  if (fire >= 0) { c.managers.splice(fire, 1); return null; }
  if (c.managers.length >= Math.max(1, managersNeeded(c)) + 1) return 'Enough managers';
  c.managers.push(person(s));
  return null;
}

/** Office tier change: tier 2 costs once; 3–6 are rented monthly. @param {State} s @param {number} tier */
export function officeMove(s, tier) {
  const o = OFFICES.find((x) => x.tier === tier);
  if (!o) return 'Unknown office';
  const e = s.empire;
  if (tier === e.office) return 'You are already there';
  const traders = e.fund ? e.fund.traders.length : 0;
  if (traders > o.seats && tier > 2) return `You have ${traders} traders; it seats ${o.seats}`;
  if (tier <= 2 && traders > 0) return 'Your traders need a desk';
  if (o.cost) {
    const c = cpx(s, o.cost);
    if (c > s.bank) return 'Not enough in the bank';
    payBill(s, c, o.name);
  }
  e.office = tier;
  msg(s, 'good', `Moved into: ${o.name}.`);
  return null;
}
/** Office rent a month (the top floor is free if you own a tower). @param {State} s */
export function officeRent(s) {
  const o = OFFICES.find((x) => x.tier === s.empire.office);
  if (!o) return 0;
  if (o.tier === 6 && s.empire.buildings.some((b) => b.kind === 'tower')) return 0;
  return cpx(s, o.rent);
}
/** Trader seats in your office. @param {State} s */
export const seats = (s) => OFFICES.find((x) => x.tier === s.empire.office)?.seats || 0;

/** Every morning: builds that finish, locations that open. @param {State} s */
export function empireDay(s) {
  const e = s.empire;
  for (const b of [...e.builds]) {
    if (s.day < b.due) continue;
    const t = reType(b.kind);
    const spec = /** @type {Record<string, {name:string, units:number}>} */ (BUILDS)[b.kind];
    if (!t || !spec) continue;
    const value = Math.round(b.spent * (1.1 + rand(s.rng.empire) * 0.4) * (s.fin.hpi / b.hpi0));
    e.buildings.push({ id: b.id, kind: b.kind, name: spec.name, units: spec.units, occ: 0, rent: cpx(s, t.rent), value, raise: 0, raiseYear: 0, refiYear: 0, built: true });
    e.builds = e.builds.filter((x) => x !== b);
    msg(s, 'good', `${spec.name} finished! Appraised at ${fmtUsd(value)}. Units start filling this week.`);
    s.today.notes.push(`Built: ${spec.name}`);
  }
  for (const c of e.chains) {
    const open = c.opening.filter((d) => d <= s.day).length;
    if (open) { c.locations += open; c.opening = c.opening.filter((d) => d > s.day); }
  }
}

/** Saturday: vacant units fill (35%, Landlord 45%). @param {State} s */
export function empireWeek(s) {
  const rs = s.rng.empire;
  const p = s.nodes.HU7 ? 0.45 : 0.35;
  for (const b of s.empire.buildings) {
    let fill = 0;
    for (let i = b.occ; i < b.units; i++) if (rand(rs) < p) fill++;
    b.occ += fill;
  }
}

/** On the 1st: rent, repairs, management, values, chains, office, build events, listings. @param {State} s */
export function empireMonth(s) {
  const rs = s.rng.empire;
  const e = s.empire;
  const y = dateOf(s.day).year;
  const hg = e.hpi > 0 ? s.fin.hpi / e.hpi : 1;
  e.hpi = s.fin.hpi;
  const managed = unitsOwned(s) >= 9;
  let rent = 0;
  for (const b of e.buildings) {
    b.value = Math.round(b.value * hg);
    rent += b.occ * b.rent;
    const leave = reType(b.kind)?.lease ? 1 / 36 : b.raiseYear === y && b.raise > 3 ? 0.08 : 0.04;
    let out = 0;
    for (let i = 0; i < b.occ; i++) if (rand(rs) < leave) out++;
    b.occ -= out;
    if (chance(rs, 0.08)) {
      const cost = Math.round(b.value * (0.01 + rand(rs) * 0.03) * (s.nodes.HU7 ? 0.8 : 1));
      payBill(s, cost, `Repairs: ${b.name}`);
      if (!managed) e.chores++;
    }
  }
  for (const l of e.land) l.value = Math.round(l.value * hg);
  if (rent) {
    addIncome(s, Math.round(rent * mogul(s)), 'Rent from your buildings');
    if (managed) payBill(s, Math.round(rent * 0.06), 'Property manager');
  }
  // Chains: profit (luck per month), manager pay; Delegation (HU25) hires missing managers.
  for (const c of e.chains) {
    const d = chainDef(c.id);
    if (!d) continue;
    if (s.nodes.HU25) while (c.managers.length < managersNeeded(c)) c.managers.push(person(s));
    const p = Math.round(chainProfit(s, c) * (1 + (rand(rs) * 2 - 1) * d.sd * 0.8));
    c.last = p;
    if (p >= 0) addIncome(s, p, `${d.name} profit`);
    else payBill(s, -p, `${d.name} loss`);
    const pay = managerPay(s, c);
    if (pay) payBill(s, pay, `${d.name}: managers`);
  }
  const or = officeRent(s);
  if (or) payBill(s, or, 'Office rent');
  // Build events: 3% a month (overrun odds halved with Builder, HU20).
  for (const b of e.builds) {
    if (!chance(rs, 0.03)) continue;
    const r = rand(rs);
    const over = s.nodes.HU20 ? 0.17 : 0.34;
    if (r < over) queue(s, 'e_overrun', { amt: Math.round(b.cost * 0.25), kid: b.id });
    else if (r < 0.67) queue(s, 'e_delay', { kid: b.id });
    else queue(s, 'e_permit', { amt: Math.round(b.cost * 0.02), kid: b.id });
  }
  refreshListings(s);
}

/** Event choices for empire events. @param {State} s @param {string} act @param {{amt:number, kid:number}} ev */
export function buildAct(s, act, ev) {
  const b = s.empire.builds.find((x) => x.id === ev.kid);
  if (!b) return;
  if (act === 'eOverrun') { payBill(s, ev.amt, 'Build overrun'); b.spent += ev.amt; }
  else if (act === 'eDelay') b.due += 56;
  else if (act === 'ePermitPay') payBill(s, ev.amt, 'Permit fees');
  else if (act === 'ePermitWait') b.due += 84;
  else if (act === 'ePermitFavor') {
    const q = Math.floor(s.day / 91);
    if (!s.nodes.CH23 || s.flags.favorQ === q) b.due += 84;
    else s.flags.favorQ = q;
  }
}

/** Everything the empire is worth (buildings, land, builds at cost, chains at 70% of invested, stakes and fund). @param {State} s */
export function empireValue(s) {
  const e = s.empire;
  if (!e) return 0;
  return e.buildings.reduce((a, b) => a + b.value, 0) + e.land.reduce((a, l) => a + l.value, 0)
    + e.builds.reduce((a, b) => a + b.spent, 0) + e.chains.reduce((a, c) => a + Math.round(c.invested * T.BIZ_RESALE), 0)
    + capitalValue(s);
}

/** Empire money flows for the Money tab (a typical month). @param {State} s */
export function empireFlow(s) {
  const e = s.empire;
  /** @type {[string, number][]} */
  const rows = [];
  const rent = e.buildings.reduce((a, b) => a + b.occ * b.rent, 0);
  if (rent) rows.push(['Building rents', Math.round(rent * mogul(s) * (unitsOwned(s) >= 9 ? 0.94 : 1))]);
  for (const c of e.chains) rows.push([chainDef(c.id)?.name || c.id, chainProfit(s, c) - managerPay(s, c)]);
  const or = officeRent(s);
  if (or) rows.push(['Office rent', -or]);
  return rows;
}


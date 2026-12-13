// @ts-check
/** Savings, credit score, loans, car, property and businesses. Money in int cents. */
import { T } from './tuning.js';
import { chance, normal, rand } from './rng.js';
import { CARS, PROPERTIES, BUSINESSES, BIZ_MAX_LEVEL, BIZ_LEVEL_MULT } from '../content/assets.js';
import { msg, payBill, addIncome, fmtUsd, clamp, clampS, luxValue } from './life.js';
import { cpi, cpx } from './progression.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {import('./state.js').Loan} Loan */

/** @param {State} s */
export const carOf = (s) => (s.fin.car ? CARS.find((c) => c.id === s.fin.car?.id) || null : null);
/** @param {string} id */
export const propDef = (id) => PROPERTIES.find((p) => p.id === id);
/** Car price today: × CPI, Haggler (CH8) −8%. @param {State} s @param {number} base */
export const carPrice = (s, base) => Math.round(cpx(s, base) * (s.nodes.CH8 ? 0.92 : 1));
/** Home price today: × the housing index, Negotiator (HU8) −5%. @param {State} s @param {number} base */
export const homePrice = (s, base) => Math.round(base * s.fin.hpi * (s.nodes.HU8 ? 0.95 : 1));
/** Business price today: × CPI, Negotiator (HU8) −5%. @param {State} s @param {number} base */
export const bizPrice = (s, base) => Math.round(cpx(s, base) * (s.nodes.HU8 ? 0.95 : 1));
/** Monthly home upkeep: 1% of its value a year. @param {{value:number}} h */
export const homeUpkeep = (h) => Math.round(h.value * 0.01 / 12);
/** @param {string} id */
export const bizDef = (id) => BUSINESSES.find((b) => b.id === id);
/** The owned home you live in, if any. @param {State} s */
export const ownHome = (s) => (s.fin.home ? propDef(s.fin.home) || null : null);

/** Credit score band. @param {number} c */
export const creditBand = (c) => (c >= 760 ? 'Excellent' : c >= 700 ? 'Good' : c >= 640 ? 'Fair' : c >= 580 ? 'Poor' : 'Bad');

/** @param {State} s @param {number} d */
export function creditAdd(s, d) {
  s.fin.credit = Math.max(300, Math.min(850, Math.round(s.fin.credit + d)));
}

/**
 * Annual rate for a loan kind, or null when denied.
 * @param {State} s @param {'mortgage'|'auto'|'student'|'personal'} kind
 */
export function loanRate(s, kind) {
  const c = s.fin.credit;
  const min = { mortgage: 620, auto: 560, student: 450, personal: 580 }[kind];
  if (c < min) return null;
  const base = { mortgage: 0.06, auto: 0.07, student: 0.055, personal: 0.11 }[kind];
  return Math.round((Math.max(0.01, base + Math.max(0, 760 - c) * 0.0003 - (s.nodes.HU15 ? 0.0075 : 0))) * 10000) / 10000;
}

/** Monthly payment for an amortized loan. @param {number} amt @param {number} rate @param {number} months */
export function payment(amt, rate, months) {
  const r = rate / 12;
  return Math.round(r === 0 ? amt / months : (amt * r) / (1 - Math.pow(1 + r, -months)));
}

/**
 * Create a loan. The caller decides where the money goes.
 * @param {State} s @param {Loan['kind']} kind @param {string} label @param {number} amt
 * @param {number} months @param {number} rate @param {string|null} asset
 */
export function addLoan(s, kind, label, amt, months, rate, asset) {
  const l = { id: s.nextId++, kind, label, bal: amt, rate, pay: payment(amt, rate, months), asset };
  s.fin.loans.push(l);
  return l;
}

/** Most you can borrow as a personal loan right now. @param {State} s */
export function personalLimit(s) {
  const c = s.fin.credit;
  const cap = c >= 760 ? 2500000 : c >= 700 ? 1500000 : c >= 640 ? 800000 : c >= 580 ? 300000 : 0;
  const owed = s.fin.loans.filter((l) => l.kind === 'personal').reduce((a, l) => a + l.bal, 0);
  return Math.max(0, cap - owed);
}

/** Total owed on loans (not the credit card). @param {State} s */
export const loanTotal = (s) => s.fin.loans.reduce((a, l) => a + l.bal, 0);

/** @param {State} s */
export const homesValue = (s) => s.fin.homes.reduce((a, h) => a + h.value, 0);
/** @param {State} s */
export const bizValue = (s) => s.fin.biz.reduce((a, b) => a + Math.round(b.invested * T.BIZ_RESALE), 0);
/** Everything outside the bank and broker: savings, car, homes, businesses. @param {State} s */
export const assetValue = (s) => s.fin.savings + (s.fin.car ? s.fin.car.value : 0) + homesValue(s) + bizValue(s) + luxValue(s);

/** Pay a loan down early. @param {State} s @param {number} id @param {number} amt */
export function payLoan(s, id, amt) {
  const l = s.fin.loans.find((x) => x.id === id);
  if (!l) return 'No such loan';
  const a = Math.min(amt, l.bal, s.bank);
  if (a <= 0) return 'Not enough in the bank';
  s.bank -= a;
  l.bal -= a;
  if (l.bal <= 0) { s.fin.loans = s.fin.loans.filter((x) => x.id !== id); msg(s, 'good', `${l.label} paid off!`); creditAdd(s, 10); }
  return null;
}

/** Remove the loan tied to an asset and return what was owed. @param {State} s @param {string} asset */
function closeAssetLoan(s, asset) {
  const l = s.fin.loans.find((x) => x.asset === asset);
  if (!l) return 0;
  s.fin.loans = s.fin.loans.filter((x) => x !== l);
  return l.bal;
}

/** @param {State} s @param {string} id @param {boolean} loan */
export function buyCar(s, id, loan) {
  const c = CARS.find((x) => x.id === id);
  if (!c) return 'Unknown car';
  if (s.fin.car) return 'Sell your car first';
  const price = carPrice(s, c.price);
  if (loan) {
    const rate = loanRate(s, 'auto');
    if (rate === null) return 'Car loan denied: credit score too low';
    const down = Math.round(price * 0.1);
    if (down > s.bank) return `You need ${fmtUsd(down)} down`;
    payBill(s, down, `${c.name} down payment`);
    addLoan(s, 'auto', `Car loan: ${c.name}`, price - down, 60, rate, 'car');
  } else {
    if (price > s.bank) return 'Not enough in the bank';
    payBill(s, price, c.name);
  }
  s.fin.car = { id, value: price };
  msg(s, 'good', `You bought a ${c.name.toLowerCase()}! Less tired after work.`);
  return null;
}

/** @param {State} s */
export function sellCar(s) {
  const car = s.fin.car;
  if (!car) return 'No car';
  const owed = closeAssetLoan(s, 'car');
  const net = car.value - owed;
  if (net >= 0) addIncome(s, net, 'Sold your car');
  else payBill(s, -net, 'Car loan left after the sale');
  s.fin.car = null;
  msg(s, 'info', `Car sold for ${fmtUsd(car.value)}.`);
  return null;
}

/** @param {State} s @param {string} id @param {boolean} loan */
export function buyHome(s, id, loan) {
  const p = propDef(id);
  if (!p) return 'Unknown property';
  if (s.fin.homes.some((h) => h.id === id)) return 'You already own one';
  const price = homePrice(s, p.price);
  const fees = Math.round(price * 0.03);
  if (loan) {
    const rate = loanRate(s, 'mortgage');
    if (rate === null) return 'Mortgage denied: you need a credit score of 620';
    const down = Math.round(price * 0.2);
    if (down + fees > s.bank) return `You need ${fmtUsd(down + fees)} (20% down plus fees)`;
    payBill(s, down + fees, `${p.name} down payment and fees`);
    addLoan(s, 'mortgage', `Mortgage: ${p.name}`, price - down, 360, rate, `home:${id}`);
  } else {
    if (price + fees > s.bank) return 'Not enough in the bank';
    payBill(s, price + fees, p.name);
  }
  s.fin.homes.push({ id, value: price, rented: false });
  msg(s, 'good', `You own a ${p.name.toLowerCase()}! Live in it or rent it out.`);
  return null;
}

/** @param {State} s @param {string} id */
export function sellHome(s, id) {
  const h = s.fin.homes.find((x) => x.id === id);
  const p = propDef(id);
  if (!h || !p) return "You don't own that";
  if (s.fin.home === id) return 'Move out first';
  const owed = closeAssetLoan(s, `home:${id}`);
  const net = Math.round(h.value * 0.94) - owed;
  if (net >= 0) addIncome(s, net, `Sold ${p.name}`);
  else payBill(s, -net, 'Mortgage left after the sale');
  s.fin.homes = s.fin.homes.filter((x) => x !== h);
  msg(s, 'info', `Sold for ${fmtUsd(h.value)} (6% fees).`);
  return null;
}

/** Move into a home you own. @param {State} s @param {string} id */
export function liveIn(s, id) {
  const h = s.fin.homes.find((x) => x.id === id);
  if (!h) return "You don't own that";
  if (s.fin.home === id) return 'You already live there';
  h.rented = false;
  s.fin.home = id;
  s.life.missedRent = 0;
  msg(s, 'good', 'Moved in. No more rent!');
  return null;
}

/** @param {State} s @param {string} id @param {boolean} on */
export function rentOut(s, id, on) {
  const h = s.fin.homes.find((x) => x.id === id);
  if (!h) return "You don't own that";
  if (on && s.fin.home === id) return 'You live there';
  h.rented = on;
  return null;
}

/** @param {State} s @param {string} id */
export function buyBiz(s, id) {
  const b = bizDef(id);
  if (!b) return 'Unknown business';
  if (s.fin.biz.some((x) => x.id === id)) return 'You already own one';
  const price = bizPrice(s, b.price);
  if (price > s.bank) return 'Not enough in the bank';
  payBill(s, price, b.name);
  s.fin.biz.push({ id, level: 1, invested: price, last: 0 });
  msg(s, 'good', `You own a ${b.name.toLowerCase()} business! Profits arrive on the 1st.`);
  return null;
}

/** Cost to grow a business one level. @param {{id:string, level:number}} x */
export function bizUpCost(s, x) {
  const b = bizDef(x.id);
  return b ? Math.round(b.price * 0.75 * x.level * cpi(s)) : 0;
}

/** @param {State} s @param {string} id */
export function upBiz(s, id) {
  const x = s.fin.biz.find((y) => y.id === id);
  if (!x) return "You don't own that";
  if (x.level >= BIZ_MAX_LEVEL) return 'Already at the top level';
  const cost = bizUpCost(s, x);
  if (cost > s.bank) return 'Not enough in the bank';
  payBill(s, cost, 'Business expansion');
  x.level++;
  x.invested += cost;
  msg(s, 'good', 'Business expanded!');
  return null;
}

/** @param {State} s @param {string} id */
export function sellBiz(s, id) {
  const x = s.fin.biz.find((y) => y.id === id);
  if (!x) return "You don't own that";
  addIncome(s, Math.round(x.invested * T.BIZ_RESALE), 'Sold a business');
  s.fin.biz = s.fin.biz.filter((y) => y !== x);
  return null;
}

/** Expected monthly profit (before luck). @param {{id:string, level:number}} x */
export function bizProfit(s, x) {
  const b = bizDef(x.id);
  return b ? Math.round(b.profit * BIZ_LEVEL_MULT[x.level - 1] * cpi(s)) : 0;
}

/** Savings deposit (+) or withdrawal (−). @param {State} s @param {number} amt */
export function moveSavings(s, amt) {
  if (!Number.isInteger(amt) || amt === 0) return 'Enter an amount';
  if (amt > 0 && amt > s.bank) return 'Not enough in the bank';
  if (amt < 0 && -amt > s.fin.savings) return 'Not that much in savings';
  s.bank -= amt;
  s.fin.savings += amt;
  return null;
}

/** On the 1st of the month, after rent. @param {State} s */
export function monthly(s) {
  const f = s.fin;
  const rs = s.rng.life;
  let late = false;

  for (const l of [...f.loans].sort((a, b) => a.id - b.id)) {
    const interest = Math.round((l.bal * l.rate) / 12);
    const pay = Math.min(l.pay, l.bal + interest);
    if (s.bank < pay) late = true;
    payBill(s, pay, l.label);
    l.bal = l.bal + interest - pay;
    if (l.bal <= 0) { f.loans = f.loans.filter((x) => x !== l); msg(s, 'good', `${l.label} paid off!`); creditAdd(s, 10); }
  }

  if (f.savings > 0) {
    const i = Math.round((f.savings * T.SAVINGS_RATE) / 12);
    f.savings += i;
    s.today.income.push({ label: 'Savings interest', amt: i });
  }

  const car = carOf(s);
  if (car && f.car) {
    payBill(s, cpx(s, car.upkeep), 'Car insurance and gas');
    f.car.value = Math.round(f.car.value * 0.985);
    if (chance(rs, car.breakdown)) {
      const bill = cpx(s, car.price * 0.02 + 20000 + rand(rs) * 60000);
      payBill(s, bill, 'Car repair');
      msg(s, 'bad', `Your car broke down. Repair: ${fmtUsd(bill)}.`);
    }
  }

  // Home prices drift together (about 4% a year, with swings).
  const g = 0.04 / 12 + normal(rs) * 0.012;
  f.hpi = Math.round(f.hpi * (1 + g) * 10000) / 10000;
  for (const h of f.homes) {
    const p = propDef(h.id);
    if (!p) continue;
    h.value = Math.round(h.value * (1 + g));
    payBill(s, homeUpkeep(h), `${p.name} tax and upkeep`);
    if (h.rented) {
      if (chance(rs, 0.08)) msg(s, 'bad', `Your ${p.name.toLowerCase()} sat empty this month.`);
      else addIncome(s, Math.round(p.rent * Math.sqrt(f.hpi)), `Rent from your ${p.name.toLowerCase()}`);
    }
  }

  for (const x of f.biz) {
    const b = bizDef(x.id);
    if (!b) continue;
    const p = Math.round(bizProfit(s, x) * (s.nodes.HU6 ? 1.15 : 1) * (1 + normal(rs) * b.sd));
    x.last = p;
    if (p >= 0) addIncome(s, p, `${b.name} profit`);
    else payBill(s, -p, `${b.name} loss`);
  }

  // Credit score: late payments and card debt hurt, a clean month helps.
  if (late) { creditAdd(s, -35); msg(s, 'bad', 'Late loan payment. Your credit score dropped.'); }
  else if (s.debt > 0) creditAdd(s, s.debt > 500000 ? -12 : -4);
  else creditAdd(s, f.loans.length ? 7 : 4);
  if (s.debt > 0 || late) s.life.stress = clampS(s, s.life.stress + 2);
}

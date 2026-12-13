// @ts-check
/** Money tab: bank, savings, credit, loans, car, homes, businesses. */
import { T } from '../../sim/tuning.js';
import { CARS, PROPERTIES, BUSINESSES, BIZ_MAX_LEVEL, carName } from '../../content/assets.js';
import { cpx } from '../../sim/progression.js';
import { FEEDS } from '../../content/life.js';
import {
  creditBand, loanRate, personalLimit, loanTotal, carOf, propDef, bizDef, bizProfit, bizUpCost, payment, assetValue,
  carPrice, homePrice, bizPrice, homeUpkeep,
} from '../../sim/finance.js';
import { rentOf, foodOf } from '../../sim/life.js';
import { levelOf } from '../../sim/career.js';
import { equity, netWorth } from '../../sim/portfolio.js';
import { usd, usdShort, esc, signed, dir } from '../fmt.js';
import { onTap, setHtml, bar } from '../dom.js';

/** @typedef {import('../app.js').Ctx} Ctx */
/** @typedef {import('../../sim/state.js').State} State */

const SUBS = /** @type {const} */ (['bank', 'car', 'homes', 'biz']);
const SUB_NAME = { bank: 'Bank', car: 'Car', homes: 'Property', biz: 'Business' };

export function moneyScreen() {
  /** @type {HTMLElement} */ let root;
  let lastKey = '';
  return {
    /** @param {HTMLElement} r @param {Ctx} ctx */
    mount(r, ctx) {
      root = r;
      lastKey = '';
      onTap(root, (act) => {
        const [a, v, w] = act.split(':');
        const S = ctx.S;
        const D = ctx.dispatch;
        if (a === 'sub') { ctx.ui.money = /** @type {any} */ (v); ctx.saveUi(); root.scrollTop = 0; }
        else if (a === 'dep') D({ type: 'savings', amt: v === 'all' ? Math.max(0, S.bank) : Math.min(Number(v), S.bank) });
        else if (a === 'wd') D({ type: 'savings', amt: -(v === 'all' ? S.fin.savings : Math.min(Number(v), S.fin.savings)) });
        else if (a === 'repay') D({ type: 'repay', amt: v === 'all' ? S.debt : Number(v) });
        else if (a === 'loan') ctx.confirm(`Borrow ${usd(Number(v))} for 3 years at ${((loanRate(S, 'personal') || 0) * 100).toFixed(1)}%?`, () => D({ type: 'loan', amt: Number(v) }));
        else if (a === 'lpay') {
          const l = S.fin.loans.find((x) => x.id === Number(v));
          if (l) D({ type: 'loanPay', id: l.id, amt: w === 'all' ? l.bal : Math.min(Number(w), l.bal) });
        }
        else if (a === 'carbuy') ctx.confirm(`Buy the ${CARS.find((c) => c.id === v)?.name.toLowerCase()}${w === 'loan' ? ' with a car loan (10% down)' : ''}?`, () => D({ type: 'car', act: 'buy', id: v, loan: w === 'loan' }));
        else if (a === 'carsell') ctx.confirm('Sell your car? Any car loan is paid off from the sale.', () => D({ type: 'car', act: 'sell' }));
        else if (a === 'hbuy') ctx.confirm(`Buy this ${propDef(v)?.name.toLowerCase()}${w === 'loan' ? ' with a mortgage (20% down)' : ''}?`, () => D({ type: 'home', act: 'buy', id: v, loan: w === 'loan' }));
        else if (a === 'hsell') ctx.confirm('Sell this property? 6% goes to fees.', () => D({ type: 'home', act: 'sell', id: v }));
        else if (a === 'hlive') D({ type: 'home', act: 'live', id: v });
        else if (a === 'hrent') D({ type: 'home', act: w === 'on' ? 'rent' : 'unrent', id: v });
        else if (a === 'bbuy') ctx.confirm(`Buy a ${bizDef(v)?.name.toLowerCase()} business?`, () => D({ type: 'biz', act: 'buy', id: v }));
        else if (a === 'bup') D({ type: 'biz', act: 'up', id: v });
        else if (a === 'bsell') ctx.confirm(`Sell it for ${Math.round(T.BIZ_RESALE * 100)}% of what you put in?`, () => D({ type: 'biz', act: 'sell', id: v }));
        lastKey = '';
      });
    },
    unmount() {},
    /** @param {Ctx} ctx */
    update(ctx) {
      const S = ctx.S;
      const sub = SUBS.includes(/** @type {any} */ (ctx.ui.money)) ? ctx.ui.money : 'bank';
      const key = `${ctx.rev}|${S.day}|${S.phase}|${sub}`;
      if (key === lastKey) return;
      lastKey = key;
      const tabs = `<div class="seg subtabs">${SUBS.map((x) => `<button data-act="sub:${x}" class="${sub === x ? 'on' : ''}">${SUB_NAME[x]}</button>`).join('')}</div>`;
      const body = sub === 'bank' ? bank(S) : sub === 'car' ? car(S) : sub === 'homes' ? homes(S) : biz(S);
      setHtml(root, tabs + body);
    },
  };
}

/** Rough monthly money in and out. @param {State} S */
function monthlyFlow(S) {
  const lv = levelOf(S);
  /** @type {[string, number][]} */
  const rows = [];
  if (lv) rows.push(['Salary', cpx(S, lv.pay)]);
  if (S.social.partner?.stage === 'married') rows.push(['Partner', T.PARTNER_INCOME]);
  for (const h of S.fin.homes) { const p = propDef(h.id); if (p && h.rented) rows.push([`Rent from ${p.name.toLowerCase()}`, Math.round(p.rent * Math.sqrt(S.fin.hpi))]); }
  for (const b of S.fin.biz) { const d = bizDef(b.id); if (d) rows.push([d.name, bizProfit(S, b)]); }
  if (S.fin.savings) rows.push(['Savings interest', Math.round((S.fin.savings * T.SAVINGS_RATE) / 12)]);
  const rent = rentOf(S);
  if (rent) rows.push(['Rent', -rent]);
  rows.push(['Food', -30 * cpx(S, foodOf(S).cost)]);
  rows.push(['Phone and utilities', -cpx(S, T.UTILITIES)]);
  if (S.gear.feed) rows.push(['Data feed', -Math.round(cpx(S, FEEDS[S.gear.feed].week) * 52 / 12)]);
  for (const l of S.fin.loans) rows.push([l.label, -l.pay]);
  const c = carOf(S);
  if (c) rows.push(['Car costs', -cpx(S, c.upkeep)]);
  for (const h of S.fin.homes) { const p = propDef(h.id); if (p) rows.push([`${p.name} upkeep`, -homeUpkeep(h)]); }
  const total = rows.reduce((a, r) => a + r[1], 0);
  return `<div class="panel"><b>Typical month</b>${rows.map(([n, v]) => `<div class="row small"><span>${esc(n)}</span><span class="num ${dir(v)}">${signed(v)}</span></div>`).join('')}
    <div class="row"><b>Total</b><b class="num ${dir(total)}">${signed(total)}</b></div></div>`;
}

/** @param {State} S */
function bank(S) {
  const f = S.fin;
  const cr = f.credit;
  const lim = personalLimit(S);
  const rate = loanRate(S, 'personal');
  const net = netWorth(S);
  const cards = `<div class="cards">
    <div class="card"><span>Bank</span><b class="num">${usd(S.bank)}</b></div>
    <div class="card"><span>Savings · ${Math.round(T.SAVINGS_RATE * 100)}%/yr</span><b class="num">${usd(f.savings)}</b></div>
    <div class="card"><span>Stocks</span><b class="num">${usd(equity(S))}</b></div>
    <div class="card"><span>Car, homes, business</span><b class="num">${usd(assetValue(S) - f.savings)}</b></div>
    <div class="card"><span>Loans</span><b class="num down">${usd(loanTotal(S))}</b></div>
    <div class="card"><span>Net worth</span><b class="num">${usd(net)}</b></div></div>`;
  const savings = `<div class="panel"><b>Savings account</b><p class="small muted">Safe, earns interest on the 1st. Rent and bills come from the bank, not savings.</p>
    <div class="seg"><button data-act="dep:10000" ${S.bank < 100 ? 'disabled' : ''}>+$100</button><button data-act="dep:100000" ${S.bank < 100 ? 'disabled' : ''}>+$1k</button><button data-act="dep:all" ${S.bank < 100 ? 'disabled' : ''}>+All</button></div>
    <div class="seg"><button data-act="wd:10000" ${f.savings <= 0 ? 'disabled' : ''}>−$100</button><button data-act="wd:100000" ${f.savings <= 0 ? 'disabled' : ''}>−$1k</button><button data-act="wd:all" ${f.savings <= 0 ? 'disabled' : ''}>−All</button></div></div>`;
  const credit = `<div class="panel"><div class="row"><b>Credit score</b><b class="num">${cr} <span class="small muted">${creditBand(cr)}</span></b></div>
    ${bar(((cr - 300) / 550) * 100, cr >= 700 ? 'he' : cr >= 620 ? 'mo' : 'st')}
    <p class="small muted">Paying on time raises it. Card debt and missed rent hurt. Better score = cheaper loans. Mortgages need 620.</p></div>`;
  const debt = S.debt > 0 ? `<div class="panel warnbox"><div class="row"><b>Credit card debt</b><b class="num down">${usd(S.debt)}</b></div>
    <p class="small">${Math.round(T.DEBT_RATE * 100)}% interest a month. Over ${usdShort(T.BANKRUPT_DEBT)} with no money to cover it and you're bankrupt.</p>
    <div class="seg"><button data-act="repay:10000">Pay $100</button><button data-act="repay:50000">Pay $500</button><button data-act="repay:all">Pay all</button></div></div>` : '';
  const loans = f.loans.map((l) => `<div class="jobcard"><div class="row"><b>${esc(l.label)}</b><b class="num down">${usd(l.bal)}</b></div>
    <p class="small muted">${(l.rate * 100).toFixed(1)}% · ${usd(l.pay)} a month</p>
    <div class="seg"><button data-act="lpay:${l.id}:50000">Pay $500</button><button data-act="lpay:${l.id}:all" ${l.bal > S.bank ? 'disabled' : ''}>Pay off</button></div></div>`).join('');
  const amts = [100000, 500000, 1500000].filter((a) => a <= lim);
  const borrow = `<div class="panel"><b>Personal loan</b>
    <p class="small muted">${rate === null ? 'Denied: credit score too low.' : `3 years at ${(rate * 100).toFixed(1)}%. You can borrow up to ${usdShort(lim)}.`}</p>
    ${rate !== null && amts.length ? `<div class="seg">${amts.map((a) => `<button data-act="loan:${a}">${usdShort(a)}<br><span class="small">${usdShort(payment(a, rate, 36))}/mo</span></button>`).join('')}</div>` : ''}</div>`;
  return cards + monthlyFlow(S) + savings + credit + debt + (loans ? `<h3>Loans</h3><div class="list">${loans}</div>` : '') + borrow;
}

/** @param {State} S */
function car(S) {
  const c = carOf(S);
  const f = S.fin;
  const rate = loanRate(S, 'auto');
  const era = S.world.era;
  const mine = c && f.car ? `<div class="panel"><div class="row"><b>${esc(carName(c.name, era))}</b><span class="num">worth ${usd(f.car.value)}</span></div>
    <p class="small muted">${usd(cpx(S, c.upkeep))}/mo insurance and gas · −${c.energy} tiredness after work · ${Math.round(c.breakdown * 100)}% monthly breakdown risk</p>
    <button class="wide ghost" data-act="carsell">Sell car</button></div>` : '<p class="small muted">A car makes work less tiring, lifts your mood and helps you meet people. Without one you take the bus.</p>';
  const list = CARS.map((x) => ({ x, price: carPrice(S, x.price) })).map(({ x, price }) => `<div class="jobcard"><div class="row"><b>${esc(carName(x.name, era))}</b><span class="num">${usdShort(price)}</span></div>
    <p class="small muted">${usdShort(cpx(S, x.upkeep))}/mo · −${x.energy} tiredness · +${x.mood} mood${x.breakdown > 0.08 ? ' · breaks down a lot' : ''}</p>
    ${f.car ? '' : `<div class="seg two"><button data-act="carbuy:${x.id}:cash" ${price > S.bank ? 'disabled' : ''}>Pay cash</button>
      <button data-act="carbuy:${x.id}:loan" ${rate === null || price * 0.1 > S.bank ? 'disabled' : ''}>Loan${rate === null ? ' (denied)' : ` ${usdShort(payment(Math.round(price * 0.9), rate, 60))}/mo`}</button></div>`}</div>`).join('');
  return mine + `<div class="list">${list}</div>`;
}

/** @param {State} S */
function homes(S) {
  const f = S.fin;
  const rate = loanRate(S, 'mortgage');
  const owned = f.homes.map((h) => {
    const p = propDef(h.id);
    if (!p) return '';
    const loan = f.loans.find((l) => l.asset === `home:${h.id}`);
    const living = f.home === h.id;
    return `<div class="panel"><div class="row"><b>${esc(p.name)}</b><span class="num">worth ${usd(h.value)}</span></div>
      <p class="small muted">${loan ? `Mortgage ${usd(loan.bal)} · ` : 'Paid off · '}upkeep ${usdShort(homeUpkeep(h))}/mo · ${living ? 'You live here' : h.rented ? `Rented out for ~${usdShort(p.rent)}/mo` : 'Empty'}</p>
      <div class="seg">${living ? '' : `<button data-act="hlive:${h.id}">Move in</button><button data-act="hrent:${h.id}:${h.rented ? 'off' : 'on'}">${h.rented ? 'Stop renting' : 'Rent out'}</button>`}
        <button data-act="hsell:${h.id}" ${living ? 'disabled' : ''}>Sell</button></div></div>`;
  }).join('');
  const market = PROPERTIES.filter((p) => !f.homes.some((h) => h.id === p.id)).map((p) => {
    const price = homePrice(S, p.price);
    const down = Math.round(price * 0.23);
    return `<div class="jobcard"><div class="row"><b>${esc(p.name)}</b><span class="num">${usdShort(price)}</span></div>
      <p class="small muted">Rents for ~${usdShort(Math.round(p.rent * Math.sqrt(f.hpi)))}/mo · upkeep ${usdShort(homeUpkeep({ value: price }))}/mo · sleep +${p.sleep}</p>
      <div class="seg two"><button data-act="hbuy:${p.id}:cash" ${price * 1.03 > S.bank ? 'disabled' : ''}>Pay cash</button>
        <button data-act="hbuy:${p.id}:loan" ${rate === null || down > S.bank ? 'disabled' : ''}>Mortgage${rate === null ? ' (need 620)' : ` ${usdShort(down)} down`}</button></div></div>`;
  }).join('');
  return `<p class="small muted">Home prices move about 4% a year (index ${f.hpi.toFixed(2)}). Live in one to stop paying rent, or rent it out for income.</p>
    ${owned}<h3>For sale</h3><div class="list">${market}</div>`;
}

/** @param {State} S */
function biz(S) {
  const f = S.fin;
  const owned = f.biz.map((x) => {
    const d = bizDef(x.id);
    if (!d) return '';
    const up = x.level < BIZ_MAX_LEVEL ? bizUpCost(S, x) : 0;
    return `<div class="panel"><div class="row"><b>${esc(d.name)} · level ${x.level}</b><span class="num">~${usdShort(bizProfit(S, x))}/mo</span></div>
      <p class="small muted">Last month ${x.last ? signed(x.last) : '—'} · invested ${usdShort(x.invested)}</p>
      <div class="seg two">${up ? `<button data-act="bup:${x.id}" ${up > S.bank ? 'disabled' : ''}>Expand ${usdShort(up)}</button>` : '<button disabled>Max level</button>'}
        <button data-act="bsell:${x.id}">Sell ${usdShort(Math.round(x.invested * T.BIZ_RESALE))}</button></div></div>`;
  }).join('');
  const shop = BUSINESSES.filter((b) => !f.biz.some((x) => x.id === b.id)).map((b) => ({ b, price: bizPrice(S, b.price) })).map(({ b, price }) => `<div class="jobcard"><div class="row"><b>${esc(b.name)}</b><span class="num">${usdShort(price)}</span></div>
    <p class="small muted">About ${usdShort(cpx(S, b.profit))}/mo profit${b.sd > 0.5 ? ', some months lose money' : ''}. Pays on the 1st.</p>
    <button class="ghost" data-act="bbuy:${b.id}" ${price > S.bank ? 'disabled' : ''}>Buy</button></div>`).join('');
  return `<p class="small muted">Businesses pay you every month, job or no job. Sell any time for ${Math.round(T.BIZ_RESALE * 100)}% of what you put in.</p>
    ${owned}<h3>For sale</h3><div class="list">${shop}</div>`;
}

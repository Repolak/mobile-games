// @ts-check
/** Money tab pages (DESIGN §15.4): Overview, Positions, Orders, Transfer, Loans & Credit, History. */
import { T } from '../../sim/tuning.js';
import { equity, buyingPower, qtyOf, avgCost, unrealized, maintenance, netWorth, leverage, futMargin } from '../../sim/portfolio.js';
import { has, cpx } from '../../sim/progression.js';
import { dateOf } from '../../sim/clock.js';
import { creditBand, loanRate, personalLimit, loanTotal, carOf, propDef, payment, assetValue, homeUpkeep } from '../../sim/finance.js';
import { rentOf, foodOf } from '../../sim/life.js';
import { levelOf } from '../../sim/career.js';
import { empireFlow } from '../../sim/empire.js';
import { FEEDS } from '../../content/life.js';
import { sparkPath } from '../chart.js';
import { usd, usdShort, esc, signed, dir, parseDollars } from '../fmt.js';
import { bar } from '../dom.js';

/** @typedef {import('../shell.js').PageDef} PageDef */
/** @typedef {import('../../sim/state.js').State} State */

/** @param {[string, string, string?][]} cells @param {string} [cls] */
const cards = (cells, cls = '') => `<div class="cards mini ${cls}">${cells.map(([l, v, c]) => `<div class="card"><span>${l}</span><b class="num ${c || ''}">${v}</b></div>`).join('')}</div>`;

/** Rough monthly money in and out. @param {State} S */
function flowRows(S) {
  const lv = levelOf(S);
  /** @type {[string, number][]} */
  const rows = [];
  if (lv) rows.push(['Salary', cpx(S, lv.pay)]);
  if (S.social.partner?.stage === 'married') rows.push(['Partner', cpx(S, T.PARTNER_INCOME)]);
  for (const h of S.fin.homes) { const p = propDef(h.id); if (p && h.rented) rows.push([`Rent from ${p.name.toLowerCase()}`, Math.round(p.rent * Math.sqrt(S.fin.hpi))]); }
  rows.push(...empireFlow(S));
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
  if (S.cat) rows.push([`Food for ${S.cat.name}`, -cpx(S, T.CAT_FOOD)]);
  return rows;
}

/** @type {PageDef[]} */
export const MONEY_PAGES = [
  {
    id: 'over', name: 'Overview', live: true,
    html: (S) => {
      const eq = equity(S);
      const day = eq - S.today.eq0 + S.today.xferOut;
      const y = String(dateOf(S.day).year);
      const real = S.realized[y] || 0;
      const h = S.history.slice(-60);
      const chart = h.length > 1 ? `<svg class="hist ${dir(h[h.length - 1] - h[0])}" viewBox="0 0 300 60" preserveAspectRatio="none"><path d="${sparkPath(h, 300, 60)}"/></svg>` : '<p class="small muted">Your net worth chart starts after day one.</p>';
      const margin = has(S, 4) ? `<div class="panel row"><span>Margin <b>${S.marginOn ? `on · ${leverage(S)}×` : 'off'}</b><br><span class="muted small">${S.marginOn ? `Keep ${usdShort(maintenance(S))} equity` : `${leverage(S)}× buying power and shorts`}</span></span>
        <button data-act="margin:${S.marginOn ? 'off' : 'on'}">${S.marginOn ? 'Turn off' : 'Turn on'}</button></div>` : '';
      return `${cards([['Net worth', usd(netWorth(S))], ['Broker', usd(eq)], ['Buying power', usd(buyingPower(S))], ['Bank', usd(S.bank)], ['Savings', usd(S.fin.savings)],
          [S.debt ? 'Card debt' : 'Loans', usd(S.debt || loanTotal(S)), S.debt || loanTotal(S) ? 'down' : ''], ['Today', signed(day), dir(day)],
          [`Realized ${y}`, signed(real), dir(real)], ['Other assets', usd(assetValue(S) - S.fin.savings)]].concat(futMargin(S) ? [['Futures margin', usd(futMargin(S))]] : []), 'lead')}
        <div class="panel grow">${chart}</div>${margin}`;
    },
    tap: (a, v, w, ctx) => { if (a === 'margin') ctx.dispatch({ type: 'margin', on: v === 'on' }); },
  },
  {
    id: 'pos', name: 'Positions', live: true,
    html: (S, ctx, P) => {
      const rows = S.ids.filter((id) => qtyOf(S, id) !== 0).map((id) => {
        const q = qtyOf(S, id);
        const u = unrealized(S, id);
        const k = S.defs[id].cls;
        const badge = k === 'fut' ? '<span class="pill">FUT</span>' : k === 'coin' ? '<span class="pill">COIN</span>' : '';
        return `<button class="lrow" data-act="sym:${id}"><b>${id} ${badge}</b><span class="num small">${q > 0 ? q : `${-q} short`} @ ${usd(avgCost(S, id))}</span>
          <span class="num">${usdShort(q * S.tickers[id].px)}</span><span class="num ${dir(u)}">${signed(u)}</span></button>`;
      });
      const opts = S.opts.filter((o) => !o.grp || o.qty > 0).length;
      return `${P.list('p', rows, { empty: 'No positions. Buy on the Trade page.' })}${opts ? `<button class="wide ghost" data-act="go:market:opts">${opts} option contract${opts > 1 ? 's' : ''} →</button>` : ''}`;
    },
  },
  {
    id: 'ord', name: 'Orders',
    html: (S, ctx, P) => {
      const rows = S.orders.map((o) => `<div class="lrow"><b>${o.sym}</b><span>${o.type} ${o.side} ${o.qty}</span><span class="num">${usd(o.price)}</span><button class="ghost" data-act="cancel:${o.id}">Cancel</button></div>`);
      return `<p class="small muted">Limit and stop orders fill even while you work. They end at the close.</p>${P.list('o', rows, { empty: 'No open orders.' })}`;
    },
    tap: (a, v, w, ctx) => { if (a === 'cancel') ctx.dispatch({ type: 'cancel', id: Number(v) }); },
  },
  {
    id: 'xfer', name: 'Transfer',
    html: (S, ctx, P) => {
      const pend = S.transfers.reduce((a, t) => a + t.amt, 0);
      const f = S.fin;
      const rows = flowRows(S);
      const total = rows.reduce((a, r) => a + r[1], 0);
      return `<div class="panel"><div class="bal num"><span>Bank <b>${usd(S.bank)}</b></span><span>Broker <b>${usd(S.cash)}</b></span>${pend ? `<span>Arriving <b>${usd(pend)}</b></span>` : ''}</div>
          <input id="x-amt" class="amt" inputmode="decimal" autocomplete="off" placeholder="Amount in $" aria-label="Amount in dollars">
          <div class="seg"><button data-act="fill:bank">All bank</button><button data-act="fill:cash">All cash</button><button data-act="xfer:broker">→ Broker</button><button data-act="xfer:bank">→ Bank</button></div>
          <p class="small muted">Arrives tomorrow. Bills come out of the bank.</p></div>
        <div class="panel"><div class="row"><b>Savings ${Math.round(T.SAVINGS_RATE * 100)}%/yr</b><b class="num">${usd(f.savings)}</b></div>
          <div class="seg"><button data-act="dep:100000" ${S.bank < 100 ? 'disabled' : ''}>+$1k</button><button data-act="dep:all" ${S.bank < 100 ? 'disabled' : ''}>+All</button><button data-act="wd:100000" ${f.savings <= 0 ? 'disabled' : ''}>−$1k</button><button data-act="wd:all" ${f.savings <= 0 ? 'disabled' : ''}>−All</button></div></div>
        <div class="row small"><b>Typical month</b><b class="num ${dir(total)}">${signed(total)}</b></div>
        ${P.list('f', rows.map(([n, v]) => `<div class="row small frow"><span>${esc(n)}</span><span class="num ${dir(v)}">${signed(v)}</span></div>`))}`;
    },
    tap: (a, v, w, ctx) => {
      const S = ctx.S;
      const inp = /** @type {HTMLInputElement|null} */ (document.getElementById('x-amt'));
      if (a === 'fill' && inp) inp.value = ((v === 'bank' ? S.bank : Math.max(0, S.cash)) / 100).toFixed(2);
      else if (a === 'xfer' && inp) {
        const c = parseDollars(inp.value);
        if (!(c > 0)) { ctx.toast('Enter an amount first', 'bad'); return; }
        if (ctx.dispatch({ type: 'transfer', amt: c, to: v === 'bank' ? 'bank' : 'broker' }).ok) inp.value = '';
      } else if (a === 'dep') ctx.dispatch({ type: 'savings', amt: v === 'all' ? Math.max(0, S.bank) : Math.min(Number(v), S.bank) });
      else if (a === 'wd') ctx.dispatch({ type: 'savings', amt: -(v === 'all' ? S.fin.savings : Math.min(Number(v), S.fin.savings)) });
    },
  },
  {
    id: 'loans', name: 'Loans & Credit',
    html: (S, ctx, P) => {
      const f = S.fin;
      const cr = f.credit;
      const lim = personalLimit(S);
      const rate = loanRate(S, 'personal');
      const amts = [100000, 500000, 1500000].filter((a) => a <= lim);
      const debt = S.debt > 0 ? `<div class="panel warnbox"><div class="row"><b>Card debt ${Math.round(T.DEBT_RATE * 100)}%/mo</b><b class="num down">${usd(S.debt)}</b></div>
        <div class="seg"><button data-act="repay:10000">Pay $100</button><button data-act="repay:50000">Pay $500</button><button data-act="repay:all">Pay all</button></div></div>` : '';
      const rows = f.loans.map((l) => `<div class="lrow"><span><b>${esc(l.label)}</b><br><span class="small muted">${(l.rate * 100).toFixed(1)}% · ${usdShort(l.pay)}/mo</span></span><b class="num down">${usdShort(l.bal)}</b>
        <button class="ghost" data-act="lpay:${l.id}:50000">$500</button><button class="ghost" data-act="lpay:${l.id}:all" ${l.bal > S.bank ? 'disabled' : ''}>Off</button></div>`);
      return `<div class="panel"><div class="row"><b>Credit score</b><b class="num">${cr} <span class="small muted">${creditBand(cr)}</span></b></div>
          ${bar(((cr - 300) / 550) * 100, cr >= 700 ? 'he' : cr >= 620 ? 'mo' : 'st')}<p class="small muted">On-time payments raise it. Mortgages need 620.</p></div>
        ${debt}
        <div class="panel"><b>Personal loan</b> <span class="small muted">${rate === null ? 'Denied: score too low.' : `3 yrs at ${(rate * 100).toFixed(1)}%`}</span>
          ${rate !== null && amts.length ? `<div class="seg">${amts.map((a) => `<button data-act="loan:${a}">${usdShort(a)} <span class="small">${usdShort(payment(a, rate, 36))}/mo</span></button>`).join('')}</div>` : ''}</div>
        ${P.list('l', rows, { empty: 'No loans.' })}`;
    },
    tap: (a, v, w, ctx) => {
      const S = ctx.S;
      if (a === 'repay') ctx.dispatch({ type: 'repay', amt: v === 'all' ? S.debt : Number(v) });
      else if (a === 'loan') ctx.confirm(`Borrow ${usd(Number(v))} for 3 years?`, () => ctx.dispatch({ type: 'loan', amt: Number(v) }));
      else if (a === 'lpay') { const l = S.fin.loans.find((x) => x.id === Number(v)); if (l) ctx.dispatch({ type: 'loanPay', id: l.id, amt: w === 'all' ? l.bal : Math.min(Number(w), l.bal) }); }
    },
  },
  {
    id: 'hist', name: 'History',
    html: (S, ctx, P) => {
      const h = S.history.slice(-250);
      const chart = h.length > 1 ? `<svg class="hist ${dir(h[h.length - 1] - h[0])}" viewBox="0 0 300 80" preserveAspectRatio="none"><path d="${sparkPath(h, 300, 80)}"/></svg>
        <div class="row small muted"><span>${h.length} days ago ${usdShort(h[0])}</span><span>Now ${usdShort(h[h.length - 1])}</span></div>` : '<p class="small muted">Nothing yet.</p>';
      const years = Object.keys(S.realized).sort().reverse().map((y) => `<div class="row small frow"><span>Trading P&amp;L ${y}</span><b class="num ${dir(S.realized[y])}">${signed(S.realized[y])}</b></div>`);
      return `<div class="panel">${chart}</div>${P.list('y', years, { empty: 'No closed trades yet.' })}`;
    },
  },
];

// @ts-check
/** Portfolio tab: account, positions, orders, money transfers, net worth history. */
import { T } from '../../sim/tuning.js';
import { TICKER_IDS } from '../../content/tickers.js';
import { equity, buyingPower, qtyOf, avgCost, unrealized, maintenance, netWorth } from '../../sim/portfolio.js';
import { has } from '../../sim/progression.js';
import { dateOf, fmtDate } from '../../sim/clock.js';
import { optQuote } from '../../sim/options.js';
import { sparkPath } from '../chart.js';
import { usd, usdShort, signed, dir, parseDollars } from '../fmt.js';
import { onTap, setHtml } from '../dom.js';

/** @typedef {import('../app.js').Ctx} Ctx */

export function portfolioScreen() {
  /** @type {HTMLElement} */ let cards;
  /** @type {HTMLElement} */ let marginEl;
  /** @type {HTMLElement} */ let posEl;
  /** @type {HTMLElement} */ let ordEl;
  /** @type {HTMLElement} */ let optEl;
  /** @type {HTMLElement} */ let balEl;
  /** @type {HTMLElement} */ let histEl;
  /** @type {HTMLInputElement} */ let amt;
  let lastKey = '';

  return {
    /** @param {HTMLElement} root @param {Ctx} ctx */
    mount(root, ctx) {
      root.innerHTML = `
        <div class="cards" id="p-cards"></div>
        <div id="p-margin"></div>
        <h3>Positions</h3><div id="p-pos" class="list"></div>
        <h3>Options</h3><div id="p-opt" class="list"></div>
        <h3>Open orders</h3><div id="p-ord" class="list"></div>
        <h3>Move money</h3>
        <div class="panel">
          <div id="p-bal" class="bal num"></div>
          <input id="p-amt" class="amt" inputmode="decimal" autocomplete="off" placeholder="Amount in $" aria-label="Amount in dollars">
          <div class="seg">
            <button data-act="fill:10000">$100</button><button data-act="fill:50000">$500</button>
            <button data-act="fill:bank">All bank</button><button data-act="fill:cash">All cash</button>
          </div>
          <div class="seg two">
            <button data-act="xfer:broker" class="on">Bank → Broker</button>
            <button data-act="xfer:bank">Broker → Bank</button>
          </div>
          <p class="muted small">Transfers arrive tomorrow. Rent and bills come out of the bank.</p>
        </div>
        <h3>Net worth</h3><div id="p-hist" class="panel"></div>`;
      const q = (/** @type {string} */ s) => /** @type {HTMLElement} */ (root.querySelector(s));
      cards = q('#p-cards'); marginEl = q('#p-margin'); posEl = q('#p-pos'); ordEl = q('#p-ord'); optEl = q('#p-opt');
      balEl = q('#p-bal'); histEl = q('#p-hist');
      amt = /** @type {HTMLInputElement} */ (q('#p-amt'));
      lastKey = '';
      onTap(root, (act) => {
        const S = ctx.S;
        const [a, v] = act.split(':');
        if (a === 'sym') { ctx.ui.sym = v; ctx.setTab('market'); }
        else if (a === 'cancel') ctx.dispatch({ type: 'cancel', id: Number(v) });
        else if (a === 'osell') { const o = S.opts.find((x) => x.id === Number(v)); if (o) ctx.dispatch({ type: 'opt', act: 'sell', id: o.id, qty: o.qty }); }
        else if (a === 'fill') {
          const c = v === 'bank' ? S.bank : v === 'cash' ? Math.max(0, S.cash) : Number(v);
          amt.value = (c / 100).toFixed(2);
        } else if (a === 'xfer') {
          const c = parseDollars(amt.value);
          if (!(c > 0)) { ctx.toast('Enter an amount first', 'bad'); return; }
          if (ctx.dispatch({ type: 'transfer', amt: c, to: v === 'bank' ? 'bank' : 'broker' }).ok) amt.value = '';
        } else if (a === 'margin') ctx.dispatch({ type: 'margin', on: v === 'on' });
      });
    },
    unmount() {},
    /** @param {Ctx} ctx */
    update(ctx) {
      const S = ctx.S;
      const key = `${ctx.rev}|${S.day}|${S.tick}|${S.phase}`;
      if (key === lastKey) return;
      lastKey = key;
      const eq = equity(S);
      const dayPnl = eq - S.today.eq0 + S.today.xferOut;
      const year = String(dateOf(S.day).year);
      const real = S.realized[year] || 0;
      setHtml(cards, [
        ['Net worth', usd(netWorth(S)), ''],
        ['Broker account', usd(eq), ''],
        ['Cash to trade', usd(S.cash), S.cash < 0 ? 'down' : ''],
        ['Buying power', usd(buyingPower(S)), ''],
        ['Today', signed(dayPnl), dir(dayPnl)],
        [`Realized, year ${year}`, signed(real), dir(real)],
      ].map(([l, v, c]) => `<div class="card"><span>${l}</span><b class="num ${c}">${v}</b></div>`).join(''));

      if (has(S, 4)) {
        setHtml(marginEl, `<div class="panel row">
          <span>Margin <b>${S.marginOn ? 'on' : 'off'}</b><br><span class="muted small">${S.marginOn ? `Must keep ${usd(maintenance(S))} equity` : `2× buying power and shorts. Needs ${usdShort(T.MARGIN_MIN_EQUITY)} in the account.`}</span></span>
          <button data-act="margin:${S.marginOn ? 'off' : 'on'}">${S.marginOn ? 'Turn off' : 'Turn on'}</button></div>`);
      } else setHtml(marginEl, '');

      const rows = TICKER_IDS.filter((id) => qtyOf(S, id) !== 0).map((id) => {
        const q = qtyOf(S, id);
        const u = unrealized(S, id);
        return `<button class="lrow" data-act="sym:${id}">
          <b>${id}</b><span class="num">${q > 0 ? q : `${-q} short`} @ ${usd(avgCost(S, id))}</span>
          <span class="num">${usd(q * S.tickers[id].px)}</span><span class="num ${dir(u)}">${signed(u)}</span></button>`;
      });
      setHtml(posEl, rows.join('') || '<div class="muted small">No positions. Tap Buy on the Market tab.</div>');

      setHtml(optEl, S.opts.map((o) => {
        const q = optQuote(S, o.sym, o.kind, o.strike, o.exp);
        const val = q.bid * o.qty;
        return `<div class="lrow"><b>${o.sym}</b><span>${o.qty} × ${usd(o.strike)} ${o.kind}<br><span class="small muted">exp ${fmtDate(o.exp)}</span></span>
          <span class="num ${dir(val - o.cost)}">${signed(val - o.cost)}</span><button class="ghost" data-act="osell:${o.id}" ${S.phase !== 'market' ? 'disabled' : ''}>Sell ${usdShort(val)}</button></div>`;
      }).join('') || `<div class="muted small">${has(S, T.OPT_SKILL) ? 'None. Market tab → Options… to bet on a big move.' : `Unlocks at trading skill ${T.OPT_SKILL}.`}</div>`);

      setHtml(ordEl, S.orders.map((o) => `<div class="lrow">
          <b>${o.sym}</b><span>${o.type} ${o.side} ${o.qty}</span><span class="num">${usd(o.price)}</span>
          <button class="ghost" data-act="cancel:${o.id}">Cancel</button></div>`).join('')
        || '<div class="muted small">None. Limit and stop orders fill even while you work.</div>');

      const pend = S.transfers.reduce((a, t) => a + t.amt, 0);
      setHtml(balEl, `<span>Bank <b>${usd(S.bank)}</b></span><span>Broker cash <b>${usd(S.cash)}</b></span>${pend ? `<span>Arriving <b>${usd(pend)}</b></span>` : ''}${S.debt ? `<span class="down">Debt <b>${usd(S.debt)}</b></span>` : ''}`);

      const h = S.history.slice(-120);
      if (h.length > 1) {
        const first = h[0], last = h[h.length - 1];
        setHtml(histEl, `<svg class="hist ${dir(last - first)}" viewBox="0 0 300 70" preserveAspectRatio="none"><path d="${sparkPath(h, 300, 70)}"/></svg>
          <div class="row small muted"><span>${h.length} days ago ${usdShort(first)}</span><span>Now ${usdShort(last)}</span></div>`);
      } else setHtml(histEl, '<div class="muted small">Your net worth chart starts after day one.</div>');
    },
  };
}

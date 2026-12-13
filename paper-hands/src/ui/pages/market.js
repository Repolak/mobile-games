// @ts-check
/** Market tab pages (DESIGN §15.4): Trade, Watchlist, Scanner, Options, Crypto & Futures, News. */
import { T } from '../../sim/tuning.js';
import { marketScreen, watchIds } from '../screens/market.js';
import { crisisHtml, newsHint } from '../screens/news.js';
import { has } from '../../sim/progression.js';
import { dayChange } from '../../sim/market.js';
import { coinIds, futIds, stockIds, optionIds } from '../../sim/listings.js';
import { scan, SETUPS } from '../../sim/forecast.js';
import { visibleNews, earningsIn, newsDelay } from '../../sim/news.js';
import { eraOf } from '../../sim/world.js';
import { ipoCap } from '../../sim/corporate.js';
import { IPO_POOL } from '../../content/tickers.js';
import { closeValue } from '../../sim/options.js';
import { tickTime, fmtDate } from '../../sim/clock.js';
import { sparkPath } from '../chart.js';
import { openOptions } from '../optSheet.js';
import { usd, usdShort, esc, signed, dir, pct } from '../fmt.js';

/** @typedef {import('../shell.js').PageDef} PageDef */
/** @typedef {import('../../sim/state.js').State} State */

/** A ticker card for grids. @param {State} S @param {string} id */
function card(S, id) {
  const k = S.tickers[id];
  const ch = dayChange(S, id);
  const h = k.h1.slice(-16).map((b) => b[3]);
  if (h.length < 2) h.push(k.pc, k.px);
  return `<button class="tcard ${dir(ch)}" data-act="sym:${id}"><b>${id}</b><span class="num">${usd(k.px)}</span>
    <span class="num chg">${pct(ch)}</span><svg class="spark" viewBox="0 0 60 16" preserveAspectRatio="none"><path d="${sparkPath(h, 60, 16)}"/></svg></button>`;
}

/** @type {PageDef[]} */
export const MARKET_PAGES = [
  { id: 'trade', name: 'Trade', custom: marketScreen },
  {
    id: 'watch', name: 'Watchlist', live: true,
    html: (S, ctx, P) => P.list('w', watchIds(ctx).map((id) => card(S, id)), { cols: 2 }),
  },
  {
    id: 'scan', name: 'Scanner', live: true, when: (S) => !!S.nodes.CS19,
    html: (S, ctx, P) => {
      const rows = scan(S).filter((a) => ctx.S.defs[a.sym] && has(S, S.defs[a.sym].unlock)).map((a) => `<button class="lrow" data-act="sym:${a.sym}">
        <b>${a.sym}</b><span>${esc(SETUPS[/** @type {keyof typeof SETUPS} */ (a.setup)]?.name || 'Crash warning')}<br><span class="small muted">${a.dir > 0 ? 'Up' : 'Down'} to ${usd(a.tgt)} in ${Math.max(1, Math.round(a.h / 12))} h</span></span>
        <b class="num ${a.dir > 0 ? 'up' : 'down'}">${Math.round(a.p * 100)}%</b></button>`);
      return `<p class="small muted">Setups forming now, best odds first. The odds are honest: they miss too.</p>${P.list('s', rows, { empty: 'Nothing setting up right now.' })}`;
    },
  },
  {
    id: 'opts', name: 'Options', live: true, when: (S) => has(S, T.OPT_SKILL),
    html: (S, ctx, P) => {
      const sym = optionIds(S).includes(ctx.ui.sym) ? ctx.ui.sym : 'MKT';
      const rows = S.opts.filter((o) => !o.grp || o.qty > 0).map((o) => {
        const legs = o.grp ? S.opts.filter((x) => x.grp === o.grp) : [o];
        const val = legs.reduce((a, x) => a + closeValue(S, x), 0);
        const cost = legs.reduce((a, x) => a + x.cost, 0);
        const leg = legs.find((x) => x !== o);
        const what = leg ? `${o.qty}× ${usdShort(o.strike)}/${usdShort(leg.strike)} ${o.kind} spread` : `${o.qty < 0 ? `${-o.qty} sold` : o.qty}× ${usdShort(o.strike)} ${o.kind}`;
        return `<div class="lrow"><span><b>${o.sym}</b> ${what}<br><span class="small muted">exp ${fmtDate(o.exp)}</span></span>
          <span class="num ${dir(val - cost)}">${signed(val - cost)}</span><button class="ghost" data-act="osell:${o.id}" ${S.phase !== 'market' ? 'disabled' : ''}>${val >= 0 ? 'Sell' : 'Buy back'}</button></div>`;
      });
      return `<button class="wide big" data-act="chain:${sym}" ${S.phase === 'market' ? '' : 'disabled'}>Options on ${sym}…</button>
        ${S.nodes.NV24 ? `<button class="wide ghost" data-act="hedge" ${S.phase === 'market' ? '' : 'disabled'}>Hedge my stocks with MKT puts</button>` : ''}
        <h3>Your contracts</h3>${P.list('o', rows, { empty: 'None yet. Options expire on Fridays at the close.' })}`;
    },
    tap: (a, v, w, ctx) => {
      const S = ctx.S;
      if (a === 'chain') openOptions(ctx, v);
      else if (a === 'osell') { const o = S.opts.find((x) => x.id === Number(v)); if (o) ctx.dispatch({ type: 'opt', act: 'sell', id: o.id, qty: Math.abs(o.qty) }); }
      else if (a === 'hedge') ctx.confirm('Buy MKT puts to cover your stocks (beta-weighted), expiring next Friday?', () => ctx.dispatch({ type: 'hedge' }));
    },
  },
  {
    id: 'cf', name: 'Crypto & Futures', live: true, when: (S) => [...coinIds(S), ...futIds(S)].some((id) => has(S, S.defs[id].unlock)),
    html: (S, ctx, P) => {
      const ids = [...coinIds(S), ...futIds(S)].filter((id) => has(S, S.defs[id].unlock));
      return `<p class="small muted">Coins and futures trade at night too. World events move them.</p>${P.list('c', ids.map((id) => card(S, id)), { cols: 2 })}`;
    },
  },
  {
    id: 'news', name: 'News',
    key: (S) => { const n = visibleNews(S); return `${n.length}|${n[0] ? n[0].id : 0}|${S.world.crisis ? S.world.crisis.phase : ''}`; },
    html: (S, ctx, P) => {
      const [seg, pick] = P.seg('n', [['head', 'Headlines'], ['earn', 'Earnings'], ['world', 'World'], ['ipo', `IPOs${S.ipos.length ? ` ${S.ipos.length}` : ''}`]], 'head');
      let body = '';
      if (pick === 'head') {
        const delay = newsDelay(S);
        const rows = visibleNews(S).slice(0, 60).map((n) => {
          const when = n.day === S.day ? (n.vis < 0 ? 'Pre' : tickTime(n.tick)) : fmtDate(n.day);
          const tag = n.sym ? `<button class="tag" data-act="sym:${n.sym}">${n.sym}</button>` : '<span class="tag macro">Market</span>';
          return `<div class="nrow"><span class="ntime">${when}</span><span>${tag} ${n.kind === 'earnings' ? '<span class="pill amber">Earnings</span> ' : ''}${esc(n.text)}${newsHint(S, n)}</span></div>`;
        });
        body = `${crisisHtml(S)}<p class="small muted">${delay ? `Headlines reach you ${delay} min late.` : 'Headlines reach you instantly.'}</p>${P.list('h', rows, { empty: 'Quiet so far.' })}`;
      } else if (pick === 'earn') {
        const rows = stockIds(S).map((id) => ({ id, d: earningsIn(S, id) })).filter((x) => x.d >= 0).sort((a, b) => a.d - b.d || (a.id < b.id ? -1 : 1))
          .map((x) => `<div class="crow"><button class="tag" data-act="sym:${x.id}">${x.id}</button><span>${esc(S.defs[x.id].name)}</span><b>${x.d === 0 ? 'Today' : `${x.d} day${x.d === 1 ? '' : 's'}`}</b></div>`);
        body = P.list('e', rows);
      } else if (pick === 'world') {
        const rows = S.world.events.slice().reverse().map((e) => `<div class="nrow"><span class="ntime">${fmtDate(e.day)}</span><span>${esc(e.text)}</span></div>`);
        body = `<p class="small muted">${esc(eraOf(S.world.era).name)} · inflation ${(S.world.infl * 100).toFixed(1)}%/yr · prices ×${S.world.cpi.toFixed(2)}</p>${P.list('wd', rows, { empty: 'No world events yet.' })}`;
      } else {
        const ok = S.prog.rep >= T.IPO_MIN_REP;
        const rows = S.ipos.map((x) => {
          const p = x.co || IPO_POOL.find((y) => y.id === x.id);
          const days = x.list - S.tradingDay;
          return `<div class="panel"><b>${x.id}</b> ${esc(p ? p.name : '')}<br><span class="small muted">Offer ${usd(x.offer)} · lists in ${days} day${days === 1 ? '' : 's'}${x.req ? ` · asked ${usdShort(x.req)}` : ''}</span>
            ${ok ? `<div class="seg">${[25, 50, 100].map((n) => `<button data-act="ipo:${x.id}:${n}">${usdShort(Math.round((ipoCap(S) * n) / 100))}</button>`).join('')}<button data-act="ipo:${x.id}:0">None</button></div>` : ''}</div>`;
        });
        body = `${ok ? '' : `<p class="small muted">IPO shares go to reputation ${T.IPO_MIN_REP}+ (you: ${Math.floor(S.prog.rep)}).</p>`}${P.list('i', rows, { empty: 'No IPOs coming.' })}`;
      }
      return seg + body;
    },
    tap: (a, v, w, ctx) => {
      if (a === 'ipo') ctx.dispatch({ type: 'ipo', id: v, amt: Math.round((ipoCap(ctx.S) * Number(w)) / 100) });
    },
  },
];

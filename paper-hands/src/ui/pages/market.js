// @ts-check
/** Market tab pages (DESIGN §15.4): Trade, Watchlist (scanner odds and earnings on the cards), News (one feed). */
import { T } from '../../sim/tuning.js';
import { marketScreen, watchIds } from '../screens/market.js';
import { crisisHtml, newsHint } from '../screens/news.js';
import { dayChange } from '../../sim/market.js';
import { scan } from '../../sim/forecast.js';
import { visibleNews, earningsIn, newsDelay } from '../../sim/news.js';
import { eraOf } from '../../sim/world.js';
import { ipoCap } from '../../sim/corporate.js';
import { IPO_POOL } from '../../content/tickers.js';
import { tickTime, fmtDate } from '../../sim/clock.js';
import { sparkPath } from '../chart.js';
import { usd, usdShort, esc, dir, pct } from '../fmt.js';

/** @typedef {import('../shell.js').PageDef} PageDef */
/** @typedef {import('../../sim/state.js').State} State */

/**
 * A ticker card for grids: best setup odds (Scanner, CS19) and earnings within 3 days ride on it.
 * @param {State} S @param {string} id @param {Record<string, import('../../sim/forecast.js').Alert>} best
 */
function card(S, id, best) {
  const k = S.tickers[id];
  const ch = dayChange(S, id);
  const h = k.h1.slice(-16).map((b) => b[3]);
  if (h.length < 2) h.push(k.pc, k.px);
  const a = best[id];
  const e = earningsIn(S, id);
  const tags = `${a ? `<i class="tb ${a.dir > 0 ? 'up' : 'down'}">${a.dir > 0 ? '▲' : '▼'}${Math.round(a.p * 100)}%</i>` : ''}${e >= 0 && e <= 3 ? `<i class="tb amber">E${e ? ` ${e}d` : ' today'}</i>` : ''}`;
  return `<button class="tcard ${dir(ch)}" data-act="sym:${id}"><b>${id}${tags}</b><span class="num">${usd(k.px)}</span>
    <span class="num chg">${pct(ch)}</span><svg class="spark" viewBox="0 0 60 16" preserveAspectRatio="none"><path d="${sparkPath(h, 60, 16)}"/></svg></button>`;
}

/** @type {PageDef[]} */
export const MARKET_PAGES = [
  { id: 'trade', name: 'Trade', custom: marketScreen },
  {
    id: 'watch', name: 'Watchlist', live: true,
    html: (S, ctx, P) => {
      /** @type {Record<string, import('../../sim/forecast.js').Alert>} */
      const best = {};
      if (S.nodes.CS19) for (const a of scan(S)) if (!best[a.sym]) best[a.sym] = a;
      const n = Object.keys(best).length;
      const hint = S.nodes.CS19 ? `<p class="small muted">${n ? `${n} setup${n > 1 ? 's' : ''} forming: ▲▼ odds on the card. The odds miss too.` : 'No setups forming right now.'}</p>` : '';
      return hint + P.list('w', watchIds(ctx).map((id) => card(S, id, best)), { cols: 2 });
    },
  },
  {
    id: 'news', name: 'News',
    key: (S) => { const n = visibleNews(S); return `${n.length}|${n[0] ? n[0].id : 0}|${S.world.crisis ? S.world.crisis.phase : ''}|${S.world.events.length}|${S.ipos.length}`; },
    html: (S, ctx, P) => {
      // IPOs first, then headlines and world events, newest first.
      const ok = S.prog.rep >= T.IPO_MIN_REP;
      const ipos = S.ipos.map((x) => {
        const p = x.co || IPO_POOL.find((y) => y.id === x.id);
        const days = x.list - S.tradingDay;
        return `<div class="panel"><b><span class="pill amber">IPO</span> ${x.id}</b> ${esc(p ? p.name : '')}<br><span class="small muted">Offer ${usd(x.offer)} · lists in ${days} day${days === 1 ? '' : 's'}${x.req ? ` · asked ${usdShort(x.req)}` : ''}${ok ? '' : ` · shares go to reputation ${T.IPO_MIN_REP}+`}</span>
          ${ok ? `<div class="seg">${[25, 50, 100].map((n) => `<button data-act="ipo:${x.id}:${n}">${usdShort(Math.round((ipoCap(S) * n) / 100))}</button>`).join('')}<button data-act="ipo:${x.id}:0">None</button></div>` : ''}</div>`;
      });
      /** @type {{day:number, t:number, html:string}[]} */
      const feed = visibleNews(S).slice(0, 60).map((n) => {
        const when = n.day === S.day ? (n.vis < 0 ? 'Pre' : tickTime(n.tick)) : fmtDate(n.day);
        const tag = n.sym ? `<button class="tag" data-act="sym:${n.sym}">${n.sym}</button>` : '<span class="tag macro">Market</span>';
        return { day: n.day, t: n.vis < 0 ? -1 : n.tick, html: `<div class="nrow"><span class="ntime">${when}</span><span>${tag} ${n.kind === 'earnings' ? '<span class="pill amber">Earnings</span> ' : ''}${esc(n.text)}${newsHint(S, n)}</span></div>` };
      });
      for (const e of S.world.events.slice(-20)) {
        feed.push({ day: e.day, t: -2, html: `<div class="nrow"><span class="ntime">${e.day === S.day ? 'Today' : fmtDate(e.day)}</span><span><span class="tag world">World</span> ${esc(e.text)}</span></div>` });
      }
      feed.sort((a, b) => b.day - a.day || b.t - a.t);
      const delay = newsDelay(S);
      return `${crisisHtml(S)}<p class="small muted">${esc(eraOf(S.world.era).name)} · inflation ${(S.world.infl * 100).toFixed(1)}%/yr · ${delay ? `news ${delay} min late` : 'news instant'}</p>
        ${P.list('h', [...ipos, ...feed.map((f) => f.html)], { empty: 'Quiet so far.' })}`;
    },
    tap: (a, v, w, ctx) => {
      if (a === 'ipo') ctx.dispatch({ type: 'ipo', id: v, amt: Math.round((ipoCap(ctx.S) * Number(w)) / 100) });
    },
  },
];

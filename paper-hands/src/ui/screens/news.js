// @ts-check
/** News tab: the feed and the earnings calendar. */
import { STOCK_IDS, TICKERS } from '../../content/tickers.js';
import { visibleNews, earningsIn, newsDelay } from '../../sim/news.js';
import { has } from '../../sim/progression.js';
import { tickTime, fmtDate } from '../../sim/clock.js';
import { esc } from '../fmt.js';
import { onTap, setHtml } from '../dom.js';

/** @typedef {import('../app.js').Ctx} Ctx */
/** @typedef {import('../../sim/state.js').State} State */
/** @typedef {import('../../sim/state.js').News} News */

/** Impact hint at skill 7+. @param {State} S @param {News} n */
export function newsHint(S, n) {
  if (!has(S, 7)) return '';
  const a = Math.abs(n.I);
  const size = a > 0.06 ? 'Big' : a > 0.025 ? 'Medium' : 'Small';
  return ` <em class="${n.I > 0 ? 'up' : 'down'}">${size} ${n.I > 0 ? '▲' : '▼'}</em>`;
}

export function newsScreen() {
  /** @type {HTMLElement} */ let root;
  let lastKey = '';
  return {
    /** @param {HTMLElement} r @param {Ctx} ctx */
    mount(r, ctx) {
      root = r;
      lastKey = '';
      onTap(root, (act) => {
        const [a, v] = act.split(':');
        if (a === 'sym') { ctx.ui.sym = v; ctx.setTab('market'); }
      });
    },
    unmount() {},
    /** @param {Ctx} ctx */
    update(ctx) {
      const S = ctx.S;
      const items = visibleNews(S);
      const key = `${S.day}|${S.phase}|${items.length}|${items[0] ? items[0].id : 0}`;
      if (key === lastKey) return;
      lastKey = key;
      const delay = newsDelay(S);
      const feed = items.slice(0, 40).map((n) => {
        const when = n.day === S.day ? (n.vis < 0 ? 'Pre-market' : tickTime(n.tick)) : fmtDate(n.day);
        const tag = n.sym ? `<button class="tag" data-act="sym:${n.sym}">${n.sym}</button>` : '<span class="tag macro">Market</span>';
        const kind = n.kind === 'earnings' ? '<span class="pill amber">Earnings</span> ' : '';
        return `<div class="nrow"><span class="ntime">${when}</span><span>${tag} ${kind}${esc(n.text)}${newsHint(S, n)}</span></div>`;
      }).join('');
      const cal = STOCK_IDS.map((id) => ({ id, d: earningsIn(S, id) }))
        .filter((x) => x.d >= 0)
        .sort((a, b) => a.d - b.d || (a.id < b.id ? -1 : 1))
        .slice(0, 6)
        .map((x) => `<div class="crow"><button class="tag" data-act="sym:${x.id}">${x.id}</button><span>${esc(TICKERS[x.id].name)}</span><b>${x.d === 0 ? 'Today' : `${x.d} day${x.d === 1 ? '' : 's'}`}</b></div>`)
        .join('');
      setHtml(root, `
        <h2>News</h2>
        <p class="muted small">You see headlines ${delay ? `${delay} min after they hit the market. Levels and a faster feed cut the delay.` : 'the moment they hit.'}</p>
        <div class="news">${feed || '<div class="muted">Quiet so far.</div>'}</div>
        <h3>Next earnings</h3>
        <div class="cal">${cal}</div>`);
    },
  };
}

// @ts-check
/** Market tab: watchlist chips, chart, buy/sell, ticker news. */
import { optionIds, listed, openNow } from '../../sim/listings.js';
import { T } from '../../sim/tuning.js';
import { dayChange, quote } from '../../sim/market.js';
import { qtyOf, avgCost, unrealized, buyingPower, futMargin, futLeverage as futLev } from '../../sim/portfolio.js';
import { access, tilted } from '../../sim/life.js';
import { sneakRisk } from '../../sim/career.js';
import { blip } from '../sound.js';
import { has } from '../../sim/progression.js';
import { earningsIn } from '../../sim/news.js';
import { drawChart, sparkPath, OVERLAYS, ownedOverlays, maxOverlays } from '../chart.js';
import { usd, pct, signed, dir, esc } from '../fmt.js';
import { onTap, setHtml } from '../dom.js';
import { openTrade } from '../tradeSheet.js';
import { openOptions } from '../optSheet.js';
import { ALL_IN_LEV } from '../../sim/plays.js';
import { inTarget } from '../../sim/world.js';
import { dateOf } from '../../sim/clock.js';

/** @typedef {import('../app.js').Ctx} Ctx */

/** Overlays switched on that you own, up to what your screens fit. @param {Ctx} ctx */
function activeOverlays(ctx) {
  /** @type {Record<string, boolean>} */
  const out = {};
  let n = 0;
  for (const o of OVERLAYS) {
    if (!ctx.S.nodes[o.node] || !ctx.ui.ov[o.id] || n >= maxOverlays(ctx.S)) continue;
    out[o.id] = true;
    n++;
  }
  return out;
}

/** Tickers shown in the watchlist. @param {Ctx} ctx */
export function watchIds(ctx) {
  const ids = ctx.S.ids.filter((id) => id !== 'MKT' && has(ctx.S, ctx.S.defs[id].unlock));
  return ['MKT', ...ids];
}

export function marketScreen() {
  /** @type {HTMLElement} */ let chips;
  /** @type {HTMLElement} */ let optBtn;
  /** @type {HTMLElement} */ let allInBtn;
  /** @type {HTMLElement} */ let head;
  /** @type {HTMLElement} */ let tfEl;
  /** @type {HTMLCanvasElement} */ let cv;
  /** @type {HTMLElement} */ let posEl;
  /** @type {HTMLElement} */ let buyEl;
  /** @type {HTMLElement} */ let sellEl;
  /** @type {HTMLElement} */ let noteEl;
  /** @type {HTMLInputElement} */ let qtyIn;
  /** @type {number|null} */ let crossX = null;
  let lastKey = '';
  /** Eased last price for the live wiggle (render only). */
  let disp = 0;
  let dispSym = '';
  let dispTick = -1;
  /** @type {import('../chart.js').ConeHit[]} */
  let coneHit = [];
  /** @type {HTMLElement} */ let ovEl;
  /** @type {ResizeObserver|null} */ let ro = null;

  return {
    /** @param {HTMLElement} root @param {Ctx} ctx */
    mount(root, ctx) {
      root.innerHTML = `
        <div class="chips" id="m-chips"></div>
        <div id="m-head" class="m-head"></div>
        <div class="tfrow"><div class="seg tf" id="m-tf"></div><div class="ovchips" id="m-ov"></div></div>
        <div class="chartbox"><canvas id="m-cv" class="chart" aria-label="Price chart"></canvas></div>
        <div id="m-pos" class="pos"></div>
        <div class="qrow" aria-label="Shares per tap">
          <button data-act="qd" aria-label="Fewer shares">−</button>
          <input id="m-qty" inputmode="numeric" autocomplete="off" aria-label="Shares per tap">
          <button data-act="qu" aria-label="More shares">+</button>
          <button data-act="qs:1">1</button><button data-act="qs:10">10</button><button data-act="qs:100">100</button><button data-act="qs:max">Max</button>
        </div>
        <div class="tradebar">
          <button id="m-buy" data-act="buy" class="btn-buy big"></button>
          <button id="m-sell" data-act="sell" class="btn-sell big"></button>
        </div>
        <div id="m-note" class="note center"></div>
        <div class="mrow"><button class="linkbtn" data-act="order">Limit / stop…</button><button class="linkbtn" id="m-opt" data-act="opts">Options…</button><button class="linkbtn amber" id="m-allin" data-act="allin" hidden>All In</button></div>`;
      chips = /** @type {HTMLElement} */ (root.querySelector('#m-chips'));
      optBtn = /** @type {HTMLElement} */ (root.querySelector('#m-opt'));
      allInBtn = /** @type {HTMLElement} */ (root.querySelector('#m-allin'));
      head = /** @type {HTMLElement} */ (root.querySelector('#m-head'));
      tfEl = /** @type {HTMLElement} */ (root.querySelector('#m-tf'));
      ovEl = /** @type {HTMLElement} */ (root.querySelector('#m-ov'));
      cv = /** @type {HTMLCanvasElement} */ (root.querySelector('#m-cv'));
      posEl = /** @type {HTMLElement} */ (root.querySelector('#m-pos'));
      buyEl = /** @type {HTMLElement} */ (root.querySelector('#m-buy'));
      sellEl = /** @type {HTMLElement} */ (root.querySelector('#m-sell'));
      noteEl = /** @type {HTMLElement} */ (root.querySelector('#m-note'));
      qtyIn = /** @type {HTMLInputElement} */ (root.querySelector('#m-qty'));
      qtyIn.value = String(ctx.ui.qty);
      qtyIn.addEventListener('input', () => {
        const n = parseInt(qtyIn.value, 10);
        if (n >= 1) { ctx.ui.qty = n; ctx.saveUi(); lastKey = ''; }
      });
      qtyIn.addEventListener('blur', () => { qtyIn.value = String(ctx.ui.qty); });
      /** @param {number} n */
      const setQty = (n) => { ctx.ui.qty = Math.max(1, Math.floor(n)); qtyIn.value = String(ctx.ui.qty); ctx.saveUi(); lastKey = ''; };
      lastKey = '';
      onTap(root, (act) => {
        const [a, v] = act.split(':');
        if (a === 'sym') { ctx.ui.sym = v; ctx.saveUi(); lastKey = ''; }
        else if (a === 'tf') { ctx.ui.tf = /** @type {any} */ (v); ctx.saveUi(); lastKey = ''; }
        else if (a === 'ov') {
          const on = !ctx.ui.ov[v];
          const active = activeOverlays(ctx);
          if (on && Object.keys(active).length >= maxOverlays(ctx.S)) {
            ctx.toast(`Your screens fit ${maxOverlays(ctx.S)} overlays. A monitor adds one.`, 'bad');
          } else { ctx.ui.ov[v] = on; ctx.saveUi(); lastKey = ''; }
        }
        else if (a === 'order') openTrade(ctx, ctx.ui.sym, 'buy');
        else if (a === 'allin') {
          const sym = ctx.ui.sym;
          ctx.confirm(`Go ALL IN on ${sym}? You buy ${ALL_IN_LEV}× your account. No margin call today, but at 4:00 normal margin rules sell it. Once per game year.`, () => ctx.dispatch({ type: 'allin', sym, side: 'buy' }));
        }
        else if (a === 'opts') {
          if (!has(ctx.S, T.OPT_SKILL)) ctx.toast(`Options unlock at level ${T.OPT_SKILL}`, 'bad');
          else if (!optionIds(ctx.S).includes(ctx.ui.sym)) ctx.toast('No options on this one. Try a regular stock or MKT.', 'bad');
          else openOptions(ctx, ctx.ui.sym);
        }
        else if (a === 'qd' || a === 'qu') {
          const step = tilted(ctx.S) ? 2 : 1;
          setQty(ctx.ui.qty + (a === 'qu' ? step : -step));
        } else if (a === 'qs') {
          setQty(v === 'max' ? Math.max(1, Math.floor(buyingPower(ctx.S) / quote(ctx.S, ctx.ui.sym).ask)) : Number(v));
        } else if (a === 'buy' || a === 'sell') {
          const sym = ctx.ui.sym;
          const own = qtyOf(ctx.S, sym);
          const qty = a === 'sell' && own > 0 && !ctx.S.marginOn ? Math.min(ctx.ui.qty, own) : ctx.ui.qty;
          const r = ctx.dispatch({ type: 'order', sym, side: a, kind: 'market', qty });
          if (r.ok) blip(a);
          lastKey = '';
        }
      });
      /** @param {PointerEvent} e */
      const move = (e) => { const r = cv.getBoundingClientRect(); crossX = e.clientX - r.left; lastKey = ''; };
      cv.addEventListener('pointerdown', move);
      cv.addEventListener('pointermove', (e) => { if (e.buttons || e.pointerType === 'touch') move(e); });
      const clear = () => { crossX = null; lastKey = ''; };
      cv.addEventListener('pointerup', (e) => {
        // Tap the cone's edge: honest odds in words.
        const r = cv.getBoundingClientRect();
        const px = e.clientX - r.left, py = e.clientY - r.top;
        const hit = coneHit.find((c) => Math.abs(c.x - px) < 18 && py >= c.y0 - 12 && py <= c.y1 + 12);
        if (hit) ctx.toast(hit.text);
        clear();
      });
      cv.addEventListener('pointercancel', clear);
      cv.addEventListener('pointerleave', clear);
      ro = new ResizeObserver(() => { lastKey = ''; });
      ro.observe(cv);
    },
    unmount() { if (ro) ro.disconnect(); ro = null; },
    /** @param {Ctx} ctx */
    update(ctx) {
      const S = ctx.S;
      if (!listed(S, ctx.ui.sym) || !has(S, S.defs[ctx.ui.sym].unlock)) ctx.ui.sym = 'MKT';
      const sym = ctx.ui.sym;
      const k0 = S.tickers[sym];
      // Ease toward each new tick's price; snap after a jump (skip, new symbol, phase change).
      const jump = S.tick !== dispTick && S.tick !== dispTick + 1;
      if (dispSym !== sym || S.phase !== 'market' || jump) disp = k0.px;
      else { disp += (k0.px - disp) * 0.18; if (Math.abs(k0.px - disp) < 0.5) disp = k0.px; }
      dispSym = sym;
      dispTick = S.tick;
      const key = `${ctx.rev}|${S.day}|${S.tick}|${S.phase}|${sym}|${ctx.ui.tf}|${crossX}|${Math.round(disp)}|${JSON.stringify(ctx.ui.ov)}`;
      if (key === lastKey) return;
      lastKey = key;
      const mon = !!S.life.upgrades.monitor;
      setHtml(chips, watchIds(ctx).map((id) => {
        const ch = dayChange(S, id);
        const k = S.tickers[id];
        let spark = '';
        if (mon && k.m5.length > 1) {
          const vals = k.m5.filter((_, i) => i % 2 === 0).map((b) => b[3]);
          vals.push(k.px);
          spark = `<svg class="spark" viewBox="0 0 60 16" preserveAspectRatio="none"><path d="${sparkPath(vals, 60, 16)}"/></svg>`;
        }
        const own = qtyOf(S, id) ? '<i class="dot"></i>' : '';
        return `<button class="chip ${id === sym ? 'on' : ''} ${dir(ch)}" data-act="sym:${id}">
          <b>${id}${own}</b><span class="num">${usd(k.px)}</span><span class="num chg">${pct(ch)}</span>${spark}</button>`;
      }).join(''));

      const c = S.defs[sym];
      const k = S.tickers[sym];
      const ch = dayChange(S, sym);
      const e = earningsIn(S, sym);
      const wc = S.world.crisis;
      const hot = wc && inTarget(c, wc.tgt) ? `<span class="pill ${wc.phase === 'crash' ? 'down' : 'amber'}">${esc(wc.name)}: ${wc.phase}</span>` : '';
      const deal = S.deals.find((x) => x.id === sym);
      const dealTag = deal ? `<span class="pill amber">Takeover at ${usd(deal.offer)}</span>` : '';
      const tag = hot + dealTag + (c.cls === 'fut' ? `<span class="pill">Futures · 1 = ${c.mult} units · ${futLev(S)}× margin</span>`
        : c.cls === 'coin' ? '<span class="pill">Trades nights and weekends</span>'
          : c.div ? `<span class="pill">Dividend ${(c.div * 100).toFixed(1)}%</span>` : '');
      const earn = e < 0 ? '' : e === 0 ? '<span class="pill amber">Earnings today</span>' : `<span class="pill">Earnings in ${e} trading day${e === 1 ? '' : 's'}</span>`;
      setHtml(head, `
        <div class="m-name"><b>${esc(c.name)}</b> <span class="muted">${sym} · ${esc(c.sector)}</span></div>
        <div class="m-price"><span class="num big-price">${usd(k.px)}</span>
          <span class="num ${dir(ch)}">${signed(k.px - k.pc)} (${pct(ch)})</span></div>
        ${earn || tag ? `<div class="m-meta">${tag}${earn}</div>` : ''}`);
      const tfs = /** @type {const} */ (['1H', '1D', '1W']);
      setHtml(tfEl, tfs.map((t) => `<button data-act="tf:${t}" class="${ctx.ui.tf === t ? 'on' : ''}">${t}</button>`).join(''));
      const active = activeOverlays(ctx);
      setHtml(ovEl, ownedOverlays(S).map((o) => `<button data-act="ov:${o.id}" class="ov ${active[o.id] ? 'on' : ''}">${o.label}</button>`).join(''));

      coneHit = drawChart(cv, S, sym, ctx.ui.tf, { ov: active, crossX, livePx: Math.round(disp) }).coneHit;

      const q = qtyOf(S, sym);
      const nOpt = S.opts.filter((o) => o.sym === sym).reduce((n, o) => n + o.qty, 0);
      const optTxt = nOpt ? ` <span class="amber small">+${nOpt} option${nOpt > 1 ? 's' : ''}</span>` : '';
      if (q) {
        const u = unrealized(S, sym);
        setHtml(posEl, `<span>${q > 0 ? 'You own' : 'Short'} <b class="num">${Math.abs(q)}</b> @ <span class="num">${usd(avgCost(S, sym))}</span>${optTxt}</span>
          <span class="num ${dir(u)}">${signed(u)}</span>`);
      } else setHtml(posEl, `<span class="muted">No position</span>${optTxt}`);

      const qn = ctx.ui.qty;
      const qq = quote(S, sym);
      const sellQty = q > 0 && !S.marginOn ? Math.min(qn, q) : qn;
      const ac = access(S);
      const night = S.phase === 'evening' && openNow(S, sym);
      const live = (S.phase === 'market' && ac.mode !== 'no') || night;
      const fut = c.cls === 'fut';
      if (fut) {
        const m = futMargin(S, qn * c.mult * qq.ask);
        setHtml(buyEl, `Buy ${qn}<small class="num">margin ${usd(m)}</small>`);
        setHtml(sellEl, `Sell ${qn}<small class="num">margin ${usd(m)}</small>`);
      } else setHtml(buyEl, `Buy ${qn}<small class="num">${usd(qn * qq.ask)}</small>`);
      if (!fut) setHtml(sellEl, q <= 0 && !S.marginOn ? 'Sell<small>Nothing to sell</small>'
        : `Sell ${sellQty}${q > 0 && sellQty === q ? ' (all)' : ''}<small class="num">${usd(sellQty * qq.bid)}</small>`);
      optBtn.hidden = !optionIds(S).includes(sym);
      allInBtn.hidden = !S.nodes.NV21 || c.cls === 'fut' || S.phase !== 'market' || (S.allIn?.year === dateOf(S.day).year);
      buyEl.toggleAttribute('disabled', !live);
      sellEl.toggleAttribute('disabled', !live || (!fut && q <= 0 && !S.marginOn));
      const note = night ? (S.nightTrade === S.day || S.nodes.NV23 ? 'Night trading is open.' : 'Night trading: your first trade tonight uses 1 evening slot.')
        : S.phase === 'morning' ? 'Market opens at 9:30. You can set a limit or stop order now.'
        : S.phase !== 'market' ? 'Market closed.'
        : ac.mode === 'sneak' ? `At work: each trade has a ${Math.round(sneakRisk(S) * 100)}% chance your boss notices.`
        : ac.mode === 'no' ? ac.why : '';
      setHtml(noteEl, note);
      noteEl.className = `note center ${ac.mode === 'sneak' ? 'warn' : ''}`;
      if (document.activeElement !== qtyIn && qtyIn.value !== String(qn)) qtyIn.value = String(qn);
    },
  };
}

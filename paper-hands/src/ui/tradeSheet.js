// @ts-check
/** Bottom sheet for placing orders. */
import { T } from '../sim/tuning.js';
import { sneakRisk } from '../sim/career.js';
import { quote } from '../sim/market.js';
import { buyingPower, qtyOf } from '../sim/portfolio.js';
import { access, tilted } from '../sim/life.js';
import { fillPrice } from '../sim/orders.js';
import { openNow } from '../sim/listings.js';
import { usd, esc, parseDollars } from './fmt.js';
import { $, onTap, setText, setHtml } from './dom.js';
import { blip } from './sound.js';

/** @typedef {import('./app.js').Ctx} Ctx */

let bound = false;

/** @param {Ctx} ctx @param {string} sym @param {'buy'|'sell'} side */
export function openTrade(ctx, sym, side) {
  const S = ctx.S;
  const kind = 'limit';
  ctx.ui.sheet = { sym, side, kind, qty: '1', price: (S.tickers[sym].px / 100).toFixed(2) };
  build(ctx);
}

/** @param {Ctx} ctx */
export function closeTrade(ctx) {
  ctx.ui.sheet = null;
  const el = $('sheet');
  el.hidden = true;
  el.innerHTML = '';
}

/** @param {Ctx} ctx */
function build(ctx) {
  const sh = ctx.ui.sheet;
  if (!sh) return;
  const el = $('sheet');
  const c = ctx.S.defs[sh.sym];
  const kinds = [['market', 'Market'], ['limit', 'Limit'], ['stop', 'Stop']];
  const tired = tilted(ctx.S);
  const st = tired ? 2 : 1;
  el.innerHTML = `
    <div class="sheet-bg" data-act="close"></div>
    <div class="sheet-panel" role="dialog" aria-label="Place order">
      <div class="sheet-head">
        <div><b>${esc(sh.sym)}</b> <span class="muted">${esc(c.name)}</span></div>
        <button class="ghost" data-act="close">Close</button>
      </div>
      <div class="seg two">
        <button data-act="side:buy" class="${sh.side === 'buy' ? 'on buy' : ''}">Buy</button>
        <button data-act="side:sell" class="${sh.side === 'sell' ? 'on sell' : ''}">Sell</button>
      </div>
      <div id="sh-quote" class="quote num"></div>
      <div class="seg">${kinds.map(([k, n]) => `<button data-act="kind:${k}" class="${sh.kind === k ? 'on' : ''}">${n}</button>`).join('')}</div>
      <label class="field" ${sh.kind === 'market' ? 'hidden' : ''}>
        <span>${sh.kind === 'stop' ? 'Stop price' : 'Limit price'} ($)</span>
        <input id="sh-price" inputmode="decimal" autocomplete="off" value="${esc(sh.price)}">
      </label>
      <div class="field"><span>Shares${tired ? ' <em class="warn">· tired: clumsy fingers</em>' : ''}</span>
        <div class="qty">
          <button data-act="q:${-10 * st}">−${10 * st}</button><button data-act="q:${-st}">−${st}</button>
          <input id="sh-qty" inputmode="numeric" autocomplete="off" value="${esc(sh.qty)}" aria-label="Shares">
          <button data-act="q:${st}">+${st}</button><button data-act="q:${10 * st}">+${10 * st}</button>
        </div>
      </div>
      <div class="seg"><button data-act="pct:25">25%</button><button data-act="pct:50">50%</button><button data-act="pct:100">Max</button></div>
      ${ctx.S.nodes.NV2 && c.cls !== 'fut' && sh.kind !== 'stop' ? `<div class="two-col">
        <label class="field"><span>Bracket stop ($)</span><input id="sh-bs" inputmode="decimal" autocomplete="off" placeholder="none" value="${esc(sh.stop || '')}"></label>
        <label class="field"><span>Target ($)</span><input id="sh-bt" inputmode="decimal" autocomplete="off" placeholder="none" value="${esc(sh.target || '')}"></label></div>` : ''}
      <div id="sh-est" class="est num"></div>
      <div id="sh-warn" class="note"></div>
      <button id="sh-go" data-act="go" class="wide big ${sh.side === 'buy' ? 'btn-buy' : 'btn-sell'}"></button>
    </div>`;
  el.hidden = false;
  const qi = /** @type {HTMLInputElement} */ ($('sh-qty'));
  qi.addEventListener('input', () => { if (ctx.ui.sheet) ctx.ui.sheet.qty = qi.value; });
  const pi = /** @type {HTMLInputElement|null} */ (document.getElementById('sh-price'));
  if (pi) pi.addEventListener('input', () => { if (ctx.ui.sheet) ctx.ui.sheet.price = pi.value; });
  for (const [id, key] of /** @type {const} */ ([['sh-bs', 'stop'], ['sh-bt', 'target']])) {
    const inp = /** @type {HTMLInputElement|null} */ (document.getElementById(id));
    if (inp) inp.addEventListener('input', () => { if (ctx.ui.sheet) ctx.ui.sheet[key] = inp.value; });
  }
  if (!bound) {
    bound = true;
    onTap(el, (act) => handle(ctx, act));
  }
  updateTrade(ctx);
}

/** @param {Ctx} ctx */
function maxQty(ctx) {
  const sh = ctx.ui.sheet;
  if (!sh) return 0;
  const S = ctx.S;
  const own = qtyOf(S, sh.sym);
  const px = refPrice(ctx);
  if (px <= 0) return 0;
  const bp = buyingPower(S);
  if (sh.side === 'buy') return Math.max(0, Math.floor(bp / px) + (own < 0 ? -own : 0));
  if (own > 0) return own;
  return S.marginOn ? Math.max(0, Math.floor(bp / px)) : 0;
}

/** Price the estimate uses. @param {Ctx} ctx */
function refPrice(ctx) {
  const sh = ctx.ui.sheet;
  if (!sh) return 0;
  if (sh.kind !== 'market') {
    const p = parseDollars(sh.price);
    if (p > 0) return p;
  }
  const q = quote(ctx.S, sh.sym);
  return sh.side === 'buy' ? q.ask : q.bid;
}

/** @param {Ctx} ctx @param {string} act */
function handle(ctx, act) {
  const sh = ctx.ui.sheet;
  if (!sh) return;
  const [a, v] = act.split(':');
  if (a === 'close') { closeTrade(ctx); return; }
  if (a === 'side') { sh.side = /** @type {'buy'|'sell'} */ (v); build(ctx); return; }
  if (a === 'kind') { sh.kind = v; build(ctx); return; }
  const qi = /** @type {HTMLInputElement} */ ($('sh-qty'));
  if (a === 'q') {
    const n = Math.max(1, (parseInt(sh.qty, 10) || 0) + Number(v));
    sh.qty = String(n); qi.value = sh.qty; updateTrade(ctx); return;
  }
  if (a === 'pct') {
    const n = Math.max(1, Math.floor((maxQty(ctx) * Number(v)) / 100));
    sh.qty = String(n); qi.value = sh.qty; updateTrade(ctx); return;
  }
  if (a === 'go') {
    const qty = parseInt(sh.qty, 10);
    /** @type {any} */
    const cmd = { type: 'order', sym: sh.sym, side: sh.side, kind: sh.kind, qty };
    if (sh.kind !== 'market') cmd.price = parseDollars(sh.price);
    if (sh.kind !== 'stop' && sh.stop) cmd.stop = parseDollars(sh.stop);
    if (sh.kind !== 'stop' && sh.target) cmd.target = parseDollars(sh.target);
    const r = ctx.dispatch(cmd);
    if (r.ok) { blip(sh.side === 'buy' ? 'buy' : 'sell'); closeTrade(ctx); }
    else {
      const b = $('sh-go');
      b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake');
    }
  }
}

/** Live parts of the sheet, every frame. @param {Ctx} ctx */
export function updateTrade(ctx) {
  const sh = ctx.ui.sheet;
  if (!sh) return;
  const S = ctx.S;
  const q = quote(S, sh.sym);
  const quoteEl = document.getElementById('sh-quote');
  if (!quoteEl) return;
  setText(quoteEl, `Bid ${usd(q.bid)} · Ask ${usd(q.ask)} · Spread ${usd(q.spread)}`);
  const qty = parseInt(sh.qty, 10) || 0;
  const own = qtyOf(S, sh.sym);
  const px = sh.kind === 'market' && openNow(S, sh.sym) && qty > 0 ? fillPrice(S, sh.sym, sh.side, qty) : refPrice(ctx);
  setHtml($('sh-est'), `
    <div><span>Est. ${sh.side === 'buy' ? 'cost' : 'proceeds'}</span><b>${usd(qty * px)}</b></div>
    <div><span>Buying power</span><b>${usd(buyingPower(S))}</b></div>
    <div><span>You own</span><b>${own} ${own < 0 ? '(short)' : ''}</b></div>`);
  const a = access(S);
  let warn = '';
  let block = false;
  const night = S.phase === 'evening' && openNow(S, sh.sym);
  if (night) warn = S.nightTrade === S.day || S.nodes.NV23 ? 'Night trading.' : 'Night trading: your first trade tonight uses 1 evening slot.';
  else if (a.mode === 'no') { warn = a.why; block = true; }
  else if (sh.kind === 'market' && S.phase !== 'market') { warn = 'Market is closed. Use a limit or stop order.'; block = true; }
  else if (a.mode === 'sneak') {
    const w = S.life.job ? S.life.job.warnings : 0;
    warn = `At work: ${Math.round(sneakRisk(S) * 100)}% chance your boss notices. Warnings: ${w} of ${T.WARN_LIMIT - 1}.`;
  } else if (sh.kind !== 'market') warn = 'Good for today only. Fills even while you are at work.';
  const wEl = $('sh-warn');
  setText(wEl, warn);
  wEl.className = `note ${a.mode === 'sneak' || block ? 'warn' : ''}`;
  const go = /** @type {HTMLButtonElement} */ ($('sh-go'));
  go.disabled = block || qty <= 0;
  const verb = sh.side === 'buy' ? 'Buy' : 'Sell';
  setText(go, `${sh.kind === 'market' ? verb : `Place ${sh.kind} ${verb.toLowerCase()}`} ${qty || ''} ${sh.sym}`);
}

// @ts-check
/** Options sheet: pick call or put, expiry, contracts, then tap a strike to buy. */
import { T } from '../sim/tuning.js';
import { TICKERS } from '../content/tickers.js';
import { strikes, expiryDay, optQuote, daysLeft } from '../sim/options.js';
import { access } from '../sim/life.js';
import { sneakRisk } from '../sim/career.js';
import { fmtDate } from '../sim/clock.js';
import { usd, usdShort, esc, signed, dir, pct } from './fmt.js';
import { $, onTap, setHtml } from './dom.js';
import { blip } from './sound.js';

/** @typedef {import('./app.js').Ctx} Ctx */
/** @typedef {{sym:string, kind:'call'|'put', exp:number, qty:number}} OptUi */

/** @type {OptUi|null} */
let st = null;
let bound = false;

/** @param {Ctx} ctx @param {string} sym */
export function openOptions(ctx, sym) {
  st = { sym, kind: 'call', exp: 0, qty: 1 };
  lastStruct = '';
  const el = $('osheet');
  el.innerHTML = `<div class="sheet-bg" data-act="close"></div>
    <div class="sheet-panel" role="dialog" aria-label="Options"><div class="grabber"></div><div id="os-body"></div></div>`;
  el.hidden = false;
  if (!bound) {
    bound = true;
    onTap(el, (act) => handle(ctx, act));
  }
  updateOptions(ctx);
}

export function closeOptions() {
  st = null;
  const el = $('osheet');
  el.hidden = true;
  el.innerHTML = '';
}

export const optionsOpen = () => !!st;

/** @param {Ctx} ctx @param {string} act */
function handle(ctx, act) {
  if (!st) return;
  const [a, v, w] = act.split(':');
  if (a === 'close') { closeOptions(); return; }
  if (a === 'kind') st.kind = v === 'put' ? 'put' : 'call';
  else if (a === 'exp') st.exp = Number(v);
  else if (a === 'n') st.qty = Number(v);
  else if (a === 'buy') {
    const r = ctx.dispatch({ type: 'opt', act: 'buy', sym: st.sym, kind: st.kind, strike: Number(v), exp: expiryDay(ctx.S, st.exp), qty: st.qty });
    if (r.ok) blip('buy');
  } else if (a === 'sell') {
    const r = ctx.dispatch({ type: 'opt', act: 'sell', id: Number(v), qty: Number(w) });
    if (r.ok) blip('sell');
  }
  updateOptions(ctx);
}

let lastStruct = '';

/** Per-frame update. The layout only rebuilds when its shape changes; prices update in place so taps never miss. @param {Ctx} ctx */
export function updateOptions(ctx) {
  if (!st) return;
  const body = document.getElementById('os-body');
  if (!body) return;
  const S = ctx.S;
  const sym = st.sym;
  const px = S.tickers[sym].px;
  const exp = expiryDay(S, st.exp);
  const left = daysLeft(S, exp);
  const ac = access(S);
  const live = S.phase === 'market' && ac.mode !== 'no';
  const ks = strikes(S, sym);
  const mine = S.opts.filter((o) => o.sym === sym);
  const warn = S.phase !== 'market' ? 'Options trade while the market is open.'
    : ac.mode === 'no' ? ac.why
      : ac.mode === 'sneak' ? `At work: ${Math.round(sneakRisk(S) * 100)}% chance your boss notices.` : '';
  const struct = [sym, st.kind, st.exp, st.qty, ks.join(), mine.map((o) => `${o.id}x${o.qty}`).join(), live, warn, S.day].join('|');
  if (struct !== lastStruct || !body.firstChild) {
    lastStruct = struct;
    const rows = ks.map((k, i) => `<div class="orow" id="os-r${i}">
      <div><b class="num">${usd(k)}</b><span class="small muted" id="os-be${i}"></span></div>
      <button class="${st && st.kind === 'call' ? 'btn-buy' : 'btn-sell'}" id="os-b${i}" data-act="buy:${k}"></button></div>`).join('');
    const own = mine.map((o) => `<div class="orow"><div><b>${o.qty} × ${usd(o.strike)} ${o.kind}</b><span class="small muted">Exp ${fmtDate(o.exp)} · paid ${usd(o.cost)}</span></div>
      <button id="os-s${o.id}" data-act="sell:${o.id}:${o.qty}" ${!live ? 'disabled' : ''}></button></div>`).join('');
    body.innerHTML = `
      <div class="sheet-head"><div><b>${esc(sym)} options</b> <span class="muted num" id="os-px"></span></div><button class="ghost" data-act="close">Close</button></div>
      <p class="small muted">${st.kind === 'call' ? '<b class="up">Call</b> = bet it goes <b>up</b>' : '<b class="down">Put</b> = bet it goes <b>down</b>'}. 1 contract = 100 shares. Past breakeven at expiry, you profit. Wrong side of the strike and it's worth $0.</p>
      <div class="seg two"><button data-act="kind:call" class="${st.kind === 'call' ? 'on buy' : ''}">Call ▲</button><button data-act="kind:put" class="${st.kind === 'put' ? 'on sell' : ''}">Put ▼</button></div>
      <div class="seg two"><button data-act="exp:0" class="${st.exp === 0 ? 'on' : ''}">This Friday</button><button data-act="exp:1" class="${st.exp === 1 ? 'on' : ''}">Next Friday</button></div>
      <div class="row small"><span class="muted" id="os-left"></span>
        <div class="seg mini">${[1, 5, 10].map((n) => `<button data-act="n:${n}" class="${st && st.qty === n ? 'on' : ''}">${n}×</button>`).join('')}</div></div>
      <div class="olist">${rows}</div>
      ${warn ? `<p class="note center warn">${esc(warn)}</p>` : ''}
      ${own ? `<h3>Your ${esc(sym)} options</h3><div class="olist">${own}</div>` : ''}
      <p class="small muted center">${esc(TICKERS[sym].name)} · expires at the ${fmtDate(exp)} close · level ${T.OPT_SKILL}+</p>`;
  }
  /** @param {string} id */
  const el = (id) => /** @type {HTMLElement|null} */ (document.getElementById(id));
  const pxEl = el('os-px');
  if (pxEl) pxEl.textContent = usd(px);
  const leftEl = el('os-left');
  if (leftEl) leftEl.textContent = `${left.toFixed(1)} trading days left · cash ${usd(S.cash)}`;
  ks.forEach((k, i) => {
    const q = optQuote(S, sym, st ? st.kind : 'call', k, exp);
    const call = !st || st.kind === 'call';
    const be = call ? k + q.ask / 100 : k - q.ask / 100;
    const move = (be - px) / px;
    const cost = q.ask * (st ? st.qty : 1);
    const beEl = el(`os-be${i}`);
    if (beEl) setHtml(beEl, `Breakeven ${usd(Math.round(be))} <span class="${dir(move)}">(${pct(move)})</span>`);
    const b = /** @type {HTMLButtonElement|null} */ (el(`os-b${i}`));
    if (b) { b.textContent = usdShort(cost); b.disabled = !live || cost > S.cash; }
    const r = el(`os-r${i}`);
    if (r) r.classList.toggle('itm', call ? px > k : px < k);
  });
  for (const o of mine) {
    const b = el(`os-s${o.id}`);
    if (!b) continue;
    const val = optQuote(S, o.sym, o.kind, o.strike, o.exp).bid * o.qty;
    setHtml(b, `Sell ${usdShort(val)}<br><span class="small ${dir(val - o.cost)}">${signed(val - o.cost)}</span>`);
  }
}

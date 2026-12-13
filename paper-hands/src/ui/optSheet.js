// @ts-check
/**
 * Options sheet: pick call or put, buy / sell / spread, expiry and contracts, then tap a strike.
 * Spreads buy the tapped strike and sell the next one out.
 */
import { T } from '../sim/tuning.js';
import { strikes, expiries, optQuote, daysLeft, closeValue, optReserve, coveredShares, spreadPx } from '../sim/options.js';
import { access } from '../sim/life.js';
import { sneakRisk } from '../sim/career.js';
import { fmtDate } from '../sim/clock.js';
import { usd, usdShort, esc, signed, dir, pct } from './fmt.js';
import { $, onTap, setHtml } from './dom.js';
import { blip } from './sound.js';

/** @typedef {import('./app.js').Ctx} Ctx */
/** @typedef {'buy'|'write'|'spread'} OptMode */
/** @typedef {{sym:string, kind:'call'|'put', mode:OptMode, exp:number, qty:number}} OptUi */

/** @type {OptUi|null} */
let st = null;
let bound = false;

/** @param {Ctx} ctx @param {string} sym */
export function openOptions(ctx, sym) {
  st = { sym, kind: 'call', mode: 'buy', exp: 0, qty: 1 };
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

/** The strike a spread sells, or null at the edge of the chain. @param {number[]} ks @param {number} i @param {'call'|'put'} kind */
const pairOf = (ks, i, kind) => (kind === 'call' ? ks[i + 1] : ks[i - 1]) ?? null;

/** @param {Ctx} ctx @param {string} act */
function handle(ctx, act) {
  if (!st) return;
  const S = ctx.S;
  const [a, v, w] = act.split(':');
  if (a === 'close') { closeOptions(); return; }
  if (a === 'kind') st.kind = v === 'put' ? 'put' : 'call';
  else if (a === 'mode') st.mode = /** @type {OptMode} */ (v);
  else if (a === 'exp') st.exp = Number(v);
  else if (a === 'n') st.qty = Number(v);
  else if (a === 'go') {
    const exp = expiries(S)[st.exp];
    const ks = strikes(S, st.sym);
    const k = Number(v);
    /** @type {any} */
    const cmd = { type: 'opt', act: st.mode, sym: st.sym, kind: st.kind, strike: k, exp, qty: st.qty };
    if (st.mode === 'spread') cmd.sell = pairOf(ks, ks.indexOf(k), st.kind);
    const r = ctx.dispatch(cmd);
    if (r.ok) blip(st.mode === 'write' ? 'sell' : 'buy');
  } else if (a === 'shut') {
    const r = ctx.dispatch({ type: 'opt', act: 'sell', id: Number(v), qty: Number(w) });
    if (r.ok) blip('sell');
  }
  updateOptions(ctx);
}

let lastStruct = '';

/** @param {OptMode} m @param {'call'|'put'} kind */
function explain(m, kind) {
  const up = kind === 'call';
  if (m === 'write') return up
    ? '<b>Covered call</b>: get paid now; you sell your 100 shares at the strike if it ends above.'
    : '<b>Cash-secured put</b>: get paid now; you must buy 100 shares at the strike if it ends below. Cash is locked till expiry.';
  if (m === 'spread') return `<b>${up ? 'Call' : 'Put'} spread</b>: buy this strike, sell the next one out. Cheaper, but the win is capped. You can never lose more than you pay.`;
  return up ? '<b class="up">Call</b> = bet it goes <b>up</b>. Past breakeven at expiry, you profit.' : '<b class="down">Put</b> = bet it goes <b>down</b>. Past breakeven at expiry, you profit.';
}

/** Per-frame update. The layout only rebuilds when its shape changes; prices update in place so taps never miss. @param {Ctx} ctx */
export function updateOptions(ctx) {
  if (!st) return;
  const body = document.getElementById('os-body');
  if (!body) return;
  const S = ctx.S;
  const sym = st.sym;
  const px = S.tickers[sym].px;
  const ex = expiries(S);
  const exp = ex[st.exp];
  const left = daysLeft(S, exp);
  const ac = access(S);
  const live = S.phase === 'market' && ac.mode !== 'no';
  const ks = strikes(S, sym);
  const mine = S.opts.filter((o) => o.sym === sym);
  const canWrite = !!S.nodes.NV12, canSpread = !!S.nodes.NV8;
  if ((st.mode === 'write' && !canWrite) || (st.mode === 'spread' && !canSpread)) st.mode = 'buy';
  const warn = S.phase !== 'market' ? 'Options trade while the market is open.'
    : ac.mode === 'no' ? ac.why
      : ac.mode === 'sneak' ? `At work: ${Math.round(sneakRisk(S) * 100)}% chance your boss notices.` : '';
  const struct = [sym, st.kind, st.mode, st.exp, st.qty, ks.join(), ex.join(), mine.map((o) => `${o.id}x${o.qty}`).join(), live, warn, S.day].join('|');
  if (struct !== lastStruct || !body.firstChild) {
    lastStruct = struct;
    const good = st.mode === 'write' ? 'btn-sell' : st.kind === 'call' ? 'btn-buy' : 'btn-sell';
    const rows = ks.map((k, i) => {
      const pair = st && st.mode === 'spread' ? pairOf(ks, i, st.kind) : 0;
      const label = st && st.mode === 'spread' ? (pair ? `${usd(k)} / ${usd(pair)}` : '') : usd(k);
      if (!label) return '';
      return `<div class="orow" id="os-r${i}">
        <div><b class="num">${label}</b><span class="small muted" id="os-be${i}"></span></div>
        <button class="${good}" id="os-b${i}" data-act="go:${k}"></button></div>`;
    }).join('');
    const own = mine.slice().sort((a, b) => a.id - b.id).filter((o) => !o.grp || o.qty > 0).map((o) => {
      const leg = o.grp ? S.opts.find((x) => x.grp === o.grp && x !== o) : null;
      const what = leg ? `${o.qty} × ${usd(o.strike)}/${usd(leg.strike)} ${o.kind} spread` : `${o.qty < 0 ? `${-o.qty} sold` : o.qty} × ${usd(o.strike)} ${o.kind}`;
      const paid = leg ? o.cost + leg.cost : o.cost;
      return `<div class="orow"><div><b>${what}</b><span class="small muted">Exp ${fmtDate(o.exp)} · ${paid >= 0 ? `paid ${usd(paid)}` : `got ${usd(-paid)}`}</span></div>
        <button id="os-s${o.id}" data-act="shut:${o.id}:${Math.abs(o.qty)}" ${!live ? 'disabled' : ''}></button></div>`;
    }).join('');
    const modes = [['buy', 'Buy'], ...(canWrite ? [['write', 'Sell']] : []), ...(canSpread ? [['spread', 'Spread']] : [])];
    body.innerHTML = `
      <div class="sheet-head"><div><b>${esc(sym)} options</b> <span class="muted num" id="os-px"></span></div><button class="ghost" data-act="close">Close</button></div>
      <p class="small muted">${explain(st.mode, st.kind)} 1 contract = 100 shares.</p>
      <div class="seg two"><button data-act="kind:call" class="${st.kind === 'call' ? 'on buy' : ''}">Call ▲</button><button data-act="kind:put" class="${st.kind === 'put' ? 'on sell' : ''}">Put ▼</button></div>
      ${modes.length > 1 ? `<div class="seg">${modes.map(([m, n]) => `<button data-act="mode:${m}" class="${st && st.mode === m ? 'on' : ''}">${n}</button>`).join('')}</div>` : ''}
      <div class="seg">${ex.map((d, i) => `<button data-act="exp:${i}" class="${st && st.exp === i ? 'on' : ''}">${i === 0 ? 'This Fri' : i === 1 ? 'Next Fri' : fmtDate(d).replace(/^\w+ /, '')}</button>`).join('')}</div>
      <div class="row small"><span class="muted" id="os-left"></span>
        <div class="seg mini">${[1, 5, 10].map((n) => `<button data-act="n:${n}" class="${st && st.qty === n ? 'on' : ''}">${n}×</button>`).join('')}</div></div>
      <div class="olist">${rows}</div>
      ${warn ? `<p class="note center warn">${esc(warn)}</p>` : ''}
      ${own ? `<h3>Your ${esc(sym)} options</h3><div class="olist">${own}</div>` : ''}
      <p class="small muted center">${esc(S.defs[sym].name)} · settles at the ${fmtDate(exp)} close · level ${T.OPT_SKILL}+</p>`;
  }
  /** @param {string} id */
  const el = (id) => /** @type {HTMLElement|null} */ (document.getElementById(id));
  const pxEl = el('os-px');
  if (pxEl) pxEl.textContent = usd(px);
  const free = S.cash - optReserve(S);
  const leftEl = el('os-left');
  if (leftEl) leftEl.textContent = st.mode === 'write' && st.kind === 'call'
    ? `${left.toFixed(1)} days · ${Math.max(0, (S.positions[sym]?.qty || 0) - coveredShares(S, sym))} free shares`
    : `${left.toFixed(1)} days · cash ${usdShort(free)}`;
  const call = st.kind === 'call';
  ks.forEach((k, i) => {
    const b = /** @type {HTMLButtonElement|null} */ (el(`os-b${i}`));
    const beEl = el(`os-be${i}`);
    if (!b || !beEl || !st) return;
    const q = optQuote(S, sym, st.kind, k, exp);
    const n = st.qty;
    if (st.mode === 'spread') {
      const pair = /** @type {number} */ (pairOf(ks, i, st.kind));
      const debit = spreadPx(S, sym, st.kind, k, pair, exp, true).net * n;
      const max = Math.abs(pair - k) * 100 * n - debit;
      setHtml(beEl, `Max win <span class="${dir(max)}">${max < 0 ? "−" : ""}${usdShort(Math.abs(max))}</span>`);
      b.textContent = usdShort(debit);
      b.disabled = !live || debit > free;
    } else if (st.mode === 'write') {
      const got = q.bid * n;
      setHtml(beEl, call ? `Called away above ${usd(k)}` : `Locks ${usdShort(k * 100 * n)}`);
      b.textContent = `+${usdShort(got)}`;
      b.disabled = !live || (call ? (S.positions[sym]?.qty || 0) - coveredShares(S, sym) < n * 100 : free < k * 100 * n);
    } else {
      const be = call ? k + q.ask / 100 : k - q.ask / 100;
      const move = (be - px) / px;
      const cost = q.ask * n;
      setHtml(beEl, `Breakeven ${usd(Math.round(be))} <span class="${dir(move)}">(${pct(move)})</span>`);
      b.textContent = usdShort(cost);
      b.disabled = !live || cost > free;
    }
    const r = el(`os-r${i}`);
    if (r) r.classList.toggle('itm', call ? px > k : px < k);
  });
  for (const o of mine) {
    const b = el(`os-s${o.id}`);
    if (!b) continue;
    const legs = o.grp ? S.opts.filter((x) => x.grp === o.grp) : [o];
    const val = legs.reduce((a, x) => a + closeValue(S, x), 0);
    const cost = legs.reduce((a, x) => a + x.cost, 0);
    setHtml(b, `${val >= 0 ? `Sell ${usdShort(val)}` : `Buy back ${usdShort(-val)}`}<br><span class="small ${dir(val - cost)}">${signed(val - cost)}</span>`);
  }
}

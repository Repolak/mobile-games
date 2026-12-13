// @ts-check
/** Canvas candle chart: candles, volume, MA20, RSI, avg-cost and order lines, touch crosshair. */
import { avgCost, qtyOf } from '../sim/portfolio.js';
import { has } from '../sim/progression.js';
import { tickTime } from '../sim/clock.js';
import { usd } from './fmt.js';

/** @typedef {import('../sim/state.js').State} State */
/** @typedef {{o:number, h:number, l:number, c:number, v:number, t:number}} Bar */

const C = {
  up: '#26d07c', down: '#ff5a5f', grid: '#1b2540', text: '#7f8cab', ink: '#e9eef8',
  amber: '#f5b83d', blue: '#6b9bff', ma: '#c39bff', pc: '#3a4a70',
};

/**
 * Bars for a timeframe.
 * @param {State} S @param {string} sym @param {'1m'|'5m'|'1D'} tf
 * @returns {{bars: Bar[], slots: number}}
 */
export function barsFor(S, sym, tf) {
  const k = S.tickers[sym];
  if (tf === '1D') {
    const n = has(S, 8) ? 120 : 40;
    /** @type {Bar[]} */
    const bars = k.d1.slice(-n).map((b, i) => ({ o: b[0], h: b[1], l: b[2], c: b[3], v: b[4], t: i }));
    if (S.phase === 'market' && k.m1.length) bars.push({ o: k.o, h: k.h, l: k.l, c: k.px, v: k.v, t: bars.length });
    return { bars, slots: Math.max(bars.length, 30) };
  }
  const step = tf === '5m' ? 5 : 1;
  /** @type {Bar[]} */
  const bars = [];
  const m = k.m1;
  for (let i = 0; i < m.length; i += step) {
    const end = Math.min(m.length, i + step);
    let h = 0, l = Infinity, v = 0;
    for (let j = i; j < end; j++) { if (m[j][1] > h) h = m[j][1]; if (m[j][2] < l) l = m[j][2]; v += m[j][4]; }
    bars.push({ o: m[i][0], h, l, c: m[end - 1][3], v, t: i });
  }
  // Few, wide candles: the window scrolls as the day goes on.
  const slots = tf === '1m' ? 36 : 30;
  return { bars: bars.slice(-slots), slots };
}

/** @param {number[]} closes @param {number} n */
function sma(closes, n) {
  /** @type {(number|null)[]} */
  const out = [];
  let sum = 0;
  for (let i = 0; i < closes.length; i++) {
    sum += closes[i];
    if (i >= n) sum -= closes[i - n];
    out.push(i >= n - 1 ? sum / n : null);
  }
  return out;
}

/** @param {number[]} c @param {number} n */
export function rsi(c, n = 14) {
  if (c.length <= n) return null;
  let gain = 0, loss = 0;
  for (let i = c.length - n; i < c.length; i++) {
    const d = c[i] - c[i - 1];
    if (d > 0) gain += d; else loss -= d;
  }
  if (gain + loss === 0) return 50;
  return Math.round((100 * gain) / (gain + loss));
}

/**
 * @param {HTMLCanvasElement} cv
 * @param {State} S
 * @param {string} sym
 * @param {'1m'|'5m'|'1D'} tf
 * @param {number|null} crossX css px, or null
 */
export function drawChart(cv, S, sym, tf, crossX) {
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  const W = cv.clientWidth;
  const H = cv.clientHeight;
  if (!W || !H) return;
  if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) {
    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);
  }
  const g = /** @type {CanvasRenderingContext2D} */ (cv.getContext('2d'));
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, W, H);
  g.font = '11px -apple-system, system-ui, sans-serif';
  g.textBaseline = 'middle';

  const { bars, slots } = barsFor(S, sym, tf);
  const k = S.tickers[sym];
  const intraday = tf !== '1D';
  if (!bars.length) {
    g.fillStyle = C.text;
    g.textAlign = 'center';
    g.font = '14px -apple-system, system-ui, sans-serif';
    g.fillText(S.phase === 'morning' ? 'Market opens at 9:30' : 'No trades yet today', W / 2, H / 2 - 10);
    g.font = '12px -apple-system, system-ui, sans-serif';
    g.fillText(`Last close ${usd(k.pc)}`, W / 2, H / 2 + 12);
    return;
  }

  const axisW = 58;
  const top = 10;
  const showVol = has(S, 1);
  const timeH = 16;
  const volH = showVol ? Math.round(H * 0.16) : 0;
  const bottom = H - timeH - volH - 4;
  const plotW = W - axisW;

  const avg = avgCost(S, sym);
  const own = qtyOf(S, sym);
  const orders = S.orders.filter((o) => o.sym === sym);
  let lo = Infinity, hi = 0;
  for (const b of bars) { if (b.l < lo) lo = b.l; if (b.h > hi) hi = b.h; }
  /** @param {number} p */
  const include = (p) => { if (p > 0 && p > lo * 0.99 && p < hi * 1.01) { lo = Math.min(lo, p); hi = Math.max(hi, p); } };
  if (own) include(avg);
  for (const o of orders) include(o.price);
  // Prev close is drawn only when it's already in range, so it never squashes the candles.
  const pad = Math.max(1, (hi - lo) * 0.08);
  lo -= pad; hi += pad;
  /** @param {number} p */
  const y = (p) => top + ((hi - p) / (hi - lo)) * (bottom - top);
  const cw = plotW / slots;
  /** @param {number} i */
  const x = (i) => i * cw + cw / 2;

  // Grid and price labels
  g.strokeStyle = C.grid;
  g.lineWidth = 1;
  g.fillStyle = C.text;
  g.textAlign = 'left';
  for (let i = 0; i <= 4; i++) {
    const p = lo + ((hi - lo) * i) / 4;
    const yy = Math.round(y(p)) + 0.5;
    g.beginPath(); g.moveTo(0, yy); g.lineTo(plotW, yy); g.stroke();
    g.fillText(usd(Math.round(p)), plotW + 6, yy);
  }

  // Previous close
  if (intraday && k.pc > lo && k.pc < hi) dashed(g, y(k.pc), plotW, C.pc, [2, 3]);

  // Volume
  if (showVol) {
    let maxV = 1;
    for (const b of bars) if (b.v > maxV) maxV = b.v;
    const vb = H - timeH;
    for (let i = 0; i < bars.length; i++) {
      const b = bars[i];
      const hh = (b.v / maxV) * volH;
      g.fillStyle = b.c >= b.o ? 'rgba(38,208,124,.35)' : 'rgba(255,90,95,.35)';
      g.fillRect(x(i) - Math.max(1, cw * 0.32), vb - hh, Math.max(1, cw * 0.64), hh);
    }
  }

  // Candles
  const body = Math.max(2, cw * 0.7);
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];
    const col = b.c >= b.o ? C.up : C.down;
    g.strokeStyle = col;
    g.fillStyle = col;
    const xx = Math.round(x(i)) + 0.5;
    g.beginPath(); g.moveTo(xx, y(b.h)); g.lineTo(xx, y(b.l)); g.stroke();
    const y1 = y(Math.max(b.o, b.c));
    const y2 = y(Math.min(b.o, b.c));
    g.fillRect(x(i) - body / 2, y1, body, Math.max(1, y2 - y1));
  }

  // MA20
  if (has(S, 2) && bars.length >= 20) {
    const ma = sma(bars.map((b) => b.c), 20);
    g.strokeStyle = C.ma;
    g.lineWidth = 1.5;
    g.beginPath();
    let started = false;
    ma.forEach((v, i) => { if (v === null) return; if (!started) { g.moveTo(x(i), y(v)); started = true; } else g.lineTo(x(i), y(v)); });
    g.stroke();
    g.lineWidth = 1;
  }

  // Avg cost and orders
  if (own) { dashed(g, y(avg), plotW, C.amber, [5, 4]); tag(g, own > 0 ? 'avg' : 'short', 4, y(avg) - 8, C.amber); }
  for (const o of orders) {
    dashed(g, y(o.price), plotW, C.blue, [3, 3]);
    tag(g, `${o.type} ${o.side}`, 4, y(o.price) - 8, C.blue);
  }

  // Last price tag
  const last = bars[bars.length - 1];
  const up = last.c >= (intraday ? k.pc : bars.length > 1 ? bars[bars.length - 2].c : last.o);
  const ly = y(last.c);
  g.fillStyle = up ? C.up : C.down;
  g.fillRect(plotW + 1, ly - 9, axisW - 1, 18);
  g.fillStyle = '#071019';
  g.textAlign = 'left';
  g.fillText(usd(last.c), plotW + 5, ly);

  // Time labels
  g.fillStyle = C.text;
  g.textAlign = 'center';
  const ty = H - timeH / 2;
  if (tf !== '1D') {
    g.textAlign = 'left'; g.fillText(tickTime(bars[0].t), 2, ty);
    g.textAlign = 'right'; g.fillText(tickTime(last.t), plotW - 2, ty);
  } else {
    g.textAlign = 'left'; g.fillText(`${bars.length} days`, 2, ty);
  }

  // RSI
  if (has(S, 5)) {
    const r = rsi(bars.map((b) => b.c));
    if (r !== null) {
      g.textAlign = 'right';
      g.fillStyle = r >= 70 ? C.down : r <= 30 ? C.up : C.text;
      g.fillText(`RSI ${r}`, plotW - 4, top + 6);
    }
  }

  // Crosshair
  if (crossX !== null) {
    const i = Math.max(0, Math.min(bars.length - 1, Math.floor(crossX / cw)));
    const b = bars[i];
    const xx = Math.round(x(i)) + 0.5;
    g.strokeStyle = 'rgba(233,238,248,.5)';
    g.beginPath(); g.moveTo(xx, top); g.lineTo(xx, bottom); g.stroke();
    const when = tf === '1D' ? `${bars.length - i - 1}d ago` : tickTime(b.t);
    const txt = `${when}  O ${usd(b.o)}  H ${usd(b.h)}  L ${usd(b.l)}  C ${usd(b.c)}`;
    g.font = '11px -apple-system, system-ui, sans-serif';
    const w = g.measureText(txt).width + 12;
    g.fillStyle = 'rgba(10,15,30,.92)';
    g.fillRect(4, top, Math.min(w, plotW - 8), 20);
    g.fillStyle = C.ink;
    g.textAlign = 'left';
    g.fillText(txt, 10, top + 10);
  }
}

/** @param {CanvasRenderingContext2D} g @param {number} yy @param {number} w @param {string} col @param {number[]} dash */
function dashed(g, yy, w, col, dash) {
  g.save();
  g.strokeStyle = col;
  g.setLineDash(dash);
  g.beginPath(); g.moveTo(0, Math.round(yy) + 0.5); g.lineTo(w, Math.round(yy) + 0.5); g.stroke();
  g.restore();
}

/** @param {CanvasRenderingContext2D} g @param {string} t @param {number} x @param {number} y @param {string} col */
function tag(g, t, x, y, col) {
  g.save();
  g.fillStyle = col;
  g.textAlign = 'left';
  g.font = '10px -apple-system, system-ui, sans-serif';
  g.fillText(t, x, y);
  g.restore();
}

/**
 * Tiny SVG sparkline path for the watchlist.
 * @param {number[]} vals @param {number} w @param {number} h
 */
export function sparkPath(vals, w, h) {
  if (vals.length < 2) return '';
  let lo = Infinity, hi = -Infinity;
  for (const v of vals) { if (v < lo) lo = v; if (v > hi) hi = v; }
  const span = hi - lo || 1;
  return vals.map((v, i) => `${i ? 'L' : 'M'}${((i / (vals.length - 1)) * w).toFixed(1)},${(h - ((v - lo) / span) * h).toFixed(1)}`).join('');
}

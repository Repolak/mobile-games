// @ts-check
/**
 * Canvas candle chart v2 (DESIGN §4.1): 1H / 1D / 1W candles with tool overlays —
 * volume, 20-bar MA, value line, swing cone, setup alert arrows, hype gauge — plus
 * position/order lines and a touch crosshair.
 */
import { T } from '../sim/tuning.js';
import { avgCost, qtyOf } from '../sim/portfolio.js';
import { dateOf } from '../sim/clock.js';
import { HOUR_TICKS, HOURS_PER_DAY } from '../sim/market.js';
import {
  toolLevel, VALUE_NODES, ALERT_NODES, HYPE_NODES, cone, valuePoint, hype, ticksDone,
} from '../sim/forecast.js';
import { usd } from './fmt.js';
import { allHours } from '../sim/listings.js';

/** @typedef {import('../sim/state.js').State} State */
/** @typedef {'1H'|'1D'|'1W'} Tf */
/** @typedef {{o:number, h:number, l:number, c:number, v:number, lf:number, hour:number, day:number, live:boolean}} Bar */

const C = {
  up: '#22c55e', down: '#ef4444', grid: '#1b2540', text: '#8a94ad', ink: '#e8ecf6',
  amber: '#f59e0b', blue: '#60a5fa', ma: '#c39bff', value: '#f59e0b',
  cone: 'rgba(96,165,250,', panel: 'rgba(11,16,32,.92)',
};

/** Chart overlays: chip label and the node that unlocks it (DESIGN §4.1). */
export const OVERLAYS = [
  { id: 'vol', label: 'Vol', node: 'CS1' },
  { id: 'ma', label: 'MA', node: 'CS2' },
  { id: 'value', label: 'Value', node: 'CS3' },
  { id: 'cone', label: 'Cone', node: 'CS7' },
  { id: 'alerts', label: 'Alerts', node: 'CS8' },
  { id: 'hype', label: 'Hype', node: 'CS9' },
];

/** Overlays at once: 2 on a laptop, +1 per monitor, all with the wall (3 monitors). @param {State} s */
export const maxOverlays = (s) => (s.gear.monitors >= 3 ? OVERLAYS.length : 2 + s.gear.monitors);

/** Overlays you own. @param {State} s */
export const ownedOverlays = (s) => OVERLAYS.filter((o) => s.nodes[o.node]);

/**
 * Bars for a timeframe, oldest first. The last bar is live while today's session runs.
 * @param {State} S @param {string} sym @param {Tf} tf
 * @returns {Bar[]}
 */
export function barsFor(S, sym, tf) {
  const k = S.tickers[sym];
  const t0 = ticksDone(S);
  const liveDay = S.phase === 'market' && k.m5.length > 0;
  const openedToday = t0 < T.MARKET_TICKS;
  // Trading day of the newest finished daily candle.
  const lastDone = openedToday ? S.tradingDay - 1 : S.tradingDay;
  const curHour = S.tradingDay * HOURS_PER_DAY + Math.min(HOURS_PER_DAY - 1, Math.floor(Math.max(0, t0 - 1) / HOUR_TICKS));
  if (tf === '1H') {
    return k.h1.slice(-HOURS_PER_DAY * 3).map((b) => ({
      o: b[0], h: b[1], l: b[2], c: b[3], v: b[4], lf: b[6], hour: b[5], day: Math.floor(b[5] / HOURS_PER_DAY),
      live: liveDay && b[5] === curHour,
    }));
  }
  const n = tf === '1D' ? 60 : 52 * 5;
  const d1 = k.d1.slice(-n);
  /** @type {Bar[]} */
  const days = d1.map((b, i) => {
    const day = lastDone - (d1.length - 1 - i);
    return { o: b[0], h: b[1], l: b[2], c: b[3], v: b[4], lf: b[5], hour: day * HOURS_PER_DAY + HOURS_PER_DAY - 1, day, live: false };
  });
  if (liveDay) days.push({ o: k.o, h: k.h, l: k.l, c: k.px, v: k.v, lf: k.lf, hour: curHour, day: S.tradingDay, live: true });
  if (tf === '1D') return days;
  // Weekly: groups of 5 trading days; the newest group is this week so far.
  const wd = dateOf(S.day).weekday;
  const cur = wd >= 5 ? 5 : Math.max(1, wd + (liveDay || !openedToday ? 1 : 0));
  /** @type {Bar[]} */
  const weeks = [];
  let end = days.length;
  let size = cur;
  while (end > 0 && weeks.length < 52) {
    const grp = days.slice(Math.max(0, end - size), end);
    const z = grp[grp.length - 1];
    weeks.unshift({
      o: grp[0].o, h: Math.max(...grp.map((b) => b.h)), l: Math.min(...grp.map((b) => b.l)), c: z.c,
      v: grp.reduce((a, b) => a + b.v, 0), lf: z.lf, hour: z.hour, day: z.day, live: z.live,
    });
    end -= size;
    size = 5;
  }
  return weeks;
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

/** Bars ahead a cone horizon sits, per timeframe. @param {Tf} tf @param {number} h ticks */
function barsAhead(tf, h) {
  if (tf === '1H') return h / HOUR_TICKS;
  if (tf === '1D') return h / T.MARKET_TICKS;
  return h / T.MARKET_TICKS / 5;
}

/**
 * @typedef {Object} ChartOpts
 * @property {Record<string, boolean>} ov overlays switched on (already limited to owned + monitor cap)
 * @property {number|null} crossX crosshair x (css px)
 * @property {number} [livePx] eased last price for the live wiggle (cents)
 */

/** @typedef {{x:number, y0:number, y1:number, text:string}} ConeHit */

/**
 * @param {HTMLCanvasElement} cv @param {State} S @param {string} sym @param {Tf} tf @param {ChartOpts} opt
 * @returns {{coneHit: ConeHit[]}} tap targets (cone horizons)
 */
export function drawChart(cv, S, sym, tf, opt) {
  /** @type {{coneHit: ConeHit[]}} */
  const out = { coneHit: [] };
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  const W = cv.clientWidth;
  const H = cv.clientHeight;
  if (!W || !H) return out;
  if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) {
    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);
  }
  const g = /** @type {CanvasRenderingContext2D} */ (cv.getContext('2d'));
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, W, H);
  g.font = '11px -apple-system, system-ui, sans-serif';
  g.textBaseline = 'middle';

  const k = S.tickers[sym];
  const bars = barsFor(S, sym, tf);
  if (!bars.length) {
    g.fillStyle = C.text;
    g.textAlign = 'center';
    g.fillText('No candles yet', W / 2, H / 2);
    return out;
  }
  // Crypto and futures keep moving after the close: the last candle runs on to the current price.
  const tail = bars[bars.length - 1];
  if (!tail.live && allHours(S.defs[sym]) && k.px !== tail.c) {
    bars[bars.length - 1] = { ...tail, c: k.px, h: Math.max(tail.h, k.px), l: Math.min(tail.l, k.px) };
  }
  const last = bars[bars.length - 1];
  if (opt.livePx && last.live) {
    last.c = opt.livePx;
    last.h = Math.max(last.h, last.c);
    last.l = Math.min(last.l, last.c);
  }
  const ov = opt.ov;
  const t0 = ticksDone(S);
  const valueLv = toolLevel(S, VALUE_NODES);
  const showValue = !!ov.value && valueLv > 0 && (tf !== '1H' || valueLv >= 2);
  const cones = ov.cone ? cone(S, sym) : [];
  const fit = cones.filter((c) => barsAhead(tf, c.h) <= (tf === '1H' ? 8 : 6) && barsAhead(tf, c.h) >= 0.9);
  const future = fit.length ? Math.ceil(Math.max(...fit.map((c) => barsAhead(tf, c.h)))) + 1 : 1;

  const axisW = 56;
  const top = 8;
  const timeH = 14;
  const volH = ov.vol ? Math.round(H * 0.14) : 0;
  const bottom = H - timeH - volH - 4;
  const plotW = W - axisW;
  const slots = Math.max(bars.length + future, (tf === '1H' ? 21 : 30) + future);
  const cw = plotW / slots;
  /** @param {number} i */
  const x = (i) => i * cw + cw / 2;

  // Value points (posterior true value) for each bar
  const vals = showValue ? bars.map((b) => valuePoint(S, sym, b.c, b.lf, b.hour, b.live ? t0 : T.MARKET_TICKS)) : [];

  // Price range: candles first; overlays may widen it a little, never squash the candles.
  let lo = Infinity, hi = 0;
  for (const b of bars) { if (b.l < lo) lo = b.l; if (b.h > hi) hi = b.h; }
  const span = hi - lo || hi * 0.02;
  const lo0 = lo, hi0 = hi;
  /** @param {number} p */
  const include = (p) => { if (p > 0) { lo = Math.min(lo, Math.max(p, lo0 - span * 0.6)); hi = Math.max(hi, Math.min(p, hi0 + span * 0.6)); } };
  const avg = avgCost(S, sym);
  const own = qtyOf(S, sym);
  const orders = S.orders.filter((o) => o.sym === sym);
  if (own) include(avg);
  for (const o of orders) include(o.price);
  for (const v of vals) { include(v.lo); include(v.hi); }
  for (const c of fit) for (const b of c.bands) { include(b.lo); include(b.hi); }
  const pad = Math.max(1, (hi - lo) * 0.06);
  lo -= pad; hi += pad;
  /** @param {number} p */
  const y = (p) => top + ((hi - p) / (hi - lo)) * (bottom - top);

  // Grid and price labels
  g.strokeStyle = C.grid;
  g.lineWidth = 1;
  g.fillStyle = C.text;
  g.textAlign = 'left';
  for (let i = 0; i <= 4; i++) {
    const p = lo + ((hi - lo) * i) / 4;
    const yy = Math.round(y(p)) + 0.5;
    g.beginPath(); g.moveTo(0, yy); g.lineTo(plotW, yy); g.stroke();
    g.fillText(usd(Math.round(p)), plotW + 5, yy);
  }
  // Day separators on 1H
  if (tf === '1H') {
    g.strokeStyle = '#22305a';
    for (let i = 1; i < bars.length; i++) if (bars[i].day !== bars[i - 1].day) {
      const xx = Math.round(i * cw) + 0.5;
      g.beginPath(); g.moveTo(xx, top); g.lineTo(xx, bottom); g.stroke();
    }
  }

  // Range memory (CS4): the last finished day's high and low on 1H
  if (S.nodes.CS4 && tf === '1H' && k.d1.length) {
    const yd = k.d1[k.d1.length - (t0 < T.MARKET_TICKS ? 1 : 2)] || k.d1[k.d1.length - 1];
    for (const p of [yd[1], yd[2]]) if (p > lo && p < hi) dashed(g, y(p), plotW, '#4a5a85', [2, 4]);
  }

  // Volume
  if (ov.vol) {
    let maxV = 1;
    for (const b of bars) if (b.v > maxV) maxV = b.v;
    const vb = H - timeH;
    for (let i = 0; i < bars.length; i++) {
      const b = bars[i];
      const hh = (b.v / maxV) * volH;
      g.fillStyle = b.c >= b.o ? 'rgba(34,197,94,.35)' : 'rgba(239,68,68,.35)';
      g.fillRect(x(i) - Math.max(1, cw * 0.32), vb - hh, Math.max(1, cw * 0.64), hh);
    }
  }

  // Value band and line
  if (vals.length) {
    g.fillStyle = 'rgba(245,158,11,.10)';
    g.beginPath();
    vals.forEach((v, i) => (i ? g.lineTo(x(i), y(v.hi)) : g.moveTo(x(i), y(v.hi))));
    for (let i = vals.length - 1; i >= 0; i--) g.lineTo(x(i), y(vals[i].lo));
    g.closePath();
    g.fill();
    g.strokeStyle = C.value;
    g.lineWidth = 1.5;
    g.setLineDash([4, 3]);
    g.beginPath();
    vals.forEach((v, i) => (i ? g.lineTo(x(i), y(v.v)) : g.moveTo(x(i), y(v.v))));
    g.stroke();
    g.setLineDash([]);
    g.lineWidth = 1;
  }

  // Candles
  const body = Math.max(2, cw * 0.68);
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
  if (ov.ma && bars.length >= 20) {
    const ma = sma(bars.map((b) => b.c), 20);
    g.strokeStyle = C.ma;
    g.lineWidth = 1.5;
    g.beginPath();
    let started = false;
    ma.forEach((v, i) => { if (v === null) return; if (!started) { g.moveTo(x(i), y(v)); started = true; } else g.lineTo(x(i), y(v)); });
    g.stroke();
    g.lineWidth = 1;
  }

  // Swing cone: a fan from the last close out to each horizon, outer band first.
  if (fit.length) {
    const x0 = x(bars.length - 1);
    const nb = fit[0].bands.length;
    for (let bi = nb - 1; bi >= 0; bi--) {
      g.fillStyle = `${C.cone}${(0.1 + 0.08 * (nb - 1 - bi)).toFixed(2)})`;
      g.beginPath();
      g.moveTo(x0, y(last.c));
      for (const c of fit) g.lineTo(x0 + barsAhead(tf, c.h) * cw, y(c.bands[bi].hi));
      for (let i = fit.length - 1; i >= 0; i--) g.lineTo(x0 + barsAhead(tf, fit[i].h) * cw, y(fit[i].bands[bi].lo));
      g.closePath();
      g.fill();
    }
    g.strokeStyle = C.blue;
    g.setLineDash([2, 3]);
    g.beginPath();
    g.moveTo(x0, y(last.c));
    for (const c of fit) g.lineTo(x0 + barsAhead(tf, c.h) * cw, y(c.mid));
    g.stroke();
    g.setLineDash([]);
    for (const c of fit) {
      const outer = c.bands[c.bands.length - 1];
      const pctBand = Math.round((2 * ncdfZ(outer.z) - 1) * 100);
      out.coneHit.push({
        x: x0 + barsAhead(tf, c.h) * cw, y0: y(outer.hi), y1: y(outer.lo),
        text: `${pctBand}% chance it ends ${horizonName(c.h)} between ${usd(outer.lo)} and ${usd(outer.hi)}`,
      });
    }
  }

  // Setup alerts: arrows under/over the bar they fired on; open ones also draw their target.
  if (ov.alerts && toolLevel(S, ALERT_NODES) > 0) {
    for (const a of S.alerts) {
      if (a.sym !== sym) continue;
      const hour = Math.floor(a.at / T.MARKET_TICKS) * HOURS_PER_DAY + Math.floor((a.at % T.MARKET_TICKS) / HOUR_TICKS);
      const day = Math.floor(a.at / T.MARKET_TICKS);
      const i = bars.findIndex((b) => (tf === '1H' ? b.hour === hour : tf === '1D' ? b.day === day : day <= b.day && b.day - day < 5));
      if (i < 0) continue;
      const b = bars[i];
      const col = a.dir > 0 ? C.up : C.down;
      const yy = a.dir > 0 ? y(b.l) + 9 : y(b.h) - 9;
      arrow(g, x(i), yy, a.dir > 0, col);
      g.fillStyle = col;
      g.font = '9px -apple-system, system-ui, sans-serif';
      g.textAlign = 'center';
      const mark = a.hit === 1 ? ' ✓' : a.hit === 0 ? ' ✗' : '';
      g.fillText(`${Math.round(a.p * 100)}%${mark}`, x(i), a.dir > 0 ? yy + 11 : yy - 11);
      g.font = '11px -apple-system, system-ui, sans-serif';
      if (a.hit < 0 && a.tgt > lo && a.tgt < hi) { dashed(g, y(a.tgt), plotW, col, [1, 3]); tag(g, 'target', plotW - 40, y(a.tgt) - 7, col); }
    }
  }

  // Avg cost and orders
  if (own) { dashed(g, y(avg), plotW, C.amber, [5, 4]); tag(g, own > 0 ? 'avg' : 'short', 4, y(avg) - 8, C.amber); }
  for (const o of orders) {
    dashed(g, y(o.price), plotW, C.blue, [3, 3]);
    tag(g, `${o.type} ${o.side}`, 4, y(o.price) - 8, C.blue);
  }

  // Last price tag
  const prev = bars.length > 1 ? bars[bars.length - 2].c : last.o;
  const up = last.c >= (tf === '1H' ? k.pc : prev);
  const ly = y(last.c);
  g.fillStyle = up ? C.up : C.down;
  g.fillRect(plotW + 1, ly - 9, axisW - 1, 18);
  g.fillStyle = '#071019';
  g.textAlign = 'left';
  g.fillText(usd(last.c), plotW + 4, ly);
  // "% to value" chip under the price tag (True Value III)
  if (vals.length && valueLv >= 3) {
    const d = (vals[vals.length - 1].v - last.c) / last.c;
    g.fillStyle = C.value;
    g.font = '9px -apple-system, system-ui, sans-serif';
    g.fillText(`${d >= 0 ? '+' : ''}${(d * 100).toFixed(1)}% val`, plotW + 3, ly + (ly > bottom - 24 ? -16 : 16));
    g.font = '11px -apple-system, system-ui, sans-serif';
  }

  // Footer
  g.fillStyle = C.text;
  g.textAlign = 'left';
  g.fillText(tf === '1H' ? '3 days, hourly' : tf === '1D' ? `${bars.length} days` : `${bars.length} weeks`, 2, H - timeH / 2);

  // Hype gauge (top-left)
  if (ov.hype && toolLevel(S, HYPE_NODES) > 0) {
    const hp = hype(S, sym);
    const txt = hp.lv >= 2 ? `Hype ${hp.H} · Short ${Math.round(hp.SI * 100)}% · Squeeze ${hp.risk}` : `Hype: ${hp.word}`;
    g.font = '10px -apple-system, system-ui, sans-serif';
    const w = g.measureText(txt).width + 10;
    g.fillStyle = C.panel;
    g.fillRect(4, top, w, 16);
    g.fillStyle = hp.H >= 65 ? C.down : hp.H >= 35 ? C.amber : C.blue;
    g.fillText(txt, 9, top + 8);
    g.font = '11px -apple-system, system-ui, sans-serif';
  }

  // Crosshair
  if (opt.crossX !== null) {
    const i = Math.max(0, Math.min(bars.length - 1, Math.floor(opt.crossX / cw)));
    const b = bars[i];
    const xx = Math.round(x(i)) + 0.5;
    g.strokeStyle = 'rgba(233,238,248,.5)';
    g.beginPath(); g.moveTo(xx, top); g.lineTo(xx, bottom); g.stroke();
    const ago = S.tradingDay - b.day;
    const when = tf === '1H' ? `${hourLabel(b.hour)}${ago ? ` −${ago}d` : ''}` : tf === '1D' ? `${ago}d ago` : `${Math.round(ago / 5)}w ago`;
    const from = ((b.c - last.c) / last.c) * 100;
    const txt = `${when}  O ${usd(b.o)} H ${usd(b.h)} L ${usd(b.l)} C ${usd(b.c)}  ${from >= 0 ? '+' : ''}${from.toFixed(1)}%`;
    g.font = '10px -apple-system, system-ui, sans-serif';
    const w = g.measureText(txt).width + 10;
    g.fillStyle = C.panel;
    g.fillRect(4, bottom - 18, Math.min(w, plotW - 8), 18);
    g.fillStyle = C.ink;
    g.textAlign = 'left';
    g.fillText(txt, 9, bottom - 9);
  }
  return out;
}

/** @param {number} z */
function ncdfZ(z) { return 0.5 * (1 + erf(z / Math.SQRT2)); }
/** @param {number} x */
function erf(x) {
  const t = 1 / (1 + 0.3275911 * Math.abs(x));
  const r = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return x >= 0 ? r : -r;
}

/** @param {number} h ticks */
function horizonName(h) {
  if (h <= HOUR_TICKS) return 'the next hour';
  if (h <= T.MARKET_TICKS) return 'tomorrow at this time';
  return 'a week from now';
}

/** "10:30" for an hourly candle index. @param {number} hour */
function hourLabel(hour) {
  const i = ((hour % HOURS_PER_DAY) + HOURS_PER_DAY) % HOURS_PER_DAY;
  const mins = 9 * 60 + 30 + i * 60;
  return `${Math.floor(mins / 60)}:${String(mins % 60).padStart(2, '0')}`;
}

/** @param {CanvasRenderingContext2D} g @param {number} x @param {number} y @param {boolean} up @param {string} col */
function arrow(g, x, y, up, col) {
  g.fillStyle = col;
  g.beginPath();
  if (up) { g.moveTo(x, y - 5); g.lineTo(x - 4, y + 2); g.lineTo(x + 4, y + 2); }
  else { g.moveTo(x, y + 5); g.lineTo(x - 4, y - 2); g.lineTo(x + 4, y - 2); }
  g.closePath();
  g.fill();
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

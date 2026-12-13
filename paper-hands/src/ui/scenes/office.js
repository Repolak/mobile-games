// @ts-check
/** Office scene for Empire → Office (DESIGN §16.3): tier rooms, your desk, hired traders, the cat. */
import { R, spr, hash, light, sky, skyline, monitor, desk, looks, SITTING, SITTING_TYPE, DESPAIR, HEAD } from './art.js';
import { drawCat, catMood } from './cat.js';
import { crashing, screenDir } from './home.js';

/** @typedef {import('../../sim/state.js').State} State */
/** @typedef {CanvasRenderingContext2D} G */

/** Shirt color by trading style. */
const STYLE_COL = /** @type {Record<string, string>} */ ({ scalper: 'g', value: 'h', momentum: 'f', yolo: 'v', quant: 'i', macro: 'j' });

/**
 * A small desk with a seated person (or empty). @param {G} g @param {number} x @param {number} y
 * @param {{name:string, style:string, monthPnl:number}|null} t @param {number} frame @param {number} i
 */
function station(g, x, y, t, frame, i) {
  if (t) {
    const lk = looks(t.name);
    spr(g, HEAD, x + 7, y - 4, { S: lk.S, H: lk.H, C: STYLE_COL[t.style] || '8' });
  }
  R(g, x, y + 2, 12, 1, 'b');
  R(g, x + 1, y + 3, 1, 5, 'a');
  R(g, x + 10, y + 3, 1, 5, 'a');
  const up = t ? (t.monthPnl > 0 ? 1 : t.monthPnl < 0 ? -1 : 0) : 0;
  if (t) {
    monitor(g, x, y - 5, 7, 5, up, i * 13 + Math.floor(frame / 4));
    if ((frame + i) % 3 === 0) R(g, x + 7, y + 1, 1, 1, '0');
  } else { R(g, x, y - 5, 7, 5, '5'); R(g, x + 1, y - 4, 5, 3, '4'); }
}

/**
 * Draw the office. Returns the cat's tap box.
 * @param {G} g @param {State} S @param {number} frame @param {string} sym
 */
export function drawOffice(g, S, frame, sym) {
  const e = S.empire;
  const tier = e?.office || 1;
  const L = light(S.phase);
  const crash = crashing(S);
  const up = crash ? -1 : screenDir(S, sym);
  const traders = e?.fund?.traders || [];
  const me = looks('you' + (S.dynasty?.gen || 1));
  const youSit = crash ? DESPAIR : frame % 4 < 2 ? SITTING : SITTING_TYPE;
  /** @type {import('./cat.js').Spots} */
  let spots = { floor: 66, deskX: 70, deskY: 34, winX: 14, winY: 26 };

  if (tier === 1) {
    // Kitchen table: cabinets, counter, laptop, coffee.
    R(g, 0, 0, 128, 54, '#4c5a48'); R(g, 0, 54, 128, 18, '8');
    for (let x = 0; x < 128; x += 8) for (let y = 54; y < 72; y += 8) R(g, x + ((y / 8) % 2) * 4, y, 4, 4, '9');
    for (let i = 0; i < 6; i++) { R(g, 4 + i * 20, 4, 18, 14, 'c'); R(g, 12 + i * 20, 10, 2, 2, 'g'); }
    R(g, 0, 32, 128, 3, '9'); R(g, 0, 35, 128, 19, 'c');
    R(g, 90, 6, 24, 18, '#ffffff22'); sky(g, 92, 8, 20, 14, L);
    spr(g, youSit, 68, 35, { S: me.S, H: me.H, C: 'i', P: '5' });
    desk(g, 38, 44, 54, 'd', 'c');
    R(g, 52, 37, 12, 7, '6'); monitor(g, 53, 37, 10, 6, up, Math.floor(frame / 4)); R(g, 50, 43, 16, 1, '8');
    R(g, 80, 40, 3, 4, '9'); R(g, 80, 40, 3, 1, 'a'); if (frame % 4 < 2) R(g, 81, 37, 1, 2, '#ffffff66');
    spots = { floor: 66, deskX: 54, deskY: 36, winX: 96, winY: 26 };
  } else if (tier === 2) {
    R(g, 0, 0, 128, 54, '#46506a'); R(g, 0, 54, 128, 18, 'b');
    sky(g, 10, 8, 30, 22, L); skyline(g, 10, 12, 30, 18, 0.5, L.night);
    R(g, 9, 7, 32, 1, '9'); R(g, 9, 30, 32, 2, '9');
    spr(g, youSit, 72, 36, { S: me.S, H: me.H, C: 'i', P: '5' });
    desk(g, 52, 44, 50);
    for (let i = 0; i < 2; i++) monitor(g, 58 + i * 11, 33, 10, 8, up, i * 7 + Math.floor(frame / 4));
    R(g, 106, 30, 10, 24, 'a'); for (let j = 0; j < 4; j++) R(g, 107, 32 + j * 6, 8, 1, 'c');
    spots = { floor: 66, deskX: 58, deskY: 33, winX: 16, winY: 23 };
  } else {
    // Bigger rooms: wall by tier, windows, desks in rows.
    const wall = { 3: '#3d4a5e', 4: '#2e3646', 5: '#1d2533', 6: '#c9d6e3' }[tier] || '#2e3646';
    R(g, 0, 0, 128, 40, wall); R(g, 0, 40, 128, 32, tier === 6 ? '8' : tier === 5 ? '6' : '7');
    if (tier === 6) {
      sky(g, 0, 0, 128, 38, L);
      for (let i = 0; i < 4; i++) { const cx = (i * 37 + frame * 0.5) % 150 - 20; R(g, cx, 6 + i * 7, 16, 3, '#ffffffaa'); R(g, cx + 4, 4 + i * 7, 8, 2, '#ffffffaa'); }
      for (let x = 0; x < 128; x += 16) R(g, x, 0, 1, 40, '8');
    } else if (tier === 5) {
      R(g, 0, 2, 128, 6, '4');
      for (let i = 0; i < 26; i++) R(g, ((i * 9 - frame * 2) % 140 + 140) % 140 - 6, 4, 5, 2, hash(i) < 0.5 ? 'k' : 'm');
      for (let i = 0; i < 3; i++) monitor(g, 14 + i * 36, 12, 28, 14, i === 1 ? up : hash(i + Math.floor(frame / 40)) < 0.5 ? 1 : -1, i * 50 + Math.floor(frame / 4));
    } else {
      sky(g, 6, 6, 40, 22, L); skyline(g, 6, 10, 40, 18, 0.7, L.night); R(g, 5, 5, 42, 1, '9'); R(g, 5, 28, 42, 2, '9');
      if (tier === 4) { R(g, 108, 8, 16, 32, '#8fc7f055'); R(g, 108, 8, 1, 32, '9'); R(g, 111, 18, 10, 3, 'g'); }
      else { for (let i = 0; i < 3; i++) spr(g, HEAD, 60 + i * 14, 20, { S: '0123'[i], H: '4ab'[i], C: 'hij'[i] }); R(g, 56, 26, 46, 2, 'd'); }
    }
    // Desks: up to 15 shown, traders first, then empty seats.
    const seats = { 3: 4, 4: 10, 5: 25, 6: 60 }[tier] || 0;
    const shown = Math.min(15, Math.max(seats, traders.length));
    const cols = 5;
    for (let i = 0; i < shown; i++) {
      const row = Math.floor(i / cols);
      const cx = 6 + (i % cols) * 16 + (row % 2) * 4;
      const cy = 46 + row * 9;
      if (cy > 66) break;
      station(g, cx, cy, traders[i] || null, frame, i);
    }
    // Your corner desk on the right.
    const cx = tier === 6 ? 92 : 94;
    if (tier === 6) { R(g, 88, 34, 40, 38, '#ffffff22'); R(g, 88, 34, 1, 38, '9'); }
    spr(g, youSit, cx + 22, 45, { S: me.S, H: me.H, C: 'i', P: '5' });
    desk(g, cx, 54, 30, tier >= 5 ? '4' : 'b', tier >= 5 ? '6' : 'a');
    for (let i = 0; i < 2; i++) monitor(g, cx + 2 + i * 10, 45, 9, 7, up, i * 5 + Math.floor(frame / 4));
    if (S.pendingEvent?.id === 'e_rogue') spr(g, ['.mm.', 'm..m', '..m.', '.m..', '....', '.m..'], 40, 30, {});
    spots = { floor: 68, deskX: cx + 2, deskY: 45, winX: tier === 5 ? 60 : 14, winY: tier === 5 ? 36 : 22 };
  }
  const box = drawCat(g, S, frame, catMood(S, crash), spots);
  if (L.tint) { g.fillStyle = L.tint; g.fillRect(0, 0, 128, 72); }
  return box;
}

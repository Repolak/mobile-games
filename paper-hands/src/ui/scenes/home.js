// @ts-check
/** Home scene for the Life tab (DESIGN §16.2): room by home tier, rig, people, luxury, mood touches. */
import { R, spr, hash, light, sky, skyline, monitor, desk, looks, PERSON, SITTING, SITTING_TYPE, DESPAIR, KID, BABY } from './art.js';
import { housingOf } from '../../sim/life.js';
import { kidAge } from '../../sim/family.js';
import { drawCat, catMood } from './cat.js';

/** @typedef {import('../../sim/state.js').State} State */
/** @typedef {CanvasRenderingContext2D} G */
/** @typedef {{x:number, y:number, w:number, h:number}|null} Box */

const WALL = ['#3b3346', '#46506a', '#3d5a6b', '#6a3a2c', '#1c2a3a', '#5a4a3a', '#3e3a2c'];
const FLOOR = ['6', 'b', 'c', 'b', '8', 'c', 'd'];

/** Is the market or your day going badly? @param {State} S */
export function crashing(S) {
  return S.world?.crisis?.phase === 'crash' || (S.today && S.today.eq0 > 0 && (S.phase === 'market' || S.phase === 'evening') && (S.today.pnl || 0) < -0.05 * S.today.eq0);
}

/** Direction of the chart on your screens. @param {State} S @param {string} sym */
export function screenDir(S, sym) {
  const k = S.tickers[sym] || S.tickers.MKT;
  if (!k) return 0;
  return k.px > k.pc ? 1 : k.px < k.pc ? -1 : 0;
}

/**
 * Draw the home. Returns the cat's tap box (if the cat is here).
 * @param {G} g @param {State} S @param {number} frame @param {string} sym
 * @returns {Box}
 */
export function drawHome(g, S, frame, sym) {
  const h = housingOf(S);
  const t = Math.max(0, Math.min(6, h.tier));
  const L = light(S.phase);
  const crash = crashing(S);
  const up = crash ? -1 : screenDir(S, sym);
  // Room shell.
  R(g, 0, 0, 128, 54, WALL[t]);
  if (t === 3) for (let y = 0; y < 54; y += 3) for (let x = (y / 3) % 2 ? 0 : 3; x < 128; x += 6) R(g, x, y, 5, 2, '#7a4434');
  if (t === 5 || t === 6) { R(g, 0, 50, 128, 4, 'a'); for (let x = 0; x < 128; x += 16) R(g, x, 0, 1, 50, '#00000033'); }
  R(g, 0, 54, 128, 18, FLOOR[t]);
  for (let x = 0; x < 128; x += 12) R(g, x, 54, 1, 18, '#00000022');
  // Window and view.
  const W = t === 4 ? { x: 2, y: 3, w: 76, h: 44 } : t >= 5 ? { x: 6, y: 6, w: 40, h: 32 } : { x: 8, y: 8, w: 32, h: 24 };
  sky(g, W.x, W.y, W.w, W.h, L);
  if (t === 0) { R(g, W.x, W.y + 4, W.w, W.h - 4, '#4a3a36'); for (let y = W.y + 5; y < W.y + W.h; y += 3) R(g, W.x, y, W.w, 1, '#3a2c28'); }
  else if (t === 1) { skyline(g, W.x, W.y + 8, W.w, W.h - 8, 0.3, L.night); R(g, W.x + 24, W.y + 10, 1, 14, '6'); R(g, W.x + 23, W.y + 10, 3, 1, L.night ? 't' : '8'); }
  else if (t === 2 || t === 3) skyline(g, W.x, W.y + 2, W.w, W.h - 2, t === 3 ? 0.8 : 0.55, L.night);
  else if (t === 4) skyline(g, W.x, W.y + 4, W.w, W.h - 4, 1, L.night);
  else if (t === 5) { R(g, W.x, W.y + 18, W.w, 14, 'h'); R(g, W.x + 8, W.y + 24, 20, 5, 'u'); for (let i = 0; i < 4; i++) R(g, W.x + 2 + i * 10, W.y + 12, 3, 7, '#2f7a46'); }
  else { R(g, W.x, W.y + 16, W.w, 16, 'i'); for (let i = 0; i < 6; i++) R(g, W.x + Math.floor(hash(i + frame * 0.02) * W.w), W.y + 20 + i * 2, 3, 1, 'u'); R(g, W.x + 28, W.y + 10, 10, 6, '8'); R(g, W.x + 32, W.y + 11, 2, 4, 'g'); }
  if (S.fin.car && t >= 2 && t !== 4) R(g, W.x + 3, W.y + W.h - 4, 9, 3, 'e');
  // Frame (glass walls for the penthouse).
  if (t === 4) { for (let x = W.x; x <= W.x + W.w; x += 19) R(g, x, W.y, 1, W.h, '8'); R(g, W.x, W.y + W.h, W.w + 1, 1, '8'); }
  else { R(g, W.x - 1, W.y - 1, W.w + 2, 1, '9'); R(g, W.x - 1, W.y + W.h, W.w + 2, 2, '9'); R(g, W.x - 1, W.y, 1, W.h, '9'); R(g, W.x + W.w, W.y, 1, W.h, '9'); R(g, W.x + W.w / 2, W.y, 1, W.h, '9'); }

  // Signature items.
  if (t === 0) {
    // Bunk bed with the roommate.
    R(g, 44, 30, 28, 2, 'a'); R(g, 44, 44, 28, 2, 'a'); R(g, 44, 26, 2, 30, 'a'); R(g, 70, 26, 2, 30, 'a');
    R(g, 46, 28, 24, 2, 'i'); R(g, 46, 42, 24, 2, 'e');
    spr(g, ['.HH.', 'HSSH', '.SS.'], 48, 25, { S: '1', H: '4' });
    for (let i = 0; i < 3; i++) { R(g, 30 + i * 5, 58, 3, 3, '9'); R(g, 30 + i * 5, 58, 3, 1, 'e'); }
  } else if (t === 1) {
    R(g, 46, 46, 30, 8, 'a'); R(g, 47, 43, 28, 4, '9'); R(g, 47, 43, 8, 3, 'i');
    R(g, 42, 44, 4, 10, 'b'); spr(g, ['.h.h.', 'hhhhh', '.hhh.', '..h..'], 41, 38, {});
  } else if (t === 2 || t === 3) {
    R(g, 46, 44, 30, 10, t === 3 ? '6' : 'j'); R(g, 46, 40, 30, 5, t === 3 ? '7' : '#b07ae0'); R(g, 44, 42, 3, 12, t === 3 ? '6' : 'j'); R(g, 75, 42, 3, 12, t === 3 ? '6' : 'j');
    if (t === 2) { R(g, 50, 14, 22, 13, '4'); R(g, 51, 15, 20, 11, S.phase === 'evening' ? 'i' : '5'); }
    else { R(g, 50, 16, 20, 1, '9'); R(g, 50, 16, 1, 8, '9'); spr(g, ['.444..444.', '4..4.4..4.', '4..4.4..4.', '.444..444.'], 50, 20, {}); }
  } else if (t === 4) {
    R(g, 56, 40, 22, 8, '4'); R(g, 56, 48, 22, 2, '5'); R(g, 57, 48, 1, 8, '4'); R(g, 76, 48, 1, 8, '4'); for (let i = 0; i < 10; i++) R(g, 57 + i * 2, 45, 1, 3, '9');
    R(g, 30, 50, 22, 6, '9'); R(g, 30, 46, 22, 4, '8');
  } else if (t === 5) {
    for (let i = 0; i < 8; i++) R(g, 52 + i * 4, 50 - i * 5, 6, 2, 'c');
    R(g, 60, 0, 1, 6, 'g'); spr(g, ['g.g.g.g.g', '.ggggggg.', '..t.t.t..'], 56, 6, {});
  } else {
    R(g, 52, 30, 22, 24, '7'); R(g, 56, 38, 14, 16, '4'); R(g, 58, 46 + Math.round(hash(frame) * 2), 10, 8, frame % 2 ? 'f' : 'e'); R(g, 60, 44, 6, 4, 'g');
    for (let i = 0; i < 3; i++) { R(g, 6 + i * 14, 40, 12, 9, 'd'); R(g, 7 + i * 14, 41, 10, 7, ['j', 'h', 'f'][i]); }
  }

  // Luxury and trophies.
  const lux = S.life.lux || [];
  if (lux.some((x) => x.id === 'art') && t !== 6) { R(g, 46, 6, 14, 10, 'd'); R(g, 47, 7, 12, 8, 'j'); R(g, 50, 9, 6, 4, 'g'); }
  const dreams = Object.keys(S.prog.dreams || {}).length;
  if (dreams) { R(g, 82, 14, 30, 1, 'b'); for (let i = 0; i < Math.min(12, dreams); i++) R(g, 84 + i * 2.4, 11, 1, 3, i % 3 ? 'g' : '8'); }

  // Desk, rig, you.
  const lv = S.gear?.monitors || 0;
  if (lv >= 3) for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) monitor(g, 84 + i * 13, 17 + j * 9, 12, 8, up, i * 9 + j * 31 + Math.floor(frame / 4));
  const me = looks('you' + (S.dynasty?.gen || 1));
  const sit = crash ? DESPAIR : frame % 4 < 2 ? SITTING : SITTING_TYPE;
  spr(g, sit, 109, 36, { S: me.S, H: me.H, C: 'i', P: '5' });
  if (t === 0) { R(g, 86, 46, 20, 10, 'c'); R(g, 86, 49, 20, 1, 'b'); }
  else desk(g, 82, 44, 40, t >= 4 ? '9' : 'b', t >= 4 ? '8' : 'a');
  const dy = t === 0 ? 46 : 44;
  if (lv === 0 || t === 0) { R(g, 90, dy - 7, 12, 7, '6'); monitor(g, 91, dy - 7, 10, 6, up, Math.floor(frame / 4)); R(g, 88, dy - 1, 16, 1, '8'); }
  else {
    const n = Math.min(3, lv + 1);
    for (let i = 0; i < n; i++) monitor(g, 84 + i * 8 - (n - 1), dy - 11, 9, 8, up, i * 17 + Math.floor(frame / 4));
  }
  if (lux.some((x) => x.id === 'watch')) R(g, 116, dy - 1, 2, 1, 'g');
  R(g, 106, dy - 2, 2, 2, '9');

  // People at home.
  const p = S.social.partner;
  let px = 18;
  if (p && p.stage !== 'dating') {
    const lk = looks(p.name);
    spr(g, PERSON, px, 40, { S: lk.S, H: lk.H, C: 'v', P: '6' });
    px += 9;
  }
  for (const k of S.family?.kids || []) {
    const age = kidAge(S, k);
    if (age >= 18) continue;
    const lk = looks(k.name);
    if (age < 3) spr(g, BABY, px, 49, { S: lk.S, H: lk.H, C: 's' });
    else spr(g, KID, px, 46, { S: lk.S, H: lk.H, C: ['h', 'g', 'f', 'e'][age % 4], P: '6' });
    px += 6;
  }
  if (S.family?.parents?.care === 'movein') { spr(g, PERSON, 74, 40, { S: '1', H: '8', C: 'c', P: '6' }); }

  // Mess when stressed.
  if (S.life.stress > 70) for (let i = 0; i < 9; i++) R(g, 30 + Math.floor(hash(i * 3) * 90), 58 + Math.floor(hash(i * 5) * 12), 2, 1, i % 2 ? '9' : 'e');

  // The office cat lives here while the office is at home (tiers 1–2).
  let box = null;
  if (S.cat && (S.empire?.office || 1) <= 2) box = drawCat(g, S, frame, catMood(S, crash), { floor: 60, deskX: 84, deskY: dy - 11, winX: W.x + 4, winY: W.y + W.h - 8 });

  // Lighting.
  if (L.tint) { g.fillStyle = L.tint; g.fillRect(0, 0, 128, 72); }
  if (L.night) {
    const gr = g.createRadialGradient(100, 36, 2, 100, 36, 34);
    gr.addColorStop(0, 'rgba(255,207,106,0.35)');
    gr.addColorStop(1, 'rgba(255,207,106,0)');
    g.fillStyle = gr;
    g.fillRect(60, 0, 68, 72);
  }
  return box;
}

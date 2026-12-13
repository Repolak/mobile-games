// @ts-check
/** The office cat in a scene (DESIGN §16.4): wanders, naps on a monitor, sits in the window, knocks a pen off, hides in a crash. */
import { R, spr, CAT, COATS } from './art.js';

/** @typedef {import('../../sim/state.js').State} State */
/** @typedef {{floor:number, deskX:number, deskY:number, winX:number, winY:number}} Spots */

/** What the cat is up to. @param {State} S @param {boolean} crash */
export function catMood(S, crash) {
  if (S.cat && S.cat.keys >= 0) return 'keys';
  if (crash) return 'hide';
  if (S.today && S.today.eq0 > 0 && (S.today.pnl || 0) > 0.03 * S.today.eq0) return 'proud';
  return 'free';
}

/** Hearts shown after a pet, by frame. */
let heartsUntil = -1;
/** Show hearts for 2 seconds. @param {number} frame */
export function hearts(frame) { heartsUntil = frame + 8; }

/**
 * Draw the cat; returns its tap box in scene pixels.
 * @param {CanvasRenderingContext2D} g @param {State} S @param {number} frame @param {string} mood @param {Spots} at
 */
export function drawCat(g, S, frame, mood, at) {
  const c = S.cat;
  if (!c) return null;
  const [B, X] = COATS[c.coat] || COATS.orange;
  const roles = { B, X, E: B === '4' || B === '5' ? 'g' : '4' };
  let x = 0;
  let y = 0;
  let pose = CAT.sit;
  let flip = false;
  if (mood === 'hide') { x = at.deskX + 10; y = at.floor - 4; pose = CAT.sleep; }
  else if (mood === 'proud') { x = at.deskX + 1; y = at.deskY - 7; pose = CAT.proud; }
  else if (mood === 'keys') { x = at.deskX + 2 + (frame % 8); y = at.deskY + 5; pose = frame % 2 ? CAT.walk : CAT.walk2; }
  else {
    // A 40-second loop: walk, nap on the monitor, sit in the window, knock a pen off.
    const phase = Math.floor(frame / 40) % 4;
    const f = frame % 40;
    if (phase === 0) {
      const span = 70;
      const p = f / 40;
      x = 20 + (p < 0.5 ? p * 2 * span : (1 - p) * 2 * span);
      flip = p >= 0.5;
      y = at.floor - 6;
      pose = frame % 2 ? CAT.walk : CAT.walk2;
    } else if (phase === 1) { x = at.deskX + 1; y = at.deskY - 4; pose = CAT.sleep; if (f % 8 < 4) R(g, x + 9, y - 3, 1, 1, '9'); }
    else if (phase === 2) { x = at.winX; y = at.winY; pose = CAT.sit; }
    else {
      x = at.deskX + 20; y = at.deskY + 4; pose = CAT.sit;
      const fall = Math.min(10, f / 2);
      R(g, x + 9, y + 4 + fall, 3, 1, 'e');
    }
  }
  spr(g, pose, x, y, roles, flip);
  if (frame < heartsUntil) spr(g, ['v.v', 'vvv', '.v.'], x + 2, y - 5 - ((heartsUntil - frame) % 3), {});
  return { x: x - 3, y: y - 3, w: 16, h: 13 };
}

// @ts-check
/**
 * Pixel art kit (DESIGN §16.1): a 32-color palette, sprites as rows of palette characters
 * (0–9a–v; '.' = clear; capital letters are roles filled per draw: S skin, H hair, C shirt,
 * P pants, B coat, X coat patch, E eyes), and draw helpers for a 128×72 canvas.
 */

/** 0–3 skin, 4–9 neutrals, a–d woods, e–j accents, k–n screens, o–r skies, s–v lights. */
export const PAL = [
  '#f2c9a0', '#d9a066', '#a86b42', '#6b4226',
  '#0b0f1a', '#1f2633', '#3a4352', '#6b7585', '#a9b1bd', '#eef1f5',
  '#4a2f1d', '#7a4b2a', '#a8713f', '#d1a46b',
  '#e04848', '#f08a3c', '#f5d04a', '#4cbf6a', '#4a8ae0', '#9a5ad6',
  '#36e07a', '#1a7a44', '#ff5468', '#8a2234',
  '#8fc7f0', '#f0a070', '#1b2a55', '#f6d29a',
  '#ffe9b0', '#ffcf6a', '#6ad0ff', '#f07ab0',
];
const KEYS = '0123456789abcdefghijklmnopqrstuv';

/** Palette color for a character or a CSS color. @param {string} c */
export const col = (c) => (c.length === 1 ? PAL[KEYS.indexOf(c)] || c : c);

/** @typedef {CanvasRenderingContext2D} G */

/** Filled rectangle. @param {G} g @param {number} x @param {number} y @param {number} w @param {number} h @param {string} c */
export function R(g, x, y, w, h, c) {
  g.fillStyle = col(c);
  g.fillRect(Math.round(x), Math.round(y), w, h);
}

/**
 * Draw a sprite. @param {G} g @param {string[]} rows @param {number} x @param {number} y
 * @param {Record<string, string>} [roles] @param {boolean} [flip]
 */
export function spr(g, rows, x, y, roles = {}, flip = false) {
  const w = Math.max(...rows.map((r) => r.length));
  for (let j = 0; j < rows.length; j++) {
    const r = rows[j];
    for (let i = 0; i < r.length; i++) {
      let ch = r[i];
      if (ch === '.') continue;
      if (roles[ch]) ch = roles[ch];
      else if (ch >= 'A' && ch <= 'Z') continue;
      g.fillStyle = col(ch);
      g.fillRect(Math.round(x) + (flip ? w - 1 - i : i), Math.round(y) + j, 1, 1);
    }
  }
}

/** Cheap repeatable noise 0–1. @param {number} n */
export const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

// ---------- Sprites ----------
export const PERSON = ['..HHH..', '.HHHHH.', '.HSSSH.', '..SSS..', '...S...', '.CCCCC.', 'CCCCCCC', 'S.CCC.S', 'S.CCC.S', '..PPP..', '..P.P..', '..P.P..', '..P.P..', '..4.4..'];
export const SITTING = ['..HHH..', '.HHHHH.', '.HSSSH.', '..SSS..', '.CCCCC.', 'CCCCCCC', 'SCCCCCS', '..PPP..', '.PP.PP.'];
export const SITTING_TYPE = ['..HHH..', '.HHHHH.', '.HSSSH.', '..SSS..', '.CCCCC.', 'CCCCCCC', 'CCCCCCC', 'S.PPP.S', '.PP.PP.'];
export const DESPAIR = ['..HHH..', '.HHHHH.', 'SHSSSHS', 'S.SSS.S', 'SCCCCCS', '.CCCCC.', '.CCCCC.', '..PPP..', '.PP.PP.'];
export const KID = ['.HHH.', 'HSSSH', '.SSS.', 'CCCCC', '.CCC.', '.CCC.', '.P.P.', '.P.P.'];
export const BABY = ['.HH.', 'SSSS', '.SS.', 'CCCC', 'CCCC'];
export const HEAD = ['.HHH.', 'HHHHH', 'HSSSH', '.SSS.', 'CCCCC', 'CCCCC'];

/** Cat poses (§16.4). */
export const CAT = {
  sit: ['B....B..', 'BB..BB..', 'BBBBBB..', 'BEBBEB..', '.BBvB...', '.XXBBB.B', '.XXBBBBB', '.B.B.BB.'],
  walk: ['B.B.......', 'BBB......B', 'EBEB....B.', 'BBBBBBBBB.', '.XXBBBBB..', '.B.B..B.B.'],
  walk2: ['B.B.......', 'BBB......B', 'EBEB....B.', 'BBBBBBBBB.', '.XXBBBBB..', 'B..B.B...B'],
  sleep: ['..BBBBB..', '.BBBBBBBB', 'B4BBXXBBB', '.BBBBBBB.'],
  proud: ['B....B..', 'BB..BB..', 'BEBBEB..', 'BBBvBB..', '.BXXB...', '.BXXB..B', '.BBBBBBB'],
};

/** Coat colors: [base, patch]. */
export const COATS = /** @type {Record<string, [string, string]>} */ ({
  orange: ['f', 'c'], black: ['5', '5'], grey: ['7', '6'], calico: ['9', 'f'], tuxedo: ['4', '9'], white: ['9', '8'],
});

/** Hair and skin for a name (stable per person). @param {string} name */
export function looks(name) {
  let n = 0;
  for (const ch of name) n = (n * 31 + ch.charCodeAt(0)) % 9973;
  return { S: '0123'[n % 4], H: ['4', 'a', 'b', 'g', '3', 'f'][n % 6] };
}

/** Lighting by phase (§16.1): sky color, tint overlay. @param {string} phase */
export function light(phase) {
  if (phase === 'morning') return { sky: 'r', sky2: '#fbe6c2', tint: 'rgba(255,190,110,0.10)', night: false };
  if (phase === 'market') return { sky: 'o', sky2: '#cfe9fb', tint: '', night: false };
  if (phase === 'evening') return { sky: 'p', sky2: '#7a5a9a', tint: 'rgba(255,110,60,0.16)', night: false };
  return { sky: 'q', sky2: '#0b1430', tint: 'rgba(10,20,70,0.38)', night: true };
}

/** Sky with stars at night. @param {G} g @param {number} x @param {number} y @param {number} w @param {number} h @param {ReturnType<typeof light>} L */
export function sky(g, x, y, w, h, L) {
  const gr = g.createLinearGradient(0, y, 0, y + h);
  gr.addColorStop(0, col(L.sky2));
  gr.addColorStop(1, col(L.sky));
  g.fillStyle = gr;
  g.fillRect(x, y, w, h);
  if (L.night) for (let i = 0; i < w / 4; i++) R(g, x + Math.floor(hash(i + x) * w), y + Math.floor(hash(i * 7 + y) * h * 0.6), 1, 1, '9');
}

/** A city block skyline inside a window. @param {G} g @param {number} x @param {number} y @param {number} w @param {number} h @param {number} tall 0–1 @param {boolean} night */
export function skyline(g, x, y, w, h, tall, night) {
  let bx = x;
  let i = 0;
  while (bx < x + w) {
    const bw = 4 + Math.floor(hash(i * 3.1 + tall) * 6);
    const bh = Math.floor(h * (0.25 + hash(i * 5.7) * tall));
    R(g, bx, y + h - bh, Math.min(bw, x + w - bx), bh, night ? '5' : '6');
    for (let wy = y + h - bh + 2; wy < y + h - 1; wy += 3) for (let wx = bx + 1; wx < Math.min(bx + bw, x + w) - 1; wx += 2) {
      if (hash(wx * 13 + wy * 7) < (night ? 0.45 : 0.25)) R(g, wx, wy, 1, 1, night ? 't' : '8');
    }
    bx += bw + 1;
    i++;
  }
}

/**
 * A monitor showing a mini chart. @param {G} g @param {number} x @param {number} y @param {number} w @param {number} h
 * @param {number} up −1 red, 0 flat, +1 green @param {number} seed
 */
export function monitor(g, x, y, w, h, up, seed) {
  R(g, x, y, w, h, '5');
  R(g, x + 1, y + 1, w - 2, h - 2, '4');
  const c = up < 0 ? 'm' : 'k';
  let v = h / 2;
  for (let i = 0; i < w - 4; i++) {
    v = Math.max(2, Math.min(h - 3, v - up * 0.35 + (hash(seed + i) - 0.5) * 2.2));
    R(g, x + 2 + i, y + Math.round(v), 1, 1, c);
  }
  R(g, x + Math.floor(w / 2) - 1, y + h, 2, 2, '6');
}

/** Desk with legs. @param {G} g @param {number} x @param {number} y @param {number} w @param {string} top @param {string} leg */
export function desk(g, x, y, w, top = 'b', leg = 'a') {
  R(g, x, y, w, 2, top);
  R(g, x + 1, y + 2, 1, 10, leg);
  R(g, x + w - 2, y + 2, 1, 10, leg);
}

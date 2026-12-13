// @ts-check
/** Seeded sfc32 RNG. A state is 4 uint32 numbers, so it saves as plain JSON. */

/** @typedef {number[]} Rng */

/**
 * @param {number} seed
 * @param {number} stream
 * @returns {Rng}
 */
export function makeRng(seed, stream) {
  /** @type {Rng} */
  const s = [
    (0x9e3779b9 ^ seed) >>> 0,
    (0x243f6a88 ^ Math.imul(stream + 1, 0x85ebca6b)) >>> 0,
    (0xb7e15162 ^ Math.imul(seed, 31) ^ stream) >>> 0,
    (0xdeadbeef ^ Math.imul(stream + 7, 0x27d4eb2f)) >>> 0,
  ];
  for (let i = 0; i < 20; i++) nextU32(s);
  return s;
}

/** @param {Rng} s @returns {number} */
export function nextU32(s) {
  let a = s[0], b = s[1], c = s[2], d = s[3];
  const t = (((a + b) | 0) + d) | 0;
  d = (d + 1) | 0;
  a = b ^ (b >>> 9);
  b = (c + (c << 3)) | 0;
  c = (c << 21) | (c >>> 11);
  c = (c + t) | 0;
  s[0] = a >>> 0; s[1] = b >>> 0; s[2] = c >>> 0; s[3] = d >>> 0;
  return t >>> 0;
}

/** Uniform in [0, 1). @param {Rng} s */
export const rand = (s) => nextU32(s) / 4294967296;

/** Standard normal (Box-Muller, one value per call). @param {Rng} s */
export function normal(s) {
  const u = Math.max(rand(s), 1e-12);
  const v = rand(s);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/** @param {Rng} s @param {number} n */
export const randInt = (s, n) => Math.floor(rand(s) * n);

/** @param {Rng} s @param {number} p */
export const chance = (s, p) => rand(s) < p;

/**
 * @template T
 * @param {Rng} s
 * @param {T[]} arr
 * @returns {T}
 */
export const pick = (s, arr) => arr[randInt(s, arr.length)];

/**
 * Weighted pick. Returns -1 when every weight is 0.
 * @param {Rng} s
 * @param {number[]} weights
 */
export function pickWeighted(s, weights) {
  let total = 0;
  for (const w of weights) total += w;
  if (total <= 0) return -1;
  let r = rand(s) * total;
  for (let i = 0; i < weights.length; i++) {
    r -= weights[i];
    if (r < 0) return i;
  }
  return weights.length - 1;
}

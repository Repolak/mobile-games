// @ts-check
/** Formatting helpers. Input money is int cents. */

/** $1,234.56 @param {number} c */
export function usd(c) {
  const neg = c < 0;
  const s = (Math.abs(c) / 100).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${neg ? '−' : ''}$${s}`;
}

/** $1,235 (no cents) or $12.3k / $1.2M for big numbers. @param {number} c */
export function usdShort(c) {
  const d = Math.abs(c) / 100;
  const sign = c < 0 ? '−' : '';
  if (d >= 1e6) return `${sign}$${(d / 1e6).toFixed(2)}M`;
  if (d >= 1e5) return `${sign}$${(d / 1e3).toFixed(0)}k`;
  return `${sign}$${Math.round(d).toLocaleString('en-US')}`;
}

/** +$12.30 / −$4.00 @param {number} c */
export const signed = (c) => (c > 0 ? '+' : '') + usd(c);

/** +1.23% @param {number} f fraction */
export const pct = (f) => `${f > 0 ? '+' : f < 0 ? '−' : ''}${Math.abs(f * 100).toFixed(2)}%`;

/** CSS class for a number's direction. @param {number} v */
export const dir = (v) => (v > 0 ? 'up' : v < 0 ? 'down' : 'flat');

/** Escape text for innerHTML. @param {unknown} v */
export function esc(v) {
  return String(v).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch] || ch);
}

/** Parse "12.34" dollars into cents. Returns NaN on junk. @param {string} t */
export function parseDollars(t) {
  const v = Number(String(t).replace(/[$,\s]/g, ''));
  return Number.isFinite(v) ? Math.round(v * 100) : NaN;
}

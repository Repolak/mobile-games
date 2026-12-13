// @ts-check
/** DOM helpers. Taps are handled by position, so lists that re-render every tick still take taps. */

/**
 * Call fn(action, element) when the user taps an element with data-act inside root.
 * A drag of more than 12px (scrolling) is not a tap. A new onTap on the same root replaces
 * the old one (tabs share one screen element; stacked handlers fired every tap twice).
 * @param {HTMLElement} root
 * @param {(act: string, el: HTMLElement) => void} fn
 */
export function onTap(root, fn) {
  const r = /** @type {any} */ (root);
  if (r._tapOff) r._tapOff.abort();
  const ac = new AbortController();
  r._tapOff = ac;
  const o = { signal: ac.signal };
  let sx = 0, sy = 0, id = -1;
  root.addEventListener('pointerdown', (e) => { sx = e.clientX; sy = e.clientY; id = e.pointerId; }, o);
  root.addEventListener('pointercancel', () => { id = -1; }, o);
  root.addEventListener('pointerup', (e) => {
    if (e.pointerId !== id) return;
    id = -1;
    if (Math.hypot(e.clientX - sx, e.clientY - sy) > 12) return;
    const hit = document.elementFromPoint(e.clientX, e.clientY);
    const a = /** @type {HTMLElement|null} */ (hit && hit.closest('[data-act]'));
    if (!a || !root.contains(a) || a.hasAttribute('disabled')) return;
    fn(a.dataset.act || '', a);
  }, o);
  // Keyboard users: Enter/Space on a focused button.
  root.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const a = /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (e.target).closest('[data-act]'));
    if (!a || a.tagName === 'INPUT' || a.hasAttribute('disabled')) return;
    e.preventDefault();
    fn(a.dataset.act || '', a);
  }, o);
}

/** @param {string} id */
export const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));

/**
 * Set innerHTML only when it changed (keeps taps and scroll stable).
 * @param {HTMLElement} el @param {string} html
 */
export function setHtml(el, html) {
  if (/** @type {any} */ (el)._h === html) return;
  /** @type {any} */ (el)._h = html;
  el.innerHTML = html;
}

/** @param {HTMLElement} el @param {string} text */
export function setText(el, text) {
  if (el.textContent !== text) el.textContent = text;
}

/** Progress bar HTML. @param {number} v 0-100 @param {string} cls */
export const bar = (v, cls) => `<span class="bar ${cls}"><i style="width:${Math.max(0, Math.min(100, v))}%"></i></span>`;

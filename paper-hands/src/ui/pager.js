// @ts-check
/**
 * Swipe pages (DESIGN §15.2): a header with the page name and dots, and a horizontal
 * scroll-snap track with one full-size page per snap. Nothing inside scrolls vertically.
 */
import { setHtml, setText } from './dom.js';
import { esc } from './fmt.js';

/**
 * @typedef {Object} Pager
 * @property {HTMLElement[]} pages page bodies, in order
 * @property {(i: number, smooth?: boolean) => void} go
 * @property {() => number} index
 */

/**
 * Build a pager inside root.
 * @param {HTMLElement} root
 * @param {string[]} names page names
 * @param {number} start first page shown
 * @param {(i: number) => void} onChange called when the visible page changes
 * @returns {Pager}
 */
export function makePager(root, names, start, onChange) {
  root.classList.add('pager');
  root.innerHTML = `<div class="pg-head"><b class="pg-name"></b><span class="pg-dots"></span></div>
    <div class="pg-track">${names.map(() => '<section class="pg-page"></section>').join('')}</div>`;
  const nameEl = /** @type {HTMLElement} */ (root.querySelector('.pg-name'));
  const dotsEl = /** @type {HTMLElement} */ (root.querySelector('.pg-dots'));
  const track = /** @type {HTMLElement} */ (root.querySelector('.pg-track'));
  const pages = /** @type {HTMLElement[]} */ ([...root.querySelectorAll('.pg-page')]);
  let cur = -1;

  function show(i) {
    if (i === cur) return;
    cur = i;
    setText(nameEl, names[i]);
    setHtml(dotsEl, names.map((n, j) => `<button class="pg-dot ${j === i ? 'on' : ''}" data-pg="${j}" aria-label="${esc(n)}"></button>`).join(''));
    onChange(i);
  }
  /** @param {number} i @param {boolean} [smooth] */
  function go(i, smooth = true) {
    i = Math.max(0, Math.min(pages.length - 1, i));
    track.scrollTo({ left: i * track.clientWidth, behavior: smooth ? 'smooth' : 'auto' });
    show(i);
  }
  track.addEventListener('scroll', () => {
    const w = track.clientWidth || 1;
    show(Math.max(0, Math.min(pages.length - 1, Math.round(track.scrollLeft / w))));
  }, { passive: true });
  dotsEl.addEventListener('click', (e) => {
    const b = /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (e.target).closest('[data-pg]'));
    if (b) go(Number(b.dataset.pg));
  });
  show(start);
  requestAnimationFrame(() => go(start, false));
  return { pages, go, index: () => cur };
}

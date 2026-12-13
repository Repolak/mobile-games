// @ts-check
/** A pixel scene widget: a 128×72 canvas scaled by whole numbers, redrawn at 4 fps; tap the cat to pet it. */
import { drawHome } from './home.js';
import { drawOffice } from './office.js';
import { hearts } from './cat.js';
import { sting } from '../sound.js';

/** @typedef {import('../app.js').Ctx} Ctx */

/**
 * @param {'home'|'office'} kind
 * @returns {{el:HTMLElement, attach:(ctx:Ctx)=>void, stop:()=>void}}
 */
export function sceneView(kind) {
  const el = document.createElement('div');
  el.className = 'scene';
  const cv = document.createElement('canvas');
  cv.width = 128;
  cv.height = 72;
  cv.setAttribute('aria-label', kind === 'home' ? 'Your home' : 'Your office');
  cv.setAttribute('role', 'img');
  el.appendChild(cv);
  const g = /** @type {CanvasRenderingContext2D} */ (cv.getContext('2d'));
  g.imageSmoothingEnabled = false;
  /** @type {Ctx|null} */ let ctx = null;
  /** @type {{x:number, y:number, w:number, h:number}|null} */ let box = null;
  let frame = 0;
  /** @type {any} */ let timer = 0;
  let lastScale = 0;

  function size() {
    const w = el.clientWidth || 360;
    const s = Math.max(2, Math.floor(w / 128));
    if (s === lastScale) return;
    lastScale = s;
    cv.style.width = `${128 * s}px`;
    cv.style.height = `${72 * s}px`;
  }
  function draw() {
    if (!ctx || !el.isConnected) return;
    size();
    const sym = ctx.ui.sym || 'MKT';
    box = kind === 'home' ? drawHome(g, ctx.S, frame, sym) : drawOffice(g, ctx.S, frame, sym);
  }
  cv.addEventListener('pointerup', (e) => {
    if (!ctx || !box) return;
    const r = cv.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * 128;
    const y = ((e.clientY - r.top) / r.height) * 72;
    if (x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h) {
      if (ctx.dispatch({ type: 'cat', act: 'pet' }).ok) sting('purr');
      hearts(frame);
      draw();
    }
  });
  return {
    el,
    attach(c) {
      ctx = c;
      if (!timer) timer = setInterval(() => { frame++; draw(); }, 250);
      draw();
    },
    stop() { clearInterval(timer); timer = 0; },
  };
}

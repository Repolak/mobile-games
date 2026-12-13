// @ts-check
/** Full-screen cards for big moments: crisis crash, flash crash, new era, level up, dream done. */
import { THEMES } from '../content/world.js';
import { DREAMS } from '../content/dreams.js';
import { UNLOCKS } from '../sim/progression.js';
import { eraOf } from '../sim/world.js';
import { esc } from './fmt.js';

/** @typedef {import('../sim/state.js').State} State */

/** @param {State} S */
export function momentHtml(S) {
  const m = S.moments[0];
  if (!m) return '';
  const ok = (/** @type {string} */ label) => `<button class="wide big btn-amber" data-act="seen">${label}</button>`;
  if (m.kind === 'crash') {
    const th = THEMES.find((t) => t.id === m.id);
    return `<div class="moment crash"><p class="kicker">Breaking</p><h2>${esc(th ? th.head.crash.split(':')[0] : 'CRASH')}</h2>
      <p class="lead">${esc(th ? th.head.crash.split(':').slice(1).join(':').trim() : '')}</p>
      <p class="small muted">Prices fall for 1–3 weeks. Spreads widen. Stops and margin calls fire. Shorts and puts pay. A green crash earns big XP.</p>
      ${ok('Brace')}</div>`;
  }
  if (m.kind === 'flash') {
    return `<div class="moment crash"><p class="kicker">Flash crash</p><h2>THE MARKET IS FALLING</h2>
      <p class="lead">Sell orders flood in. Everything drops for about two hours, then most of it usually comes back over a few days.</p>
      ${ok('Hold on')}</div>`;
  }
  if (m.kind === 'era') {
    const e = eraOf(Number(m.id));
    return `<div class="moment era"><p class="kicker">A new era</p><h2>${esc(e.name)}</h2>
      <p class="lead">Hot: <b class="up">${e.hot.join(', ')}</b>. Fading: <b class="down">${e.fade.join(', ')}</b>.${e.fut ? ` New future: <b>${esc(e.fut.name)}</b>.` : ''}</p>
      ${ok('Onward')}</div>`;
  }
  if (m.kind === 'level') {
    const lv = Number(m.id);
    const u = UNLOCKS.find((x) => x.lv === lv);
    return `<div class="moment level"><p class="kicker">Level up</p><h2>Level ${lv}</h2>
      <p class="lead">+1 skill point. Spend it on the Me tab.${u ? ` Unlocked: <b>${esc(u.text)}</b>.` : ''}</p>
      ${ok('Nice')}</div>`;
  }
  if (m.kind === 'dream') {
    const d = DREAMS.find((x) => x.id === m.id);
    return `<div class="moment dream"><p class="kicker">Dream come true</p><h2>${esc(d ? d.name : 'Dream')}</h2>
      <p class="lead">${esc(d ? d.text : '')}</p>
      <p class="small">+${d ? d.xp.toLocaleString() : 0} XP${d && d.pts ? ` · +${d.pts} point${d.pts > 1 ? 's' : ''}` : ''}${d && d.rep ? ` · +${d.rep} reputation` : ''}</p>
      ${ok('Keep climbing')}</div>`;
  }
  if (m.kind === 'torch') {
    return `<div class="moment dream"><p class="kicker">Passing the torch</p><h2>Generation ${S.dynasty.gen}</h2>
      <p class="lead">You retire. Your heir takes the desk, the money and the family name.</p>
      ${ok('Begin')}</div>`;
  }
  return ok('OK');
}

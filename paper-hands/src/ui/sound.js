// @ts-check
/** Tiny WebAudio blips. Audio starts only after the first tap (iOS rule). */

/** @type {AudioContext|null} */
let ac = null;
let muted = false;
try { muted = localStorage.getItem('ph.mute') === '1'; } catch { /* storage may be blocked */ }

export function unlockAudio() {
  if (ac) return;
  try {
    const AC = window.AudioContext || /** @type {any} */ (window).webkitAudioContext;
    ac = new AC();
  } catch { ac = null; }
}

/** @param {boolean} m */
export function setMuted(m) {
  muted = m;
  try { localStorage.setItem('ph.mute', m ? '1' : '0'); } catch { /* ignore */ }
}
export const isMuted = () => muted;

/** @type {HTMLLabelElement|null} */
let hapLabel = null;
/**
 * A light tap of the iPhone's haptic engine. Safari has no vibrate API, but toggling a
 * hidden iOS switch control gives a haptic tick (iOS 18+). Elsewhere it does nothing.
 */
export function haptic() {
  try {
    if (!hapLabel) {
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.setAttribute('switch', '');
      box.id = 'hap-switch';
      hapLabel = document.createElement('label');
      hapLabel.htmlFor = 'hap-switch';
      const wrap = document.createElement('div');
      wrap.setAttribute('aria-hidden', 'true');
      box.tabIndex = -1;
      wrap.style.cssText = 'position:fixed;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none;left:-10px;top:0';
      wrap.append(box, hapLabel);
      document.body.appendChild(wrap);
    }
    hapLabel.click();
  } catch { /* no haptics here */ }
}

/** @param {'buy'|'sell'|'good'|'bad'|'tap'|'bell'} kind */
export function blip(kind) {
  if (kind !== 'tap') haptic();
  if (kind === 'bad') setTimeout(haptic, 120);
  if (muted || !ac) return;
  const notes = { buy: [660, 880], sell: [520, 390], good: [700, 1050], bad: [300, 200], tap: [500], bell: [880, 1320, 880] }[kind];
  const t0 = ac.currentTime;
  notes.forEach((f, i) => {
    if (!ac) return;
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = kind === 'bad' ? 'sawtooth' : 'triangle';
    o.frequency.value = f;
    const t = t0 + i * 0.07;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.12, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    o.connect(g).connect(ac.destination);
    o.start(t);
    o.stop(t + 0.14);
  });
}

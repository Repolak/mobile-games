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

/**
 * @param {OscillatorType} type @param {number} f0 @param {number} f1 glide target
 * @param {number} t start (s from now) @param {number} dur @param {number} vol
 */
function tone(type, f0, f1, t, dur, vol) {
  if (!ac) return;
  const o = ac.createOscillator();
  const g = ac.createGain();
  const t0 = ac.currentTime + t;
  o.type = type;
  o.frequency.setValueAtTime(f0, t0);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + Math.min(0.08, dur / 4));
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(ac.destination);
  o.start(t0);
  o.stop(t0 + dur + 0.02);
}

/** Filtered noise; wobble (Hz) adds an amplitude flutter (the purr). @param {number} t @param {number} dur @param {number} vol @param {number} lp @param {number} wobble */
function noise(t, dur, vol, lp, wobble = 0) {
  if (!ac) return;
  const n = Math.ceil(ac.sampleRate * dur);
  const buf = ac.createBuffer(1, n, ac.sampleRate);
  const d = buf.getChannelData(0);
  let seed = 12345;
  for (let i = 0; i < n; i++) { seed = (seed * 1103515245 + 12345) & 0x7fffffff; d[i] = seed / 0x3fffffff - 1; }
  const src = ac.createBufferSource();
  src.buffer = buf;
  const f = ac.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = lp;
  const g = ac.createGain();
  const t0 = ac.currentTime + t;
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.05);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  let out = /** @type {AudioNode} */ (g);
  if (wobble) {
    const am = ac.createGain();
    am.gain.value = 0.5;
    const lfo = ac.createOscillator();
    const depth = ac.createGain();
    lfo.frequency.value = wobble;
    depth.gain.value = 0.5;
    lfo.connect(depth).connect(am.gain);
    lfo.start(t0);
    lfo.stop(t0 + dur);
    g.connect(am);
    out = am;
  }
  src.connect(f).connect(g);
  out.connect(ac.destination);
  src.start(t0);
  src.stop(t0 + dur);
}

/** @typedef {'win'|'loss'|'crash'|'dream'|'life'|'bankrupt'|'level'|'alert'|'purr'|'meow'} Sting */

/** Dramatic stings (DESIGN §17) and the cat's purr and meow (§16.4). @param {Sting} kind */
export function sting(kind) {
  if (kind === 'purr' || kind === 'loss' || kind === 'crash' || kind === 'bankrupt') haptic();
  if (muted || !ac) return;
  const S = (/** @type {number[]} */ fs, /** @type {OscillatorType} */ type, /** @type {number} */ step, /** @type {number} */ dur, /** @type {number} */ vol) =>
    fs.forEach((f, i) => tone(type, f, f, i * step, dur, vol));
  switch (kind) {
    case 'win': [262, 330, 392, 523].forEach((f) => { tone('sawtooth', f, f, 0, 1.2, 0.035); tone('sawtooth', f * 1.004, f * 1.004, 0, 1.2, 0.03); }); break;
    case 'loss': tone('sawtooth', 220, 70, 0, 0.9, 0.06); tone('sawtooth', 226, 72, 0, 0.9, 0.05); noise(0, 0.35, 0.25, 300); break;
    case 'crash': tone('sine', 500, 1100, 0, 0.5, 0.06); tone('sine', 1100, 500, 0.5, 0.5, 0.06); tone('sine', 90, 40, 0.9, 1.0, 0.2); noise(0.9, 0.5, 0.3, 200); break;
    case 'dream': S([523, 659, 784, 1047, 1319], 'triangle', 0.09, 0.35, 0.09); break;
    case 'life': [[262, 330, 392], [349, 440, 523], [392, 494, 587]].forEach((ch, i) => ch.forEach((f) => tone('triangle', f, f, i * 0.4, 0.6, 0.05))); break;
    case 'bankrupt': S([440, 349, 294, 220], 'triangle', 0.35, 0.6, 0.08); break;
    case 'level': S([523, 659, 784], 'triangle', 0.08, 0.25, 0.09); break;
    case 'alert': S([988, 1319], 'sine', 0.12, 0.18, 0.07); break;
    case 'purr': noise(0, 1.1, 0.18, 180, 25); break;
    case 'meow': tone('sine', 700, 950, 0, 0.18, 0.08); tone('sine', 950, 560, 0.18, 0.32, 0.08); break;
  }
}

// @ts-check
/** App shell: HUD, phase bar, tabs, modals, toasts, and the real-time loop. */
import { T } from '../sim/tuning.js';
import { newGame, serialize, deserialize } from '../sim/state.js';
import { applyCommand } from '../sim/commands.js';
import { advanceTick } from '../sim/day.js';
import { access, sickDays } from '../sim/life.js';
import { careerOf, dayPay, jobTitle } from '../sim/career.js';
import { upcomingHtml } from './upcoming.js';
import { netWorth, equity } from '../sim/portfolio.js';
import { skillLevel, lifeRating, ENDINGS } from '../sim/progression.js';
import { eventDef, eventText, eventChoices } from '../sim/events.js';
import { ageOf } from '../sim/family.js';
import { bankRun, readLegacy, takePerks } from './legacy.js';
import { fmtDate, tickTime, dateOf } from '../sim/clock.js';
import { usd, usdShort, signed, dir, esc } from './fmt.js';
import { $, onTap, setHtml, setText, bar } from './dom.js';
import { blip, sting, unlockAudio, isMuted, setMuted } from './sound.js';
import { updateTrade, closeTrade } from './tradeSheet.js';
import { momentHtml } from './moments.js';
import { updateOptions, closeOptions, optionsOpen } from './optSheet.js';
import { meScreen } from './screens/me.js';
import { tabScreen } from './shell.js';
import { MARKET_PAGES } from './pages/market.js';
import { MONEY_PAGES } from './pages/money.js';
import { EMPIRE_PAGES } from './pages/empire.js';
import { LIFE_PAGES } from './pages/life.js';

/** @typedef {import('../sim/state.js').State} State */
/** @typedef {import('../sim/commands.js').Command} Command */
/**
 * @typedef {Object} UiState
 * @property {'market'|'money'|'empire'|'life'|'me'} tab
 * @property {number} mePage last page on the Me tab
 * @property {Record<string, string>} pages last page id per tab
 * @property {number} bet casino/sports bet in cents
 * @property {string} sym
 * @property {'1H'|'1D'|'1W'} tf
 * @property {Record<string, boolean>} ov chart overlays switched on
 * @property {number} speed index into TPS
 * @property {number} qty shares for one-tap Buy/Sell
 * @property {boolean} paused
 * @property {number} morningSeen day whose morning card was closed
 * @property {boolean} tutDone
 * @property {{sym:string, side:'buy'|'sell', kind:string, qty:string, price:string, stop?:string, target?:string}|null} sheet
 * @property {{text:string, yes:()=>void}|null} confirm
 * @property {string} [pendView] page (or "page/view") to show when the next tab mounts; a bare page closes its view
 * @property {boolean} [settings] the settings card is open
 */
/**
 * @typedef {Object} Ctx
 * @property {State} S
 * @property {UiState} ui
 * @property {number} rev bumps on every state change, so screens know to redraw
 * @property {(c: Command) => {ok:boolean, error?:string}} dispatch
 * @property {(text: string, kind?: string) => void} toast
 * @property {(tab: UiState['tab']) => void} setTab
 * @property {(tab: string, page?: string) => void} goPage open a tab at a page id
 * @property {(text: string, yes: () => void) => void} confirm
 * @property {() => void} newGame
 * @property {() => void} saveUi
 */

const SAVE_KEY = 'ph.save.v2';
const OLD_SAVE_KEY = 'ph.save.v1';
const UI_KEY = 'ph.ui.v2';
const BEST_KEY = 'ph.best.v1';
/** Market ticks (5 game minutes) per real second: 1× = 10 s per game hour, 2× = 5 s, 4× = 2.5 s. */
const TPS = [1.2, 2.4, 4.8];

/** @param {string} k */
function readJson(k) { try { const t = localStorage.getItem(k); return t ? JSON.parse(t) : null; } catch { return null; } }
/** @param {string} k @param {string} v */
function write(k, v) { try { localStorage.setItem(k, v); } catch { /* storage blocked or full */ } }

function loadGame() {
  try {
    // A v1 save is kept under its own key, untouched; v2 starts a fresh run (DESIGN §18.1).
    const old = localStorage.getItem(OLD_SAVE_KEY);
    if (old && !localStorage.getItem(OLD_SAVE_KEY + '.old')) localStorage.setItem(OLD_SAVE_KEY + '.old', old);
    const t = localStorage.getItem(SAVE_KEY);
    if (t) return deserialize(t);
  } catch { /* bad, old or missing save */ }
  return null;
}

/** UI layer may use the clock to pick a seed; the sim never does. */
const freshSeed = () => (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0;

export function start() {
  /** @type {UiState} */
  const ui = {
    tab: 'market', pages: {}, bet: 2000, sym: 'MKT', tf: '1H', ov: { vol: true, value: true, cone: true, alerts: true, hype: true, ma: false }, speed: 0, qty: 10, paused: false, morningSeen: -1, tutDone: false, mePage: 0,
    ...(readJson(UI_KEY) || {}), sheet: null, confirm: null,
  };
  ui.paused = false;
  if (/** @type {any} */ (ui).v !== 3) { ui.tf = '1H'; ui.speed = 0; ui.ov = { vol: true, value: true, cone: true, alerts: true, hype: true, ma: false }; }
  if (!(ui.speed >= 0 && ui.speed < TPS.length)) ui.speed = 0;
  if (!(ui.qty >= 1)) ui.qty = 10;
  // Old six-tab layout (M9b): Stocks → Money, City → Life.
  const oldTab = /** @type {string} */ (ui.tab);
  if (oldTab === 'news' || oldTab === 'portfolio') ui.tab = 'money';
  if (oldTab === 'city') ui.tab = 'life';
  if (!['market', 'money', 'empire', 'life', 'me'].includes(ui.tab)) ui.tab = 'market';
  if (!ui.pages || typeof ui.pages !== 'object') ui.pages = {};
  if (!(ui.bet >= 100)) ui.bet = 2000;

  /** @type {Ctx} */
  const ctx = {
    S: loadGame() || newGame(freshSeed()),
    ui,
    rev: 0,
    dispatch(c) {
      const before = ctx.S.phase;
      const r = applyCommand(ctx.S, c);
      if (!r.ok && r.error) ctx.toast(r.error, 'bad');
      ctx.rev++;
      drainMsgs();
      if (ctx.S.phase !== before) onPhase(before);
      return r;
    },
    toast,
    setTab(tab) { ui.tab = tab; ctx.saveUi(); mountTab(); },
    goPage(tab, page) {
      const base = page ? page.split('/')[0] : '';
      if (base) ui.pages[tab] = base;
      if (ui.tab !== tab) { ui.pendView = page || ''; ctx.setTab(/** @type {any} */ (tab)); }
      else if (cur && cur.goto) cur.goto(page);
      ctx.saveUi();
    },
    confirm(text, yes) { ui.confirm = { text, yes }; },
    newGame() {
      saveBest();
      ctx.S = newGame(freshSeed(), takePerks());
      ui.morningSeen = -1; ui.tab = 'market'; ui.pages = {}; ui.sym = 'MKT';
      closeTrade(ctx);
      ctx.rev++;
      saveGame(); ctx.saveUi(); mountTab();
    },
    saveUi() {
      write(UI_KEY, JSON.stringify({ v: 3, ov: ui.ov, tab: ui.tab, pages: ui.pages, bet: ui.bet, sym: ui.sym, tf: ui.tf, speed: ui.speed, qty: ui.qty, morningSeen: ui.morningSeen, tutDone: ui.tutDone, mePage: ui.mePage }));
    },
  };
  // Local testing only: ?dev exposes the game to the console.
  if (/[?&]dev\b/.test(location.search) && /^(localhost|127\.0\.0\.1)$/.test(location.hostname)) /** @type {any} */ (window).__ph = ctx;

  const saveGame = () => write(SAVE_KEY, serialize(ctx.S));
  function saveBest() {
    const o = ctx.S.over;
    if (!o) return;
    bankRun(ctx.S);
    const best = readJson(BEST_KEY) || [];
    best.push({ net: o.net, reason: o.reason, day: o.day, seed: ctx.S.seed });
    best.sort((/** @type {any} */ a, /** @type {any} */ b) => b.net - a.net);
    write(BEST_KEY, JSON.stringify(best.slice(0, 5)));
  }

  // ---------- cat on the keyboard ----------
  const shooEl = document.createElement('button');
  shooEl.className = 'shoo';
  shooEl.hidden = true;
  document.body.appendChild(shooEl);
  shooEl.addEventListener('pointerup', () => { ctx.dispatch({ type: 'cat', act: 'shoo' }); blip('good'); });
  function renderShoo() {
    const c = ctx.S.cat;
    const on = !!c && c.keys >= 0 && ctx.S.phase === 'market';
    if (shooEl.hidden === !on) return;
    shooEl.hidden = !on;
    if (on) sting('meow');
    if (on && c) shooEl.textContent = `🐈 Lift ${c.name} off the keyboard!`;
  }

  // ---------- toasts ----------
  const toastsEl = $('toasts');
  /** @param {string} text @param {string} [kind] */
  function toast(text, kind = 'info') {
    const d = document.createElement('div');
    d.className = `toast ${kind}`;
    d.textContent = text;
    toastsEl.appendChild(d);
    while (toastsEl.children.length > 3) toastsEl.removeChild(/** @type {Node} */ (toastsEl.firstChild));
    setTimeout(() => d.classList.add('out'), 2600);
    setTimeout(() => d.remove(), 3000);
  }
  function drainMsgs() {
    const m = ctx.S.msgs.splice(0);
    let sound = '';
    for (const x of m.slice(-3)) { toast(x.text, x.t); sound = x.t; }
    if (sound === 'good') blip('good');
    else if (sound === 'bad') blip('bad');
  }

  // ---------- tabs ----------
  const screens = {
    market: tabScreen('market', MARKET_PAGES), money: tabScreen('money', MONEY_PAGES), empire: tabScreen('empire', EMPIRE_PAGES),
    life: tabScreen('life', LIFE_PAGES), me: meScreen(),
  };
  /** @type {any} */
  let cur = null;
  const screenEl = $('screen');
  function mountTab() {
    if (cur) cur.unmount();
    cur = screens[ui.tab] || screens.market;
    screenEl.innerHTML = '';
    /** @type {any} */ (screenEl)._h = undefined;
    /** @type {any} */ (screenEl)._tapOff?.abort();
    screenEl.scrollTop = 0;
    screenEl.classList.add('paged');
    cur.mount(screenEl, ctx);
    cur.update(ctx);
    renderTabs();
  }
  const tabsEl = $('tabs');
  const ICON = {
    market: '<path d="M3 17l5-6 4 4 7-9"/><path d="M3 21h18"/>',
    life: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>',
    money: '<circle cx="12" cy="12" r="9"/><path d="M15 9.5c-.5-1-1.6-1.5-3-1.5-1.7 0-3 .9-3 2s1 1.7 3 2 3 .9 3 2-1.3 2-3 2c-1.4 0-2.6-.6-3-1.6M12 6v2M12 16v2"/>',
    empire: '<path d="M3 21V9l6-4v16M9 21V3l12 5v13M3 21h18M13 10h4M13 14h4M13 18h4"/>',
    me: '<path d="M12 3l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.4 6.8 19.1l1-5.8L3.5 9.2l5.9-.9z"/>',
  };
  const TAB_NAME = { market: 'Market', money: 'Money', empire: 'Empire', life: 'Life', me: 'Me' };
  function renderTabs() {
    setHtml(tabsEl, /** @type {const} */ (['market', 'money', 'empire', 'life', 'me']).map((t) => `
      <button class="tab ${ui.tab === t ? 'on' : ''} ${t === 'me' && ctx.S.prog.points ? 'dot' : ''}" data-act="tab:${t}" aria-label="${t}">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICON[t]}</svg>
        <span>${TAB_NAME[t]}</span></button>`).join(''));
  }
  onTap(tabsEl, (act) => ctx.setTab(/** @type {any} */ (act.split(':')[1])));

  // ---------- HUD ----------
  $('hud').innerHTML = `
    <div class="hud-row"><span id="h-date"></span><span class="hud-right"><span id="h-time" class="num"></span><button id="h-gear" class="gear" aria-label="Settings">⚙</button></span></div>
    <div class="hud-row">
      <div class="hud-net"><span class="muted small">Net worth</span> <b id="h-net" class="num"></b> <span id="h-chg" class="num small"></span></div>
      <div id="h-bars" class="hud-bars"></div>
    </div>
    <div class="hud-row hud-split num"><span id="h-split"></span></div>`;
  $('h-gear').addEventListener('click', () => { ui.settings = true; });
  function renderHud() {
    const S = ctx.S;
    const d = dateOf(S.day);
    setText($('h-date'), `${fmtDate(S.day)} · Age ${ageOf(S)} · Lv ${S.prog.level}`);
    const a = access(S);
    const time = S.phase === 'market' ? tickTime(S.tick) : S.phase === 'morning' ? '7:00' : S.phase === 'evening' ? 'Evening' : S.phase === 'summary' ? 'Night' : 'Over';
    setHtml($('h-time'), `${time} <span class="badge ${a.mode}">${esc(S.phase === 'market' ? a.why : S.phase === 'morning' ? 'Pre-market' : 'Closed')}</span>`);
    const net = netWorth(S);
    setText($('h-net'), usd(net));
    const ch = net - S.today.startNet;
    const chEl = $('h-chg');
    setText(chEl, ch ? signed(ch) : '');
    chEl.className = `num small ${dir(ch)}`;
    // Bank pays the bills; the broker account trades. Money on its way shows as arriving.
    const dollars = (/** @type {number} */ c) => `${c < 0 ? '−' : ''}$${Math.round(Math.abs(c) / 100).toLocaleString('en-US')}`;
    const pend = S.transfers.reduce((a, t) => a + t.amt, 0);
    setHtml($('h-split'), `Bank <b>${dollars(S.bank)}</b> · Broker <b>${dollars(S.cash)}</b>${pend ? ` · Arriving <b>${dollars(pend)}</b>` : ''}`);
    setHtml($('h-bars'), `<span class="small">Energy</span>${bar(S.life.energy, 'en')}<span class="small">Stress</span>${bar(S.life.stress, 'st')}`);
  }

  // ---------- phase bar ----------
  const pbEl = $('phasebar');
  function renderPhaseBar() {
    const S = ctx.S;
    const sched = { work: 'At work today', sick: 'Called in sick', part: 'Part-time today', trader: 'Trading all day', hospital: 'In hospital' }[S.schedule];
    let html = '';
    if (S.phase === 'morning') {
      html = `<span class="pb-txt">${sched}</span><button class="btn-buy" data-act="open">Open market ▶</button>`;
    } else if (S.phase === 'market') {
      const a = access(S);
      const skipTxt = a.why === 'Lunch break' ? 'To 1:00' : a.mode !== 'yes' && S.schedule === 'work' && S.tick < T.LUNCH_START ? 'To lunch' : 'To close';
      html = `<button data-act="pause" aria-label="${ui.paused ? 'Play' : 'Pause'}" class="${ui.paused ? 'on' : ''}">${ui.paused ? '▶' : '❚❚'}</button>
        ${['1×', '2×', '4×'].map((n, i) => `<button data-act="speed:${i}" class="${ui.speed === i ? 'on' : ''}">${n}</button>`).join('')}
        <button data-act="skip" class="grow">${skipTxt} ⏭</button>`;
    } else if (S.phase === 'evening') {
      html = `<span class="pb-txt">${S.pendingEvent ? 'Something happened…' : `Evening · ${S.slots} left`}</span><button class="btn-amber" data-act="sleep">Sleep</button>`;
    } else if (S.phase === 'summary') {
      html = `<span class="pb-txt">Good night</span><button class="btn-amber" data-act="next">Next day</button>`;
    } else {
      html = `<span class="pb-txt">Run over</span><button class="btn-buy" data-act="new">New game</button>`;
    }
    setHtml(pbEl, html);
  }
  onTap(pbEl, (act) => {
    const [a, v] = act.split(':');
    if (a === 'open') { ui.morningSeen = ctx.S.day; ctx.dispatch({ type: 'openMarket' }); }
    else if (a === 'pause') ui.paused = !ui.paused;
    else if (a === 'speed') { ui.speed = Number(v); ui.paused = false; ctx.saveUi(); }
    else if (a === 'skip') skip();
    else if (a === 'sleep') { ctx.goPage('life', 'home'); ctx.dispatch({ type: 'sleep' }); }
    else if (a === 'next') ctx.dispatch({ type: 'nextDay' });
    else if (a === 'new') ctx.newGame();
  });

  /** Run ticks until access changes or the market closes. */
  function skip() {
    const S = ctx.S;
    const mode = access(S).mode;
    let guard = 0;
    while (S.phase === 'market' && access(S).mode === mode && guard++ < T.MARKET_TICKS) advanceTick(S);
    afterTicks('market');
    if (S.phase === 'market') ui.paused = true;
  }

  /** @param {string} before */
  let alertAt = -1;
  function afterTicks(before) {
    ctx.rev++;
    // Two soft pings when a strong new setup shows up (once per batch).
    const top = ctx.S.alerts.filter((x) => x.at > alertAt && x.p >= 0.6);
    if (top.length && alertAt >= 0) sting('alert');
    if (ctx.S.alerts.length) alertAt = Math.max(alertAt, ...ctx.S.alerts.map((x) => x.at));
    drainMsgs();
    if (ctx.S.phase !== before) onPhase(before);
  }

  /** @param {string} before */
  function onPhase(before) {
    const S = ctx.S;
    saveGame();
    if (S.phase === 'evening' && before === 'market') { closeTrade(ctx); closeOptions(); ctx.goPage('life', 'home'); blip('bell'); }
    if (S.phase === 'market') { ui.paused = false; ctx.goPage('market', 'trade'); }
    if (S.phase === 'morning') { ctx.goPage('market', 'trade'); }
    if (S.phase === 'over') saveBest();
  }

  // ---------- stings (DESIGN §17) ----------
  /** One sting per modal: moments, the day summary and the end of a run. @param {string} key */
  function playSting(key) {
    const S = ctx.S;
    const [kind, , mk] = key.split(':');
    if (kind === 'moment') {
      const m = { crash: 'crash', flash: 'crash', level: 'level', dream: 'dream', torch: 'life' }[S.moments[0]?.kind || mk];
      if (m) sting(/** @type {any} */ (m));
    } else if (kind === 'over') sting(S.over && S.over.reason !== 'retired' && S.over.reason !== 'done' ? 'bankrupt' : 'life');
    else if (kind === 'summary') {
      const eq0 = S.today.eq0;
      const pnl = equity(S) - eq0 + S.today.xferOut;
      if (eq0 > 50000 && pnl >= eq0 * 0.2) sting('win');
      else if (eq0 > 50000 && pnl <= -eq0 * 0.2) sting('loss');
    }
  }
  // Life stings: a wedding or a new baby.
  /** @type {[number, number, number]|null} */ let lifeWas = null;
  function lifeSting() {
    const S = ctx.S;
    /** @type {[number, number, number]} */
    const now = [S.dynasty.gen, S.social.partner?.stage === 'married' ? 1 : 0, S.family.kids.length];
    if (lifeWas && now[0] === lifeWas[0] && (now[1] > lifeWas[1] || now[2] > lifeWas[2])) sting('life');
    lifeWas = now;
  }

  // ---------- modals ----------
  const modalEl = $('modal');
  let modalKey = '';
  let tutStep = 0;
  function wantedModal() {
    const S = ctx.S;
    if (ui.confirm) return 'confirm';
    if (ui.settings) return 'settings';
    if (S.phase === 'over') return `over:${S.day}`;
    if (!ui.tutDone) return 'tut';
    if (S.moments.length) return `moment:${S.moments.length}:${S.moments[0].kind}:${S.moments[0].id}`;
    if (S.pendingEvent) return `event:${S.day}:${S.pendingEvent.id}`;
    if (S.phase === 'summary') return `summary:${S.day}`;
    if (S.phase === 'morning' && ui.morningSeen !== S.day) return `morning:${S.day}:${S.schedule}`;
    return '';
  }
  function renderModal() {
    const key = wantedModal();
    if (key === modalKey) return;
    modalKey = key;
    if (!key) { modalEl.hidden = true; modalEl.innerHTML = ''; return; }
    const kind = key.split(':')[0];
    playSting(key);
    modalEl.innerHTML = `<div class="modal-card ${kind}" role="dialog"><div class="grabber"></div>${modalHtml(kind)}</div>`;
    modalEl.hidden = false;
    const card = /** @type {HTMLElement} */ (modalEl.firstElementChild);
    card.scrollTop = 0;
  }
  onTap(modalEl, (act) => {
    const [a, v] = act.split(':');
    const S = ctx.S;
    if (a === 'tut') {
      if (v === 'next') { tutStep++; modalKey = ''; }
      else { ui.tutDone = true; tutStep = 0; ctx.saveUi(); }
    }
    else if (a === 'choice') ctx.dispatch({ type: 'event', choice: Number(v) });
    else if (a === 'next') ctx.dispatch({ type: 'nextDay' });
    else if (a === 'sched') { ctx.dispatch({ type: 'schedule', value: v }); }
    else if (a === 'open') { ui.morningSeen = S.day; ctx.dispatch({ type: 'openMarket' }); }
    else if (a === 'later') { ui.morningSeen = S.day; ctx.saveUi(); }
    else if (a === 'yes') { const c = ui.confirm; ui.confirm = null; if (c) c.yes(); }
    else if (a === 'no') ui.confirm = null;
    else if (a === 'new') ctx.newGame();
    else if (a === 'sound') setMuted(!isMuted());
    else if (a === 'tutorial') { ui.settings = false; ui.tutDone = false; tutStep = 0; ctx.saveUi(); }
    else if (a === 'newgame') { ui.settings = false; ctx.confirm('Start a new run? This one is lost.', () => ctx.newGame()); }
    else if (a === 'close') ui.settings = false;
    else if (a === 'seen') ctx.dispatch({ type: 'seen' });
    modalKey = '#redraw';
  });

  /** @param {string} kind */
  function modalHtml(kind) {
    const S = ctx.S;
    const d = dateOf(S.day);
    if (kind === 'confirm' && ui.confirm) {
      return `<p>${esc(ui.confirm.text)}</p><div class="seg two"><button data-act="no">Cancel</button><button data-act="yes" class="btn-amber">Yes</button></div>`;
    }
    if (kind === 'settings') {
      return `<h2>Settings</h2>
        <div class="panel row"><span><b>Sound</b><br><span class="small muted">Blips and stings</span></span><button data-act="sound">${isMuted() ? 'Off' : 'On'}</button></div>
        <div class="panel row"><span><b>Tutorial</b><br><span class="small muted">The welcome cards</span></span><button data-act="tutorial">Show</button></div>
        <div class="panel row"><span><b>New game</b><br><span class="small muted">Ends this run (seed ${S.seed}).</span></span><button data-act="newgame">Start over</button></div>
        <p class="small muted">Saves itself after every change. Add to Home Screen from Safari's Share menu to play full screen.</p>
        <button class="wide big" data-act="close">Done</button>`;
    }
    if (kind === 'tut') {
      const steps = [
        ['Paper Hands', `You're 22 with ${usdShort(T.START_BANK + T.START_BROKER)}, a day job and rent to pay. Get rich, raise a family, pass it on. Going broke ends the run.`,
          ['<b>Swipe sideways</b> on any tab for more pages. The dots show where you are.', '<b>Five tabs:</b> Market, Money, Empire, Life, Me.']],
        ['Your day', 'Each day has a morning, the market, and an evening.',
          ['<b>Your job runs during market hours.</b> Trade freely at lunch. Trading at your desk risks a warning; three and you are fired.',
            '<b>Limit and stop orders</b> fill on their own, even while you work. Set them in the morning.',
            '<b>Evenings</b> (Life → Home): study, gym, dates, side gigs, the casino. One thing on weeknights, more on weekends.']],
        ['Stay alive', 'Money and health both matter.',
          ['<b>Rent comes out of your bank,</b> not your broker. Transfers (Money → Bank) take a day.',
            '<b>Watch your stress.</b> Losses stress you out. Hit 100 and you burn out.',
            '<b>Trading is one way up.</b> Better jobs (Life → Job), homes and businesses (Empire) work too.']],
      ];
      const i = Math.min(tutStep, steps.length - 1);
      const [h, p, li] = steps[i];
      const last = i === steps.length - 1;
      return `<h2>${h}</h2><p>${p}</p><ul class="tut">${li.map((x) => `<li>${x}</li>`).join('')}</ul>
        <div class="row small muted"><span>${i + 1} of ${steps.length}</span>${last ? '' : '<button class="link" data-act="tut:skip">Skip</button>'}</div>
        <button class="wide big btn-buy" data-act="tut:${last ? 'skip' : 'next'}">${last ? "Let's go" : 'Next'}</button>`;
    }
    if (kind === 'event') {
      const e = S.pendingEvent && eventDef(S.pendingEvent.id);
      if (!e) return '';
      return `<h2>Tonight</h2><p class="lead">${esc(eventText(S))}</p>
        <div class="choices">${eventChoices(S).map((c, i) => `<button class="wide" data-act="choice:${i}">${esc(c)}</button>`).join('')}</div>`;
    }
    if (kind === 'moment') return momentHtml(S);
    if (kind === 'summary') {
      const m = /** @type {any} */ (S.summary);
      if (!m) return '';
      const lines = (/** @type {{label:string, amt:number}[]} */ arr, sign) => arr.map((x) => `<div class="row small"><span>${esc(x.label)}</span><span class="num ${sign > 0 ? 'up' : 'down'}">${sign > 0 ? '+' : '−'}${usd(x.amt)}</span></div>`).join('');
      const delta = (/** @type {string} */ n, /** @type {string} */ k) => {
        const a = Math.round(m.stats0[k]), b = Math.round(m.stats1[k]);
        return `<span class="delta">${n} ${a}→<b>${b}</b></span>`;
      };
      return `<h2>${fmtDate(m.day)}</h2>
        <div class="big-row"><span>Trading</span><b class="num ${dir(m.pnl)}">${signed(m.pnl)}</b></div>
        <div class="row small muted"><span>${m.trades} trade${m.trades === 1 ? '' : 's'}</span><span>Realized ${signed(m.realized)}</span></div>
        <div class="big-row"><span>Net worth</span><b class="num">${usd(m.net)}</b></div>
        <div class="row small"><span>Change today</span><span class="num ${dir(m.change)}">${signed(m.change)}</span></div>
        ${m.income.length || m.bills.length ? `<div class="sum-money">${lines(m.income, 1)}${lines(m.bills, -1)}</div>` : ''}
        <div class="deltas">${delta('Energy', 'energy')}${delta('Stress', 'stress')}${delta('Health', 'health')}${delta('Mood', 'mood')}</div>
        ${m.notes.length ? `<ul class="notes">${m.notes.map((/** @type {string} */ n) => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
        <button class="wide big btn-amber" data-act="next">Next day</button>`;
    }
    if (kind === 'morning') {
      const j = S.life.job;
      const regime = S.market.regime === 'panic' ? '<p class="warn">Markets are in a panic. Expect big swings.</p>'
        : S.market.regime === 'calm' ? '<p class="muted">Markets feel calm.</p>' : '';
      const over = S.news.filter((n) => n.day === S.day && n.vis < 0).map((n) => `<div class="nrow"><span class="tag">${n.sym || 'Mkt'}</span><span>${esc(n.text)}</span></div>`).join('');
      const money = [...S.today.income.map((x) => `<div class="row small"><span>${esc(x.label)}</span><span class="up num">+${usd(x.amt)}</span></div>`),
        ...S.today.bills.map((x) => `<div class="row small"><span>${esc(x.label)}</span><span class="down num">−${usd(x.amt)}</span></div>`)].join('');
      /** @type {[string, string, string][]} */
      let opts = [];
      if (S.schedule === 'hospital') opts = [];
      else if (j) {
        const c = careerOf(S);
        const shift = c && (c.hours === 'night' || c.hours === 'evening');
        const hint = shift ? 'Trade all day, work your shift later.' : c && c.hours === 'remote' ? 'From home. Trading at your desk is lower risk.' : 'Trade at lunch.';
        opts.push(['work', `Go to work`, `${jobTitle(S)}: earn ${usd(dayPay(S))}. ${hint}`]);
        opts.push(['sick', 'Call in sick', `${shift ? 'Rest tonight' : 'Trade all day'}, no pay. ${Math.max(0, sickDays(S) - j.sickUsed)} sick days left.`]);
        if (!shift && skillLevel(S) >= 3) opts.push(['part', 'Half day', 'Trade until noon, half pay.']);
      } else opts.push(['trader', 'Trade all day', 'No boss. No paycheck.']);
      return `<h2>Good morning</h2>
        <p class="muted">${fmtDate(S.day)} · Year ${d.year}</p>
        ${upcomingHtml(S)}
        ${regime}
        ${over ? `<h3>Overnight</h3><div class="news">${over}</div>` : ''}
        ${money ? `<h3>Money</h3>${money}` : ''}
        <h3>Your day</h3>
        ${S.schedule === 'hospital' ? '<p class="warn">You are in hospital. No trading today, but your orders still work.</p>' : ''}
        <div class="choices">${opts.map(([id, n, desc]) => `<button class="opt ${S.schedule === id ? 'on' : ''}" data-act="sched:${id}"><b>${n}</b><span>${desc}</span></button>`).join('')}</div>
        <button class="wide big btn-buy" data-act="open">Open market ▶</button>
        <button class="wide ghost" data-act="later">Set orders first</button>`;
    }
    if (kind === 'over') {
      const o = S.over;
      if (!o) return '';
      bankRun(S);
      const g = readLegacy();
      return `<h2>${o.reason === 'retired' ? 'Retired' : 'The end'}</h2>
        <p class="lead">${esc(/** @type {any} */ (ENDINGS)[o.reason] || o.reason)}</p>
        <div class="big-row"><span>Peak net worth</span><b class="num">${usd(o.peak ?? o.net)}</b></div>
        <div class="row"><span>Final net worth</span><b class="num">${usd(o.net)}</b></div>
        <div class="row"><span>Generations</span><b>${o.gen ?? 1}</b></div>
        <div class="row"><span>Dreams come true</span><b>${o.dreams ?? 0}</b></div>
        <div class="row"><span>Age</span><b>${o.age ?? ''}</b></div>
        <div class="row"><span>Life rating</span><b>${lifeRating(S)}</b></div>
        <div class="big-row"><span>Legacy points earned</span><b class="num amber">+${o.lp ?? 0}</b></div>
        <p class="small muted">You have ${g.lp} legacy points. Spend them on perks for the next run (Me tab, Legacy page).</p>
        <button class="wide big btn-buy" data-act="new">New game</button>`;
    }
    return '';
  }

  // ---------- loop ----------
  let last = performance.now();
  let acc = 0;
  let saveTimer = 0;
  /** @param {number} now */
  function frame(now) {
    // A gap over half a second means the app was in the background (iOS throttles or freezes it): no catch-up.
    const gap = (now - last) / 1000;
    const dt = gap > 0.5 ? 0 : gap;
    last = now;
    const S = ctx.S;
    const blocked = !!wantedModal() || document.hidden;
    if (S.phase === 'market' && !ui.paused && !blocked) {
      // A cat on the keyboard slows time to 1× so you have ~3 s to shoo it.
      acc += dt * TPS[S.cat && S.cat.keys >= 0 ? 0 : ui.speed];
      let n = Math.floor(acc);
      acc -= n;
      if (n > 0) {
        while (n-- > 0 && S.phase === 'market') {
          const lunchBefore = access(S).mode;
          advanceTick(S);
          if (S.phase === 'market' && S.schedule === 'work' && lunchBefore !== 'yes' && access(S).mode === 'yes') {
            ui.paused = true;
            toast('Lunch break! You can trade freely until 1:00.', 'good');
            blip('bell');
            break;
          }
        }
        afterTicks('market');
      }
    } else acc = 0;
    saveTimer += dt;
    if (saveTimer > 10) { saveTimer = 0; saveGame(); }

    renderHud();
    renderPhaseBar();
    renderShoo();
    lifeSting();
    if (cur) cur.update(ctx);
    if (ui.sheet) updateTrade(ctx);
    if (optionsOpen()) updateOptions(ctx);
    renderModal();
    requestAnimationFrame(frame);
  }

  let awayToast = false;
  /** Leaving the app pauses the market so no time passes while you're away. */
  function awayPause() {
    if (ctx.S.phase === 'market' && !ui.paused) { ui.paused = true; awayToast = true; }
    saveGame();
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) awayPause();
    else if (awayToast) { awayToast = false; toast('Paused while you were away. Tap ▶ to resume.'); }
    last = performance.now();
  });
  window.addEventListener('pagehide', awayPause);
  window.addEventListener('blur', awayPause);
  window.addEventListener('focus', () => {
    if (awayToast && !document.hidden) { awayToast = false; toast('Paused while you were away. Tap ▶ to resume.'); }
    last = performance.now();
  });
  document.addEventListener('pointerdown', unlockAudio, { once: true });
  // iOS Safari only shows :active press states when a touch listener exists.
  document.addEventListener('touchstart', () => {}, { passive: true });

  mountTab();
  if (ctx.S.phase === 'evening') ctx.goPage('life', 'home');
  requestAnimationFrame(frame);
  return ctx;
}

// @ts-check
/**
 * Me tab (DESIGN §15.4): Profile, the four skill tree branches, Dreams. Swipe pages, no scrolling.
 */
import { NODES, NODE_IDS, BRANCHES, TIER_GATE } from '../../content/tree.js';
import { DREAMS } from '../../content/dreams.js';
import { reqXp, spentIn, nodeBlock, UNLOCKS, nextDreams, tierOpen, DREAM_TIERS, respecCost } from '../../sim/progression.js';
import { netWorth } from '../../sim/portfolio.js';
import { dateOf, fmtDate } from '../../sim/clock.js';
import { T } from '../../sim/tuning.js';
import { makePager } from '../pager.js';
import { ageOf } from '../../sim/family.js';
import { PERKS } from '../../content/family.js';
import { readLegacy, buyPerk, refundPerks } from '../legacy.js';
import { isMuted, setMuted } from '../sound.js';
import { ENDINGS } from '../../sim/progression.js';
import { onTap, setHtml, bar } from '../dom.js';
import { esc, usd } from '../fmt.js';

/** @typedef {import('../app.js').Ctx} Ctx */
/** @typedef {import('../../sim/state.js').State} State */
/** @typedef {import('../../content/tree.js').Branch} Branch */

const NAMES = ['Profile', ...BRANCHES.map((b) => b.name), 'Dreams', 'Legacy', 'Records', 'Settings'];
/**
 * Node ids per branch: 5 rows (tiers) × 5 columns. A node with a prerequisite sits under it
 * when that column is free, so the lines stay short and straight.
 * @type {Record<string, string[][]>}
 */
const GRID = {};
for (const b of BRANCHES) {
  /** @type {Record<string, number>} */
  const col = {};
  GRID[b.id] = [];
  for (let t = 1; t <= 5; t++) {
    const ids = NODE_IDS.filter((id) => NODES[id].branch === b.id && NODES[id].tier === t);
    /** @type {string[]} */
    const row = Array(5).fill('');
    for (const id of ids) {
      const c = NODES[id].pre ? col[NODES[id].pre] : undefined;
      if (c !== undefined && !row[c]) { row[c] = id; col[id] = c; }
    }
    for (const id of ids) {
      if (col[id] !== undefined) continue;
      const c = row.indexOf('');
      row[c] = id;
      col[id] = c;
    }
    GRID[b.id].push(row);
  }
}
/** Grid position of a node. @param {string} id */
const posOf = (id) => {
  const n = NODES[id];
  return { r: n.tier - 1, c: GRID[n.branch][n.tier - 1].indexOf(id) };
};
/** Center of a cell in a 0–100 box with 3% gaps. @param {number} i */
const ctr = (i) => i * 20.6 + 8.8;

/** @param {State} S @param {string} id */
function nodeState(S, id) {
  if (S.nodes[id]) return 'own';
  const err = nodeBlock(S, id);
  if (!err) return 'can';
  const d = NODES[id];
  if (spentIn(S, d.branch) < TIER_GATE[d.tier - 1]) return 'lock';
  return 'next';
}

/** Two short lines for a node tile. @param {string} name */
const tileName = (name) => (name.length > 11 ? esc(name).replace(' ', '<br>') : esc(name));

export function meScreen() {
  /** @type {HTMLElement} */ let root;
  /** @type {import('../pager.js').Pager} */ let pager;
  /** @type {Record<string, string>} */ const sel = {};
  let dreamTier = 'Starter';
  let dreamPage = 0;
  let hallPage = 0;
  const keys = ['', '', '', '', '', '', ''];

  return {
    /** @param {HTMLElement} r @param {Ctx} ctx */
    mount(r, ctx) {
      root = r;
      keys.fill('');
      pager = makePager(root, NAMES, Math.max(0, Math.min(NAMES.length - 1, ctx.ui.mePage || 0)), (i) => {
        ctx.ui.mePage = i;
        ctx.saveUi();
      });
      onTap(root, (act) => {
        const [a, v] = act.split(':');
        if (a === 'node') { sel[NODES[v].branch] = v; keys.fill(''); }
        else if (a === 'learn') ctx.dispatch({ type: 'node', id: v });
        else if (a === 'branch') pager.go(1 + BRANCHES.findIndex((b) => b.id === v));
        else if (a === 'dreams') pager.go(5);
        else if (a === 'dtier') { dreamTier = v; dreamPage = 0; keys.fill(''); }
        else if (a === 'dpage') { dreamPage = Math.max(0, dreamPage + Number(v)); keys.fill(''); }
        else if (a === 'perk') { const e = buyPerk(v); if (e) ctx.toast(e, 'bad'); keys.fill(''); }
        else if (a === 'refund') { refundPerks(); keys.fill(''); }
        else if (a === 'sound') { setMuted(!isMuted()); keys.fill(''); }
        else if (a === 'tutorial') { ctx.ui.tutDone = false; ctx.saveUi(); }
        else if (a === 'newgame') ctx.confirm('Start a new run? This one is lost.', () => ctx.newGame());
        else if (a === 'hpage') { hallPage = Math.max(0, hallPage + Number(v)); keys.fill(''); }
        else if (a === 'respec') {
          const cost = respecCost(netWorth(ctx.S));
          ctx.confirm(`Refund every skill point for ${usd(cost)} from your bank? Once per game year.`, () => ctx.dispatch({ type: 'respec' }));
        }
      });
    },
    unmount() {},
    /** @param {Ctx} ctx */
    update(ctx) {
      const S = ctx.S;
      const base = `${ctx.rev}|${S.day}`;
      const i = pager.index();
      // Draw the visible page and its neighbours so swipes never show a blank page.
      for (const j of [i - 1, i, i + 1]) {
        if (j < 0 || j >= NAMES.length) continue;
        if (keys[j] === base) continue;
        keys[j] = base;
        const el = pager.pages[j];
        if (j === 0) setHtml(el, profileHtml(S));
        else if (j <= 4) setHtml(el, branchHtml(S, BRANCHES[j - 1].id, sel));
        else if (j === 5) setHtml(el, dreamsHtml(S, dreamTier, dreamPage, (p) => { dreamPage = p; }));
        else if (j === 6) setHtml(el, legacyHtml());
        else if (j === 7) setHtml(el, hallHtml(hallPage, (p) => { hallPage = p; }));
        else setHtml(el, settingsHtml(S));
      }
    },
  };
}

/** @param {State} S */
function profileHtml(S) {
  const p = S.prog;
  const need = reqXp(p.level);
  const d = dateOf(S.day);
  const next = UNLOCKS.find((u) => u.lv > p.level);
  const dreams = nextDreams(S).map((x) => `<div class="dcard"><b>${esc(x.name)}</b><span>${esc(x.text)}</span>
    <em>+${x.xp.toLocaleString()} XP${x.pts ? ` · +${x.pts} pt${x.pts > 1 ? 's' : ''}` : ''}</em></div>`).join('');
  const spent = BRANCHES.map((b) => `<button class="bchip" data-act="branch:${b.id}"><b>${esc(b.name)}</b><span class="num">${spentIn(S, b.id)} pts</span></button>`).join('');
  return `<div class="me-prof">
    <div class="me-top">
      <div class="me-lv"><span class="small muted">Level</span><b class="num">${p.level}</b></div>
      <div class="me-xp">
        <div class="row small"><span>XP</span><span class="num">${p.xp.toLocaleString()} / ${need.toLocaleString()}</span></div>
        ${bar((p.xp / need) * 100, 'xp')}
        <div class="row small muted"><span>Age ${ageOf(S)}</span><span>Reputation <b class="num">${Math.round(p.rep)}</b></span></div>
      </div>
    </div>
    <button class="me-pts ${p.points ? 'hot' : ''}" data-act="branch:CS">${p.points ? `<b>${p.points}</b> skill point${p.points > 1 ? 's' : ''} to spend` : 'No points to spend. Level up to earn one.'}</button>
    <div class="me-branches">${spent}</div>
    <div class="me-unlock small">${next ? `Level ${next.lv}: <b>${esc(next.text)}</b>` : 'Every market is open to you.'}</div>
    <div class="row"><b>Next dreams</b><button class="link small" data-act="dreams">All dreams ›</button></div>
    <div class="me-dreams">${dreams || '<p class="muted small">Every open dream is done. Bigger ones unlock as you go.</p>'}</div>
  </div>`;
}

/** @param {State} S @param {Branch} b @param {Record<string, string>} sel */
function branchHtml(S, b, sel) {
  const spent = spentIn(S, b);
  const lines = [];
  for (const row of GRID[b]) {
    for (const id of row) {
      const pre = NODES[id].pre;
      if (!pre) continue;
      const a = posOf(pre), z = posOf(id);
      lines.push(`<line x1="${ctr(a.c)}" y1="${ctr(a.r)}" x2="${ctr(z.c)}" y2="${ctr(z.r)}" class="${S.nodes[pre] ? 'on' : ''}"/>`);
    }
  }
  const tiles = GRID[b].map((row) => row.map((id) => {
    const n = NODES[id];
    const st = nodeState(S, id);
    return `<button class="node ${st} ${n.key ? 'key' : ''} ${sel[b] === id ? 'sel' : ''}" data-act="node:${id}">
      <span>${tileName(n.name)}</span><i>${'●'.repeat(n.cost)}</i></button>`;
  }).join('')).join('');
  const gates = TIER_GATE.map((g, t) => `<span class="${spent >= g ? 'on' : ''}">T${t + 1}${g ? ` · ${g}` : ''}</span>`).join('');
  const id = sel[b];
  let info = `<p class="muted small">${esc(BRANCHES.find((x) => x.id === b)?.blurb || '')} Tap a node to see what it does.</p>`;
  if (id) {
    const n = NODES[id];
    const err = nodeBlock(S, id);
    info = `<div class="row"><b>${n.key ? '★ ' : ''}${esc(n.name)}</b><span class="small muted">Tier ${n.tier} · ${n.cost} pt${n.cost > 1 ? 's' : ''}</span></div>
      <p class="small">${esc(n.text)}</p>
      ${S.nodes[id] ? '<span class="pill">Learned</span>' : err ? `<p class="small muted">${esc(err)}</p>` : `<button class="primary" data-act="learn:${id}">Learn for ${n.cost} point${n.cost > 1 ? 's' : ''}</button>`}`;
  }
  return `<div class="me-tree">
    <div class="row small"><span>Spent here <b class="num">${spent}</b></span><span>Points <b class="num">${S.prog.points}</b></span>
      ${spent ? '<button class="link small" data-act="respec">Respec</button>' : ''}</div>
    <div class="tgates small">${gates}</div>
    <div class="tgrid"><svg viewBox="0 0 100 100" preserveAspectRatio="none">${lines.join('')}</svg>${tiles}</div>
    <div class="tinfo">${info}</div>
  </div>`;
}

/** Dream cards per page. */
const DREAMS_PER_PAGE = 6;

/** @param {State} S @param {string} tier @param {number} page @param {(p:number) => void} setPage */
function dreamsHtml(S, tier, page, setPage) {
  const chips = DREAM_TIERS.map((t) => {
    const open = tierOpen(S, t);
    return `<button class="${t === tier ? 'on' : ''}" data-act="dtier:${t}" ${open ? '' : 'disabled'}>${open ? esc(t) : '🔒'}</button>`;
  }).join('');
  const list = DREAMS.filter((d) => d.tier === tier);
  const pages = Math.max(1, Math.ceil(list.length / DREAMS_PER_PAGE));
  if (page >= pages) { page = pages - 1; setPage(page); }
  const shown = list.slice(page * DREAMS_PER_PAGE, (page + 1) * DREAMS_PER_PAGE);
  const done = list.filter((d) => S.prog.dreams[d.id] !== undefined).length;
  const cards = shown.map((d) => {
    const at = S.prog.dreams[d.id];
    return `<div class="dcard ${at !== undefined ? 'got' : ''}"><b>${at !== undefined ? '✓ ' : ''}${esc(d.name)}</b><span>${esc(d.text)}</span>
      <em>${at !== undefined ? `Done ${fmtDate(at)}` : `+${d.xp.toLocaleString()} XP${d.pts ? ` · +${d.pts} pt${d.pts > 1 ? 's' : ''}` : ''}${d.rep ? ` · +${d.rep} rep` : ''}`}</em></div>`;
  }).join('');
  const total = Object.keys(S.prog.dreams).length;
  return `<div class="me-dreamp">
    <div class="seg dtiers">${chips}</div>
    <div class="row small muted"><span>${esc(tier)}: ${done} of ${list.length} done</span><span>${total} of ${DREAMS.length} dreams</span></div>
    <div class="dgrid">${cards}</div>
    <div class="pfoot">${pages > 1 ? `<button data-act="dpage:-1" ${page === 0 ? 'disabled' : ''}>‹</button><span class="num">${page + 1}/${pages}</span><button data-act="dpage:1" ${page >= pages - 1 ? 'disabled' : ''}>›</button>` : ''}</div>
    <p class="small muted center">A tier opens once you finish 3 dreams of the tier before it.</p>
  </div>`;
}

const HALL_PER_PAGE = 5;

/** Legacy page: LP bank and perks for the next run. */
function legacyHtml() {
  const g = readLegacy();
  const perks = PERKS.map((p) => {
    const have = g.next[p.id] || 0;
    return `<div class="lrow"><span><b>${esc(p.name)}</b> <span class="num">${have}/${p.max}</span><br><span class="small muted">${esc(p.text)} a rank</span></span>
      <button class="ghost" data-act="perk:${p.id}" ${have >= p.max || g.lp < p.cost ? 'disabled' : ''}>${p.cost} LP</button></div>`;
  }).join('');
  const queued = Object.values(g.next).some((n) => n > 0);
  return `<div class="me-legacy">
    <div class="row"><b>Legacy points</b><b class="num amber">${g.lp}</b></div>
    <p class="small muted">Earned when a run ends. Perks you buy apply to your next new game.</p>
    <div class="list">${perks}</div>
    ${queued ? '<button class="link small" data-act="refund">Refund queued perks</button>' : ''}
  </div>`;
}

/** Records page: the Hall of Fame, paged. @param {number} page @param {(p: number) => void} setPage */
function hallHtml(page, setPage) {
  const g = readLegacy();
  const pages = Math.max(1, Math.ceil(g.hall.length / HALL_PER_PAGE));
  if (page >= pages) { page = pages - 1; setPage(page); }
  const hall = g.hall.slice(page * HALL_PER_PAGE, (page + 1) * HALL_PER_PAGE).map((h, i) => `<div class="lrow"><span><b>#${page * HALL_PER_PAGE + i + 1}</b> ${usd(h.peak)} peak<br><span class="small muted">${h.gen} gen · ${h.dreams} dreams · age ${h.age} · ${esc((/** @type {any} */ (ENDINGS))[h.reason] || h.reason)}${h.cats && h.cats.length ? ` · 🐈 ${esc(h.cats.join(', '))}` : ''}</span></span><span class="num amber">+${h.lp}</span></div>`).join('');
  return `<div class="me-legacy">
    <h3>Hall of Fame</h3>
    <div class="list">${hall || '<p class="small muted">No finished runs yet.</p>'}</div>
    <div class="pfoot">${pages > 1 ? `<button data-act="hpage:-1" ${page === 0 ? 'disabled' : ''}>‹</button><span class="num">${page + 1}/${pages}</span><button data-act="hpage:1" ${page >= pages - 1 ? 'disabled' : ''}>›</button>` : ''}</div>
  </div>`;
}

/** Settings page. @param {State} S */
function settingsHtml(S) {
  return `<div class="me-legacy">
    <div class="panel row"><span><b>Sound</b><br><span class="small muted">Blips and stings</span></span><button data-act="sound">${isMuted() ? 'Off' : 'On'}</button></div>
    <div class="panel row"><span><b>Tutorial</b><br><span class="small muted">The three welcome cards</span></span><button data-act="tutorial">Show</button></div>
    <div class="panel row"><span><b>New game</b><br><span class="small muted">Ends this run (seed ${S.seed}).</span></span><button data-act="newgame">Start over</button></div>
    <p class="small muted">Saves itself after every change. Add to Home Screen from Safari's Share menu to play full screen.</p>
  </div>`;
}

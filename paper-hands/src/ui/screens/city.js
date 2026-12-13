// @ts-check
/** City tab: jobs, school, casino, sportsbook, people. */
import { T } from '../../sim/tuning.js';
import { CAREERS, CAREER_IDS, COURSES, HOURS_TEXT } from '../../content/careers.js';
import { TEAMS, TRAITS } from '../../content/social.js';
import { careerOf, levelOf, jobTitle, dayPay, entryLevel, needsText, meets } from '../../sim/career.js';
import { cpx } from '../../sim/progression.js';
import { loanRate } from '../../sim/finance.js';
import { handTotal, cardName } from '../../sim/gamble.js';
import { dateCost } from '../../sim/people.js';
import { dateOf } from '../../sim/clock.js';
import { usd, usdShort, esc, signed, dir } from '../fmt.js';
import { onTap, setHtml, bar } from '../dom.js';

/** @typedef {import('../app.js').Ctx} Ctx */
/** @typedef {import('../../sim/state.js').State} State */

const SUBS = /** @type {const} */ (['jobs', 'school', 'casino', 'sports', 'people']);
const SUB_NAME = { jobs: 'Jobs', school: 'School', casino: 'Casino', sports: 'Sports', people: 'People' };
const BETS = [500, 2000, 10000, 50000];

export function cityScreen() {
  /** @type {HTMLElement} */ let root;
  let lastKey = '';
  return {
    /** @param {HTMLElement} r @param {Ctx} ctx */
    mount(r, ctx) {
      root = r;
      lastKey = '';
      onTap(root, (act) => {
        const [a, v, w] = act.split(':');
        const ui = ctx.ui;
        const D = ctx.dispatch;
        if (a === 'sub') { ui.city = /** @type {any} */ (v); ctx.saveUi(); root.scrollTop = 0; }
        else if (a === 'apply') {
          const cur = ctx.S.life.job;
          if (cur) ctx.confirm(`Apply at ${CAREERS[v].name}? If hired, you leave your job as ${jobTitle(ctx.S)}.`, () => D({ type: 'apply', career: v }));
          else D({ type: 'apply', career: v });
        }
        else if (a === 'quit') ctx.confirm('Quit your job? No more paychecks. You can trade all day.', () => D({ type: 'quit' }));
        else if (a === 'enroll') ctx.confirm(`Enroll in ${COURSES[v].name}${w === 'loan' ? ' with a student loan' : ` for ${usd(cpx(ctx.S, COURSES[v].cost))}`}?`, () => D({ type: 'enroll', course: v, loan: w === 'loan' }));
        else if (a === 'bet') { ui.bet = Number(v); ctx.saveUi(); }
        else if (a === 'slots') D({ type: 'casino', game: 'slots', bet: ui.bet });
        else if (a === 'roul') D({ type: 'casino', game: 'roulette', bet: ui.bet, pick: v });
        else if (a === 'scratch') D({ type: 'casino', game: 'scratch', bet: 500 });
        else if (a === 'bj') D({ type: 'bj', act: /** @type {any} */ (v), bet: ui.bet });
        else if (a === 'sbet') D({ type: 'bet', game: Number(v), side: Number(w), amt: ui.bet });
        else if (a === 'movein') D({ type: 'partner', act: 'movein' });
        else if (a === 'propose') ctx.confirm(`Propose with a big wedding for ${usdShort(T.WEDDING_BIG)}?`, () => D({ type: 'partner', act: 'propose', big: true }));
        else if (a === 'propsmall') ctx.confirm(`Propose with a small wedding for ${usdShort(T.WEDDING_SMALL)}?`, () => D({ type: 'partner', act: 'propose', big: false }));
        else if (a === 'breakup') ctx.confirm('Break up? This hurts. A divorce costs half your bank and savings.', () => D({ type: 'partner', act: 'breakup' }));
        else if (a === 'act') D({ type: 'action', id: v });
        lastKey = '';
      });
    },
    unmount() {},
    /** @param {Ctx} ctx */
    update(ctx) {
      const S = ctx.S;
      const ui = ctx.ui;
      const sub = SUBS.includes(/** @type {any} */ (ui.city)) ? ui.city : 'jobs';
      const key = `${ctx.rev}|${S.day}|${S.phase}|${sub}|${ui.bet}`;
      if (key === lastKey) return;
      lastKey = key;
      const tabs = `<div class="seg subtabs">${SUBS.map((x) => `<button data-act="sub:${x}" class="${sub === x ? 'on' : ''}">${SUB_NAME[x]}</button>`).join('')}</div>`;
      const body = sub === 'jobs' ? jobs(S) : sub === 'school' ? school(S) : sub === 'casino' ? casino(S, ui.bet) : sub === 'sports' ? sports(S, ui.bet) : people(S);
      setHtml(root, tabs + body);
    },
  };
}

/** @param {State} S */
function jobs(S) {
  const j = S.life.job;
  const c = careerOf(S);
  const lv = levelOf(S);
  let cur = '';
  if (j && c && lv) {
    const next = c.levels[j.level + 1];
    const promo = next
      ? `<p class="small">Next: <b>${esc(next.title)}</b> (${usdShort(cpx(S, next.pay))}/mo)${meets(S, next) ? '' : ` · needs <b class="amber">${esc(needsText(S, next))}</b>`}</p>
         ${bar(Math.min(100, j.perf), 'xp')}
         <p class="small muted">Performance ${Math.round(j.perf)}/${T.PROMO_PERF} · ${j.days}/${T.PROMO_DAYS} days at this level. Work late, keep energy and mood up, don't get caught trading.</p>`
      : '<p class="small up">Top of the ladder!</p>';
    cur = `<div class="panel"><div class="row"><b>${esc(lv.title)}</b><span class="num">${usdShort(cpx(S, lv.pay))}/mo</span></div>
      <p class="small muted">${esc(c.name)} · ${esc(HOURS_TEXT[c.hours])}${c.commission ? ' Commission on paydays.' : ''}${c.tips ? ' Tips every shift.' : ''}</p>
      ${promo}
      <div class="row small"><span>Warnings ${j.warnings} of ${T.WARN_LIMIT - 1}</span><span>Paycheck owed ${usd(j.accrued)}</span></div>
      <button class="wide ghost" data-act="quit">Quit job</button></div>`;
  } else {
    cur = `<div class="panel"><b>Unemployed</b><p class="small muted">Trading full time. Apply below; one application a day.</p></div>`;
  }
  const applied = S.appliedDay === S.day;
  const board = CAREER_IDS.filter((id) => !j || j.career !== id).map((id) => {
    const k = CAREERS[id];
    const e = entryLevel(S, id);
    const top = k.levels[k.levels.length - 1];
    return `<div class="jobcard"><div class="row"><b>${esc(k.name)}</b><span class="num">${usdShort(cpx(S, k.levels[e].pay))}/mo</span></div>
      <p class="small">${esc(k.blurb)}</p>
      <p class="small muted">Start as ${esc(k.levels[e].title)} · top job ${esc(top.title)} ${usdShort(cpx(S, top.pay))}/mo</p>
      <button class="ghost" data-act="apply:${id}" ${applied || S.phase === 'market' ? 'disabled' : ''}>Apply</button></div>`;
  }).join('');
  return cur + `<h3>Job board ${applied ? '<span class="pill">Applied today</span>' : ''}</h3><div class="list">${board}</div>`;
}

/** @param {State} S */
function school(S) {
  const e = S.edu;
  const cur = e.course
    ? `<div class="panel"><div class="row"><b>${esc(COURSES[e.course].name)}</b><span class="num">${e.done}/${COURSES[e.course].sessions}</span></div>
        ${bar((e.done / COURSES[e.course].sessions) * 100, 'xp')}
        <p class="small muted">Pick "Go to class" in the evening. Night-shift jobs leave little time.</p>
        ${S.phase === 'evening' ? `<button class="wide" data-act="act:class" ${S.slots <= 0 ? 'disabled' : ''}>Go to class now</button>` : ''}</div>`
    : '<p class="muted small">Certificates open better jobs. Pay cash or take a student loan (10 years).</p>';
  const rate = loanRate(S, 'student');
  const list = Object.entries(COURSES).map(([id, c]) => {
    const done = !!S.certs[id];
    return `<div class="jobcard"><div class="row"><b>${esc(c.name)}</b><span class="num">${usdShort(cpx(S, c.cost))}</span></div>
      <p class="small">${esc(c.blurb)} ${c.sessions} classes.</p>
      ${done ? '<span class="pill up">Done ✓</span>' : `<div class="seg two"><button data-act="enroll:${id}:cash" ${e.course || cpx(S, c.cost) > S.bank ? 'disabled' : ''}>Pay cash</button>
        <button data-act="enroll:${id}:loan" ${e.course || rate === null ? 'disabled' : ''}>Loan ${rate === null ? '(denied)' : `${(rate * 100).toFixed(1)}%`}</button></div>`}</div>`;
  }).join('');
  return cur + `<div class="list">${list}</div>`;
}

/** @param {number} bet */
const betRow = (bet) => `<div class="seg">${BETS.map((b) => `<button data-act="bet:${b}" class="${bet === b ? 'on' : ''}">${usdShort(b)}</button>`).join('')}</div>`;

/** @param {State} S @param {number} bet */
function casino(S, bet) {
  const g = S.gamble;
  const open = S.phase === 'evening';
  const visiting = g.visit === S.day;
  const off = !open || !!S.pendingEvent || (!visiting && S.slots <= 0) ? 'disabled' : '';
  const head = !open ? '<p class="note center">The casino opens in the evening.</p>'
    : visiting ? '<p class="small muted center">You are at the casino. Play as long as you like.</p>'
      : `<p class="small muted center">A casino trip uses 1 of tonight's ${S.slots} free slots.</p>`;
  const last = g.last ? `<div class="result ${dir(g.last.net)}"><span>${esc(g.last.label)}</span><b class="num">${g.last.net === 0 ? 'Even' : signed(g.last.net)}</b></div>` : '';
  const h = g.bj;
  let bj;
  if (h && !h.done) {
    bj = `<div class="cardsrow"><span class="muted small">Dealer</span>${hand([h.d[0]])}<span class="cardx back">?</span></div>
      <div class="cardsrow"><span class="muted small">You ${handTotal(h.p)}</span>${hand(h.p)}</div>
      <div class="seg"><button data-act="bj:hit">Hit</button><button data-act="bj:stand">Stand</button><button data-act="bj:double" ${h.p.length !== 2 || h.bet * 2 > S.bank ? 'disabled' : ''}>Double</button></div>`;
  } else {
    bj = (h ? `<div class="cardsrow"><span class="muted small">Dealer ${handTotal(h.d)}</span>${hand(h.d)}</div>
      <div class="cardsrow"><span class="muted small">You ${handTotal(h.p)}</span>${hand(h.p)}</div><p class="center"><b>${esc(h.out)}</b></p>` : '')
      + `<button class="wide" data-act="bj:deal" ${off}>Deal (${usdShort(bet)})</button>`;
  }
  const habit = g.habit > 25 ? `<div class="panel warnbox"><b>Gambling habit ${Math.round(g.habit)}</b><p class="small">The more you play, the harder it is to stop. Partners notice. Stay away a few days to bring it down.</p></div>` : '';
  return `${head}${last}
    <div class="panel"><b>Bet size</b>${betRow(bet)}</div>
    <div class="panel"><div class="row"><b>Slots</b><span class="muted small">Up to 100×</span></div>
      <button class="wide big" data-act="slots" ${off}>Spin ${usdShort(bet)}</button></div>
    <div class="panel"><div class="row"><b>Roulette</b><span class="muted small">Red/black 2×, green 18×</span></div>
      <div class="seg"><button class="red" data-act="roul:red" ${off}>Red</button><button class="blk" data-act="roul:black" ${off}>Black</button><button class="grn" data-act="roul:green" ${off}>Green</button></div></div>
    <div class="panel"><div class="row"><b>Blackjack</b><span class="muted small">Blackjack pays 3:2</span></div>${bj}</div>
    <div class="panel"><div class="row"><b>Scratch card</b><span class="muted small">$5 · top prize $1,000,000</span></div>
      <button class="wide" data-act="scratch" ${off}>Scratch one</button></div>
    ${habit}
    <p class="small muted center">Lifetime gambling: <b class="${dir(g.net)}">${signed(g.net)}</b></p>`;
}

/** @param {number[]} cards */
const hand = (cards) => cards.map((c) => `<span class="cardx">${cardName(c)}</span>`).join('');

/** @param {State} S @param {number} bet */
function sports(S, bet) {
  const g = S.gamble;
  const wd = dateOf(S.day).weekday;
  const closed = wd >= 5;
  const games = g.games.map((gm, i) => {
    const mine = g.bets.filter((b) => b.game === i).map((b) => `${usdShort(b.amt)} on ${esc(TEAMS[b.side === 0 ? gm.a : gm.b][0])}`).join(', ');
    return `<div class="jobcard"><div class="seg two">
        <button data-act="sbet:${i}:0" ${closed ? 'disabled' : ''}><b>${esc(TEAMS[gm.a][0])}</b><br><span class="small">pays ${gm.oa.toFixed(2)}×</span></button>
        <button data-act="sbet:${i}:1" ${closed ? 'disabled' : ''}><b>${esc(TEAMS[gm.b][0])}</b><br><span class="small">pays ${gm.ob.toFixed(2)}×</span></button></div>
        ${mine ? `<p class="small amber">Your bets: ${mine}</p>` : ''}</div>`;
  }).join('');
  const res = g.results.length ? `<h3>Last weekend</h3><ul class="notes">${g.results.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>` : '';
  return `<p class="small muted">Games are played Saturday. Tap a team to bet ${usdShort(bet)}. Lower payout = favorite.</p>
    ${closed ? '<p class="note center">Games are on. Betting reopens Sunday.</p>' : ''}
    <div class="panel"><b>Bet size</b>${betRow(bet)}</div>
    <div class="list">${games}</div>${res}`;
}

/** @param {State} S */
function people(S) {
  const so = S.social;
  const p = so.partner;
  const ev = S.phase === 'evening';
  const friends = `<div class="panel"><div class="row"><b>Friends</b><span class="num">${Math.round(so.friends)}</span></div>${bar(so.friends, 'mo')}
    <p class="small muted">Good friends lift your mood and help you land jobs. "See friends" in the evening.</p>
    ${ev ? `<button class="wide" data-act="act:social" ${S.slots <= 0 ? 'disabled' : ''}>See friends tonight ($40)</button>` : ''}</div>`;
  if (!p) {
    return friends + `<div class="panel"><b>Single</b><p class="small muted">"Go out" in the evening to meet someone. A good mood and friends help.</p>
      ${ev ? `<button class="wide" data-act="act:goout" ${S.slots <= 0 ? 'disabled' : ''}>Go out tonight ($60)</button>` : ''}</div>`;
  }
  const t = TRAITS[p.trait];
  const stage = p.stage === 'dating' ? 'Dating' : p.stage === 'living' ? 'Living together' : 'Married';
  const step = p.stage === 'dating'
    ? `<button class="wide" data-act="movein" ${p.love < 60 ? 'disabled' : ''}>Move in together ${p.love < 60 ? '(love 60)' : ''}</button>`
    : p.stage === 'living'
      ? `<div class="seg two"><button data-act="propose" ${p.love < 80 ? 'disabled' : ''}>Big wedding ${usdShort(T.WEDDING_BIG)}</button><button data-act="propsmall" ${p.love < 80 ? 'disabled' : ''}>Small ${usdShort(T.WEDDING_SMALL)}</button></div>${p.love < 80 ? '<p class="small muted">Propose at love 80.</p>' : ''}`
      : `<p class="small up">Married. ${esc(p.name)} adds ${usdShort(T.PARTNER_INCOME)} a month to the household.</p>`;
  return friends + `<div class="panel"><div class="row"><b>${esc(p.name)}</b><span class="pill">${stage}</span></div>
    <div class="row small"><span>Love</span><b class="num">${Math.round(p.love)}</b></div>${bar(p.love, 'he')}
    <p class="small">${esc(p.name)} is ${esc(t.name)}: likes ${esc(t.likes)}, hates ${esc(t.hates)}.${p.stage !== 'dating' ? ' Pays half the rent.' : ''}</p>
    ${ev ? `<button class="wide" data-act="act:date" ${S.slots <= 0 || dateCost(S) > S.bank ? 'disabled' : ''}>Date night (${usdShort(dateCost(S))})</button>` : ''}
    ${step}
    <button class="wide ghost" data-act="breakup">Break up</button></div>`;
}

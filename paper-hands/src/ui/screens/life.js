// @ts-check
/** Life tab: evening actions, stats, skill, job, home, food, shop, milestones. */
import { T } from '../../sim/tuning.js';
import { HOUSING, FOOD, UPGRADES, ACTIONS } from '../../content/life.js';
import { skillLevel, UNLOCKS, MILESTONES, lifeRating } from '../../sim/progression.js';
import { housingOf, rentOf, dayPay } from '../../sim/life.js';
import { dateOf } from '../../sim/clock.js';
import { usd, usdShort, esc } from '../fmt.js';
import { onTap, setHtml, bar } from '../dom.js';
import { isMuted, setMuted } from '../sound.js';

/** @typedef {import('../app.js').Ctx} Ctx */

export function lifeScreen() {
  /** @type {HTMLElement} */ let root;
  let lastKey = '';
  return {
    /** @param {HTMLElement} r @param {Ctx} ctx */
    mount(r, ctx) {
      root = r;
      lastKey = '';
      onTap(root, (act) => {
        const [a, v] = act.split(':');
        if (a === 'act') ctx.dispatch({ type: 'action', id: v });
        else if (a === 'food') ctx.dispatch({ type: 'food', id: v });
        else if (a === 'move') ctx.confirm(`Move? It costs a deposit up front.`, () => ctx.dispatch({ type: 'move', id: v }));
        else if (a === 'buy') ctx.dispatch({ type: 'upgrade', id: v });
        else if (a === 'repay') ctx.dispatch({ type: 'repay', amt: v === 'all' ? ctx.S.debt : Number(v) });
        else if (a === 'quit') ctx.confirm('Quit your job? No more paychecks. You can trade all day.', () => ctx.dispatch({ type: 'quit' }));
        else if (a === 'sound') { setMuted(!isMuted()); lastKey = ''; }
        else if (a === 'new') ctx.confirm('Start a new run? This one is lost.', () => ctx.newGame());
        else if (a === 'sleep') ctx.dispatch({ type: 'sleep' });
      });
    },
    unmount() {},
    /** @param {Ctx} ctx */
    update(ctx) {
      const S = ctx.S;
      const key = `${ctx.rev}|${S.day}|${S.phase}|${Math.round(S.life.energy)}|${isMuted()}`;
      if (key === lastKey) return;
      lastKey = key;
      const l = S.life;
      const lv = skillLevel(S);
      const nextXp = T.SKILL_XP[lv + 1];
      const prevXp = T.SKILL_XP[lv];
      const xpPct = nextXp ? ((l.xp - prevXp) / (nextXp - prevXp)) * 100 : 100;
      const next = UNLOCKS.find((u) => u.lv === lv + 1);
      const d = dateOf(S.day);

      let tonight = '';
      if (S.phase === 'evening') {
        const acts = ACTIONS.filter((a) => (a.noJob ? !l.job : true)).map((a) => {
          const off = S.slots <= 0 || !!S.pendingEvent || a.energy > l.energy || (a.cost || 0) > S.bank;
          return `<button class="action" data-act="act:${a.id}" ${off ? 'disabled' : ''}>
            <b>${esc(a.name)}</b><span>${esc(a.desc)}</span><em>${a.energy ? `−${a.energy} energy` : 'free'}</em></button>`;
        }).join('');
        tonight = `<div class="panel tonight">
          <div class="row"><h2>${S.slots > 0 ? `Tonight: ${S.slots} thing${S.slots === 1 ? '' : 's'} left to do` : 'Time for bed'}</h2></div>
          <div class="actions">${acts}</div>
          <button class="wide big btn-amber" data-act="sleep">Sleep</button></div>`;
      }

      const stat = (/** @type {string} */ n, /** @type {number} */ v, /** @type {string} */ cls, /** @type {string} */ hint) =>
        `<div class="stat"><span>${n}</span>${bar(v, cls)}<b class="num">${Math.round(v)}</b><em>${hint}</em></div>`;
      const stats = `<div class="panel">
        ${stat('Energy', l.energy, 'en', l.energy < T.TILT_ENERGY ? 'Tired: clumsy trades' : '')}
        ${stat('Stress', l.stress, 'st', l.stress >= 80 ? 'Burnout risk!' : '')}
        ${stat('Health', l.health, 'he', l.health < 30 ? 'Sleep helps less' : '')}
        ${stat('Mood', l.mood, 'mo', '')}
        <div class="row small muted"><span>Age ${T.START_AGE + d.year - 1} · Year ${d.year} of 5</span><span>Life rating ${lifeRating(S)}</span></div>
      </div>`;

      const skill = `<div class="panel">
        <div class="row"><b>Trading skill ${lv}</b><span class="muted num">${l.xp} XP</span></div>
        ${bar(xpPct, 'xp')}
        <p class="small">${next ? `Next at ${nextXp} XP: <b>${esc(next.text)}</b>` : 'Max level!'}</p>
        <details><summary class="small muted">All unlocks</summary>
          <ul class="unlocks">${UNLOCKS.map((u) => `<li class="${u.lv <= lv ? 'got' : ''}">${u.lv}. ${esc(u.text)}</li>`).join('')}</ul>
        </details></div>`;

      const j = l.job;
      const job = j
        ? `<div class="panel"><div class="row"><b>${T.JOB_TITLES[j.level]}</b><span class="num">${usd(dayPay(S))}/day</span></div>
            <p class="small muted">Works 9:30 to 4:00. Trade at lunch (12:00 to 1:00). Paid every other Saturday: ${usd(j.accrued)} owed.</p>
            <div class="row small"><span>Warnings ${j.warnings} of ${T.WARN_LIMIT - 1}</span><span>Sick days left ${Math.max(0, T.SICK_DAYS - j.sickUsed)}</span></div>
            <button class="wide" data-act="quit">Quit job</button></div>`
        : `<div class="panel"><b>No job</b><p class="small muted">Trading full time. Use "Job hunt" in the evening to get hired again.</p></div>`;

      const cur = housingOf(S);
      const homes = HOUSING.filter((h) => h.id !== cur.id).map((h) => {
        const fee = h.rent > cur.rent ? h.rent : Math.round(h.rent / 2);
        return `<div class="lrow"><b>${esc(h.name)}</b><span class="num">${usdShort(h.rent)}/mo</span><span class="muted small">sleep ${h.sleep}</span>
          <button class="ghost" data-act="move:${h.id}" ${fee > S.bank ? 'disabled' : ''}>Move ${usdShort(fee)}</button></div>`;
      }).join('');
      const home = `<div class="panel"><div class="row"><b>Home: ${esc(cur.name)}</b><span class="num">${usd(rentOf(S))}/mo</span></div>
        <p class="small muted">Rent is due on the 1st. Miss it twice in a row and you're out.${l.missedRent ? ' <b class="down">You missed last month!</b>' : ''}</p>
        <div class="list">${homes}</div></div>`;

      const food = `<div class="panel"><b>Food</b><div class="seg">${FOOD.map((f) => `<button data-act="food:${f.id}" class="${l.food === f.id ? 'on' : ''}">${esc(f.name)}<br><span class="small">${usd(f.cost)}/day</span></button>`).join('')}</div></div>`;

      const debt = S.debt > 0 ? `<div class="panel warnbox"><div class="row"><b>Credit card debt</b><b class="num down">${usd(S.debt)}</b></div>
        <p class="small">2% interest a month. Over ${usdShort(T.BANKRUPT_DEBT)} with no savings to cover it and you're bankrupt.</p>
        <div class="seg"><button data-act="repay:10000">Pay $100</button><button data-act="repay:50000">Pay $500</button><button data-act="repay:all">Pay all</button></div></div>` : '';

      const shop = `<div class="panel"><b>Shop</b><div class="list">${UPGRADES.map((u) => `<div class="lrow"><span><b>${esc(u.name)}</b><br><span class="small muted">${esc(u.desc)}</span></span>
        ${l.upgrades[u.id] ? '<span class="pill">Owned</span>' : `<button class="ghost" data-act="buy:${u.id}" ${u.cost > S.bank ? 'disabled' : ''}>${usdShort(u.cost)}</button>`}</div>`).join('')}</div></div>`;

      const miles = `<div class="panel"><b>Milestones</b><ul class="miles">${MILESTONES.map((m) => `<li class="${S.milestones[m.id] !== undefined ? 'got' : ''}">${esc(m.label)}</li>`).join('')}</ul></div>`;

      const settings = `<div class="panel row"><button data-act="sound">${isMuted() ? 'Sound: off' : 'Sound: on'}</button><button data-act="new">New game</button></div>`;

      setHtml(root, tonight + stats + skill + job + home + food + debt + shop + miles + settings);
    },
  };
}

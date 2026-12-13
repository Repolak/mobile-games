// @ts-check
/** Life tab: evening actions, stats, skill, job, home, food, shop, milestones. */
import { T } from '../../sim/tuning.js';
import { HOUSING, FOOD, UPGRADES, ACTIONS, RIGS, FEEDS, LUXURY, VACATIONS } from '../../content/life.js';
import { lifeRating, cpx } from '../../sim/progression.js';
import { housingOf, rentOf, needWhy, tilted, isWeekend, luxPrice } from '../../sim/life.js';
import { dateCost } from '../../sim/people.js';
import { ageOf, kidAge, handoffWhy, estateTax, samValue } from '../../sim/family.js';
import { KID_TRAITS } from '../../content/family.js';
import { upcomingHtml } from '../upcoming.js';
import { dateOf } from '../../sim/clock.js';
import { usd, usdShort, esc } from '../fmt.js';
import { onTap, setHtml, bar } from '../dom.js';
import { isMuted, setMuted } from '../sound.js';
import { sceneView } from '../scenes/view.js';

/** @typedef {import('../app.js').Ctx} Ctx */

export function lifeScreen() {
  /** @type {HTMLElement} */ let root;
  /** @type {HTMLElement} */ let body;
  const scene = sceneView('home');
  let lastKey = '';
  return {
    /** @param {HTMLElement} r @param {Ctx} ctx */
    mount(r, ctx) {
      root = r;
      lastKey = '';
      body = document.createElement('div');
      root.replaceChildren(scene.el, body);
      scene.attach(ctx);
      onTap(root, (act) => {
        const [a, v] = act.split(':');
        if (a === 'act') ctx.dispatch({ type: 'action', id: v });
        else if (a === 'food') ctx.dispatch({ type: 'food', id: v });
        else if (a === 'move') ctx.confirm(`Move? It costs a deposit up front.`, () => ctx.dispatch({ type: 'move', id: v }));
        else if (a === 'buy') ctx.dispatch({ type: 'upgrade', id: v });
        else if (a === 'rig') ctx.dispatch({ type: 'gear', kind: 'rig', lv: Number(v) });
        else if (a === 'feed') ctx.dispatch({ type: 'gear', kind: 'feed', lv: Number(v) });
        else if (a === 'lux') ctx.dispatch({ type: 'lux', act: 'buy', id: v });
        else if (a === 'luxsell') ctx.confirm('Sell it? Watches and clothes fetch 60–120% of what you paid.', () => ctx.dispatch({ type: 'lux', act: 'sell', id: v }));
        else if (a === 'trip') ctx.confirm('Go on vacation? It uses the whole weekend' + (ctx.S.life.job ? ' and a sick day on Monday.' : '.'), () => ctx.dispatch({ type: 'vacation', id: v }));
        else if (a === 'donate') ctx.confirm(`Donate ${usd(Number(v))}?`, () => ctx.dispatch({ type: 'donate', amt: Number(v) }));
        else if (a === 'repay') ctx.dispatch({ type: 'repay', amt: v === 'all' ? ctx.S.debt : Number(v) });
        else if (a === 'go') { ctx.ui.city = v; ctx.setTab('city'); }
        else if (a === 'sound') { setMuted(!isMuted()); lastKey = ''; }
        else if (a === 'new') ctx.confirm('Start a new run? This one is lost.', () => ctx.newGame());
        else if (a === 'sleep') ctx.dispatch({ type: 'sleep' });
        else if (a === 'heir') {
          const k = ctx.S.family.kids[Number(v)];
          ctx.confirm(`Hand everything to ${k.name}? Estate tax: ${usd(estateTax(ctx.S))}. You retire and ${k.name} plays on.`, () => ctx.dispatch({ type: 'handoff', kid: Number(v) }));
        }
      });
    },
    unmount() { scene.stop(); },
    /** @param {Ctx} ctx */
    update(ctx) {
      const S = ctx.S;
      scene.attach(ctx);
      const key = `${ctx.rev}|${S.day}|${S.phase}|${Math.round(S.life.energy)}|${isMuted()}`;
      if (key === lastKey) return;
      lastKey = key;
      const l = S.life;
      const d = dateOf(S.day);

      let tonight = '';
      if (S.phase === 'evening') {
        const wk = isWeekend(S);
        const acts = ACTIONS.filter((a) => !needWhy(S, a.need) && !(a.when === 'weeknight' && d.weekday > 3)).map((a) => {
          const cost = cpx(S, a.id === 'date' ? dateCost(S) : a.cost || 0);
          const off = S.slots <= 0 || !!S.pendingEvent || a.energy > l.energy || cost > S.bank || (a.id === 'save' && l.saved >= T.SAVED_MAX);
          const desc = a.desc.replace(/\$(\d+)/, () => usdShort(a.id === 'gig' ? cpx(S, (a.fx.bank || 0) * (S.nodes.HU3 ? 1.5 : 1)) : cost));
          return `<button class="action" data-act="act:${a.id}" ${off ? 'disabled' : ''}>
            <b>${esc(a.name)}</b><span>${esc(desc)}</span><em>${a.energy ? `−${a.energy} energy` : 'free'}</em></button>`;
        }).join('') + `<button class="action" data-act="go:casino" ${S.slots <= 0 && S.gamble.visit !== S.day ? 'disabled' : ''}><b>Casino 🎰</b><span>Slots, roulette, blackjack</span><em>1 slot</em></button>`;
        const trips = wk && S.slots >= T.WEEKEND_BASE ? `<h3>Vacation</h3><div class="actions">${VACATIONS.map((v) => {
          const c = cpx(S, v.cost);
          return `<button class="action" data-act="trip:${v.id}" ${c > S.bank || S.pendingEvent ? 'disabled' : ''}><b>${esc(v.name)}</b><span>Stress to 0, mood +30</span><em>${usdShort(c)}</em></button>`;
        }).join('')}</div>` : '';
        const give = wk && S.nodes.CH24 ? `<h3>Donate</h3><div class="seg">${[1, 10, 100].map((k) => cpx(S, 1000000 * k)).map((c) => `<button data-act="donate:${c}" ${c > S.bank ? 'disabled' : ''}>${usdShort(c)}</button>`).join('')}</div>` : '';
        const title = S.slots <= 0 ? 'Time for bed'
          : wk ? `Weekend: ${S.slots} thing${S.slots === 1 ? '' : 's'} to do`
          : `Tonight: ${S.slots} thing${S.slots === 1 ? '' : 's'} to do`;
        const hint = wk ? '<p class="small muted">Saturday and Sunday together.</p>'
          : `<p class="small muted">${l.saved ? `${l.saved} saved for the weekend. ` : ''}Weeknights have 1 slot. Save it to grow the weekend.</p>`;
        tonight = `<div class="panel tonight">
          <div class="row"><h2>${title}</h2></div>${hint}
          <div class="actions">${acts}</div>${trips}${give}</div>`;
      }

      const stat = (/** @type {string} */ n, /** @type {number} */ v, /** @type {string} */ cls, /** @type {string} */ hint) =>
        `<div class="stat"><span>${n}</span>${bar(v, cls)}<b class="num">${Math.round(v)}</b><em>${hint}</em></div>`;
      const stats = `<div class="panel">
        ${stat('Energy', l.energy, 'en', tilted(S) ? 'Tired: clumsy trades' : '')}
        ${stat('Stress', l.stress, 'st', l.stress >= 80 ? 'Burnout risk!' : '')}
        ${stat('Health', l.health, 'he', l.health < 30 ? 'Sleep helps less' : '')}
        ${stat('Mood', l.mood, 'mo', '')}
        <div class="row small muted"><span>Age ${ageOf(S)}${S.dynasty.gen > 1 ? ` · Generation ${S.dynasty.gen}` : ''}</span><span>Life rating ${lifeRating(S)}</span></div>
      </div>`;



      const cur = housingOf(S);
      const homes = HOUSING.filter((h) => h.id !== cur.id || !!S.fin.home).map((h) => {
        const fee = cpx(S, h.rent > cur.rent ? h.rent : h.rent / 2);
        return `<div class="lrow"><b>${esc(h.name)}</b><span class="num">${usdShort(cpx(S, h.rent))}/mo</span><span class="muted small">sleep +${h.sleep}</span>
          <button class="ghost" data-act="move:${h.id}" ${fee > S.bank ? 'disabled' : ''}>Move ${usdShort(fee)}</button></div>`;
      }).join('');
      const owns = !!S.fin.home;
      const home = `<div class="panel"><div class="row"><b>Home: ${esc(cur.name)}</b><span class="num">${owns ? 'Owned' : `${usd(rentOf(S))}/mo`}</span></div>
        <p class="small muted">${owns ? 'You own this place. Buy and sell homes on the Money tab.' : `Rent is due on the 1st${S.social.partner && S.social.partner.stage !== 'dating' ? ' (your partner pays half)' : ''}. Miss it twice in a row and you're out.`}${l.missedRent ? ' <b class="down">You missed last month!</b>' : ''}</p>
        <div class="list">${homes}</div></div>`;

      const food = `<div class="panel"><b>Food</b><div class="seg">${FOOD.map((f) => `<button data-act="food:${f.id}" class="${l.food === f.id ? 'on' : ''}">${esc(f.name)}<br><span class="small">${usd(cpx(S, f.cost))}/day</span></button>`).join('')}</div></div>`;

      const debt = S.debt > 0 ? `<div class="panel warnbox"><div class="row"><b>Credit card debt</b><b class="num down">${usd(S.debt)}</b></div>
        <div class="seg"><button data-act="repay:10000">Pay $100</button><button data-act="repay:50000">Pay $500</button><button data-act="repay:all">Pay all</button></div></div>` : '';

      const row = (/** @type {string} */ name, /** @type {string} */ desc, /** @type {string} */ right) =>
        `<div class="lrow"><span><b>${esc(name)}</b><br><span class="small muted">${esc(desc)}</span></span>${right}</div>`;
      const btn = (/** @type {string} */ act, /** @type {number} */ c) =>
        `<button class="ghost" data-act="${act}" ${c > S.bank ? 'disabled' : ''}>${usdShort(c)}</button>`;
      const ups = UPGRADES.map((u) => row(u.name, u.desc, l.upgrades[u.id] ? '<span class="pill">Owned</span>' : btn(`buy:${u.id}`, cpx(S, u.cost)))).join('');
      const nextRig = RIGS.find((r) => r.lv === S.gear.monitors + 1);
      const rig = row(`Rig: ${RIGS[S.gear.monitors].name}`, nextRig ? `Next: ${nextRig.name}, one more chart overlay` : 'All overlays fit', nextRig ? btn(`rig:${nextRig.lv}`, cpx(S, nextRig.cost)) : '<span class="pill">Max</span>');
      const feeds = `<div class="seg">${FEEDS.map((f) => `<button data-act="feed:${f.lv}" class="${S.gear.feed === f.lv ? 'on' : ''}">${esc(f.name)}<br><span class="small">${f.week ? `${usdShort(cpx(S, f.week))}/wk` : 'free'}</span></button>`).join('')}</div>`;
      const lux = LUXURY.map((x) => {
        const own = l.lux.find((o) => o.id === x.id);
        return row(x.name, own ? `Worth ~${usdShort(own.value)}` : `+${x.mood} mood at home`, own ? `<button class="ghost" data-act="luxsell:${x.id}">Sell</button>` : btn(`lux:${x.id}`, luxPrice(S, x.cost)));
      }).join('');
      const shop = `<div class="panel"><b>Shop</b><div class="list">${ups}${rig}</div>
        <h3>Data feed</h3><p class="small muted">Sharper odds on every tool. Billed each Monday.</p>${feeds}
        <h3>Luxury</h3><div class="list">${lux}</div></div>`;


      const settings = `<div class="panel row"><button data-act="sound">${isMuted() ? 'Sound: off' : 'Sound: on'}</button><button data-act="new">New game</button></div>`;

      setHtml(body, upcomingHtml(S) + tonight + stats + familyHtml(S) + debt + home + food + shop + settings);
    },
  };
}

/** Family panel: partner, kids, parents, Sam, and the handoff. @param {import('../../sim/state.js').State} S */
function familyHtml(S) {
  const f = S.family;
  const p = S.social.partner;
  const rows = [];
  if (p) rows.push(`<div class="lrow"><b>${esc(p.name)}</b><span class="small muted">${p.stage === 'married' ? 'Married' : p.stage === 'living' ? 'Living together' : 'Dating'} · love ${Math.round(p.love)}</span></div>`);
  const why = handoffWhy(S);
  for (const [i, k] of f.kids.entries()) {
    const a = kidAge(S, k);
    const traits = k.traits.map((t) => KID_TRAITS[/** @type {keyof typeof KID_TRAITS} */ (t)]?.name).join(', ');
    const heir = !why && a >= T.HEIR_AGE ? `<button class="ghost" data-act="heir:${i}">Hand off</button>` : '';
    rows.push(`<div class="lrow"><span><b>${esc(k.name)}</b> · ${a}${k.school ? ' · private school' : ''}<br><span class="small muted">${esc(traits || 'No traits yet')}</span></span>${heir}</div>`);
  }
  if (f.due >= 0) rows.push(`<div class="lrow"><b>Baby on the way</b><span class="small muted">${Math.max(0, Math.ceil((f.due - S.day) / 30))} months</span></div>`);
  const par = f.parents;
  rows.push(`<div class="lrow"><b>${par.elder ? 'The old you' : 'Parents'}</b><span class="small muted">${par.gone ? 'Passed away' : par.care === 'movein' ? 'Living with you' : par.care ? 'In care' : par.pay ? 'Retired with your help' : par.loan ? `You owe Dad ${usd(par.loan.left)}` : 'Doing fine'}</span></div>`);
  const sam = f.sam;
  if (sam) {
    const st = sam.out ? 'Not speaking' : sam.inv ? `You manage ${usd(samValue(S))} for ${sam.g === 'f' ? 'her' : 'him'}` : sam.hired ? 'Works for you' : sam.owed.length ? `Owes you ${usd(sam.owed.reduce((a, o) => a + o.amt, 0))}` : 'Close';
    rows.push(`<div class="lrow"><b>${esc(sam.name)}</b><span class="small muted">${st}</span></div>`);
  }
  const note = why && f.kids.some((k) => kidAge(S, k) >= T.HEIR_AGE) ? `<p class="small muted">${esc(why)}.</p>` : '';
  return `<div class="panel"><b>Family</b><div class="list">${rows.join('')}</div>${note}</div>`;
}

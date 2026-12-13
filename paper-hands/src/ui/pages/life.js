// @ts-check
/** Life tab pages (DESIGN §15.4): Home, Tonight, Job, People, Stuff, Fun. */
import { T } from '../../sim/tuning.js';
import { HOUSING, FOOD, UPGRADES, ACTIONS, RIGS, FEEDS, LUXURY, VACATIONS } from '../../content/life.js';
import { CAREERS, CAREER_IDS, COURSES, HOURS_TEXT } from '../../content/careers.js';
import { CARS, PROPERTIES, carName } from '../../content/assets.js';
import { TEAMS, TRAITS } from '../../content/social.js';
import { KID_TRAITS } from '../../content/family.js';
import { lifeRating, cpx } from '../../sim/progression.js';
import { housingOf, rentOf, needWhy, tilted, isWeekend, luxPrice } from '../../sim/life.js';
import { careerOf, levelOf, jobTitle, entryLevel, needsText, meets } from '../../sim/career.js';
import { loanRate, carOf, propDef, payment, carPrice, homePrice, homeUpkeep } from '../../sim/finance.js';
import { handTotal, cardName } from '../../sim/gamble.js';
import { dateCost } from '../../sim/people.js';
import { ageOf, kidAge, handoffWhy, estateTax, samValue } from '../../sim/family.js';
import { dateOf } from '../../sim/clock.js';
import { upcomingHtml } from '../upcoming.js';
import { usd, usdShort, esc, signed, dir } from '../fmt.js';
import { bar } from '../dom.js';

/** @typedef {import('../shell.js').PageDef} PageDef */
/** @typedef {import('../../sim/state.js').State} State */
/** @typedef {import('../app.js').Ctx} Ctx */

const BETS = [500, 2000, 10000, 50000];

/** @param {State} S @param {string} name @param {string} desc @param {string} right */
const row = (S, name, desc, right) => `<div class="lrow"><span><b>${esc(name)}</b><br><span class="small muted">${esc(desc)}</span></span>${right}</div>`;
/** @param {State} S @param {string} act @param {number} c */
const buyBtn = (S, act, c) => `<button class="ghost" data-act="${act}" ${c > S.bank ? 'disabled' : ''}>${usdShort(c)}</button>`;

/** Every Life tap. @param {string} a @param {string} v @param {string} w @param {Ctx} ctx */
function lifeTap(a, v, w, ctx) {
  const S = ctx.S;
  const D = ctx.dispatch;
  switch (a) {
    case 'act': D({ type: 'action', id: v }); break;
    case 'sleep': D({ type: 'sleep' }); break;
    case 'food': D({ type: 'food', id: v }); break;
    case 'move': ctx.confirm('Move? It costs a deposit up front.', () => D({ type: 'move', id: v })); break;
    case 'buy': D({ type: 'upgrade', id: v }); break;
    case 'rig': D({ type: 'gear', kind: 'rig', lv: Number(v) }); break;
    case 'feed': D({ type: 'gear', kind: 'feed', lv: Number(v) }); break;
    case 'lux': D({ type: 'lux', act: 'buy', id: v }); break;
    case 'luxsell': ctx.confirm('Sell it? Watches and clothes fetch 60–120% of what you paid.', () => D({ type: 'lux', act: 'sell', id: v })); break;
    case 'trip': ctx.confirm('Go on vacation? It uses the whole weekend' + (S.life.job ? ' and a sick day on Monday.' : '.'), () => D({ type: 'vacation', id: v })); break;
    case 'donate': ctx.confirm(`Donate ${usd(Number(v))}?`, () => D({ type: 'donate', amt: Number(v) })); break;
    case 'heir': {
      const k = S.family.kids[Number(v)];
      ctx.confirm(`Hand everything to ${k.name}? Estate tax: ${usd(estateTax(S))}. You retire and ${k.name} plays on.`, () => D({ type: 'handoff', kid: Number(v) }));
      break;
    }
    case 'apply':
      if (S.life.job) ctx.confirm(`Apply at ${CAREERS[v].name}? If hired, you leave your job as ${jobTitle(S)}.`, () => D({ type: 'apply', career: v }));
      else D({ type: 'apply', career: v });
      break;
    case 'quit': ctx.confirm('Quit your job? No more paychecks. You can trade all day.', () => D({ type: 'quit' })); break;
    case 'enroll': ctx.confirm(`Enroll in ${COURSES[v].name}${w === 'loan' ? ' with a student loan' : ` for ${usd(cpx(S, COURSES[v].cost))}`}?`, () => D({ type: 'enroll', course: v, loan: w === 'loan' })); break;
    case 'bet': ctx.ui.bet = Number(v); ctx.saveUi(); break;
    case 'slots': D({ type: 'casino', game: 'slots', bet: ctx.ui.bet }); break;
    case 'roul': D({ type: 'casino', game: 'roulette', bet: ctx.ui.bet, pick: v }); break;
    case 'scratch': D({ type: 'casino', game: 'scratch', bet: 500 }); break;
    case 'bj': D({ type: 'bj', act: /** @type {any} */ (v), bet: ctx.ui.bet }); break;
    case 'sbet': D({ type: 'bet', game: Number(v), side: Number(w), amt: ctx.ui.bet }); break;
    case 'movein': D({ type: 'partner', act: 'movein' }); break;
    case 'propose': ctx.confirm(`Propose with a ${w === 'big' ? 'big' : 'small'} wedding for ${usdShort(w === 'big' ? T.WEDDING_BIG : T.WEDDING_SMALL)}?`, () => D({ type: 'partner', act: 'propose', big: w === 'big' })); break;
    case 'breakup': ctx.confirm('Break up? This hurts. A divorce costs half your bank and savings.', () => D({ type: 'partner', act: 'breakup' })); break;
    case 'carbuy': ctx.confirm(`Buy the ${CARS.find((c) => c.id === v)?.name.toLowerCase()}${w === 'loan' ? ' with a car loan (10% down)' : ''}?`, () => D({ type: 'car', act: 'buy', id: v, loan: w === 'loan' })); break;
    case 'carsell': ctx.confirm('Sell your car? Any car loan is paid off from the sale.', () => D({ type: 'car', act: 'sell' })); break;
    case 'hbuy': ctx.confirm(`Buy this ${propDef(v)?.name.toLowerCase()}${w === 'loan' ? ' with a mortgage (20% down)' : ''}?`, () => D({ type: 'home', act: 'buy', id: v, loan: w === 'loan' })); break;
    case 'hsell': ctx.confirm('Sell this property? 6% goes to fees.', () => D({ type: 'home', act: 'sell', id: v })); break;
    case 'hlive': D({ type: 'home', act: 'live', id: v }); break;
    case 'hrent': D({ type: 'home', act: w === 'on' ? 'rent' : 'unrent', id: v }); break;
    default: break;
  }
}

/** @param {State} S */
function stats(S) {
  const l = S.life;
  const stat = (/** @type {string} */ n, /** @type {number} */ v, /** @type {string} */ cls, /** @type {string} */ hint) =>
    `<div class="stat"><span>${n}</span>${bar(v, cls)}<b class="num">${Math.round(v)}</b><em>${hint}</em></div>`;
  return `<div class="panel">
    ${stat('Energy', l.energy, 'en', tilted(S) ? 'Tired: clumsy' : '')}
    ${stat('Stress', l.stress, 'st', l.stress >= 80 ? 'Burnout risk!' : '')}
    ${stat('Health', l.health, 'he', l.health < 30 ? 'Sleep less' : '')}
    ${stat('Mood', l.mood, 'mo', '')}
    <div class="row small muted"><span>Age ${ageOf(S)}${S.dynasty.gen > 1 ? ` · Gen ${S.dynasty.gen}` : ''}</span><span>Life rating ${lifeRating(S)}</span></div></div>`;
}

/** @param {number} bet */
const betRow = (bet) => `<div class="seg">${BETS.map((b) => `<button data-act="bet:${b}" class="${bet === b ? 'on' : ''}">${usdShort(b)}</button>`).join('')}</div>`;
/** @param {number[]} cards */
const hand = (cards) => cards.map((c) => `<span class="cardx">${cardName(c)}</span>`).join('');

/** @type {PageDef[]} */
export const LIFE_PAGES = [
  {
    id: 'home', name: 'Home', scene: 'home', key: (S) => String(Math.round(S.life.energy)), tap: lifeTap,
    html: (S) => {
      const debt = S.debt > 0 ? `<div class="panel warnbox row"><b>Card debt <span class="num down">${usd(S.debt)}</span></b><button data-act="go:money:loans">Pay</button></div>` : '';
      const cur = housingOf(S);
      return `${upcomingHtml(S)}${stats(S)}${debt}<div class="row small muted"><span>${esc(cur.name)} · ${S.fin.home ? 'owned' : `${usdShort(rentOf(S))}/mo`}</span>${S.life.missedRent ? '<b class="down">Missed rent!</b>' : ''}</div>`;
    },
  },
  {
    id: 'tonight', name: 'Tonight', tap: lifeTap, key: (S) => `${S.slots}|${S.pendingEvent ? 1 : 0}|${Math.round(S.life.energy)}`,
    html: (S, ctx, P) => {
      if (S.phase !== 'evening') {
        return `<div class="panel center"><b>${S.phase === 'market' ? 'Market is open' : 'Morning'}</b><p class="small muted">Evening plans open after work, at 6 pm. ${S.life.saved ? `${S.life.saved} slot${S.life.saved > 1 ? 's' : ''} saved for the weekend.` : ''}</p></div>`;
      }
      const l = S.life;
      const d = dateOf(S.day);
      const wk = isWeekend(S);
      const [seg, pick] = wk ? P.seg('t', [['do', 'Do'], ['trip', 'Vacation'], ...(S.nodes.CH24 ? [['give', 'Give']] : [])], 'do') : ['', 'do'];
      const title = S.slots <= 0 ? 'Time for bed' : `${wk ? 'Weekend' : 'Tonight'}: ${S.slots} thing${S.slots === 1 ? '' : 's'} to do`;
      let body;
      if (pick === 'trip') {
        body = P.list('v', VACATIONS.map((v) => {
          const c = cpx(S, v.cost);
          return `<button class="action" data-act="trip:${v.id}" ${c > S.bank || S.pendingEvent || S.slots < T.WEEKEND_BASE ? 'disabled' : ''}><b>${esc(v.name)}</b><span>Stress to 0, mood +30</span><em>${usdShort(c)}</em></button>`;
        }), { cols: 2 });
      } else if (pick === 'give') {
        body = `<div class="seg">${[1, 10, 100].map((k) => cpx(S, 1000000 * k)).map((c) => `<button data-act="donate:${c}" ${c > S.bank ? 'disabled' : ''}>${usdShort(c)}</button>`).join('')}</div>`;
      } else {
        const acts = ACTIONS.filter((a) => !needWhy(S, a.need) && !(a.when === 'weeknight' && d.weekday > 3)).map((a) => {
          const cost = cpx(S, a.id === 'date' ? dateCost(S) : a.cost || 0);
          const off = S.slots <= 0 || !!S.pendingEvent || a.energy > l.energy || cost > S.bank || (a.id === 'save' && l.saved >= T.SAVED_MAX);
          const desc = a.desc.replace(/\$(\d+)/, () => usdShort(a.id === 'gig' ? cpx(S, (a.fx.bank || 0) * (S.nodes.HU3 ? 1.5 : 1)) : cost));
          return `<button class="action" data-act="act:${a.id}" ${off ? 'disabled' : ''}><b>${esc(a.name)}</b><span>${esc(desc)}</span><em>${a.energy ? `−${a.energy} energy` : 'free'}</em></button>`;
        });
        acts.push(`<button class="action" data-act="go:life:fun" ${S.slots <= 0 && S.gamble.visit !== S.day ? 'disabled' : ''}><b>Casino 🎰</b><span>Slots, roulette, blackjack</span><em>1 slot</em></button>`);
        body = P.list('a', acts, { cols: 2 });
      }
      return `<div class="row"><b>${title}</b><button class="ghost" data-act="sleep">Sleep</button></div>${seg}${body}`;
    },
  },
  {
    id: 'job', name: 'Job', tap: lifeTap,
    html: (S, ctx, P) => {
      const [seg, pick] = P.seg('j', [['job', 'Job'], ['board', 'Job board'], ['school', 'School']], 'job');
      if (pick === 'board') {
        const j = S.life.job;
        const applied = S.appliedDay === S.day;
        const rows = CAREER_IDS.filter((id) => !j || j.career !== id).map((id) => {
          const k = CAREERS[id];
          const e = entryLevel(S, id);
          return `<div class="jobcard"><div class="row"><b>${esc(k.name)}</b><span class="num">${usdShort(cpx(S, k.levels[e].pay))}/mo</span></div>
            <p class="small muted">Start as ${esc(k.levels[e].title)} · ${esc(HOURS_TEXT[k.hours])}</p>
            <button class="ghost" data-act="apply:${id}" ${applied || S.phase === 'market' ? 'disabled' : ''}>${applied ? 'Applied today' : 'Apply'}</button></div>`;
        });
        return seg + P.list('b', rows);
      }
      if (pick === 'school') {
        const e = S.edu;
        const rate = loanRate(S, 'student');
        const cur = e.course ? `<div class="panel"><div class="row"><b>${esc(COURSES[e.course].name)}</b><span class="num">${e.done}/${COURSES[e.course].sessions}</span></div>
          ${bar((e.done / COURSES[e.course].sessions) * 100, 'xp')}${S.phase === 'evening' ? `<button class="wide" data-act="act:class" ${S.slots <= 0 ? 'disabled' : ''}>Go to class now</button>` : '<p class="small muted">"Go to class" in the evening.</p>'}</div>` : '';
        const rows = Object.entries(COURSES).map(([id, c]) => {
          const done = !!S.certs[id];
          return `<div class="jobcard"><div class="row"><b>${esc(c.name)}</b><span class="num">${usdShort(cpx(S, c.cost))}</span></div>
            <p class="small muted">${esc(c.blurb)} ${c.sessions} classes.</p>
            ${done ? '<span class="pill up">Done ✓</span>' : `<div class="seg two"><button data-act="enroll:${id}:cash" ${e.course || cpx(S, c.cost) > S.bank ? 'disabled' : ''}>Pay cash</button>
              <button data-act="enroll:${id}:loan" ${e.course || rate === null ? 'disabled' : ''}>Loan ${rate === null ? '(denied)' : `${(rate * 100).toFixed(1)}%`}</button></div>`}</div>`;
        });
        return seg + cur + P.list('s', rows);
      }
      const j = S.life.job;
      const c = careerOf(S);
      const lv = levelOf(S);
      if (!j || !c || !lv) return `${seg}<div class="panel"><b>Unemployed</b><p class="small muted">Trading full time. Apply on the Job board; one application a day.</p></div>`;
      const next = c.levels[j.level + 1];
      const promo = next
        ? `<p class="small">Next: <b>${esc(next.title)}</b> (${usdShort(cpx(S, next.pay))}/mo)${meets(S, next) ? '' : ` · needs <b class="amber">${esc(needsText(S, next))}</b>`}</p>
          ${bar(Math.min(100, j.perf), 'xp')}<p class="small muted">Performance ${Math.round(j.perf)}/${T.PROMO_PERF} · ${j.days}/${T.PROMO_DAYS} days at this level.</p>`
        : '<p class="small up">Top of the ladder!</p>';
      return `${seg}<div class="panel"><div class="row"><b>${esc(lv.title)}</b><span class="num">${usdShort(cpx(S, lv.pay))}/mo</span></div>
        <p class="small muted">${esc(c.name)} · ${esc(HOURS_TEXT[c.hours])}${c.commission ? ' Commission on paydays.' : ''}${c.tips ? ' Tips every shift.' : ''}</p>
        ${promo}<div class="row small"><span>Warnings ${j.warnings} of ${T.WARN_LIMIT - 1}</span><span>Paycheck owed ${usd(j.accrued)}</span></div>
        <button class="wide ghost" data-act="quit">Quit job</button></div>`;
    },
  },
  {
    id: 'people', name: 'People', tap: lifeTap,
    html: (S, ctx, P) => {
      const so = S.social;
      const p = so.partner;
      const ev = S.phase === 'evening';
      const rows = [];
      rows.push(`<div class="panel"><div class="row"><b>Friends</b><span class="num">${Math.round(so.friends)}</span></div>${bar(so.friends, 'mo')}
        ${ev ? `<button class="wide ghost" data-act="act:social" ${S.slots <= 0 ? 'disabled' : ''}>See friends tonight</button>` : '<p class="small muted">Good friends lift mood and help you land jobs.</p>'}</div>`);
      if (!p) {
        rows.push(`<div class="panel"><b>Single</b><p class="small muted">Go out in the evening to meet someone.</p>${ev ? `<button class="wide ghost" data-act="act:goout" ${S.slots <= 0 ? 'disabled' : ''}>Go out tonight</button>` : ''}</div>`);
      } else {
        const t = TRAITS[p.trait];
        const stage = p.stage === 'dating' ? 'Dating' : p.stage === 'living' ? 'Living together' : 'Married';
        const step = p.stage === 'dating'
          ? `<button data-act="movein" ${p.love < 60 ? 'disabled' : ''}>Move in${p.love < 60 ? ' (love 60)' : ''}</button>`
          : p.stage === 'living' ? `<button data-act="propose:x:big" ${p.love < 80 ? 'disabled' : ''}>Big wedding</button><button data-act="propose:x:small" ${p.love < 80 ? 'disabled' : ''}>Small</button>` : '';
        rows.push(`<div class="panel"><div class="row"><b>${esc(p.name)}</b><span class="pill">${stage}</span></div>
          <div class="row small"><span>Love</span><b class="num">${Math.round(p.love)}</b></div>${bar(p.love, 'he')}
          <p class="small muted">${esc(t.name)}: likes ${esc(t.likes)}, hates ${esc(t.hates)}.</p>
          <div class="seg">${ev ? `<button data-act="act:date" ${S.slots <= 0 || dateCost(S) > S.bank ? 'disabled' : ''}>Date ${usdShort(dateCost(S))}</button>` : ''}${step}<button data-act="breakup">Break up</button></div></div>`);
      }
      const f = S.family;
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
        const st = sam.out ? 'Not speaking' : sam.inv ? `You manage ${usd(samValue(S))}` : sam.hired ? 'Works for you' : sam.owed.length ? `Owes you ${usd(sam.owed.reduce((a, o) => a + o.amt, 0))}` : 'Close';
        rows.push(`<div class="lrow"><b>${esc(sam.name)}</b><span class="small muted">${st}</span></div>`);
      }
      return P.list('p', rows);
    },
  },
  {
    id: 'stuff', name: 'Stuff', tap: lifeTap,
    html: (S, ctx, P) => {
      const [seg, pick] = P.seg('s', [['home', 'Housing'], ['food', 'Food'], ['shop', 'Shop'], ['car', 'Car'], ['prop', 'Homes']], 'home');
      const l = S.life;
      if (pick === 'food') {
        return `${seg}<div class="list">${FOOD.map((f) => `<button class="action wide ${l.food === f.id ? 'on' : ''}" data-act="food:${f.id}"><b>${esc(f.name)}</b><span>${f.health > 0 ? `+${f.health}` : f.health} health a day</span><em>${usd(cpx(S, f.cost))}/day</em></button>`).join('')}</div>`;
      }
      if (pick === 'shop') {
        const rows = UPGRADES.map((u) => row(S, u.name, u.desc, l.upgrades[u.id] ? '<span class="pill">Owned</span>' : buyBtn(S, `buy:${u.id}`, cpx(S, u.cost))));
        const nextRig = RIGS.find((r) => r.lv === S.gear.monitors + 1);
        rows.push(row(S, `Rig: ${RIGS[S.gear.monitors].name}`, nextRig ? `Next: ${nextRig.name}, +1 chart overlay` : 'All overlays fit', nextRig ? buyBtn(S, `rig:${nextRig.lv}`, cpx(S, nextRig.cost)) : '<span class="pill">Max</span>'));
        for (const x of LUXURY) {
          const own = l.lux.find((o) => o.id === x.id);
          rows.push(row(S, x.name, own ? `Worth ~${usdShort(own.value)}` : `+${x.mood} mood at home`, own ? `<button class="ghost" data-act="luxsell:${x.id}">Sell</button>` : buyBtn(S, `lux:${x.id}`, luxPrice(S, x.cost))));
        }
        const feeds = `<div class="seg">${FEEDS.map((f) => `<button data-act="feed:${f.lv}" class="${S.gear.feed === f.lv ? 'on' : ''}">${esc(f.name)}<br><span class="small">${f.week ? `${usdShort(cpx(S, f.week))}/wk` : 'free'}</span></button>`).join('')}</div>`;
        return `${seg}${feeds}${P.list('u', rows)}`;
      }
      if (pick === 'car') {
        const c = carOf(S);
        const f = S.fin;
        const rate = loanRate(S, 'auto');
        const era = S.world.era;
        const mine = c && f.car ? `<div class="panel"><div class="row"><b>${esc(carName(c.name, era))}</b><span class="num">worth ${usdShort(f.car.value)}</span></div>
          <p class="small muted">${usdShort(cpx(S, c.upkeep))}/mo · −${c.energy} tiredness · ${Math.round(c.breakdown * 100)}% breakdown risk</p><button class="wide ghost" data-act="carsell">Sell car</button></div>` : '';
        const rows = f.car ? [] : CARS.map((x) => {
          const price = carPrice(S, x.price);
          return `<div class="jobcard"><div class="row"><b>${esc(carName(x.name, era))}</b><span class="num">${usdShort(price)}</span></div>
            <p class="small muted">${usdShort(cpx(S, x.upkeep))}/mo · −${x.energy} tiredness · +${x.mood} mood</p>
            <div class="seg two"><button data-act="carbuy:${x.id}:cash" ${price > S.bank ? 'disabled' : ''}>Pay cash</button><button data-act="carbuy:${x.id}:loan" ${rate === null || price * 0.1 > S.bank ? 'disabled' : ''}>Loan${rate === null ? ' (denied)' : ` ${usdShort(payment(Math.round(price * 0.9), rate, 60))}/mo`}</button></div></div>`;
        });
        return seg + (mine || '<p class="small muted">A car makes work less tiring and lifts your mood.</p>') + (rows.length ? P.list('c', rows) : '');
      }
      if (pick === 'prop') {
        const f = S.fin;
        const rate = loanRate(S, 'mortgage');
        const rows = f.homes.map((h) => {
          const p = propDef(h.id);
          if (!p) return '';
          const loan = f.loans.find((x) => x.asset === `home:${h.id}`);
          const living = f.home === h.id;
          return `<div class="panel"><div class="row"><b>${esc(p.name)}</b><span class="num">${usdShort(h.value)}</span></div>
            <p class="small muted">${loan ? `Mortgage ${usdShort(loan.bal)} · ` : 'Paid off · '}upkeep ${usdShort(homeUpkeep(h))}/mo · ${living ? 'You live here' : h.rented ? 'Rented out' : 'Empty'}</p>
            <div class="seg">${living ? '' : `<button data-act="hlive:${h.id}">Move in</button><button data-act="hrent:${h.id}:${h.rented ? 'off' : 'on'}">${h.rented ? 'Stop renting' : 'Rent out'}</button>`}<button data-act="hsell:${h.id}" ${living ? 'disabled' : ''}>Sell</button></div></div>`;
        });
        for (const p of PROPERTIES.filter((x) => !f.homes.some((h) => h.id === x.id))) {
          const price = homePrice(S, p.price);
          const down = Math.round(price * 0.23);
          rows.push(`<div class="jobcard"><div class="row"><b>${esc(p.name)}</b><span class="num">${usdShort(price)}</span></div>
            <p class="small muted">Rents ~${usdShort(Math.round(p.rent * Math.sqrt(f.hpi)))}/mo · sleep +${p.sleep}</p>
            <div class="seg two"><button data-act="hbuy:${p.id}:cash" ${price * 1.03 > S.bank ? 'disabled' : ''}>Pay cash</button><button data-act="hbuy:${p.id}:loan" ${rate === null || down > S.bank ? 'disabled' : ''}>Mortgage${rate === null ? ' (need 620)' : ` ${usdShort(down)} down`}</button></div></div>`);
        }
        return seg + P.list('h', rows);
      }
      const cur = housingOf(S);
      const rows = HOUSING.filter((h) => h.id !== cur.id || !!S.fin.home).map((h) => {
        const fee = cpx(S, h.rent > cur.rent ? h.rent : h.rent / 2);
        return `<div class="lrow"><span><b>${esc(h.name)}</b><br><span class="small muted">${usdShort(cpx(S, h.rent))}/mo · sleep +${h.sleep}</span></span><button class="ghost" data-act="move:${h.id}" ${fee > S.bank ? 'disabled' : ''}>Move ${usdShort(fee)}</button></div>`;
      });
      return `${seg}<div class="panel"><div class="row"><b>${esc(cur.name)}</b><span class="num">${S.fin.home ? 'Owned' : `${usd(rentOf(S))}/mo`}</span></div>
        <p class="small muted">${S.fin.home ? 'You own this place.' : 'Rent is due on the 1st. Miss it twice and you are out.'}</p></div>${P.list('r', rows)}`;
    },
  },
  {
    id: 'fun', name: 'Fun', tap: lifeTap, key: (S, ctx) => `${ctx.ui.bet}|${S.gamble.bj ? S.gamble.bj.p.length : 0}`,
    html: (S, ctx, P) => {
      const [seg, pick] = P.seg('f', [['casino', 'Casino'], ['sports', 'Sportsbook']], 'casino');
      const g = S.gamble;
      const bet = ctx.ui.bet;
      const last = g.last ? `<div class="result ${dir(g.last.net)}"><span>${esc(g.last.label)}</span><b class="num">${g.last.net === 0 ? 'Even' : signed(g.last.net)}</b></div>` : '';
      if (pick === 'sports') {
        const closed = dateOf(S.day).weekday >= 5;
        const rows = g.games.map((gm, i) => {
          const mine = g.bets.filter((b) => b.game === i).map((b) => `${usdShort(b.amt)} on ${esc(TEAMS[b.side === 0 ? gm.a : gm.b][0])}`).join(', ');
          return `<div class="jobcard"><div class="seg two"><button data-act="sbet:${i}:0" ${closed ? 'disabled' : ''}><b>${esc(TEAMS[gm.a][0])}</b> ${gm.oa.toFixed(2)}×</button>
            <button data-act="sbet:${i}:1" ${closed ? 'disabled' : ''}><b>${esc(TEAMS[gm.b][0])}</b> ${gm.ob.toFixed(2)}×</button></div>${mine ? `<p class="small amber">You: ${mine}</p>` : ''}</div>`;
        });
        return `${seg}<p class="small muted">${closed ? 'Games are on. Betting reopens Sunday.' : 'Games play Saturday. Lower payout = favorite.'}</p>${betRow(bet)}${P.list('g', rows)}`;
      }
      const open = S.phase === 'evening';
      const visiting = g.visit === S.day;
      const off = !open || !!S.pendingEvent || (!visiting && S.slots <= 0) ? 'disabled' : '';
      const head = !open ? '<p class="small muted center">The casino opens in the evening.</p>'
        : visiting ? '<p class="small muted center">You are at the casino.</p>' : `<p class="small muted center">A trip uses 1 of tonight's ${S.slots} slots.</p>`;
      const h = g.bj;
      let bj;
      if (h && !h.done) {
        bj = `<div class="cardsrow"><span class="muted small">Dealer</span>${hand([h.d[0]])}<span class="cardx back">?</span><span class="muted small">You ${handTotal(h.p)}</span>${hand(h.p)}</div>
          <div class="seg"><button data-act="bj:hit">Hit</button><button data-act="bj:stand">Stand</button><button data-act="bj:double" ${h.p.length !== 2 || h.bet * 2 > S.bank ? 'disabled' : ''}>Double</button></div>`;
      } else {
        bj = (h ? `<div class="cardsrow"><span class="muted small">Dealer ${handTotal(h.d)}</span>${hand(h.d)}<span class="muted small">You ${handTotal(h.p)}</span>${hand(h.p)} <b>${esc(h.out)}</b></div>` : '')
          + `<button class="wide" data-act="bj:deal" ${off}>Blackjack: deal ${usdShort(bet)}</button>`;
      }
      return `${seg}${head}${last}${betRow(bet)}
        <div class="seg"><button class="big" data-act="slots" ${off}>Slots ${usdShort(bet)}</button><button data-act="scratch" ${off}>Scratch $5</button></div>
        <div class="seg"><button class="red" data-act="roul:red" ${off}>Red 2×</button><button class="blk" data-act="roul:black" ${off}>Black 2×</button><button class="grn" data-act="roul:green" ${off}>Green 18×</button></div>
        <div class="panel">${bj}</div>
        <p class="small muted center">${g.habit > 25 ? `<b class="amber">Habit ${Math.round(g.habit)}</b> · ` : ''}Lifetime: <b class="${dir(g.net)}">${signed(g.net)}</b></p>`;
    },
  },
];

// @ts-check
/** Empire tab pages (DESIGN §15.4): Office (with the cat), Real estate (homes, buildings, builds, land, listings), Businesses (chains and company stakes), Fund (with traders). */
import { LOTS, BUILDS, CHAINS, OFFICES, STYLES, STRATEGIES } from '../../content/empire.js';
import { SECTORS } from '../../content/tickers.js';
import { PROPERTIES } from '../../content/assets.js';
import { cpx } from '../../sim/progression.js';
import { loanRate, propDef, homePrice, homeUpkeep } from '../../sim/finance.js';
import {
  reType, reNeed, chainDef, unitsOwned, expandCost, upgradeCost, managersNeeded, chainProfit, managerPay, managerWage,
  seats, empireValue, empireFlow,
} from '../../sim/empire.js';
import { ownPct, stakeOf, controlAt, fundWhy, fundStake, yourAlloc } from '../../sim/capital.js';
import { dateOf } from '../../sim/clock.js';
import { stockIds } from '../../sim/listings.js';
import { empireTap } from '../screens/empire.js';
import { usdShort, esc, signed, dir } from '../fmt.js';

/** @typedef {import('../shell.js').PageDef} PageDef */
/** @typedef {import('../../sim/state.js').State} State */

/** @param {string} a @param {string} v @param {string} w @param {import('../app.js').Ctx} ctx */
function tap(a, v, w, ctx) {
  const D = ctx.dispatch;
  switch (a) {
    case 'hbuy': ctx.confirm(`Buy this ${propDef(v)?.name.toLowerCase()}${w === 'loan' ? ' with a mortgage (20% down)' : ''}?`, () => D({ type: 'home', act: 'buy', id: v, loan: w === 'loan' })); return;
    case 'hsell': ctx.confirm('Sell this property? 6% goes to fees.', () => D({ type: 'home', act: 'sell', id: v })); return;
    case 'hlive': D({ type: 'home', act: 'live', id: v }); return;
    case 'hrent': D({ type: 'home', act: w === 'on' ? 'rent' : 'unrent', id: v }); return;
    default: empireTap(a, v, w, ctx, document.body);
  }
}

/** @param {State} S */
const monthKey = (S) => { const d = dateOf(S.day); return `${d.year}-${d.month}`; };

/** Homes you own (live in or rent out) and homes for sale. @param {State} S */
function homeRows(S) {
  const f = S.fin;
  const rate = loanRate(S, 'mortgage');
  const mine = f.homes.map((h) => {
    const p = propDef(h.id);
    if (!p) return '';
    const loan = f.loans.find((x) => x.asset === `home:${h.id}`);
    const living = f.home === h.id;
    return `<div class="panel"><div class="row"><b>${esc(p.name)}</b><span class="num">${usdShort(h.value)}</span></div>
      <p class="small muted">${loan ? `Mortgage ${usdShort(loan.bal)} · ` : 'Paid off · '}upkeep ${usdShort(homeUpkeep(h))}/mo · ${living ? 'You live here' : h.rented ? 'Rented out' : 'Empty'}</p>
      <div class="seg">${living ? '' : `<button data-act="hlive:${h.id}">Move in</button><button data-act="hrent:${h.id}:${h.rented ? 'off' : 'on'}">${h.rented ? 'Stop renting' : 'Rent out'}</button>`}<button data-act="hsell:${h.id}" ${living ? 'disabled' : ''}>Sell</button></div></div>`;
  });
  const sale = PROPERTIES.filter((x) => !f.homes.some((h) => h.id === x.id)).map((p) => {
    const price = homePrice(S, p.price);
    const down = Math.round(price * 0.23);
    return `<div class="panel"><div class="row"><b>${esc(p.name)} <span class="pill">Home</span></b><span class="num">${usdShort(price)}</span></div>
      <p class="small muted">Live in it or rent it out (~${usdShort(Math.round(p.rent * Math.sqrt(f.hpi)))}/mo) · sleep +${p.sleep}</p>
      <div class="seg two"><button data-act="hbuy:${p.id}:cash" ${price * 1.03 > S.bank ? 'disabled' : ''}>Pay cash</button><button data-act="hbuy:${p.id}:loan" ${rate === null || down > S.bank ? 'disabled' : ''}>Mortgage${rate === null ? ' (need 620)' : ` ${usdShort(down)} down`}</button></div></div>`;
  });
  return { mine, sale };
}

/** @type {PageDef[]} */
export const EMPIRE_PAGES = [
  {
    id: 'office', name: 'Office',
    html: (S, ctx, P) => {
      const e = S.empire;
      const cur = OFFICES.find((o) => o.tier === e.office) || OFFICES[0];
      const income = empireFlow(S).reduce((a, r) => a + r[1], 0);
      const c = S.cat;
      const cat = c ? `<div class="row small"><span>🐈 <b>${esc(c.name)}</b></span><span><button class="ghost tiny" data-act="catpet">Pet</button> <button class="ghost tiny" data-act="view:cat">About</button></span></div>`
        : e.office >= 2 ? `<div class="row small"><span>No office cat yet.</span><button class="ghost tiny" data-act="catadopt" ${S.phase === 'evening' && S.day % 7 >= 5 ? '' : 'disabled'}>${S.day % 7 >= 5 ? `Adopt ${usdShort(cpx(S, 15000))}` : 'Adopt on weekends'}</button></div>` : '';
      const rows = OFFICES.filter((o) => o.tier !== e.office).map((o) => {
        const rent = o.tier === 6 && e.buildings.some((b) => b.kind === 'tower') ? 0 : cpx(S, o.rent);
        const cost = cpx(S, o.cost);
        const traders = e.fund ? e.fund.traders.length : 0;
        const why = o.tier > 2 ? (traders > o.seats ? 'Too few desks' : '') : traders ? 'No desks' : '';
        return `<div class="lrow"><span><b>${esc(o.name)}</b><br><span class="small muted">${o.seats ? `${o.seats} desks · ` : ''}${rent ? `${usdShort(rent)}/mo` : cost ? usdShort(cost) : 'free'}</span></span>
          <button class="ghost" data-act="office:${o.tier}" ${why || cost > S.bank ? 'disabled' : ''}>${why || 'Move'}</button></div>`;
      });
      return `<div class="cards mini"><div class="card"><span>${esc(cur.name)}</span><b class="num">${seats(S)} desks</b></div>
          <div class="card"><span>Empire / month</span><b class="num ${dir(income)}">${signed(income)}</b></div>
          <div class="card"><span>Empire value</span><b class="num">${usdShort(empireValue(S))}</b></div>
          <div class="card"><span>Fund AUM</span><b class="num">${e.fund ? usdShort(e.fund.aum) : '—'}</b></div></div>
        ${cat}${P.list('o', rows)}`;
    },
    views: {
      cat: {
        name: 'Office cat',
        html: (S) => {
          const c = S.cat;
          if (!c) return '';
          const age = Math.floor((S.day - c.born) / 365);
          return `<div class="panel"><div class="row"><b>${esc(c.name)}</b><span class="small muted">${esc(c.coat)} · ${age} yr${c.mascot ? ' · fund mascot' : ''}</span></div>
            <button class="wide" data-act="catpet">Pet ${esc(c.name)}</button>
            <p class="small muted">Petting: stress −2, once a game hour, 3 times a day. Just having a cat: stress −1 a day, traders less likely to leave.</p>
            <div class="field"><input id="catname" maxlength="14" value="${esc(c.name)}" aria-label="Cat name"></div><button class="wide ghost" data-act="catname">Rename</button></div>`;
        },
      },
    },
    tap,
  },
  {
    id: 're', name: 'Real estate',
    html: (S, ctx, P) => {
      const y = dateOf(S.day).year;
      const units = unitsOwned(S);
      const rate = loanRate(S, 'mortgage');
      const homes = homeRows(S);
      const mine = S.empire.buildings.map((b) => `<div class="panel"><div class="row"><b>${esc(b.name)}</b><span class="num">${usdShort(b.value)}</span></div>
        <p class="small muted">${b.occ}/${b.units} rented · ${usdShort(b.rent)}/unit · ${usdShort(b.occ * b.rent)}/mo${b.raiseYear === y ? ` · raised ${b.raise}%` : ''}</p>
        <div class="seg">${b.raiseYear === y ? '' : [0, 2, 3, 5].map((p) => `<button data-act="reraise:${b.id}:${p}">+${p}%</button>`).join('')}<button data-act="rerefi:${b.id}" ${b.refiYear === y || rate === null ? 'disabled' : ''}>Refi</button><button data-act="resell:${b.id}">Sell</button></div></div>`);
      const builds = S.empire.builds.map((b) => {
        const spec = /** @type {Record<string, {name:string, weeks:number}>} */ (BUILDS)[b.kind];
        const left = Math.max(0, Math.ceil((b.due - S.day) / 7));
        const done = spec ? Math.max(0, Math.min(100, 100 - (left / spec.weeks) * 100)) : 0;
        return `<div class="panel"><div class="row"><b>${esc(spec?.name || b.kind)}</b><span class="num">${left} wk left</span></div>
          <span class="bar xp"><i style="width:${done}%"></i></span><p class="small muted">Spent ${usdShort(b.spent)} with the land.</p></div>`;
      });
      const land = S.empire.land.map((l) => {
        const lot = LOTS.find((x) => x.id === l.size);
        const spec = /** @type {Record<string, {name:string, units:number, cost:number, weeks:number}>} */ (BUILDS)[lot?.build || ''];
        if (!lot || !spec) return '';
        const cost = cpx(S, spec.cost);
        const tower = lot.build === 'tower' && !S.nodes.HU24;
        return `<div class="panel"><div class="row"><b>${esc(lot.name)}</b><span class="num">${usdShort(l.value)}</span></div>
          <p class="small muted">Fits ${spec.name.toLowerCase()} (${spec.units} units): ${usdShort(cost)}, ~${Math.round(spec.weeks * (S.nodes.HU20 ? 0.75 : 1))} weeks.</p>
          ${tower ? '<p class="small muted">Towers need Skyline (HU24).</p>' : `<div class="seg two"><button data-act="build:${l.id}:cash" ${cost > S.bank ? 'disabled' : ''}>Pay cash</button><button data-act="build:${l.id}:loan" ${rate === null || cost * 0.3 > S.bank ? 'disabled' : ''}>Loan ${usdShort(Math.round(cost * 0.3))} down</button></div>`}</div>`;
      });
      const sale = S.empire.listings.map((li, i) => {
        const t = reType(li.kind);
        if (!t) return '';
        const why = reNeed(S, t);
        const price = Math.round(li.price * (S.nodes.HU8 ? 0.95 : 1));
        const deal = li.price < li.est * 0.95 ? ' · <span class="up">bargain</span>' : li.price > li.est * 1.05 ? ' · <span class="down">pricey</span>' : '';
        return `<div class="panel"><div class="row"><b>${esc(t.name)}</b><span class="num">${usdShort(price)}</span></div>
          <p class="small muted">${t.units} unit${t.units > 1 ? 's' : ''} · ~${usdShort(cpx(S, t.rent))}/unit · est. ${usdShort(li.est)}${deal}</p>
          ${why ? `<p class="small muted">${esc(why)}</p>` : `<div class="seg two"><button data-act="rebuy:${i}:cash" ${price * 1.03 > S.bank ? 'disabled' : ''}>Cash</button><button data-act="rebuy:${i}:loan" ${rate === null || price * 0.28 > S.bank ? 'disabled' : ''}>Mortgage ${usdShort(Math.round(price * 0.25))} down</button></div>`}</div>`;
      });
      for (const [i, l] of S.empire.lots.entries()) {
        sale.push(`<div class="panel"><div class="row"><b>${esc(LOTS.find((x) => x.id === l.size)?.name || '')}</b><span class="num">${usdShort(l.price)}</span></div>
          <button class="wide ghost" data-act="lot:${i}" ${l.price > S.bank ? 'disabled' : ''}>Buy land</button></div>`);
      }
      const hint = units ? `${units} units. Units fill Saturdays; rent on the 1st. ${units >= 9 ? 'A manager takes 6%.' : 'Under 9 units you fix things yourself.'} Raises over 3% double move-outs.`
        : `Homes to live in or rent out, and buildings to rent. New listings on the 1st.${S.nodes.HU12 ? ' Land too.' : ''}`;
      return `<p class="small muted">${hint}</p>${P.list('r', [...homes.mine, ...mine, ...builds, ...land, ...homes.sale, ...sale])}`;
    },
    tap,
  },
  {
    id: 'biz', name: 'Businesses',
    html: (S, ctx, P) => {
      const e = S.empire;
      const month = monthKey(S);
      const owned = e.chains.map((c) => {
        const d = chainDef(c.id);
        if (!d) return '';
        const done = c.acted === month;
        const need = managersNeeded(c);
        const full = c.locations + c.opening.length >= d.max;
        const ex = expandCost(S, c);
        const up = c.level < 3 ? upgradeCost(S, c) : 0;
        return `<div class="panel"><div class="row"><b>${esc(d.name)}</b><span class="num">~${usdShort(chainProfit(S, c) - managerPay(S, c))}/mo</span></div>
          <p class="small muted">${c.locations} loc${c.opening.length ? ` (+${c.opening.length})` : ''} · quality ${c.level}/3 · last ${c.last ? signed(c.last) : '—'}${need ? ` · <span class="${c.managers.length < need ? 'down' : ''}">managers ${c.managers.length}/${need}</span>` : ''}</p>
          <div class="seg"><button data-act="cact:${c.id}:expand" ${done || full || ex > S.bank ? 'disabled' : ''}>${full ? 'Max' : `+1 ${usdShort(ex)}`}</button><button data-act="cact:${c.id}:upgrade" ${done || !up || up > S.bank ? 'disabled' : ''}>${up ? `Up ${usdShort(up)}` : 'Top'}</button>
            <button data-act="cact:${c.id}:cut" ${done ? 'disabled' : ''}>Cut</button><button data-act="cact:${c.id}:cashout" ${done ? 'disabled' : ''}>Sell</button></div>
          ${need || c.managers.length ? `<div class="seg"><button data-act="chire:${c.id}">Hire ${usdShort(managerWage(S, c))}/mo</button>${c.managers.length ? `<button data-act="cfire:${c.id}:${c.managers.length - 1}">Fire ${esc(c.managers[c.managers.length - 1].name.split(' ')[0])}</button>` : ''}${S.nodes.HU23 && c.locations >= 20 ? `<button data-act="cact:${c.id}:ipo">IPO</button>` : ''}</div>` : ''}</div>`;
      });
      const shop = CHAINS.filter((d) => !e.chains.some((c) => c.id === d.id)).map((d) => {
        const price = Math.round(cpx(S, d.first) * (S.nodes.HU8 ? 0.95 : 1));
        const locked = e.chains.length < d.need;
        return `<div class="lrow"><span><b>${esc(d.name)}</b><br><span class="small muted">~${usdShort(cpx(S, d.profit))}/mo a location · max ${d.max}</span></span>
          <button class="ghost" data-act="cbuy:${d.id}" ${locked || price > S.bank ? 'disabled' : ''}>${locked ? `Own ${d.need} first` : usdShort(price)}</button></div>`;
      });
      const cut = Math.round(controlAt(S) * 100);
      const ctl = S.empire.stakes.filter((x) => x.control).map((x) => x.sym);
      const rows = stockIds(S).filter((id) => SECTORS.includes(S.defs[id].sector) && ownPct(S, id) >= 0.01).map((id) => {
        const p = ownPct(S, id);
        const st = stakeOf(S, id);
        const k = S.tickers[id];
        const badge = st?.control ? 'Control' : st?.board ? 'Board seat' : p >= 0.05 ? 'Disclosed' : '';
        let body;
        if (st?.control) {
          body = `<div class="seg">${Object.entries(STRATEGIES).map(([sid, sv]) => `<button data-act="strat:${id}:${sid}" class="${st.strategy === sid ? 'on' : ''}">${sv.name.split(' ')[0]}</button>`).join('')}</div>
            <div class="seg two"><button data-act="private:${id}" ${(k.shares - (S.positions[id]?.qty || 0)) * k.px * 1.3 > S.cash ? 'disabled' : ''}>Take private</button>${ctl.filter((o) => o !== id).slice(0, 1).map((o) => `<button data-act="merge:${id}:${o}">Merge ${o} in</button>`).join('') || '<button disabled>Merge (need 2)</button>'}</div>`;
        } else {
          const need = Math.max(0, Math.ceil(k.shares * controlAt(S)) - (S.positions[id]?.qty || 0));
          body = `<button class="wide ghost" data-act="tender:${id}" ${S.phase !== 'market' ? 'disabled' : ''}>Tender for ${cut}% (~${usdShort(Math.round(need * k.px * 1.32))})</button>`;
        }
        return `<div class="panel"><div class="row"><b>${esc(S.defs[id].name)} (${id})</b><span class="num">${(p * 100).toFixed(1)}%</span></div><p class="small muted">${badge ? `${badge} · ` : ''}${usdShort(k.shares * k.px)} company</p>${body}</div>`;
      });
      const priv = S.empire.privates.map((p, i) => `<div class="panel"><div class="row"><b>${esc(p.name)} (private)</b><span class="num">${usdShort(p.value)}</span></div>
        <p class="small muted">Pays ~${usdShort(Math.round(p.value * 0.08 / 12))}/mo.</p>${S.nodes.HU23 ? `<button class="wide ghost" data-act="pipo:${i}">Take it public</button>` : ''}</div>`);
      const stakes = rows.length || priv.length ? ` 5% of a company = the market sees you. 10% = board seat. ${cut}% = control.` : '';
      return `<p class="small muted">One decision per business a month. Pays on the 1st.${stakes}</p>${P.list('c', [...owned, ...rows, ...priv, ...shop])}`;
    },
    tap,
  },
  {
    id: 'fund', name: 'Fund', when: (S) => !!S.nodes.HU13 || !!S.empire.fund,
    html: (S, ctx, P) => {
      const f = S.empire.fund;
      if (!f) {
        const why = fundWhy(S);
        const seed = cpx(S, 25000000);
        return `<div class="panel"><b>Your own fund</b><p class="small muted">Run other people's money: 2% a year on client money plus 20% of their gains. Your desk mirrors your own trading; hired traders run the rest.</p>
          ${why ? `<p class="small down">${esc(why)}</p>` : `<div class="field"><input id="fundname" maxlength="28" value="Paper Hands Capital" aria-label="Fund name"></div>
          <div class="seg two"><button data-act="fstart:${seed}" ${seed > S.bank ? 'disabled' : ''}>Seed ${usdShort(seed)}</button><button data-act="fstart:${Math.max(seed, Math.floor(S.bank / 2))}" ${seed > S.bank ? 'disabled' : ''}>Seed half your bank</button></div>`}</div>`;
      }
      const r13 = f.hist.length > 1 ? f.nav / f.hist[0] - 1 : 0;
      const mkt = S.tickers.MKT?.px || 1;
      const i13 = f.idx.length > 1 ? mkt / f.idx[0] - 1 : 0;
      const add = [cpx(S, 10000000), cpx(S, 100000000)];
      const room = f.traders.length < seats(S);
      const rows = f.traders.map((t) => `<div class="panel"><div class="row"><b>${esc(t.name)}</b><span class="num ${dir(t.pnl)}">${signed(t.pnl)}</span></div>
        <p class="small muted">${STYLES[/** @type {keyof typeof STYLES} */ (t.style)]?.name} · skill ${t.skill} · ego ${t.ego} · ${usdShort(t.pay)}/yr</p>
        <div class="seg"><button data-act="falloc:${t.id}:-10" ${t.alloc <= 0 ? 'disabled' : ''}>−10%</button><button disabled>${t.alloc}%</button><button data-act="falloc:${t.id}:10" ${yourAlloc(f) < 10 ? 'disabled' : ''}>+10%</button><button data-act="ffire:${t.id}">Fire</button></div></div>`);
      const cands = f.cands.map((t) => `<div class="lrow"><span><b>${esc(t.name)}</b><br><span class="small muted">${STYLES[/** @type {keyof typeof STYLES} */ (t.style)]?.name} · skill ${t.skill} · ego ${t.ego} · ${usdShort(t.pay)}/yr</span></span>
        <button class="ghost" data-act="fhire:${t.id}" ${room ? '' : 'disabled'}>${room ? 'Hire' : 'No desk'}</button></div>`);
      return `<div class="row"><span class="small muted">${esc(f.name)}</span><b class="num">${usdShort(f.aum)}</b></div>
        <div class="cards mini"><div class="card"><span>13 weeks</span><b class="num ${dir(r13)}">${(r13 * 100).toFixed(1)}%</b></div><div class="card"><span>Index</span><b class="num ${dir(i13)}">${(i13 * 100).toFixed(1)}%</b></div>
          <div class="card"><span>Your stake</span><b class="num">${usdShort(fundStake(S))}</b></div><div class="card"><span>Your desk</span><b class="num">${yourAlloc(f)}%</b></div></div>
        <div class="seg">${add.map((a) => `<button data-act="fmove:${a}" ${a > S.bank ? 'disabled' : ''}>+${usdShort(a)}</button>`).join('')}<button data-act="fmove:out" ${fundStake(S) ? '' : 'disabled'}>Take all out</button></div>
        <p class="small muted">${f.traders.length}/${seats(S)} desks · new candidates on the 1st. Lag the index by 10 points in a quarter and clients leave.</p>
        ${P.list('t', [...rows, ...cands])}`;
    },
    tap,
  },
];

// @ts-check
/** Empire page (DESIGN §14), shown under Money → Empire: office, buildings and land, chains, stakes, your fund. */
import { LOTS, BUILDS, CHAINS, OFFICES, STYLES, STRATEGIES } from '../../content/empire.js';
import { cpx } from '../../sim/progression.js';
import { loanRate } from '../../sim/finance.js';
import {
  reType, reNeed, chainDef, unitsOwned, expandCost, upgradeCost, managersNeeded, chainProfit, managerPay,
  officeRent, seats, empireValue,
} from '../../sim/empire.js';
import { ownPct, stakeOf, controlAt, fundWhy, fundStake, yourAlloc } from '../../sim/capital.js';
import { dateOf } from '../../sim/clock.js';
import { stockIds } from '../../sim/listings.js';
import { SECTORS } from '../../content/tickers.js';
import { usd, usdShort, esc, signed, dir } from '../fmt.js';

/** @typedef {import('../app.js').Ctx} Ctx */
/** @typedef {import('../../sim/state.js').State} State */

export const EMP_SUBS = /** @type {const} */ (['office', 'estate', 'chains', 'stakes', 'fund']);
const EMP_NAME = { office: 'Office', estate: 'Buildings', chains: 'Chains', stakes: 'Stakes', fund: 'Fund' };

/**
 * Handle an Empire tap. Returns true if it was one.
 * @param {string} a @param {string} v @param {string} w @param {Ctx} ctx @param {HTMLElement} root
 */
export function empireTap(a, v, w, ctx, root) {
  const S = ctx.S;
  const D = ctx.dispatch;
  const n = Number(v);
  switch (a) {
    case 'esub': ctx.ui.emp = v; ctx.saveUi(); root.scrollTop = 0; return true;
    case 'office': ctx.confirm(`Move to: ${OFFICES.find((o) => o.tier === n)?.name}?`, () => D({ type: 'office', tier: n })); return true;
    case 'rebuy': ctx.confirm(`Buy this ${reType(S.empire.listings[n]?.kind || '')?.name.toLowerCase()}${w === 'loan' ? ' with a mortgage (25% down)' : ''}? Fees are 3%.`, () => D({ type: 're', act: 'buy', i: n, loan: w === 'loan' })); return true;
    case 'resell': ctx.confirm('Sell this building? 6% goes to fees; its loans are paid off.', () => D({ type: 're', act: 'sell', id: n })); return true;
    case 'reraise': D({ type: 're', act: 'raise', id: n, pct: Number(w) }); return true;
    case 'rerefi': ctx.confirm('Cash-out refinance up to 75% of its value?', () => D({ type: 're', act: 'refi', id: n })); return true;
    case 'lot': ctx.confirm('Buy this land?', () => D({ type: 're', act: 'lot', i: n })); return true;
    case 'build': ctx.confirm(`Start building${w === 'loan' ? ' with a construction loan (30% down)' : ''}?`, () => D({ type: 're', act: 'build', id: n, loan: w === 'loan' })); return true;
    case 'cbuy': ctx.confirm(`Buy a ${chainDef(v)?.name.toLowerCase()}?`, () => D({ type: 'chain', act: 'buy', id: v })); return true;
    case 'cact':
      if (w === 'cashout') ctx.confirm('Sell this whole business for about 3 years of profit?', () => D({ type: 'chain', act: 'cashout', id: v }));
      else if (w === 'ipo') ctx.confirm('Take it public? You keep 60% of the shares and bank 40% of its value, less 7% fees.', () => D({ type: 'chain', act: 'ipo', id: v }));
      else D({ type: 'chain', act: /** @type {any} */ (w), id: v });
      return true;
    case 'chire': D({ type: 'chain', act: 'hire', id: v }); return true;
    case 'cfire': D({ type: 'chain', act: 'fire', id: v, i: Number(w) }); return true;
    case 'strat': D({ type: 'stake', act: 'strategy', sym: v, strat: w }); return true;
    case 'tender': ctx.confirm(`Tender offer for control of ${v}? You pay 25–40% over the price.`, () => D({ type: 'stake', act: 'tender', sym: v })); return true;
    case 'private': ctx.confirm(`Take ${v} private? You buy every other share at +30%.`, () => D({ type: 'stake', act: 'private', sym: v })); return true;
    case 'merge': ctx.confirm(`Merge ${w} into ${v}?`, () => D({ type: 'stake', act: 'merge', sym: v, other: w })); return true;
    case 'pipo': ctx.confirm('Take this company public again?', () => D({ type: 'stake', act: 'ipo', sym: '', i: n })); return true;
    case 'fstart': {
      const el = /** @type {HTMLInputElement|null} */ (root.querySelector('#fundname'));
      D({ type: 'fund', act: 'start', name: el ? el.value : '', amt: n });
      return true;
    }
    case 'catadopt': D({ type: 'cat', act: 'adopt' }); return true;
    case 'catname': {
      const el = /** @type {HTMLInputElement|null} */ (root.querySelector('#catname'));
      D({ type: 'cat', act: 'name', name: el ? el.value : '' });
      return true;
    }
    case 'fmove': D({ type: 'fund', act: 'move', amt: v === 'out' ? -fundStake(S) : n }); return true;
    case 'fhire': D({ type: 'fund', act: 'hire', id: n }); return true;
    case 'ffire': ctx.confirm('Fire this trader?', () => D({ type: 'fund', act: 'fire', id: n })); return true;
    case 'falloc': {
      const t = S.empire.fund?.traders.find((x) => x.id === n);
      if (t) D({ type: 'fund', act: 'alloc', id: n, pct: Math.max(0, Math.min(100, t.alloc + Number(w))) });
      return true;
    }
    default: return false;
  }
}

/** @param {State} S @param {string} sub */
export function empireHtml(S, sub) {
  const s = EMP_SUBS.includes(/** @type {any} */ (sub)) ? sub : 'office';
  return s === 'office' ? office(S) : s === 'estate' ? estate(S) : s === 'chains' ? chains(S) : s === 'stakes' ? stakes(S) : fund(S);
}

/** The Empire sub-tabs (drawn above the office scene). @param {string} sub */
export function empireTabs(sub) {
  const s = EMP_SUBS.includes(/** @type {any} */ (sub)) ? sub : 'office';
  return `<div class="seg subtabs">${EMP_SUBS.map((x) => `<button data-act="esub:${x}" class="${s === x ? 'on' : ''}">${EMP_NAME[x]}</button>`).join('')}</div>`;
}

/** @param {State} S */
function office(S) {
  const e = S.empire;
  const cur = OFFICES.find((o) => o.tier === e.office) || OFFICES[0];
  const traders = e.fund ? e.fund.traders.length : 0;
  const rows = OFFICES.map((o) => {
    const rent = o.tier === 6 && e.buildings.some((b) => b.kind === 'tower') ? 0 : cpx(S, o.rent);
    const cost = cpx(S, o.cost);
    const here = o.tier === e.office;
    const why = o.tier > 2 ? (traders > o.seats ? 'Too few desks' : '') : traders ? 'No desks' : '';
    return `<div class="jobcard"><div class="row"><b>${esc(o.name)}</b><span class="num">${rent ? `${usdShort(rent)}/mo` : cost ? usdShort(cost) : 'Free'}</span></div>
      <p class="small muted">${o.seats ? `${o.seats} trader desks` : 'Just you'}${o.tier === 6 ? ' · free if you own a tower' : ''}</p>
      <button class="ghost" data-act="office:${o.tier}" ${here || why || cost > S.bank ? 'disabled' : ''}>${here ? 'You are here' : why || 'Move'}</button></div>`;
  }).join('');
  const c = S.cat;
  const cat = c ? `<div class="panel"><div class="row"><b>${esc(c.name)}</b><span class="small muted">${esc(c.coat)} cat${c.mascot ? ' · fund mascot' : ''}</span></div>
      <p class="small muted">Tap ${esc(c.name)} in the picture to pet (stress −2, once an hour). Lowers stress a little every day.</p>
      <div class="field"><input id="catname" maxlength="14" value="${esc(c.name)}"></div><button class="ghost" data-act="catname">Rename</button></div>`
    : e.office >= 2 ? `<div class="panel"><b>Office cat</b><p class="small muted">A cat keeps you calm (stress −1 a day) and your traders loyal. Food ${usdShort(cpx(S, 6000))}/mo.</p>
      <button class="ghost" data-act="catadopt" ${S.phase === 'evening' && S.day % 7 >= 5 ? '' : 'disabled'}>${S.day % 7 >= 5 ? `Adopt one (${usdShort(cpx(S, 15000))})` : 'Adopt on a weekend'}</button></div>` : '';
  return `${cat}<div class="panel"><div class="row"><b>${esc(cur.name)}</b><span class="num">${usdShort(empireValue(S))}</span></div>
    <p class="small muted">Empire value: buildings, land, chains, private companies and your fund stake. Office rent ${usdShort(officeRent(S))}/mo · ${seats(S)} desks.</p></div>
    <h3>Offices</h3><div class="list">${rows}</div>`;
}

/** @param {State} S */
function estate(S) {
  const e = S.empire;
  const y = dateOf(S.day).year;
  const rate = loanRate(S, 'mortgage');
  const owned = e.buildings.map((b) => {
    const raise = b.raiseYear === y ? `<p class="small muted">Rent raised ${b.raise}% this year.</p>`
      : `<div class="seg">${[0, 2, 3, 5].map((p) => `<button data-act="reraise:${b.id}:${p}">+${p}%</button>`).join('')}</div>`;
    return `<div class="panel"><div class="row"><b>${esc(b.name)}</b><span class="num">${usdShort(b.value)}</span></div>
      <p class="small muted">${b.occ}/${b.units} units rented · ${usdShort(b.rent)}/unit · ${usdShort(b.occ * b.rent)}/mo</p>
      <p class="small muted">Raise rent once a year (over 3% doubles move-outs).</p>${raise}
      <div class="seg two"><button data-act="rerefi:${b.id}" ${b.refiYear === y || rate === null ? 'disabled' : ''}>Refinance</button><button data-act="resell:${b.id}">Sell</button></div></div>`;
  }).join('');
  const builds = e.builds.map((b) => {
    const spec = /** @type {Record<string, {name:string}>} */ (BUILDS)[b.kind];
    return `<div class="panel"><div class="row"><b>Building: ${esc(spec?.name || b.kind)}</b><span class="num">${Math.max(0, Math.ceil((b.due - S.day) / 7))} wk left</span></div>
      <p class="small muted">Spent ${usdShort(b.spent)} with the land.</p></div>`;
  }).join('');
  const land = e.land.map((l) => {
    const lot = LOTS.find((x) => x.id === l.size);
    const spec = /** @type {Record<string, {name:string, units:number, cost:number, weeks:number}>} */ (BUILDS)[lot?.build || ''];
    if (!lot || !spec) return '';
    const cost = cpx(S, spec.cost);
    const tower = lot.build === 'tower' && !S.nodes.HU24;
    return `<div class="panel"><div class="row"><b>${esc(lot.name)}</b><span class="num">${usdShort(l.value)}</span></div>
      <p class="small muted">Fits ${spec.name.toLowerCase()} (${spec.units} units): ${usdShort(cost)}, about ${Math.round(spec.weeks * (S.nodes.HU20 ? 0.75 : 1))} weeks.</p>
      ${tower ? '<p class="small muted">Towers need Skyline (HU24).</p>' : `<div class="seg two"><button data-act="build:${l.id}:cash" ${cost > S.bank ? 'disabled' : ''}>Pay cash</button>
      <button data-act="build:${l.id}:loan" ${rate === null || cost * 0.3 > S.bank ? 'disabled' : ''}>Loan ${usdShort(Math.round(cost * 0.3))} down</button></div>`}</div>`;
  }).join('');
  const list = e.listings.map((li, i) => {
    const t = reType(li.kind);
    if (!t) return '';
    const why = reNeed(S, t);
    const price = Math.round(li.price * (S.nodes.HU8 ? 0.95 : 1));
    const deal = li.price < li.est * 0.95 ? ' · <span class="up">below estimate</span>' : li.price > li.est * 1.05 ? ' · <span class="down">overpriced</span>' : '';
    return `<div class="jobcard"><div class="row"><b>${esc(t.name)}</b><span class="num">${usdShort(price)}</span></div>
      <p class="small muted">${t.units} unit${t.units > 1 ? 's' : ''} · ~${usdShort(cpx(S, t.rent))}/unit · est. value ${usdShort(li.est)}${deal}</p>
      ${why ? `<p class="small muted">${esc(why)}</p>` : `<div class="seg two"><button data-act="rebuy:${i}:cash" ${price * 1.03 > S.bank ? 'disabled' : ''}>Pay cash</button>
      <button data-act="rebuy:${i}:loan" ${rate === null || price * 0.28 > S.bank ? 'disabled' : ''}>Mortgage ${usdShort(Math.round(price * 0.25))} down</button></div>`}</div>`;
  }).join('');
  const lots = S.nodes.HU12 ? `<h3>Land</h3><div class="list">${e.lots.map((l, i) => `<div class="jobcard"><div class="row"><b>${esc(LOTS.find((x) => x.id === l.size)?.name || '')}</b><span class="num">${usdShort(l.price)}</span></div>
      <button class="ghost" data-act="lot:${i}" ${l.price > S.bank ? 'disabled' : ''}>Buy land</button></div>`).join('') || '<p class="small muted">No land for sale this month.</p>'}</div>` : '<p class="small muted">Developer (HU12) lets you buy land and build.</p>';
  const units = unitsOwned(S);
  return `<p class="small muted">${units} rental units. Units fill on Saturdays; rent arrives on the 1st. ${units >= 9 ? 'A property manager takes 6%.' : 'Under 9 units you fix things yourself (weekend slots).'}</p>
    ${owned}${builds}${land}<h3>For sale this month</h3><div class="list">${list}</div>${lots}`;
}

/** @param {State} S */
function chains(S) {
  const e = S.empire;
  const month = `${dateOf(S.day).year}-${dateOf(S.day).month}`;
  const owned = e.chains.map((c) => {
    const d = chainDef(c.id);
    if (!d) return '';
    const done = c.acted === month;
    const need = managersNeeded(c);
    const full = c.locations + c.opening.length >= d.max;
    const ex = expandCost(S, c);
    const up = c.level < 3 ? upgradeCost(S, c) : 0;
    const mgr = c.managers.map((m, i) => `<div class="row small"><span>${esc(m.name)}${m.sam ? ' (Sam)' : ''} · skill ${m.skill}</span><button class="ghost tiny" data-act="cfire:${c.id}:${i}">Fire</button></div>`).join('');
    return `<div class="panel"><div class="row"><b>${esc(d.name)}</b><span class="num">~${usdShort(chainProfit(S, c) - managerPay(S, c))}/mo</span></div>
      <p class="small muted">${c.locations} location${c.locations > 1 ? 's' : ''}${c.opening.length ? ` (+${c.opening.length} opening)` : ''} · quality ${c.level}/3 · last month ${c.last ? signed(c.last) : '—'}</p>
      ${need ? `<p class="small ${c.managers.length < need ? 'down' : 'muted'}">Managers ${c.managers.length}/${need}${c.managers.length < need ? ': profit −30%' : ''}</p>` : ''}${mgr}
      ${need || c.managers.length ? `<button class="ghost" data-act="chire:${c.id}">Hire a manager (${usdShort(cpx(S, 500000))}/mo)</button>` : ''}
      <p class="small muted">${done ? 'Decision made this month.' : 'One decision a month:'}</p>
      <div class="seg two"><button data-act="cact:${c.id}:expand" ${done || full || ex > S.bank ? 'disabled' : ''}>${full ? 'Max locations' : `Expand ${usdShort(ex)}`}</button>
        <button data-act="cact:${c.id}:upgrade" ${done || !up || up > S.bank ? 'disabled' : ''}>${up ? `Upgrade ${usdShort(up)}` : 'Top quality'}</button></div>
      <div class="seg two"><button data-act="cact:${c.id}:cut" ${done ? 'disabled' : ''}>Cut costs</button><button data-act="cact:${c.id}:cashout" ${done ? 'disabled' : ''}>Cash out</button></div>
      ${S.nodes.HU23 && c.locations >= 20 ? `<button class="ghost" data-act="cact:${c.id}:ipo">Take it public</button>` : ''}</div>`;
  }).join('');
  const shop = CHAINS.filter((d) => !e.chains.some((c) => c.id === d.id)).map((d) => {
    const price = Math.round(cpx(S, d.first) * (S.nodes.HU8 ? 0.95 : 1));
    const locked = e.chains.length < d.need;
    return `<div class="jobcard"><div class="row"><b>${esc(d.name)}</b><span class="num">${usdShort(price)}</span></div>
      <p class="small muted">About ${usdShort(cpx(S, d.profit))}/mo a location, up to ${d.max} locations.</p>
      <button class="ghost" data-act="cbuy:${d.id}" ${locked || price > S.bank ? 'disabled' : ''}>${locked ? `Own ${d.need} business${d.need > 1 ? 'es' : ''} first` : 'Buy'}</button></div>`;
  }).join('');
  return `<p class="small muted">Businesses pay on the 1st, job or no job. New locations open in 8 weeks. From 3 locations you need managers.</p>
    ${owned}<h3>Start a business</h3><div class="list">${shop}</div>`;
}

/** @param {State} S */
function stakes(S) {
  const e = S.empire;
  const cut = Math.round(controlAt(S) * 100);
  const ctl = e.stakes.filter((x) => x.control).map((x) => x.sym);
  const rows = stockIds(S).filter((id) => SECTORS.includes(S.defs[id].sector) && ownPct(S, id) >= 0.01).map((id) => {
    const p = ownPct(S, id);
    const st = stakeOf(S, id);
    const d = S.defs[id];
    const k = S.tickers[id];
    const badge = st?.control ? 'Control' : st?.board ? 'Board seat' : p >= 0.05 ? 'Disclosed' : '';
    let body = '';
    if (st?.control) {
      body = `<p class="small muted">Strategy: ${esc(STRATEGIES[/** @type {keyof typeof STRATEGIES} */ (st.strategy)]?.name || st.strategy)}. Change once a quarter.</p>
        <div class="seg">${Object.entries(STRATEGIES).map(([sid, sv]) => `<button data-act="strat:${id}:${sid}" class="${st.strategy === sid ? 'on' : ''}">${sv.name}</button>`).join('')}</div>
        <div class="seg two"><button data-act="private:${id}" ${(k.shares - (S.positions[id]?.qty || 0)) * k.px * 1.3 > S.cash ? 'disabled' : ''}>Take private</button>
        ${ctl.filter((o) => o !== id).slice(0, 1).map((o) => `<button data-act="merge:${id}:${o}">Merge ${o} in</button>`).join('') || '<button disabled>Merge (need 2)</button>'}</div>`;
    } else {
      const need = Math.max(0, Math.ceil(k.shares * controlAt(S)) - (S.positions[id]?.qty || 0));
      body = `<button class="ghost" data-act="tender:${id}" ${S.phase !== 'market' ? 'disabled' : ''}>Tender for ${cut}% (~${usdShort(Math.round(need * k.px * 1.32))})</button>`;
    }
    return `<div class="panel"><div class="row"><b>${esc(d.name)} (${id})</b><span class="num">${(p * 100).toFixed(1)}%</span></div>
      <p class="small muted">${badge ? `${badge} · ` : ''}${usdShort(k.shares * k.px)} company</p>${body}</div>`;
  }).join('');
  const priv = e.privates.map((p, i) => `<div class="panel"><div class="row"><b>${esc(p.name)} (private)</b><span class="num">${usdShort(p.value)}</span></div>
    <p class="small muted">Pays you ~${usdShort(Math.round(p.value * 0.08 / 12))}/mo.</p>${S.nodes.HU23 ? `<button class="ghost" data-act="pipo:${i}">Take it public</button>` : ''}</div>`).join('');
  return `<p class="small muted">Own 5% and the market sees you (price pops). 10% gets a board seat. ${cut}% is control: set strategy, merge, take private. Trading over 1% of a company in a day moves its price.</p>
    ${rows || '<p class="small muted">Buy 1%+ of a company on the market to see it here.</p>'}${priv}`;
}

/** @param {State} S */
function fund(S) {
  const f = S.empire.fund;
  if (!f) {
    const why = fundWhy(S);
    const seed = cpx(S, 25000000);
    return `<div class="panel"><b>Your own fund</b><p class="small muted">Run other people's money. You earn 2% a year on client money plus 20% of their gains. Your desk mirrors your own trading; hire traders for the rest.</p>
      ${why ? `<p class="small down">${esc(why)}</p>` : `<div class="field"><input id="fundname" maxlength="28" placeholder="Fund name" value="Paper Hands Capital"></div>
      <div class="seg two"><button data-act="fstart:${seed}" ${seed > S.bank ? 'disabled' : ''}>Seed ${usdShort(seed)}</button>
      <button data-act="fstart:${Math.max(seed, Math.floor(S.bank / 2))}" ${seed > S.bank ? 'disabled' : ''}>Seed half your bank</button></div>`}</div>`;
  }
  const r13 = f.hist.length > 1 ? f.nav / f.hist[0] - 1 : 0;
  const mkt = S.tickers.MKT?.px || 1;
  const i13 = f.idx.length > 1 ? mkt / f.idx[0] - 1 : 0;
  const traders = f.traders.map((t) => `<div class="panel"><div class="row"><b>${esc(t.name)}</b><span class="num ${dir(t.pnl)}">${signed(t.pnl)}</span></div>
    <p class="small muted">${STYLES[/** @type {keyof typeof STYLES} */ (t.style)]?.name} · skill ${t.skill} · ego ${t.ego} · ${usdShort(t.pay)}/yr + 10% of wins</p>
    <div class="seg"><button data-act="falloc:${t.id}:-10" ${t.alloc <= 0 ? 'disabled' : ''}>−10%</button><button disabled>${t.alloc}%</button><button data-act="falloc:${t.id}:10" ${yourAlloc(f) < 10 ? 'disabled' : ''}>+10%</button><button data-act="ffire:${t.id}">Fire</button></div></div>`).join('');
  const room = f.traders.length < seats(S);
  const cands = f.cands.map((t) => `<div class="jobcard"><div class="row"><b>${esc(t.name)}</b><span class="num">${usdShort(t.pay)}/yr</span></div>
    <p class="small muted">${STYLES[/** @type {keyof typeof STYLES} */ (t.style)]?.name} · skill ${t.skill} · ego ${t.ego}</p>
    <button class="ghost" data-act="fhire:${t.id}" ${room ? '' : 'disabled'}>${room ? 'Hire' : 'No free desk'}</button></div>`).join('');
  const add = [cpx(S, 10000000), cpx(S, 100000000)];
  return `<div class="panel"><div class="row"><b>${esc(f.name)}</b><span class="num">${usdShort(f.aum)} AUM</span></div>
    <p class="small muted">13 weeks: <span class="${dir(r13)}">${(r13 * 100).toFixed(1)}%</span> vs index <span class="${dir(i13)}">${(i13 * 100).toFixed(1)}%</span> · unit ${f.nav.toFixed(3)}</p>
    <p class="small muted">Your stake ${usd(fundStake(S))} · your desk trades ${yourAlloc(f)}% (mirrors your account)</p>
    <div class="seg">${add.map((a) => `<button data-act="fmove:${a}" ${a > S.bank ? 'disabled' : ''}>+${usdShort(a)}</button>`).join('')}<button data-act="fmove:out" ${fundStake(S) ? '' : 'disabled'}>Take all out</button></div></div>
    <h3>Traders (${f.traders.length}/${seats(S)} desks)</h3>${traders || '<p class="small muted">No traders yet. Desks come with an office (tier 3+).</p>'}
    <h3>Candidates</h3><div class="list">${cands}</div>`;
}


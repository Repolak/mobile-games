// @ts-check
/**
 * Family (DESIGN §12), dynasty (§13.1), run-ending risks (§13.2) and legacy points (§13.3).
 * Family events are queued here (s.queue) and shown by the event engine before random events.
 */
import { T } from './tuning.js';
import { chance, pick, rand } from './rng.js';
import { NAMES } from '../content/social.js';
import { KID_EVENTS, KID_TRAITS } from '../content/family.js';
import { NODES } from '../content/tree.js';
import { msg, payBill, addIncome, clamp, rentOf, fmtUsd } from './life.js';
import { cpx, cpi, addRep, updateRep } from './progression.js';
import { dateOf } from './clock.js';
import { equity, netWorth } from './portfolio.js';
import { execute } from './orders.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {{name:string, g:'f'|'m', born:number, traits:string[], school:boolean}} Kid */
/**
 * @typedef {Object} Family
 * @property {{born:number, stage:number, loaned:boolean, loan:{left:number, pay:number}|null, pay:number, care:string, savings:number, gone:boolean, elder:boolean, weak:boolean}} parents
 *   stage: 0 lifeline, 1 pride seen, 2 scare done, 3 retire asked, 4 care chosen
 * @property {{name:string, g:'f'|'m', owed:{amt:number, day:number}[], inv:{amt:number, eq0:number, day:number}|null, hired:boolean, out:boolean, wed:boolean, biz:{amt:number, day:number}|null, bizDone:boolean, invAsked:boolean, jobAsked:boolean}|null} sam
 * @property {Kid[]} kids
 * @property {number} due day a baby arrives (-1 none)
 * @property {number} pause no "expecting" event before this day
 * @property {number} grief mood is pulled down until this day
 */
/**
 * @typedef {Object} Dynasty
 * @property {number} gen generation (1 = you)
 * @property {number} born your birth day (day index, negative)
 * @property {number} peak highest net worth (cents)
 * @property {string[]} traits your traits (heirs carry their childhood traits)
 * @property {number} inherit net worth you started with as an heir
 * @property {string[]} [cats] office cats that lived out their years
 */

/** @param {State} s */
export const ageOf = (s) => Math.floor((s.day - s.dynasty.born) / 365);
/** @param {State} s @param {Kid} k */
export const kidAge = (s, k) => Math.floor((s.day - k.born) / 365);
/** @param {State} s @param {string} t */
export const hasTrait = (s, t) => s.dynasty.traits.includes(t);

/** A fresh family at the start of a run. @param {State} s */
export function newFamily(s) {
  const rs = s.rng.life;
  /** @type {Family} */
  const f = {
    parents: { born: s.dynasty.born - 28 * 365, stage: 0, loaned: false, loan: null, pay: 0, care: '', savings: cpx(s, 5000000 + Math.round(rand(rs) * 40000000)), gone: false, elder: false, weak: false },
    sam: { name: 'Sam', g: rand(rs) < 0.5 ? 'f' : 'm', owed: [], inv: null, hired: false, out: false, wed: false, biz: null, bizDone: false, invAsked: false, jobAsked: false },
    kids: [], due: -1, pause: 0, grief: -1,
  };
  return f;
}

/** Queue a family or empire event. @param {State} s @param {string} id @param {{amt?:number, kid?:number, name?:string, ref?:string}} [x] */
export function queue(s, id, x = {}) {
  s.queue.push({ id, sym: null, amt: x.amt ?? 0, kid: x.kid ?? -1, name: x.name ?? '', ref: x.ref ?? '' });
}

/** Fill in names, pronouns and amounts. @param {State} s @param {string} text @param {{amt?:number, kid?:number, name?:string}} p */
export function famText(s, text, p) {
  const sam = s.family.sam;
  const sp = sam?.g === 'f' ? ['she', 'her', 'her'] : ['he', 'him', 'his'];
  const k = p.kid !== undefined && p.kid >= 0 ? s.family.kids[p.kid] : null;
  const kp = k?.g === 'f' ? ['she', 'her', 'her'] : ['he', 'him', 'his'];
  const cap = (/** @type {string} */ w) => w[0].toUpperCase() + w.slice(1);
  return text
    .replaceAll('{sam}', sam?.name || 'Your sibling').replaceAll('{They}', cap(sp[0])).replaceAll('{they}', sp[0])
    .replaceAll('{them}', sp[1]).replaceAll('{their}', sp[2]).replaceAll('{s}', 's').replaceAll('{are}', 'is')
    .replaceAll('{kid}', k?.name || 'Your kid').replaceAll('{kthey}', kp[0]).replaceAll('{kthem}', kp[1]).replaceAll('{ktheir}', kp[2])
    .replaceAll('{amt}', fmtUsd(p.amt || 0)).replaceAll('{name}', p.name || '').replaceAll('{parent}', s.day % 2 ? 'Mom' : 'Dad');
}

/** Rent day rescue (once a run, first 5 years): Dad wires $2,000, repaid over 6 months. @param {State} s @param {number} rent */
export function rentRescue(s, rent) {
  const p = s.family.parents;
  if (p.loaned || p.gone || p.elder || s.bank >= rent || dateOf(s.day).year > 5 || s.dynasty.gen > 1) return;
  const amt = cpx(s, T.DAD_LOAN);
  p.loaned = true;
  const owe = s.nodes.CH14 ? Math.round(amt / 2) : amt;
  p.loan = { left: owe, pay: Math.ceil(owe / 6) };
  addIncome(s, amt, "Dad's loan");
  msg(s, 'good', `Dad wired you ${fmtUsd(amt)} for rent. Pay it back over 6 months.`);
}

/** Every morning: births and grief. @param {State} s */
export function familyDay(s) {
  const f = s.family;
  if (f.due >= 0 && s.day >= f.due) {
    f.due = -1;
    const i = addKid(s, 0);
    queue(s, 'born', { kid: i });
  }
}

/** @param {State} s @param {number} age */
function addKid(s, age) {
  const rs = s.rng.life;
  const used = new Set(s.family.kids.map((k) => k.name));
  const name = pick(rs, NAMES.filter((n) => !used.has(n) && n !== s.family.sam?.name));
  s.family.kids.push({ name, g: rand(rs) < 0.5 ? 'f' : 'm', born: s.day - age * 365, traits: [], school: false });
  return s.family.kids.length - 1;
}

/** On the 1st: family costs and the event chains. @param {State} s */
export function familyMonth(s) {
  const f = s.family;
  const rs = s.rng.life;
  const age = ageOf(s);
  const d = dateOf(s.day);
  const net = netWorth(s);
  const p = f.parents;
  const sam = f.sam;

  // Costs: kids under 18 (and private school), parents' retirement or care.
  for (const k of f.kids) {
    if (kidAge(s, k) >= 18) continue;
    payBill(s, cpx(s, T.KID_COST), `${k.name}: food, clothes, everything`);
    if (k.school) payBill(s, cpx(s, T.KID_SCHOOL), `${k.name}: private school`);
  }
  if (!p.gone && p.pay) payBill(s, cpx(s, p.pay), p.care ? 'Parents: care' : 'Parents: retirement help');
  if (p.loan) {
    const pay = Math.min(p.loan.left, p.loan.pay);
    payBill(s, pay, "Paying Dad back");
    p.loan.left -= pay;
    if (p.loan.left <= 0) p.loan = null;
  }

  // Parents (keyed to your age; the "elder" is the old you after a handoff).
  if (!p.gone) {
    if (p.elder) {
      if (chance(rs, 0.15)) queue(s, 'elder');
      if (Math.floor((s.day - p.born) / 365) >= 80 && chance(rs, 0.03)) queue(s, 'pbye', { amt: 0 });
    } else {
      if (age <= 26 && chance(rs, 0.25)) queue(s, 'carepkg');
      if (p.stage < 2 && age >= 40 && age <= 55 && chance(rs, 0.05)) { p.stage = 2; queue(s, 'pscare', { amt: cpx(s, 500000 + Math.round(rand(rs) * 3500000)) }); }
      if (p.stage === 2 && age >= 45 && age <= 55 && chance(rs, 0.05)) { p.stage = 3; queue(s, 'pretire', { amt: cpx(s, T.PARENT_RETIRE) }); }
      if (p.stage < 4 && age >= 55 && age <= 65 && chance(rs, 0.05)) { p.stage = 4; queue(s, 'pcare', { amt: cpx(s, T.PARENT_CARE) }); }
      if (age >= 60 && chance(rs, age >= 75 ? 0.2 : p.weak ? 0.03 : 0.015)) queue(s, 'pbye', { amt: Math.round(p.savings * 0.1) });
    }
  }

  // Sam.
  if (sam && !sam.out) {
    if (d.year >= 1 && chance(rs, 1 / 6)) {
      const amt = cpx(s, Math.max(50000, Math.min(2000000, Math.round(net * 0.01 / cpi(s)))));
      queue(s, 'samloan', { amt });
    }
    for (const o of [...sam.owed]) {
      if (s.day - o.day < 60 || !chance(rs, 0.25)) continue;
      sam.owed = sam.owed.filter((x) => x !== o);
      if (chance(rs, s.nodes.CH14 ? 0.8 : 0.5)) { addIncome(s, o.amt, `${sam.name} paid you back`); queue(s, 'samrepay', { amt: o.amt }); }
    }
    if (!sam.jobAsked && !sam.hired && s.empire.chains.length > 0 && chance(rs, 0.1)) { sam.jobAsked = true; queue(s, 'samjob'); }
    if (!sam.invAsked && net >= cpx(s, T.SAM_INVEST_NW) && chance(rs, 0.1)) {
      sam.invAsked = true;
      queue(s, 'saminv', { amt: cpx(s, 1000000 + Math.round(rand(rs) * 9000000)) });
    }
    if (sam.inv) {
      const val = samValue(s);
      if (val < sam.inv.amt * 0.7) queue(s, 'samloss', { amt: sam.inv.amt - val });
      else if (s.day - sam.inv.day >= 730) queue(s, 'samback', { amt: val });
    }
    if (!sam.wed && d.year >= 3 && chance(rs, 0.02)) { sam.wed = true; queue(s, 'samwed'); }
    if (!sam.biz && !sam.bizDone && net >= cpx(s, 5000000) && chance(rs, 0.02)) {
      queue(s, 'sambiz', { amt: cpx(s, 500000 + Math.round(rand(rs) * 2000000)) });
      sam.bizDone = true;
    }
    if (sam.biz && s.day - sam.biz.day >= 365) {
      const b = sam.biz;
      sam.biz = null;
      if (chance(rs, 0.3)) { addIncome(s, b.amt * 5, `${sam.name}'s business`); queue(s, 'sambizwin', { amt: b.amt * 5 }); }
      else queue(s, 'sambizfail');
    }
  }

  // Kids: expecting (partner, ages 25–45), adoption (single, 35+, January), kid events.
  const pt = s.social.partner;
  const together = pt && (pt.stage === 'married' || (pt.stage === 'living' && s.day - pt.since >= 180));
  if (together && f.due < 0 && f.kids.length < 3 && age >= 25 && age <= 45 && s.day >= f.pause && chance(rs, 0.04)) queue(s, 'expecting');
  if (!pt && age >= 35 && f.kids.length < 3 && d.month === 0 && chance(rs, 0.2)) queue(s, 'adopt');
  f.kids.forEach((k, i) => {
    const a = kidAge(s, k);
    if (a === 6 && !k.school && d.month === 8) queue(s, 'school', { kid: i, amt: cpx(s, T.KID_SCHOOL) });
    if (a > 21 || !chance(rs, 1 / 3)) return;
    const band = a <= 5 ? 0 : a <= 12 ? 1 : a <= 17 ? 2 : 3;
    const evs = KID_EVENTS.filter((e) => e.band === band);
    queue(s, pick(rs, evs).id, { kid: i });
  });
}

/** What Sam's money with you is worth now (follows your broker equity). @param {State} s */
export function samValue(s) {
  const inv = s.family.sam?.inv;
  if (!inv) return 0;
  return Math.max(0, Math.round(inv.amt * Math.max(0, equity(s)) / Math.max(1, inv.eq0)));
}

/** A kid trait roll. @param {State} s @param {number} i @param {string} t @param {number} p */
export function kidTrait(s, i, t, p) {
  const k = s.family.kids[i];
  if (!k || k.traits.includes(t) || k.traits.length >= 4) return;
  if (!chance(s.rng.life, Math.min(1, p * (s.nodes.CH10 ? 1.25 : 1)))) return;
  k.traits.push(t);
  msg(s, t === 'restless' ? 'bad' : 'good', `${k.name} is becoming ${KID_TRAITS[/** @type {keyof typeof KID_TRAITS} */ (t)].name}.`);
}

/** Extra logic for a family event choice. @param {State} s @param {string} act @param {{amt:number, kid:number}} ev */
export function familyAct(s, act, ev) {
  const f = s.family;
  const p = f.parents;
  const sam = f.sam;
  switch (act) {
    case 'pscarePay': payBill(s, ev.amt, 'Hospital bill for your parent'); break;
    case 'pscareNo': p.weak = true; break;
    case 'pretire': p.pay = T.PARENT_RETIRE; addRep(s, 1); break;
    case 'pcareHome': p.care = 'home'; p.pay = T.PARENT_CARE; break;
    case 'pcarePremium': p.care = 'premium'; p.pay = T.PARENT_PREMIUM; break;
    case 'pcareMove': p.care = 'movein'; p.pay = 0; break;
    case 'pbye':
      p.gone = true;
      p.pay = 0;
      if (ev.amt > 0) addIncome(s, ev.amt, 'Inheritance');
      f.grief = s.day + 28;
      s.life.mood = clamp(s.life.mood - 15);
      break;
    case 'samLend': if (sam) { payBill(s, ev.amt, `Loan to ${sam.name}`); sam.owed.push({ amt: ev.amt, day: s.day }); } break;
    case 'samHire':
      if (sam) {
        sam.hired = true;
        const c = s.empire.chains[0];
        if (c) c.managers.push({ name: sam.name, skill: 3 + Math.floor(rand(s.rng.life) * 5), sam: true });
      }
      break;
    case 'samInvest': if (sam) { s.cash += ev.amt; sam.inv = { amt: ev.amt, eq0: Math.max(1, equity(s)), day: s.day }; } break;
    case 'samCover': if (sam?.inv) { payBill(s, ev.amt, `Covering ${sam.name}'s loss`); sam.inv.eq0 = Math.max(1, equity(s)); } break;
    case 'samOut': if (sam) { sam.out = true; samReturn(s); } break;
    case 'samReturn': samReturn(s); break;
    case 'samBiz': if (sam) { payBill(s, ev.amt, `${sam.name}'s business`); sam.biz = { amt: ev.amt, day: s.day }; } break;
    case 'expect': f.due = s.day + 270; break;
    case 'pause': f.pause = s.day + 365; break;
    case 'adopt': { const i = addKid(s, Math.floor(rand(s.rng.life) * 7)); msg(s, 'good', `${f.kids[i].name} joins the family!`); break; }
    case 'private': if (ev.kid >= 0) f.kids[ev.kid].school = true; break;
    default: break;
  }
}

/** Sam takes their money back out of your broker account. @param {State} s */
function samReturn(s) {
  const sam = s.family.sam;
  if (!sam?.inv) return;
  const val = samValue(s);
  sam.inv = null;
  s.cash -= val;
  msg(s, 'info', `${sam.name} took ${fmtUsd(val)} back out of your broker account.`);
}

/** Can you hand off now? Returns the reason you can't, or ''. @param {State} s */
export function handoffWhy(s) {
  if (ageOf(s) < T.HANDOFF_AGE) return `Hand off from age ${T.HANDOFF_AGE}`;
  if (!s.family.kids.some((k) => kidAge(s, k) >= T.HEIR_AGE)) return `You need a kid aged ${T.HEIR_AGE}+`;
  return '';
}

/** Estate tax: 40% above $5M × CPI; Estate Planner (CH22) 25%. @param {State} s */
export function estateTax(s) {
  const over = netWorth(s) - cpx(s, T.ESTATE_EXEMPT);
  return over > 0 ? Math.round(over * (s.nodes.CH22 ? T.ESTATE_RATE - 0.15 : T.ESTATE_RATE)) : 0;
}

/**
 * Pass everything to a kid (DESIGN §13.1). Returns an error or null.
 * @param {State} s @param {number} i kid index @param {boolean} [forced]
 */
export function handoff(s, i, forced = false) {
  const k = s.family.kids[i];
  if (!k) return 'No such kid';
  if (!forced) { const why = handoffWhy(s); if (why) return why; }
  if (kidAge(s, k) < T.HEIR_AGE) return `${k.name} is too young`;
  if (s.phase === 'market') return 'After the close';

  // Estate tax, paid from the most liquid money first: bank, savings, broker cash, then stocks (index first).
  let tax = estateTax(s);
  const take = (/** @type {number} */ have) => Math.max(0, Math.min(have, tax));
  let t = take(s.bank); s.bank -= t; tax -= t;
  t = take(s.fin.savings); s.fin.savings -= t; tax -= t;
  t = take(s.cash); s.cash -= t; tax -= t;
  const ids = Object.keys(s.positions).filter((id) => s.positions[id].qty > 0).sort((a, b) => (a === 'MKT' ? -1 : b === 'MKT' ? 1 : a < b ? -1 : 1));
  for (const id of ids) {
    if (tax <= 0) break;
    execute(s, id, 'sell', s.positions[id].qty, { force: true, label: 'Estate: ' });
    t = take(s.cash); s.cash -= t; tax -= t;
  }
  if (tax > 0) s.debt += tax;

  // Skill points: 25% of what you spent (CH19 35%, CH22 50%), +2 for each skill trait.
  let spent = 0;
  for (const id of Object.keys(s.nodes)) if (NODES[id]) spent += NODES[id].cost;
  const share = s.nodes.CH22 ? 0.5 : s.nodes.CH19 ? 0.35 : 0.25;
  const pts = Math.floor(spent * share) + s.prog.points
    + 2 * k.traits.filter((x) => ['mathwhiz', 'risktaker', 'hustler', 'charmer'].includes(x)).length;
  const p = s.prog;
  const repBase = p.repBase * 0.5 + (k.traits.includes('streetsmart') ? 5 : 0);
  s.nodes = {};
  Object.assign(p, { xp: 0, level: 0, points: pts, repBase, tradeXp: 0, lessonXp: 0 });
  updateRep(s, null);

  // New life: the heir's age, no job, partner or course; the old you becomes the elder.
  const oldBorn = s.dynasty.born;
  s.dynasty.gen++;
  s.dynasty.born = k.born;
  s.dynasty.traits = [...k.traits];
  const sib = s.family.kids.find((x, j) => j !== i);
  s.family = {
    parents: { born: oldBorn, stage: 4, loaned: true, loan: null, pay: 0, care: '', savings: 0, gone: false, elder: true, weak: false },
    sam: sib ? { name: sib.name, g: sib.g, owed: [], inv: null, hired: false, out: false, wed: false, biz: null, bizDone: false, invAsked: false, jobAsked: false } : null,
    kids: [], due: -1, pause: 0, grief: -1,
  };
  const l = s.life;
  l.job = null; l.past = null; l.quit = false; l.burnouts = []; l.saved = 0; l.vacation = false;
  Object.assign(l, { energy: 80 + (k.traits.includes('tough') ? 10 : 0), stress: 20, health: 75, mood: 60 });
  s.social.partner = null;
  s.social.friends = k.traits.includes('social') ? 70 : 40;
  s.certs = k.traits.includes('educated') ? { degree: true } : {};
  s.edu = { course: null, done: 0 };
  s.schedule = 'trader';
  s.dynasty.inherit = netWorth(s);
  s.moments.push({ kind: 'torch', id: String(i) });
  msg(s, 'good', `${k.name} takes over. Generation ${s.dynasty.gen} begins.`);
  if (!forced) s.today.notes.push(`Handed off to ${k.name}`);
  return null;
}

/**
 * Daily checks for the run-ending rules (DESIGN §13.2). Returns an ending id or ''.
 * Weekly (Mondays): insolvency. Daily: margin wipe timer. Rent misses are counted in day.js.
 * @param {State} s
 */
export function riskCheck(s) {
  const r = s.risk;
  const d = dateOf(s.day);
  const net = netWorth(s);
  if (d.weekday === 0) {
    if (net < -cpx(s, T.INSOLVENT_NW)) {
      r.insolvent++;
      if (r.insolvent >= T.INSOLVENT_WEEKS) return 'insolvent';
      if (r.insolvent >= T.INSOLVENT_WEEKS - 2) msg(s, 'bad', `Debt danger: net worth under −${fmtUsd(cpx(s, T.INSOLVENT_NW))}. ${T.INSOLVENT_WEEKS - r.insolvent} week${T.INSOLVENT_WEEKS - r.insolvent === 1 ? '' : 's'} left.`);
    } else r.insolvent = 0;
  }
  const eq = equity(s);
  if (eq < -cpx(s, T.WIPE_EQUITY)) {
    // Cover from the bank and savings if you can.
    const need = -eq;
    if (s.bank + s.fin.savings >= need) {
      const fromBank = Math.min(s.bank, need);
      s.bank -= fromBank;
      s.fin.savings -= need - fromBank;
      s.cash += need;
      msg(s, 'bad', `Your broker account was ${fmtUsd(need)} in the red. Covered from your bank.`);
      r.wipe = -1;
    } else {
      if (r.wipe < 0) { r.wipe = s.day; msg(s, 'bad', 'Your broker account is deep in the red. Cover it within a week or the run ends.'); }
      if (s.day - r.wipe >= 7) return 'margin';
    }
  } else r.wipe = -1;
  return '';
}

/** Missed rent: evicted on the second miss within 6 months while short on cash. @param {State} s */
export function missedRent(s) {
  const r = s.risk;
  r.misses = r.misses.filter((x) => x > s.day - 182);
  r.misses.push(s.day);
  const liquid = s.bank + s.fin.savings + Math.max(0, s.cash);
  if (r.misses.length >= 2 && liquid < rentOf(s)) return 'evicted';
  return '';
}

/** Legacy points at the end of a run (DESIGN §13.3). @param {State} s @param {string} reason */
export function legacyPoints(s, reason) {
  const peak = Math.max(1, s.dynasty.peak / cpi(s));
  const wealth = Math.max(0, 3 * Math.floor(Math.log10(peak / 100000)));
  return wealth + Object.keys(s.prog.dreams).length + 5 * s.dynasty.gen + (reason === 'retired' ? 5 : 0);
}

/** Starting perks bought with legacy points. @param {State} s @param {Record<string, number>} perks */
export function applyPerks(s, perks) {
  s.perks = { ...perks };
  s.bank += (perks.cash || 0) * 100000;
  s.prog.points += perks.points || 0;
  s.fin.credit = Math.min(850, s.fin.credit + 10 * (perks.name || 0));
  s.prog.repBase += perks.name || 0;
}

/** Heir trait effects that other systems read. */
export const traitMult = {
  /** Stress from losses and work. @param {State} s */
  stress: (s) => (hasTrait(s, 'calm') ? 0.9 : 1),
  /** Loss stress only. @param {State} s */
  loss: (s) => (hasTrait(s, 'careful') ? 0.8 : 1),
};


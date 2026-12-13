// @ts-check
/** The day machine: morning → market → evening → summary → next morning. */
import { T } from './tuning.js';
import { dateOf, isTradingDay } from './clock.js';
import { regimeStep, openDay, marketTick, closeDay, offHoursStep } from './market.js';
import { overnightNews, rollTickNews } from './news.js';
import { checkOrders, cancelAll, marginCheck, chargeFinancing, settleFutures } from './orders.js';
import { expireOptions } from './options.js';
import { trackAlerts } from './alerts.js';
import { payDividends, listingDay, ipoDay } from './corporate.js';
import { crisisDay, crisisNight, worldEvents, worldMonth, worldTick } from './world.js';
import { equity, netWorth, pendingTransfers } from './portfolio.js';
import { rollEvent } from './events.js';
import { progressDay, newTradingWeek, closeTradingDay, checkDreams, updateRep } from './progression.js';
import {
  clamp, msg, payBill, rentOf, housingOf, foodOf, defaultSchedule, warn, fmtUsd,
  clampE, clampS, sMax, sickDays, thrift, sharing, luxMood, luxMonth, feedWeek,
} from './life.js';
import { cpx } from './progression.js';
import { afterWork, payday, eveningSlots } from './career.js';
import { monthly, creditAdd } from './finance.js';
import { playWeek, habitDecay } from './gamble.js';
import { nightly, monthlyPartner, partnerSup } from './people.js';
import { empireDay, empireWeek, empireMonth } from './empire.js';
import { catTick, catDay, catWeek, catMonth } from './cat.js';
import { stakesClose, stakesQuarter, privatesMonth, fundClose, fundWeek, fundMonth } from './capital.js';
import { familyDay, familyMonth, rentRescue, riskCheck, missedRent, legacyPoints, ageOf, kidAge, handoff, traitMult } from './family.js';

/** @typedef {import('./state.js').State} State */

/** Fake past sessions so charts have history on day one. @param {State} s @param {number} days */
export function pregenHistory(s, days) {
  for (let i = 0; i < days; i++) {
    s.tradingDay++;
    regimeStep(s);
    overnightNews(s);
    openDay(s);
    for (let t = 0; t < T.MARKET_TICKS; t++) {
      s.tick = t;
      rollTickNews(s);
      marketTick(s);
    }
    s.tick = 0;
    closeDay(s);
    // Crypto and futures: the weeknight step, plus a weekend after every fifth day.
    offHoursStep(s, true);
    if (i % 5 === 4) { offHoursStep(s, false); offHoursStep(s, false); }
  }
  s.news = [];
  s.scheduled = [];
}

/** @param {State} s */
const statSnap = (s) => ({ energy: s.life.energy, stress: s.life.stress, health: s.life.health, mood: s.life.mood });

/** @param {State} s @param {string} reason */
export function endRun(s, reason) {
  const net = netWorth(s);
  s.dynasty.peak = Math.max(s.dynasty.peak, net);
  s.over = {
    reason, day: s.day, net, lp: legacyPoints(s, reason), gen: s.dynasty.gen, peak: s.dynasty.peak,
    dreams: Object.keys(s.prog.dreams).length, age: ageOf(s), cats: [...(s.dynasty.cats || []), ...(s.cat ? [s.cat.name] : [])],
  };
  s.phase = 'over';
  s.orders = [];
}

/** Start of a calendar day: bills, paychecks, news, gaps. @param {State} s */
export function beginDay(s) {
  const d = dateOf(s.day);
  const l = s.life;
  for (const t of s.transfers) { if (t.to === 'bank') s.bank += t.amt; else s.cash += t.amt; }
  s.transfers = [];
  familyDay(s);
  empireDay(s);
  catDay(s);
  s.today = {
    startNet: netWorth(s), eq0: equity(s), xferOut: 0, pnl: 0, bills: [], income: [], trades: 0, realized: 0, gamble: 0,
    stats0: statSnap(s), notes: [], xp: 0,
  };
  progressDay(s);
  if (d.dom === 15 && d.month % 3 === 2) payDividends(s);

  const j = l.job;
  if (j && j.sickYear !== d.year) { j.sickYear = d.year; j.sickUsed = 0; }
  if (d.weekday === 0) feedWeek(s);
  // Past 50, health slips 2 points a year.
  if (d.doy === 0 && d.year > 1 && ageOf(s) > 50) l.health = clamp(l.health - 2);
  // Forced handoff at 75: the eldest kid of age takes over; no heir ends the run ("Retired").
  if (ageOf(s) >= T.FORCED_AGE) {
    const heir = s.family.kids.map((k, i) => ({ k, i })).filter(({ k }) => kidAge(s, k) >= T.HEIR_AGE).sort((a, b) => a.k.born - b.k.born)[0];
    if (!heir) { endRun(s, 'retired'); return; }
    handoff(s, heir.i, true);
  }
  if (j && d.weekday === 5 && Math.floor(s.day / 7) % 2 === 1) payday(s);
  if (d.weekday === 5) { playWeek(s); empireWeek(s); fundWeek(s); catWeek(s); }

  if (d.dom === 1) {
    worldMonth(s);
    const rent = rentOf(s);
    if (rent > 0) rentRescue(s, rent);
    if (rent <= 0) l.missedRent = 0;
    else if (s.bank >= rent) {
      payBill(s, rent, 'Rent');
      l.missedRent = 0;
    } else {
      l.missedRent++;
      l.stress = clampS(s, l.stress + 15);
      creditAdd(s, -60);
      msg(s, 'bad', `Missed rent (${fmtUsd(rent)})! Miss ${T.EVICT_MISSES} in a row and you're evicted.`);
      s.today.notes.push('Missed rent');
      if (missedRent(s)) { endRun(s, 'evicted'); return; }
    }
    payBill(s, Math.round(cpx(s, T.UTILITIES) * thrift(s)), 'Phone and utilities');
    monthly(s);
    luxMonth(s);
    monthlyPartner(s);
    familyMonth(s);
    empireMonth(s);
    catMonth(s);
    privatesMonth(s);
    fundMonth(s);
    if (d.month % 3 === 0) stakesQuarter(s);
    if (s.debt > 0) {
      const interest = Math.round(s.debt * T.DEBT_RATE);
      s.debt += interest;
      s.today.bills.push({ label: 'Credit card interest', amt: interest });
    }
  }
  if (d.doy === T.TAX_DOY && d.year >= 2) {
    const gains = s.realized[String(d.year - 1)] || 0;
    if (gains > 0) payBill(s, Math.round(gains * T.TAX_RATE), `Tax on year ${d.year - 1} trading gains`);
  }
  const end = riskCheck(s);
  if (end) { endRun(s, end); return; }
  if (s.debt > 0 && d.weekday === 0) msg(s, 'bad', `You owe ${fmtUsd(s.debt)} on your credit card (2% a month). Pay it on the Money tab.`);
  if (l.upgrades.coffee) l.energy = clampE(s, l.energy + 8);

  if (isTradingDay(s.day)) {
    const week = Math.floor(s.day / 7);
    if (s.prog.wk.week !== week) { newTradingWeek(s, equity(s)); s.prog.wk.week = week; }
    s.tradingDay++;
    regimeStep(s);
    crisisDay(s);
    listingDay(s);
    worldEvents(s);
    overnightNews(s);
    openDay(s);
    ipoDay(s);
    s.schedule = defaultSchedule(s);
    s.life.vacation = false;
    s.tick = 0;
    s.phase = 'morning';
  } else {
    offHoursStep(s, false);
    marginCheck(s, true);
    s.schedule = defaultSchedule(s);
    startEvening(s, true);
  }
}

/** @param {State} s @param {boolean} weekend */
function startEvening(s, weekend) {
  s.phase = 'evening';
  const sick = s.life.hospital > 0;
  s.slots = sick ? 0 : eveningSlots(s, weekend);
  if (weekend) {
    s.life.saved = 0;
    // Repairs you do yourself (8 units or fewer) eat weekend time.
    const chores = Math.min(s.empire.chores, Math.max(0, s.slots - 1));
    if (chores) { s.slots -= chores; msg(s, 'info', `Fixing things at your rentals takes ${chores} weekend slot${chores > 1 ? 's' : ''}.`); }
    s.empire.chores = 0;
  }
  if (sick) s.pendingEvent = null;
  else rollEvent(s, weekend);
}

/** Morning → market. @param {State} s */
export function openMarket(s) {
  const j = s.life.job;
  // A day at home rests you, so being too sick to work heals instead of spiraling.
  if (s.schedule === 'sick') s.life.health = clamp(s.life.health + T.SICK_HEAL);
  if (s.schedule === 'sick' && j) {
    j.sickUsed++;
    if (j.sickUsed > sickDays(s)) warn(s, 'Too many sick days.');
  }
  s.tick = 0;
  s.phase = 'market';
}

/** One market minute. @param {State} s */
export function advanceTick(s) {
  if (s.phase !== 'market') return;
  trackAlerts(s);
  rollTickNews(s);
  worldTick(s);
  marketTick(s);
  checkOrders(s);
  marginCheck(s);
  catTick(s);
  s.tick++;
  if (s.tick >= T.MARKET_TICKS) closeMarket(s);
}

/** @param {State} s */
function closeMarket(s) {
  cancelAll(s, 'at the close');
  expireOptions(s);
  closeDay(s);
  settleFutures(s);
  chargeFinancing(s);
  afterWork(s);
  const l = s.life;
  const pnl = equity(s) - s.today.eq0 + s.today.xferOut;
  s.today.pnl = pnl;
  closeTradingDay(s, pnl);
  stakesClose(s);
  fundClose(s);
  checkDreams(s, netWorth(s));
  const base = Math.max(netWorth(s), 100000);
  if (pnl < 0) {
    // Steady Hands (NV1): −20%. Diamond Hands (NV10): the open-loser part −50%. Ice Veins (NV22): never past 80.
    const closed = Math.min(1, Math.max(0, -s.today.realized / -pnl));
    const mult = (s.nodes.NV1 ? 0.8 : 1) * (s.nodes.NV10 ? closed + (1 - closed) * 0.5 : 1) * traitMult.stress(s) * traitMult.loss(s);
    const add = Math.min(T.LOSS_STRESS_CAP, (T.LOSS_STRESS * -pnl * mult) / base);
    l.stress = clampS(s, s.nodes.NV22 ? Math.max(l.stress, Math.min(80, l.stress + add)) : l.stress + add);
    l.mood = clamp(l.mood - Math.min(10, (100 * -pnl) / base));
  } else if (pnl > 0) {
    l.stress = clampS(s, l.stress - Math.min(T.GAIN_RELIEF_CAP, (T.GAIN_RELIEF * pnl) / base));
    l.mood = clamp(l.mood + Math.min(8, (60 * pnl) / base));
  }
  // The weeknight: crypto and futures keep moving (DESIGN §2.3).
  offHoursStep(s, true);
  // All In (NV21) protection ends at the close.
  if (s.allIn) s.allIn.day = -1;
  marginCheck(s, true);
  startEvening(s, false);
}

/** Evening → summary. Returns an error or null. @param {State} s */
export function sleep(s) {
  if (s.phase !== 'evening') return 'Not bedtime yet';
  if (s.pendingEvent) return 'Answer the event first';
  const l = s.life;
  const h = housingOf(s);
  const f = foodOf(s);
  payBill(s, Math.round(cpx(s, f.cost) * thrift(s)), 'Food');

  if (l.stress >= sMax(s)) {
    l.hospital = T.HOSPITAL_DAYS;
    l.stress = T.BURNOUT_RESET;
    l.burnouts.push(s.day);
    payBill(s, cpx(s, T.HOSPITAL_BILL), 'Hospital');
    msg(s, 'bad', `Burnout! ${T.HOSPITAL_DAYS} days in hospital.`);
    s.today.notes.push('Burned out');
  }

  l.health = clamp(l.health + f.health - (l.energy < 10 ? 1 : 0));
  // Sleep (DESIGN §11.1): energy back to 55 + home bonus + partner 5 − stress/5 (+ food); half the gain when sick.
  const target = T.SLEEP_BASE + h.sleep + T.SLEEP_PARTNER * partnerSup(s) - l.stress / 5 + f.energy;
  if (target > l.energy) l.energy = clampE(s, l.energy + (target - l.energy) * (l.health < T.SICK_HEALTH ? 0.5 : 1));
  l.stress = clampS(s, l.stress - T.SLEEP_CALM + h.stress - Math.max(0, (l.stress - T.STRESS_FLOOR) * T.STRESS_DECAY));
  if (s.debt > 0) l.stress = clampS(s, l.stress + 3);
  if (l.mood < 20) l.stress = clampS(s, l.stress + 3);
  const moodAim = Math.min(100, h.mood + luxMood(s)) + (s.nodes.CH5 ? 5 : 0) + 5 * partnerSup(s)
    - (s.dynasty.traits.includes('restless') ? 5 : 0) - (s.day < s.family.grief ? 40 : 0);
  l.mood = clamp(l.mood + (moodAim - l.mood) * T.MOOD_DRIFT - (l.stress > 70 ? 3 : 0));
  if (l.hospital > 0 && !s.today.notes.includes('Burned out')) l.hospital--;
  nightly(s);
  habitDecay(s);
  crisisNight(s);

  const net = netWorth(s);
  s.dynasty.peak = Math.max(s.dynasty.peak, net);
  if (s.dynasty.gen > 1 && net >= s.dynasty.inherit + cpx(s, 100000000)) s.flags.heirMillion = true;
  s.history.push(net);
  if (s.history.length > T.HISTORY_CAP) s.history.shift();
  updateRep(s, net);
  checkDreams(s, net);
  s.summary = {
    day: s.day, pnl: s.today.pnl, realized: s.today.realized, trades: s.today.trades,
    bills: s.today.bills, income: s.today.income, notes: s.today.notes,
    net, change: net - s.today.startNet, stats0: s.today.stats0, stats1: statSnap(s),
  };
  s.phase = 'summary';
  return null;
}


/** Summary → next day. @param {State} s */
export function nextDay(s) {
  if (s.phase !== 'summary') return 'Not yet';
  s.day++;
  beginDay(s);
  // Saturday and Sunday resolve together (DESIGN §11.4): Sunday runs its bills and night on its own.
  if (dateOf(s.day).weekday === 6 && s.phase === 'evening') {
    s.slots = 0;
    s.pendingEvent = null;
    sleep(s);
    if (s.phase === 'summary') { s.day++; beginDay(s); }
  }
  return null;
}

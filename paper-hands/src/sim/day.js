// @ts-check
/** The day machine: morning → market → evening → summary → next morning. */
import { T } from './tuning.js';
import { dateOf, isTradingDay } from './clock.js';
import { regimeStep, openDay, marketTick, closeDay } from './market.js';
import { overnightNews, rollTickNews } from './news.js';
import { checkOrders, cancelAll, marginCheck, chargeFinancing } from './orders.js';
import { expireOptions } from './options.js';
import { trackAlerts } from './alerts.js';
import { equity, netWorth, pendingTransfers } from './portfolio.js';
import { rollEvent } from './events.js';
import { MILESTONES } from './progression.js';
import {
  clamp, msg, payBill, rentOf, housingOf, foodOf, defaultSchedule, warn, fmtUsd,
} from './life.js';
import { afterWork, payday, eveningSlots, careerOf } from './career.js';
import { monthly, creditAdd } from './finance.js';
import { playWeek, habitDecay } from './gamble.js';
import { nightly, monthlyPartner } from './people.js';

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
  }
  s.news = [];
  s.scheduled = [];
}

/** @param {State} s */
const statSnap = (s) => ({ energy: s.life.energy, stress: s.life.stress, health: s.life.health, mood: s.life.mood });

/** @param {State} s @param {string} reason */
export function endRun(s, reason) {
  s.over = { reason, day: s.day, net: netWorth(s) };
  s.phase = 'over';
  s.orders = [];
}

/** Start of a calendar day: bills, paychecks, news, gaps. @param {State} s */
export function beginDay(s) {
  if (s.day >= T.RUN_DAYS) { endRun(s, 'done'); return; }
  const d = dateOf(s.day);
  const l = s.life;
  for (const t of s.transfers) { if (t.to === 'bank') s.bank += t.amt; else s.cash += t.amt; }
  s.transfers = [];
  s.today = {
    startNet: netWorth(s), eq0: equity(s), xferOut: 0, pnl: 0, bills: [], income: [], trades: 0, realized: 0, gamble: 0,
    stats0: statSnap(s), notes: [],
  };
  l.tradeXpToday = 0;

  const j = l.job;
  if (j && j.sickYear !== d.year) { j.sickYear = d.year; j.sickUsed = 0; }
  if (j && d.weekday === 5 && Math.floor(s.day / 7) % 2 === 1) payday(s);
  if (d.weekday === 5) playWeek(s);

  if (d.dom === 1) {
    const rent = rentOf(s);
    if (rent <= 0) l.missedRent = 0;
    else if (s.bank >= rent) {
      payBill(s, rent, 'Rent');
      l.missedRent = 0;
    } else {
      l.missedRent++;
      l.stress = clamp(l.stress + 15);
      creditAdd(s, -60);
      msg(s, 'bad', `Missed rent (${fmtUsd(rent)})! Miss ${T.EVICT_MISSES} in a row and you're evicted.`);
      s.today.notes.push('Missed rent');
      if (l.missedRent >= T.EVICT_MISSES) { endRun(s, 'evicted'); return; }
    }
    payBill(s, T.UTILITIES, 'Phone and utilities');
    monthly(s);
    monthlyPartner(s);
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
  if (s.debt > T.BANKRUPT_DEBT && s.bank + s.fin.savings + equity(s) + pendingTransfers(s) < s.debt) { endRun(s, 'bankrupt'); return; }
  if (s.debt > 0 && d.weekday === 0) msg(s, 'bad', `You owe ${fmtUsd(s.debt)} on your credit card (2% a month). Pay it on the Money tab.`);
  if (l.upgrades.coffee) l.energy = clamp(l.energy + 8);

  if (isTradingDay(s.day)) {
    s.tradingDay++;
    regimeStep(s);
    overnightNews(s);
    openDay(s);
    s.schedule = defaultSchedule(s);
    s.tick = 0;
    s.phase = 'morning';
  } else {
    s.schedule = defaultSchedule(s);
    startEvening(s, true);
  }
}

/** @param {State} s @param {boolean} weekend */
function startEvening(s, weekend) {
  s.phase = 'evening';
  const sick = s.life.hospital > 0;
  s.slots = sick ? 0 : eveningSlots(s, weekend);
  if (sick) s.pendingEvent = null;
  else rollEvent(s, weekend);
}

/** Morning → market. @param {State} s */
export function openMarket(s) {
  const j = s.life.job;
  if (s.schedule === 'sick' && j) {
    j.sickUsed++;
    if (j.sickUsed > T.SICK_DAYS) warn(s, 'Too many sick days.');
  }
  s.tick = 0;
  s.phase = 'market';
}

/** One market minute. @param {State} s */
export function advanceTick(s) {
  if (s.phase !== 'market') return;
  trackAlerts(s);
  rollTickNews(s);
  marketTick(s);
  checkOrders(s);
  marginCheck(s);
  s.tick++;
  if (s.tick >= T.MARKET_TICKS) closeMarket(s);
}

/** @param {State} s */
function closeMarket(s) {
  cancelAll(s, 'at the close');
  expireOptions(s);
  closeDay(s);
  chargeFinancing(s);
  afterWork(s);
  const l = s.life;
  const pnl = equity(s) - s.today.eq0 + s.today.xferOut;
  s.today.pnl = pnl;
  const base = Math.max(netWorth(s), 100000);
  if (pnl < 0) {
    l.stress = clamp(l.stress + Math.min(T.LOSS_STRESS_CAP, (T.LOSS_STRESS * -pnl) / base));
    l.mood = clamp(l.mood - Math.min(10, (100 * -pnl) / base));
  } else if (pnl > 0) {
    l.stress = clamp(l.stress - Math.min(T.GAIN_RELIEF_CAP, (T.GAIN_RELIEF * pnl) / base));
    l.mood = clamp(l.mood + Math.min(8, (60 * pnl) / base));
  }
  startEvening(s, false);
}

/** Evening → summary. Returns an error or null. @param {State} s */
export function sleep(s) {
  if (s.phase !== 'evening') return 'Not bedtime yet';
  if (s.pendingEvent) return 'Answer the event first';
  const l = s.life;
  const h = housingOf(s);
  const f = foodOf(s);
  payBill(s, f.cost, 'Food');

  if (l.stress >= 100) {
    l.hospital = T.HOSPITAL_DAYS;
    l.stress = T.BURNOUT_RESET;
    l.burnouts.push(s.day);
    payBill(s, T.HOSPITAL_BILL, 'Hospital');
    msg(s, 'bad', `Burnout! ${T.HOSPITAL_DAYS} days in hospital.`);
    s.today.notes.push('Burned out');
    const recent = l.burnouts.filter((d) => d > s.day - 365);
    if (recent.length >= T.BURNOUT_LIMIT) { endRun(s, 'burnout'); return null; }
  }

  l.health = clamp(l.health + f.health - (l.energy < 10 ? 1 : 0));
  const rest = (h.sleep + f.energy) * (l.health < 30 ? 0.5 : 1);
  l.energy = clamp(l.energy + rest);
  l.stress = clamp(l.stress - h.calm - Math.max(0, (l.stress - T.STRESS_FLOOR) * T.STRESS_DECAY));
  if (s.debt > 0) l.stress = clamp(l.stress + 3);
  if (l.mood < 20) l.stress = clamp(l.stress + 3);
  l.mood = clamp(l.mood + (h.mood - l.mood) * T.MOOD_DRIFT - (l.stress > 70 ? 3 : 0));
  if (l.hospital > 0 && !s.today.notes.includes('Burned out')) l.hospital--;
  nightly(s);
  habitDecay(s);

  const net = netWorth(s);
  s.history.push(net);
  if (s.history.length > T.HISTORY_CAP) s.history.shift();
  checkMilestones(s, net);
  s.summary = {
    day: s.day, pnl: s.today.pnl, realized: s.today.realized, trades: s.today.trades,
    bills: s.today.bills, income: s.today.income, notes: s.today.notes,
    net, change: net - s.today.startNet, stats0: s.today.stats0, stats1: statSnap(s),
  };
  s.phase = 'summary';
  return null;
}

/** @param {State} s @param {number} net */
function checkMilestones(s, net) {
  /** @param {string} id */
  const hit = (id) => {
    if (s.milestones[id] !== undefined) return;
    s.milestones[id] = s.day;
    const m = MILESTONES.find((x) => x.id === id);
    msg(s, 'good', `Milestone: ${m ? m.label : id}`);
    s.today.notes.push(`Milestone: ${m ? m.label : id}`);
  };
  if (s.today.pnl >= 10000) hit('first100');
  if (net >= 1000000) hit('net10k');
  if (net >= 10000000) hit('net100k');
  if (net >= 100000000) hit('net1m');
  if (s.day === 364 && net > T.START_BANK + T.START_BROKER) hit('year1');
  if (s.life.quit) hit('quit');
  if (s.life.housing === 'loft' || s.life.housing === 'house' || s.fin.home) hit('loft');
  if (s.fin.homes.length) hit('homeowner');
  if (s.social.partner?.stage === 'married') hit('married');
  if (s.fin.biz.length) hit('boss');
  const c = careerOf(s);
  if (c && s.life.job && s.life.job.level === c.levels.length - 1) hit('topjob');
  if (s.today.gamble >= 1000000) hit('jackpot');
}

/** Summary → next day. @param {State} s */
export function nextDay(s) {
  if (s.phase !== 'summary') return 'Not yet';
  s.day++;
  beginDay(s);
  return null;
}

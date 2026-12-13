// @ts-check
/** Fictional calendar. Day 0 is Monday, Jan 4 of year 1. No leap years. */

const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const START_DOY = 3;
/** [month, day of month] market holidays. */
const HOLIDAYS = [[0, 1], [6, 4], [11, 25]];

/**
 * @param {number} day
 * @returns {{year:number, month:number, dom:number, doy:number, weekday:number}}
 */
export function dateOf(day) {
  const abs = day + START_DOY;
  const year = Math.floor(abs / 365) + 1;
  const doy = abs % 365;
  let rest = doy;
  let month = 0;
  while (rest >= MONTH_DAYS[month]) { rest -= MONTH_DAYS[month]; month++; }
  return { year, month, dom: rest + 1, doy, weekday: day % 7 };
}

/** @param {number} day */
export function isTradingDay(day) {
  const d = dateOf(day);
  if (d.weekday >= 5) return false;
  return !HOLIDAYS.some(([m, dd]) => m === d.month && dd === d.dom);
}

/** "Mon, Jan 4" @param {number} day */
export function fmtDate(day) {
  const d = dateOf(day);
  return `${WEEKDAYS[d.weekday]}, ${MONTHS[d.month]} ${d.dom}`;
}

/** Market tick to "10:45" (1 tick = 5 minutes). @param {number} tick */
export function tickTime(tick) {
  const mins = 9 * 60 + 30 + tick * 5;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h}:${m < 10 ? '0' : ''}${m}`;
}

/**
 * Trading days from `day` (exclusive) until `n` trading days have passed. Returns the day index.
 * @param {number} day
 * @param {number} n
 */
export function addTradingDays(day, n) {
  let d = day;
  let left = n;
  while (left > 0) { d++; if (isTradingDay(d)) left--; }
  return d;
}

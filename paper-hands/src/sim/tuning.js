// @ts-check
/**
 * Every balance constant lives here.
 * Money is int cents. Time is ticks (1 tick = 1 game minute; the market is 390 ticks).
 * Life stats (energy, stress, health, mood) run 0-100.
 */
export const T = {
  // Run
  RUN_DAYS: 365 * 5,
  START_AGE: 22,
  START_BANK: 80000,
  START_BROKER: 120000,
  HISTORY_DAYS: 60,
  D1_CAP: 260,
  NEWS_CAP: 120,
  HISTORY_CAP: 2000,

  // Session
  MARKET_TICKS: 390,
  LUNCH_START: 150,
  LUNCH_END: 210,
  PART_END: 150,
  WEEKDAY_SLOTS: 3,
  WEEKEND_SLOTS: 6,

  // Market model (per tick, log returns)
  VOL_MULT: 1.5,
  MKT_SIGMA: 0.00035,
  SECTOR_SIGMA: 0.00035,
  MKT_PERM: 0.85,
  SECTOR_PERM: 0.5,
  KAPPA: 0.00025,
  GAP_SIGMA: 0.004,
  SHOCK_RATE: 0.12,
  /** @type {Record<string, {vol:number, drift:number, spread:number, next:Record<string, number>}>} */
  REGIME: {
    calm: { vol: 0.8, drift: 0.0000015, spread: 1, next: { normal: 0.07 } },
    normal: { vol: 1.1, drift: 0, spread: 1.2, next: { calm: 0.06, panic: 0.015 } },
    panic: { vol: 2.3, drift: -0.000015, spread: 2.5, next: { normal: 0.2 } },
  },

  // News
  NEWS_PER_DAY: 2.4,
  MACRO_PER_DAY: 0.3,
  NEWS_SIGMA: 0.035,
  MACRO_SIGMA: 0.012,
  NEWS_PERM: 0.65,
  OVERNIGHT_NEWS: 1.2,
  EARN_EVERY: 63,
  EARN_SIGMA: 0.06,
  EARN_BIAS: 0.006,
  NEWS_DELAY: 12,
  NEWS_DELAY_PER_SKILL: 1.5,
  PHONE_DELAY_CUT: 4,
  TIP_SIGMA: 0.07,

  // Trading
  SLIP_DEPTH: 0.1,
  SLIP_CAP: 5,
  MARGIN_INIT: 2,
  MAINT_LONG: 0.25,
  MAINT_SHORT: 0.3,
  MARGIN_GRACE: 15,
  MARGIN_RATE: 0.08,
  BORROW_RATE: 0.04,
  MARGIN_MIN_EQUITY: 500000,
  TAX_RATE: 0.25,
  TAX_DOY: 104,

  // Job
  PAY_MONTHLY: [210000, 235000, 262000, 292000, 325000],
  JOB_TITLES: ['Office assistant', 'Junior analyst', 'Analyst', 'Senior analyst', 'Team lead'],
  RAISE_DAYS: 126,
  WARN_LIMIT: 3,
  SNEAK_RISK: 0.15,
  SICK_DAYS: 5,
  HUNT_CHANCE: 0.3,

  // Life
  WORK_ENERGY: 30,
  PART_ENERGY: 22,
  HOME_ENERGY: 18,
  WORK_STRESS: 5,
  PART_STRESS: 3,
  TRADE_ENERGY: 1,
  TRADE_XP_CAP: 2,
  STRESS_DECAY: 0.06,
  STRESS_FLOOR: 15,
  LOSS_STRESS: 300,
  LOSS_STRESS_CAP: 25,
  GAIN_RELIEF: 100,
  GAIN_RELIEF_CAP: 8,
  MOOD_DRIFT: 0.1,
  TILT_ENERGY: 20,
  UTILITIES: 22000,
  DEBT_RATE: 0.02,
  BANKRUPT_DEBT: 2000000,
  EVICT_MISSES: 2,
  HOSPITAL_DAYS: 3,
  HOSPITAL_BILL: 150000,
  BURNOUT_RESET: 60,
  BURNOUT_LIMIT: 3,
  EVENT_CHANCE: 0.2,
  EVENT_CHANCE_WEEKEND: 0.3,
  EVENT_COOLDOWN: 42,
  SKILL_XP: [0, 30, 80, 160, 280, 450, 700, 1000, 1400, 1900, 2500],
};

// @ts-check
/**
 * Every balance constant lives here.
 * Money is int cents. Time is ticks (1 tick = 5 game minutes; the market is 78 ticks).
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

  // Session (1 tick = 5 game minutes; the market is 09:30-16:00 = 78 ticks)
  TICK_MIN: 5,
  MARKET_TICKS: 78,
  LUNCH_START: 30,
  LUNCH_END: 42,
  PART_END: 30,
  WEEKDAY_SLOTS: 3,
  WEEKEND_SLOTS: 6,

  // Market model (per tick, log). See DESIGN §3.
  MKT_SIGMA: 0.00394,
  SECTOR_SIGMA: 0.0022,
  MKT_PERM: 0.3,
  SECTOR_PERM: 0.5,
  GAP_MKT: 0.0158,
  SHOCK_RATE: 0.2,
  /**
   * Volatility classes. sF: permanent noise, sD: temporary noise, sM: flow (trend) noise, all per tick.
   * kappa: pull of price back to true value per tick. rho: flow persistence. gap: overnight idio gap (σ).
   * bps: half-spread. vol: shares per tick. news/earn: shock size (σ, log). perm: share of a news move that sticks.
   * si: baseline short interest (share of shares sold short).
   * @type {Record<string, {sF:number, sD:number, sM:number, kappa:number, rho:number, gap:number, bps:number, vol:number, news:number, earn:number, perm:number, si:number}>}
   */
  CLASS: {
    index: { sF: 0.0004, sD: 0.0004, sM: 0.00005, kappa: 0.010, rho: 0.90, gap: 0.004, bps: 2, vol: 400000, news: 0, earn: 0, perm: 0.65, si: 0.01 },
    blue: { sF: 0.00358, sD: 0.00358, sM: 0.000358, kappa: 0.012, rho: 0.92, gap: 0.015, bps: 4, vol: 90000, news: 0.06, earn: 0.08, perm: 0.65, si: 0.04 },
    growth: { sF: 0.00584, sD: 0.00584, sM: 0.000649, kappa: 0.012, rho: 0.93, gap: 0.025, bps: 8, vol: 60000, news: 0.10, earn: 0.14, perm: 0.65, si: 0.07 },
    small: { sF: 0.00832, sD: 0.00832, sM: 0.00102, kappa: 0.010, rho: 0.94, gap: 0.04, bps: 20, vol: 45000, news: 0.15, earn: 0.2, perm: 0.65, si: 0.12 },
    penny: { sF: 0.00764, sD: 0.0109, sM: 0.00131, kappa: 0.006, rho: 0.95, gap: 0.07, bps: 45, vol: 300000, news: 0.16, earn: 0, perm: 0.7, si: 0.15 },
    coin: { sF: 0.00584, sD: 0.0055, sM: 0.000825, kappa: 0.004, rho: 0.95, gap: 0.05, bps: 30, vol: 20000, news: 0.15, earn: 0, perm: 0.8, si: 0.06 },
    fut: { sF: 0.00445, sD: 0.00445, sM: 0.000445, kappa: 0.008, rho: 0.93, gap: 0.02, bps: 3, vol: 30000, news: 0, earn: 0, perm: 0.9, si: 0 },
  },
  /** Median absolute daily move targets per class (DESIGN §3.3). tools/tune_vol.mjs fits CLASS to these. */
  CLASS_TARGET: { index: 0.025, blue: 0.045, growth: 0.07, small: 0.105, penny: 0.15, coin: 0.125, fut: 0.045 },
  /** @type {Record<string, {vol:number, drift:number, spread:number, next:Record<string, number>}>} */
  REGIME: {
    calm: { vol: 0.8, drift: 0.00001, spread: 1, next: { normal: 0.07 } },
    normal: { vol: 1.0, drift: 0, spread: 1.2, next: { calm: 0.06, panic: 0.015 } },
    panic: { vol: 2.2, drift: -0.0001, spread: 2.5, next: { normal: 0.2 } },
  },

  // News
  NEWS_PER_DAY: 2.4,
  PENNY_NEWS_PER_DAY: 1.6,
  /** All coins together (0.8 a day each). */
  COIN_NEWS_PER_DAY: 2.4,
  MACRO_PER_DAY: 0.3,
  MACRO_SIGMA: 0.025,
  OVERNIGHT_NEWS: 1.2,
  EARN_EVERY: 63,
  EARN_BIAS: 0.006,
  /** Earnings surprise is decided this many trading days ahead; each of those days leaks EARN_LEAK of it into the true value (the run-up). */
  EARN_LEAD: 5,
  EARN_LEAK: 0.04,

  // Hype and short interest (DESIGN §3.6)
  HYPE_DECAY_HOUR: 0.97,
  HYPE_BASE_HOUR: 0.3,
  /** Hourly hype from a big move: HYPE_MOVE × (|z| − 1)², capped. z = hourly return / model hourly σ. */
  HYPE_MOVE: 4,
  HYPE_MOVE_CAP: 40,
  HYPE_FLOW: 3,
  HYPE_FLOW_CAP: 10,
  /** Good news: +HYPE_NEWS × I/σ_news. Bad news raises short interest by SI_NEWS × |I|. */
  HYPE_NEWS: 6,
  HYPE_NEWS_CAP: 30,
  SI_NEWS: 0.3,
  SI_NEWS_CAP: 0.08,
  SI_PULL_HOUR: 0.01,
  SI_NOISE_HOUR: 0.003,
  /** Hype above HYPE_PUSH_AT pushes flow: + HYPE_PUSH × σ_M × (H − 60)/40 per tick. */
  HYPE_PUSH_AT: 60,
  HYPE_PUSH: 0.15,
  /** Squeeze: SI > SQ_SI, H > SQ_H, up > SQ_RUN in 2 days → SQ_CHANCE per hour. */
  SQ_SI: 0.2,
  SQ_H: 75,
  SQ_RUN: 0.1,
  SQ_CHANCE: 0.25,
  /** Headline delay in ticks at level 0; −1 per NEWS_DELAY_LEVELS levels. */
  NEWS_DELAY: 12,
  NEWS_DELAY_LEVELS: 3,
  PHONE_DELAY_CUT: 4,
  TIP_SIGMA: 0.07,
  PENNY_SPLIT_BELOW: 25,

  // Trading
  SLIP_DEPTH: 0.1,
  SLIP_CAP: 5,
  /** Buying power = equity × leverage: 2×, 3× (NV11), 4× (NV16). */
  LEVERAGE: [2, 3, 4],
  MAINT_LONG: 0.25,
  MAINT_SHORT: 0.3,
  MARGIN_GRACE: 15,
  MARGIN_RATE: 0.08,
  /** Short borrow fee per year = BORROW_BASE + BORROW_SI × short interest (DESIGN §5.4). */
  BORROW_BASE: 0.02,
  BORROW_SI: 0.4,
  /** Shorts can't be opened above this short interest without Borrow Desk (NV7). */
  HTB_SI: 0.3,
  // Futures (DESIGN §5.6)
  FUT_LEV: 10,
  FUT_LEV_PRO: 15,
  /** Margin call when equity falls under this share of the futures margin (plus stock maintenance). */
  FUT_MAINT: 0.75,
  FUT_MIN_EQUITY: 2500000,
  // Penny busts, dividends, IPOs (DESIGN §5.2, §5.7)
  PENNY_BUST_YEAR: 0.15,
  IPO_PER_YEAR: 6,
  /** Trading days between the announcement and the first trade. */
  IPO_LEAD: 10,
  IPO_POP_MU: 0.15,
  IPO_POP_SD: 0.25,
  /** Allocation cap = IPO_CAP × 1.25^(reputation / 5); ×2 with CH12, ×3 with CH16. */
  IPO_CAP: 200000,
  IPO_MIN_REP: 10,

  // Crises (DESIGN §6.1). Phase lengths are trading days [min, max].
  CRISIS_GAP_DAYS: 130,
  CRISIS_START_WEEK: 1 / 52,
  CRISIS_LEN: { build: [20, 40], peak: [5, 10], crash: [5, 15], recovery: [40, 100] },
  CRISIS_BUILD_G: 0.6,
  /** Share of the crash's market drop won back over the recovery phase. */
  CRISIS_REC_SHARE: 1,
  CRISIS_REC_SEC_G: 0.15,
  CRISIS_SECTOR_DROP: [0.3, 0.6],
  CRISIS_MKT_DROP: [0.15, 0.3],
  CRISIS_PEAK_Z: 1.5,
  CRISIS_PEAK_H: 85,
  CRISIS_HYPE_DAY: 2,
  CRISIS_STRESS: 3,
  CRISIS_EXPOSURE: 0.5,
  CRISIS_LAYOFF: 0.1,
  CRISIS_HOME_DROP: [0.1, 0.25],
  CRISIS_XP: 1000,
  // Flash crash (§6.2).
  FLASH_DAY: 1 / 650,
  FLASH_DROP: [0.08, 0.12],
  FLASH_REC: [0.6, 0.8],
  FLASH_TICKS: 24,
  FLASH_REC_DAYS: 3,
  // World events (§6.3): per week.
  WORLD_EVENTS_WEEK: 0.8,
  // Inflation (§7.2).
  INFL_MU: 0.025,
  INFL_SD: 0.01,
  INFL_MAX: 0.08,
  // Eras (§7.3).
  ERA_YEARS: 10,
  ERA_HOT_G: 0.04,
  ERA_FADE_G: -0.03,
  // Living market (§7.1): regular stocks.
  LIST_MIN: 18,
  LIST_MAX: 22,
  DELIST_BELOW: 100,
  DELIST_DAYS: 20,
  MERGERS_PER_YEAR: 1.5,
  MERGER_PREM: [0.25, 0.4],
  MERGER_DAYS: [10, 20],
  MERGER_BREAK: 0.1,
  MARGIN_MIN_EQUITY: 500000,
  TAX_RATE: 0.25,
  TAX_DOY: 104,

  // Job (career ladders live in content/careers.js)
  WARN_LIMIT: 3,
  SICK_DAYS: 5,
  PROMO_PERF: 100,
  PROMO_DAYS: 80,

  // Options and penny stocks (the big swings)
  OPT_SKILL: 3,
  /** Options are priced around this share of the model's expected move, read with this noise. */
  OPT_FWD_W: 1,
  OPT_FWD_NOISE: 0.01,
  OPT_VOL_MARKUP: 1.1,
  /** Implied vol +8% for each class-typical move beyond the first in today's move, up to 1.5×. */
  OPT_MOVE_IV: 0.08,
  OPT_MOVE_IV_CAP: 1.5,
  OPT_SPREAD: 0.05,
  OPT_MIN_EDGE: 500,

  // Money
  SAVINGS_RATE: 0.04,
  BIZ_RESALE: 0.7,
  START_CREDIT: 680,

  // Gambling
  VIG: 0.06,
  HABIT_DECAY: 0.5,

  // People
  FRIEND_DECAY: 0.3,
  LOVE_DECAY: 0.4,
  WEDDING_SMALL: 500000,
  WEDDING_BIG: 2500000,
  PARTNER_INCOME: 500000,

  // Life
  WORK_ENERGY: 30,
  PART_ENERGY: 22,
  HOME_ENERGY: 18,
  WORK_STRESS: 5,
  PART_STRESS: 3,
  TRADE_ENERGY: 1,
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
  HOSPITAL_BILL: 200000,
  // Week budget (DESIGN §11.4): weeknights 1 slot, weekend 4 + saved (max 3) + 4 with no job, +2 on shift work.
  WEEKNIGHT_SLOTS: 1,
  WEEKEND_BASE: 4,
  SAVED_MAX: 3,
  WEEKEND_NO_JOB: 4,
  WEEKEND_SHIFT: 2,
  // Sleep: energy back to 55 + home bonus + partner 5 − stress/5; nightly calm 6, then the home adds its own stress.
  SLEEP_BASE: 55,
  SLEEP_PARTNER: 5,
  SLEEP_CALM: 6,
  SICK_HEALTH: 30,
  /** Health back from a day at home sick. */
  SICK_HEAL: 5,
  REHIRE_DAYS: 365,
  REHIRE_ODDS: 0.8,
  DONATE_MIN: 1000000,
  DONATE_QUARTER_CAP: 5,
  ART_DRIFT: 0.004,
  ART_VOL: 0.05,
  // Family (DESIGN §12), dynasty and endings (§13). Year-1 cents, × CPI.
  DAD_LOAN: 200000,
  KID_COST: 80000,
  KID_SCHOOL: 200000,
  PARENT_RETIRE: 100000,
  PARENT_CARE: 300000,
  PARENT_PREMIUM: 800000,
  SAM_INVEST_NW: 50000000,
  HANDOFF_AGE: 60,
  HEIR_AGE: 22,
  FORCED_AGE: 75,
  ESTATE_EXEMPT: 500000000,
  ESTATE_RATE: 0.4,
  INSOLVENT_NW: 2500000,
  INSOLVENT_WEEKS: 4,
  WIPE_EQUITY: 1000000,
  // Empire (DESIGN §14).
  /** A chain manager runs 3 locations and earns this share of their base profit (at least MANAGER_MIN). */
  MANAGER_SHARE: 0.35,
  MANAGER_MIN: 100000,
  CAT_ADOPT: 15000,
  CAT_FOOD: 6000,
  FUND_LEVEL: 25,
  FUND_NW: 100000000,
  FUND_SEED: 25000000,
  FUND_INFLOW: 5000000,
  FUND_MGMT: 0.02,
  TRADER_BASE: 8000000,
  TRADER_SKILL: 2500000,
  BURNOUT_RESET: 60,
  BURNOUT_LIMIT: 3,
  EVENT_CHANCE: 0.2,
  EVENT_CHANCE_WEEKEND: 0.3,
  EVENT_COOLDOWN: 42,

  // XP and levels (DESIGN §8)
  XP_REQ_BASE: 150,
  XP_REQ_EXP: 1.25,
  XP_TRADE: 400,
  XP_TRADE_MAXG: 0.5,
  XP_OPT: 200,
  XP_OPT_MAXG: 2,
  XP_LESSON: 40,
  XP_TRADE_CAP: 600,
  XP_LESSON_CAP: 40,
  /** Smallest closed position (cost) that earns trade XP: $100. */
  XP_MIN_BASIS: 10000,
  XP_WEEK_BASE: 50,
  XP_WEEK_MULT: 1000,
  XP_FIRST: 100,
  /** Respec: share of net worth, once per game year (DESIGN §19). */
  RESPEC_SHARE: 0.1,
  QUIT_RICH: 5000000,
};

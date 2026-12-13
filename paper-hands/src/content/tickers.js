// @ts-check
/** Fictional companies. All names are made up. Prices in cents. */

/**
 * @typedef {Object} TickerDef
 * @property {string} name
 * @property {string} sector
 * @property {number} px      starting price, cents
 * @property {number} beta    market factor loading
 * @property {number} gamma   sector factor loading
 * @property {number} sigma   idiosyncratic vol per tick
 * @property {number} growth  yearly fair-value growth (log). Penny stocks offset their volatility drag so the average return is about −20%/yr
 * @property {number} bps     base half-spread-ish, basis points of price
 * @property {number} vol     base shares per minute
 * @property {number} earnMult earnings surprise size (0 = no earnings)
 * @property {number} gap     overnight gap multiplier
 * @property {number} unlock  skill level needed to trade it
 * @property {number} earnOff earnings cycle offset, trading days
 * @property {number} kappa   pull toward fair value, × T.KAPPA
 * @property {number} perm    share of a news move that sticks (−1 = T.NEWS_PERM)
 */

export const SECTORS = ['tech', 'energy', 'retail', 'pharma', 'finance'];
/** Penny stocks: tiny, wild, no earnings, news can double or halve them. */
export const PENNY = 'penny';

/** @param {string} name @param {string} sector @param {number} px @param {Partial<TickerDef>} o @returns {TickerDef} */
const t = (name, sector, px, o) => ({
  name, sector, px, beta: 1, gamma: 1, sigma: 0.0008, growth: 0.07, bps: 6, vol: 15000,
  earnMult: 1, gap: 1, unlock: 0, earnOff: 0, kappa: 1, perm: -1, ...o,
});

/** @type {Record<string, TickerDef>} */
export const TICKERS = {
  BLIP: t('Blip Coin', 'coin', 320, { beta: 0.6, gamma: 0, sigma: 0.0034, growth: 0, bps: 25, vol: 3000, earnMult: 0, gap: 3, unlock: 6 }),
  BNKR: t('Bankrow Financial', 'finance', 5400, { beta: 1.1, sigma: 0.0007, growth: 0.07, bps: 5, vol: 20000, earnOff: 5 }),
  FIZZ: t('Fizzle Drinks', 'penny', 180, { beta: 0.8, gamma: 0, sigma: 0.0026, growth: -1.9, bps: 45, vol: 60000, earnMult: 0, gap: 3, unlock: 1, kappa: 0.2, perm: 1 }),
  GLOW: t('Glowbox Labs', 'penny', 240, { beta: 1, gamma: 0, sigma: 0.0028, growth: -2.1, bps: 40, vol: 50000, earnMult: 0, gap: 3, unlock: 1, kappa: 0.2, perm: 1 }),
  HYPR: t('Hypertrain Motors', 'penny', 420, { beta: 1.4, gamma: 0, sigma: 0.0024, growth: -1.9, bps: 35, vol: 45000, earnMult: 0, gap: 3, unlock: 1, kappa: 0.2, perm: 1 }),
  LUNA: t('Lunar Mining Co', 'penny', 90, { beta: 0.9, gamma: 0, sigma: 0.003, growth: -2.0, bps: 60, vol: 80000, earnMult: 0, gap: 3.5, unlock: 1, kappa: 0.2, perm: 1 }),
  BREW: t('Brewhaus Coffee', 'retail', 3800, { beta: 0.8, sigma: 0.0009, growth: 0.08, bps: 8, vol: 12000, earnOff: 11 }),
  CART: t('Cartwheel Stores', 'retail', 9100, { beta: 0.9, sigma: 0.0007, growth: 0.06, bps: 5, vol: 18000, earnOff: 17 }),
  HELX: t('Helix Bio', 'pharma', 2600, { beta: 0.7, sigma: 0.0016, growth: 0.1, bps: 14, vol: 8000, earnMult: 2.5, earnOff: 23 }),
  LOAN: t('Loamstone Credit', 'finance', 1700, { beta: 1.3, sigma: 0.0012, growth: 0.05, bps: 12, vol: 9000, earnOff: 29 }),
  MEDI: t('Medicore', 'pharma', 11800, { beta: 0.6, sigma: 0.0006, growth: 0.07, bps: 4, vol: 15000, earnOff: 35 }),
  MKT: t('Total Market Fund', 'index', 25000, { beta: 1, gamma: 0, sigma: 0.00012, growth: 0.07, bps: 1, vol: 60000, earnMult: 0 }),
  NOVA: t('Novasoft', 'tech', 18200, { beta: 1.2, sigma: 0.0008, growth: 0.12, bps: 3, vol: 30000, earnOff: 41 }),
  PIXL: t('Pixelforge', 'tech', 4700, { beta: 1.3, sigma: 0.0011, growth: 0.1, bps: 7, vol: 14000, earnOff: 47 }),
  QBIT: t('Qubitline', 'tech', 1400, { beta: 1.6, sigma: 0.0019, growth: 0.15, bps: 15, vol: 9000, earnOff: 53 }),
  SUNR: t('Sunreach Power', 'energy', 2200, { beta: 1.1, sigma: 0.0013, growth: 0.09, bps: 10, vol: 10000, earnOff: 59 }),
  VOLT: t('Voltaic Grid', 'energy', 6300, { beta: 0.8, sigma: 0.0007, growth: 0.05, bps: 5, vol: 16000, earnOff: 2 }),
  ZIPP: t('Zippy Delivery', 'retail', 900, { beta: 1.5, sigma: 0.0022, growth: 0.04, bps: 18, vol: 7000, earnOff: 8 }),
};

/** Sorted ids: always iterate in this order. */
export const TICKER_IDS = Object.keys(TICKERS).sort();

/** Ids that get company news and earnings. */
export const STOCK_IDS = TICKER_IDS.filter((id) => SECTORS.includes(TICKERS[id].sector));

/** Penny stock ids. */
export const PENNY_IDS = TICKER_IDS.filter((id) => TICKERS[id].sector === PENNY);

/** Tickers with weekly options: regular stocks and the index fund. */
export const OPTION_IDS = TICKER_IDS.filter((id) => SECTORS.includes(TICKERS[id].sector) || id === 'MKT');

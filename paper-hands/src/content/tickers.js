// @ts-check
/** Fictional companies. All names are made up. Prices in cents. */

/**
 * Volatility class. Sets the per-tick noise, mean reversion, spread and news size (see T.CLASS).
 * @typedef {'index'|'blue'|'growth'|'small'|'penny'|'coin'} VolClass
 */

/**
 * @typedef {Object} TickerDef
 * @property {string} name
 * @property {string} sector  tech/energy/retail/pharma/finance, or penny/coin/index
 * @property {VolClass} cls
 * @property {number} px      starting price, cents
 * @property {number} beta    market factor loading
 * @property {number} gamma   sector factor loading
 * @property {number} g       average yearly return of the true value (the drag from volatility is removed for you)
 * @property {number} earnMult earnings surprise size (0 = no earnings)
 * @property {number} earnOff earnings cycle offset, trading days
 * @property {number} unlock  trader level needed to trade it
 * @property {number} capM    market cap at the start, $ millions (sets shares outstanding)
 * @property {number} div     yearly dividend yield (paid quarterly)
 */

export const SECTORS = ['tech', 'energy', 'retail', 'pharma', 'finance'];
/** Penny stocks: tiny, wild, no earnings, news can double or halve them. */
export const PENNY = 'penny';

/**
 * @param {string} name @param {string} sector @param {VolClass} cls @param {number} px
 * @param {Partial<TickerDef>} o @returns {TickerDef}
 */
const t = (name, sector, cls, px, o) => ({
  name, sector, cls, px, beta: 1, gamma: 1, g: 0.08, earnMult: 1, earnOff: 0, unlock: 0, capM: 20000, div: 0, ...o,
});

/** @type {Record<string, TickerDef>} */
export const TICKERS = {
  // Index
  MKT: t('Total Market Fund', 'index', 'index', 25000, { gamma: 0, g: 0.08, earnMult: 0, capM: 0, div: 0.015 }),
  // Blue chips
  BNKR: t('Bankrow Financial', 'finance', 'blue', 5400, { beta: 1.1, g: 0.07, earnOff: 5, capM: 48000, div: 0.03 }),
  CART: t('Cartwheel Stores', 'retail', 'blue', 9100, { beta: 0.9, g: 0.06, earnOff: 17, capM: 61000, div: 0.025 }),
  DEEP: t('Deepwell Oil', 'energy', 'blue', 7600, { beta: 0.9, g: 0.05, earnOff: 26, capM: 72000, div: 0.04 }),
  MEDI: t('Medicore', 'pharma', 'blue', 11800, { beta: 0.7, g: 0.07, earnOff: 35, capM: 54000, div: 0.025 }),
  NOVA: t('Novasoft', 'tech', 'blue', 18200, { beta: 1.2, g: 0.11, earnOff: 41, capM: 96000, div: 0.01 }),
  VOLT: t('Voltaic Grid', 'energy', 'blue', 6300, { beta: 0.8, g: 0.05, earnOff: 2, capM: 31000, div: 0.035 }),
  // Growth
  BREW: t('Brewhaus Coffee', 'retail', 'growth', 3800, { beta: 0.9, g: 0.09, earnOff: 11, capM: 6200 }),
  HELX: t('Helix Bio', 'pharma', 'growth', 2600, { beta: 0.8, g: 0.11, earnMult: 1.6, earnOff: 23, capM: 4100 }),
  ORBT: t('Orbitra Aerospace', 'tech', 'growth', 5200, { beta: 1.3, g: 0.12, earnOff: 32, capM: 8800 }),
  PIXL: t('Pixelforge', 'tech', 'growth', 4700, { beta: 1.3, g: 0.11, earnOff: 47, capM: 7400 }),
  SUNR: t('Sunreach Power', 'energy', 'growth', 2200, { beta: 1.1, g: 0.1, earnOff: 59, capM: 3600 }),
  // Small caps
  LOAN: t('Loamstone Credit', 'finance', 'small', 1700, { beta: 1.3, g: 0.06, earnOff: 29, capM: 900 }),
  NANO: t('Nanocure', 'pharma', 'small', 1150, { beta: 0.9, g: 0.1, earnMult: 1.5, earnOff: 50, capM: 520 }),
  QBIT: t('Qubitline', 'tech', 'small', 1400, { beta: 1.5, g: 0.13, earnOff: 53, capM: 1100 }),
  VELV: t('Velvet Threads', 'retail', 'small', 860, { beta: 1.2, g: 0.07, earnOff: 14, capM: 380 }),
  ZIPP: t('Zippy Delivery', 'retail', 'small', 900, { beta: 1.4, g: 0.05, earnOff: 8, capM: 640 }),
  // Penny stocks (level 1). Average return −20%/yr: most sink, a few moon.
  FIZZ: t('Fizzle Drinks', 'penny', 'penny', 180, { beta: 0.8, gamma: 0, g: -0.2, earnMult: 0, unlock: 1, capM: 40 }),
  GLOW: t('Glowbox Labs', 'penny', 'penny', 240, { beta: 1, gamma: 0, g: -0.2, earnMult: 0, unlock: 1, capM: 55 }),
  HYPR: t('Hypertrain Motors', 'penny', 'penny', 420, { beta: 1.3, gamma: 0, g: -0.2, earnMult: 0, unlock: 1, capM: 80 }),
  LUNA: t('Lunar Mining Co', 'penny', 'penny', 90, { beta: 0.9, gamma: 0, g: -0.2, earnMult: 0, unlock: 1, capM: 25 }),
  // Crypto (level 6)
  BLIP: t('Blip Coin', 'coin', 'coin', 320, { beta: 0.6, gamma: 0, g: 0, earnMult: 0, unlock: 6, capM: 0 }),
};

/** Sorted ids: always iterate in this order. */
export const TICKER_IDS = Object.keys(TICKERS).sort();

/** Ids that get company news and earnings. */
export const STOCK_IDS = TICKER_IDS.filter((id) => SECTORS.includes(TICKERS[id].sector));

/** Penny stock ids. */
export const PENNY_IDS = TICKER_IDS.filter((id) => TICKERS[id].sector === PENNY);

/** Tickers with weekly options: regular stocks and the index fund. */
export const OPTION_IDS = TICKER_IDS.filter((id) => SECTORS.includes(TICKERS[id].sector) || id === 'MKT');

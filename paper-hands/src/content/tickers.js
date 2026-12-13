// @ts-check
/** Fictional companies. All names are made up. Prices in cents. */

/**
 * Volatility class. Sets the per-tick noise, mean reversion, spread and news size (see T.CLASS).
 * @typedef {'index'|'blue'|'growth'|'small'|'penny'|'coin'|'fut'} VolClass
 */

/**
 * @typedef {Object} TickerDef
 * @property {string} name
 * @property {string} sector  tech/energy/retail/pharma/finance, or penny/coin/index/commodity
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
 * @property {number} mult    futures: units per contract (P&L per $1 move = mult dollars)
 * @property {number} h0      starting hype 0-100
 */

export const SECTORS = ['tech', 'energy', 'retail', 'pharma', 'finance'];
/** Penny stocks: tiny, wild, no earnings, news can double or halve them. */
export const PENNY = 'penny';

/**
 * @param {string} name @param {string} sector @param {VolClass} cls @param {number} px
 * @param {Partial<TickerDef>} o @returns {TickerDef}
 */
const t = (name, sector, cls, px, o) => ({
  name, sector, cls, px, beta: 1, gamma: 1, g: 0.08, earnMult: 1, earnOff: 0, unlock: 0, capM: 20000, div: 0, mult: 0, h0: 30, ...o,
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
  // Crypto (level 6): trades nights and weekends too
  BLIP: t('Blip Coin', 'coin', 'coin', 320, { beta: 0.6, gamma: 0, g: 0, earnMult: 0, unlock: 6, capM: 0 }),
  DOGO: t('Doggo Cash', 'coin', 'coin', 45, { beta: 0.5, gamma: 0, g: 0, earnMult: 0, unlock: 6, capM: 0, h0: 70 }),
  NIMB: t('Nimbus Token', 'coin', 'coin', 1850, { beta: 0.7, gamma: 0, g: 0, earnMult: 0, unlock: 6, capM: 0 }),
  // Futures (level 8): leveraged, marked to market every close, move nights and weekends
  GOLD: t('Gold Futures', 'commodity', 'fut', 205000, { beta: -0.1, gamma: 0, g: 0.03, earnMult: 0, unlock: 8, capM: 0, mult: 10 }),
  OIL: t('Crude Oil Futures', 'commodity', 'fut', 7600, { beta: 0.4, gamma: 0, g: 0.02, earnMult: 0, unlock: 8, capM: 0, mult: 100 }),
  WHEAT: t('Wheat Futures', 'commodity', 'fut', 610, { beta: 0.1, gamma: 0, g: 0.02, earnMult: 0, unlock: 8, capM: 0, mult: 1000 }),
};

/**
 * New penny stocks that list when one goes bust (DESIGN §5.2). Used in order; ids stay unique.
 * @type {[string, string][]}
 */
export const PENNY_POOL = [
  ['BOLT', 'Boltbucket Energy'], ['CRUM', 'Crumbly Foods'], ['DRFT', 'Driftwood Robotics'], ['FLUX', 'Fluxcap Labs'],
  ['GRIT', 'Gritstone Mines'], ['JOLT', 'Jolt Beverages'], ['KAZO', 'Kazoo Media'], ['MOXI', 'Moxie Motors'],
  ['NOVL', 'Novel Ores'], ['PLUM', 'Plumline Pharma'], ['QUIK', 'Quikship Air'], ['RIZZ', 'Rizzle Apps'],
  ['SPRK', 'Sparkplug Bio'], ['TINY', 'Tinyhouse Homes'], ['VIBE', 'Vibewave Audio'], ['WOBL', 'Wobble Toys'],
];

/**
 * Companies that can IPO (DESIGN §5.7). Listed in order; each gets a fresh id.
 * @type {{id:string, name:string, sector:string, cls:VolClass, px:number, g:number, capM:number}[]}
 */
export const IPO_POOL = [
  { id: 'SKYW', name: 'Skyward Drones', sector: 'tech', cls: 'growth', px: 2400, g: 0.12, capM: 5200 },
  { id: 'FRSH', name: 'Freshcrate Grocers', sector: 'retail', cls: 'small', px: 1600, g: 0.07, capM: 800 },
  { id: 'GENE', name: 'Genewise Therapeutics', sector: 'pharma', cls: 'small', px: 1900, g: 0.1, capM: 950 },
  { id: 'TIDE', name: 'Tidewater Power', sector: 'energy', cls: 'growth', px: 3100, g: 0.08, capM: 4100 },
  { id: 'COIN', name: 'Coinvault Exchange', sector: 'finance', cls: 'growth', px: 4500, g: 0.1, capM: 6600 },
  { id: 'MESH', name: 'Meshnet Systems', sector: 'tech', cls: 'small', px: 1250, g: 0.13, capM: 700 },
  { id: 'PAWS', name: 'Pawprint Pet Care', sector: 'retail', cls: 'growth', px: 2700, g: 0.09, capM: 3900 },
  { id: 'HALO', name: 'Halo Vision', sector: 'pharma', cls: 'growth', px: 3600, g: 0.1, capM: 5000 },
  { id: 'RAIL', name: 'Railbird Freight', sector: 'energy', cls: 'blue', px: 5800, g: 0.06, capM: 21000 },
  { id: 'LEDG', name: 'Ledgerline Bank', sector: 'finance', cls: 'small', px: 1450, g: 0.06, capM: 600 },
  { id: 'QUAN', name: 'Quanta Chips', sector: 'tech', cls: 'growth', px: 5200, g: 0.13, capM: 9000 },
  { id: 'BLOO', name: 'Bloom Botanics', sector: 'retail', cls: 'small', px: 980, g: 0.08, capM: 420 },
  { id: 'VITA', name: 'Vitalink Health', sector: 'pharma', cls: 'blue', px: 7400, g: 0.07, capM: 26000 },
  { id: 'WIND', name: 'Windward Turbines', sector: 'energy', cls: 'small', px: 1320, g: 0.1, capM: 650 },
  { id: 'ORCA', name: 'Orca Insurance', sector: 'finance', cls: 'growth', px: 3900, g: 0.08, capM: 4800 },
  { id: 'ZEST', name: 'Zest Kitchens', sector: 'retail', cls: 'growth', px: 2200, g: 0.09, capM: 3300 },
];

/** Sorted ids: always iterate in this order. */
export const TICKER_IDS = Object.keys(TICKERS).sort();

/** Ids that get company news and earnings. */
export const STOCK_IDS = TICKER_IDS.filter((id) => SECTORS.includes(TICKERS[id].sector));

/** Penny stock ids. */
export const PENNY_IDS = TICKER_IDS.filter((id) => TICKERS[id].sector === PENNY);

/** Tickers with weekly options: regular stocks and the index fund. */
export const OPTION_IDS = TICKER_IDS.filter((id) => SECTORS.includes(TICKERS[id].sector) || id === 'MKT');

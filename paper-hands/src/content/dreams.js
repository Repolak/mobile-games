// @ts-check
/**
 * Dreams: the big visible goals (DESIGN §10). Each pays XP, skill points and reputation once.
 * Money thresholds are in today's dollars: `c.net` is net worth divided by the price level.
 * Conditions on systems that arrive later (empire, family, dynasty) read optional state and
 * stay false until those systems exist.
 */

/** @typedef {import('../sim/state.js').State} State */
/**
 * @typedef {Object} Dream
 * @property {string} id @property {string} tier @property {string} name @property {string} text
 * @property {number} xp @property {number} pts @property {number} rep
 * @property {(s: any, c: {net:number, cpi:number}) => boolean} when
 */

const M = 100; // dollars → cents

/** @param {any} s */
const office = (s) => s.empire?.office || 1;
/** @param {any} s */
const homeTier = (s) => s.fin?.home ? (s.fin.homes.find((/** @type {any} */ h) => h.id === s.fin.home)?.tier || 0) : 0;
/** @param {any} s */
const rentalUnits = (s) => (s.fin?.homes || []).filter((/** @type {any} */ h) => h.rented).reduce((/** @type {number} */ a, /** @type {any} */ h) => a + (h.units || 1), 0)
  + (s.empire?.buildings || []).reduce((/** @type {number} */ a, /** @type {any} */ b) => a + (b.units || 0), 0);
/** @param {any} s */
const locations = (s) => (s.fin?.biz || []).length + (s.empire?.chains || []).reduce((/** @type {number} */ a, /** @type {any} */ c) => a + (c.locations || 0), 0);

/** @type {Dream[]} */
export const DREAMS = [
  // Starter
  { id: 'greenWeek', tier: 'Starter', name: 'First Green Week', text: 'Finish a week with your broker up.', xp: 200, pts: 0, rep: 0, when: (s) => !!s.flags.greenWeek },
  { id: 'hundredDay', tier: 'Starter', name: 'Hundred-Dollar Day', text: 'Lock in $100 of trading profit in one day.', xp: 200, pts: 0, rep: 0, when: (s, c) => s.today.realized >= 100 * M * c.cpi },
  { id: 'wheels', tier: 'Starter', name: 'Wheels', text: 'Own a car.', xp: 300, pts: 1, rep: 0, when: (s) => !!s.fin.car },
  { id: 'rainyDay', tier: 'Starter', name: 'Rainy Day Fund', text: 'Have $5,000 in savings.', xp: 300, pts: 1, rep: 0, when: (s, c) => s.fin.savings >= 5000 * M * c.cpi },
  { id: 'ownRoom', tier: 'Starter', name: 'My Own Room', text: 'Move out of the shared room.', xp: 400, pts: 1, rep: 1, when: (s) => s.life.housing !== 'room' || !!s.fin.home },
  { id: 'tenBagger', tier: 'Starter', name: 'Ten-Bagger', text: 'Close a trade at +100% or more.', xp: 500, pts: 1, rep: 1, when: (s) => !!s.flags.tenBagger },
  // Rising
  { id: 'paperGold', tier: 'Rising', name: 'Paper to Gold', text: 'Reach $100,000 net worth.', xp: 1000, pts: 2, rep: 2, when: (s, c) => c.net >= 100000 * M },
  { id: 'notice', tier: 'Rising', name: 'Two Weeks’ Notice', text: 'Quit your job with $50,000 or more.', xp: 1500, pts: 2, rep: 2, when: (s) => !!s.flags.quitRich },
  { id: 'homeowner', tier: 'Rising', name: 'Homeowner', text: 'Live in a home you own.', xp: 1000, pts: 2, rep: 2, when: (s) => !!s.fin.home },
  { id: 'betterHalf', tier: 'Rising', name: 'Better Half', text: 'Get married.', xp: 800, pts: 1, rep: 1, when: (s) => s.social.partner?.stage === 'married' },
  { id: 'sideBiz', tier: 'Rising', name: 'Side Business', text: 'Own a business.', xp: 800, pts: 1, rep: 1, when: (s) => locations(s) > 0 },
  { id: 'landlord', tier: 'Rising', name: 'Landlord', text: 'Rent out a property.', xp: 800, pts: 1, rep: 1, when: (s) => rentalUnits(s) > 0 },
  { id: 'crashSurvivor', tier: 'Rising', name: 'Crash Survivor', text: 'Have a green week during a market crash.', xp: 1500, pts: 2, rep: 3, when: (s) => !!s.flags.crashGreen },
  // Big
  { id: 'millionaire', tier: 'Big', name: 'Millionaire', text: 'Reach $1,000,000 net worth.', xp: 3000, pts: 3, rep: 5, when: (s, c) => c.net >= 1e6 * M },
  { id: 'cornerOffice', tier: 'Big', name: 'Corner Office', text: 'Move your desk into a small office.', xp: 2000, pts: 2, rep: 2, when: (s) => office(s) >= 4 },
  { id: 'sportsCar', tier: 'Big', name: 'Sports Car', text: 'Own a sports car.', xp: 1500, pts: 1, rep: 2, when: (s) => s.fin.car?.id === 'sports' || s.fin.car?.kind === 'sports' },
  { id: 'penthouse', tier: 'Big', name: 'Penthouse', text: 'Live in a penthouse.', xp: 3000, pts: 2, rep: 4, when: (s) => homeTier(s) >= 4 },
  { id: 'ownFund', tier: 'Big', name: 'Your Own Fund', text: 'Start a fund.', xp: 3000, pts: 3, rep: 5, when: (s) => !!s.empire?.fund },
  { id: 'tenDoors', tier: 'Big', name: 'Ten Doors', text: 'Own 10 rental units.', xp: 2500, pts: 2, rep: 3, when: (s) => rentalUnits(s) >= 10 },
  { id: 'chainReaction', tier: 'Big', name: 'Chain Reaction', text: 'Run 5 business locations.', xp: 2500, pts: 2, rep: 3, when: (s) => locations(s) >= 5 },
  { id: 'family', tier: 'Big', name: 'Family', text: 'Have a kid.', xp: 1500, pts: 1, rep: 1, when: (s) => (s.family?.kids || []).length > 0 },
  // Mogul
  { id: 'tenMillion', tier: 'Mogul', name: 'Ten Million', text: 'Reach $10,000,000.', xp: 6000, pts: 4, rep: 8, when: (s, c) => c.net >= 1e7 * M },
  { id: 'takeover', tier: 'Mogul', name: 'Hostile Takeover', text: 'Control a listed company.', xp: 6000, pts: 4, rep: 8, when: (s) => (s.empire?.stakes || []).some((/** @type {any} */ k) => k.control) },
  { id: 'tradingFloor', tier: 'Mogul', name: 'Trading Floor', text: 'Open a trading floor office.', xp: 5000, pts: 3, rep: 5, when: (s) => office(s) >= 5 },
  { id: 'billionAum', tier: 'Mogul', name: 'Billion Under Management', text: 'Your fund manages $1B.', xp: 8000, pts: 4, rep: 10, when: (s, c) => (s.empire?.fund?.aum || 0) >= 1e9 * M * c.cpi },
  { id: 'builder', tier: 'Mogul', name: 'Builder', text: 'Finish a building you developed.', xp: 4000, pts: 3, rep: 4, when: (s) => (s.empire?.buildings || []).some((/** @type {any} */ b) => b.built) },
  { id: 'ringBell', tier: 'Mogul', name: 'Ring the Bell', text: 'Take your chain or company public.', xp: 8000, pts: 4, rep: 10, when: (s) => !!s.flags.ipoDone },
  { id: 'mansion', tier: 'Mogul', name: 'Mansion', text: 'Live in a mansion.', xp: 5000, pts: 3, rep: 5, when: (s) => homeTier(s) >= 5 },
  // Legend
  { id: 'hundredMillion', tier: 'Legend', name: 'Hundred Million', text: 'Reach $100,000,000.', xp: 12000, pts: 5, rep: 12, when: (s, c) => c.net >= 1e8 * M },
  { id: 'skyline', tier: 'Legend', name: 'Skyline', text: 'Own a tower you built.', xp: 12000, pts: 5, rep: 10, when: (s) => (s.empire?.buildings || []).some((/** @type {any} */ b) => b.built && b.kind === 'tower') },
  { id: 'mergerMania', tier: 'Legend', name: 'Merger Mania', text: 'Merge two companies you control.', xp: 10000, pts: 4, rep: 8, when: (s) => !!s.flags.merged },
  { id: 'billionaire', tier: 'Legend', name: 'Billionaire', text: 'Reach $1,000,000,000.', xp: 20000, pts: 6, rep: 15, when: (s, c) => c.net >= 1e9 * M },
  { id: 'topFloor', tier: 'Legend', name: 'Top Floor', text: 'Own a skyscraper office.', xp: 10000, pts: 4, rep: 8, when: (s) => office(s) >= 6 },
  { id: 'estate', tier: 'Legend', name: 'Estate', text: 'Live in the estate.', xp: 10000, pts: 4, rep: 8, when: (s) => homeTier(s) >= 6 },
  // Dynasty
  { id: 'torch', tier: 'Dynasty', name: 'Passing the Torch', text: 'Hand off to your heir.', xp: 5000, pts: 0, rep: 5, when: (s) => (s.dynasty?.gen || 1) >= 2 },
  { id: 'secondGen', tier: 'Dynasty', name: 'Second Generation Millionaire', text: 'Your heir reaches $1M on their own play.', xp: 6000, pts: 3, rep: 5, when: (s) => !!s.flags.heirMillion },
  { id: 'oldMoney', tier: 'Dynasty', name: 'Old Money', text: 'Reach the third generation.', xp: 20000, pts: 6, rep: 15, when: (s) => (s.dynasty?.gen || 1) >= 3 },
];

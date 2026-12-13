// @ts-check
/** Housing, food, gear, luxury and week actions (DESIGN §11). Money in cents at year-1 prices (× CPI). */

/**
 * Rentals (DESIGN §11.7), tiers 0–4. sleep = sleep bonus (energy target 55 + bonus), stress =
 * stress per day living there, mood = where your mood drifts. Rent monthly, × CPI.
 */
export const HOUSING = [
  { id: 'room', tier: 0, name: 'Shared room', rent: 70000, sleep: 0, stress: 2, mood: 40 },
  { id: 'studio', tier: 1, name: 'Studio', rent: 130000, sleep: 10, stress: 1, mood: 52 },
  { id: 'apt', tier: 2, name: 'Apartment', rent: 210000, sleep: 18, stress: 0, mood: 62 },
  { id: 'loft', tier: 3, name: 'Loft', rent: 420000, sleep: 24, stress: -1, mood: 74 },
  { id: 'pent', tier: 4, name: 'Penthouse', rent: 1400000, sleep: 30, stress: -2, mood: 86 },
];

export const FOOD = [
  { id: 'cheap', name: 'Instant noodles', cost: 1000, health: -0.6, energy: -3 },
  { id: 'normal', name: 'Home cooking', cost: 2000, health: 0, energy: 0 },
  { id: 'good', name: 'Fresh and healthy', cost: 3800, health: 0.6, energy: 5 },
];

/** One-off gear (DESIGN §11.6). */
export const UPGRADES = [
  { id: 'coffee', name: 'Espresso machine', cost: 25000, desc: '+8 energy every morning.' },
  { id: 'phone', name: 'Pro phone', cost: 120000, desc: 'News reaches you 20 minutes sooner.' },
  { id: 'course', name: 'Trading course', cost: 90000, desc: 'Studying gives 50% more XP.' },
];

/** Trading rigs: each step fits one more chart overlay; the wall fits all and a split view. */
export const RIGS = [
  { lv: 0, name: 'Laptop', cost: 0 },
  { lv: 1, name: 'Two monitors', cost: 80000 },
  { lv: 2, name: 'Three monitors', cost: 250000 },
  { lv: 3, name: 'Trading wall', cost: 2500000 },
];

/** Data feeds, paid weekly: sharper tools (noise × mult, see forecast FEED_MULT). */
export const FEEDS = [
  { lv: 0, name: 'No feed', week: 0 },
  { lv: 1, name: 'Basic feed', week: 4000 },
  { lv: 2, name: 'Pro feed', week: 25000 },
  { lv: 3, name: 'Terminal', week: 150000 },
  { lv: 4, name: 'Quant cloud', week: 1000000 },
];

/** Luxury: shows in the home scene. Watch and wardrobe resell at 60–120%; art drifts like a slow stock. */
export const LUXURY = [
  { id: 'watch', name: 'Fine watch', cost: 500000, mood: 3 },
  { id: 'wardrobe', name: 'Designer wardrobe', cost: 2000000, mood: 4 },
  { id: 'art', name: 'Art piece', cost: 25000000, mood: 6, art: true },
];

/** Vacations (weekend, all slots plus a sick day on Monday): stress to 0, mood +30, love +20. */
export const VACATIONS = [
  { id: 'road', name: 'Road trip', cost: 150000 },
  { id: 'beach', name: 'Beach week', cost: 600000 },
  { id: 'europe', name: 'Europe tour', cost: 1500000 },
  { id: 'island', name: 'Private island', cost: 5000000 },
];

/**
 * @typedef {Object} Fx
 * @property {number} [bank] @property {number} [energy] @property {number} [stress]
 * @property {number} [health] @property {number} [mood] @property {number} [xp]
 * @property {number} [tip] chance a tip comes true (schedules a price jump)
 * @property {number} [rentUp] percent rent increase
 * @property {number} [habit] gambling habit change
 * @property {number} [love] partner love change
 * @property {number} [friends] friendship change
 */

/**
 * Week actions. need: 'job' (has a job), 'course' (enrolled), 'single', 'partner'. when: 'weeknight' only Mon–Thu.
 * @type {{id:string, name:string, desc:string, energy:number, cost?:number, need?:string, when?:string, fx:Fx}[]}
 */
export const ACTIONS = [
  { id: 'study', name: 'Study charts', desc: '+60 XP', energy: 10, fx: { xp: 60 } },
  { id: 'class', name: 'Go to class', desc: '+40 XP, course progress', energy: 10, need: 'course', fx: { xp: 40, stress: 2 } },
  { id: 'worklate', name: 'Work late', desc: 'Impress the boss, +1/5 day pay', energy: 15, need: 'job', when: 'weeknight', fx: { stress: 5 } },
  { id: 'gym', name: 'Gym', desc: '+Health, −stress · $15', energy: 10, cost: 1500, fx: { health: 3, stress: -10, mood: 2 } },
  { id: 'rest', name: 'Rest', desc: '+Energy, −stress', energy: 0, fx: { energy: 20, stress: -5 } },
  { id: 'social', name: 'See friends', desc: '−Stress, +mood · $40', energy: 10, cost: 4000, fx: { mood: 10, stress: -15 } },
  { id: 'goout', name: 'Go out', desc: 'Maybe meet someone · $60', energy: 12, cost: 6000, need: 'single', fx: { mood: 6, stress: -5 } },
  { id: 'date', name: 'Date night', desc: '+Love, +mood · $80', energy: 10, cost: 8000, need: 'partner', fx: { mood: 8, stress: -8 } },
  { id: 'gig', name: 'Side gig', desc: '+$120 · tiring', energy: 20, fx: { bank: 12000, stress: 3 } },
  { id: 'save', name: 'Save it for the weekend', desc: '+1 weekend slot (max 3)', energy: 0, when: 'weeknight', fx: {} },
];

// @ts-check
/** Housing, food, upgrades and evening actions. Money in cents. */

export const HOUSING = [
  { id: 'room', name: 'Shared room', rent: 90000, sleep: 55, calm: 3, mood: 40 },
  { id: 'studio', name: 'Studio', rent: 140000, sleep: 65, calm: 5, mood: 52 },
  { id: 'apt', name: 'Apartment', rent: 210000, sleep: 72, calm: 7, mood: 62 },
  { id: 'loft', name: 'City loft', rent: 380000, sleep: 80, calm: 9, mood: 74 },
  { id: 'house', name: 'House with a garden', rent: 620000, sleep: 88, calm: 12, mood: 85 },
];

export const FOOD = [
  { id: 'cheap', name: 'Instant noodles', cost: 1000, health: -0.6, energy: -3 },
  { id: 'normal', name: 'Home cooking', cost: 2000, health: 0, energy: 0 },
  { id: 'good', name: 'Fresh and healthy', cost: 3800, health: 0.6, energy: 5 },
];

export const UPGRADES = [
  { id: 'coffee', name: 'Espresso machine', cost: 25000, desc: '+8 energy every morning.' },
  { id: 'monitor', name: 'Second monitor', cost: 40000, desc: 'Watchlist shows mini charts.' },
  { id: 'phone', name: 'Faster phone', cost: 60000, desc: 'News reaches you 4 minutes sooner.' },
  { id: 'course', name: 'Trading course', cost: 90000, desc: 'Studying gives 50% more skill XP.' },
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
 * Evening actions. need: 'job' (has a job), 'course' (enrolled), 'single', 'partner'.
 * @type {{id:string, name:string, desc:string, energy:number, cost?:number, need?:string, fx:Fx}[]}
 */
export const ACTIONS = [
  { id: 'study', name: 'Study charts', desc: '+6 skill XP', energy: 15, fx: { xp: 6, stress: 2 } },
  { id: 'class', name: 'Go to class', desc: 'Work toward your certificate', energy: 15, need: 'course', fx: { stress: 3 } },
  { id: 'worklate', name: 'Work late', desc: 'Impress the boss (promotions)', energy: 20, need: 'job', fx: { stress: 5 } },
  { id: 'gym', name: 'Gym', desc: '+Health, −stress', energy: 15, fx: { health: 4, stress: -8, mood: 2 } },
  { id: 'rest', name: 'Rest', desc: '+Energy, −stress', energy: 0, fx: { energy: 20, stress: -5 } },
  { id: 'social', name: 'See friends', desc: '+Friends, +mood · $40', energy: 10, cost: 4000, fx: { mood: 10, stress: -10 } },
  { id: 'goout', name: 'Go out', desc: 'Maybe meet someone · $60', energy: 12, cost: 6000, need: 'single', fx: { mood: 6, stress: -5 } },
  { id: 'date', name: 'Date night', desc: '+Love, +mood', energy: 10, need: 'partner', fx: { mood: 8, stress: -8 } },
  { id: 'gig', name: 'Delivery gig', desc: '+$60 · tiring', energy: 20, fx: { bank: 6000, stress: 3 } },
];

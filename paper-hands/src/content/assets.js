// @ts-check
/** Cars, property and businesses. Money in int cents (monthly unless noted). */

/** energy = less tired from work; mood = daily mood boost target; breakdown = monthly chance of a repair bill */
export const CARS = [
  { id: 'beater', name: 'Beater', price: 350000, upkeep: 9000, energy: 4, mood: 2, breakdown: 0.12 },
  { id: 'sedan', name: 'Sedan', price: 2200000, upkeep: 16000, energy: 7, mood: 5, breakdown: 0.03 },
  { id: 'suv', name: 'SUV', price: 4500000, upkeep: 26000, energy: 8, mood: 8, breakdown: 0.03 },
  { id: 'sports', name: 'Sports car', price: 9500000, upkeep: 52000, energy: 6, mood: 16, breakdown: 0.05 },
  { id: 'super', name: 'Supercar', price: 35000000, upkeep: 250000, energy: 6, mood: 24, breakdown: 0.04 },
  { id: 'hyper', name: 'Hypercar', price: 250000000, upkeep: 1500000, energy: 6, mood: 32, breakdown: 0.03 },
];

/** Car names by era (DESIGN §11.6): Y21+ electric, Y31+ flying. @param {string} name @param {number} era */
export const carName = (name, era) => (era >= 3 ? `Sky-${name.toLowerCase()}` : era >= 2 ? `Electric ${name.toLowerCase()}` : name);

/**
 * Homes to buy (DESIGN §11.7), tiers 2–6. rent = what tenants pay you a month; sleep/stress/mood
 * like rentals when you live there. Upkeep is 1% of value a year.
 */
export const PROPERTIES = [
  { id: 'apt', tier: 2, name: 'Apartment', price: 26000000, rent: 210000, sleep: 18, stress: 0, mood: 62 },
  { id: 'loft', tier: 3, name: 'Loft', price: 62000000, rent: 420000, sleep: 24, stress: -1, mood: 74 },
  { id: 'pent', tier: 4, name: 'Penthouse', price: 240000000, rent: 1400000, sleep: 30, stress: -2, mood: 86 },
  { id: 'mansion', tier: 5, name: 'Mansion', price: 800000000, rent: 3200000, sleep: 33, stress: -3, mood: 93 },
  { id: 'estate', tier: 6, name: 'Estate', price: 4000000000, rent: 16000000, sleep: 35, stress: -4, mood: 98 },
];

/** profit = average monthly profit at level 1; sd = how wild months are */
export const BUSINESSES = [
  { id: 'vending', name: 'Vending machines', price: 300000, profit: 4000, sd: 0.6 },
  { id: 'foodtruck', name: 'Food truck', price: 3000000, profit: 40000, sd: 0.7 },
  { id: 'laundromat', name: 'Laundromat', price: 12000000, profit: 150000, sd: 0.4 },
  { id: 'carwash', name: 'Car wash', price: 30000000, profit: 360000, sd: 0.45 },
];
export const BIZ_MAX_LEVEL = 3;
export const BIZ_LEVEL_MULT = [1, 1.45, 1.9];

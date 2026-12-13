// @ts-check
/** Cars, property and businesses. Money in int cents (monthly unless noted). */

/** energy = less tired from work; mood = daily mood boost target; breakdown = monthly chance of a repair bill */
export const CARS = [
  { id: 'beater', name: 'Old hatchback', price: 350000, upkeep: 9000, energy: 4, mood: 2, breakdown: 0.12 },
  { id: 'sedan', name: 'Reliable sedan', price: 2200000, upkeep: 16000, energy: 7, mood: 5, breakdown: 0.03 },
  { id: 'suv', name: 'Big SUV', price: 4500000, upkeep: 26000, energy: 8, mood: 8, breakdown: 0.03 },
  { id: 'sports', name: 'Sports car', price: 9500000, upkeep: 52000, energy: 6, mood: 16, breakdown: 0.05 },
];

/** rent = what tenants pay you if you rent it out; sleep/calm/mood = like housing when you live there */
export const PROPERTIES = [
  { id: 'condo', name: 'Small condo', price: 16000000, rent: 130000, upkeep: 40000, sleep: 72, calm: 7, mood: 62 },
  { id: 'townhouse', name: 'Townhouse', price: 32000000, rent: 230000, upkeep: 70000, sleep: 82, calm: 9, mood: 76 },
  { id: 'villa', name: 'Villa with a pool', price: 90000000, rent: 560000, upkeep: 170000, sleep: 92, calm: 13, mood: 90 },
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

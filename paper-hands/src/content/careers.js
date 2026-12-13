// @ts-check
/**
 * Career paths and school. Pay is monthly, int cents.
 * hours: 'day' = works during market hours (trade at lunch),
 *        'remote' = home office (trade anytime, small boss risk),
 *        'night' / 'evening' = free during market hours, but fewer free evening slots.
 * req: a school certificate needed for that level. skill: trading skill needed.
 */

/**
 * @typedef {{title:string, pay:number, req?:string, skill?:number, tradeAtWork?:boolean}} Level
 * @typedef {{name:string, blurb:string, hours:'day'|'remote'|'night'|'evening', sneak:number, energy:number, stress:number,
 *   evenings:number, commission?:boolean, tips?:boolean, levels:Level[]}} Career
 */

/** @type {Record<string, Career>} */
export const CAREERS = {
  office: {
    name: 'Office', blurb: '9 to 5. Steady pay. Trade at lunch.', hours: 'day', sneak: 0.15, energy: 30, stress: 5, evenings: 3,
    levels: [
      { title: 'Office assistant', pay: 210000 },
      { title: 'Coordinator', pay: 250000 },
      { title: 'Office manager', pay: 320000, req: 'degree' },
      { title: 'Operations director', pay: 450000, req: 'degree' },
    ],
  },
  tech: {
    name: 'Tech', blurb: 'Remote work. Trade anytime, if your boss doesn\'t catch you.', hours: 'remote', sneak: 0.05, energy: 24, stress: 6, evenings: 3,
    levels: [
      { title: 'Help desk', pay: 220000 },
      { title: 'Junior developer', pay: 330000, req: 'bootcamp' },
      { title: 'Developer', pay: 480000, req: 'bootcamp' },
      { title: 'Senior developer', pay: 650000, req: 'bootcamp' },
      { title: 'Staff engineer', pay: 850000, req: 'degree' },
    ],
  },
  health: {
    name: 'Healthcare', blurb: 'Night shifts. Markets are all yours, evenings are not.', hours: 'night', sneak: 0, energy: 36, stress: 7, evenings: 1,
    levels: [
      { title: 'Nursing assistant', pay: 230000 },
      { title: 'Nurse', pay: 420000, req: 'nursing' },
      { title: 'Charge nurse', pay: 540000, req: 'nursing' },
      { title: 'Nurse practitioner', pay: 720000, req: 'degree' },
    ],
  },
  sales: {
    name: 'Sales', blurb: 'Low base pay plus commission. Good mood sells.', hours: 'day', sneak: 0.1, energy: 28, stress: 7, evenings: 3, commission: true,
    levels: [
      { title: 'Sales rep', pay: 170000 },
      { title: 'Account executive', pay: 230000 },
      { title: 'Sales manager', pay: 330000 },
      { title: 'VP of sales', pay: 520000, req: 'degree' },
    ],
  },
  finance: {
    name: 'Finance', blurb: 'Strict bosses. Top jobs let you trade at your desk.', hours: 'day', sneak: 0.3, energy: 30, stress: 8, evenings: 3,
    levels: [
      { title: 'Bank teller', pay: 220000 },
      { title: 'Analyst', pay: 380000, req: 'license', skill: 3 },
      { title: 'Desk trader', pay: 520000, req: 'license', skill: 6, tradeAtWork: true },
      { title: 'Portfolio manager', pay: 900000, req: 'license', skill: 8, tradeAtWork: true },
    ],
  },
  bar: {
    name: 'Hospitality', blurb: 'Evening shifts with tips. Fun crowd, free days.', hours: 'evening', sneak: 0, energy: 24, stress: 3, evenings: 1, tips: true,
    levels: [
      { title: 'Barback', pay: 140000 },
      { title: 'Bartender', pay: 190000 },
      { title: 'Bar manager', pay: 290000 },
    ],
  },
};

export const CAREER_IDS = Object.keys(CAREERS);

/** @type {Record<string, {name:string, cost:number, sessions:number, blurb:string}>} */
export const COURSES = {
  license: { name: 'Finance license', cost: 150000, sessions: 20, blurb: 'Opens analyst and trader jobs.' },
  bootcamp: { name: 'Coding bootcamp', cost: 800000, sessions: 40, blurb: 'Start in tech as a developer.' },
  nursing: { name: 'Nursing certificate', cost: 600000, sessions: 50, blurb: 'Become a nurse.' },
  degree: { name: 'Evening degree', cost: 1800000, sessions: 120, blurb: 'Needed for top jobs everywhere.' },
};

export const HOURS_TEXT = {
  day: 'Works 9:30 to 4:00. Trade at lunch.',
  remote: 'Works from home. Trading at your desk is risky but rarely noticed.',
  night: 'Night shifts. Trade all day, 1 free evening slot.',
  evening: 'Evening shifts. Trade all day, 1 free evening slot.',
};

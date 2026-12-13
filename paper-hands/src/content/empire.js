// @ts-check
/** Empire (DESIGN §14): rental buildings, land and builds, business chains, offices, fund traders. Year-1 cents (× CPI or × the housing index). */

/** Rental buildings. need: 'landlord' = Landlord (HU7) or 2 rentals owned; 'units20' = 20 units owned; build = only by developing. */
export const RE_TYPES = [
  { id: 'condo', name: 'Condo', units: 1, price: 18000000, rent: 160000 },
  { id: 'townhouse', name: 'Townhouse', units: 1, price: 34000000, rent: 280000 },
  { id: 'duplex', name: 'Duplex', units: 2, price: 45000000, rent: 190000 },
  { id: 'small', name: 'Small apartment building', units: 8, price: 160000000, rent: 170000, need: 'landlord' },
  { id: 'strip', name: 'Commercial strip', units: 6, price: 350000000, rent: 450000, lease: true },
  { id: 'midrise', name: 'Mid-rise', units: 40, price: 900000000, rent: 190000, need: 'units20' },
  { id: 'townhomes', name: 'Townhomes', units: 4, price: 120000000, rent: 260000, build: true },
  { id: 'tower', name: 'Tower', units: 200, price: 4500000000, rent: 260000, build: true },
];

/** Land lots and what each can hold (§14.2). */
export const LOTS = [
  { id: 'small', name: 'Small lot', price: 30000000, build: 'townhomes' },
  { id: 'medium', name: 'Medium lot', price: 200000000, build: 'midrise' },
  { id: 'large', name: 'Large lot', price: 1000000000, build: 'tower' },
];

/** Builds: cost, weeks to finish. */
export const BUILDS = {
  townhomes: { name: 'Townhomes', units: 4, cost: 120000000, weeks: 16 },
  midrise: { name: 'Mid-rise', units: 40, cost: 700000000, weeks: 52 },
  tower: { name: 'Tower', units: 200, cost: 4500000000, weeks: 104 },
};

/** Business chains (§14.3). need = businesses (chains) you must own first. */
export const CHAINS = [
  { id: 'vending', name: 'Vending route', first: 800000, profit: 40000, max: 10, need: 0, sector: 'retail', sd: 0.6 },
  { id: 'cafe', name: 'Café chain', first: 6000000, profit: 350000, max: 30, need: 0, sector: 'retail', sd: 0.5 },
  { id: 'laundromat', name: 'Laundromat', first: 18000000, profit: 900000, max: 15, need: 0, sector: 'retail', sd: 0.35 },
  { id: 'gym', name: 'Gym', first: 40000000, profit: 1600000, max: 20, need: 1, sector: 'pharma', sd: 0.4 },
  { id: 'carwash', name: 'Car wash', first: 45000000, profit: 2400000, max: 20, need: 1, sector: 'energy', sd: 0.4 },
  { id: 'restaurant', name: 'Restaurant', first: 90000000, profit: 4000000, max: 25, need: 2, sector: 'retail', sd: 0.5 },
];
/** Quality by upgrade level (as v1: 0%, +45%, +90%). */
export const CHAIN_LEVELS = [1, 1.45, 1.9];

/** Offices (§14.6): one-off cost, monthly rent, trader seats. */
export const OFFICES = [
  { tier: 1, name: 'Kitchen table', cost: 0, rent: 0, seats: 0 },
  { tier: 2, name: 'Home desk', cost: 150000, rent: 0, seats: 0 },
  { tier: 3, name: 'Coworking desk', cost: 0, rent: 120000, seats: 4 },
  { tier: 4, name: 'Small office', cost: 0, rent: 900000, seats: 10 },
  { tier: 5, name: 'Trading floor', cost: 0, rent: 6000000, seats: 25 },
  { tier: 6, name: 'Skyscraper top floor', cost: 0, rent: 40000000, seats: 60 },
];

/** Fund trader styles (§14.5): weekly mean at skill 5 (±0.08% a skill point) and sd. */
export const STYLES = {
  scalper: { name: 'Scalper', mu: 0.0015, sd: 0.01 },
  value: { name: 'Value', mu: 0.002, sd: 0.02 },
  momentum: { name: 'Momentum', mu: 0.0025, sd: 0.035 },
  yolo: { name: 'YOLO', mu: 0.001, sd: 0.09 },
  quant: { name: 'Quant', mu: 0.0018, sd: 0.015 },
  macro: { name: 'Macro', mu: 0.0012, sd: 0.025 },
};
export const STYLE_IDS = Object.keys(STYLES);

export const CAT_NAMES = ['Ticker', 'Margin', 'Dividend', 'Bagel', 'Mochi', 'Pixel'];
export const CAT_COATS = ['orange', 'black', 'grey', 'calico', 'tuxedo', 'white'];

export const SURNAMES = ['Vance', 'Okafor', 'Lindqvist', 'Moreau', 'Tanaka', 'Reyes', 'Novak', 'Haddad', 'Kowalski', 'Mensah', 'Sato', 'Brennan', 'Iyer', 'Costa', 'Dubois', 'Fischer', 'Nakamura', 'Quinlan', 'Rossi', 'Abara'];

/** Stake thresholds (§14.4). */
export const STRATEGIES = {
  steady: { name: 'Steady', text: 'Pays 2% a year' },
  dividend: { name: 'Dividend', text: 'Pays 4% a year' },
  expand: { name: 'Expand', text: 'Growth +4%/yr, no dividend, more volatile' },
  cut: { name: 'Cut costs', text: 'Value +5% once, growth −1%/yr, reputation −1' },
  rnd: { name: 'R&D bet', text: 'Next quarter: 40% +25%, 60% −5%' },
};

/** Empire events. Text keys: {amt} money, {name} a person or building. */
/** @type {{id:string, w:number, text:string, choices:{label:string, fx:import('./life.js').Fx, act?:string}[]}[]} */
export const EMPIRE_EVENTS = [
  { id: 'e_overrun', w: 0, text: 'Your build ran over budget: {amt} more.', choices: [{ label: 'Pay it', fx: { stress: 4 }, act: 'eOverrun' }] },
  { id: 'e_delay', w: 0, text: 'Bad weather and late steel: your build slips 8 weeks.', choices: [{ label: 'Ugh', fx: { stress: 3 }, act: 'eDelay' }] },
  { id: 'e_permit', w: 0, text: 'The city holds up your permit. Pay {amt} in fees and lawyers, or wait 12 weeks?',
    choices: [{ label: 'Pay {amt}', fx: {}, act: 'ePermitPay' }, { label: 'Wait', fx: { stress: 2 }, act: 'ePermitWait' }, { label: 'Call in a favor (Power Broker)', fx: {}, act: 'ePermitFavor' }] },
  { id: 'e_poach', w: 0, text: '{name} got an offer from a rival fund. Raise their pay 20% to keep them?',
    choices: [{ label: 'Raise pay', fx: {}, act: 'eKeep' }, { label: 'Let them go', fx: {}, act: 'eLetGo' }] },
  { id: 'e_rogue', w: 0, text: 'Compliance found hidden losses in {name}\'s book: {amt}. They are fired.',
    choices: [{ label: 'Clean it up', fx: { stress: 12, mood: -8 } }] },
  { id: 'e_star', w: 0, text: '{name} is on a hot streak and wants a raise.',
    choices: [{ label: 'Give it (+20%)', fx: {}, act: 'eKeep' }, { label: 'Not yet', fx: {}, act: 'eSnub' }] },
  { id: 'e_board', w: 0, text: 'Board meeting at {name}. Management wants your vote on their plan.',
    choices: [{ label: 'Back management', fx: {}, act: 'eBoardBack' }, { label: 'Push for a bigger dividend', fx: {}, act: 'eBoardDiv' }] },
  { id: 'e_flip', w: 0, text: 'A buyer offers {amt} for your whole stake in {name}.',
    choices: [{ label: 'Sell', fx: { mood: 6 }, act: 'eFlip' }, { label: 'Keep it', fx: {} }] },
  { id: 'c_stray', w: 0, text: 'A stray cat is sitting outside your office window, looking in.',
    choices: [{ label: 'Let it in (adopt)', fx: { mood: 6 }, act: 'cAdopt' }, { label: 'Not now', fx: {} }] },
  { id: 'c_vet', w: 0, text: '{name} needs the vet: {amt}.', choices: [{ label: 'Pay it', fx: { stress: 2 }, act: 'cVet' }] },
  { id: 'c_gift', w: 0, text: '{name} brings you a gift: a very dead mouse, on your keyboard.',
    choices: [{ label: 'Thank you, I guess', fx: { mood: 3 } }, { label: 'Gross!', fx: { mood: -2, stress: 1 } }] },
  { id: 'c_mascot', w: 0, text: 'Clients love {name}. Make the cat your fund\'s mascot?',
    choices: [{ label: 'Yes (reputation +1)', fx: { mood: 4 }, act: 'cMascot' }, { label: 'No', fx: {} }] },
  { id: 'c_bye', w: 0, text: '{name} has grown old and slips away in a sunny spot by the window. Good cat.',
    choices: [{ label: 'Goodbye, {name}', fx: { mood: -10 }, act: 'cBye' }] },
  { id: 'e_fundname', w: 0, text: 'Your fund is open. Clients will judge you by your 13-week return against the index.',
    choices: [{ label: "Let's go", fx: { mood: 8 } }] },
];

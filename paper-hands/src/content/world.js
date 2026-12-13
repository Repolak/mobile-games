// @ts-check
/**
 * World content (DESIGN §6, §7): crisis themes, world events, eras, generated company names.
 * All names are fictional.
 */

/**
 * A crisis theme. `tgt` is a sector name or a ticker class ('coin', 'penny').
 * Headlines per phase; {N} is the crisis name.
 * @typedef {{id:string, name:string, tgt:string, homes?:boolean, head:{build:string, peak:string, crash:string, recovery:string}}} Theme
 */

/** @type {Theme[]} */
export const THEMES = [
  { id: 'robot', name: 'The Robot Bubble', tgt: 'tech', head: {
    build: 'Robot stocks soar as every company promises a robot in every home',
    peak: 'Analysts call robot stocks "cheap at any price." Taxi drivers ask for robot tips',
    crash: 'THE ROBOT BUBBLE BURSTS: orders vanish, robot stocks in free fall',
    recovery: 'Markets steady after the robot crash. Bargain hunters return' } },
  { id: 'tulip', name: 'Tulip Coin Mania', tgt: 'coin', head: {
    build: 'Coins go parabolic as a new "flower token" craze sweeps the forums',
    peak: 'Forums say coins "can only go up." Everyone\'s cousin is a crypto expert',
    crash: 'TULIP COIN MANIA ENDS: coins crash, exchanges freeze withdrawals',
    recovery: 'Coin traders lick their wounds. Volumes return slowly' } },
  { id: 'housing', name: 'The Housing Hangover', tgt: 'finance', homes: true, head: {
    build: 'Home prices hit records. Banks hand out mortgages like candy',
    peak: 'Bank profits peak as house flippers line up around the block',
    crash: 'THE HOUSING HANGOVER: loans go bad, bank stocks collapse',
    recovery: 'Banks rebuild. Home buyers creep back' } },
  { id: 'oil', name: 'The Oil Shock', tgt: 'energy', head: {
    build: 'Energy stocks rally as drillers report record profits',
    peak: 'Everyone wants energy stocks. Drillers plan "the biggest year ever"',
    crash: 'THE OIL SHOCK: demand collapses, energy stocks plunge',
    recovery: 'Energy finds a floor. Drillers cut back' } },
  { id: 'credit', name: 'The Credit Freeze', tgt: 'finance', head: {
    build: 'Lenders boom as easy credit flows to everyone',
    peak: 'Bank shares top out. Whispers about bad loans start',
    crash: 'THE CREDIT FREEZE: lenders stop lending, banks in trouble',
    recovery: 'Credit thaws. Lenders reopen the taps, carefully' } },
  { id: 'meme', name: 'Meme Summer', tgt: 'penny', head: {
    build: 'Penny stocks explode as forum crowds pick a new favorite every day',
    peak: 'Meme fever: forums say "hold forever." Penny volumes break records',
    crash: 'MEME SUMMER IS OVER: crowds leave, penny stocks crater',
    recovery: 'Forums go quiet. Penny stocks drift' } },
  { id: 'biotech', name: 'The Biotech Fever', tgt: 'pharma', head: {
    build: 'Drug makers soar on a wave of miracle-cure promises',
    peak: 'Every biotech has a "breakthrough." Investors stop reading the trials',
    crash: 'THE BIOTECH FEVER BREAKS: trials fail, drug stocks collapse',
    recovery: 'Drug makers stabilize as real results come in' } },
  { id: 'cloud', name: 'The Cloud Crunch', tgt: 'tech', head: {
    build: 'Cloud companies boom as everyone moves online',
    peak: 'Cloud stocks priced for perfection. Buyers keep coming',
    crash: 'THE CLOUD CRUNCH: growth stalls, tech stocks slide hard',
    recovery: 'Tech rebuilds. Cloud spending picks up again' } },
  { id: 'solar', name: 'The Solar Glut', tgt: 'energy', head: {
    build: 'Solar makers rally on record panel orders',
    peak: 'New solar plants everywhere. Prices start to wobble',
    crash: 'THE SOLAR GLUT: too many panels, energy stocks sink',
    recovery: 'Solar makers merge and cut. The sector steadies' } },
  { id: 'space', name: 'Space Dust', tgt: 'tech', head: {
    build: 'Space stocks lift off as launch companies promise moon hotels',
    peak: 'Space mania: every tech firm adds "orbital" to its name',
    crash: 'SPACE DUST: launch delays pile up, space stocks fall to earth',
    recovery: 'The space hype fades. Real launch companies carry on' } },
  { id: 'mall', name: 'The Mall Crash', tgt: 'retail', head: {
    build: 'Shoppers spend like never before. Store chains open everywhere',
    peak: 'Retail stocks at records. Malls plan new wings',
    crash: 'THE MALL CRASH: shoppers stop spending, retail stocks tumble',
    recovery: 'Stores close the weak spots. Shoppers return slowly' } },
];

/**
 * World events (DESIGN §6.3). Moves are percent ranges [lo, hi] (a single number = fixed).
 * `stocks`: market or sector moves on regular stocks.
 * @typedef {{id:string, text:string, OIL?:number[], GOLD?:number[], WHEAT?:number[], stocks?:Record<string, number>}} WorldEvent
 */

/** @type {WorldEvent[]} */
export const WORLD_EVENTS = [
  { id: 'hurricane', text: 'Hurricane hits the Gulf. Oil rigs shut down', OIL: [6, 15], GOLD: [1, 1], stocks: { energy: 3 } },
  { id: 'oilfield', text: 'Huge new oil field found offshore', OIL: [-12, -5], stocks: { energy: -2 } },
  { id: 'border', text: 'Border conflict flares between two oil producers', OIL: [8, 8], GOLD: [5, 10], WHEAT: [3, 3], stocks: { market: -2 } },
  { id: 'drought', text: 'Drought spreads across the plains', WHEAT: [10, 25], stocks: { retail: -1 } },
  { id: 'harvest', text: 'Farmers report a record harvest', WHEAT: [-15, -8] },
  { id: 'cut', text: 'Central bank surprises with a rate cut', OIL: [2, 2], GOLD: [-3, -3], stocks: { market: 2 } },
  { id: 'hike', text: 'Central bank surprises with a rate hike', OIL: [-2, -2], GOLD: [2, 2], stocks: { market: -3, finance: 2 } },
  { id: 'mine', text: 'Miners strike at the biggest gold mine', GOLD: [4, 4] },
  { id: 'canal', text: 'Shipping canal blocked by a stuck cargo ship', OIL: [5, 5], GOLD: [1, 1], WHEAT: [4, 4], stocks: { retail: -2 } },
  { id: 'peace', text: 'Peace deal signed after long talks', OIL: [-6, -6], GOLD: [-4, -4], WHEAT: [-2, -2], stocks: { market: 2 } },
];

/**
 * Eras (DESIGN §7.3), each 10 game years from Y1. After the last, the list repeats with "Neo-".
 * @typedef {{name:string, hot:string[], fade:string[], fut:{id:string, name:string, px:number, mult:number, beta:number}|null}} Era
 */

/** @type {Era[]} */
export const ERAS = [
  { name: 'The App Boom', hot: ['tech', 'retail'], fade: ['energy'], fut: null },
  { name: 'The Robot Age', hot: ['tech', 'finance'], fade: ['retail'], fut: { id: 'LITH', name: 'Lithium Futures', px: 2400, mult: 1000, beta: 0.5 } },
  { name: 'The Green Rush', hot: ['energy', 'pharma'], fade: ['finance'], fut: { id: 'CRBN', name: 'Carbon Credit Futures', px: 8500, mult: 100, beta: 0.3 } },
  { name: 'The Space Race', hot: ['tech', 'energy'], fade: ['pharma'], fut: { id: 'HE3', name: 'Helium-3 Futures', px: 120000, mult: 10, beta: 0.4 } },
  { name: 'The Bio Age', hot: ['pharma', 'retail'], fade: ['tech'], fut: { id: 'WATR', name: 'Water Futures', px: 4200, mult: 500, beta: 0.1 } },
];

/** Era headlines when it begins: {E} is the era name. */
export const ERA_HEAD = [
  'A new era begins: {E}',
  'Investors pile into the hot sectors of {E}',
  'Old favorites fall behind as {E} takes off',
];

/** Name parts for generated companies (DESIGN §7.1), per sector. */
export const NAME_PARTS = {
  tech: { a: ['Quant', 'Byte', 'Neur', 'Cirq', 'Synth', 'Vex', 'Lumi', 'Datr', 'Opt', 'Kode'], b: ['ix', 'ora', 'ly', 'io', 'net', 'iq', 'gen', 'ware'] },
  energy: { a: ['Volt', 'Ember', 'Gale', 'Terra', 'Flux', 'Solis', 'Petra', 'Arc'], b: [' Power', ' Energy', 'gen', ' Grid', ' Fuels'] },
  retail: { a: ['Brightleaf', 'Cozy', 'Maple', 'Urban', 'Fresh', 'Corner', 'Bold', 'Sunny'], b: [' Foods', ' Goods', ' Market', ' Outfitters', ' Brands'] },
  pharma: { a: ['Cura', 'Viva', 'Genu', 'Thera', 'Medi', 'Bios', 'Nova', 'Hela'], b: ['gen', 'thera', ' Labs', 'cyte', ' Bio'] },
  finance: { a: ['Ledger', 'Summit', 'Harbor', 'Granite', 'Beacon', 'Keystone', 'Oak', 'Prime'], b: [' Bank', ' Capital', ' Trust', ' Lending', ' Financial'] },
};

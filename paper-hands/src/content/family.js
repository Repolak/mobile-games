// @ts-check
/**
 * Family events (DESIGN §12): parents, your sibling Sam, kids. These never roll at random:
 * sim/family.js queues them. Text keys: {sam} {they} {them} {their} (Sam's pronouns),
 * {kid} {kthey} {kthem} {ktheir} (the kid's), {amt} (money, already inflated), {parent} (Mom or Dad).
 * fx.bank is in year-1 cents (× CPI when it applies). `act` runs extra logic in sim/family.js.
 * `trait` on a kid choice: [trait id, chance] (Mentor's Touch CH10 raises the chance ×1.25).
 */

/** @typedef {import('./life.js').Fx} Fx */
/** @typedef {{label:string, fx:Fx, act?:string, trait?:[string, number]}} FamChoice */
/** @typedef {{id:string, w:number, text:string, choices:FamChoice[], band?:number}} FamEvent */

/** @type {FamEvent[]} */
export const FAMILY_EVENTS = [
  // Parents
  { id: 'carepkg', w: 0, text: '{parent} sent a care package. There is grocery money inside.',
    choices: [{ label: 'Call to say thanks', fx: { bank: 20000, mood: 4, stress: -3 } }] },
  { id: 'pride', w: 0, text: 'Your parents visit. They saw you in the news and want the full tour.',
    choices: [{ label: 'Show them around', fx: { mood: 15, stress: -5 } }] },
  { id: 'pscare', w: 0, text: '{parent} has a health scare. The hospital bill is {amt}.',
    choices: [{ label: 'Pay it ({amt})', fx: { mood: 5 }, act: 'pscarePay' }, { label: "I can't right now", fx: { mood: -10, stress: 8 }, act: 'pscareNo' }] },
  { id: 'pretire', w: 0, text: 'Your parents want to retire, but they can\'t afford it. Help with {amt} a month?',
    choices: [{ label: 'Help them retire', fx: { mood: 10 }, act: 'pretire' }, { label: 'Not now', fx: { mood: -5 } }] },
  { id: 'pcare', w: 0, text: 'Your parents need help at home now. What do you do?',
    choices: [
      { label: 'Assisted living ({amt}/mo)', fx: {}, act: 'pcareHome' },
      { label: 'Premium care (2.7× that)', fx: { mood: 5 }, act: 'pcarePremium' },
      { label: 'They move in with you', fx: { mood: 5, stress: 5 }, act: 'pcareMove' },
    ] },
  { id: 'pbye', w: 0, text: '{parent} passed away peacefully. They left you {amt}.',
    choices: [{ label: 'Say goodbye', fx: {}, act: 'pbye' }] },
  { id: 'elder', w: 0, text: 'The old you calls from the porch with a trading story and some advice.',
    choices: [{ label: 'Listen (+300 XP)', fx: { xp: 300, mood: 4 } }, { label: 'Busy, call back later', fx: { mood: -2 } }] },
  // Sam
  { id: 'samloan', w: 0, text: '{sam} asks to borrow {amt}. {They} promise{s} to pay you back.',
    choices: [{ label: 'Lend it', fx: { mood: 4 }, act: 'samLend' }, { label: 'Say no', fx: { mood: -4 } }] },
  { id: 'samrepay', w: 0, text: '{sam} paid you back {amt}. With a thank-you note.',
    choices: [{ label: 'Nice', fx: { mood: 4 } }] },
  { id: 'samjob', w: 0, text: '{sam} asks for a job at one of your businesses.',
    choices: [{ label: 'Hire {them}', fx: { mood: 6 }, act: 'samHire' }, { label: 'Keep family out of it', fx: { mood: -3 } }] },
  { id: 'saminv', w: 0, text: '{sam} wants you to manage {amt} of {their} savings in your broker account.',
    choices: [{ label: 'Take it on', fx: { mood: 4 }, act: 'samInvest' }, { label: 'Too much pressure', fx: {} }] },
  { id: 'samloss', w: 0, text: '{sam}\'s money is down more than 30% with you. {They} {are} upset. Cover the {amt} loss?',
    choices: [{ label: 'Cover it ({amt})', fx: { mood: 4 }, act: 'samCover' }, { label: "I can't", fx: { mood: -15, stress: 8 }, act: 'samOut' }] },
  { id: 'samback', w: 0, text: '{sam} takes {their} money back: {amt}. ',
    choices: [{ label: 'OK', fx: {}, act: 'samReturn' }] },
  { id: 'samwed', w: 0, text: '{sam} is getting married!',
    choices: [{ label: 'Generous gift ($2,000)', fx: { bank: -200000, mood: 8 } }, { label: 'A card and $100', fx: { bank: -10000, mood: -2 } }] },
  { id: 'sambiz', w: 0, text: '{sam} has a business idea and asks for {amt}. Most of these fail.',
    choices: [{ label: 'Invest {amt}', fx: {}, act: 'samBiz' }, { label: 'Pass', fx: {} }] },
  { id: 'sambizwin', w: 0, text: '{sam}\'s business took off! Your share: {amt}.',
    choices: [{ label: 'Amazing', fx: { mood: 10 } }] },
  { id: 'sambizfail', w: 0, text: '{sam}\'s business closed. Your money is gone.',
    choices: [{ label: 'It happens', fx: { mood: -4 } }] },
  // Kids
  { id: 'expecting', w: 0, text: 'Your partner has news: "What if we had a baby?"',
    choices: [{ label: "Let's do it", fx: { mood: 10 }, act: 'expect' }, { label: 'Not now', fx: { love: -4 }, act: 'pause' }] },
  { id: 'adopt', w: 0, text: 'A friend at the agency says a child needs a home. Adopt?',
    choices: [{ label: 'Yes', fx: { mood: 12 }, act: 'adopt' }, { label: 'Not now', fx: {} }] },
  { id: 'born', w: 0, text: '{kid} is born! Welcome to the family.',
    choices: [{ label: '❤', fx: { mood: 20, stress: 5 } }] },
  { id: 'school', w: 0, text: '{kid} starts school. Private school costs {amt} a month.',
    choices: [{ label: 'Private school', fx: {}, act: 'private', trait: ['educated', 0.3] }, { label: 'Public school', fx: {} }] },
];

/** Kid events by age band: 0 (0–5), 1 (6–12), 2 (13–17), 3 (18–21). Choice 0 is the "better" one. */
/** @type {FamEvent[]} */
export const KID_EVENTS = [
  { id: 'k_steps', w: 1, band: 0, text: '{kid} takes {ktheir} first steps toward your trading desk.',
    choices: [{ label: 'Close the laptop and cheer', fx: { energy: -10, mood: 8 }, trait: ['calm', 0.6] }, { label: 'Film it, back to charts', fx: {}, trait: ['restless', 0.3] }] },
  { id: 'k_night', w: 1, band: 0, text: 'Sleepless nights: {kid} is teething.',
    choices: [{ label: 'Take the night shift', fx: { energy: -20 }, trait: ['calm', 0.6] }, { label: 'Earplugs', fx: { love: -5 }, trait: ['restless', 0.3] }] },
  { id: 'k_blocks', w: 1, band: 0, text: '{kid} builds a tower of blocks and counts them out loud.',
    choices: [{ label: 'Count along ($30 toys)', fx: { bank: -3000, mood: 5 }, trait: ['mathwhiz', 0.6] }, { label: 'Nice, buddy', fx: {} }] },
  { id: 'k_fair', w: 1, band: 1, text: '{kid} wants help with a science fair project.',
    choices: [{ label: 'Spend the weekend on it', fx: { energy: -15, mood: 6 }, trait: ['mathwhiz', 0.6] }, { label: 'Buy a kit ($60)', fx: { bank: -6000 } }] },
  { id: 'k_lemon', w: 1, band: 1, text: '{kid} wants to run a lemonade stand.',
    choices: [{ label: 'Fund it and teach margins ($40)', fx: { bank: -4000, mood: 5 }, trait: ['hustler', 0.6] }, { label: 'Too hot out', fx: {} }] },
  { id: 'k_bully', w: 1, band: 1, text: '{kid} came home upset. A bully at school.',
    choices: [{ label: 'Talk it through, every night', fx: { energy: -10, stress: 4 }, trait: ['tough', 0.6] }, { label: '"Ignore them"', fx: {}, trait: ['restless', 0.3] }] },
  { id: 'k_play', w: 1, band: 1, text: '{kid} got the lead in the school play.',
    choices: [{ label: 'Front row, every show', fx: { energy: -10, mood: 8 }, trait: ['charmer', 0.6] }, { label: 'Catch the last one', fx: {} }] },
  { id: 'k_trade', w: 1, band: 2, text: '{kid} asks you to teach {kthem} how to trade.',
    choices: [{ label: 'Teach the risk rules first', fx: { energy: -10 }, trait: ['careful', 0.6] }, { label: 'Hand over $500 to play with', fx: { bank: -50000 }, trait: ['risktaker', 0.6] }] },
  { id: 'k_car', w: 1, band: 2, text: '{kid} wants a car for {ktheir} 17th birthday.',
    choices: [{ label: 'Buy a used one ($8,000)', fx: { bank: -800000, mood: 5 }, trait: ['social', 0.6] }, { label: '"Earn it."', fx: {}, trait: ['driven', 0.5] }] },
  { id: 'k_heart', w: 1, band: 2, text: '{kid}\'s first heartbreak.',
    choices: [{ label: 'Ice cream and a long talk', fx: { energy: -8, mood: 4 }, trait: ['social', 0.6] }, { label: 'Give {kthem} space', fx: {} }] },
  { id: 'k_college', w: 1, band: 3, text: '{kid} has to choose: college or a gap year.',
    choices: [{ label: 'Pay for college ($40,000)', fx: { bank: -4000000 }, trait: ['educated', 0.6] }, { label: 'Gap year', fx: {}, trait: ['streetsmart', 0.6] }] },
  { id: 'k_firm', w: 1, band: 3, text: '{kid} wants to work with you and learn the business.',
    choices: [{ label: 'Take {kthem} under your wing', fx: { energy: -10, mood: 6 }, trait: ['driven', 0.6] }, { label: 'Find your own way first', fx: {}, trait: ['streetsmart', 0.4] }] },
];

/** Kid traits and what they give an heir (DESIGN §12.4). Max 4 per kid. */
export const KID_TRAITS = {
  mathwhiz: { name: 'Math Whiz', heir: '+2 skill points' },
  risktaker: { name: 'Risk Taker', heir: '+2 skill points' },
  hustler: { name: 'Hustler', heir: '+2 skill points' },
  charmer: { name: 'Charmer', heir: '+2 skill points' },
  calm: { name: 'Calm', heir: 'Stress from losses and work −10%' },
  driven: { name: 'Driven', heir: 'XP +10%' },
  educated: { name: 'Educated', heir: 'Starts with a degree' },
  streetsmart: { name: 'Street Smart', heir: '+5 reputation' },
  careful: { name: 'Careful', heir: 'Loss stress −20%' },
  tough: { name: 'Tough', heir: '+10 max energy' },
  social: { name: 'Social', heir: 'Starts with friends 70' },
  restless: { name: 'Restless', heir: 'Mood −5 (a flaw)' },
};

/** Legacy perks (DESIGN §13.3): cost per rank, max ranks. */
export const PERKS = [
  { id: 'cash', name: 'Starting cash', cost: 1, max: 20, text: '+$1,000 in the bank' },
  { id: 'points', name: 'Starting points', cost: 3, max: 10, text: '+1 skill point' },
  { id: 'sharp', name: 'Sharper tools', cost: 2, max: 8, text: 'Tool noise −5%' },
  { id: 'name', name: 'Family name', cost: 2, max: 10, text: 'Credit +10, job odds +3%, reputation +1' },
];

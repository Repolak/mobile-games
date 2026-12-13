// @ts-check
/**
 * Life events. `when` decides if an event can fire. {sym} in text = a random stock name.
 * fx fields: bank (cents), energy, stress, health, mood, xp, tip (chance it comes true), rentUp (%).
 */

/** @typedef {import('../sim/state.js').State} State */
/** @typedef {import('./life.js').Fx} Fx */
/** @typedef {{id:string, w:number, when?:(s:State)=>boolean, text:string, choices:{label:string, fx:Fx}[]}} LifeEvent */

/** @type {LifeEvent[]} */
export const LIFE_EVENTS = [
  {
    id: 'car', w: 3, when: (s) => !!s.fin.car, text: 'Your car makes a horrible grinding noise on the way home.',
    choices: [{ label: 'Fix it ($450)', fx: { bank: -45000 } }, { label: 'Take the bus for a while', fx: { stress: 8, energy: -10 } }],
  },
  {
    id: 'loan', w: 2, when: (s) => s.bank > 50000, text: 'A friend asks to borrow $300 "until payday".',
    choices: [{ label: 'Lend it', fx: { bank: -30000, mood: 6 } }, { label: 'Say no', fx: { mood: -4 } }],
  },
  {
    id: 'tip', w: 3, text: 'A coworker swears {sym} is about to pop.',
    choices: [{ label: 'Make a mental note', fx: { tip: 0.55 } }, { label: 'Ignore it', fx: {} }],
  },
  {
    id: 'hype', w: 2, text: 'A forum post with 4,000 rocket emojis says {sym} is "going to the moon".',
    choices: [{ label: 'Interesting…', fx: { tip: 0.35 } }, { label: 'Close the app', fx: { stress: -2 } }],
  },
  {
    id: 'overtime', w: 3, when: (s) => !!s.life.job, text: 'Your boss offers paid overtime this weekend.',
    choices: [{ label: 'Take it (+$220)', fx: { bank: 22000, energy: -25, stress: 6 } }, { label: 'Pass', fx: {} }],
  },
  {
    id: 'family', w: 1, text: 'Family emergency. Your sister needs help with a bill.',
    choices: [{ label: 'Send $800', fx: { bank: -80000, mood: 4 } }, { label: 'Send $200', fx: { bank: -20000, mood: -2 } }, { label: "I can't right now", fx: { mood: -10, stress: 8 } }],
  },
  {
    id: 'rentup', w: 1, text: 'Your landlord is raising the rent 5% from next month.',
    choices: [{ label: 'Ugh. Fine.', fx: { rentUp: 5, stress: 4 } }],
  },
  {
    id: 'date', w: 2, when: (s) => !s.social.partner, text: 'Someone from the gym asks you out.',
    choices: [{ label: 'Go ($60)', fx: { bank: -6000, mood: 14, stress: -8 } }, { label: 'Too busy trading', fx: { mood: -3 } }],
  },
  {
    id: 'phone', w: 2, text: 'You drop your phone. The screen shatters.',
    choices: [{ label: 'Repair it ($180)', fx: { bank: -18000 } }, { label: 'Live with the cracks', fx: { stress: 4, mood: -3 } }],
  },
  {
    id: 'bonus', w: 1, when: (s) => !!s.life.job && s.life.job.level >= 1, text: 'Surprise bonus at work!',
    choices: [{ label: 'Nice (+$500)', fx: { bank: 50000, mood: 8 } }],
  },
  {
    id: 'cold', w: 2, text: 'You wake up with a nasty cold.',
    choices: [{ label: 'Tough it out', fx: { energy: -20, health: -5 } }, { label: 'Buy medicine ($25)', fx: { bank: -2500, health: -1 } }],
  },
  {
    id: 'wedding', w: 1, text: "A close friend's wedding invite arrives. Gift and travel add up.",
    choices: [{ label: 'Go ($400)', fx: { bank: -40000, mood: 15, stress: -10 } }, { label: 'Skip it', fx: { mood: -8 } }],
  },
  {
    id: 'insomnia', w: 4, when: (s) => s.life.stress >= 75, text: "You can't sleep. Candles flash when you close your eyes.",
    choices: [{ label: 'Take a night off screens', fx: { stress: -12, energy: 10 } }, { label: 'Push through', fx: { stress: 5, xp: 50 } }],
  },
  {
    id: 'mentor', w: 1, when: (s) => s.prog.level >= 2, text: 'An old floor trader at the café offers to show you a few tricks.',
    choices: [{ label: 'Buy them a coffee ($10)', fx: { bank: -1000, xp: 250 } }, { label: 'No thanks', fx: {} }],
  },
  {
    id: 'wallet', w: 1, text: 'You lose your wallet on the train.',
    choices: [{ label: 'Ugh (−$60)', fx: { bank: -6000, stress: 6 } }],
  },
  {
    id: 'jacket', w: 1, text: 'You find $20 in an old jacket.',
    choices: [{ label: 'Nice', fx: { bank: 2000, mood: 3 } }],
  },
  {
    id: 'mom', w: 3, when: (s) => s.today.realized < -20000, text: 'Your mom calls. She can tell something is wrong.',
    choices: [{ label: 'Talk it out', fx: { stress: -10, mood: 5 } }, { label: '"I\'m fine."', fx: { stress: 3 } }],
  },
  {
    id: 'laptop', w: 1, text: 'Your laptop dies in the middle of the evening.',
    choices: [{ label: 'New laptop ($900)', fx: { bank: -90000 } }, { label: 'Use the old one', fx: { stress: 5 } }],
  },
  {
    id: 'book', w: 2, text: 'A library book on market history catches your eye.',
    choices: [{ label: 'Read it tonight', fx: { xp: 120, energy: -8 } }, { label: 'Maybe later', fx: {} }],
  },
  {
    id: 'itch', w: 4, when: (s) => s.gamble.habit > 40, text: 'Your phone buzzes: "Free $50 casino credit, tonight only!"',
    choices: [{ label: 'Just a quick visit (−$250)', fx: { bank: -25000, mood: 4, habit: 6 } }, { label: 'Delete the app', fx: { stress: 6, habit: -8 } }],
  },
  {
    id: 'partnerfight', w: 3, when: (s) => !!s.social.partner && s.life.stress > 60, text: 'You snap at your partner after a rough day.',
    choices: [{ label: 'Apologize with flowers ($50)', fx: { bank: -5000, love: 6 } }, { label: 'Go to bed angry', fx: { love: -10, stress: 4 } }],
  },
  {
    id: 'partnertrip', w: 2, when: (s) => !!s.social.partner, text: 'Your partner wants a weekend trip away.',
    choices: [{ label: 'Book it ($600)', fx: { bank: -60000, love: 12, mood: 12, stress: -15 } }, { label: 'Maybe next month', fx: { love: -5 } }],
  },
  {
    id: 'breakin', w: 2, when: (s) => s.empire.chains.length > 0, text: 'Someone broke into one of your businesses overnight.',
    choices: [{ label: 'Fix it fast ($1,200)', fx: { bank: -120000, stress: 4 } }, { label: 'Cheap fix ($400)', fx: { bank: -40000, stress: 8, mood: -4 } }],
  },
  {
    id: 'tenant', w: 2, when: (s) => s.fin.homes.some((h) => h.rented), text: "Your tenant's water heater died.",
    choices: [{ label: 'Replace it ($900)', fx: { bank: -90000 } }, { label: 'Patch it ($250)', fx: { bank: -25000, stress: 5 } }],
  },
  {
    id: 'reunion', w: 2, when: (s) => s.social.friends < 40, text: 'An old friend messages: "We never see you anymore."',
    choices: [{ label: 'Make plans ($50)', fx: { bank: -5000, friends: 12, mood: 6 } }, { label: 'Leave it on read', fx: { friends: -6, mood: -3 } }],
  },
  {
    id: 'poker', w: 2, when: (s) => s.social.friends > 50, text: 'Your friends invite you to a poker night.',
    choices: [{ label: 'Buy in ($100)', fx: { bank: -10000, friends: 8, mood: 8, habit: 2 } }, { label: 'Pass', fx: {} }],
  },
  {
    id: 'raffle', w: 1, text: 'You win the office raffle!',
    choices: [{ label: 'Take the $150', fx: { bank: 15000, mood: 6 } }],
  },
];

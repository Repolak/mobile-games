// @ts-check
/** Names, partner traits and sports teams. All fictional. */

export const NAMES = ['Alex', 'Sam', 'Jordan', 'Riley', 'Casey', 'Morgan', 'Jamie', 'Taylor', 'Quinn', 'Avery', 'Rowan', 'Skyler', 'Devon', 'Reese', 'Emery', 'Parker'];

/** Each trait changes what your partner cares about. */
export const TRAITS = {
  saver: { name: 'a saver', likes: 'when you save money', hates: 'gambling and debt' },
  spender: { name: 'a big spender', likes: 'fancy dates', hates: 'being stuck at home' },
  ambitious: { name: 'ambitious', likes: 'career wins', hates: 'unemployment' },
  chill: { name: 'laid-back', likes: 'calm evenings', hates: 'when you are stressed' },
};
export const TRAIT_IDS = Object.keys(TRAITS);

export const TEAMS = [
  ['Harbor Hawks', 72], ['Iron Foxes', 66], ['Lakeside Lynx', 61], ['Desert Comets', 58],
  ['Northside Bears', 55], ['Riverton Rockets', 52], ['Summit Owls', 49], ['Bayview Sharks', 46],
  ['Granite Wolves', 43], ['Maple Moose', 39],
];

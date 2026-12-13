// @ts-check
/** Casino (slots, roulette, blackjack, scratch cards) and the weekend sportsbook. Money in int cents. */
import { T } from './tuning.js';
import { chance, rand, randInt, normal } from './rng.js';

/** Whole number lo..hi inclusive. @param {number[]} rs @param {number} lo @param {number} hi */
const between = (rs, lo, hi) => lo + randInt(rs, hi - lo + 1);
import { TEAMS } from '../content/social.js';
import { msg, addIncome, clamp, fmtUsd, clampS } from './life.js';
import { dateOf } from './clock.js';

/** @typedef {import('./state.js').State} State */

const REELS = ['🍒', '🍋', '🔔', '⭐', '💎', '7️⃣'];
/** Slot outcomes: [multiplier, chance]. Pays back about 92%. */
const SLOT_TABLE = [[100, 0.002], [20, 0.008], [5, 0.04], [2, 0.12], [1, 0.12]];
/** Scratch card ($5): [win, chance]. */
const SCRATCH = [[100000000, 0.000001], [50000, 0.001], [2000, 0.02], [500, 0.12]];

/** Can the player gamble now? Returns an error or null. Using the casino takes one evening slot. @param {State} s */
function canPlay(s) {
  if (s.phase !== 'evening') return 'The casino is open in the evening';
  if (s.pendingEvent) return 'Answer the event first';
  if (s.gamble.visit !== s.day) {
    if (s.slots <= 0) return 'No time left tonight';
    s.slots--;
    s.gamble.visit = s.day;
    s.gamble.habit = Math.min(100, s.gamble.habit + (s.nodes.NV20 ? 1.5 : 3));
  }
  return null;
}

/** @param {State} s @param {number} bet */
function checkBet(s, bet) {
  if (!Number.isInteger(bet) || bet < 100) return 'Minimum bet is $1';
  if (bet > s.bank) return 'Not enough in the bank';
  return null;
}

/** Book a result: money moves, mood and habit react. @param {State} s @param {number} bet @param {number} back total paid back @param {string} label */
function settle(s, bet, back, label) {
  s.bank -= bet;
  if (back > 0) s.bank += back;
  const net = back - bet;
  s.gamble.net += net;
  s.today.gamble += net;
  s.gamble.habit = Math.min(100, s.gamble.habit + (s.nodes.NV20 ? 0.2 : 0.4));
  const scale = Math.max(50000, s.bank);
  if (net > 0) s.life.mood = clamp(s.life.mood + Math.min(10, (40 * net) / scale));
  else if (!s.nodes.NV20) s.life.stress = clampS(s, s.life.stress + Math.min(6, (25 * -net) / scale));
  s.gamble.last = { label, net };
}

/**
 * One casino play. Returns an error or null; the result is in s.gamble.last.
 * @param {State} s @param {'slots'|'roulette'|'scratch'} game @param {number} bet @param {string} [pick]
 */
export function playCasino(s, game, bet, pick) {
  if (game === 'scratch') bet = 500;
  const e = checkBet(s, bet) || canPlay(s);
  if (e) return e;
  const rs = s.rng.life;
  if (game === 'slots') {
    const u = rand(rs);
    let acc = 0;
    let mult = 0;
    for (const [m, p] of SLOT_TABLE) { acc += p; if (u < acc) { mult = m; break; } }
    const sym = mult >= 100 ? 5 : mult >= 20 ? 4 : mult >= 5 ? 3 : mult >= 2 ? 2 : -1;
    /** @type {string[]} */
    let reels;
    if (sym >= 0) reels = [REELS[sym], REELS[sym], REELS[sym]];
    else if (mult === 1) reels = ['🍒', '🍒', REELS[1 + between(rs, 0, 4)]];
    else {
      const a = between(rs, 1, 5), b = between(rs, 0, 5);
      let c = between(rs, 0, 5);
      if (c === a && a === b) c = (c + 1) % 6;
      reels = [REELS[a], REELS[b], REELS[c]];
    }
    settle(s, bet, bet * mult, reels.join(' '));
    return null;
  }
  if (game === 'roulette') {
    const n = between(rs, 0, 37); // 37 = 00
    const red = [1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36].includes(n);
    const label = n === 37 ? '00 green' : n === 0 ? '0 green' : `${n} ${red ? 'red' : 'black'}`;
    let back = 0;
    if (pick === 'red' && red) back = bet * 2;
    else if (pick === 'black' && !red && n > 0 && n < 37) back = bet * 2;
    else if (pick === 'green' && (n === 0 || n === 37)) back = bet * 18;
    else if (pick !== 'red' && pick !== 'black' && pick !== 'green') return 'Pick red, black or green';
    settle(s, bet, back, label);
    return null;
  }
  if (game === 'scratch') {
    const u = rand(rs);
    let acc = 0;
    let win = 0;
    for (const [w, p] of SCRATCH) { acc += p; if (u < acc) { win = w; break; } }
    settle(s, bet, win, win ? `Winner: ${fmtUsd(win)}` : 'No luck');
    if (win >= 50000) msg(s, 'good', `Scratch card win: ${fmtUsd(win)}!`);
    return null;
  }
  return 'Unknown game';
}

// ---------- blackjack ----------

/** Card value 1..13 drawn from an endless shoe. @param {State} s */
const draw = (s) => between(s.rng.life, 1, 13);

/** Best hand total (aces 1 or 11). @param {number[]} cards */
export function handTotal(cards) {
  let t = 0, aces = 0;
  for (const c of cards) { t += Math.min(10, c); if (c === 1) aces++; }
  while (aces > 0 && t + 10 <= 21) { t += 10; aces--; }
  return t;
}

/** @param {number} c */
export const cardName = (c) => (c === 1 ? 'A' : c === 11 ? 'J' : c === 12 ? 'Q' : c === 13 ? 'K' : String(c));

/**
 * Blackjack: deal, hit, stand, double. Dealer stands on 17. Blackjack pays 3:2.
 * @param {State} s @param {'deal'|'hit'|'stand'|'double'} act @param {number} [bet]
 */
export function blackjack(s, act, bet = 0) {
  const g = s.gamble;
  if (act === 'deal') {
    if (g.bj && !g.bj.done) return 'Finish this hand first';
    const e = checkBet(s, bet) || canPlay(s);
    if (e) return e;
    g.bj = { bet, p: [draw(s), draw(s)], d: [draw(s), draw(s)], done: false, out: '' };
    if (handTotal(g.bj.p) === 21) finishBj(s);
    return null;
  }
  const h = g.bj;
  if (!h || h.done) return 'Deal a new hand';
  if (s.phase !== 'evening') { finishBj(s); return null; }
  if (act === 'hit') {
    h.p.push(draw(s));
    if (handTotal(h.p) >= 21) finishBj(s);
    return null;
  }
  if (act === 'double') {
    if (h.p.length !== 2) return 'Double only on your first two cards';
    if (h.bet * 2 > s.bank) return 'Not enough in the bank to double';
    h.bet *= 2;
    h.p.push(draw(s));
    finishBj(s);
    return null;
  }
  finishBj(s);
  return null;
}

/** Dealer plays, then settle. @param {State} s */
function finishBj(s) {
  const h = s.gamble.bj;
  if (!h || h.done) return;
  const pt = handTotal(h.p);
  const natural = pt === 21 && h.p.length === 2;
  if (pt <= 21 && !natural) while (handTotal(h.d) < 17) h.d.push(draw(s));
  const dt = handTotal(h.d);
  const dNat = dt === 21 && h.d.length === 2;
  let back = 0;
  if (pt > 21) h.out = 'Bust';
  else if (natural && !dNat) { back = Math.round(h.bet * 2.5); h.out = 'Blackjack!'; }
  else if (dt > 21) { back = h.bet * 2; h.out = 'Dealer busts. You win!'; }
  else if (pt > dt) { back = h.bet * 2; h.out = 'You win!'; }
  else if (pt === dt) { back = h.bet; h.out = 'Push'; }
  else h.out = 'Dealer wins';
  h.done = true;
  settle(s, h.bet, back, h.out);
}

// ---------- sportsbook ----------

/** Make this week's five games (played Saturday). @param {State} s */
export function newWeek(s) {
  const g = s.gamble;
  const rs = s.rng.life;
  g.ratings = g.ratings.map((r) => Math.max(30, Math.min(80, Math.round((r + normal(rs) * 2.5) * 10) / 10)));
  const order = TEAMS.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) { const j = between(rs, 0, i); [order[i], order[j]] = [order[j], order[i]]; }
  g.games = [];
  for (let i = 0; i < 10; i += 2) {
    const a = order[i], b = order[i + 1];
    const pa = 1 / (1 + Math.pow(10, (g.ratings[b] - g.ratings[a] - 3) / 25));
    const odds = (/** @type {number} */ p) => Math.max(1.05, Math.round((1 / (p * (1 + T.VIG))) * 100) / 100);
    g.games.push({ a, b, pa: Math.round(pa * 1000) / 1000, oa: odds(pa), ob: odds(1 - pa) });
  }
  g.bets = [];
}

/**
 * Place a bet on this weekend's games. side 0 = home team, 1 = away team.
 * @param {State} s @param {number} game @param {number} side @param {number} amt
 */
export function placeBet(s, game, side, amt) {
  const g = s.gamble;
  const gm = g.games[game];
  if (!gm) return 'No such game';
  if (side !== 0 && side !== 1) return 'Pick a team';
  if (dateOf(s.day).weekday >= 5) return 'Betting reopens Sunday';
  const e = checkBet(s, amt);
  if (e) return e;
  if (g.bets.length >= 10) return 'Max 10 bets a week';
  s.bank -= amt;
  g.bets.push({ game, side, amt, odds: side === 0 ? gm.oa : gm.ob });
  g.habit = Math.min(100, g.habit + (s.nodes.NV20 ? 0.5 : 1));
  msg(s, 'info', `Bet ${fmtUsd(amt)} on the ${TEAMS[side === 0 ? gm.a : gm.b][0]}.`);
  return null;
}

/** Saturday: play the games, pay winners, start a new week. @param {State} s */
export function playWeek(s) {
  const g = s.gamble;
  const rs = s.rng.life;
  const wins = g.games.map((gm) => (chance(rs, gm.pa) ? 0 : 1));
  g.results = g.games.map((gm, i) => `${TEAMS[wins[i] === 0 ? gm.a : gm.b][0]} beat the ${TEAMS[wins[i] === 0 ? gm.b : gm.a][0]}`);
  let back = 0, staked = 0;
  for (const b of g.bets) {
    staked += b.amt;
    if (wins[b.game] === b.side) back += Math.round(b.amt * b.odds);
  }
  if (g.bets.length) {
    if (back > 0) addIncome(s, back, 'Sports bets');
    const net = back - staked;
    g.net += net;
    s.today.gamble += net;
    msg(s, net >= 0 ? 'good' : 'bad', `Sports bets: ${net >= 0 ? 'won' : 'lost'} ${fmtUsd(Math.abs(net))} this weekend.`);
    if (net < 0 && !s.nodes.NV20) s.life.stress = clampS(s, s.life.stress + Math.min(8, (30 * -net) / Math.max(50000, s.bank)));
    else if (net >= 0) s.life.mood = clamp(s.life.mood + Math.min(10, (40 * net) / Math.max(50000, s.bank)));
  }
  newWeek(s);
}

/** Nightly habit decay. @param {State} s */
export function habitDecay(s) {
  const g = s.gamble;
  if (g.visit !== s.day) g.habit = Math.max(0, g.habit - T.HABIT_DECAY);
  if (g.bj && !g.bj.done) finishBj(s);
}

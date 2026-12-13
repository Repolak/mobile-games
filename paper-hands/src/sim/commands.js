// @ts-check
/** Every player action goes through applyCommand. */
import { T } from './tuning.js';
import { HOUSING, FOOD, UPGRADES } from '../content/life.js';
import { execute, bracketLegs } from './orders.js';
import { equity, maintenance, shortMV, netWorth, futMargin } from './portfolio.js';
import { skillLevel, buyNode, respec, cpi, cpx } from './progression.js';
import { handoff } from './family.js';
import { adoptCat, nameCat, petCat } from './cat.js';
import { reBuy, reSell, reRaise, reRefi, lotBuy, buildStart, chainBuy, chainStaff, chainAct, officeMove } from './empire.js';
import { goPublic, setStrategy, tender, takePrivate, merge, fundStart, fundMove, hire, fire, allocate } from './capital.js';
import { access, sneakCheck, doAction, msg, payBill, addIncome, housingOf, fmtUsd, vacation, luxury, gear, donate } from './life.js';
import { chooseEvent } from './events.js';
import { openMarket, sleep, nextDay } from './day.js';
import { careerOf, applyJob, enroll } from './career.js';
import * as F from './finance.js';
import { playCasino, blackjack, placeBet } from './gamble.js';
import { partnerAct } from './people.js';
import { buyOption, sellOption, writeOption, buySpread, optReserve } from './options.js';
import { listed, allHours } from './listings.js';
import { requestIpo } from './corporate.js';
import { allIn, hedge } from './plays.js';

/** @typedef {import('./state.js').State} State */

/**
 * @typedef {{type:'schedule', value:string}
 *  | {type:'openMarket'}
 *  | {type:'order', sym:string, side:'buy'|'sell', kind:'market'|'limit'|'stop', qty:number, price?:number, stop?:number, target?:number}
 *  | {type:'cancel', id:number}
 *  | {type:'transfer', amt:number, to:'bank'|'broker'}
 *  | {type:'action', id:string}
 *  | {type:'event', choice:number}
 *  | {type:'sleep'} | {type:'nextDay'}
 *  | {type:'food', id:string} | {type:'move', id:string} | {type:'upgrade', id:string}
 *  | {type:'repay', amt:number} | {type:'quit'} | {type:'margin', on:boolean}
 *  | {type:'apply', career:string} | {type:'enroll', course:string, loan:boolean}
 *  | {type:'savings', amt:number} | {type:'loan', amt:number} | {type:'loanPay', id:number, amt:number}
 *  | {type:'car', act:'buy'|'sell', id?:string, loan?:boolean}
 *  | {type:'home', act:'buy'|'sell'|'live'|'rent'|'unrent', id:string, loan?:boolean}
 *  | {type:'biz', act:'buy'|'up'|'sell', id:string}
 *  | {type:'casino', game:'slots'|'roulette'|'scratch', bet:number, pick?:string}
 *  | {type:'bj', act:'deal'|'hit'|'stand'|'double', bet?:number}
 *  | {type:'bet', game:number, side:number, amt:number}
 *  | {type:'partner', act:'movein'|'propose'|'breakup', big?:boolean}
 *  | {type:'opt', act:'buy'|'write', sym:string, kind:'call'|'put', strike:number, exp:number, qty:number}
 *  | {type:'opt', act:'spread', sym:string, kind:'call'|'put', strike:number, sell:number, exp:number, qty:number}
 *  | {type:'opt', act:'sell', id:number, qty:number}
 *  | {type:'node', id:string} | {type:'respec'}
 *  | {type:'seen'} | {type:'gear', kind:'rig'|'feed', lv:number} | {type:'lux', act:'buy'|'sell', id:string}
 *  | {type:'vacation', id:string} | {type:'donate', amt:number} | {type:'handoff', kid:number} | {type:'office', tier:number} | {type:'cat', act:string, name?:string}
 *  | {type:'re', act:string, i?:any, id?:any, pct?:any, loan?:boolean} | {type:'chain', act:any, id:string, i?:any}
 *  | {type:'stake', act:string, sym:string, strat?:any, other?:any, i?:any} | {type:'fund', act:string, name?:any, amt?:any, id?:any, pct?:any} | {type:'ipo', id:string, amt:number} | {type:'allin', sym:string, side:'buy'|'sell'} | {type:'hedge'}} Command
 */

/** @param {unknown} n */
const isPosInt = (n) => Number.isInteger(n) && /** @type {number} */ (n) > 0;

/**
 * Apply one command. Never throws on bad input; returns an error message instead.
 * @param {State} s
 * @param {Command} c
 * @returns {{ok:boolean, error?:string}}
 */
export function applyCommand(s, c) {
  const err = run(s, c);
  return err ? { ok: false, error: err } : { ok: true };
}

/** @param {State} s @param {Command} c @returns {string|null} */
function run(s, c) {
  if (s.phase === 'over') return 'The run is over';
  const l = s.life;
  switch (c.type) {
    case 'schedule': {
      if (s.phase !== 'morning') return 'Pick your day in the morning';
      if (s.schedule === 'hospital') return "You're in hospital";
      const c0 = careerOf(s);
      const dayJob = !!c0 && (c0.hours === 'day' || c0.hours === 'remote');
      const ok = l.job ? ['work', 'sick', ...(dayJob && skillLevel(s) >= 3 ? ['part'] : [])] : ['trader'];
      if (!ok.includes(c.value)) return 'Not an option today';
      s.schedule = /** @type {State['schedule']} */ (c.value);
      return null;
    }
    case 'openMarket':
      if (s.phase !== 'morning') return 'Market is not opening now';
      openMarket(s);
      return null;

    case 'order': {
      const def = s.defs[c.sym];
      if (!def) return 'Unknown ticker';
      if (skillLevel(s) < def.unlock) return `Unlocks at level ${def.unlock}`;
      if (!isPosInt(c.qty) || c.qty > 1e7) return 'Quantity must be a whole number';
      if (!listed(s, c.sym)) return 'Not trading any more';
      // Crypto and futures also trade in the evening (DESIGN §5.5). The first night trade takes a slot, unless Night Owl (NV23).
      const night = allHours(def) && s.phase === 'evening';
      if (!night) {
        const a = access(s);
        if (a.mode === 'no') return a.why;
      }
      const br = c.stop || c.target ? { stop: c.stop || 0, target: c.target || 0 } : null;
      if (br) {
        if (!s.nodes.NV2) return 'Brackets need the Brackets node (Nerve tree)';
        if (s.defs[c.sym].cls === 'fut') return 'No brackets on futures';
        if (!Number.isInteger(br.stop) || !Number.isInteger(br.target) || br.stop < 0 || br.target < 0) return 'Enter prices';
        const ref = c.kind === 'market' ? s.tickers[c.sym].px : /** @type {number} */ (c.price);
        const up = c.side === 'buy';
        if (br.stop && (up ? br.stop >= ref : br.stop <= ref)) return up ? 'Stop must be below the price' : 'Stop must be above the price';
        if (br.target && (up ? br.target <= ref : br.target >= ref)) return up ? 'Target must be above the price' : 'Target must be below the price';
        if (s.orders.length >= 18) return 'Too many open orders';
      }
      if (c.kind === 'market') {
        if (s.phase !== 'market' && !night) return 'Market is closed. Use a limit or stop order.';
        if (night && s.nightTrade !== s.day && !s.nodes.NV23) {
          if (s.pendingEvent) return 'Answer the event first';
          if (s.slots <= 0) return 'No time left tonight';
        }
        const e = execute(s, c.sym, c.side, c.qty);
        if (e) return e;
        if (br) { s.orders.push(...bracketLegs(s, c.sym, c.side, c.qty, br.stop, br.target)); msg(s, 'info', 'Bracket set'); }
        if (night && s.nightTrade !== s.day) { if (!s.nodes.NV23) s.slots--; s.nightTrade = s.day; }
        if (!night) sneakCheck(s);
        return null;
      }
      if (!isPosInt(c.price)) return 'Enter a price';
      if (s.orders.length >= 20) return 'Too many open orders';
      s.orders.push({ id: s.nextId++, sym: c.sym, side: c.side, type: c.kind, qty: c.qty, price: /** @type {number} */ (c.price), ...(br ? { br } : {}) });
      msg(s, 'info', `${c.kind === 'limit' ? 'Limit' : 'Stop'} ${c.side} ${c.qty} ${c.sym} @ ${fmtUsd(/** @type {number} */ (c.price))} placed`);
      if (s.phase === 'market') sneakCheck(s);
      return null;
    }
    case 'cancel': {
      const before = s.orders.length;
      s.orders = s.orders.filter((o) => o.id !== c.id);
      return s.orders.length === before ? 'No such order' : null;
    }
    case 'transfer': {
      if (!isPosInt(c.amt)) return 'Enter an amount';
      if (c.to === 'broker') {
        if (c.amt > s.bank) return 'Not enough in the bank';
        s.bank -= c.amt;
      } else {
        if (c.amt > s.cash) return 'Not enough cash in the broker account';
        // Keep stock maintenance plus the full futures margin after the withdrawal.
        if (equity(s) - c.amt < maintenance(s) + Math.round((1 - T.FUT_MAINT) * futMargin(s))) return 'That would trigger a margin call';
        if (c.amt > s.cash - futMargin(s) - optReserve(s)) return 'That cash backs your futures or sold puts';
        s.cash -= c.amt;
        s.today.xferOut += c.amt;
      }
      s.transfers.push({ amt: c.amt, to: c.to });
      msg(s, 'info', `${fmtUsd(c.amt)} on its way to your ${c.to === 'bank' ? 'bank' : 'broker'}. Arrives tomorrow.`);
      return null;
    }
    case 'action': return doAction(s, c.id);
    case 'event': return chooseEvent(s, c.choice);
    case 'sleep': return sleep(s);
    case 'nextDay': return nextDay(s);
    case 'seen': s.moments.shift(); return null;
    case 'gear': return gear(s, c.kind, c.lv);
    case 'lux': return luxury(s, c.act, c.id);
    case 'vacation': return vacation(s, c.id);
    case 'donate': return donate(s, c.amt);
    case 're': {
      if (c.act === 'buy') return reBuy(s, c.i, !!c.loan);
      if (c.act === 'sell') return reSell(s, c.id);
      if (c.act === 'raise') return reRaise(s, c.id, c.pct);
      if (c.act === 'refi') return reRefi(s, c.id);
      if (c.act === 'lot') return lotBuy(s, c.i);
      if (c.act === 'build') return buildStart(s, c.id, !!c.loan);
      return 'Unknown';
    }
    case 'chain': {
      if (c.act === 'buy') return chainBuy(s, c.id);
      if (c.act === 'hire') return chainStaff(s, c.id);
      if (c.act === 'fire') return chainStaff(s, c.id, c.i);
      if (c.act === 'ipo') return goPublic(s, 'chain', c.id);
      return chainAct(s, c.id, c.act);
    }
    case 'stake': {
      if (c.act === 'strategy') return setStrategy(s, c.sym, c.strat);
      if (c.act === 'tender') return tender(s, c.sym);
      if (c.act === 'private') return takePrivate(s, c.sym);
      if (c.act === 'merge') return merge(s, c.sym, c.other);
      if (c.act === 'ipo') return goPublic(s, 'private', c.i);
      return 'Unknown';
    }
    case 'fund': {
      if (c.act === 'start') return fundStart(s, c.name, c.amt);
      if (c.act === 'move') return fundMove(s, c.amt);
      if (c.act === 'hire') return hire(s, c.id);
      if (c.act === 'fire') return fire(s, c.id);
      if (c.act === 'alloc') return allocate(s, c.id, c.pct);
      return 'Unknown';
    }
    case 'office': return officeMove(s, c.tier);
    case 'cat': {
      if (c.act === 'adopt') return adoptCat(s, false);
      if (c.act === 'name') return nameCat(s, c.name);
      if (c.act === 'pet' || c.act === 'shoo') return petCat(s);
      return 'Unknown';
    }
    case 'handoff': return s.phase === 'evening' ? handoff(s, c.kid) : 'Hand off in the evening';

    case 'food': {
      if (!FOOD.some((f) => f.id === c.id)) return 'Unknown food';
      l.food = c.id;
      return null;
    }
    case 'move': {
      const h = HOUSING.find((x) => x.id === c.id);
      if (!h) return 'Unknown home';
      if (h.id === l.housing && !s.fin.home) return 'You already live here';
      const up = h.rent > housingOf(s).rent;
      const fee = cpx(s, up ? h.rent : h.rent / 2);
      if (fee > s.bank) return `Moving costs ${fmtUsd(fee)} (deposit). Not enough in the bank.`;
      payBill(s, fee, `Moving to ${h.name}`);
      l.housing = h.id;
      l.rentMult = 1;
      s.fin.home = null;
      msg(s, 'good', `You moved into a ${h.name.toLowerCase()}.`);
      return null;
    }
    case 'upgrade': {
      const u = UPGRADES.find((x) => x.id === c.id);
      if (!u) return 'Unknown item';
      if (l.upgrades[u.id]) return 'Already owned';
      const cost = cpx(s, u.cost);
      if (cost > s.bank) return 'Not enough in the bank';
      payBill(s, cost, u.name);
      l.upgrades[u.id] = true;
      msg(s, 'good', `Bought: ${u.name}`);
      return null;
    }
    case 'repay': {
      if (!isPosInt(c.amt)) return 'Enter an amount';
      const amt = Math.min(c.amt, s.debt, s.bank);
      if (amt <= 0) return s.debt <= 0 ? 'No debt' : 'Not enough in the bank';
      s.bank -= amt;
      s.debt -= amt;
      return null;
    }
    case 'quit': {
      if (!l.job) return 'No job to quit';
      addIncome(s, l.job.accrued, 'Final paycheck');
      l.past = { career: l.job.career, level: l.job.level, day: s.day };
      l.job = null;
      l.quit = true;
      if (netWorth(s) >= T.QUIT_RICH * cpi(s)) s.flags.quitRich = true;
      if (s.phase === 'morning' || s.phase === 'market') s.schedule = 'trader';
      msg(s, 'good', 'You quit your job. Full-time trader now!');
      return null;
    }
    case 'node': return buyNode(s, c.id);
    case 'ipo': return requestIpo(s, c.id, c.amt);
    case 'allin': return allIn(s, c.sym, c.side);
    case 'hedge': return hedge(s);
    case 'respec': return respec(s, netWorth(s));
    case 'margin': {
      if (c.on) {
        if (skillLevel(s) < 4) return 'Margin unlocks at level 4';
        if (equity(s) < T.MARGIN_MIN_EQUITY) return `Margin needs ${fmtUsd(T.MARGIN_MIN_EQUITY)} in the broker account`;
        s.marginOn = true;
        msg(s, 'info', 'Margin on: 2× buying power and short selling.');
      } else {
        if (s.cash < 0 || shortMV(s) > 0) return 'Pay back the margin loan and close shorts first';
        s.marginOn = false;
      }
      return null;
    }
    case 'apply': return applyJob(s, c.career);
    case 'enroll': return enroll(s, c.course, !!c.loan);
    case 'savings': return F.moveSavings(s, c.amt);
    case 'loan': {
      if (!isPosInt(c.amt)) return 'Enter an amount';
      const rate = F.loanRate(s, 'personal');
      if (rate === null) return 'Loan denied: credit score too low';
      if (c.amt > F.personalLimit(s)) return `The bank will lend you at most ${fmtUsd(F.personalLimit(s))}`;
      F.addLoan(s, 'personal', 'Personal loan', c.amt, 36, rate, null);
      s.bank += c.amt;
      msg(s, 'info', `Loan approved: ${fmtUsd(c.amt)} at ${(rate * 100).toFixed(1)}%.`);
      return null;
    }
    case 'loanPay': return isPosInt(c.amt) ? F.payLoan(s, c.id, c.amt) : 'Enter an amount';
    case 'car': return c.act === 'buy' ? F.buyCar(s, c.id || '', !!c.loan) : F.sellCar(s);
    case 'home':
      if (c.act === 'buy') return F.buyHome(s, c.id, !!c.loan);
      if (c.act === 'sell') return F.sellHome(s, c.id);
      if (c.act === 'live') return F.liveIn(s, c.id);
      return F.rentOut(s, c.id, c.act === 'rent');
    case 'biz': {
      // v1 business commands: now one-location chains.
      const id = c.id === 'foodtruck' ? 'cafe' : c.id;
      if (c.act === 'buy') return chainBuy(s, id);
      return chainAct(s, id, c.act === 'up' ? 'upgrade' : 'cashout');
    }
    case 'casino': return playCasino(s, c.game, c.bet, c.pick);
    case 'bj': return blackjack(s, c.act, c.bet);
    case 'bet': return placeBet(s, c.game, c.side, c.amt);
    case 'partner': return partnerAct(s, c.act, c.big);
    case 'opt': {
      const a = access(s);
      if (a.mode === 'no') return a.why;
      const e = c.act === 'buy' ? buyOption(s, c.sym, c.kind, c.strike, c.exp, c.qty)
        : c.act === 'write' ? writeOption(s, c.sym, c.kind, c.strike, c.exp, c.qty)
          : c.act === 'spread' ? buySpread(s, c.sym, c.kind, c.strike, c.sell, c.exp, c.qty)
            : sellOption(s, c.id, c.qty);
      if (!e) sneakCheck(s);
      return e;
    }
    default:
      return 'Unknown command';
  }
}

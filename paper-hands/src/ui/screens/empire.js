// @ts-check
/** Empire taps (DESIGN §14), shared by the Empire tab pages. */
import { OFFICES } from '../../content/empire.js';
import { reType, chainDef } from '../../sim/empire.js';
import { fundStake } from '../../sim/capital.js';
import { sting } from '../sound.js';

/** @typedef {import('../app.js').Ctx} Ctx */
/** @typedef {import('../../sim/state.js').State} State */

/**
 * Handle an Empire tap. Returns true if it was one.
 * @param {string} a @param {string} v @param {string} w @param {Ctx} ctx @param {HTMLElement} root
 */
export function empireTap(a, v, w, ctx, root) {
  const S = ctx.S;
  const D = ctx.dispatch;
  const n = Number(v);
  switch (a) {
    case 'office': ctx.confirm(`Move to: ${OFFICES.find((o) => o.tier === n)?.name}?`, () => D({ type: 'office', tier: n })); return true;
    case 'rebuy': ctx.confirm(`Buy this ${reType(S.empire.listings[n]?.kind || '')?.name.toLowerCase()}${w === 'loan' ? ' with a mortgage (25% down)' : ''}? Fees are 3%.`, () => D({ type: 're', act: 'buy', i: n, loan: w === 'loan' })); return true;
    case 'resell': ctx.confirm('Sell this building? 6% goes to fees; its loans are paid off.', () => D({ type: 're', act: 'sell', id: n })); return true;
    case 'reraise': D({ type: 're', act: 'raise', id: n, pct: Number(w) }); return true;
    case 'rerefi': ctx.confirm('Cash-out refinance up to 75% of its value?', () => D({ type: 're', act: 'refi', id: n })); return true;
    case 'lot': ctx.confirm('Buy this land?', () => D({ type: 're', act: 'lot', i: n })); return true;
    case 'build': ctx.confirm(`Start building${w === 'loan' ? ' with a construction loan (30% down)' : ''}?`, () => D({ type: 're', act: 'build', id: n, loan: w === 'loan' })); return true;
    case 'cbuy': ctx.confirm(`Buy a ${chainDef(v)?.name.toLowerCase()}?`, () => D({ type: 'chain', act: 'buy', id: v })); return true;
    case 'cact':
      if (w === 'cashout') ctx.confirm('Sell this whole business for about 3 years of profit?', () => D({ type: 'chain', act: 'cashout', id: v }));
      else if (w === 'ipo') ctx.confirm('Take it public? You keep 60% of the shares and bank 40% of its value, less 7% fees.', () => D({ type: 'chain', act: 'ipo', id: v }));
      else D({ type: 'chain', act: /** @type {any} */ (w), id: v });
      return true;
    case 'chire': D({ type: 'chain', act: 'hire', id: v }); return true;
    case 'cfire': D({ type: 'chain', act: 'fire', id: v, i: Number(w) }); return true;
    case 'strat': D({ type: 'stake', act: 'strategy', sym: v, strat: w }); return true;
    case 'tender': ctx.confirm(`Tender offer for control of ${v}? You pay 25–40% over the price.`, () => D({ type: 'stake', act: 'tender', sym: v })); return true;
    case 'private': ctx.confirm(`Take ${v} private? You buy every other share at +30%.`, () => D({ type: 'stake', act: 'private', sym: v })); return true;
    case 'merge': ctx.confirm(`Merge ${w} into ${v}?`, () => D({ type: 'stake', act: 'merge', sym: v, other: w })); return true;
    case 'pipo': ctx.confirm('Take this company public again?', () => D({ type: 'stake', act: 'ipo', sym: '', i: n })); return true;
    case 'fstart': {
      const el = /** @type {HTMLInputElement|null} */ (root.querySelector('#fundname'));
      D({ type: 'fund', act: 'start', name: el ? el.value : '', amt: n });
      return true;
    }
    case 'catadopt': D({ type: 'cat', act: 'adopt' }); return true;
    case 'catpet': if (D({ type: 'cat', act: 'pet' }).ok) sting('purr'); return true;
    case 'catname': {
      const el = /** @type {HTMLInputElement|null} */ (root.querySelector('#catname'));
      D({ type: 'cat', act: 'name', name: el ? el.value : '' });
      return true;
    }
    case 'fmove': D({ type: 'fund', act: 'move', amt: v === 'out' ? -fundStake(S) : n }); return true;
    case 'fhire': D({ type: 'fund', act: 'hire', id: n }); return true;
    case 'ffire': ctx.confirm('Fire this trader?', () => D({ type: 'fund', act: 'fire', id: n })); return true;
    case 'falloc': {
      const t = S.empire.fund?.traders.find((x) => x.id === n);
      if (t) D({ type: 'fund', act: 'alloc', id: n, pct: Math.max(0, Math.min(100, t.alloc + Number(w))) });
      return true;
    }
    default: return false;
  }
}

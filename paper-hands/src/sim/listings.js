// @ts-check
/**
 * What trades right now. Ticker definitions live in the save (`s.defs`) so IPOs, new pennies
 * and new coins can list and old ones can delist. `s.ids` is the sorted list of live tickers:
 * always iterate in that order.
 */
import { SECTORS } from '../content/tickers.js';

/** @typedef {import('./state.js').State} State */
/** @typedef {import('../content/tickers.js').TickerDef} TickerDef */

/** @param {State} s @param {string} id @returns {TickerDef} */
export const def = (s, id) => s.defs[id];

/** Is it trading now? @param {State} s @param {string} id */
export const listed = (s, id) => !!s.tickers[id] && s.ids.includes(id);

/** Regular stocks (have company news and earnings). @param {State} s */
export const stockIds = (s) => s.ids.filter((id) => SECTORS.includes(s.defs[id].sector));

/** @param {State} s */
export const pennyIds = (s) => s.ids.filter((id) => s.defs[id].cls === 'penny');

/** @param {State} s */
export const coinIds = (s) => s.ids.filter((id) => s.defs[id].cls === 'coin');

/** @param {State} s */
export const futIds = (s) => s.ids.filter((id) => s.defs[id].cls === 'fut');

/** Weekly options: regular stocks and the index fund. @param {State} s */
export const optionIds = (s) => s.ids.filter((id) => SECTORS.includes(s.defs[id].sector) || id === 'MKT');

/** Moves off-hours (weeknights and weekends, DESIGN §2.3). @param {TickerDef} c */
export const allHours = (c) => c.cls === 'coin' || c.cls === 'fut';

/**
 * Can a market order on `id` go through now (ignoring job hours)? Stocks trade 9:30–4:00;
 * crypto and futures also trade in the evening.
 * @param {import('./state.js').State} s @param {string} id
 */
export const openNow = (s, id) => s.phase === 'market' || (s.phase === 'evening' && allHours(s.defs[id]));

/**
 * Cache key for anything computed only from a definition's numbers (drift, model variance).
 * @param {TickerDef} c
 */
export const defKey = (c) => `${c.cls}|${c.beta}|${c.gamma}|${c.g}|${c.earnMult}`;

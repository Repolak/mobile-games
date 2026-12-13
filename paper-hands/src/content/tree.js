// @ts-check
/**
 * The skill tree: 4 branches × 25 nodes, 5 tiers (DESIGN §9). Effects are applied where each
 * system lives (search for the node id). Tier N opens after TIER_GATE[N-1] points in that branch.
 */

/** @typedef {'CS'|'NV'|'HU'|'CH'} Branch */
/**
 * @typedef {Object} NodeDef
 * @property {string} id @property {Branch} branch @property {number} tier 1-5
 * @property {string} name @property {number} cost @property {string} pre prerequisite node id or ''
 * @property {string} text effect @property {boolean} key keystone
 */

export const BRANCHES = /** @type {const} */ ([
  { id: 'CS', name: 'Chart Sight', blurb: 'The crystal ball: see value, swings and setups.' },
  { id: 'NV', name: 'Nerve', blurb: 'Risk, leverage and keeping your cool.' },
  { id: 'HU', name: 'Hustle', blurb: 'Career, business and empire.' },
  { id: 'CH', name: 'Charm', blurb: 'People, deals and family.' },
]);

/** Points spent in a branch before each tier opens. */
export const TIER_GATE = [0, 5, 12, 20, 30];

/** @type {[string, number, string, number, string, string, number?][]} */
const RAW = [
  ['CS1', 1, 'Volume Bars', 1, '', 'Volume under the chart'],
  ['CS2', 1, 'Moving Average', 1, '', '20-hour MA line'],
  ['CS3', 1, 'True Value I', 1, '', 'Value line on 1D/1W, n = 8%'],
  ['CS4', 1, 'Range Memory', 1, '', 'Yesterday’s high/low lines'],
  ['CS5', 1, 'Sparklines', 1, '', 'Watchlist chips show today’s mini chart'],
  ['CS6', 2, 'True Value II', 2, 'CS3', 'n = 4%, also on 1H'],
  ['CS7', 2, 'Swing Cone I', 2, '', '1-hour cone, 50% band'],
  ['CS8', 2, 'Setup Alerts I', 2, '', 'Dip bounce, Overcooked'],
  ['CS9', 2, 'Hype Meter I', 2, '', 'Cold/Warm/Hot gauge'],
  ['CS10', 2, 'Split View', 1, '', 'Two charts at once'],
  ['CS11', 3, 'Swing Cone II', 2, 'CS7', '+ 1-day horizon, 80% band'],
  ['CS12', 3, 'Setup Alerts II', 2, 'CS8', '+ Breakout, Breakdown, Earnings run-up'],
  ['CS13', 3, 'True Value III', 2, 'CS6', 'n = 2%, "% to value" chip'],
  ['CS14', 3, 'Hype Meter II', 2, 'CS9', '0–100, short interest, squeeze risk'],
  ['CS15', 3, 'Price Alerts', 1, '', 'Set price/setup alerts: haptic + optional pause'],
  ['CS16', 4, 'Swing Cone III', 2, 'CS11', '+ 1-week horizon, 95% band'],
  ['CS17', 4, 'Setup Alerts III', 2, 'CS12', '+ Squeeze watch, Pump top'],
  ['CS18', 4, 'True Value IV', 2, 'CS13', 'n = 1%, value drift arrow'],
  ['CS19', 4, 'Scanner', 3, 'CS12', 'Top 3 setups market-wide, hourly'],
  ['CS20', 4, 'Crisis Radar', 2, '', 'Crisis phase + honest odds of next phase'],
  ['CS21', 5, 'Oracle', 3, 'CS18', 'Value exact (n = 0); earnings direction odds', 1],
  ['CS22', 5, 'Pattern Savant', 3, 'CS17', 'Alerts show expected move size; all alert odds use n × 0.7', 1],
  ['CS23', 5, 'Futures Sight', 2, 'CS16', 'Cones on futures include known world-event impact'],
  ['CS24', 5, 'IPO Read', 2, '', 'Value line on IPOs at the offer'],
  ['CS25', 5, 'Tape Reader', 2, 'CS14', 'Big-order flow arrows on the chart (M̂ sign per tick)'],
  ['NV1', 1, 'Steady Hands', 1, '', 'Stress from trading losses −20%'],
  ['NV2', 1, 'Brackets', 1, '', 'Attach stop + target to any order in one tap'],
  ['NV3', 1, 'Cold Showers', 1, '', 'Max energy +10'],
  ['NV4', 1, 'Sick Day Pro', 1, '', '+2 sick days a year, no pay loss on the first 2'],
  ['NV5', 1, 'Long Lunch', 1, '', 'Lunch window +30 min'],
  ['NV6', 2, 'Cheap Margin', 2, '', 'Margin interest −25%'],
  ['NV7', 2, 'Borrow Desk', 2, '', 'Borrow fees −30%, can short hard-to-borrow'],
  ['NV8', 2, 'Spreads', 2, '', 'Option spreads'],
  ['NV9', 2, 'Tilt Guard', 2, '', 'No tilt penalty under 20 energy'],
  ['NV10', 2, 'Diamond Hands', 2, '', 'Stress from open losers −50%'],
  ['NV11', 3, 'Margin 3×', 2, 'NV6', 'Leverage 3×'],
  ['NV12', 3, 'Option Writer', 2, 'NV8', 'Sell covered calls / cash-secured puts'],
  ['NV13', 3, 'Iron Stomach', 2, '', 'Burnout at stress 115 instead of 100'],
  ['NV14', 3, 'Crisis Calm', 2, '', 'Crisis stress halved'],
  ['NV15', 3, 'Futures Margin', 2, '', 'Futures margin −20%'],
  ['NV16', 4, 'Margin 4×', 3, 'NV11', 'Leverage 4×'],
  ['NV17', 4, 'Futures Pro', 2, 'NV15', 'Futures leverage 15×'],
  ['NV18', 4, 'Squeeze Shield', 2, 'NV7', 'Shorts auto-cover if a squeeze starts (at the next tick’s price)'],
  ['NV19', 4, 'Comeback Kid', 2, '', 'After a −30% week: +50% XP for 2 weeks'],
  ['NV20', 4, 'Clear Head', 2, '', 'Gambling habit gain halved; casino and sports cost no stress'],
  ['NV21', 5, 'All In', 3, 'NV16', 'Once per game year: one position at 10× with no margin call until the next close', 1],
  ['NV22', 5, 'Ice Veins', 3, 'NV13', 'Trading can’t push stress above 80', 1],
  ['NV23', 5, 'Night Owl', 2, '', 'Crypto/futures trades on weeknights cost no slot'],
  ['NV24', 5, 'Hedger', 2, 'NV12', 'One-tap hedge: buys index puts sized to your portfolio’s beta'],
  ['NV25', 5, 'Risk Manager', 2, '', 'Shows value-at-risk; margin calls sell smallest losers first'],
  ['HU1', 1, 'Overtime', 1, '', 'Pay +15%'],
  ['HU2', 1, 'Networking', 1, '', 'Job apply odds +15%; 1 extra job offer a month'],
  ['HU3', 1, 'Side Hustler', 1, '', 'Side gig pay +50%'],
  ['HU4', 1, 'Fast Learner', 1, '', 'Classes need 25% fewer sessions; study XP +25%'],
  ['HU5', 1, 'Thrifty', 1, '', 'Food and bills −10%'],
  ['HU6', 2, 'Entrepreneur', 2, '', 'Business profit +15%'],
  ['HU7', 2, 'Landlord', 2, '', 'Vacancy −30%, repairs −20%'],
  ['HU8', 2, 'Negotiator', 2, '', 'Property and business buy prices −5%'],
  ['HU9', 2, 'Manager', 2, '', 'Manager salaries −20%'],
  ['HU10', 2, 'Fast Track', 2, '', 'Job performance gain +30%'],
  ['HU11', 3, 'Franchise', 2, 'HU6', 'New locations −20% cost'],
  ['HU12', 3, 'Developer', 2, 'HU7', 'Unlock buying land and building (§14.2)'],
  ['HU13', 3, 'Fund Founder', 3, '', 'Unlock your own fund (also needs level 25, net worth $1M)'],
  ['HU14', 3, 'Rainmaker', 2, 'HU13', 'Fund client inflow +25%'],
  ['HU15', 3, 'Refinance Pro', 2, '', 'Loan rates −0.75 points'],
  ['HU16', 4, 'Talent Scout', 2, 'HU13', 'See traders’ and managers’ true skill when hiring'],
  ['HU17', 4, 'Activist', 3, '', 'Control a company at 30% instead of 50%'],
  ['HU18', 4, 'Board Seat', 2, '', 'Companies you own ≥ 10% of: earnings result 1 day early'],
  ['HU19', 4, 'Tax Wizard', 2, '', 'Capital gains and income tax −20%'],
  ['HU20', 4, 'Builder', 2, 'HU12', 'Build time −25%, overrun risk halved'],
  ['HU21', 5, 'Mogul', 3, '', 'All empire income +20%', 1],
  ['HU22', 5, 'Kingmaker', 3, 'HU17', 'Merger synergy +15 points', 1],
  ['HU23', 5, 'IPO Maker', 2, 'HU11', 'Take your chain or a controlled private company public'],
  ['HU24', 5, 'Skyline', 2, 'HU20', 'Build towers'],
  ['HU25', 5, 'Delegation', 2, '', 'Set rules for managers and the fund desk (auto-expand, auto-hire, rebalance)'],
  ['CH1', 1, 'Smooth Talker', 1, '', 'Meeting/dating odds +20%'],
  ['CH2', 1, 'Good Friend', 1, '', 'Friendship decay −40%'],
  ['CH3', 1, 'Family First', 1, '', 'Family event outcomes +1 tier'],
  ['CH4', 1, 'Interview Ace', 1, '', 'Job apply odds +10%, promotions need 10% less performance'],
  ['CH5', 1, 'Sunny', 1, '', 'Mood baseline +5'],
  ['CH6', 2, 'Harmony', 2, '', 'Partner love decay −40%'],
  ['CH7', 2, 'Mentor', 2, '', 'A mentor NPC: +10% XP, 1 advice event a month'],
  ['CH8', 2, 'Haggler', 2, '', 'Cars and luxury items −8%'],
  ['CH9', 2, 'Client Charm', 2, '', 'Fund client outflows −25%'],
  ['CH10', 2, 'Good Parent', 2, '', 'Kid events give the better trait more often (60/40 → 75/25)'],
  ['CH11', 3, 'Inner Circle', 2, 'CH2', 'Friends send tips with an honest stated hit rate (55–70%)'],
  ['CH12', 3, 'Reputation I', 2, '', 'IPO allocation ×2, reputation gains +20%'],
  ['CH13', 3, 'Loyal Staff', 2, '', 'Poach and rogue risk −50%'],
  ['CH14', 3, 'Family Bank', 2, 'CH3', 'Relatives repay loans more often (50% → 80%)'],
  ['CH15', 3, 'Socialite', 2, '', '+1 weekend slot'],
  ['CH16', 4, 'Reputation II', 2, 'CH12', 'IPO allocation ×3 (replaces ×2), +1 reputation a month'],
  ['CH17', 4, 'Press Darling', 2, '', 'Good-press events; client inflow +15%; scandal losses −50%'],
  ['CH18', 4, 'Dealmaker', 2, '', 'Takeover premiums you pay −10 points; flip premiums +10 points'],
  ['CH19', 4, 'Legacy Builder', 2, 'CH10', 'Heir keeps 35% of your points instead of 25%'],
  ['CH20', 4, 'Power Couple', 2, 'CH6', 'Partner bonuses ×1.5'],
  ['CH21', 5, 'Celebrity', 3, 'CH17', 'Reputation gains +50%; brand deals pay weekly (0.1% of net worth, max $50k/wk)', 1],
  ['CH22', 5, 'Dynasty Head', 3, 'CH19', 'Heir keeps 50% of points; estate tax −15 points', 1],
  ['CH23', 5, 'Power Broker', 2, '', 'Once a quarter: a favor (IPO allocation ×5, a building permit, or a job for a relative)'],
  ['CH24', 5, 'Philanthropist', 2, '', 'Donations: $1 → reputation and mood (curve in §11.6)'],
  ['CH25', 5, 'Golden Network', 2, 'CH11', 'Tips 65–80% stated hit rate; 2 tips a week'],
];

/** @type {Record<string, NodeDef>} */
export const NODES = {};
for (const [id, tier, name, cost, pre, text, key] of RAW) {
  NODES[id] = { id, branch: /** @type {Branch} */ (id.slice(0, 2)), tier, name, cost, pre, text, key: !!key };
}
export const NODE_IDS = Object.keys(NODES);

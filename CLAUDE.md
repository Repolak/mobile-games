# MobileGames

Web games that run in Safari on iPhone (Share → Add to Home Screen). No App Store. Each game has its own folder.

## Games

- `paper-hands/`: day-trading + life sim. Live at https://repolak.github.io/mobile-games/paper-hands/

## Rules

- Talk short and easy to read: answer first, few lines.
- Plain HTML/CSS/JS ES modules. No build step, no npm dependencies. JSDoc types and `// @ts-check` on every file.
- The sim (`src/sim/`) is pure: no DOM, no `Date.now()`, no `Math.random()`. It changes only through `applyCommand` (plus clock ticks). Seeded RNG streams live in the save.
- Money is int cents. Time is int ticks (v2: 1 tick = 5 game minutes, market = 78 ticks, 10 s per game hour at 1×). Iterate tickers in sorted-id order.
- v2 is built on the `v2` git branch; `main` is the live v1 game. One big release (owner): never push v2 without approval.
- Market volatility: `node paper-hands/tools/tune_vol.mjs --check` (measure) or `--rounds 4 --write` (fit classes to `T.CLASS_TARGET`).
- Saves: JSON in localStorage with a `schema` number (v2 starts at 10; v1 saves start a fresh run). Add a migration in `state.js` when the shape changes.
- Content (tickers, headlines, events, housing, careers, assets, teams) lives in `src/content/`. Balance constants live in `src/sim/tuning.js`.
- Before reporting done: `node --test tests/*.test.js` passes.
- Balance changes: run `node tools/sim_runner.mjs --seeds 1-20 --years 5` (all 12 bots, ~6 min). `--trace` prints half-year snapshots and a money ledger; `tools/index_probe.mjs` checks the index.

## paper-hands balance baseline (2026-12-13, v2 schema 17, 20 seeds × 5 years)

| Bot | Median net worth | p90 | Bust |
|---|---|---|---|
| idle (office job, never trades) | $57k | $68k | 0% |
| buyhold (index fund) | $54k | $128k | 0% |
| random | $64k | $157k | 0% |
| momentum (chases gainers) | $5k | $8k | 0% |
| fade (buys dips) | $725k | $7.8M | 5% |
| yolo (all-in small caps) | $4k | $6k | 0% |
| career (school, tech job, businesses, no trading) | $482k | $586k | 0% |
| gambler (slots nightly) | $48k | $65k | 0% |
| options (random weekly calls/puts) | $78k | $428k | 0% |
| fadeopt (calls on dips) | $38k | $11.4M | 5% |
| pennydip (buys penny crashes) | $418k | $1.6M | 0% |
| pennynews (buys penny stocks within 2 min of good news) | $86k | $133k | 0% |

Careers give steady wealth; skilled trading has the higher ceiling. Owner choice (2026-12-13): never nerf jobs to balance; give trading bigger swings instead (no income tax).
Index fund: ~5–8% a year (2–3% daily swings that mostly revert). Intraday mean reversion is the edge a skilled player can find; chasing pumps loses.

## paper-hands design direction (owner, 2026-12-13)

**v2 design: `paper-hands/docs/DESIGN.md` (full detail, decisions log in §0). It overrides the bullets below where they differ.**

- Fantasy: rags to riches. Broke 22-year-old gets rich; trading is the fast lane, life is the stakes.
- Run: endless. No 5-year end; a ladder of dreams and milestones keeps you climbing. Going broke still ends a run.
- Money buys all four: trading power (news speed, screens, leverage, tips), status you can see (homes, cars, a room that changes), people (partner, family, friends react to your wealth), an empire (businesses, real estate, your own fund or firm).
- Day length: about 3 minutes on a phone.
- Trading swings: arcade size (~5–8% typical day on regular stocks, news days 20–40%). Unlock levels stay as is (pennies skill 1, options 3, margin 4).
- Never nerf jobs to balance; make trading swing bigger instead.

## Life systems (schema 2, 2026-12-13)

- Careers (`content/careers.js`, `sim/career.js`): 6 paths. Hours decide trading access: day (lunch only), remote (low boss risk), night/evening shifts (trade all day, 1 evening slot). Promotions need performance, 80 work days, and school certificates.
- Money (`sim/finance.js`): savings 4%, credit score 300-850, personal/auto/student loans and mortgages, cars, 3 properties (live in or rent out), 4 businesses.
- Gambling (`sim/gamble.js`): slots, roulette, blackjack, scratch cards (evening, 1 slot per night), weekly sportsbook (settles Saturday). Habit meter.
- People (`sim/people.js`): friends, dating, partner with a trait, move in (half rent), marriage (household income), breakup/divorce.
- Big swings (schema 3): 4 penny stocks (skill 1, ~8% daily moves, 1-for-10 reverse split under 25¢) and weekly options (skill 3, Black-Scholes in `sim/options.js`, expire Fridays at the close, cash-settled).
- Owner choice: life is half the game. Careers and businesses can make you rich without trading.

## Testing locally

Serve the folder: `python -m http.server 8765 --bind 127.0.0.1` inside `paper-hands`, then open http://127.0.0.1:8765 at a phone-sized viewport.

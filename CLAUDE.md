# MobileGames

Web games that run in Safari on iPhone (Share → Add to Home Screen). No App Store. Each game has its own folder.

## Games

- `paper-hands/`: day-trading + life sim. Live at https://repolak.github.io/mobile-games/paper-hands/

## Rules

- Talk short and easy to read: answer first, few lines.
- Plain HTML/CSS/JS ES modules. No build step, no npm dependencies. JSDoc types and `// @ts-check` on every file.
- The sim (`src/sim/`) is pure: no DOM, no `Date.now()`, no `Math.random()`. It changes only through `applyCommand` (plus clock ticks). Seeded RNG streams live in the save.
- Money is int cents. Time is int ticks (1 tick = 1 game minute, market = 390 ticks). Iterate tickers in sorted-id order.
- Saves: JSON in localStorage with a `schema` number. Add a migration in `state.js` when the shape changes.
- Content (tickers, headlines, events, housing) lives in `src/content/`. Balance constants live in `src/sim/tuning.js`.
- Before reporting done: `node --test tests/*.test.js` passes.
- Balance changes: run `node tools/sim_runner.mjs --seeds 1-20 --years 5 --bots idle,buyhold,random,momentum,fade,yolo` (~3 min).

## paper-hands balance baseline (2026-12-13, 20 seeds × 5 years)

| Bot | Median net worth | Bust |
|---|---|---|
| idle (works, never trades) | $61k | 0% |
| buyhold (index fund) | $77k | 0% |
| random | $115k | 0% |
| momentum (chases gainers) | $39k | 0% |
| fade (buys dips) | $261k | 0% |
| yolo (all-in small caps) | $7k | 25% |

Index fund: ~9% a year. Intraday mean reversion is the edge a skilled player can find; chasing pumps loses.

## Testing locally

Serve the folder: `python -m http.server 8765 --bind 127.0.0.1` inside `paper-hands`, then open http://127.0.0.1:8765 at a phone-sized viewport.

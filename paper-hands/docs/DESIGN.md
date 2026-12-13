# Paper Hands v2 — Design Doc

Status: draft for owner review (2026-12-13). Every number here is a starting value; balance passes may tune it, and the change gets logged in §18.
Money is in dollars in this doc; code stores int cents. "Y1" = game year 1.

## Contents
0. Decisions log (owner answers)
1. Vision and pillars
2. Time and pacing
3. Market model
4. Chart and the crystal-ball tools
5. Instruments
6. Crises, flash crashes, world events
7. Living market and eras
8. XP, levels, gates
9. Skill tree (100 nodes)
10. Dreams
11. Life: jobs, week budget, stats
12. People: partner, parents, sibling, friends, kids
13. Dynasty, bankruptcy, legacy
14. Empire: real estate, businesses, companies, the fund
15. UI and screens
16. Pixel scenes
17. Sound
18. Saves, architecture, tests, balance, build order
19. Risks and open items

---

## 0. Decisions log (owner, 2026-12-13)

| Topic | Decision |
|---|---|
| Fantasy | Rags to riches |
| Tone | Dramatic (fictional names everywhere) |
| Run | Endless; bankruptcy ends the run |
| Spine | Skill tree (~100 nodes, 4 branches) + Dreams list |
| XP | Mixed: winning trades (by % gain), study, milestones |
| Trading skill | Chart first, news is flavor. Honest crystal-ball tools |
| Tools | True value line, swing cone, setup alerts, hype meter. Tree unlocks, money sharpens |
| Swings | Arcade: regular stocks ~5–8% on a typical day, 20–40% on news days |
| Instrument unlocks | Keep: pennies at level 1, options at 3, margin at 4 |
| Instruments | Stocks, pennies, options, margin/shorts, crypto, IPOs, futures (world events), short squeezes |
| Pace | Play every weekday. Market moves by the hour, 10 s per game hour. Hourly candles with live wiggle |
| Week | Lunch windows + sick days at a job. Quick weeknights, big weekend screen (weekly slot budget) |
| Aging | Real calendar; long life is fine (~7–8 h of play per game year) |
| Dynasty | Your kid (from events) inherits wealth minus estate tax plus some skill points |
| Legacy | After bankruptcy: legacy perks (starting cash, starting points, sharper tools, family name) |
| Empire | Fund (clients + named traders), companies (dividends, strategy, board seat, merge & flip), real estate (portfolio + development), businesses (chains with managers) |
| Careers | Early fuel + safety net |
| Partner | Support role |
| Parents/siblings | Event chains |
| Kids | Events only |
| Gambling | Side vice |
| World | Eras every ~10 years, mild inflation, living market (~20 stocks, IPOs, delistings, mergers) |
| Crises | A named arc about yearly + a flash crash every 2–3 years |
| Visuals | No pictures (pixel scenes cut 2026-12-13). Office cat stays, petted from Empire → Cat |
| UI | No vertical scrolling: one view per page. Tabs + swipe pages, paged-card lists, Market page = chart + trade bar, dark terminal |
| Sound | Blips + dramatic stings, no music loop |
| Save | Fresh start (old save archived) |
| Delivery | One big release. This doc first |
| Never | Nerf jobs to balance trading; instead give trading bigger upside |

---

## 1. Vision and pillars

**Pitch:** You're 22, broke, sharing a room. The market is the fast lane out. Read the chart, trust your tools, take the swing. Build a home, a family, an empire. Then hand it to your kid.

**Pillars**
1. **The chart is the game.** Every big decision starts on the chart. Tools make it readable; they never lie.
2. **Every swing matters.** A good week changes your life on screen. A bad one costs you something you can see.
3. **Life is the stakes.** Money buys comfort, power, people and an empire, and all of them change how you play.
4. **Drama in arcs.** Bubbles build, crises hit, families grow. The game has seasons.
5. **One-thumb phone play.** Portrait, big taps, ~95 s per weekday.

---

## 2. Time and pacing

### 2.1 Calendar
- Real 7-day calendar starting Monday, Jan 4, Y1. Age 22 at start, birthday Jan 4.
- Market days: Mon–Fri, minus 9 holidays a year (fixed dates: Jan 1, 3rd Mon Jan, 3rd Mon Feb, last Mon May, Jul 4, 1st Mon Sep, 4th Thu Nov, Dec 25, plus "Founders Day" Jun 19).
- Holidays play like a weekend day but give only 2 weekend slots.

### 2.2 The day loop (weekday)
| Phase | Clock | Real time at 1× | What happens |
|---|---|---|---|
| Morning | 07:00 | ~10 s, player-paced | Overnight recap card: gap moves, 1–3 headlines, today's outlook (tool-dependent), calendar chips. Choose schedule: Work / Sick / Part-time / Trader |
| Market | 09:30–16:00 | 65 s (6.5 h × 10 s) | Live chart. Lunch window 12:00–13:00 if at work. Auto-pause at lunch start |
| Weeknight | 18:00 | ~10–20 s | 1 slot: pick one quick action or "Save it for the weekend" (+1 weekend slot, max +3) |
| Summary | 23:00 | tap | Day P&L, XP gained, bills, events. Tap Sleep |

**Weekday target:** ~95 s. **Weekend:** one screen (~40 s). **Week:** ~8.5 min. **Year:** ~7.5 h.

### 2.3 Sim tick
- 1 sim tick = 5 game minutes. Market = 78 ticks (09:30–16:00).
- Speed: 1× = 10 s/game hour (0.833 s/tick), 2× = 5 s, 4× = 2.5 s, plus Pause and "Skip to lunch / close / next alert".
- The UI tweens the displayed price between ticks (ease-in-out over the tick) plus a render-only wiggle: amplitude 0.15 × that tick's absolute move, from a hash of (day, tick, sym). The wiggle never touches sim state.
- Crypto and futures also move off-hours: on weeknights 1 compressed step (16:00 → 09:30 next day = 1 "overnight" tick); on weekends 2 steps (Sat, Sun).

### 2.4 Leaving the app
- Hidden page, blur or pagehide: auto-pause and save. On return: "Paused while you were away" toast.
- Frame gaps > 0.5 s add no game time (no catch-up).
- Nothing happens while the app is closed.

---

## 3. Market model

### 3.1 State per ticker
| Field | Meaning |
|---|---|
| `lf` | log true value F (the "fair price") |
| `D` | deviation `ln P − ln F` (temporary, mean-reverting) |
| `M` | flow/momentum (AR(1), creates trends) |
| `H` | hype 0–100 (crowd heat, drives squeezes and pump tops) |
| `SI` | short interest 0–0.5 (share of float sold short) |
| `pool` | undelivered news shock (log) |
| `px, o, h, l, pc` | price (cents), today's OHLC, prev close |
| `h1[]`, `d1[]`, `w1[]` | hourly, daily, weekly candles (caps: 7×30, 260, 520) |
| `float, shares` | shares outstanding (for ownership %), float |

### 3.2 Per-tick update (market hours)
Let `s` = regime vol scale (calm 0.8, normal 1.0, panic 2.2), `v(t)` = U-shaped intraday curve (open 1.6, lunch 0.7, close 1.3; mean 1.0 over 78 ticks).

```
εm, εs, εf, εd, εM ~ N(0,1) from rng.market (in that order, sorted ticker ids)

market factor   m  = σ_mkt·s·v(t)·εm + regime_drift
sector factor   q  = σ_sec·s·v(t)·εs[sector]
true value      lf += μ_tick + β·m·P_m + γ·q·P_s + σ_F·s·εf + news_perm
deviation       D  = D·(1 − κ) + β·m·(1−P_m) + γ·q·(1−P_s) + σ_D·s·v(t)·εd + news_temp
flow            M  = ρ·M + σ_M·εM + hype_push
deviation       D  += M            (flow feeds the swing: trends build, then κ pulls them back)
log price       lnP = lf + D
```
- `P_m`, `P_s` = share of factor moves that are permanent (0.85, 0.5).
- `news_perm`, `news_temp`: news delivered this tick from `pool` (rate 0.2/tick), split by the class `perm` (stocks 0.65, pennies 0.7, coins 0.8). The true value moves as the news plays out, never ahead of the price.
- Drift with volatility drag removed: `μ_tick = (g − ½·σ_F,yr²) / ticks_per_year`, with `ticks_per_year = 78 × 252` and `σ_F,yr` the yearly vol of `lf`, computed from the ticker's own constants at load. This makes `g` the true average yearly return (fixes the arithmetic-drift bug found in v1 penny stocks).

### 3.3 Volatility classes (targets per typical day)
| Class | Median abs daily move | News day | κ (per tick) | ρ (flow) | Spread (bps) | Example |
|---|---|---|---|---|---|---|
| Index (MKT) | 2–3% | 6–10% | 0.010 | 0.90 | 2 | Total Market Fund |
| Blue chip | 4–5% | 12–20% | 0.012 | 0.92 | 4 | Novasoft, Cartwheel |
| Growth | 6–8% | 20–35% | 0.012 | 0.94 | 8 | Pixelforge, Helix Bio |
| Small cap | 9–12% | 30–50% | 0.010 | 0.95 | 20 | Qubitline, Zippy |
| Penny | 12–18% | 40–100% | 0.003 | 0.96 | 45 | Lunar Mining |
| Crypto | 10–15% (24/7) | 30–60% | 0.004 | 0.96 | 30 | Blip Coin |
| Futures | 3–6% | 10–25% | 0.008 | 0.93 | 3 | Oil, Gold, Wheat |

Tuning rule: set `σ_F, σ_D, σ_M` so that ~45% of a typical day's variance is permanent (F), ~40% temporary (D), ~15% flow (M). The tuner (§18.4) measures and fits these.

### 3.4 Overnight
- `lf += μ_overnight + overnight news + β·N(0, σ_gap_m) ` ; gap = also applies `D *= (1−κ)^30`.
- Gap sizes: index ±1%, blue chip ±2%, small cap ±5%, penny ±10% (σ).

### 3.5 Regimes
Markov chain switched each morning: calm → normal 7%; normal → calm 6%, → panic 1.5%; panic → normal 20%. Crisis arcs (§6) override it.

### 3.6 Hype H and short interest SI
- `H` rises with |returns| and positive M, social news ("forums pile into…"), and crisis build-ups. Decays 3%/hour.
- `hype_push = 0.002 × (H − 50)/50 × s` per tick when H > 60.
- `SI` drifts toward a sector baseline (5–15%); bad news raises it; squeezes cut it.
- **Squeeze trigger** (checked hourly): if `SI > 0.2` and `H > 75` and price up > 10% in 2 days → 25%/hour chance of a squeeze. Squeeze: `pool += U(0.4, 1.5)` (log) over 1–5 days; SI falls by half; then `H` crashes and a pump top follows (`pool −= 50–80% of the run`).

### 3.7 News (flavor, but real)
- Company news: 2.4/day market-wide; pennies 1.6/day; crypto 0.8/day. Size `sign × (floor + |N|·σ)` per class.
- Earnings every 63 trading days: surprise `N(bias, σ_earn)`; run-up drift in the 5 days before (flow +), visible to Setup Alerts II.
- Headlines are shown in a ticker strip on the market screen and in the Portfolio → News list. They carry no impact numbers. Delay before a headline shows: 12 ticks at level 0, −1 per 3 levels, minimum 0 at level 36. (The chart moves first; headlines explain it.)

### 3.8 Spreads, fills, slippage
- Half-spread = `max(1¢, price × bps × regime spread mult × (1 + 2·H/100·0.3))`.
- Market buys fill at ask, sells at bid. Slippage = `spread × qty/(hourly volume/12) × 0.1`, capped at 5 spreads.
- Limit/stop/bracket orders checked each tick.

### 3.9 Determinism
- RNG streams in state: `market`, `news`, `life`, `info` (tool noise), `empire`, `world`. Each system draws only from its own stream. Adding a ticker draws in sorted-id order.

---

## 4. Chart and the crystal-ball tools

### 4.1 Chart
- Default view **1H**: hourly candles for today plus the previous 2 trading days (21 candles). The current candle builds live.
- Other views: **1D** (daily, 60 candles), **1W** (weekly, 52 candles).
- Drag for crosshair (price, time, % from now). Pinch zoom on 1D/1W.
- Overlay chips above the chart (toggle on/off, only unlocked ones show): `Vol` `MA` `Value` `Cone` `Alerts` `Hype`.
- Max overlays at once = monitors you own (1 laptop → 2, 2 monitors → 3, 3 → 4, wall → all).

### 4.2 Honest-odds rule (applies to every tool)
1. The tool works from an **estimate** of the hidden state, e.g. `F̂ = F × e^e`, with `e ~ N(0, n²)` from `rng.info`, redrawn each game hour.
2. Every probability it shows is computed **including** that estimate error, so stated odds are calibrated: "70%" wins 70% of the time over many trades.
3. Better tools = smaller `n` = sharper odds (further from 50%). Never wrong odds.
4. A test (§18.3) checks calibration: over 10,000 sim alerts, each 10% bucket hits within ±3 points.

Noise `n` for a tool = `base_n(level) × data_mult × legacy_mult`.
- `data_mult` (money): none 1.0, Basic feed $40/wk 0.8, Pro feed $250/wk 0.65, Terminal $1,500/wk 0.5, Quant cloud $10k/wk 0.35.
- `legacy_mult`: 1 − 0.05 per legacy point spent on Sharper Tools (min 0.6).

### 4.3 True value line ("Value")
Draws `F̂` as a line with a shaded uncertainty band (±1 n).
| Level (node) | base n | Extra |
|---|---|---|
| I (CS3) | 8% | line only on 1D/1W |
| II (CS6) | 4% | also on 1H |
| III (CS13) | 2% | shows "% to value" chip on the price tag |
| IV (CS18) | 1% | shows the day's value drift arrow |
| Oracle (CS21) | 0% | exact; shows next earnings direction odds |

### 4.4 Swing cone ("Cone")
Shaded bands of where price will be at a horizon, from the model: mean `lnF̂ + D̂·(1−κ)^h + M̂·ρ-sum + μh`, variance from the model plus estimate error.
| Level | Horizons | Bands |
|---|---|---|
| I (CS7) | 1 hour | 50% |
| II (CS11) | 1 h, 1 day | 50%, 80% |
| III (CS16) | 1 h, 1 day, 1 week | 50%, 80%, 95% |
Tap the cone: "68% chance above $42.10 at close."

### 4.5 Setup alerts ("Alerts")
Arrows on the chart when a setup forms, each with a hit rate and horizon. The hit rate is the model's probability that price is ≥ +X% (long) or ≤ −X% (short) at the horizon, computed honestly from estimates.
| Setup | Trigger (model) | Direction | Horizon | Unlock |
|---|---|---|---|---|
| Dip bounce | `D̂ < −1.5·σ_D,day` | Long | 1 day | CS8 |
| Overcooked | `D̂ > +1.5·σ_D,day` | Short | 1 day | CS8 |
| Breakout | `M̂ > 1.2·σ_M,stat` and price at 3-day high | Long | 1 day | CS12 |
| Breakdown | mirror | Short | 1 day | CS12 |
| Earnings run-up | ≤ 5 days to earnings and `F̂` beats | Long | to earnings | CS12 |
| Squeeze watch | `SI > 0.2`, `H > 70` | Long (wild) | 3 days | CS17 |
| Pump top | `H > 85` and `D̂ > 2σ` | Short | 3 days | CS17 |
| Crash warning | crisis arc at Peak (§6) | Short (sector) | 1 week | CS20 |
- Only setups with hit rate ≥ 55% show. Alerts can fire an optional haptic and pause (CS15).
- **Scanner** (CS19): a strip listing the top 3 setups across all stocks, refreshed hourly.

### 4.6 Hype meter ("Hype")
| Level | Shows |
|---|---|
| I (CS9) | 3-step gauge: Cold / Warm / Hot |
| II (CS14) | 0–100 gauge + short interest % + "squeeze risk" Low/Med/High |
| Tape Reader (CS25) | big-order arrows on the chart (sign of M̂ each tick) |

### 4.7 Other chart aids
- Volume bars (CS1), 20-hour MA (CS2), previous day high/low lines (CS4), watchlist sparklines (CS5), split view of 2 charts (CS10), price alerts (CS15), crisis radar (CS20).

---

## 5. Instruments

### 5.1 Unlock gates (player level, §8)
| Instrument | Level | Also needs |
|---|---|---|
| Stocks, index fund | 0 | — |
| Penny stocks | 1 | — |
| Weekly options (buy calls/puts) | 3 | — |
| Margin 2× and short selling | 4 | $5,000 broker equity |
| Crypto coins | 6 | — |
| Futures | 8 | $25,000 broker equity |
| IPO allocations | — | Reputation ≥ 10 (§8.3) |
| Selling options, spreads | 3 | node NV8 / NV12 |
| Margin 3× / 4× | 4 | node NV11 / NV16 |

### 5.2 Stocks and pennies
- ~20 listed stocks at a time across 5 sectors (tech, energy, retail, pharma, finance), plus 4 pennies and the index fund. Starting list = v1 tickers (Novasoft, Pixelforge, Qubitline, Sunreach, Voltaic, Brewhaus, Cartwheel, Zippy, Helix, Medicore, Bankrow, Loamstone, Fizzle, Glowbox, Hypertrain, Lunar Mining) + 4 new ones at launch (one per sector except finance): **Orbitra Aerospace** (tech, growth), **Deepwell Oil** (energy, blue chip), **Velvet Threads** (retail, small cap), **Nanocure** (pharma, small cap).
- Pennies: 1-for-10 reverse split when under 25¢. Each penny has a 15%/yr chance of going bust (delist at $0). New pennies list to keep 4.
- Dividends: blue chips pay 2–4%/yr quarterly to holders (cash).

### 5.3 Options
- Expiries: this Friday, next Friday, month-end Friday. Strikes: 7, spaced 2.5% (blue chip) / 5% (growth+) around spot, rounded to clean prices.
- Pricing: Black-Scholes, r = 0, vol = model forward vol (honest, markup 1.0), half-spread `max($0.05, 5% of fair)` per share.
- Cash-settled at the Friday close (pays intrinsic). 1 contract = 100 shares.
- NV8 **Spreads**: buy one strike, sell another (same expiry) in one tap. Max loss shown.
- NV12 **Selling**: covered calls (need 100 shares per contract) and cash-secured puts (cash locked = strike × 100).

### 5.4 Margin and shorts
- Buying power = equity × leverage (2×, 3× NV11, 4× NV16). Maintenance 25% long, 30% short.
- Margin interest 8%/yr (NV6 −25%). Borrow fee for shorts = 2% + 40% × SI per year (NV7 −30%; hard-to-borrow when SI > 30% unless NV7).
- Margin call: warning toast + 15-tick grace, then force-sell the largest position (NV25 auto-deleverages smallest-loss-first instead).

### 5.5 Crypto (level 6)
- 3 coins: **Blip Coin** (existing), **Nimbus Token** (mid), **Doggo Cash** (meme, H starts 70).
- Trade during market hours on the chart, and on weeknights/weekends from the Crypto panel (Portfolio tab). Moves 24/7 via off-hours steps (§2.3).
- No dividends, no fair-value growth (g = 0, drag removed); hype-driven.

### 5.6 Futures (level 8)
- Contracts: **OIL** (Crude), **GOLD**, **WHEAT**; later eras add one each (§7.3).
- Leverage 10× (NV17 15×). Margin = notional / leverage. Daily mark-to-market at the close into broker cash. Overnight steps apply.
- Driven by world events (§6.3) plus normal noise. No expiry handling: contracts roll automatically (no roll cost) for simplicity.

### 5.7 IPOs
- ~6 per year (more in the era's hot sectors). Announced 2 weeks before listing on the calendar.
- Offer price = true value × U(0.85, 1.0). First-day open = offer × e^{N(0.15, 0.25)} (average pop +15%, sometimes flops).
- **Allocation** (reputation-based): request up to $X; you get `min(request, cap)` with `cap = $2,000 × 1.25^(reputation/5)` (Rep 10: ~$3k, 50: ~$19k, 100: ~$170k), × 2 with CH12, × 3 with CH16. Granted shares are bought at the offer price before the open.
- CS24 IPO Read shows `F̂` at the offer.

### 5.8 Short squeezes
Covered in §3.6. Holding a short through a squeeze is the main way to blow up; the hype meter warns, honestly.

---

## 6. Crises, flash crashes, world events

### 6.1 Crisis arcs (~1 per year)
- Start check each Monday: `P(start) = 1/52` if no arc is running and ≥ 26 weeks since the last ended.
- Picks a theme tied to the era's hot sector or a macro theme. Names (fictional): The Robot Bubble, Tulip Coin Mania, Housing Hangover, The Oil Shock, Credit Freeze, Meme Summer, The Biotech Fever, Cloud Crunch, Solar Glut, Space Dust.

| Phase | Length | Effects |
|---|---|---|
| Build-up | 4–8 weeks | Target sector `g += 60%/yr`, H +2/day, IPOs ×2 in that sector, regime biased calm |
| Peak | 1–2 weeks | H ≥ 85, D drifts high (+1.5σ), Pump-top and Crash-warning alerts can fire |
| Crash | 1–3 weeks | Sector `lf −= U(30%, 60%)` spread over the phase, market `lf −= U(15%, 30%)`, regime = panic, spreads ×2.5 |
| Recovery | 8–20 weeks | Market `g += 25%/yr`, sector `g += 15%/yr` (only partly recovers), regime → normal |

- Headlines announce each phase (dramatic). The Crisis Radar (CS20) shows the current phase with honest odds of moving to the next phase within 1 week.
- Sting + full-screen card at Crash start ("THE ROBOT BUBBLE BURSTS").
- Life effects during Crash: stress +3/day if you hold > 50% of net worth in the market; jobs: 10% chance of layoff for non-health careers per arc; property values −10% to −25%.

### 6.2 Flash crash (every 2–3 years)
- Daily chance 1/650. Happens intraday: at a random hour the market drops 8–12% over 2 hours (all stocks by β), then recovers 60–80% of the drop within 3 days.
- Stops trigger, margin calls fire. No warning tool except Hype/Tape (CS25 shows a flow arrow 1 tick before).

### 6.3 World events (futures, flavor for stocks)
- 0–2 per week (Poisson 0.8), shown on a world ticker (morning card + Portfolio → News).
| Event | OIL | GOLD | WHEAT | Stocks |
|---|---|---|---|---|
| Hurricane in the Gulf | +6% to +15% | +1% | 0 | energy +3% |
| New oil field found | −5% to −12% | 0 | 0 | energy −2% |
| Border conflict | +8% | +5% to +10% | +3% | market −2% |
| Drought in the plains | 0 | 0 | +10% to +25% | retail −1% |
| Record harvest | 0 | 0 | −8% to −15% | — |
| Central bank surprise cut | +2% | −3% | 0 | market +2% |
| Central bank surprise hike | −2% | +2% | 0 | market −3%, finance +2% |
| Mine strike | 0 | +4% | 0 | — |
| Shipping canal blocked | +5% | +1% | +4% | retail −2% |
| Peace deal | −6% | −4% | −2% | market +2% |
- Impacts enter `pool` (90% permanent for futures).

---

## 7. Living market and eras

### 7.1 Listings
- Target 20 stocks (+4 pennies, index, coins, futures). When below 18 → an IPO is scheduled; above 22 → no new IPOs.
- **Delisting**: a non-penny below $1.00 for 20 trading days → bankrupt; holders get $0. Pennies: §5.2.
- **Mergers/takeovers**: 1–2 per year an AI buyer offers a 25–40% premium for a stock; announced, closes in 2–4 weeks (price jumps to ~95% of offer; 10% chance the deal breaks → falls back). Holders get cash at close.
- New companies get generated names from word lists per sector (e.g. "Quantix", "Brightleaf Foods"); checked for no repeats.

### 7.2 Inflation
- CPI index starts 1.000; yearly inflation `N(2.5%, 1%)` clamped 0–8%, applied monthly.
- Scaled by CPI: salaries, rents, prices of goods/cars/homes/land, business costs, thresholds (bankruptcy line, IPO caps, legacy cash), course costs. Shown in nominal dollars.
- Stock true values include inflation in `g` (nominal).

### 7.3 Eras (every 10 years, starting Y1)
| Years | Era | Hot sectors (g +4%/yr, IPOs ×2) | Fading (g −3%/yr, delist risk ×2) | New future |
|---|---|---|---|---|
| Y1–10 | The App Boom | tech, retail | energy | — |
| Y11–20 | The Robot Age | tech, finance | retail | LITHIUM |
| Y21–30 | The Green Rush | energy, pharma | finance | CARBON credits |
| Y31–40 | The Space Race | tech, energy | pharma | HELIUM-3 |
| Y41–50 | The Bio Age | pharma, retail | tech | WATER |
| Y51+ | cycle repeats with "Neo-" prefix | — | — | — |
- Era change: a full-screen card, 3 headlines, and the crisis theme pool updates.
- Products, cars and homes get era-flavored names in the shop (e.g. Y31+ "Skycar").

---

## 8. XP, levels, gates

### 8.1 XP sources
| Source | XP | Limits |
|---|---|---|
| Closed winning stock/crypto/futures trade | `round(400 × min(gain%, 0.5))` (gain% = P&L / cost basis) | cost basis ≥ $100 (CPI-scaled); 600 XP/day cap from trades |
| Closed winning option | `round(200 × min(gain%, 2.0))` | same cap |
| Closed losing trade ("lesson") | `round(40 × min(loss%, 0.5))` | 40 XP/day cap |
| Green week (broker return > 0) | `50 + round(1000 × min(week return, 0.5))` | once per week |
| Study (1 slot) | 60 (+25% with HU4) | — |
| Class session | 40 | — |
| Dreams | per §10 (200–20,000) | once each |
| Small firsts (first option, first short, first IPO, first property…) | 100 | once each, ~30 of them |
| Crisis survived with a green crash phase | 1,000 | per arc |
| Fund quarter beats the index | 300 | per quarter |
- Mentor (CH7): +10% all XP. Comeback (NV19): +50% for 2 weeks after a −30% week.

### 8.2 Levels
- XP needed for level L → L+1: `req(L) = round(150 × (L+1)^1.25)`.
- **1 skill point per level.** Dreams give bonus points (§10).
- Pacing targets (tested with the "smart" bot, §18.4): level 4 by week 6–8, level 10 by end of Y1, level 30 by Y5, level 60 by Y15, ~level 110 at age 70. Total points by 70 ≈ 150; the full tree costs 190, so one life can't buy everything; the heir keeps going.

### 8.3 Trader level vs. reputation
- **Level**: your trading skill (XP). Gates instruments (§5.1). Shown in the HUD as "Lv 12".
- **Reputation** 0–100: how the world sees you. +1 per $1M of net worth (log-scaled: `+3 × log10(net worth / $100k)` recalculated monthly, max 40 from wealth), + dreams (1–5 each), + fund performance (±), + press (CH17), − scandals (rogue trader, bankrupt company you control, missed payments). Gates IPO allocations, fund client inflow, big deals, partner/family reactions.

---

## 9. Skill tree (100 nodes)

### 9.1 Rules
- 4 branches × 25 nodes, 5 tiers per branch.
- A tier opens when you have spent at least: T1 0, T2 5, T3 12, T4 20, T5 30 points **in that branch**.
- Some nodes need a named node first (Prereq column).
- Respec: see §19 (open item; default = paid respec, 10% of net worth, once per game year).
- Keystones (★) cost 3 and change how you play.

### 9.2 Chart Sight (CS) — the crystal ball
| ID | Tier | Node | Cost | Prereq | Effect |
|---|---|---|---|---|---|
| CS1 | 1 | Volume Bars | 1 | — | Volume under the chart |
| CS2 | 1 | Moving Average | 1 | — | 20-hour MA line |
| CS3 | 1 | True Value I | 1 | — | Value line on 1D/1W, n = 8% |
| CS4 | 1 | Range Memory | 1 | — | Yesterday's high/low lines |
| CS5 | 1 | Sparklines | 1 | — | Watchlist chips show today's mini chart |
| CS6 | 2 | True Value II | 2 | CS3 | n = 4%, also on 1H |
| CS7 | 2 | Swing Cone I | 2 | — | 1-hour cone, 50% band |
| CS8 | 2 | Setup Alerts I | 2 | — | Dip bounce, Overcooked |
| CS9 | 2 | Hype Meter I | 2 | — | Cold/Warm/Hot gauge |
| CS10 | 2 | Split View | 1 | — | Two charts at once |
| CS11 | 3 | Swing Cone II | 2 | CS7 | + 1-day horizon, 80% band |
| CS12 | 3 | Setup Alerts II | 2 | CS8 | + Breakout, Breakdown, Earnings run-up |
| CS13 | 3 | True Value III | 2 | CS6 | n = 2%, "% to value" chip |
| CS14 | 3 | Hype Meter II | 2 | CS9 | 0–100, short interest, squeeze risk |
| CS15 | 3 | Price Alerts | 1 | — | Set price/setup alerts: haptic + optional pause |
| CS16 | 4 | Swing Cone III | 2 | CS11 | + 1-week horizon, 95% band |
| CS17 | 4 | Setup Alerts III | 2 | CS12 | + Squeeze watch, Pump top |
| CS18 | 4 | True Value IV | 2 | CS13 | n = 1%, value drift arrow |
| CS19 | 4 | Scanner | 3 | CS12 | Top 3 setups market-wide, hourly |
| CS20 | 4 | Crisis Radar | 2 | — | Crisis phase + honest odds of next phase |
| CS21 | 5 | ★ Oracle | 3 | CS18 | Value exact (n = 0); earnings direction odds |
| CS22 | 5 | ★ Pattern Savant | 3 | CS17 | Alerts show expected move size; all alert odds use n × 0.7 |
| CS23 | 5 | Futures Sight | 2 | CS16 | Cones on futures include known world-event impact |
| CS24 | 5 | IPO Read | 2 | — | Value line on IPOs at the offer |
| CS25 | 5 | Tape Reader | 2 | CS14 | Big-order flow arrows on the chart (M̂ sign per tick) |

### 9.3 Nerve (NV) — risk, leverage, stress
| ID | Tier | Node | Cost | Prereq | Effect |
|---|---|---|---|---|---|
| NV1 | 1 | Steady Hands | 1 | — | Stress from trading losses −20% |
| NV2 | 1 | Brackets | 1 | — | Attach stop + target to any order in one tap |
| NV3 | 1 | Cold Showers | 1 | — | Max energy +10 |
| NV4 | 1 | Sick Day Pro | 1 | — | +2 sick days a year, no pay loss on the first 2 |
| NV5 | 1 | Long Lunch | 1 | — | Lunch window +30 min |
| NV6 | 2 | Cheap Margin | 2 | — | Margin interest −25% |
| NV7 | 2 | Borrow Desk | 2 | — | Borrow fees −30%, can short hard-to-borrow |
| NV8 | 2 | Spreads | 2 | — | Option spreads |
| NV9 | 2 | Tilt Guard | 2 | — | No tilt penalty under 20 energy |
| NV10 | 2 | Diamond Hands | 2 | — | Stress from open losers −50% |
| NV11 | 3 | Margin 3× | 2 | NV6 | Leverage 3× |
| NV12 | 3 | Option Writer | 2 | NV8 | Sell covered calls / cash-secured puts |
| NV13 | 3 | Iron Stomach | 2 | — | Burnout at stress 115 instead of 100 |
| NV14 | 3 | Crisis Calm | 2 | — | Crisis stress halved |
| NV15 | 3 | Futures Margin | 2 | — | Futures margin −20% |
| NV16 | 4 | Margin 4× | 3 | NV11 | Leverage 4× |
| NV17 | 4 | Futures Pro | 2 | NV15 | Futures leverage 15× |
| NV18 | 4 | Squeeze Shield | 2 | NV7 | Shorts auto-cover if a squeeze starts (at the next tick's price) |
| NV19 | 4 | Comeback Kid | 2 | — | After a −30% week: +50% XP for 2 weeks |
| NV20 | 4 | Clear Head | 2 | — | Gambling habit gain halved; casino and sports cost no stress |
| NV21 | 5 | ★ All In | 3 | NV16 | Once per game year: one position at 10× with no margin call until the next close |
| NV22 | 5 | ★ Ice Veins | 3 | NV13 | Trading can't push stress above 80 |
| NV23 | 5 | Night Owl | 2 | — | Crypto/futures trades on weeknights cost no slot |
| NV24 | 5 | Hedger | 2 | NV12 | One-tap hedge: buys index puts sized to your portfolio's beta |
| NV25 | 5 | Risk Manager | 2 | — | Shows value-at-risk; margin calls sell smallest losers first |

### 9.4 Hustle (HU) — career, business, empire
| ID | Tier | Node | Cost | Prereq | Effect |
|---|---|---|---|---|---|
| HU1 | 1 | Overtime | 1 | — | Pay +15% |
| HU2 | 1 | Networking | 1 | — | Job apply odds +15%; 1 extra job offer a month |
| HU3 | 1 | Side Hustler | 1 | — | Side gig pay +50% |
| HU4 | 1 | Fast Learner | 1 | — | Classes need 25% fewer sessions; study XP +25% |
| HU5 | 1 | Thrifty | 1 | — | Food and bills −10% |
| HU6 | 2 | Entrepreneur | 2 | — | Business profit +15% |
| HU7 | 2 | Landlord | 2 | — | Vacancy −30%, repairs −20% |
| HU8 | 2 | Negotiator | 2 | — | Property and business buy prices −5% |
| HU9 | 2 | Manager | 2 | — | Manager salaries −20% |
| HU10 | 2 | Fast Track | 2 | — | Job performance gain +30% |
| HU11 | 3 | Franchise | 2 | HU6 | New locations −20% cost |
| HU12 | 3 | Developer | 2 | HU7 | Unlock buying land and building (§14.2) |
| HU13 | 3 | Fund Founder | 3 | — | Unlock your own fund (also needs level 25, net worth $1M) |
| HU14 | 3 | Rainmaker | 2 | HU13 | Fund client inflow +25% |
| HU15 | 3 | Refinance Pro | 2 | — | Loan rates −0.75 points |
| HU16 | 4 | Talent Scout | 2 | HU13 | See traders' and managers' true skill when hiring |
| HU17 | 4 | Activist | 3 | — | Control a company at 30% instead of 50% |
| HU18 | 4 | Board Seat | 2 | — | Companies you own ≥ 10% of: earnings result 1 day early |
| HU19 | 4 | Tax Wizard | 2 | — | Capital gains and income tax −20% |
| HU20 | 4 | Builder | 2 | HU12 | Build time −25%, overrun risk halved |
| HU21 | 5 | ★ Mogul | 3 | — | All empire income +20% |
| HU22 | 5 | ★ Kingmaker | 3 | HU17 | Merger synergy +15 points |
| HU23 | 5 | IPO Maker | 2 | HU11 | Take your chain or a controlled private company public |
| HU24 | 5 | Skyline | 2 | HU20 | Build towers |
| HU25 | 5 | Delegation | 2 | — | Set rules for managers and the fund desk (auto-expand, auto-hire, rebalance) |

### 9.5 Charm (CH) — people, deals, family
| ID | Tier | Node | Cost | Prereq | Effect |
|---|---|---|---|---|---|
| CH1 | 1 | Smooth Talker | 1 | — | Meeting/dating odds +20% |
| CH2 | 1 | Good Friend | 1 | — | Friendship decay −40% |
| CH3 | 1 | Family First | 1 | — | Family event outcomes +1 tier |
| CH4 | 1 | Interview Ace | 1 | — | Job apply odds +10%, promotions need 10% less performance |
| CH5 | 1 | Sunny | 1 | — | Mood baseline +5 |
| CH6 | 2 | Harmony | 2 | — | Partner love decay −40% |
| CH7 | 2 | Mentor | 2 | — | A mentor NPC: +10% XP, 1 advice event a month |
| CH8 | 2 | Haggler | 2 | — | Cars and luxury items −8% |
| CH9 | 2 | Client Charm | 2 | — | Fund client outflows −25% |
| CH10 | 2 | Good Parent | 2 | — | Kid events give the better trait more often (60/40 → 75/25) |
| CH11 | 3 | Inner Circle | 2 | CH2 | Friends send tips with an honest stated hit rate (55–70%) |
| CH12 | 3 | Reputation I | 2 | — | IPO allocation ×2, reputation gains +20% |
| CH13 | 3 | Loyal Staff | 2 | — | Poach and rogue risk −50% |
| CH14 | 3 | Family Bank | 2 | CH3 | Relatives repay loans more often (50% → 80%) |
| CH15 | 3 | Socialite | 2 | — | +1 weekend slot |
| CH16 | 4 | Reputation II | 2 | CH12 | IPO allocation ×3 (replaces ×2), +1 reputation a month |
| CH17 | 4 | Press Darling | 2 | — | Good-press events; client inflow +15%; scandal losses −50% |
| CH18 | 4 | Dealmaker | 2 | — | Takeover premiums you pay −10 points; flip premiums +10 points |
| CH19 | 4 | Legacy Builder | 2 | CH10 | Heir keeps 35% of your points instead of 25% |
| CH20 | 4 | Power Couple | 2 | CH6 | Partner bonuses ×1.5 |
| CH21 | 5 | ★ Celebrity | 3 | CH17 | Reputation gains +50%; brand deals pay weekly (0.1% of net worth, max $50k/wk) |
| CH22 | 5 | ★ Dynasty Head | 3 | CH19 | Heir keeps 50% of points; estate tax −15 points |
| CH23 | 5 | Power Broker | 2 | — | Once a quarter: a favor (IPO allocation ×5, a building permit, or a job for a relative) |
| CH24 | 5 | Philanthropist | 2 | — | Donations: $1 → reputation and mood (curve in §11.6) |
| CH25 | 5 | Golden Network | 2 | CH11 | Tips 65–80% stated hit rate; 2 tips a week |

Total cost: CS 46, NV 48, HU 49, CH 47 = **190 points**.

---

## 10. Dreams

Dreams are the big visible goals. Each one: full-screen card + sting, XP, skill points, reputation. The Dreams screen shows 3 "next up" dreams at the top and the full list below (locked ones show as "???" until the tier before has 3 done).

| Tier | Dream | Condition | XP | Points | Rep |
|---|---|---|---|---|---|
| Starter | First Green Week | Week broker return > 0 | 200 | 0 | 0 |
| Starter | Hundred-Dollar Day | +$100 realized in one day | 200 | 0 | 0 |
| Starter | Wheels | Own any car | 300 | 1 | 0 |
| Starter | Rainy Day Fund | $5,000 in savings | 300 | 1 | 0 |
| Starter | My Own Room | Move out of the shared room | 400 | 1 | 1 |
| Starter | Ten-Bagger | A trade that returns ≥ +100% | 500 | 1 | 1 |
| Rising | Paper to Gold | $100k net worth | 1,000 | 2 | 2 |
| Rising | Two Weeks' Notice | Quit your job with ≥ $50k net worth | 1,500 | 2 | 2 |
| Rising | Homeowner | Own the home you live in | 1,000 | 2 | 2 |
| Rising | Better Half | Get married | 800 | 1 | 1 |
| Rising | Side Business | Own a business | 800 | 1 | 1 |
| Rising | Landlord | Own a rental | 800 | 1 | 1 |
| Rising | Crash Survivor | Green week during a crisis crash | 1,500 | 2 | 3 |
| Big | Millionaire | $1M net worth | 3,000 | 3 | 5 |
| Big | Corner Office | Office tier 4 (small office) | 2,000 | 2 | 2 |
| Big | Sports Car | Own a sports car | 1,500 | 1 | 2 |
| Big | Penthouse | Live in a penthouse | 3,000 | 2 | 4 |
| Big | Your Own Fund | Start a fund | 3,000 | 3 | 5 |
| Big | Ten Doors | 10 rental units | 2,500 | 2 | 3 |
| Big | Chain Reaction | 5 business locations | 2,500 | 2 | 3 |
| Big | Family | Have a kid | 1,500 | 1 | 1 |
| Mogul | Ten Million | $10M | 6,000 | 4 | 8 |
| Mogul | Hostile Takeover | Control a listed company | 6,000 | 4 | 8 |
| Mogul | Trading Floor | Office tier 5 | 5,000 | 3 | 5 |
| Mogul | Billion Under Management | Fund AUM $1B | 8,000 | 4 | 10 |
| Mogul | Builder | Finish a building you developed | 4,000 | 3 | 4 |
| Mogul | Ring the Bell | IPO your chain or company | 8,000 | 4 | 10 |
| Mogul | Mansion | Live in a mansion | 5,000 | 3 | 5 |
| Legend | Hundred Million | $100M | 12,000 | 5 | 12 |
| Legend | Skyline | Own a tower you built | 12,000 | 5 | 10 |
| Legend | Merger Mania | Merge two controlled companies | 10,000 | 4 | 8 |
| Legend | Billionaire | $1B | 20,000 | 6 | 15 |
| Legend | Top Floor | Office tier 6 (skyscraper) | 10,000 | 4 | 8 |
| Legend | Estate | Live in the estate | 10,000 | 4 | 8 |
| Dynasty | Passing the Torch | Hand off to your heir | 5,000 | 0 | 5 |
| Dynasty | Second Generation Millionaire | Heir reaches $1M on their own play | 6,000 | 3 | 5 |
| Dynasty | Old Money | 3 generations | 20,000 | 6 | 15 |

Dream totals: ~90 points across a long dynasty. Thresholds are CPI-scaled (a "Millionaire" in Y30 means $1M × CPI).

---

## 11. Life: jobs, week budget, stats

### 11.1 Stats
| Stat | Range | Up | Down | Effects |
|---|---|---|---|---|
| Energy | 0–100 (+NV3) | Sleep (home quality), rest, partner | Market hours watched (−2/game hour actively trading, −1 idle at work), job, gigs | < 20: tilt (trade size stepper doubles, no Tilt Guard) |
| Stress | 0–100 | Losses (`20 × loss / net worth`, max 25/day), job, debt, crises | Gym, rest, friends, partner, wins | ≥ 100: burnout: 3 days in hospital, bill $2,000 × CPI, stress → 60 |
| Health | 0–100 | Gym, good food, doctor | Bad food, burnout, age > 50 (−2/yr) | < 30: sick days forced, energy max −20 |
| Mood | 0–100 | Fun, wins, home, partner, dreams | Losses, loneliness, debt | Job performance, dating odds, partner love |
- Sleep restores energy to `55 + home sleep bonus (0–35) + partner 5 − stress/5`.

### 11.2 Schedule (each morning)
| Choice | Trading access | Pay | Notes |
|---|---|---|---|
| Work (day job) | Lunch window 12:00–13:00 (NV5 → 12:00–13:30). Outside it, each trade risks a boss warning at the career's sneak rate | Full | 3 warnings → fired |
| Work (remote/night/evening careers) | As v1 rules (remote sneak 5%, night/evening full access) | Full | — |
| Call in sick | All day | None | 5 sick days/yr (+2 NV4); beyond that, 30% chance of a warning |
| Part-time (unlocked at level 3) | 09:30–12:00 | Half | — |
| Trader (no job) | All day | None | Quitting is the "Two Weeks' Notice" dream |
- Lunch start auto-pauses the market with a toast ("Lunch! Trade until 1:00").

### 11.3 Careers (early fuel + safety net)
Keep v1's 6 careers (Office, Tech, Healthcare, Sales, Finance, Hospitality), their levels, courses (Finance license, Coding bootcamp, Nursing certificate, Evening degree) and promotion rules (performance ≥ 100, 80 days, < 2 warnings, requirements met).
- Pay per weekday worked = yearly salary / 260, × CPI.
- Finance top levels (Trader, Portfolio Manager) allow trading at your desk all day.
- **Going back**: after a bad stretch you can apply again; your old career keeps your level for 1 year after quitting ("rehire" at the same level, 80% odds).
- Layoffs: during a crisis crash, 10% per arc for Office/Tech/Sales/Finance.

### 11.4 Week budget
- **Weeknights (Mon–Thu)**: 1 slot each. Pick an action or "Save for the weekend" (+1 weekend slot).
- **Friday night**: 1 slot.
- **Weekend**: one screen with `4 + saved (max +3) + CH15 + (no job ? 4 : 0)` slots. Saturday and Sunday resolve together.
- Night shift / evening shift careers: weeknights 0 slots (work), weekend +2.

### 11.5 Actions (slot each unless noted)
| Action | Where | Cost | Effect |
|---|---|---|---|
| Study | Weeknight/Weekend | $0 | +60 XP, −10 energy |
| Class session | Weeknight/Weekend | course fee prepaid | +40 XP, course progress |
| Work late | Weeknight | — | +performance, +pay 1/5 day, −15 energy, +5 stress |
| Gym | Any | $15 | +3 health, −10 stress, −10 energy |
| Rest | Any | $0 | +20 energy, −5 stress |
| Side gig | Any | — | +$120 × CPI (HU3 +50%), −20 energy |
| See friends | Any | $40 | −15 stress, +mood, friendship + |
| Go out (single) | Any | $60 | chance to meet a partner |
| Date night (partner) | Any | $80 | love +, mood + |
| Family time (kids) | Weekend | $50 | kid event chance ×2 this week, mood + |
| Visit parents | Weekend | $30 | parent event chain progress, mood + |
| Casino | Any | stakes | v1 games (slots, roulette, blackjack, scratch) |
| Sportsbook | Weekend | stakes | weekly bets, settle Saturday |
| Shop | Weekend (no slot) | items | cars, homes, gear, rigs, data feeds |
| Manage empire | Weekend (no slot) | — | property, businesses, fund, companies screens |
| Vacation | Weekend (uses all slots + Monday sick day) | $1,500–$50,000 by tier | stress → 0, mood +30, partner love +20 |
| Donate (CH24) | Weekend (no slot) | any | reputation and mood |

### 11.6 Spending (what money is for)
1. **Trading power**: rigs (laptop $0 → 2 monitors $800 → 3 monitors $2,500 → trading wall $25,000; more overlays + split view), data feeds (§4.2, weekly), phone (news delay −4 ticks, $1,200).
2. **Status you can see**: homes (§11.7), cars (v1 list + era names: Beater, Sedan, SUV, Sports, Supercar $350k, Hypercar $2.5M), watches/luxury (Watch $5k, Designer wardrobe $20k, Art piece $250k: these appear in the home scene; luxury items keep 60–120% of value, art drifts like a slow stock).
3. **People**: dates, weddings, kids' costs, parents' care, sibling loans, donations.
4. **Empire**: §14.
- Donation curve (CH24): reputation `+= 2 × log10(amount / $10k)` if ≥ $10k, max +5/quarter; mood +10.

### 11.7 Homes (live in or rent out)
| Tier | Home | Price | Rent/mo | Sleep bonus | Stress/day | Scene |
|---|---|---|---|---|---|---|
| 0 | Shared room | — | $700 | 0 | +2 | bunk, roommate |
| 1 | Studio | — | $1,300 | +10 | +1 | — |
| 2 | Apartment | $260k | $2,100 | +18 | 0 | — |
| 3 | Loft | $620k | $4,200 | +24 | −1 | city view |
| 4 | Penthouse | $2.4M | $14,000 | +30 | −2 | skyline |
| 5 | Mansion | $8M | — | +33 | −3 | pool, garage |
| 6 | Estate | $40M | — | +35 | −4 | ocean, helipad |
- Tiers 2+ can be bought (20% down mortgage, v1 finance rules) or rented (tiers 2–4). Owned homes: upkeep 1%/yr, value follows a regional housing index (crises hit it).

---

## 12. People

### 12.1 Partner (support role)
- Meet: "Go out" (25% base, +CH1, +mood/20%). Partner has a name and one trait: Saver (likes savings, dislikes big losses), Spender (likes luxury, costs +20%), Ambitious (likes your rank, dislikes slacking), Chill (stress −extra, dislikes long hours).
- **Love** 0–100: +date nights, vacations, gifts, trait-liked events; −0.4/day decay (CH6 −40%), −trait-disliked events.
- **Support bonuses** (scaled by love/100, ×1.5 with CH20): stress −3/day, energy +5 on sleep, mood +5, and when married: household income (partner salary $60k/yr × CPI).
- Move in at love 60 (rent halved if renting). Propose at love 80: wedding Small $5k or Big $25k (× CPI).
- **Low risk**: if love < 10 for 8 weeks, they leave (sad event, mood −30). No money split; no divorce cost. (Support role decision.)
- Kids (§12.4) need a partner or adoption.

### 12.2 Parents — event chain
| Stage | When | Events |
|---|---|---|
| Lifeline | Y1–Y5 | "Care package" (food money $200); once per run "Dad's loan": $2,000 when bank < rent at rent day, repaid over 6 months (CH14 forgives 50%) |
| Pride | first dream of tier Rising+ | parents visit; mood +15; brag card |
| Aging | you 40–55 | health scare (pay $5k–$40k × CPI or they recover slowly), choose: help them retire ($ per month) or not (mood/rep effects) |
| Care | you 55–65 | assisted living choice: home $3k/mo, premium $8k/mo, or have them move in (scene shows them; −1 weekend slot) |
| Goodbye | you 60–75 | passing event; small inheritance (10% of their savings stat), mood −40 for 4 weeks |

### 12.3 Sibling ("Sam") and friends
- Sam (gender set at start, random; pronouns follow) — event chain:
  - Loan asks (Y1+, ~2/yr): $500–$20,000 scaled to your wealth. Repay chance 50% (CH14 80%).
  - Job ask (once you own a business or fund): hire Sam as a manager/trader (skill random 3–7, loyal: never poached).
  - Investor (net worth ≥ $500k): Sam gives you $10k–$100k to manage. Tracks your return; if they lose > 30% → falling-out chain (mood −, family event penalty) unless you repay the loss.
  - Big moment: Sam's wedding (gift choice), Sam's business idea (invest $; 30% 5×, 70% loss).
- Friends: v1 friends meter (see friends, decay). CH11/CH25 tips come from friends.

### 12.4 Kids (events only)
- With a partner, married or living together ≥ 6 months, ages 25–45: each month 4% chance of "We're expecting!" (choice: Yes / Not now; "Not now" pauses for 1 year). Single at 35+: adoption event (yearly 20%, choose yes/no).
- Max 3 kids. Each kid: name, gender (random), birthday.
- Costs: $800/mo × CPI per kid until 18 (+ private school option $2k/mo).
- **Kid events** (every ~3 months per kid, age-based). Each event = 2 choices; the "better" choice (more time or money) gives the trait 60% (CH10 75%):
| Age | Example events | Traits that can form |
|---|---|---|
| 0–5 | First steps on the trading desk; sleepless nights | Calm / Restless |
| 6–12 | Science fair; lemonade stand; bully at school | Math Whiz, Hustler, Charmer, Tough |
| 13–17 | Asks to learn trading; wants a car; first heartbreak | Risk Taker, Careful, Social, Driven |
| 18–21 | College or gap year; wants to join the firm | Educated, Street Smart |
- Traits map to heir starting bonuses: Math Whiz +2 CS points, Risk Taker +2 NV, Hustler +2 HU, Charmer +2 CH, Calm stress −10%, Driven XP +10%, Educated starts with degree, Street Smart +rep 5, Careful −20% loss stress, Tough +10 max energy, Social +friends, Restless −5 mood baseline (a flaw), etc. Max 4 traits.
- The scene shows kids at their age stage.

---

## 13. Dynasty, bankruptcy, legacy

### 13.1 Handoff (dynasty)
- Allowed when you are ≥ 60 and have a kid ≥ 22. Forced at 75 (health). Pick which kid if several.
- No heir at 75 → the run ends like bankruptcy, but with full legacy points (a "Retired" ending).
- **Heir gets**:
  - All assets (cash, positions, homes, businesses, properties, companies, fund) minus **estate tax**: 40% of value above an exemption of $5M × CPI, paid by selling liquid assets first (cash → index → stocks → others). CH22 −15 points.
  - **Skill points**: 25% of your spent points as unspent points (CH19 35%, CH22 50%), plus kid traits.
  - Reputation 50% of yours; level 0 (XP restarts) but instrument gates use `max(level, 4)` for heirs (trading runs in the family).
  - Partner: none (fresh life), parents = you (retired NPC, gives advice events; passes away later).
  - Age = the kid's age.
- The old character's career, partner and friends retire with them.
- Dream "Passing the Torch". Sting + a two-portrait card.

### 13.2 Bankruptcy (ends the run)
The run ends when any of these happen:
1. **Insolvent**: net worth < −$25,000 × CPI for 4 straight weeks.
2. **Margin wipe**: a margin call leaves broker equity < −$10,000 × CPI and you can't cover from bank/savings within 1 week.
3. **Evicted twice**: 2 missed rent/mortgage payments within 6 months while liquid cash < 1 month of rent.
- Warnings appear one step earlier for each ("Debt danger — 2 weeks left").
- Ending screen: generations, peak net worth, dreams, age, cause, then Legacy points.

### 13.3 Legacy points and perks
- Legacy points (LP) earned at run end: `3 × floor(log10(peak net worth / $1k))` + dreams done + 5 × generations + (Retired ending ? 5 : 0). Example: peak $2.5M, 12 dreams, 1 generation → 3×3 + 12 + 5 = 26 LP.
- LP bank persists (`ph.legacy.v1`). Spend before a new run:
| Perk | Cost per rank | Max ranks | Effect per rank |
|---|---|---|---|
| Starting cash | 1 LP | 20 | +$1,000 in the bank |
| Starting points | 3 LP | 10 | +1 skill point |
| Sharper tools | 2 LP | 8 | tool noise × (1 − 0.05) |
| Family name | 2 LP | 10 | credit +10, job odds +3%, reputation +1 at start |
- Unspent LP carries over. A "Hall of Fame" lists past runs.

---

## 14. Empire

All empire screens live under the **Empire** tab. Weekly results post on Saturday; monthly items on the 1st. Prices × CPI.

### 14.1 Real estate portfolio
| Type | Units | Price | Rent/unit/mo | Notes |
|---|---|---|---|---|
| Condo | 1 | $180k | $1,600 | — |
| Townhouse | 1 | $340k | $2,800 | — |
| Duplex | 2 | $450k | $1,900 | — |
| Small apartment building | 8 | $1.6M | $1,700 | needs HU7 or 2 rentals owned |
| Mid-rise | 40 | $9M | $1,900 | needs 20 units owned |
| Commercial strip | 6 shops | $3.5M | $4,500 | tenants are businesses; 3-year leases |
| Tower | 200 | build only (§14.2) | $2,600 | — |
- Market listings refresh monthly: 6 random listings with prices `type price × regional index × U(0.85, 1.15)` (some bargains, some overpriced). Value estimate shown (honest, ±5%).
- **Units**: each unit is Occupied or Vacant. Each week a vacant unit fills with 35% chance (−30% vacancy with HU7 → fills 45%); each month an occupied unit leaves with 4%.
- **Rent raises**: yearly, choose 0–5% (above 3% raises move-out chance to 8% that year).
- **Repairs**: monthly 8% chance per building: cost 1–4% of building value (HU7 −20%).
- **Refinance**: once a year per building, cash-out up to 75% loan-to-value at mortgage rate (HU15 −0.75).
- **Management**: 1–8 units self-managed (repairs cost 1 weekend slot); 9+ units need a property manager: 6% of rent.
- **Housing index**: per region (1 region at launch), drifts `N(+4%, 6%)` yearly, crisis effects (§6.1).

### 14.2 Development (HU12 Developer; towers need HU24)
1. Buy a land lot (monthly 2 lots listed): Small $300k (duplex/townhomes), Medium $2M (mid-rise), Large $10M (tower).
2. Choose a build: Townhomes (4 units, $1.2M, 16 wks), Mid-rise (40 units, $7M, 52 wks), Tower (200 units, $45M, 104 wks).
3. Fund it: cash and/or construction loan (70% of cost at mortgage rate + 1).
4. During the build: each month 3% chance of an event: overrun (+25% cost; HU20 halves), delay (+8 weeks), permit trouble (pay $ or +12 weeks; CH23 favor clears it).
5. Done → building appears in the portfolio, appraised at `cost × U(1.1, 1.5) × housing index change`. Dream "Builder"; tower → "Skyline".

### 14.3 Businesses → chains
| Type | First location | Profit/location/mo (base) | Max locations | Unlock |
|---|---|---|---|---|
| Vending route | $8k | $400 | 10 | — |
| Food truck → Café chain | $60k | $3,500 | 30 | — |
| Laundromat | $180k | $9,000 | 15 | — |
| Gym | $400k | $16,000 | 20 | 1 business owned |
| Car wash | $450k | $24,000 | 20 | 1 business owned |
| Restaurant | $900k | $40,000 | 25 | 2 businesses owned |
- **Profit** per location per month = `base × quality × era mult × U(0.6, 1.4)` (− rent when commercial). Quality 0.8–1.3 by upgrade level (3 levels: 0%, +45%, +90%, as v1).
- **New location**: costs `first × (1 + 0.05 × locations)` (HU11 −20%). Takes 8 weeks to open.
- **Managers**: needed at 3+ locations, 1 per 3 locations; salary 35% of the base profit of 3 locations (min $1k/mo) × CPI (HU9 −20%); skill 1–10 changes quality ±15%. Without enough managers, profit −30%.
- **Weekly decision card** (once per month per chain): Expand / Upgrade quality / Cut costs (+15% profit for 6 months, −0.1 quality) / Cash out (sell at 3× yearly profit × U(0.8, 1.2)).
- **IPO your chain** (HU23, ≥ 20 locations): it lists as a new ticker; true value = 12× yearly profit; you keep 60% of shares, get 40% × value in cash minus 7% fees. Dream "Ring the Bell".

### 14.4 Companies (listed stocks you buy into)
- Every stock has `shares` outstanding; ownership % = your shares / shares.
| Stake | What happens |
|---|---|
| ≥ 5% | Disclosure headline; price +2–5% (people follow you); reputation +1 |
| ≥ 10% | Board seat: quarterly dividends at full rate; HU18 → earnings 1 day early; one "board vote" event a quarter |
| ≥ 50% (30% with HU17) | Control: strategy, dividends policy, merge, take private |
- **Buying big**: buying more than 1% of shares in a day moves the price `+0.5% × (% bought)²`. A **tender offer** buys up to control at once: premium 25–40% (CH18 −10 points) over the current price.
- **Strategy** (set quarterly while in control):
| Strategy | Effect on true value | Other |
|---|---|---|
| Expand | g +4%/yr | no dividend; σ_F +10% |
| Cut costs | one-time +5% | g −1%/yr; reputation −1 |
| R&D bet | at next earnings: 40% +25%, 60% −5% | — |
| Dividend | — | pays 4%/yr of value quarterly |
| Steady | — | pays 2%/yr |
- **Merge** two controlled companies: new ticker, value = sum × (1 + U(5%, 15%) + 15% with HU22) − 3% fees. Dream "Merger Mania".
- **Flip**: once a quarter, 30% chance per controlled company of a buyer offer at premium 10–30% (+10 with CH18) for your whole stake. Accept/decline.
- **Take private**: buy all remaining shares (tender at +30%); company leaves the market; you get its profits (`value × 8%/yr` monthly). Can be IPO'd again (HU23).
- A company you control that goes bankrupt (price < $1 for 20 days): reputation −15, scandal headline.

### 14.5 Your fund
**Unlock**: HU13 + level 25 + net worth $1M. Start event: name your fund (text input, default "<Surname> Capital"). Office tier ≥ 3 needed to hire.

**Money**
- Fund account is separate from your personal broker. You seed it (min $250k of your money; your stake earns returns like any client).
- **Fees**: management 2%/yr of client AUM (accrued weekly to you), performance 20% of gains above the high-water mark (paid quarterly).
- **Client inflow** (weekly): `AUM_new = base × rep_mult × perf_mult × (HU14 1.25) × (CH17 1.15)`, with `base = $50k × CPI × (1 + reputation/10)`, `rep_mult = 1 + reputation/50`, `perf_mult = clamp(1 + 4 × (trailing 13-wk return − index), 0, 3)`.
- **Outflows**: quarterly: if fund trailing-quarter return < index − 10 points: 15% of client AUM redeems (CH9 −25%). Drawdown > 25% from peak: 50% redeems immediately, reputation −5.
- Fund size limits trading: any single order > 5% of a stock's daily volume slips extra (§3.8). Big funds must spread out.

**Trading the fund**
- On the Market screen, an account switch (Personal / Fund). Same tools.
- **Desk allocation**: split fund AUM between You (what you trade) and each hired trader (% sliders).

**Hired traders (named characters)**
| Field | Values |
|---|---|
| Name | generated |
| Style | Scalper, Value, Momentum, YOLO, Quant, Macro |
| Skill | 1–10 (hidden unless HU16; shown as a 3-star estimate otherwise) |
| Salary | `$80k + $25k × skill` per year × CPI, plus 10% of their P&L if positive |
| Ego | 1–10 |
- Weekly return per trader = `N(μ, σ)`:
| Style | μ/week (at skill 5, ±0.08% per skill point) | σ/week | Regime notes |
|---|---|---|---|
| Scalper | +0.15% | 1.0% | panic ×0.5 μ |
| Value | +0.20% | 2.0% | recovery ×2 μ |
| Momentum | +0.25% | 3.5% | crash phase μ −3% |
| YOLO | +0.10% | 9.0% | — |
| Quant | +0.18% | 1.5% | flash crash −4% |
| Macro | +0.12% | 2.5% | crisis phases +1% μ |
- **Events**: poaching (ego ≥ 7: 3%/month they leave unless you raise pay 20%; CH13 halves), **rogue trader** (YOLO or ego ≥ 8: 0.5%/month hides losses: when found, a loss of 5–30% of their allocation + reputation −8; CH13 halves odds), star streak (3 green months → asks for a raise).
- Office capacity: tier 3 = 4 traders, tier 4 = 10, tier 5 = 25, tier 6 = 60.
- Dream "Your Own Fund" (start), "Billion Under Management".

### 14.6 Office tiers (scene + capacity)
| Tier | Office | Cost | Rent/mo | Unlocks |
|---|---|---|---|---|
| 1 | Kitchen table | — | — | — |
| 2 | Home desk | $1,500 | — | 2 monitors slot |
| 3 | Coworking desk | — | $1,200 | 4 traders |
| 4 | Small office | — | $9,000 | 10 traders; Dream "Corner Office" |
| 5 | Trading floor | — | $60,000 | 25 traders; Dream "Trading Floor" |
| 6 | Skyscraper top floor | — | $400,000 (or own the tower: $0) | 60 traders; Dream "Top Floor" |

---

## 15. UI and screens (redesign: one view per page, no vertical scrolling)

### 15.0 Owner rules (2026-12-13)
1. **Nothing scrolls up/down.** Every page shows all of its info in one view. More, smaller, dedicated pages beat one long page.
2. **Navigation**: 5 bottom tabs; each tab has full-screen pages you **swipe left/right**, with dots and page names.
3. **Long lists are paged cards**: a fixed number of items per page; flip pages, never scroll.
4. **Market page** = watchlist strip + big chart with tools + alert line + position line + qty and Buy/Sell. Everything else is on the next pages.
5. **Style**: dark trading terminal + pixel accents (pixel icons, banners, frames, moment cards) matching the scenes. Numbers stay in a clean system font (tabular).

### 15.1 Screen frame (same on every page)
| Zone | Height (390×844) | Content |
|---|---|---|
| Safe top | env(safe-area-inset-top) | — |
| HUD | 56 px | date · Age · clock · Lv · net worth (+today) · energy/stress mini bars |
| Page header | 32 px | page name (pixel font) + dots (● ○ ○) + optional ‹ › |
| **Page area** | the rest (~520 px on 390×844, ~400 px on 375×667) | the page |
| Phase bar | 48 px | play/pause/speeds/skip, or the phase's main button |
| Tabs | 52 px + safe bottom | 5 pixel-icon tabs |
- `#page` has `overflow: hidden`. Layout uses CSS grid with `fr` rows so content **shrinks to fit**; the smallest supported view is **375×667 (iPhone SE)**. A dev check (§18.3) renders every page at 375×667 and 430×932 and fails if any element overflows.
- Density modes chosen automatically from page-area height: **Roomy** (≥ 560 px), **Normal** (440–559), **Compact** (< 440: smaller paddings, 13 px secondary text, fewer list items per page).

### 15.2 Gestures
| Gesture | Where | Does |
|---|---|---|
| Swipe left/right | anywhere except the chart | next/previous page of this tab |
| Drag on the chart | chart | crosshair (never changes page) |
| Flick up/down | on a paged list | next/previous list page (vertical scroll is free since nothing scrolls) |
| Tap ‹ › or "2/5" | list footer | same as flick |
| Tap a tab | tab bar | go to that tab's last-used page; tap again → its first page |
| Tap a dot / page name | page header | jump to that page |
| Long-press | list rows, nodes | quick info pop-up |
- Swipe uses CSS scroll-snap on a horizontal track (smooth on iOS), one page per snap. Haptic tick on page change.
- Bottom sheets (trade details, node info, confirms) also follow rule 1: they size to content, max 85% height, never scroll; long sheets become 2-step sheets ("Next").

### 15.3 Paged lists
- Items per page = `floor(list height / row height)`, row height 48 px (Compact 40 px). Footer: `‹  2/5  ›` + total ("14 positions").
- Sort chip at the list top (e.g. "By P&L ▾"); the page resets to 1 on sort change.
- Card grids (stocks, properties, traders, dreams): 2 columns × N rows, same paging.

### 15.4 Page map
Pages appear only when unlocked (a locked tab page shows as a dimmed dot with a lock; tapping it explains the unlock). Default page in **bold**.

**Tab 1 — Market** (pixel icon: candle)
| # | Page | Content (all in one view) |
|---|---|---|
| 1 | **Trade** | Watchlist strip (5 visible chips, swipe strip sideways is the one allowed horizontal inner scroll) · name row + hype gauge · chart (fills; 1H/1D/1W chips, overlay chips) · alert line (best setup on this stock) · position line · qty stepper + presets · Buy / Sell · links row: Limit · Bracket · Options · Account |
| 2 | Watchlist | 2×5 card grid: symbol, price, % today, sparkline, alert badge, hype dot. Paged. Tap → Trade |
| 3 | Scanner | (CS19) top setups list, paged: stock, setup, odds, horizon, expected move. Tap → Trade |
| 4 | Options | (Lv 3) chain for the selected stock: Call/Put toggle, expiry chips, 7 strikes (rows: strike, breakeven, cost), your contracts on it |
| 5 | Crypto & Futures | (Lv 6 / 8) cards for coins and futures with world-event tags; tap → Trade |
| 6 | News | 3 sections side by side as tabs-in-page (Headlines / World / Crisis), paged lists |

**Tab 2 — Money** (pixel icon: coin stack)
| # | Page | Content |
|---|---|---|
| 1 | **Overview** | Net worth big · 2×3 cards: broker, bank, savings, debt, today, this year · net worth mini chart (60 days) · margin status |
| 2 | Positions | paged rows: symbol, qty, avg, value, P&L (%); options/futures/crypto included with type badges |
| 3 | Orders & Alerts | paged: open orders (cancel), price alerts (delete) |
| 4 | Transfer | bank ↔ broker ↔ savings with amount keypad, arriving transfers, monthly flow summary |
| 5 | Loans & Taxes | loans (pay), credit score gauge, next tax bill, last year's tax |
| 6 | History | realized P&L by month (bar chart, 12 bars), best/worst trades (top 3 each) |

**Tab 3 — Empire** (pixel icon: tower) — appears when you own any empire item or office tier ≥ 2
| # | Page | Content |
|---|---|---|
| 1 | **Office** | Office scene (top ~45%) · 4 summary cards (empire income/mo, property value, businesses, fund AUM) · cat button |
| 2 | Property | your buildings, paged cards (units occupied, rent, value, alerts) · buttons: Listings, Refinance |
| 3 | Listings & Land | 6 listings + 2 lots, paged |
| 4 | Development | active builds with progress bars, events, Start build |
| 5 | Businesses | chains as cards: locations, profit, managers; monthly decision button |
| 6 | Companies | stakes ≥ 1%: %, board/control badges, strategy, offers |
| 7 | Fund | AUM, fees this quarter, return vs index, flows, desk allocation sliders |
| 8 | Traders | 2×3 trader cards (name, style, stars, week P&L, ego), Hire / Fire, paged |
- With more than 6 Empire pages unlocked, the header shows a page picker (tap the page name → list of pages) in addition to dots.

**Tab 4 — Life** (pixel icon: house)
| # | Page | Content |
|---|---|---|
| 1 | **Home** | Home scene (top ~45%) · 4 stat bars · upcoming chips (one row) · tonight's slot status |
| 2 | Tonight / Weekend | action grid (3×3 or 3×4), each tile: pixel icon, name, cost, effect; disabled tiles show why on tap |
| 3 | Job | current job card, performance bar, warnings, ladder (next 2 levels), Apply / Courses buttons |
| 4 | People | partner card, kids row, parents + Sam cards, friends meter; tap → person page (sheet) |
| 5 | Stuff | homes, cars, luxury, rigs, data feeds: category chips + paged card grid |
| 6 | Fun | casino tiles + sportsbook card |

**Tab 5 — Me** (pixel icon: your face)
| # | Page | Content |
|---|---|---|
| 1 | **Profile** | portrait, name, age, Lv + XP bar, reputation, points to spend, 3 "next" Dreams |
| 2 | Chart Sight | 5×5 node grid (tiers as rows), lines to prereqs, branch points spent |
| 3 | Nerve | same |
| 4 | Hustle | same |
| 5 | Charm | same |
| 6 | Dreams | tier chips + 2×4 dream cards, paged |
| 7 | Records & Legacy | records grid, Hall of Fame (paged), LP bank |
| 8 | Settings | sound, haptics, default speed, density override, tutorial, new run |
- Node size: 56 px square (Compact 48 px) in a 5×5 grid with 10 px gaps = 320 px (280 px). Node states: locked (dim), available (glow), owned (filled), keystone (star frame).

### 15.5 Full-screen flows (also no scrolling)
- **Morning**: one page: date banner (pixel), overnight gap summary (top 3 movers), 2 headlines, today's outlook (tools), schedule buttons (2×2), Open market.
- **Weekend**: 3 swipe pages: Plan (slot grid), Shop & Empire shortcuts, Week summary. Finish weekend button on the phase bar.
- **Day summary**: one sheet: P&L, XP, bills, events (max 4 lines; more → "+2 more" opens page 2).
- **Moments**: full-screen pixel banner + title + one line + tap.
- **Bankruptcy / handoff / new run**: 2–3 swipe pages each.

### 15.6 Visual system
- Colors (dark): background #0b1020, panel #141b2e, panel-2 #1b2440, text #e8ecf6, muted #8a94ad, up #22c55e, down #ef4444, accent amber #f59e0b, info #60a5fa. Pixel art uses the §16 palette, which includes these.
- Fonts: system UI for body and numbers (tabular figures); a bitmap **pixel font** drawn in code (5×7 glyphs, uppercase + digits) for page names, banners, tab labels and moment titles.
- Pixel accents: 16×16 icons for tabs, actions, instruments and nodes; 2 px "pixel frame" borders on cards for headers; pixel coins/sparkles on wins.
- Corners: 10 px radius on panels, square (0 px) on pixel-framed elements.
- Motion: page swipes 220 ms ease-out; number count-ups on P&L changes; no motion when "Reduce Motion" is on.

### 15.7 Touch rules
Tap targets ≥ 44 px; no hover; inputs ≥ 16 px (no iOS zoom); position-based taps (`onTap`) so live-updating buttons never miss; haptics on trades, alerts and page changes (iOS switch-label method).

---

## 16. Pixel scenes (drawn in code)

### 16.1 Tech
- Logical canvas **128×72**, drawn at an integer scale (3× on a 390 px phone: 384×216), `image-rendering: pixelated`, centered.
- Sprites are data: arrays of palette indices (strings of 0–9a–v), with a 32-color palette (defined in `src/ui/scenes/palette.js`: 4 skin tones, 6 neutrals, 4 woods, 6 accents, 4 screen greens/reds, 4 sky tones, 4 lights).
- Layers drawn back to front each frame (only when something changed or an animation ticks, 4 fps): sky/window → room shell → furniture → desk + monitors (screens show live green/red bars from the selected stock) → people → foreground → lighting tint.
- Lighting by phase: morning warm, market daylight, evening dusk orange, night blue + lamp glow.

### 16.2 Home scene (Life tab)
| Home tier | Room | Window view | Signature items |
|---|---|---|---|
| Shared room | bunk bed, roommate sprite, laptop on a box | alley wall | ramen cups |
| Studio | single bed, small desk | street | plant |
| Apartment | sofa, desk, kitchen corner | city blocks | TV |
| Loft | brick wall, big desk | city view | bike on wall |
| Penthouse | glass walls, lounge | skyline | piano |
| Mansion | grand room, stairs | garden + pool | chandelier |
| Estate | hall, fireplace | ocean, helipad | art wall |
- Dynamic items: rig tier on the desk (laptop → 2 monitors → 3 → wall), owned luxury items (watch on desk, art on wall), car outside (visible through window tiers 2+, or driveway at Mansion+), partner sprite (when moved in), kids by age stage, parents when they move in; the office cat when the office is at home (tiers 1–2).
- Mood touches: messy room (stress > 70), trophies shelf (count of Dreams), crash phase: red screens, character head in hands.

### 16.3 Office scene (Empire tab)
| Tier | Scene |
|---|---|
| Kitchen table | laptop on a kitchen table, coffee |
| Home desk | desk with monitors, chair |
| Coworking | shared tables, other workers (NPC), your desk |
| Small office | glass door with fund name, 2–10 desks |
| Trading floor | rows of desks, wall ticker, big screens |
| Skyscraper top floor | glass, clouds outside, rows of desks, your corner office |
- Hired traders sit at desks (sprite by style color), typing animation; their screens tint by their week P&L. Empty desks up to capacity. Rogue trader event: a sprite with a red "?" mark.

### 16.4 Office cat
- **Get one**: at office tier 2+, a weekend event "A stray is sitting outside your window." Adopt (free) or not; it asks again in 3 months. Or adopt any weekend from the Office segment ($150 × CPI). One cat per office.
- **Name and look**: you name it (default random: Ticker, Margin, Dividend, Bagel, Mochi, Pixel). Coat picked at random: orange tabby, black, grey, calico, tuxedo, white.
- **In the scene** (16×12 px sprite, 4 fps): wanders, sleeps on the warmest monitor, sits in the window, knocks a pen off the desk. During a crash phase it hides under the desk. On a big-win day it sits on top of the monitor "proud". It follows the office through every tier (at the trading floor it walks the desk rows).
- **Tap the cat**: purr sound + haptic, stress −2 (max once per game hour, −6 per day).
- **Small effects** (honest, no luck): stress −1/day passively; hired traders' poach risk −10% ("nobody leaves the cat"); on the Home scene it isn't shown (it lives at the office) unless your office is your home (tiers 1–2).
- **Events** (~1 per 2 months):
  - Cat on the keyboard: during market hours a toast "Mochi is walking on your keyboard!" with 3 s to tap the cat. Miss it: a random 1-share market order (always 1 share; can't hurt much).
  - Vet visit: $200–$1,500 × CPI.
  - Cat brings a "gift" (a mouse): mood ±.
  - Cat becomes the fund's mascot: reputation +1 (fund only, once).
- **Costs**: food $60/mo × CPI. Lives ~15 game years; then a gentle goodbye event and a new stray can appear. The Hall of Fame lists your cats.
- Sound: purr (filtered noise with a 25 Hz amplitude wobble), meow (two-tone sine glide).

---

## 17. Sound

WebAudio, synthesized, no files. Muted until the first tap. Settings: Sound on/off, Haptics on/off.
| Sound | When | Recipe |
|---|---|---|
| buy / sell blip | fills | short square blip up / down (v1) |
| alert | setup alert, price alert | two soft sine pings |
| bell | market open, lunch, close | v1 bell |
| level up | level gained | rising 3-note arpeggio |
| **sting: big win** | week ≥ +20% or a trade ≥ +100% | brass-like saw chord swell, 1.2 s |
| **sting: big loss** | week ≤ −20%, margin call | low detuned saw drop + noise thud |
| **sting: crash** | crisis crash phase, flash crash | siren sweep + low boom |
| **sting: dream** | dream achieved | bright 5-note fanfare |
| **sting: life** | wedding, birth, handoff | warm triangle chord progression |
| **sting: bankrupt** | run ends | slow descending minor arpeggio |

---

## 18. Saves, architecture, tests, balance, build order

### 18.1 Saves
- New schema **10**. On load: if schema < 10, move the old save to `ph.save.v1.old` and start a new run (Legacy bank starts empty).
- Keys: `ph.save.v2` (run), `ph.legacy.v1` (LP bank + Hall of Fame), `ph.ui.v2` (UI prefs).
- Save on every game hour, every phase change, and on hide/pagehide.
- Size budget < 1.5 MB: candle caps (§3.1), news cap 150, event log cap 200, closed trades summarized monthly.

### 18.2 Architecture (keeps v1 rules)
- Pure sim in `src/sim/` (no DOM, no Date/Math.random); all changes via `applyCommand` + `advanceTick`; int cents; sorted iteration; RNG streams per system (§3.9).
- New/rewritten sim modules: `time.js`, `market.js` (F/D/M/H model), `tools.js` (estimates + honest odds), `options.js`, `crypto.js`, `futures.js`, `ipo.js`, `squeeze.js`, `crisis.js`, `world.js`, `listings.js`, `eras.js`, `inflation.js`, `xp.js`, `tree.js`, `dreams.js`, `week.js`, `life.js`, `career.js`, `people.js`, `family.js`, `dynasty.js`, `legacy.js`, `realestate.js`, `business.js`, `companies.js`, `fund.js`, `office.js`.
- Content: `content/tree.js` (100 nodes, data only), `content/dreams.js`, `content/crises.js`, `content/worldEvents.js`, `content/eras.js`, `content/names.js`, `content/kidEvents.js`, `content/familyEvents.js`, plus v1 content.
- UI: `ui/screens/{market,portfolio,empire,life,me}.js`, `ui/chart.js` (v2), `ui/overlays/*.js`, `ui/scenes/{palette,sprites,home,office}.js`, `ui/moments.js`, `ui/tree.js`.

### 18.3 Tests (node --test)
- Determinism: same seed + commands → identical save after 60 days, and after a handoff.
- Drag fix: for each vol class, mean yearly arithmetic return over 200 seeds × 3 years = `g` ± 3 points.
- **Tool calibration**: 10,000 alerts → each 10%-bucket of stated odds hits within ±3 points; cone 80% band contains the outcome 77–83%.
- Vol classes: median abs daily move inside §3.3 ranges.
- Options: put-call parity, expiry payout, spreads max loss.
- Margin tiers, borrow fees, squeeze trigger, NV18 auto-cover.
- Crisis arc phases and life effects; flash crash recovery.
- Listings: delist at $0, merger cash-out, IPO allocation caps.
- Inflation scaling of thresholds.
- XP formulas and caps; level curve; tree tier gates and prereqs; dreams fire once.
- Week budget slots; lunch window; sick days; careers.
- Partner support math; kids events and traits; parents/Sam chains.
- Handoff: estate tax order of sales, points carried, gates `max(level, 4)`.
- Bankruptcy: each of the 3 conditions; legacy LP formula; perks apply.
- Real estate: vacancy, refinance, development events; chains: managers, IPO; companies: thresholds, tender, merge, flip; fund: fees, high-water mark, flows, rogue events.
- Save: round trip; schema < 10 archived.
- **No-scroll check**: a browser script renders every page at 375×667 and 430×932 and fails if any page or sheet overflows.

### 18.4 Balance (tools/sim_runner.mjs v2)
Bots and targets (20 seeds; "5y" = after 5 game years):
| Bot | Plays | Target |
|---|---|---|
| idle | office job, never trades | 5y median $40k–$80k, 0% bust |
| career | best career path + rentals, no trading | 5y median $250k–$450k |
| buyhold | job + index fund | 1.3–2× idle |
| random | random trades at lunch | below idle |
| blind | random options + pennies | median below idle, bust 20–50% |
| smart | buys tools in order, trades only alerts ≥ 65%, 20% sizing, stops | 5y median ≥ $500k, p90 ≥ $3M, bust ≤ 10% |
| yolo | max leverage, small caps/crypto | bust 40–70%, highest p90 |
| mogul | smart + fund + property + chains + companies, 40 years | at 62: median $100M–$1B; level 90–120 |
| dynasty | mogul through 2 handoffs | gen 2 ends richer than gen 1 in ≥ 60% of seeds |
- `tools/tune_vol.mjs`: fits σ_F, σ_D, σ_M per class to §3.3 targets and prints the constants.
- Pacing check: XP/level targets (§8.2) using the smart bot.

### 18.5 Build order (one release; times are my work estimates)
| # | Milestone | Est. |
|---|---|---|
| M1 | Time (5-min ticks, 10 s/hour, week loop) + market model v2 + drag fix + vol tuner | 4 h |
| M2 | Chart v2 (hourly, live wiggle, 1H/1D/1W) + 4 tools + calibration tests | 5 h |
| M3 | XP, levels, 100-node tree, Dreams, Me tab | 5 h |
| M4 | Instruments: options v2, margin tiers, crypto, futures, IPOs, squeezes | 5 h |
| M5 | Crises, flash crashes, world events, living market, eras, inflation | 5 h |
| M6 | Life rework: week budget, weekend screen, careers port, homes, spending | 4 h |
| M7 | People (partner support, parents, Sam, kids), dynasty, bankruptcy, legacy | 5 h |
| M8 | Empire: real estate + development, chains, companies, fund, office | 8 h |
| M9 | Pixel scenes: home + office + cat + moment banners | 6 h |
| M9b | UI redesign: screen frame, swipe pages, paged lists, pixel font + icons, all page layouts, no-scroll check | 7 h |
| M10 | Sound stings, tutorial, balance passes, phone test, release | 5 h |
| | **Total** | **~59 h** (many sessions) |
- Each milestone ends with tests passing and a local playtest. Nothing is pushed until the full release is approved.

---

## 19. Risks and open items

| # | Item | Default if you don't change it |
|---|---|---|
| 1 | Skill tree respec | Paid respec: 10% of net worth (min $1,000), once per game year |
| 2 | Play length | ~7.5 h per game year; age 70 ≈ 350 h (accepted) |
| 3 | Small-screen tree | One page per branch, 5×5 node grid |
| 4 | Fund naming | Text input, default "<Surname> Capital", filtered for length 3–24 |
| 5 | Sam's gender | Random at start; text uses their pronouns |
| 6 | Pets | Office cat only (§16.4); more pets later if wanted |
| 7 | Phone performance | ~30 tradables × 78 ticks/day, scenes at 4 fps; target 60 fps chart on iPhone 12+ |
| 8 | Save size | < 1.5 MB with caps (§18.1) |
| 9 | Real-world names | All companies, coins, crises and places are fictional |
| 10 | Starting money | Bank $800, broker $1,200 (v1), ×1 CPI |

---

## 20. Change log

| Date | Change | Why |
|---|---|---|
| 2026-12-13 | M1: flow M feeds D instead of adding to price | A level term can't make trends; a drift into D builds trends that then revert |
| 2026-12-13 | M1: news moves true value gradually (with the price) | An instant jump would let the Value tool see news before the chart |
| 2026-12-13 | M1: pennies perm 0.7 (was 1.0) | With 100% permanent moves the median penny lost ~98%/yr |
| 2026-12-13 | M1: coins also reverse-split under 25¢ | Coins have no growth and sank to 1¢ |
| 2026-12-13 | M1: regime drift averaged out of the true-value drift | Calm-market drift added ~+39%/yr |
| 2026-12-13 | M1 tuned: MKT_SIGMA 0.00394, GAP_MKT 0.0158, class noise per `tools/tune_vol.mjs` | Medians hit §3.3 targets exactly |
| 2026-12-13 | Open for M10: dip-buying without tools is very profitable (fade p90 $2.4M in 2 yrs, pennydip $163k median) | Balance after the tools exist |
| 2026-12-13 | M2: tool noise is a pure hash of (seed, ticker, game hour), AR φ 0.8 over hours — not an `rng.info` stream | Value line can be drawn for past candles; buying a tool never shifts any RNG |
| 2026-12-13 | M2: no Value tool = base n 12% | Cone and alerts need some estimate before True Value I |
| 2026-12-13 | M2: forecasts = exact backward walk of the linear model + a news-jump mixture | PIT deciles 9–12% for all classes at n 0 / 4% / 12% |
| 2026-12-13 | M2: alert target = class median day × 0.5 (1 day), × 0.8 (3 days), × 1 (week); shown at ≥ 55% | §4.5 left X open |
| 2026-12-13 | M2: earnings read combines every hourly reading since the surprise was set | One reading at a time made run-up alerts ~7 pts overconfident (they fire on the first lucky hour) |
| 2026-12-13 | M2: hype z uses the class median day as σ; squeezes and the dump after go into D (temporary) | Model σ was off; a squeeze is not news about value |
| 2026-12-13 | M2: options use the exact model variance | The M1 daily-vol formula overstated vol 15–45% (options were overpriced). Re-run balance in M10 |
| 2026-12-13 | M3: saves go to schema 11 (adds `prog`, `flags`, `moments`); a schema 10 dev save keeps its run but restarts XP | M2 saves have no progression data |
| 2026-12-13 | M3: stop orders open at level 0; the old "no slippage at skill 10" is gone | §5.1 lists stops at level 0; slippage perks belong to the tree |
| 2026-12-13 | M3: a prerequisite may sit in the same tier (HU13 → HU14) | §9.4 table has it that way |
| 2026-12-13 | M3: node effects wired now: NV1 3 4 5 6 7 9 10 13 19 20 22, HU1 2 3 4 5 6 10 15, CH1 2 4 5 6 7 12 15, plus the M2 Chart Sight tools. The rest arrive with their systems (M4–M8). HU8/CH8 discounts wait for the M6/M8 shops so the shown price matches the paid price | Each effect lives in the system it changes |
| 2026-12-13 | M3: Me tab is a 6th tab until M9b merges tabs to 5; it already uses the swipe-page frame (`ui/pager.js`) | Build the new UI once |
| 2026-12-13 | Open for M10: studying every free evening reaches ~level 20 in year 1 (target 10) | Bots study whenever they have energy; pace with the smart bot |
| 2026-12-13 | M4 prep: ticker definitions live in the save (`s.defs`, `s.ids`, schema 12); forecast caches keyed by definition, not id | Pennies and IPOs come and go during a run |
| 2026-12-13 | M4: crypto and futures take one off-hours step after each close (with the day's drift) and one per weekend day or holiday; forecasts count those steps | §5.5 says they trade around the clock; the cone must match |
| 2026-12-13 | M4: futures noise ×1.24 to hit 4.5%/day (`sF/sD .00445`) | Off-hours steps changed the measured day |
| 2026-12-13 | M4: closing a futures position is always allowed, even under the $25k entry floor | You must be able to get out |
| 2026-12-13 | M4: meme coins start at their `h0` hype after history is made | History cools hype to the class mean |
| 2026-12-13 | M4: Squeeze Shield queues a market buy that fills at the next tick | The squeeze start happens inside the price step |
| 2026-12-13 | M4: option strikes step 2.5% (index, blue) or 5% (others), snapped to clean steps ≥ 0.8× that | Clean round strikes |
| 2026-12-13 | M4: a spread trades as one package with one dealer edge on the net price | Two full edges per leg made a round trip cost ~43% |
| 2026-12-13 | M4: sold options hold signed qty and cost; cash-secured puts lock strike × 100 from cash, buying power and withdrawals; covered shares can't be sold | One position type for all option trades |
| 2026-12-13 | M4: IPOs list from `IPO_POOL` at the open; the pop goes into D so it fades back to true value | §5.7 |
| 2026-12-13 | Open for M9b: chart's last candle runs on to the after-hours price for crypto and futures (no separate night candle yet) | Keeps 1H/1D spacing as is |
| 2026-12-13 | M4: brackets (NV2) attach to market and limit entries (not stops or futures); legs are one-cancels-other and reduce-only, and a limit entry gets its legs when it fills | A stop leg must never open a new short after you close by hand |
| 2026-12-13 | M4: All In (NV21) needs margin on and free trading time; buys 10× equity of one stock or coin; margin calls are off until that close, then normal rules apply (an open All In is sold at 4:00). The UI offers the long side | §9.4 "no margin call until the next close" |
| 2026-12-13 | M4: Hedger (NV24) buys MKT puts one strike below the money, next Friday, contracts = beta-weighted holdings ÷ (MKT × 100), paid from cash | §9.4 |
| 2026-12-13 | M5: saves go to schema 13 (`world`, `deals`) | Crises, eras, inflation and takeovers live in the save |
| 2026-12-13 | M5: crisis and era effects are per-tick pushes (`worldPush`) into true value (build, crash, recovery, era tilt) or into D (peak); forecasts add the same pushes, assuming the current phase holds over the horizon | One code path for price and tools. Phases last ≥ 1 week, cones reach 1 week |
| 2026-12-13 | M5: crash drop is spread evenly over the drawn crash length; the Crash warning alert mixes each morning the crash could start (honest uniform phase-length odds) with the average crash fall | §4.5 crash warning, honest-odds rule |
| 2026-12-13 | M5: flash crash schedule is drawn in the morning but forecasts only see it from its first tick | §6.2 "no warning tool" |
| 2026-12-13 | M5: home prices drop 10–25% at every crisis crash; layoffs roll once per arc at the crash start | §6.1 life effects |
| 2026-12-13 | M5: themes add The Mall Crash (retail); crisis targets can be a sector or a class (coin, penny) | Every sector can bubble |
| 2026-12-13 | M5: the CPI index runs now and already scales XP, reputation, IPO and dream thresholds; prices and pay follow CPI in M6 with the life rework | One price path when the shops are rebuilt |
| 2026-12-13 | M5: when the IPO pool runs out, companies get generated names (`NAME_PARTS`) and tickers; same for pennies | §7.1 |
| 2026-12-13 | M5: delisted stocks settle their options at the delisting price | Options must not outlive the stock |
| 2026-12-13 | M5: big moments (crash, flash crash, era, level up, dream) show a full-screen card; `{type:'seen'}` clears it | §6.1 card; also shows M3 moments |
| 2026-12-13 | M6: saves go to schema 14 (new home tiers, `saved`, `lux`, `past`, `vacation`, `given`); old condo/townhouse/villa map to apartment/loft/penthouse | Life rework |
| 2026-12-13 | M6: every year-1 price (rent, food, bills, cars, courses, actions, gear, luxury, trips, hospital) and pay is × CPI through `cpx()`; homes follow the housing index instead | One price path (§11.6) |
| 2026-12-13 | M6: Sunday resolves inside Saturday's night: its bills and sleep run on their own, no second screen | §11.4 "Saturday and Sunday resolve together" |
| 2026-12-13 | M6: sleep raises energy toward its target (never lowers it); nightly calm 6 minus the home's stress per day | Keeps v1's stress balance with v2's home table |
| 2026-12-13 | M6: rehire only after quitting or a layoff (not after being fired), 80% odds at your old level within 365 days | §11.3 going back |
| 2026-12-13 | M6: health under 30 makes work days sick days automatically and cuts max energy by 20 | §11.1 |
| 2026-12-13 | M6: day pay stays yearly / 252 (trading days) | Never nerf jobs |
| 2026-12-13 | M7: saves go to schema 15 (`family`, `dynasty`, `queue`, `risk`). Family events never roll at random: monthly chains queue them, and a queued event always takes the evening before random ones | Chains must fire reliably |
| 2026-12-13 | M7: endless run. Endings are only insolvent, margin wipe, evicted (2 misses in 6 months while short) and retired; v1's 5-year end, debt bankruptcy and 3-burnouts end are gone (old saves keep their labels) | §13.2 |
| 2026-12-13 | M7: margin wipe auto-covers from bank and savings when they can; only an uncoverable hole starts the 1-week timer | "can't cover within 1 week" |
| 2026-12-13 | M7: estate tax shortfall after selling stocks becomes card debt (homes and businesses pass whole) | Keeps the heir's empire intact |
| 2026-12-13 | M7: skill traits (Math Whiz, Risk Taker, Hustler, Charmer) give +2 unspent points each (not branch-locked); the heir also keeps your unspent points | Simple, still rewards raising kids |
| 2026-12-13 | M7: Sam's investment follows your broker equity; it comes back after 2 years, or earlier if you can't cover a 30% loss | §12.3 investor |
| 2026-12-13 | M7: legacy perks bought on the Legacy page are spent on the next new game; the LP bank and Hall of Fame live in `ph.legacy.v1` | §13.3 |
| 2026-12-13 | M8: saves go to schema 16 (`empire`). v1 businesses migrate to one-location chains (food truck → café chain); the old `biz` command maps onto chains | One business system |
| 2026-12-13 | M8: homes (`fin.homes`) stay the live-in/rent-out homes; empire buildings are a separate rental portfolio. Rented homes count toward units owned | Keeps the M6 home ladder |
| 2026-12-13 | M8: your fund desk mirrors your own broker account's daily return (only once equity is over $1k); hired traders run the rest with style × skill × crisis phase | Same skill drives both |
| 2026-12-13 | M8: tender offers are fixed-price blocks and skip the big-buy price push; their premium nudges the price instead | 30%² push would be +450% |
| 2026-12-13 | M8: private companies pay 8% of value a year and grow ~5%/yr; merging needs control of both; a controlled company going bust costs reputation 15 | §14.4 |
| 2026-12-13 | M8: fund units are floats (shares of the fund), AUM and every payout stay int cents | Money is int cents |
| 2026-12-13 | M8: the big-trade push applies to regular company stocks only (not pennies, coins, index, futures), both ways (sells push down), and a big fill pays the average of the price before and after its own push | Stops self-pumping; keeps penny swings |
| 2026-12-13 | M9: saves go to schema 17 (`cat`, `dynasty.cats`, `rng.empire`). Empire, chains, fund and cat rolls use their own `empire` random stream so they never shift life events | Old seeds keep their stories |
| 2026-12-13 | M9: sprites use role letters (S skin, H hair, C shirt, P pants, B/X coat, E eyes) on top of the 32-color palette, so one person sprite serves everyone | Less sprite data |
| 2026-12-13 | M9: a cat on the keyboard slows time to 1× and shows a big "lift the cat" button (4 ticks ≈ 3 s); miss it and one share trades | §16.4 "3 s to tap" at any speed |
| 2026-12-13 | M9: scenes scale by whole numbers (2× on a 375 px phone, 3× from 384 px); the office scene shows on Empire → Office, the home scene on top of Life | M9b moves them into the new frame |
| 2026-12-13 | M9b: 5 tabs (Market, Money, Empire, Life, Me), each a row of swipe pages built by one shell (`ui/shell.js`); page lists live in `ui/pages/*.js`. City and Stocks are gone: jobs, school, people and the casino moved to Life; positions, orders and transfers to Money | One layout rule for every tab |
| 2026-12-13 | M9b: the Empire tab always shows (Office, Listings, Businesses), and later pages appear as you unlock them (Property, Development, Companies, Fund, Traders, Cat) | Office moves and the first business need a door from day one |
| 2026-12-13 | M9b: paged lists size themselves: the shell renders, then drops or adds rows until the page fits, with a ‹ n/m › footer | Works on any phone height without hand-tuned counts |
| 2026-12-13 | M9b: short phones (≤ 760 px tall) get a compact HUD and Trade page (no chip sparklines, one-line stock header, smaller buttons) | Buy and Sell stay on screen on an iPhone SE |
| 2026-12-13 | M9b: Me gains Records (Hall of Fame) and Settings (sound, new game); Legacy keeps the perks | Legacy page overflowed at 667 px |
| 2026-12-13 | M9b: no pixel font; the system font stays | No font file to ship and test; numbers stay crisp |
| 2026-12-13 | M10: stings and the cat's purr and meow are synthesized (`sting()` in `ui/sound.js`): moments (crash, level, dream, torch), the day summary (±20% day), the end of a run, a wedding or baby, and strong new setup alerts | §16.4, §17 |
| 2026-12-13 | M10: tutorial is three short cards (tabs and swiping, your day, staying alive) and can be replayed from Me → Settings | Fits a 667 px screen |
| 2026-12-13 | M10: a sick day at home heals 5 health. Health under 30 forced a sick day every day with no way back, so idle runs were fired and evicted 100% of the time | Breaks the death spiral |
| 2026-12-13 | M10: chain managers earn 35% of the base profit of the 3 locations they run (min $1k/mo × CPI) instead of a flat $5k. A $5k manager made any vending route or small chain lose money | Hiring never sinks a small business |
| 2026-12-13 | M10: market moves are 30% permanent (was 85%), so the index swings 2–3% a day but its long-run path is steady; the index fund's typical path grows at its g (no volatility drag); a crash's market drop is fully won back over the recovery | Index went −10% to −40% a year; buy-and-hold must be the steady road |
| 2026-12-13 | M10: options are priced around the model's expected move (the market maker reads dips too), with a 10% vol markup and up to 1.5× implied vol after a big day. Calls on the day's worst loser made a $5–10M median in 5 years | Options stay a wild, skilled lever, not a money printer |
| 2026-12-13 | Pixel scenes cut (owner): no home or office pictures. The cat stays: pet it with a button on Empire → Cat | Owner didn't like the pixel art |

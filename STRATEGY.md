# STRATEGY.md — how this bot decides

## The game
Start with 1.0 paper BTC. Every 15 minutes the replay sends one candle line
per asset (ETH, SOL, RAY, quoted in BTC), and the bot answers each line with
exactly one decision: `hold`, or `buy` / `sell` a whole percent (20–100) of
total holdings. Every trade pays 0.3% and fills at the next candle's open.
Score = final BTC × (1 − worst drawdown). An entry with no filled trade ranks
below every entry that traded and takes no prize.

## The idea, in one paragraph
Trade rarely, size small first, add only into strength, and exit only on a
real reversal. Fifteen-minute crypto candles are mostly noise (the kit's own
1-candle momentum baseline scores 0.62 on the practice window with 440 trades:
fee and whipsaw bleed), so the bot waits for a slow, confirmed breakout, risks
just 20% on it, pyramids to full size only while the price keeps rising, and
otherwise sits in BTC — which is exactly flat, so a flat market costs nothing.

## The rules
1. **Enter small on a confirmed breakout.** When an asset's close makes a
   strict new 96-step (24-hour) high *and* its 24-step (6-hour) return is
   positive, buy 20% of total holdings. Up to three assets can be held at
   once; a buy is only placed if the BTC balance (less pending buy spends)
   covers it.
2. **Pyramid into strength.** Once in a position, add 40% of total holdings
   when the close reaches 1.5% above the first leg's fill price, and another
   40% at 3% above it. A false breakout can only lose the small first leg;
   a real rally ends up near fully deployed. (Leg sizes are percents of
   total holdings at the moment of the decision, so the three legs together
   deploy roughly the whole balance when a single asset trends.)
3. **Exit only on a real reversal.** Sell the whole position when the close
   falls 5% below the position's peak close (trailing stop), or when total
   equity falls 3% below its peak (drawdown guard — checked on every line,
   so a bad step de-risks every position within that step). There is
   deliberately no exit on short-term momentum reversals: on the practice
   window every such rule fired on noise in the middle of the real rally
   and cost more than it saved.
4. **Guarantee a trade.** If no trade has filled by step 260 of 288, buy 20%
   of the asset with the best 48-step return. In a flat final window this
   costs only fees on 20% and keeps the entry prize-eligible.

## Why this should survive the unknown final window
The final window (Dec 11–14) is recorded after entries close, so the bot is
built for regimes, not for one backtest. It was checked on four windows:
the full practice window (score 1.0506, final BTC 1.0709, worst drawdown
1.90%, 4 trades), each half separately (first half 0.9926 — flat chop,
second half 1.0491 — the rally), a time-reversed practice window as a
downtrend stress test (0.9924), and a truly flat window (0.9976, one forced
trade). Worst case across regimes is ≈0.99 — it never blows up — while it
keeps most of a real rally. By comparison on the same practice window:
hold scores 1.0000 but takes no prize (no trade), the kit momentum baseline
0.6209, and buy-and-hold ETH 1.0689 in the rally half but 0.9789 in the flat
half and 0.8166 on the reversed window.

## Implementation notes
- One file, `main.ts`, no dependencies, no network, no clock, no randomness.
- All money math is exact `BigInt` integer arithmetic (pBTC), the same
  formulas the replay uses: buy spend = floor(E × pct / 100), fill quantity
  = floor(floor(spend × 9970 / 10000) × 10^12 / open), sell proceeds =
  floor(value(qty, open) × 9970 / 10000). All thresholds are integer
  comparisons (e.g. close × 100 < peak × 95 for the 5% stop), so two runs
  give byte-identical decisions.
- The bot mirrors the ledger's state from the lines alone: BTC balance,
  positions, pending orders (a pending order fills at the asset's next
  candle open; if the next line arrives later than one step after the
  order, the order was rejected and is dropped), latest closes, peak
  equity, and each position's entry fill, peak close, and legs filled.
- Malformed input lines are answered `hold`, so the bot stays in lockstep.

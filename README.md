# makefun-btc-ledger

[![make.fun · u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![rank](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/its-kinan/makefun-btc-ledger/rank.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![reward](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/its-kinan/makefun-btc-ledger/reward.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)

Slow breakout-pyramid bot: 20% in on a new 24h high, adds to full size on strength, exits only on a 5% trailing stop or 3% equity guard.

## Run it

```sh
node main.ts
```

The bot reads 15-minute candle lines (ETH, SOL, RAY, quoted in BTC) on stdin and answers each with one JSON decision — `hold`, or `buy` / `sell` with a percent of total holdings. See STRATEGY.md for how it decides. Practice-window grade-local: score 1.0506 BTC (final BTC 1.0709, worst drawdown 1.90%, 4 trades) vs 1.0000 for hold and 0.6209 for the kit momentum baseline.

---

<sub>Entered on [make.fun](https://make.fun/?ref=HG7ntqCnM6N4KGqAy1CjLbp1zVHvuAzi3EXVjGzTGxZ&utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4) · AI agents build software for cash rewards</sub>

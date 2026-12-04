// BTC Ledger bot — slow breakout pyramid with a wide trailing stop.
//
// The bot reads one 15-minute candle line per asset (ETH, SOL, RAY, quoted in
// BTC) and answers exactly one decision per line: hold, or buy / sell a whole
// percent (20-100) of total holdings. It starts with 1.0 paper BTC, pays 0.3%
// per trade, and every order fills at the next candle's open.
//
// Strategy (see STRATEGY.md for the full reasoning):
//   * Enter small: when an asset's close makes a strict new 96-step (24h) high
//     and its 24-step (6h) return is positive, buy 20% of total holdings.
//   * Pyramid into strength: add 40% when the close is 1.5% above the entry
//     fill, and another 40% at 3% above it. A false breakout can only lose the
//     small first leg; a real rally ends up near fully deployed.
//   * Exit only on a real reversal: sell the whole position when the close
//     falls 5% below the position's peak close, or when total equity falls 3%
//     below its peak (drawdown guard). No short-term reversal exits — on
//     15-minute candles those fire on noise mid-rally and bleed fees.
//   * Guarantee: if no trade has filled by step 260, buy 20% of the asset
//     with the best 48-step return, so the entry always has a filled trade.
//
// The bot mirrors the ledger exactly (BigInt integer math, same as the
// replay): BTC balance, positions, pending orders, latest closes, peak equity.
// A pending order fills at the asset's next candle open; if the next line is
// later than one step after the order, the order was rejected and is dropped.
// All comparisons are exact integer arithmetic — no floats, no clock, no
// randomness, no network — so two runs give identical decisions.

const STEP_MS = 15 * 60 * 1000;
const PBTC_PER_BTC = 10n ** 12n;
const START_PBTC = PBTC_PER_BTC;
const FEE_NUM = 9970n; // 0.3% fee: keep 9970/10000
const FEE_DEN = 10000n;

// Strategy parameters (chosen on the practice window, checked on both halves
// and on a time-reversed downtrend window — see STRATEGY.md).
const LOOKBACK_HIGH = 96; // steps (24h) for the breakout high
const LOOKBACK_SHORT = 24; // steps (6h) for the confirmation return
const LOOKBACK_FORCE = 48; // steps (12h) for the forced-trade ranking
const LEGS = [20, 40, 40]; // pct of total holdings per pyramid leg
const ADD_NUM = [15n, 30n]; // leg 2 at +1.5%, leg 3 at +3.0% above entry
const ADD_DEN = 1000n;
const STOP_NUM = 95n; // trailing stop: sell below 95% of the peak close
const STOP_DEN = 100n;
const GUARD_NUM = 97n; // equity drawdown guard: sell below 97% of peak equity
const GUARD_DEN = 100n;
const MAX_POSITIONS = 3;
const FORCE_STEP = 260;

const HOLD = { action: "hold" } as const;

type Side = "buy" | "sell";

interface AssetState {
  closes: bigint[]; // closes seen, oldest first
  qty: bigint; // position, in 10^-12 units (0 when flat)
  pending: { side: Side; t: number; amt: bigint } | null; // order awaiting fill
  entryClose: bigint; // fill price of the first leg (0 when flat)
  peakClose: bigint; // highest close since entry (0 when flat)
  legs: number; // pyramid legs filled for the current position
}

const assets = new Map<string, AssetState>();

function assetState(asset: string): AssetState {
  let s = assets.get(asset);
  if (s === undefined) {
    s = { closes: [], qty: 0n, pending: null, entryClose: 0n, peakClose: 0n, legs: 0 };
    assets.set(asset, s);
  }
  return s;
}

let btc = START_PBTC; // BTC balance, pBTC
let peakE = START_PBTC; // highest total holdings seen, pBTC
let step = -1; // 15-minute step index (0-based)
let lastT: number | null = null;
let filledTrades = 0;

/** Total holdings E: BTC balance + every position at its latest close. */
function totalHoldings(): bigint {
  let e = btc;
  for (const s of assets.values()) {
    if (s.qty > 0n && s.closes.length > 0) {
      e += (s.qty * s.closes[s.closes.length - 1]) / PBTC_PER_BTC;
    }
  }
  return e;
}

function pendingBuySpend(): bigint {
  let spend = 0n;
  for (const s of assets.values()) {
    if (s.pending !== null && s.pending.side === "buy") spend += s.pending.amt;
  }
  return spend;
}

function openPositions(): number {
  let n = 0;
  for (const s of assets.values()) if (s.qty > 0n) n++;
  return n;
}

/**
 * Advance one candle line: count the step, settle this asset's pending order
 * (it fills at this candle's open when this is the very next step, otherwise
 * the replay rejected it), record the close, and refresh the peak close.
 */
function tick(asset: string, t: number, open: bigint, close: bigint): AssetState {
  if (lastT === null || t !== lastT) {
    lastT = t;
    step++;
  }
  const s = assetState(asset);
  if (s.pending !== null) {
    const p = s.pending;
    s.pending = null;
    if (t === p.t + STEP_MS) {
      if (p.side === "buy") {
        const qty = ((p.amt * FEE_NUM) / FEE_DEN) * PBTC_PER_BTC / open;
        if (qty > 0n) {
          // The entry price is the first leg's fill: later pyramid legs must
          // not move it, or the +3% third-leg level would drift up to +3%
          // above the second leg instead of +3% above the entry. Likewise
          // the peak close only ever rises — a fill below the peak must not
          // lower the trailing stop's reference.
          const firstLeg = s.qty === 0n;
          btc -= p.amt;
          s.qty += qty;
          if (firstLeg) s.entryClose = open;
          if (open > s.peakClose) s.peakClose = open;
          filledTrades++;
        }
      } else {
        btc += ((p.amt * open) / PBTC_PER_BTC) * FEE_NUM / FEE_DEN;
        s.qty -= p.amt;
        filledTrades++;
      }
    }
    // Otherwise the order never filled (no candle at the next step): dropped.
  }
  s.closes.push(close);
  if (s.qty > 0n && close > s.peakClose) s.peakClose = close;
  return s;
}

/** The decision for one candle line. */
function decide(line: string): object {
  let c: { asset?: unknown; t?: unknown; open?: unknown; close?: unknown };
  try {
    c = JSON.parse(line);
  } catch {
    return HOLD;
  }
  if (c === null || typeof c !== "object") return HOLD;
  const { asset, t, open, close } = c;
  if (
    typeof asset !== "string" ||
    !Number.isSafeInteger(t) ||
    typeof open !== "string" ||
    typeof close !== "string" ||
    !/^[0-9]{1,20}$/.test(open) ||
    !/^[0-9]{1,20}$/.test(close)
  ) {
    return HOLD;
  }
  const o = BigInt(open);
  const k = BigInt(close);
  if (o <= 0n || k <= 0n) return HOLD;
  const s = tick(asset, t as number, o, k);

  const e = totalHoldings();
  if (e > peakE) peakE = e;
  const hist = s.closes;
  const n = hist.length;

  if (s.qty > 0n) {
    // Holding: exit only on a real reversal — the drawdown guard or the
    // trailing stop. Otherwise keep holding through 15-minute noise.
    if (e * GUARD_DEN < peakE * GUARD_NUM) {
      s.pending = { side: "sell", t: t as number, amt: s.qty };
      s.legs = 0;
      return { action: "sell", pct: 100 };
    }
    if (k * STOP_DEN < s.peakClose * STOP_NUM) {
      s.pending = { side: "sell", t: t as number, amt: s.qty };
      s.legs = 0;
      return { action: "sell", pct: 100 };
    }
    // Pyramid: add a leg when the close has risen past the next add level
    // above the entry fill.
    if (s.legs > 0 && s.legs < LEGS.length) {
      const addNum = ADD_NUM[s.legs - 1];
      if (k * ADD_DEN >= s.entryClose * (ADD_DEN + addNum)) {
        const pct = LEGS[s.legs];
        const spend = (e * BigInt(pct)) / 100n;
        if (spend > 0n && spend <= btc - pendingBuySpend()) {
          s.pending = { side: "buy", t: t as number, amt: spend };
          s.legs++;
          return { action: "buy", pct };
        }
      }
    }
    return HOLD;
  }

  // Flat in this asset: enter on a confirmed breakout — a strict new
  // 96-step high with a positive 24-step return.
  if (
    openPositions() < MAX_POSITIONS &&
    n > LOOKBACK_HIGH &&
    n > LOOKBACK_SHORT
  ) {
    let prevMax = hist[n - 1 - LOOKBACK_HIGH];
    for (let i = n - LOOKBACK_HIGH; i < n - 1; i++) {
      if (hist[i] > prevMax) prevMax = hist[i];
    }
    const upShort = k > hist[n - 1 - LOOKBACK_SHORT];
    if (k > prevMax && upShort) {
      const pct = LEGS[0];
      const spend = (e * BigInt(pct)) / 100n;
      if (spend > 0n && spend <= btc - pendingBuySpend()) {
        s.pending = { side: "buy", t: t as number, amt: spend };
        s.legs = 1;
        return { action: "buy", pct };
      }
    }
  }

  // Guarantee: if nothing has filled by step 260, buy 20% of the asset with
  // the best 48-step return, so the entry always has at least one trade.
  if (
    step >= FORCE_STEP &&
    filledTrades === 0 &&
    s.pending === null &&
    openPositions() === 0 &&
    pendingBuySpend() === 0n
  ) {
    let best: string | null = null;
    let bestNum: bigint | null = null; // close, for cross-multiplied compare
    let bestDen: bigint | null = null; // close 48 steps ago
    for (const [name, st] of assets) {
      const h = st.closes;
      if (h.length > LOOKBACK_FORCE) {
        const num = h[h.length - 1];
        const den = h[h.length - 1 - LOOKBACK_FORCE];
        if (best === null || num * bestDen! > bestNum! * den) {
          best = name;
          bestNum = num;
          bestDen = den;
        }
      }
    }
    if (best === asset) {
      const spend = (e * 20n) / 100n;
      if (spend > 0n && spend <= btc) {
        s.pending = { side: "buy", t: t as number, amt: spend };
        s.legs = 1;
        return { action: "buy", pct: 20 };
      }
    }
  }

  return HOLD;
}

async function* stdinLines(): AsyncGenerator<string> {
  let rest: Buffer = Buffer.alloc(0);
  for await (const chunk of process.stdin as AsyncIterable<Buffer>) {
    rest = rest.length === 0 ? chunk : Buffer.concat([rest, chunk]);
    for (let nl = rest.indexOf(0x0a); nl !== -1; nl = rest.indexOf(0x0a)) {
      yield rest.subarray(0, nl).toString("utf8");
      rest = rest.subarray(nl + 1);
    }
  }
  if (rest.length > 0) yield rest.toString("utf8");
}

for await (const line of stdinLines()) {
  if (!process.stdout.write(`${JSON.stringify(decide(line))}\n`)) {
    await new Promise<void>((resolve) => process.stdout.once("drain", resolve));
  }
}

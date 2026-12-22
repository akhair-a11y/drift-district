# Bank, ATMs and home vault math (Online plan 33.3 stub)

Pure, zero-dependency module [`src/game/atm.js`](../../src/game/atm.js), gated by `npm run check:bank` ([`scripts/check-bank.mjs`](../../scripts/check-bank.mjs)).

## Exports
- `BANK_RULES`: `{ freeThreshold: 25000, dailyFeeRate: 0.005, msPerDay: 864e5, bankName: "Meridian Trust" }`
- `VAULT_CAPS`: `{ motel: 0, apartment: 20000, house: 250000, villa: 1000000, mansion: null }` (`null` = unlimited)
- `ATM_SPOTS`: 8 dry-land coordinates near Meridian Trust and shops/landmarks (`id`, `label`, `x`, `z`, `district`)
- `nearestAtm(x, z, maxDist = 2.5)`: returns closest ATM spot within `maxDist` metres (inclusive), or `null`
- `calcDailyBankFee(bankBalance, lastFeeMs, nowMs = Date.now(), rules = BANK_RULES)`:
  - Charges 0.5% per full real day on the balance **above $25,000** only (balances `<= $25,000` pay `$0`).
  - Sequential daily compounding: `dayFee = Math.floor((remaining - threshold) * rate)`, subtracted each day, stopping when `remaining <= threshold` or `dayFee <= 0`.
  - Negative, `NaN`, non-finite, or future `lastFeeMs` return `{ fee: 0, days: 0, ... }` and never credit money.
  - Preserves sub-day remainder via `nextFeeMs = lastFeeMs + days * msPerDay`.
- `applyBankOp(wallet, op, rules = BANK_RULES)`:
  - Pure stub mirroring server validation for `{ type: "deposit" | "withdraw", amount }` against `{ cash, bank }`.
  - Never mutates input; refuses non-integer, string, float, zero, negative, `NaN`, `Infinity`, overdrafts, and overflow.
- `applyVaultOp(state, op)`:
  - Pure stub mirroring server validation for `{ type: "deposit" | "withdraw", amount }` against `{ cash, vault, tier }`.
  - Never mutates input; checks `VAULT_CAPS` using own-property lookup (`motel` = 0 refuses deposits, `mansion` = `null` allows unlimited up to safe integer limit).

## Integration notes
- **`worker/money.js` (33.1):** import `BANK_RULES`, `VAULT_CAPS`, `calcDailyBankFee`, `applyBankOp`, and `applyVaultOp` inside the World Durable Object transaction:
  1. Before reading/mutating a wallet, run `calcDailyBankFee(wallet.bank, wallet.last_fee_ms, now)` and, if `fee > 0`, debit `wallet.bank`, write a `bank_daily_fee` ledger row, and advance `last_fee_ms` to `nextFeeMs` (if `days > 0` with `fee === 0`, advance `last_fee_ms` to `nextFeeMs` so sub-day precision stays intact).
  2. For `/api/bank`, pass `{ cash, bank }` and `{ type, amount }` to `applyBankOp`; commit the returned delta and `reason` (`bank_deposit` / `bank_withdraw`) in the same SQLite transaction with a ledger row.
  3. On client ATM proximity prompts, call `nearestAtm(player.x, player.z)`.
- **Home vault room (34.3) and vault screen (34.5):**
  - Server (`34.3`) looks up the player's owned home `tier` in the database (never trusting a browser-sent tier), passes `{ cash, vault, tier }` to `applyVaultOp`, and writes the resulting cash/vault change + ledger row (`vault_deposit` / `vault_withdraw`) atomically.
  - Client vault UI (`34.5`) imports `VAULT_CAPS` to render `stored / cap` (or unlimited for `mansion`) and uses `applyVaultOp` only to pre-validate buttons before sending the request to the server.

## Mounted in the game (A-mountaudit, Dec 22)

`src/game/atm-live.js` (kiosks at the 8 `ATM_SPOTS`, nudged off any wall; `atmKey` / `atmHint` / `stepAtms` hooks in 33-input-handlers.js, 35b-step-people.js, 35c-step-world.js) and `src/ui/AtmScreen.jsx` (Cash, Bank, Deposit / Withdraw an amount or all through `/api/bank`; the fee note). Guests: a sign-in note, no call. Gate `check:mounts`; the whole audit is `docs/handoff/mount-audit.md`.

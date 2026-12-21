// Online plan 33.3: bank rules, ATM locations, vault caps and pure wallet/vault math (client stub).
// Pure module with no Three.js or DOM imports so both the browser and Node/Worker code share exact rules.
// On live accounts the server (worker/money.js, 33.1) is the single source of truth; these functions mirror
// server-side validation for client previews and shared math.

export const BANK_RULES = Object.freeze({
  freeThreshold: 25000,
  dailyFeeRate: 0.005,
  msPerDay: 864e5,
  bankName: "Meridian Trust",
});

// Home vault cash caps matching docs/online/PLAN.md ("Houses and properties").
// motel holds nothing (0); mansion has no cap (null).
export const VAULT_CAPS = Object.freeze({
  motel: 0,
  apartment: 20000,
  house: 250000,
  villa: 1000000,
  mansion: null,
});

// 8 well-distributed ATM spots on dry playable ground (inside LAND, outside LAKES/CHANNELS and off road
// carriageways) near Meridian Trust Bank and shops/landmarks in world-plan.js.
export const ATM_SPOTS = Object.freeze([
  Object.freeze({ id: "atm-bank", label: "Meridian Trust Forecourt", x: 72, z: -95, district: "downtown" }),
  Object.freeze({ id: "atm-midtown-gas", label: "Midtown Fuel Stop", x: 12, z: -190, district: "midtown" }),
  Object.freeze({ id: "atm-neon-mall", label: "Sundown Mall Plaza", x: 120, z: 72, district: "neon" }),
  Object.freeze({ id: "atm-marina-hotel", label: "Hotel Coraline Promenade", x: 230, z: 150, district: "marina" }),
  Object.freeze({ id: "atm-beach-pier", label: "Palmera Pier Entrance", x: 62, z: 293, district: "beach" }),
  Object.freeze({ id: "atm-park-gunshop", label: "Lakeshore Gear Shop", x: -149, z: -176, district: "park" }),
  Object.freeze({ id: "atm-sunset-donut", label: "Donut Plaza", x: -210, z: 156, district: "sunset" }),
  Object.freeze({ id: "atm-drycreek-diner", label: "Route 9 Diner", x: -300, z: -160, district: "drycreek" }),
]);

function isPositiveInt(v) {
  return typeof v === "number" && Number.isSafeInteger(v) && v > 0;
}

function isNonNegInt(v) {
  return typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
}

// Closest ATM within maxDist metres (inclusive), or null if none / invalid coordinates.
export function nearestAtm(x, z, maxDist = 2.5) {
  if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(maxDist) || maxDist < 0) return null;
  let best = null;
  let bestDist = maxDist;
  for (const spot of ATM_SPOTS) {
    const d = Math.hypot(spot.x - x, spot.z - z);
    if (d <= bestDist) {
      bestDist = d;
      best = spot;
    }
  }
  return best;
}

// Wall-clock daily bank storage fee: 0.5% per full real day on the balance strictly above $25,000.
// Sequential daily compounding: each full day charges floor((remaining - threshold) * rate) and
// subtracts it before the next day, stopping as soon as remaining <= threshold or the daily fee is 0.
// Negative, NaN, infinite or future timestamps safely yield a $0 fee and never credit money.
export function calcDailyBankFee(bankBalance, lastFeeMs, nowMs = Date.now(), rules = BANK_RULES) {
  const safeRules = rules && typeof rules === "object" ? rules : BANK_RULES;
  const threshold = Number.isFinite(safeRules.freeThreshold) && safeRules.freeThreshold >= 0
    ? Math.floor(safeRules.freeThreshold)
    : BANK_RULES.freeThreshold;
  const rate = Number.isFinite(safeRules.dailyFeeRate) && safeRules.dailyFeeRate > 0
    ? Math.min(1, safeRules.dailyFeeRate)
    : 0;
  const msPerDay = Number.isFinite(safeRules.msPerDay) && safeRules.msPerDay > 0
    ? safeRules.msPerDay
    : BANK_RULES.msPerDay;

  const safeBalance = Number.isFinite(bankBalance) && bankBalance > 0 ? Math.floor(bankBalance) : 0;

  if (!Number.isFinite(nowMs) || nowMs < 0) {
    return { fee: 0, days: 0, newBalance: safeBalance, nextFeeMs: Number.isFinite(lastFeeMs) && lastFeeMs >= 0 ? lastFeeMs : 0 };
  }
  if (!Number.isFinite(lastFeeMs) || lastFeeMs < 0) {
    return { fee: 0, days: 0, newBalance: safeBalance, nextFeeMs: nowMs };
  }
  if (lastFeeMs > nowMs) {
    return { fee: 0, days: 0, newBalance: safeBalance, nextFeeMs: lastFeeMs };
  }

  const days = Math.floor((nowMs - lastFeeMs) / msPerDay);
  if (days <= 0 || safeBalance <= threshold || rate <= 0) {
    return { fee: 0, days: Math.max(0, days), newBalance: safeBalance, nextFeeMs: lastFeeMs + Math.max(0, days) * msPerDay };
  }

  let remaining = safeBalance;
  for (let d = 0; d < days && remaining > threshold; d++) {
    const excess = remaining - threshold;
    const dayFee = Math.floor(excess * rate);
    if (dayFee <= 0) break;
    remaining -= dayFee;
  }

  return {
    fee: safeBalance - remaining,
    days,
    newBalance: remaining,
    nextFeeMs: lastFeeMs + days * msPerDay,
  };
}

// Pure mirror of server-side bank deposit/withdraw validation. Never mutates input.
// wallet: { cash, bank } (non-negative safe integers)
// op: { type: "deposit" | "withdraw", amount } (positive safe integer)
export function applyBankOp(wallet, op, rules = BANK_RULES) {
  if (!wallet || typeof wallet !== "object") return { ok: false, error: "Invalid wallet" };
  if (!op || typeof op !== "object") return { ok: false, error: "Invalid bank operation" };
  if (!isNonNegInt(wallet.cash) || !isNonNegInt(wallet.bank)) {
    return { ok: false, error: "Invalid wallet balances" };
  }
  if (op.type !== "deposit" && op.type !== "withdraw") {
    return { ok: false, error: "Unknown bank operation" };
  }
  if (!isPositiveInt(op.amount)) {
    return { ok: false, error: "Amount must be a positive whole dollar integer" };
  }

  const safeRules = rules && typeof rules === "object" ? rules : BANK_RULES;
  const bankName = typeof safeRules.bankName === "string" && safeRules.bankName ? safeRules.bankName : BANK_RULES.bankName;

  if (op.type === "deposit") {
    if (op.amount > wallet.cash) return { ok: false, error: "Not enough cash" };
    if (!Number.isSafeInteger(wallet.bank + op.amount)) return { ok: false, error: "Bank balance overflow" };
    return {
      ok: true,
      wallet: { ...wallet, cash: wallet.cash - op.amount, bank: wallet.bank + op.amount },
      delta: { cash: -op.amount, bank: op.amount },
      reason: "bank_deposit",
      bankName,
    };
  }

  if (op.amount > wallet.bank) return { ok: false, error: "Not enough money in bank" };
  if (!Number.isSafeInteger(wallet.cash + op.amount)) return { ok: false, error: "Cash balance overflow" };
  return {
    ok: true,
    wallet: { ...wallet, cash: wallet.cash + op.amount, bank: wallet.bank - op.amount },
    delta: { cash: op.amount, bank: -op.amount },
    reason: "bank_withdraw",
    bankName,
  };
}

// Pure mirror of server-side home vault deposit/withdraw validation. Never mutates input.
// state: { cash, vault, tier } where tier is a key of VAULT_CAPS
// op: { type: "deposit" | "withdraw", amount } (positive safe integer)
export function applyVaultOp(state, op) {
  if (!state || typeof state !== "object") return { ok: false, error: "Invalid vault state" };
  if (!op || typeof op !== "object") return { ok: false, error: "Invalid vault operation" };
  if (typeof state.tier !== "string" || !Object.prototype.hasOwnProperty.call(VAULT_CAPS, state.tier)) {
    return { ok: false, error: "Unknown home tier" };
  }
  if (!isNonNegInt(state.cash) || !isNonNegInt(state.vault)) {
    return { ok: false, error: "Invalid cash or vault balance" };
  }
  if (op.type !== "deposit" && op.type !== "withdraw") {
    return { ok: false, error: "Unknown vault operation" };
  }
  if (!isPositiveInt(op.amount)) {
    return { ok: false, error: "Amount must be a positive whole dollar integer" };
  }

  const cap = VAULT_CAPS[state.tier];
  if (op.type === "deposit") {
    if (cap === 0) return { ok: false, error: "This home has no vault" };
    if (op.amount > state.cash) return { ok: false, error: "Not enough cash" };
    const nextVault = state.vault + op.amount;
    if (!Number.isSafeInteger(nextVault)) return { ok: false, error: "Vault balance overflow" };
    if (cap !== null && nextVault > cap) return { ok: false, error: "Vault capacity exceeded" };
    return {
      ok: true,
      state: { ...state, cash: state.cash - op.amount, vault: nextVault },
      delta: { cash: -op.amount, vault: op.amount },
      cap,
      reason: "vault_deposit",
    };
  }

  if (op.amount > state.vault) return { ok: false, error: "Not enough cash in vault" };
  if (!Number.isSafeInteger(state.cash + op.amount)) return { ok: false, error: "Cash balance overflow" };
  return {
    ok: true,
    state: { ...state, cash: state.cash + op.amount, vault: state.vault - op.amount },
    delta: { cash: op.amount, vault: -op.amount },
    cap,
    reason: "vault_withdraw",
  };
}

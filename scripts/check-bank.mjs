// check:bank (online plan 33.3): headless checks for bank rules, ATM spots, fee math, and home vault caps.
//  - ATM_SPOTS: 8 unique spots with finite dry-land coordinates outside lakes and roads; nearestAtm matching.
//  - Bank ops: deposit/withdraw math, immutability, overdraft and bad-amount refusal (negative/zero/float/NaN/Infinity/string).
//  - Daily fee: <= $25,000 is free; $125,000 pays $500 after 1 day; multi-day sequential compounding stops at $25,000;
//    negative/NaN/future timestamps safely yield $0 and never credit money.
//  - Vault ops: exact caps for motel (0), apartment ($20k), house ($250k), villa ($1M), mansion (unlimited), plus bad input checks.
// Exit code 1 on any failure.   npm run check:bank
import {
  ATM_SPOTS,
  BANK_RULES,
  VAULT_CAPS,
  applyBankOp,
  applyVaultOp,
  calcDailyBankFee,
  nearestAtm,
} from "../src/game/atm.js";
import { CHANNELS, LAND, LAKES, NODES, ROADS, ROAD_CLASS, ROUNDABOUTS } from "../src/game/world-plan.js";

let fails = 0;
const fail = (m) => { fails++; console.log("FAIL " + m); };
const ok = (m) => console.log("ok   " + m);
const expect = (c, m, info = "") => (c ? ok(m) : fail(m + (info ? ": " + JSON.stringify(info) : "")));

function inPoly(x, z, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

function segDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const l2 = dx * dx + dz * dz;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2)) : 0;
  return Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
}

function onAnyRoad(x, z) {
  for (const r of ROADS) {
    const pts = r.pts.map((p) => (typeof p === "string" ? NODES[p] : p));
    const hw = ROAD_CLASS[r.cls].w / 2;
    for (let i = 0; i < pts.length - 1; i++) {
      if (segDist(x, z, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]) < hw) return r.name || r.cls;
    }
  }
  for (const rb of ROUNDABOUTS) {
    const c = NODES[rb.node];
    if (Math.abs(Math.hypot(x - c[0], z - c[1]) - rb.r) < 6) return "roundabout:" + rb.node;
  }
  return null;
}

function inChannel(x, z) {
  for (const ch of CHANNELS) {
    const hw = ch.w / 2;
    for (let i = 0; i < ch.pts.length - 1; i++) {
      if (segDist(x, z, ch.pts[i][0], ch.pts[i][1], ch.pts[i + 1][0], ch.pts[i + 1][1]) < hw) return ch.id;
    }
  }
  return null;
}

// ---- Rules & constants ----
expect(
  BANK_RULES.freeThreshold === 25000 &&
  BANK_RULES.dailyFeeRate === 0.005 &&
  BANK_RULES.msPerDay === 864e5 &&
  BANK_RULES.bankName === "Meridian Trust",
  "BANK_RULES match spec",
  BANK_RULES,
);
expect(
  VAULT_CAPS.motel === 0 &&
  VAULT_CAPS.apartment === 20000 &&
  VAULT_CAPS.house === 250000 &&
  VAULT_CAPS.villa === 1000000 &&
  VAULT_CAPS.mansion === null,
  "VAULT_CAPS match PLAN.md",
  VAULT_CAPS,
);

// ---- ATM spots & nearestAtm ----
expect(ATM_SPOTS.length === 8, "ATM_SPOTS has 8 locations", ATM_SPOTS.length);
const ids = new Set(ATM_SPOTS.map((a) => a.id));
expect(ids.size === ATM_SPOTS.length, "ATM spot IDs are unique");
const validCoords = ATM_SPOTS.every(
  (a) =>
    typeof a.id === "string" && a.id.length > 0 &&
    typeof a.label === "string" && a.label.length > 0 &&
    typeof a.district === "string" && a.district.length > 0 &&
    Number.isFinite(a.x) && Number.isFinite(a.z),
);
expect(validCoords, "ATM spots have finite coords and metadata");

const badSpot = ATM_SPOTS.find((a) => {
  const inLand = inPoly(a.x, a.z, LAND);
  const inLake = LAKES.some((L) => inPoly(a.x, a.z, L.poly) && !(L.island && inPoly(a.x, a.z, L.island)));
  const ch = inChannel(a.x, a.z);
  const road = onAnyRoad(a.x, a.z);
  return !inLand || inLake || ch || road;
});
expect(!badSpot, "all ATM spots sit on dry land outside lakes, channels, and roads", badSpot);

const districts = new Set(ATM_SPOTS.map((a) => a.district));
expect(districts.size >= 6, "ATM spots span multiple districts", [...districts]);

const first = ATM_SPOTS[0];
expect(nearestAtm(first.x, first.z)?.id === first.id, "nearestAtm matches exact ATM location");
expect(nearestAtm(first.x + 2.4, first.z)?.id === first.id, "nearestAtm matches inside default maxDist (2.5m)");
expect(nearestAtm(first.x + 2.51, first.z) === null, "nearestAtm returns null outside default maxDist");
expect(nearestAtm(first.x + 5, first.z, 6)?.id === first.id, "nearestAtm respects custom maxDist");
expect(nearestAtm(NaN, first.z) === null && nearestAtm(first.x, Infinity) === null, "nearestAtm rejects non-finite coords");
expect(nearestAtm(first.x, first.z, -1) === null, "nearestAtm rejects negative maxDist");

// ---- Bank deposit / withdraw math ----
const w0 = Object.freeze({ cash: 5000, bank: 10000, tag: "keep" });
const dep = applyBankOp(w0, { type: "deposit", amount: 1500 });
expect(dep.ok && dep.wallet.cash === 3500 && dep.wallet.bank === 11500 && dep.wallet.tag === "keep", "bank deposit moves cash to bank without mutation", dep);
const wd = applyBankOp(dep.wallet, { type: "withdraw", amount: 4000 });
expect(wd.ok && wd.wallet.cash === 7500 && wd.wallet.bank === 7500, "bank withdraw moves bank to cash", wd);
expect(w0.cash === 5000 && w0.bank === 10000, "input wallet was not mutated");

expect(!applyBankOp(w0, { type: "deposit", amount: 5001 }).ok, "deposit refuses cash overdraft");
expect(!applyBankOp(w0, { type: "withdraw", amount: 10001 }).ok, "withdraw refuses bank overdraft");
expect(!applyBankOp(w0, { type: "transfer", amount: 100 }).ok, "bank op refuses unknown type");
expect(!applyBankOp({ cash: -1, bank: 0 }, { type: "withdraw", amount: 1 }).ok, "bank op refuses negative starting wallet");

for (const badAmt of [0, -100, 12.5, NaN, Infinity, -Infinity, "500", null, undefined, Number.MAX_SAFE_INTEGER + 1]) {
  expect(!applyBankOp(w0, { type: "deposit", amount: badAmt }).ok, `bank deposit refuses bad amount ${String(badAmt)}`);
  expect(!applyBankOp(w0, { type: "withdraw", amount: badAmt }).ok, `bank withdraw refuses bad amount ${String(badAmt)}`);
}

// ---- Daily bank fee math ----
const DAY = BANK_RULES.msPerDay;
const t0 = 1_700_000_000_000;
const fFree0 = calcDailyBankFee(0, t0, t0 + 10 * DAY);
const fFreeEdge = calcDailyBankFee(25000, t0, t0 + 10 * DAY);
expect(fFree0.fee === 0 && fFree0.newBalance === 0, "$0 bank balance pays $0 fee", fFree0);
expect(fFreeEdge.fee === 0 && fFreeEdge.newBalance === 25000, "$25,000 bank balance pays $0 fee", fFreeEdge);

const fOneDay = calcDailyBankFee(125000, t0, t0 + DAY);
expect(fOneDay.fee === 500 && fOneDay.days === 1 && fOneDay.newBalance === 124500 && fOneDay.nextFeeMs === t0 + DAY, "$125,000 pays $500 after 1 day", fOneDay);

const fSubDay = calcDailyBankFee(125000, t0, t0 + DAY - 1);
expect(fSubDay.fee === 0 && fSubDay.days === 0 && fSubDay.nextFeeMs === t0, "less than 1 full day pays $0 and keeps lastFeeMs", fSubDay);

// 2 days sequential compounding: day1 floor(100000*0.005)=500 -> 124500; day2 floor(99500*0.005)=497 -> 124003
const fTwoDays = calcDailyBankFee(125000, t0, t0 + 2 * DAY + 3600e3);
expect(
  fTwoDays.fee === 997 && fTwoDays.days === 2 && fTwoDays.newBalance === 124003 && fTwoDays.nextFeeMs === t0 + 2 * DAY,
  "multi-day gap compounds sequentially and preserves sub-day remainder",
  fTwoDays,
);

// Very long gap stops cleanly at >= $25,000
const fLong = calcDailyBankFee(30000, t0, t0 + 5000 * DAY);
expect(fLong.newBalance >= 25000 && fLong.fee === 30000 - fLong.newBalance && fLong.fee > 0, "very long gap never drops balance below $25,000", fLong);

// Unsafe timestamps never charge or credit money
const fFuture = calcDailyBankFee(125000, t0 + DAY, t0);
expect(fFuture.fee === 0 && fFuture.newBalance === 125000 && fFuture.nextFeeMs === t0 + DAY, "future lastFeeMs pays $0 and never credits", fFuture);
const fNegTs = calcDailyBankFee(125000, -100, t0);
expect(fNegTs.fee === 0 && fNegTs.newBalance === 125000 && fNegTs.nextFeeMs === t0, "negative lastFeeMs pays $0", fNegTs);
const fNaNTs = calcDailyBankFee(125000, NaN, t0);
expect(fNaNTs.fee === 0 && fNaNTs.newBalance === 125000 && fNaNTs.nextFeeMs === t0, "NaN lastFeeMs pays $0", fNaNTs);
const fNegRate = calcDailyBankFee(125000, t0, t0 + DAY, { ...BANK_RULES, dailyFeeRate: -0.5 });
expect(fNegRate.fee === 0 && fNegRate.newBalance === 125000, "negative fee rate never credits money", fNegRate);

// ---- Home vault caps ----
expect(!applyVaultOp({ cash: 1000, vault: 0, tier: "motel" }, { type: "deposit", amount: 1 }).ok, "motel vault refuses deposits (cap 0)");
expect(applyVaultOp({ cash: 5000, vault: 0, tier: "apartment" }, { type: "deposit", amount: 20000 }).ok === false, "apartment refuses cash overdraft");
const aptFull = applyVaultOp({ cash: 25000, vault: 0, tier: "apartment" }, { type: "deposit", amount: 20000 });
expect(aptFull.ok && aptFull.state.vault === 20000 && aptFull.state.cash === 5000, "apartment accepts exact $20,000 cap", aptFull);
expect(!applyVaultOp(aptFull.state, { type: "deposit", amount: 1 }).ok, "apartment refuses $20,001");

const houseFull = applyVaultOp({ cash: 300000, vault: 240000, tier: "house" }, { type: "deposit", amount: 10000 });
expect(houseFull.ok && houseFull.state.vault === 250000, "house accepts exact $250,000 cap", houseFull);
expect(!applyVaultOp(houseFull.state, { type: "deposit", amount: 1 }).ok, "house refuses $250,001");

const villaFull = applyVaultOp({ cash: 1200000, vault: 990000, tier: "villa" }, { type: "deposit", amount: 10000 });
expect(villaFull.ok && villaFull.state.vault === 1000000, "villa accepts exact $1,000,000 cap", villaFull);
expect(!applyVaultOp(villaFull.state, { type: "deposit", amount: 1 }).ok, "villa refuses $1,000,001");

const mansionBig = applyVaultOp({ cash: 50000000, vault: 10000000, tier: "mansion" }, { type: "deposit", amount: 25000000 });
expect(mansionBig.ok && mansionBig.state.vault === 35000000 && mansionBig.cap === null, "mansion allows unlimited vault cash", mansionBig);

const vState = Object.freeze({ cash: 1000, vault: 15000, tier: "apartment" });
const vWd = applyVaultOp(vState, { type: "withdraw", amount: 5000 });
expect(vWd.ok && vWd.state.cash === 6000 && vWd.state.vault === 10000, "vault withdraw moves cash back to player without mutation", vWd);
expect(vState.cash === 1000 && vState.vault === 15000, "input vault state was not mutated");
expect(!applyVaultOp(vWd.state, { type: "withdraw", amount: 10001 }).ok, "vault withdraw refuses overdraft");
expect(!applyVaultOp({ cash: 500, vault: 0, tier: "toString" }, { type: "deposit", amount: 1 }).ok, "vault refuses prototype tier key");
for (const badAmt of [0, -50, 1.5, NaN, Infinity, "100"]) {
  expect(!applyVaultOp(vState, { type: "deposit", amount: badAmt }).ok, `vault deposit refuses bad amount ${String(badAmt)}`);
  expect(!applyVaultOp(vState, { type: "withdraw", amount: badAmt }).ok, `vault withdraw refuses bad amount ${String(badAmt)}`);
}

if (fails) {
  console.log(`\n${fails} failure(s)`);
  process.exit(1);
}
console.log("\ncheck:bank passed");

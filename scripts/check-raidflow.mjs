// Online plan 39.3 check: raid start, breach kit (2%), offline owner refusal,
// full-price bank+cash check, one-time Defend button, outside explosives 25%,
// outside guards rushing attackers, 2-minute empty reset, and real Property/Passive hooks.
import assert from "node:assert/strict";
import { makeWorld } from "./worker-harness.mjs";
import { createHouseGuardSystem } from "../src/game/house-guards.js";
import { PROPERTY } from "../src/game/property-data.js";
import {
  RAID_RULES,
  applyRaidDamage,
  breachKitCost,
  canStartRaid,
  computeBuyoutSplit,
  computeVaultSplit,
  createRaidFightState,
  planLockerTransfer,
  stepCaptureTerminal,
  stepRaidEmptyReset,
  useDefendButton,
} from "../src/game/raids.js";
import { RAIDS_SCHEMA, Raids } from "../worker/raids.js";
import { GUNS } from "../worker/prices.js";

// 1. Pure client/shared rules (outside rockets 25%, guards rush, one-time defend, 2-min reset)
const house = PROPERTY["house-orchard"]; // $150,000
assert.equal(breachKitCost(house), 3000);
assert.equal(RAID_RULES.emptyResetMs, 120000);
assert.equal(RAID_RULES.outsideExplosiveMult, 0.25);

assert.equal(
  canStartRaid({
    property: house,
    ownerId: 1,
    ownerOnline: false,
    raiderId: 2,
    raiderCash: 200000,
    raiderBank: 0,
    hasBreachKit: true,
  }).ok,
  false
);
assert.equal(
  canStartRaid({
    property: house,
    ownerId: 1,
    ownerOnline: true,
    raiderId: 2,
    raiderCash: 50000,
    raiderBank: 50000,
    hasBreachKit: true,
  }).ok,
  false
);
assert.equal(
  canStartRaid({
    property: house,
    ownerId: 1,
    ownerOnline: true,
    raiderId: 2,
    raiderCash: 100000,
    raiderBank: 50000,
    hasBreachKit: false,
  }).ok,
  false
);
assert.equal(
  canStartRaid({
    property: house,
    ownerId: 1,
    ownerOnline: true,
    raiderId: 2,
    raiderCash: 100000,
    raiderBank: 50000,
    hasBreachKit: true,
  }).ok,
  true
);

const t0 = 1_700_000_000_000;
const guardSys = createHouseGuardSystem({
  property: house,
  ownerId: 1,
  securityLevel: 2, // +4 outside patrol guards
  upkeepPaid: true,
  nowMs: t0,
  center: { x: 100, z: 100 },
  propertyRadius: 20,
});
let fight = createRaidFightState({
  raidId: "raid-1",
  propertyId: house.id,
  ownerId: 1,
  raiderId: 2,
  guardSystem: guardSys,
  nowMs: t0,
});
const outsideGuards = fight.guards.guards.filter((g) => g.role === "outside");
assert.equal(outsideGuards.length, 4);
assert.equal(outsideGuards.every((g) => g.rushing && g.alerted && g.targetId === 2), true);

// One-time Defend button: raider refused, owner works once then refused
assert.equal(useDefendButton(fight, 2).ok, false);
const d1 = useDefendButton(fight, 1);
assert.equal(d1.ok, true);
assert.equal(d1.state.defendUsed, true);
fight = d1.state;
assert.equal(useDefendButton(fight, 1).ok, false);

// Rocket fired from outside property line deals 25% damage (can't clear full-HP house easily)
const g0 = fight.guards.guards[0];
const outRocket = applyRaidDamage(fight, g0.id, 100, {
  explosive: true,
  attackerPos: { x: 200, z: 200 },
});
assert.equal(outRocket.fromOutside, true);
assert.equal(outRocket.applied, 25);
assert.equal(outRocket.killed, false);

// Rocket fired inside deals full damage
const inRocket = applyRaidDamage(outRocket.state, g0.id, 100, {
  explosive: true,
  attackerPos: { x: 102, z: 102 },
});
assert.equal(inRocket.fromOutside, false);
assert.equal(inRocket.applied, 100);
fight = inRocket.state;

// Everyone leaving for 2 minutes resets guards
const e1 = stepRaidEmptyReset(fight, { playersInside: 0, nowMs: t0 + 1000 });
assert.equal(e1.didReset, false);
const e2 = stepRaidEmptyReset(e1.state, { playersInside: 0, nowMs: t0 + 1000 + 119999 });
assert.equal(e2.didReset, false);
const e3 = stepRaidEmptyReset(e2.state, { playersInside: 0, nowMs: t0 + 1000 + 120000 });
assert.equal(e3.didReset, true);
assert.equal(e3.state.status, "reset");
assert.equal(e3.state.guards.guards[0].hp, g0.maxHp);

// 2. Server-authoritative Raids class on real World + Property + Wallet + Passive
const W = await makeWorld();
W.sql.exec(RAIDS_SCHEMA);
const online = new Set();
const raids = new Raids(W.sql, () => W.clock.t, {
  prop: W.world.prop,
  wallet: W.world.wallet,
  passive: W.world.passive,
  isOnline: (uid) => online.has(uid),
});
W.world.prop.raidLock = (id) => raids.isRaided(id);

const sign = async (n) => {
  const r = await W.call("/api/signup", { name: n, password: "long enough 1" });
  assert.equal(r.ok, true);
  return { ...r, id: W.sql.exec("SELECT id FROM users WHERE name = ?", n).toArray()[0].id };
};
const owner = await sign("RaidOwner");
const raider = await sign("RaidAttacker");
W.world.wallet.change(owner.id, 300000, "prize", "seed-owner");
assert.equal(W.world.prop.buy(owner.id, house.id).ok, true);
// 39.5: a fresh purchase gives the new owner 24 hours of protection (mounted in the World); let it run out first
W.clock.t += RAID_RULES.newOwnerShieldMs;

// Offline owner refuses both kit purchase and raid start
assert.equal(raids.buyBreachKit(raider.id, house.id).ok, false);
assert.equal(raids.startRaid(raider.id, house.id).ok, false);

// Owner comes online; raider without funds can't buy kit or start raid
online.add(owner.id);
online.add(raider.id);
assert.equal(raids.buyBreachKit(raider.id, house.id).ok, false);

// Fund raider with price + kit cost, turn owner passive ON to verify raid shuts passive off
W.world.wallet.change(raider.id, house.price + breachKitCost(house), "prize", "seed-raider");
assert.equal(W.world.passive.handle({ on: true }, { id: owner.id }).on, true);

// Raider buys breach kit (2% = $3,000) and starts raid
const kitRes = raids.buyBreachKit(raider.id, house.id);
assert.equal(kitRes.ok, true);
assert.equal(kitRes.cost, 3000);
assert.equal(raids.buyBreachKit(raider.id, house.id).ok, false); // no duplicate kit

// Can't start if cash + bank drops below list price (accounts for starter cash)
const balBefore = W.world.wallet.balance(raider.id);
const dropAmt = balBefore.cash + balBefore.bank - (house.price - 1);
assert.ok(dropAmt > 0);
W.world.wallet.change(raider.id, dropAmt, "fee", "under-price");
assert.equal(raids.startRaid(raider.id, house.id).ok, false);
W.world.wallet.change(raider.id, 1, "prize", "restore-price");

const startRes = raids.startRaid(raider.id, house.id);
assert.equal(startRes.ok, true);
assert.equal(startRes.raid.defendAvailable, true);
assert.equal(raids.isRaided(house.id), true);

// Owner's passive mode turned off immediately by raid hook
assert.equal(W.world.passive.isOn(owner.id), false);
assert.equal(W.world.passive.handle({ on: true }, { id: owner.id }).ok, false);

// Property sell & vault emptying blocked by raidLock while raid is active
assert.equal(W.world.prop.sell(owner.id, house.id).ok, false);
W.sql.exec(
  `INSERT INTO home_vaults (user_id, prop_id, cash, accrued, earned)
   VALUES (?, ?, 10000, ?, 10000)
   ON CONFLICT(user_id, prop_id) DO UPDATE SET cash = 10000, accrued = excluded.accrued`,
  owner.id,
  house.id,
  W.clock.t
);
assert.equal(
  W.world.prop.move(owner.id, house.id, { kind: "cash", dir: "out", amount: 100 }).ok,
  false
);

// Owner receives alert with one-time Defend button
const alerts = raids.alertsForOwner(owner.id);
assert.equal(alerts.length, 1);
assert.equal(alerts[0].defendAvailable, true);
assert.equal(raids.useDefend(raider.id, house.id).ok, false);
assert.equal(raids.useDefend(owner.id, house.id).ok, true);
assert.equal(raids.useDefend(owner.id, house.id).ok, false);

// Empty property for 2 minutes resets raid, releases raidLock, and sets 1h failed-raid lock (39.5)
assert.equal(raids.noteActivity(house.id, 0).didReset, false);
W.clock.t += 119999;
assert.equal(raids.noteActivity(house.id, 0).didReset, false);
W.clock.t += 1;
const resetRes = raids.noteActivity(house.id, 0);
assert.equal(resetRes.didReset, true);
assert.equal(raids.isRaided(house.id), false);
assert.equal(raids.buyBreachKit(raider.id, house.id).ok, false); // blocked during 1h lock
W.clock.t += RAID_RULES.failedRaidCooldownMs - 1;
assert.equal(raids.buyBreachKit(raider.id, house.id).ok, false);
W.clock.t += 1; // 1h expired: allowed again!

// 3. Stage 39.4 pure splits & 60s capture terminal checks
assert.deepEqual(computeBuyoutSplit(150000), { total: 150000, ownerBank: 120000, removed: 30000 });
assert.deepEqual(computeVaultSplit(50000), { total: 50000, raiderCut: 5000, ownerCash: 45000 });
assert.deepEqual(computeVaultSplit(105), { total: 105, raiderCut: 10, ownerCash: 95 });
const lPlan = planLockerTransfer(["pistol", "smg", "shotgun", "rifle", "sniper"], {
  motelSlots: 2,
  weaponPrice: (w) => GUNS[w] || 0,
  rng: () => 0.4,
});
assert.equal(lPlan.toRaider.length, 2);
assert.equal(lPlan.toMotel.length, 2);
assert.equal(lPlan.overflow.length, 1);
assert.equal(lPlan.overflowPayout, Math.floor((GUNS[lPlan.overflow[0].weapon] || 0) * 0.5));

const cap0 = createRaidFightState({
  raidId: "cap-test",
  propertyId: house.id,
  ownerId: owner.id,
  raiderId: raider.id,
  guardSystem: guardSys,
  nowMs: t0,
});
const c1 = stepCaptureTerminal(cap0, { raiderInRoom: true, defenderInRoom: false, dtMs: 30000 });
assert.equal(c1.captured, false);
assert.equal(c1.progressPct, 50);
// Defender in room contests and pauses capture
const cContested = stepCaptureTerminal(c1.state, { raiderInRoom: true, defenderInRoom: true, dtMs: 40000 });
assert.equal(cContested.contested, true);
assert.equal(cContested.captured, false);
assert.equal(cContested.state.captureMs, 30000);
// Raider leaves room — progress pauses
const cAway = stepCaptureTerminal(cContested.state, { raiderInRoom: false, defenderInRoom: false, dtMs: 20000 });
assert.equal(cAway.state.captureMs, 30000);
// Uncontested 30s finishes the 60s capture
const cDone = stepCaptureTerminal(cAway.state, { raiderInRoom: true, defenderInRoom: false, dtMs: 30000 });
assert.equal(cDone.captured, true);
assert.equal(cDone.progressPct, 100);

// 4. Full 39.4 takeover on real World DB (80/20 buyout, 10/90 vault, locker 2+motel+50%, garage->free impound)
W.clock.t += 10000;
W.sql.exec(
  `INSERT INTO home_vaults (user_id, prop_id, cash, accrued, earned)
   VALUES (?, ?, 50000, ?, 50000)
   ON CONFLICT(user_id, prop_id) DO UPDATE SET cash = 50000, accrued = excluded.accrued`,
  owner.id,
  house.id,
  W.clock.t
);
const seededGuns = ["pistol", "smg", "shotgun", "rifle", "sniper"];
seededGuns.forEach((w, idx) => {
  W.sql.exec(
    "INSERT INTO lockers (user_id, home, slot, weapon, ammo, at) VALUES (?, ?, ?, ?, 60, ?)",
    owner.id,
    house.id,
    idx,
    w,
    W.clock.t
  );
});
W.sql.exec(
  `INSERT INTO vehicles (owner, car_key, model, value, look, damage, plate, home, status, state, due, created)
   VALUES (?, 'ck-1', 'sedan', 20000, '{}', 0, 'OWN1', ?, 'registered', 'home', 500, ?),
          (?, 'ck-2', 'coupe', 35000, '{}', 0, 'OWN2', ?, 'registered', 'home', 500, ?)`,
  owner.id,
  house.id,
  W.clock.t,
  owner.id,
  house.id,
  W.clock.t
);

// Fund raider for 2% breach kit + full list price buyout, start raid
W.world.wallet.change(raider.id, breachKitCost(house), "prize", "kit-2");
assert.equal(raids.buyBreachKit(raider.id, house.id).ok, true);
assert.equal(raids.startRaid(raider.id, house.id).ok, true);

const ownerBalBefore = W.world.wallet.balance(owner.id);
const raiderBalBefore = W.world.wallet.balance(raider.id);

// Contested capture does not advance; uncontested 25s + 35s completes takeover
assert.equal(raids.recordCapture(house.id, { raiderInRoom: true, defenderInRoom: true, dtMs: 30000 }).contested, true);
assert.equal(raids.recordCapture(house.id, { raiderInRoom: true, defenderInRoom: false, dtMs: 25000 }).captured, false);
const took = raids.recordCapture(house.id, { raiderInRoom: true, defenderInRoom: false, dtMs: 35000, rng: () => 0.25 });
assert.equal(took.ok, true);
assert.equal(took.captured, true);
assert.equal(took.securityResetTo, 1);

// Deed transferred to raider; old owner can no longer sell
assert.equal(W.world.prop.ownerOf(house.id).user_id, raider.id);
assert.equal(W.world.prop.sell(owner.id, house.id).ok, false);
assert.equal(raids.isRaided(house.id), false);

// Exact 80/20 buyout & 10/90 vault checks
assert.deepEqual(took.buyout, { total: 150000, ownerBank: 120000, removed: 30000 });
assert.deepEqual(took.vault, { total: 50000, raiderCut: 5000, ownerCash: 45000 });

const ownerBalAfter = W.world.wallet.balance(owner.id);
const raiderBalAfter = W.world.wallet.balance(raider.id);
// Raider paid $150,000 list price and gained $5,000 cash vault cut -> net -145,000
assert.equal(
  raiderBalAfter.cash + raiderBalAfter.bank,
  raiderBalBefore.cash + raiderBalBefore.bank - 150000 + 5000
);
// Old owner got $120,000 in bank + 50% overflow gun sale in bank
assert.equal(ownerBalAfter.bank, ownerBalBefore.bank + 120000 + took.locker.overflowPayout);
assert.equal(ownerBalAfter.cash, ownerBalBefore.cash);

// Pending 90% vault cash ($45,000) paid once at next spawn
const claimed = raids.claimSpawnCash(owner.id);
assert.equal(claimed.claimed, 45000);
assert.equal(W.world.wallet.balance(owner.id).cash, ownerBalBefore.cash + 45000);
assert.equal(raids.claimSpawnCash(owner.id).claimed, 0);

// Locker: 2 to raider owned_weapons, 2 to owner motel locker, 1 sold at 50%, 0 left at house
assert.equal(took.locker.toRaider.length, 2);
assert.equal(took.locker.toMotel.length, 2);
assert.equal(took.locker.overflow.length, 1);
assert.equal(
  W.sql.exec("SELECT COUNT(*) AS n FROM lockers WHERE user_id = ? AND home = ?", owner.id, house.id).toArray()[0].n,
  0
);
assert.equal(
  W.sql.exec("SELECT COUNT(*) AS n FROM lockers WHERE user_id = ? AND home = 'motel'", owner.id).toArray()[0].n,
  2
);
assert.equal(
  W.sql.exec("SELECT COUNT(*) AS n FROM owned_weapons WHERE user_id = ? AND how = 'raid'", raider.id).toArray()[0].n,
  2
);

// Garage cars moved to impound free to collect (due = 0)
assert.equal(took.impoundedCars.length, 2);
const impounded = W.sql.exec("SELECT state, home, due FROM vehicles WHERE owner = ? ORDER BY id", owner.id).toArray();
assert.equal(impounded.length, 2);
assert.equal(impounded.every((c) => c.state === "impound" && c.home === "impound" && Number(c.due) === 0), true);

// Ledger audit rows exact
const ledgerReasons = W.sql
  .exec("SELECT user_id, reason, cash_delta, bank_delta, amount FROM ledger WHERE reason IN ('raid_buyout','raid_vault','raid_vault_owner','raid_locker_sale')")
  .toArray();
assert.ok(ledgerReasons.some((r) => r.user_id === owner.id && r.reason === "raid_buyout" && r.bank_delta === 120000 && r.cash_delta === 0));
assert.ok(ledgerReasons.some((r) => r.user_id === raider.id && r.reason === "raid_vault" && r.cash_delta === 5000 && r.bank_delta === 0));
assert.ok(ledgerReasons.some((r) => r.user_id === owner.id && r.reason === "raid_vault_owner" && r.cash_delta === 45000 && r.bank_delta === 0));
assert.ok(ledgerReasons.some((r) => r.user_id === owner.id && r.reason === "raid_locker_sale" && r.bank_delta === took.locker.overflowPayout && r.cash_delta === 0));

// 5. Stage 39.5 cooldowns & protections
// 5a. New owner (`raider`) has 24h protection after capture
assert.ok(took.newOwnerShieldUntil > W.clock.t);
assert.equal(raids.buyBreachKit(owner.id, house.id).ok, false);
W.clock.t += RAID_RULES.newOwnerShieldMs - 1;
assert.equal(raids.buyBreachKit(owner.id, house.id).ok, false);
W.clock.t += 1; // 24h expired!

// 5b. Raider killed on a house -> 1h lock for everyone, 2h ban for that killed raider on THAT house only
const third = await sign("RaidThird");
const otherHouse = PROPERTY["house-willow"];
online.add(third.id);
W.world.wallet.change(owner.id, 300000, "prize", "seed-owner-2");
W.world.wallet.change(third.id, 300000, "prize", "seed-third");
assert.equal(W.world.prop.buy(owner.id, otherHouse.id).ok, true);

assert.equal(raids.buyBreachKit(owner.id, house.id).ok, true);
assert.equal(raids.startRaid(owner.id, house.id).ok, true);
const failRes = raids.failRaid(house.id, { raiderKilled: true });
assert.equal(failRes.ok, true);
assert.equal(raids.isRaided(house.id), false);

// At t + 0: both killed raider (`owner`) and bystander (`third`) are blocked by 1h failed-raid lock
assert.equal(raids.buyBreachKit(owner.id, house.id).ok, false);
assert.equal(raids.buyBreachKit(third.id, house.id).ok, false);

// At t + 1h: bystander (`third`) CAN raid house again, killed raider (`owner`) STILL banned for 2nd hour!
W.clock.t += RAID_RULES.failedRaidCooldownMs;
assert.equal(raids.buyBreachKit(third.id, house.id).ok, true);
assert.equal(raids.buyBreachKit(owner.id, house.id).ok, false);

// At t + 2h - 1ms: still banned; at t + 2h: allowed again
W.clock.t += RAID_RULES.failedRaidCooldownMs - 1;
assert.equal(raids.buyBreachKit(owner.id, house.id).ok, false);
W.clock.t += 1;
assert.equal(raids.buyBreachKit(owner.id, house.id).ok, true);

// Killed-raider ban on `house` does NOT block raiding a different house (`otherHouse`) once its owner's 24 h
// purchase shield (39.5, set by the mounted World when `owner` bought it 2 h ago) runs out
assert.equal(raids.buyBreachKit(raider.id, otherHouse.id).ok, false);
W.clock.t += RAID_RULES.newOwnerShieldMs - 2 * RAID_RULES.failedRaidCooldownMs;
assert.equal(raids.buyBreachKit(raider.id, otherHouse.id).ok, true);

console.log(
  "check:raidflow passed (39.3 start/kit/defend/blast/reset + 39.4 60s capture, 80/20, 10/90, locker, garage + 39.5 2h/1h/24h/locks)"
);

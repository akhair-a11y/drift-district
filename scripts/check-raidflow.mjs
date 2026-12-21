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
  createRaidFightState,
  stepRaidEmptyReset,
  useDefendButton,
} from "../src/game/raids.js";
import { RAIDS_SCHEMA, Raids } from "../worker/raids.js";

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

// Property sell blocked by raidLock while raid is active
assert.equal(W.world.prop.sell(owner.id, house.id).ok, false);

// Owner receives alert with one-time Defend button
const alerts = raids.alertsForOwner(owner.id);
assert.equal(alerts.length, 1);
assert.equal(alerts[0].defendAvailable, true);
assert.equal(raids.useDefend(raider.id, house.id).ok, false);
assert.equal(raids.useDefend(owner.id, house.id).ok, true);
assert.equal(raids.useDefend(owner.id, house.id).ok, false);

// Empty property for 2 minutes resets raid and releases raidLock
assert.equal(raids.noteActivity(house.id, 0).didReset, false);
W.clock.t += 119999;
assert.equal(raids.noteActivity(house.id, 0).didReset, false);
W.clock.t += 1;
assert.equal(raids.noteActivity(house.id, 0).didReset, true);
assert.equal(raids.isRaided(house.id), false);
assert.equal(W.world.prop.sell(owner.id, house.id).ok, true);

console.log(
  "check:raidflow passed (offline refusal, full-price check, 2% kit, outside guards rush, 25% outside blast, one-time Defend, passive/raidLock hooks, 2-min reset)"
);

// Online plan 39.1 check: validates house guards, 5-second private property warning,
// owner/friend friendliness, call-for-help, security levels 1-3, upkeep switch-off,
// heavy gunner, armoured doors, and outside explosive reduction.
import assert from "node:assert/strict";
import {
  DAY_MS,
  HOUSE_GUARD_TUNING,
  SECURITY_LEVELS,
  STREET_GUNMAN_BASELINE,
  applyGuardDamage,
  buildGuardRoster,
  computeUpkeepDue,
  createHouseGuardSystem,
  effectiveSecurityLevel,
  houseGuardNpcKinds,
  isFriendly,
  resetHouseGuards,
  securityCosts,
  stepHouseGuards,
} from "../src/game/house-guards.js";
import { PROPERTY } from "../src/game/property-data.js";

// 1. Guard counts match property tiers (house 4, villa 6, mansion 8; motel/apt 0)
assert.equal(buildGuardRoster("motel", 3).total, 0);
assert.equal(buildGuardRoster("apt-ridge-1", 3).total, 0);
assert.equal(buildGuardRoster("house-orchard", 1).total, 4);
assert.equal(buildGuardRoster("villa-cedar", 1).total, 6);
assert.equal(buildGuardRoster("mansion-vista", 1).total, 8);

// Level 2 Patrol adds 4 outside guards; Level 3 Fortress adds heavy gunner, cameras, owner alarm, armoured doors
const houseL2 = buildGuardRoster("house-orchard", 2);
assert.equal(houseL2.inside.length, 4);
assert.equal(houseL2.outside.length, 4);
assert.equal(houseL2.total, 8);
assert.equal(houseL2.heavyGunner, null);
assert.equal(houseL2.cameras, false);
assert.equal(houseL2.armoredDoors, false);

const mansionL3 = buildGuardRoster("mansion-vista", 3);
assert.equal(mansionL3.inside.length, 8);
assert.equal(mansionL3.outside.length, 4);
assert.ok(mansionL3.heavyGunner);
assert.equal(mansionL3.total, 13);
assert.equal(mansionL3.cameras, true);
assert.equal(mansionL3.alarmToOwner, true);
assert.equal(mansionL3.armoredDoors, true);

// 2. Guard combat stats: armoured, accurate, 2x street gunman damage
assert.equal(HOUSE_GUARD_TUNING.baseDmg, STREET_GUNMAN_BASELINE.dmg * 2);
assert.ok(HOUSE_GUARD_TUNING.baseHp > STREET_GUNMAN_BASELINE.hp);
assert.ok(HOUSE_GUARD_TUNING.baseAcc > STREET_GUNMAN_BASELINE.acc);
assert.equal(HOUSE_GUARD_TUNING.warningMs, 5000);
const npcKinds = houseGuardNpcKinds();
assert.equal(npcKinds.house_guard.dmg, 18);
assert.equal(npcKinds.house_guard.armor, true);
assert.ok(npcKinds.house_heavy.hp > npcKinds.house_guard.hp);

// 3. Install & daily upkeep costs (exact percentages of list price)
const house = PROPERTY["house-orchard"]; // $150,000
assert.equal(securityCosts("motel", 2).ok, false);
assert.deepEqual(
  { install: securityCosts(house, 2).installCost, upkeep: securityCosts(house, 2).dailyUpkeep },
  { install: 15000, upkeep: 375 }
);
assert.deepEqual(
  { install: securityCosts(house, 3).installCost, upkeep: securityCosts(house, 3).dailyUpkeep },
  { install: 22500, upkeep: 750 }
);
assert.equal(SECURITY_LEVELS[2].dailyUpkeepPct, 0.0025);
assert.equal(SECURITY_LEVELS[3].dailyUpkeepPct, 0.005);

// 4. Unpaid upkeep switches paid levels off
const t0 = 1_700_000_000_000;
assert.equal(effectiveSecurityLevel({ purchasedLevel: 3, upkeepPaid: true, paidUntilMs: t0 + DAY_MS, nowMs: t0 }), 3);
assert.equal(effectiveSecurityLevel({ purchasedLevel: 3, upkeepPaid: false, nowMs: t0 }), 1);
assert.equal(effectiveSecurityLevel({ purchasedLevel: 3, upkeepPaid: true, paidUntilMs: t0 - 1, nowMs: t0 }), 1);
assert.equal(effectiveSecurityLevel({ purchasedLevel: 3, upkeepPaid: false, fallbackLevel: 2, nowMs: t0 }), 2);

const paidUpkeep = computeUpkeepDue({
  propertyPrice: house.price,
  purchasedLevel: 3,
  lastPaidMs: t0,
  nowMs: t0 + 2 * DAY_MS,
  balance: 2000,
});
assert.equal(paidUpkeep.due, 1500);
assert.equal(paidUpkeep.switchedOff, false);
assert.equal(paidUpkeep.activeLevel, 3);

const unpaidUpkeep = computeUpkeepDue({
  propertyPrice: house.price,
  purchasedLevel: 3,
  lastPaidMs: t0,
  nowMs: t0 + 2 * DAY_MS,
  balance: 100,
});
assert.equal(unpaidUpkeep.due, 1500);
assert.equal(unpaidUpkeep.switchedOff, true);
assert.equal(unpaidUpkeep.activeLevel, 1);

// 5. Owner and allowed friends are ignored; stranger gets 5s warning then full guard alert + Level 3 alarm
assert.throws(() => createHouseGuardSystem({ property: "motel", ownerId: "u1" }));

let sys = createHouseGuardSystem({
  property: "house-orchard",
  ownerId: "owner-1",
  allowedIds: ["friend-1"],
  securityLevel: 3,
  upkeepPaid: true,
  nowMs: t0,
  center: { x: 100, z: 200 },
  propertyRadius: 20,
});
assert.equal(isFriendly(sys, "owner-1"), true);
assert.equal(isFriendly(sys, "friend-1"), true);
assert.equal(isFriendly(sys, "stranger-1"), false);

// Owner & friend linger 10s inside — zero warnings, zero alarms
const friendlyRun = stepHouseGuards(
  sys,
  [
    { id: "owner-1", x: 102, z: 202 },
    { id: "friend-1", x: 98, z: 198 },
  ],
  { dtMs: 10000 }
);
assert.equal(friendlyRun.events.length, 0);
assert.equal(friendlyRun.system.alarmActive, false);
assert.equal(friendlyRun.system.guards.some((g) => g.alerted), false);
sys = friendlyRun.system;

// Stranger enters for 2s — camera spots + warning active, NOT engaged yet
const warn1 = stepHouseGuards(sys, [{ id: "stranger-1", x: 105, z: 200 }], { dtMs: 2000 });
assert.ok(warn1.events.some((e) => e.type === "camera_spot"));
const warnEvt = warn1.events.find((e) => e.type === "warning");
assert.ok(warnEvt && warnEvt.remainingMs === 3000);
assert.equal(warn1.system.guards.some((g) => g.alerted), false);

// Stranger leaves before 5s — warning timer clears cleanly
const left = stepHouseGuards(warn1.system, [{ id: "stranger-1", x: 200, z: 200 }], { dtMs: 1000 });
assert.equal(left.system.trespassers["stranger-1"], undefined);

// Stranger enters and stays full 5s — guards engage, call nearby guards, Level 3 owner alarm fires
const enter = stepHouseGuards(left.system, [{ id: "stranger-1", x: 104, z: 200 }], { dtMs: 4999 });
assert.equal(enter.events.some((e) => e.type === "engage"), false);
const engage = stepHouseGuards(enter.system, [{ id: "stranger-1", x: 104, z: 200 }], { dtMs: 1 });
assert.ok(engage.events.some((e) => e.type === "engage" && e.reason === "warning_expired"));
assert.ok(engage.events.some((e) => e.type === "call_help"));
assert.ok(engage.events.some((e) => e.type === "owner_alarm" && e.ownerId === "owner-1"));
assert.equal(engage.system.alarmActive, true);
assert.ok(engage.system.guards.filter((g) => g.alerted).length >= 2);

// 6. Outside explosive deals 25% damage; invalid damage ignored; reset restores everything
const g0 = engage.system.guards[0];
const outBlast = applyGuardDamage(engage.system, g0.id, 100, { explosive: true, fromOutside: true });
assert.equal(outBlast.applied, 25);
assert.equal(outBlast.system.guards[0].hp, g0.hp - 25);

const badDmg = applyGuardDamage(outBlast.system, g0.id, -50);
assert.equal(badDmg.applied, 0);

const reset = resetHouseGuards(outBlast.system);
assert.equal(reset.alarmActive, false);
assert.equal(Object.keys(reset.trespassers).length, 0);
assert.equal(reset.guards[0].hp, g0.maxHp);
assert.equal(reset.guards.some((g) => g.alerted), false);

// 7. Unpaid level 3 switches off automatically on system creation
const lapsed = createHouseGuardSystem({
  property: "house-orchard",
  ownerId: "owner-1",
  securityLevel: 3,
  upkeepPaid: false,
  nowMs: t0,
});
assert.equal(lapsed.activeLevel, 1);
assert.equal(lapsed.upkeepSwitchedOff, true);
assert.equal(lapsed.guards.length, 4);
assert.equal(lapsed.cameras, false);
assert.equal(lapsed.armoredDoors, false);

console.log(
  "check:houseguards passed (tiers 4/6/8, 2x dmg, 5s warning, owner/friend ignore, call_help, L2/L3 upkeep switch-off, outside blast 25%)"
);

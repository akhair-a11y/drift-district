// Stage 41.8 check: validates Gull Rock Cache and Deep Ledger sea heist definitions
// directly against live 41.2 (gull-rock/wreck), 41.6 (isle-guards), 41.7 (sea-chain/two-person),
// 37.8 (crew-rules), and 37.2 (contacts).
// Stages 41.9-41.11 currently keep isolated checks (check:anchorage, check:offshore, check:kingfisherjob)
// and may fold into this gate under 41.12.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  SEA_HEISTS_1,
  SEA_HEIST_DEFAULTS,
  seaHeistById,
  toSeaChainConfig,
  validateSeaHeistDef,
} from "../src/game/missions/data/sea-1.js";
import { contactById } from "../src/game/missions/contacts.js";
import {
  SCOUT_BONUS_RATE,
  SEA_APPROACHES,
  SEA_COOLDOWN_MS,
  SEA_ESCAPES,
  choosePlan,
  completePrep,
  computeFinalPayout,
  createSeaHeistChain,
  recordCooldowns,
  tagIntel,
} from "../src/game/missions/sea-chain.js";
import {
  SOLO_FALLBACK_SPEED_MULT,
  createTwoPersonAction,
  supportRoleFor,
  triggerHalf,
} from "../src/game/missions/two-person.js";
import {
  CREW_MISSION_RULES,
  computePayoutSplit,
  scaleForCrew,
  validateMissionStart,
} from "../src/game/missions/crew-rules.js";
import {
  createIsleGuardSystem,
  incapacitateRadioDesk,
  reportSuspicious,
  stepDetection,
  tickAlarm,
} from "../src/game/isles/isle-guards.js";
import { GULL_ROCK_SPEC } from "../src/game/isles/gull-rock.js";
import { WRECK_SPEC } from "../src/game/isles/wreck.js";

const TWO_HOURS_MS = 2 * 60 * 60 * 1000;
const ISLAND_SPECS = {
  "gull-rock": GULL_ROCK_SPEC,
  wreck: WRECK_SPEC,
};

// 0. Defaults stay locked to live 41.7 / 37.8 modules
assert.equal(SEA_HEIST_DEFAULTS.cooldownMs, SEA_COOLDOWN_MS);
assert.equal(SEA_HEIST_DEFAULTS.cooldownMs, TWO_HOURS_MS);
assert.equal(SEA_HEIST_DEFAULTS.scoutBonusPct, SCOUT_BONUS_RATE);
assert.equal(SEA_HEIST_DEFAULTS.minSplitPct, CREW_MISSION_RULES.minSharePct);
assert.equal(SEA_HEIST_DEFAULTS.extraPlayerBonusPct, CREW_MISSION_RULES.extraPlayerPayoutBonus);
assert.equal(SEA_HEIST_DEFAULTS.soloFallbackSpeedMult, SOLO_FALLBACK_SPEED_MULT);
assert.equal(SEA_HEIST_DEFAULTS.maxPlayers, CREW_MISSION_RULES.maxCrewSize);

// 1. Both required batch-1 heists exist with exact ids and payout ranges
assert.equal(SEA_HEISTS_1.length, 2, "SEA_HEISTS_1 must export exactly 2 heists");
const gull = seaHeistById("gull-rock-cache");
const ledger = seaHeistById("deep-ledger");
assert.ok(gull, "gull-rock-cache definition missing");
assert.ok(ledger, "deep-ledger definition missing");
assert.equal(seaHeistById("no-such-heist"), null);

assert.equal(gull.name, "Gull Rock Cache");
assert.deepEqual(gull.payoutRange, [20000, 35000]);
assert.equal(gull.island, "gull-rock");
assert.equal(gull.twoPersonAction.kind, "drive_shoot");
assert.deepEqual(gull.twoPersonAction.roles, ["swimmer", "boat_overwatch"]);

assert.equal(ledger.name, "Deep Ledger");
assert.deepEqual(ledger.payoutRange, [30000, 50000]);
assert.equal(ledger.island, "wreck");
assert.equal(ledger.twoPersonAction.kind, "hack_defend");
assert.deepEqual(ledger.twoPersonAction.roles, ["diver", "tender"]);

// 2. Full schema + live cross-module checks for both batch-1 heists
for (const heist of SEA_HEISTS_1) {
  const res = validateSeaHeistDef(heist);
  assert.equal(res.ok, true, `${heist.id} failed validation: ${res.errors.join("; ")}`);

  // Live contact from contacts.js (37.2)
  const contact = contactById(heist.contact);
  assert.ok(contact, `${heist.id} contact "${heist.contact}" not found in contacts.js`);

  // Exact match with live 41.7 approach & escape enums
  const approaches = heist.approaches.map((a) => a.id);
  for (const req of SEA_APPROACHES) {
    assert.ok(approaches.includes(req), `${heist.id} missing approach ${req}`);
  }
  const escapes = heist.escapes.map((e) => e.id);
  for (const req of SEA_ESCAPES) {
    assert.ok(escapes.includes(req), `${heist.id} missing escape ${req}`);
  }

  // Roles: 2 primary + support coverage for 3-4 players
  const primary = heist.roles.filter((r) => r.slot === "primary");
  const support = heist.roles.filter((r) => r.slot === "support");
  assert.equal(primary.length, 2, `${heist.id} should have 2 primary roles`);
  assert.ok(support.length >= 2, `${heist.id} should have support roles for 3-4 players`);
  assert.equal(new Set(heist.roles.map((r) => r.id)).size, heist.roles.length);
  assert.equal(new Set(heist.roles.map((r) => r.label.toLowerCase())).size, heist.roles.length);
  for (const r of heist.roles) {
    assert.ok(Array.isArray(r.duties) && r.duties.length >= 2, `${heist.id}:${r.id} needs duties`);
  }
  assert.equal(supportRoleFor(2), "lookout");
  assert.equal(supportRoleFor(3), "heavy_support");

  // Extra loot pool sum matches maxExtraLootValue exactly (matches sea-chain.js rollExtraLoot)
  const poolMax = heist.extraLootPool.reduce((sum, item) => sum + item.value * item.maxCount, 0);
  assert.equal(
    poolMax,
    heist.maxExtraLootValue,
    `${heist.id} extraLootPool max (${poolMax}) must match maxExtraLootValue (${heist.maxExtraLootValue})`
  );

  // Live world anchor IDs against 41.2 specs (gull-rock.js / wreck.js)
  const spec = ISLAND_SPECS[heist.worldAnchors?.specId];
  assert.ok(spec, `${heist.id} missing live island spec "${heist.worldAnchors?.specId}"`);
  assert.equal(heist.worldAnchors.specId, heist.island);
  for (const pt of heist.worldAnchors.points) {
    assert.ok(spec.points[pt], `${heist.id} unknown point "${pt}" in ${spec.id}`);
  }
  const specLootIds = new Set((spec.crateSpots || spec.lootSpots).map((s) => s.id));
  for (const spotId of heist.worldAnchors.lootSpots) {
    assert.ok(specLootIds.has(spotId), `${heist.id} unknown lootSpot "${spotId}" in ${spec.id}`);
  }
  if (heist.worldAnchors.guardSpawns) {
    const specGuardIds = new Set(spec.guardSpawns.map((g) => g.id));
    for (const gid of heist.worldAnchors.guardSpawns) {
      assert.ok(specGuardIds.has(gid), `${heist.id} unknown guardSpawn "${gid}" in ${spec.id}`);
    }
  }
  if (heist.worldAnchors.diverSpawns) {
    const specDiverIds = new Set(spec.diverSpawns.map((d) => d.id));
    for (const did of heist.worldAnchors.diverSpawns) {
      assert.ok(specDiverIds.has(did), `${heist.id} unknown diverSpawn "${did}" in ${spec.id}`);
    }
  }
  const specBoatIds = new Set(spec.boatSpawns.map((b) => b.id));
  for (const bid of heist.worldAnchors.boatSpawns) {
    assert.ok(specBoatIds.has(bid), `${heist.id} unknown boatSpawn "${bid}" in ${spec.id}`);
  }

  // Crew start rules via live 37.8 crew-rules.js
  assert.equal(validateMissionStart({ crewIds: ["p1"], crewOnly: heist.crewOnly, isHeist: true }).ok, false);
  assert.equal(validateMissionStart({ crewIds: ["p1", "p2"], crewOnly: heist.crewOnly, isHeist: true }).ok, true);
  assert.equal(
    validateMissionStart({ crewIds: ["p1", "p2", "p3", "p4"], crewOnly: heist.crewOnly, isHeist: true }).ok,
    true
  );
  assert.equal(
    validateMissionStart({ crewIds: ["p1", "p2", "p3", "p4", "p5"], crewOnly: heist.crewOnly, isHeist: true }).ok,
    false
  );

  // Full live 41.7 sea-chain flow: low roll (unscouted) and high roll (scouted + max extra)
  const startNow = 1_700_000_000_000;
  const runChain = (rngVal, extraLoot, scouted, approach, escape) => {
    const cfg = toSeaChainConfig(heist, {
      token: `stub-${heist.id}-${rngVal}`,
      crewIds: ["p1", "p2"],
      now: startNow,
      rng: () => rngVal,
    });
    const created = createSeaHeistChain(cfg);
    assert.equal(created.ok, true, `${heist.id} chain create failed: ${created.error}`);
    let chain = created.chain;

    // Cannot start finale before required preps complete
    assert.equal(choosePlan(chain, { approach, escape }).ok, false);

    if (scouted) {
      const intel = tagIntel(chain, heist.scoutTargets[0].id);
      assert.equal(intel.ok, true);
      chain = intel.chain;
    }

    for (const p of heist.preps.filter((item) => item.required)) {
      const done = completePrep(chain, p.id);
      assert.equal(done.ok, true);
      chain = done.chain;
    }
    assert.equal(chain.finaleUnlocked, true);

    const planned = choosePlan(chain, { approach, escape });
    assert.equal(planned.ok, true);
    chain = planned.chain;

    // Server clamps over-max or negative loot
    const clampedHigh = computeFinalPayout(chain, { extraLootValue: 999999 });
    assert.equal(clampedHigh.extraLoot, heist.maxExtraLootValue);
    assert.equal(clampedHigh.lootClamped, true);

    const pay = computeFinalPayout(chain, { extraLootValue: extraLoot });
    assert.equal(pay.ok, true);
    assert.ok(
      pay.total >= heist.payoutRange[0] && pay.total <= heist.payoutRange[1],
      `${heist.id} chain payout ${pay.total} outside [${heist.payoutRange[0]}, ${heist.payoutRange[1]}]`
    );

    // 37.8 crew split checks (even 50/50, min-allowed 85/15, refused 90/10)
    const even = computePayoutSplit(pay.total, ["p1", "p2"]);
    assert.equal(even.ok, true);
    assert.equal(even.shares.p1 + even.shares.p2, pay.total);

    const custom = computePayoutSplit(pay.total, ["p1", "p2"], { p1: 85, p2: 15 });
    assert.equal(custom.ok, true);
    assert.equal(custom.shares.p1 + custom.shares.p2, pay.total);

    const bad = computePayoutSplit(pay.total, ["p1", "p2"], { p1: 90, p2: 10 });
    assert.equal(bad.ok, false);

    // 37.8 crew scaling sanity check
    const scaled4 = scaleForCrew(pay.total, heist.guards.baseCount, 4);
    assert.ok(scaled4.payout > pay.total);
    assert.ok(scaled4.enemies > heist.guards.baseCount);

    // Cooldown enforced by live sea-chain.js
    const cooldowns = recordCooldowns(chain, startNow);
    assert.equal(cooldowns.p1, startNow + TWO_HOURS_MS);
    assert.equal(cooldowns.p2, startNow + TWO_HOURS_MS);
    const blocked = createSeaHeistChain(
      toSeaChainConfig(heist, {
        token: "stub-cooldown",
        crewIds: ["p1", "p2"],
        cooldowns,
        now: startNow + TWO_HOURS_MS - 1,
      })
    );
    assert.equal(blocked.ok, false, `${heist.id} must block replay before 2h cooldown expires`);
    const reopened = createSeaHeistChain(
      toSeaChainConfig(heist, {
        token: "stub-reopen",
        crewIds: ["p1", "p2"],
        cooldowns,
        now: startNow + TWO_HOURS_MS,
      })
    );
    assert.equal(reopened.ok, true, `${heist.id} must allow replay at 2h cooldown`);

    return pay;
  };

  const stealthPay = runChain(0, 0, false, "stealth_swim", "sub_dock");
  const loudPay = runChain(1, heist.maxExtraLootValue, true, "boat_assault", "escape_boat");
  assert.equal(stealthPay.scoutBonus, 0);
  assert.ok(loudPay.scoutBonus > 0);
  assert.ok(loudPay.total > stealthPay.total);

  // Full live 41.7 two-person action checks
  const [roleA, roleB] = heist.twoPersonAction.roles;
  const act0 = createTwoPersonAction(heist.twoPersonAction.kind, { roleA, roleB });
  const first = triggerHalf(act0, "p1", roleA, 1000);
  assert.equal(first.ok, true);
  assert.equal(first.completed, false);
  // Same player refused without disconnect fallback
  const samePlayer = triggerHalf(first.action, "p1", roleB, 1100);
  assert.equal(samePlayer.ok, false);
  // Second distinct player completes at normal speed
  const done2p = triggerHalf(first.action, "p2", roleB, 1100);
  assert.equal(done2p.ok, true);
  assert.equal(done2p.completed, true);
  assert.equal(done2p.speedMult, 1);
  // Disconnect fallback lets one player finish both halves slower
  const doneFallback = triggerHalf(first.action, "p1", roleB, 1500, { disconnectedFallback: true });
  assert.equal(doneFallback.ok, true);
  assert.equal(doneFallback.completed, true);
  assert.equal(doneFallback.usedFallback, true);
  assert.equal(doneFallback.speedMult, SOLO_FALLBACK_SPEED_MULT);

  console.log(
    `${heist.id}: OK | range $${heist.payoutRange[0].toLocaleString()}-$${heist.payoutRange[1].toLocaleString()} | chain $${stealthPay.total.toLocaleString()}-$${loudPay.total.toLocaleString()} | roles ${heist.roles.length} | preps ${heist.preps.length}`
  );
}

// 3. Live 41.6 island guard AI integration probe on Gull Rock spawns
{
  const desk = GULL_ROCK_SPEC.guardSpawns.find((g) => g.id === gull.worldAnchors.radioDeskGuardId);
  assert.ok(desk, "Gull Rock radioDeskGuardId must exist in GULL_ROCK_SPEC");
  const sys0 = createIsleGuardSystem({
    islandId: gull.island,
    hasHeli: gull.worldAnchors.hasHeli,
    radioDeskGuardId: gull.worldAnchors.radioDeskGuardId,
    radioMastIntact: true,
    guards: GULL_ROCK_SPEC.guardSpawns.map((g) => ({
      id: g.id,
      patrolPoints: [{ x: g.x, z: g.z }, { x: g.x, z: g.z + 6 }],
      heading: 0,
      viewRange: 20,
      viewHalfAngle: Math.PI / 6,
    })),
  });
  // Night + crouched detection is strictly slower than day + standing
  const target = { x: desk.x, z: desk.z + 5 };
  const dayStand = stepDetection(sys0, target, { dt: 1, isNight: false, crouched: false });
  const nightCrouch = stepDetection(sys0, target, { dt: 1, isNight: true, crouched: true });
  assert.ok(nightCrouch.guards[0].detection < dayStand.guards[0].detection);

  // Neutralizing the lamp-switch lookout delays the alarm countdown; no heli on Gull Rock
  const baseAlert = reportSuspicious(sys0, "body", target);
  const delayedAlert = reportSuspicious(incapacitateRadioDesk(sys0), "body", target);
  assert.ok(delayedAlert.alarmRemainingMs > baseAlert.alarmRemainingMs);
  const fired = tickAlarm(delayedAlert, delayedAlert.alarmRemainingMs / 1000 + 0.1);
  assert.equal(fired.alarmActive, true);
  assert.equal(fired.reinforcements.helicopter, false);
  assert.ok(fired.reinforcements.patrolBoats > 0);
}

// 4. Negative tests prove validateSeaHeistDef catches bad schemas cleanly
assert.equal(validateSeaHeistDef(null).ok, false);
assert.equal(validateSeaHeistDef({ ...gull, crewOnly: false }).ok, false);
assert.equal(validateSeaHeistDef({ ...gull, minPlayers: 1 }).ok, false);
assert.equal(validateSeaHeistDef({ ...gull, cooldownMs: 3600000 }).ok, false);
assert.equal(validateSeaHeistDef({ ...gull, payoutRange: [35000, 20000] }).ok, false);
assert.equal(
  validateSeaHeistDef({
    ...gull,
    roles: [gull.roles[0], { ...gull.roles[1], id: gull.roles[0].id }],
  }).ok,
  false
);
assert.equal(
  validateSeaHeistDef({
    ...gull,
    twoPersonAction: { ...gull.twoPersonAction, roles: ["swimmer", "missing_role"] },
  }).ok,
  false
);
assert.equal(
  validateSeaHeistDef({
    ...gull,
    twoPersonAction: { ...gull.twoPersonAction, disconnectFallback: { enabled: false } },
  }).ok,
  false
);
assert.equal(validateSeaHeistDef({ ...gull, maxExtraLootValue: 50000 }).ok, false);
assert.equal(validateSeaHeistDef({ ...gull, description: "Inspired by Cayo vault run" }).ok, false);
assert.equal(validateSeaHeistDef({ ...gull, name: "Rolex Cache" }).ok, false);
assert.equal(validateSeaHeistDef({ ...gull, description: "Built with Claude AI" }).ok, false);

// 5. Verify 41.9-41.11 compatibility (3 preps, keycards kind, jet_ski/tender escapes)
const kingfisherProbe = {
  ...ledger,
  id: "kingfisher-probe",
  name: "Kingfisher Probe",
  island: "kingfisher",
  payoutRange: [120000, 200000],
  maxExtraLootValue: 20000,
  twoPersonAction: { ...ledger.twoPersonAction, kind: "keycards" },
  preps: [
    { id: "sub_boat", name: "Quiet Boat", summary: "Steal a quiet hull.", durationMin: 8, required: true },
    { id: "radio_rot", name: "Radio Schedule", summary: "Lift guard rotation.", durationMin: 7, required: true },
    { id: "gen_charge", name: "Generator Charge", summary: "Plant blackout charge.", durationMin: 6, required: true },
  ],
  escapes: [
    { id: "jet_ski", label: "Jet Ski" },
    { id: "tender", label: "Yacht Tender" },
  ],
  mainPrizePool: [{ id: "vault_ledger", name: "Vault Ledger", value: 135000, weight: 1 }],
};
assert.equal(
  validateSeaHeistDef(kingfisherProbe).ok,
  true,
  `41.9-41.11 compatibility probe failed: ${validateSeaHeistDef(kingfisherProbe).errors.join("; ")}`
);

// 6. Raw file scan for brand/AI leaks in handoff doc and data module
const fileText = [
  readFileSync("src/game/missions/data/sea-1.js", "utf8"),
  readFileSync("docs/handoff/sea-heists.md", "utf8"),
].join("\n");
const sanitizedSource = fileText.replace(/const FORBIDDEN_BRAND_RE = new RegExp\([\s\S]*?\);/, "");
const leakRe = /\b(gta|wwe|rockstar|cayo|perico|el\s+rubio|claude|anthropic|openai|chatgpt|codex|gemini|google|rolex|glock)\b/i;
const leak = sanitizedSource.match(leakRe);
assert.equal(leak, null, `unexpected brand/AI name found in sea heist files: "${leak?.[0]}"`);

console.log(
  "check:seaheists pure part passed (2 batch-1 heists, live 41.2/41.6/41.7/37.8/contacts integration, validator negative tests, brand scan)"
);

// 7. 41.8 live (A-seagate): the two as real jobs on the board, the same data as above (the PLAN's ranges, the smuggler,
// the two roles), registered through catalogue.js and paid by worker/missions.js like the other sea heists
const SJD = await import("../src/game/missions/data/sea-jobs.js");
const { missionById: liveMission } = await import("../src/game/missions/catalogue.js");
for (const def of SEA_HEISTS_1) {
  const J = SJD.seaJobById(def.id), d = liveMission(def.id);
  assert.ok(J && d, `${def.id}: a live job`);
  assert.deepEqual([...J.range], def.payoutRange, `${def.id}: the live job pays the stage file's range`);
  assert.equal(J.contact, def.contact);
  assert.deepEqual(J.roles.map((r) => r.toLowerCase()), def.roles.filter((r) => r.slot === "primary").map((r) => r.label.toLowerCase()), `${def.id}: the same two roles`);
  assert.equal(J.cache || J.dive, def.island, `${def.id}: on ${def.island}`);
  assert.ok(d.crewOnly && d.crew.min === def.minPlayers && d.crew.max === def.maxPlayers && d.payout.min === def.payoutRange[0] && Math.round(d.payout.max * (1 + def.scoutBonusPct)) <= def.payoutRange[1]);
}
console.log("ok   41.8 live data matches sea-1.js (ranges, contact, roles, island, crew 2-4, scouted max inside the range)");

// 8. the live jobs (sea-jobs-harness.mjs: server, board, places, a guest alone, signed in with a crew, left mid-way),
// then 41.12's stage gate over all eight sea heists: a crew of two finishes each stealthy and loud, the two-person
// parts need two players or the slower fallback (the partner disconnecting), payouts in range and split by the crew
// rules for crews of 3 and 4, paid once (the replay refused)
const { runSeaJobsCheck } = await import("./sea-jobs-harness.mjs");
const ALL_SEA = SJD.SEA_JOBS.map((j) => j.id);
assert.equal(ALL_SEA.length, 8, "eight sea heists (41.8 two, 41.9 three, 41.10 two, 41.11 one)");
const liveFails = await runSeaJobsCheck(["gull-rock-cache", "deep-ledger"], "41.8", { gate: ALL_SEA });
console.log(liveFails ? `\n${liveFails} sea heist live/gate check(s) failed` : "\ncheck:seaheists passed: 41.8 live, the 41.12 stage gate over all eight sea heists");
process.exit(liveFails ? 1 : 0);

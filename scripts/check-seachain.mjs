// check:seachain (online plan 41.7): sea heist chain and two-person actions (stub).
//   - every two-person action (keycards, hack_defend, drive_shoot) refuses a single
//     player when both are connected and succeeds with two distinct players;
//   - keycards require <= 1000 ms sync (else reset + "Out of sync");
//   - disconnect fallback allows one player to finish both halves slower (speedMult < 1);
//   - players 3 and 4 get support roles ("lookout", "heavy_support");
//   - sea heist chain refuses missing tokens and players on 2-hour cooldown;
//   - preps gate the finale, invalid approaches/escapes are refused, scouting adds +10%;
//   - negative, NaN, Infinity, non-numeric, and over-max loot values are server-clamped.
// Exit code 1 on any failure.   npm run check:seachain
import {
  TWO_PERSON_KINDS,
  SYNC_WINDOW_MS,
  SOLO_FALLBACK_SPEED_MULT,
  SOLO_FALLBACK_SYNC_WINDOW_MS,
  createTwoPersonAction,
  triggerHalf,
  supportRoleFor,
} from "../src/game/missions/two-person.js";
import {
  SEA_APPROACHES,
  SEA_ESCAPES,
  SEA_COOLDOWN_MS,
  SCOUT_BONUS_RATE,
  createSeaHeistChain,
  tagIntel,
  completePrep,
  choosePlan,
  computeFinalPayout,
  recordCooldowns,
} from "../src/game/missions/sea-chain.js";

let fails = 0;
const ok = (m) => console.log("ok   " + m);
const fail = (m) => { fails++; console.log("FAIL " + m); };
const check = (cond, m) => (cond ? ok(m) : fail(m));

function seededRng(values) {
  let i = 0;
  return () => values[i++ % values.length];
}

// --- Constants ---
check(
  JSON.stringify(TWO_PERSON_KINDS) === JSON.stringify(["keycards", "hack_defend", "drive_shoot"]),
  "TWO_PERSON_KINDS matches spec"
);
check(SYNC_WINDOW_MS === 1000, "SYNC_WINDOW_MS is 1000 ms");
check(SOLO_FALLBACK_SPEED_MULT === 0.55 && SOLO_FALLBACK_SPEED_MULT < 1, "SOLO_FALLBACK_SPEED_MULT is 0.55 (< 1)");
check(SOLO_FALLBACK_SYNC_WINDOW_MS > SYNC_WINDOW_MS, "SOLO_FALLBACK_SYNC_WINDOW_MS relaxes keycard window");
check(
  JSON.stringify(SEA_APPROACHES) === JSON.stringify(["stealth_swim", "boat_assault", "heli_drop"]),
  "SEA_APPROACHES matches spec"
);
check(
  JSON.stringify(SEA_ESCAPES) === JSON.stringify(["escape_boat", "escape_heli", "sub_dock"]),
  "SEA_ESCAPES matches spec"
);
check(SEA_COOLDOWN_MS === 2 * 60 * 60 * 1000, "SEA_COOLDOWN_MS is 2 hours");
check(SCOUT_BONUS_RATE === 0.10, "SCOUT_BONUS_RATE is 0.10 (+10%)");

// --- Two-person actions ---
for (const kind of TWO_PERSON_KINDS) {
  const init = createTwoPersonAction(kind, { roleA: `${kind}_a`, roleB: `${kind}_b` });
  const a1 = triggerHalf(init, "p1", `${kind}_a`, 1000);
  check(a1.ok && !a1.completed, `${kind}: first half accepted, not complete yet`);
  check(init.sides.a === null && init.sides.b === null, `${kind}: original state stays immutable`);

  const samePlayer = triggerHalf(a1.action, "p1", `${kind}_b`, 1200);
  check(!samePlayer.ok && samePlayer.error === "Needs a second player.", `${kind}: refuses same player on both halves`);

  const twoPlayerDelay = kind === "keycards" ? 1000 : 5000;
  const second = triggerHalf(a1.action, "p2", `${kind}_b`, 1000 + twoPlayerDelay);
  check(
    second.ok && second.completed && second.speedMult === 1 && !second.usedFallback,
    `${kind}: succeeds with two distinct players at delta ${twoPlayerDelay} ms`
  );

  const soloStart = triggerHalf(init, "p1", "a", 1000, { disconnectedFallback: true });
  const soloEnd = triggerHalf(soloStart.action, "p1", "b", 4000, { disconnectedFallback: true });
  check(
    soloEnd.ok && soloEnd.completed && soloEnd.speedMult === SOLO_FALLBACK_SPEED_MULT && soloEnd.speedMult < 1 && soloEnd.usedFallback,
    `${kind}: disconnect fallback allows single player at slower pace (${SOLO_FALLBACK_SPEED_MULT})`
  );
}

// Keycards sync boundary and reset
{
  const kc = createTwoPersonAction("keycards", { roleA: "left", roleB: "right" });
  const p1 = triggerHalf(kc, "p1", "left", 1000);
  const late = triggerHalf(p1.action, "p2", "right", 2001);
  check(
    !late.ok && late.error === "Out of sync" && late.reset && late.action.sides.a === null && late.action.sides.b === null,
    "keycards: > 1000 ms resets stale press and reports Out of sync"
  );
  const retryP2Only = triggerHalf(late.action, "p2", "right", 2050);
  check(retryP2Only.ok && !retryP2Only.completed, "keycards: stale press was cleared so single turn cannot complete");
  const retryA = triggerHalf(late.action, "p1", "left", 3000);
  const retryB = triggerHalf(retryA.action, "p2", "right", 3999);
  check(retryB.ok && retryB.completed, "keycards: retry within 1000 ms passes");

  const soloA = triggerHalf(kc, "p1", "left", 1000, { disconnectedFallback: true });
  const soloTooLate = triggerHalf(soloA.action, "p1", "right", 1000 + SOLO_FALLBACK_SYNC_WINDOW_MS + 1, { disconnectedFallback: true });
  check(!soloTooLate.ok && soloTooLate.error === "Out of sync" && soloTooLate.reset, "keycards: fallback beyond relaxed window resets");
}

// Invalid kind handling
{
  let threw = false;
  try { createTwoPersonAction("bogus"); } catch { threw = true; }
  check(threw, "createTwoPersonAction rejects unknown kind");
}

// Support roles for 3-4 player crews
check(supportRoleFor(0) === null && supportRoleFor(1) === null, "supportRoleFor: players 1 & 2 keep primary roles (null)");
check(supportRoleFor(2) === "lookout", "supportRoleFor: player 3 gets lookout");
check(supportRoleFor(3) === "heavy_support", "supportRoleFor: player 4 gets heavy_support");
check(supportRoleFor(4) === null && supportRoleFor(-1) === null && supportRoleFor(2.5) === null, "supportRoleFor: out-of-range returns null");

// --- Sea heist chain ---
const baseNow = 1_700_000_000_000;
const baseCfg = {
  heistId: "gull_rock_cache",
  token: "mock-tok-41-7",
  preps: ["steal_boat", "dive_gear"],
  crewIds: ["p1", "p2"],
  approaches: SEA_APPROACHES,
  escapes: SEA_ESCAPES,
  mainPrizeRange: [20000, 35000],
  extraLootPool: [
    { id: "crate_a", value: 4000 },
    { id: "crate_b", value: 6000 },
    { id: "rare_coin", value: 5000, chance: 0.5 },
  ],
  now: baseNow,
};

// Missing token refused
{
  const missing = createSeaHeistChain({ ...baseCfg, token: "" });
  const blank = createSeaHeistChain({ ...baseCfg, token: "   " });
  const undef = createSeaHeistChain({ ...baseCfg, token: undefined });
  check(!missing.ok && !blank.ok && !undef.ok, "sea chain: missing or blank mission token refused");
}

// Cooldown enforcement
{
  const blocked = createSeaHeistChain({
    ...baseCfg,
    cooldowns: { p2: baseNow + SEA_COOLDOWN_MS },
  });
  check(
    !blocked.ok && blocked.playerId === "p2" && blocked.remainingMs === SEA_COOLDOWN_MS,
    "sea chain: 2-hour cooldown blocks repeat start"
  );
  const partialBlocked = createSeaHeistChain({
    ...baseCfg,
    cooldowns: { p1: baseNow + 1000 },
  });
  check(!partialBlocked.ok && partialBlocked.playerId === "p1", "sea chain: active cooldown with 1 s left still blocks");
  const expired = createSeaHeistChain({
    ...baseCfg,
    cooldowns: { p1: baseNow, p2: baseNow - 1 },
    rng: seededRng([0.5, 0.2]),
  });
  check(expired.ok, "sea chain: expired cooldown (<= now) allows start");
}

// Invalid config approaches/escapes refused
{
  const badApproach = createSeaHeistChain({ ...baseCfg, approaches: ["teleport"] });
  const badEscape = createSeaHeistChain({ ...baseCfg, escapes: ["rocket_chair"] });
  const tooMany = createSeaHeistChain({ ...baseCfg, crewIds: ["p1", "p2", "p3", "p4", "p5"] });
  check(!badApproach.ok && !badEscape.ok && !tooMany.ok, "sea chain: invalid approaches, escapes, and crew > 4 refused");
}

// Deterministic roll, preps gate finale, plan validation, scout +10%, loot clamping
{
  const created = createSeaHeistChain({
    ...baseCfg,
    rng: seededRng([0.4, 0.8]), // mainPrize = 20000 + 0.4 * 15000 = 26000; rare_coin 0.8 > 0.5 skipped
  });
  check(created.ok, "sea chain: valid stub creation succeeds");
  const c0 = created.chain;
  check(c0.mainPrize === 26000 && c0.mainPrize >= 20000 && c0.mainPrize <= 35000, "sea chain: mainPrize rolled inside range");
  check(c0.maxExtraLootValue === 10000, "sea chain: extraLootPool respects deterministic chance cap (10000)");
  check(!c0.finaleUnlocked && c0.phase === "prep", "sea chain: finale locked until preps complete");

  // Finale gated before preps
  const earlyPlan = choosePlan(c0, { approach: "stealth_swim", escape: "escape_boat" });
  const earlyPay = computeFinalPayout(c0, { extraLootValue: 2000 });
  check(!earlyPlan.ok && !earlyPay.ok, "sea chain: choosePlan and computeFinalPayout refused before preps");

  // Unknown prep refused
  const badPrep = completePrep(c0, "nonexistent");
  check(!badPrep.ok, "sea chain: unknown prep refused");

  // Complete preps one by one
  const p1Done = completePrep(c0, "steal_boat");
  check(p1Done.ok && !p1Done.finaleUnlocked && p1Done.remainingPreps.length === 1, "sea chain: first prep leaves finale locked");
  const stillEarly = choosePlan(p1Done.chain, { approach: "stealth_swim", escape: "escape_boat" });
  check(!stillEarly.ok, "sea chain: finale still locked with 1 prep remaining");

  const p2Done = completePrep(p1Done.chain, "dive_gear");
  check(p2Done.ok && p2Done.finaleUnlocked && p2Done.chain.phase === "ready", "sea chain: completing all preps unlocks finale");
  check(!c0.finaleUnlocked, "sea chain: completePrep does not mutate prior state");

  // Invalid plan options refused
  const invApproach = choosePlan(p2Done.chain, { approach: "airship", escape: "escape_boat" });
  const invEscape = choosePlan(p2Done.chain, { approach: "heli_drop", escape: "parachute" });
  check(!invApproach.ok && !invEscape.ok, "sea chain: invalid approach/escape refused in choosePlan");

  // Valid plan accepted
  const planned = choosePlan(p2Done.chain, { approach: "boat_assault", escape: "sub_dock" });
  check(planned.ok && planned.chain.phase === "finale" && planned.plan.approach === "boat_assault", "sea chain: valid plan unlocks finale phase");

  // Payout without scouting
  const unscouted = computeFinalPayout(planned.chain, { extraLootValue: 5000 });
  check(
    unscouted.ok && unscouted.scoutBonus === 0 && unscouted.total === 31000 && !unscouted.lootClamped,
    "sea chain: unscouted payout equals mainPrize + extraLoot (31000)"
  );

  // Scout tagging adds exact +10%
  const scout1 = tagIntel(planned.chain, "guard_tower");
  const scout2 = tagIntel(scout1.chain, "guard_tower");
  const scout3 = tagIntel(scout2.chain, "vault_loot");
  check(
    scout3.ok && scout3.scouted && scout3.intelTags.length === 2 && !planned.chain.scouted,
    "sea chain: tagIntel deduplicates tags, sets scouted, and preserves immutability"
  );
  const scouted = computeFinalPayout(scout3.chain, { extraLootValue: 5000 });
  const expectedBonus = Math.round(31000 * 0.10);
  check(
    scouted.ok && scouted.scoutBonus === expectedBonus && scouted.total === 31000 + expectedBonus,
    `sea chain: scouting adds exact +10% bonus (+${expectedBonus} -> ${scouted.total})`
  );

  // Loot clamping against bad/tampered browser values
  const neg = computeFinalPayout(scout3.chain, { extraLootValue: -5000 });
  const nan = computeFinalPayout(scout3.chain, { extraLootValue: Number.NaN });
  const inf = computeFinalPayout(scout3.chain, { extraLootValue: Infinity });
  const str = computeFinalPayout(scout3.chain, { extraLootValue: "999999" });
  const over = computeFinalPayout(scout3.chain, { extraLootValue: 999999 });
  check(
    neg.extraLoot === 0 && neg.lootClamped &&
    nan.extraLoot === 0 && nan.lootClamped &&
    inf.extraLoot === 0 && inf.lootClamped &&
    str.extraLoot === 0 && str.lootClamped,
    "sea chain: negative, NaN, Infinity, and non-numeric loot clamp to 0"
  );
  check(
    over.extraLoot === 10000 && over.lootClamped && over.total === Math.round((26000 + 10000) * 1.10),
    "sea chain: over-max loot clamps to maxExtraLootValue (10000)"
  );

  // Record cooldowns
  const cd = recordCooldowns(scout3.chain, baseNow);
  check(
    cd.p1 === baseNow + SEA_COOLDOWN_MS && cd.p2 === baseNow + SEA_COOLDOWN_MS,
    "sea chain: recordCooldowns sets 2-hour expiry for every crew member"
  );
}

console.log(fails ? `${fails} failure(s)` : "sea chain checks passed");
process.exit(fails ? 1 : 0);

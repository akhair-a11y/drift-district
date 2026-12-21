import assert from "node:assert/strict";
import {
  CREW_MISSION_RULES,
  validateMissionStart,
  scaleForCrew,
  computePayoutSplit,
  computeEligiblePayoutSplit,
  createCrewMissionState,
  markDowned,
  reviveMember,
  checkMissionFailed,
  markDisconnected,
  reconnectMember,
  pruneDisconnected,
} from "../src/game/missions/crew-rules.js";

const sumShares = shares => Object.values(shares).reduce((a, b) => a + b, 0);

// 1. Constants match stage 37.8 spec.
assert.deepEqual(CREW_MISSION_RULES, {
  minSharePct: 15,
  maxCrewSize: 4,
  extraPlayerPayoutBonus: 0.25,
  reviveWindowMs: 30000,
  disconnectHoldMs: 120000,
  soloFallbackSpeedMult: 0.55,
});

// 2. Mission start validation (crew-only, heists, cap at 4).
{
  const soloOpen = validateMissionStart({ crewIds: ["a"], crewOnly: false, isHeist: false });
  assert.equal(soloOpen.ok, true);
  assert.equal(soloOpen.crewOnly, false);
  assert.equal(soloOpen.crewSize, 1);

  const soloCrewOnly = validateMissionStart({ crewIds: ["a"], crewOnly: true, isHeist: false });
  assert.equal(soloCrewOnly.ok, false);
  assert.equal(soloCrewOnly.crewOnly, true);

  const heistSolo = validateMissionStart({ crewIds: ["a"], crewOnly: false, isHeist: true });
  assert.equal(heistSolo.ok, false);
  assert.equal(heistSolo.crewOnly, true, "every heist must force crewOnly = true");

  const heistDuo = validateMissionStart({ crewIds: ["a", "b"], crewOnly: false, isHeist: true });
  assert.equal(heistDuo.ok, true);
  assert.equal(heistDuo.crewOnly, true);
  assert.equal(heistDuo.crewSize, 2);

  const fullCrew = validateMissionStart({ crewIds: ["a", "b", "c", "d"], crewOnly: true });
  assert.equal(fullCrew.ok, true);
  assert.equal(fullCrew.crewSize, 4);

  const tooBig = validateMissionStart({ crewIds: ["a", "b", "c", "d", "e"], crewOnly: true });
  assert.equal(tooBig.ok, false);

  const empty = validateMissionStart({ crewIds: [] });
  assert.equal(empty.ok, false);

  const dupes = validateMissionStart({ crewIds: ["a", "a"], crewOnly: true });
  assert.equal(dupes.ok, false);
}

// 3. Scaling by crew size (1, 2, 3, 4 and capped at 5+).
{
  const s1 = scaleForCrew(1000, 4, 1);
  const s2 = scaleForCrew(1000, 4, 2);
  const s3 = scaleForCrew(1000, 4, 3);
  const s4 = scaleForCrew(1000, 4, 4);
  const s5 = scaleForCrew(1000, 4, 5);
  const s9 = scaleForCrew(1000, 4, 9);

  assert.equal(s1.payoutMult, 1);
  assert.equal(s1.payout, 1000);
  assert.equal(s2.payoutMult, 1.25);
  assert.equal(s2.payout, 1250);
  assert.equal(s3.payoutMult, 1.5);
  assert.equal(s3.payout, 1500);
  assert.equal(s4.payoutMult, 1.75);
  assert.equal(s4.payout, 1750);
  assert.equal(s4.capped, false);

  assert.equal(s5.crewSize, 4);
  assert.equal(s5.capped, true);
  assert.equal(s5.payout, s4.payout);
  assert.equal(s5.enemies, s4.enemies);
  assert.equal(s5.guards, s4.guards);
  assert.deepEqual(s5.policeResponse, s4.policeResponse);
  assert.equal(s9.payout, s4.payout);

  for (const s of [s1, s2, s3, s4, s5]) {
    assert.ok(Number.isInteger(s.enemies) && s.enemies >= 4);
    assert.equal(s.guards, s.enemies);
  }
  assert.ok(s1.enemies <= s2.enemies && s2.enemies <= s3.enemies && s3.enemies <= s4.enemies);
  assert.ok(s2.enemies > s1.enemies, "crew scaling must increase enemies");
  assert.ok(s4.policeResponse.starBonus > s1.policeResponse.starBonus);
  assert.ok(s4.policeResponse.unitMult > s1.policeResponse.unitMult);
  assert.equal(scaleForCrew(500, 0, 3).enemies, 0);
}

// 4. Payout splits (even with remainders, custom valid/invalid).
{
  const even3 = computePayoutSplit(100, ["a", "b", "c"]);
  assert.equal(even3.ok, true);
  assert.deepEqual(even3.shares, { a: 34, b: 33, c: 33 });
  assert.equal(sumShares(even3.shares), 100);

  const even4 = computePayoutSplit(1001, ["a", "b", "c", "d"]);
  assert.equal(even4.ok, true);
  assert.deepEqual(even4.shares, { a: 251, b: 250, c: 250, d: 250 });
  assert.equal(sumShares(even4.shares), 1001);

  const zeroSplit = computePayoutSplit(0, ["a", "b", "c"]);
  assert.equal(zeroSplit.ok, true);
  assert.deepEqual(zeroSplit.shares, { a: 0, b: 0, c: 0 });

  const customMin = computePayoutSplit(999, ["a", "b", "c", "d"], { a: 55, b: 15, c: 15, d: 15 });
  assert.equal(customMin.ok, true);
  assert.equal(sumShares(customMin.shares), 999);
  assert.ok(customMin.shares.a > customMin.shares.b);

  const customTol = computePayoutSplit(1000, ["a", "b", "c"], { a: 33.34, b: 33.33, c: 33.33 });
  assert.equal(customTol.ok, true);
  assert.equal(sumShares(customTol.shares), 1000);

  const customBelowMin = computePayoutSplit(1000, ["a", "b", "c", "d"], { a: 56, b: 15, c: 15, d: 14 });
  assert.equal(customBelowMin.ok, false);

  const customBarelyBelow = computePayoutSplit(1000, ["a", "b"], { a: 85.01, b: 14.99 });
  assert.equal(customBarelyBelow.ok, false);

  const customWrongSum = computePayoutSplit(1000, ["a", "b"], { a: 50, b: 49 });
  assert.equal(customWrongSum.ok, false);

  const customSumOver = computePayoutSplit(1000, ["a", "b"], { a: 60, b: 41 });
  assert.equal(customSumOver.ok, false);

  const customMismatch = computePayoutSplit(1000, ["a", "b"], { a: 50, c: 50 });
  assert.equal(customMismatch.ok, false);

  const customNaN = computePayoutSplit(1000, ["a", "b"], { a: NaN, b: 100 });
  assert.equal(customNaN.ok, false);
}

// 5. Downed, revive within/after 30 s, and whole-crew failure check.
{
  const t0 = 1000000;
  const s0 = createCrewMissionState({
    memberIds: ["a", "b"],
    rolesByMember: { a: "hacker", b: "driver" },
    now: t0,
  });

  // Down one player -> mission must NOT fail.
  const s1 = markDowned(s0, "a", t0 + 1000);
  assert.equal(s0.members.a.status, "active", "helpers must be pure and not mutate input state");
  assert.equal(s1.members.a.status, "downed");
  assert.equal(checkMissionFailed(s1, t0 + 1000).failed, false);

  // Self-revive refused.
  const selfRev = reviveMember(s1, "a", "a", t0 + 5000);
  assert.equal(selfRev.ok, false);

  // Revive within 30 s succeeds (at exact 30,000 ms boundary).
  const okRev = reviveMember(s1, "a", "b", t0 + 1000 + CREW_MISSION_RULES.reviveWindowMs);
  assert.equal(okRev.ok, true);
  assert.equal(okRev.state.members.a.status, "active");
  assert.equal(okRev.state.members.a.revivedBy, "b");

  // Down again; after 30 s (30,001 ms) revive fails and marks expired.
  const s2 = markDowned(okRev.state, "a", t0 + 40000);
  const lateRev = reviveMember(s2, "a", "b", t0 + 40000 + CREW_MISSION_RULES.reviveWindowMs + 1);
  assert.equal(lateRev.ok, false);
  assert.equal(lateRev.state.members.a.status, "expired");
  // b is still active, so mission still hasn't failed!
  assert.equal(checkMissionFailed(lateRev.state, t0 + 75000).failed, false);

  // Down b too -> reviver can't revive while downed, and now whole active crew is down -> failed!
  const s3 = markDowned(s2, "b", t0 + 42000);
  assert.equal(reviveMember(s3, "a", "b", t0 + 45000).ok, false);
  const failCheck = checkMissionFailed(s3, t0 + 45000);
  assert.equal(failCheck.failed, true);
  assert.equal(failCheck.activeCount, 0);

  // Solo down fails immediately.
  const soloState = createCrewMissionState({ memberIds: ["solo"], now: t0 });
  const soloDown = markDowned(soloState, "solo", t0 + 500);
  assert.equal(checkMissionFailed(soloDown, t0 + 500).failed, true);
}

// 6. Disconnect hold (2 min), reconnect keeping share, drop + redistribute + role handover.
{
  const t0 = 5000000;
  const custom = { a: 50, b: 30, c: 20 };
  const s0 = createCrewMissionState({
    memberIds: ["a", "b", "c"],
    rolesByMember: { a: "hacker", b: "driver", c: "vault_key" },
    customSharesPct: custom,
    twoPersonAction: true,
    now: t0,
  });

  // Disconnect c and reconnect INSIDE 2 min -> keeps share and role.
  const dc1 = markDisconnected(s0, "c", t0 + 1000);
  const stillHeld = pruneDisconnected(dc1, t0 + 1000 + CREW_MISSION_RULES.disconnectHoldMs);
  assert.equal(stillHeld.members.c.eligible, true);
  assert.equal(stillHeld.roleHandovers.length, 0);

  const rec = reconnectMember(stillHeld, "c", t0 + 1000 + 90000);
  assert.equal(rec.ok, true);
  assert.equal(rec.state.members.c.eligible, true);
  assert.deepEqual(rec.state.members.c.roles, ["vault_key"]);
  const keptSplit = computeEligiblePayoutSplit(rec.state, 1000);
  assert.equal(keptSplit.ok, true);
  assert.deepEqual(keptSplit.shares, { a: 500, b: 300, c: 200 });

  // Disconnect c for MORE than 2 min -> removed, share=0, redistributed proportionally, role handed over.
  const dc2 = markDisconnected(rec.state, "c", t0 + 200000);
  const afterDropC = pruneDisconnected(dc2, t0 + 200000 + CREW_MISSION_RULES.disconnectHoldMs + 1);
  assert.equal(afterDropC.members.c.eligible, false);
  assert.equal(afterDropC.members.c.status, "dropped");
  assert.deepEqual(afterDropC.members.c.roles, []);
  assert.equal(afterDropC.roleHandovers.length, 1);
  assert.equal(afterDropC.roleHandovers[0].role, "vault_key");
  assert.equal(afterDropC.roleHandovers[0].from, "c");
  assert.ok(afterDropC.roleHandovers[0].to === "a" || afterDropC.roleHandovers[0].to === "b");
  assert.equal(afterDropC.roleHandovers[0].soloFallback, false, "2 players remain, not solo fallback yet");
  assert.equal(afterDropC.soloFallback, false);

  // Reconnect after being dropped must fail.
  assert.equal(reconnectMember(afterDropC, "c", t0 + 400000).ok, false);

  // Proportional redistribution on custom split { a: 50, b: 30 } -> 62.5% / 37.5%, c = 0.
  const splitAfterDropC = computeEligiblePayoutSplit(afterDropC, 1000);
  assert.equal(splitAfterDropC.ok, true);
  assert.deepEqual(splitAfterDropC.shares, { a: 625, b: 375, c: 0 });
  assert.equal(sumShares(splitAfterDropC.shares), 1000);

  // Odd total still sums EXACTLY to total.
  const oddRedist = computeEligiblePayoutSplit(afterDropC, 101);
  assert.equal(oddRedist.ok, true);
  assert.equal(oddRedist.shares.c, 0);
  assert.equal(sumShares(oddRedist.shares), 101);

  // Disconnect b for > 2 min too -> only a remains for two-person action -> soloFallback: true!
  const dc3 = markDisconnected(afterDropC, "b", t0 + 500000);
  const afterDropB = pruneDisconnected(dc3, t0 + 500000 + CREW_MISSION_RULES.disconnectHoldMs + 1);
  assert.equal(afterDropB.members.b.eligible, false);
  assert.equal(afterDropB.soloFallback, true);
  assert.equal(afterDropB.speedMult, CREW_MISSION_RULES.soloFallbackSpeedMult);
  assert.ok(afterDropB.members.a.roles.includes("driver"));
  assert.ok(afterDropB.members.a.roles.includes("vault_key"));
  assert.ok(afterDropB.roleHandovers.some(h => h.role === "driver" && h.to === "a" && h.soloFallback === true));

  const finalSplit = computeEligiblePayoutSplit(afterDropB, 1000);
  assert.equal(finalSplit.ok, true);
  assert.deepEqual(finalSplit.shares, { a: 1000, b: 0, c: 0 });
}

console.log("PASS: crew-rules (validation, scaling, splits, 30s revive, 2m disconnect & role handover)");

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
  PRESENCE,
  presenceOf,
  computeLiveSplit,
  evenSplit,
  adjustSplit,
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
  leadHandoverMs: 45000,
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

// ---------------------------------------------------------------- 37.8 live: the split the server pays, presence
// 9. computeLiveSplit / evenSplit / adjustSplit / presenceOf (pure)
{
  const ev = evenSplit(["L", "A", "B"]);
  assert.deepEqual(ev, { L: 34, A: 33, B: 33 });
  assert.deepEqual(computeLiveSplit(1000, ["L", "A"], null).shares, { L: 500, A: 500 });
  // the leader's split over the players still in: proportional, each keeps >= its pct, sums exactly
  const sp = { L: 70, A: 15, B: 15 };
  const two = computeLiveSplit(1001, ["L", "A"], sp);
  assert.equal(two.custom, true);
  assert.equal(two.shares.L + two.shares.A, 1001);
  assert.ok(two.shares.A >= 0.15 * 1001 && two.shares.L > two.shares.A);
  // a player the split doesn't name (joined late): an even split for everyone
  const late = computeLiveSplit(900, ["L", "A", "C"], sp);
  assert.equal(late.custom, false);
  assert.deepEqual(late.shares, { L: 300, A: 300, C: 300 });
  // a number under 15% in the stored split (a lie that got past nobody): even
  assert.equal(computeLiveSplit(100, ["L", "A"], { L: 95, A: 5 }).custom, false);
  // +/- keeps every share >= 15% and the sum at 100
  let s = evenSplit(["L", "A", "B"]);
  for (let i = 0; i < 20; i++) s = adjustSplit(s, ["L", "A", "B"], "L", 5);
  assert.deepEqual(s, { L: 70, A: 15, B: 15 });
  for (let i = 0; i < 20; i++) s = adjustSplit(s, ["L", "A", "B"], "L", -5);
  assert.equal(s.L, 15);
  assert.equal(s.L + s.A + s.B, 100);
  assert.ok(s.A >= 15 && s.B >= 15);
  assert.equal(computePayoutSplit(100, ["L", "A", "B"], s).ok, true);
  assert.equal(presenceOf(null, 1000), "here");
  assert.equal(presenceOf(1000, 1000 + PRESENCE.awayMs - 1), "here");
  assert.equal(presenceOf(1000, 1000 + PRESENCE.awayMs + 1), "away");
  assert.equal(presenceOf(1000, 1000 + CREW_MISSION_RULES.disconnectHoldMs + 1), "gone");
  console.log("PASS: live split (proportional, >= 15%, even when it doesn't name everyone), +/- split, presence");
}

// 10. The real World (worker/missions.js through worker/index.js): split edits, the 15% floor the server enforces,
// disconnect and return, a dropped share, replay pays once
{
  const { makeWorld } = await import("./worker-harness.mjs");
  const { allMissions } = await import("../src/game/missions/catalogue.js");
  const { minRepOf } = await import("../src/game/missions/contacts.js");
  const { INVITE_CONSTANTS } = await import("../src/game/missions/join.js");
  const W = await makeWorld();
  const { call, db, clock } = W;
  const jobs = allMissions().filter((d) => !d.test && d.crew.max >= 3 && minRepOf(d) <= 1 && !d.requires && !d.heist && !d.crewOnly);
  assert.ok(jobs.length >= 3, "three 3-player jobs in the catalogue");
  const tok = {};
  for (const n of ["Cr_Lead", "Cr_Ann", "Cr_Bo", "Cr_Cy"]) tok[n] = (await call("/api/signup", { name: n, password: "long enough 9" })).token;
  const uid = (n) => db.prepare("SELECT id FROM users WHERE name = ?").get(n).id;
  const paid = (ref, n) => db.prepare("SELECT COALESCE(SUM(amount), 0) AS s FROM ledger WHERE source = ?").get(`mission:${ref}:${uid(n)}`).s;
  const st = (n, ref) => (db.prepare("SELECT status FROM mission_members WHERE ref = ? AND user_id = ?").get(ref, uid(n)) || {}).status;
  const S = (sec) => { clock.t += sec * 1000; };

  // a. the split, before the start only; the server enforces the 15% floor whatever the browser sends
  const d1 = jobs[0];
  const m1 = await call("/api/mission/start", { token: tok.Cr_Lead, id: d1.id, crew: ["Cr_Ann", "Cr_Bo"], gather: true });
  assert.ok(m1.ok && m1.gatherUntil === clock.t + INVITE_CONSTANTS.gatherMs, "a crew-flow start holds the gather deadline");
  for (const [split, why] of [[{ Cr_Lead: 90, Cr_Ann: 5, Cr_Bo: 5 }, "under 15%"], [{ Cr_Lead: 70, Cr_Ann: 15, Cr_Bo: 14 }, "under 15% / not 100"],
    [{ Cr_Lead: 70, Cr_Ann: 30 }, "a player left out"], [{ Cr_Lead: 50, Cr_Ann: 25, Cr_Cy: 25 }, "a name not in the crew"], [{ Cr_Lead: "70", Cr_Ann: 15, Cr_Bo: 15 }, "a string"],
    [[70, 15, 15], "an array"]]) {
    const r = await call("/api/mission/split", { token: tok.Cr_Lead, mtoken: m1.mtoken, split });
    assert.equal(r.ok, false, `the server refuses a split with ${why}`);
  }
  const notLead = await call("/api/mission/split", { token: tok.Cr_Ann, mtoken: m1.mtoken, split: { Cr_Lead: 15, Cr_Ann: 70, Cr_Bo: 15 } });
  assert.equal(notLead.ok, false, "only the leader (with the mission token) changes the split");
  const okSplit = await call("/api/mission/split", { token: tok.Cr_Lead, mtoken: m1.mtoken, split: { cr_lead: 70, Cr_Ann: 15, CR_BO: 15 } });
  assert.ok(okSplit.ok && okSplit.split.Cr_Lead === 70, "the leader's split (names not case-sensitive)");
  const inv = (await call("/api/mission/status", { token: tok.Cr_Ann })).invites.find((v) => v.ref === m1.ref);
  assert.equal(inv.sharePct, 15, "the invite card shows the member's share from the leader's split");
  for (const n of ["Cr_Ann", "Cr_Bo"]) assert.ok((await call("/api/mission/accept", { token: tok[n], ref: m1.ref, accept: true })).ok);
  assert.ok((await call("/api/mission/launch", { token: tok.Cr_Lead, mtoken: m1.mtoken })).ok, "launch with everyone (before the timer)");
  const locked = await call("/api/mission/split", { token: tok.Cr_Lead, mtoken: m1.mtoken, split: { Cr_Lead: 40, Cr_Ann: 30, Cr_Bo: 30 } });
  assert.equal(locked.ok, false, "the split is locked once the job is under way");

  // b. Bo's game goes quiet for over 2 minutes (dropped: no share); Ann's goes quiet 90 s and comes back (keeps hers)
  S(60); assert.ok((await call("/api/mission/ping", { token: tok.Cr_Ann })).ok);
  S(90); const back = await call("/api/mission/ping", { token: tok.Cr_Ann });
  assert.ok(back.ok && !back.dropped && st("Cr_Ann", m1.ref) === "accepted", "back within the 2-minute window: still in");
  const view = back.active.crew.find((k) => k.name === "Cr_Bo");
  assert.equal(view.status, "dropped", "Bo, quiet for 150 s, is dropped (the crew strip shows it)");
  const late = await call("/api/mission/ping", { token: tok.Cr_Bo });
  assert.ok(!late.active && st("Cr_Bo", m1.ref) === "dropped" && late.joinable.some((j) => j.ref === m1.ref), "Bo's game comes back: off the job, offered the Join card", late);
  assert.ok((await call("/api/mission/progress", { token: tok.Cr_Lead, mtoken: m1.mtoken })).ok, "the leader's game: first objective done");
  const rejoin = await call("/api/mission/accept", { token: tok.Cr_Bo, ref: m1.ref, accept: true });
  assert.equal(rejoin.ok, false, "a dropped player can't come back after the first objective");
  S(Math.max(1, d1.limits.minTime));
  // the browser can't send a split with the finish: the stored one is the one paid
  const fin = await call("/api/mission/finish", { token: tok.Cr_Lead, mtoken: m1.mtoken, result: { loot: 0, split: { Cr_Lead: 100 } } });
  assert.ok(fin.ok, "the job pays", fin);
  assert.equal(fin.shares.Cr_Bo, undefined, "the dropped player has no share");
  assert.equal(fin.shares.Cr_Lead + fin.shares.Cr_Ann, fin.total, "the shares sum to the total");
  assert.ok(Math.abs(fin.shares.Cr_Lead / fin.total - 70 / 85) < 0.01 && fin.shares.Cr_Ann >= 0.15 * fin.total, "the split over the players still in (70:15)", fin.shares);
  assert.equal(paid(m1.ref, "Cr_Bo"), 0, "nothing in the ledger for the dropped player");
  const again = await call("/api/mission/finish", { token: tok.Cr_Lead, mtoken: m1.mtoken, result: { loot: 0 } });
  assert.equal(again.ok, false, "a replayed finish is refused");
  assert.equal(paid(m1.ref, "Cr_Lead"), fin.shares.Cr_Lead, "paid once (leader)");
  assert.equal(paid(m1.ref, "Cr_Ann"), fin.shares.Cr_Ann, "paid once (member)");

  // c. an old-style start (the minigame bridge, no gather): no presence rule, nobody dropped however long
  const d2 = jobs[1];
  const m2 = await call("/api/mission/start", { token: tok.Cr_Lead, id: d2.id, crew: ["Cr_Cy"] });
  assert.ok(m2.ok && m2.gatherUntil === undefined, "a start without gather is under way at once");
  assert.ok((await call("/api/mission/accept", { token: tok.Cr_Cy, ref: m2.ref, accept: true })).ok);
  S(Math.max(d2.limits.minTime, 200));
  const f2 = await call("/api/mission/finish", { token: tok.Cr_Lead, mtoken: m2.mtoken, result: { loot: 0 } });
  assert.ok(f2.ok && f2.shares.Cr_Cy > 0, "no presence rule outside the crew flow (the minigame bridge's crews)", f2);
  console.log("PASS: the World: split edits and the 15% floor (server side), split locked at launch, disconnect within 2 min keeps the share, past it drops it, replay pays once");
}


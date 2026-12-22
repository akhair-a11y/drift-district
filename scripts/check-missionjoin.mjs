// check:missionjoin — Online plan 37.7: mission invites, gather circle, quick travel, late join and UI cards.
// Exit code 1 on any failure.   npm run check:missionjoin
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  INVITE_CONSTANTS,
  createMissionLobby,
  respond,
  canQuickTravel,
  quickTravelCheck,
  updateArrival,
  extendWait,
  startWithoutMissing,
  canLateJoin,
  lateJoinCheck,
  getAcceptedIds,
  getInviteCountdownMs,
  getGatherCountdownMs,
} from "../src/game/missions/join.js";

let fails = 0;
const fail = (m) => { fails++; console.log("FAIL " + m); };
const ok = (m) => console.log("ok   " + m);

function test(name, fn) {
  try { fn(); ok(name); }
  catch (e) { fail(`${name}: ${e.message}`); }
}

const START = { x: 100, y: 0, z: 200 };
const AT_START = { x: 104, y: 0, z: 202 };      // ~4.5 m (inside 12 m)
const ON_EDGE = { x: 112, y: 0, z: 200 };       // exactly 12 m (inside)
const OUTSIDE = { x: 112.5, y: 0, z: 200 };     // 12.5 m (outside)
const FAR_450 = { x: 550, y: 0, z: 200 };       // 450 m (> 400 m)
const EXACT_400 = { x: 500, y: 0, z: 200 };     // 400 m (NOT > 400 m)
const CLOSE_250 = { x: 350, y: 0, z: 200 };     // 250 m (< 400 m)

// 1. Constants
test("constants match stage-37.md 37.7", () => {
  assert.deepEqual(INVITE_CONSTANTS, {
    expireMs: 30000,
    gatherMs: 120000,
    waitExtraMs: 60000,
    quickTravelMinDist: 400,
    startRadius: 12,
    maxWaits: 3,
  });
  assert.equal(Object.isFrozen(INVITE_CONSTANTS), true);
});

// 2. Two-player invite flow + immutability + decline leaves player in crew
test("2-player invite accept/decline, non-invited refusal, and immutability", () => {
  const t0 = 100000;
  const lobby0 = createMissionLobby({
    missionId: "robbery-1",
    missionName: "Harbor House",
    leaderId: "p1",
    startPos: START,
    invitedIds: ["p2", "p1", "p2"], // duplicates + leader ignored
    shareByPlayer: { p1: 50, p2: 50 },
    now: t0,
  });
  const snap0 = structuredClone(lobby0);

  assert.deepEqual(Object.keys(lobby0.invites), ["p2"]);
  assert.equal(lobby0.invites.p2.status, "pending");
  assert.equal(lobby0.invites.p2.expiresAt, t0 + 30000);
  assert.equal(lobby0.gatherDeadline, t0 + 120000);
  assert.equal(getInviteCountdownMs(lobby0, "p2", t0 + 12000), 18000);
  assert.equal(getGatherCountdownMs(lobby0, t0 + 20000), 100000);

  // Non-invited player refused
  const bad = respond(lobby0, "stranger", true, t0 + 1000);
  assert.equal(bad.lastAction.ok, false);
  assert.equal(bad.lastAction.reason, "not_invited");
  assert.equal(bad.invites.stranger, undefined);

  // Decline leaves player in crew & free roam
  const declined = respond(lobby0, "p2", false, t0 + 2000);
  assert.equal(declined.invites.p2.status, "declined");
  assert.equal(declined.invites.p2.expired, false);
  assert.equal(declined.invites.p2.leavesCrew, false);
  assert.equal(declined.lastAction.leavesCrew, false);

  // Accept on fresh lobby
  const accepted = respond(lobby0, "p2", true, t0 + 3000);
  assert.equal(accepted.invites.p2.status, "accepted");
  assert.deepEqual(getAcceptedIds(accepted), ["p1", "p2"]);
  assert.deepEqual(accepted.gpsTargets, ["p1", "p2"]);

  // Duplicate response refused
  const dup = respond(accepted, "p2", false, t0 + 4000);
  assert.equal(dup.lastAction.ok, false);
  assert.equal(dup.lastAction.reason, "already_responded");
  assert.equal(dup.invites.p2.status, "accepted");

  // Input lobby never mutated
  assert.deepEqual(lobby0, snap0);
});

// 3. Three-player invite: launch waits until ALL accepted players are inside the start circle
test("3-player lobby waits until every accepted player is inside startRadius", () => {
  const t0 = 0;
  let lobby = createMissionLobby({
    missionId: "heist-prep",
    missionName: "Dockyard Pickup",
    leaderId: "p1",
    startPos: START,
    invitedIds: ["p2", "p3"],
    shareByPlayer: { p1: 40, p2: 30, p3: 30 },
    now: t0,
  });
  lobby = respond(lobby, "p2", true, 2000);

  // Even if p1 and p2 are at start, p3 is still pending (unexpired) -> cannot launch
  lobby = updateArrival(lobby, { p1: AT_START, p2: ON_EDGE, p3: FAR_450 }, 5000);
  assert.equal(lobby.canLaunch, false);
  assert.equal(lobby.phase, "inviting");

  // p3 accepts -> roster is p1, p2, p3; p3 is far away -> cannot launch
  lobby = respond(lobby, "p3", true, 8000);
  lobby = updateArrival(lobby, { p1: AT_START, p2: ON_EDGE, p3: OUTSIDE }, 10000);
  assert.equal(lobby.canLaunch, false);
  assert.deepEqual(lobby.arrivedIds, ["p1", "p2"]);
  assert.deepEqual(lobby.missingIds, ["p3"]);

  // p3 steps inside start circle -> all 3 present -> ready to launch
  lobby = updateArrival(lobby, { p1: AT_START, p2: ON_EDGE, p3: AT_START }, 12000);
  assert.equal(lobby.canLaunch, true);
  assert.equal(lobby.phase, "ready");
  assert.deepEqual(lobby.missingIds, []);

  // If p2 drifts just outside 12 m, launch blocks again
  lobby = updateArrival(lobby, { p1: AT_START, p2: OUTSIDE, p3: AT_START }, 13000);
  assert.equal(lobby.canLaunch, false);
  assert.deepEqual(lobby.missingIds, ["p2"]);
});

// 4. 30 s auto-expiry counts as decline
test("30 s invite expiry automatically counts as decline", () => {
  const t0 = 50000;
  const lobby0 = createMissionLobby({
    missionId: "export-1",
    missionName: "Port Export",
    leaderId: "p1",
    startPos: START,
    invitedIds: ["p2", "p3"],
    shareByPlayer: { p1: 50, p2: 25, p3: 25 },
    now: t0,
  });
  let lobby = respond(lobby0, "p2", true, t0 + 1000);
  lobby = updateArrival(lobby, { p1: AT_START, p2: AT_START }, t0 + 29999);
  assert.equal(lobby.invites.p3.status, "pending");
  assert.equal(lobby.canLaunch, false);

  // Trying to accept at exact expiry boundary is refused and recorded as declined/expired
  const late = respond(lobby, "p3", true, t0 + 30000);
  assert.equal(late.lastAction.ok, false);
  assert.equal(late.lastAction.reason, "expired");
  assert.equal(late.invites.p3.status, "declined");
  assert.equal(late.invites.p3.expired, true);
  assert.equal(late.invites.p3.leavesCrew, false);
  assert.equal(late.canLaunch, true);

  // updateArrival alone also expires pending invites cleanly
  const viaArrival = updateArrival(lobby, { p1: AT_START, p2: AT_START }, t0 + 30000);
  assert.equal(viaArrival.invites.p3.status, "declined");
  assert.equal(viaArrival.invites.p3.expired, true);
  assert.equal(viaArrival.canLaunch, true);
});

// 5. Gather timer expiry -> Wait 1 min vs Start without them
test("2-min gather expiry allows leader to extendWait (+1 min) or startWithoutMissing", () => {
  const t0 = 0;
  let lobby = createMissionLobby({
    missionId: "holdup-1",
    missionName: "Corner Market",
    leaderId: "p1",
    startPos: START,
    invitedIds: ["p2", "p3"],
    shareByPlayer: { p1: 40, p2: 30, p3: 30 },
    now: t0,
  });
  lobby = respond(lobby, "p2", true, 1000);
  lobby = respond(lobby, "p3", true, 2000);
  lobby = updateArrival(lobby, { p1: AT_START, p2: AT_START, p3: FAR_450 }, 50000);
  assert.equal(lobby.gatherExpired, false);
  assert.equal(lobby.canLaunch, false);

  // Before timer expires, both actions are refused
  assert.equal(extendWait(lobby, "p1", 119999).lastAction.reason, "timer_active");
  assert.equal(startWithoutMissing(lobby, "p1", 119999).lastAction.reason, "timer_active");

  // At expiry, non-leader is refused
  lobby = updateArrival(lobby, { p1: AT_START, p2: AT_START, p3: FAR_450 }, 120000);
  assert.equal(lobby.gatherExpired, true);
  assert.equal(extendWait(lobby, "p2", 120000).lastAction.reason, "not_leader");
  assert.equal(startWithoutMissing(lobby, "p2", 120000).lastAction.reason, "not_leader");

  // Option A: Wait 1 more minute
  const snapBeforeExtend = structuredClone(lobby);
  const extended = extendWait(lobby, "p1", 120000);
  assert.equal(extended.lastAction.ok, true);
  assert.equal(extended.gatherDeadline, 180000);
  assert.equal(extended.gatherExpired, false);
  assert.equal(extended.waitExtendedCount, 1);
  assert.deepEqual(lobby, snapBeforeExtend);

  // Option B: Start without missing (drops p3, keeps p1 & p2)
  const started = startWithoutMissing(lobby, "p1", 120000);
  assert.equal(started.lastAction.ok, true);
  assert.deepEqual(started.droppedIds, ["p3"]);
  assert.deepEqual(getAcceptedIds(started), ["p1", "p2"]);
  assert.equal(started.canLaunch, true);
  assert.equal(started.phase, "ready");
});

// 6. Quick travel gating
test("quick travel requires >400 m, unwanted, not in another mission, and accepted", () => {
  assert.equal(canQuickTravel({ pos: FAR_450, wantedStars: 0, inMission: false, accepted: true }, START), true);
  assert.equal(canQuickTravel({ pos: FAR_450, wanted: false, wantedStars: 0, inMission: false, accepted: true }, START), true);

  // Refused while wanted (either wanted: true or wantedStars > 0)
  assert.equal(canQuickTravel({ pos: FAR_450, wanted: true, wantedStars: 0, inMission: false, accepted: true }, START), false);
  assert.equal(quickTravelCheck({ pos: FAR_450, wantedStars: 2, inMission: false, accepted: true }, START).reason, "wanted");

  // Refused at <= 400 m
  assert.equal(canQuickTravel({ pos: EXACT_400, wantedStars: 0, inMission: false, accepted: true }, START), false);
  assert.equal(quickTravelCheck({ pos: CLOSE_250, wantedStars: 0, inMission: false, accepted: true }, START).reason, "too_close");

  // Refused while in another mission
  assert.equal(quickTravelCheck({ pos: FAR_450, wantedStars: 0, inMission: true, accepted: true }, START).reason, "in_mission");

  // Refused if not accepted
  assert.equal(quickTravelCheck({ pos: FAR_450, wantedStars: 0, inMission: false, accepted: false }, START).reason, "not_accepted");
});

// 7. Late join rules
test("late join allowed for crew before first objective and refused after or for non-crew", () => {
  const lobby = createMissionLobby({
    missionId: "robbery-2",
    missionName: "Marina Villa",
    leaderId: "p1",
    startPos: START,
    invitedIds: ["p2"],
    shareByPlayer: { p1: 50, p2: 50 },
    now: 0,
  });

  assert.equal(canLateJoin(lobby, "p3", { isCrewMember: true, firstObjectiveDone: false }), true);
  assert.equal(canLateJoin(lobby, "p2", { isCrewMember: true, firstObjectiveDone: false }), true);
  assert.equal(lateJoinCheck(lobby, "p3", { isCrewMember: true, firstObjectiveDone: true }).reason, "objective_done");
  assert.equal(canLateJoin(lobby, "p3", { isCrewMember: true, firstObjectiveDone: true }), false);
  assert.equal(lateJoinCheck(lobby, "stranger", { isCrewMember: false, firstObjectiveDone: false }).reason, "not_crew");
  assert.equal(canLateJoin(lobby, "stranger", { isCrewMember: false, firstObjectiveDone: false }), false);
});

// 8. Design language & brand check
test("no neon, italics, coloured glows, or outside/AI brands", () => {
  const files = ["src/ui/MissionInviteCard.jsx", "src/game/missions/join.js"];
  const NEON = [/#ff4fd8/i, /#7a5cff/i, /#ff7be6/i, /255,\s*79,\s*216/, /122,\s*92,\s*255/, /WebkitBackgroundClip/, /fontStyle:\s*"italic"/, /0 0 \d+px #[0-9a-f]{3,6}/i];
  const BRANDS = [/\b(GTA|Grand Theft Auto|WWE|Rockstar|Claude|Anthropic|OpenAI|Codex|Gemini|Google)\b/i];
  for (const f of files) {
    const src = readFileSync(new URL("../" + f, import.meta.url), "utf8");
    for (const re of NEON) assert.equal(re.test(src), false, `${f} matched neon pattern ${re}`);
    for (const re of BRANDS) assert.equal(re.test(src), false, `${f} matched brand pattern ${re}`);
  }
  const ui = readFileSync(new URL("../src/ui/MissionInviteCard.jsx", import.meta.url), "utf8");
  assert.match(ui, /hudTheme\.js/);
  assert.match(ui, /btnStyle\("primary"\)/);
});

// 9. SSR check via Vite
try {
  const { createServer } = await import("vite");
  const vite = await createServer({
    configFile: false,
    logLevel: "silent",
    appType: "custom",
    server: { middlewareMode: true, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  try {
    const React = (await import("react")).default;
    const { renderToString } = await import("react-dom/server");
    const { MissionInviteCard, MissionJoinBanner } = await vite.ssrLoadModule("/src/ui/MissionInviteCard.jsx");

    // Invite card active
    const cardHtml = renderToString(React.createElement(MissionInviteCard, {
      missionName: "Harbor House",
      leaderName: "Sam",
      playerCount: 2,
      maxPlayers: 4,
      payoutAmount: 4500,
      payoutPct: 50,
      expiresInMs: 30000,
      onAccept() {},
      onDecline() {},
    }));
    assert.match(cardHtml, /Harbor House/);
    assert.match(cardHtml, /2<!-- -->\/<!-- -->4/);
    assert.match(cardHtml, /\$4,500/);
    assert.match(cardHtml, /50%/);
    assert.match(cardHtml, /30 s/);
    assert.match(cardHtml, /data-accept="1"/);
    assert.match(cardHtml, /data-decline="1"/);
    assert.equal(/data-accept="1"[^>]*disabled/.test(cardHtml), false);

    // Invite card expired disables Accept
    const expiredHtml = renderToString(React.createElement(MissionInviteCard, {
      missionName: "Harbor House",
      playerCount: 2,
      payoutAmount: 4500,
      payoutPct: 50,
      expiresInMs: 0,
    }));
    assert.match(expiredHtml, /0 s/);
    assert.match(expiredHtml, /data-accept="1"[^>]*disabled/);

    // Late-join banner before objective 1 (Quick travel enabled)
    const bannerOpen = renderToString(React.createElement(MissionJoinBanner, {
      missionName: "Marina Villa",
      playerCount: 2,
      maxPlayers: 4,
      firstObjectiveDone: false,
      canQuickTravel: true,
      distanceM: 640,
      wanted: false,
      inMission: false,
    }));
    assert.match(bannerOpen, /Marina Villa/);
    assert.match(bannerOpen, /data-join="1"/);
    assert.match(bannerOpen, /data-quick-travel="1"/);
    assert.equal(/data-quick-travel="1"[^>]*disabled/.test(bannerOpen), false);
    assert.match(bannerOpen, /640 m away/);

    // Late-join banner gated while wanted
    const bannerWanted = renderToString(React.createElement(MissionJoinBanner, {
      missionName: "Marina Villa",
      playerCount: 2,
      firstObjectiveDone: false,
      canQuickTravel: true,
      distanceM: 640,
      wanted: true,
    }));
    assert.match(bannerWanted, /data-quick-travel="1"[^>]*disabled/);
    assert.match(bannerWanted, /Clear wanted level/i);

    // Late-join banner after objective 1 hides Join
    const bannerClosed = renderToString(React.createElement(MissionJoinBanner, {
      missionName: "Marina Villa",
      playerCount: 3,
      firstObjectiveDone: true,
    }));
    assert.equal(bannerClosed.includes('data-join="1"'), false);
    assert.match(bannerClosed, /late join is closed/i);

    ok("SSR renders MissionInviteCard and MissionJoinBanner cleanly");
  } finally {
    await vite.close();
  }
} catch (e) {
  fail(`SSR check: ${e.stack || e.message}`);
}

console.log(fails ? `\n${fails} missionjoin check(s) failed` : "\nall missionjoin checks passed");
process.exit(fails ? 1 : 0);

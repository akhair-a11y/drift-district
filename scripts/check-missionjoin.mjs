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
  distXZ,
} from "../src/game/missions/join.js";
import { CREW_MISSION_RULES as CREW_RULES } from "../src/game/missions/crew-rules.js";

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

    // 37.7 / 37.8 live cards: the picker, the gather card (member and leader with the time's-up choice), the crew strip
    const { MissionCrewPicker, MissionGatherCard, MissionCrewStrip } = await vite.ssrLoadModule("/src/ui/MissionInviteCard.jsx");
    const pickHtml = renderToString(React.createElement(MissionCrewPicker, { missionName: "Linden Way", rows: [{ name: "Ann", crew: true, on: true }, { name: "Kai", crew: false, on: false }],
      youName: "Lead", shares: { Lead: 45, Ann: 55 }, cap: 3, payoutAmount: 6000 }));
    assert.match(pickHtml, /Pick your crew/); assert.match(pickHtml, /Nearby/); assert.match(pickHtml, /55%/); assert.match(pickHtml, /at least 15% each/); assert.match(pickHtml, /data-start="1"/);
    const gv = { id: "rob-linden", name: "Linden Way", leader: false, leaderName: "Lead", gathering: true, leftMs: 95000, here: 1, total: 2, pending: [], start: { name: "LINDEN WAY" },
      rows: [{ name: "Lead", status: "leader", state: "here", pct: 50 }, { name: "Me", status: "accepted", state: "in", me: true, pct: 50 }], quick: { allowed: true, dist: 640 }, choice: null };
    const gHtml = renderToString(React.createElement(MissionGatherCard, { view: gv }));
    assert.match(gHtml, /Lead&#x27;s crew|Lead's crew/); assert.match(gHtml, /1:35/); assert.match(gHtml.replace(/<!-- -->/g, ""), /1\/2 there/); assert.match(gHtml, /data-quick-travel="1"/);
    assert.equal(/data-quick-travel="1"[^>]*disabled/.test(gHtml), false);
    const lHtml = renderToString(React.createElement(MissionGatherCard, { view: { ...gv, leader: true, choice: { missing: ["Me"], canWait: true, short: false } }, onAdjust() {} }));
    assert.match(lHtml, /Start without them/); assert.match(lHtml, /Wait 1 more minute/); assert.match(lHtml, /Even split/);
    const sHtml = renderToString(React.createElement(MissionCrewStrip, { view: { ...gv, gathering: false, rows: [...gv.rows, { name: "Bo", status: "dropped", state: "out", pct: null }, { name: "Cy", status: "accepted", state: "down", pct: 25 }] } }));
    assert.match(sHtml, /Dropped/); assert.match(sHtml, /Down/);
    ok("SSR renders the crew picker, the gather card (member, leader's choice) and the crew strip");
  } finally {
    await vite.close();
  }
} catch (e) {
  fail(`SSR check: ${e.stack || e.message}`);
}

// ---------------------------------------------------------------- 37.7 live
const { gatherRoster, quickTravelSpot } = await import("../src/game/missions/join.js");
const expect = (c, m, info) => (c ? ok(m) : fail(m + (info !== undefined ? ": " + JSON.stringify(info).slice(0, 400) : "")));
const guard = async (name, fn) => { try { await fn(); } catch (e) { fail(`${name}: ${e.stack || e.message}`); } };

// 10. gatherRoster (pure): launch waits for every accepted player in the circle; a pending card blocks for its 30 s
test("gatherRoster: circle, pending invites, crew-only minimum, timer", () => {
  const crew = [{ name: "Lead", status: "leader" }, { name: "Ann", status: "accepted" }, { name: "Bo", status: "invited" }, { name: "Cy", status: "declined" }];
  const pos = { lead: AT_START, ann: FAR_450 };
  let r = gatherRoster({ crew, positions: pos, startPos: START, nowMs: 10_000, startedAt: 0, gatherUntil: 120_000 });
  assert.deepEqual([r.accepted, r.here, r.missing, r.pending], [["Lead", "Ann"], ["Lead"], ["Ann"], ["Bo"]]);
  assert.equal(r.canLaunch, false); assert.equal(r.timeUp, false); assert.equal(r.leftMs, 110_000);
  r = gatherRoster({ crew, positions: { ...pos, ann: ON_EDGE }, startPos: START, nowMs: 10_000, startedAt: 0, gatherUntil: 120_000 });
  assert.equal(r.canLaunch, false, "Bo's card is still up");
  r = gatherRoster({ crew, positions: { ...pos, ann: ON_EDGE }, startPos: START, nowMs: 40_000, startedAt: 0, gatherUntil: 120_000 });
  assert.equal(r.canLaunch, true, "everyone accepted is in the circle and Bo's card ran out");
  r = gatherRoster({ crew, positions: { ...pos, ann: OUTSIDE }, startPos: START, nowMs: 130_000, startedAt: 0, gatherUntil: 120_000 });
  assert.equal(r.timeUp, true); assert.deepEqual(r.missing, ["Ann"]);
  r = gatherRoster({ crew: [{ name: "Lead", status: "leader" }], positions: pos, startPos: START, nowMs: 40_000, startedAt: 0, gatherUntil: 120_000, crewMin: 2 });
  assert.equal(r.short, true); assert.equal(r.canLaunch, false, "a crew-only job doesn't launch with too few");
  const a = quickTravelSpot(START, "Ann"), b = quickTravelSpot(START, "Bo");
  assert.ok(distXZ(a, START) <= INVITE_CONSTANTS.startRadius && distXZ(b, START) <= INVITE_CONSTANTS.startRadius && distXZ(a, b) > 0.5, "quick travel lands inside the circle, a spot per name");
});

// 11. The real World: invites to chosen players only, the gather deadline, wait / start without, late join, replay
const { makeWorld } = await import("./worker-harness.mjs");
const { allMissions } = await import("../src/game/missions/catalogue.js");
const { minRepOf } = await import("../src/game/missions/contacts.js");
const W = await makeWorld();
const { call, raw, db, clock } = W;
const JOBS = allMissions().filter((d) => !d.test && d.crew.max >= 3 && minRepOf(d) <= 1 && !d.requires && !d.heist && !d.crewOnly);
const uid = (n) => db.prepare("SELECT id FROM users WHERE name = ?").get(n).id;
const mst = (n, ref) => (db.prepare("SELECT status FROM mission_members WHERE ref = ? AND user_id = ?").get(ref, uid(n)) || {}).status;
const mrow = (ref) => db.prepare("SELECT * FROM missions WHERE ref = ?").get(ref);
const tok = {};
await guard("World: the crew flow", async () => {
  for (const n of ["Mj_Lead", "Mj_Ann", "Mj_Bo", "Mj_Cy"]) tok[n] = (await call("/api/signup", { name: n, password: "long enough 7" })).token;
  const d = JOBS[0];
  const m = await call("/api/mission/start", { token: tok.Mj_Lead, id: d.id, crew: ["Mj_Ann", "Mj_Bo"], gather: true });
  expect(m.ok && m.gatherUntil === clock.t + INVITE_CONSTANTS.gatherMs && mrow(m.ref).launched === null, "a crew start (gather) holds a 2-minute gather deadline on the server", m);
  const cy = await call("/api/mission/status", { token: tok.Mj_Cy });
  const ann = await call("/api/mission/status", { token: tok.Mj_Ann });
  expect(!cy.invites.length && ann.invites.some((v) => v.ref === m.ref && v.gatherUntil === m.gatherUntil), "only the chosen players get the invite (with the gather deadline)");
  const early = await call("/api/mission/finish", { token: tok.Mj_Lead, mtoken: m.mtoken, result: { loot: 0 } });
  expect(!early.ok && early.gathering, "nothing finishes while the crew is still gathering", early);
  expect((await call("/api/mission/accept", { token: tok.Mj_Ann, ref: m.ref, accept: true })).ok, "Ann accepts");
  expect((await call("/api/mission/accept", { token: tok.Mj_Bo, ref: m.ref, accept: false })).ok, "Bo declines (stays free)");
  const w0 = await call("/api/mission/wait", { token: tok.Mj_Lead, mtoken: m.mtoken });
  const s0 = await call("/api/mission/launch", { token: tok.Mj_Lead, mtoken: m.mtoken, without: ["Mj_Ann"] });
  expect(!w0.ok && !s0.ok && mrow(m.ref).gather_until === m.gatherUntil, "wait and start-without are refused while the timer runs", { w0, s0 });
  const notLead = await call("/api/mission/launch", { token: tok.Mj_Ann, mtoken: m.mtoken });
  expect(!notLead.ok, "only the leader launches");
  clock.t = m.gatherUntil + 1000;
  let waits = 0;
  for (let i = 0; i < 5; i++) {
    const w = await call("/api/mission/wait", { token: tok.Mj_Lead, mtoken: m.mtoken });
    if (!w.ok) break;
    waits++;
    clock.t = w.gatherUntil + 1000;
  }
  expect(waits === INVITE_CONSTANTS.maxWaits && mrow(m.ref).waits === INVITE_CONSTANTS.maxWaits, `wait 1 more minute, at most ${INVITE_CONSTANTS.maxWaits} times`, waits);
  const wrong = await call("/api/mission/launch", { token: tok.Mj_Lead, mtoken: m.mtoken, without: ["Mj_Bo"] });
  expect(!wrong.ok, "start without: only accepted players can be left behind");
  const go = await call("/api/mission/launch", { token: tok.Mj_Lead, mtoken: m.mtoken, without: ["mj_ann"] });
  expect(go.ok && mst("Mj_Ann", m.ref) === "missed" && mrow(m.ref).started === clock.t && mrow(m.ref).gather_until === null, "start without them: Ann missed the start; the job's clock starts now", go);
  const replay = await call("/api/mission/launch", { token: tok.Mj_Lead, mtoken: m.mtoken });
  expect(!replay.ok, "a second launch is refused");
  const j = await call("/api/mission/ping", { token: tok.Mj_Bo });
  expect(j.joinable.some((x) => x.ref === m.ref) && (await call("/api/mission/ping", { token: tok.Mj_Ann })).joinable.some((x) => x.ref === m.ref), "Bo (declined) and Ann (missed) see the Join card");
  const lateBo = await call("/api/mission/accept", { token: tok.Mj_Bo, ref: m.ref, accept: true });
  expect(lateBo.ok && lateBo.late && mst("Mj_Bo", m.ref) === "accepted", "late join before the first objective", lateBo);
  expect((await call("/api/mission/progress", { token: tok.Mj_Lead, mtoken: m.mtoken })).ok, "the leader's game: first objective done");
  const lateAnn = await call("/api/mission/accept", { token: tok.Mj_Ann, ref: m.ref, accept: true });
  expect(!lateAnn.ok && lateAnn.closed && mst("Mj_Ann", m.ref) === "missed", "late join refused after the first objective", lateAnn);
  const more = await call("/api/mission/invite", { token: tok.Mj_Lead, mtoken: m.mtoken, crew: ["Mj_Cy"] });
  expect(!more.ok, "no new invites after the first objective");
  clock.t += Math.max(1, d.limits.minTime) * 1000;
  const fin = await call("/api/mission/finish", { token: tok.Mj_Lead, mtoken: m.mtoken, result: { loot: 0 } });
  expect(fin.ok && fin.shares.Mj_Bo > 0 && fin.shares.Mj_Ann === undefined && fin.shares.Mj_Lead + fin.shares.Mj_Bo === fin.total, "pays the leader and the late joiner; nothing for the one who missed it", fin);
  const twice = await call("/api/mission/finish", { token: tok.Mj_Lead, mtoken: m.mtoken, result: { loot: 0 } });
  const led = db.prepare("SELECT COUNT(*) AS n FROM ledger WHERE source LIKE ?").get(`mission:${m.ref}:%`).n;
  expect(!twice.ok && led === 2, "a replayed finish pays nothing more", { twice, led });
  // invite more (chosen, or anyone nearby) while gathering; the changed roster puts a custom split back to even
  const d2 = JOBS[1];
  const m2 = await call("/api/mission/start", { token: tok.Mj_Lead, id: d2.id, crew: ["Mj_Ann"], gather: true, split: { Mj_Lead: 70, Mj_Ann: 30 } });
  expect(m2.ok && mrow(m2.ref).split, "a start with a split");
  const add = await call("/api/mission/invite", { token: tok.Mj_Lead, mtoken: m2.mtoken, crew: ["Mj_Cy"] });
  expect(add.ok && add.splitReset && mst("Mj_Cy", m2.ref) === "invited" && !mrow(m2.ref).split, "inviting another player: invited, the split back to even", add);
  const solo = await call("/api/mission/fail", { token: tok.Mj_Lead, mtoken: m2.mtoken });
  expect(solo.ok, "the leader calls it off");
  // a start without gather (the minigame bridge) is under way at once, as before
  const m3 = await call("/api/mission/start", { token: tok.Mj_Cy, id: JOBS[2].id, crew: ["Mj_Bo"] });
  expect(m3.ok && m3.gatherUntil === undefined && mrow(m3.ref).launched === mrow(m3.ref).started && mrow(m3.ref).watch === 0, "a start without gather is under way at once (no presence rule)");
  await call("/api/mission/fail", { token: tok.Mj_Cy, mtoken: m3.mtoken });
});

// 12. The game (headless, real game code against the World): the invite card, the gather tracker and route, quick
// travel (refused while wanted or close), the Join card, the leader's picker, launch only with everyone in the
// circle, Wait / Start without when the timer runs out, the 30 s revive window on a crew job
await guard("game: the crew flow in the browser", async () => {
  const { bootGame } = await import("./headless.mjs");
  const mods = await bootGame();
  const store = {};
  globalThis.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
  const ACC = await import("../src/game/account.js");
  const MI = await import("../src/game/mission-invites.js");
  const ENG = await import("../src/game/missions/engine.js");
  const ON = await import("../src/game/23-online.js");
  const SC = await import("../src/game/00-scene.js");
  const AP = await import("../src/game/activity-places.js");
  const O = await import("../src/game/objectives.js");
  const CR = await import("../src/game/crew-rescue.js");
  const P = mods["05"], LW = mods["11"], S = mods["35"], C = mods["18"];
  const me = P.player;
  mods["07"].traffic.length = 0; mods["08"].peds.length = 0;
  const fetchFake = async (url, o) => {
    const p = String(url).replace(/^https?:\/\/[^/]+/, "");
    const res = await raw(p, o && o.body ? JSON.parse(o.body) : undefined);
    return { status: res.status, text: async () => res.text, json: async () => res.json };
  };
  globalThis.fetch = fetchFake;
  const mem = new Map();
  ACC.configure({ fetch: fetchFake, storage: { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) } });
  const settle = async () => { for (let i = 0; i < 40; i++) await new Promise((r) => setTimeout(r, 0)); };
  let t = 0;
  const step = (k = 1) => { for (let i = 0; i < k; i++) { t += 1 / 60; C.pl.hp = Math.max(C.pl.hp, 50); S.step(1 / 60, t); } };
  const poll = async (n = 3) => { for (let i = 0; i < n; i++) { step(Math.ceil(MI.MI_CFG.pollS * 60) + 2); await settle(); } };
  const standAt = (x, z) => { P.session.mode = "foot"; me.air = null; me.down = 0; me.climb = null; me.tumble = null; me.pos.set(x, 0, z); me.vel.set(0, 0, 0); };
  const su = await ACC.signUp("Mj_Me", "long enough 8");
  if (!su || !su.ok) throw new Error("sign up: " + JSON.stringify(su));
  SC.net.state = "on"; SC.net.id = "me";
  const realActive = ON.crew.active, realSnap = ON.crew.snapshot;
  ON.crew.active = () => true;
  ON.crew.snapshot = () => ({ members: ["me", "p9"], incoming: [], outgoing: [] });
  const startOf = (d) => AP.place(d.steps[0].place);
  (await import("../src/game/missions/robbery.js")).registerRobbery();   // the houses and their start places (minigames.js does this in the game)
  const GJ = JOBS.slice(3).filter((d) => startOf(d));
  if (GJ.length < 4) throw new Error("four crew jobs with a start place: " + GJ.length);
  try {
    // a. a member: the invite card, then the gather tracker and its route
    const d = GJ[0];
    const st = startOf(d);
    standAt(st.x + 600, st.z);
    MI.resetInvites();
    const m = await call("/api/mission/start", { token: tok.Mj_Lead, id: d.id, crew: ["Mj_Me"], gather: true });
    await poll(3);
    expect(MI.MI.card && MI.MI.card.ref === m.ref && MI.MI.card.gather, "the member's game shows the invite card", MI.MI.card);
    expect(MI.inviteKey("Enter"), "ENTER accepts"); await settle(); await poll(1);
    const v = MI.jobView();
    expect(v && v.gathering && !v.leader && v.total === 2 && v.leftMs > 60000, "the gather view: leader and me, the timer", v && { g: v.gathering, total: v.total, left: v.leftMs });
    const os = O.objState();
    expect(os.on && os.id === "crew:" + m.ref && /Meet the crew/.test(os.steps[0].text) && os.target && Math.hypot(os.target[0] - st.x, os.target[1] - st.z) < 1 && os.timer > 60,
      "the tracker: Meet the crew at the start, its yellow route target and the timer", { id: os.id, step: os.steps[0], target: os.target, timer: os.timer });
    expect(/AT THE START/.test(os.subtitle), "the tracker's subtitle has the crew count", os.subtitle);
    // quick travel
    LW.law.stars = 2;
    expect(MI.quickTravel(true).reason === "wanted" && !MI.inviteKey("Enter"), "quick travel refused while wanted");
    LW.law.stars = 0;
    standAt(st.x + 100, st.z);
    expect(MI.quickTravel(true).reason === "too_close", "quick travel refused within 400 m");
    standAt(st.x + 600, st.z);
    expect(MI.quickTravel(true).allowed && MI.inviteKey("Enter"), "ENTER: quick travel from 600 m away");
    step(60);
    expect(Math.hypot(me.pos.x - st.x, me.pos.z - st.z) <= INVITE_CONSTANTS.startRadius && !MI.MI.fade, "after the fade you're in the start circle", { x: me.pos.x, z: me.pos.z, st });
    expect(Math.abs(CR.rescueWindow() - CREW_RULES.reviveWindowMs / 1000) < 1e-9, "on a crew job the revive window is 30 s", CR.rescueWindow());
    // the leader sets off: no more quick travel, the tracker says to join the leader
    await call("/api/mission/launch", { token: tok.Mj_Lead, mtoken: m.mtoken });
    await poll(2);
    const v2 = MI.jobView();
    expect(v2 && !v2.gathering && MI.quickTravel(true).reason === "launched" && /Join Mj_Lead/.test(O.objState().steps[0].text), "after the launch: quick travel closed, 'Join the leader' on the tracker", v2 && O.objState().steps[0]);
    await call("/api/mission/fail", { token: tok.Mj_Lead, mtoken: m.mtoken });
    await poll(2);
    expect(!MI.jobView() && !O.objActive("crew:" + m.ref) && CR.rescueWindow() === 20, "the job ends: the tracker goes, the revive window is back to 20 s");

    // b. the Join card: decline the card, then join late from the Join card
    const d5 = GJ[1];
    const m5 = await call("/api/mission/start", { token: tok.Mj_Ann, id: d5.id, crew: ["Mj_Me"], gather: true });
    await poll(3);
    expect(MI.MI.card && MI.MI.card.ref === m5.ref && MI.inviteKey("Backspace"), "BACKSPACE declines the invite"); await settle();
    await poll(2);
    expect(MI.MI.join && MI.MI.join.ref === m5.ref, "the Join card comes up (late join open)", MI.MI.join);
    expect(MI.inviteKey("Enter"), "ENTER joins"); await settle();
    expect(mst("Mj_Me", m5.ref) === "accepted", "the server has me on the job (late)");
    await call("/api/mission/fail", { token: tok.Mj_Ann, mtoken: m5.mtoken });
    await poll(1);

    // c. the leader: the picker, the split, launch only once everyone is in the circle
    const d6 = GJ[2];
    const s6 = startOf(d6);
    // Ann in the room (the crew's roster reads the room's names) and where her game says she is (the peers' poses)
    const pal = { id: "p9", name: "Mj_Ann", st: { p: [s6.x + 300, 0, s6.z] } };
    SC.net.peers.set("p9", { name: "Mj_Ann" });
    MI.configureInvites({ peers: () => [pal] });
    MI.resetInvites();
    const pk = await MI.crewStart(d6.id);
    expect(pk.picking && MI.MI.pick && MI.MI.pick.rows.some((r) => r.name === "Mj_Ann" && r.on && r.crew), "the board's start opens the crew picker (the crew ticked)", MI.MI.pick);
    MI.pickAdjust("Mj_Ann", 5);
    expect(MI.pickSplit().Mj_Ann === 55 && MI.pickSplit().Mj_Me === 45, "the leader moves 5% to Ann", MI.pickSplit());
    for (let i = 0; i < 12; i++) MI.pickAdjust("Mj_Ann", 5);
    expect(MI.pickSplit().Mj_Me === 15 && MI.pickSplit().Mj_Ann === 85, "never under 15% for anyone", MI.pickSplit());
    for (let i = 0; i < 8; i++) MI.pickAdjust("Mj_Ann", -5);
    const want = MI.pickSplit();
    const r6 = await MI.pickConfirm(); await settle();
    const row6 = r6 && r6.ref ? mrow(r6.ref) : null;
    expect(r6 && r6.ok && row6 && row6.gather_until && JSON.parse(row6.split).Mj_Ann === want.Mj_Ann, "Start: reserved with Ann invited, the split on the server, gathering", { r6, split: row6 && row6.split, want });
    await call("/api/mission/accept", { token: tok.Mj_Ann, ref: r6.ref, accept: true });
    standAt(s6.x, s6.z);
    await poll(3);
    expect(mrow(r6.ref).gather_until !== null && ENG.missions.current().gathering, "Ann 300 m away: no launch yet", MI.jobView() && MI.jobView().missing);
    expect(/AT THE START/.test(O.objState().subtitle) && O.objState().steps[0].have === 1 && O.objState().steps[0].count === 2, "the leader's tracker: 1/2 at the start", O.objState().steps[0]);
    pal.st.p = [s6.x + 3, 0, s6.z];
    await poll(2);
    expect(mrow(r6.ref).gather_until === null && mrow(r6.ref).launched && !ENG.missions.current().gathering, "Ann in the circle: the leader's game launches the job", mrow(r6.ref));
    await ENG.missions.fail("quit");
    await settle();

    // d. the timer runs out: Wait 1 more minute, then Start without them
    const d7 = GJ[3];
    const s7 = startOf(d7);
    pal.st.p = [s7.x + 300, 0, s7.z];
    const r7 = await MI.crewStart(d7.id, { crew: ["Mj_Ann"] });
    await call("/api/mission/accept", { token: tok.Mj_Ann, ref: r7.ref, accept: true });
    standAt(s7.x, s7.z);
    await poll(2);
    expect(!MI.MI.choice && mrow(r7.ref).gather_until, "still gathering with time left");
    // (Ann's game pings while she's away from the start, as every member's does: the server keeps her in)
    const annPing = () => call("/api/mission/ping", { token: tok.Mj_Ann });
    const until = async (at) => { while (clock.t + 50000 < at) { clock.t += 50000; await annPing(); } clock.t = at; await annPing(); };
    await until(mrow(r7.ref).gather_until + 500);
    await poll(2);
    expect(MI.MI.choice && MI.MI.choice.missing.join() === "Mj_Ann" && MI.MI.choice.canWait, "time's up: the leader's choice (Ann missing)", MI.MI.choice);
    expect(MI.inviteKey("Backspace"), "BACKSPACE: wait 1 more minute"); await settle(); await poll(1);
    expect(mrow(r7.ref).waits === 1 && !MI.MI.choice, "one more minute on the server");
    await until(mrow(r7.ref).gather_until + 500);
    await poll(2);
    expect(MI.MI.choice && MI.inviteKey("Enter"), "ENTER: start without them"); await settle();
    expect(mst("Mj_Ann", r7.ref) === "missed" && mrow(r7.ref).launched, "Ann missed the start; the job is under way", mrow(r7.ref));
    const annJoin = await call("/api/mission/ping", { token: tok.Mj_Ann });
    expect(annJoin.joinable.some((x) => x.ref === r7.ref), "Ann gets the Join card (late join until the first objective)");
    await ENG.missions.fail("quit");
    await settle();
  } finally {
    ON.crew.active = realActive; ON.crew.snapshot = realSnap; SC.net.peers.delete("p9"); SC.net.state = "off";
    MI.configureInvites({ peers: () => [...SC.net.peers.values()] }); MI.resetInvites();
  }
});

console.log(fails ? `\n${fails} missionjoin check(s) failed` : "\nall missionjoin checks passed");
process.exit(fails ? 1 : 0);

// Online plan 37.1: the mission engine. One engine runs every mission from its data (src/game/missions/catalogue.js,
// format in format.md). It rides on the activity manager's frame (activity.js onActivityTick), so a mission steps
// in the same place minigames do, and it won't start while a minigame is running for you.
//
// Lifecycle (like an activity's lobby -> run -> results): idle -> starting (asking the server) -> run (steps in
// order) -> finishing (waits for the minimum time, then sends the result) -> done | failed.
//
// The server decides money (worker/missions.js): start reserves the job and returns a mission token (kept here, in
// memory and in localStorage for a reload inside the 2-minute hold); finish sends the token with what happened
// (loot, bonus flags, cheats on); the server checks it and pays each crew member once. Nothing here pays anyone.
// Guests: missions run for fun with no server call and no money (finish says "No pay as a guest").
// Cheats: if the cheat was on at any point during the mission, finish sends cheats: true and the server pays nothing.
//
// For later parts:
//  - 37.6 job menu: missionList() gives the rows JobMenu.jsx takes (status ready | cooldown (until, seconds) |
//    active | locked; 38.7: a heist finale before its preps is locked, "Do the prep jobs first: n/m done"), refresh()
//    asks the server for fresh status, start(id) is its reserve().
//  - 37.7 join.js: start(id, { crew: getAcceptedIds(lobby) mapped to account names, split: lobby.shareByPlayer })
//    once the lobby can launch; crew members answer the server's invite with acceptInvite(ref, true|false) (their
//    invites come in status().invites); current().firstObjectiveDone feeds lateJoinCheck().
//  - 37.8 crew-rules.js: the server already uses its split and crew bonus; the browser keeps its revive and
//    disconnect state on current().crew (names) with createCrewMissionState.
//  - 41.7 sea-chain.js: createSeaHeistChain({ token: current().mtoken, crewIds: current().crew, ... }); its
//    computeFinalPayout is display only: finish with addLoot(extraLootValue) and setFlag("scouted"); the server pays.
//  - 37.2 contacts (contacts.js): rows carry contact and minRep; the server's status gives rep per contact (rep()),
//    gated jobs come back "locked" ("Rep 3 with ..."); a level-up seen on a refresh queues a call (takeCalls()).
//  - 37.3+ mission kinds: registerStepKind(kind, { begin(ctx), tick(ctx, dt) -> true when the step is done }), and
//    game code calls signal(name) for "signal" steps, addLoot($) and setFlag(flag).
//  - 37.5 minigames as jobs (data/existing.js): a "minigame" step is the whole minigame. createMinigameBridge (the
//    bottom of this file) ties the activity manager's runs to it: start reserves (or picks up a job taken on the
//    board), a win reports loot and signals the step, a loss fails it; crew members accept the leader's invite.
import { STEP_KINDS, allMissions, crewOnlyOf, missionById, missionByMinigame, missionDefaulted, missionObjectives } from "./catalogue.js";
import { callsFor, contactName, levelsOf, minRepOf, repNeedText } from "./contacts.js";
import { actBusy, onActivityTick, setMissionBridge } from "../activity.js";
import { place } from "../activity-places.js";
import { net } from "../00-scene.js";
import { sessionToken } from "../account.js";
import { car } from "../04-vehicles.js";
import { player, session } from "../05-player.js";
import { flash } from "../14-law-loop.js";
import { CREW_MISSION_RULES } from "./crew-rules.js";   // crew-mg: the lead hand-over's timing
import { god } from "../18-combat-core.js";
import { passiveOn } from "../passive.js";   // 40.2: no jobs while passive (the server refuses them too)
import { objActive, objBegin, objEnd, objPaid, objStep, objTarget, objTargetNow, onObjIdle, registerObjSource } from "../objectives.js";   // 40.6: the objective tracker

export const MISSION_PHASES = Object.freeze(["idle", "starting", "run", "finishing", "done", "failed"]);
const STASH = "dd_mission";
const SEEN = "dd_rep_seen";   // 37.2: the reputation levels this browser last showed, per account name (for calls)

// step kinds: each { begin(ctx), tick(ctx, dt) -> true when done }; ctx = { step, mission, deps, t (seconds in step) }
const KINDS = new Map();
export function registerStepKind(kind, impl) { KINDS.set(kind, impl); STEP_KINDS.add(kind); }
registerStepKind("goto", {   // reach a place (an activity-places.js id, or { at: [x, z], r })
  tick(ctx) {
    const s = ctx.step, p = s.place ? ctx.deps.placeOf(s.place) : s.at ? { x: s.at[0], z: s.at[1], r: s.r || 6 } : null;
    const f = ctx.deps.focus();
    if (!p || !f) return false;
    return Math.hypot(f.x - p.x, f.z - p.z) <= (s.r || p.r || 6);
  },
});
registerStepKind("hold", { tick: (ctx) => ctx.t >= (ctx.step.seconds || 0) });   // wait (a timed hack, a hold-out)
registerStepKind("signal", { tick: (ctx) => ctx.signalled });                       // game code calls signal(name)
// 37.5: a whole minigame ({ kind: "minigame", name: <activity id>, place }); taken on the board, the GPS shows the
// way to its start; done when the minigame bridge signals a win (signal(name))
registerStepKind("minigame", {
  begin(ctx) { if (!ctx.state.fromActivity && ctx.step.place) ctx.deps.guide(ctx.step); },
  tick: (ctx) => ctx.signalled,
});

const msg = (r, fallback) => (r && typeof r.error === "string" ? r.error : fallback);

// deps: post(path, body) -> Promise<json>, token() -> session token or null (guest), focus() -> { x, z },
// placeOf(id) -> { x, z, r } | null, blocked() -> reason string | null, cheats() -> bool, wall() -> ms,
// flash(text, color), storage { getItem, setItem, removeItem } | null, guide(step) shows the way to a step's place,
// track: 40.6's objective tracker hooks { begin(def, state), step(def, i), end(def, { pass, reason, payout, guest }) } | null
export function createMissionEngine(deps) {
  const D = { post: async () => ({ ok: false, offline: true }), token: () => null, focus: () => null, placeOf: () => null,
    blocked: () => null, cheats: () => false, wall: () => Date.now(), flash: () => {}, storage: null, guide: () => {}, track: null, ...deps };
  const track = (k, ...a) => { const T = D.track; if (T && T[k]) { try { T[k](...a); } catch (e) { console.error(e); } } };
  let cur = null;          // the running mission
  let server = null;       // last /api/mission/status answer, and the wall clock when it came: { ..., at }
  let busy = false;
  let calls = [];          // 37.2: contact calls waiting to be shown (takeCalls)
  let seenMem = {};        // the same as SEEN when there's no storage
  const subs = new Set();
  const changed = () => { const s = current(); for (const f of subs) { try { f(s); } catch { /* the listener's problem */ } } };
  const serverNow = () => (server ? server.now + (D.wall() - server.at) : D.wall());
  const stash = (v) => { try { if (v) D.storage?.setItem(STASH, JSON.stringify(v)); else D.storage?.removeItem(STASH); } catch { /* no storage */ } };
  const unstash = () => { try { return JSON.parse(D.storage?.getItem(STASH) || "null"); } catch { return null; } };

  function current() {
    if (!cur) return null;
    const s = cur.def.steps[cur.step];
    return { id: cur.def.id, name: cur.def.name, phase: cur.phase, guest: cur.guest, ref: cur.ref, mtoken: cur.mtoken,
      crew: cur.crew.slice(), step: cur.step, steps: cur.def.steps.length, text: s ? s.text || "" : "", elapsed: cur.elapsed,
      timeLeft: Math.max(0, cur.def.limits.maxTime - cur.elapsed), loot: cur.loot, flags: [...cur.flags], cheated: cur.cheated,
      firstObjectiveDone: cur.step > 0 || cur.phase === "finishing" || cur.phase === "done" || !!cur.firstDone, result: cur.result, error: cur.error,
      gathering: !!cur.gathering, gatherUntil: cur.gatherUntil || null };
  }

  // fresh status from the server (signed in only); keeps the cooldowns, XP, invites and a running job
  async function refresh() {
    const token = D.token();
    if (!token) { server = null; return null; }
    const r = await D.post("/api/mission/status", { token });
    if (r && r.ok) { server = { ...r, at: D.wall() }; noteRep(r); resume(); changed(); }
    return r;
  }

  // 37.2: compare the server's reputation levels with the ones this browser last saw for this account; a level that
  // went up queues its contact's call. The first look on a browser only remembers (no calls for old level-ups).
  function noteRep(r) {
    if (!r.rep || typeof r.name !== "string") return;
    const now = levelsOf(Object.fromEntries(Object.entries(r.rep).map(([k, v]) => [k, (v && v.xp) || 0])));
    let all = seenMem;
    try { const j = D.storage && JSON.parse(D.storage.getItem(SEEN) || "null"); if (j && typeof j === "object") all = j; } catch { /* no storage */ }
    const key = r.name.toLowerCase(), prev = all[key];
    if (prev && typeof prev === "object") {
      const listed = new Set((r.missions || []).map((m) => m.id));
      for (const c of callsFor(prev, now, (d) => listed.has(d.id))) calls.push(c);
    }
    all = { ...all, [key]: prev ? Object.fromEntries(Object.keys(now).map((k) => [k, Math.max(now[k], prev[k] || 1)])) : now };
    seenMem = all;
    try { D.storage?.setItem(SEEN, JSON.stringify(all)); } catch { /* no storage */ }
  }
  function takeCalls() { const c = calls; calls = []; return c; }
  // reputation per contact from the last status ({ fixer: { level, xp, floor, next }, ... }), null for guests
  const rep = () => (server && server.rep) || null;

  // rows for the 37.6 job menu (JobMenu.jsx fields); test missions only when asked (or when the server lists them)
  function missionList({ includeTest = false } = {}) {
    const now = serverNow();
    const listed = server ? new Map(server.missions.map((m) => [m.id, m])) : null;
    // signed in: what the server lists (test jobs only on a dev world); guests: every real job; includeTest adds test jobs
    const shown = (d) => (includeTest && d.test) || (listed ? listed.has(d.id) : !d.test);
    return allMissions().filter(shown).map((d) => {
      const s = listed && listed.get(d.id);
      let status = "ready", until;
      if (cur && cur.def.id === d.id && cur.phase !== "done" && cur.phase !== "failed") status = "active";
      else if (cur && cur.phase !== "done" && cur.phase !== "failed") status = "locked";
      else if (s && s.status === "active") status = "active";
      else if ((s && s.status === "locked") || (!listed && minRepOf(d) > 1)) status = "rep";   // 37.2: reputation too low (guests: level 1)
      else if (s && s.status === "taken") status = "taken";   // 37.3: another crew holds this house now
      else if (s && s.status === "cooldown" && s.until > now) { status = "cooldown"; until = s.until; }
      else if (s && s.prep && Array.isArray(s.prep.missing) && s.prep.missing.length) status = "prep";   // 38.7: a heist finale before its preps
      const unlock = status === "rep" ? (listed ? repNeedText(d) : "Sign in: " + repNeedText(d)) : status === "locked" ? "Finish your current job first"
        : status === "taken" ? "Another crew is on this job"
          : status === "prep" ? `Do the prep jobs first: ${s.prep.done.length}/${s.prep.of} done` : undefined;
      return { id: d.id, name: d.name, description: d.description, contact: d.contact, contactName: contactName(d.contact), minRep: minRepOf(d),
        tab: d.tab, group: d.group, risk: d.risk, tags: d.tags.slice(), payout: d.payout.max, payoutMin: d.payout.min, xp: d.xp,
        crew: d.crew.min === d.crew.max ? String(d.crew.min) : `${d.crew.min}-${d.crew.max}`, crewOnly: crewOnlyOf(d),
        test: d.test, status: status === "rep" || status === "taken" || status === "prep" ? "locked" : status, until, cooldownSec: until ? Math.ceil((until - now) / 1000) : 0, unlock };
    });
  }

  function begin(def, extra) {
    cur = { def, phase: "run", step: 0, stepT: 0, signalled: false, elapsed: 0, loot: 0, flags: new Set(), cheated: !!D.cheats(),
      guest: true, ref: null, mtoken: null, crew: [], result: null, error: null, ...extra };
    enterStep();
    if (!cur.fromActivity) D.flash(def.name.toUpperCase(), "#ffd34d", 2);   // (a minigame shows its own name)
    track("begin", def, cur);   // 40.6 (a minigame's run already shows its own steps; the tracker only notes the job)
    changed();
  }
  function enterStep() {
    cur.stepT = 0; cur.signalled = false;
    const s = cur.def.steps[cur.step];
    const k = s && KINDS.get(s.kind);
    if (k && k.begin) k.begin(ctx());
  }
  const ctx = () => ({ step: cur.def.steps[cur.step], mission: cur.def, deps: D, t: cur.stepT, signalled: cur.signalled, state: cur });

  // reserve and start; opts.crew: account names (the leader is added by the server), opts.split: { name: pct };
  // 37.5: opts.fromActivity (the minigame bridge: its own minigame is the one running), opts.cheated (the cheat was on
  // when the minigame started; activities switch it off while they run)
  async function start(id, opts = {}) {
    if (busy || (cur && (cur.phase === "starting" || cur.phase === "run" || cur.phase === "finishing"))) return { ok: false, error: "You're already on a job." };
    const def = missionById(id);
    if (!def) return { ok: false, error: "No such job." };
    const fromActivity = !!(opts.fromActivity && def.minigame);
    const why = fromActivity ? null : D.blocked();
    if (why) return { ok: false, error: why };
    const extra0 = { fromActivity, cheated: !!opts.cheated || !!D.cheats() };
    const token = D.token();
    const crew = Array.isArray(opts.crew) ? opts.crew.filter((n) => typeof n === "string") : [];
    if (!token) {   // guest: for fun only, solo, no server, no money
      if (crewOnlyOf(def)) return { ok: false, error: "Sign in to play crew jobs." };
      if (minRepOf(def) > 1) return { ok: false, error: "Sign in to earn reputation for this job." };   // 37.2: guests stay at level 1
      begin(def, { ...extra0, guest: true, crew: ["YOU"] });
      return { ok: true, guest: true };
    }
    busy = true;
    cur = null;
    try {
      const r = await D.post("/api/mission/start", { token, id, crew, split: opts.split || undefined, gather: opts.gather === true || undefined });
      if (!r || !r.ok) return { ok: false, error: msg(r, "Couldn't start the job."), ...(r && r.cooldownUntil ? { cooldownUntil: r.cooldownUntil } : {}) };
      // 37.7: the crew flow holds the job while the crew meets at the start (the clock starts at launch)
      begin(def, { ...extra0, guest: false, ref: r.ref, mtoken: r.mtoken, crew: r.crew.map((c) => c.name), gathering: Number.isFinite(r.gatherUntil), gatherUntil: r.gatherUntil || null });
      stash({ ref: r.ref, mtoken: r.mtoken, id: def.id, step: 0 });
      await refresh();
      return { ok: true, ref: r.ref };
    } finally { busy = false; }
  }

  // a running job the server still holds for me after a reload (inside its 2-minute hold): pick it back up
  function resume() {
    const a = server && server.active;
    if (cur || !a || !a.leader) return false;
    const s = unstash(), def = missionById(a.id);
    if (!s || s.ref !== a.ref || !def) return false;
    begin(def, { guest: false, ref: a.ref, mtoken: s.mtoken, crew: a.crew.filter((c) => c.status === "leader" || c.status === "accepted").map((c) => c.name),
      step: Math.min(def.steps.length - 1, Math.max(0, s.step | 0)), elapsed: a.gathering ? 0 : Math.max(0, (server.now - a.started) / 1000),
      gathering: !!a.gathering, gatherUntil: a.gatherUntil || null, firstDone: !!a.firstDone });
    return true;
  }

  async function acceptInvite(ref, accept = true) {
    const token = D.token();
    if (!token) return { ok: false, error: "Sign in to join a job." };
    const r = await D.post("/api/mission/accept", { token, ref, accept: !!accept });
    await refresh();
    return r || { ok: false, error: "Couldn't answer the invite." };
  }

  function stepDone() {
    cur.step++;
    if (cur.mtoken) stash({ ref: cur.ref, mtoken: cur.mtoken, id: cur.def.id, step: cur.step });
    track("step", cur.def, cur.step);   // 40.6: tick it on the tracker
    if (cur.step >= cur.def.steps.length) { cur.phase = "finishing"; changed(); return; }
    enterStep();
    const s = cur.def.steps[cur.step];
    if (s && s.text) D.flash(s.text.toUpperCase(), "#ffd34d", 1.8);
    changed();
  }

  let sending = null;
  // one frame (seconds). Called from the activity manager's frame (see the bottom of this file) or by a check.
  function tick(dt) {
    if (!cur || !(dt > 0)) return;
    if (cur.phase !== "run" && cur.phase !== "finishing") return;
    if (cur.gathering) return;   // 37.7: the crew is still meeting at the start; the job's clock starts at launch
    cur.elapsed += dt;
    if (D.cheats()) cur.cheated = true;
    if (cur.elapsed > cur.def.limits.maxTime) { fail("time"); return; }
    if (cur.phase === "run") {
      cur.stepT += dt;
      const s = cur.def.steps[cur.step], k = s && KINDS.get(s.kind);
      if (!k) { stepDone(); return; }   // a kind this build doesn't know: skip it rather than stick
      if (k.tick(ctx(), dt)) stepDone();
      return;
    }
    // finishing: the server refuses an impossibly fast result, so wait out the minimum time first
    if (!sending && cur.elapsed >= cur.def.limits.minTime && cur.elapsed >= (cur.retryAt || 0)) sending = finish().finally(() => { sending = null; });
  }

  async function finish() {
    const c = cur;
    if (!c || c.phase !== "finishing") return { ok: false, error: "Nothing to finish." };
    if (c.guest) {
      c.phase = "done"; c.result = { ok: true, guest: true, total: 0, shares: {}, xp: 0 };
      D.flash(c.def.name.toUpperCase() + " DONE (NO PAY AS A GUEST)", "#9fe870", 2.4);
      track("end", c.def, { pass: true, guest: true, reason: "No pay as a guest" });
      changed();
      return c.result;
    }
    const result = { loot: c.loot, flags: [...c.flags], cheats: c.cheated || !!D.cheats(), time: Math.round(c.elapsed) };
    const r = await D.post("/api/mission/finish", { token: D.token(), mtoken: c.mtoken, result });
    if (cur !== c) return r;
    if (r && r.ok) {
      c.phase = "done"; c.result = r; stash(null);
      D.flash(r.cheats ? "JOB DONE (NO PAY WITH CHEATS ON)" : `JOB DONE  $${r.total.toLocaleString("en-US")}`, "#9fe870", 2.4);
      track("end", c.def, { pass: true, payout: r.cheats ? 0 : r.total, reason: r.cheats ? "No pay with cheats on" : "" });
      if (!r.cheats) await refresh();   // 37.2: new reputation (and the contact's call if a level went up)
    } else if (r && (r.offline || Number.isFinite(r.retryIn))) {
      // the server can't be reached, or its clock says it's still too soon: tick sends again a little later
      c.error = r.offline ? "Can't reach the server; trying again." : null;
      c.retryAt = c.elapsed + (r.offline ? 5 : Math.min(30, Math.max(1, r.retryIn)));
    } else {
      c.phase = "failed"; c.error = msg(r, "The job didn't pay out."); c.result = r || null; stash(null);
      D.flash(c.error.toUpperCase(), "#ff6b5c", 2.4);
      track("end", c.def, { pass: false, reason: c.error });
    }
    changed();
    return r;
  }

  // end the job with no pay (time ran out, the crew went down, arrested, the target escaped, or the player quit);
  // quiet: no "FAILED" on the HUD (the minigame bridge swapping a board job for one with the crew)
  async function fail(reason = "quit", { quiet = false } = {}) {
    const c = cur;
    if (!c || c.phase === "done" || c.phase === "failed") return { ok: false };
    c.phase = "failed"; c.error = reason; stash(null);
    if (!quiet) { D.flash(c.def.name.toUpperCase() + " FAILED", "#ff6b5c", 2.2); track("end", c.def, { pass: false, reason }); }
    changed();
    if (c.guest || !D.token()) return { ok: true, guest: true };
    const r = await D.post("/api/mission/fail", { token: D.token(), mtoken: c.mtoken || undefined });
    await refresh();
    return r;
  }

  // game code: a "signal" step named `name` is done; loot taken ($ value); a bonus flag the data lists (scouted...)
  function signal(name) {
    if (!cur || cur.phase !== "run") return false;
    const s = cur.def.steps[cur.step];
    if (s && (s.kind === "signal" || s.kind === "minigame") && (!s.name || s.name === name)) { cur.signalled = true; return true; }
    return false;
  }
  function addLoot(v) { if (cur && cur.phase === "run" && Number.isFinite(v) && v > 0) { cur.loot += Math.round(v); changed(); } }
  function setFlag(f) { if (cur && typeof f === "string") cur.flags.add(f); }
  function cheat() { if (cur) cur.cheated = true; }   // 37.5: the cheat was on when the minigame began (it pays $0)
  // 37.5: a crew member leaves the job they accepted (no share); the leader uses fail()
  async function leaveJob() {
    const token = D.token();
    if (!token) return { ok: false, guest: true };
    const r = await D.post("/api/mission/fail", { token });
    await refresh();
    return r;
  }
  // ---- 37.7 / 37.8 the crew flow (the leader's calls carry the mission token; the server checks everything)
  async function lead(path, body = {}) {
    const c = cur, token = D.token();
    if (!c || c.guest || !c.mtoken || !token) return { ok: false, error: "You're not leading a job." };
    const r = await D.post(path, { token, mtoken: c.mtoken, ...body });
    return r || { ok: false, error: "No answer." };
  }
  // set off (without: the accepted players not in the start circle, only once the gather timer is over)
  async function launch(without = []) {
    const c = cur;
    const r = await lead("/api/mission/launch", { without });
    if (cur === c && c && (r.ok || /already under way/i.test(String(r.error || "")))) {
      c.gathering = false; c.gatherUntil = null; c.elapsed = 0;
      if (r.ok && Array.isArray(r.crew)) c.crew = r.crew.filter((k) => k.status === "leader" || k.status === "accepted").map((k) => k.name);
      changed();
    }
    await refresh();
    return r;
  }
  async function waitMore() { const r = await lead("/api/mission/wait"); if (r.ok && cur) { cur.gatherUntil = r.gatherUntil; changed(); } await refresh(); return r; }
  async function setSplit(split) { const r = await lead("/api/mission/split", { split: split || null }); await refresh(); return r; }
  async function inviteMore(names) { const r = await lead("/api/mission/invite", { crew: names }); await refresh(); return r; }
  // the first objective is done (the job's run began): late joining closes on the server
  async function progress() { if (!cur || cur.firstDone) return { ok: true }; const c = cur; const r = await lead("/api/mission/progress"); if (r.ok && c) c.firstDone = true; return r; }
  // a crew member's game: still here (the server drops a member quiet for 2 minutes); keeps active / joinable fresh
  async function ping() {
    const token = D.token();
    if (!token) return null;
    const r = await D.post("/api/mission/ping", { token });
    if (r && r.ok && server) { server = { ...server, active: r.active, invites: r.invites || [], joinable: r.joinable || [], now: r.now, at: D.wall() }; changed(); }
    return r;
  }
  // crew-mg: the leader leaves a launched job the crew plays on: the server takes the leader out (no share) and keeps the
  // job running for the crew; a member takes the lead (claimLead). With nobody else in, the job fails as before.
  async function stepDown() {
    const c = cur, token = D.token();
    if (!c || c.guest || !c.mtoken || !token) return { ok: false, error: "You're not leading a job." };
    const r = (await D.post("/api/mission/fail", { token, mtoken: c.mtoken, handover: true })) || { ok: false };
    if (cur === c && r.ok) {
      if (r.handover) cur = null;
      else { c.phase = "failed"; c.error = "quit"; }
      stash(null); changed();
    }
    await refresh();
    return r;
  }
  // crew-mg: take over the lead of the job I'm in (the leader left or went quiet: the server says when it's open). A new
  // mission token comes back (the old leader's no longer works); the job carries on at its minigame step, its clock
  // the server's (started), so the finish waits out the same minimum time and the same limit.
  async function claimLead() {
    const token = D.token();
    if (!token) return { ok: false, guest: true };
    if (cur && cur.mtoken && (cur.phase === "run" || cur.phase === "finishing")) return { ok: false, error: "You already lead a job.", leading: true };
    const r = await D.post("/api/mission/lead", { token });
    if (!r || !r.ok) return r || { ok: false, error: "No answer." };
    const def = missionById(r.id);
    if (!def) return { ok: false, error: "No such job." };
    const k = Math.max(0, def.steps.findIndex((s) => s.kind === "minigame"));
    const t = Number.isFinite(r.now) ? r.now : serverNow();
    begin(def, { fromActivity: true, guest: false, ref: r.ref, mtoken: r.mtoken, step: k, firstDone: true, lead: true,
      crew: (r.crew || []).filter((c) => c.status === "leader" || c.status === "accepted").map((c) => c.name), elapsed: Math.max(0, (t - r.started) / 1000) });
    stash({ ref: r.ref, mtoken: r.mtoken, id: def.id, step: k });
    await refresh();
    return r;
  }
  // 38.6: the server pays the day's challenges that are done (it counts them; the browser only asks), then a fresh status
  async function claimDaily() {
    const token = D.token();
    if (!token) return { ok: false, guest: true };
    const r = await D.post("/api/mission/daily", { token });
    await refresh();
    return r;
  }
  function clear() { if (cur && (cur.phase === "done" || cur.phase === "failed")) { cur = null; changed(); } }
  const onChange = (f) => { subs.add(f); return () => subs.delete(f); };
  const status = () => server;
  function configure(o = {}) { Object.assign(D, o); }
  // 40.6: put a running board job back on the tracker (after a minigame or a table had it)
  function retrack() { if (cur && cur.phase === "run" && !cur.fromActivity) track("begin", cur.def, { ...cur, retrack: true }); }
  function reset() { cur = null; server = null; busy = false; sending = null; calls = []; }

  return { start, finish, fail, tick, signal, addLoot, setFlag, cheat, leaveJob, clear, refresh, missionList, current, status, acceptInvite, claimDaily,
    launch, waitMore, setSplit, inviteMore, progress, ping, stepDown, claimLead,
    onChange, configure, reset, serverNow, resume, rep, takeCalls, retrack, waitSend: () => sending || Promise.resolve() };
}

// ---------------------------------------------------------------- 40.6: jobs on the objective tracker
// A job taken on the board gets the tracker straight away: its title, its steps (the data's `objectives`, else its
// steps' texts), a marker and route to each step's place, the timer (limits.maxTime), ticks as steps finish, and the
// pass / fail card (with the pay when the server pays). A minigame job's run shows the minigame's own steps
// (activity.js); the job's pay then lands on that run's end card.
const FAIL_WHY = { time: "Time ran out", quit: "You quit the job", lost: "The run was lost", crew: "", "joined a crew": "" };
function missionTracker() {
  const id = (def) => "m:" + def.id;
  const where = (s) => (Array.isArray(s.at) ? () => s.at : typeof s.place === "string" ? () => { const p = place(s.place); return p ? [p.x, p.z] : null; } : null);
  return {
    begin(def, st) {
      if (st.fromActivity) return;   // the running minigame already shows its own tracker
      const o = missionObjectives(def);
      const t0 = st.elapsed || 0, wall = Date.now();
      objBegin({ id: id(def), title: o.title, subtitle: "JOB", steps: o.steps.map((s) => ({ text: s.text, kind: s.kind, count: s.count, at: where(s) })),
        timer: () => Math.max(0, def.limits.maxTime - t0 - (Date.now() - wall) / 1000), job: def.id, src: "mission", defaults: !o.own, payout: null, card: !st.retrack });
      if (st.step > 0 && (!def.objectives || def.objectives.steps.length === def.steps.length)) objStep(st.step);   // a resumed job
      guideNow();
    },
    // (own `objectives` with another number of steps than the data's: the mission's code ticks them with objStep)
    step(def, i) { if (objActive(id(def)) && (!def.objectives || def.objectives.steps.length === def.steps.length)) objStep(i); },
    end(def, r) {
      if (objActive(id(def))) objEnd({ pass: r.pass, payout: r.payout, reason: r.pass ? r.reason : FAIL_WHY[r.reason] ?? r.reason, tone: r.pass && r.guest ? "neutral" : undefined });
      else if (r.pass && r.payout > 0) objPaid(def.id, r.payout);   // a minigame job: its run's end card, if it's still up
    },
  };
}
// 40.6: the way to a step's place (a minigame job taken on the board: the minigame's start) is the tracker's yellow
// route, never the player's own purple waypoint (that stays theirs). The tracker's step already points at its place;
// a step of the job's own `objectives` with no target of its own is pointed there. The engine asks before the job's
// tracker begins (begin -> enterStep), so the place waits for it (kept for the job: its steps come back after a
// minigame or a table used the tracker, retrack).
let guideAt = null;   // { id: the job, place }
function guideNow() {
  const c = missions.current();
  if (!guideAt || !c || guideAt.id !== c.id || !objActive("m:" + c.id)) return;
  const p = place(guideAt.place);
  if (p && !objTargetNow()) objTarget([p.x, p.z]);
}
registerObjSource("missions", () => {
  const made = new Set(missionDefaulted());
  return allMissions().filter((d) => !d.test).map((d) => ({ id: d.id, kind: "mission", file: "missions/data (" + (d.group || "jobs") + ")", defaults: made.has(d.id) }));
});

// ---------------------------------------------------------------- the game's engine
// POST like save.js: { ok: false, offline: true } when the API can't be reached (6 s timeout)
async function post(path, body) {
  let timer;
  try {
    const res = await Promise.race([
      globalThis.fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body || {}) }),
      new Promise((_, no) => { timer = setTimeout(() => no(new Error("timeout")), 6000); }),
    ]);
    const j = await res.json();
    return j && typeof j.ok === "boolean" ? j : { ok: false, offline: true };
  } catch { return { ok: false, offline: true }; } finally { clearTimeout(timer); }
}
export const missions = createMissionEngine({
  post,
  token: () => sessionToken(),
  focus: () => (session && session.mode === "foot" ? player && player.pos : car && car.pos) || null,
  placeOf: (id) => place(id),
  blocked: () => (actBusy() ? "Finish your activity first." : passiveOn() ? "Turn passive mode off to do jobs." : null),   // 40.2
  cheats: () => !!god,
  flash: (t, c, d) => { try { flash(t, c, d); } catch { /* HUD not ready */ } },
  storage: (() => { try { return globalThis.localStorage || null; } catch { return null; } })(),
  // 37.5: a minigame job taken on the board: the way to the minigame's start (40.6: on the objective tracker)
  guide: (s) => { const c = missions.current(); guideAt = s.place && c ? { id: c.id, place: s.place } : null; try { guideNow(); } catch { /* no map yet */ } },
  track: missionTracker(),
});
onObjIdle(() => missions.retrack());   // 40.6
// the mission steps in the activity manager's frame (stage 22's world ticks), before the law and combat
onActivityTick((dt) => missions.tick(dt));
export const missionList = (o) => missions.missionList(o);

// ---------------------------------------------------------------- 37.5: the finished minigames as jobs
// BOUNTY BOARD, LAST STAND and the Meridian Job (data/existing.js) are real jobs. activity.js calls this bridge when a
// run of one of them starts (go) and when it ends (end: won, with the loot the game measured, or lost / left):
//  - a signed-in run owner is the leader: the run's job taken on the board is picked up, or the job is reserved now
//    (from the start point), with the other players in the run invited as the crew (by their account names; a name
//    the server refuses is dropped and the rest tried again). A board job taken solo is swapped for one with the
//    crew when friends play too (a failed job sets no cooldown). On cooldown or busy: the run is just for fun.
//  - a signed-in crew member looks for the leader's invite for a few seconds and accepts it (joining the run is the
//    yes); a member whose own run is lost or left leaves the job (no share), like the old prize was per player.
//  - a win reports the loot and signals the "minigame" step; the engine sends the finish once the job's minimum time
//    is up and the server pays every accepted member their share, once. A loss fails the job (no pay, no cooldown).
//  - guests: nothing, unless they took the job on the board, which then plays out locally (no API call, no pay).
// deps: engine, signedIn(), peerName(peer id) -> account name | null, flash(text, color, sec), sleep(ms), pollMs, pollTries
export function createMinigameBridge(deps) {
  const B = { signedIn: () => false, peerName: () => null, flash: () => {}, sleep: (ms) => new Promise((res) => setTimeout(res, ms)),
    pollMs: 2000, pollTries: 12, leadMs: 3000, leadTries: Math.ceil(CREW_MISSION_RULES.leadHandoverMs / 3000) + 6, ...deps };
  let run = null;   // this browser's run: { sid, job, role: none | leader | member | guest, ended, won, pending, ref }
  const E = () => B.engine;
  const live = (c) => c && (c.phase === "starting" || c.phase === "run" || c.phase === "finishing");
  const note = (t) => B.flash(t, "#ffd38a", 2.8);

  function go(def, ctx, { cheated = false } = {}) {
    const job = missionByMinigame(def.id);
    if (!job) return null;
    const r = { sid: ctx.sid, job, role: "none", ended: false, won: false, pending: null, ref: null };
    run = r;
    const c = E().current(), mine = !!(c && c.id === job.id && c.phase === "run");
    if (mine && c.guest) { r.role = "guest"; if (cheated) E().cheat(); return r; }   // a guest's board job: local only
    if (!B.signedIn()) return r;                                                   // a guest: the minigame as it was
    if (live(c) && !mine) { note(c.phase === "finishing" ? "NO PAY THIS RUN · YOUR LAST JOB IS STILL PAYING OUT" : `NO PAY THIS RUN · FINISH ${String(c.name).toUpperCase()} FIRST`); return r; }
    r.pending = (ctx.owner ? lead(r, ctx, mine, cheated) : join(r, ctx, mine)).catch(() => {});
    return r;
  }

  async function lead(r, ctx, mine, cheated) {
    const me = ctx.me, crew = [];
    for (const id of ctx.members) { const n = id === me ? null : B.peerName(id); if (n && !crew.includes(n)) crew.push(n); }
    if (mine) {
      // 37.7: a crew job taken on the board (the crew flow): keep it. Set off now if the crew is still gathering (the
      // leader started the run), invite the friends in the run who aren't on it yet, then close late joining.
      if (c0crew(r) || !crew.length) {
        r.role = "leader"; if (cheated) E().cheat();
        const c = E().current();
        if (c && c.gathering && E().launch) await E().launch([]);
        const extra = crew.filter((n) => !(c && c.crew.some((x) => x.toLowerCase() === n.toLowerCase())));
        if (extra.length && E().inviteMore) await E().inviteMore(extra);
        if (E().progress) await E().progress();
        return;
      }
      await E().fail("crew", { quiet: true });   // swap the solo board job for one with the crew (no cooldown for a fail)
    }
    let names = crew.slice();
    for (let i = 0; i <= crew.length; i++) {
      const s = await E().start(r.job.id, { fromActivity: true, crew: names, cheated });
      if (s && s.ok) { r.role = "leader"; return; }
      const err = String((s && s.error) || "").toLowerCase();
      const who = names.slice().sort((a, b) => b.length - a.length).find((n) => err.includes(n.toLowerCase()));
      if (!who) { if (!r.ended) note("NO PAY THIS RUN · " + String((s && s.error) || "the job didn't start").toUpperCase()); return; }
      names = names.filter((n) => n !== who);
    }
  }

  // a board job taken with a crew (the crew flow): more than the leader on its roster
  function c0crew() { const c = E().current(); const a = (E().status() || {}).active; return !!(c && ((c.crew && c.crew.length > 1) || (a && a.crewFlow))); }

  async function join(r, ctx, mine) {
    if (mine) await E().fail("joined a crew", { quiet: true });   // my own board job gives way to the leader's
    // 37.7: already on this job through the crew flow (accepted the invite card or joined late): a member at once
    const a0 = (E().status() || {}).active;
    if (a0 && a0.id === r.job.id && !a0.leader) { r.role = "member"; r.ref = a0.ref; return; }
    const h = ctx.host ? ctx.host() : null, leader = h && h.p && typeof h.p.name === "string" ? h.p.name.toLowerCase() : null;
    for (let i = 0; i < B.pollTries; i++) {
      await B.sleep(B.pollMs);
      if (r.ended || run !== r) return;
      await E().refresh();
      const inv = ((E().status() || {}).invites || []).find((v) => v.id === r.job.id && (!leader || String(v.leader).toLowerCase() === leader));
      if (!inv) continue;
      const a = await E().acceptInvite(inv.ref, true);
      if (a && a.ok) {
        r.role = "member"; r.ref = inv.ref;
        B.flash(`ON THE JOB${Number.isFinite(inv.sharePct) ? ` · ${inv.sharePct}% OF THE PAY` : ""}`, "#9fe870", 2.2);
      }
      return;
    }
  }

  // crew-mg: the run's host left and this game took the run over (activity.js): take the lead on the server too. The
  // server opens it at once when the old leader left the run, or once their game has been quiet for
  // CREW_MISSION_RULES.leadHandoverMs; until then this asks every leadMs. The run's end waits for it.
  function takeLead(def, ctx) {
    const r = run;
    if (!r || r.sid !== ctx.sid || r.ended || r.role === "leader" || r.role === "guest" || !B.signedIn()) return null;
    r.claim = (async () => {
      if (r.pending) await r.pending;
      for (let i = 0; i < B.leadTries; i++) {
        if (run !== r) return;
        const s = await E().claimLead();
        if (s && s.ok) { r.role = "leader"; B.flash("YOU LEAD THE JOB NOW · THE PAY GOES THROUGH YOU", "#9fe870", 2.6); return; }
        if (s && s.leading) { r.role = "leader"; return; }
        if (!s || s.guest || /not on a job|no such job/i.test(String(s.error || ""))) return;
        await B.sleep(B.leadMs);
      }
    })().catch(() => {});
    return r.claim;
  }

  async function end(def, ctx, won, loot = 0, how = {}) {
    const r = run;
    if (!r || r.sid !== ctx.sid || r.ended || r.job.minigame !== def.id) return;
    r.ended = true; r.won = !!won;
    if (r.pending) await r.pending;
    if (r.claim) await r.claim;   // crew-mg: the lead this game was taking over
    const c = E().current();
    if (r.role === "leader" || r.role === "guest") {
      if (!c || c.id !== r.job.id || c.phase !== "run") return;
      // crew-mg: the leader leaves while the crew plays on: hand the lead over (no share) instead of failing the job
      if (!won && how && how.left && how.crewOn && r.role === "leader" && E().stepDown) {
        const s = await E().stepDown();
        if (s && s.handover) { B.flash("YOU LEFT THE JOB · YOUR CREW CARRIES ON", "#ffd38a", 2.6); return; }
        if (s && s.ok) return;
      }
      // 37.3: bonus flags the run earned (scouted, night: def.missionFlags), sent with the loot; the server checks them
      if (won) { if (loot > 0) E().addLoot(loot); if (def.missionFlags) for (const f of def.missionFlags(ctx) || []) E().setFlag(f); E().signal(def.id); }
      else await E().fail("lost", { quiet: true });   // the minigame already said how it ended
    } else if (r.role === "member") {
      if (won) B.flash("JOB DONE · YOUR SHARE IS PAID WITH THE LEADER'S", "#9fe870", 2.6);
      else await E().leaveJob();
    }
  }

  const configure = (o = {}) => { Object.assign(B, o); };
  return { go, end, takeLead, configure, run: () => run, reset: () => { run = null; } };
}
export const minigameJobs = createMinigameBridge({
  engine: missions,
  signedIn: () => !!sessionToken(),
  peerName: (id) => { const p = net.peers && net.peers.get(id); return p && typeof p.name === "string" && p.name ? p.name : null; },
  flash: (t, c, d) => { try { flash(t, c, d); } catch { /* HUD not ready */ } },
});
setMissionBridge(minigameJobs);

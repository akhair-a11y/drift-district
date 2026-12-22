/*
  Online plan 37.7 / 37.8 in the game: crew jobs. The pure rules are missions/join.js (the 30 s invite window, the
  gather circle, quick travel, late join) and missions/crew-rules.js (the split, presence); the cards are
  src/ui/MissionInviteCard.jsx on one HUD root (src/ui/InviteHud.jsx). The server decides who is in, the gather
  deadline, the split and the pay (worker/missions.js: start with gather, accept, launch, wait, split, invite, progress,
  ping); nothing here pays anyone or trusts a number from the browser.

  The leader (signed in) who takes a job on the board (O, or the laptop's Jobs tab) and has someone to ask (their crew,
  or players within MI_CFG.nearM who aren't in it) gets the crew picker card: tick who to invite (the crew is ticked,
  nearby players aren't), set the split (+/- 5% per player, at least 15% each, or Even), Start (ENTER) or Cancel
  (BACKSPACE). Start reserves the job with `gather: true`: the invited players get the invite card (30 s), and
  everyone who accepted gets the gather card and a yellow route to the job's start (the objective tracker). The
  leader's game launches the job once every accepted player is in the start circle (12 m). When the 2-minute timer
  runs out with someone missing, the leader picks Start without them (ENTER) or Wait 1 more minute (BACKSPACE, up to
  three times; then BACKSPACE calls the job off). The leader can still change the split on the gather card until the
  launch (the server refuses anything under 15% or not summing to 100).
  Quick travel (ENTER on the gather card): an accepted player over 400 m from the start, before the launch, on foot,
  not wanted and not in a minigame: a short fade, then at the start.
  Late join: a player who declined, let the card run out, missed the start, left or dropped gets the Join card until
  the crew's first objective is done (the leader's game starts the job's run); Join (ENTER) or Not now (BACKSPACE).
  On the job: every member's game pings the server every PRESENCE.pingMs (a member quiet for 2 minutes is dropped: no
  share, the rest carry on); the crew strip shows who's in, away, down or out, and the tracker's subtitle says it too.
  On a crew job the revive window is 30 s, and a teammate can revive you during the job's own run (crew-rescue.js).

  Polling: while in a crew, on a job, or with a player near, the game asks for its invites (/api/mission/ping, or a
  full status the first time) every MI_CFG.pollS seconds; faster (gatherS) while gathering.
  Hooks: crewStart (src/ui/job-board.jsx loadMods: the board's start), stepMissionInvites (35c-step-world.js),
  inviteKey (33-input-handlers.js: ENTER / BACKSPACE while a card is up). Gates: check:missionjoin, check:crewrules,
  check:mounts.
*/
import { net } from "./00-scene.js";
import { landHeightAt } from "./02-city-build.js";
import { car } from "./04-vehicles.js";
import { player, session } from "./05-player.js";
import { law } from "./11-wanted.js";
import { flash } from "./14-law-loop.js";
import { crew } from "./23-online.js";
import { account, sessionToken } from "./account.js";
import { actBusy, actCur } from "./activity.js";
import { place } from "./activity-places.js";
import { isDowned, setRescueRules } from "./crew-rescue.js";
import { missions } from "./missions/engine.js";
import { crewOnlyOf, missionById, missionByMinigame } from "./missions/catalogue.js";
import { INVITE_CONSTANTS, gatherRoster, getInviteCountdownMs, quickTravelCheck, quickTravelSpot } from "./missions/join.js";
import { CREW_MISSION_RULES, PRESENCE, adjustSplit, evenSplit } from "./missions/crew-rules.js";
import { objActive, objBegin, objClear, objProgress } from "./objectives.js";

export const MI_CFG = { pollS: 4, gatherS: 2, nearM: 80, splitStep: 5, fadeS: 0.35 };
const live = (c) => !!c && (c.phase === "starting" || c.phase === "run" || c.phase === "finishing");
const env = {
  now: () => Date.now(),
  engine: () => missions,
  focus: () => (session && session.mode === "foot" ? player && player.pos : car && car.pos) || null,   // where I am
  peers: () => (net.peers ? [...net.peers.values()] : []),   // the others in the room ({ name, st: { p: [x, y, z] } })
  wanted: () => (law && law.stars) | 0,
  busy: () => actBusy(),
  onFoot: () => !!session && session.mode === "foot",
  teleport: (x, z, h) => {
    const y = landHeightAt(x, z, 0.5);
    player.air = null; player.down = 0; player.tumble = null; player.climb = null; player.vel.set(0, 0, 0);
    player.pos.set(x, y + 0.05, z); player.heading = h; player.tilt = 0;
    if (player.rig) { player.rig.g.position.copy(player.pos); player.rig.g.rotation.set(0, h, 0, "YXZ"); }
  },
};
export function configureInvites(o = {}) { for (const k of Object.keys(o)) if (o[k] !== undefined) env[k] = o[k]; }

// card: the invite card; pick: the leader's crew picker; join: the late-join card; fade: quick travel
export const MI = { card: null, pick: null, join: null, seen: new Set(), dismissed: new Set(), pollT: 0, busy: false, ver: 0, polls: 0, pings: 0,
  fade: null, launching: false, choice: null, track: "", trackKey: "", lastJob: null };
const subs = new Set();
export function onInvites(fn) { subs.add(fn); return () => subs.delete(fn); }
function emit() { MI.ver++; for (const f of subs) { try { f(MI); } catch { /* a HUD's own trouble */ } } }
const signed = () => account.state === "signed" && !!sessionToken();
const myName = () => String(account.name || (env.engine().status() || {}).name || "");
const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
const peerPos = (p) => (p && p.st && Array.isArray(p.st.p) ? { x: p.st.p[0], z: p.st.p[2] } : null);
const serverNow = () => { const E = env.engine(); return E.serverNow ? E.serverNow() : env.now(); };

// the other players in my crew, by their names in the room (their account names when signed in)
export function crewNames() {
  if (!crew || !crew.active || !crew.active()) return [];
  const out = [];
  for (const id of crew.snapshot().members) {
    if (id === net.id) continue;
    const p = net.peers && net.peers.get(id), n = p && typeof p.name === "string" ? p.name.trim() : "";
    if (n && !out.some((x) => same(x, n))) out.push(n);
  }
  return out;
}
// players near me who aren't in my crew (within MI_CFG.nearM)
export function nearbyNames(skip = []) {
  const f = env.focus(), out = [];
  if (!f) return out;
  for (const p of env.peers()) {
    const n = p && typeof p.name === "string" ? p.name.trim() : "", at = peerPos(p);
    if (!n || !at || skip.some((x) => same(x, n)) || out.some((x) => same(x, n))) continue;
    if (Math.hypot(at.x - f.x, at.z - f.z) <= MI_CFG.nearM) out.push(n);
  }
  return out;
}

/* ---------------------------------------------------------------- the leader: pick, start */
// the job board's start: the crew picker when there's someone to ask (signed in); solo otherwise.
// opts.crew: start at once with these names invited (the checks)
export async function crewStart(id, opts = {}) {
  const E = env.engine();
  if (Array.isArray(opts.crew)) return startWith(id, opts.crew, opts.split || null);
  if (!signed()) return E.start(id, opts);
  const def = missionById(id);
  const inCrew = crewNames(), near = nearbyNames(inCrew);
  if (!def || def.crew.max < 2 || (!inCrew.length && !near.length)) return E.start(id, opts);
  const cap = Math.min(def.crew.max, CREW_MISSION_RULES.maxCrewSize) - 1;
  const rows = [...inCrew.map((n, i) => ({ name: n, crew: true, on: i < cap })), ...near.map((n) => ({ name: n, crew: false, on: false }))];
  MI.pick = { id, name: def.name, rows, split: null, cap, crewOnly: crewOnlyOf(def), min: def.crew.min, payout: def.payout.max, error: "", busy: false };
  mountInviteHud(); emit();
  return { ok: true, picking: true };
}
// start with these names invited (gather on); a name the server refuses is dropped and the rest tried again
async function startWith(id, list, split) {
  const E = env.engine();
  let names = list.slice(), sp = split;
  for (let i = 0; i <= list.length; i++) {
    const r = await E.start(id, { crew: names, ...(sp ? { split: sp } : {}), gather: names.length > 0 });
    if (r && r.ok) {
      if (names.length) flash(`CREW INVITED · ${names.length} PLAYER${names.length === 1 ? "" : "S"}`, "#9fe870", 2);
      return r;
    }
    const err = String((r && r.error) || "").toLowerCase();
    const who = names.slice().sort((a, b) => b.length - a.length).find((n) => err.includes(n.toLowerCase()));
    if (!who) return r;
    names = names.filter((n) => n !== who);
    sp = null;   // the split named them: back to even
  }
  return E.start(id, {});
}
export const pickChosen = () => (MI.pick ? MI.pick.rows.filter((r) => r.on).map((r) => r.name) : []);
export const pickNames = () => [myName() || "You", ...pickChosen()];
// the split the picker shows: { name: pct } over me and the ticked players (even unless changed)
export function pickSplit() {
  if (!MI.pick) return {};
  const names = pickNames();
  return MI.pick.split && names.every((n) => Number.isFinite(MI.pick.split[n])) ? MI.pick.split : evenSplit(names);
}
export function pickToggle(name) {
  const P = MI.pick;
  if (!P || P.busy) return;
  const r = P.rows.find((x) => same(x.name, name));
  if (!r) return;
  if (!r.on && pickChosen().length >= P.cap) { P.error = `This job takes ${P.cap + 1} players at most.`; emit(); return; }
  r.on = !r.on; P.split = null; P.error = ""; emit();
}
export function pickAdjust(name, delta) {
  const P = MI.pick;
  if (!P || P.busy) return;
  const names = pickNames();
  P.split = adjustSplit(pickSplit(), names, names.find((n) => same(n, name)) || name, delta);
  emit();
}
export function pickEven() { if (MI.pick) { MI.pick.split = null; emit(); } }
export async function pickConfirm() {
  const P = MI.pick;
  if (!P || P.busy) return { ok: false };
  const chosen = pickChosen();
  if (P.crewOnly && chosen.length + 1 < P.min) { P.error = `Pick at least ${P.min - 1} player${P.min - 1 === 1 ? "" : "s"}: this job is crew only.`; emit(); return { ok: false }; }
  P.busy = true; emit();
  const names = pickNames(), even = evenSplit(names), sp = pickSplit();
  let split = null;
  if (names.some((n) => sp[n] !== even[n])) { split = {}; for (const n of names) split[n] = sp[n]; }
  const r = chosen.length ? await startWith(P.id, chosen, split) : await env.engine().start(P.id, {});
  if (r && r.ok) { MI.pick = null; flash(chosen.length ? "MEET YOUR CREW AT THE START" : String(P.name).toUpperCase(), "#ffd34d", 2); }
  else { P.busy = false; P.error = String((r && r.error) || "Couldn't start the job."); }
  emit();
  return r;
}
export function pickCancel() { if (MI.pick && !MI.pick.busy) { MI.pick = null; emit(); } }

/* ---------------------------------------------------------------- the job I'm on (leader or member) */
// the server's view of my crew-flow job (status / ping: worker/missions.js activeView), or null
function activeJob() {
  const s = env.engine().status(), a = s && s.active;
  return a && a.crewFlow ? a : null;
}
function startOf(def) {
  const s = def && def.steps[0];
  if (!s) return null;
  if (s.place) { const p = place(s.place); return p ? { x: p.x, z: p.z, name: p.name || def.name } : null; }
  return Array.isArray(s.at) ? { x: s.at[0], z: s.at[1], name: def.name } : null;
}
// positions by lower-case name: mine and my friends' in the room
function positions() {
  const out = {}, f = env.focus(), me = myName();
  if (f && me) out[me.toLowerCase()] = { x: f.x, z: f.z };
  for (const p of env.peers()) { const at = peerPos(p); if (at && typeof p.name === "string") out[p.name.toLowerCase()] = at; }
  return out;
}
function downedNames() {
  const out = new Set();
  for (const p of env.peers()) if (p && p.rescue && p.rescue.down && p.crewHp === 0 && typeof p.name === "string") out.add(p.name.toLowerCase());
  if (isDowned() && myName()) out.add(myName().toLowerCase());
  return out;
}
// everything the gather card and the crew strip show (null: not on a crew-flow job)
export function jobView() {
  const a = activeJob();
  if (!a) return null;
  const def = missionById(a.id), start = startOf(def), t = serverNow();
  const r = gatherRoster({ crew: a.crew, positions: positions(), startPos: start, nowMs: t, startedAt: a.started, gatherUntil: a.gathering ? a.gatherUntil : null,
    crewMin: def && crewOnlyOf(def) ? def.crew.min : 1 });
  const down = downedNames(), me = myName(), pcts = (a.gathering ? a.split : a.shares) || {};
  const rows = a.crew.map((k) => {
    const g = r.rows.find((x) => x.name === k.name) || {};
    const inJob = k.status === "accepted" || k.status === "leader";
    const state = down.has(k.name.toLowerCase()) && inJob ? "down" : inJob ? (k.presence === "away" ? "away" : g.here ? "here" : "in")
      : k.status === "dropped" ? "out" : k.status;
    return { name: k.name, status: k.status, state, here: !!g.here, dist: g.dist, me: same(k.name, me), pct: Number.isFinite(pcts[k.name]) ? pcts[k.name] : null };
  });
  const mine = rows.find((x) => x.me);
  return { ref: a.ref, id: a.id, name: def ? def.name : a.id, leader: !!a.leader, leaderName: a.leaderName, gathering: !!a.gathering, firstDone: !!a.firstDone,
    leftMs: r.leftMs, timeUp: r.timeUp, waits: a.waits || 0, maxWaits: a.maxWaits || INVITE_CONSTANTS.maxWaits, here: r.here.length, total: r.accepted.length,
    missing: r.missing, pending: r.pending, canLaunch: r.canLaunch, short: r.short, rows, myPct: mine ? mine.pct : null, start,
    quick: a.gathering ? quickTravel(true) : { allowed: false, reason: "launched" }, choice: MI.choice, payout: def ? def.payout.max : null,
    custom: !!a.custom, crewOnly: !!(def && crewOnlyOf(def)), launching: MI.launching };
}

// quick travel to the job's start: accepted, before the launch, > 400 m, on foot, not wanted, not in a minigame
export function quickTravel(checkOnly = false) {
  const a = activeJob(), f = env.focus();
  if (!a || !a.gathering) return { allowed: false, reason: a ? "launched" : "not_accepted" };
  const start = startOf(missionById(a.id));
  if (!start || !f) return { allowed: false, reason: "no_start" };
  const c = quickTravelCheck({ pos: f, accepted: true, inMission: env.busy(), wanted: env.wanted() > 0 }, start);
  if (c.allowed && !env.onFoot()) return { allowed: false, reason: "on_foot", dist: c.dist };
  if (!c.allowed || checkOnly) return c;
  if (MI.fade) return { allowed: false, reason: "busy", dist: c.dist };
  const spot = quickTravelSpot(start, myName());
  MI.fade = { t: 0, x: spot.x, z: spot.z, h: spot.heading, moved: false };
  emit();
  return { allowed: true, dist: c.dist };
}

// the leader's choices when the gather timer runs out with someone missing
export async function startWithout() {
  const v = jobView(), E = env.engine();
  if (!v || !v.leader || !v.gathering || MI.launching) return { ok: false };
  MI.launching = true; emit();
  const r = await E.launch(v.missing.filter((n) => !same(n, myName())));
  MI.launching = false; MI.choice = null;
  flash(r && r.ok ? "SET OFF · THE OTHERS CAN STILL JOIN LATE" : String((r && r.error) || "COULDN'T START").toUpperCase(), r && r.ok ? "#9fe870" : "#ffb347", 2.4);
  afterLaunch(r);
  emit();
  return r;
}
export async function waitLonger() {
  const v = jobView(), E = env.engine();
  if (!v || !v.leader || !v.gathering || MI.launching) return { ok: false };
  MI.launching = true; emit();
  const r = await E.waitMore();
  MI.launching = false; MI.choice = null;
  flash(r && r.ok ? "WAITING 1 MORE MINUTE" : String((r && r.error) || "COULDN'T WAIT").toUpperCase(), r && r.ok ? "#ffd34d" : "#ffb347", 2);
  emit();
  return r;
}
export async function callOff() {
  MI.choice = null;
  const r = await env.engine().fail("quit");
  emit();
  return r;
}
// the leader's +/- on a share before the launch (0: back to even); the server checks the 15% floor and the sum
export async function gatherAdjust(name, delta) {
  const v = jobView(), a = activeJob(), E = env.engine();
  if (!v || !a || !v.leader || !v.gathering) return { ok: false };
  const names = a.crew.filter((k) => k.status === "leader" || k.status === "invited" || k.status === "accepted").map((k) => k.name);
  const cur = a.split && names.every((n) => Number.isFinite(a.split[n])) ? a.split : evenSplit(names);
  const r = await E.setSplit(delta === 0 ? null : adjustSplit(cur, names, names.find((n) => same(n, name)) || name, delta));
  if (!r || !r.ok) flash(String((r && r.error) || "COULDN'T CHANGE THE SPLIT").toUpperCase(), "#ffb347", 2);
  emit();
  return r;
}
function afterLaunch(r) {
  if (!r || !r.ok) return;
  if (MI.track && objActive(MI.track)) objClear();
  MI.track = ""; MI.trackKey = "";
  try { env.engine().retrack(); } catch { /* no tracker */ }
}

/* ---------------------------------------------------------------- invites and the late-join card */
// what the invite card shows (null: none)
export function inviteView() {
  const c = MI.card;
  if (!c) return null;
  return { ...c, leftMs: getInviteCountdownMs({ invites: { me: { status: "pending", expiresAt: c.until } } }, "me", env.now()) };
}
export async function answerInvite(accept) {
  const c = MI.card;
  if (!c || MI.busy) return { ok: false };
  MI.busy = true; emit();
  const r = await env.engine().acceptInvite(c.ref, !!accept);
  MI.busy = false; MI.card = null;
  if (accept) flash(r && r.ok ? `ON THE JOB${Number.isFinite(c.sharePct) ? ` · ${c.sharePct}% OF THE PAY` : ""}` : String((r && r.error) || "COULDN'T JOIN").toUpperCase(), r && r.ok ? "#9fe870" : "#ffb347", 2.4);
  emit();
  return r;
}
export async function answerJoin(join) {
  const j = MI.join;
  if (!j || MI.busy) return { ok: false };
  if (!join) { MI.dismissed.add(j.ref); MI.join = null; emit(); return { ok: true, dismissed: true }; }
  MI.busy = true; emit();
  const r = await env.engine().acceptInvite(j.ref, true);
  MI.busy = false; MI.join = null;
  if (!(r && r.ok)) MI.dismissed.add(j.ref);
  flash(r && r.ok ? "JOINED THE CREW LATE" : String((r && r.error) || "COULDN'T JOIN").toUpperCase(), r && r.ok ? "#9fe870" : "#ffb347", 2.4);
  emit();
  return r;
}
// ENTER / BACKSPACE while a card is up (33-input-handlers.js): true when the key was ours
export function inviteKey(code) {
  if (MI.busy || MI.launching || (code !== "Enter" && code !== "Backspace")) return false;
  const yes = code === "Enter";
  if (MI.card) { void answerInvite(yes); return true; }
  if (MI.pick) { if (yes) void pickConfirm(); else pickCancel(); return true; }
  if (MI.join) { void answerJoin(yes); return true; }
  const v = jobView();
  if (v && v.gathering) {
    if (v.leader && MI.choice) { if (yes && !MI.choice.short) void startWithout(); else if (!yes && MI.choice.canWait) void waitLonger(); else if (!yes) void callOff(); return true; }
    if (yes && v.quick.allowed) { quickTravel(); return true; }
  }
  return false;
}

function pick(status) {
  const t = env.now();
  for (const v of (status && status.invites) || []) {
    if (!v || !v.ref || MI.seen.has(v.ref)) continue;
    if (Number.isFinite(v.expires) && Number.isFinite(status.now) && v.expires <= status.now) continue;
    MI.seen.add(v.ref);
    const def = missionById(v.id);
    return { ref: v.ref, id: v.id, name: def ? def.name : v.id, leader: v.leader || "", players: v.players || 2, maxPlayers: def ? Math.min(def.crew.max, CREW_MISSION_RULES.maxCrewSize) : 4,
      sharePct: Number.isFinite(v.sharePct) ? v.sharePct : null, payout: def ? def.payout.max : null, until: t + INVITE_CONSTANTS.expireMs, gather: Number.isFinite(v.gatherUntil) };
  }
  return null;
}
function pickJoin(status) {
  for (const j of (status && status.joinable) || []) {
    if (!j || !j.ref || MI.dismissed.has(j.ref)) continue;
    const def = missionById(j.id);
    return { ref: j.ref, id: j.id, name: def ? def.name : j.id, leader: j.leader || "", players: j.players || 2, maxPlayers: def ? Math.min(def.crew.max, CREW_MISSION_RULES.maxCrewSize) : 4,
      sharePct: Number.isFinite(j.sharePct) ? j.sharePct : null };
  }
  return null;
}

/* ---------------------------------------------------------------- the tracker */
export function crewLine(v) {
  const bits = [];
  for (const r of v.rows) if (!r.me && (r.state === "down" || r.state === "away" || r.state === "out")) bits.push(`${r.name} ${r.state.toUpperCase()}`);
  return (v.gathering ? `CREW · ${v.here}/${v.total} AT THE START` : `CREW JOB · ${v.leader ? "YOU LEAD" : v.leaderName}`) + (bits.length ? " · " + bits.join(" · ") : "");
}
// the objective tracker while I meet the crew (leader and members) and, for a member, until the job's run begins
// (the leader's game reports it: firstDone); the run's own tracker and its end card are never replaced
function track(v) {
  const want = v && v.start && (v.gathering || (!v.leader && !v.firstDone && !actBusy()));
  if (!want) {
    const had = !!MI.track;
    if (had && objActive(MI.track)) objClear();
    MI.track = ""; MI.trackKey = "";
    if (had && v && v.leader) { try { env.engine().retrack(); } catch { /* no tracker */ } }
    return;
  }
  const id = "crew:" + v.ref, sub = crewLine(v), key = id + "|" + sub + "|" + v.gathering;
  if (MI.trackKey !== key || !objActive(id)) {
    // another tracker (a minigame's run, a table) keeps the panel; the leader's own job tracker gives way while gathering
    if (objActive() && !objActive(id) && !objActive("m:" + v.id)) return;
    const s = v.start, text = v.gathering ? `Meet the crew at ${s.name}` : `Join ${v.leaderName || "the leader"} at ${s.name}`;
    const until = env.now() + v.leftMs;
    try {
      objBegin({ id, title: v.name, subtitle: sub, src: "crew", job: v.id, card: MI.track !== id,
        steps: [{ text, kind: "go", at: () => [s.x, s.z], count: v.gathering ? v.total : 0 }, { text: "Do the job together", kind: "win" }],
        timer: v.gathering ? () => Math.max(0, (until - env.now()) / 1000) : null });
      MI.track = id; MI.trackKey = key;
    } catch { /* a bad list: no tracker */ }
  }
  if (v.gathering && objActive(id)) objProgress(0, v.here, v.total);
}

/* ---------------------------------------------------------------- every frame (35c-step-world.js) */
let pinging = false;
export function stepMissionInvites(dt) {
  const E = env.engine();
  if (MI.card && env.now() >= MI.card.until && !MI.busy) { void answerInvite(false); return; }   // ran out: a decline
  stepFade(dt);
  const v = jobView();
  // 37.8: on a crew job the revive window is 30 s and holds inside the job's own run
  // (crew-mg: any crew job's run, a crew-flow job or not: the 30 s window, and a downed member stays in the run)
  const run = actCur(), crewRun = !!(run && run.crewJob && (run.phase === "count" || run.phase === "run"));
  const jobRun = crewRun || !!(v && run && run.def && missionByMinigame(run.def.id));
  setRescueRules({ windowSec: v || crewRun ? CREW_MISSION_RULES.reviveWindowMs / 1000 : undefined, jobRun });
  if (v) {
    if (MI.lastJob !== v.ref) { MI.lastJob = v.ref; mountInviteHud(); emit(); }
    if (MI.join) { MI.join = null; emit(); }
    track(v);
    if (v.leader && v.gathering) leaderGather(v);
    else if (MI.choice) { MI.choice = null; emit(); }
  } else if (MI.lastJob) {
    if (MI.track && objActive(MI.track)) objClear();
    MI.track = ""; MI.trackKey = ""; MI.lastJob = null; MI.choice = null; emit();
  }
  const wantPoll = signed() && net.state === "on" && (crew.active() || !!v || live(E.current()) || !!MI.join || nearbyNames().length > 0);
  if (!wantPoll) { MI.pollT = 0; return; }
  MI.pollT -= dt;
  if (MI.pollT > 0 || pinging) return;
  MI.pollT = v && v.gathering ? MI_CFG.gatherS : v ? PRESENCE.pingMs / 1000 : MI_CFG.pollS;
  MI.polls++;
  pinging = true;
  const ask = E.status() && E.ping ? E.ping().then(() => { MI.pings++; }) : E.refresh();
  void Promise.resolve(ask).then(() => {
    const s = E.status(), busyNow = live(E.current()) || !!(s && s.active);
    if (!MI.card && !busyNow) {
      const c = pick(s);
      if (c) { MI.card = c; mountInviteHud(); flash(`JOB INVITE · ${String(c.leader).toUpperCase()}`, "#ffd34d", 1.8); emit(); return; }
    }
    const j = !MI.card && !busyNow ? pickJoin(s) : null;
    if ((j && (!MI.join || MI.join.ref !== j.ref)) || (!j && MI.join)) { MI.join = j; if (j) { mountInviteHud(); flash(`JOIN ${String(j.leader).toUpperCase()}'S CREW? ENTER`, "#ffd34d", 2); } emit(); }
    else if (jobView()) emit();
  }).catch(() => {}).finally(() => { pinging = false; });
}
// the leader's game during the gather: launch once everyone is in the circle; the choice when the timer runs out
function leaderGather(v) {
  if (MI.launching) return;
  if (v.canLaunch) {
    MI.launching = true; MI.choice = null; emit();
    void env.engine().launch([]).then((r) => {
      if (r && r.ok) flash("EVERYONE'S HERE · START THE JOB", "#9fe870", 2.4);
      afterLaunch(r);
    }).catch(() => {}).finally(() => { MI.launching = false; emit(); });
    return;
  }
  if (v.timeUp && !MI.choice) {
    MI.choice = { missing: v.missing.filter((n) => !same(n, myName())), canWait: v.waits < v.maxWaits, short: v.short };
    flash(v.short ? "NOT ENOUGH CREW · BACKSPACE WAIT OR CALL IT OFF" : "TIME'S UP · ENTER START WITHOUT THEM · BACKSPACE WAIT", "#ffd34d", 3);
    emit();
  } else if (!v.timeUp && MI.choice) { MI.choice = null; emit(); }
}
function stepFade(dt) {
  const F = MI.fade;
  if (!F) return;
  F.t += dt;
  if (!F.moved && F.t >= MI_CFG.fadeS) {
    F.moved = true;
    const a = activeJob();
    if (a && a.gathering && env.onFoot()) { env.teleport(F.x, F.z, F.h); flash("QUICK TRAVEL · AT THE START", "#9fe870", 1.8); }
  }
  if (F.t >= MI_CFG.fadeS * 2) MI.fade = null;
  emit();
}
// how dark the quick-travel fade is now (0-1)
export const fadeLevel = () => (MI.fade ? Math.max(0, 1 - Math.abs(MI.fade.t - MI_CFG.fadeS) / MI_CFG.fadeS) : 0);

// the browser: a heartbeat for a tab in the background (its frames stop; the 2-minute hold still needs a ping)
let beat = null;
function heartbeat() {
  if (beat || globalThis.__DD_HEADLESS || typeof setInterval !== "function" || typeof document === "undefined") return;
  // (crew-mg: also while leading any job: a leader quiet for CREW_MISSION_RULES.leadHandoverMs loses the lead)
  beat = setInterval(() => { if (signed() && (activeJob() || live(env.engine().current())) && document.hidden) void env.engine().ping().catch(() => {}); }, 20000);
}
export function resetInvites() {
  MI.card = null; MI.pick = null; MI.join = null; MI.seen.clear(); MI.dismissed.clear(); MI.pollT = 0; MI.busy = false; MI.fade = null; MI.launching = false; MI.choice = null;
  if (MI.track && objActive(MI.track)) objClear();
  MI.track = ""; MI.trackKey = ""; MI.lastJob = null; pinging = false; emit();
}

// the cards (browser only; never in the headless checks): a React root of its own over the game
let hudOn = false;
export function mountInviteHud() {
  heartbeat();
  if (hudOn || globalThis.__DD_HEADLESS || typeof document === "undefined" || !document.body) return;
  hudOn = true;
  import("../ui/InviteHud.jsx").then((m) => m.mountInviteHud()).catch(() => { hudOn = false; });
}

// Stage 22.1: the shared activity manager every minigame runs on (stage 21's sumo/drag/casino/range reuse it too).
//
// What it gives an activity (register one with registerActivity):
//  - a start zone and map marker from its place in activity-places.js (never hardcoded coordinates);
//  - ENTER in the zone opens it (solo or with friends), friends join by walking or driving into the zone while it's open,
//    ENTER again starts now, BACKSPACE leaves at any time;
//  - one shared activity at a time: while a friend's is running, others can't open a second one;
//  - a synced countdown with the instructions on screen, then a timer or score, win / lose, a results table,
//    ENTER to play again, BACKSPACE (or waiting) to leave;
//  - interfering features switched off while it runs (police and wanted level, the cheat, weapons, races) as the
//    activity asks, and your health, weapons, cheat and vehicle saved before and put back after;
//  - safe when someone disconnects, the host leaves, you get wasted, or anyone cancels.
//
// Online, compact: every member sends ac = [sid, phase, score, done(0 playing, 1 finished, 2 out), extra];
// the host also sends ao = [sid, activity id, phase, seconds left, members, seed, params]. Times go as
// "seconds from now", so nobody needs a shared clock (same as the street race).
import { DEFAULT_BINDS, keyLabel } from "../config.js";
import { ui } from "./ctx.js";
import { net, online, scene } from "./00-scene.js";
import { landHeightAt } from "./02-city-build.js";
import { attachHeadlights, car, ownCar, set_car, vehicles } from "./04-vehicles.js";
import { beginSit, chars, player, session, startEnter, updateSeq } from "./05-player.js";
import { keys } from "./06-skids-input.js";
import { law } from "./11-wanted.js";
import { clearPolice, flash, lastFate, overlayT } from "./14-law-loop.js";
import { WI, curW, god, mouse, pl, set_god } from "./18-combat-core.js";
import { selectWeapon } from "./20-weapons.js";
import { race } from "./26-race-core.js";
import { inMatch } from "./38-wrestling.js";
import { allPlaces, exitSpot, hasPlace, inZone, place } from "./activity-places.js";
import { crew } from "./23-online.js";
import { registerMinigames } from "./minigames.js";
import { prizeId, requestPrize, serverMoney } from "./economy.js";   // 33.2: won runs pay a server prize
import { missionByMinigame } from "./missions/catalogue.js";   // 37.5: minigames that run as real missions
import { objActive, objBegin, objClear, objCrew, objEnd, objPaid, objProblems, registerObjSource } from "./objectives.js";   // 40.6: the objective tracker
import { CREW_RUN, crewLineOf, successorOf } from "./missions/crew-run.js";   // crew-mg: crew rules inside the jobs' runs

export const ACT_DEFS = [];          // registered activities, in order
export const PH = { lobby: 0, count: 1, run: 2, results: 3 };
const PHN = ["lobby", "count", "run", "results"];
export const ACT_CFG = { lobby: 15, soloLobby: 0.4, count: 5, results: 10, resync: 0.25 };

let declined = "";
let cur = null;                      // my activity (null when none)
let aT = 0;                          // the manager's clock (seconds, only runs while the game runs)
let hint = "";                       // start / join prompt over the HUD
let inviteSeen = "";
let lastNet = null;                  // what I last told friends (for the check)

export const actNow = () => aT;
export const actCur = () => cur;
export const actHint = () => hint;
export const actBusy = () => !!(cur && cur.phase !== "lobby");          // an activity is running for me
const flag = (d, k) => (typeof d[k] === "function" ? !!(cur && cur.ctx && d[k](cur.ctx)) : !!d[k]);
export const actBlocks = (what) => !!(cur && cur.phase !== "lobby" && flag(cur.def, "no" + what));   // police, cheats, weapons...
// a friend the activity hides from me (a hidden fugitive): no minimap dot, map pin or name tag
export const actHides = (id) => !!(cur && cur.phase === "run" && cur.def.hidePeer && cur.ctx && cur.def.hidePeer(id, cur.ctx));

export function registerActivity(def) {
  const d = { min: 1, max: 4, solo: true, noPolice: true, noCheats: true, noWeapons: false, noRaces: true, restore: true,
    lowWins: true, scoreLabel: "TIME", rules: [], ...def };
  // 40.6: every activity shows a title and at least one step on the objective tracker. `objectives` (optional): a list
  // of steps ({ id?, text, at?, kind?, count? }), or (ctx) => a list or { title?, subtitle?, steps, markers? }; without
  // it the tracker shows one made-up step (its blurb), and objAudit() lists it. A bad fixed list throws here.
  if (typeof d.name !== "string" || !d.name.trim()) throw new Error(`activity ${d.id}: needs a name (the tracker's title)`);
  if (Array.isArray(d.objectives)) { const bad = objProblems({ title: d.name, steps: d.objectives }); if (bad.length) throw new Error(`activity ${d.id} objectives: ${bad.join("; ")}`); }
  else if (d.objectives !== undefined && typeof d.objectives !== "function") throw new Error(`activity ${d.id} objectives: a list of steps or (ctx) => steps`);
  if (!d.srcFile) d.srcFile = callerFile();
  const k = ACT_DEFS.findIndex((q) => q.id === d.id);
  if (k >= 0) ACT_DEFS[k] = d; else ACT_DEFS.push(d);
  return d;
}
export const actDef = (id) => ACT_DEFS.find((d) => d.id === id) || null;
// the file that called registerActivity (for objAudit's grouping; dev only, "?" when the stack doesn't say)
function callerFile() {
  try {
    const lines = String(new Error().stack || "").split("\n").slice(1);
    for (const l of lines) { const m = l.match(/(src\/game\/[\w./-]+\.js)/); if (m && !/\/activity\.js$/.test(m[1])) return m[1].replace(/^src\/game\//, ""); }
  } catch { /* no stack */ }
  return "?";
}
// 40.6: the objective tracker's list for a run: the activity's own `objectives`, else its blurb as one default step
export function actObjectives(d, ctx) {
  let o = d.objectives, own = o !== undefined;
  try { if (typeof o === "function") o = o(ctx); } catch (e) { console.error(e); o = null; }
  if (Array.isArray(o)) o = { steps: o };
  const def = { title: d.name, steps: [{ text: shortText(d.objText || d.blurb) || "Win " + d.name, at: null, kind: "win" }] };
  if (!o || objProblems({ title: o.title || d.name, steps: o.steps }).length) { o = def; own = false; }
  return { title: o.title || d.name, subtitle: o.subtitle, steps: o.steps, markers: o.markers, defaults: !own };
}
registerObjSource("activities", () => { registerMinigames(); return ACT_DEFS.map((d) => ({ id: d.id, kind: "activity", file: d.srcFile, defaults: d.objectives === undefined })); });
// a blurb as a short step: its first sentence when it runs long
const shortText = (t) => { t = String(t || "").trim(); if (t.length <= 72) return t; const k = t.indexOf(". "); return (k > 12 && k < 88 ? t.slice(0, k + 1) : t.slice(0, 86).replace(/\s+\S*$/, "") + "…"); };
function objOpen(c) {
  const d = c.def, job = missionByMinigame(d.id), o = actObjectives(d, c.ctx);
  try {
    objBegin({ id: "a:" + d.id + ":" + c.sid, title: o.title, subtitle: o.subtitle || (job ? "JOB" : d.privatePlay ? "" : "ACTIVITY"), steps: o.steps, markers: o.markers,
      timer: durOf(c) && !d.privatePlay ? () => (cur === c && c.phase === "run" ? c.ctx.left : null) : null, job: job ? job.id : "", src: "activity", defaults: o.defaults,
      card: !d.privatePlay });
  } catch (e) { console.error(e); }
}
// the end of a run on the tracker: won, finished (not first) or out, with the reason and any measured payout
function objClose(c, won) {
  const d = c.def, mine = c.rows.findIndex((r) => r.me);
  const lines = c.rows.length > 1 && !d.teamScore && mine >= 0 ? [`${ordinal(mine + 1)} of ${c.rows.length}`] : [];
  const pay = d.objPayout ? Number(d.objPayout(c.ctx, won)) : null;
  objEnd({ pass: !!won, headline: won ? (missionByMinigame(d.id) ? "JOB DONE" : d.winText || "COMPLETE") : c.done === 1 ? (d.finishText || "FINISHED") : "FAILED",
    tone: won ? "good" : c.done === 1 ? "neutral" : "bad", reason: won ? "" : c.msg || (c.done === 1 ? "" : "Out"), payout: pay, lines });
}
const ordinal = (n) => n + (n % 10 === 1 && n % 100 !== 11 ? "st" : n % 10 === 2 && n % 100 !== 12 ? "nd" : n % 10 === 3 && n % 100 !== 13 ? "rd" : "th");
const placeOf = (d) => place(d.place || d.id);
const myId = () => (online() ? net.id : "me");
const myName = () => (net.name || "YOU").toUpperCase();
const fmtS = (s) => { s = Math.max(0, s); const m = Math.floor(s / 60), r = s - m * 60; return m + ":" + (r < 10 ? "0" : "") + r.toFixed(1); };
export const actFmt = fmtS;
const r2 = (x) => Math.round(x * 100) / 100;
const K = (id) => keyLabel((ui.cfgRef.current.binds || DEFAULT_BINDS)[id]);
const focus = () => (session.mode === "foot" ? player.pos : car.pos);

// which activity's start zone you're standing (or parked) in
export function zoneHere() {
  registerMinigames();
  const f = focus();
  for (const d of ACT_DEFS) { const p = placeOf(d); if (p && inZone(p, f.x, f.z) && (!d.near || d.near(f))) return d; }
  return null;
}
// a friend's open or running activity (there can only be one): { p, ao, def }
export function sharedActivity() {
  registerMinigames();
  if (!online()) return null;
  for (const p of net.peers.values()) {
    const ao = p.st && p.st.ao;
    if (ao && ao[2] < PH.results) { const def = actDef(ao[1]); if (def) return { p, ao, def }; }
  }
  return null;
}

function newAct(def, sid, owner) {
  return { def, sid, owner, phase: "lobby", members: [owner], lobbyEnd: 0, goAt: 0, startT: 0, endAt: 0, resT: 0,
    score: 0, done: 0, finT: 0, seed: 0, params: {}, rows: [], seen: {}, names: {}, snap: null, data: {}, extra: null, msg: "", res: null };
}
const isOwner = () => cur && cur.owner === myId();
// the time limit (a number, or a function of the ctx, e.g. shorter solo)
const durOf = (c) => { const du = c.def.duration; return typeof du === "function" ? (c.ctx ? du(c.ctx) : 0) : du || 0; };

// ---------------------------------------------------------------- keys
// ENTER ("race") and BACKSPACE ("quit"). Returns true when the activity used the key (the street race doesn't get it).
export function actKey(action) {
  registerMinigames();
  if (!cur && (action === "use" || action === "quit" || action.startsWith("Arrow"))) {
    const d = zoneHere();
    if (!d?.configure || sharedActivity() || cantStart(d)) return false;
    d.configure(action);
    if (d.readyRoom && online() && net.peers.size) open(d);
    return true;
  }
  if (cur?.phase === "lobby" && cur.def.readyRoom && cur.params.shared &&
      (action.startsWith("Arrow") || action === "use" || action === "race")) {
    cur.def.sharedKey(cur, action, isOwner());
    return true;
  }
  if (cur?.phase === "lobby" && cur.def.readyRoom && (action === "use" || action === "race")) {
    if (isOwner() && action === "race") cur.requestStart = true;
    else cur.def.lobbyKey(cur, action, isOwner());
    return true;
  }
  if (action === "quit") {
    if (!cur) return false;
    if (cur.phase === "lobby") { declined = cur.sid; flash("LEFT " + cur.def.name, "#ffd38a", 1.6); cur = null; return true; }
    leave("YOU LEFT " + cur.def.name);
    return true;
  }
  // stage 24: E ("use") picks a role in an open lobby (def.roles), or is the activity's own use key while it runs (def.onUse)
  if (action === "use") {
    if (!cur) return false;
    if (cur.phase === "lobby" && cur.def.roles) {
      const R = cur.def.roles, k = R.indexOf(cur.extra);
      cur.extra = R[(k + 1) % R.length];
      flash("YOU PICKED " + (cur.def.roleNames ? cur.def.roleNames[cur.extra] : cur.extra), cur.def.col || "#ffd34d", 1.4);
      return true;
    }
    if (cur.phase === "run" && cur.def.onUse && cur.ctx && !cur.done) return !!cur.def.onUse(cur.ctx);
    return false;
  }
  if (action !== "race") return false;
  if (cur?.phase === "run" && cur.def.onEnter) return cur.def.onEnter(cur.ctx);
  if (cur) {
    if (cur.phase === "lobby" && isOwner()) { cur.lobbyEnd = Math.min(cur.lobbyEnd, aT); return true; }
    if (cur.phase === "results" && crewRound() && !ownerGone()) {
      cur.retry = true;
      return true;
    }
    if (cur.phase === "results" && (isOwner() || ownerGone())) { replay(); return true; }
    return true;   // (no street race from inside an activity)
  }
  const d = zoneHere();
  if (!d) return false;
  const handled = open(d);
  if (cur?.def === d && cur.params.shared) d.sharedKey(cur, "race", isOwner());
  return handled;
}
// try to open an activity (from its zone). Returns true when handled.
export function open(d) {
  const why = cantStart(d);
  if (why) { flash(why, "#ff6b5c", 2.2); return true; }
  const sh = d.privatePlay ? null : sharedActivity();
  if (sh) {
    if (sh.def === d && sh.ao[2] === PH.lobby) {
      if (d.lobbyLimit && sh.ao[4].length >= d.lobbyLimit(sh.ao[6] || {})) { flash("MATCH FULL", d.col, 2); return true; }
      join(sh); return true; }
    flash(`${sh.p.name.toUpperCase()} IS PLAYING ${sh.def.name} · ONE ACTIVITY AT A TIME`, "#ffd38a", 2.6);
    return true;
  }
  cur = newAct(d, Math.random().toString(36).slice(2, 8), myId());
  if (d.settings) cur.params = d.settings();
  cur.seed = (Math.random() * 1e6) | 0;
  if (d.privatePlay) { begin(); go(); return true; }
  const friends = online() && net.peers.size > 0;
  cur.lobbyEnd = aT + (friends ? ACT_CFG.lobby : ACT_CFG.soloLobby);
  cur.waitReady = friends && d.readyRoom;
  // Only shorten ordinary lobbies when every invited crewmate has actually
  // joined the zone. Optional crew roles have a longer selection window.
  if (friends && !d.readyRoom && (!d.roles || d.crewPickTime) && crew.active()) cur.party = crew.snapshot().members;
  if (cur.waitReady) {
    cur.params.shared = 1;
    cur.acks = Object.create(null);
    cur.openedAt = aT;
    flash("SHARED RULES · STAY IN THE CIRCLE TO PLAY", d.col, 2);
  }
  else if (friends) flash(`${d.name} OPEN · FRIENDS HAVE ${ACT_CFG.lobby} s TO JOIN AT ${placeOf(d).name}`, d.col || "#ffd34d", 2.6);
  return true;
}
export function cantStart(d) {
  if (overlayT > 0) return "NOT NOW";
  if (law.stars > 0) return "LOSE THE COPS FIRST";
  if (race && race.phase !== "left" && race.phase !== "post") return "FINISH THE RACE FIRST";
  if (inMatch()) return "FINISH THE MATCH FIRST";
  if (d.needs === "foot" && session.mode !== "foot") return "GET OUT OF THE VEHICLE TO START " + d.name;
  if (d.needs === "car" && (session.mode !== "drive" || car.isHeli || car.wreck)) return "BRING A CAR TO START " + d.name;
  if (d.min > 1 && (!online() || net.peers.size + 1 < d.min)) return `${d.name} NEEDS ${d.min} PLAYERS`;
  if (!d.solo && (!online() || !net.peers.size)) return `${d.name} NEEDS FRIENDS ONLINE`;
  if (d.canStart) { const w = d.canStart(); if (w) return w; }
  return "";
}
function join(sh) {
  cur = newAct(sh.def, sh.ao[0], sh.p.id);
  cur.seed = sh.ao[5] || 0; cur.params = sh.ao[6] || {};
  if (sh.def.readyRoom) {
    cur.extra = cur.params.shared ? 1 : -1;
    cur.seq = sh.ao[7]?.[myId()] || 0;
    if (cur.params.shared) sh.def.syncRoom(cur, false);
  }
  cur.names[sh.p.id] = sh.p.name.toUpperCase();
  flash(`JOINED ${sh.p.name.toUpperCase()}'S ${sh.def.name}`, sh.def.col || "#ffd34d", 2);
}
function ownerGone() {
  if (!cur || isOwner()) return false;
  const p = net.peers.get(cur.owner);
  return !online() || !p || !p.st || !p.st.ao || p.st.ao[0] !== cur.sid;
}

// ---------------------------------------------------------------- save / switch off / put back
function snapshot() {
  const inv = {};
  for (const id in pl.inv) inv[id] = { ...pl.inv[id] };
  const drv = session.mode === "drive";
  return { hp: pl.hp, armor: pl.armor, inv, wi: pl.wi, god, mode: session.mode, drv,
    pos: player.pos.clone(), h: player.heading, car: drv ? car : null, carPos: drv ? car.pos.clone() : null, carH: drv ? car.heading : 0 };
}
function switchOff(d) {
  if (flag(d, "noPolice")) { law.stars = 0; law.heat = 0; law.reports.length = 0; law.contact = false; }
  if (flag(d, "noCheats") && god) set_god(false);
  if (flag(d, "noWeapons")) { mouse.l = false; keys.atk = false; if (!curW().melee && WI.fists != null) selectWeapon(WI.fists); }
}
// get out of whatever you're in, right now, standing at x, z facing h
export function dismountNow(x, z, h) {
  if (session.mode !== "foot") {
    scene.attach(player.rig.g);
    for (const ch of chars) { ch.attached = false; ch.seat = 0; ch.lean = 0; ch.reach = 0; ch.seq = { phase: "idle", t: 0 }; }
    session.mode = "foot";
    for (const dr of car.doors || []) dr.target = 0;
  }
  player.air = null; player.down = 0; player.tumble = null; player.vel.set(0, 0, 0);
  player.pos.set(x, landHeightAt(x, z, 0.5), z); player.heading = h || 0; player.tilt = 0;
  player.rig.g.position.copy(player.pos); player.rig.g.rotation.set(0, player.heading, 0, "YXZ");
}
// sit in a vehicle at the wheel straight away (no walk to the door)
export function seatNow(v) {
  if (session.mode !== "foot") dismountNow(v.pos.x, v.pos.z, v.heading);
  startEnter(v);
  for (const ch of chars) {
    ch.door = 0; ch.path = [[0, 0]];
    beginSit(ch, v);
    ch.seq.t = 0.999;
    updateSeq(ch, 1);
  }
  session.mode = "drive";
}
function putBack(s, d) {
  if (s.god !== god) set_god(s.god);
  if (d.privatePlay) { pl.wi = s.wi; return; }
  pl.hp = Math.max(1, s.hp); pl.armor = s.armor;
  for (const id in s.inv) if (pl.inv[id]) Object.assign(pl.inv[id], s.inv[id]);
  if (pl.inv[(curW() || {}).id] && s.wi != null) pl.wi = s.wi;
  if (!d.restore) return;
  const p = placeOf(d);
  const v = s.car;
  if (v && vehicles.includes(v) && !v.wreck) {
    v.pos.copy(s.carPos); v.heading = s.carH; v.vel.set(0, 0, 0); v.vy = 0; v.steer = 0; v.airborne = false; v.lastGH = s.carPos.y;
    v.group.position.copy(v.pos); v.group.rotation.set(0, v.heading, 0);
    seatNow(v);
    return;
  }
  const [x, z] = s.mode === "foot" ? [s.pos.x, s.pos.z] : exitSpot(p);
  dismountNow(x, z, s.mode === "foot" ? s.h : p.h);
  if (car !== ownCar && session.mode === "foot" && !vehicles.includes(car)) { set_car(ownCar); attachHeadlights(ownCar); }
}

// ---------------------------------------------------------------- the activity's view of things
function ctxFor() {
  const c = cur;
  return {
    get sid() { return c.sid; }, get seed() { return c.seed; }, get params() { return c.params; }, get data() { return c.data; },
    get members() { return c.members; }, get slot() { return Math.max(0, c.members.indexOf(myId())); },
    get solo() { return c.members.length === 1; }, get done() { return c.done; }, get owner() { return c.owner === myId(); }, get me() { return myId(); },
    // crew-mg (missions/crew-run.js): a job's run with a crew; the members still in (not out for good, not gone); the
    // whole crew is out; one player left (they do both halves at the solo pace)
    get crewJob() { return !!c.crewJob; }, get crewIn() { return crewInOf(c); }, crewOut() { return crewInOf(c).length === 0; },
    get soloNow() { return crewInOf(c).length < 2; },
    // crew-mg2: where a member was last seen in this run ({ x, y, z }: their car's place if driving), kept after they
    // leave or go quiet (a job drops what they carried there)
    spotOf(id) { return (c.spots && c.spots[id]) || null; },
    get t() { return aT - c.startT; }, get left() { const du = durOf(c); return du ? du - (aT - c.startT) : Infinity; },
    place: placeOf(c.def),
    finish(score) { if (c.done) return; c.done = 1; c.score = score ?? aT - c.startT; c.finT = aT; },
    lose(msg) { if (c.done) return; c.done = 2; c.msg = msg || ""; c.finT = aT; if (c.extra == null && msg) c.extra = String(msg).slice(0, 16); },
    setScore(s) { c.score = s; },
    setExtra(e) { c.extra = e; },
    peers() {   // the other members' latest: [{ id, name, phase, score, done, extra }]
      const out = [];
      for (const id of c.members) {
        if (id === myId()) continue;
        const p = net.peers.get(id), ac = p && p.st && p.st.ac;
        if (ac && ac[0] === c.sid) c.seen[id] = ac;
        const a = c.seen[id];
        out.push({ id, name: (p && p.name.toUpperCase()) || c.names[id] || "PLAYER", gone: !p || ((c.def.readyRoom || ((c.def.trackDepartures || c.crewJob) && a)) && ac?.[0] !== c.sid), phase: a ? a[1] : 0, score: a ? a[2] : 0, done: a ? a[3] : 0, extra: a ? a[4] : null, p, hp: a?.[5], armor: a?.[6] });
      }
      return out;
    },
    // stage 23: the host's shared state (def.hostNet) as last received: { d, age } (null for the host, or none yet)
    host() {
      if (c.owner === myId()) return null;
      const p = net.peers.get(c.owner), ao = p && p.st && p.st.ao;
      if (ao && ao[0] === c.sid && ao[7] != null) { if (ao !== c.hostAo) { c.hostAo = ao; c.hostT = aT; } return { d: ao[7], age: aT - c.hostT, p }; }
      return c.hostAo && c.hostAo[7] != null ? { d: c.hostAo[7], age: aT - c.hostT, p } : null;
    },
    hud(html) { c.hudX = html; },
    big(text, col) { bigFlash(text, col); },
  };
}

// ---------------------------------------------------------------- crew-mg: the crew rules inside a job's run
// the members still in a run: me unless I'm out for good; a friend while their game is still in this run (sending its
// state for it) and not out for good. (Downed and waiting for a revive is still in.)
function crewInOf(c) {
  const me = myId(), out = [];
  for (const id of c.members) {
    if (id === me) { if (c.done !== 2) out.push(id); continue; }
    const p = net.peers.get(id), ac = p && p.st && p.st.ac;
    if (ac && ac[0] === c.sid) c.seen[id] = ac;
    const a = c.seen[id];
    if (!p || (a && ac?.[0] !== c.sid)) continue;   // gone, or left the run
    if (a && a[3] === 2) continue;                   // out for good
    out.push(id);
  }
  return out;
}
const inRun = (c, id) => id === myId() || (() => { const p = net.peers.get(id), ac = p && p.st && p.st.ac; return !!(ac && ac[0] === c.sid); })();
const outOf = (c, id) => (id === myId() ? c.done === 2 : !!(c.seen[id] && c.seen[id][3] === 2));
// the run's host is gone (left it, or their game went quiet) for CREW_RUN.handoverS: the next member still in the run
// takes over. The job's adoptHost(ctx, the old host's last state) rebuilds the host's side on the new host's game; the
// new host also takes the lead on the server (the minigame bridge: engine.js claimLead). A job without adoptHost keeps
// its old rule (its own "HOST LEFT").
function hostGone(c, dt) {
  c.goneT = (c.goneT || 0) + dt;
  if (c.goneT < CREW_RUN.handoverS) return false;
  const old = c.owner, next = successorOf(c.members, old, (id) => inRun(c, id), (id) => outOf(c, id));
  if (!next) return false;
  const last = c.lastAo && c.lastAo[0] === c.sid ? c.lastAo[7] : null;
  c.owner = next; c.goneT = 0; c.handovers = (c.handovers || 0) + 1;
  c.params = { ...(c.params || {}), hv: ((c.params && c.params.hv) | 0) + 1 };   // (a host that comes back sees it and gives way)
  c.hostAo = null; c.lastAo = null;   // (the old host stays on the roster, gone: slots and roles keep their numbers)
  const nm = (id) => (net.peers.get(id) && net.peers.get(id).name) || c.names[id] || "A TEAMMATE";
  if (next === myId()) {
    try { c.def.adoptHost(c.ctx, last); } catch (e) { console.error(e); }
    flash("THE LEADER LEFT · YOU LEAD THE JOB NOW", "#ffd34d", 2.6);
    withJobs(c, (j) => { if (j.takeLead) j.takeLead(c.def, c.ctx); });
  } else flash(`THE LEADER LEFT · ${String(nm(next)).toUpperCase()} LEADS THE JOB NOW`, "#ffd34d", 2.6);
  return true;
}
// crew-mg2: each member's last place in the run (ctx.spotOf), kept when they go: a job drops their loot there
function trackSpots(c) {
  const me = myId(), S = c.spots || (c.spots = {});
  for (const id of c.members) {
    if (id === me) { const p = session.mode === "drive" && car ? car.pos : player.pos; S[id] = { x: p.x, y: p.y || 0, z: p.z }; continue; }
    const p = net.peers.get(id);
    if (!p) continue;
    const v = p.st && p.st.m === "d" && p.veh ? p.veh.pos : null;
    if (v) S[id] = { x: v.x, y: v.y || 0, z: v.z };
    else if (Number.isFinite(p.x) && Number.isFinite(p.z)) S[id] = { x: p.x, y: Number.isFinite(p.y) ? p.y : 0, z: p.z };
  }
}
// the tracker's crew line (missions/crew-run.js crewLineOf): each member in the run's order, who hosts (leads) it, and
// who is in, down (waiting for a revive: crew-rescue.js signals), out for good or gone
function crewRows(c) {
  const me = myId();
  return c.members.map((id) => {
    if (id === me) return { name: "YOU", me: true, lead: c.owner === me, state: downedCheck() ? "down" : c.done === 2 ? "out" : c.done === 1 ? "done" : "in" };
    const p = net.peers.get(id), ac = p && p.st && p.st.ac, a = c.seen[id];
    const name = (p && p.name) || c.names[id] || "PLAYER", lead = c.owner === id;
    if (!p || (a && ac?.[0] !== c.sid)) return { name, lead, state: "gone" };
    if (a && a[3] === 2) return { name, lead, state: "out" };
    if (p.rescue && p.rescue.down && p.crewHp === 0) return { name, lead, state: "down", left: p.rescue.left };
    return { name, lead, state: a && a[3] === 1 ? "done" : "in" };
  });
}
// the crew's result on a crew job: someone in the run finished it and the job's own shared state says it's won (the
// job's result() asked as if I had finished too); a member out for good shares the crew's win
function crewWon(c, rows) {
  if (!rows.some((r) => r.done === 1)) return false;
  if (!c.def.result) return true;
  try { return !!c.def.result(Object.create(c.ctx, { done: { value: 1 } }), rows); } catch (e) { console.error(e); return false; }
}

// ---------------------------------------------------------------- phases
function begin() {
  const d = cur.def;
  cur.phase = "count";
  cur.snap = snapshot();
  cur.score = 0; cur.done = 0; cur.finT = 0; cur.msg = ""; cur.data = {}; cur.extra = null; cur.seen = {}; cur.keepPlace = false;
  cur.ctx = ctxFor();
  cur.crewJob = !!missionByMinigame(d.id) && cur.members.length > 1;   // crew-mg
  if (flag(d, "noPolice")) clearPolice();
  switchOff(d);
  if (d.setup) d.setup(cur.ctx);
  objOpen(cur);   // 40.6: the objective tracker for this run (after setup, so steps can point at what it placed)
}
function go() {
  cur.phase = "run"; cur.startT = aT;
  if (cur.def.onGo) cur.def.onGo(cur.ctx);
  const c = cur, cheated = !!(c.snap && c.snap.god);
  withJobs(c, (j) => j.go(c.def, c.ctx, { cheated }));   // 37.5: a signed-in leader reserves the job, a crew member joins it
  if (!cur.def.privatePlay) bigFlash("GO!", "#9fe870");
}
function rowsNow() {
  const me = myId(), rows = [{ id: me, name: myName(), me: true, score: cur.score, done: cur.done, msg: cur.msg }];
  for (const q of cur.ctx ? cur.ctx.peers() : []) rows.push({ id: q.id, name: q.name, score: q.score, done: q.gone && !q.done ? 2 : q.done, msg: q.gone && !q.done ? "LEFT" : typeof q.extra === "string" ? q.extra : "" });
  if (cur.def.aiRows) for (const r of cur.def.aiRows(cur.ctx) || []) rows.push(r);
  // Use the same precision as the online packet, including on the local driver.
  if (cur.def.photoFinish) for (const row of rows) row.score = r2(row.score);
  const lw = cur.def.lowWins;
  rows.sort((a, b) => ((a.done === 1 ? 0 : a.done === 2 ? 2 : 1) - (b.done === 1 ? 0 : b.done === 2 ? 2 : 1)) || (lw ? a.score - b.score : b.score - a.score) || ((cur.def.photoFinish || cur.def.teamScore) ? cur.members.indexOf(a.id) - cur.members.indexOf(b.id) : 0));
  return rows;
}
function toResults() {
  if (cur.phase === "results") return;
  if (!cur.done) cur.ctx.lose(durOf(cur) && cur.ctx.left <= 0 ? "TIME UP" : "");
  cur.phase = "results"; cur.resT = aT;
  cur.rows = rowsNow();
  const mine = cur.rows.findIndex((r) => r.me);
  let won = cur.def.result ? cur.def.result(cur.ctx, cur.rows) : (cur.done === 1 && mine === 0);
  if (cur.crewJob && !won && crewWon(cur, cur.rows)) { won = true; cur.crewWin = true; }   // crew-mg: the crew finished it
  cur.res = { won, place: mine + 1 };
  const loot = won && cur.def.missionLoot ? cur.def.missionLoot(cur.ctx) : 0;   // 37.5: what the game measured (before onEnd tidies up)
  if (cur.def.onEnd) cur.def.onEnd(cur.ctx, cur.res);
  if (objActive("a:" + cur.def.id + ":" + cur.sid)) objClose(cur, won);   // 40.6: the pass / fail card
  if (missionByMinigame(cur.def.id)) jobEnd(cur, won, loot);   // 37.5: paid by the mission, not as a prize
  else if (won) runPrize(cur);
  bigFlash(won ? (cur.def.winText || "YOU WIN") : cur.done === 1 ? (cur.def.finishText || "FINISHED") : cur.msg || "OUT", won ? "#ffd34d" : cur.done === 1 ? "#9fe870" : "#ff6b5c");
}
// 33.2: a won run asks the server for its prize (signed in only; worker/prizes.js decides the amount and pays a run
// once). Nothing while iamgod is on, or if it was on when the run started (activities switch it off while they run).
function runPrize(c) {
  if (!serverMoney() || god || (c.snap && c.snap.god) || missionByMinigame(c.def.id)) return;
  const p = requestPrize(c.def.id, prizeId(c.sid));
  if (p && p.then) p.then((r) => { if (r && r.ok && r.amount > 0) objPaid("a:" + c.def.id + ":" + c.sid, r.amount); }).catch(() => {});   // 40.6
}
// 37.5: BOUNTY BOARD, LAST STAND and the Meridian Job are real missions (src/game/missions/data/existing.js). The
// mission engine (missions/engine.js) registers its minigame bridge here when it loads; when the run starts, a
// signed-in leader reserves the job (crew members accept its invite), a win reports the measured loot and the server
// pays once, a loss or leaving early fails it. Guests: no bridge call unless they took the job on the board (for fun,
// no API call either way), so their play and their local wallet stay as they were.
let jobBridge = null;
export function setMissionBridge(b) { jobBridge = b || null; }
// 37.8: crew-rescue.js says when you're downed (waiting for a teammate's revive) rather than out
let downedCheck = () => false;
export function setDownedCheck(f) { downedCheck = typeof f === "function" ? f : () => false; }
function withJobs(c, f) {
  if (!missionByMinigame(c.def.id)) return;
  if (jobBridge) { f(jobBridge); return; }
  if (!serverMoney()) return;   // a guest with no board job: nothing to do
  import("./missions/engine.js").then(() => { if (jobBridge) f(jobBridge); }).catch(() => { /* no missions this run */ });
}
function jobEnd(c, won, loot = 0, how = {}) {
  if (c.jobEnded) return;
  c.jobEnded = true;
  withJobs(c, (j) => j.end(c.def, c.ctx, !!won, loot, how));
}
// tidy up and put everything back (cancel, leave, results over)
function wrapUp(keepPlace) {
  if (!cur) return;
  const d = cur.def;
  // 37.5: left or cancelled mid-run (crew-mg: on a job whose run can change hosts (adoptHost) the friends still in carry
  // on and a leader hands the lead over; otherwise it ends for them too, as before)
  if (cur.ctx && (cur.phase === "count" || cur.phase === "run")) jobEnd(cur, false, 0, { left: true, crewOn: cur.crewJob && !!d.adoptHost && crewInOf(cur).some((id) => id !== myId()) });
  if (cur.ctx && d.cleanup) { try { d.cleanup(cur.ctx); } catch (e) { console.error(e); } }
  // 40.6: a run that ends without results (left, cancelled, out in the countdown): fail card, or nothing for a table
  if (objActive("a:" + d.id + ":" + cur.sid)) {
    if (d.privatePlay) objClear();
    else objEnd({ pass: false, reason: cur.objWhy || (lastFate && overlayT > 0 ? (lastFate === "busted" ? "BUSTED" : "WASTED") : "You left") });
  }
  if (cur.snap) putBack(cur.snap, keepPlace ? { ...d, restore: false } : d);
  cur = null;
  hud(""); res(""); bigFlash("");
}
export function leave(msg) {
  if (!cur) return;
  if (cur.phase === "run" && !cur.done) cur.done = 2;
  if (msg) flash(msg, "#ffd38a", 1.8);
  wrapUp(cur.keepPlace);
}
export function cancel(msg) { if (!cur) return; flash(msg || (cur.def.name + " CANCELLED"), "#ff6b5c", 2.2); cur.objWhy = "Cancelled"; wrapUp(false); }
function crewRound() {
  return online() && !cur.def.readyRoom && (!cur.def.roles || cur.def.crewPickTime) && cur.members.length > 1 &&
    cur.members.every(id => crew.includes(id));
}
// A vote is scoped to this specific round and expires with its results.
// The owner creates one fresh countdown. Only a voter in that same round
// follows it, using the ordinary cleanup, setup and clock synchronization.
function startRetry(ao) {
  const old = cur, d = old.def;
  const params = ao ? ao[6] : { ...(d.nextParams ? d.nextParams(old.params, old.ctx) : old.params), retryOf: old.sid };
  wrapUp(old.keepPlace);
  cur = newAct(d, ao ? ao[0] : Math.random().toString(36).slice(2, 8), old.owner);
  cur.members = old.members.slice();
  cur.names = old.names;
  cur.params = params;
  cur.seed = ao ? ao[5] : (Math.random() * 1e6) | 0;
  begin();
  cur.goAt = aT + (ao ? (ao[2] === PH.count ? ao[3] : 0) : ACT_CFG.count);
}
function replay() {
  const d = cur.def, solo = cur.members.length === 1, prm = d.nextParams ? d.nextParams(cur.params, cur.ctx) : {};
  wrapUp(cur.keepPlace);
  if ((zoneHere() === d || solo) && open(d) && cur && cur.def === d) cur.params = prm;
}

// ---------------------------------------------------------------- per frame
// world ticks (stage 22.4): an activity's place that has to move every frame (moving platforms on the shared clock,
// shown to friends who aren't playing too) registers one; told my activity and phase and any friend's running one
const TICKS = [];
export function onActivityTick(f) { if (!TICKS.includes(f)) TICKS.push(f); }
export function stepActivity(dt, now) {
  registerMinigames();
  aT += dt;
  hint = "";
  const me = myId();
  // Two people can edit before either offer crosses the network. Elect
  // one host by ID, independent of packet order, before freezing the roster.
  if (cur?.phase === "lobby" && (cur.params.shared || cur.def.crewPickTime) && isOwner()) {
    for (const p of net.peers.values()) {
      const ao = p.st?.ao;
      if (ao?.[1] === cur.def.id && ao[2] === PH.lobby && (ao[6]?.shared || cur.def.crewPickTime) && p.id < me) {
        const start = cur.requestStart, pick = cur.extra;
        join({p, ao, def:cur.def});
        if (cur.def.crewPickTime) cur.extra = pick;
        if (start && cur.params.shared) cur.def.sharedKey(cur, "race", false);
        break;
      }
    }
  }
  const sh = cur ? null : sharedActivity();
  for (const f of TICKS) f(dt, now ?? aT, cur ? cur.def : null, cur ? cur.phase : null, sh && sh.ao[2] >= PH.count ? sh.def : null);
  if (!cur) {
    const zd = zoneHere();
    if (zd?.privatePlay) {
      hint = K("race") + " — " + zd.near(focus());
      hud("");
      return;
    }
    if (sh && sh.ao[2] === PH.lobby && inviteSeen !== sh.ao[0]) {
      inviteSeen = sh.ao[0];
      flash(`${sh.p.name.toUpperCase()} OPENED ${sh.def.name} · GO TO ${placeOf(sh.def).name} TO JOIN`, sh.def.col || "#ffd34d", 4);
    }
    if (!zd) declined = "";
    if (sh?.def.readyRoom && sh.ao[2] === PH.lobby &&
        (zd !== sh.def || !sh.ao[6]?.shared || declined === sh.ao[0])) {
      if (zd === sh.def) hint = K("race") + " — JOIN " + zd.name;
      hud("");
      return;
    }
    if (sh && sh.ao[2] === PH.lobby && zd === sh.def && !cantStart(sh.def)) join(sh);   // walk or drive in to join
    else if (zd) hint = sh ? `${sh.def.name} RUNNING · ONE ACTIVITY AT A TIME` : `${K("race")} — START ${zd.name}${zd.min > 1 ? ` (${zd.min}+ PLAYERS)` : online() && net.peers.size ? " · FRIENDS CAN JOIN" : ""}`;
    if (!sh && zd?.configure && !cantStart(zd)) hint += " · " + zd.settingLabel(K);
    if (!sh && zd?.setupCard && !cantStart(zd)) hud(zd.setupCard());
    else hud(sh && sh.ao[2] === PH.lobby ? `<b style="color:${sh.def.col || "#ffd34d"}">${sh.def.name} OPEN</b> · ${esc(sh.p.name)} · joins close in ${Math.max(0, Math.ceil(sh.ao[3]))}s · ${placeOf(sh.def).name}` : "");
    if (!cur) return;
  }
  const d = cur.def, owner = isOwner();
  // wasted or busted while playing: out, and the respawn takes over (no teleport back). 37.8: downed on a crew job's
  // run (crew-rescue.js, set through setDownedCheck) isn't out yet: a teammate has 30 s to revive you
  if ((cur.phase === "count" || cur.phase === "run") && overlayT > 0 && !downedCheck()) {
    cur.keepPlace = true;   // the respawn takes you; nothing teleports you back after
    if (cur.phase === "count") { cur.done = 2; flash("OUT OF " + d.name, "#ff6b5c", 2); wrapUp(true); return; }
    if (!cur.done) { cur.ctx.lose(lastFate === "busted" ? "BUSTED" : "WASTED"); if (d.onOut) d.onOut(cur.ctx); }
  }
  if (d.privatePlay) {
    if (cur.done || !d.near(focus()) || session.mode !== "foot") { wrapUp(true); return; }
    switchOff(d);
    hud("");
    res(d.panel(dt, cur.ctx));
    return;
  }
  if (online() === false && cur.owner !== "me" && cur.phase !== "results") {   // I lost the connection
    if (cur.phase === "run" && d.solo && !d.readyRoom) { cur.owner = "me"; cur.members = ["me"]; flash("CONNECTION LOST · CARRYING ON SOLO", "#ffd38a", 2.4); }
    else { cancel("CONNECTION LOST · " + d.name + " ENDED"); return; }
  }
  if (cur.phase === "count" || cur.phase === "run") switchOff(d);
  if (cur.phase === "lobby") {
    const room = () => d.roomCard(cur, me, lobbyPicks(), id => id === me ? "YOU" : esc(net.peers.get(id)?.name || "Player"));
    if (owner) {
      cur.members = [me];
      for (const p of net.peers.values()) { const ac = p.st && p.st.ac; if (ac && ac[0] === cur.sid && ac[3] !== 2) { cur.members.push(p.id); cur.names[p.id] = p.name.toUpperCase(); } }
      const limit = d.lobbyLimit ? d.lobbyLimit(cur.params) : d.max;
      if (cur.members.length > limit) cur.members.length = limit;
      if (zoneHere() !== d) { cancel(d.name + " CANCELLED · YOU LEFT THE START"); return; }
      if (cur.party && cur.members.length >= d.min && cur.party.length === cur.members.length &&
          cur.party.every(id => cur.members.includes(id) && crew.includes(id))) {
        cur.quickStart ??= aT + (d.crewPickTime || 1.5);
      } else cur.quickStart = null;
      const left = Math.max(0, Math.min(cur.lobbyEnd, cur.quickStart ?? Infinity) - aT);
      hint = `${K("race")} — START NOW${d.roles ? ` · ${K("use")} — PICK ROLE` : ""} · ${K("quit")} — CANCEL`;
      if (d.readyRoom && cur.params.shared) {
        for (const id of cur.members.slice(1)) {
          const packet = net.peers.get(id).st.ac[5];
          if (!Array.isArray(packet)) continue;
          const [seq, changes, start] = packet;
          if (!Number.isSafeInteger(seq) || seq <= (cur.acks[id] || 0)) continue;
          d.applyRules(cur.params, changes);
          cur.acks[id] = seq;
          if (start === true) cur.requestStart = true;
        }
        d.syncRoom(cur, true);
        hint = K("quit") + " — CANCEL";
      }
      if (d.readyRoom) hud(room());
      else hud(card(d, `${cur.members.length} player${cur.members.length > 1 ? "s" : ""} · starts in ${Math.ceil(left)}s${pickLine(d)}`));
      if (d.readyRoom && (cur.requestStart || (!cur.waitReady && aT >= cur.lobbyEnd))) {
        // Do not freeze a one-player roster while an in-circle player's
        // first membership snapshot is still in flight.
        if (cur.params.shared) {
          const missing = [...net.peers.values()].find(p => p.st?.m === "f" && p.st.p &&
            inZone(placeOf(d), p.st.p[0], p.st.p[2]) && !cur.members.includes(p.id));
          if (missing || (cur.members.length === 1 && aT - cur.openedAt < .6)) {
            cur.waitSince ??= aT;
            if (aT - cur.waitSince > 3) {
              cur.requestStart = false; cur.waitSince = null;
              flash("WAITING FOR PLAYERS · REJOIN OR STEP OUT OF THE CIRCLE", d.col, 3);
            }
            return;
          }
        }
        cur.requestStart = false; cur.waitSince = null;
        const issue = d.confirm(cur, lobbyPicks());
        if (issue) { flash(issue, "#ffd38a", 2); return; }
        begin(); cur.goAt = aT + ACT_CFG.count;
      } else if (!d.readyRoom && left <= 0) {
        if (cur.members.length < d.min) { cancel(`${d.name} NEEDS ${d.min} PLAYERS`); return; }
        if (d.lobbyAssign) cur.params = { ...(cur.params || {}), ...d.lobbyAssign(lobbyPicks(), cur.members.slice(), cur.params || {}) };
        begin(); cur.goAt = aT + ACT_CFG.count;
      }
    } else {
      const p = net.peers.get(cur.owner), ao = p && p.st && p.st.ao;
      if (!ao || ao[0] !== cur.sid) { cancel(d.name + " CANCELLED"); return; }
      if (zoneHere() !== d && ao[2] === PH.lobby) { flash("LEFT THE " + d.name + " LOBBY", "#ffd38a", 1.6); cur = null; hud(""); return; }
      cur.members = ao[4] || cur.members; cur.seed = ao[5] || cur.seed; cur.params = ao[6] || cur.params;
      hint = `${d.roles ? `${K("use")} — PICK ROLE · ` : ""}${K("quit")} — LEAVE`;
      if (d.readyRoom) {
        hint = K("race") + " — READY · " + K("quit") + " — LEAVE";
        if (cur.params.shared && ao[2] === PH.lobby) {
          if (ao[7]?.[me] === cur.seq) { cur.changes = null; cur.startVote = false; }
          d.syncRoom(cur, false);
          hint = K("quit") + " — LEAVE";
        }
        hud(room());
      } else hud(card(d, `${cur.members.length} player${cur.members.length > 1 ? "s" : ""} · ${esc(p.name)} starts it${ao[2] === PH.lobby ? ` · ${Math.ceil(Math.max(0, ao[3]))}s` : ""}${pickLine(d)}`));
      if (ao[2] >= PH.count) {
        if (!(ao[4] || []).includes(me)) { flash(d.name + " FULL", "#ff6b5c", 2); cur = null; hud(""); return; }
        begin(); cur.goAt = aT + (ao[2] === PH.count ? ao[3] : 0);
      }
    }
    return;
  }
  // crew-mg: a host whose game went quiet long enough for the crew to hand the run over gives way to the new host when
  // it comes back (the new host's run has a higher hand-over count, params.hv); the job's yieldHost tidies its side
  if (owner && cur.crewJob && cur.phase === "run") {
    const hv = (cur.params && cur.params.hv) | 0;
    for (const id of cur.members) {
      const ao = id === me ? null : net.peers.get(id)?.st?.ao;
      if (!ao || ao[0] !== cur.sid || !(((ao[6] && ao[6].hv) | 0) > hv)) continue;
      cur.owner = id; cur.params = ao[6]; cur.lastAo = ao;
      if (d.yieldHost) { try { d.yieldHost(cur.ctx); } catch (e) { console.error(e); } }
      flash("YOUR GAME WENT QUIET · " + String(net.peers.get(id).name || "A TEAMMATE").toUpperCase() + " LEADS THE JOB NOW", "#ffd38a", 2.6);
      return;
    }
  }
  if (!owner && cur.phase !== "results") {   // follow the host's clock and phase
    const p = net.peers.get(cur.owner), ao = p && p.st && p.st.ao;
    if (ao && ao[0] === cur.sid) {
      cur.lastAo = ao; cur.goneT = 0;   // crew-mg: the host's last state (a new host starts from it)
      if (cur.phase === "count" && ao[2] === PH.count && Math.abs(aT + ao[3] - cur.goAt) > ACT_CFG.resync) cur.goAt = aT + ao[3];
      if (cur.phase === "count" && ao[2] >= PH.run) cur.goAt = aT;
      if (ao[2] === PH.results && cur.phase === "run") toResults();
    } else if (cur.phase === "count" || d.readyRoom) { cancel(d.name + " CANCELLED · HOST LEFT"); return; }
    else if (cur.phase === "run" && cur.crewJob && d.adoptHost && online() && hostGone(cur, dt)) return;   // crew-mg
  }
  if (cur.phase === "count") {
    const left = cur.goAt - aT;
    hud(card(d, ((typeof d.rules === "function" ? d.rules(cur.ctx) : d.rules) || []).map((r) => esc(r)).join("<br>"), true));
    if (left > 0 && left <= 3) bigFlash(String(Math.ceil(left)), "#ffd34d");
    else if (left > 3) bigFlash("");
    if (d.stepCount) d.stepCount(dt, cur.ctx, left);
    if (left <= 0) go();
    return;
  }
  if (cur.phase === "run") {
    if (aT - cur.startT > 0.8) bigFlash("");
    cur.hudX = "";
    if (cur.crewJob) trackSpots(cur);   // crew-mg2: where each member is (a job drops a leaver's loot there)
    // (crew-mg: a host out for good keeps running a hostWhileOut job's shared side while the crew plays on)
    if (d.step && (!cur.done || (owner && cur.crewJob && cur.done === 2 && d.hostWhileOut && !cur.ctx.crewOut()))) d.step(dt, cur.ctx);
    if (cur.phase !== "run") return;
    // crew-mg: the crew line on the tracker, under the job's own steps
    if (cur.crewJob && objActive("a:" + d.id + ":" + cur.sid) && (cur.lineT = (cur.lineT || 0) - dt) <= 0) { cur.lineT = CREW_RUN.lineEvery; objCrew(crewLineOf(crewRows(cur))); }
    const du = durOf(cur), tl = du ? du - (aT - cur.startT) : Infinity;
    if (tl <= 0 && !cur.done) cur.ctx.lose("TIME UP");
    const sc = cur.done === 1 && d.scoreLabel === "TIME" ? fmtS(cur.score) : d.scoreLabel === "TIME" ? fmtS(aT - cur.startT) : String(Math.round(cur.score));
    // (no prompt while it runs: the usual ones, like getting into a car, still show; quitting is on the card)
    if (d.readyRoom && cur.hudX && !cur.data.dead && cur.data.ph === "fight") hud(cur.hudX);
    else if (d.resultsCard && cur.hudX) hud(cur.hudX + `<div style="opacity:.65;font-size:11px">${K("quit")} quit</div>`);
    else hud(`<b style="color:${d.col || "#ffd34d"}">${d.name}</b> · ${d.scoreLabel === "TIME" ? "" : d.scoreLabel + " "}${sc}${du ? ` · ${fmtS(Math.max(0, tl))} left` : ""}${cur.done ? ` · <b>${cur.done === 1 ? "FINISHED" : esc(cur.msg || "OUT")}</b> · waiting for the others` : ""}${cur.hudX ? "<br>" + cur.hudX : ""}<div style="opacity:.6;font-size:11px">${K("quit")} ${cur.done ? "leave" : "quit"}</div>`);
    // the end: everyone done, the time limit, or the host says so
    const others = cur.ctx.peers(), allDone = cur.done && others.every((q) => q.done || q.gone);
    if ((owner || ownerGone()) && (allDone || tl <= -1)) toResults();
    else if (cur.members.length === 1 && cur.done) toResults();
    return;
  }
  if (cur.phase === "results") {
    const left = ACT_CFG.results - (aT - cur.resT);
    hud("");
    if (crewRound()) {
      const ao = net.peers.get(cur.owner)?.st?.ao;
      if (!owner && cur.retry && ao?.[6]?.retryOf === cur.sid && ao[0] !== cur.sid && ao[1] === d.id &&
          (ao[2] === PH.count || ao[2] === PH.run) && Array.isArray(ao[4]) &&
          ao[4].length === cur.members.length && cur.members.every((id, i) => ao[4][i] === id)) {
        startRetry(ao);
        return;
      }
      let votes = cur.retry ? 1 : 0;
      for (const id of cur.members) {
        const ac = net.peers.get(id)?.st?.ac;
        if (ac?.[0] === cur.sid && ac[1] === PH.results && ac[5] === "retry") votes++;
      }
      if (owner && votes === cur.members.length) { startRetry(null); return; }
      hint = (cur.retry ? "RETRY" : K("race") + " — VOTE RETRY") + " " + votes + "/" + cur.members.length + " · " + K("quit") + " — LEAVE";
      res(resultsHtml(d, left, false) + "<div>" + esc(hint) + "</div>");
      if (aT - cur.resT > .9) bigFlash("");
      if (left <= 0) wrapUp(cur.keepPlace);
      return;
    }
    res(resultsHtml(d, left, owner || ownerGone() || cur.members.length === 1));
    hint = (owner || ownerGone() || cur.members.length === 1) ? `${K("race")} — PLAY AGAIN · ${K("quit")} — LEAVE` : `${K("quit")} — LEAVE`;
    if (aT - cur.resT > 0.9) bigFlash("");
    if (left <= 0) wrapUp(cur.keepPlace);
  }
}

// stage 24: everyone's role pick in the lobby (sent as ac[4]): { id: pick or 0 }
function lobbyPicks() {
  const o = { [myId()]: cur.extra || 0 };
  for (const id of cur.members) {
    if (id === myId()) continue;
    const p = net.peers.get(id), ac = p && p.st && p.st.ac;
    o[id] = ac && ac[0] === cur.sid ? ac[4] || 0 : 0;
  }
  return o;
}
function pickLine(d) {
  if (!d.roles) return "";
  const P = lobbyPicks(), nm = (id) => (id === myId() ? "YOU" : cur.names[id] || (net.peers.get(id) || {}).name || "PLAYER");
  return "<br>" + cur.members.map((id) => `${esc(String(nm(id)).toUpperCase())}: ${P[id] ? esc(d.roleNames ? d.roleNames[P[id]] : P[id]) : "any"}`).join(" · ");
}

// ---------------------------------------------------------------- online
// added to my state message (23-online sendState); compact
export function actNet() {
  if (!cur || cur.def.privatePlay) { lastNet = null; return null; }
  const o = { ac: [cur.sid, PH[cur.phase], r2(cur.score), cur.done, cur.extra ?? 0] };
  if (cur.phase === "lobby" && cur.params.shared && !isOwner() && cur.seq)
    o.ac.push([cur.seq, cur.changes, !!cur.startVote]);
  if (cur.phase === "results" && cur.retry) o.ac.push("retry");
  if (cur.def.readyRoom && cur.ctx) o.ac.push(Math.round(pl.hp), Math.round(pl.armor));
  if (isOwner()) {
    const tl = cur.phase === "lobby" ? Math.max(0, Math.min(cur.lobbyEnd, cur.quickStart ?? Infinity) - aT) : cur.phase === "count" ? cur.goAt - aT : cur.phase === "run" && durOf(cur) ? durOf(cur) - (aT - cur.startT) : 0;
    o.ao = [cur.sid, cur.def.id, PH[cur.phase], r2(tl), cur.members.slice(), cur.seed, cur.params];
    if (cur.phase === "lobby" && cur.params.shared) o.ao.push(cur.acks);
    // stage 23: the host's shared game state (waves, enemies), read by members with ctx.host()
    if (cur.def.hostNet && cur.ctx && (cur.phase === "count" || cur.phase === "run")) { const hn = cur.def.hostNet(cur.ctx); if (hn != null) o.ao.push(hn); }
  }
  lastNet = o;
  return o;
}
export const actLastNet = () => lastNet;

// stage 23: a direct message for the running activity (23-online directMsg, k "mg": hits from the host's enemies)
export function actDirect(m, from) {
  if (cur && cur.ctx && cur.def.onDirect && (cur.phase === "count" || cur.phase === "run")) cur.def.onDirect(m, cur.ctx, from);
}
// stage 23: a co-op activity (noPvp): a fellow member's shots and punches don't hurt you (checked where they land)
export const actFriendly = (id) => !!(cur && (cur.phase === "count" || cur.phase === "run") && (cur.def.friendly ? cur.def.friendly(id, cur.ctx) : flag(cur.def, "noPvp") && cur.members.includes(id)));
// stage 23: things to run right after the online tick has cleared the shared target lists (31-online-sync netTick),
// e.g. a member drawing the host's enemies and making them shootable
const NET_TICKS = [];
export function onActivityNetTick(f) { if (!NET_TICKS.includes(f)) NET_TICKS.push(f); }
export function actNetTick(dt) { for (const f of NET_TICKS) f(dt); }

// ---------------------------------------------------------------- map markers
// minimap (inside its rotated, scaled transform): a ring dot at each start, pinned to the rim while one is open
export function drawActMini(g, fx, fz, MS, zoom, R) {
  registerMinigames();
  if (cur && cur.phase !== "lobby") { if (cur.def.drawMini && cur.ctx) cur.def.drawMini(g, fx, fz, MS, zoom, R, cur.ctx); return; }
  const sh = cur ? null : sharedActivity();
  for (const d of ACT_DEFS) {
    const p = placeOf(d);
    if (!p) continue;
    let dx = (fx - p.x) * MS, dy = (fz - p.z) * MS;
    const L = Math.hypot(dx, dy), pin = (sh && sh.def === d) || (cur && cur.def === d);
    if (L > R && !pin) continue;
    if (L > R) { dx *= R / L; dy *= R / L; }
    g.fillStyle = d.col || "#ffd34d"; g.strokeStyle = "#15151c"; g.lineWidth = 1.5 / zoom;
    g.beginPath(); g.arc(dx, dy, 4.6 / zoom, 0, Math.PI * 2); g.fill(); g.stroke();
    g.fillStyle = "#15151c"; g.beginPath(); g.arc(dx, dy, 1.6 / zoom, 0, Math.PI * 2); g.fill();
  }
}
// full map: label every activity start
export function drawActBig(dot, label, ring) {
  registerMinigames();
  if (cur && cur.phase !== "lobby" && cur.def.drawBig && cur.ctx && ring) cur.def.drawBig(dot, label, ring, cur.ctx);
  for (const d of ACT_DEFS) { const p = placeOf(d); if (!p) continue; dot(p.x, p.z, 6, d.col || "#ffd34d", "#15151c"); label(d.name, p.x, p.z, d.col || "#ffd34d", -14); }
}
// GPS list entries
export function actGpsPlaces() {
  registerMinigames();
  return ACT_DEFS.filter((d) => hasPlace(d.place || d.id)).map((d) => ({ id: "act:" + d.id, name: d.name, group: "Activities", at: () => { const p = placeOf(d); return [p.x, p.z]; } }));
}
export { allPlaces };

// ---------------------------------------------------------------- HUD (direct DOM)
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
function card(d, body, big) {
  return `<div style="font-weight:900;letter-spacing:2px;color:${d.col || "#ffd34d"};font-size:${big ? 16 : 13}px">${esc(d.name)}</div>` +
    (d.blurb && big ? `<div style="opacity:.8;margin:2px 0 4px">${esc(d.blurb)}</div>` : "") + `<div>${body}</div>`;
}
function resultsHtml(d, left, canAgain) {
  if (d.resultsCard && cur.ctx?.data?.board) return d.resultsCard(cur.ctx) +
    `<div style="opacity:.75;font-size:12px">${canAgain ? "ENTER play again · " : ""}BACKSPACE leave · back in ${Math.ceil(Math.max(0, left))}s</div>`;
  const summary = d.resultSummary ? "<div>" + esc(d.resultSummary(cur.ctx, cur.rows)) + "</div>" : "";
  const rows = cur.rows.map((r, k) => `<tr style="${r.me ? "color:#ffd34d;font-weight:700" : ""}"><td>${d.teamScore ? "" : (k + 1) + "."}</td><td style="padding:0 10px">${esc(r.name)}</td><td style="text-align:right">${
    r.done === 1 ? (d.photoFinish ? r.score.toFixed(2) + " s" : d.scoreLabel === "TIME" ? fmtS(r.score) : Math.round(r.score) + (d.scoreUnit ? " " + d.scoreUnit : "")) : r.done === 2 ? esc(r.msg || "OUT") : "—"}</td></tr>`).join("");
  return `<div style="font-weight:900;letter-spacing:2px;color:${d.col || "#ffd34d"}">${esc(d.name)} · RESULTS</div>${summary}<table style="margin:6px auto">${rows}</table>` +
    `<div style="opacity:.75;font-size:12px">${canAgain ? "ENTER play again · " : ""}BACKSPACE leave · back in ${Math.ceil(Math.max(0, left))}s</div>`;
}
function hud(html) {
  const el = ui.actHudRef && ui.actHudRef.current;
  if (!el) return;
  if (html) { if (el.dataset.h !== html) { el.innerHTML = html; el.dataset.h = html; } el.style.display = "block"; }
  else if (el.style.display !== "none") { el.style.display = "none"; el.dataset.h = ""; }
}
function res(html) {
  const el = ui.actResRef && ui.actResRef.current;
  if (!el) return;
  if (html) { if (el.dataset.h !== html) { el.innerHTML = html; el.dataset.h = html; } el.style.display = "block"; }
  else if (el.style.display !== "none") { el.style.display = "none"; el.dataset.h = ""; }
}
function bigFlash(text, col) {
  const el = ui.actBigRef && ui.actBigRef.current;
  if (!el) return;
  if (!text) { if (el.style.opacity !== "0") el.style.opacity = "0"; return; }
  if (el.textContent !== text) { el.textContent = text; el.style.transform = "translate(-50%,-50%) scale(1.25)"; }
  else el.style.transform = "translate(-50%,-50%) scale(1)";
  el.style.color = col || "#ffd34d"; el.style.opacity = "1";
}

// a fresh game (new session) starts with no activity
export function resetActivity() { if (cur) wrapUp(false); cur = null; hint = ""; inviteSeen = ""; objClear(); }
export const actPhaseName = (i) => PHN[i];

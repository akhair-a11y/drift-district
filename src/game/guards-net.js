// Shared guards online (lane A-guardsnet): free-roam island guards (isles/guard-live.js, Kingfisher) and an owned
// guarded home's guards (house-guards-live.js) are the same for everyone in a world copy. One player runs each guard
// group (its "owner"); the others near it see that player's guards, and their hits on them count.
//
//  - Who runs it: every player near a group says so in their state ("s", field gd: [[group, flags, seconds near]]: a
//    few bytes, and only while near one). Everyone ranks the players near the same way: a higher priority first (the
//    house's owner), then whoever runs it now (so it doesn't flip), then who got there first, then the lower id. The
//    first runs it. A player who just got near waits GN.grace s (to hear who's already there) before taking it alone.
//  - Hand-over: the owner leaving (out of range, gone from the world, or silent for GN.stale s) or a higher priority
//    arriving: the next player takes over from the last state the owner sent (guards where they were, their health,
//    deaths, hostility, the alarm and its countdown, the boats and the helicopter where they were), so nothing resets
//    and nothing doubles. The old owner keeps its guards until the new owner's first state arrives (no gap).
//  - What's sent: the owner sends the group's state straight to each player near it (direct "gs"), GN.hz times a second,
//    and only while somebody else is near; compact integer rows (positions in decimetres). Nobody near: nothing.
//  - The others draw the owner's guards with full rigs (mg-npc.js enemyView), each with a stand-in in remoteTargets:
//    their shots and punches go to the owner as "cophit" (like a friend's police) and count there. A guard shooting
//    another player sends them "gdh" (the hit, in their own game). The boats and the helicopter are drawn too (and can
//    be shot: "copcar" to the owner).
// Offline (or alone in the world) a group is "solo": the guard code runs as before and nothing here sends anything.
// Gate: npm run check:guardsnet. Handoff: docs/handoff/guards-net.md.
import { net, online, remoteVehs } from "./00-scene.js";
import { buildHeli, disposeVehicle, vehicles } from "./04-vehicles.js";
import { DIRECT_HANDLERS, netDirect } from "./23-online.js";
import { onActivityNetTick } from "./activity.js";
import { buildBoat } from "./boat.js";
import { heliRotorFx } from "./heli-model.js";
import { enemyView, mgHurt } from "./mg-npc.js";
import { WATER_Y } from "./water.js";

export const GN = {
  hz: 5,          // group states a second, from the owner to each player near
  stale: 2.5,     // s: a player's "I'm near" older than this doesn't count (they left or went quiet)
  grace: 0.5,     // s near before taking a group alone online (to hear who's already running it)
  keep: 10,       // s: the last state from an owner who left is good for a hand-over this long
  viewR: 600,     // m: guards further than this from me (or 60 m above or below: a home's inside, up high) aren't drawn
  vehDraw: 400,
};
export const gnStats = { size: 0, sent: 0, bytes: 0, rx: 0, rxBytes: 0, hits: 0, hitsIn: 0, maxBytes: 0, since: 0, viewMs: 0, viewN: 0 };
export function resetGnStats() { Object.assign(gnStats, { sent: 0, bytes: 0, rx: 0, rxBytes: 0, hits: 0, hitsIn: 0, maxBytes: 0, since: performance.now() / 1000, viewMs: 0, viewN: 0 }); }

const now = () => performance.now() / 1000;
const groups = new Map();   // group id -> G
function grp(gid) {
  let G = groups.get(gid);
  if (!G) {
    G = { gid, role: "off", nearSince: 0, call: -1, prio: 0, flags: 0, ownerId: null, snaps: new Map(), adopt: null, sendT: 0,
      view: null, viewAt: 0, viewRows: null, viewPeer: null, vehs: new Map(), vehRows: null, roleAt: 0, lastOwner: null };
    groups.set(gid, G);
  }
  return G;
}
export const gnGroup = (gid) => groups.get(gid) || null;
export const gnGroups = () => groups;

// a player's "I'm near" for a group: { own, prio, flags, since } (null: not near, or their state is stale)
function annOf(p, gid, t) {
  const s = p.st;
  if (!s || !Array.isArray(s.gd) || t - (p.rt || 0) > GN.stale) return null;
  for (const a of s.gd) {
    if (!Array.isArray(a) || a[0] !== gid) continue;
    const f = a[1] | 0, nf = Math.max(0, Math.min(3600, +a[2] || 0));
    return { own: !!(f & 1), prio: (f >> 1) & 3, flags: f >> 3, since: t - nf };
  }
  return null;
}
const rank = (a, b) => (b.prio - a.prio) || ((b.own ? 1 : 0) - (a.own ? 1 : 0)) ||
  (a.own && b.own ? 0 : Math.abs(a.since - b.since) > 1.5 ? a.since - b.since : 0) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
// the players near a group (me first if near), ranked
function candidates(G, t, meNear) {
  const out = [];
  if (meNear) out.push({ id: net.id || "", me: true, prio: G.prio, own: G.role === "own" || G.role === "solo", since: G.nearSince });
  if (online()) for (const p of net.peers.values()) {
    const a = annOf(p, G.gid, t);
    if (a) out.push({ id: p.id, peer: p, ...a });
  }
  return out.sort(rank);
}

// Called every frame by a group's code while it would run its guards (near, nothing else holding them). Returns
// "solo" (offline or alone: run them as before), "own" (run them and they're sent to the others), "view" (draw the
// owner's: gnSnap), "wait" (a moment while it's decided: neither) or "off" (not near).
// opts: { prio: 0..3 (higher runs it: the house's owner), flags: the group's own bits (0..4095, read by the others
// with gnPeers) }
export function gnRole(gid, near, { prio = 0, flags = 0 } = {}) {
  hook();
  const G = grp(gid), t = now(), was = G.role;
  G.call = t;
  if (!near) {
    G.role = "off"; G.nearSince = 0; G.adopt = null;
    if (was !== "off") dropView(G);
    return "off";
  }
  if (!G.nearSince) G.nearSince = t;
  G.prio = prio & 3; G.flags = flags & 4095;
  let role;
  if (!online() || !net.peers.size) role = "solo";
  else {
    const C = candidates(G, t, true), best = C[0];
    const owner = C.find((c) => c.own && !c.me) || null;
    if (best.me) role = was === "own" || was === "solo" || t - G.nearSince >= GN.grace || (owner && t - G.nearSince >= 0.15) ? "own" : owner ? "view" : "wait";
    else if (was === "own" && !best.own) role = "own";   // handing over: until they've taken it
    else role = owner ? "view" : "wait";
    if (owner) G.lastOwner = owner.id;
    G.ownerId = role === "view" ? owner.id : role === "own" ? net.id : null;
  }
  if (role === "solo") G.ownerId = null;
  // taking over from someone: their last state, if it's recent
  if ((role === "own" || role === "solo") && (was === "view" || was === "wait" || was === "off")) {
    let src = G.snaps.get(G.lastOwner);
    if (!src || t - src.at > GN.keep) for (const v of G.snaps.values()) if (t - v.at <= GN.keep && (!src || v.at > src.at)) src = v;
    G.adopt = src && t - src.at <= GN.keep ? src.s : null;
  }
  if (role !== was) { G.roleAt = t; if (role !== "view") dropView(G); }
  G.role = role;
  return role;
}
// the state to start from, once, after taking a group over (null: start fresh)
export function gnAdopt(gid) { const G = groups.get(gid); if (!G || !G.adopt) return null; const s = G.adopt; G.adopt = null; return s; }
// the owner's latest state for a viewer: { s, at, from } (null until one arrives)
export function gnSnap(gid) {
  const G = groups.get(gid);
  if (!G || !G.ownerId) return null;
  const v = G.snaps.get(G.ownerId);
  return v && now() - v.at < GN.stale ? { s: v.s, at: v.at, from: net.peers.get(G.ownerId) || null } : null;
}
// another player near a group runs it now
export function gnOwnedElsewhere(gid) {
  if (!online()) return false;
  const t = now();
  for (const p of net.peers.values()) { const a = annOf(p, gid, t); if (a && a.own) return true; }
  return false;
}
export const gnOwner = (gid) => { const G = groups.get(gid); return G && G.ownerId ? net.peers.get(G.ownerId) || null : null; };

// the other players near a group, as targets: [{ id: "p:" + id, pid, peer, flags, x, y, z, foot, crouched, alive }]
const PT = new Map();
export function gnPeers(gid) {
  const out = [];
  if (!online()) return out;
  const t = now();
  for (const p of net.peers.values()) {
    const a = annOf(p, gid, t);
    if (!a) continue;
    const s = p.st, drive = s.m === "d" && s.v, boat = drive && p.veh && p.veh.isBoat;
    let T = PT.get(p.id);
    if (!T) { T = { id: "p:" + p.id, pid: p.id, peer: p, me: false }; PT.set(p.id, T); }
    T.peer = p; T.flags = a.flags;
    T.x = drive ? s.v.x : s.p[0]; T.z = drive ? s.v.z : s.p[2]; T.y = boat ? WATER_Y : drive ? s.v.y : s.p[1];
    T.foot = !drive; T.crouched = !drive && !!(s.stc && s.stc[0] > 0.5);
    T.alive = s.m !== "x";
    out.push(T);
  }
  return out;
}

// my "I'm near" list, into my state (31-online-sync.js, just before the 10 Hz send)
export function gnAnnounce(m) {
  const t = now();
  let out = null;
  for (const G of groups.values()) {
    if (G.role === "off" || t - G.call > 0.5) continue;
    (out || (out = [])).push([G.gid, (G.role === "own" || G.role === "solo" ? 1 : 0) | (G.prio << 1) | (G.flags << 3), Math.min(3600, Math.floor(t - G.nearSince))]);
  }
  if (out) m.gd = out;
  return m;
}

// the owner: the group's state to every other player near it, GN.hz a second (nothing while nobody is)
export function gnPublish(gid, dt, build) {
  const G = groups.get(gid);
  if (!G || G.role !== "own" || !online()) return false;
  const t = now(), to = [];
  for (const p of net.peers.values()) if (annOf(p, gid, t)) to.push(p.id);
  if (!to.length) { G.sendT = 0; return false; }
  G.sendT -= dt;
  if (G.sendT > 0) return false;
  G.sendT = Math.max(0, G.sendT + 1 / GN.hz);
  const s = build();
  if (!s) return false;
  const msg = { k: "gs", g: gid, s };
  if (gnStats.sent % 8 === 0) gnStats.size = JSON.stringify({ t: "d", to: to[0], ...msg, f: net.id }).length;   // (the size, now and then: it barely changes)
  for (const id of to) {
    netDirect(id, msg);
    gnStats.sent++; gnStats.bytes += gnStats.size; gnStats.maxBytes = Math.max(gnStats.maxBytes, gnStats.size);
  }
  return true;
}
// one of my guards hit another player: their own game takes it
export function gnHit(t, dmg, x, z) {
  if (!t || !t.pid || !online()) return;
  gnStats.hits++;
  netDirect(t.pid, { k: "gdh", d: Math.round(dmg), x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10 });
}
const num = (v, lim) => Number.isFinite(v) && Math.abs(v) <= lim;
// (registered on first use: this module loads inside the online module's import cycle)
let hooked = false;
function hook() {
  if (hooked) return;
  hooked = true;
  DIRECT_HANDLERS.set("gs", onSnap);
  DIRECT_HANDLERS.set("gdh", onHit);
  onActivityNetTick(tickViews);
}
function onSnap(m, from) {
  if (!from || typeof m.g !== "string" || m.g.length > 40 || !m.s || typeof m.s !== "object") return;
  const G = grp(m.g);
  G.snaps.set(from.id, { s: m.s, at: now() });
  gnStats.rx++;
  if (gnStats.rx % 16 === 1) gnStats.rxBytes = JSON.stringify(m).length;
}
function onHit(m, from) {
  if (!from || !num(m.d, 1e4) || !num(m.x, 1e5) || !num(m.z, 1e5) || m.d <= 0) return;
  gnStats.hitsIn++;
  mgHurt({ d: Math.min(60, m.d), x: m.x, z: m.z, a: 2 });
}

// ---------------------------------------------------------------- a viewer drawing the owner's guards and vehicles
// rows: squadNet's nav format [ped, x, z, heading, speed, kind, flags, y, top, bot, reload, pitch] (ped = the owner's
// ped index, which their "cophit" handler uses); called every frame while viewing
export function gnShow(gid, rows, ownerPeer) {
  const G = grp(gid);
  if (!G.view) G.view = enemyView({ shots: true, stale: 1500, hostileBit: true, proxy: { noCrime: true, guardNet: gid } });
  G.viewRows = rows; G.viewPeer = ownerPeer; G.viewAt = now();
  G.view.show(rows, ownerPeer);
}
// vehicles: [[key, kind (0 boat, 1 helicopter), x, y, z, heading, wreck, rotor]] (key: the owner's vehicle netId)
export function gnShowVehicles(gid, list, ownerPeer) {
  const G = grp(gid);
  G.vehRows = list; G.viewPeer = ownerPeer; G.viewAt = now();
}
export const gnViewCount = (gid) => { const G = groups.get(gid); return G && G.view ? G.view.count() : 0; };
export const gnViewVehicles = (gid) => { const G = groups.get(gid); return G ? [...G.vehs.values()] : []; };
function dropView(G) {
  if (G.view) G.view.clear();
  for (const v of G.vehs.values()) { try { disposeVehicle(v); } catch { /* gone */ } }
  G.vehs.clear(); G.viewRows = null; G.vehRows = null;
}
function drawVehicles(G, dt) {
  const seen = new Set(), k = Math.min(1, 8 * dt);
  for (const r of G.vehRows || []) {
    const [key, kind, x, y, z, h, wreck, rot] = r;
    if (!num(x, 1e5) || !num(z, 1e5)) continue;
    seen.add(key);
    let v = G.vehs.get(key);
    if (!v) {
      v = kind === 1 ? buildHeli(0x2b2f36) : buildBoat("speed", 0x1d2329);
      const i = vehicles.indexOf(v);
      if (i >= 0) vehicles.splice(i, 1);   // drawn only: the owner's game runs it
      v.remote = true; v.noEnter = true; v.isleResp = true; v.guardNet = G.gid;
      v.pos.set(x, y, z); v.heading = h; v.gnT = 0;
      G.vehs.set(key, v);
    }
    v.netId = key; v.peerId = G.viewPeer ? G.viewPeer.id : null;
    if (Math.hypot(x - v.pos.x, z - v.pos.z) > 25) v.pos.set(x, y, z);
    v.pos.x += (x - v.pos.x) * k; v.pos.y += (y - v.pos.y) * k; v.pos.z += (z - v.pos.z) * k;
    let dh = h - v.heading; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); v.heading += dh * k;
    v.wreck = !!wreck; v.health = wreck ? 0 : 100;
    v.group.position.copy(v.pos);
    v.group.rotation.set(kind === 1 && wreck ? 0.35 : 0, v.heading, 0, "YXZ");
    v.gnT += dt;
    if (kind === 1 && v.heliParts && rot) { try { heliRotorFx(v.heliParts, 1, v.gnT); } catch { /* headless */ } }
    remoteVehs.push(v);
  }
  for (const [key, v] of G.vehs) if (!seen.has(key)) { try { disposeVehicle(v); } catch { /* gone */ } G.vehs.delete(key); }
}
// every frame, right after the online tick clears the shared target lists (activity.js onActivityNetTick)
function tickViews(dt) {
  const t = now(), a = groups.size ? performance.now() : 0;
  for (const G of groups.values()) {
    if (G.role !== "view" || t - G.viewAt > 1.5) { if (G.view && G.view.count()) dropView(G); if (G.vehs.size) dropView(G); continue; }
    if (G.view) G.view.step(dt);
    drawVehicles(G, dt);
    gnStats.viewN++;
  }
  if (a) gnStats.viewMs += performance.now() - a;
}
// everything off (a reset, leaving the world)
export function gnReset() {
  for (const G of groups.values()) dropView(G);
  groups.clear(); PT.clear();
}

// ---------------------------------------------------------------- compact rows (shared by both kinds of guard)
// a guard: [post index, ped index, x dm, z dm, y dm, heading cs, speed dm/s, flags, hp, look, waypoint]; flags: 1 down,
// 2 hostile, 4 aiming, 8 dead with no body left (gone), 16+ shot counter (3 bits); look: the group's own colour code
export const dm = (v) => Math.round(v * 10);
export function guardRow(k, p, extra = 0, look = 0, wp = 0) {
  if (!p) return [k, -1, 0, 0, 0, 0, 0, 8 | extra, 0, 0, 0];
  const f = (p.mgDead || p.hp <= 0 ? 1 : 0) | ((p.mgFired | 0) & 7) << 4 | (p.mgAim ? 4 : 0) | extra;
  return [k, p.idx, dm(p.pos.x), dm(p.pos.z), dm(p.pos.y), Math.round(p.heading * 100), dm(p.animSpeed || 0), f, Math.max(0, Math.round(p.hp)), look, wp];
}
// a look's colour code (index of top and bottom in the group's palette) and back
export const lookCode = (L, lk) => (lk ? (Math.max(0, L.top.indexOf(lk.top)) << 3) | Math.max(0, L.bot.indexOf(lk.bot)) : 0);
export const lookOf = (L, c) => ({ top: L.top[(c >> 3) % L.top.length] ?? L.top[0], bot: L.bot[(c & 7) % L.bot.length] ?? L.bot[0] });
// rows -> the enemy view's format (with the look's colours)
export function viewRows(rows, look, me, R = GN.viewR) {
  const out = [];
  for (const r of rows || []) {
    if (!Array.isArray(r) || r.length < 9 || r[1] < 0 || (r[7] & 8)) continue;
    const x = r[2] / 10, z = r[3] / 10, y = r[4] / 10;
    if (!num(x, 1e5) || !num(z, 1e5) || !num(y, 1e4)) continue;
    if (me && (Math.hypot(x - me.x, z - me.z) > R || Math.abs(y - (me.y || 0)) > 60)) continue;
    const L = look(r[0], r[9] | 0) || {};
    out.push([r[1], x, z, r[5] / 100, r[6] / 10, 4, ((r[7] & 1) ? 1 : 0) | ((r[7] & 4) ? 8 : 0) | (r[7] & 0x70) | ((r[7] & 2) ? 1024 : 0), y, L.top ?? 0x1f2329, L.bot ?? 0x15171b, 0, 0]);
  }
  return out;
}

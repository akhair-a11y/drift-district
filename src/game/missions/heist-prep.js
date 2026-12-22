// Online plan 38.7 (co-op R63): the reworked heists' prep jobs, and the places their finales happen (data:
// data/heists.js; the finale runs themselves are mg-heist.js registerHeistFinale). Loaded with the other jobs a moment
// after start-up (minigames.js, a dynamic import: a static one would shift the seeded headless runs).
// Every prep is an activity of its own id, so the 37.5 minigame bridge (engine.js) reserves it for a signed-in leader,
// invites the crew and the server pays its flat fee once and records it as done (the finale's start checks that).
// Crew 1-4; the leader's game owns the run (hostNet: the small state S), friends follow it and report their stars.
//  - steal: a vehicle waits at the curb by the start. Get in: the owner calls it in (stars). Lose the police and stop
//    it at the lockup (the beacon) with no stars. Wrecked: lost.
//  - grab: a case on the ground nearby with armed minders round it (street gunmen, +1 per extra crew member). Stand
//    over it for a moment to take it: the alarm (stars). Whoever carries it gets it to the lockup with no stars; a
//    carrier who goes down drops it where they fell.
//  - scout: lookout points round the place; stand at each for `hold` seconds with no stars (the photos), all of them.
// Guests play every prep for fun: no pay and no API call. A signed-in player's finale is refused (canStart) until the
// server's status says the preps are done; guests can play the finale for fun with no preps.
import * as THREE from "three";
import { net, scene } from "../00-scene.js";
import { addCollider, lastCollider } from "../01-city-layout.js";
import { landHeightAt } from "../02-city-build.js";
import { buildFromTraffic, car, vehicles } from "../04-vehicles.js";
import { player, session } from "../05-player.js";
import { TTYPES } from "../07-traffic.js";
import { addStars, law } from "../11-wanted.js";
import { flash } from "../14-law-loop.js";
import { sessionToken } from "../account.js";
import { actCur, actFmt, onActivityNetTick, onActivityTick, registerActivity } from "../activity.js";
import { definePlace } from "../activity-places.js";
import { BANK, setVault } from "../bank.js";
import { NEWMAP } from "../map-mode.js";
import { openDry } from "../mg-bounty.js";
import { registerHeistFinale } from "../mg-heist.js";
import { clearHostEnemies, endSquad, hostRigCount, newSquad, playerTargets, showHostEnemies, spawnEnemy, squadNet, stepHostEnemies, tickSquad } from "../mg-npc.js";
import { pickSpot } from "../mg-pvr.js";
import { roadY, wetStep } from "../road-surface.js";
import { curbNear, dropVehicle, makeBeacon, rng, roadBeside, siteXZ } from "./courier.js";
import { foeMarks, objRun } from "../obj-run.js";   // 40.6: the objective tracker's steps (its target is the prep's GPS)
import { missions } from "./engine.js";
import { HEISTS, HEIST_RULES, PREPS, heistById, prepStatus } from "./data/heists.js";
import { adoptSquad, hostCopy, spotOf, yieldSquads } from "./crew-run.js";   // crew-mg2: the host hand-over

export const HP = {
  col: "#c9a0ff", startR: 5, dropR: 9, stopSpeed: 3, grabR: 1.6, grabSec: 1.5, starR: 150, guardsMax: 5,
  pointR: 3, time: 600, itemD: [10, 22], pointD: [28, 55],
};
const beacon = makeBeacon();
export const PREP_DEFS = {};

// ---------------------------------------------------------------- where things are (cached per prep)
const CACHE = new Map();
const cached = (key, f) => { if (CACHE.has(key)) return CACHE.get(key); const v = f(); if (v) CACHE.set(key, v); return v; };
// an open dry spot round (x, z), searched on a spiral from distance lo (the first that fits), or null
function openNear(x, z, lo, pad, ok = () => true) {
  for (let k = 0; k < 500; k++) {
    const a = k * 2.39996, d = lo + k * 0.18, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
    if (openDry(px, pz, pad) && !wetStep(px, pz) && ok(px, pz)) return { x: px, z: pz };
  }
  return null;
}
// the start circle (by a road near `at`), the target (the vehicle's curb, the case, the lookout points) and the lockup
export function prepSpots(p) {
  return cached("spots:" + p.id, () => {
    const from = curbNear("hp-from:" + p.id, siteXZ(p.from || p.at));
    if (!from) return null;
    const out = { from };
    if (p.kind !== "scout") { out.to = curbNear("hp-to:" + p.id, siteXZ(p.to), 1.5); if (!out.to) return null; }
    if (p.kind === "grab") {   // the case: open ground off the road, 10-22 m from the start circle
      const away = Math.atan2(from.x - from.road.x, from.z - from.road.z);
      out.item = openNear(from.x + Math.sin(away) * HP.itemD[0], from.z + Math.cos(away) * HP.itemD[0], 0, 2,
        (x, z) => { const d = Math.hypot(x - from.x, z - from.z), R = roadBeside(x, z); return d >= HP.itemD[0] && d <= HP.itemD[1] && (!R || R.gap > 4); });
      if (!out.item) return null;
    }
    if (p.kind === "scout") {   // the lookout points: spread round the place, 28-55 m off, open ground
      const [cx, cz] = siteXZ(p.at);
      out.points = [];
      for (let i = 0; i < p.points; i++) {
        const a0 = (i / p.points) * Math.PI * 2 + 0.6;
        let best = null;
        for (let k = 0; k < 200 && !best; k++) {
          const a = a0 + (k % 2 ? 1 : -1) * Math.floor(k / 2) * 0.05, d = HP.pointD[0] + ((k * 7) % 28);
          const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
          if (openDry(x, z, 1.5) && !wetStep(x, z)) best = { x, z };
        }
        if (!best) return null;
        out.points.push(best);
      }
    }
    return out;
  });
}

// ---------------------------------------------------------------- shared bits
const posOf = (ctx, id) => {
  if (id === ctx.me) return session.mode === "drive" ? car.pos : player.pos;
  const p = net.peers.get(id);
  return p && p.st && p.st.m === "d" && p.veh ? p.veh.pos : p ? { x: p.x, y: p.y, z: p.z } : null;
};
function alive(ctx) {
  return ctx.members.filter((id) => {
    if (id === ctx.me) return ctx.done !== 2;
    const q = ctx.peers().find((r) => r.id === id);
    return q && !q.gone && q.done !== 2;
  });
}
// a member's stars (mine, or what a friend reports as their extra)
function starsOf(ctx, id) {
  if (id === ctx.me) return law.stars;
  const q = ctx.peers().find((r) => r.id === id);
  return q && Array.isArray(q.extra) ? Number(q.extra[0]) || 0 : 0;
}
const stateOf = (ctx) => {
  if (ctx.owner) return ctx.data.S || null;
  const h = ctx.host();
  return h && h.d && typeof h.d === "object" ? h.d : null;
};
const me = () => (session.mode === "drive" ? car.pos : player.pos);
const dist = (P) => { const f = me(); return Math.round(Math.hypot(P.x - f.x, P.z - f.z)); };
const near = (p, P, r) => !!p && !!P && Math.hypot(p.x - P.x, p.z - P.z) < r;

// ---------------------------------------------------------------- the host's tick, per kind
function hostSteal(ctx, p, dt) {
  const D = ctx.data, S = D.S, v = D.v, sp = D.sp;
  if (!v || !vehicles.includes(v) || v.wreck) { S.lost = 1; S.why = "THE VEHICLE IS WRECKED"; return; }
  const inIt = car === v && session.mode === "drive";
  if (!S.took && inIt) { S.took = 1; addStars(p.stars); flash("THE OWNER CALLED IT IN · LOSE THE POLICE", "#ff6b5c", 2.4); }
  S.at = S.took && inIt && near(v.pos, sp.to.road, HP.dropR) ? 1 : 0;
  if (S.at && law.stars === 0 && Math.hypot(v.vel.x, v.vel.z) < HP.stopSpeed) S.won = 1;
}
function hostGrab(ctx, p, dt) {
  const D = ctx.data, S = D.S, sp = D.sp, A = alive(ctx);
  if (D.sq) tickSquad(D.sq, dt);
  if (!A.length) { S.lost = 1; S.why = "EVERYONE'S OUT"; return; }
  if (S.holder >= 0) {
    const id = ctx.members[S.holder];
    const pos = posOf(ctx, id);
    if (!A.includes(id) || !pos) { S.holder = -1; if (D.last) { S.ix = D.last.x; S.iz = D.last.z; } flash("THE CASE IS DOWN · PICK IT UP", "#ffd34d", 2); return; }
    D.last = { x: pos.x, z: pos.z };
    if (near(pos, sp.to.road, HP.dropR) && starsOf(ctx, id) === 0) S.won = 1;
    return;
  }
  const who = A.find((id) => near(posOf(ctx, id), { x: S.ix, z: S.iz }, HP.grabR));
  S.ht = who ? (S.ht || 0) + dt : 0;
  if (who && S.ht >= HP.grabSec) { S.holder = ctx.members.indexOf(who); S.took = 1; S.ht = 0; D.last = { x: S.ix, z: S.iz }; }
}
function hostScout(ctx, p, dt) {
  const D = ctx.data, S = D.S, A = alive(ctx);
  if (!A.length) { S.lost = 1; S.why = "EVERYONE'S OUT"; return; }
  D.sp.points.forEach((P, k) => {
    if (S.h[k] >= p.hold) return;
    const there = A.filter((id) => near(posOf(ctx, id), P, HP.pointR));
    if (there.length && there.every((id) => starsOf(ctx, id) === 0)) {
      S.h[k] = Math.min(p.hold, Math.round((S.h[k] + dt) * 100) / 100);
      if (S.h[k] >= p.hold) flash(`PHOTOS ${S.h.filter((h) => h >= p.hold).length}/${p.points}`, HP.col, 1.6);
    }
  });
  if (S.h.every((h) => h >= p.hold)) S.won = 1;
}
const MINDER_LOOK = { skin: [0xf1c8a4, 0xc68642, 0x8d5524], top: [0x3a2b2b], bot: [0x22252c], hair: [0x1a1a1f] };
function spawnMinders(ctx, p) {
  const D = ctx.data, it = D.sp.item;
  D.sq = newSquad({ targets: () => playerTargets(ctx, !ctx.done) });
  D.sq.frozen = false; D.sq.T = D.sq.targets();   // (the peds may step before the squad's next tick)
  const n = Math.min(HP.guardsMax, p.guards + Math.max(0, ctx.members.length - 1));
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, s = openNear(it.x + Math.cos(a) * 4, it.z + Math.sin(a) * 4, 0, 0.6) || it;
    spawnEnemy(D.sq, "gunman", s.x, s.z, { name: "minder", h: a + Math.PI, look: MINDER_LOOK });
  }
}

// ---------------------------------------------------------------- 40.6: the tracker
// where the prep sends you now (the tracker's current step points here; the player's own waypoint stays theirs)
function gpsTo(D, P) { D.gpsAt = P || null; }
const gpsXZ = (ctx) => () => { const P = ctx && ctx.data && ctx.data.gpsAt; return P ? [P.x, P.z] : null; };
function prepSteps(p, ctx) {
  const at = gpsXZ(ctx);
  if (p.kind === "steal") return [{ id: "take", text: `Take the ${p.vehicle} at the curb`, kind: "steal", at },
    { id: "cops", text: "Lose the police", kind: "escape" }, { id: "drop", text: "Bring it to the lockup", kind: "deliver", at }];
  if (p.kind === "grab") return [{ id: "take", text: "Take the case: stand over it", kind: "collect", at },
    { id: "cops", text: "Lose the police", kind: "escape" }, { id: "drop", text: "Get the case to the lockup", kind: "deliver", at }];
  return Array.from({ length: p.points || 3 }, (_, i) => ({ id: "pt" + i, text: `Photos from lookout point ${i + 1}`, kind: "hold", at }));
}
function prepObj(p, ctx, S) {
  const T = objRun(ctx, p.id), D = ctx.data, sp = D.sp;
  if (!T.on) return;
  if (p.kind === "steal") T.step(!S.took ? 0 : law.stars > 0 ? 1 : 2);
  else if (p.kind === "grab") {
    const id = S.holder >= 0 ? ctx.members[S.holder] : null;
    T.step(S.holder < 0 ? 0 : starsOf(ctx, id) > 0 ? 1 : 2);
    const h = !ctx.owner && ctx.host(), fm = foeMarks(D, ctx.owner ? D.sq : null, h && h.d ? h.d.e : null, 8, "");
    const ground = S.holder < 0;
    T.marks((ground ? "c" : "") + fm.key, () => [...(ground ? [{ at: [S.ix, S.iz], kind: "pickup", label: "CASE" }] : []), ...fm.list]);
  } else {
    const k = S.h.findIndex((h) => h < p.hold);
    if (k >= 0) { T.step(k); T.progress(Math.round((S.h[k] / p.hold) * 100), 100); }
    T.marks(S.h.map((h) => (h >= p.hold ? 1 : 0)).join(""), () => sp.points.map((P, i) => (S.h[i] >= p.hold ? null : { at: [P.x, P.z], kind: "go", label: "LOOKOUT " + (i + 1) })).filter(Boolean));
  }
}

// ---------------------------------------------------------------- the prep activities
let caseMesh = null;
function caseAt(x, y, z) {
  if (!caseMesh) {
    caseMesh = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.36, 0.14), new THREE.MeshStandardMaterial({ color: 0x9aa1aa, metalness: 0.8, roughness: 0.3 }));
    caseMesh.castShadow = true; scene.add(caseMesh);
  }
  if (x == null) { caseMesh.visible = false; return; }
  caseMesh.position.set(x, y, z); caseMesh.visible = true;
}
function tidy(ctx) {
  const D = ctx.data;
  if (D.sq) { endSquad(D.sq); D.sq = null; }
  clearHostEnemies();
  if (D.v) { dropVehicle(D.v); D.v = null; }
  gpsTo(D, null);   // (40.6: the tracker's target; nothing on the player's own waypoint)
  caseAt(null);
  beacon(null);
}
// the steal prep's vehicle (the leader's game), at x, z facing h
function stealVehicle(p, x, z, h) {
  const ty = TTYPES.find((t) => t.name === p.vehicle) || TTYPES[0];
  const v = buildFromTraffic(ty, 0x2a2d33);
  v.mission = true; v.heistPrep = p.id;   // (not a street car: it can't be registered, chopped or sold)
  v.pos.set(x, roadY(x, z), z); v.heading = h; v.vel.set(0, 0, 0); v.vy = 0; v.airborne = false; v.lastGH = v.pos.y;
  v.group.position.copy(v.pos); v.group.rotation.set(0, h, 0);
  if (!vehicles.includes(v)) vehicles.push(v);
  return v;
}
// crew-mg2: the leader's game left the run: this game hosts the prep from the old host's last state. Steal: the vehicle
// stays where it was (the old leader's ride is left behind for the crew to take: it's this game's now). Grab: the case
// a leaver carried drops where they were; the minders still standing stay where they stood. Scout: the photos so far.
function adoptPrep(p, ctx, last) {
  const D = ctx.data, sp = D.sp, S = hostCopy(last, ["e", "vp"]);
  if (!S || !sp) return;
  D.S = S;
  yieldSquads(D);
  if (p.kind === "steal") {
    const vp = Array.isArray(last.vp) ? last.vp : null, R = sp.from.road;
    if (D.v) dropVehicle(D.v);
    D.v = vp ? stealVehicle(p, vp[0], vp[1], vp[2] || 0) : stealVehicle(p, R.x + Math.sin(R.h) * 12, R.z + Math.cos(R.h) * 12, R.h);
    S.at = 0;
  } else if (p.kind === "grab") {
    if (Array.isArray(last.e) && last.e.length) {
      D.sq = newSquad({ targets: () => playerTargets(ctx, !ctx.done) });
      D.sq.frozen = false; D.sq.T = D.sq.targets();
      adoptSquad(D.sq, last.e, { extra: () => ({ name: "minder", look: MINDER_LOOK }) });
    }
    if (S.holder >= 0) {   // (where the carrier is: hostGrab drops the case there if they're gone)
      const at = spotOf(ctx, ctx.members[S.holder], null);
      D.last = at ? { x: at.x, z: at.z } : { x: S.ix, z: S.iz };
    }
  }
}
function setup(p, ctx) {
  const D = ctx.data, sp = prepSpots(p);
  D.sp = sp; D.v = null; D.sq = null; D.gpsAt = null; D.tookSeen = 0;
  if (!sp) return;
  D.S = !ctx.owner ? null
    : p.kind === "steal" ? { took: 0, at: 0, won: 0, lost: 0, why: "" }
    : p.kind === "grab" ? { took: 0, holder: -1, ix: sp.item.x, iz: sp.item.z, ht: 0, won: 0, lost: 0, why: "" }
    : { h: sp.points.map(() => 0), won: 0, lost: 0, why: "" };
  if (p.kind === "steal" && ctx.owner) {   // the vehicle at the curb, 12 m along the road from the start circle
    const R = sp.from.road;
    let x = R.x + Math.sin(R.h) * 12, z = R.z + Math.cos(R.h) * 12;
    for (let k = 0; k < 6 && vehicles.some((o) => Math.hypot(o.pos.x - x, o.pos.z - z) < 7); k++) { x += Math.sin(R.h) * 8; z += Math.cos(R.h) * 8; }
    D.v = stealVehicle(p, x, z, R.h);
  }
  flash(p.name.toUpperCase(), HP.col, 2.4);
}
function step(p, dt, ctx) {
  const D = ctx.data, sp = D.sp;
  ctx.setExtra([law.stars]);
  if (!sp) { ctx.lose("NOT ON THIS MAP"); return; }
  const S = stateOf(ctx);
  if (!S) { if (!ctx.owner && ctx.t > 8) ctx.lose("HOST LEFT"); else ctx.hud("waiting for the leader"); return; }
  if (S.lost) { ctx.lose(String(S.why || "JOB OFF").slice(0, 24)); return; }
  if (S.won) { tidy(ctx); ctx.finish(0); return; }
  if (ctx.left <= 0) { ctx.lose("TIME UP"); return; }
  const t = `${actFmt(Math.max(0, ctx.left))} left · ${p.name.replace(/^.*prep: /, "").toLowerCase()}<br>`;
  prepObj(p, ctx, S);   // 40.6
  if (p.kind === "steal") {
    const v = D.v, tgt = S.took ? sp.to.road : v ? v.pos : sp.from.road;
    gpsTo(D, tgt); beacon(tgt, S.took ? "#9fe870" : HP.col);
    if (!S.took) ctx.hud(t + (ctx.owner ? `<b>TAKE THE ${p.vehicle.toUpperCase()}</b> at the curb · ${dist(tgt)} m` : "<b>THE LEADER TAKES THE VEHICLE</b> · ride along or cover them"));
    else if (law.stars > 0) ctx.hud(t + `<b>LOSE THE POLICE</b> · then the lockup, ${dist(tgt)} m`);
    else ctx.hud(t + `<b>BRING IT TO THE LOCKUP</b> · stop in the beacon · ${dist(tgt)} m`);
  } else if (p.kind === "grab") {
    if (S.took && !D.tookSeen) { D.tookSeen = 1; if (near(me(), { x: S.ix, z: S.iz }, HP.starR)) addStars(p.stars); flash("THE CASE IS TAKEN · ALARM", "#ff6b5c", 2.2); }
    const mine = S.holder >= 0 && ctx.members[S.holder] === ctx.me;
    if (S.holder < 0) caseAt(S.ix, landHeightAt(S.ix, S.iz, 0) + 0.18, S.iz);
    else { const hp = posOf(ctx, ctx.members[S.holder]); if (hp && !(mine && session.mode === "drive")) caseAt(hp.x, (hp.y || 0) + 1.1, hp.z); else caseAt(null); }
    const tgt = S.holder < 0 ? { x: S.ix, z: S.iz } : sp.to.road;
    gpsTo(D, tgt); beacon(tgt, S.holder < 0 ? HP.col : "#9fe870");
    if (S.holder < 0) ctx.hud(t + `<b>TAKE THE CASE</b> · stand over it · ${dist(tgt)} m`);
    else if (mine && law.stars > 0) ctx.hud(t + `<b>LOSE THE POLICE</b> · then the lockup, ${dist(tgt)} m`);
    else if (mine) ctx.hud(t + `<b>GET THE CASE TO THE LOCKUP</b> · ${dist(tgt)} m`);
    else ctx.hud(t + `<b>COVER THE CARRIER</b> · the lockup ${dist(tgt)} m`);
  } else {
    const k = S.h.findIndex((h) => h < p.hold), P = k >= 0 ? sp.points[k] : null;
    const done = S.h.filter((h) => h >= p.hold).length;
    if (P) { gpsTo(D, P); beacon(P, HP.col); }
    const here = P && near(me(), P, HP.pointR);
    ctx.hud(t + (law.stars > 0 ? "<b>LOSE THE HEAT</b> · no photos with the police on you"
      : here ? `<b>TAKING PHOTOS</b> · hold still · ${Math.round((S.h[k] / p.hold) * 100)}%`
        : `<b>CASE THE PLACE</b> · lookout point ${done + 1}/${p.points} · ${P ? dist(P) : 0} m`));
  }
}

export function registerPrep(p) {
  if (PREP_DEFS[p.id]) return PREP_DEFS[p.id];
  const H = heistById(p.heist);
  definePlace({ id: p.id, name: p.name.replace(/^.*prep: /, "").toUpperCase(), r: HP.startR, col: HP.col,
    at: () => { const s = prepSpots(p); return s ? [s.from.x, s.from.z] : siteXZ(p.from || p.at) || [0, 0]; },
    h: () => { const s = prepSpots(p); return s ? s.from.h : 0; } });
  const D = PREP_DEFS[p.id] = registerActivity({
    id: p.id, name: p.name.toUpperCase(), col: HP.col, min: 1, max: 4, solo: true,
    blurb: p.desc,
    objectives: (ctx) => prepSteps(p, ctx),
    noPolice: false, noCheats: true, noWeapons: false, noPvp: true, restore: false,
    duration: HP.time, scoreLabel: "PREP", lowWins: true,
    rules: () => [
      p.kind === "steal" ? `Take the ${p.vehicle} at the curb, lose the police, stop it at the lockup.`
        : p.kind === "grab" ? "Take the case past its minders (stand over it), then get it to the lockup with no stars."
          : `Stand at each of the ${p.points} lookout points for ${p.hold} s with no stars.`,
      `Prep for ${H.name}: it counts for ${HEIST_RULES.prepWindow / 60} hours, or until you do the heist. Pays $${HEIST_RULES.prepPay.toLocaleString("en-US")} for costs.`,
    ],
    canStart: () => (prepSpots(p) ? "" : "NOT ON THIS MAP"),
    setup: (ctx) => setup(p, ctx),
    onGo: (ctx) => { if (p.kind === "grab" && ctx.owner && ctx.data.sp) spawnMinders(ctx, p); },
    step: (dt, ctx) => step(p, dt, ctx),
    hostNet: (ctx) => {
      const S = ctx.data.S, v = ctx.data.v, r1 = (x) => Math.round(x * 10) / 10;
      return S ? { ...S, e: ctx.data.sq ? squadNet(ctx.data.sq) : undefined, vp: v && vehicles.includes(v) ? [r1(v.pos.x), r1(v.pos.z), Math.round(v.heading * 100) / 100] : undefined } : null;
    },
    adoptHost: (ctx, last) => adoptPrep(p, ctx, last),   // crew-mg2: the host hand-over
    yieldHost(ctx) { const D = ctx.data; yieldSquads(D); if (D.v) { dropVehicle(D.v); D.v = null; } },
    result: (ctx) => ctx.done === 1,
    missionLoot: () => 0,   // the prep pays its flat fee (data: no loot)
    winText: "PREP DONE",
    resultSummary: () => (sessionToken() ? "recorded for the heist" : "for fun (sign in to count it)"),
    onEnd(ctx) { tidy(ctx); },
    cleanup(ctx) { tidy(ctx); },
  });
  return D;
}

// ---------------------------------------------------------------- the finales' places
// the Meridian Vault: the bank (bank.js) with two keycard readers on the partition wall, either side of the vault door
let readers = null;
function buildReaders() {
  if (readers || !BANK) return;
  const mat = new THREE.MeshStandardMaterial({ color: 0x2a2f36, metalness: 0.7, roughness: 0.35 });
  const lit = new THREE.MeshBasicMaterial({ color: 0xff5a4a });
  readers = [-1, 1].map((sx) => {
    const g = new THREE.Group();
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.34, 0.06), mat); g.add(b);
    const l = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.03, 0.01), lit); l.position.set(0, 0.12, 0.035); g.add(l);
    g.position.set(BANK.x + sx * 3.2, 1.25, BANK.zp + 0.23); scene.add(g);
    return g;
  });
}
export const BANK_SITE = {
  ready: () => !!BANK,
  at: () => {
    if (!BANK) return [0, 0];
    const plain = { x: BANK.x, z: BANK.z1 + 8.5 };   // (the plain Meridian Job's start circle: keep clear of it)
    const p = cached("vault-start", () => openNear(BANK.x - 17, BANK.z1 + 9, 0, 2.5, (x, z) => Math.hypot(x - plain.x, z - plain.z) > 13));
    return p ? [p.x, p.z] : [BANK.x - 17, BANK.z1 + 9];
  },
  h: Math.PI,
  prepare(on) { if (on) buildReaders(); },
  door: () => ({ x: BANK.vault.x, z: BANK.vault.z + 1.3 }),
  readers: () => [{ x: BANK.x - 3.2, z: BANK.zp + 0.9 }, { x: BANK.x + 3.2, z: BANK.zp + 0.9 }],
  // the six spots the plain job uses, and two more by the cash racks
  loot: (n) => [...BANK.loot.map((L) => ({ x: L.x, y: 0, z: L.z })), ...[[-4.7, 3.6], [4.7, 3.6]].map(([dx, dz]) => ({ x: BANK.x + dx, y: 0, z: BANK.z0 + 0.3 + dz }))].slice(0, n),
  bays: () => BANK.parking,
  open: (on, instant) => setVault(on, instant),
  posts: () => [[BANK.x - 7, BANK.z1 - 4.2], [BANK.x + 7, BANK.z1 - 4.2], [BANK.x - 3, BANK.z1 - 5], [BANK.x + 3, BANK.z1 - 5]],
  center: () => ({ x: BANK.x, z: BANK.z }),
};

// the Dockside Consignment: a shipping container on open ground in the container yard (built on first use; shown and
// solid only while the finale runs). Its doors face +x; the crates stand in two rows inside.
const CT = { L: 12.2, W: 2.44, H: 2.6 };
let cont = null;
export function containerSpot() {
  return cached("dock-container", () => {
    const at = siteXZ("containers");
    if (!at || !NEWMAP) return null;
    const fits = (x, z) => {
      for (let dx = -7; dx <= 16; dx += 2.5) for (const dz of [-6, -3, 0, 3, 6]) if (!openDry(x + dx, z + dz, 0.6)) return false;
      return true;
    };
    return openNear(at[0], at[1], 0, 1, fits);
  });
}
function buildContainer() {
  if (cont) return cont;
  const s = containerSpot();
  if (!s) return null;
  const y = landHeightAt(s.x, s.z, 0);
  const g = new THREE.Group(); g.position.set(s.x, y, s.z); scene.add(g);
  const steel = new THREE.MeshStandardMaterial({ color: 0x2f5d7c, metalness: 0.5, roughness: 0.6 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1e2226, roughness: 0.9 });
  const box = (w, h, d, x, yy, z, m = steel) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, yy, z); b.castShadow = true; b.receiveShadow = true; g.add(b); return b; };
  box(CT.L, 0.1, CT.W, 0, 0.05, 0, dark);                       // floor
  box(CT.L, 0.08, CT.W, 0, CT.H, 0);                            // roof
  box(CT.L, CT.H, 0.06, 0, CT.H / 2, -CT.W / 2);                // the long sides
  box(CT.L, CT.H, 0.06, 0, CT.H / 2, CT.W / 2);
  box(0.06, CT.H, CT.W, -CT.L / 2, CT.H / 2, 0);                // the closed end
  const doors = [-1, 1].map((sz) => {                           // the doors, hinged at the open end's corners
    const h = new THREE.Group(); h.position.set(CT.L / 2, 0, sz * CT.W / 2); g.add(h);
    const d = new THREE.Mesh(new THREE.BoxGeometry(0.06, CT.H - 0.1, CT.W / 2), steel); d.position.set(0, CT.H / 2, -sz * CT.W / 4); h.add(d);
    return { h, sz };
  });
  cont = { g, s, y, doors, cols: [], door: null, a: 0, want: 0, shown: false };
  g.visible = false;
  return cont;
}
// its walls as colliders, made once (addCollider returns nothing: each new one is the layout's lastCollider)
function containerCols() {
  const c = cont, s = c.s, y = c.y;
  if (c.cols.length) return c.cols;
  const add = (x0, x1, z0, z1) => { addCollider(x0, x1, z0, z1, CT.H, y); return lastCollider; };
  c.cols = [
    add(s.x - CT.L / 2, s.x + CT.L / 2, s.z - CT.W / 2 - 0.05, s.z - CT.W / 2 + 0.05),
    add(s.x - CT.L / 2, s.x + CT.L / 2, s.z + CT.W / 2 - 0.05, s.z + CT.W / 2 + 0.05),
    add(s.x - CT.L / 2 - 0.05, s.x - CT.L / 2 + 0.05, s.z - CT.W / 2, s.z + CT.W / 2),
  ];
  c.door = add(s.x + CT.L / 2 - 0.05, s.x + CT.L / 2 + 0.05, s.z - CT.W / 2, s.z + CT.W / 2);
  for (const k of [...c.cols, c.door]) k.off = true;
  return c.cols;
}
function poseDoors() { for (const d of cont.doors) d.h.rotation.y = d.sz * cont.a * 1.9; if (cont.door) cont.door.off = !cont.shown || cont.a > 0.6; }
export const DOCK_SITE = {
  crate: true,
  ready: () => !!containerSpot(),
  at: () => { const s = containerSpot(); if (!s) return [0, 0]; const p = cached("dock-start", () => openNear(s.x + 15, s.z, 0, 2, (x, z) => x > s.x + 11)); return p ? [p.x, p.z] : [s.x + 15, s.z]; },
  h: -Math.PI / 2,
  prepare(on) {
    if (!buildContainer()) return;
    containerCols();
    cont.shown = !!on; cont.g.visible = !!on;
    for (const k of cont.cols) k.off = !on;
    poseDoors();
  },
  door: () => { const s = containerSpot(); return { x: s.x + CT.L / 2 + 1.2, z: s.z }; },
  readers: () => null,
  loot: (n) => {
    const s = containerSpot(), y = cont ? cont.y + 0.1 : landHeightAt(s.x, s.z, 0) + 0.1, out = [];
    for (let i = 0; i < n; i++) out.push({ x: s.x - 5 + Math.floor(i / 2) * 1.5, y, z: s.z + (i % 2 ? 0.55 : -0.55) });
    return out;
  },
  bays: () => { const s = containerSpot(); return [[11, -4.5], [11, 4.5], [15, -4.5], [15, 4.5]].map(([dx, dz]) => ({ x: s.x + dx, z: s.z + dz, h: Math.PI / 2 })); },
  open(on, instant) { if (!cont) return; cont.want = on ? 1 : 0; if (instant) cont.a = cont.want; poseDoors(); },
  step(dt) { if (!cont || cont.a === cont.want) return; cont.a = cont.want > cont.a ? Math.min(1, cont.a + dt / 1.5) : Math.max(0, cont.a - dt); poseDoors(); },
  posts: () => { const s = containerSpot(); return [[-8, 4], [-8, -4], [0, 5], [0, -5], [9, 6]].map(([dx, dz]) => [s.x + dx, s.z + dz]); },
  center: () => { const s = containerSpot(); return { x: s.x, z: s.z }; },
};
export const containerOf = () => cont;

// ---------------------------------------------------------------- the finales' prep gate (signed in) and safe spot
// the server's last status row for a finale: { done, missing, of, until } or null (guests, or not asked yet)
export function prepRow(id) {
  const st = missions.status();
  const row = st && Array.isArray(st.missions) ? st.missions.find((m) => m.id === id) : null;
  return row && row.prep ? row.prep : null;
}
export function finaleGate(id) {
  if (!sessionToken()) return "";   // guests: for fun
  const r = prepRow(id);
  return r && r.missing.length ? `PREP FIRST · ${r.done.length}/${r.of} DONE (JOB BOARD)` : "";
}
// a safe spot lo-hi metres from (x, z): open dry ground by a road, from the run's own numbers
function safeSpot(rnd, x, z, lo, hi) {
  for (let k = 0; k < 40; k++) {
    const a = rnd() * Math.PI * 2, d = lo + rnd() * (hi - lo);
    const s = openNear(x + Math.cos(a) * d, z + Math.sin(a) * d, 0, 2.5, (px, pz) => { const R = roadBeside(px, pz); return !!R && R.gap >= 3 && R.gap <= 14; });
    if (s && Math.hypot(s.x - x, s.z - z) >= lo * 0.9) return [s.x, s.z];
  }
  return pickSpot(rnd, x, z, lo, hi, null);
}

let registered = false;
export function registerHeists() {
  if (registered) return;
  registered = true;
  if (!NEWMAP) return;
  for (const p of PREPS) registerPrep(p);
  for (const H of HEISTS) {
    const site = H.site === "bank" ? BANK_SITE : DOCK_SITE;
    registerHeistFinale(H, site, {
      safeSpot, vehicle: H.preps.find((q) => q.kind === "steal")?.vehicle || "van",
      canStart: () => finaleGate(H.id),
      prepLine: () => { const r = prepRow(H.id); return r ? `Your preps: ${r.done.length}/${r.of} done.` : sessionToken() ? "Signed in: the leader needs the preps done first (job board)." : "Guest: for fun, no preps needed and no pay."; },
    });
  }
  // the prep runs: the host's tick (even when the host is out), friends see the host's minders
  const all = Object.values(PREP_DEFS);
  onActivityTick((dt, now, def, phase) => {
    if (!all.includes(def) || phase !== "run") return;
    const c = actCur(), ctx = c && c.ctx, S = ctx && ctx.data.S;
    if (!ctx || !ctx.owner || !S || S.won || S.lost || !ctx.data.sp) return;
    const p = PREPS.find((q) => q.id === def.id);
    if (p.kind === "steal") hostSteal(ctx, p, dt); else if (p.kind === "grab") hostGrab(ctx, p, dt); else hostScout(ctx, p, dt);
  });
  onActivityNetTick((dt) => {
    const c = actCur(), ctx = c && c.ctx;
    const mine = c && all.includes(c.def) && (c.phase === "count" || c.phase === "run") && ctx && !ctx.owner;
    if (!mine) { if (c && all.includes(c.def) && hostRigCount()) clearHostEnemies(); return; }
    const h = ctx.host();
    if (h && h.d && h.d.e) showHostEnemies(h.d.e, h.p);
    stepHostEnemies(dt);
  });
}
export { prepStatus };
export const __test = { prepSpots, hostSteal, hostGrab, hostScout, stateOf, safeSpot, rng };

// Online plan 41.6 live: island guards in the world (lane A-isleguards). The pure model is isle-guards.js (patrols,
// tower searchlights, the detection meter, radios, the alarm); this file puts it on real gunmen (mg-npc.js squads) and
// runs it where it matters:
//
//  - Free roam, Kingfisher Island (private, guarded): guards come out when you get near (the island solid, you within
//    GL.kfOn m of its centre) and go when you leave (GL.kfOff), or when a job holds the island (it runs its own). Ten
//    posts: two walking round the mansion, the docks, the helipad, the generator/radio ridge, the south terrace, the
//    radio desk at the shack, and three tower guards on their platforms working the searchlights (the fourth light, the
//    south-west, sweeps unmanned). Seen long enough (the meter: slower at night, crouched, swimming and further away;
//    faster in a searchlight) they shout a warning: off the island in GL.warnSec s and they let you go; stay and they
//    open fire and radio it in. Shoot one (and they live), or let one find a body, and the radio call starts at once.
//    The call becomes the alarm after 5 s (the radio-desk guard dead: +4 s; the radio mast's cable cut: +6 s; stand at
//    the mast's foot for GL.mastSec s to cut it): every guard fights, two of the compound's boats come out from the
//    docks and the island's helicopter lifts off the helipad. No police stars (it's the island's own security); the
//    boats and the helicopter give up once you're GL.alarmEndR m out for GL.alarmEndSec s.
//  - The sea jobs (missions/sea-jobs.js): createWatch() with the job's squad, on the leader's game, for the ships and
//    the island before the alarm; being seen raises the alarm early (the job's own consequences: guards, stars); every
//    member's game brings its own Kingfisher boats and helicopter at the alarm (startIsleResponse).
//  - Online, Kingfisher's free-roam guards are shared (guards-net.js, group "kf"): one player near the island runs them
//    (the first there; handed over when they leave) for everyone near, and the others see the same guards, warnings,
//    alarm, boats and helicopter; their hits count. Offline or alone: as before. A job's guards are the leader's and
//    friends see them through the job's state (mg-npc.js showHostEnemies), as before.
// Nothing is built at import; nothing runs while no guard is out. Gull Rock and Coral Key are public: no guards.
// Gate: npm run check:isleguards. Handoff: docs/handoff/isle-guards.md.
import { car, buildHeli, disposeVehicle, vehicles } from "../04-vehicles.js";
import { player, session } from "../05-player.js";
import { groundHeightAt, landHeightAt } from "../02-city-build.js";
import { nearColliders } from "../01-city-layout.js";
import { tod } from "../03-time-weather.js";
import { inView } from "../07-traffic.js";
import { explodeAt } from "../10-damage-explosions.js";
import { flash, overlayT } from "../14-law-loop.js";
import { addTracer, muzzleFlash, pl } from "../18-combat-core.js";
import { npcFire } from "../19-melee-npc.js";
import { actCur } from "../activity.js";
import { BOAT_TYPES, buildBoat, clearAt } from "../boat.js";
import { heliRotorFx } from "../heli-model.js";
import { NEWMAP } from "../map-mode.js";
import { endSquad, newSquad, releaseEnemy, spawnEnemy, tickSquad } from "../mg-npc.js";
import { net, netCopId, set_netCopId } from "../00-scene.js";
import { dm, gnAdopt, gnOwnedElsewhere, gnHit, gnPeers, gnPublish, gnRole, gnShow, gnShowVehicles, gnSnap, guardRow, lookCode, lookOf, viewRows } from "../guards-net.js";
import { stanceLow } from "../stance.js";
import { WATER_Y, waterAt } from "../water.js";
import { SEA_Y } from "../world-plan.js";
import * as THREE from "three";
import {
  calmDown, callIn, createIsleGuardSystem, disableRadioMast, forceAlarm, killGuard, maxDetection, placeGuard,
  seeBodies, setAlarmRemaining, stepDetectionAll, stepPatrol, tickAlarm,
} from "./isle-guards.js";
import { KINGFISHER_SPEC } from "./kingfisher.js";
import { KF, isleObj, isleSite } from "./isle-world.js";

export const GL = {
  kfOn: 285, kfOff: 345, near: 330,        // free roam: guards out within kfOn m of Kingfisher's centre, gone past kfOff
  warnSec: 5, leaveR: 200, coolSec: 8,     // the warning: off the island (leaveR from the centre) in warnSec s
  alarmEndR: 470, alarmEndSec: 12,         // the alarm ends once you're this far out this long
  mastSec: 3, mastR: 1.9,                  // cutting the radio mast's cable: stand at its foot this long
  bodyFor: 40, deadFor: 40,                // a body lies (and can be found) this long
  seeEvery: 0.3, eyeY: 1.6,                // sight lines: one check per guard and target this often
  hpMul: 1.3, fireR: 40, dmg: 9,           // the island's guards: tougher than street gunmen
  boats: 2, boatFire: 46, heliR: 30, heliUp: 26, heliFire: 80,
};
const rr = (a, b) => a + Math.random() * (b - a);
const KC = KINGFISHER_SPEC.defaultCenter, KP = KINGFISHER_SPEC.pois;
const isNightAt = (h) => h >= 20 || h < 5.5;
export const isleNight = () => isNightAt(Number.isFinite(tod) ? tod : 12);
const LOOK = { skin: [0xf1c8a4, 0xc68642, 0x8d5524, 0xe0ac7e], top: [0x2b3326, 0x1f2a36, 0x232323], bot: [0x1d1f26, 0x2a2d24], hair: [0x1a1a1f, 0x2a1a12] };

// ---------------------------------------------------------------- Kingfisher's posts (local x, z from the centre)
// The mansion is x -21..21, z -21..5 (the east wing x 21..29, z -15..3); the plateau r <= 58 (y 11), the mid terrace r
// 70-114 (5.5), the beach r 134-169. Routes keep to open ground on one level.
const KF_ROUTES = {
  court: [[-30, 14], [30, 14], [34, -26], [-30, -28]],
  docks: [[-140, 30], [-140, 85], [-120, 100], [-125, 20]],
  heli: [[60, 20], [92, 52], [96, 10]],
  ridge: [[-50, -66], [0, -86], [26, -78], [0, -76]],
  south: [[-40, 90], [30, 92], [40, 80], [-30, 80]],
};
const towerDeckY = (t) => t.y + t.height + 0.225;
// the radio mast's cable box (its foot, south side) and the radio desk (the shack's door: kingPt("radioMast") is 1.5 m out)
export const KF_MAST = Object.freeze({ x: KC.x + KP.radioMast.x, y: KP.radioMast.y, z: KC.z + KP.radioMast.z + 4.2 });   // (just off the mast's 6.2 m base)
export function kingfisherWatch() {
  const w = (lx, lz) => ({ x: KC.x + lx, z: KC.z + lz });
  const route = (name, start = 0) => { const R = KF_ROUTES[name]; return R.map((_, i) => w(...R[(i + start) % R.length])); };
  const towers = KP.guardTowers;
  const posts = [
    { id: "court-a", route: route("court", 0), view: 24 },
    { id: "court-b", route: route("court", 2), view: 24 },
    { id: "docks", route: route("docks", 0), view: 26 },
    { id: "heli", route: route("heli", 0), view: 24 },
    { id: "ridge", route: route("ridge", 0), view: 24 },
    { id: "south", route: route("south", 1), view: 24 },
    { id: "desk", route: [w(KP.radioMast.x - 6, KP.radioMast.z + 2 + KP.radioMast.shackD / 2 + 0.2)], h: 0, view: 16, half: 0.9, desk: true },
    ...["tower-nw", "tower-ne", "tower-se"].map((id) => { const t = towers.find((q) => q.id === id); return { id: "tw-" + id.slice(6), route: [w(t.x, t.z)], y: towerDeckY(t), towerId: id, view: 34, half: 0.55 }; }),
  ];
  return {
    id: "kingfisher", hasHeli: true, center: { x: KC.x, z: KC.z }, near: GL.near, deskId: "desk", mast: KF_MAST,
    posts,
    towers: towers.map((t, i) => ({ id: t.id, x: KC.x + t.x, z: KC.z + t.z, heading: t.yaw, sweep: 0.75, range: t.lightRange * 0.95, half: 0.24, phase: i * 1.7, speed: 0.32,
      guardId: t.id === "tower-sw" ? null : "tw-" + t.id.slice(6), pivot: `kf-${t.id}-searchlight`, yaw: t.yaw })),
    // inside the vault (under the mansion) nobody up top sees you
    hidden: (t) => t.foot && t.y < KF.vaultY + 2 && t.x > KC.x + KF.vault.x0 - 1 && t.x < KC.x + KF.vault.x1 + 1 && t.z > KC.z + KF.vault.z0 - 1 && t.z < KC.z + KF.vault.z1 + 1,
  };
}

// ---------------------------------------------------------------- sight lines (height-aware, colliders and the ground)
export function clearSight(ax, ay, az, bx, by, bz) {
  const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz), n = Math.max(1, Math.ceil(L / 3));
  for (let k = 1; k < n; k++) {
    const f = k / n, x = ax + dx * f, z = az + dz * f, y = ay + (by - ay) * f;
    if (groundHeightAt(x, z, y) > y + 0.2) return false;
    for (const c of nearColliders(x, z, 0.3)) if (x > c.x0 && x < c.x1 && z > c.z0 && z < c.z1 && c.h > y && !(c.y0 > y)) return false;
  }
  return true;
}
// open ground for a guard on foot: never into the sea, pushed out of buildings
function walkTo(p, nx, nz, ymax) {
  const y = landHeightAt(nx, nz, ymax);
  if (y < SEA_Y + 0.25 || Math.abs(y - p.pos.y) > 1.6) return false;
  for (const c of nearColliders(nx, nz, 0.45)) if (c.h > y + 0.5 && !(c.y0 > y + 1.7) && nx > c.x0 - 0.35 && nx < c.x1 + 0.35 && nz > c.z0 - 0.35 && nz < c.z1 + 0.35) return false;
  p.pos.x = nx; p.pos.z = nz; p.pos.y = y;
  return true;
}
function turnTo(p, dx, dz, rate, dt) { let d = Math.atan2(dx, dz) - p.heading; d = Math.atan2(Math.sin(d), Math.cos(d)); p.heading += d * Math.min(1, rate * dt); }

// ---------------------------------------------------------------- a watch: one guarded place's guards
// cfg: { id, hasHeli, posts: [{ id, route: [{x, z}], y?, h?, view?, half?, speed?, towerId?, desk? }], towers: [{ id, x, z,
//   heading, sweep, range, half, phase?, speed?, guardId?, pivot?, yaw? }], deskId?, mast?: {x, y, z}, hidden?(t),
//   squad? (else its own), targets?() (its own squad's targets), fight?(S, p, dt, hit) (else islandFight), floor?(p)
//   (a deck's height for a post with no y: ships), autoCall (true: a full meter radios at once; false: free roam's
//   warning first), onSpot?(spotted), onAlarm?(reinforcements), onBody?(), onMast?() }
// targets for step(): [{ id, x, y, z, foot, crouched, ignore }]
export function createWatch(cfg) {
  const W = {
    cfg, id: cfg.id, sq: cfg.squad || null, own: !cfg.squad, peds: new Map(), posts: new Map(), sys: null,
    meter: 0, alarmed: false, mastCut: false, mastT: 0, bodies: [], seen: new Map(), spotted: null, t: 0, hostileN: 0, ended: false,
    pivots: null, pivotOf: null,
  };
  const towers = (cfg.towers || []).map((t) => ({ id: t.id, x: t.x, z: t.z, baseHeading: t.heading, heading: t.heading, sweepHalfAngle: t.sweep ?? 0.6,
    sweepPhase: t.phase || 0, sweepSpeed: t.speed ?? 0.3, range: t.range ?? 40, coneHalfAngle: t.half ?? 0.22, searchlightOn: true, guardId: t.guardId ?? null }));
  const guards = cfg.posts.map((q) => ({ id: q.id, patrolPoints: q.route.map((r) => ({ x: r.x, z: r.z })), x: q.route[0].x, z: q.route[0].z,
    waypointIdx: q.route.length > 1 ? 1 : 0, heading: q.h ?? 0, viewRange: q.view ?? 24, viewHalfAngle: q.half ?? 0.75,
    speed: q.route.length > 1 ? q.speed ?? 1.6 : 0, towerId: q.towerId ?? null }));
  for (const q of cfg.posts) W.posts.set(q.id, q);
  W.sys = createIsleGuardSystem({ islandId: cfg.id, guards, towers, hasHeli: !!cfg.hasHeli, radioDeskGuardId: cfg.deskId || null });
  W.isHostile = (p) => !!p.isleHostile;
  W.guardOf = (id) => W.sys.guards.find((g) => g.id === id) || null;
  const postY = (q, x, z, p) => (q.y != null ? q.y : cfg.floor ? cfg.floor(p) : landHeightAt(x, z, p ? p.pos.y + 0.6 : 30));
  // put the guards out (into the squad); returns how many
  W.spawn = () => {
    if (!W.sq) {
      // (a shared group's other players are targets with a pid: a guard's hit on them goes to their game, guards-net.js)
      W.sq = newSquad({ targets: cfg.targets || (() => []), nav: true, brains: new Map(),
        rivalStep: (S, p, dt, hit) => (p.isleW ? p.isleW.pedStep(S, p, dt, (t) => (t && t.pid ? gnHit(t, GL.dmg, p.pos.x, p.pos.z) : hit(t))) : 0) });
      W.sq.frozen = false; W.sq.deadFor = GL.deadFor;
    }
    let n = 0;
    for (const g of W.sys.guards) {
      if (W.peds.has(g.id)) continue;
      const q = W.posts.get(g.id);
      const p = spawnEnemy(W.sq, "gunman", g.x, g.z, { name: "guard", look: LOOK, h: g.heading, hpMul: GL.hpMul, home: [q.route[0].x, q.route[0].z] });
      if (!p) break;
      p.pos.y = postY(q, g.x, g.z, null); p.isleW = W; p.isleId = g.id; p.isleHostile = false; p.mgCd = rr(0.6, 1.6); p.isleLos = 0; p.isleSee = false;
      W.peds.set(g.id, p); n++;
    }
    return n;
  };
  W.makeHostile = (p) => { if (p && !p.isleHostile && !p.mgDead) { p.isleHostile = true; W.hostileN++; } };
  W.allHostile = () => { for (const p of W.peds.values()) W.makeHostile(p); };
  W.forceAlarm = () => { if (W.alarmed) return; W.sys = forceAlarm(W.sys); fire(); };
  W.callIn = (src = null, pos = null) => { if (W.sys.alarmState === "idle") W.sys = callIn(W.sys, src, pos); };
  W.cutMast = () => { if (W.mastCut) return; W.mastCut = true; W.sys = disableRadioMast(W.sys); if (cfg.onMast) cfg.onMast(); };
  function fire() {
    if (W.alarmed) return;
    W.alarmed = true; W.allHostile();
    if (cfg.onAlarm) cfg.onAlarm(W.sys.reinforcements);
  }
  // can guard g (its ped's height) see target t: the vault, height, then a sight line (cached a moment)
  function canSee(g, t) {
    if (cfg.hidden && cfg.hidden(t)) return false;
    const p = W.peds.get(g.id);
    if (!p) return false;
    const gy = p.pos.y + GL.eyeY, ty = (t.y || 0) + (t.foot === false ? 1.2 : t.body ? 0.3 : 1.0);
    if (Math.abs(ty - gy) > (t.foot === false ? 45 : 10)) return false;
    const key = g.id + "|" + (t.id ?? "b"), c = W.seen.get(key);
    if (c && W.t - c.t < GL.seeEvery) return c.v;
    const v = clearSight(g.x, gy, g.z, t.x, ty, t.z);
    W.seen.set(key, { t: W.t, v });
    return v;
  }
  W.canSee = canSee;
  // one step: deaths and wounds, patrols and searchlights, the meter, bodies, the mast, the radio and the alarm
  W.step = (dt, targets, { isNight = false, blackout = false } = {}) => {
    if (W.ended) return W;
    W.t += dt;
    if (W.own && W.sq) tickSquad(W.sq, dt);
    for (const [id, p] of W.peds) {
      const g = W.guardOf(id);
      if (!g || !g.alive) continue;
      if (p.mg !== W.sq || p.mgDead || p.hp <= 0) {   // down: a body (unless it was taken back)
        W.sys = killGuard(W.sys, id);
        if (p.mg === W.sq) W.bodies.push({ id, x: p.pos.x, z: p.pos.z, y: p.pos.y, t: W.t, body: true });
        continue;
      }
      if (!p.isleHostile && p.mgHp0 && p.hp < p.mgHp0 - 0.5) {   // shot and still up: they shout and fight
        W.makeHostile(p); W.callIn(id, { x: p.pos.x, z: p.pos.z });
      }
      if (p.isleHostile && !W.alarmed) W.sys = placeGuard(W.sys, id, p.pos.x, p.pos.z, p.heading);
    }
    W.sys = stepPatrol(W.sys, dt, { blackout });
    if (!W.alarmed) {
      const list = targets.map((t) => (t.alive === false ? { ...t, ignore: true } : t));
      const before = W.sys.alarmState;
      W.sys = stepDetectionAll(W.sys, list, { dt, isNight, blackout, canSee, autoCall: cfg.autoCall !== false });
      W.meter = maxDetection(W.sys);
      if (W.sys.spotted) {
        const sp = W.sys.spotted, p = W.peds.get(sp.guardId);
        const fresh = !W.spotted || W.spotted.guardId !== sp.guardId || W.t - W.spotted.t > 1;
        W.spotted = { ...sp, t: W.t };
        if (cfg.autoCall !== false) W.makeHostile(p);
        if (fresh && cfg.onSpot) cfg.onSpot(W.spotted, before);
      } else W.spotted = null;
      const fresh = W.bodies.filter((b) => W.t - b.t < GL.bodyFor);
      if (fresh.length) {
        const was = W.sys.alarmState;
        W.sys = seeBodies(W.sys, fresh, canSee);
        if (W.sys.bodySeenBy && was === "idle" && W.sys.alarmState === "countdown") { W.makeHostile(W.peds.get(W.sys.bodySeenBy)); if (cfg.onBody) cfg.onBody(); }
      }
    } else W.meter = 0;
    if (cfg.mast && !W.mastCut) {
      const M = cfg.mast, at = targets.some((t) => t.alive !== false && t.foot && Math.hypot(t.x - M.x, t.z - M.z) < GL.mastR && Math.abs((t.y || 0) - M.y) < 2);
      W.mastT = at ? W.mastT + dt : 0;
      if (W.mastT >= GL.mastSec) W.cutMast();
    }
    W.sys = tickAlarm(W.sys, dt);
    if (W.sys.alarmActive) fire();
    sweepLights();
    return W;
  };
  // the searchlights' beams follow the system's sweep (Kingfisher's tower groups are turned by their yaw)
  function sweepLights() {
    if (!cfg.towers || !cfg.towers.some((t) => t.pivot)) return;
    const B = isleObj(cfg.id);
    if (!B || !B.nearGroup) return;
    if (W.pivotOf !== B) { W.pivotOf = B; W.pivots = cfg.towers.map((t) => (t.pivot ? B.nearGroup.getObjectByName(t.pivot) : null)); }
    W.sys.towers.forEach((t, i) => { const pv = W.pivots[i]; if (pv) pv.rotation.y = t.heading - (cfg.towers[i].yaw || 0); });
  }
  // one guard, one frame (the squad's step): on their post, or fighting
  W.pedStep = (S, p, dt, hit) => {
    const g = W.guardOf(p.isleId), q = W.posts.get(p.isleId);
    if (!g || !q) return 0;
    if (p.isleHostile) return (cfg.fight || islandFight)(S, p, dt, hit);
    const ox = p.pos.x, oz = p.pos.z;
    p.pos.x = g.x; p.pos.z = g.z;
    p.pos.y = postY(q, g.x, g.z, p);
    let dh = g.heading - p.heading; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    p.heading += dh * Math.min(1, 6 * dt);
    p.mgAim = g.detection > 0.45;   // they raise the gun at what they're looking at
    return dt > 0 ? Math.hypot(p.pos.x - ox, p.pos.z - oz) / dt : 0;
  };
  W.end = () => {
    if (W.ended) return;
    W.ended = true;
    for (const p of W.peds.values()) { p.isleW = null; p.isleHostile = false; }
    if (W.own && W.sq) endSquad(W.sq);
    W.peds.clear();
    if (W.pivots) W.pivots.forEach((pv) => { if (pv) pv.rotation.y = 0; });
  };
  W.living = () => [...W.peds.values()].filter((p) => !p.mgDead && p.mg === W.sq).length;
  return W;
}

// a guard on open ground fighting: the nearest crew member in reach and in sight, from cover distance; tower guards stay
// on their platform; everyone keeps to the island (never into the sea), walls stop them
export function islandFight(S, p, dt, hit) {
  const q = p.isleW && p.isleW.posts.get(p.isleId), perch = q && q.y != null;
  let best = null, bd = 1e9;
  for (const t of S.T || []) {
    if (!t.alive) continue;
    const d = Math.hypot(t.x - p.pos.x, t.z - p.pos.z);
    if (d < 80 && d < bd && Math.abs((t.foot ? t.y || 0 : WATER_Y) - p.pos.y) < 14) { bd = d; best = t; }
  }
  p.isleLos = (p.isleLos || 0) - dt;
  if (best && p.isleLos <= 0) {
    p.isleLos = 0.45 + Math.random() * 0.2;
    p.isleSee = clearSight(p.pos.x, p.pos.y + GL.eyeY, p.pos.z, best.x, (best.foot ? best.y || 0 : WATER_Y) + 1.1, best.z);
  }
  const see = !!best && p.isleSee && bd < GL.fireR * (perch ? 1.6 : 1);
  p.mgAim = !!best && bd < 60;
  let spd = 0;
  if (best && !perch && (!see || bd > 22)) {   // close in
    const dx = best.x - p.pos.x, dz = best.z - p.pos.z, d = Math.hypot(dx, dz) || 1, s = Math.min(d, 3.1 * dt);
    if (walkTo(p, p.pos.x + (dx / d) * s, p.pos.z + (dz / d) * s, p.pos.y + 1.2) || walkTo(p, p.pos.x + (dz / d) * s, p.pos.z - (dx / d) * s, p.pos.y + 1.2)) spd = 3.1;
    turnTo(p, dx, dz, 6, dt);
  } else if (!best && !perch && p.mgHome) {   // nobody about: back to the post
    const dx = p.mgHome[0] - p.pos.x, dz = p.mgHome[1] - p.pos.z, d = Math.hypot(dx, dz);
    if (d > 1) { const s = Math.min(d, 1.5 * dt); if (walkTo(p, p.pos.x + (dx / d) * s, p.pos.z + (dz / d) * s, p.pos.y + 1.2)) spd = 1.5; turnTo(p, dx, dz, 5, dt); }
  }
  if (best) turnTo(p, best.x - p.pos.x, best.z - p.pos.z, 7, dt);
  if (see) {
    p.mgCd -= dt;
    if (p.mgCd <= 0) {
      p.mgCd = rr(0.9, 1.6); p.mgFired = ((p.mgFired | 0) + 1) & 7; p.shootT = 0.4;
      const ty = (best.foot ? best.y || 0 : WATER_Y) + 1.2;
      try {
        const o = new THREE.Vector3(p.pos.x + Math.sin(p.heading) * 0.5, p.pos.y + 1.4, p.pos.z + Math.cos(p.heading) * 0.5);
        muzzleFlash(o, false); addTracer(o, new THREE.Vector3(best.x + rr(-1, 1), ty, best.z + rr(-1, 1)), true);
      } catch { /* headless */ }
      if (Math.random() < Math.max(0.1, 0.42 - bd / 110)) hit(best);
    }
  }
  return spd;
}

// ---------------------------------------------------------------- the alarm's response: the island's boats and helicopter
// Each game its own, for its own player (like the coast guard): two fast boats out of the docks and, on Kingfisher, the
// helicopter (off the helipad in free roam; in from the sea during the job, whose own helicopter waits on the pad).
const RESP = { on: false, id: "", c: null, boats: [], heli: null, t: 0, farT: 0, leaving: false, peers: null };
export const isleResponse = () => RESP;
const tgt = new THREE.Vector3();
function meAt() { return session.mode === "drive" && car ? car.pos : player.pos; }
function openWater(x, z) { const w = waterAt(x, z); return !!w && w.kind === "sea" && w.depth > 1.2; }
let PROBE = null;   // (made on first use: boat.js may still be loading when this module is)
function boatSpot(x, z, h) {
  for (let k = 0; k < 40; k++) {
    const a = k * 2.4, d = k * 1.6, bx = x + Math.cos(a) * d, bz = z + Math.sin(a) * d;
    if (openWater(bx, bz) && !vehicles.some((v) => Math.hypot(v.pos.x - bx, v.pos.z - bz) < 10) && clearAt(PROBE || (PROBE = { bt: BOAT_TYPES.speed, pos: { y: WATER_Y } }), bx, bz, h)) return { x: bx, z: bz };
  }
  return null;
}
// at: (guards-net.js, taking over from another player) the boats and the helicopter where theirs were:
// [[key, kind (0 boat, 1 helicopter), x dm, y dm, z dm, heading cs, wreck, rotor]]
export function startIsleResponse(id = "kingfisher", { heli = true, fromSea = false, at = null } = {}) {
  if (RESP.on || !NEWMAP) return RESP;
  Object.assign(RESP, { on: true, id, c: { x: KC.x, z: KC.z }, boats: [], heli: null, t: 0, farT: 0, leaving: false });
  if (Array.isArray(at)) { adoptResponse(at); return RESP; }
  const docks = KP.docks.filter((d) => d.kind !== "sub-berth");
  for (let i = 0; i < GL.boats; i++) {
    const d = docks[i % docks.length];
    // the berth's far end, out over the water (headings: pi/2 runs along x, 0 along z; west berths point out west)
    const out = d.heading === 0 ? { x: KC.x + d.x, z: KC.z + d.z + d.len / 2 + 9 } : { x: KC.x + d.x - d.len / 2 - 9, z: KC.z + d.z };
    const h = d.heading === 0 ? 0 : -Math.PI / 2, sp = boatSpot(out.x, out.z, h);
    if (!sp) continue;
    const v = buildBoat("speed", 0x1d2329);
    v.pos.set(sp.x, WATER_Y, sp.z); v.heading = h; v.vel.set(0, 0, 0);
    v.group.position.copy(v.pos); v.group.rotation.y = h;
    respBoat(v, h, i);
  }
  if (heli) {
    const hp = KP.helipad;
    respHeli(fromSea ? [KC.x + 380, 60, KC.z - 260] : [KC.x + hp.x, hp.y + 0.9, KC.z + hp.z], Math.PI);
  }
  return RESP;
}
function respBoat(v, h, i) {
  v.noEnter = true; v.isleResp = true; v.netId = set_netCopId(netCopId + 1);   // (netId: a friend's shot at it reaches it, "copcar")
  v.motorInput = { f: false, b: false, hb: false, steer: 0, nitro: false, swing: 0, mthr: 0 };
  v.isleAI = { course: h, think: 0, shot: 2 + i, side: i % 2 ? 1 : -1 };
  vehicles.push(v); RESP.boats.push(v);
}
function respHeli(at, yaw) {
  const v = buildHeli(0x2b2f36);
  v.noEnter = true; v.isleResp = true; v.motorHold = true; v.netId = set_netCopId(netCopId + 1);
  v.pos.set(at[0], at[1], at[2]);
  v.heading = yaw; v.vel.set(0, 0, 0);
  v.isleAI = { yaw, gun: 3, t: 0, dead: false, landed: false, burnT: 0, gunner: { pos: new THREE.Vector3(), heading: 0 } };
  v.group.position.copy(v.pos); v.group.rotation.y = v.heading;
  vehicles.push(v); RESP.heli = v;
}
function adoptResponse(at) {
  let i = 0;
  for (const r of at) {
    if (!Array.isArray(r) || r[6]) continue;   // (a wreck stays gone)
    const x = r[2] / 10, y = r[3] / 10, z = r[4] / 10, h = r[5] / 100;
    if (r[1] === 1) { if (!RESP.heli) respHeli([x, y, z], h); continue; }
    const v = buildBoat("speed", 0x1d2329);
    v.pos.set(x, WATER_Y, z); v.heading = h; v.vel.set(0, 0, 0);
    v.group.position.copy(v.pos); v.group.rotation.y = h;
    respBoat(v, h, i++);
  }
}
// the response's vehicles for the others (guards-net.js)
function respRows() {
  if (!RESP.on) return 0;
  const out = [];
  for (const v of RESP.boats) out.push([v.netId, 0, dm(v.pos.x), dm(v.pos.y), dm(v.pos.z), Math.round(v.heading * 100), v.wreck || v.health <= 0 ? 1 : 0, 0]);
  const h = RESP.heli;
  if (h) out.push([h.netId, 1, dm(h.pos.x), dm(h.pos.y), dm(h.pos.z), Math.round(h.heading * 100), h.isleAI.dead ? 1 : 0, h.isleAI.landed ? 0 : 1]);
  return out;
}
// who the boats and the helicopter go after: me, and (running a shared group) the others near it
function respTargets() {
  const me = meAt(), out = [{ me: true, x: me.x, y: session.mode === "foot" ? player.pos.y : me.y, z: me.z, alive: overlayT <= 0 && pl.hp > 0 }];
  if (RESP.peers) for (const t of RESP.peers()) if (t.alive) out.push(t);
  return out;
}
function nearestOf(T, x, z) {
  let best = T[0], bd = 1e18;
  for (const t of T) { if (!t.alive) continue; const d = (t.x - x) ** 2 + (t.z - z) ** 2; if (d < bd) { bd = d; best = t; } }
  return best;
}
// a shot from a boat or the helicopter: at me as before; at another player, their game takes the hit
function respShot(gun, T, acc) {
  if (T.me) { npcFire(gun, GL.dmg, acc); return; }
  try { muzzleFlash(gun.pos, false); addTracer(gun.pos, new THREE.Vector3(T.x + rr(-1, 1), (T.y || 0) + 1.1, T.z + rr(-1, 1)), true); } catch { /* headless */ }
  if (Math.random() < acc) gnHit(T, GL.dmg, gun.pos.x, gun.pos.z);
}
function dropResp(v) {
  const k = vehicles.indexOf(v);
  if (k >= 0) vehicles.splice(k, 1);
  try { disposeVehicle(v); } catch { /* gone */ }
}
export function endIsleResponse(now = false) {
  if (!RESP.on) return;
  RESP.leaving = true;
  if (now) { for (const v of RESP.boats) dropResp(v); if (RESP.heli) dropResp(RESP.heli); RESP.boats = []; RESP.heli = null; RESP.on = false; }
}
function stepBoat(v, dt, me, active) {
  const g = v.isleAI, I = v.motorInput;
  if (v.wreck || v.health <= 0) { I.f = I.b = false; I.steer = 0; return; }
  const dx = me.x - v.pos.x, dz = me.z - v.pos.z, d = Math.hypot(dx, dz);
  g.think -= dt;
  if (g.think <= 0) {
    g.think = 0.2;
    const sp = v.vel.length(), leave = !active;
    const want = Math.atan2(dx, dz) + (leave ? Math.PI : d < 26 ? g.side * 1.6 : g.side * 0.15), ahead = 8 + sp * 0.6;
    I.f = false;
    for (const off of [0, 0.5, -0.5, 1, -1, 1.7, -1.7, Math.PI]) {
      const h = want + g.side * off, x = v.pos.x + Math.sin(h) * ahead, z = v.pos.z + Math.cos(h) * ahead;
      if (!openWater(x, z) || !clearAt(v, x, z, h)) continue;
      g.course = h; I.f = leave || d > 20 || sp < 3; break;
    }
  }
  const turn = g.course - v.heading;
  I.steer = THREE.MathUtils.clamp(2 * Math.atan2(Math.sin(turn), Math.cos(turn)), -1, 1);
  I.b = !I.f && v.vel.length() > 5;
  g.shot -= dt;
  if (active && g.shot <= 0 && d < GL.boatFire && d > 5 && (overlayT <= 0 || !me.me)) {
    g.shot = rr(1.3, 2.1);
    const gy = (me.y || 0) + 1.1;
    if (clearSight(v.pos.x, v.pos.y + 1.6, v.pos.z, me.x, gy, me.z)) {
      const gun = { pos: new THREE.Vector3(v.pos.x, v.pos.y + 0.3, v.pos.z), heading: Math.atan2(dx, dz) };
      respShot(gun, me, Math.max(0.16, 0.42 - d * 0.005));
    }
  }
}
function stepHeli(v, dt, me, active) {
  const g = v.isleAI;
  g.t += dt;
  if (!g.dead && v.health <= 0) { g.dead = true; g.spin = rr(1.5, 3) * (Math.random() < 0.5 ? -1 : 1); }
  if (g.dead) {
    if (!g.landed) {
      v.vel.y -= 9.8 * dt; v.pos.addScaledVector(v.vel, dt); g.yaw += g.spin * dt;
      const floor = Math.max(WATER_Y, landHeightAt(v.pos.x, v.pos.z, v.pos.y)) + 0.9;
      if (v.pos.y <= floor) { v.pos.y = floor; g.landed = true; v.vel.set(0, 0, 0); try { explodeAt(v.pos.x, v.pos.z, 1.3, null, true, v.pos.y); } catch { /* headless */ } }
    } else g.burnT += dt;
  } else {
    let tx, ty, tz;
    if (!active) { tx = v.pos.x + Math.sin(g.yaw) * 120; tz = v.pos.z + Math.cos(g.yaw) * 120; ty = 90; }
    else {
      const a = g.t * 0.32, R = GL.heliR;
      tx = me.x + Math.cos(a) * R; tz = me.z + Math.sin(a) * R;
      let top = Math.max(WATER_Y, landHeightAt(tx, tz, 200));
      for (const c of nearColliders(tx, tz, 12)) top = Math.max(top, c.h);
      ty = Math.max(me.y + GL.heliUp, top + 16);
    }
    tgt.set(tx - v.pos.x, ty - v.pos.y, tz - v.pos.z);
    const dd = tgt.length();
    tgt.multiplyScalar(Math.min(28, dd * 0.9) / (dd || 1));
    v.vel.lerp(tgt, 1 - Math.exp(-1.1 * dt));
    v.pos.addScaledVector(v.vel, dt);
    const hs = Math.hypot(v.vel.x, v.vel.z);
    const want = hs > 6 || !active ? Math.atan2(v.vel.x, v.vel.z) : Math.atan2(me.x - v.pos.x, me.z - v.pos.z) - Math.PI / 2;
    let dh = want - g.yaw; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); g.yaw += dh * Math.min(1, 1.4 * dt);
    g.gun -= dt;
    const d = Math.hypot(v.pos.x - me.x, v.pos.y - me.y, v.pos.z - me.z);
    if (active && g.gun <= 0 && d < GL.heliFire && (overlayT <= 0 || !me.me)) {
      g.gun = rr(1.2, 2.2);
      const s = Math.sin(g.yaw), c = Math.cos(g.yaw), side = (me.x - v.pos.x) * c - (me.z - v.pos.z) * s > 0 ? 1 : -1;
      g.gunner.pos.set(v.pos.x + c * side * 1.3, v.pos.y - 1.8, v.pos.z - s * side * 1.3);
      g.gunner.heading = Math.atan2(me.x - g.gunner.pos.x, me.z - g.gunner.pos.z);
      if (clearSight(g.gunner.pos.x, g.gunner.pos.y + 1.4, g.gunner.pos.z, me.x, me.y + 1, me.z)) respShot(g.gunner, me, Math.max(0.18, 0.5 - d * 0.004));
    }
  }
  v.heading = g.yaw;
  v.group.position.copy(v.pos);
  v.group.rotation.set(g.dead ? 0.35 : Math.min(0.3, Math.hypot(v.vel.x, v.vel.z) * 0.012), g.yaw, 0, "YXZ");
  if (v.heliParts && !g.landed) { try { heliRotorFx(v.heliParts, g.dead ? 0.6 : 1, g.t); } catch { /* headless */ } }
}
export function stepIsleResponse(dt) {
  if (!RESP.on) return;
  RESP.t += dt;
  const T = respTargets(), alive = T.filter((t) => t.alive);
  let dc = 1e9;
  for (const t of alive) dc = Math.min(dc, Math.hypot(t.x - RESP.c.x, t.z - RESP.c.z));
  RESP.farT = dc > GL.alarmEndR ? RESP.farT + dt : 0;
  if (RESP.farT > GL.alarmEndSec || !alive.length) RESP.leaving = true;
  const active = !RESP.leaving, me = T[0];
  for (let i = RESP.boats.length - 1; i >= 0; i--) {
    const v = RESP.boats[i];
    if (!vehicles.includes(v)) { RESP.boats.splice(i, 1); continue; }
    const d = Math.hypot(v.pos.x - me.x, v.pos.z - me.z);
    if ((v.wreck && v.burnT > 12) || (!active && (d > 220 || !inView(v.pos.x, v.pos.z, 300) || RESP.t > 600))) { dropResp(v); RESP.boats.splice(i, 1); continue; }
    stepBoat(v, dt, active ? nearestOf(T, v.pos.x, v.pos.z) : me, active);
  }
  const h = RESP.heli;
  if (h) {
    if (!vehicles.includes(h)) RESP.heli = null;
    else {
      stepHeli(h, dt, active ? nearestOf(T, h.pos.x, h.pos.z) : me, active);
      const d = Math.hypot(h.pos.x - me.x, h.pos.y - me.y, h.pos.z - me.z);
      if ((h.isleAI.landed && h.isleAI.burnT > 10) || (!active && (d > 300 || (!inView(h.pos.x, h.pos.z, 320) && d > 120)))) { dropResp(h); RESP.heli = null; }
    }
  }
  if (!RESP.boats.length && !RESP.heli) RESP.on = false;
}

// ---------------------------------------------------------------- free roam on Kingfisher (35-step.js, every frame)
// FR's own warned / warnT / shown / cool / st are mine; each other player near (a shared group) has the same in FR.tw.
// st (what the others are told, guards-net.js): 0 nothing, 1..5 the warning's seconds left, 6 let go, 7 shooting.
const FR = { W: null, warnT: 0, warned: false, cool: 0, shown: 0, st: 0, seq: 0, alarm: false, near: false, role: "off", tw: new Map(), bodyN: 0, adopting: false,
  adoptResp: null, view: null, me: { id: "me", me: true, x: 0, y: 0, z: 0, foot: true, alive: true, crouched: false } };
export const freeRoamWatch = () => FR;
function meTarget() {
  const M = FR.me, drive = session.mode === "drive" && car, p = drive ? car.pos : player.pos;
  M.x = p.x; M.z = p.z; M.y = drive ? (car.isBoat ? WATER_Y : p.y) : p.y; M.foot = !drive;
  M.crouched = !drive && (stanceLow() || !!player.swim);
  M.alive = overlayT <= 0 && pl.hp > 0;
  return M;
}
// me and (running the shared group) the other players near the island
const kfTargets = () => (FR.role === "own" ? [meTarget(), ...gnPeers("kf")] : [meTarget()]);
const onIsland = (t) => Math.hypot(t.x - KC.x, t.z - KC.z) < GL.leaveR;
function warnOf(t) {
  if (t.me) return FR;
  let w = FR.tw.get(t.id);
  if (!w) { w = { warnT: 0, warned: false, cool: 0, shown: 0, st: 0, seq: 0, pid: t.pid }; FR.tw.set(t.id, w); }
  return w;
}
const setSt = (w, st) => { if (w.st !== st) { w.st = st; w.seq = (w.seq + 1) & 1023; } };
function endFree() {
  if (FR.W) FR.W.end();
  FR.W = null; FR.warnT = 0; FR.warned = false; FR.alarm = false; FR.st = 0; FR.tw.clear(); RESP.peers = null;
}
const KF_LOOK = (k, c) => lookOf(LOOK, c);
const TOWER_YAW = KINGFISHER_SPEC.pois.guardTowers.map((t) => ({ pivot: `kf-${t.id}-searchlight`, yaw: t.yaw }));
let lightPivots = null, lightObj = null;
// a viewer's searchlights follow the owner's (their headings, in the state)
function applyLights(th) {
  const B = isleObj("kingfisher");
  if (!B || !B.nearGroup || !Array.isArray(th)) return;
  if (lightObj !== B) { lightObj = B; lightPivots = TOWER_YAW.map((q) => B.nearGroup.getObjectByName(q.pivot)); }
  th.forEach((h, i) => { const pv = lightPivots[i]; if (pv && Number.isFinite(h)) pv.rotation.y = h / 100 - TOWER_YAW[i].yaw; });
}
// the group's state for the others (guards-net.js): see docs/handoff/guards-net.md for the fields
function kfSnap() {
  const W = FR.W, sys = W.sys, p = [];
  W.cfg.posts.forEach((q, k) => {
    const g = W.guardOf(q.id), ped = W.peds.get(q.id), live = ped && ped.mg === W.sq;
    p.push(guardRow(k, live ? ped : null, live && ped.isleHostile ? 2 : 0, live ? lookCode(LOOK, ped.mgLook) : 0, g ? g.waypointIdx : 0));
  });
  const w = [];
  for (const t of FR.tw.values()) if (t.pid && t.seq) w.push([t.pid, t.st, t.seq]);
  return {
    p, a: sys.alarmActive ? 2 : sys.alarmState === "countdown" ? 1 : 0, c: Math.round((sys.alarmRemainingMs || 0) / 100), m: Math.round(W.meter * 100),
    mc: W.mastCut ? 1 : 0, b: FR.bodyN, w, r: respRows(), rl: RESP.leaving ? 1 : 0, th: sys.towers.map((t) => Math.round(t.heading * 100)),
  };
}
// taking the group over from the player who ran it: their guards where they were, as they were
function adoptKf(W, S) {
  const rows = Array.isArray(S.p) ? S.p : [];
  W.cfg.posts.forEach((q, k) => {
    const r = rows.find((x) => Array.isArray(x) && x[0] === k), p = W.peds.get(q.id);
    if (!r || !p) return;
    if (r[7] & 8) { releaseEnemy(W.sq, p); return; }   // dead, no body left: gone (W.step counts them dead)
    const x = r[2] / 10, z = r[3] / 10, y = r[4] / 10, h = r[5] / 100;
    if (![x, y, z, h].every(Number.isFinite)) return;
    p.pos.set(x, y, z); p.heading = h;
    W.sys = placeGuard(W.sys, q.id, x, z, h, r[10] | 0);
    if (r[7] & 1) { p.hp = 0; return; }   // down: a body (W.step counts it)
    if (Number.isFinite(r[8])) p.hp = Math.min(p.mgHp0, Math.max(1, r[8]));
    if (r[7] & 2) W.makeHostile(p);
  });
  if (S.mc) { W.mastCut = true; W.sys = disableRadioMast(W.sys); }
  FR.bodyN = S.b | 0;
  if (S.a === 2) { FR.adoptResp = Array.isArray(S.r) ? S.r : []; W.forceAlarm(); FR.adoptResp = null; }
  else if (S.a === 1) { W.callIn(null, null); W.sys = setAlarmRemaining(W.sys, (S.c | 0) * 100); }
  for (const e of Array.isArray(S.w) ? S.w : []) {
    if (!Array.isArray(e)) continue;
    const w = e[0] === net.id ? FR : warnOf({ id: "p:" + e[0], pid: e[0] });
    if (e[1] >= 1 && e[1] <= 5) { w.warned = true; w.warnT = e[1]; w.shown = e[1]; }
    else if (e[1] === 6) w.cool = GL.coolSec;
    w.st = e[1] | 0; w.seq = e[2] | 0;
  }
}
// a guard group that isn't mine: what this screen shows (the owner's guards, lights, boats, my warnings)
function viewKf(S, from, me) {
  const V = FR.view || (FR.view = { st: 0, seq: -1, a: 0, b: -1, mc: 0, meter: 0, guards: 0, alarm: false });
  gnShow("kf", viewRows(S.p, KF_LOOK, me), from);
  gnShowVehicles("kf", Array.isArray(S.r) ? S.r.map((r) => [r[0], r[1], r[2] / 10, r[3] / 10, r[4] / 10, r[5] / 100, r[6], r[7]]) : [], from);
  applyLights(S.th);
  V.meter = (S.m | 0) / 100; V.guards = (S.p || []).filter((r) => r && !(r[7] & 9)).length;
  const mine = (Array.isArray(S.w) ? S.w : []).find((e) => Array.isArray(e) && e[0] === net.id);
  if (mine && mine[2] !== V.seq) {
    V.seq = mine[2]; V.st = mine[1];
    if (V.st >= 1 && V.st <= 5) flash(`PRIVATE ISLAND · LEAVE NOW (${V.st})`, "#ffb347", 1.1);
    else if (V.st === 6) flash("THEY LET YOU GO · STAY OFF THE ISLAND", "#9fe870", 1.8);
    else if (V.st === 7) flash("THEY'RE SHOOTING · THE RADIO CALL'S OUT", "#ff6b5c", 2);
  }
  if (V.b >= 0 && (S.b | 0) > V.b) flash("A GUARD FOUND A BODY · THEY'RE CALLING IT IN", "#ffb347", 2);
  V.b = S.b | 0;
  if (S.mc && !V.mc) flash("RADIO MAST CUT · THEIR ALARM WILL BE SLOW", "#9fe870", 2);
  V.mc = S.mc ? 1 : 0;
  if (S.a === 2 && V.a !== 2) flash("KINGFISHER ALARM · BOATS AND THE HELICOPTER ARE COMING", "#ff6b5c", 2.6);
  V.a = S.a | 0; V.alarm = V.a === 2;
}
function startWatch(adopt) {
  const cfg = kingfisherWatch();
  FR.W = createWatch({ ...cfg, autoCall: false, targets: kfTargets,
    onBody: () => { FR.bodyN++; flash("A GUARD FOUND A BODY · THEY'RE CALLING IT IN", "#ffb347", 2); },
    onMast: () => flash("RADIO MAST CUT · THEIR ALARM WILL BE SLOW", "#9fe870", 2),
    onAlarm: () => {
      FR.alarm = true;
      if (!FR.adopting) flash("KINGFISHER ALARM · BOATS AND THE HELICOPTER ARE COMING", "#ff6b5c", 2.6);
      if (!RESP.on) startIsleResponse("kingfisher", { heli: true, at: FR.adoptResp });
    } });
  FR.W.spawn();
  RESP.peers = () => (FR.role === "own" ? gnPeers("kf") : []);
  if (adopt) { FR.adopting = true; try { adoptKf(FR.W, adopt); } finally { FR.adopting = false; } }
  else if (RESP.on && !RESP.leaving) FR.W.forceAlarm();   // (back while their boats are still out: no warning this time)
}
// (cost: ms spent here while running or viewing the island's guards, for the checks)
export function stepIsleGuards(dt) {
  if (!NEWMAP) return;
  const a = FR.role === "off" ? 0 : performance.now();
  stepFree(dt);
  if (a) { const c = FR.cost || (FR.cost = { own: 0, ownN: 0, view: 0, viewN: 0 }), d = performance.now() - a; if (FR.role === "view") { c.view += d; c.viewN++; } else if (FR.role === "own" || FR.role === "solo") { c.own += d; c.ownN++; } }
}
function stepFree(dt) {
  stepIsleResponse(dt);
  const s = isleSite("kingfisher");
  if (!s) return;
  const me = meTarget(), d = Math.hypot(me.x - KC.x, me.z - KC.z), busy = !!actCur();
  // near: the island solid, no job holding it, no activity, within kfOn (kfOff once there)
  const near = !!s.obj && s.solid && s.force === 0 && !busy && (FR.near || FR.W ? d < GL.kfOff : d < GL.kfOn && me.alive);
  FR.near = near;
  const role = gnRole("kf", near), was = FR.role;
  FR.role = role;
  if (role !== "view") FR.view = null;
  if (role === "view" || role === "wait") {
    const snap = role === "view" ? gnSnap("kf") : null;
    // handing over: my guards stay until the new owner's state arrives (no gap, at most 1.5 s), then they're theirs
    if (was === "own" || was === "solo") FR.handT = 1.5;
    FR.handT = Math.max(0, (FR.handT || 0) - dt);
    if (FR.W && !snap && FR.handT > 0) { FR.role = "own"; ownStep(dt, s, me, false); FR.role = role; return; }
    if (FR.W) endFree();
    if (RESP.on && (snap || gnOwnedElsewhere("kf"))) endIsleResponse(true);
    if (snap) viewKf(snap.s, snap.from, me);
    return;
  }
  if (role === "off") {
    if (FR.W) endFree();
    if (RESP.on && gnOwnedElsewhere("kf")) endIsleResponse(true);   // (someone near took the island over, the boats too)
    FR.cool = Math.max(0, FR.cool - dt);
    return;
  }
  // solo or own: my game runs them
  if (!FR.W) {
    FR.cool = Math.max(0, FR.cool - dt);
    startWatch(gnAdopt("kf"));
  }
  ownStep(dt, s, me, role === "own");
}
function ownStep(dt, s, me, share) {
  const W = FR.W, T = kfTargets();
  W.step(dt, T, { isNight: isleNight(), blackout: !!s.state.blackout });
  // the warning, for each one spotted: the spotter shouts; off the island in time and they let you go, otherwise they
  // fire and radio it in
  for (const t of T) {
    const w = warnOf(t);
    if (W.spotted && W.spotted.targetId === t.id && !w.warned && !FR.alarm && w.cool <= 0 && W.sys.alarmState === "idle" && t.alive) { w.warned = true; w.warnT = GL.warnSec; w.shown = 0; }
    if (w.warned && !FR.alarm && W.sys.alarmState === "idle") {
      w.warnT -= dt;
      const left = Math.max(0, Math.ceil(w.warnT));
      if (left !== w.shown) { w.shown = left; if (left > 0) setSt(w, left); if (t.me && left > 0) flash(`PRIVATE ISLAND · LEAVE NOW (${left})`, "#ffb347", 1.1); }
      if (!onIsland(t) || !t.alive) {
        w.warned = false; w.cool = GL.coolSec; setSt(w, 6);
        W.sys = calmDown(W.sys, 0.4);
        if (t.me) flash("THEY LET YOU GO · STAY OFF THE ISLAND", "#9fe870", 1.8);
      } else if (w.warnT <= 0) {
        w.warned = false; setSt(w, 7);
        const sp = W.spotted, p = sp && W.peds.get(sp.guardId);
        for (const q of W.peds.values()) if (!q.mgDead && W.guardOf(q.isleId) && W.guardOf(q.isleId).detection > 0.3) W.makeHostile(q);
        if (p) W.makeHostile(p);
        W.callIn(sp ? sp.guardId : null, t);
        if (t.me) flash("THEY'RE SHOOTING · THE RADIO CALL'S OUT", "#ff6b5c", 2);
      }
    } else if (w.warned) w.warned = false;   // (the alarm's on: past warnings)
    if (w.cool > 0 && !w.warned) w.cool = Math.max(0, w.cool - dt);
  }
  if (share) gnPublish("kf", dt, kfSnap);
  if (FR.alarm && Math.hypot(me.x - KC.x, me.z - KC.z) > GL.alarmEndR && !T.some((t) => !t.me && t.alive && Math.hypot(t.x - KC.x, t.z - KC.z) < GL.alarmEndR)) endFree();
}
export function resetIsleGuards() { endFree(); endIsleResponse(true); FR.cool = 0; FR.near = false; FR.view = null; FR.bodyN = 0; gnRole("kf", false); FR.role = "off"; }

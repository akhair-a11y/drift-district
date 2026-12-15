// R24 (Sir): street people's fight or flight. "npcs should have fight or flight response favouring fight more often.
// npcs will run faster when shot at and try to run to cover".
//  - a threat (shot at, hit, punched, shots heard close by) makes each person decide once, fight or flee, and stick to
//    it for the rest of that trouble. Fight wins about two times in three when they are the target (FOF.fight).
//  - fighters: armed ones take cover and shoot back from it (or stand and trade shots up close), unarmed ones charge
//    and brawl when you're near, or crouch behind cover and come out swinging when you get close.
//  - fleers, and anyone a bullet goes past: sprint (faster than the old scatter, faster again while shots keep coming)
//    to the nearest spot that puts a wall, a building or a car between them and the shooter, crouch there and stay
//    until it's quiet. With no cover in reach they run straight away from the shooter and look again.
// The new ped state is "cover" (08-peds.js updatePeds leaves states it doesn't know alone; updateFof runs right after
// it). Cops, workers, minigame enemies and anyone in a car keep their own behaviour. Each machine runs its own street
// people (they aren't sent online); a friend's gunfire seen on this machine counts too (fofNetShot, 23-online.js).
import * as THREE from "three";
import { PLAY, circlePush, nearColliders } from "./01-city-layout.js";
import { car, vehicles } from "./04-vehicles.js";
import { player, session } from "./05-player.js";
import { traffic } from "./07-traffic.js";
import { pedGround, rejoinWalk, turnToward } from "./08-peds.js";
import { simNow } from "./10-damage-explosions.js";
import { hasLOS } from "./11-wanted.js";
import { _d } from "./18-combat-core.js";
import { npcFire } from "./19-melee-npc.js";
import { actBlocks } from "./activity.js";

// the knobs (Sir: "favouring fight more often")
// the crowd's own dice: rolling them never shifts the game's shared random stream (seeded checks stay the same)
let _seed = (globalThis.process && globalThis.process.versions && globalThis.process.versions.node ? 0x5eed24 : Date.now()) >>> 0;
export const fofRng = {
  next() {
    _seed = (_seed + 0x6d2b79f5) >>> 0;
    let t = _seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  },
  force: null,   // checks: a fixed roll
};
export const rnd = () => (fofRng.force != null ? fofRng.force : fofRng.next());
const rr2 = (a, b) => a + rnd() * (b - a);
export const FOF = {
  fight: 0.66,         // chance to fight when they are the target (shot at, hit, punched)
  heardArmed: 0.6,     // ... when they only hear shots close by and carry a gun
  heardUnarmed: 0.3,   // ... when they only hear shots and have only their fists
  charge: 14,          // an unarmed fighter charges from this close; further off they take cover and wait
  brawlFrom: 9,        // an unarmed fighter in cover comes out swinging when you get this close (on foot)
  closeShoot: 7,       // an armed fighter in cover steps out and trades shots this close
  walk: 1.4, run: 5.4, sprint: 7.2,   // m/s: the old scatter was 4.6
  shotRun: 2.5,        // seconds of sprint after each shot that passes close
  nearMiss: 3.2,       // a bullet this close (metres) counts as being shot at
  heard: 28,           // shots heard this far away
  coverR: 26,          // look for cover this far
  hide: [5, 9],        // seconds crouched in cover after the last shot
  calm: 40,            // the shooter further than this: the trouble is over sooner
  memory: 25,          // seconds a decision lasts
};

const civ = (p) => !p.cop && !p.worker && !p.emsBy && !p.mg && p.seat === 0 && p.state !== "seated" && p.state !== "pulled";
const _t = new THREE.Vector3();
function threatPos(f) {
  if (f.by === "me") return session.mode === "foot" ? _t.copy(player.pos) : _t.copy(car.pos);
  return _t.set(f.tx, 0, f.tz);
}
// decide once per trouble (and remember it for a while)
function decide(p, chance) {
  if (actBlocks("Police")) return false;   // a match is on (tank battle, a yard fight...): bystanders keep out of it and take cover
  if (p.fofDec && simNow - p.fofDec.t < FOF.memory) { p.fofDec.t = simNow; return p.fofDec.fight; }
  const fight = rnd() < chance;
  p.fofDec = { fight, t: simNow };
  return fight;
}
function fightNow(p) {
  p.fighter = true; p.mad = 12;
  if (p.state !== "fight") { p.state = "fight"; p.fightT = 0; p.fs = "approach"; }
  p.fof = null; p.fofCrouch = 0;
}
// hit or punched by me (provoke in 18-combat-core.js): true when handled here
export function fofProvoke(p) {
  if (!civ(p)) return false;
  p.mad = 12;
  const d = Math.hypot(p.pos.x - player.pos.x, p.pos.z - player.pos.z);
  const shot = session.mode !== "foot" || d > 4;   // hit from range: a bullet
  if (p.state === "cover" && p.fof) { if (shot) p.fof.shotT = FOF.shotRun; p.fof.hide = Math.max(p.fof.hide, rr2(...FOF.hide)); return true; }
  if (p.state === "fight") return true;
  if (decide(p, FOF.fight)) {
    if (p.armed && shot && d > FOF.closeShoot) startCover(p, "me", 0, 0, true, true);
    else if (p.armed || !shot || d < FOF.charge) fightNow(p);
    else startCover(p, "me", 0, 0, true, true);   // unarmed and shot from range: get behind something, wait for you
  } else startCover(p, "me", 0, 0, shot, false);
  return true;
}
// shots fired at (x, z) (shotsHeard in 18-combat-core.js): true when handled here. A shot of mine passes along the
// last shot's direction (18-combat-core's _d); others (an NPC's, a friend's) only from where they came
export function fofShots(p, x, z, byPlayer, d, dir = byPlayer ? _d : null) {
  if (!civ(p)) return false;
  if (p.state === "down" || p.state === "getup") return true;
  const by = byPlayer ? "me" : "pt";
  let shotAt = d < 5;
  if (dir) {   // how close the bullet went
    const dx = p.pos.x - x, dz = p.pos.z - z, L = Math.hypot(dir.x, dir.z) || 1, ux = dir.x / L, uz = dir.z / L;
    const along = dx * ux + dz * uz;
    if (along > 0 && Math.abs(dx * uz - dz * ux) < FOF.nearMiss) shotAt = true;
  }
  if (p.state === "cover" && p.fof) {
    const f = p.fof;
    if (shotAt) f.shotT = FOF.shotRun;
    f.hide = Math.max(f.hide, rr2(...FOF.hide));
    if (f.by !== "me" && byPlayer) f.by = "me";
    else if (f.by === "pt") { f.tx = x; f.tz = z; }
    return true;
  }
  if (p.state === "fight") return true;
  if (!byPlayer) { startCover(p, "pt", x, z, shotAt, false); return true; }   // police or a gunman: bystanders get down
  const fight = decide(p, shotAt ? FOF.fight : p.armed ? FOF.heardArmed : FOF.heardUnarmed);
  if (fight && p.armed) startCover(p, by, x, z, shotAt, true);
  else if (fight && d < FOF.charge && session.mode === "foot") fightNow(p);
  else startCover(p, by, x, z, shotAt, fight);
  return true;
}
// a friend's gunfire seen here (23-online.js peerState): a shot from a to b
const _nd = new THREE.Vector3();
export function fofNetShot(peds, a, b) {
  _nd.subVectors(b, a);
  for (const p of peds) {
    if (!civ(p) || p.state === "down") continue;
    const d = Math.hypot(p.pos.x - a.x, p.pos.z - a.z);
    if (d < FOF.heard) fofShots(p, a.x, a.z, false, d, _nd);
  }
}

// ---------------------------------------------------------------- cover
// boxes that stop a bullet and hide a crouching person: the city's walls and buildings (axis-aligned) and cars
const BOX = [];
function boxesNear(x, z, r) {
  BOX.length = 0;
  const gy = pedGround(x, z);
  for (const c of nearColliders(x, z, r)) {
    if (c.h - gy < 1.05 || (c.y0 != null && c.y0 > gy + 0.4)) continue;   // too low to hide behind, or overhead
    const hw = (c.x1 - c.x0) / 2, hl = (c.z1 - c.z0) / 2;
    if (hw < 0.2 || hl < 0.2) continue;
    BOX.push({ x: (c.x0 + c.x1) / 2, z: (c.z0 + c.z1) / 2, c: 1, s: 0, hw, hl, src: c });
  }
  const car3 = (o, hw, hl, mv) => {
    if (mv > 1 || Math.abs(o.pos.x - x) > r || Math.abs(o.pos.z - z) > r) return;
    BOX.push({ x: o.pos.x, z: o.pos.z, c: Math.cos(o.heading), s: Math.sin(o.heading), hw, hl, src: o });
  };
  for (const v of vehicles) if (!v.isHeli && v.halfW && v.pos.y - pedGround(v.pos.x, v.pos.z) < 1) car3(v, v.halfW, v.halfL, v.vel.length());
  for (const t of traffic) if (t.mode !== "off" && t.type && t.type.body) car3(t, t.type.body[0] / 2, t.type.body[2] / 2, t.speed || 0);
  return BOX;
}
// world -> the box's own frame (x across, z along)
const loc = (B, x, z, o) => { const dx = x - B.x, dz = z - B.z; o[0] = dx * B.c - dz * B.s; o[1] = dx * B.s + dz * B.c; return o; };
const _a = [0, 0], _b = [0, 0];
// does the segment (x1,z1)-(x2,z2) pass through the box (shrunk a little)?
function blocks(B, x1, z1, x2, z2) {
  loc(B, x1, z1, _a); loc(B, x2, z2, _b);
  let t0 = 0, t1 = 1;
  for (let k = 0; k < 2; k++) {
    const e = (k ? B.hl : B.hw) - 0.05, a = _a[k], dd = _b[k] - a;
    if (Math.abs(dd) < 1e-9) { if (a < -e || a > e) return false; continue; }
    let u = (-e - a) / dd, w = (e - a) / dd;
    if (u > w) { const q = u; u = w; w = q; }
    t0 = Math.max(t0, u); t1 = Math.min(t1, w);
    if (t0 > t1) return false;
  }
  return true;
}
const SPOTS = [[1, 1], [1, 0], [1, -1], [0, -1], [-1, -1], [-1, 0], [-1, 1], [0, 1]];
// the best hiding spot: behind something (seen from the threat), close, and not past the threat
export function findCover(px, pz, tx, tz, R = FOF.coverR) {
  let best = null, bs = 1e9;
  const tdx = tx - px, tdz = tz - pz, td = Math.hypot(tdx, tdz) || 1;
  for (const B of boxesNear(px, pz, R)) {
    for (const [i, j] of SPOTS) {
      // a spot 0.55 m off the box's side or corner (along the long side: a few spots for a long wall)
      const along = Math.min(B.hl, 6), across = Math.min(B.hw, 6);
      for (const f of B.hl > 4 && i !== 0 && j === 0 ? [-0.6, 0, 0.6] : B.hw > 4 && j !== 0 && i === 0 ? [-0.6, 0, 0.6] : [0]) {
        const lx = i ? i * (B.hw + 0.55) : f * across, lz = j ? j * (B.hl + 0.55) : f * along;
        const x = B.x + lx * B.c + lz * B.s, z = B.z - lx * B.s + lz * B.c;
        if (x < PLAY.x0 || x > PLAY.x1 || z < PLAY.z0 || z > PLAY.z1) continue;
        const d = Math.hypot(x - px, z - pz);
        if (d > R || !blocks(B, tx, tz, x, z)) continue;
        if (Math.hypot(x - tx, z - tz) < 3) continue;
        const toward = ((x - px) * tdx + (z - pz) * tdz) / td;   // running toward the shooter costs
        const sc = d + Math.max(0, toward) * 1.5;
        if (sc < bs) { bs = sc; best = { x, z, B: { ...B } }; }
      }
    }
  }
  return best;
}
function startCover(p, by, x, z, shotAt, fight) {
  const f = p.fof && p.state === "cover" ? p.fof : (p.fof = {});
  f.by = by; f.tx = x; f.tz = z; f.fight = fight;
  f.shotT = shotAt ? FOF.shotRun : 0; f.hide = rr2(...FOF.hide); f.quiet = 0;
  f.spot = null; f.look = 0; f.peek = rr2(0.6, 1.4); f.aimT = 0; f.stuck = 0; f.lx = p.pos.x; f.lz = p.pos.z; f.runT = 0;
  const T = threatPos(f);
  f.spot = findCover(p.pos.x, p.pos.z, T.x, T.z);
  if (!f.spot) f.runT = rr2(3, 5);
  p.state = "cover"; p.cross = null; p.fofCrouch = p.fofCrouch || 0; p.fofSpd = p.fofSpd || p.animSpeed || 0;
  if (fight) p.mad = 12;
}
// every frame after updatePeds: the people in cover (or running for it)
export function updateFof(peds, dt) {
  for (const p of peds) {
    if (p.state !== "cover") {
      if (p.fofCrouch) p.fofCrouch = Math.max(0, p.fofCrouch - dt * 3);
      p.fofAim = 0;
      continue;
    }
    const f = p.fof;
    if (!f) { rejoinWalk(p); continue; }
    const T = threatPos(f), dT = Math.hypot(T.x - p.pos.x, T.z - p.pos.z);
    f.shotT = Math.max(0, f.shotT - dt);
    let want = 0, hiding = false;
    if (f.spot) {
      const dx = f.spot.x - p.pos.x, dz = f.spot.z - p.pos.z, d = Math.hypot(dx, dz);
      if (d > 0.45) {
        want = f.shotT > 0 ? FOF.sprint : FOF.run;
        if (d < 2) want = Math.min(want, 1 + d * 2);
        turnToward(p, dx, dz, 12, dt);
        const s = Math.min(d, (p.fofSpd || 0) * dt);
        p.pos.x += (dx / d) * s; p.pos.z += (dz / d) * s;
        // stuck on something (a corner, a crowd): after a while, find another spot or hide where you are
        f.stuck += dt;
        if (f.stuck > 1.2) {
          const moved = Math.hypot(p.pos.x - f.lx, p.pos.z - f.lz);
          f.stuck = 0; f.lx = p.pos.x; f.lz = p.pos.z;
          if (moved < 0.5) f.spot = findCover(p.pos.x, p.pos.z, T.x, T.z, 10) || { x: p.pos.x, z: p.pos.z, B: null };
        }
      } else hiding = true;
    } else {   // nothing to hide behind: run from the shooter, then look again
      f.runT -= dt;
      want = f.shotT > 0 ? FOF.sprint : FOF.run;
      const ax = p.pos.x - T.x, az = p.pos.z - T.z, a = Math.hypot(ax, az) || 1;
      turnToward(p, ax, az, 10, dt);
      p.pos.x += Math.sin(p.heading) * (p.fofSpd || 0) * dt; p.pos.z += Math.cos(p.heading) * (p.fofSpd || 0) * dt;
      if (f.runT <= 0) { f.spot = findCover(p.pos.x, p.pos.z, T.x, T.z); f.runT = rr2(2, 4); if (!f.spot && dT > FOF.calm) f.hide = 0; }
      if (f.hide <= 0 || dT > FOF.calm * 1.5) { p.fofCrouch = 0; rejoinWalk(p); continue; }
      f.hide -= dt;
    }
    p.fofSpd = (p.fofSpd || 0) + (want - (p.fofSpd || 0)) * Math.min(1, (want > (p.fofSpd || 0) ? 5 : 9) * dt);
    if (hiding) {
      // crouched behind it, watching the shooter; the threat moved round it: run for another spot
      turnToward(p, T.x - p.pos.x, T.z - p.pos.z, 6, dt);
      f.look -= dt;
      if (f.look <= 0) {
        f.look = 0.8;
        if (f.spot.B && !blocks(f.spot.B, T.x, T.z, p.pos.x, p.pos.z) && dT < FOF.calm) {
          const s = findCover(p.pos.x, p.pos.z, T.x, T.z);
          if (s) { f.spot = s; f.stuck = 0; f.lx = p.pos.x; f.lz = p.pos.z; }
        }
      }
      f.hide -= dt * (dT > FOF.calm ? 3 : 1);
      // fighters: an armed one peeks out and fires, an unarmed one waits for you to come close
      if (f.fight) {
        const onFoot = session.mode === "foot";
        if (p.armed) {
          if (dT < FOF.closeShoot) { fightNow(p); continue; }
          f.peek -= dt;
          if (f.peek <= 0 && dT < 34) {
            f.aimT += dt;
            if (f.aimT > 0.35 && (p.cool || 0) <= 0 && hasLOS(p.pos, T)) {
              p.cool = rr2(0.7, 1.2);
              const mv = onFoot ? player.vel.length() * 0.035 : car.vel.length() * 0.02;
              npcFire(p, 6, THREE.MathUtils.clamp(0.42 - dT * 0.012 - mv, 0.06, 0.42));
              p.shootT = 0.4;
            }
            if (f.aimT > rr2(1.2, 1.8)) { f.peek = rr2(1, 2.2); f.aimT = 0; }
            f.hide = Math.max(f.hide, 2);
          } else f.aimT = 0;
        } else if (onFoot && dT < FOF.brawlFrom) { fightNow(p); continue; }
      }
      if (f.hide <= 0 && f.shotT <= 0) { p.fofCrouch = Math.max(0, p.fofCrouch - dt * 3); rejoinWalk(p); p.fof = null; continue; }
    }
    // crouch down behind cover (stand up a bit to shoot)
    const crouchTo = hiding ? (f.aimT > 0 ? 0.3 : 1) : 0;
    p.fofCrouch = (p.fofCrouch || 0) + (crouchTo - (p.fofCrouch || 0)) * Math.min(1, 7 * dt);
    p.fofAim = hiding && f.aimT > 0 ? 1 : 0;
    p.animSpeed = p.fofSpd;
    p.lean = p.fofSpd > 4 ? 0.2 : 0;
    // walls and buildings (updatePeds does the same next frame; this frame too, at sprint speed)
    for (const c of nearColliders(p.pos.x, p.pos.z, 1.5)) if (!(c.y0 > 1.7)) circlePush(p.pos, null, c, 0.3, 0);
  }
}

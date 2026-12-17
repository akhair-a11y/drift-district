// Host-only decisions for Cinder Yard. Positions in memory are snapshots, never
// references to the mutable targets maintained by the shared squad system.
import * as THREE from "three";
import { rayHit, addTracer, muzzleFlash, impactFx } from "./18-combat-core.js";
import { stanceAimY } from "./stance.js";
import { DM, ARENA_BOXES, arenaBuilt } from "./dm-arena.js";
import { yardNav } from "./dm-nav.js";

export const ROSTER = [
  // name, jacket, trousers, preferred distance, speed, flank tendency, cover tendency
  ["VIPER", 0x56774d, 0x272827, 10, 4.8, .25, .35],
  ["GHOST", 0x939aab, 0x323546, 17, 4.4, .85, .8],
  ["BLAZE", 0xbc5432, 0x412f22, 6, 5.3, .25, .25],
  ["REAPER", 0x403e48, 0x776948, 26, 3.8, .15, .7],
  ["RAVEN", 0x765598, 0x252632, 18, 4, .35, .95],
  ["WOLF", 0x406486, 0x423d38, 14, 4.6, .5, .55],
  ["PHANTOM", 0x238985, 0x473744, 12, 5, .8, .4],
  ["SPECTRE", 0xb69c66, 0x404731, 24, 4.1, .55, .7],
].map(([name, top, bottom, range, speed, flank, cover]) => ({ name, top, bottom, range, speed, flank, cover }));
export const SKILL = {
  easy:   { reaction: .65, accuracy: .41, interval: .43, tactics: .45 },
  normal: { reaction: .39, accuracy: .62, interval: .31, tactics: .8 },
  hard:   { reaction: .25, accuracy: .76, interval: .25, tactics: 1 },
};
export function brain(profile, difficulty) {
  return { profile, skill: SKILL[difficulty] || SKILL.normal, mode: "search", path: [], think: 0,
    mag: 12, reload: 0, cooldown: 0, hp: 100, memory: null, focus: null, nextMove: 0, stuck: 0 };
}

// Cheap static visibility for decisions, using the same slabs as the bullet
// colliders. Include entry at zero so a gun poking through a thin wall cannot fire.
export function clearSegment(a, b) {
  const x = a.x - DM.cx, z = a.z - DM.cz, y = a.y - arenaBuilt().y;
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
  for (const c of ARENA_BOXES) {
    if (x < c.x0 && x + dx < c.x0 || x > c.x1 && x + dx > c.x1 ||
        z < c.z0 && z + dz < c.z0 || z > c.z1 && z + dz > c.z1 ||
        y < c.y0 && y + dy < c.y0 || y > c.h && y + dy > c.h) continue;
    let lo = 0, hi = 1;
    if (dx) { lo = Math.max(lo, ((dx > 0 ? c.x0 : c.x1) - x) / dx); hi = Math.min(hi, ((dx > 0 ? c.x1 : c.x0) - x) / dx); }
    if (dz) { lo = Math.max(lo, ((dz > 0 ? c.z0 : c.z1) - z) / dz); hi = Math.min(hi, ((dz > 0 ? c.z1 : c.z0) - z) / dz); }
    if (dy) { lo = Math.max(lo, ((dy > 0 ? c.y0 : c.h) - y) / dy); hi = Math.min(hi, ((dy > 0 ? c.h : c.y0) - y) / dy); }
    if (hi >= lo) return false;
  }
  return true;
}
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const raised = (v, h) => ({ x: v.x, y: v.y + h, z: v.z });
const origin = new THREE.Vector3(), dir = new THREE.Vector3();
const partHeights = (t) => {
  const chest = t.me ? stanceAimY() : t.peer ? stanceAimY(t.peer.stcC || 0, t.peer.stcP || 0) : 1.1;
  return [chest, Math.min(chest * 1.45, 1.62), chest * .55];
};
// Resolve the actual shot now, after moving and turning. Reject intervening
// people, scenery and vehicles. A miss also stops at the first obstruction.
export function fireAt(p, t, accuracy, damage) {
  const shoulder = raised(p.pos, 1.4);
  origin.set(shoulder.x + Math.sin(p.heading) * .5, shoulder.y, shoulder.z + Math.cos(p.heading) * .5);
  if (!clearSegment(shoulder, origin)) return false;
  for (const h of partHeights(t)) {
    const end = raised(t, h);
    if (!clearSegment(origin, end)) continue;
    dir.subVectors(end, origin);
    const length = dir.length();
    const hit = rayHit(origin, dir.normalize(), length + .05, p, null);
    if (t.me ? hit.kind !== "player" : hit.kind !== "ped" ||
        (t.ped ? hit.obj !== t.ped : !hit.obj.pvp || hit.obj.peer !== t.peer)) continue;
    const miss = Math.random() > accuracy;
    let impact = hit.point;
    if (miss) {
      dir.x += (Math.random() - .5) * .13;
      dir.y += (Math.random() - .5) * .09;
      dir.z += (Math.random() - .5) * .13;
      const obstruction = rayHit(origin, dir.normalize(), length, p, null);
      impact = obstruction.point;
      if (obstruction.kind === "wall" || obstruction.kind === "ground") impactFx(obstruction, dir);
      if (obstruction.kind === "ped" && obstruction.obj !== t.ped || obstruction.kind === "player" && !t.me) return false;
    }
    muzzleFlash(origin, false);
    addTracer(origin, impact);
    if (!miss) damage(t);
    p.shootT = .22;
    p.mgFired = (p.mgFired + 1) & 7;
    return true;
  }
  return false;
}

function go(b, pos, goal, mode, now, path) {
  b.path = path ?? yardNav().route(pos, goal);
  b.mode = mode;
  b.nextMove = now + .8;
  b.stuck = 0;
  b.last = { x: pos.x, z: pos.z };
}
function nearby(pos, target, hide) {
  // Prefer the nearest reachable corner. Never choose another floor as cover.
  const eye = raised(target, 1.3);
  for (const r of [1.5, 3, 5, 8]) for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    const n = yardNav().nearest({ x: pos.x + r * Math.sin(a), y: pos.y, z: pos.z + r * Math.cos(a) });
    if (!n || n.kind || Math.abs(n.y - pos.y) > .5 || dist(pos, n) < 1) continue;
    if (clearSegment(raised(n, hide ? 1.6 : 1.4), eye) === hide) continue;
    const path = yardNav().route(pos, n);
    if (path.length && path.length <= 3 * r + 4) return path;
  }
}
function patrol(b, pos, now) {
  const high = b.profile.name === "SPECTRE" || Math.random() < .23;
  const sign = Math.random() < .5 ? -1 : 1;
  const side = Math.random() < b.profile.flank * b.skill.tactics;
  const x = high ? 0 : sign * (side ? 24 : 9);
  const z = high ? 0 : (Math.random() < .5 ? 1 : -1) * (side ? 17 : 4);
  go(b, pos, { x: DM.cx + x, z: DM.cz + z, y: high ? DM.deck : 0 }, side ? "flank" : "patrol", now);
}
function decide(S, p, b, targets) {
  const pos = p.pos, now = S.t, eye = raised(pos, 1.6);
  let seen, best = Infinity, threats = 0;
  for (const t of targets) {
    if (!t.alive || t.ped?.hp <= 0 || (p.mgTeam && p.mgTeam === t.team)) continue;
    const d = dist(pos, t);
    if (d > 43 || !partHeights(t).some(h => clearSegment(eye, raised(t, h)))) continue;
    threats++;
    const score = d * (t.id === b.focus ? .75 : 1);
    if (score < best) { seen = t; best = score; }
  }
  if (seen && seen.id !== b.focus) b.cooldown = Math.max(b.cooldown, b.skill.reaction);
  b.focus = seen?.id;
  if (seen) b.memory = { x: seen.x, y: seen.y, z: seen.z, until: now + 4 };
  if (b.memory && b.memory.until < now) b.memory = null;
  if (p.mgTeam) {
    const report = S.reports.get(p.mgTeam);
    if (seen) S.reports.set(p.mgTeam, { at: { x: pos.x, z: pos.z }, sighting: { ...b.memory, until: now + 1.5 } });
    else if (!b.memory && report && report.sighting.until > now && dist(pos, report.at) < 14) {
      b.memory = report.sighting; // an expiring search point, never permission to fire
    }
  }
  const goal = S.pickup?.(p, b);
  const hurt = p.hp < b.hp;
  b.hp = p.hp;
  if (b.mode === "cover" && (b.path.length || now < b.wait)) return;
  if (b.memory && (b.reload > 0 || (hurt || threats > 1 || p.hp < 30 && seen && b.mode !== "cover") && Math.random() < b.profile.cover * b.skill.tactics)) {
    const cover = nearby(pos, b.memory, true);
    if (cover) {
      go(b, pos, null, "cover", now, cover);
      b.wait = now + Math.max(b.reload, .85);
      return;
    }
  }
  if (b.reload > 0) return;
  if (now < b.nextMove && b.path.length) return;
  if (!seen && goal && (!b.memory || p.hp < 50)) {
    if (b.mode !== "resupply" || !b.path.length || dist(b.path.at(-1), goal) > 1) go(b, pos, goal, "resupply", now);
    return;
  }
  if (seen) {
    const d = dist(pos, seen);
    if (b.blocked || d < b.profile.range * .5 || Math.random() < .12 * b.profile.flank * b.skill.tactics) {
      const peek = nearby(pos, seen, false);
      if (peek) { go(b, pos, null, "peek", now, peek); return; }
    }
    if (d > b.profile.range + 2 || b.blocked) go(b, pos, b.memory, "advance", now);
    else { b.mode = "engage"; b.path.length = 0; }
  } else if (b.memory && dist(pos, b.memory) > 1) {
    if (b.mode !== "search" || !b.path.length) go(b, pos, b.memory, "search", now);
  } else if (S.noise && S.noise.until > now && S.noise.from !== p && dist(pos, S.noise) < 28 && b.heard !== S.noise) {
    b.heard = S.noise;
    go(b, pos, S.noise, "investigate", now);
  } else if (!b.path.length || b.mode === "cover") patrol(b, pos, now);
}
function follow(p, b, dt, now) {
  const n = b.path[0];
  if (!n) return 0;
  const d = dist(p.pos, n);
  const speed = n.kind === "low" ? 3 : b.profile.speed;
  const f = Math.min(1, speed * dt / Math.max(.001, d));
  p.pos.lerp(n, f);
  if (f === 1) b.path.shift();
  b.stuck += dt;
  if (b.stuck > .9) {
    if (dist(p.pos, b.last) < .45) patrol(b, p.pos, now);
    b.last = { x: p.pos.x, z: p.pos.z }; b.stuck = 0;
  }
  return speed;
}
export function rivalStep(S, p, dt, damage) {
  const b = S.brains.get(p);
  b.cooldown -= dt;
  if (b.reload > 0 && (b.reload -= dt) <= 0) b.mag = 12;
  b.think -= dt;
  const targets = b.think <= 0 || b.focus ? S.targetsFor(p) : [];
  if (b.think <= 0) {
    b.think = .14 + .06 * p.mgR;
    decide(S, p, b, targets);
  }
  const speed = follow(p, b, dt, S.t);
  const t = targets.find(q => q.id === b.focus && q.alive && !(q.ped?.hp <= 0));
  const aim = t || b.path[0];
  p.mgReload = Math.max(0, b.reload);
  p.mgPitch = t ? Math.atan2(t.y - p.pos.y - .25, Math.max(1, dist(p.pos, t))) : 0;
  p.mgAim = !!t && b.reload <= 0;
  if (!aim) return speed;
  const angle = Math.atan2(aim.x - p.pos.x, aim.z - p.pos.z) - p.heading;
  const turn = Math.atan2(Math.sin(angle), Math.cos(angle));
  p.heading += turn * Math.min(1, dt * 12);
  if (!p.mgAim || b.cooldown > 0 || Math.abs(turn) > .13 || dist(p.pos, t) > 43) return speed;
  const accuracy = Math.max(.12, b.skill.accuracy - dist(p.pos, t) * .008 - (speed ? .06 : 0));
  b.blocked = !fireAt(p, t, accuracy, damage);
  if (b.blocked) { b.cooldown = .14; b.nextMove = 0; return speed; }
  S.noise = { from: p, x: Math.round(p.pos.x / 4) * 4, z: Math.round(p.pos.z / 4) * 4, y: p.pos.y, until: S.t + .7 };
  b.cooldown = b.sniper ? 1.25 : b.skill.interval * (b.mag % 3 === 1 ? 2.1 : 1);
  if (--b.mag === 0) { b.reload = 1.65; b.think = 0; }
  return speed;
}

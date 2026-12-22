// Online plan 39 in the game (lane A-raidlive): an owned guarded home's guards in the world, and the home's inside.
// The pure rules are house-guards.js (tiers 4 / 6 / 8, Level 2 Patrol +4 outside, Level 3 Fortress heavy gunner,
// cameras and armoured doors, the 5 s private-property warning, calling each other, 2x street damage, 25% from
// outside explosives) and raids.js (a raid makes every guard hostile and sends the outside ones at the raider). This
// file puts them on real gunmen (mg-npc.js squads: the city's own pooled people, no new meshes) and runs them only
// where it matters:
//
//  - Outside: two of the house's base guards stand at the front door; Level 2 and 3 add four walking the property
//    line. They come out when you're within HG.onR m of an owned guarded home (on the ground) and go past HG.offR.
//  - Inside: the home's inside is a furnished room (home-interior.js, the tier's layout) built once, the first time
//    someone goes in, high above its own plot (HG.skyY, like the robbery houses: the city stays as built). The door
//    takes you up and back. The rest of the base guards stand inside along the hall; Level 3's heavy gunner guards
//    the office, where the deed terminal is (the study's desk in a villa or mansion, the main desk in a house).
//    They come out while you're inside and go when you leave.
//  - Friendly to the owner and the owner's friends (the server's `friend` flag on the home, or the owner in your
//    crew); a stranger on the property gets "PRIVATE PROPERTY · LEAVE NOW (5)", then they open fire and call each
//    other. A raider (raid-live.js setHouseRaid) is shot on sight, inside and out; the outside guards rush them.
//  - Explosives from outside the property line do 25% to the guards (house-guards.js outsideExplosiveMult).
// Each game runs the guards for its own player (nothing is sent; the server decides raids and ownership).
// Nothing is built at import; nothing runs while no owned guarded home is near. Gate: npm run check:raidlive.
// Handoff: docs/handoff/raid-live.md.
import * as THREE from "three";
import { net, scene } from "./00-scene.js";
import { addCollider, lastCollider, nearColliders } from "./01-city-layout.js";
import { landHeightAt } from "./02-city-build.js";
import { car } from "./04-vehicles.js";
import { player, session } from "./05-player.js";
import { boomLight, boomT } from "./10-damage-explosions.js";
import { addStars, law } from "./11-wanted.js";
import { clearPolice, flash, overlayT } from "./14-law-loop.js";
import { addTracer, muzzleFlash, pl } from "./18-combat-core.js";
import { npcFire } from "./19-melee-npc.js";
import { crew } from "./23-online.js";
import { addDeck, DECKS } from "./decks.js";
import { buildHome } from "./home-interior.js";
import {
  HOUSE_GUARD_TUNING, SECURITY_LEVELS, applyGuardDamage, createHouseGuardSystem, isFriendly, resetHouseGuards, stepHouseGuards,
} from "./house-guards.js";
import { clearSight } from "./isles/guard-live.js";
import { NEWMAP } from "./map-mode.js";
import { endSquad, newSquad, spawnEnemy, tickSquad } from "./mg-npc.js";
import { PROPERTIES, PROPERTY, doorOf, isGuarded } from "./property-data.js";
import { guardArea, guardedLine, signRows } from "./property-signs.js";
import { createRaidFightState } from "./raids.js";

export const HG = {
  onR: 70, offR: 95,                // outside guards out within onR m of the plot's centre, gone past offR
  skyY: 700, skyStep: 14,           // the insides sit this high over their plots (above the robbery houses and the jobs')
  wallH: 3.1,
  doorR: 2.2,                       // E at the front door from this close
  useR: 1.6,                        // E at something inside from this close
  calmR: 25, calmSec: 12,           // once they've opened fire: this far past the line this long and they stand down
  eyeY: 1.6, fireR: 34, seeEvery: 0.45,
  heavyFireR: 38,
};
const rr = (a, b) => a + Math.random() * (b - a);
const LOOK = { skin: [0xf1c8a4, 0xc68642, 0x8d5524, 0xe0ac7e], top: [0x1f2329, 0x262b33, 0x2b2f2a], bot: [0x15171b, 0x1d1f24], hair: [0x1a1a1f, 0x2a1a12] };
const HEAVY_LOOK = { skin: [0xc68642, 0x8d5524, 0xf1c8a4], top: [0x30343a], bot: [0x15171b], hair: [0x1a1a1f] };
const GUARDED_IDS = PROPERTIES.filter((p) => isGuarded(p)).map((p) => p.id);

// ---------------------------------------------------------------- the inside (built on first use)
// Local metres (home-interior.js): x -4 .. end (end = 4 + 4 per extra room), z -3.5 .. 3.5, the entry on +z at x 0.
const EXTRA = { house: 2, villa: 3, mansion: 4 };
const HOUSES = new Map();   // id -> { id, prop, idx, origin, end, built, room, cols, floor, ceil, office, terminal, laptop, vault, exitIn }
export function houseOf(id) {
  if (HOUSES.has(id)) return HOUSES.get(id);
  const prop = PROPERTY[id];
  if (!prop || !isGuarded(prop)) return null;
  const area = guardArea(id), door = doorOf(id);
  if (!area || !door) return null;
  const idx = GUARDED_IDS.indexOf(id), end = 4 + 4 * (EXTRA[prop.kind] || 2);
  const origin = { x: area.center.x, y: HG.skyY + idx * HG.skyStep, z: area.center.z };
  const study = prop.kind === "villa" || prop.kind === "mansion";
  // the office: the study (the third extra room: x 12 .. 16, its desk on the -z wall) or, in a house, the main room's desk
  const office = study ? { x0: 12, x1: 16, desk: [14, -2.98], stand: [14, -1.75] } : { x0: -4, x1: 4, desk: [2.23, 2.98], stand: [2.23, 1.75] };
  const H = {
    id, prop, idx, origin, end, door, area, built: false, room: null, cols: [], floor: null, ceil: null,
    office, terminal: office.stand, laptop: [2.75, 1.9], vault: [end - 0.83, 0], exitIn: [0, 2.55],   // (the laptop: at the main desk)
  };
  HOUSES.set(id, H);
  return H;
}
export const worldAt = (H, l) => ({ x: H.origin.x + l[0], z: H.origin.z + l[1], y: H.origin.y });
export function inOffice(H, x, y, z) {
  return !!H && Math.abs(y - H.origin.y) < 2.6 && x > H.origin.x + H.office.x0 && x < H.origin.x + H.office.x1 && Math.abs(z - H.origin.z) < 3.6;
}
export function inHouse(H, x, y, z) {
  return !!H && Math.abs(y - H.origin.y) < 2.6 && x > H.origin.x - 4.2 && x < H.origin.x + H.end + 0.2 && Math.abs(z - H.origin.z) < 3.7;
}
function build(H) {
  if (H.built) { ensureDecks(H); activate(H, true); return H; }
  const home = buildHome(scene, H.prop.kind);
  H.room = home.room;
  const g = H.room.group;
  g.position.set(H.origin.x, H.origin.y, H.origin.z); g.updateMatrix();
  const Y = H.origin.y, ox = H.origin.x, oz = H.origin.z, top = Y + HG.wallH, end = H.end;
  const col = (x0, x1, z0, z1) => { addCollider(ox + x0, ox + x1, oz + z0, oz + z1, top, Y + 0.001); H.cols.push(lastCollider); };
  col(-4.3, -4.0, -3.8, 3.8); col(end, end + 0.3, -3.8, 3.8);     // the end walls
  col(-4.3, end + 0.3, 3.5, 3.8); col(-4.3, end + 0.3, -3.8, -3.5);   // the entry wall and the window wall
  for (let i = 0; i < (EXTRA[H.prop.kind] || 2); i++) {   // the partitions between the rooms (a 2 m opening in the middle)
    const x = 4 + i * 4;
    col(x - 0.06, x + 0.06, 1.0, 3.5); col(x - 0.06, x + 0.06, -3.5, -1.0);
  }
  H.built = true;
  ensureDecks(H);
  return H;
}
function ensureDecks(H) {
  if (H.floor && DECKS.includes(H.floor)) return;
  const Y = H.origin.y, ox = H.origin.x, oz = H.origin.z;
  H.floor = addDeck(ox - 4.4, oz - 3.9, ox + H.end + 0.4, oz + 3.9, Y, Y);
  H.ceil = addDeck(ox - 4.4, oz - 3.9, ox + H.end + 0.4, oz + 3.9, Y + 3.3, Y + 3.3);
}
function activate(H, on) {
  if (!H || !H.room) return;
  H.room.group.visible = on;
  for (const c of H.cols) c.off = !on;
}

// ---------------------------------------------------------------- moving in and out (yourself)
function teleport(x, y, z, h) {
  player.air = null; player.down = 0; player.tumble = null; player.climb = null; player.vel.set(0, 0, 0);
  player.pos.set(x, y, z); player.heading = h; player.tilt = 0;
  if (player.rig) { player.rig.g.position.copy(player.pos); player.rig.g.rotation.set(0, h, 0, "YXZ"); }
}
// in: at the entry (or next to the office for the owner's Defend); out: a step out of the front door
export function enterHouse(id, { at = "door" } = {}) {
  const H = houseOf(id);
  if (!H || session.mode !== "foot") return false;
  build(H);
  if (!LV.held) LV.held = law.stars | 0;   // nobody sees you in here: your stars wait for you outside
  law.stars = 0; law.heat = 0; law.reports.length = 0; law.contact = false;
  try { clearPolice(); } catch { /* not ready */ }
  const p = at === "office" ? [H.office.stand[0] - 1.6, 0.4] : H.exitIn;
  const w = worldAt(H, p);
  teleport(w.x, H.origin.y + 0.02, w.z, Math.PI);
  LV.inside = id;
  return true;
}
export function leaveHouse() {
  const H = LV.inside ? houseOf(LV.inside) : null;
  LV.inside = null;
  if (!H) return false;
  const d = H.door, n = Math.hypot(Math.sin(d.h), Math.cos(d.h)) || 1, x = d.x + (Math.sin(d.h) / n) * 1.2, z = d.z + (Math.cos(d.h) / n) * 1.2;
  teleport(x, landHeightAt(x, z, 0.5), z, d.h);
  if (LV.held) { addStars(Math.max(0, LV.held - (law.stars | 0))); LV.held = 0; }
  return true;
}
export const insideHouse = () => LV.inside;

// ---------------------------------------------------------------- who's friendly
const keyOf = (name) => String(name || "").trim().toLowerCase();
// the owner and the owner's friends: the server's flag on the home (h.friend: you're on the owner's allowed list), or
// the owner is in your crew right now. A friend raiding the house (your own raid on it) is a raider like any other.
export function friendlyTo(row) {
  if (!row || !row.owner) return true;
  if (row.mine) return true;
  if (LV.raid && LV.raid === row.id) return false;
  if (row.friend) return true;
  const ok = keyOf(row.owner);
  for (const p of net && net.peers ? net.peers.values() : []) if (keyOf(p.name) === ok && crew.includes(p.id)) return true;
  return false;
}

// ---------------------------------------------------------------- the live state
export const LV = {
  cur: null, row: null, H: null, sys: null, raid: null, level: 1, inside: null, held: 0,
  out: null, ins: null, warned: false, warnShown: -1, hostile: false, calmT: 0, cam: false, t: 0, checkT: 0,
  boom: 0, me: { id: "me", me: true, x: 0, y: 0, z: 0, foot: true, alive: true },
  levelOf: () => null, onEvent: null, frame: 0,
};
// raid-live.js tells us the level it read from /api/security (null: not known, Level 1)
export function setHouseLevel(fn) { LV.levelOf = fn; }
// a raid on this home with you as the raider: every guard hostile, the outside ones rushing you; null: back to normal
export function setHouseRaid(id) {
  LV.raid = id || null;
  if (LV.cur && LV.sys && LV.raid === LV.cur) raidify();
}
function raidify() {
  const st = createRaidFightState({ raidId: LV.cur, propertyId: LV.cur, ownerId: keyOf(LV.row && LV.row.owner), raiderId: "me", guardSystem: LV.sys, nowMs: LV.t * 1000 });
  LV.sys = st.guards;
  LV.hostile = true;
}
function meTarget() {
  const M = LV.me, drive = session.mode === "drive" && car, p = drive ? car.pos : player.pos;
  M.x = p.x; M.z = p.z; M.y = p.y; M.foot = !drive;
  M.alive = overlayT <= 0 && pl.hp > 0;
  return M;
}

// the guards' places: [{ gid, at: "door"|"patrol"|"in"|"heavy", x, z, route? }]
function posts(H, sys) {
  const out = [], d = H.door, fx = Math.sin(d.h), fz = Math.cos(d.h);   // (d.h faces the road)
  const ins = sys.guards.filter((g) => g.role === "inside"), outs = sys.guards.filter((g) => g.role === "outside"), heavy = sys.guards.find((g) => g.role === "heavy");
  ins.forEach((g, i) => {
    if (i < 2) {   // two at the front door, a step out and to each side, facing the street
      const s = i ? 1 : -1;
      out.push({ gid: g.id, at: "door", x: d.x + fz * 2.4 * s + fx * 0.6, z: d.z - fx * 2.4 * s + fz * 0.6, h: d.h });
      return;
    }
    const k = i - 2, n = Math.max(1, ins.length - 2), lx = -2.4 + ((H.end - 1.4) * (k + 0.5)) / n, lz = k % 2 ? 1.0 : -0.9;
    out.push({ gid: g.id, at: "in", lx, lz, h: 0 });
  });
  if (outs.length) {   // the property line's corners, a metre in; each walks the loop from its own corner
    const P = H.area, line = guardedLine(H.id), hw = line ? line.w / 2 - 1.2 : P.propertyRadius * 0.6, hd = line ? line.d / 2 - 1.2 : P.propertyRadius * 0.6;
    const ax = line ? line.fx : fx, az = line ? line.fz : fz, cx = line ? line.x : P.center.x, cz = line ? line.z : P.center.z;
    const corner = (s, t) => ({ x: cx + ax * hd * t + az * hw * s, z: cz + az * hd * t - ax * hw * s });
    const loop = [corner(1, 1), corner(1, -1), corner(-1, -1), corner(-1, 1)];
    outs.forEach((g, i) => out.push({ gid: g.id, at: "patrol", route: loop.map((_, j) => loop[(i + j) % 4]), x: loop[i % 4].x, z: loop[i % 4].z, h: 0 }));
  }
  if (heavy) out.push({ gid: heavy.id, at: "heavy", lx: H.office.stand[0] + 1.2, lz: H.office.stand[1] + 1.4, h: Math.PI, heavy: true });
  return out;
}

function newSq() {
  const sq = newSquad({ targets: () => [meTarget()], nav: true, brains: new Map(), rivalStep: (S, p, dt) => guardStep(p, dt) });
  sq.frozen = false; sq.deadFor = 20;
  return sq;
}
function spawnGroup(which) {
  const H = LV.H, sys = LV.sys, G = { sq: null, peds: new Map() };
  const want = posts(H, sys).filter((q) => (which === "in" ? q.at === "in" || q.at === "heavy" : q.at === "door" || q.at === "patrol"));
  if (!want.length) return G;
  G.sq = newSq();
  for (const q of want) {
    const g = sys.guards.find((x) => x.id === q.gid);
    if (!g || !g.alive) continue;
    const at = q.lx != null ? worldAt(H, [q.lx, q.lz]) : { x: q.x, z: q.z, y: landHeightAt(q.x, q.z, 2) };
    const p = spawnEnemy(G.sq, "gunman", at.x, at.z, { name: "guard", look: q.heavy ? HEAVY_LOOK : LOOK, h: q.h, hpMul: g.hp / 80, home: [at.x, at.z] });
    if (!p) break;
    p.pos.y = q.lx != null ? H.origin.y : at.y;
    Object.assign(p, { hgId: g.id, hgPost: q, hgDef: g, hgIn: q.lx != null, hgWp: 1, hgLos: 0, hgSee: false, hgHp: p.hp, mgCd: rr(0.5, 1.4), hgHostile: false });
    if (q.heavy) p.scale *= 1.12;
    G.peds.set(g.id, p);
  }
  return G;
}
function dropGroup(G) { if (G && G.sq) endSquad(G.sq); }
function endCur() {
  dropGroup(LV.out); dropGroup(LV.ins);
  LV.out = LV.ins = null; LV.cur = null; LV.row = null; LV.H = null; LV.sys = null;
  LV.warned = false; LV.warnShown = -1; LV.hostile = false; LV.calmT = 0; LV.cam = false;
}
function startCur(row) {
  endCur();
  const H = houseOf(row.id);
  if (!H) return;
  const lv = LV.levelOf(row.id);
  const allowed = row.mine || friendlyTo(row) ? ["me"] : [];
  LV.level = lv && Number.isFinite(lv.level) ? lv.level : 1;
  LV.sys = createHouseGuardSystem({ property: row.id, ownerId: keyOf(row.owner), allowedIds: allowed, securityLevel: LV.level, center: H.area.center, propertyRadius: H.area.propertyRadius, nowMs: LV.t * 1000 });
  LV.cur = row.id; LV.row = row; LV.H = H;
  if (LV.raid === row.id) raidify();
}

// ---------------------------------------------------------------- one guard, one frame
function walkTo(p, nx, nz) {
  const ymax = p.pos.y + 1.2, y = p.hgIn ? LV.H.origin.y : landHeightAt(nx, nz, ymax);
  if (!p.hgIn && Math.abs(y - p.pos.y) > 1.6) return false;
  if (p.hgIn && !inHouse(LV.H, nx, y, nz)) return false;
  for (const c of nearColliders(nx, nz, 0.45)) if (!c.off && c.h > y + 0.5 && !(c.y0 > y + 1.7) && nx > c.x0 - 0.35 && nx < c.x1 + 0.35 && nz > c.z0 - 0.35 && nz < c.z1 + 0.35) return false;
  p.pos.x = nx; p.pos.z = nz; p.pos.y = y;
  return true;
}
function turnTo(p, dx, dz, rate, dt) { let d = Math.atan2(dx, dz) - p.heading; d = Math.atan2(Math.sin(d), Math.cos(d)); p.heading += d * Math.min(1, rate * dt); }
function guardStep(p, dt) {
  if (!LV.sys || !p.hgPost) return 0;
  const q = p.hgPost;
  if (p.hgIn) p.pos.y = LV.H.origin.y;
  if (!p.hgHostile) {   // on their post: the door pair and the inside crew stand, the patrol walks the line
    p.mgAim = false;
    if (q.at === "patrol") {
      const w = q.route[p.hgWp % q.route.length], dx = w.x - p.pos.x, dz = w.z - p.pos.z, d = Math.hypot(dx, dz);
      if (d < 0.8) { p.hgWp++; return 0; }
      const s = Math.min(d, 1.5 * dt);
      if (!walkTo(p, p.pos.x + (dx / d) * s, p.pos.z + (dz / d) * s)) { p.hgWp++; return 0; }
      turnTo(p, dx, dz, 5, dt);
      return 1.5;
    }
    const home = p.mgHome, dx = home[0] - p.pos.x, dz = home[1] - p.pos.z, d = Math.hypot(dx, dz);
    if (d > 0.4) { const s = Math.min(d, 1.6 * dt); walkTo(p, p.pos.x + (dx / d) * s, p.pos.z + (dz / d) * s); turnTo(p, dx, dz, 5, dt); return 1.6; }
    let dh = q.h - p.heading; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); p.heading += dh * Math.min(1, 4 * dt);
    return 0;
  }
  // hostile: you, if you're on their side of the door (inside guards fight inside, outside guards outside)
  const me = LV.me, here = p.hgIn ? inHouse(LV.H, me.x, me.y, me.z) : !LV.inside;
  const g = p.hgDef, rushing = !!LV.raid && q.at === "patrol";
  const dx = me.x - p.pos.x, dz = me.z - p.pos.z, d = Math.hypot(dx, dz);
  p.hgLos -= dt;
  if (here && me.alive && p.hgLos <= 0) {
    p.hgLos = HG.seeEvery + Math.random() * 0.2;
    p.hgSee = clearSight(p.pos.x, p.pos.y + HG.eyeY, p.pos.z, me.x, me.y + (me.foot ? 1.1 : 0.8), me.z);
  }
  const range = g.heavy ? HG.heavyFireR : HG.fireR, see = here && me.alive && p.hgSee && d < range;
  p.mgAim = here && me.alive && d < 60;
  let spd = 0;
  if (here && me.alive && (!see || d > (rushing ? 8 : g.keep * 1.6))) {   // close in (the patrol rushes a raider)
    const s = Math.min(d, (rushing ? 4.2 : g.spd) * dt);
    if (walkTo(p, p.pos.x + (dx / d) * s, p.pos.z + (dz / d) * s) || walkTo(p, p.pos.x + (dz / d) * s, p.pos.z - (dx / d) * s)) spd = rushing ? 4.2 : g.spd;
  } else if (!here || !me.alive) {   // nobody to fight here: back to the post
    const home = q.at === "patrol" ? q.route[0] : { x: p.mgHome[0], z: p.mgHome[1] }, hx = home.x - p.pos.x, hz = home.z - p.pos.z, hd = Math.hypot(hx, hz);
    if (hd > 0.6) { const s = Math.min(hd, 1.6 * dt); if (walkTo(p, p.pos.x + (hx / hd) * s, p.pos.z + (hz / hd) * s)) spd = 1.6; turnTo(p, hx, hz, 5, dt); }
  }
  if (here && me.alive) turnTo(p, dx, dz, 8, dt);
  if (see) {
    p.mgCd -= dt;
    if (p.mgCd <= 0 && overlayT <= 0) {
      p.mgCd = g.heavy ? rr(0.35, 0.55) : rr(0.65, 1.05); p.mgFired = ((p.mgFired | 0) + 1) & 7; p.shootT = 0.4;
      const acc = THREE.MathUtils.clamp(g.acc - d * 0.009 - (me.foot ? 0 : 0.12), 0.08, 0.7);
      try { npcFire(p, g.dmg, acc); }
      catch {   // (headless: the shot as the street gunmen do it, hit or miss)
        try { const o = new THREE.Vector3(p.pos.x, p.pos.y + 1.4, p.pos.z); muzzleFlash(o, false); addTracer(o, new THREE.Vector3(me.x, me.y + 1.1, me.z), true); } catch { /* no fx */ }
      }
      LV.shots = (LV.shots | 0) + 1;
    }
  }
  return spd;
}

// ---------------------------------------------------------------- the step (35c-step-world.js, every frame)
const near = (row, me) => {
  const H = houseOf(row.id);
  if (!H) return 1e9;
  if (LV.inside === row.id) return 0;
  return Math.hypot(me.x - H.area.center.x, me.z - H.area.center.z);
};
function eachPed(fn) { for (const G of [LV.out, LV.ins]) if (G) for (const p of G.peds.values()) fn(p); }
export function stepHouseGuardsLive(dt) {
  if (!NEWMAP) return;
  LV.t += dt; LV.frame++;
  const me = meTarget();
  // a home inside you left by dying or a respawn (no longer in its room): forget it, the stars too
  if (LV.inside) { const H = houseOf(LV.inside); if (!H || !inHouse(H, me.x, me.y, me.z)) { if (!me.alive || overlayT > 0 || Math.abs(me.y - (H ? H.origin.y : 0)) > 6) { LV.inside = null; LV.held = 0; } } }
  LV.checkT -= dt;
  if (LV.checkT <= 0 || (LV.cur && LV.inside && LV.inside !== LV.cur)) {   // which home (a few times a second): the nearest owned one
    LV.checkT = 0.25;
    const rows = signRows().filter((r) => r.owner && isGuarded(PROPERTY[r.id]));
    let best = null, bd = 1e9;
    for (const r of rows) { const d = near(r, me); if (d < bd) { bd = d; best = r; } }
    const inRange = best && (LV.inside === best.id || (bd < (LV.cur === best.id ? HG.offR : HG.onR) && Math.abs(me.y - landHeightAt(me.x, me.z, me.y + 1)) < 30));
    if (!inRange) { if (LV.cur) endCur(); }
    else if (LV.cur !== best.id) startCur(best);
    else {   // the same home: owner, friend flag or level may have changed
      LV.row = best;
      const lv = LV.levelOf(best.id), want = lv && Number.isFinite(lv.level) ? lv.level : 1;
      if (want !== LV.level) startCur(best);
    }
  }
  if (!LV.cur) return;
  const H = LV.H, row = LV.row, friendly = friendlyTo(row);
  const inside = LV.inside === LV.cur;
  // spawn / drop: outside guards while you're out here, inside guards while you're in
  if (!inside && !LV.out) { if (LV.ins) { dropGroup(LV.ins); LV.ins = null; } LV.out = spawnGroup("out"); }
  if (inside && !LV.ins) { if (LV.out) { dropGroup(LV.out); LV.out = null; } LV.ins = spawnGroup("in"); }
  // explosives from outside the property line: 25% (put the rest back before the squad counts them down)
  if (boomT > LV.boom + 0.05) blast();
  LV.boom = boomT;
  // shot by you and still up: they shout and call the rest
  let attackedBy = null;
  eachPed((p) => {
    if (p.mgDead) return;
    if (p.hp < p.hgHp - 0.5 && !friendly) attackedBy = "me";
    if (p.hp < p.hgHp - 0.5) { const r = applyGuardDamage(LV.sys, p.hgId, p.hgHp - p.hp); LV.sys = r.system; }
    p.hgHp = p.hp;
  });
  // the warning, the engage and the call (house-guards.js): a stranger on the property, or the one who shot
  if (!friendly && LV.raid !== LV.cur) {
    const line = guardedLine(LV.cur), on = inside || (me.alive && me.foot !== undefined && line && line.contains(me.x, me.z) && Math.abs(me.y - landHeightAt(me.x, me.z, me.y + 1)) < 6);
    const actor = { id: "me", x: on ? H.area.center.x : me.x + 1e4, z: on ? H.area.center.z : me.z };
    const before = LV.hostile;
    const r = stepHouseGuards(LV.sys, me.alive ? [actor] : [], { dtMs: dt * 1000, attackedBy });
    LV.sys = r.system;
    for (const ev of r.events) {
      if (ev.type === "warning") {
        const left = Math.ceil(ev.remainingMs / 1000);
        if (left !== LV.warnShown) { LV.warnShown = left; LV.warned = true; flash(`PRIVATE PROPERTY · LEAVE NOW (${left})`, "#ffb347", 1.1); }
      } else if (ev.type === "engage") { LV.hostile = true; }
      else if (ev.type === "camera_spot" && !LV.cam) { LV.cam = true; flash("A SECURITY CAMERA HAS YOU", "#ffb347", 1.6); }
      if (LV.onEvent) LV.onEvent(ev);
    }
    if (LV.warned && !on && !LV.hostile) { LV.warned = false; LV.warnShown = -1; flash("THEY LET YOU GO", "#9fe870", 1.4); }
    if (LV.hostile && !before) flash(attackedBy ? "THE GUARDS ARE SHOOTING BACK" : "THE GUARDS OPENED FIRE", "#ff6b5c", 1.8);
    // stand down once you're well clear for a while (they don't chase off the property)
    if (LV.hostile && !LV.raid) {
      const dc = Math.hypot(me.x - H.area.center.x, me.z - H.area.center.z);
      LV.calmT = !inside && dc > H.area.propertyRadius + HG.calmR ? LV.calmT + dt : 0;
      if (LV.calmT > HG.calmSec || !me.alive) { LV.sys = resetHouseGuards(LV.sys); LV.hostile = false; LV.calmT = 0; LV.warned = false; LV.cam = false; }
    }
  }
  // who fights: everyone the rules say is alerted (all of them in a raid); nobody for the owner and friends
  const alerted = new Set(LV.sys.guards.filter((g) => g.alerted).map((g) => g.id));
  eachPed((p) => { p.hgHostile = !friendly && (LV.raid === LV.cur || (LV.hostile && alerted.has(p.hgId))); p.mgHostile = p.hgHostile; });
  if (LV.out && LV.out.sq) tickSquad(LV.out.sq, dt);
  if (LV.ins && LV.ins.sq) tickSquad(LV.ins.sq, dt);
}
// a blast this frame (boomFx sets boomT): guards it knocked down from outside the property line get back up with 25%
function blast() {
  if (!LV.cur || !boomLight) return;
  const bx = boomLight.position.x, bz = boomLight.position.z, line = guardedLine(LV.cur);
  const me = LV.me, fromOutside = !LV.inside && line && !line.contains(me.x, me.z);
  if (!fromOutside) return;
  eachPed((p) => {
    if (p.hgIn || p.mgDead || Math.hypot(p.pos.x - bx, p.pos.z - bz) > 12) return;
    const lost = p.hp <= 0 || p.ko ? p.hgHp : p.hgHp - p.hp;   // (a blast this close knocks them out cold: count it as their whole health)
    if (!(lost > 0.5)) return;
    const r = applyGuardDamage(LV.sys, p.hgId, lost, { explosive: true, fromOutside: true });
    LV.sys = r.system;
    p.hp = Math.max(1, p.hgHp - r.applied); p.ko = false; p.koT = 0;
    if (p.state !== "mg") { p.state = "mg"; p.vel.set(0, 0, 0); p.pos.y = landHeightAt(p.pos.x, p.pos.z, p.pos.y + 1); }
    p.hgHp = p.hp;
    LV.blastRefunds = (LV.blastRefunds | 0) + 1;
  });
}

// what the checks and the HUD read
export function houseGuardState() {
  const list = [];
  eachPed((p) => list.push({ id: p.hgId, at: p.hgPost.at, x: p.pos.x, y: p.pos.y, z: p.pos.z, hostile: !!p.hgHostile, dead: !!p.mgDead, hp: p.hp, heavy: !!p.hgPost.heavy }));
  return {
    cur: LV.cur, level: LV.level, inside: LV.inside, raid: LV.raid, hostile: LV.hostile, warned: LV.warned,
    friendly: LV.row ? friendlyTo(LV.row) : null, guards: list, cameras: !!(LV.sys && LV.sys.cameras), armoredDoors: !!(LV.sys && LV.sys.armoredDoors),
    total: LV.sys ? LV.sys.guards.length : 0, alive: LV.sys ? LV.sys.guards.filter((g) => g.alive).length : 0, shots: LV.shots | 0, refunds: LV.blastRefunds | 0,
  };
}
export function securityFeatures(level) { return SECURITY_LEVELS[level] || SECURITY_LEVELS[1]; }
export const GUARD_TUNING = HOUSE_GUARD_TUNING;
export { isFriendly };
export function resetHouseGuardsLive() {
  endCur();
  if (LV.inside) leaveHouse();
  LV.raid = null; LV.held = 0; LV.shots = 0; LV.blastRefunds = 0;
  for (const H of HOUSES.values()) activate(H, false);
}

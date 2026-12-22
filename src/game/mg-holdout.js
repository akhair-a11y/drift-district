// R71: LAST STAND (survival, built on the activity manager, activity.js, and the shared enemy system, mg-npc.js,
// the same way as zombie survival, mg-zombies.js).
// FORT HALCYON is a patch of open, level ground in the far south-west (Lantern Point side) of the redeveloped map.
// While someone plays, a small sandbag compound stands there: waist-high walls with gaps, two supply crates, four
// work lights and a radio mast with a flag on the central hold point. Waves of ARMED enemies come in from the edges:
// gunmen hang back and shoot, brawlers rush the hold point, rivals (from wave 3) push the point with guns; from wave
// 4 some come armoured (more health). Each wave has more enemies and a higher share of guns, never more than the
// cap at once. The HOLD: if enemies stand in the ring round the mast with no living player in it, a capture bar fills
// (about 12 s to full) and full loses it for everyone ("POSITION LOST"); a player in the ring stops it and slowly
// drains it. Between waves: a breather (health back, ammo topped up, pickups back). Hold 8 waves to win, or ENDLESS.
// 1 to 4 players, co-op, police and the cheat off, no PvP. Down and you're out; leaving the area puts you out.
// Score: waves held x 500 + your kills x 100.
// Signed in (37.5): LAST STAND is the gang boss's job "Last Stand" (src/game/missions/data/existing.js): the host
// reserves it when the run starts, the crew accepts, and holding all 8 waves pays once through the server (the
// waves held are the loot, missionLoot below). ENDLESS stays just for fun. Guests: no money, as before.
// The host's game runs the enemies and the capture bar; friends see the enemies through mg-npc.js (showHostEnemies)
// and the wave and bar through the host's compact state. Every piece is local to the place "holdout".
import * as THREE from "three";
import { scene } from "./00-scene.js";
import { addCollider, lastCollider } from "./01-city-layout.js";
import { car } from "./04-vehicles.js";
import { player, session } from "./05-player.js";
import { flash } from "./14-law-loop.js";
import { WEAPONS, WI, pl } from "./18-combat-core.js";
import { selectWeapon } from "./20-weapons.js";
import { actCur, actFmt, onActivityNetTick, onActivityTick, registerActivity } from "./activity.js";
import { objRun } from "./obj-run.js";   // 40.6: the objective tracker's steps
import { definePlace, place, toWorld } from "./activity-places.js";
import { NEWMAP } from "./map-mode.js";
import { JOB_LOOT } from "./missions/data/existing.js";   // 37.5: waves held, as mission loot
import { NPC, clearHostEnemies, endSquad, hostRigCount, livingEnemies, makeArena, mgHurt, newSquad, playerTargets, showHostEnemies, spawnEnemy, spawnSpot, squadNet, stepHostEnemies, tickSquad } from "./mg-npc.js";
import { adoptSquad } from "./missions/crew-run.js";   // crew-mg: the host hand-over

export const HD = {
  id: "holdout", name: "FORT HALCYON",
  // the compound's middle in world metres: open, level, dry ground with nothing solid within 26 m, no road within 16 m
  // of the walls, well clear of the other minigames (picked by a headless probe on the redeveloped map)
  at: [-390, 206],
  half: 24, outR: 32, outT: 10, prep: 8, rest: 12, waves: [6, 8, 10, 12, 14, 16, 18, 22], perExtra: 0.3, spawnGap: 0.8, maxAlive: 10,
  holdR: 5, capT: 12, drainT: 24, pushNear: 8, restHp: 30, waveScore: 500, killScore: 100, pickR: 1.4, hostStale: 3.5,
  armorFrom: 4, armorMul: 1.8,
  loadout: { pistol: [12, 72], smg: [30, 150], shotgun: [6, 24], rifle: [30, 120] }, topUp: { pistol: 36, smg: 60, shotgun: 12, rifle: 60 },
};
// local to the compound's middle (heading 0: local x/z are world x/z)
// sandbag walls (gaps in the middle of each side and at the corners): [x0, x1, z0, z1, h]
const WALLS = [[-10, -2, 10.6, 11.6, 1.05], [2, 10, 10.6, 11.6, 1.05], [-10, -2, -11.6, -10.6, 1.05], [2, 10, -11.6, -10.6, 1.05],
  [-11.6, -10.6, -10, -2, 1.05], [-11.6, -10.6, 2, 10, 1.05], [10.6, 11.6, -10, -2, 1.05], [10.6, 11.6, 2, 10, 1.05]];
const CRATES = [[-5, 4.5, 1.3, 0.3], [5.5, -4, 1.1, 1.1]];   // [x, z, size, heading]
const LIGHTS = [[-9.6, 9.6], [9.6, 9.6], [-9.6, -9.6], [9.6, -9.6]];
const PICKUPS = [[-7, 7, 0], [7, 7, 1], [-7, -7, 1], [7, -7, 0]];   // [x, z, 0 health / 1 ammo]
// spawn points on a ring at the area's edge, out past the walls
const SPAWNS = Array.from({ length: 12 }, (_, k) => { const a = (k / 12) * Math.PI * 2 + 0.13; return [Math.sin(a) * 21.5, Math.cos(a) * 21.5]; });
// the two start zones sit outside the south wall
const STARTS = [[-6, -17], [6, -17]];
const ARMOR_LOOK = { skin: [0xf1c8a4, 0xe0ac7e, 0xc68642, 0x8d5524], top: [0x2f3428, 0x30302c, 0x262a30], bot: [0x22252a, 0x2b2d26], hair: [0x1a1a1f, 0x2a1a12] };

const hw = (P, x, z) => toWorld(P, x, z);   // compound-local -> world
let Y = null;   // the built compound
// the compound's anchor: the main start zone's place, less its offset (so moving "holdout" moves everything)
function site() { const s = place(HD.id); return { x: s.x - STARTS[0][0], z: s.z - STARTS[0][1], h: 0, y: s.y || 0 }; }
function build() {
  const p = site();
  const key = `${p.x},${p.z},${p.h}`;
  if (Y && Y.key === key) return Y;
  if (Y) { for (const c of Y.cols) c.off = true; scene.remove(Y.group); }
  const g = new THREE.Group(); g.position.set(p.x, p.y || 0, p.z); g.rotation.y = p.h; g.visible = false;
  const box = new THREE.BoxGeometry(1, 1, 1);
  const bag = new THREE.MeshStandardMaterial({ color: 0xa8956a, roughness: 0.95 });
  const bag2 = new THREE.MeshStandardMaterial({ color: 0x8f7f58, roughness: 0.95 });
  const wood = new THREE.MeshStandardMaterial({ color: 0x6e5434, roughness: 0.9 });
  const pole = new THREE.MeshStandardMaterial({ color: 0x55585c, roughness: 0.6, metalness: 0.5 });
  const lamp = new THREE.MeshStandardMaterial({ color: 0xfff1c8, emissive: 0xffe2a0, emissiveIntensity: 1.4 });
  const cols = [];
  const col = (x0, x1, z0, z1, h) => {
    const a = hw(p, x0, z0), b = hw(p, x1, z1);
    addCollider(Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[1], b[1]), h, 0);
    const c = lastCollider; c.off = true; cols.push(c); return c;
  };
  const add = (mat, sx, sy, sz, x, y, z, ry = 0) => { const m = new THREE.Mesh(box, mat); m.scale.set(sx, sy, sz); m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = m.receiveShadow = true; g.add(m); return m; };
  for (const [x0, x1, z0, z1, h] of WALLS) {   // stacked sandbags: three courses, the middle one set back a little
    const w = x1 - x0, l = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    for (let k = 0; k < 3; k++) add(k === 1 ? bag2 : bag, w - (k === 1 ? 0.15 : 0), h / 3 - 0.02, l - (k === 1 ? 0.12 : 0), cx, (h / 3) * (k + 0.5), cz);
    col(x0, x1, z0, z1, h);
  }
  for (const [x, z, s, r] of CRATES) {
    add(wood, s, s, s, x, s / 2, z, r);
    const e = s * 0.5 * (Math.abs(Math.cos(r)) + Math.abs(Math.sin(r)));
    col(x - e, x + e, z - e, z + e, s);
  }
  const lamps = [];
  for (const [x, z] of LIGHTS) {
    add(pole, 0.14, 5, 0.14, x, 2.5, z);
    const l = new THREE.Mesh(box, lamp.clone()); l.scale.set(0.8, 0.22, 0.45); l.position.set(x, 5.05, z); l.rotation.y = Math.atan2(-x, -z); g.add(l); lamps.push(l);
    col(x - 0.12, x + 0.12, z - 0.12, z + 0.12, 5);
  }
  // the radio mast on the hold point, with its flag (lowered as the capture bar fills)
  add(pole, 0.16, 7, 0.16, 0, 3.5, 0);
  add(pole, 1.2, 0.06, 0.06, 0, 6.6, 0);
  add(pole, 0.06, 0.9, 0.06, 0.6, 7.0, 0);
  col(-0.14, 0.14, -0.14, 0.14, 7);
  const flagMat = new THREE.MeshStandardMaterial({ color: 0x3a8fd8, emissive: 0x0c2a48, emissiveIntensity: 0.5, side: THREE.DoubleSide });
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.8), flagMat); flag.position.set(0, 6.2, 0.68); flag.rotation.y = Math.PI / 2; g.add(flag);
  // the hold ring on the ground
  const ringMat = new THREE.MeshBasicMaterial({ color: 0x5ad1ff, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide });
  const ring = new THREE.Mesh(new THREE.RingGeometry(HD.holdR - 0.25, HD.holdR, 48), ringMat); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.06; g.add(ring);
  const pk = PICKUPS.map(([x, z, k]) => {
    const m = new THREE.Group(); m.position.set(x, 0.45, z); g.add(m);
    const b = new THREE.Mesh(box, new THREE.MeshStandardMaterial({ color: k ? 0x4a5a2a : 0xe8e8e8, emissive: k ? 0x2a3a10 : 0x400000, emissiveIntensity: 0.6 }));
    b.scale.set(0.6, 0.4, 0.45); m.add(b);
    const mk = new THREE.MeshStandardMaterial({ color: k ? 0xd8b040 : 0xd02020, emissive: k ? 0x6a5010 : 0x800000, emissiveIntensity: 0.8 });
    if (k) { const s = new THREE.Mesh(box, mk); s.scale.set(0.62, 0.08, 0.2); s.position.y = 0.1; m.add(s); }
    else { const a = new THREE.Mesh(box, mk); a.scale.set(0.3, 0.1, 0.09); a.position.set(0, 0, 0.23); m.add(a); const b2 = new THREE.Mesh(box, mk); b2.scale.set(0.09, 0.3, 0.09); b2.position.set(0, 0, 0.23); m.add(b2); }
    return { m, k, x, z, on: true };
  });
  scene.add(g);
  Y = { key, group: g, cols, lamps, pk, p, flag, ring, ringMat, flagMat };
  return Y;
}
const localOf = (P, x, z) => { const dx = x - P.x, dz = z - P.z, c = Math.cos(P.h), s = Math.sin(P.h); return [dx * c - dz * s, dx * s + dz * c]; };
const myPos = () => (session.mode === "drive" ? car.pos : player.pos);
const center = () => { const p = site(); return [p.x, p.z]; };

// ---------------------------------------------------------------- the hold-the-point pieces (38.3: the turf wars,
// missions/turf.js, hold a street corner the same way)
// enemies in wave w (1-based) for a crew of n: the list's size, 3 more a wave past its end, +perExtra a player
export function waveSizeOf(waves, w, n, perExtra) { const base = w <= waves.length ? waves[w - 1] : waves[waves.length - 1] + 3 * (w - waves.length); return Math.round(base * (1 + perExtra * (n - 1))); }
// who goes for the point (hx, hz, ring R): brawlers always, unless a player is within pushNear (then they fight);
// rivals push until they're in the ring, then fight from it; gunmen hang back and shoot
export function steerToHold(S, hx, hz, R, pushNear) {
  for (const p of S.peds) {
    if (p.mgDead || !p.mgHostile) continue;
    const dh = Math.hypot(p.pos.x - hx, p.pos.z - hz);
    let near = false;
    for (const t of S.T) if (t.alive && Math.hypot(t.x - p.pos.x, t.z - p.pos.z) < pushNear) { near = true; break; }
    if (p.mgKind === "thug") p.mgGoal = near ? "players" : "vip";
    else if (p.mgKind === "rival") p.mgGoal = !near && dh > R - 0.5 ? "vip" : dh < R - 1.5 || near ? "players" : p.mgGoal;
    else p.mgGoal = "players";
  }
}
// living enemies (foes) and living players (mates) in the ring
export function ringCount(S, hx, hz, R) {
  let foes = 0, mates = 0;
  for (const p of S.peds) if (p.mgHostile && !p.mgDead && Math.hypot(p.pos.x - hx, p.pos.z - hz) < R) foes++;
  for (const t of S.T || []) if (t.alive && Math.hypot(t.x - hx, t.z - hz) < R) mates++;
  return { foes, mates };
}
// the capture bar (0-1): foes in the ring with no player there fill it in capT s; a player there drains it in drainT s
export function holdBar(cap, foes, mates, dt, capT, drainT) {
  if (mates) return Math.max(0, cap - dt / drainT);
  if (foes) return Math.min(1, cap + dt / capT);
  return cap;
}

export let HOLDOUT = null, HOLDOUT_ENDLESS = null;
export const holdoutYard = () => Y;   // (for the check)
export const holdoutSpawns = () => SPAWNS.map(([x, z]) => hw(site(), x, z));
export const holdoutCenter = () => center();
export function registerHoldout() {
if (!NEWMAP) return;   // the compound stands on the redeveloped map's open ground
definePlace({ id: HD.id, name: HD.name, at: () => [HD.at[0] + STARTS[0][0], HD.at[1] + STARTS[0][1]], h: 0, r: 4, col: "#5ad1ff" });
definePlace({ id: HD.id + "-endless", name: HD.name, at: () => { const s = site(); return [s.x + STARTS[1][0], s.z + STARTS[1][1]]; }, h: 0, r: 4, col: "#2f8fc8" });

// ---------------------------------------------------------------- host: the waves and the hold
function waveSize(w, n) { return waveSizeOf(HD.waves, w, n, HD.perExtra); }
// the next enemy's kind: the first of a wave is always a gunman; then a rising share of guns, rivals from wave 3
function kindFor(D) {
  if (D.spawned === 0) return "gunman";
  const w = D.w, r = Math.random(), gun = Math.min(0.85, 0.3 + 0.08 * (w - 1));
  if (r >= gun) return "thug";
  const riv = w >= 3 ? Math.min(0.6, 0.15 * (w - 2)) : 0;
  return Math.random() < riv ? "rival" : "gunman";
}
const holdPt = { pos: { x: 0, z: 0 }, mgDead: false };   // the squad's "vip": the hold point (its flow field leads pushers in)
function hostStart(ctx) {
  const D = ctx.data, [cx, cz] = center();
  holdPt.pos.x = cx; holdPt.pos.z = cz;
  D.arena = makeArena(cx, cz, HD.half);
  D.w = 0; D.st = "prep"; D.t = HD.prep; D.toSpawn = 0; D.spT = 0; D.spawned = 0; D.won = false; D.over = false; D.cap = 0; D.lost = false; D.armored = 0; D.mix = {};
  D.S = newSquad({
    arena: D.arena, targets: () => playerTargets(ctx, !ctx.done), vip: () => holdPt, vipHurt: () => {},
    // a rival told to push the point runs for a spot in the ring (each its own), then fights from there
    roam: (p) => {
      if (p.mgGoal !== "vip") return null;
      const a = p.mgR * Math.PI * 2, x = holdPt.pos.x + Math.sin(a) * (HD.holdR - 2), z = holdPt.pos.z + Math.cos(a) * (HD.holdR - 2);
      return { x, z, run: true };
    },
  });
}
// who goes for the point: brawlers always, unless a player is close (then they fight); rivals push until they're in
// the ring, then fight from it; gunmen hang back and shoot
function steer(S) { steerToHold(S, holdPt.pos.x, holdPt.pos.z, HD.holdR, HD.pushNear); }
// the capture bar: enemies in the ring and no living player there fills it; a player there drains it
function capture(D, dt) {
  const { foes, mates } = ringCount(D.S, holdPt.pos.x, holdPt.pos.z, HD.holdR);
  D.foesIn = foes; D.matesIn = mates;
  D.cap = holdBar(D.cap, foes, mates, dt, HD.capT, HD.drainT);
  if (D.cap >= 1) { D.lost = true; D.over = true; }
}
function hostTick(dt, ctx) {
  const D = ctx.data;
  if (!D.S || D.over) return;
  const S = D.S, P = site();
  S.frozen = false;
  tickSquad(S, dt);
  const living = S.T.filter((t) => t.alive).length;
  if (!living) return;   // everyone's out: the manager ends it
  steer(S);
  capture(D, dt);
  if (D.over) return;
  if (D.st === "prep" || D.st === "rest") {
    D.t -= dt;
    if (D.t <= 0) {
      D.w++; D.st = "wave"; D.toSpawn = waveSize(D.w, ctx.members.length); D.spawned = 0; D.spT = 0;
      flash(`WAVE ${D.w}${D.endless ? "" : "/" + HD.waves.length}`, "#5ad1ff", 2);
    }
    return;
  }
  // a wave: feed enemies in from the edges as room frees up
  D.spT -= dt;
  const cap = Math.min(NPC.maxActive, HD.maxAlive);
  if (D.toSpawn > 0 && D.spT <= 0 && S.peds.length < cap) {
    const pts = SPAWNS.map(([x, z]) => hw(P, x, z));
    const s = spawnSpot(pts, (q) => S.T.some((t) => t.alive && Math.hypot(t.x - q[0], t.z - q[1]) < 9));
    const kind = kindFor(D);
    const armor = D.w >= HD.armorFrom && Math.random() < Math.min(0.5, 0.2 + 0.1 * (D.w - HD.armorFrom));
    const hpMul = (armor ? HD.armorMul : 1) * (D.w > HD.waves.length ? 1 + 0.1 * (D.w - HD.waves.length) : 1);
    const p = spawnEnemy(S, kind, s[0] + (Math.random() - 0.5) * 2, s[1] + (Math.random() - 0.5) * 2, { hpMul, look: armor ? ARMOR_LOOK : undefined });
    if (p) {
      D.toSpawn--; D.spawned++; p.mgArmor = armor; if (armor) D.armored++;
      const m = D.mix[D.w] || (D.mix[D.w] = { n: 0, gun: 0, rival: 0 }); m.n++; if (p.mgK.gun) m.gun++; if (kind === "rival") m.rival++;   // (for the check)
    }
    D.spT = HD.spawnGap;
  }
  if (D.toSpawn <= 0 && livingEnemies(S) === 0) {
    if (!D.endless && D.w >= HD.waves.length) { D.won = true; D.over = true; return; }
    D.st = "rest"; D.t = HD.rest;
  }
}
// ---------------------------------------------------------------- everyone: score, pickups, staying in the area
function myKills(ctx) {
  const D = ctx.data;
  if (ctx.owner) { if (D.S) D.myK = D.S.byKills.me || 0; return D.myK || 0; }
  const h = ctx.host(), k = h && h.d && h.d.k;
  if (!k) return D.myK || 0;
  for (const [id, n] of k) if (id === ctx.me) D.myK = n;
  return D.myK || 0;
}
function shared(ctx) {   // { w, st, t, left, won, cap, lost } from the host (mine, or theirs)
  const D = ctx.data;
  if (ctx.owner) return { w: D.w, st: D.st, t: D.t, left: D.S ? livingEnemies(D.S) + D.toSpawn : 0, won: D.won, cap: D.cap || 0, lost: D.lost };
  const h = ctx.host();
  return h && h.d ? { w: h.d.w, st: h.d.st, t: h.d.t, left: h.d.l, won: !!h.d.v, cap: h.d.c || 0, lost: !!h.d.x, age: h.age } : null;
}
function loadout() {
  for (const w of WEAPONS) { const iv = pl.inv[w.id]; if (!iv || w.id === "fists") continue; const L = HD.loadout[w.id]; iv.owned = !!L; if (L) { iv.mag = L[0] || w.mag || 0; iv.res = L[1]; } }
  if (WI.rifle != null) selectWeapon(WI.rifle);
  else if (WI.pistol != null) selectWeapon(WI.pistol);
}
function topUp() { for (const id in HD.topUp) if (pl.inv[id] && pl.inv[id].owned) pl.inv[id].res += HD.topUp[id]; }
function breather() {
  pl.hp = Math.min(100, pl.hp + HD.restHp);
  topUp();
  if (Y) for (const k of Y.pk) k.on = true;
}
function pickups() {
  if (!Y || session.mode !== "foot") return;
  const [lx, lz] = localOf(Y.p, player.pos.x, player.pos.z);
  for (const k of Y.pk) {
    if (!k.on || Math.hypot(lx - k.x, lz - k.z) > HD.pickR) continue;
    if (!k.k && pl.hp >= 100) continue;
    k.on = false;
    if (k.k) { topUp(); flash("AMMO", "#d8b040", 1); }
    else { pl.hp = Math.min(100, pl.hp + 40); flash("+40 HEALTH", "#9fe870", 1); }
  }
}
const bar = (v) => `<span style="display:inline-block;vertical-align:middle;width:64px;height:8px;background:#222;border:1px solid #555"><span style="display:block;height:100%;width:${Math.round(v * 100)}%;background:${v > 0.6 ? "#ff6b5c" : "#ffb347"}"></span></span>`;

// 40.6: the tracker's steps: get to the mast, then one step a wave (endless: hold, breather, hold ...), with the
// enemies down in the wave as its progress; the mast is the target, the pickups still up are markers
function holdSteps(endless) {
  const mast = () => center();
  if (endless) return [{ id: "prep", text: "Get ready at the mast", at: mast }, { id: "wave", text: "Hold the mast: stop the wave", kind: "defend", at: mast },
    { id: "rest", text: "Breather: grab health and ammo", kind: "collect", at: mast }];
  return [{ id: "prep", text: "Get ready at the mast", at: mast },
    ...HD.waves.map((_, k) => ({ id: "w" + (k + 1), text: `Wave ${k + 1}: hold the mast`, kind: "defend", at: mast }))];
}
function holdObj(ctx, sh, endless) {
  const T = objRun(ctx, endless ? HD.id + "-endless" : HD.id);
  if (!T.on) return;
  const n = HD.waves.length;
  if (endless) T.step(sh.st === "wave" ? 1 : sh.st === "rest" ? 2 : 0);
  else T.step(sh.st === "wave" ? Math.min(n, sh.w) : sh.st === "rest" ? Math.min(n, sh.w + 1) : 0);
  if (sh.st === "wave") { const size = waveSize(sh.w, ctx.members.length); T.progress(Math.max(0, size - (sh.left || 0)), size); }
  const P = Y && Y.p, on = Y ? Y.pk.map((k) => (k.on ? 1 : 0)).join("") : "";
  T.marks(on, () => (P ? Y.pk.filter((k) => k.on).map((k) => ({ at: [P.x + k.x, P.z + k.z], kind: "pickup", label: k.k ? "AMMO" : "HEALTH" })) : []));
}

function makeDef(endless) {
  const id = endless ? HD.id + "-endless" : HD.id;
  return registerActivity({
    objectives: holdSteps(endless),
    id, name: endless ? "LAST STAND ENDLESS" : "LAST STAND", col: "#5ad1ff", min: 1, max: 4, solo: true,
    blurb: endless ? "Armed waves that never stop. Hold the mast as long as you can." : `Hold Fort Halcyon through ${HD.waves.length} waves.`,
    scoreLabel: "SCORE", lowWins: false, noPolice: true, noCheats: true, noWeapons: false, noPvp: true, restore: true,
    rules: (ctx) => [
      endless ? "Armed gangs come in waves that never end. Hold out as long as you can." : `Hold the compound through ${HD.waves.length} waves of armed gangs.`,
      `Keep someone in the ring round the mast: if they stand in it with nobody there, the bar fills and the position is lost.`,
      `A breather between waves: health and ammo back. Down and you're out${ctx.solo ? "" : ", your friends fight on"}.`,
    ],
    setup(ctx) {
      const D = ctx.data;
      D.endless = endless; D.outT = 0; D.myK = 0; D.lastW = 0; D.lastSt = "prep"; D.t0 = 0;
      for (const c of build().cols) c.off = false;   // walls, crates, light poles and the mast are solid for the players
      for (const k of Y.pk) k.on = true;
      loadout();
      if (ctx.owner) hostStart(ctx);
      flash(endless ? "LAST STAND ENDLESS" : "LAST STAND", "#5ad1ff", 2);
    },
    onGo(ctx) { loadout(); ctx.data.t0 = ctx.t; },
    step(dt, ctx) {
      const D = ctx.data, sh = shared(ctx);
      if (!ctx.owner && (!sh || sh.age > HD.hostStale) && ctx.t > 4) { ctx.lose("HOST LEFT"); return; }
      if (!sh) { ctx.hud("waiting for the host"); return; }
      D.cap = sh.cap;
      if (sh.lost) { flash("POSITION LOST", "#ff6b5c", 2.6); ctx.lose("POSITION LOST"); return; }
      if (sh.w !== D.lastW || sh.st !== D.lastSt) {   // the host moved on: a breather, a new wave
        if (sh.st === "rest" && D.lastSt === "wave") { breather(); flash(`WAVE ${D.lastW} HELD · BREATHER`, "#9fe870", 2.2); }
        D.lastW = sh.w; D.lastSt = sh.st;
      }
      const done = Math.max(0, sh.st === "wave" ? sh.w - 1 : sh.w);
      const kills = myKills(ctx), score = Math.min(done, endless ? 999 : HD.waves.length) * HD.waveScore + kills * HD.killScore;
      ctx.setScore(score); ctx.setExtra(`W${sh.w} · ${kills}K`);
      if (sh.won) { const s = HD.waves.length * HD.waveScore + kills * HD.killScore; ctx.setScore(s); flash("YOU HELD THE LINE", "#ffd34d", 2.6); ctx.finish(s); return; }
      pickups();
      holdObj(ctx, sh, endless);   // 40.6
      // stay in the area
      const [cx, cz] = center(), mp = myPos(), out = Math.hypot(mp.x - cx, mp.z - cz) > HD.outR;
      D.outT = out ? D.outT + dt : 0;
      if (D.outT > HD.outT) { ctx.lose("LEFT THE POSITION"); return; }
      const tm = actFmt(ctx.t - D.t0);
      const top = sh.st === "wave" ? `WAVE ${sh.w}${endless ? "" : "/" + HD.waves.length} · ${sh.left} enemies left` : sh.st === "prep" ? `get ready · wave 1 in ${Math.ceil(sh.t)}s` : `breather · wave ${sh.w + 1} in ${Math.ceil(sh.t)}s`;
      const hold = sh.cap > 0.01 ? ` · <b style="color:${sh.cap > 0.6 ? "#ff6b5c" : "#ffb347"}">HOLD ${bar(sh.cap)} ${Math.round(sh.cap * 100)}%</b>` : " · HOLD secure";
      ctx.hud(`${top}${hold} · ${kills} kills · ${tm}${out ? ` · <b style="color:#ff6b5c">BACK TO THE FORT ${Math.ceil(HD.outT - D.outT)}s</b>` : ""}`);
    },
    hostNet(ctx) {
      const D = ctx.data;
      if (!D.S) return null;
      const k = Object.entries(D.S.byKills).filter(([id]) => id !== "world").map(([id, n]) => [id === "me" ? ctx.me : id, n]);
      return { w: D.w, st: D.st, t: Math.round(D.t * 10) / 10, l: livingEnemies(D.S) + D.toSpawn, v: D.won ? 1 : 0, c: Math.round(D.cap * 100) / 100, x: D.lost ? 1 : 0, k, e: squadNet(D.S) };
    },
    onDirect(m) { if (m.k === "mg") mgHurt(m); },
    // crew-mg: the leader's game left the run: this game holds the fort from the old host's last state (the wave, the
    // breather's clock, the hold bar, what's left to come); the enemies still standing come back where they were
    adoptHost(ctx, d) {
      if (!d || typeof d !== "object") return;
      const D = ctx.data;
      if (D.S) { endSquad(D.S); D.S = null; }
      clearHostEnemies();
      hostStart(ctx);
      const rows = Array.isArray(d.e) ? d.e : [];
      const back = adoptSquad(D.S, rows).length;
      D.w = d.w | 0; D.st = typeof d.st === "string" ? d.st : "prep"; D.t = Number(d.t) || 0; D.cap = Number(d.c) || 0;
      D.toSpawn = Math.max(0, (d.l | 0) - back); D.spawned = Math.max(1, back); D.won = !!d.v; D.lost = !!d.x; D.over = D.won || D.lost;
    },
    yieldHost(ctx) { const D = ctx.data; if (D.S) { endSquad(D.S); D.S = null; } clearHostEnemies(); },   // crew-mg2: a returning old host gives its enemies back
    result: (ctx) => ctx.done === 1,
    // 37.5: the job's loot: the waves held (a win holds them all); the server caps and checks it
    missionLoot: (ctx) => { const sh = shared(ctx); return sh && sh.won ? HD.waves.length * JOB_LOOT.holdout.perWave : 0; },
    winText: "YOU HELD THE LINE",
    finishText: "HELD",
    onEnd(ctx) { stopAll(ctx); },
    cleanup(ctx) { stopAll(ctx); },
  });
}
function stopAll(ctx) {
  const D = ctx.data;
  if (D.S) { endSquad(D.S); D.S = null; }
  if (Y) { for (const c of Y.cols) c.off = true; Y.group.visible = false; }
  clearHostEnemies();
}
HOLDOUT = makeDef(false);
HOLDOUT_ENDLESS = makeDef(true);
const isMine = (d) => d === HOLDOUT || d === HOLDOUT_ENDLESS;

// the host keeps the fort going even while they're out (their friends fight on); everyone sees the compound
let flick = 0;
onActivityTick((dt, now, myDef, myPhase) => {
  if (!isMine(myDef)) return;
  const live = myPhase === "count" || myPhase === "run";
  const c = actCur(), ctx = c && c.ctx;
  if (!ctx) return;
  if (Y) {
    Y.group.visible = live;
    if (live) {   // lights that buzz now and then; pickups that turn; the ring and the flag show the hold
      flick -= dt;
      if (flick <= 0) { flick = 0.1 + Math.random() * 0.6; for (const l of Y.lamps) l.material.emissiveIntensity = Math.random() < 0.06 ? 0.3 : 1.2 + Math.random() * 0.3; }
      for (const k of Y.pk) { k.m.visible = k.on; k.m.rotation.y += dt * 1.5; }
      const cap = ctx.data.cap || 0;
      Y.ringMat.color.setHex(cap > 0.01 ? (cap > 0.6 ? 0xff5040 : 0xffa040) : 0x5ad1ff);
      Y.ringMat.opacity = 0.45 + (cap > 0.01 ? 0.3 * Math.abs(Math.sin(now * 6)) : 0);
      Y.flag.position.y = 6.2 - cap * 4.6;
    }
  }
  if (ctx.owner && myPhase === "run" && ctx.data.S) hostTick(dt, ctx);
});
// a member: the host's enemies, drawn and shootable
onActivityNetTick((dt) => {
  const c = actCur(), ctx = c && c.ctx;
  const mine = c && isMine(c.def) && (c.phase === "count" || c.phase === "run") && ctx && !ctx.owner;
  if (!mine) { if (c && isMine(c.def) && hostRigCount()) clearHostEnemies(); return; }
  const h = ctx.host();
  if (h && h.d && h.d.e) showHostEnemies(h.d.e, h.p);
  stepHostEnemies(dt);
});
}

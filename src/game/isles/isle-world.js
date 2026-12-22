// Online plan 41.2-41.5 in the live world (lane A-islands): Gull Rock and the wreck, Coral Key, Kingfisher Island, the
// Saltpan Rig and the Anchorage, placed at docs/handoff/sea.md's spots on the bigger sea (41.1).
//
//  - The ground: each island raises the far sea's bed under it (sea-far.js SEA_BED hooks, pure functions registered at
//    load: no mesh, no random number). terrainAt() there is the island's own height, so landHeightAt(), waterAt(),
//    swimming (you wade out on a beach; a rock face stops you), boats (they ground on the shore) and the maps all see
//    the island. Gull Rock's rock is its box tops (the cave stays open water), with a stair up from the dock; Coral Key
//    is its sand mound, terrace and villa rise; Kingfisher Island its beach, mid terrace and mansion plateau, with the
//    vault's floor 8 m under the mansion. The wreck lies in a scour in the bed.
//  - The meshes: built lazily (stepIsles, once a frame from 35-step.js), one place a frame, when the camera comes within
//    BUILD m of its edge; disposed past BUILD + DROP. Each module's own near/far switch (far-lod.js, 300 m from the
//    centre) shows the detailed place near and the simple far shape further out; the whole place is hidden once it is
//    beyond the fog. Built with Math.random swapped for a local generator: three.js takes every new mesh's id from
//    Math.random, which the seeded checks share (sea.md "a trap for the islands"), so building an island here never
//    moves anyone else's random numbers. Static meshes are merged by material (one draw call each).
//  - Solid only near: colliders (buildings, walls, towers, the lighthouse, the rig) and decks (the cave roof, the tower
//    platforms, the vault's ceiling, the rig's decks) are made the first time a place is built and switched off past
//    SOLID m from its edge (or while a job holds the place: isleForce).
//  - Kingfisher's ladders: stand at a tower's foot (or on its platform's corner) for a moment and you go up (down);
//    the same at the vault stairs by the mansion's east side (down to the vault, and back up).
//  - Maps: drawIslesMap (32-maps.js drawSeaBack: the minimap and the full map), drawIslesLabels (the full map).
// Nothing spawns here: no boats or traffic come with the places (the jobs bring their own); Kingfisher's guards are
// guard-live.js's (41.6: near it in free roam, the job's own watch during a run).
// Gate: npm run check:isleworld.   Handoff: docs/handoff/isle-world.md.
import * as THREE from "three";
import { BufferGeometryUtils } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { camera, scene } from "../00-scene.js";
import { addCollider, colliders, lastCollider } from "../01-city-layout.js";
import { DECKS, addShapedDeck } from "../decks.js";
import { NEWMAP } from "../map-mode.js";
import { SEA_Y } from "../world-plan.js";
import { SEA_BED } from "../sea-far.js";
import { car } from "../04-vehicles.js";
import { player, session } from "../05-player.js";
import { GULL_ROCK_SPEC, buildGullRock } from "./gull-rock.js";
import { WRECK_SPEC, buildWreck } from "./wreck.js";
import { CORAL_KEY_SPEC, CORAL_KEY_PROPERTY_ENTRY, buildCoralKey } from "./coral-key.js";
import { KINGFISHER_SPEC, buildKingfisherIsland } from "./kingfisher.js";
import { SALTPAN_RIG_SPEC, buildSaltpanRig } from "./saltpan-rig.js";
import { ANCHORAGE_SPEC, createAnchorageManager } from "./anchorage.js";

export const ISLE = { BUILD: 600, DROP: 150, SOLID: 120, LADDER_R: 1.6, LADDER_SEC: 0.9, FOG_PAD: 40 };
const sstep = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);
// blend from height h (at d = 0) down to the bed (at d = w), never under the bed
const skirt = (bed, h, d, w) => Math.max(bed, h + (bed - h) * sstep(d / w));

// ---------------------------------------------------------------- the ground (pure; registered on SEA_BED at load)
const GC = GULL_ROCK_SPEC.defaultCenter, WC = WRECK_SPEC.defaultCenter, CC = CORAL_KEY_SPEC.defaultCenter, KC = KINGFISHER_SPEC.defaultCenter;
// Gull Rock's rock masses (gull-rock.js boxes): local x0, x1, z0, z1 and the top over the sea; the cave (x -10..10,
// z -8..6 and the tunnel x -4.5..4.5 out to z 32) is under none of them
const GR_ROCK = [[-28, -10, -18, 18, 8.5], [10, 28, -18, 18, 7.5], [-20, -4.5, 6, 26, 6.5], [4.5, 20, 6, 26, 6.5], [-20, 20, -28, -8, 11],
  [-30, -27.5, -10, 12, 1.8], [27.5, 30, -14, -6, 1.4], [27.5, 30, 4, 14, 1.5], [-12, 12, -30, -27.5, 2.2]];
export const GR_STAIR = { x0: 28, x1: 30.6, z0: -18.5, z1: -4.5, lo: 1.1, hi: 7.5 };   // from the dock (z -4.5) up to the east rock
export function gullGround(x, z, bed) {
  const lx = x - GC.x, lz = z - GC.z;
  if (lx < -75 || lx > 80 || lz < -75 || lz > 75) return bed;
  const S = GR_STAIR;
  if (lx >= S.x0 && lx <= S.x1 && lz >= S.z0 && lz <= S.z1) return Math.max(bed, SEA_Y + S.lo + (S.hi - S.lo) * clamp01((S.z1 - lz) / (S.z1 - S.z0 - 0.5)));
  let top = -Infinity, dmin = Infinity;
  for (const b of GR_ROCK) {
    const dx = Math.max(b[0] - lx, 0, lx - b[1]), dz = Math.max(b[2] - lz, 0, lz - b[3]);
    if (dx === 0 && dz === 0) { if (b[4] > top) top = b[4]; } else { const d = Math.hypot(dx, dz); if (d < dmin) dmin = d; }
  }
  if (top > -Infinity) return Math.max(bed, SEA_Y + top);
  return skirt(bed, SEA_Y - 5, dmin, 30);   // the rock's foot 5 m down (the cave's floor), then the bed
}
// the wreck rests in a scour: under its hull the bed is the strongroom's floor
const WRECK_Y = SEA_Y - WRECK_SPEC.depth;
export function wreckGround(x, z, bed) {
  const lx = x - WC.x, lz = z - WC.z;
  if (lx < -23 || lx > 23 || lz < -6.5 || lz > 6.5) return bed;
  return Math.min(bed, WRECK_Y - 3.02);
}
// Coral Key (coral-key.js, heights over the sea): the sand mound (flat to r 74, down to 1.2 m under the sea at 86),
// the resort terrace round (6, 6), the villa's rise round (-40, 12); off the beach the bed falls away over 64 m
export function coralGround(x, z, bed) {
  const lx = x - CC.x, lz = z - CC.z, r = Math.hypot(lx, lz);
  if (r > 152) return bed;
  if (r > 86) return skirt(bed, SEA_Y - 1.2, r - 86, 64);
  let h = r <= 74 ? 1.6 : 1.6 - (2.8 * (r - 74)) / 12;
  const rt = Math.hypot(lx - 6, lz - 6), rv = Math.hypot(lx + 40, lz - 12);
  if (rt <= 68) h = Math.max(h, rt <= 58 ? 2.1 : 2.1 - (1.2 * (rt - 58)) / 10);
  if (rv <= 34) h = Math.max(h, rv <= 26 ? 3.0 : 3.0 - (1.8 * (rv - 26)) / 8);
  return Math.max(bed, SEA_Y + h);
}
// Kingfisher Island (kingfisher.js, world heights): beach 0 to r 169, mid terrace 5.5 (r 70-114), the plateau 11 (r 58),
// the beach's edge a short drop into wading water; the vault's floor (3.0) under the mansion; the ramp up to the plateau
export const KF = { beach: 0, mid: 5.5, top: 11, vaultY: 3.0, vault: { x0: -11, x1: 11, z0: -16, z1: 0 }, ceil: 8.2 };
export function kingGround(x, z, bed) {
  const lx = x - KC.x, lz = z - KC.z, r = Math.hypot(lx, lz);
  if (r > 252) return bed;
  if (r > 171) return skirt(bed, -3.0, r - 171, 80);
  let h = r <= 58 ? KF.top : r <= 70 ? KF.top - (5.5 * (r - 58)) / 12 : r <= 114 ? KF.mid : r <= 134 ? KF.mid - (5.5 * (r - 114)) / 20 : r <= 169 ? KF.beach : (-3 * (r - 169)) / 2;
  const V = KF.vault;
  if (lx >= V.x0 && lx <= V.x1 && lz >= V.z0 && lz <= V.z1) h = KF.vaultY;
  else if (Math.abs(lx) <= 5 && lz >= 39 && lz <= 65) h = Math.max(h, KF.top - (5.5 * (lz - 39)) / 26);
  return Math.max(bed, h);
}
// (registered at load; again from the step should a module cycle ever evaluate this file before sea-far.js)
export function registerIsleGround() { for (const f of [gullGround, wreckGround, coralGround, kingGround]) if (!SEA_BED.includes(f)) SEA_BED.push(f); }
try { registerIsleGround(); } catch { /* sea-far.js not evaluated yet: the first step registers them */ }

// ---------------------------------------------------------------- building without touching the shared random numbers
let isoN = 0;
export function isolated(fn) {
  const real = Math.random;
  let s = (0x2545f491 + ++isoN * 0x9e3779b9) >>> 0;
  Math.random = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  try { return fn(); } finally { Math.random = real; }
}
// merge a group's static opaque meshes by material (keep: meshes left alone, e.g. searchlights that switch on and off)
export function mergeStatic(group, keep = new Set()) {
  if (!group) return 0;
  group.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert(), bins = new Map(), drop = [];
  group.traverse((o) => {
    if (!o.isMesh || o === group || keep.has(o) || o.isInstancedMesh || Array.isArray(o.material) || o.material.transparent) return;
    for (let p = o.parent; p && p !== group; p = p.parent) if (keep.has(p)) return;
    const g = o.geometry.index ? o.geometry : null;
    if (!g || !g.attributes.normal || !g.attributes.uv) return;
    const m = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld), c = g.clone().applyMatrix4(m);
    for (const k of Object.keys(c.attributes)) if (k !== "position" && k !== "normal" && k !== "uv") c.deleteAttribute(k);
    if (!bins.has(o.material)) bins.set(o.material, []);
    bins.get(o.material).push(c);
    drop.push(o);
  });
  for (const o of drop) { o.parent.remove(o); o.geometry.dispose(); }
  let n = 0;
  for (const [mat, list] of bins) {
    const g = list.length > 1 ? BufferGeometryUtils.mergeBufferGeometries(list) : list[0];
    if (list.length > 1) for (const q of list) q.dispose();
    if (!g) continue;
    const mesh = new THREE.Mesh(g, mat);
    mesh.name = "isle-merged"; mesh.matrixAutoUpdate = false;
    group.add(mesh); n++;
  }
  return n;
}

// ---------------------------------------------------------------- the places
const KP = KINGFISHER_SPEC.pois;
const kw = (lx, y, lz) => ({ x: KC.x + lx, y, z: KC.z + lz });
// Kingfisher's ladders: [a, b] both ways. Towers: from the foot (4.2 m toward the island's middle) to the platform's
// corner on that side; the vault: from the mansion's east side down to the vault's floor
const towerDeckY = (t) => t.y + t.height + 0.225;
export const KF_LADDERS = [
  ...KP.guardTowers.map((t) => { const d = Math.hypot(t.x, t.z), ux = -t.x / d, uz = -t.z / d; return { id: t.id, a: kw(t.x + ux * 4.2, t.y, t.z + uz * 4.2), b: kw(t.x + ux * 2, towerDeckY(t), t.z + uz * 2), up: "UP THE TOWER", down: "DOWN THE TOWER" }; }),
  { id: "vault", a: kw(22.5, KF.top, -20), b: kw(9, KF.vaultY, -3), up: "UP THE VAULT STAIRS", down: "DOWN TO THE VAULT" },   // (the mansion x -21..21, z -21..5; its east wing x 21..29, z -15..3)
];
// the world spots the Kingfisher job and 41.8 use (world x, y, z)
export function kingPt(name) {
  const V = KP.vault, gen = KP.generator, rm = KP.radioMast, vb = KP.vaultBreakerOutside, vp = KP.vaultPanelInside, hp = KP.helipad;
  switch (name) {
    case "center": return { x: KC.x, y: SEA_Y, z: KC.z };
    case "generator": return kw(gen.x, gen.y, gen.z + gen.d / 2 + 1.8);          // the shack's south door
    case "radioMast": return kw(rm.x - 6, rm.y, rm.z + 2 + rm.shackD / 2 + 1.6);   // the radio shack's door
    case "breaker": return kw(vb.x, vb.y, vb.z + 1.2);
    case "panel": return kw(vp.x + 1.2, vp.y, vp.z);
    case "plinth": return kw(V.x - 6.8, V.y, V.z - 2.5 + 2.2);
    case "vaultTop": return KF_LADDERS[KF_LADDERS.length - 1].a;
    case "vaultIn": return KF_LADDERS[KF_LADDERS.length - 1].b;
    case "helipad": return kw(hp.x, hp.y + 0.9, hp.z);
    case "berth": { const d = KP.docks[0]; return kw(d.x - d.len / 2 - 6, SEA_Y, d.z); }    // the quiet berth's outer end, in the water
    case "berthDeck": { const d = KP.docks[0]; return kw(d.x - d.len / 2 + 3, d.y + 0.45, d.z); }
    default: {
      const t = KP.guardTowers.find((q) => q.id === name);
      if (t) return kw(t.x, towerDeckY(t), t.z);
      return null;
    }
  }
}

// each place: id, centre, radius (its edge), how it's built, its colliders and decks (made once), its own LOD call
const SITES = [
  { id: "gull-rock", name: "GULL ROCK", c: GC, r: 42, build: (host) => buildGullRock(host, { seaY: SEA_Y }) },
  { id: "wreck", name: "THE WRECK", c: WC, r: 24, under: true, build: (host) => buildWreck(host, { seaY: SEA_Y }) },
  { id: "coral-key", name: "CORAL KEY", c: CC, r: 90, build: (host) => buildCoralKey(host, { seaY: SEA_Y }) },
  { id: "kingfisher", name: "KINGFISHER ISLAND", c: KC, r: 175, build: (host) => buildKingfisherIsland(host) },
  { id: "saltpan-rig", name: "SALTPAN RIG", c: SALTPAN_RIG_SPEC.defaultCenter, r: 45, build: (host) => buildSaltpanRig(host) },
  { id: "anchorage", name: "THE ANCHORAGE", c: ANCHORAGE_SPEC.defaultCenter, r: 130, build: (host) => createAnchorageManager(host) },
].map((s) => ({ ...s, obj: null, host: null, cols: [], decks: [], made: false, solid: false, force: 0, state: {}, builds: 0 }));
export const ISLE_SITES = SITES;
// how far each island's ground reaches (its SEA_BED hook raises the bed within this of its centre): the checks of the
// open sea leave these out
export const ISLE_REACH = Object.freeze([{ id: "gull-rock", c: GC, r: 112 }, { id: "coral-key", c: CC, r: 152 }, { id: "kingfisher", c: KC, r: 252 }]);
export const isleReachAt = (x, z, pad = 0) => ISLE_REACH.find((q) => Math.hypot(x - q.c.x, z - q.c.z) < q.r + pad) || null;
export const isleSite = (id) => SITES.find((s) => s.id === id) || null;

function col(s, x0, x1, z0, z1, y0, h, tag) {
  addCollider(x0, x1, z0, z1, h, y0);
  const c = lastCollider;
  c.off = true; c.isle = s.id; if (tag) c.seaJob = tag;
  s.cols.push(c);
  return c;
}
// a flat deck that is there only while the place is solid (under: how thick the solid under its surface is)
function deck(s, x0, z0, x1, z1, y, under = 0.45, inside = null) {
  const fn = (x, z) => (s.solid && x >= x0 && x <= x1 && z >= z0 && z <= z1 && (!inside || inside(x, z)) ? y : -Infinity);
  const d = addShapedDeck([x0, z0, x1, z1], y - under, y, fn, () => y - under);
  d.isle = s.id; d.def = [x0, z0, x1, z1, y, under, fn];
  s.decks.push(d);
  return d;
}
// the colliders and decks of a place, from its first build (positions never change)
function makeSolid(s) {
  const B = s.obj;
  if (s.id === "gull-rock") {
    const t = B.colliders.find((c) => c.tag === "lighthouse-tower");
    if (t) col(s, t.x0, t.x1, t.z0, t.z1, t.y0, t.y1);
    const dk = B.colliders.find((c) => c.tag === "smugglers-dock-deck");
    if (dk) col(s, dk.x0, dk.x1, dk.z0, dk.z1, dk.y0, dk.y1);   // stand on it; climb onto it from the water (SPACE)
    // the cave's roof: walkable on top (9 m up), the swimmers under it
    deck(s, GC.x - 10.5, GC.z - 8.5, GC.x + 10.5, GC.z + 25.5, SEA_Y + 9, 4.8);
  } else if (s.id === "wreck") {
    // the hull's walls (the strongroom's ceiling and the door's lintel are left out: they'd push a diver out of the room)
    for (const c of B.colliders) if (c.tag !== "strongroom-ceiling" && c.tag !== "strongroom-stbd-lintel") col(s, c.x0, c.x1, c.z0, c.z1, c.y0, c.y1);
  } else if (s.id === "coral-key") {
    for (const c of B.colliders) if (c.kind !== "ground") col(s, c.x0, c.x1, c.z0, c.z1, c.y0, c.y1);
  } else if (s.id === "kingfisher") {
    const towers = new Set(KP.guardTowers.map((t) => t.id));
    for (const c of B.colliders) if (!towers.has(c.id)) col(s, c.x0, c.x1, c.z0, c.z1, c.y0, c.h);
    for (const t of KP.guardTowers) {   // the legs (solid up to the platform), the platform (a deck you stand on)
      const x = KC.x + t.x, z = KC.z + t.z, top = towerDeckY(t);
      col(s, x - 2.5, x + 2.5, z - 2.5, z + 2.5, t.y, top - 0.6);
      deck(s, x - 3, z - 3, x + 3, z + 3, top, 0.45);
    }
    // the vault: walls round its floor (under the mansion), the bulkhead, its ceiling (the camera stays under it)
    const V = KF.vault, x0 = KC.x + V.x0, x1 = KC.x + V.x1, z0 = KC.z + V.z0, z1 = KC.z + V.z1, y0 = KF.vaultY - 0.1, h = KF.top - 0.6;
    col(s, x0 - 0.8, x0, z0, z1, y0, h); col(s, x1, x1 + 0.8, z0, z1, y0, h);
    col(s, x0, x1, z0 - 0.8, z0, y0, h); col(s, x0, x1, z1, z1 + 0.8, y0, h);
    col(s, KC.x - 1.8, KC.x - 1.2, KC.z - 10.1, KC.z - 5.9, y0, KF.ceil);
    deck(s, x0, z0, x1, z1, KF.top, KF.top - KF.ceil);
  } else if (s.id === "saltpan-rig") {
    // (as 41.10's run had it: its slabs are decks, the rest colliders; tagged for the Saltpan Rig job's checks)
    for (const c of B.colliders) {
      if (c.kind === "deck") deck(s, c.x0, c.z0, c.x1, c.z1, c.h, c.h - c.y0);
      else col(s, c.x0, c.x1, c.z0, c.z1, c.y0, c.kind === "leg" ? c.h - 0.3 : c.h, "rig");
    }
  }
  s.made = true;
}
// a rebuilt map drops the colliders and decks added after it: put ours back (same objects, so the switches keep working)
function keepIn(s) {
  for (const c of s.cols) if (!colliders.includes(c)) {
    addCollider(c.x0, c.x1, c.z0, c.z1, c.h, c.y0);
    const n = lastCollider;
    colliders.splice(colliders.indexOf(n), 1, c);
  }
  s.decks.forEach((d, i) => {
    if (DECKS.includes(d)) return;
    const [x0, z0, x1, z1, y, under, fn] = d.def, n = addShapedDeck([x0, z0, x1, z1], y - under, y, fn, () => y - under);
    n.isle = s.id; n.def = d.def; s.decks[i] = n;
  });
}
function setSolid(s, on) {
  if (on && !s.made) return;
  s.solid = !!on;
  if (s.made) keepIn(s);
  for (const c of s.cols) c.off = !on;
}
function buildSite(s) {
  let host = null;
  const obj = isolated(() => {
    host = new THREE.Group();
    host.name = "isle-" + s.id;
    const B = s.build(host);
    // merged static meshes: the far shapes and the near places (Kingfisher's searchlights stay their own)
    const keep = new Set(), near = B.nearGroup, far = B.farGroup;
    if (near && near.userData && near.userData.searchlights) for (const m of near.userData.searchlights) keep.add(m);
    if (s.id !== "anchorage") { mergeStatic(near, keep); mergeStatic(far); }
    return B;
  });
  scene.add(host);
  s.obj = obj; s.host = host; s.builds++;
  if (!s.made) makeSolid(s);
  return obj;
}
function dropSite(s) {
  if (!s.obj) return;
  if (s.id === "anchorage" && s.obj.getActiveVessels().length) return;   // (a ship's run holds it)
  try { s.obj.dispose(); } catch { /* already gone */ }
  if (s.host && s.host.parent) s.host.parent.remove(s.host);
  s.host.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
  s.obj = null; s.host = null;
}
// the module's own near / far switch (from the viewer's x, z)
function lod(s, x, z) {
  const B = s.obj;
  if (!B) return "";
  if (B.lod && typeof B.lod.update === "function") return B.lod.update(x, z, { heistActive: !!s.force });
  if (typeof B.updateLod === "function") { const r = B.updateLod(x, z, { heistActive: !!s.force, blackout: !!s.state.blackout }); return typeof r === "string" ? r : r && r.mode; }
  return "near";
}

// ---------------------------------------------------------------- the step (35-step.js, every frame)
let builtAt = -1, frame = 0;
const viewPos = { x: 0, z: 0 };
// the local player: where (on foot or in a vehicle), and a move for the ladders
const ME = { x: 0, y: 0, z: 0, foot: false, swim: false, air: false, move: null };
function moveMe(x, y, z) {
  player.air = null; player.down = 0; player.tumble = null; player.vel.set(0, 0, 0);
  player.pos.set(x, y, z); player.tilt = 0;
  if (player.rig) { player.rig.g.position.copy(player.pos); player.rig.g.rotation.set(0, player.heading, 0, "YXZ"); }
}
function who() {
  if (!player || !session) return null;
  const drive = session.mode === "drive" && car, p = drive ? car.pos : player.pos;
  if (!p) return null;
  ME.x = p.x; ME.y = p.y; ME.z = p.z; ME.foot = session.mode === "foot"; ME.swim = !!player.swim; ME.air = !!player.air; ME.move = moveMe;
  return ME;
}
export const LADDER = { t: 0, lockAt: null, hint: "" };
export function stepIsles(dt = 1 / 60, P = null) {
  if (!NEWMAP || !scene) return;
  if (frame === 0) registerIsleGround();
  frame++;
  const cam = camera ? camera.position : null, me = P || (who ? who() : null);
  const vx = cam ? cam.x : me ? me.x : 0, vz = cam ? cam.z : me ? me.z : 0;
  viewPos.x = vx; viewPos.z = vz;
  const fogFar = scene.fog ? scene.fog.far : 540;
  for (const s of SITES) {
    const de = Math.hypot(vx - s.c.x, vz - s.c.z) - s.r;
    const meD = me ? Math.hypot(me.x - s.c.x, me.z - s.c.z) - s.r : de;
    const want = Math.min(de, meD) < ISLE.BUILD || s.force > 0;
    if (want && !s.obj && builtAt !== frame) { builtAt = frame; buildSite(s); }
    else if (!want && s.obj && Math.min(de, meD) > ISLE.BUILD + ISLE.DROP) dropSite(s);
    if (s.obj) {
      lod(s, vx, vz);
      // past the fog it draws as nothing: hide it (the wreck only near, or under the water)
      s.host.visible = s.force > 0 || (s.under ? de < 330 : de < fogFar + ISLE.FOG_PAD);
    }
    const solid = s.force > 0 || meD < ISLE.SOLID;
    if (solid !== s.solid && (s.made || !solid)) setSolid(s, solid);
  }
  if (me) ladders(dt, me);
}
// Kingfisher's ladders for the local player on foot (the tower platforms and the vault): stand at one end for a moment
// and you're taken to the other; the end you arrive at doesn't send you back until you've stepped off it
function ladders(dt, me) {
  const s = isleSite("kingfisher");
  LADDER.hint = "";
  if (!s.solid || !me.foot || me.swim || me.air) { LADDER.t = 0; return; }
  const at = (p) => Math.hypot(me.x - p.x, me.z - p.z) < ISLE.LADDER_R && Math.abs(me.y - p.y) < 1.2;
  if (LADDER.lockAt && !at(LADDER.lockAt)) LADDER.lockAt = null;
  let to = null, hint = "";
  for (const L of KF_LADDERS) for (const [p, q] of [[L.a, L.b], [L.b, L.a]]) if (p !== LADDER.lockAt && at(p)) { to = q; hint = q.y > p.y ? L.up : L.down; }
  if (!to) { LADDER.t = 0; return; }
  LADDER.t += dt; LADDER.hint = hint;
  if (LADDER.t >= ISLE.LADDER_SEC && me.move) { LADDER.t = 0; LADDER.lockAt = to; me.move(to.x, to.y, to.z); }
}

// ---------------------------------------------------------------- for the jobs (missions/sea-jobs.js) and 41.8
// hold a place (built, shown and solid wherever you are) while a job's run needs it; let go when it ends
export function isleForce(id, on) {
  const s = isleSite(id);
  if (!s) return null;
  s.force = Math.max(0, s.force + (on ? 1 : -1));
  if (s.force > 0) { if (!s.obj) buildSite(s); s.host.visible = true; setSolid(s, true); }
  else if (s.solid) setSolid(s, false);   // (the next step puts it back if a player is near)
  return s.obj;
}
export const isleSet = (id, st) => { const s = isleSite(id); if (s) Object.assign(s.state, st); };
export const isleObj = (id) => { const s = isleSite(id); return s ? s.obj : null; };
// the Anchorage's manager (the buoys; the ships while their run is on), built on first use
export function isleAnchorage() { const s = isleSite("anchorage"); if (!s.obj) buildSite(s); return s.obj; }
// Coral Key's villa door (property-data.js places the home there)
export const CORAL_VILLA_DOOR = Object.freeze({ x: CORAL_KEY_PROPERTY_ENTRY.doorPos.x, z: CORAL_KEY_PROPERTY_ENTRY.doorPos.z, h: Math.PI / 2 });
// 41.6: the boat berths out at the islands that owned boats can be called to (owned-craft.js callAnchors): Coral Key's
// landing (the villa's dock: off its north end, in the deep water, bow out to sea)
const CK_DOCK = CORAL_KEY_SPEC.pois.dock;
export const ISLE_BERTHS = Object.freeze([
  Object.freeze({ id: "coral-key", name: "CORAL KEY LANDING", x: CC.x + CK_DOCK.x + CK_DOCK.w / 2 - 1, z: CC.z + CK_DOCK.z - CK_DOCK.d / 2 - 8, h: Math.PI }),
]);

// ---------------------------------------------------------------- the maps (no meshes: canvas shapes)
const MAP_COL = { sand: "#b8a57a", grass: "#5f7d4a", rock: "#707478", deck: "#8a8f96", wreck: "rgba(230,200,140,0.55)", buoy: "#ffd166" };
function circle(g, X, Y, x, z, r, fill) {
  const s = Math.abs(X(1) - X(0)), R = Math.max(1.2, r * s);
  g.fillStyle = fill;
  if (typeof g.arc !== "function") { g.fillRect(X(x) - R, Y(z) - R, R * 2, R * 2); return; }   // (a bare test canvas)
  g.beginPath(); g.arc(X(x), Y(z), R, 0, Math.PI * 2); g.fill();
}
function rect(g, X, Y, x0, x1, z0, z1, fill) {
  const a = X(x0), b = X(x1), c = Y(z0), d = Y(z1);
  g.fillStyle = fill; g.fillRect(Math.min(a, b), Math.min(c, d), Math.max(1, Math.abs(b - a)), Math.max(1, Math.abs(d - c)));
}
// every place's shape on a map drawn with X(x) / Y(z) (world metres to pixels); called after the sea's box
export function drawIslesMap(g, X, Y) {
  if (!NEWMAP) return;
  // Kingfisher Island: beach, terrace, plateau
  circle(g, X, Y, KC.x, KC.z, 169, MAP_COL.sand); circle(g, X, Y, KC.x, KC.z, 124, MAP_COL.grass); circle(g, X, Y, KC.x, KC.z, 64, "#6d8f56");
  rect(g, X, Y, KC.x - 21, KC.x + 21, KC.z - 21, KC.z + 5, "#d8d0be");
  // Coral Key: sand, terrace, the villa's rise
  circle(g, X, Y, CC.x, CC.z, 84, MAP_COL.sand); circle(g, X, Y, CC.x + 6, CC.z + 6, 60, MAP_COL.grass); circle(g, X, Y, CC.x - 40, CC.z + 12, 28, "#6d8f56");
  // Gull Rock: its rock masses
  for (const b of GR_ROCK) rect(g, X, Y, GC.x + b[0], GC.x + b[1], GC.z + b[2], GC.z + b[3], MAP_COL.rock);
  circle(g, X, Y, GC.x, GC.z - 18, 3.5, "#f4f2ec");
  // the wreck (under the water), the rig, the Anchorage's buoys
  g.save(); g.globalAlpha = 0.8; rect(g, X, Y, WC.x - 22, WC.x + 22, WC.z - 5.5, WC.z + 5.5, MAP_COL.wreck); g.restore();
  const R = SALTPAN_RIG_SPEC.defaultCenter;
  rect(g, X, Y, R.x - 40, R.x + 40, R.z - 40, R.z + 40, MAP_COL.deck);
  const A = ANCHORAGE_SPEC.defaultCenter;
  for (const m of ANCHORAGE_SPEC.moorings) circle(g, X, Y, A.x + m.offset.x, A.z + m.offset.z, 4, MAP_COL.buoy);
}
// the places' names (the full map)
export function drawIslesLabels(g, X, Y) {
  if (!NEWMAP) return;
  const s = Math.abs(X(1) - X(0));
  g.save();
  g.font = `bold ${Math.max(9, Math.min(13, 9 + s * 6))}px system-ui, sans-serif`; g.textAlign = "center";
  g.fillStyle = "rgba(235,244,255,0.85)"; g.strokeStyle = "rgba(10,20,35,0.7)"; g.lineWidth = 3;
  for (const S of SITES) { const y = Y(S.c.z + S.r) + 12 * Math.sign(Y(1) - Y(0) || 1); g.strokeText(S.name, X(S.c.x), y); g.fillText(S.name, X(S.c.x), y); }
  g.restore();
}

// (checks)
export const __isleTest = { SITES, GR_ROCK, buildSite, dropSite, setSolid, viewPos, ladders };

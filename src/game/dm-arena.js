// R12: CINDER YARD, the deathmatch arena (mg-deathmatch.js runs the match). A walled yard of 76 x 56 m on the open
// ground south-west of the Vista Ridge road. Everything solid in it is one box in ARENA_BOXES, and the mesh you see
// and the collider you hit are both made from that same box, so the hitboxes are exactly the shapes on screen
// (check:deathmatch compares them box by box, fires rays at every face and walks into them).
// The layout follows the classic three-lane arena pattern (no particular game's map): a middle lane and two side
// lanes split by rows of 3.5 m blocks with gaps to cut across, an upper walkway on those rows (stairs and crates up,
// bridges over the gaps, a centre tower with the sniper), so there are two floors, flanks and broken sight lines.
//   - perimeter walls 5 m (too tall to climb out), a gate on the east side that shuts while a match runs
//   - low cover 0.45 to 1.0 m, thin: vault it at a run (climb.js), or crouch behind it
//   - crates 1.2 m (mantle), stacked to 2.4 m (grab from the crate below); shipping containers 2.4 m
//   - two hollow sheds with a doorway, a window you can vault through and a roof you can reach from a crate
//   - 3 m walls that break the long sight lines; CC0 props (burnt wrecks, generators, barrels) with fitted hitboxes
//   - a glass spectator stand over the north wall for players who are out of the round
// The layout is the same turned half round (180 degrees) about the centre, so opposite spawns are fair.
// The arena stays in the world all the time; only the gate changes. Small trees that stood on the ground are taken
// out (their colliders off and their instances hidden) when the arena is built.
import * as THREE from "three";
import { yardAtlas, finishBox } from "./dm-finishes.js";
import { scene } from "./00-scene.js";
import * as CL from "./01-city-layout.js";
import { DM_PROPS } from "./models/dm-props.js";
import { addCollider, nearColliders } from "./01-city-layout.js";
import { groundHeightAt, ramps } from "./02-city-build.js";

export const DM = {
  cx: -258, cz: -263,   // centre (world): clear of the roads; flat but for gentle rises at the west edge and two corners (A-city: R13)
  hx: 38, hz: 28,       // half the yard's size: 76 x 56 m inside the walls
  wall: 5.0, thick: 0.6,
  gate: [14, 20],       // the gate's gap in the east wall (local z)
  stand: { x0: -8, x1: 8, z0: 28.6, z1: 32.6, top: 5.5, glass: 3.0 },   // spectator stand (local)
  start: [43, 17],      // the start pad, outside the east gate (its ring stays clear of the wall: you start from outside)
  deck: 3.5,            // the upper walkway (divider roofs, bridges, the centre tower)
};
// the two hollow sheds (local centre, and which way round: -1 is the half-turned copy)
export const SHEDS = [[-32, 3, 1], [32, -3, -1]];
// spawn points (local): the four corners at the two ends, each behind a crate stack, none in sight of another
// (check:deathmatch tests the lines). The first two fighters start at opposite ends, corner to corner, the other two
// at the other pair of corners (spawnFor in mg-deathmatch.js); sides swap every round
export const SPAWNS = [[-32, -24], [32, 24], [-32, 18], [32, -18]];
// pickups (local; y is the height they sit at): the sniper on top of the centre tower, armour up on the walkways,
// health at the far ends of the side lanes
export const PICKUPS = [
  { k: "sniper", x: 0, z: 0, y: 3.5 },
  { k: "health", x: -28, z: -15 }, { k: "health", x: 28, z: 15 },
  { k: "armor", x: -14, z: 11, y: 3.5 }, { k: "armor", x: 14, z: -11, y: 3.5 },
];

// ---------------------------------------------------------------- the boxes
// { x0, x1, z0, z1 (local), y0 (bottom above the ground), h (top above the ground), kind }
export const ARENA_BOXES = [];
const box = (x, z, w, d, h, kind, y0 = 0) => ARENA_BOXES.push({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, y0, h, kind });
const pair = (x, z, w, d, h, kind, y0 = 0) => { box(x, z, w, d, h, kind, y0); box(-x, -z, w, d, h, kind, y0); };

// ---------------------------------------------------------------- props (CC0 models, assets/models/CREDITS-deathmatch.md)
// A prop is a model fitted to a size (w across, h tall, l long; turned a quarter round when rot is set) and stands on
// boxes worked out from its own vertices, so the hitbox follows the shape: a wreck gets two (the body up to the highest
// point outside the cabin, then the cabin), a block-shaped prop one. Every vertex lies inside its boxes and every box
// face touches a vertex (check:deathmatch tests both), so you can't stand on air or shoot through metal.
const b64 = (s, T) => { const bin = atob(s), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new T(u.buffer); };
export const PROP_PLACES = [];   // { key, x, z, rot, size, pos (local, fitted), boxes: [indexes into ARENA_BOXES] }
function prop(key, x, z, rot, size, tiers, flip = 1) {
  const P = DM_PROPS[key], raw = b64(P.p, Float32Array), [w, h, l] = size, pos = new Float32Array(raw.length);
  for (let i = 0; i < raw.length; i += 3) {
    const u = flip * ((raw[i] - P.lo[0]) / (P.hi[0] - P.lo[0]) - 0.5) * w, y = (raw[i + 1] - P.lo[1]) / (P.hi[1] - P.lo[1]) * h;
    const v = flip * ((raw[i + 2] - P.lo[2]) / (P.hi[2] - P.lo[2]) - 0.5) * l;
    pos[i] = x + (rot ? v : u); pos[i + 1] = y; pos[i + 2] = z + (rot ? -u : v);
  }
  const bounds = (pick) => { const b = { x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9, y0: 1e9, h: -1e9 };
    for (let i = 0; i < pos.length; i += 3) if (pick(i)) { b.x0 = Math.min(b.x0, pos[i]); b.x1 = Math.max(b.x1, pos[i]); b.z0 = Math.min(b.z0, pos[i + 2]); b.z1 = Math.max(b.z1, pos[i + 2]); b.y0 = Math.min(b.y0, pos[i + 1]); b.h = Math.max(b.h, pos[i + 1]); }
    return b; };
  const r4 = (b) => { for (const k of ["x0", "x1", "z0", "z1", "y0", "h"]) b[k] = Math.round(b[k] * 1e4) / 1e4; return b; };
  const boxes = [];
  if (tiers === 2) {
    // the cabin: what stands above 60% of the height; the body: up to the highest point outside the cabin's length
    const cab = bounds((i) => pos[i + 1] > 0.6 * h), along = rot ? 0 : 2, c0 = rot ? cab.x0 : cab.z0, c1 = rot ? cab.x1 : cab.z1;
    let top = 0;
    for (let i = 0; i < pos.length; i += 3) if (pos[i + along] < c0 - 1e-4 || pos[i + along] > c1 + 1e-4) top = Math.max(top, pos[i + 1]);
    const body = bounds(() => true); body.h = top; body.y0 = 0;
    const upper = bounds((i) => pos[i + 1] > top); upper.y0 = top;
    boxes.push(r4(body), r4(upper));
  } else { const b = bounds(() => true); b.y0 = 0; boxes.push(r4(b)); }
  const ix = boxes.map((b) => ARENA_BOXES.push(Object.assign(b, { kind: "prop", prop: key })) - 1);
  PROP_PLACES.push({ key, x, z, rot, size, pos, boxes: ix });
}
// (the second of a pair is turned half round with the layout)
const propPair = (key, x, z, rot, size, tiers) => { prop(key, x, z, rot, size, tiers); prop(key, -x, -z, rot, size, tiers, -1); };
{
  const X = DM.hx, Z = DM.hz, T = DM.thick, W = DM.wall, U = DM.deck, [g0, g1] = DM.gate;
  // perimeter (corners overlap so there's no gap)
  box(0, -Z - T / 2, 2 * X + 2 * T, T, W, "wall");                       // south
  box(-X - T / 2, 0, T, 2 * Z, W, "wall");                                // west
  box(X + T / 2, (g0 - Z) / 2, T, g0 + Z, W, "wall");                    // east, south of the gate
  box(X + T / 2, (g1 + Z) / 2, T, Z - g1, W, "wall");                    // east, north of the gate
  box(0, Z + T / 2, 2 * X + 2 * T, T, W, "wall");                       // north
  // THREE LANES along the long (x) side: a middle lane (z -9..9) and two side lanes, split by rows of 3.5 m blocks
  // (z 9..13 and -13..-9) with gaps between them to cut across. The blocks' roofs and the bridges over two of the gaps
  // make an upper walkway along each row, with a waist-high parapet on the middle-lane edge to shoot over.
  const rowN = [[-30, -18], [-10, -3.5], [-.5, 2], [10, 22]];
  for (const [a, b] of rowN) pair((a + b) / 2, 11, b - a, 4, U, "block");
  // A drive-through loading bay beneath each middle warehouse.
  pair(-2, 11, 3, 4, U, "bridge", 2.75);
  for (const [a, b] of [[-18, -10], [2, 10]]) pair((a + b) / 2, 11, b - a, 2, U, "bridge", U - 0.3);
  for (const [a, b] of [[-28, -23], [-21.5, -18.5], [-9, -3.5], [10.5, 14]]) pair((a + b) / 2, 9.15, b - a, 0.3, U + 0.9, "parapet", U);
  // the way up: a stair from each side lane (rising toward +x along the block's back) and one from the middle lane
  // (rising toward -x along its front), 10 steps of 0.35 m (walk up them); crates at two block ends (mantle, then grab)
  const stair = (xs, dir, z0, z1) => { for (let k = 1; k <= 10; k++) { const a = xs + dir * 0.5 * (k - 1); pair(a + dir * 0.25, (z0 + z1) / 2, 0.5, z1 - z0, 0.35 * k, "step"); } };
  stair(-24.5, 1, 13, 14.6);
  stair(19.5, -1, 7.4, 9);
  pair(-30.6, 11, 1.2, 1.2, 1.2, "crate");
  pair(22.6, 11, 1.2, 1.2, 1.2, "crate");
  // the centre: a 5 x 5 tower at walkway height, a bridge from it to each row, crates up its side (mantle, grab)
  box(0, 0, 5, 5, U, "tower");
  pair(0, 5.75, 2, 6.5, U, "bridge", U - 0.3);
  pair(3.1, -1.5, 1.2, 1.2, 1.2, "crate");
  pair(4.3, -1.5, 1.2, 1.2, 1.2, "crate");
  // two hollow sheds at the ends of the middle lane: 7 x 5, walls 0.3 and 3 m, a doorway to the lane, a window toward
  // the middle (vault through it) and a roof you can reach from the crate at the back
  for (const [scx, scz, s] of SHEDS) {
    const hw = 3.5, hd = 2.5, t = 0.3, wh = 3.0;
    const B = (x, z, w, d, h, kind, y0) => box(scx + x * s, scz + z * s, w, d, h, kind, y0);
    B(0, hd - t / 2, 2 * hw, t, wh, "shed");                              // back wall
    B(-hw + t / 2, 0, t, 2 * hd - 2 * t, wh, "shed");                     // outer side wall (by the end wall)
    // front wall, a 1.6 m doorway from x 0.6 to 2.2 with a lintel
    B((-hw + 0.6) / 2, -hd + t / 2, hw + 0.6, t, wh, "shed");
    B((2.2 + hw) / 2, -hd + t / 2, hw - 2.2, t, wh, "shed");
    B(1.4, -hd + t / 2, 1.6, t, wh, "shed", 2.4);
    // inner side wall with a 2 m window: sill 0.9 (vault through it), lintel from 2.6
    B(hw - t / 2, -hd / 2 - 0.5 + t / 2, t, hd - 1 - t, wh, "shed");
    B(hw - t / 2, hd / 2 + 0.5 - t / 2, t, hd - 1 - t, wh, "shed");
    B(hw - t / 2, 0, t, 2, 0.9, "sill");
    B(hw - t / 2, 0, t, 2, wh, "shed", 2.6);
    B(0, 0, 2 * hw + 0.4, 2 * hd + 0.4, wh + 0.25, "roof", wh);          // the roof slab (stand on it)
    B(-1.5, hd + 0.62, 1.2, 1.2, 1.2, "crate");                           // a crate at the back: the way up
  }
  // Roof flanks connect to the end decks. Leave the control room window clear below.
  pair(-29.5, 7.35, 2, 3.3, U, "bridge", 3.2);
  pair(-8.1, 14.1, 1.2, 1.2, 1.2, "crate");
  // the middle lane: low cover to vault, 3 m walls across the long line, a crate stack, a wreck each side
  pair(-21, -3, 0.5, 4, 1.0, "low");
  pair(7, -5.5, 4, 0.5, 1.0, "low");
  pair(-24, -6, 3, 0.5, 0.6, "low");
  pair(-11, -6.5, 3, 0.4, 0.45, "low");
  pair(-16, 1, 0.6, 5, 3.0, "tall");
  pair(22, -6, 1.2, 1.2, 1.2, "crate");
  pair(22, -6, 1.2, 1.2, 2.4, "crate", 1.2);
  pair(23.2, -6, 1.2, 1.2, 1.2, "crate");
  propPair("wreck", 13, -4, true, [1.9, 1.45, 4.2], 2);
  // the side lanes: shipping containers (2.4: grab, or mantle from the crate beside one), low walls, a 3 m wall,
  // a burnt wreck, a generator and barrels
  pair(-6, 21, 6, 2.4, 2.4, "container");
  pair(-9.6, 21, 1.2, 1.2, 1.2, "crate");
  // Open-ended containers. Side panels and lid stop rounds but leave space to run through.
  for (const x of [14.9, 17.1]) pair(x, 19, .2, 6, 2.4, "container");
  pair(16, 19, 2, 6, 2.4, "container", 2.2);
  pair(4, 17, 4, 0.5, 1.0, "low");
  pair(-30, 18, 0.5, 4, 0.6, "low");
  pair(-16, 23, 0.6, 5, 3.0, "tall");
  propPair("wreck", 20, 24.5, true, [1.9, 1.45, 4.2], 2);
  propPair("generator", 31, 20.5, false, [1.5, 1.0, 1.9], 1);
  propPair("barrels", -24, 24, true, [1.6, 1.05, 1.4], 1);
  // cover at the spawns: a two-crate stack in front of each corner spawn
  pair(-29, -22.2, 1.2, 1.2, 2.4, "crate");
  pair(-29.4, 15.2, 1.2, 1.2, 2.4, "crate");
  // the spectator stand: a solid block to stand on, glass round it (and over the north wall)
  const S = DM.stand, sx = (S.x0 + S.x1) / 2, sw = S.x1 - S.x0, sd = S.z1 - S.z0;
  box(sx, (S.z0 + S.z1) / 2, sw, sd, S.top, "stand");
  box(sx, Z + T / 2, sw, T, S.top + S.glass + 1.5, "glass", W);           // front: from the wall top up
  box(S.x0 - 0.15, (S.z0 + S.z1) / 2, 0.3, sd, S.top + S.glass, "glass", S.top);
  box(S.x1 + 0.15, (S.z0 + S.z1) / 2, 0.3, sd, S.top + S.glass, "glass", S.top);
  box(sx, S.z1 + 0.15, sw + 0.6, 0.3, S.top + S.glass, "glass", S.top);
}
// the gate (on only while a match runs)
export const GATE_BOX = { x0: DM.hx, x1: DM.hx + DM.thick, z0: DM.gate[0], z1: DM.gate[1], y0: 0, h: DM.wall, kind: "gate" };

// ---------------------------------------------------------------- building it
// the tactical family's colours (docs/design-language.md section 3, shared with 3 Inch Punisher): olive and coyote
// surfaces, weathered concrete for the big structure, no neon
export const TAC = { olive: 0x4a5139, oliveDark: 0x3b4030, coyote: 0xa8895c, bone: 0xece8dc, concrete: 0x7c7a6c };
const COL = { wall: 0x6e6f5c, pillar: 0x5c5f4b, crate: TAC.coyote, shed: TAC.olive, sill: TAC.olive, roof: TAC.oliveDark, low: 0x6a6a58, tall: 0x77776a, stand: 0x6a6a5e, glass: 0x9fc4c8, gate: TAC.oliveDark,
  block: TAC.concrete, bridge: 0x55574a, parapet: 0x6a6a58, step: 0x727060, tower: 0x6e6f5c, container: TAC.olive };
let A = null;   // { g, meshes, cols, gateMesh, gateCol, y }
export const arenaBuilt = () => A;
// the arena once the city is laid out (null before: a GPS list can register the minigames first)
export const ensureArena = () => A || (ramps ? buildArena() : null);
export const toWorld = (x, z) => [DM.cx + x, DM.cz + z];
// a burnt-out car: the paint scorched to soot with rust coming through in patches, worst low down and at the ends,
// the glass blacked out, a little of the old colour left on the roof (colours are linear, positions local metres)
const hash = (x, y, z) => { const h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return h - Math.floor(h); };
function patch(x, y, z, cell) {   // smooth value noise, 0..1
  const fx = x / cell, fy = y / cell, fz = z / cell, ix = Math.floor(fx), iy = Math.floor(fy), iz = Math.floor(fz);
  const tx = fx - ix, ty = fy - iy, tz = fz - iz, sm = (t) => t * t * (3 - 2 * t), L = (a, b, t) => a + (b - a) * sm(t);
  const c = (a, b, d) => hash(ix + a, iy + b, iz + d);
  return L(L(L(c(0, 0, 0), c(1, 0, 0), tx), L(c(0, 1, 0), c(1, 1, 0), tx), ty), L(L(c(0, 0, 1), c(1, 0, 1), tx), L(c(0, 1, 1), c(1, 1, 1), tx), ty), tz);
}
function burn(col, pos) {
  const SOOT = [0.018, 0.016, 0.015], RUST = [0.16, 0.055, 0.02], ASH = [0.09, 0.085, 0.08];
  let hi = 0; for (let i = 1; i < pos.length; i += 3) hi = Math.max(hi, pos[i]);
  for (let i = 0; i < col.length; i += 3) {
    const r = col[i], g = col[i + 1], b = col[i + 2], x = pos[i], y = pos[i + 1], z = pos[i + 2];
    if (b > r * 1.15 && b > 0.25) { col[i] = 0.01; col[i + 1] = 0.011; col[i + 2] = 0.012; continue; }   // glass: gone black
    if (r < 0.05 && g < 0.05 && b < 0.05) continue;                                                       // tyres, trim
    const rust = patch(x, y, z, 0.45), soot = Math.min(1, 0.55 + 0.6 * (1 - y / hi) * patch(x + 9, y, z, 0.7));
    const keep = y > 0.85 * hi ? 0.18 * patch(x, y + 5, z, 0.3) : 0;                                      // old paint on the roof
    for (let k = 0; k < 3; k++) {
      let c = ASH[k] + (RUST[k] - ASH[k]) * Math.max(0, Math.min(1, (rust - 0.42) * 3));
      c = c + (SOOT[k] - c) * soot * 0.7;
      col[i + k] = c + (col[i + k] * 0.35 - c) * keep;
    }
  }
}
export function buildArena() {
  if (A) return A;
  const y = groundHeightAt(DM.cx, DM.cz, 0);
  clearGround();
  const g = new THREE.Group(), mats = {}, meshes = [], cols = [];
  for (const k in COL) mats[k] = k === "glass"
    ? new THREE.MeshStandardMaterial({ color: COL[k], transparent: true, opacity: 0.22, roughness: 0.1, depthWrite: false })
    : new THREE.MeshStandardMaterial({ color: COL[k], roughness: k === "crate" ? 0.85 : 0.95 });
  mats.prop = mats.wall;   // (a prop's boxes are drawn by the prop itself: their meshes stay hidden)
  const atlas = yardAtlas();
  for (const [kind, mat] of Object.entries(mats)) if (kind !== "glass") {
    mat.color.setHex(0xffffff);
    mat.map = atlas;
  }
  const mk = (b) => {
    const w = b.x1 - b.x0, d = b.z1 - b.z0, h = b.h - b.y0;
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mats[b.kind]);
    if (b.kind === "prop") m.visible = false;
    else if (b.kind !== "glass") finishBox(m.geometry, b.kind, w, h, d, b);
    m.position.set(DM.cx + (b.x0 + b.x1) / 2, y + b.y0 + h / 2, DM.cz + (b.z0 + b.z1) / 2);
    m.castShadow = b.kind !== "glass"; m.receiveShadow = true; m.userData.dm = b;
    g.add(m);
    return m;
  };
  for (const b of ARENA_BOXES) {
    meshes.push(mk(b));
    addCollider(DM.cx + b.x0, DM.cx + b.x1, DM.cz + b.z0, DM.cz + b.z1, y + b.h, y + b.y0);
    const collider = lastCol();
    if (["container","step","bridge","prop","shed","roof"].includes(b.kind)) collider.yardMetal = true;
    cols.push(collider);
  }
  // the props: one geometry each, a colour per vertex (the model's sRGB bytes made linear; the wrecks burnt out)
  const propMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.1 }), props = [];
  for (const P of PROP_PLACES) {
    const D = DM_PROPS[P.key], cb = b64(D.c, Uint8Array), col = new Float32Array(cb.length);
    for (let i = 0; i < cb.length; i++) col[i] = Math.pow(cb[i] / 255, 2.2);
    if (P.key === "wreck") burn(col, P.pos);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(P.pos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    geo.setIndex(new THREE.BufferAttribute(b64(D.i, Uint16Array), 1));
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, propMat);
    m.position.set(DM.cx, y, DM.cz); m.castShadow = m.receiveShadow = true; m.userData.dmProp = P;
    g.add(m); props.push(m);
  }
  // the yard's floor: packed dirt and a painted centre ring (no collider: it's the ground)
  const fl = new THREE.Mesh(new THREE.BoxGeometry(2 * DM.hx, 0.04, 2 * DM.hz), new THREE.MeshStandardMaterial({ map: atlas, roughness: 1 }));
  finishBox(fl.geometry, "floor", 76, .04, 56);
  fl.position.set(DM.cx, y + 0.02, DM.cz); fl.receiveShadow = true; g.add(fl);
  // Both painted rings in one draw. Keep the original single geometry,
  // material and mesh so scenery UUIDs don't shift seeded city simulation.
  const rings = new THREE.BufferGeometry(), vertices = [], colors = [], indices = [];
  function marking(x, z, height, inner, outer, tint) {
    const color = new THREE.Color(tint), first = vertices.length / 3;
    for (let i = 0; i < 48; i++) {
      const a = 2 * Math.PI * i / 48;
      for (const radius of [inner, outer]) {
        vertices.push(x + radius * Math.cos(a), height, z + radius * Math.sin(a));
        colors.push(color.r, color.g, color.b);
      }
      const u = first + i * 2, v = first + (i + 1) % 48 * 2;
      indices.push(u, v, u + 1, u + 1, v, v + 1);
    }
  }
  const [px, pz] = toWorld(...DM.start);
  marking(px, pz, groundHeightAt(px, pz, 0) + .065, 2.82, 3, TAC.coyote);
  marking(DM.cx, DM.cz, y + .045, 4.6, 5, 0xc23b3b);
  rings.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  rings.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  rings.setIndex(indices);
  rings.computeVertexNormals();
  g.add(new THREE.Mesh(rings, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 })));
  // the gate
  const gb = GATE_BOX;
  const gateMesh = new THREE.Mesh(new THREE.BoxGeometry(gb.x1 - gb.x0, gb.h - gb.y0, gb.z1 - gb.z0), mats.gate);
  finishBox(gateMesh.geometry, "gate", .6, 5, 6);
  gateMesh.position.set(DM.cx + (gb.x0 + gb.x1) / 2, y + gb.h / 2, DM.cz + (gb.z0 + gb.z1) / 2);
  gateMesh.castShadow = true; gateMesh.userData.dm = gb; gateMesh.visible = false; g.add(gateMesh);
  addCollider(DM.cx + gb.x0, DM.cx + gb.x1, DM.cz + gb.z0, DM.cz + gb.z1, y + gb.h, y + gb.y0);
  const gateCol = lastCol(); gateCol.off = true; gateCol.yardMetal = true;
  // a sign over the gate
  g.add(sign(y));
  scene.add(g);
  A = { g, meshes, cols, gateMesh, gateCol, y, props };
  return A;
}
// (lastCollider, nTree and the tree meshes are live bindings: read them through the module)
const lastCol = () => CL.lastCollider;
export function setGate(shut) {
  if (!A) return;
  A.gateCol.off = !shut; A.gateMesh.visible = !!shut;
}
// take out the small trees (and their colliders) standing where the arena goes
function clearGround() {
  const x0 = DM.cx - DM.hx - 6, x1 = DM.cx + DM.hx + 6, z0 = DM.cz - DM.hz - 6, z1 = DM.cz + DM.stand.z1 + 2;
  const inside = (x, z) => x > x0 && x < x1 && z > z0 && z < z1;
  for (const c of nearColliders(DM.cx, DM.cz, DM.hx + 14).slice()) {
    const w = c.x1 - c.x0, d = c.z1 - c.z0, x = (c.x0 + c.x1) / 2, z = (c.z0 + c.z1) / 2;
    if (w < 1.2 && d < 1.2 && inside(x, z)) c.off = true;
  }
  const { trunkMesh, canopyMesh, nTree } = CL;
  if (!trunkMesh) return;
  const m = new THREE.Matrix4(), p = new THREE.Vector3(), zero = new THREE.Matrix4().makeScale(0, 0, 0);
  let hit = false;
  for (let i = 0; i < nTree; i++) {
    trunkMesh.getMatrixAt(i, m); p.setFromMatrixPosition(m);
    if (!inside(p.x, p.z)) continue;
    trunkMesh.setMatrixAt(i, zero); canopyMesh.setMatrixAt(i, zero); hit = true;
  }
  if (hit) trunkMesh.instanceMatrix.needsUpdate = canopyMesh.instanceMatrix.needsUpdate = true;
}
function sign(y) {
  const cv = typeof document !== "undefined" && document.createElement ? document.createElement("canvas") : null;
  const g = new THREE.Group();
  const [x, z] = toWorld(DM.hx + DM.thick + 0.05, (DM.gate[0] + DM.gate[1]) / 2);
  const post = new THREE.MeshStandardMaterial({ color: 0x3a3a3a });
  let mat = new THREE.MeshStandardMaterial({ color: TAC.oliveDark });
  if (cv && cv.getContext) {
    cv.width = 512; cv.height = 128;
    const c = cv.getContext("2d");
    if (c) {
      // tactical sign: bone stencil caps on olive with a coyote tan rule (docs/design-language.md)
      c.fillStyle = "#3B4030"; c.fillRect(0, 0, 512, 128);
      c.fillStyle = "#C8B48A"; c.fillRect(56, 100, 400, 4);
      c.fillStyle = "#ECE8DC"; c.font = "600 58px Inter, ui-sans-serif, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
      if ("letterSpacing" in c) c.letterSpacing = "6px";
      c.fillText("CINDER YARD", 256, 58);
      const tex = new THREE.CanvasTexture(cv);
      mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 });   // (a plain map: an emissive map would need a shader of its own)
    }
  }
  const board = new THREE.Mesh(new THREE.BoxGeometry(5, 1.25, 0.12), mat);
  board.position.set(x + 0.1, y + DM.wall + 0.9, z); board.rotation.y = Math.PI / 2;   // over the gate, facing out (east, +x) and the yard
  g.add(board);
  for (const s of [-2.3, 2.3]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.0, 0.12), post); p.position.set(x + 0.1, y + DM.wall + 0.25, z + s); g.add(p); }
  return g;
}
// is a world point inside the yard (with a margin)?
export function inYard(x, z, pad = 0) {
  return Math.abs(x - DM.cx) < DM.hx - pad && Math.abs(z - DM.cz) < DM.hz - pad;
}

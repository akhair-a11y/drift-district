// Online plan 37.3: the fence (PLAN.md "House robbery": "valuables go to a fence for their value: a reason to drive
// somewhere, and to protect them on the way"). A pawn shop's back room off the service alley behind Sundown Mall on
// the Neon Mile, across town from the Sunset Heights houses. A robbery crew brings the valuables here; the run
// (src/game/missions/robbery.js) counts them as sold and the job's one mission token pays cash + fenced valuables
// together (the server decides the money; nothing here pays anyone).
//
// The spot is found once on the built map: the first open ground near FENCE.near (no collider within 2.5 m, dry
// land, flat) that stands within 7 m of a building to put the back door on. It is a place (activity-places.js
// "fence") so the GPS can lead there. Its look is a steel back door, a caged lamp and a small lit "PAWN" sign, built
// only when someone is within 120 m (a few merged meshes; nothing runs per frame).
import * as THREE from "three";
import { scene } from "./00-scene.js";
import { nearColliders } from "./01-city-layout.js";
import { landHeightAt } from "./02-city-build.js";
import { definePlace, place } from "./activity-places.js";
import { NEWMAP } from "./map-mode.js";
import { terrainAt } from "./terrain.js";
import { SEA_Y } from "./world-plan.js";
import { cnv, glow, makeRoom, std, toTex } from "./interior-kit.js";

export const FENCE = { id: "fence", name: "PAWN BACK ROOM", near: [118, 76], r: 5, col: "#e0b04a", buildR: 120 };

let spot = null;
const solidAt = (x, z, pad) => nearColliders(x, z, pad + 1).some((c) => !c.off && c.h > 0.5 && !(c.y0 > 1.7) && x > c.x0 - pad && x < c.x1 + pad && z > c.z0 - pad && z < c.z1 + pad);
// the nearest building face to (x, z) within r: { x, z, nx, nz } (the wall point and its outward normal), or null
function wallNear(x, z, r) {
  let best = null, bd = r;
  for (const c of nearColliders(x, z, r)) {
    if (c.off || c.h < 3 || c.y0 > 1.7 || c.x1 - c.x0 < 3 || c.z1 - c.z0 < 3) continue;
    const cx = Math.max(c.x0, Math.min(c.x1, x)), cz = Math.max(c.z0, Math.min(c.z1, z)), d = Math.hypot(x - cx, z - cz);
    if (d > 0.01 && d < bd) { bd = d; best = { x: cx, z: cz, nx: (x - cx) / d, nz: (z - cz) / d }; }
  }
  return best;
}
// where the fence is: { x, z, h, wall } (h faces out from the back door), worked out once
export function fenceSpot() {
  if (spot) return spot;
  const [ax, az] = FENCE.near;
  for (let r = 0; r <= 60 && !spot; r += 2) {
    const n = r ? Math.max(8, Math.round(r * 1.5)) : 1;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2, x = ax + Math.sin(a) * r, z = az + Math.cos(a) * r;
      if (solidAt(x, z, 2.5) || landHeightAt(x, z, 0.5) < SEA_Y + 0.8 || Math.abs(terrainAt(x, z)) > 1.5) continue;
      const w = wallNear(x, z, 7);
      if (!w) continue;
      spot = { x, z, h: Math.atan2(w.nx, w.nz), wall: w };
      break;
    }
  }
  if (!spot) spot = { x: ax, z: az, h: 0, wall: null };
  return spot;
}
// is (x, z) at the fence (in its circle)
export function atFence(x, z) { const s = fenceSpot(); return Math.hypot(x - s.x, z - s.z) < FENCE.r; }

let registered = false;
export function registerFence() {
  if (registered) return;
  registered = true;
  if (!NEWMAP) return;   // the old map (?map=old) has no Sundown Mall alley: no fence (and no robbery houses)
  definePlace({ id: FENCE.id, name: FENCE.name, at: () => { const s = fenceSpot(); return [s.x, s.z]; }, h: () => fenceSpot().h, r: FENCE.r, col: FENCE.col });
}
export const fencePlace = () => (registered && NEWMAP ? place(FENCE.id) : null);

// ---------------------------------------------------------------- the look (built once, when someone comes near)
let built = null;
function signTex() {
  const [c, g] = cnv(256, 96);
  g.fillStyle = "#15110c"; g.fillRect(0, 0, 256, 96);
  g.strokeStyle = "#e0b04a"; g.lineWidth = 6; g.strokeRect(6, 6, 244, 84);
  g.fillStyle = "#ffd98a"; g.font = "bold 54px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText("PAWN", 128, 46);
  g.font = "bold 16px sans-serif"; g.fillStyle = "#c9a060"; g.fillText("BUZZ FOR SERVICE", 128, 80);
  return toTex(c);
}
function build() {
  const s = fenceSpot(), w = s.wall;
  const bx = w ? w.x : s.x - Math.sin(s.h) * 3, bz = w ? w.z : s.z - Math.cos(s.h) * 3;
  const room = makeRoom("fence", { x0: bx - 3, x1: bx + 3, z0: bz - 3, z1: bz + 3 });
  const steel = std("fence-steel", { color: 0x4a4f55, roughness: 0.5, metalness: 0.6 }), frame = std("fence-frame", { color: 0x2a2c30, roughness: 0.7 });
  const lamp = glow(0xffd28a, 1.6), sign = new THREE.MeshStandardMaterial({ map: signTex(), emissive: 0xffffff, emissiveIntensity: 0.9, roughness: 0.6 });
  sign.name = "fence-sign"; sign.emissiveMap = sign.map;
  const g = landHeightAt(bx, bz, 0.5), ox = Math.sin(s.h), oz = Math.cos(s.h);
  // the door, its frame and a step, flat on the wall's face (ry turns +z to the outward normal)
  room.box(frame, 1.5, 2.4, 0.12, bx + ox * 0.06, g + 1.2, bz + oz * 0.06, s.h, "frame");
  room.box(steel, 1.2, 2.15, 0.08, bx + ox * 0.13, g + 1.08, bz + oz * 0.13, s.h, "door");
  room.box(frame, 1.7, 0.12, 0.7, bx + ox * 0.38, g + 0.06, bz + oz * 0.38, s.h, "step");
  room.box(lamp, 0.3, 0.18, 0.18, bx + ox * 0.2, g + 2.6, bz + oz * 0.2, s.h, "lamp");
  room.panel(sign, 1.3, 0.5, bx + ox * 0.08 - oz * 1.4, g + 2.2, bz + oz * 0.08 + ox * 1.4, s.h, 0, "sign");
  built = room.finish(scene);
  return built;
}
// call each frame or so with the camera's focus: builds the look when someone is near (once)
export function stepFence(fx, fz) {
  if (built || !registered || !NEWMAP) return;
  const s = fenceSpot();
  if (Math.hypot(fx - s.x, fz - s.z) < FENCE.buildR) { try { build(); } catch (e) { built = { failed: true }; console.error(e); } }
}
export const fenceBuilt = () => built;

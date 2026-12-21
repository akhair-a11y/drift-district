// Online plan 41.1: the bigger sea (lane A-sea). The land is the same island; the sea round it grows on the south
// (+z) and east (+x) sides only, from SEA_MARGIN (150 m) to SEA_FAR (about 700 m past BOUNDS, world-plan.js). West and
// north keep the old edge. 01-city-layout.js sizes PLAY (the outer boundary: people clamped, vehicles pushed back by
// world-edge.js coastPush, boats clamped) from both.
//  - the bed: past the city's ground grid the sea floor was flat at SEA_Y - 7.5 (terrain.js setOutside). From 150 m
//    past BOUNDS it now shelves down to about FAR.deep m (32) at 420 m and stays deep, with a gentle roll; terrainAt(),
//    and so waterAt(), swimming, diving, boats and the Coast Guard, all read it (terrain.js setOutsideFn).
//    Islands (41.2-41.5) raise it locally by pushing a function onto SEA_BED (fn(x, z, bed) -> bed).
//  - the look: the water grid with its depth stays the size it was (BOUNDS + SEA_MARGIN, water-look.js), and the
//    deep-sea ring plane already reaches the horizon (+-2500 m), so the far sea costs no new surface. A coarse sea
//    floor (one mesh, 20 m cells, no shadows) is drawn round the ground grid, and only while the camera is under the
//    water (built the first time it goes under): on the mainland and on the surface it adds no draw call.
// No traffic at sea: nothing here spawns anything.   Gate: npm run check:bigsea.   Handoff: docs/handoff/sea.md.
import * as THREE from "three";
import { camera, scene } from "./00-scene.js";
import { NEWMAP } from "./map-mode.js";
import { BOUNDS, SEA_FAR, SEA_MARGIN, SEA_Y } from "./world-plan.js";
import { setOutsideFn, terrainAt } from "./terrain.js";
import { buildWaterLook } from "./water-look.js";

// the far sea's depth: flat (the old bed) out to `from` m past BOUNDS, then down to `deep` m under the surface at `to`
export const FAR = { from: SEA_MARGIN, to: 420, deep: 32, roll: 1.2 };
// island hooks (41.2-41.5): each fn(x, z, bed) returns the bed there (raise it for a shoal, an island's shelf)
export const SEA_BED = [];
const sstep = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
// how far (m) a point is past the land's box on the sides where the sea grew (0 on the west and north)
export function farOut(x, z) {
  const ox = x - BOUNDS.x1, oz = z - BOUNDS.z1;
  return ox > 0 ? (oz > 0 ? Math.hypot(ox, oz) : ox) : oz > 0 ? oz : 0;
}
// the bed past the ground grid (base: the flat bed terrain.js was given, SEA_Y - 7.5)
export function farBed(x, z, base = SEA_Y - 7.5) {
  let h = base;
  const k = sstep((farOut(x, z) - FAR.from) / (FAR.to - FAR.from));
  if (k > 0) h -= (FAR.deep - (SEA_Y - base)) * k + FAR.roll * k * Math.sin(x * 0.013 + 1.3) * Math.sin(z * 0.011 - 0.4);
  for (let i = 0; i < SEA_BED.length; i++) h = SEA_BED[i](x, z, h);
  return h;
}
if (NEWMAP) setOutsideFn(farBed);

// the water grid's box (the old play area: BOUNDS + SEA_MARGIN on every side); the far sea is the ring past it
export function seaNearBox() {
  return { x0: BOUNDS.x0 - SEA_MARGIN, x1: BOUNDS.x1 + SEA_MARGIN, z0: BOUNDS.z0 - SEA_MARGIN, z1: BOUNDS.z1 + SEA_MARGIN };
}
// the whole sea's box (the same as PLAY on the new map)
export function seaBox() {
  return { x0: BOUNDS.x0 - SEA_MARGIN, x1: BOUNDS.x1 + SEA_FAR.e, z0: BOUNDS.z0 - SEA_MARGIN, z1: BOUNDS.z1 + SEA_FAR.s };
}

export const SEAFAR = { floor: null, water: null };
// world-build.js calls this in place of buildWaterLook(plan, PLAY): the water at the size it had, the far floor round it
export function buildSeaLook(plan) {
  const water = buildWaterLook(plan, seaNearBox());
  SEAFAR.water = water;
  SEAFAR.floor = null;   // built the first time the camera goes under (a new mesh draws on the shared random numbers
                         // for its ids: built at load it would shift every seeded check's city, traffic and people)
  // the floor shows only while the camera is under the water (checked from the water's own draw, one frame late)
  for (const o of [water.near, water.ring]) {
    const prev = o.onBeforeRender;
    o.onBeforeRender = function (renderer, sc, cam, ...rest) {
      prev.call(this, renderer, sc, cam, ...rest);
      if (cam === camera) floorFor(cam);
    };
  }
  return water;
}
export function floorFor(cam) {
  const p = cam.position, under = p.y < SEA_Y - 0.05 && terrainAt(p.x, p.z) < p.y;
  if (!SEAFAR.floor) { if (!under || !NEWMAP) return; SEAFAR.floor = buildFloor(); }
  SEAFAR.floor.visible = under;
}
// one coarse mesh over the sea box, with the ground grid's box (BOUNDS + 40 m, world-net.js) left open: the drawn
// ground covers that; at its edge the floor takes the grid's own heights so the two meet
function buildFloor() {
  const C = 20, G = { x0: BOUNDS.x0 - 40, x1: BOUNDS.x1 + 40, z0: BOUNDS.z0 - 40, z1: BOUNDS.z1 + 40 }, A = seaBox();
  const line = (g0, lo, hi) => { const a = []; let v = g0 - Math.ceil((g0 - (lo - C)) / C) * C; while (v <= hi + C) { a.push(v); v += C; } return a; };
  const xs = line(G.x0, A.x0, A.x1), zs = line(G.z0, A.z0, A.z1), nx = xs.length, nz = zs.length;
  const P = new Float32Array(nx * nz * 3), Cl = new Float32Array(nx * nz * 3), idx = [];
  const inG = (x, z) => x >= G.x0 && x <= G.x1 && z >= G.z0 && z <= G.z1;
  const sand = [0.5, 0.48, 0.4], deep = [0.17, 0.23, 0.29];
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = xs[i], z = zs[j], k = (j * nx + i) * 3;
    const y = inG(x, z) ? terrainAt(Math.min(G.x1 - 0.01, Math.max(G.x0 + 0.01, x)), Math.min(G.z1 - 0.01, Math.max(G.z0 + 0.01, z))) : terrainAt(x, z);
    P[k] = x; P[k + 1] = y; P[k + 2] = z;
    const t = Math.min(1, Math.max(0, (SEA_Y - y - 7) / 25));
    for (let c = 0; c < 3; c++) Cl[k + c] = sand[c] + (deep[c] - sand[c]) * t;
    if (i < nx - 1 && j < nz - 1) {
      const cx = (x + xs[i + 1]) / 2, cz = (z + zs[j + 1]) / 2;
      if (inG(cx, cz)) continue;   // the drawn ground is there
      const a = j * nx + i;
      idx.push(a, a + nx, a + 1, a + 1, a + nx, a + nx + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(P, 3));
  g.setAttribute("color", new THREE.BufferAttribute(Cl, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  const mesh = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true }));
  mesh.name = "sea-floor-far";
  mesh.visible = false;
  mesh.castShadow = mesh.receiveShadow = false;
  mesh.matrixAutoUpdate = false;
  scene.add(mesh);
  return mesh;
}

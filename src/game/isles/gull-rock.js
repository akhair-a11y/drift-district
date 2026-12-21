// Stage 41.2: Gull Rock (~60 m rock ~300 m off Lantern Point).
// Standalone lightweight Three.js geometry + collision layout:
// - Lighthouse on the north bluff with an exterior lamp switch point
// - Smugglers' timber dock on the east lee shore with a mooring point
// - Open swim-in sea cave entering from the south cliff face into a vaulted chamber
// - Shared far-LOD silhouette beyond 300 m; zero guards/boats spawned while idle
import * as THREE from "three";
import { ISLE_LOD_DIST, createIsleLod } from "./far-lod.js";

export const GULL_ROCK_SPEC = Object.freeze({
  id: "gull-rock",
  name: "Gull Rock",
  // ~305 m south-southeast of the Lantern Point lighthouse site (-360, 276)
  defaultCenter: Object.freeze({ x: -400, z: 590 }), // docs/handoff/sea.md (41.1): ~300 m south of Lantern Point
  defaultSeaY: 0,
  diameter: 60,
  radius: 30,
  lodDist: ISLE_LOD_DIST,
  // Local cave navigable bounds (origin at island center, y relative to seaY)
  cave: Object.freeze({
    tunnel: Object.freeze({ x0: -4.5, x1: 4.5, y0: -4.5, y1: 4.2, z0: 4.0, z1: 32.0 }),
    chamber: Object.freeze({ x0: -10.0, x1: 10.0, y0: -4.5, y1: 4.2, z0: -8.0, z1: 6.0 }),
    mouth: Object.freeze({ x: 0, y: 0, z: 26.0 }),
    center: Object.freeze({ x: 0, y: 0, z: -1.0 }),
  }),
  // Local interaction and spawn marker offsets (y relative to seaY)
  points: Object.freeze({
    lighthouse: Object.freeze({ x: 0, y: 11.0, z: -18.0 }),
    lampSwitch: Object.freeze({ x: 0, y: 12.0, z: -13.2 }),
    caveMouth: Object.freeze({ x: 0, y: 0, z: 26.0 }),
    caveCenter: Object.freeze({ x: 0, y: 0, z: -1.0 }),
    dock: Object.freeze({ x: 32.5, y: 1.1, z: -1.0 }),
    mooringPoint: Object.freeze({ x: 40.5, y: 0, z: -1.0 }),
  }),
  // Crate spots resting on the corner rock ledges inside the cave chamber
  crateSpots: Object.freeze([
    Object.freeze({ id: "cave-west", x: -7.8, y: 0.45, z: -5.5 }),
    Object.freeze({ id: "cave-north", x: 0.0, y: 0.45, z: -6.2 }),
    Object.freeze({ id: "cave-east", x: 7.8, y: 0.45, z: -5.5 }),
  ]),
  // Data descriptors only — nothing spawns until lod.active is true
  guardSpawns: Object.freeze([
    Object.freeze({ id: "lamp-lookout", role: "lookout", x: 2.8, y: 11.0, z: -13.0 }),
    Object.freeze({ id: "dock-sentry", role: "patrol", x: 31.0, y: 1.1, z: -1.0 }),
    Object.freeze({ id: "bluff-patrol", role: "patrol", x: -8.0, y: 9.0, z: -10.5 }),
  ]),
  boatSpawns: Object.freeze([
    Object.freeze({ id: "smuggler-skiff", kind: "boat", x: 42.0, y: 0, z: -1.0 }),
  ]),
});

// Shared material helper (lightweight, no canvas DOM needed for headless checks)
function stdMat(color, roughness = 0.9, metalness = 0.05) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

function addBoxMesh(group, colliders, { cx, seaY, cz }, x0, x1, y0, y1, z0, z1, mat, tag, solid = true) {
  const w = x1 - x0;
  const h = y1 - y0;
  const d = z1 - z0;
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set((x0 + x1) * 0.5, (y0 + y1) * 0.5, (z0 + z1) * 0.5);
  mesh.name = tag;
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrix();
  group.add(mesh);
  if (solid) {
    colliders.push({
      tag,
      x0: cx + x0,
      x1: cx + x1,
      y0: seaY + y0,
      y1: seaY + y1,
      z0: cz + z0,
      z1: cz + z1,
    });
  }
  return mesh;
}

function addCylMesh(group, x, y, z, rTop, rBot, h, seg, mat, tag) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, seg), mat);
  mesh.position.set(x, y, z);
  mesh.name = tag;
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrix();
  group.add(mesh);
  return mesh;
}

function hitsBox(b, x, y, z, r = 0) {
  return (
    x + r > b.x0 && x - r < b.x1 &&
    y + r > b.y0 && y - r < b.y1 &&
    z + r > b.z0 && z - r < b.z1
  );
}

function insideBox(b, x, y, z) {
  return (
    x >= b.x0 && x <= b.x1 &&
    y >= b.y0 && y <= b.y1 &&
    z >= b.z0 && z <= b.z1
  );
}

function disposeGroup(group) {
  if (!group) return;
  const mats = new Set();
  group.traverse((obj) => {
    if (obj.geometry && typeof obj.geometry.dispose === "function") obj.geometry.dispose();
    if (obj.material) mats.add(obj.material);
  });
  for (const m of mats) {
    if (m && typeof m.dispose === "function") m.dispose();
  }
}

function worldPt(origin, p) {
  return { x: origin.cx + p.x, y: origin.seaY + p.y, z: origin.cz + p.z };
}

export function buildGullRock(scene = null, opts = {}) {
  const centerIn = opts.center || GULL_ROCK_SPEC.defaultCenter;
  const cx = Number(centerIn.x) || 0;
  const cz = Number(centerIn.z) || 0;
  const seaY = opts.seaY !== undefined ? Number(opts.seaY) : GULL_ROCK_SPEC.defaultSeaY;
  const lodDist = opts.lodDist !== undefined ? Number(opts.lodDist) : GULL_ROCK_SPEC.lodDist;
  const origin = { cx, seaY, cz };

  const rootGroup = new THREE.Group();
  rootGroup.name = "isle-gull-rock";
  rootGroup.position.set(cx, seaY, cz);
  rootGroup.matrixAutoUpdate = false;
  rootGroup.updateMatrix();

  const nearGroup = new THREE.Group();
  nearGroup.name = "gull-rock-near";
  const farGroup = new THREE.Group();
  farGroup.name = "gull-rock-far";

  const colliders = [];

  // ---- Palette (original coastal basalt, cream & crimson lighthouse, weathered dock) ----
  const matRock = stdMat(0x5b5d5e, 0.96, 0.02);
  const matRockDark = stdMat(0x414446, 0.95, 0.02);
  const matGrass = stdMat(0x596b45, 0.95, 0.0);
  const matLhWhite = stdMat(0xf4f2ec, 0.65, 0.05);
  const matLhRed = stdMat(0xc8342a, 0.65, 0.05);
  const matSteel = stdMat(0x2d3238, 0.55, 0.5);
  const matWood = stdMat(0x705136, 0.92, 0.02);
  const matCrate = stdMat(0x8e6b43, 0.88, 0.02);
  const matBeacon = new THREE.MeshBasicMaterial({ color: 0xffe4a8 });
  const matSwitch = new THREE.MeshBasicMaterial({ color: 0x45d48a });
  const matGlass = new THREE.MeshStandardMaterial({
    color: 0xaad4e8, roughness: 0.15, metalness: 0.2, transparent: true, opacity: 0.45,
  });

  // ---- Near LOD: rock shoulders & carved swim-in cave ----
  // Outer west & east masses leave the cave chamber (-10..+10, -8..+6) completely open.
  addBoxMesh(nearGroup, colliders, origin, -28, -10, -6.0, 8.5, -18, 18, matRock, "rock-west-outer");
  addBoxMesh(nearGroup, colliders, origin, 10, 28, -6.0, 7.5, -18, 18, matRock, "rock-east-outer");

  // South cliff cheeks framing the 9 m wide cave mouth (x in [-4.5, +4.5] is open water).
  addBoxMesh(nearGroup, colliders, origin, -20, -4.5, -6.0, 6.5, 6.0, 26.0, matRockDark, "rock-south-west-cheek");
  addBoxMesh(nearGroup, colliders, origin, 4.5, 20, -6.0, 6.5, 6.0, 26.0, matRockDark, "rock-south-east-cheek");

  // North bluff (cave back wall + lighthouse foundation plateau).
  addBoxMesh(nearGroup, colliders, origin, -20, 20, -6.0, 11.0, -28.0, -8.0, matRock, "rock-north-bluff");

  // Solid rock roof over the cave tunnel and chamber (y >= 4.2 leaves ample swim/boat clearance).
  addBoxMesh(nearGroup, colliders, origin, -10.5, 10.5, 4.2, 9.0, -8.5, 25.5, matRockDark, "rock-cave-roof");

  // Low outer coastal rock shelves rounding out the ~60 m diameter footprint.
  addBoxMesh(nearGroup, colliders, origin, -30.0, -27.5, -5.0, 1.8, -10, 12, matRockDark, "rock-west-shelf");
  addBoxMesh(nearGroup, colliders, origin, 27.5, 30.0, -5.0, 1.4, -14, -6, matRockDark, "rock-east-shelf-n");
  addBoxMesh(nearGroup, colliders, origin, 27.5, 30.0, -5.0, 1.5, 4, 14, matRockDark, "rock-east-shelf-s");
  addBoxMesh(nearGroup, colliders, origin, -12, 12, -5.0, 2.2, -30.0, -27.5, matRockDark, "rock-north-shelf");

  // Grassy top caps (visual dressing, thin so they don't eat headroom)
  addBoxMesh(nearGroup, colliders, origin, -18, 18, 11.0, 11.2, -26, -10, matGrass, "cap-north-grass", false);
  addBoxMesh(nearGroup, colliders, origin, -26, -12, 8.5, 8.7, -15, 15, matGrass, "cap-west-grass", false);

  // Subtle corner ledges along the back wall of the cave chamber for smuggled crates
  // (central swim path x in [-5, +5], z in [-4, +32] remains completely clear!).
  addBoxMesh(nearGroup, colliders, origin, -9.8, -5.8, -4.5, 0.25, -7.8, -3.5, matRockDark, "cave-ledge-west");
  addBoxMesh(nearGroup, colliders, origin, -1.6, 1.6, -4.5, 0.25, -7.8, -4.6, matRockDark, "cave-ledge-north");
  addBoxMesh(nearGroup, colliders, origin, 5.8, 9.8, -4.5, 0.25, -7.8, -3.5, matRockDark, "cave-ledge-east");

  // Smuggled crate stacks resting on the corner ledges (visual props)
  for (const spot of GULL_ROCK_SPEC.crateSpots) {
    addBoxMesh(
      nearGroup,
      colliders,
      origin,
      spot.x - 0.6, spot.x + 0.6,
      0.25, 1.05,
      spot.z - 0.5, spot.z + 0.5,
      matCrate,
      `crate-${spot.id}`,
      false,
    );
  }

  // ---- Lighthouse on north bluff (x=0, z=-18, base y=11.0) ----
  const lx = 0;
  const lz = -18;
  const lhBaseY = 11.0;
  const segH = 3.2;
  for (let i = 0; i < 4; i++) {
    const r0 = 3.0 - i * 0.22;
    const r1 = 3.0 - (i + 1) * 0.22;
    addCylMesh(
      nearGroup,
      lx, lhBaseY + segH * (i + 0.5), lz,
      r1, r0, segH, 10,
      i % 2 === 1 ? matLhRed : matLhWhite,
      `lighthouse-ring-${i}`,
    );
  }
  const lanternBaseY = lhBaseY + segH * 4;
  // Gallery deck, glass lantern housing, roof cap and beacon core (no real Three.js light)
  addCylMesh(nearGroup, lx, lanternBaseY + 0.2, lz, 2.75, 2.75, 0.4, 10, matSteel, "lighthouse-gallery");
  addCylMesh(nearGroup, lx, lanternBaseY + 1.5, lz, 1.75, 1.75, 2.2, 8, matGlass, "lighthouse-glass");
  addCylMesh(nearGroup, lx, lanternBaseY + 1.5, lz, 0.65, 0.65, 1.1, 8, matBeacon, "lighthouse-beacon");
  addCylMesh(nearGroup, lx, lanternBaseY + 3.1, lz, 0.2, 2.1, 1.2, 10, matLhRed, "lighthouse-dome");

  // Solid tower collider matching base cylinder envelope (leaves lampSwitch at z=-13.2 clear)
  colliders.push({
    tag: "lighthouse-tower",
    x0: cx - 3.2,
    x1: cx + 3.2,
    y0: seaY + lhBaseY,
    y1: seaY + lanternBaseY + 3.6,
    z0: cz + lz - 3.2,
    z1: cz + lz + 3.2,
  });

  // Lamp switch control box standing just outside the tower face at (0, 11.0, -13.2)
  addBoxMesh(nearGroup, colliders, origin, -0.45, 0.45, 11.0, 12.35, -13.65, -12.95, matSteel, "lamp-switch-box", false);
  addBoxMesh(nearGroup, colliders, origin, -0.18, 0.18, 11.85, 12.15, -12.95, -12.88, matSwitch, "lamp-switch-indicator", false);

  // ---- Smugglers' dock on east lee shore ----
  // Extends from east rock edge (x=27) out to deep water (x=38), clear mooring at x=40.5
  addBoxMesh(nearGroup, colliders, origin, 27.0, 38.0, 0.75, 1.1, -5.0, 3.0, matWood, "smugglers-dock-deck");
  const pilings = [
    [29.5, -4.4], [29.5, 2.4],
    [34.0, -4.4], [34.0, 2.4],
    [37.4, -4.4], [37.4, 2.4],
  ];
  for (let i = 0; i < pilings.length; i++) {
    const [px, pz] = pilings[i];
    addCylMesh(nearGroup, px, -2.0, pz, 0.24, 0.26, 6.2, 6, matWood, `dock-piling-${i}`);
  }
  addCylMesh(nearGroup, 37.0, 1.35, -4.2, 0.18, 0.22, 0.55, 6, matSteel, "dock-bollard-n");
  addCylMesh(nearGroup, 37.0, 1.35, 2.2, 0.18, 0.22, 0.55, 6, matSteel, "dock-bollard-s");

  // ---- Far LOD: lightweight 3-mesh silhouette ----
  addCylMesh(farGroup, 0, 2.5, 0, 18.0, 30.0, 11.0, 7, matRock, "gull-rock-far-mound");
  addCylMesh(farGroup, lx, lhBaseY + 6.5, lz, 1.9, 3.0, 13.0, 6, matLhWhite, "gull-rock-far-tower");
  addCylMesh(farGroup, lx, lhBaseY + 14.2, lz, 0.2, 2.1, 2.4, 6, matLhRed, "gull-rock-far-cap");

  rootGroup.add(nearGroup);
  rootGroup.add(farGroup);
  if (scene && typeof scene.add === "function") scene.add(rootGroup);

  // World-space navigation & interaction points
  const points = {
    lighthouse: worldPt(origin, GULL_ROCK_SPEC.points.lighthouse),
    lampSwitch: worldPt(origin, GULL_ROCK_SPEC.points.lampSwitch),
    caveMouth: worldPt(origin, GULL_ROCK_SPEC.points.caveMouth),
    caveCenter: worldPt(origin, GULL_ROCK_SPEC.points.caveCenter),
    dock: worldPt(origin, GULL_ROCK_SPEC.points.dock),
    mooringPoint: worldPt(origin, GULL_ROCK_SPEC.points.mooringPoint),
  };

  const crateSpots = GULL_ROCK_SPEC.crateSpots.map((s) => ({
    id: s.id,
    x: cx + s.x,
    y: seaY + s.y,
    z: cz + s.z,
  }));

  const caveBoxes = [
    {
      x0: cx + GULL_ROCK_SPEC.cave.tunnel.x0,
      x1: cx + GULL_ROCK_SPEC.cave.tunnel.x1,
      y0: seaY + GULL_ROCK_SPEC.cave.tunnel.y0,
      y1: seaY + GULL_ROCK_SPEC.cave.tunnel.y1,
      z0: cz + GULL_ROCK_SPEC.cave.tunnel.z0,
      z1: cz + GULL_ROCK_SPEC.cave.tunnel.z1,
    },
    {
      x0: cx + GULL_ROCK_SPEC.cave.chamber.x0,
      x1: cx + GULL_ROCK_SPEC.cave.chamber.x1,
      y0: seaY + GULL_ROCK_SPEC.cave.chamber.y0,
      y1: seaY + GULL_ROCK_SPEC.cave.chamber.y1,
      z0: cz + GULL_ROCK_SPEC.cave.chamber.z0,
      z1: cz + GULL_ROCK_SPEC.cave.chamber.z1,
    },
  ];

  // Live entity arrays stay empty while nobody is near and no heist is active.
  const spawned = { guards: [], boats: [] };

  function isSolid(x, y, z, radius = 0) {
    for (let i = 0; i < colliders.length; i++) {
      if (hitsBox(colliders[i], x, y, z, radius)) return true;
    }
    return false;
  }

  function isCaveClear(x, y, z, radius = 0.6) {
    const inCaveVolume = insideBox(caveBoxes[0], x, y, z) || insideBox(caveBoxes[1], x, y, z);
    if (!inCaveVolume) return false;
    return !isSolid(x, y, z, radius);
  }

  const lod = createIsleLod({
    center: { x: cx, z: cz },
    lodDist,
    nearGroup,
    farGroup,
    onActivate: opts.onActivate || null,
    onDeactivate: opts.onDeactivate || null,
  });

  function dispose() {
    lod.dispose();
    if (rootGroup.parent && typeof rootGroup.parent.remove === "function") {
      rootGroup.parent.remove(rootGroup);
    }
    disposeGroup(nearGroup);
    disposeGroup(farGroup);
    spawned.guards.length = 0;
    spawned.boats.length = 0;
  }

  return {
    id: GULL_ROCK_SPEC.id,
    spec: GULL_ROCK_SPEC,
    center: { x: cx, z: cz },
    seaY,
    rootGroup,
    nearGroup,
    farGroup,
    colliders,
    points,
    crateSpots,
    spawned,
    lod,
    isSolid,
    isCaveClear,
    dispose,
  };
}

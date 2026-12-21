// Stage 41.2: The Wreck (sunken cargo ship 15-25 m deep between Gull Rock and Coral Key).
// Standalone lightweight Three.js geometry + collision layout:
// - Solid outer hull (bow, stern, bridge, port wall, floor, ceiling)
// - Open swimmable strongroom compartment entered via a cut-open starboard door
// - Air-tank drop line & surface buoy marker directly outside the cut door
// - Shared far-LOD silhouette beyond 300 m; zero guards/boats/divers spawned while idle
import * as THREE from "three";
import { ISLE_LOD_DIST, createIsleLod } from "./far-lod.js";

export const WRECK_SPEC = Object.freeze({
  id: "wreck",
  name: "Sunken Cargo Wreck",
  // Roughly midway between Gull Rock (-330, 580) and Coral Key (-20, 770)
  defaultCenter: Object.freeze({ x: -180, z: 690 }), // docs/handoff/sea.md (41.1): between Gull Rock and Coral Key, ~22 m deep
  defaultSeaY: 0,
  depth: 20, // 20 m below sea surface (within the 15-25 m spec range)
  length: 44,
  beam: 11,
  lodDist: ISLE_LOD_DIST,
  // Local coordinates relative to wreck center (cx, seaY - depth, cz)
  strongroom: Object.freeze({
    interior: Object.freeze({ x0: -6.0, x1: 6.0, y0: -3.0, y1: 2.2, z0: -4.5, z1: 4.5 }),
    doorway: Object.freeze({ x0: -2.2, x1: 2.2, y0: -3.0, y1: 1.4, z0: 4.4, z1: 6.5 }),
  }),
  // Local points relative to wreck center (cx, seaY - depth, cz) unless noted as surface
  points: Object.freeze({
    strongroomCenter: Object.freeze({ x: 0, y: -0.6, z: 0 }),
    strongroomDoor: Object.freeze({ x: 0, y: -0.8, z: 5.0 }),
    strongroomApproach: Object.freeze({ x: 0, y: -0.8, z: 9.0 }),
    airTankDrop: Object.freeze({ x: 3.2, y: 0.4, z: 7.5 }),
    surfaceBuoy: Object.freeze({ x: 3.2, y: 0.3, z: 7.5, atSurface: true }),
    winchPoint: Object.freeze({ x: 3.2, y: 0.0, z: 7.5, atSurface: true }),
  }),
  lootSpots: Object.freeze([
    Object.freeze({ id: "ledger-safe-port", x: -3.6, y: -2.0, z: -2.8 }),
    Object.freeze({ id: "bullion-rack-port", x: 3.6, y: -2.0, z: -2.8 }),
  ]),
  // Data descriptors only — nothing spawns until lod.active is true
  diverSpawns: Object.freeze([
    Object.freeze({ id: "rival-diver-a", role: "diver", x: 6.0, y: 1.0, z: 12.0 }),
    Object.freeze({ id: "rival-diver-b", role: "diver", x: -6.0, y: 1.5, z: 13.0 }),
  ]),
  boatSpawns: Object.freeze([
    Object.freeze({ id: "rival-salvage-boat", kind: "boat", x: 3.2, y: 0, z: 14.0, atSurface: true }),
  ]),
});

function stdMat(color, roughness = 0.9, metalness = 0.25) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

function addBoxMesh(group, colliders, { cx, wreckY, cz }, x0, x1, y0, y1, z0, z1, mat, tag, solid = true) {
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
      y0: wreckY + y0,
      y1: wreckY + y1,
      z0: cz + z0,
      z1: cz + z1,
    });
  }
  return mesh;
}

function addCylMesh(group, x, y, z, rTop, rBot, h, seg, mat, tag, rz = 0) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, seg), mat);
  mesh.position.set(x, y, z);
  if (rz) mesh.rotation.z = rz;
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

export function buildWreck(scene = null, opts = {}) {
  const centerIn = opts.center || WRECK_SPEC.defaultCenter;
  const cx = Number(centerIn.x) || 0;
  const cz = Number(centerIn.z) || 0;
  const seaY = opts.seaY !== undefined ? Number(opts.seaY) : WRECK_SPEC.defaultSeaY;
  const depth = opts.depth !== undefined ? Number(opts.depth) : WRECK_SPEC.depth;
  const wreckY = seaY - depth;
  const lodDist = opts.lodDist !== undefined ? Number(opts.lodDist) : WRECK_SPEC.lodDist;
  const origin = { cx, wreckY, cz };

  const rootGroup = new THREE.Group();
  rootGroup.name = "isle-wreck";
  rootGroup.position.set(cx, wreckY, cz);
  rootGroup.matrixAutoUpdate = false;
  rootGroup.updateMatrix();

  const nearGroup = new THREE.Group();
  nearGroup.name = "wreck-near";
  const farGroup = new THREE.Group();
  farGroup.name = "wreck-far";

  const colliders = [];

  // ---- Palette (oxidized steel, rust deck, kelp-tinted superstructure, salvage buoy) ----
  const matHull = stdMat(0x3a4349, 0.88, 0.35);
  const matKeel = stdMat(0x252b30, 0.92, 0.25);
  const matRust = stdMat(0x633c2b, 0.95, 0.15);
  const matBridge = stdMat(0x3e4e4a, 0.86, 0.2);
  const matLoot = stdMat(0xb69546, 0.45, 0.65);
  const matBuoy = new THREE.MeshBasicMaterial({ color: 0xe66a2e });
  const matDoorGlow = new THREE.MeshBasicMaterial({ color: 0xebb142 });
  const matRope = stdMat(0xc7b690, 0.95, 0.0);

  // ---- Near LOD: sunken freighter hull split cleanly around the strongroom ----
  // Solid bow section (+6..+22) and stern section (-22..-6)
  addBoxMesh(nearGroup, colliders, origin, 6.0, 22.0, -4.0, 2.5, -5.5, 5.5, matHull, "hull-bow");
  addBoxMesh(nearGroup, colliders, origin, -22.0, -6.0, -4.0, 2.5, -5.5, 5.5, matHull, "hull-stern");
  // Deck rust plates (visual)
  addBoxMesh(nearGroup, colliders, origin, 6.2, 21.5, 2.5, 2.65, -5.2, 5.2, matRust, "deck-bow", false);
  addBoxMesh(nearGroup, colliders, origin, -21.5, -6.2, 2.5, 2.65, -5.2, 5.2, matRust, "deck-stern", false);

  // Aft wheelhouse / bridge tower
  addBoxMesh(nearGroup, colliders, origin, -19.0, -11.0, 2.5, 8.5, -4.0, 4.0, matBridge, "hull-bridge");

  // Strongroom compartment (-6..+6) — solid floor, ceiling, port wall, split starboard wall
  addBoxMesh(nearGroup, colliders, origin, -6.0, 6.0, -4.0, -3.0, -5.5, 5.5, matKeel, "strongroom-floor");
  addBoxMesh(nearGroup, colliders, origin, -6.0, 6.0, 2.2, 3.0, -5.5, 5.5, matRust, "strongroom-ceiling");
  addBoxMesh(nearGroup, colliders, origin, -6.0, 6.0, -3.0, 2.2, -5.5, -4.5, matHull, "strongroom-port-wall");
  addBoxMesh(nearGroup, colliders, origin, -6.0, -2.2, -3.0, 2.2, 4.5, 5.5, matHull, "strongroom-stbd-left");
  addBoxMesh(nearGroup, colliders, origin, 2.2, 6.0, -3.0, 2.2, 4.5, 5.5, matHull, "strongroom-stbd-right");
  addBoxMesh(nearGroup, colliders, origin, -2.2, 2.2, 1.4, 2.2, 4.5, 5.5, matHull, "strongroom-stbd-lintel");

  // Amber cut-torch rim around the 4.4 m x 4.4 m breach doorway so divers spot the entrance
  addBoxMesh(nearGroup, colliders, origin, -2.22, -2.08, -2.9, 1.4, 5.45, 5.58, matDoorGlow, "door-glow-l", false);
  addBoxMesh(nearGroup, colliders, origin, 2.08, 2.22, -2.9, 1.4, 5.45, 5.58, matDoorGlow, "door-glow-r", false);
  addBoxMesh(nearGroup, colliders, origin, -2.22, 2.22, 1.32, 1.46, 5.45, 5.58, matDoorGlow, "door-glow-top", false);

  // Strongroom interior ledger safe & bullion rack against the port wall
  for (const spot of WRECK_SPEC.lootSpots) {
    addBoxMesh(
      nearGroup,
      colliders,
      origin,
      spot.x - 0.85, spot.x + 0.85,
      -3.0, -1.65,
      spot.z - 0.75, spot.z + 0.75,
      matLoot,
      `loot-${spot.id}`,
      false,
    );
  }

  // Tilted cargo mast & bow container for recognizable wreck silhouette
  addCylMesh(nearGroup, 12.0, 6.2, 0, 0.25, 0.35, 8.2, 6, matRust, "wreck-mast", -0.18);
  addBoxMesh(nearGroup, colliders, origin, 13.5, 19.0, 2.65, 5.0, -2.4, 2.4, matBridge, "deck-container", false);

  // Air-tank drop line from salvage buoy down to the cut-open strongroom exterior
  const drop = WRECK_SPEC.points.airTankDrop;
  const lineBotY = -3.5;
  const lineTopY = depth + 0.1;
  addCylMesh(nearGroup, drop.x, (lineBotY + lineTopY) * 0.5, drop.z, 0.05, 0.05, lineTopY - lineBotY, 5, matRope, "air-tank-line");
  addCylMesh(nearGroup, drop.x, depth + 0.3, drop.z, 0.65, 0.65, 0.9, 8, matBuoy, "wreck-surface-buoy");

  // ---- Far LOD: lightweight 2-mesh silhouette (faint hull block + surface marker buoy) ----
  addBoxMesh(farGroup, colliders, origin, -22.0, 22.0, -4.0, 3.0, -5.5, 5.5, matHull, "wreck-far-hull", false);
  addCylMesh(farGroup, drop.x, depth + 0.3, drop.z, 0.75, 0.75, 1.0, 6, matBuoy, "wreck-far-buoy");

  rootGroup.add(nearGroup);
  rootGroup.add(farGroup);
  if (scene && typeof scene.add === "function") scene.add(rootGroup);

  const toWorldPoint = (p) => ({
    x: cx + p.x,
    y: (p.atSurface ? seaY : wreckY) + p.y,
    z: cz + p.z,
  });

  const points = {
    strongroomCenter: toWorldPoint(WRECK_SPEC.points.strongroomCenter),
    strongroomDoor: toWorldPoint(WRECK_SPEC.points.strongroomDoor),
    strongroomApproach: toWorldPoint(WRECK_SPEC.points.strongroomApproach),
    airTankDrop: toWorldPoint(WRECK_SPEC.points.airTankDrop),
    surfaceBuoy: toWorldPoint(WRECK_SPEC.points.surfaceBuoy),
    winchPoint: toWorldPoint(WRECK_SPEC.points.winchPoint),
  };

  const lootSpots = WRECK_SPEC.lootSpots.map((s) => ({
    id: s.id,
    x: cx + s.x,
    y: wreckY + s.y,
    z: cz + s.z,
  }));

  const strongroomBoxes = [
    {
      x0: cx + WRECK_SPEC.strongroom.interior.x0,
      x1: cx + WRECK_SPEC.strongroom.interior.x1,
      y0: wreckY + WRECK_SPEC.strongroom.interior.y0,
      y1: wreckY + WRECK_SPEC.strongroom.interior.y1,
      z0: cz + WRECK_SPEC.strongroom.interior.z0,
      z1: cz + WRECK_SPEC.strongroom.interior.z1,
    },
    {
      x0: cx + WRECK_SPEC.strongroom.doorway.x0,
      x1: cx + WRECK_SPEC.strongroom.doorway.x1,
      y0: wreckY + WRECK_SPEC.strongroom.doorway.y0,
      y1: wreckY + WRECK_SPEC.strongroom.doorway.y1,
      z0: cz + WRECK_SPEC.strongroom.doorway.z0,
      z1: cz + WRECK_SPEC.strongroom.doorway.z1,
    },
  ];

  // Live entity arrays stay empty while nobody is near and no heist is active.
  const spawned = { guards: [], boats: [], divers: [] };

  function isSolid(x, y, z, radius = 0) {
    for (let i = 0; i < colliders.length; i++) {
      if (hitsBox(colliders[i], x, y, z, radius)) return true;
    }
    return false;
  }

  function isStrongroomClear(x, y, z, radius = 0.6) {
    const inStrongroom = insideBox(strongroomBoxes[0], x, y, z) || insideBox(strongroomBoxes[1], x, y, z);
    if (!inStrongroom) return false;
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
    spawned.divers.length = 0;
  }

  return {
    id: WRECK_SPEC.id,
    spec: WRECK_SPEC,
    center: { x: cx, z: cz },
    seaY,
    depth,
    wreckY,
    rootGroup,
    nearGroup,
    farGroup,
    colliders,
    points,
    lootSpots,
    spawned,
    lod,
    isSolid,
    isStrongroomClear,
    dispose,
  };
}

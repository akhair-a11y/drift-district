// Stage 41.5: Saltpan Rig — ~80 m offshore steel platform ~500 m east of the city shore.
// Stub module built to work standalone (and with headless checks) before 41.1 expands the far sea
// and before 41.10 attaches the Saltpan Rig heist logic. Original Drift District industrial design.
// Zero guards are spawned while idle; heist waves are owned by 41.6 / 41.10.
import * as THREE from "three";
import { SEA_Y } from "../world-plan.js";

const WATER_Y = SEA_Y;
const DOCK_Y = WATER_Y + 1.4;
const LOWER_DECK_Y = WATER_Y + 10.2;
const UPPER_DECK_Y = WATER_Y + 15.2;
const HELIPAD_Y = WATER_Y + 16.0;
const SEABED_Y = WATER_Y - 26.0;

export const SALTPAN_RIG_SPEC = Object.freeze({
  id: "saltpan-rig",
  name: "Saltpan Rig",
  footprint: Object.freeze({ width: 80, depth: 80 }),
  defaultCenter: Object.freeze({ x: 830, z: -60 }), // docs/handoff/sea.md (41.1): ~500 m east of the marina shore
  seaY: WATER_Y,
  lodDist: 300,
  levels: Object.freeze({
    seabedY: SEABED_Y,
    seaY: WATER_Y,
    dockY: DOCK_Y,
    lowerDeckY: LOWER_DECK_Y,
    upperDeckY: UPPER_DECK_Y,
    helipadY: HELIPAD_Y,
  }),
  localPoints: Object.freeze({
    serverTerminal: Object.freeze({ x: 20, y: LOWER_DECK_Y + 1.0, z: -20, radius: 2.4, label: "Server Terminal" }),
    craneControls: Object.freeze({ x: -16.0, y: LOWER_DECK_Y + 1.2, z: 18, radius: 2.5, label: "Crane Controls" }),
    helipad: Object.freeze({ x: 20, y: HELIPAD_Y + 0.1, z: 20, radius: 9.0, label: "Helipad" }),
    boatDock: Object.freeze({ x: -34, y: DOCK_Y + 0.1, z: 0, radius: 5.5, label: "Boat Landing Dock" }),
    serverRoomCenter: Object.freeze({ x: 20, y: LOWER_DECK_Y, z: -20, width: 16, depth: 14, height: 4.8 }),
    catwalkStart: Object.freeze({ x: 6, y: UPPER_DECK_Y, z: -12 }),
    catwalkEnd: Object.freeze({ x: 20, y: UPPER_DECK_Y, z: 8 }),
  }),
});

function countStats(root) {
  let meshes = 0;
  let triangles = 0;
  root.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry) return;
    meshes += 1;
    const g = obj.geometry;
    if (g.index) triangles += g.index.count / 3;
    else if (g.attributes && g.attributes.position) triangles += g.attributes.position.count / 3;
  });
  return { meshes, triangles: Math.round(triangles) };
}

function disposeSubtree(root) {
  const geos = new Set();
  const mats = new Set();
  root.traverse((obj) => {
    if (obj.geometry) geos.add(obj.geometry);
    if (obj.material) {
      if (Array.isArray(obj.material)) obj.material.forEach((m) => mats.add(m));
      else mats.add(obj.material);
    }
  });
  for (const g of geos) g.dispose();
  for (const m of mats) m.dispose();
}

function makeBox(geoCache, key, w, h, d, mat, x, y, z, name = "") {
  let geo = geoCache.get(key);
  if (!geo) {
    geo = new THREE.BoxGeometry(w, h, d);
    geoCache.set(key, geo);
  }
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  if (name) mesh.name = name;
  return mesh;
}

function addLocalCollider(list, cx, cz, lx0, lx1, lz0, lz1, y0, h, kind, tag) {
  list.push({
    x0: cx + Math.min(lx0, lx1),
    x1: cx + Math.max(lx0, lx1),
    z0: cz + Math.min(lz0, lz1),
    z1: cz + Math.max(lz0, lz1),
    y0,
    h,
    kind,
    tag,
  });
}

function addStrut(group, mat, ax, ay, az, bx, by, bz, radius) {
  const start = new THREE.Vector3(ax, ay, az);
  const end = new THREE.Vector3(bx, by, bz);
  const dir = new THREE.Vector3().subVectors(end, start);
  const len = dir.length();
  const geo = new THREE.CylinderGeometry(radius, radius, len, 6);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.addVectors(start, end).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  group.add(mesh);
  return mesh;
}

function toWorldPoint(cx, cz, yOffset, p) {
  return { x: cx + p.x, y: p.y + yOffset, z: cz + p.z, radius: p.radius, label: p.label };
}

/**
 * Build the Saltpan Rig offshore platform (~80 m × 80 m) with near/far LOD swap.
 * Spawns zero guards when idle; call `updateLod(x, z, { heistActive })` each frame/tick.
 */
export function buildSaltpanRig(scene, opts = {}) {
  const center = opts.center ?? SALTPAN_RIG_SPEC.defaultCenter;
  const cx = center.x;
  const cz = center.z;
  const lodDist = opts.lodDist ?? SALTPAN_RIG_SPEC.lodDist;
  const seaY = opts.seaY ?? SALTPAN_RIG_SPEC.seaY;
  const yOff = seaY - WATER_Y;

  const dockY = DOCK_Y + yOff;
  const deckY = LOWER_DECK_Y + yOff;
  const upperY = UPPER_DECK_Y + yOff;
  const heliY = HELIPAD_Y + yOff;
  const bedY = SEABED_Y + yOff;

  const root = new THREE.Group();
  root.name = "saltpan_rig";
  root.position.set(cx, 0, cz);

  const nearGroup = new THREE.Group();
  nearGroup.name = "saltpan_rig_near";
  const farGroup = new THREE.Group();
  farGroup.name = "saltpan_rig_far";
  farGroup.visible = false;

  const geoCache = new Map();
  const colliders = [];

  // Shared industrial palette (original Drift District offshore colors)
  const matSteel = new THREE.MeshStandardMaterial({ color: 0x3b4652, roughness: 0.78, metalness: 0.55 });
  const matDeck = new THREE.MeshStandardMaterial({ color: 0x4b545e, roughness: 0.88, metalness: 0.35 });
  const matRust = new THREE.MeshStandardMaterial({ color: 0x8f3f31, roughness: 0.82, metalness: 0.25 });
  const matAmber = new THREE.MeshStandardMaterial({ color: 0xd99b26, roughness: 0.58, metalness: 0.25 });
  const matTeal = new THREE.MeshStandardMaterial({ color: 0x2f7d84, roughness: 0.62, metalness: 0.28 });
  const matWall = new THREE.MeshStandardMaterial({ color: 0xc8cfd4, roughness: 0.72, metalness: 0.18 });
  const matPad = new THREE.MeshStandardMaterial({ color: 0x2d343b, roughness: 0.9, metalness: 0.12 });
  const matMark = new THREE.MeshBasicMaterial({ color: 0xf0c954 });
  const matTerminal = new THREE.MeshStandardMaterial({
    color: 0x1b2d36,
    emissive: 0x28c7d4,
    emissiveIntensity: 0.45,
    roughness: 0.35,
    metalness: 0.5,
  });
  const matBeacon = new THREE.MeshStandardMaterial({
    color: 0xffb347,
    emissive: 0xff8c1a,
    emissiveIntensity: 0.5,
    roughness: 0.3,
  });

  // ---- NEAR GROUP (within lodDist) ----
  // 1. Corner steel legs descending to seabed
  const legH = deckY - bedY;
  const legGeo = new THREE.CylinderGeometry(2.1, 2.5, legH, 8);
  const legCoords = [
    [-31, -31],
    [31, -31],
    [-31, 31],
    [31, 31],
  ];
  for (let i = 0; i < legCoords.length; i++) {
    const [lx, lz] = legCoords[i];
    const leg = new THREE.Mesh(legGeo, matSteel);
    leg.position.set(lx, bedY + legH * 0.5, lz);
    leg.name = `rig_leg_${i}`;
    nearGroup.add(leg);

    const collarGeo = new THREE.CylinderGeometry(2.6, 2.6, 1.8, 8);
    const collar = new THREE.Mesh(collarGeo, matRust);
    collar.position.set(lx, seaY + 0.5, lz);
    nearGroup.add(collar);

    addLocalCollider(colliders, cx, cz, lx - 2.3, lx + 2.3, lz - 2.3, lz + 2.3, seaY - 2, deckY, "leg", `leg_${i}`);
  }

  // Diagonal cross-bracing between corner legs above waterline
  addStrut(nearGroup, matSteel, -31, seaY + 1.2, -31, 31, deckY - 0.8, -31, 0.48);
  addStrut(nearGroup, matSteel, 31, seaY + 1.2, -31, -31, deckY - 0.8, -31, 0.48);
  addStrut(nearGroup, matSteel, -31, seaY + 1.2, 31, 31, deckY - 0.8, 31, 0.48);
  addStrut(nearGroup, matSteel, 31, seaY + 1.2, 31, -31, deckY - 0.8, 31, 0.48);

  // 2. Main cargo deck (80 m × 80 m footprint: x in [-40, 40], z in [-40, 40])
  const deckThickness = 1.4;
  nearGroup.add(makeBox(geoCache, "deck_main", 80, deckThickness, 80, matDeck, 0, deckY - deckThickness * 0.5, 0, "cargo_deck"));
  addLocalCollider(colliders, cx, cz, -40, 40, -40, 40, deckY - deckThickness, deckY, "deck", "cargo_deck");

  // Perimeter yellow safety trim & low railings
  nearGroup.add(makeBox(geoCache, "trim_n", 80, 0.9, 0.4, matAmber, 0, deckY + 0.45, -39.8, "rail_n"));
  nearGroup.add(makeBox(geoCache, "trim_s", 80, 0.9, 0.4, matAmber, 0, deckY + 0.45, 39.8, "rail_s"));
  nearGroup.add(makeBox(geoCache, "trim_e", 0.4, 0.9, 80, matAmber, 39.8, deckY + 0.45, 0, "rail_e"));
  // West rail leaves an entry gap for the boat landing stair
  nearGroup.add(makeBox(geoCache, "trim_wn", 0.4, 0.9, 32, matAmber, -39.8, deckY + 0.45, -24, "rail_wn"));
  nearGroup.add(makeBox(geoCache, "trim_ws", 0.4, 0.9, 32, matAmber, -39.8, deckY + 0.45, 24, "rail_ws"));

  // 3. Cargo containers on the west-north deck
  const containerSpecs = [
    [-22, -26, 12, 2.8, 3.0, matRust, "container_0"],
    [-22, -21.5, 12, 2.8, 3.0, matTeal, "container_1"],
    [-8, -26, 10, 2.8, 3.0, matAmber, "container_2"],
    [-10, 4, 12, 2.8, 3.0, matRust, "container_3"],
  ];
  for (const [x, z, w, h, d, mat, tag] of containerSpecs) {
    nearGroup.add(makeBox(geoCache, `cont_${w}_${h}_${d}`, w, h, d, mat, x, deckY + h * 0.5, z, tag));
    addLocalCollider(colliders, cx, cz, x - w * 0.5, x + w * 0.5, z - d * 0.5, z + d * 0.5, deckY, deckY + h, "cover", tag);
  }

  // 4. Boat landing dock (west edge, near waterline) + stair flight up to cargo deck
  nearGroup.add(makeBox(geoCache, "boat_dock", 12, 0.8, 18, matDeck, -34, dockY - 0.4, 0, "boat_dock"));
  nearGroup.add(makeBox(geoCache, "dock_trim", 0.6, 0.6, 18, matRust, -39.7, dockY + 0.1, 0, "dock_fender"));
  addLocalCollider(colliders, cx, cz, -40, -28, -9, 9, dockY - 0.8, dockY, "deck", "boat_dock");

  // Stair flights (6 stepped treads from dockY up to deckY on west edge)
  const stairSteps = 6;
  for (let i = 0; i < stairSteps; i++) {
    const t = (i + 0.5) / stairSteps;
    const sy = dockY + t * (deckY - dockY);
    const sx = -28.5 - (1 - t) * 4.5;
    const sz = -7.5 + t * 5.0;
    nearGroup.add(makeBox(geoCache, "stair_tread", 3.6, 0.35, 2.4, matSteel, sx, sy, sz, `dock_stair_${i}`));
  }

  // 5. Server room cabin (north-east quadrant, doorway open on west wall)
  const srX = 20;
  const srZ = -20;
  const srW = 16;
  const srD = 14;
  const srH = 4.8;
  // Back (east), north, south walls, split west wall leaving 4 m doorway facing the deck
  nearGroup.add(makeBox(geoCache, "sr_east", 0.6, srH, srD, matWall, srX + srW * 0.5 - 0.3, deckY + srH * 0.5, srZ, "server_wall_e"));
  nearGroup.add(makeBox(geoCache, "sr_north", srW, srH, 0.6, matWall, srX, deckY + srH * 0.5, srZ - srD * 0.5 + 0.3, "server_wall_n"));
  nearGroup.add(makeBox(geoCache, "sr_south", srW, srH, 0.6, matWall, srX, deckY + srH * 0.5, srZ + srD * 0.5 - 0.3, "server_wall_s"));
  nearGroup.add(makeBox(geoCache, "sr_west_a", 0.6, srH, 5, matWall, srX - srW * 0.5 + 0.3, deckY + srH * 0.5, srZ - 4.5, "server_wall_wn"));
  nearGroup.add(makeBox(geoCache, "sr_west_b", 0.6, srH, 5, matWall, srX - srW * 0.5 + 0.3, deckY + srH * 0.5, srZ + 4.5, "server_wall_ws"));
  nearGroup.add(makeBox(geoCache, "sr_roof", srW + 0.8, 0.5, srD + 0.8, matTeal, srX, deckY + srH + 0.25, srZ, "server_roof"));

  addLocalCollider(colliders, cx, cz, srX + srW * 0.5 - 0.6, srX + srW * 0.5, srZ - srD * 0.5, srZ + srD * 0.5, deckY, deckY + srH, "wall", "server_wall_e");
  addLocalCollider(colliders, cx, cz, srX - srW * 0.5, srX + srW * 0.5, srZ - srD * 0.5, srZ - srD * 0.5 + 0.6, deckY, deckY + srH, "wall", "server_wall_n");
  addLocalCollider(colliders, cx, cz, srX - srW * 0.5, srX + srW * 0.5, srZ + srD * 0.5 - 0.6, srZ + srD * 0.5, deckY, deckY + srH, "wall", "server_wall_s");
  addLocalCollider(colliders, cx, cz, srX - srW * 0.5, srX - srW * 0.5 + 0.6, srZ - 7, srZ - 2, deckY, deckY + srH, "wall", "server_wall_wn");
  addLocalCollider(colliders, cx, cz, srX - srW * 0.5, srX - srW * 0.5 + 0.6, srZ + 2, srZ + 7, deckY, deckY + srH, "wall", "server_wall_ws");

  // Server racks + interactive download terminal inside
  nearGroup.add(makeBox(geoCache, "rack", 1.2, 2.6, 2.4, matSteel, srX + 5.2, deckY + 1.3, srZ - 3.5, "server_rack_0"));
  nearGroup.add(makeBox(geoCache, "rack", 1.2, 2.6, 2.4, matSteel, srX + 5.2, deckY + 1.3, srZ + 3.5, "server_rack_1"));
  const terminalMesh = makeBox(geoCache, "terminal", 1.4, 1.3, 0.9, matTerminal, srX, deckY + 0.65, srZ, "server_terminal");
  nearGroup.add(terminalMesh);

  // 6. Upper catwalk & stair connecting server roof level to helipad deck
  nearGroup.add(makeBox(geoCache, "catwalk_deck", 4.0, 0.45, 22, matSteel, 20, upperY - 0.225, -2, "catwalk_main"));
  addLocalCollider(colliders, cx, cz, 18, 22, -13, 9, upperY - 0.45, upperY, "deck", "catwalk_main");
  nearGroup.add(makeBox(geoCache, "catwalk_spur", 14, 0.45, 3.6, matSteel, 12, upperY - 0.225, -12, "catwalk_spur"));
  addLocalCollider(colliders, cx, cz, 5, 19, -13.8, -10.2, upperY - 0.45, upperY, "deck", "catwalk_spur");
  // External stairs from lower deck up to catwalk_spur
  for (let i = 0; i < 6; i++) {
    const t = (i + 0.5) / 6;
    nearGroup.add(makeBox(geoCache, "upper_stair", 2.2, 0.3, 2.0, matSteel, 5 - t * 8, deckY + t * (upperY - deckY), -12, `upper_stair_${i}`));
  }

  // 7. Helipad deck (south-east quadrant) with ring, H mark, and 4 amber corner beacons
  nearGroup.add(makeBox(geoCache, "helipad_base", 22, 0.8, 22, matPad, 20, heliY - 0.4, 20, "helipad_deck"));
  addLocalCollider(colliders, cx, cz, 9, 31, 9, 31, heliY - 0.8, heliY, "deck", "helipad_deck");
  // 4 corner support columns down to main deck
  for (const [hx, hz] of [[11, 11], [29, 11], [11, 29], [29, 29]]) {
    nearGroup.add(makeBox(geoCache, "heli_col", 1.1, heliY - deckY, 1.1, matSteel, hx, deckY + (heliY - deckY) * 0.5, hz));
  }
  const ringGeo = new THREE.RingGeometry(6.8, 7.6, 24);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMesh = new THREE.Mesh(ringGeo, matMark);
  ringMesh.position.set(20, heliY + 0.04, 20);
  nearGroup.add(ringMesh);
  // Painted "H"
  nearGroup.add(makeBox(geoCache, "h_bar_l", 0.9, 0.06, 7.0, matMark, 17.8, heliY + 0.04, 20));
  nearGroup.add(makeBox(geoCache, "h_bar_r", 0.9, 0.06, 7.0, matMark, 22.2, heliY + 0.04, 20));
  nearGroup.add(makeBox(geoCache, "h_bar_c", 4.4, 0.06, 0.9, matMark, 20, heliY + 0.04, 20));
  // 4 perimeter beacon lamps
  const beaconGeo = new THREE.SphereGeometry(0.45, 6, 6);
  for (const [bx, bz] of [[9.8, 9.8], [30.2, 9.8], [9.8, 30.2], [30.2, 30.2]]) {
    const b = new THREE.Mesh(beaconGeo, matBeacon);
    b.position.set(bx, heliY + 0.45, bz);
    nearGroup.add(b);
  }

  // 8. Pedestal cargo crane (south-west quadrant)
  const crX = -20;
  const crZ = 18;
  nearGroup.add(makeBox(geoCache, "crane_base", 5.2, 4.6, 5.2, matAmber, crX, deckY + 2.3, crZ, "crane_pedestal"));
  nearGroup.add(makeBox(geoCache, "crane_cab", 4.0, 2.8, 3.6, matSteel, crX, deckY + 6.0, crZ, "crane_cab"));
  addLocalCollider(colliders, cx, cz, crX - 2.6, crX + 2.6, crZ - 2.6, crZ + 2.6, deckY, deckY + 7.4, "prop", "crane_base");
  addStrut(nearGroup, matAmber, crX, deckY + 6.8, crZ, crX - 18, deckY + 24, crZ + 12, 0.65);
  addStrut(nearGroup, matSteel, crX, deckY + 7.0, crZ - 1.2, crX - 18, deckY + 24, crZ + 12, 0.14);
  // Hoist cable & hook
  addStrut(nearGroup, matSteel, crX - 18, deckY + 24, crZ + 12, crX - 18, deckY + 8, crZ + 12, 0.08);
  nearGroup.add(makeBox(geoCache, "crane_hook", 1.2, 0.9, 1.2, matRust, crX - 18, deckY + 7.6, crZ + 12, "crane_hook"));

  // ---- FAR GROUP (simple silhouette beyond lodDist) ----
  farGroup.add(makeBox(geoCache, "far_deck", 80, 2.2, 80, matDeck, 0, deckY - 1.1, 0, "far_deck"));
  farGroup.add(makeBox(geoCache, "far_legs", 64, deckY - seaY + 4, 64, matSteel, 0, seaY + (deckY - seaY) * 0.5 - 2, 0, "far_legs"));
  farGroup.add(makeBox(geoCache, "far_server", 16, 5.0, 14, matTeal, srX, deckY + 2.5, srZ, "far_server"));
  farGroup.add(makeBox(geoCache, "far_heli", 22, 1.2, 22, matPad, 20, heliY - 0.6, 20, "far_helipad"));
  farGroup.add(makeBox(geoCache, "far_crane", 5.5, 22, 5.5, matAmber, crX, deckY + 11, crZ, "far_crane"));

  root.add(nearGroup);
  root.add(farGroup);
  if (scene && typeof scene.add === "function") scene.add(root);

  // World-space interaction points for 41.10 / mission engine
  const points = {
    serverTerminal: toWorldPoint(cx, cz, yOff, SALTPAN_RIG_SPEC.localPoints.serverTerminal),
    craneControls: toWorldPoint(cx, cz, yOff, SALTPAN_RIG_SPEC.localPoints.craneControls),
    helipad: toWorldPoint(cx, cz, yOff, SALTPAN_RIG_SPEC.localPoints.helipad),
    boatDock: toWorldPoint(cx, cz, yOff, SALTPAN_RIG_SPEC.localPoints.boatDock),
  };

  // Zero guards spawned when idle (41.6 / 41.10 own active heist waves)
  const guards = [];

  let lodMode = "near";
  let heistActiveState = false;

  function updateLod(x, z, state = {}) {
    const dx = x - cx;
    const dz = z - cz;
    const dist = Math.hypot(dx, dz);
    const useNear = dist <= lodDist;
    nearGroup.visible = useNear;
    farGroup.visible = !useNear;
    lodMode = useNear ? "near" : "far";

    const nextHeist = Boolean(state && state.heistActive);
    if (nextHeist !== heistActiveState) {
      heistActiveState = nextHeist;
      matTerminal.emissiveIntensity = heistActiveState ? 1.4 : 0.45;
      matBeacon.emissiveIntensity = heistActiveState ? 1.5 : 0.5;
    }

    return {
      mode: lodMode,
      dist,
      heistActive: heistActiveState,
      guardCount: guards.length,
    };
  }

  function getStats() {
    const near = countStats(nearGroup);
    const far = countStats(farGroup);
    return {
      nearMeshes: near.meshes,
      farMeshes: far.meshes,
      nearTriangles: near.triangles,
      farTriangles: far.triangles,
      colliders: colliders.length,
      guardCount: guards.length,
    };
  }

  function dispose() {
    if (root.parent) root.parent.remove(root);
    disposeSubtree(root);
    geoCache.clear();
  }

  return {
    id: SALTPAN_RIG_SPEC.id,
    center: { x: cx, z: cz },
    lodDist,
    root,
    nearGroup,
    farGroup,
    colliders,
    points,
    guards,
    updateLod,
    getStats,
    dispose,
  };
}

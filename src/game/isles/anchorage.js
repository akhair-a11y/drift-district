// Stage 41.5: The Anchorage — open-water moorings ~350 m south-east of the city shore.
// Three moorings (`superyacht`, `freighter`, `casino_boat`) show faint buoys at all times,
// while vessels remain completely unspawned (`spawned: false`) until their specific heist is active.
// Original Drift District designs; no real brands or copied names.
import * as THREE from "three";
import { SEA_Y } from "../world-plan.js";

const WATER_Y = SEA_Y;

export const ANCHORAGE_SPEC = Object.freeze({
  id: "anchorage",
  name: "The Anchorage",
  defaultCenter: Object.freeze({ x: 550, z: 500 }), // docs/handoff/sea.md (41.1): ~350 m south-east of Coral Point [300, 240]
  seaY: WATER_Y,
  lodDist: 300,
  moorings: Object.freeze([
    Object.freeze({
      kind: "superyacht",
      heistTitle: "The Anchorage Job",
      offset: Object.freeze({ x: -75, z: -45 }),
      heading: 0.35,
      length: 46,
      beam: 10.5,
      deckY: WATER_Y + 2.6,
    }),
    Object.freeze({
      kind: "freighter",
      heistTitle: "Iron Tide",
      offset: Object.freeze({ x: 10, z: 75 }),
      heading: -0.22,
      length: 74,
      beam: 15,
      deckY: WATER_Y + 4.4,
    }),
    Object.freeze({
      kind: "casino_boat",
      heistTitle: "The Lucky Current",
      offset: Object.freeze({ x: 90, z: -30 }),
      heading: 1.05,
      length: 56,
      beam: 14,
      deckY: WATER_Y + 3.2,
    }),
  ]),
});

const KNOWN_KINDS = new Set(ANCHORAGE_SPEC.moorings.map((m) => m.kind));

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

function localToWorld(wx, wz, heading, lx, ly, lz, seaY) {
  const c = Math.cos(heading);
  const s = Math.sin(heading);
  return {
    x: wx + lx * c + lz * s,
    y: seaY + ly,
    z: wz - lx * s + lz * c,
  };
}

function makeRotatedBoxCollider(wx, wz, heading, seaY, lx, lz, w, d, y0Off, y1Off, kind, tag) {
  const c = Math.abs(Math.cos(heading));
  const s = Math.abs(Math.sin(heading));
  const halfW = (w * c + d * s) * 0.5;
  const halfD = (w * s + d * c) * 0.5;
  const center = localToWorld(wx, wz, heading, lx, 0, lz, seaY);
  return {
    x0: center.x - halfW,
    x1: center.x + halfW,
    z0: center.z - halfD,
    z1: center.z + halfD,
    y0: seaY + y0Off,
    h: seaY + y1Off,
    kind,
    tag,
  };
}

function buildBox(w, h, d, mat, x, y, z, name = "") {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y, z);
  if (name) mesh.name = name;
  return mesh;
}

function buildSuperyacht(wx, wz, heading, seaY) {
  const group = new THREE.Group();
  group.name = "vessel_superyacht";
  group.position.set(wx, seaY, wz);
  group.rotation.y = heading;

  const matHull = new THREE.MeshStandardMaterial({ color: 0xf1f4f6, roughness: 0.35, metalness: 0.15 });
  const matDark = new THREE.MeshStandardMaterial({ color: 0x26323c, roughness: 0.5, metalness: 0.4 });
  const matTeak = new THREE.MeshStandardMaterial({ color: 0x9b6e44, roughness: 0.78, metalness: 0.08 });
  const matTeal = new THREE.MeshStandardMaterial({ color: 0x2c8c96, roughness: 0.45, metalness: 0.25 });
  const matChain = new THREE.MeshStandardMaterial({ color: 0x454c54, roughness: 0.7, metalness: 0.75 });
  const matGlass = new THREE.MeshStandardMaterial({ color: 0x203b4a, roughness: 0.2, metalness: 0.65 });

  // Hull + bow taper + teak deck
  group.add(buildBox(10.5, 3.2, 38, matHull, 0, 1.0, 0, "yacht_hull"));
  group.add(buildBox(7.2, 2.8, 10, matHull, 0, 1.2, -21, "yacht_bow"));
  group.add(buildBox(9.8, 0.35, 36, matTeak, 0, 2.7, 0, "yacht_deck"));

  // Multi-deck salon superstructure
  group.add(buildBox(8.2, 3.0, 20, matHull, 0, 4.3, 1, "yacht_salon"));
  group.add(buildBox(8.4, 1.2, 16, matGlass, 0, 4.6, 0.5, "yacht_windows"));
  group.add(buildBox(6.8, 2.4, 12, matTeal, 0, 6.9, 0, "yacht_upper_deck"));

  // Safe room (midship inner vault block) & engine room (aft lower bay)
  group.add(buildBox(3.8, 2.4, 4.0, matDark, 0, 4.0, -3.5, "yacht_safe_room"));
  group.add(buildBox(5.2, 2.0, 5.2, matDark, 0, 2.0, 12.0, "yacht_engine_room"));

  // Anchor chain dropping off the bow into the sea
  const chainGeo = new THREE.CylinderGeometry(0.16, 0.16, 8.5, 6);
  const chain = new THREE.Mesh(chainGeo, matChain);
  chain.position.set(1.2, -1.2, -25.0);
  chain.rotation.x = 0.18;
  chain.name = "yacht_anchor_chain";
  group.add(chain);

  const colliders = [
    makeRotatedBoxCollider(wx, wz, heading, seaY, 0, 0, 10.5, 46, -1.0, 2.7, "vessel_hull", "superyacht_hull"),
    makeRotatedBoxCollider(wx, wz, heading, seaY, 0, 1, 8.2, 20, 2.7, 5.8, "vessel_cabin", "superyacht_salon"),
  ];

  const pt = (lx, ly, lz, radius, label) => ({ ...localToWorld(wx, wz, heading, lx, ly, lz, seaY), radius, label });
  const points = {
    anchorChain: pt(1.2, 1.4, -24.5, 2.2, "Anchor Chain"),
    safeRoom: pt(0, 3.0, -3.5, 2.6, "Safe Room"),
    engineRoom: pt(0, 2.9, 12.0, 2.8, "Engine Room"),
    tenderDock: pt(0, 1.2, 19.8, 4.0, "Tender / Jet Ski Escape"),
  };

  return { group, colliders, points };
}

function buildFreighter(wx, wz, heading, seaY) {
  const group = new THREE.Group();
  group.name = "vessel_freighter";
  group.position.set(wx, seaY, wz);
  group.rotation.y = heading;

  const matHull = new THREE.MeshStandardMaterial({ color: 0x3b444e, roughness: 0.82, metalness: 0.35 });
  const matBoot = new THREE.MeshStandardMaterial({ color: 0x8f342b, roughness: 0.78, metalness: 0.25 });
  const matDeck = new THREE.MeshStandardMaterial({ color: 0x566069, roughness: 0.88, metalness: 0.22 });
  const matBridge = new THREE.MeshStandardMaterial({ color: 0xe6e8ea, roughness: 0.65, metalness: 0.12 });
  const matCrane = new THREE.MeshStandardMaterial({ color: 0xd99b26, roughness: 0.55, metalness: 0.28 });
  const matContA = new THREE.MeshStandardMaterial({ color: 0x2c7a82, roughness: 0.7, metalness: 0.22 });
  const matContB = new THREE.MeshStandardMaterial({ color: 0xa64430, roughness: 0.7, metalness: 0.22 });
  const matContC = new THREE.MeshStandardMaterial({ color: 0xc28e34, roughness: 0.7, metalness: 0.22 });

  // Long cargo hull
  group.add(buildBox(15, 3.6, 74, matBoot, 0, 0.2, 0, "freighter_boot"));
  group.add(buildBox(15, 3.2, 74, matHull, 0, 3.0, 0, "freighter_hull"));
  group.add(buildBox(14.2, 0.4, 72, matDeck, 0, 4.7, 0, "freighter_deck"));

  // Raised aft bridge housing the manifest console
  group.add(buildBox(13, 8.5, 11, matBridge, 0, 9.0, 26, "freighter_bridge"));
  group.add(buildBox(14.4, 2.2, 4.5, matBridge, 0, 12.6, 23.8, "freighter_bridge_wings"));

  // Three rows of shipping containers
  const rows = [
    [-20, matContA, "row_alpha"],
    [-8, matContB, "row_bravo"],
    [4, matContC, "row_charlie"],
  ];
  for (const [rz, mat, name] of rows) {
    for (const rx of [-4.2, 0, 4.2]) {
      group.add(buildBox(3.1, 2.8, 9.0, mat, rx, 6.2, rz, `${name}_${rx}`));
    }
  }

  // Midship deck crane
  group.add(buildBox(2.4, 9.0, 2.4, matCrane, -4.6, 9.2, 13.5, "freighter_crane_mast"));
  const boom = buildBox(1.1, 1.1, 18.0, matCrane, -4.6, 13.2, 6.0, "freighter_crane_boom");
  boom.rotation.x = 0.24;
  group.add(boom);

  const colliders = [
    makeRotatedBoxCollider(wx, wz, heading, seaY, 0, 0, 15, 74, -1.5, 4.9, "vessel_hull", "freighter_hull"),
    makeRotatedBoxCollider(wx, wz, heading, seaY, 0, 26, 13, 11, 4.9, 13.5, "vessel_cabin", "freighter_bridge"),
  ];

  const pt = (lx, ly, lz, radius, label) => ({ ...localToWorld(wx, wz, heading, lx, ly, lz, seaY), radius, label });
  const points = {
    bridgeManifest: pt(0, 10.6, 23.0, 2.6, "Bridge Manifest"),
    containerRows: [
      pt(0, 5.0, -20, 6.5, "Container Row A"),
      pt(0, 5.0, -8, 6.5, "Container Row B"),
      pt(0, 5.0, 4, 6.5, "Container Row C"),
    ],
    crane: pt(-4.6, 5.0, 13.5, 3.0, "Deck Crane"),
    bargeDock: pt(-9.5, 1.0, 0, 5.0, "Cargo Barge Drop"),
  };

  return { group, colliders, points };
}

function buildCasinoBoat(wx, wz, heading, seaY) {
  const group = new THREE.Group();
  group.name = "vessel_casino_boat";
  group.position.set(wx, seaY, wz);
  group.rotation.y = heading;

  const matHull = new THREE.MeshStandardMaterial({ color: 0x222940, roughness: 0.48, metalness: 0.35 });
  const matTrim = new THREE.MeshStandardMaterial({ color: 0xd9b35f, roughness: 0.38, metalness: 0.6 });
  const matCream = new THREE.MeshStandardMaterial({ color: 0xf4eee0, roughness: 0.58, metalness: 0.1 });
  const matLounge = new THREE.MeshStandardMaterial({
    color: 0x5c2c4f,
    emissive: 0x9b3b72,
    emissiveIntensity: 0.35,
    roughness: 0.42,
    metalness: 0.2,
  });
  const matCage = new THREE.MeshStandardMaterial({ color: 0x2d3a42, roughness: 0.55, metalness: 0.7 });
  const matCard = new THREE.MeshStandardMaterial({
    color: 0x1e6e5c,
    emissive: 0x2fe0a6,
    emissiveIntensity: 0.7,
    roughness: 0.3,
  });

  // Wide twin-deck hull
  group.add(buildBox(14, 3.4, 56, matHull, 0, 1.2, 0, "casino_hull"));
  group.add(buildBox(14.6, 0.5, 56.6, matTrim, 0, 2.9, 0, "casino_brass_belt"));
  group.add(buildBox(13.2, 0.35, 54, matCream, 0, 3.2, 0, "casino_main_deck"));

  // Main lounge hall
  group.add(buildBox(11.4, 3.8, 30, matLounge, 0, 5.2, -3, "casino_main_lounge"));
  group.add(buildBox(10.6, 2.4, 20, matCream, 0, 8.3, 0, "casino_upper_deck"));

  // Armored cash cage + dual keycard doors
  group.add(buildBox(6.2, 3.2, 6.2, matCage, 0, 4.8, 16, "casino_cash_cage"));
  group.add(buildBox(1.1, 2.4, 0.4, matCard, -2.4, 4.4, 12.8, "casino_keycard_door_a"));
  group.add(buildBox(1.1, 2.4, 0.4, matCard, 2.4, 4.4, 12.8, "casino_keycard_door_b"));

  const colliders = [
    makeRotatedBoxCollider(wx, wz, heading, seaY, 0, 0, 14, 56, -1.2, 3.4, "vessel_hull", "casino_boat_hull"),
    makeRotatedBoxCollider(wx, wz, heading, seaY, 0, 16, 6.2, 6.2, 3.4, 6.6, "vessel_vault", "casino_cash_cage"),
  ];

  const pt = (lx, ly, lz, radius, label) => ({ ...localToWorld(wx, wz, heading, lx, ly, lz, seaY), radius, label });
  const points = {
    mainLounge: pt(0, 3.4, -3, 7.0, "Main Lounge"),
    cashCage: pt(0, 3.4, 16, 3.4, "Cash Cage"),
    keycardDoorA: pt(-2.4, 3.4, 12.3, 1.8, "Keycard Door A"),
    keycardDoorB: pt(2.4, 3.4, 12.3, 1.8, "Keycard Door B"),
    lowerBoard: pt(0, 1.2, -26.5, 4.0, "Lower Boarding Point"),
  };

  return { group, colliders, points };
}

const BUILDERS = {
  superyacht: buildSuperyacht,
  freighter: buildFreighter,
  casino_boat: buildCasinoBoat,
};

function buildMooringBuoy(wx, wz, seaY, kind) {
  const buoy = new THREE.Group();
  buoy.name = `buoy_${kind}`;
  buoy.position.set(wx, seaY, wz);

  const floatMat = new THREE.MeshBasicMaterial({ color: 0xb78436, transparent: true, opacity: 0.72 });
  const capMat = new THREE.MeshBasicMaterial({ color: 0xffe09c, transparent: true, opacity: 0.65 });
  const floatMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.5, 8), floatMat);
  floatMesh.position.y = 0.15;
  const mastMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 1.4, 6), floatMat);
  mastMesh.position.y = 0.9;
  const lampMesh = new THREE.Mesh(new THREE.SphereGeometry(0.22, 6, 6), capMat);
  lampMesh.position.y = 1.65;

  buoy.add(floatMesh, mastMesh, lampMesh);
  return buoy;
}

/**
 * Create the Anchorage mooring manager.
 * Mooring buoys are faintly visible at all times, while vessels stay unspawned (`spawned: false`)
 * until `setHeistActive(vesselKind, true)` is called for that specific vessel.
 */
export function createAnchorageManager(scene, opts = {}) {
  const center = opts.center ?? ANCHORAGE_SPEC.defaultCenter;
  const cx = center.x;
  const cz = center.z;
  const seaY = opts.seaY ?? ANCHORAGE_SPEC.seaY;

  const root = new THREE.Group();
  root.name = "anchorage_root";
  const buoysGroup = new THREE.Group();
  buoysGroup.name = "anchorage_buoys";
  const vesselsGroup = new THREE.Group();
  vesselsGroup.name = "anchorage_vessels";

  const state = new Map();

  for (const mooring of ANCHORAGE_SPEC.moorings) {
    const wx = cx + mooring.offset.x;
    const wz = cz + mooring.offset.z;
    const buoy = buildMooringBuoy(wx, wz, seaY, mooring.kind);
    buoysGroup.add(buoy);
    state.set(mooring.kind, {
      kind: mooring.kind,
      heistTitle: mooring.heistTitle,
      worldPos: { x: wx, y: seaY, z: wz },
      heading: mooring.heading,
      length: mooring.length,
      beam: mooring.beam,
      buoy,
      spawned: false,
      heistActive: false,
      group: null,
      colliders: [],
      points: null,
    });
  }

  root.add(buoysGroup);
  root.add(vesselsGroup);
  if (scene && typeof scene.add === "function") scene.add(root);

  function assertKnown(vesselKind) {
    if (!KNOWN_KINDS.has(vesselKind)) {
      throw new Error(`Unknown anchorage vessel kind: "${vesselKind}"`);
    }
    return state.get(vesselKind);
  }

  function snapshot(entry) {
    return {
      kind: entry.kind,
      heistTitle: entry.heistTitle,
      spawned: entry.spawned,
      heistActive: entry.heistActive,
      position: { ...entry.worldPos },
      heading: entry.heading,
      points: entry.points,
      colliders: entry.colliders,
      group: entry.group,
    };
  }

  function setHeistActive(vesselKind, active) {
    const entry = assertKnown(vesselKind);
    const shouldSpawn = Boolean(active);

    if (shouldSpawn && !entry.spawned) {
      const built = BUILDERS[vesselKind](entry.worldPos.x, entry.worldPos.z, entry.heading, seaY);
      entry.group = built.group;
      entry.colliders = built.colliders;
      entry.points = built.points;
      entry.spawned = true;
      entry.heistActive = true;
      vesselsGroup.add(built.group);
    } else if (!shouldSpawn && entry.spawned) {
      if (entry.group && entry.group.parent) entry.group.parent.remove(entry.group);
      if (entry.group) disposeSubtree(entry.group);
      entry.group = null;
      entry.colliders = [];
      entry.points = null;
      entry.spawned = false;
      entry.heistActive = false;
    }

    return snapshot(entry);
  }

  function getActiveVessels() {
    const list = [];
    for (const entry of state.values()) {
      if (entry.spawned && entry.heistActive) list.push(snapshot(entry));
    }
    return list;
  }

  function getMooring(vesselKind) {
    return snapshot(assertKnown(vesselKind));
  }

  function getMoorings() {
    return [...state.values()].map(snapshot);
  }

  function dispose() {
    for (const kind of KNOWN_KINDS) setHeistActive(kind, false);
    if (root.parent) root.parent.remove(root);
    disposeSubtree(root);
  }

  return {
    id: ANCHORAGE_SPEC.id,
    center: { x: cx, z: cz },
    root,
    buoysGroup,
    vesselsGroup,
    setHeistActive,
    getActiveVessels,
    getMooring,
    getMoorings,
    dispose,
  };
}

// Stage 41.4: Kingfisher Island (stub module, standalone until 41.1 places the sea extent).
// ~350 m fortified private island ~650 m south-east of the mainland shore.
// Original Drift District layout and naming; zero real brands or external names.
// Builds two LOD groups:
//   - farGroup: ultra-light silhouette (mound + mansion block + mast spike + bluff cap), visible beyond lodDist (300 m).
//   - nearGroup: terraced compound, mansion, subterranean vault shell with entry stair/shaft, 3 dock berths,
//     helipad, 4 guard towers with searchlight cones & patrol perches, generator shack, radio mast, coastal palms.
// Zero NPCs, boats, or helicopters are spawned when idle; 41.6 (guards) and 41.11 (heist) spawn them on demand.
import * as THREE from "three";

const SEA_Y = -2.2;          // matches world-plan.js SEA_Y (kept local so stub has no core imports)
const DEFAULT_LOD_DIST = 300;
const ISLAND_RADIUS = 175;   // 350 m diameter footprint
const BEACH_Y = 0.0;
const MID_Y = 5.5;
const TOP_Y = 11.0;
const VAULT_FLOOR_Y = 3.0;
const VAULT_CEIL_Y = 8.2;

// Local-space POI offsets (relative to island center { x, z }).
// All coordinates stay strictly within ISLAND_RADIUS (175 m).
const LOCAL_POIS = {
  mansion: {
    id: "mansion",
    name: "Kingfisher Mansion",
    x: 0,
    y: TOP_Y,
    z: -8,
    w: 42,
    d: 26,
    h: 12,
  },
  vault: {
    id: "vault",
    name: "Subterranean Vault",
    x: 0,
    y: VAULT_FLOOR_Y,
    z: -8,
    w: 22,
    d: 16,
    h: VAULT_CEIL_Y - VAULT_FLOOR_Y,
    ceilY: VAULT_CEIL_Y,
    entry: { x: 14, y: TOP_Y, z: -2 },
    shaftBottom: { x: 12, y: VAULT_FLOOR_Y, z: -4 },
  },
  vaultPanelInside: {
    id: "vaultPanelInside",
    name: "Vault Inner Panel",
    x: -4.5,
    y: VAULT_FLOOR_Y,
    z: -6.5,
    side: "inside",
    pair: "vaultBreakerOutside",
  },
  vaultBreakerOutside: {
    id: "vaultBreakerOutside",
    name: "Vault Outer Breaker",
    x: 25.5,          // (41 isle-world: out of the mansion's walls, x -21..21, north of the east wing)
    y: TOP_Y,
    z: -17.0,
    side: "outside",
    pair: "vaultPanelInside",
  },
  // (41 isle-world: the berths reach from the beach's edge, r 169, out over the water; centres stay inside the radius)
  docks: [
    { id: "dock-berth-1", name: "West Quiet Berth", x: -170, y: -0.55, z: 40, heading: Math.PI / 2, len: 28, w: 7, kind: "sub-berth" },
    { id: "dock-berth-2", name: "West Main Berth", x: -159, y: -0.55, z: 72, heading: Math.PI / 2, len: 30, w: 8, kind: "main-berth" },
    { id: "dock-berth-3", name: "South Escape Jetty", x: 48, y: -0.55, z: 168, heading: 0, len: 24, w: 6.5, kind: "escape-jetty" },
  ],
  helipad: {
    id: "helipad",
    name: "East Terrace Helipad",
    x: 74,
    y: MID_Y,
    z: 34,
    radius: 11,
  },
  guardTowers: [
    { id: "tower-nw", name: "North-West Tower", x: -72, y: MID_Y, z: -62, height: 12, yaw: 0.78, lightRange: 52, lightFov: 0.34 },
    { id: "tower-ne", name: "North-East Tower", x: 72, y: MID_Y, z: -64, height: 12, yaw: -0.82, lightRange: 52, lightFov: 0.34 },
    { id: "tower-sw", name: "South-West Tower", x: -66, y: MID_Y, z: 58, height: 11, yaw: 2.32, lightRange: 48, lightFov: 0.34 },
    { id: "tower-se", name: "South-East Tower", x: 54, y: MID_Y, z: 86, height: 11, yaw: -2.42, lightRange: 48, lightFov: 0.34 },
  ],
  generator: {
    id: "generator",
    name: "Compound Generator",
    x: -44,
    y: MID_Y,
    z: -78,
    w: 14,
    d: 10,
    h: 5.2,
    role: "blackout-charge",
  },
  radioMast: {
    id: "radioMast",
    name: "Radio Mast",
    x: 36,
    y: MID_Y,
    z: -92,
    height: 34,
    shackW: 8,
    shackD: 7,
    shackH: 3.4,
    role: "guard-rotation",
  },
};

export const KINGFISHER_SPEC = {
  id: "kingfisher",
  name: "KINGFISHER ISLAND",
  diameter: ISLAND_RADIUS * 2,
  radius: ISLAND_RADIUS,
  seaLevel: SEA_Y,
  // docs/handoff/sea.md (41.1): ~690 m south-east of Coral Point (300, 240); spans about x 605..955, z 565..915.
  defaultCenter: { x: 780, z: 740 },
  lodDist: DEFAULT_LOD_DIST,
  elevations: {
    seaBed: -12.0,
    beach: BEACH_Y,
    midTerrace: MID_Y,
    mansionPlateau: TOP_Y,
    vaultFloor: VAULT_FLOOR_Y,
    vaultCeil: VAULT_CEIL_Y,
  },
  idleSpawns: { npcs: 0, boats: 0, helicopters: 0 },
  pois: LOCAL_POIS,
};

const PALETTE = {
  sand: 0xcab486,
  rock: 0x62666b,
  grass: 0x4f7644,
  grassUpper: 0x5d874d,
  wall: 0xd8d0be,
  mansionTrim: 0xa4947a,
  mansionWall: 0xebe2cf,
  roof: 0x7c4637,
  pool: 0x2f98ad,
  vaultConcrete: 0x4c5157,
  vaultSteel: 0x2b3138,
  panelGlow: 0x4de2b8,
  breakerGlow: 0xf2a73a,
  dockWood: 0x7c6045,
  dockConcrete: 0x898c8f,
  padDeck: 0x44484d,
  padMark: 0xe6e9ec,
  beaconRed: 0xe04838,
  beaconAmber: 0xf0a830,
  steel: 0x565d66,
  steelDark: 0x353b42,
  searchlight: 0xfff3c4,
  palmTrunk: 0x6e5136,
  palmLeaf: 0x3d7335,
};

// Track materials and geometries per build so dispose() cleans everything cleanly.
function createFactory() {
  const geometries = new Set();
  const materials = new Map();

  function trackGeo(g) {
    geometries.add(g);
    return g;
  }

  function mat(color, opts = {}) {
    const key = `${color}|${opts.roughness ?? 0.85}|${opts.metalness ?? 0.05}|${opts.emissive ?? 0}|${opts.opacity ?? 1}|${opts.transparent ? 1 : 0}|${opts.side ?? 0}|${opts.basic ? 1 : 0}|${opts.additive ? 1 : 0}`;
    if (materials.has(key)) return materials.get(key);
    let m;
    if (opts.basic) {
      m = new THREE.MeshBasicMaterial({
        color,
        transparent: !!opts.transparent,
        opacity: opts.opacity ?? 1,
        side: opts.side ?? THREE.FrontSide,
        depthWrite: opts.depthWrite ?? !opts.transparent,
        blending: opts.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      });
    } else {
      m = new THREE.MeshStandardMaterial({
        color,
        roughness: opts.roughness ?? 0.85,
        metalness: opts.metalness ?? 0.05,
        emissive: opts.emissive ?? 0x000000,
        emissiveIntensity: opts.emissiveIntensity ?? (opts.emissive ? 0.65 : 0),
        transparent: !!opts.transparent,
        opacity: opts.opacity ?? 1,
        side: opts.side ?? THREE.FrontSide,
        flatShading: !!opts.flatShading,
      });
    }
    materials.set(key, m);
    return m;
  }

  function addMesh(parent, geo, material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, name = "") {
    const mesh = new THREE.Mesh(trackGeo(geo), material);
    mesh.position.set(x, y, z);
    if (rx || ry || rz) mesh.rotation.set(rx, ry, rz);
    if (name) mesh.name = name;
    parent.add(mesh);
    return mesh;
  }

  function dispose() {
    for (const g of geometries) g.dispose();
    for (const m of materials.values()) m.dispose();
    geometries.clear();
    materials.clear();
  }

  return { addMesh, mat, dispose };
}

function worldPt(cx, cz, local) {
  return { x: cx + local.x, y: local.y, z: cz + local.z };
}

function makeCollider(cx, cz, id, lx, ly0, lz, w, h, d) {
  return {
    id,
    x0: cx + lx - w / 2,
    x1: cx + lx + w / 2,
    z0: cz + lz - d / 2,
    z1: cz + lz + d / 2,
    y0: ly0,
    h: ly0 + h,
  };
}

function buildFarGroup(f, cx, cz) {
  const g = new THREE.Group();
  g.name = "kingfisher-far";
  g.position.set(cx, 0, cz);

  // Island silhouette mound extending below sea level up to mid-terrace cap.
  f.addMesh(
    g,
    new THREE.CylinderGeometry(108, ISLAND_RADIUS, MID_Y - SEA_Y + 4, 12),
    f.mat(PALETTE.grass, { flatShading: true, roughness: 0.95 }),
    0,
    (SEA_Y - 4 + MID_Y) / 2,
    0,
    0,
    0,
    0,
    "kf-far-mound",
  );

  // Mansion plateau & block silhouette.
  f.addMesh(
    g,
    new THREE.BoxGeometry(LOCAL_POIS.mansion.w, LOCAL_POIS.mansion.h + (TOP_Y - MID_Y), LOCAL_POIS.mansion.d),
    f.mat(PALETTE.mansionWall, { flatShading: true, roughness: 0.9 }),
    LOCAL_POIS.mansion.x,
    MID_Y + (LOCAL_POIS.mansion.h + (TOP_Y - MID_Y)) / 2,
    LOCAL_POIS.mansion.z,
    0,
    0,
    0,
    "kf-far-mansion",
  );

  // Radio mast silhouette spike.
  f.addMesh(
    g,
    new THREE.ConeGeometry(2.8, LOCAL_POIS.radioMast.height, 6),
    f.mat(PALETTE.steelDark, { flatShading: true, roughness: 0.7 }),
    LOCAL_POIS.radioMast.x,
    MID_Y + LOCAL_POIS.radioMast.height / 2,
    LOCAL_POIS.radioMast.z,
    0,
    0,
    0,
    "kf-far-mast",
  );

  // Slight helipad bluff silhouette marker.
  f.addMesh(
    g,
    new THREE.CylinderGeometry(13, 16, 1.4, 8),
    f.mat(PALETTE.padDeck, { flatShading: true, roughness: 0.9 }),
    LOCAL_POIS.helipad.x,
    MID_Y + 0.7,
    LOCAL_POIS.helipad.z,
    0,
    0,
    0,
    "kf-far-helipad",
  );

  g.userData = { lod: "far", entities: 0 };
  return g;
}

function buildNearGroup(f, cx, cz, colliders) {
  const g = new THREE.Group();
  g.name = "kingfisher-near";
  g.position.set(cx, 0, cz);
  const searchlights = [];

  // 1. Terraced island base: submerged rocky shelf, sandy beach skirt, mid terrace, upper plateau.
  f.addMesh(
    g,
    new THREE.CylinderGeometry(ISLAND_RADIUS - 6, ISLAND_RADIUS, 12.2, 28),
    f.mat(PALETTE.rock, { flatShading: true, roughness: 0.95 }),
    0,
    BEACH_Y - 6.1,
    0,
    0,
    0,
    0,
    "kf-base-shelf",
  );
  f.addMesh(
    g,
    new THREE.CylinderGeometry(142, ISLAND_RADIUS - 6, 1.2, 24),
    f.mat(PALETTE.sand, { roughness: 0.95 }),
    0,
    BEACH_Y - 0.6,
    0,
    0,
    0,
    0,
    "kf-beach",
  );
  f.addMesh(
    g,
    new THREE.CylinderGeometry(114, 134, MID_Y - BEACH_Y, 24),
    f.mat(PALETTE.grass, { roughness: 0.9 }),
    0,
    (BEACH_Y + MID_Y) / 2,
    0,
    0,
    0,
    0,
    "kf-mid-terrace",
  );
  f.addMesh(
    g,
    new THREE.CylinderGeometry(58, 70, TOP_Y - MID_Y, 20),
    f.mat(PALETTE.grassUpper, { roughness: 0.9 }),
    0,
    (MID_Y + TOP_Y) / 2 - 0.02,
    -8,
    0,
    0,
    0,
    "kf-upper-plateau",
  );

  // Connecting concrete ramp from docks toward mid terrace and from mid terrace to mansion plateau.
  f.addMesh(
    g,
    new THREE.BoxGeometry(28, 1.2, 10),
    f.mat(PALETTE.dockConcrete, { roughness: 0.9 }),
    -96,
    (BEACH_Y + MID_Y) / 2,
    56,
    0,
    -0.42,
    0.2,
    "kf-ramp-dock-mid",
  );
  f.addMesh(
    g,
    new THREE.BoxGeometry(10, 1.2, 26),
    f.mat(PALETTE.wall, { roughness: 0.85 }),
    0,
    (MID_Y + TOP_Y) / 2,
    52,
    0.22,
    0,
    0,
    "kf-ramp-mid-mansion",
  );

  // Low stone compound retaining ring sections around the mid terrace.
  const wallMat = f.mat(PALETTE.wall, { roughness: 0.88 });
  const wallSegs = [
    { id: "wall-n", x: 0, z: -108, w: 120, h: 2.8, d: 1.6 },
    { id: "wall-e", x: 108, z: -10, w: 1.6, h: 2.8, d: 96 },
    { id: "wall-s", x: -4, z: 104, w: 74, h: 2.8, d: 1.6 },
    { id: "wall-w", x: -106, z: -18, w: 1.6, h: 2.8, d: 86 },
  ];
  for (const s of wallSegs) {
    f.addMesh(g, new THREE.BoxGeometry(s.w, s.h, s.d), wallMat, s.x, MID_Y + s.h / 2, s.z, 0, 0, 0, `kf-${s.id}`);
    colliders.push(makeCollider(cx, cz, s.id, s.x, MID_Y, s.z, s.w, s.h, s.d));
  }

  // 2. Mansion (upper plateau).
  const m = LOCAL_POIS.mansion;
  const mansionMat = f.mat(PALETTE.mansionWall, { roughness: 0.8 });
  const trimMat = f.mat(PALETTE.mansionTrim, { roughness: 0.82 });
  const roofMat = f.mat(PALETTE.roof, { roughness: 0.86, flatShading: true });

  // Main villa body
  f.addMesh(g, new THREE.BoxGeometry(m.w, 8.2, m.d), mansionMat, m.x, m.y + 4.1, m.z, 0, 0, 0, "kf-mansion-main");
  colliders.push(makeCollider(cx, cz, "mansion-main", m.x, m.y, m.z, m.w, 8.2, m.d));

  // Upper penthouse floor + hip roof
  f.addMesh(g, new THREE.BoxGeometry(24, 3.8, 16), mansionMat, m.x, m.y + 10.1, m.z - 2, 0, 0, 0, "kf-mansion-upper");
  f.addMesh(g, new THREE.ConeGeometry(28, 3.8, 4), roofMat, m.x, m.y + 10.0, m.z, 0, Math.PI / 4, 0, "kf-mansion-roof-low");
  f.addMesh(g, new THREE.ConeGeometry(16, 3.2, 4), roofMat, m.x, m.y + 13.6, m.z - 2, 0, Math.PI / 4, 0, "kf-mansion-roof-top");

  // Front colonnade terrace & pillars
  f.addMesh(g, new THREE.BoxGeometry(m.w + 4, 0.9, 8), trimMat, m.x, m.y + 0.45, m.z + m.d / 2 + 4, 0, 0, 0, "kf-mansion-terrace");
  for (let i = -3; i <= 3; i++) {
    f.addMesh(g, new THREE.CylinderGeometry(0.45, 0.55, 6.2, 8), trimMat, m.x + i * 5.8, m.y + 3.1, m.z + m.d / 2 + 7.2);
  }
  f.addMesh(g, new THREE.BoxGeometry(m.w + 2, 0.6, 8.2), trimMat, m.x, m.y + 6.5, m.z + m.d / 2 + 4, 0, 0, 0, "kf-mansion-canopy");

  // Courtyard reflecting pool in front of the mansion
  f.addMesh(g, new THREE.BoxGeometry(20, 0.35, 9), trimMat, m.x, m.y + 0.17, m.z + 28, 0, 0, 0, "kf-pool-rim");
  f.addMesh(g, new THREE.BoxGeometry(18, 0.38, 7), f.mat(PALETTE.pool, { roughness: 0.25, metalness: 0.15 }), m.x, m.y + 0.2, m.z + 28, 0, 0, 0, "kf-pool-water");

  // Side balcony wings
  for (const side of [-1, 1]) {
    f.addMesh(g, new THREE.BoxGeometry(8, 5.8, 18), mansionMat, m.x + side * (m.w / 2 + 4), m.y + 2.9, m.z + 2, 0, 0, 0, `kf-mansion-wing-${side < 0 ? "w" : "e"}`);
    colliders.push(makeCollider(cx, cz, `mansion-wing-${side < 0 ? "w" : "e"}`, m.x + side * (m.w / 2 + 4), m.y, m.z + 2, 8, 5.8, 18));
  }

  // 3. Subterranean Vault shell below the mansion + entry stair/shaft + two-person swap points.
  const v = LOCAL_POIS.vault;
  const vaultMat = f.mat(PALETTE.vaultConcrete, { roughness: 0.92, side: THREE.DoubleSide });
  const steelMat = f.mat(PALETTE.vaultSteel, { roughness: 0.45, metalness: 0.65 });

  // Floor & ceiling slabs
  f.addMesh(g, new THREE.BoxGeometry(v.w, 0.6, v.d), vaultMat, v.x, v.y - 0.3, v.z, 0, 0, 0, "kf-vault-floor");
  f.addMesh(g, new THREE.BoxGeometry(v.w, 0.6, v.d), vaultMat, v.x, v.ceilY + 0.3, v.z, 0, 0, 0, "kf-vault-ceil");

  // Hollow perimeter walls (north, south, west, east)
  f.addMesh(g, new THREE.BoxGeometry(v.w, v.h, 0.8), vaultMat, v.x, v.y + v.h / 2, v.z - v.d / 2, 0, 0, 0, "kf-vault-wall-n");
  f.addMesh(g, new THREE.BoxGeometry(v.w, v.h, 0.8), vaultMat, v.x, v.y + v.h / 2, v.z + v.d / 2, 0, 0, 0, "kf-vault-wall-s");
  f.addMesh(g, new THREE.BoxGeometry(0.8, v.h, v.d), vaultMat, v.x - v.w / 2, v.y + v.h / 2, v.z, 0, 0, 0, "kf-vault-wall-w");
  f.addMesh(g, new THREE.BoxGeometry(0.8, v.h, v.d), vaultMat, v.x + v.w / 2, v.y + v.h / 2, v.z, 0, 0, 0, "kf-vault-wall-e");

  // Circular steel vault door mounted on interior partition
  f.addMesh(g, new THREE.BoxGeometry(0.6, v.h, 4.2), steelMat, v.x - 1.5, v.y + v.h / 2, v.z, 0, 0, 0, "kf-vault-bulkhead");
  f.addMesh(g, new THREE.CylinderGeometry(1.75, 1.75, 0.5, 16), steelMat, v.x - 1.5, v.y + 2.1, v.z, 0, 0, Math.PI / 2, "kf-vault-door");

  // Interior loot plinth
  f.addMesh(g, new THREE.BoxGeometry(3.4, 1.1, 2.2), steelMat, v.x - 6.8, v.y + 0.55, v.z - 2.5, 0, 0, 0, "kf-vault-plinth");

  // Entry stair/shaft from mansion basement entry down to vault floor
  const shaftW = 3.2, shaftH = TOP_Y - VAULT_FLOOR_Y;
  f.addMesh(g, new THREE.BoxGeometry(shaftW, shaftH, 4.4), vaultMat, v.entry.x, VAULT_FLOOR_Y + shaftH / 2, v.entry.z - 1, 0, 0, 0, "kf-vault-shaft");
  const stepCount = 8;
  for (let i = 0; i < stepCount; i++) {
    const t = i / (stepCount - 1);
    const sx = v.entry.x - t * 2.0;
    const sy = TOP_Y - t * shaftH;
    const sz = v.entry.z - t * 2.0;
    f.addMesh(g, new THREE.BoxGeometry(2.6, 0.4, 1.0), steelMat, sx, sy - 0.2, sz);
  }

  // Two-person swap points for 41.11: inner vault panel + outer electrical breaker box
  const vp = LOCAL_POIS.vaultPanelInside;
  f.addMesh(g, new THREE.BoxGeometry(0.5, 1.8, 1.2), steelMat, vp.x, vp.y + 0.9, vp.z, 0, 0, 0, "kf-vault-panel-inside");
  f.addMesh(g, new THREE.BoxGeometry(0.14, 0.6, 0.7), f.mat(PALETTE.panelGlow, { emissive: PALETTE.panelGlow, emissiveIntensity: 0.9 }), vp.x + 0.28, vp.y + 1.2, vp.z, 0, 0, 0, "kf-vault-panel-screen");

  const vb = LOCAL_POIS.vaultBreakerOutside;
  f.addMesh(g, new THREE.BoxGeometry(1.1, 2.0, 0.75), steelMat, vb.x, vb.y + 1.0, vb.z, 0, 0, 0, "kf-vault-breaker-outside");
  f.addMesh(g, new THREE.BoxGeometry(0.65, 0.35, 0.12), f.mat(PALETTE.breakerGlow, { emissive: PALETTE.breakerGlow, emissiveIntensity: 0.9 }), vb.x, vb.y + 1.5, vb.z + 0.4, 0, 0, 0, "kf-vault-breaker-lamp");
  colliders.push(makeCollider(cx, cz, "vault-breaker-outside", vb.x, vb.y, vb.z, 1.1, 2.0, 0.75));

  // 4. Docks (3 berths).
  const dockWoodMat = f.mat(PALETTE.dockWood, { roughness: 0.9 });
  const dockConcMat = f.mat(PALETTE.dockConcrete, { roughness: 0.9 });
  const pilingMat = f.mat(PALETTE.steelDark, { roughness: 0.8 });

  // Main west dock apron
  f.addMesh(g, new THREE.BoxGeometry(16, 1.6, 52), dockConcMat, -112, -0.8, 56, 0, 0, 0, "kf-dock-apron");
  colliders.push(makeCollider(cx, cz, "dock-apron", -112, SEA_Y, 56, 16, 2.2, 52));

  // Boat-house shade roof on apron
  f.addMesh(g, new THREE.BoxGeometry(9, 0.4, 14), f.mat(PALETTE.roof, { roughness: 0.85 }), -112, 4.2, 56, 0, 0, 0, "kf-dock-shelter");
  for (const [px, pz] of [[-116, 50], [-108, 50], [-116, 62], [-108, 62]]) {
    f.addMesh(g, new THREE.CylinderGeometry(0.25, 0.25, 4.4, 6), pilingMat, px, 2.0, pz);
  }

  for (const d of LOCAL_POIS.docks) {
    const isEastWest = Math.abs(Math.sin(d.heading)) > 0.5;
    const pw = isEastWest ? d.len : d.w;
    const pd = isEastWest ? d.w : d.len;
    f.addMesh(g, new THREE.BoxGeometry(pw, 0.9, pd), dockWoodMat, d.x, d.y, d.z, 0, 0, 0, `kf-${d.id}`);
    colliders.push(makeCollider(cx, cz, d.id, d.x, SEA_Y, d.z, pw, d.y + 0.45 - SEA_Y, pd));

    // Pilings & bollards
    for (const s of [-0.42, 0, 0.42]) {
      const px = isEastWest ? d.x + s * d.len : d.x - d.w * 0.4;
      const pz = isEastWest ? d.z - d.w * 0.4 : d.z + s * d.len;
      f.addMesh(g, new THREE.CylinderGeometry(0.32, 0.36, 6.2, 6), pilingMat, px, d.y - 2.6, pz);
      const px2 = isEastWest ? d.x + s * d.len : d.x + d.w * 0.4;
      const pz2 = isEastWest ? d.z + d.w * 0.4 : d.z + s * d.len;
      f.addMesh(g, new THREE.CylinderGeometry(0.32, 0.36, 6.2, 6), pilingMat, px2, d.y - 2.6, pz2);
    }
  }

  // 5. Helipad (East terrace).
  const hp = LOCAL_POIS.helipad;
  f.addMesh(g, new THREE.CylinderGeometry(hp.radius + 1.5, hp.radius + 2.2, 0.9, 20), dockConcMat, hp.x, hp.y + 0.3, hp.z, 0, 0, 0, "kf-helipad-base");
  f.addMesh(g, new THREE.CylinderGeometry(hp.radius, hp.radius, 0.25, 20), f.mat(PALETTE.padDeck, { roughness: 0.85 }), hp.x, hp.y + 0.8, hp.z, 0, 0, 0, "kf-helipad-deck");
  const markMat = f.mat(PALETTE.padMark, { roughness: 0.7 });
  // H markings
  f.addMesh(g, new THREE.BoxGeometry(1.1, 0.08, 7.6), markMat, hp.x - 2.8, hp.y + 0.96, hp.z, 0, 0, 0, "kf-helipad-h-l");
  f.addMesh(g, new THREE.BoxGeometry(1.1, 0.08, 7.6), markMat, hp.x + 2.8, hp.y + 0.96, hp.z, 0, 0, 0, "kf-helipad-h-r");
  f.addMesh(g, new THREE.BoxGeometry(5.6, 0.08, 1.1), markMat, hp.x, hp.y + 0.96, hp.z, 0, 0, 0, "kf-helipad-h-bar");
  // Perimeter safety beacons
  const beaconMat = f.mat(PALETTE.beaconAmber, { emissive: PALETTE.beaconAmber, emissiveIntensity: 0.8 });
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    f.addMesh(g, new THREE.CylinderGeometry(0.28, 0.32, 0.5, 6), beaconMat, hp.x + Math.cos(a) * (hp.radius - 0.6), hp.y + 1.1, hp.z + Math.sin(a) * (hp.radius - 0.6));
  }

  // 6. Guard Towers with searchlight cones & patrol perches.
  const steelFrameMat = f.mat(PALETTE.steel, { roughness: 0.65, metalness: 0.4 });
  const lightConeMat = f.mat(PALETTE.searchlight, {
    basic: true,
    transparent: true,
    opacity: 0.16,
    side: THREE.DoubleSide,
    depthWrite: false,
    additive: true,
  });
  for (const t of LOCAL_POIS.guardTowers) {
    const tg = new THREE.Group();
    tg.name = `kf-${t.id}`;
    tg.position.set(t.x, t.y, t.z);
    tg.rotation.y = t.yaw;

    // Footing + 4 support legs
    f.addMesh(tg, new THREE.BoxGeometry(5.4, 0.8, 5.4), dockConcMat, 0, 0.4, 0);
    for (const [lx, lz] of [[-2.0, -2.0], [2.0, -2.0], [-2.0, 2.0], [2.0, 2.0]]) {
      f.addMesh(tg, new THREE.BoxGeometry(0.42, t.height, 0.42), steelFrameMat, lx, t.height / 2, lz);
    }
    // Cross-brace bars
    f.addMesh(tg, new THREE.BoxGeometry(4.2, 0.25, 0.25), steelFrameMat, 0, t.height * 0.45, 2.0);
    f.addMesh(tg, new THREE.BoxGeometry(4.2, 0.25, 0.25), steelFrameMat, 0, t.height * 0.45, -2.0);

    // Watch deck & low parapet rails + canopy roof
    f.addMesh(tg, new THREE.BoxGeometry(6.0, 0.45, 6.0), dockWoodMat, 0, t.height, 0, 0, 0, 0, `kf-${t.id}-perch`);
    f.addMesh(tg, new THREE.BoxGeometry(6.0, 1.1, 0.25), steelFrameMat, 0, t.height + 0.75, 2.88);
    f.addMesh(tg, new THREE.BoxGeometry(6.0, 1.1, 0.25), steelFrameMat, 0, t.height + 0.75, -2.88);
    f.addMesh(tg, new THREE.BoxGeometry(0.25, 1.1, 5.6), steelFrameMat, -2.88, t.height + 0.75, 0);
    f.addMesh(tg, new THREE.BoxGeometry(0.25, 1.1, 5.6), steelFrameMat, 2.88, t.height + 0.75, 0);
    f.addMesh(tg, new THREE.BoxGeometry(6.6, 0.35, 6.6), f.mat(PALETTE.steelDark, { roughness: 0.75 }), 0, t.height + 3.2, 0);
    for (const [lx, lz] of [[-2.7, -2.7], [2.7, -2.7], [-2.7, 2.7], [2.7, 2.7]]) {
      f.addMesh(tg, new THREE.BoxGeometry(0.22, 3.0, 0.22), steelFrameMat, lx, t.height + 1.6, lz);
    }

    // Searchlight lamp + volumetric cone angled outward and downward
    const lampPivot = new THREE.Group();
    lampPivot.name = `kf-${t.id}-searchlight`;
    lampPivot.position.set(0, t.height + 2.6, 2.6);
    // (41.6: tipped down so the beam lands on the ground ~30 m out; YXZ so guard-live.js can sweep it with rotation.y)
    lampPivot.rotation.set(Math.PI / 2 + 0.45, 0, 0, "YXZ");
    const coneRadius = Math.tan(t.lightFov * 0.5) * t.lightRange;
    f.addMesh(lampPivot, new THREE.BoxGeometry(0.9, 0.6, 0.7), steelMat, 0, 0, 0);
    const coneMesh = f.addMesh(
      lampPivot,
      new THREE.ConeGeometry(coneRadius, t.lightRange, 10, 1, true),
      lightConeMat,
      0,
      t.lightRange / 2,
      0,
      Math.PI,
      0,
      0,
      `kf-${t.id}-lightcone`,
    );
    lampPivot.userData = { towerId: t.id, lightRange: t.lightRange, lightFov: t.lightFov };
    tg.add(lampPivot);
    searchlights.push(coneMesh);

    g.add(tg);
    colliders.push(makeCollider(cx, cz, t.id, t.x, t.y, t.z, 5.4, t.height + 3.2, 5.4));
  }

  // 7. Generator Shack (blackout charge point).
  const gen = LOCAL_POIS.generator;
  f.addMesh(g, new THREE.BoxGeometry(gen.w + 2, 0.5, gen.d + 2), dockConcMat, gen.x, gen.y + 0.25, gen.z, 0, 0, 0, "kf-generator-pad");
  f.addMesh(g, new THREE.BoxGeometry(gen.w, gen.h, gen.d), f.mat(PALETTE.steel, { roughness: 0.72, metalness: 0.35 }), gen.x, gen.y + gen.h / 2, gen.z, 0, 0, 0, "kf-generator-shack");
  // Twin turbine cylinders + exhaust stacks
  for (const ox of [-3.2, 3.2]) {
    f.addMesh(g, new THREE.CylinderGeometry(1.4, 1.4, 6.2, 10), f.mat(PALETTE.steelDark, { roughness: 0.55, metalness: 0.55 }), gen.x + ox, gen.y + 2.4, gen.z + 1.5, Math.PI / 2, 0, 0);
    f.addMesh(g, new THREE.CylinderGeometry(0.45, 0.55, 3.4, 8), f.mat(PALETTE.steelDark, { roughness: 0.6 }), gen.x + ox, gen.y + gen.h + 1.7, gen.z - 2.0);
  }
  f.addMesh(g, new THREE.SphereGeometry(0.42, 8, 6), f.mat(PALETTE.breakerGlow, { emissive: PALETTE.breakerGlow, emissiveIntensity: 0.9 }), gen.x, gen.y + gen.h + 0.6, gen.z + gen.d / 2 - 0.5, 0, 0, 0, "kf-generator-beacon");
  colliders.push(makeCollider(cx, cz, "generator", gen.x, gen.y, gen.z, gen.w, gen.h, gen.d));

  // 8. Radio Mast (guard rotation / delay-alarm point).
  const rm = LOCAL_POIS.radioMast;
  f.addMesh(g, new THREE.BoxGeometry(rm.shackW, rm.shackH, rm.shackD), f.mat(PALETTE.wall, { roughness: 0.85 }), rm.x - 6, rm.y + rm.shackH / 2, rm.z + 2, 0, 0, 0, "kf-radio-shack");
  colliders.push(makeCollider(cx, cz, "radio-shack", rm.x - 6, rm.y, rm.z + 2, rm.shackW, rm.shackH, rm.shackD));

  // 4-tier tapering lattice mast
  const tiers = 4;
  for (let i = 0; i < tiers; i++) {
    const h = rm.height / tiers;
    const rBot = 3.2 - i * 0.65;
    const rTop = 3.2 - (i + 1) * 0.65;
    const ty = rm.y + i * h + h / 2;
    f.addMesh(g, new THREE.CylinderGeometry(rTop, rBot, h, 4, 1, true), f.mat(PALETTE.steelDark, { roughness: 0.6, side: THREE.DoubleSide }), rm.x, ty, rm.z, 0, Math.PI / 4, 0, `kf-radio-tier-${i}`);
  }
  // Dish & top aviation warning beacon
  f.addMesh(g, new THREE.ConeGeometry(1.4, 0.7, 10), f.mat(PALETTE.padMark, { roughness: 0.5 }), rm.x + 1.8, rm.y + rm.height * 0.65, rm.z, 0, 0, -Math.PI / 2, "kf-radio-dish");
  f.addMesh(g, new THREE.SphereGeometry(0.55, 8, 6), f.mat(PALETTE.beaconRed, { emissive: PALETTE.beaconRed, emissiveIntensity: 1.0 }), rm.x, rm.y + rm.height + 0.5, rm.z, 0, 0, 0, "kf-radio-beacon");
  colliders.push(makeCollider(cx, cz, "radio-mast-base", rm.x, rm.y, rm.z, 6.2, rm.height, 6.2));

  // 9. Lightweight stylized coastal palms (low-poly landmarks along terraces/beach).
  const trunkMat = f.mat(PALETTE.palmTrunk, { roughness: 0.92 });
  const leafMat = f.mat(PALETTE.palmLeaf, { flatShading: true, roughness: 0.85 });
  const palmSpots = [
    [-86, MID_Y, -16], [-56, MID_Y, 84], [-18, MID_Y, 96], [24, MID_Y, 96],
    [94, MID_Y, -18], [92, MID_Y, -44], [-14, MID_Y, -92], [58, MID_Y, -82],
    [-42, TOP_Y, -28], [40, TOP_Y, -30], [-36, TOP_Y, 22], [36, TOP_Y, 22],
    [-92, BEACH_Y, 12], [-72, BEACH_Y, 118], [18, BEACH_Y, 134], [116, BEACH_Y, 76],
    [122, BEACH_Y, -12], [68, BEACH_Y, -118], [-82, BEACH_Y, -108], [-126, BEACH_Y, -54],
  ];
  for (let i = 0; i < palmSpots.length; i++) {
    const [px, py, pz] = palmSpots[i];
    const h = 7.5 + (i % 3) * 1.6;
    f.addMesh(g, new THREE.CylinderGeometry(0.28, 0.48, h, 5), trunkMat, px, py + h / 2, pz);
    f.addMesh(g, new THREE.DodecahedronGeometry(3.2, 0), leafMat, px, py + h + 0.5, pz);
  }

  g.userData = { lod: "near", entities: 0, searchlights };
  return g;
}

function buildInteractions(cx, cz) {
  const m = LOCAL_POIS.mansion;
  const v = LOCAL_POIS.vault;
  const gen = LOCAL_POIS.generator;
  const rm = LOCAL_POIS.radioMast;
  const hp = LOCAL_POIS.helipad;
  const vp = LOCAL_POIS.vaultPanelInside;
  const vb = LOCAL_POIS.vaultBreakerOutside;

  const list = [
    { id: "generator", kind: "generator", action: "plant-charge", prep: "blackout", radius: 3.5, ...worldPt(cx, cz, gen) },
    { id: "radioMast", kind: "radio-mast", action: "sabotage-or-intel", prep: "guard-rotation", radius: 3.5, ...worldPt(cx, cz, rm) },
    { id: "vaultEntry", kind: "vault-door", action: "enter-vault", radius: 2.5, ...worldPt(cx, cz, v.entry) },
    { id: "vaultPanelInside", kind: "vault-panel", action: "two-person-swap", side: "inside", pair: "vaultBreakerOutside", radius: 2.2, ...worldPt(cx, cz, vp) },
    { id: "vaultBreakerOutside", kind: "vault-breaker", action: "two-person-swap", side: "outside", pair: "vaultPanelInside", radius: 2.2, ...worldPt(cx, cz, vb) },
    { id: "helipadEscape", kind: "helipad", action: "escape-heli", radius: hp.radius, ...worldPt(cx, cz, hp) },
    { id: "mansionFront", kind: "mansion-entry", action: "enter-mansion", radius: 3.0, ...worldPt(cx, cz, { x: m.x, y: m.y, z: m.z + m.d / 2 + 4 }) },
  ];

  for (const d of LOCAL_POIS.docks) {
    list.push({ id: d.id, kind: "dock-berth", action: "boat-mooring", berthKind: d.kind, radius: 5.0, ...worldPt(cx, cz, d) });
  }
  return list;
}

function buildPatrolPoints(cx, cz) {
  const local = [
    // Mansion courtyard loop
    { id: "mansion-p1", route: "mansion-courtyard", x: -24, y: TOP_Y, z: 16, waitSec: 3 },
    { id: "mansion-p2", route: "mansion-courtyard", x: 24, y: TOP_Y, z: 16, waitSec: 3 },
    { id: "mansion-p3", route: "mansion-courtyard", x: 28, y: TOP_Y, z: -24, waitSec: 2 },
    { id: "mansion-p4", route: "mansion-courtyard", x: -28, y: TOP_Y, z: -24, waitSec: 2 },
    // Docks perimeter
    { id: "dock-p1", route: "docks-perimeter", x: -112, y: BEACH_Y + 0.2, z: 36, waitSec: 3 },
    { id: "dock-p2", route: "docks-perimeter", x: -112, y: BEACH_Y + 0.2, z: 74, waitSec: 3 },
    { id: "dock-p3", route: "docks-perimeter", x: 48, y: BEACH_Y + 0.2, z: 118, waitSec: 4 },
    // Helipad watch
    { id: "heli-p1", route: "helipad-watch", x: 60, y: MID_Y, z: 24, waitSec: 3 },
    { id: "heli-p2", route: "helipad-watch", x: 86, y: MID_Y, z: 46, waitSec: 3 },
    // Generator & radio ridge
    { id: "ridge-p1", route: "power-radio-ridge", x: -44, y: MID_Y, z: -66, waitSec: 4 },
    { id: "ridge-p2", route: "power-radio-ridge", x: 0, y: MID_Y, z: -84, waitSec: 2 },
    { id: "ridge-p3", route: "power-radio-ridge", x: 32, y: MID_Y, z: -82, waitSec: 4 },
  ];

  for (const t of LOCAL_POIS.guardTowers) {
    local.push({ id: `${t.id}-perch`, route: "tower-perches", x: t.x, y: t.y + t.height + 0.25, z: t.z, waitSec: 12, perch: true });
  }

  return local.map((p) => ({ ...p, x: cx + p.x, z: cz + p.z }));
}

function buildWorldSpec(cx, cz, lodDist) {
  return {
    ...KINGFISHER_SPEC,
    center: { x: cx, z: cz },
    lodDist,
    pois: {
      mansion: { ...LOCAL_POIS.mansion, ...worldPt(cx, cz, LOCAL_POIS.mansion) },
      vault: {
        ...LOCAL_POIS.vault,
        ...worldPt(cx, cz, LOCAL_POIS.vault),
        entry: worldPt(cx, cz, LOCAL_POIS.vault.entry),
        shaftBottom: worldPt(cx, cz, LOCAL_POIS.vault.shaftBottom),
      },
      vaultPanelInside: { ...LOCAL_POIS.vaultPanelInside, ...worldPt(cx, cz, LOCAL_POIS.vaultPanelInside) },
      vaultBreakerOutside: { ...LOCAL_POIS.vaultBreakerOutside, ...worldPt(cx, cz, LOCAL_POIS.vaultBreakerOutside) },
      docks: LOCAL_POIS.docks.map((d) => ({ ...d, ...worldPt(cx, cz, d) })),
      helipad: { ...LOCAL_POIS.helipad, ...worldPt(cx, cz, LOCAL_POIS.helipad) },
      guardTowers: LOCAL_POIS.guardTowers.map((t) => ({
        ...t,
        ...worldPt(cx, cz, t),
        perch: { x: cx + t.x, y: t.y + t.height + 0.25, z: cz + t.z },
      })),
      generator: { ...LOCAL_POIS.generator, ...worldPt(cx, cz, LOCAL_POIS.generator) },
      radioMast: { ...LOCAL_POIS.radioMast, ...worldPt(cx, cz, LOCAL_POIS.radioMast) },
    },
  };
}

/**
 * Build Kingfisher Island geometry, colliders, interactions, patrol points, and LOD switcher.
 * Pure stub: spawns zero NPCs, boats, or helicopters.
 *
 * @param {THREE.Scene | null} scene Optional scene to attach farGroup and nearGroup to.
 * @param {{ center?: { x: number, z: number }, lodDist?: number }} [opts]
 */
export function buildKingfisherIsland(scene, opts = {}) {
  const center = opts.center ?? KINGFISHER_SPEC.defaultCenter;
  const cx = center.x;
  const cz = center.z;
  const lodDist = opts.lodDist ?? KINGFISHER_SPEC.lodDist;

  const factory = createFactory();
  const colliders = [];
  const farGroup = buildFarGroup(factory, cx, cz);
  const nearGroup = buildNearGroup(factory, cx, cz, colliders);
  const interactions = buildInteractions(cx, cz);
  const patrolPoints = buildPatrolPoints(cx, cz);
  const spec = buildWorldSpec(cx, cz, lodDist);

  // Start in far LOD until a player moves within lodDist.
  let currentLod = "far";
  farGroup.visible = true;
  nearGroup.visible = false;

  if (scene && typeof scene.add === "function") {
    scene.add(farGroup);
    scene.add(nearGroup);
  }

  /**
   * Self-contained LOD swap following the 41.2 far-lod.js "far" | "near" contract.
   * Keeps heavy dressing strictly within lodDist (300 m) even when heistActive is true.
   */
  function updateLod(x, z, state = {}) {
    const dist = Math.hypot(x - cx, z - cz);
    const nextLod = dist <= lodDist ? "near" : "far";
    currentLod = nextLod;
    const isNear = nextLod === "near";
    nearGroup.visible = isNear;
    farGroup.visible = !isNear;
    const lights = nearGroup.userData.searchlights;
    if (lights) {
      const showLights = isNear && state.blackout !== true;
      for (let i = 0; i < lights.length; i++) lights[i].visible = showLights;
    }
    nearGroup.userData.heistActive = !!state.heistActive;
    farGroup.userData.heistActive = !!state.heistActive;
    return currentLod;
  }

  function dispose() {
    if (farGroup.parent) farGroup.parent.remove(farGroup);
    if (nearGroup.parent) nearGroup.parent.remove(nearGroup);
    factory.dispose();
  }

  return {
    spec,
    nearGroup,
    farGroup,
    colliders,
    interactions,
    patrolPoints,
    updateLod,
    dispose,
  };
}

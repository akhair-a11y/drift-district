// Online plan 41.3: Coral Key resort island (stub; placed once 41.1 expands the south sea).
// ~180 m diameter resort island ~450 m south of Palmera Beach shore.
// Original Drift District aesthetic — no real brands or copied names.
// Pure Three.js + data only: safe to import headlessly in Node checks and without 41.1/34.1 live.
import * as THREE from "three";

// South beach shore sits near z = 322 in world-plan.js; +z is south.
const DEFAULT_CENTER = Object.freeze({ x: 40, z: 780 }); // docs/handoff/sea.md (41.1): ~450 m south of Palmera Beach

export const CORAL_KEY_SPEC = Object.freeze({
  id: "coral-key",
  name: "CORAL KEY",
  diameter: 180,
  radius: 90,
  distanceFromShore: 450,
  shoreRefZ: 322,
  defaultCenter: DEFAULT_CENTER,
  lodDist: 300,
  boatOrHeliOnly: true,
  security: Object.freeze({
    idleCount: 0,
    heistOnly: true,
  }),
  pois: Object.freeze({
    dock: Object.freeze({
      id: "dock",
      name: "Coral Key Landing",
      x: 0,
      z: -72,
      y: 1.4,
      w: 6,
      d: 24,
      r: 12,
      facing: "n",
    }),
    beachBar: Object.freeze({
      id: "beachBar",
      name: "Driftwood Beach Bar",
      x: 30,
      z: -42,
      y: 1.6,
      w: 12,
      d: 9,
      r: 10,
    }),
    resort: Object.freeze({
      id: "resort",
      name: "Coral Key Resort",
      x: 24,
      z: 6,
      y: 2.2,
      w: 32,
      d: 22,
      r: 22,
    }),
    helipad: Object.freeze({
      id: "helipad",
      name: "Coral Key Helipad",
      x: 42,
      z: 42,
      y: 2.0,
      r: 12,
    }),
    guardedVilla: Object.freeze({
      id: "guardedVilla",
      name: "Coral Key Villa",
      x: -40,
      z: 12,
      y: 3.0,
      w: 34,
      d: 30,
      r: 24,
      boatOrHeliOnly: true,
      propertyId: "coral-key-villa",
    }),
  }),
});

// Ready-to-insert entry for src/game/property-data.js once 34.1 lands.
// Specs match docs/online/PLAN.md ("Houses and properties", guarded villa tier):
//   price $500,000-$900,000 | garageSlots 6 | lockerSlots 8 | vaultCap $1,000,000 | 6 included guards.
export const CORAL_KEY_PROPERTY_ENTRY = Object.freeze({
  id: "coral-key-villa",
  name: "Coral Key Villa",
  island: "coral-key",
  kind: "guarded",
  tier: "villa",
  price: 750000,
  garageSlots: 6,
  lockerSlots: 8,
  vaultCap: 1000000,
  includedGuards: 6,
  dailyIncomeRate: 0.01,
  canBeRaided: true,
  boatOrHeliOnly: true,
  doorOffset: Object.freeze({ x: -22.4, y: 3.0, z: 12 }),
  doorPos: Object.freeze({
    x: DEFAULT_CENTER.x - 22.4,
    y: 3.0,
    z: DEFAULT_CENTER.z + 12,
  }),
});

function makeBoxCollider(id, kind, cx, seaY, cz, x, y, z, w, h, d, extra = {}) {
  return {
    id,
    kind,
    x0: cx + x - w * 0.5,
    x1: cx + x + w * 0.5,
    y0: seaY + y - h * 0.5,
    y1: seaY + y + h * 0.5,
    z0: cz + z - d * 0.5,
    z1: cz + z + d * 0.5,
    ...extra,
  };
}

function addBox(parent, w, h, d, mat, x, y, z, name, disposables) {
  const geo = new THREE.BoxGeometry(w, h, d);
  disposables.geometries.push(geo);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  if (name) mesh.name = name;
  parent.add(mesh);
  return mesh;
}

function addCyl(parent, rt, rb, h, segs, mat, x, y, z, name, disposables) {
  const geo = new THREE.CylinderGeometry(rt, rb, h, segs);
  disposables.geometries.push(geo);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  if (name) mesh.name = name;
  parent.add(mesh);
  return mesh;
}

function addPalm(parent, x, y, z, scale, trunkMat, frondMat, disposables) {
  const palm = new THREE.Group();
  palm.position.set(x, y, z);
  palm.name = "palm";
  const trunkH = 6.2 * scale;
  const trunkGeo = new THREE.CylinderGeometry(0.16 * scale, 0.28 * scale, trunkH, 5);
  disposables.geometries.push(trunkGeo);
  const trunk = new THREE.Mesh(trunkGeo, trunkMat);
  trunk.position.y = trunkH * 0.5;
  palm.add(trunk);

  const crownGeo = new THREE.ConeGeometry(2.4 * scale, 1.35 * scale, 6);
  disposables.geometries.push(crownGeo);
  const crown = new THREE.Mesh(crownGeo, frondMat);
  crown.position.y = trunkH + 0.1 * scale;
  palm.add(crown);

  parent.add(palm);
}

/**
 * Build Coral Key resort island with near/far LOD groups, colliders and interaction markers.
 * Zero security NPCs are spawned when idle; heist guards are managed externally by 41.6.
 */
export function buildCoralKey(scene, opts = {}) {
  const center = opts.center || CORAL_KEY_SPEC.defaultCenter;
  const cx = center.x;
  const cz = center.z;
  const seaY = opts.seaY ?? 0;
  const lodDist = opts.lodDist ?? CORAL_KEY_SPEC.lodDist;

  const disposables = { geometries: [], materials: [] };
  const makeMat = (color, roughness = 0.85, metalness = 0.05) => {
    const m = new THREE.MeshStandardMaterial({ color, roughness, metalness });
    disposables.materials.push(m);
    return m;
  };
  const makeFlatMat = (color) => {
    const m = new THREE.MeshBasicMaterial({ color });
    disposables.materials.push(m);
    return m;
  };

  // Shared palette (warm limestone, coral terracotta, coastal teal, driftwood)
  const sandMat = makeMat(0xe5cfa1, 0.96, 0);
  const shallowMat = makeMat(0x47b7b4, 0.6, 0);
  const turfMat = makeMat(0x6d9c55, 0.92, 0);
  const wallMat = makeMat(0xf4efe3, 0.84, 0);
  const trimMat = makeMat(0xcbbda4, 0.88, 0);
  const roofMat = makeMat(0xc96c54, 0.82, 0.02);
  const tealRoofMat = makeMat(0x2d7f86, 0.78, 0.05);
  const woodMat = makeMat(0x7c5739, 0.9, 0);
  const woodDarkMat = makeMat(0x523925, 0.92, 0);
  const glassMat = makeMat(0x6da9bd, 0.25, 0.3);
  const poolMat = makeMat(0x2eaec4, 0.2, 0.1);
  const concreteMat = makeMat(0xb6b4ac, 0.9, 0);
  const padStripeMat = makeMat(0xf2c14e, 0.7, 0.05);
  const doorMat = makeMat(0x3b4856, 0.65, 0.35);
  const trunkMat = makeMat(0x78563a, 0.92, 0);
  const frondMat = makeMat(0x3f7a44, 0.88, 0);
  const beaconMat = makeFlatMat(0xffd166);

  const farSandMat = makeMat(0xd9c293, 1.0, 0);
  const farResortMat = makeMat(0xede6d8, 0.95, 0);
  const farVillaMat = makeMat(0xd9cab2, 0.95, 0);

  const nearGroup = new THREE.Group();
  nearGroup.name = "coral-key-near";
  nearGroup.position.set(cx, seaY, cz);

  const farGroup = new THREE.Group();
  farGroup.name = "coral-key-far";
  farGroup.position.set(cx, seaY, cz);

  const colliders = [];
  const interactions = [];
  const pois = CORAL_KEY_SPEC.pois;

  // ---- FAR LOD SILHOUETTE (4 simple shapes) ----
  addCyl(farGroup, 78, 88, 2.2, 10, farSandMat, 0, 0.5, 0, "far-island", disposables);
  addCyl(farGroup, 26, 36, 1.6, 8, turfMat, -36, 2.2, 12, "far-villa-rise", disposables);
  addBox(farGroup, 28, 10, 18, farResortMat, pois.resort.x, 6.2, pois.resort.z, "far-resort", disposables);
  addBox(farGroup, 18, 9, 16, farVillaMat, pois.guardedVilla.x, 7.2, pois.guardedVilla.z, "far-villa", disposables);

  // ---- NEAR LOD BASE TERRAIN ----
  addCyl(nearGroup, 89, 90, 0.4, 24, shallowMat, 0, -0.35, 0, "shallow-shelf", disposables);
  addCyl(nearGroup, 74, 86, 2.8, 24, sandMat, 0, 0.2, 0, "sand-mound", disposables);
  addCyl(nearGroup, 58, 68, 1.2, 20, turfMat, 6, 1.5, 6, "resort-terrace", disposables);
  addCyl(nearGroup, 26, 34, 1.8, 16, turfMat, pois.guardedVilla.x, 2.1, pois.guardedVilla.z, "villa-rise", disposables);
  colliders.push(makeBoxCollider("island-base", "ground", cx, seaY, cz, 0, 0.8, 0, 152, 1.6, 152, { walkable: true }));

  // ---- POI 1: WOODEN BOAT DOCK (north shore facing mainland) ----
  const dk = pois.dock;
  addBox(nearGroup, dk.w, 0.45, dk.d, woodMat, dk.x, dk.y, dk.z, "dock-deck", disposables);
  addBox(nearGroup, dk.w + 0.3, 0.2, 1.2, woodDarkMat, dk.x, dk.y - 0.1, dk.z + dk.d * 0.5 - 0.6, "dock-landing", disposables);
  for (const px of [-2.4, 2.4]) {
    for (const pz of [-10.5, -3.5, 3.5, 10.5]) {
      addCyl(nearGroup, 0.22, 0.24, 3.8, 6, woodDarkMat, dk.x + px, dk.y - 1.5, dk.z + pz, "dock-piling", disposables);
    }
    // Mooring bollards at north end
    addCyl(nearGroup, 0.18, 0.22, 0.85, 6, trimMat, dk.x + px, dk.y + 0.55, dk.z - dk.d * 0.5 + 1.2, "dock-bollard", disposables);
  }
  colliders.push(makeBoxCollider("dock-deck", "walkable", cx, seaY, cz, dk.x, dk.y, dk.z, dk.w, 0.45, dk.d, { walkable: true }));
  interactions.push({
    id: "coral-key-dock-ladder",
    kind: "ladder",
    label: "Climb onto Coral Key Landing",
    x: cx + dk.x,
    y: seaY + dk.y,
    z: cz + dk.z - dk.d * 0.5,
    radius: 3.5,
  });

  // ---- POI 2: DRIFTWOOD BEACH BAR ----
  const bb = pois.beachBar;
  addBox(nearGroup, bb.w, 0.3, bb.d, woodMat, bb.x, bb.y, bb.z, "bar-deck", disposables);
  addBox(nearGroup, 7.5, 1.15, 1.4, woodDarkMat, bb.x, bb.y + 0.72, bb.z - 0.6, "bar-counter", disposables);
  addBox(nearGroup, 5.2, 2.6, 2.2, wallMat, bb.x, bb.y + 1.45, bb.z + 2.2, "bar-kiosk", disposables);
  // Canopy posts + roof
  for (const px of [-5.2, 5.2]) {
    for (const pz of [-3.6, 3.6]) {
      addCyl(nearGroup, 0.14, 0.16, 3.4, 6, woodDarkMat, bb.x + px, bb.y + 1.85, bb.z + pz, "bar-post", disposables);
    }
  }
  const barRoof = addBox(nearGroup, bb.w + 1.0, 0.45, bb.d + 1.0, tealRoofMat, bb.x, bb.y + 3.65, bb.z, "bar-canopy", disposables);
  barRoof.rotation.x = 0.04;
  addBox(nearGroup, bb.w + 0.6, 0.2, 0.6, padStripeMat, bb.x, bb.y + 3.35, bb.z - bb.d * 0.5, "bar-stripe", disposables);
  for (const sx of [-2.4, -0.8, 0.8, 2.4]) {
    addCyl(nearGroup, 0.28, 0.24, 0.78, 6, woodMat, bb.x + sx, bb.y + 0.54, bb.z - 2.1, "bar-stool", disposables);
  }
  colliders.push(makeBoxCollider("bar-counter", "solid", cx, seaY, cz, bb.x, bb.y + 0.72, bb.z - 0.6, 7.5, 1.15, 1.4));
  colliders.push(makeBoxCollider("bar-kiosk", "solid", cx, seaY, cz, bb.x, bb.y + 1.45, bb.z + 2.2, 5.2, 2.6, 2.2));
  interactions.push({
    id: "coral-key-beach-bar",
    kind: "poi",
    label: "Driftwood Beach Bar",
    x: cx + bb.x,
    y: seaY + bb.y,
    z: cz + bb.z - 2.5,
    radius: 4.5,
  });

  // ---- POI 3: CORAL KEY RESORT MAIN BUILDING ----
  const rs = pois.resort;
  // Plaza terrace + turquoise infinity pool
  addBox(nearGroup, rs.w + 6, 0.4, rs.d + 10, concreteMat, rs.x, rs.y - 0.1, rs.z, "resort-plaza", disposables);
  addBox(nearGroup, 14, 0.2, 7.5, poolMat, rs.x, rs.y + 0.08, rs.z - 12.2, "resort-pool", disposables);
  // Main 2-story hotel block
  addBox(nearGroup, 26, 8.4, 14, wallMat, rs.x, rs.y + 4.2, rs.z + 1.5, "resort-main", disposables);
  addBox(nearGroup, 28, 1.4, 16, roofMat, rs.x, rs.y + 9.0, rs.z + 1.5, "resort-roof", disposables);
  // Side sun-wing
  addBox(nearGroup, 10, 5.4, 10, wallMat, rs.x - 13, rs.y + 2.7, rs.z + 3.0, "resort-wing-w", disposables);
  addBox(nearGroup, 11.4, 1.1, 11.4, roofMat, rs.x - 13, rs.y + 5.85, rs.z + 3.0, "resort-wing-roof", disposables);
  // Upper window band + front awning + colonnade columns
  addBox(nearGroup, 22, 1.8, 0.35, glassMat, rs.x, rs.y + 6.2, rs.z - 5.55, "resort-windows-upper", disposables);
  addBox(nearGroup, 16, 2.2, 0.35, glassMat, rs.x, rs.y + 2.6, rs.z - 5.55, "resort-windows-lower", disposables);
  addBox(nearGroup, 10, 0.35, 3.6, tealRoofMat, rs.x, rs.y + 3.8, rs.z - 7.1, "resort-awning", disposables);
  addBox(nearGroup, 2.8, 3.0, 0.4, doorMat, rs.x, rs.y + 1.6, rs.z - 5.5, "resort-door", disposables);
  for (const colX of [-10, -5, 5, 10]) {
    addCyl(nearGroup, 0.3, 0.32, 3.8, 6, trimMat, rs.x + colX, rs.y + 2.0, rs.z - 6.8, "resort-column", disposables);
  }
  colliders.push(makeBoxCollider("resort-main", "solid", cx, seaY, cz, rs.x, rs.y + 4.2, rs.z + 1.5, 26, 8.4, 14));
  colliders.push(makeBoxCollider("resort-wing-w", "solid", cx, seaY, cz, rs.x - 13, rs.y + 2.7, rs.z + 3.0, 10, 5.4, 10));
  interactions.push({
    id: "coral-key-resort-door",
    kind: "door",
    label: "Coral Key Resort",
    x: cx + rs.x,
    y: seaY + rs.y,
    z: cz + rs.z - 7.5,
    radius: 4.0,
  });

  // ---- POI 4: HELIPAD ----
  const hp = pois.helipad;
  addCyl(nearGroup, 10.5, 11.2, 0.6, 16, concreteMat, hp.x, hp.y, hp.z, "helipad-pad", disposables);
  const ringGeo = new THREE.RingGeometry(6.8, 7.6, 24);
  ringGeo.rotateX(-Math.PI * 0.5);
  disposables.geometries.push(ringGeo);
  const ring = new THREE.Mesh(ringGeo, padStripeMat);
  ring.position.set(hp.x, hp.y + 0.33, hp.z);
  ring.name = "helipad-ring";
  nearGroup.add(ring);
  // Painted "H"
  addBox(nearGroup, 1.0, 0.08, 7.2, padStripeMat, hp.x - 2.3, hp.y + 0.34, hp.z, "helipad-h-l", disposables);
  addBox(nearGroup, 1.0, 0.08, 7.2, padStripeMat, hp.x + 2.3, hp.y + 0.34, hp.z, "helipad-h-r", disposables);
  addBox(nearGroup, 4.6, 0.08, 1.0, padStripeMat, hp.x, hp.y + 0.34, hp.z, "helipad-h-m", disposables);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI * 0.25;
    addCyl(nearGroup, 0.16, 0.18, 0.9, 6, beaconMat, hp.x + Math.cos(a) * 9.3, hp.y + 0.55, hp.z + Math.sin(a) * 9.3, "helipad-beacon", disposables);
  }
  colliders.push(makeBoxCollider("helipad-pad", "walkable", cx, seaY, cz, hp.x, hp.y, hp.z, 21, 0.6, 21, { walkable: true }));
  interactions.push({
    id: "coral-key-helipad",
    kind: "helipad",
    label: "Coral Key Helipad",
    x: cx + hp.x,
    y: seaY + hp.y + 0.3,
    z: cz + hp.z,
    radius: 8.5,
  });

  // ---- POI 5: GUARDED VILLA COMPOUND (boat/helicopter only property) ----
  const vl = pois.guardedVilla;
  const wallH = 3.2;
  const wallT = 1.0;
  const cw = vl.w;
  const cd = vl.d;
  // Courtyard pad
  addBox(nearGroup, cw, 0.4, cd, trimMat, vl.x, vl.y - 0.15, vl.z, "villa-courtyard", disposables);
  // Perimeter walls: north, south, west full; east split around reinforced entry door
  addBox(nearGroup, cw, wallH, wallT, wallMat, vl.x, vl.y + wallH * 0.5, vl.z - cd * 0.5, "villa-wall-n", disposables);
  addBox(nearGroup, cw, wallH, wallT, wallMat, vl.x, vl.y + wallH * 0.5, vl.z + cd * 0.5, "villa-wall-s", disposables);
  addBox(nearGroup, wallT, wallH, cd, wallMat, vl.x - cw * 0.5, vl.y + wallH * 0.5, vl.z, "villa-wall-w", disposables);
  const segLen = (cd - 4.2) * 0.5;
  addBox(nearGroup, wallT, wallH, segLen, wallMat, vl.x + cw * 0.5, vl.y + wallH * 0.5, vl.z - (2.1 + segLen * 0.5), "villa-wall-e1", disposables);
  addBox(nearGroup, wallT, wallH, segLen, wallMat, vl.x + cw * 0.5, vl.y + wallH * 0.5, vl.z + (2.1 + segLen * 0.5), "villa-wall-e2", disposables);
  // Reinforced entry door + header beam
  const gateMesh = addBox(nearGroup, 0.55, 2.8, 3.8, doorMat, vl.x + cw * 0.5, vl.y + 1.4, vl.z, "villa-entry-door", disposables);
  gateMesh.userData = { kind: "villa-door", propertyId: CORAL_KEY_PROPERTY_ENTRY.id };
  addBox(nearGroup, wallT + 0.4, 0.7, 4.6, trimMat, vl.x + cw * 0.5, vl.y + 3.15, vl.z, "villa-gate-lintel", disposables);
  // For-sale signpost just outside the entry door
  addCyl(nearGroup, 0.08, 0.08, 2.2, 5, woodDarkMat, vl.x + cw * 0.5 + 2.2, vl.y + 1.1, vl.z + 3.0, "villa-sign-post", disposables);
  addBox(nearGroup, 0.2, 1.0, 1.6, padStripeMat, vl.x + cw * 0.5 + 2.2, vl.y + 2.0, vl.z + 3.0, "villa-sign-board", disposables);
  // Villa main residence + upper terrace + small pool
  addBox(nearGroup, 16, 7.6, 14, wallMat, vl.x - 4.0, vl.y + 3.8, vl.z, "villa-main", disposables);
  addBox(nearGroup, 17.6, 1.2, 15.6, roofMat, vl.x - 4.0, vl.y + 8.1, vl.z, "villa-roof", disposables);
  addBox(nearGroup, 7.5, 4.4, 7.0, wallMat, vl.x - 4.0, vl.y + 10.6, vl.z - 2.0, "villa-upper", disposables);
  addBox(nearGroup, 8.6, 0.8, 8.2, roofMat, vl.x - 4.0, vl.y + 13.0, vl.z - 2.0, "villa-upper-roof", disposables);
  addBox(nearGroup, 0.3, 2.0, 8.0, glassMat, vl.x + 4.05, vl.y + 5.2, vl.z, "villa-window", disposables);
  addBox(nearGroup, 6.0, 0.2, 8.0, poolMat, vl.x + 8.5, vl.y + 0.1, vl.z + 6.5, "villa-pool", disposables);

  colliders.push(makeBoxCollider("villa-wall-n", "solid", cx, seaY, cz, vl.x, vl.y + wallH * 0.5, vl.z - cd * 0.5, cw, wallH, wallT));
  colliders.push(makeBoxCollider("villa-wall-s", "solid", cx, seaY, cz, vl.x, vl.y + wallH * 0.5, vl.z + cd * 0.5, cw, wallH, wallT));
  colliders.push(makeBoxCollider("villa-wall-w", "solid", cx, seaY, cz, vl.x - cw * 0.5, vl.y + wallH * 0.5, vl.z, wallT, wallH, cd));
  colliders.push(makeBoxCollider("villa-wall-e1", "solid", cx, seaY, cz, vl.x + cw * 0.5, vl.y + wallH * 0.5, vl.z - (2.1 + segLen * 0.5), wallT, wallH, segLen));
  colliders.push(makeBoxCollider("villa-wall-e2", "solid", cx, seaY, cz, vl.x + cw * 0.5, vl.y + wallH * 0.5, vl.z + (2.1 + segLen * 0.5), wallT, wallH, segLen));
  colliders.push(makeBoxCollider("villa-entry-door", "door", cx, seaY, cz, vl.x + cw * 0.5, vl.y + 1.4, vl.z, 0.55, 2.8, 3.8, { propertyId: CORAL_KEY_PROPERTY_ENTRY.id }));
  colliders.push(makeBoxCollider("villa-main", "solid", cx, seaY, cz, vl.x - 4.0, vl.y + 3.8, vl.z, 16, 7.6, 14));

  interactions.push({
    id: "coral-key-villa-door",
    kind: "property-door",
    propertyId: CORAL_KEY_PROPERTY_ENTRY.id,
    label: "Coral Key Villa",
    boatOrHeliOnly: true,
    x: cx + vl.x + cw * 0.5 + 0.6,
    y: seaY + vl.y,
    z: cz + vl.z,
    radius: 3.6,
  });
  interactions.push({
    id: "coral-key-villa-sign",
    kind: "property-sign",
    propertyId: CORAL_KEY_PROPERTY_ENTRY.id,
    label: "Coral Key Villa — For Sale",
    boatOrHeliOnly: true,
    x: cx + vl.x + cw * 0.5 + 2.2,
    y: seaY + vl.y,
    z: cz + vl.z + 3.0,
    radius: 3.2,
  });

  // ---- SPARSE TROPICAL PALMS (low-poly accents) ----
  const palmSpots = [
    [-10, 1.8, -50, 1.0],
    [12, 1.8, -54, 0.9],
    [46, 1.8, -22, 1.05],
    [52, 1.8, 12, 0.95],
    [4, 1.8, 36, 1.0],
    [-18, 2.0, -28, 0.92],
    [-58, 2.2, -16, 1.1],
    [-58, 2.2, 42, 1.0],
  ];
  for (const [px, py, pz, ps] of palmSpots) {
    addPalm(nearGroup, px, py, pz, ps, trunkMat, frondMat, disposables);
  }

  // Initial state: far silhouette until player approaches within lodDist
  nearGroup.visible = false;
  farGroup.visible = true;
  if (scene && typeof scene.add === "function") {
    scene.add(nearGroup);
    scene.add(farGroup);
  }

  // Zero security NPCs spawned when idle; stage 41.6 attaches active heist guards separately.
  const security = [];
  let currentLod = "far";
  let currentHeistActive = false;

  function updateLod(x, z, state = {}) {
    const dist = Math.hypot(x - cx, z - cz);
    const nextLod = dist <= lodDist ? "near" : "far";
    currentLod = nextLod;
    currentHeistActive = Boolean(state && state.heistActive);
    nearGroup.visible = nextLod === "near";
    farGroup.visible = nextLod === "far";
    return nextLod;
  }

  function dispose() {
    if (scene && typeof scene.remove === "function") {
      scene.remove(nearGroup);
      scene.remove(farGroup);
    }
    for (const g of disposables.geometries) g.dispose();
    for (const m of disposables.materials) m.dispose();
    disposables.geometries.length = 0;
    disposables.materials.length = 0;
  }

  const propertyEntry = Object.freeze({
    ...CORAL_KEY_PROPERTY_ENTRY,
    doorPos: Object.freeze({
      x: cx + CORAL_KEY_PROPERTY_ENTRY.doorOffset.x,
      y: seaY + CORAL_KEY_PROPERTY_ENTRY.doorOffset.y,
      z: cz + CORAL_KEY_PROPERTY_ENTRY.doorOffset.z,
    }),
  });

  return {
    spec: CORAL_KEY_SPEC,
    propertyEntry,
    nearGroup,
    farGroup,
    colliders,
    interactions,
    security,
    get lod() {
      return currentLod;
    },
    get heistActive() {
      return currentHeistActive;
    },
    updateLod,
    dispose,
  };
}

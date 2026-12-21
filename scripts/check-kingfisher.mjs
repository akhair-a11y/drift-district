// Stage 41.4: Kingfisher Island stub checks (standalone, headless Three.js).
// Verifies:
//  1. ~350 m diameter footprint & default placement ~650 m SE of mainland shore;
//  2. All required POIs exist inside island bounds (mansion, vault below mansion,
//     docks with 2+ berths, helipad, guardTowers with searchlights & perches,
//     generator, radioMast, vaultPanelInside, vaultBreakerOutside);
//  3. Vault two-person swap points (41.11) are distinct, paired, and inside/outside the vault shell;
//  4. farGroup LOD is dramatically lighter than nearGroup LOD;
//  5. updateLod(x, z, { heistActive }) swaps cleanly between "far" and "near" at 300 m;
//  6. Idle state spawns zero NPCs, boats, or helicopters;
//  7. Colliders, patrolPoints, custom center offset, and dispose() behave cleanly.
// Exit code 1 on any failure.   npm run check:kingfisher
import * as THREE from "three";
import { KINGFISHER_SPEC, buildKingfisherIsland } from "../src/game/isles/kingfisher.js";

let bad = 0;
const fail = (msg) => { bad++; console.log("FAIL " + msg); };
const ok = (msg) => console.log("ok   " + msg);

function countMeshStats(root) {
  let meshes = 0;
  let tris = 0;
  root.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry) return;
    meshes++;
    const g = obj.geometry;
    if (g.index) tris += g.index.count / 3;
    else if (g.attributes?.position) tris += g.attributes.position.count / 3;
  });
  return { meshes, tris: Math.round(tris) };
}

function insideRadius(pt, center, radius) {
  return Math.hypot(pt.x - center.x, pt.z - center.z) <= radius;
}

// 1. Spec footprint & placement
if (Math.abs(KINGFISHER_SPEC.diameter - 350) > 10) {
  fail(`diameter ${KINGFISHER_SPEC.diameter} m (expected ~350 m)`);
} else {
  ok(`footprint diameter ${KINGFISHER_SPEC.diameter} m (radius ${KINGFISHER_SPEC.radius} m)`);
}
if (KINGFISHER_SPEC.lodDist !== 300) {
  fail(`lodDist is ${KINGFISHER_SPEC.lodDist} (expected 300)`);
} else {
  ok(`lodDist is ${KINGFISHER_SPEC.lodDist} m`);
}
const shoreDist = Math.hypot(KINGFISHER_SPEC.defaultCenter.x - 300, KINGFISHER_SPEC.defaultCenter.z - 240);
if (shoreDist < 550 || shoreDist > 750) {
  fail(`defaultCenter distance from SE shore (300, 240) is ${shoreDist.toFixed(1)} m (expected ~650 m)`);
} else {
  ok(`defaultCenter (${KINGFISHER_SPEC.defaultCenter.x}, ${KINGFISHER_SPEC.defaultCenter.z}) is ${shoreDist.toFixed(1)} m SE of mainland shore`);
}

// 2. Build into a scene
const scene = new THREE.Scene();
const island = buildKingfisherIsland(scene);
const { spec, nearGroup, farGroup, colliders, interactions, patrolPoints, updateLod, dispose } = island;
const c = spec.center;

// Required POIs present & inside bounds
const p = spec.pois;
const required = ["mansion", "vault", "docks", "helipad", "guardTowers", "generator", "radioMast", "vaultPanelInside", "vaultBreakerOutside"];
for (const key of required) {
  if (!p[key]) fail(`missing POI ${key}`);
}

const singlePois = [
  ["mansion", p.mansion],
  ["vault", p.vault],
  ["helipad", p.helipad],
  ["generator", p.generator],
  ["radioMast", p.radioMast],
  ["vaultPanelInside", p.vaultPanelInside],
  ["vaultBreakerOutside", p.vaultBreakerOutside],
];
let outOfBounds = 0;
for (const [name, pt] of singlePois) {
  if (!insideRadius(pt, c, spec.radius)) {
    fail(`POI ${name} at (${pt.x}, ${pt.z}) is outside island radius ${spec.radius} m`);
    outOfBounds++;
  }
}
if (!Array.isArray(p.docks) || p.docks.length < 2) {
  fail(`expected 2+ dock berths, got ${p.docks?.length ?? 0}`);
} else {
  for (const d of p.docks) {
    if (!insideRadius(d, c, spec.radius)) {
      fail(`dock ${d.id} outside island radius ${spec.radius} m`);
      outOfBounds++;
    }
  }
  ok(`docks: ${p.docks.length} berths inside island bounds`);
}
if (!Array.isArray(p.guardTowers) || p.guardTowers.length < 2) {
  fail(`expected 2+ guardTowers, got ${p.guardTowers?.length ?? 0}`);
} else {
  let lightCones = 0;
  nearGroup.traverse((obj) => {
    if (obj.name.endsWith("-lightcone")) lightCones++;
  });
  if (lightCones < p.guardTowers.length) {
    fail(`expected ${p.guardTowers.length} searchlight cones, found ${lightCones}`);
  }
  for (const t of p.guardTowers) {
    if (!insideRadius(t, c, spec.radius)) {
      fail(`guardTower ${t.id} outside island radius ${spec.radius} m`);
      outOfBounds++;
    }
    if (!t.perch || t.perch.y <= t.y + 5) fail(`guardTower ${t.id} missing elevated perch`);
  }
  ok(`guardTowers: ${p.guardTowers.length} towers with ${lightCones} searchlight cones and elevated perches`);
}
if (!outOfBounds) ok("all POIs sit inside the 350 m island footprint");

// 3. Vault sits below mansion & two-person swap points are paired properly
if (!(p.vault.y < p.mansion.y && p.vault.ceilY <= p.mansion.y)) {
  fail(`vault (y=${p.vault.y}..${p.vault.ceilY}) must sit below mansion (y=${p.mansion.y})`);
} else {
  ok(`vault sits below mansion (vault y=${p.vault.y}..${p.vault.ceilY}, mansion y=${p.mansion.y})`);
}
const vp = p.vaultPanelInside;
const vb = p.vaultBreakerOutside;
const inVaultBox = (pt) =>
  Math.abs(pt.x - p.vault.x) < p.vault.w / 2 &&
  Math.abs(pt.z - p.vault.z) < p.vault.d / 2 &&
  pt.y >= p.vault.y && pt.y <= p.vault.ceilY;
if (!inVaultBox(vp)) fail("vaultPanelInside is not inside the subterranean vault shell");
if (inVaultBox(vb)) fail("vaultBreakerOutside must be outside the subterranean vault shell");
if (vp.pair !== "vaultBreakerOutside" || vb.pair !== "vaultPanelInside") fail("vault swap points are not cross-paired");
if (inVaultBox(vp) && !inVaultBox(vb) && Math.hypot(vp.x - vb.x, vp.z - vb.z) > 10) {
  ok(`two-person swap points verified (separation ${Math.hypot(vp.x - vb.x, vp.z - vb.z).toFixed(1)} m)`);
}

// 4. Visual footprint & LOD triangle ratio
nearGroup.updateMatrixWorld(true);
const nearBox = new THREE.Box3().setFromObject(nearGroup);
const size = new THREE.Vector3();
nearBox.getSize(size);
const baseSpan = Math.max(
  // Check the island base cylinder diameter (~350 m) via the shelf mesh directly
  new THREE.Box3().setFromObject(nearGroup.getObjectByName("kf-base-shelf")).getSize(new THREE.Vector3()).x,
  new THREE.Box3().setFromObject(nearGroup.getObjectByName("kf-base-shelf")).getSize(new THREE.Vector3()).z,
);
if (Math.abs(baseSpan - 350) > 10) {
  fail(`island base mesh span ${baseSpan.toFixed(1)} m (expected ~350 m)`);
} else {
  ok(`island base mesh span ${baseSpan.toFixed(1)} m (full nearGroup ${size.x.toFixed(0)} x ${size.z.toFixed(0)} m)`);
}

const farStats = countMeshStats(farGroup);
const nearStats = countMeshStats(nearGroup);
if (!(farStats.meshes < nearStats.meshes && farStats.tris < nearStats.tris * 0.25)) {
  fail(`farGroup not dramatically lighter than nearGroup (far: ${farStats.meshes} meshes/${farStats.tris} tris, near: ${nearStats.meshes} meshes/${nearStats.tris} tris)`);
} else {
  ok(`LOD weight: far=${farStats.meshes} meshes/${farStats.tris} tris vs near=${nearStats.meshes} meshes/${nearStats.tris} tris`);
}

// 5. updateLod swaps cleanly at 300 m
const s0 = updateLod(c.x + 600, c.z, { heistActive: false });
if (s0 !== "far" || !farGroup.visible || nearGroup.visible) fail(`expected far at 600 m, got ${s0}`);
const s1 = updateLod(c.x + 301, c.z, { heistActive: true });
if (s1 !== "far" || !farGroup.visible || nearGroup.visible) fail(`expected far at 301 m (even heistActive), got ${s1}`);
const s2 = updateLod(c.x + 300, c.z, { heistActive: false });
if (s2 !== "near" || farGroup.visible || !nearGroup.visible) fail(`expected near at 300 m, got ${s2}`);
const s3 = updateLod(c.x, c.z, { heistActive: true, blackout: true });
if (s3 !== "near" || farGroup.visible || !nearGroup.visible) fail(`expected near at 0 m, got ${s3}`);
const hiddenLights = (nearGroup.userData.searchlights || []).every((m) => !m.visible);
if (!hiddenLights) fail("blackout: true should hide searchlight cones when near");
const s4 = updateLod(c.x + 120, c.z - 80, { heistActive: true, blackout: false });
const shownLights = (nearGroup.userData.searchlights || []).every((m) => m.visible);
if (s4 !== "near" || !shownLights) fail("searchlight cones should be visible when near and not blacked out");
const s5 = updateLod(c.x + 450, c.z + 200, { heistActive: false });
if (s5 !== "far" || !farGroup.visible || nearGroup.visible) fail(`expected swap back to far, got ${s5}`);
ok("updateLod swaps cleanly at 300 m (far <-> near) and toggles searchlights on blackout");

// 6. Idle state spawns zero entities
const idle = spec.idleSpawns;
if (idle.npcs !== 0 || idle.boats !== 0 || idle.helicopters !== 0 || nearGroup.userData.entities !== 0 || farGroup.userData.entities !== 0) {
  fail(`idle state must spawn zero entities, got ${JSON.stringify(idle)}`);
} else {
  ok("idle state spawns zero NPCs, boats, or helicopters");
}

// 7. Colliders, interactions, patrolPoints, custom center & dispose
if (colliders.length < 10) fail(`expected 10+ colliders, got ${colliders.length}`);
for (const col of colliders) {
  if (!(col.x0 < col.x1 && col.z0 < col.z1 && col.y0 < col.h)) {
    fail(`invalid collider ${col.id}: ${JSON.stringify(col)}`);
  }
}
const swapInts = interactions.filter((i) => i.action === "two-person-swap");
if (swapInts.length !== 2) fail(`expected 2 two-person-swap interactions, got ${swapInts.length}`);
const genInt = interactions.find((i) => i.id === "generator");
const rmInt = interactions.find((i) => i.id === "radioMast");
if (!genInt || !rmInt) fail("missing generator or radioMast interaction");
if (patrolPoints.length < 10 || patrolPoints.some((pt) => !insideRadius(pt, c, spec.radius))) {
  fail(`patrolPoints invalid or outside bounds (${patrolPoints.length} points)`);
} else {
  ok(`colliders (${colliders.length}), interactions (${interactions.length}), patrolPoints (${patrolPoints.length}) verified`);
}

// Verify custom center relocates everything cleanly
const alt = buildKingfisherIsland(null, { center: { x: 900, z: 800 }, lodDist: 250 });
if (alt.spec.pois.mansion.x !== 900 || alt.spec.pois.mansion.z !== 792) {
  fail("custom center did not relocate mansion POI cleanly");
} else if (alt.updateLod(900 + 260, 800) !== "far" || alt.updateLod(900 + 240, 800) !== "near") {
  fail("custom lodDist override did not apply cleanly");
} else {
  ok("custom center and lodDist overrides verified");
}
alt.dispose();

// Dispose detaches from scene
dispose();
if (scene.children.includes(nearGroup) || scene.children.includes(farGroup)) {
  fail("dispose() did not detach groups from scene");
} else {
  ok("dispose() detached groups cleanly");
}

if (bad) {
  console.log(`\n${bad} FAILED`);
  process.exit(1);
}
console.log("\ncheck:kingfisher PASSED");

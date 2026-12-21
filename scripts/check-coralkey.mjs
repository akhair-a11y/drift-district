// check:coralkey (online plan 41.3): Coral Key resort island stub.
// Verifies:
//  - ~180 m diameter footprint placed ~450 m south of shore by default
//  - all 5 POIs (resort, beachBar, helipad, dock, guardedVilla) sit cleanly inside bounds
//  - far LOD is dramatically lighter than near LOD (meshes and triangles)
//  - updateLod swaps cleanly between "far" and "near" at lodDist (300 m)
//  - zero security spawned when idle (security: [])
//  - valid CORAL_KEY_PROPERTY_ENTRY matching docs/online/PLAN.md guarded villa rules
//  - dispose() detaches both groups from the scene cleanly
// Exit code 1 on any failure.   npm run check:coralkey
import * as THREE from "three";
import { CORAL_KEY_SPEC, CORAL_KEY_PROPERTY_ENTRY, buildCoralKey } from "../src/game/isles/coral-key.js";

let fails = 0;
const fail = (msg) => { fails++; console.log("FAIL " + msg); };
const ok = (msg) => console.log("ok   " + msg);
const check = (cond, msg) => (cond ? ok(msg) : fail(msg));

function groupStats(group) {
  let meshes = 0;
  let tris = 0;
  group.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry) return;
    meshes++;
    const geo = obj.geometry;
    if (geo.index) tris += geo.index.count / 3;
    else if (geo.attributes?.position) tris += geo.attributes.position.count / 3;
  });
  return { meshes, tris: Math.round(tris) };
}

// 1. Spec footprint & placement
check(CORAL_KEY_SPEC.diameter === 180 && CORAL_KEY_SPEC.radius === 90, `footprint ~180 m diameter (got ${CORAL_KEY_SPEC.diameter} m)`);
check(
  Math.abs(CORAL_KEY_SPEC.defaultCenter.z - CORAL_KEY_SPEC.shoreRefZ - 450) <= 15,
  `default center is ~450 m south of shore (delta=${CORAL_KEY_SPEC.defaultCenter.z - CORAL_KEY_SPEC.shoreRefZ} m)`
);
check(CORAL_KEY_SPEC.lodDist === 300, `lodDist is 300 m (got ${CORAL_KEY_SPEC.lodDist})`);

// 2. All POIs present and inside island bounds
const requiredPois = ["resort", "beachBar", "helipad", "dock", "guardedVilla"];
for (const key of requiredPois) {
  const poi = CORAL_KEY_SPEC.pois[key];
  if (!poi) { fail(`missing POI ${key}`); continue; }
  const dist = Math.hypot(poi.x, poi.z);
  const halfExtent = Math.max(poi.r || 0, (poi.w || 0) * 0.5, (poi.d || 0) * 0.5);
  check(dist <= CORAL_KEY_SPEC.radius, `POI ${key} center inside radius (${dist.toFixed(1)} <= ${CORAL_KEY_SPEC.radius} m)`);
  check(dist + halfExtent <= CORAL_KEY_SPEC.radius + 0.5, `POI ${key} footprint inside bounds (${(dist + halfExtent).toFixed(1)} <= ${CORAL_KEY_SPEC.radius} m)`);
}
check(CORAL_KEY_SPEC.pois.guardedVilla?.boatOrHeliOnly === true, "guardedVilla marked boatOrHeliOnly");

// 3. Property entry matches PLAN.md guarded villa rules
const p = CORAL_KEY_PROPERTY_ENTRY;
check(p.id === "coral-key-villa", `property id is coral-key-villa (got ${p.id})`);
check(p.kind === "guarded", `property kind is guarded (got ${p.kind})`);
check(p.tier === "villa", `property tier is villa (got ${p.tier})`);
check(p.price >= 500000 && p.price <= 900000, `villa price in PLAN.md range $500k-$900k (got $${p.price})`);
check(p.garageSlots === 6, `villa garageSlots is 6 (got ${p.garageSlots})`);
check(p.lockerSlots === 8, `villa lockerSlots is 8 (got ${p.lockerSlots})`);
check(p.vaultCap === 1000000, `villa vaultCap is 1000000 (got ${p.vaultCap})`);
check(p.includedGuards === 6, `villa includedGuards is 6 (got ${p.includedGuards})`);
check(p.canBeRaided === true, "villa canBeRaided is true");
check(p.boatOrHeliOnly === true, "villa boatOrHeliOnly is true");

// 4. Build island into a headless THREE.Scene
const scene = new THREE.Scene();
const center = { x: 20, z: 772 };
const seaY = -2.2;
const isle = buildCoralKey(scene, { center, seaY, lodDist: 300 });

check(scene.children.includes(isle.nearGroup) && scene.children.includes(isle.farGroup), "both LOD groups attached to scene");
check(isle.nearGroup.position.x === center.x && isle.nearGroup.position.z === center.z && isle.nearGroup.position.y === seaY, "nearGroup placed at center & seaY");
check(isle.farGroup.position.x === center.x && isle.farGroup.position.z === center.z && isle.farGroup.position.y === seaY, "farGroup placed at center & seaY");

// 5. Far LOD dramatically lighter than near LOD
const nearStats = groupStats(isle.nearGroup);
const farStats = groupStats(isle.farGroup);
check(farStats.meshes > 0 && nearStats.meshes >= farStats.meshes * 5, `far LOD meshes (${farStats.meshes}) << near LOD meshes (${nearStats.meshes})`);
check(farStats.tris > 0 && nearStats.tris >= farStats.tris * 3, `far LOD tris (${farStats.tris}) << near LOD tris (${nearStats.tris})`);

// 6. Idle security is zero
check(Array.isArray(isle.security) && isle.security.length === 0, `zero idle security spawned (got ${isle.security?.length})`);

// 7. Initial state is far; updateLod swaps at 300 m
check(isle.farGroup.visible === true && isle.nearGroup.visible === false, "starts in far LOD when nobody is near");
const atFar = isle.updateLod(center.x + 301, center.z, { heistActive: false });
check(atFar === "far" && isle.farGroup.visible === true && isle.nearGroup.visible === false, "301 m -> far LOD");
const atEdge = isle.updateLod(center.x + 300, center.z, { heistActive: false });
check(atEdge === "near" && isle.nearGroup.visible === true && isle.farGroup.visible === false, "300 m -> near LOD");
const atCenter = isle.updateLod(center.x, center.z, { heistActive: true });
check(atCenter === "near" && isle.heistActive === true, "0 m with heistActive -> near LOD & heistActive=true");
const backFar = isle.updateLod(center.x, center.z - 450, { heistActive: false });
check(backFar === "far" && isle.heistActive === false && isle.security.length === 0, "450 m idle -> far LOD & still zero security");

// 8. Colliders & interactions sanity
check(isle.colliders.length >= 10, `solid/walkable colliders present (${isle.colliders.length})`);
const villaDoor = isle.interactions.find((i) => i.kind === "property-door" && i.propertyId === "coral-key-villa");
const villaSign = isle.interactions.find((i) => i.kind === "property-sign" && i.propertyId === "coral-key-villa");
check(Boolean(villaDoor && villaDoor.boatOrHeliOnly), "property-door interaction linked to coral-key-villa");
check(Boolean(villaSign && villaSign.boatOrHeliOnly), "property-sign interaction linked to coral-key-villa");
check(
  Math.abs(isle.propertyEntry.doorPos.x - villaDoor.x) < 0.01 &&
    Math.abs(isle.propertyEntry.doorPos.z - villaDoor.z) < 0.01 &&
    Math.abs(isle.propertyEntry.doorPos.y - villaDoor.y) < 0.01,
  "propertyEntry.doorPos matches coral-key-villa-door interaction"
);

// Check actual bounding radius of nearGroup meshes
const nearBox = new THREE.Box3().setFromObject(isle.nearGroup);
const maxLocalExtent = Math.max(
  Math.abs(nearBox.min.x - center.x),
  Math.abs(nearBox.max.x - center.x),
  Math.abs(nearBox.min.z - center.z),
  Math.abs(nearBox.max.z - center.z)
);
check(maxLocalExtent <= CORAL_KEY_SPEC.radius + 1, `nearGroup world extent within ~180 m diameter (max radius=${maxLocalExtent.toFixed(1)} m)`);

// 9. Clean dispose
isle.dispose();
check(!scene.children.includes(isle.nearGroup) && !scene.children.includes(isle.farGroup), "dispose removes both LOD groups from scene");

console.log(fails ? `${fails} failure(s)` : "coral-key checks passed");
process.exit(fails ? 1 : 0);

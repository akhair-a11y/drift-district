// Headless verification for Stage 41.2: far-lod, Gull Rock, and the Wreck.
// Exit code 1 on any failure.   npm run check:isles
import * as THREE from "three";
import { ISLE_LOD_DIST, countGroupStats, createIsleLod } from "../src/game/isles/far-lod.js";
import { GULL_ROCK_SPEC, buildGullRock } from "../src/game/isles/gull-rock.js";
import { WRECK_SPEC, buildWreck } from "../src/game/isles/wreck.js";

let bad = 0;
const fail = (msg) => { bad++; console.log("FAIL " + msg); };
const ok = (msg) => console.log("ok   " + msg);
const assert = (cond, msg) => (cond ? ok(msg) : fail(msg));

/* ---- 1. Shared far-lod helper ---- */
{
  const nearGroup = new THREE.Group();
  const farGroup = new THREE.Group();
  let activations = 0;
  let deactivations = 0;
  let lastReason = "";

  const lod = createIsleLod({
    center: { x: 100, z: 200 },
    nearGroup,
    farGroup,
    onActivate: ({ reason }) => { activations++; lastReason = reason; },
    onDeactivate: () => { deactivations++; },
  });

  assert(ISLE_LOD_DIST === 300, `ISLE_LOD_DIST is 300 m (got ${ISLE_LOD_DIST})`);
  assert(lod.mode === "far" && farGroup.visible && !nearGroup.visible, "far-lod starts in far silhouette mode");
  assert(lod.active === false && activations === 0, "far-lod starts inactive (nothing spawned)");

  // Outside 300 m (301 m east)
  const rFar = lod.update(401, 200, { heistActive: false });
  assert(rFar === "far" && farGroup.visible && !nearGroup.visible && !lod.active, "stays far & inactive at 301 m");

  // Outside 300 m, heist active -> entities activate while keeping far silhouette
  const rHeistFar = lod.update(450, 200, { heistActive: true });
  assert(
    rHeistFar === "far" && farGroup.visible && !nearGroup.visible && lod.active && activations === 1 && lastReason === "heist",
    "activates entities on heistActive even beyond 300 m (far silhouette kept)",
  );

  // Heist ends while still far -> deactivates cleanly
  lod.update(450, 200, { heistActive: false });
  assert(!lod.active && deactivations === 1, "deactivates cleanly when heist ends and player is far");

  // Exact boundary (300 m) -> swaps to near and activates
  const rNear = lod.update(400, 200, { heistActive: false });
  assert(
    rNear === "near" && nearGroup.visible && !farGroup.visible && lod.active && activations === 2 && lastReason === "proximity",
    "swaps to near & activates at exact 300 m boundary",
  );

  // Leave beyond 300 m -> swaps back to far and deactivates
  const rBack = lod.update(400.5, 200, { heistActive: false });
  assert(
    rBack === "far" && farGroup.visible && !nearGroup.visible && !lod.active && deactivations === 2,
    "swaps back to far & deactivates past 300 m",
  );

  lod.dispose();
}

/* ---- 2. Gull Rock ---- */
{
  const scene = new THREE.Scene();
  const gull = buildGullRock(scene);
  const { center, seaY, nearGroup, farGroup, points, crateSpots, spawned, lod } = gull;

  assert(GULL_ROCK_SPEC.diameter === 60, `Gull Rock diameter ~60 m (${GULL_ROCK_SPEC.diameter} m)`);
  assert(seaY === 0, `Gull Rock default sea level is y = 0 (got ${seaY})`);
  assert(scene.children.includes(gull.rootGroup), "Gull Rock rootGroup added to scene");
  assert(lod.mode === "far" && farGroup.visible && !nearGroup.visible, "Gull Rock starts in far LOD");
  assert(lod.active === false && spawned.guards.length === 0 && spawned.boats.length === 0, "Gull Rock spawns 0 guards/boats when idle");

  // Verify ~60 m rock footprint (excluding the protruding east smugglers' dock)
  const rockCols = gull.colliders.filter((c) => c.tag.startsWith("rock-"));
  let xMin = Infinity, xMax = -Infinity, zMin = Infinity, zMax = -Infinity;
  for (const c of rockCols) {
    if (c.x0 < xMin) xMin = c.x0;
    if (c.x1 > xMax) xMax = c.x1;
    if (c.z0 < zMin) zMin = c.z0;
    if (c.z1 > zMax) zMax = c.z1;
  }
  const spanX = xMax - xMin;
  const spanZ = zMax - zMin;
  assert(spanX >= 55 && spanX <= 65 && spanZ >= 55 && spanZ <= 65, `Gull Rock mass spans ~60 m (${spanX.toFixed(1)} x ${spanZ.toFixed(1)} m)`);

  // Verify solid rock & lighthouse walls
  assert(gull.isSolid(center.x - 18, seaY + 3, center.z, 0.2), "Gull Rock west cliff is solid");
  assert(gull.isSolid(center.x + 18, seaY + 3, center.z, 0.2), "Gull Rock east cliff is solid");
  assert(gull.isSolid(center.x, seaY + 3, center.z - 15, 0.2), "Gull Rock north bluff is solid");
  assert(gull.isSolid(center.x, seaY + 6, center.z + 12, 0.2), "Gull Rock cave roof is solid");
  assert(gull.isSolid(points.lighthouse.x, points.lighthouse.y + 4, points.lighthouse.z, 0.2), "Gull Rock lighthouse tower is solid");

  // Verify swim-in sea cave reachable at sea level (y <= 0) all the way from open sea into chamber
  let cavePathOk = true;
  for (let dz = 32; dz >= -3; dz -= 1.0) {
    if (!gull.isCaveClear(center.x, seaY, center.z + dz, 0.6)) {
      fail(`Gull Rock cave blocked at surface dz=${dz}`);
      cavePathOk = false;
      break;
    }
    if (!gull.isCaveClear(center.x, seaY - 1.5, center.z + dz, 0.6)) {
      fail(`Gull Rock cave blocked underwater dz=${dz}`);
      cavePathOk = false;
      break;
    }
  }
  if (cavePathOk) ok("Gull Rock swim-in cave path clear from open sea (dz=32) to chamber (dz=-3) at y=0 and y=-1.5");

  // Verify cave center, mouth, lamp switch, mooring point, and crate spots
  assert(gull.isCaveClear(points.caveMouth.x, points.caveMouth.y, points.caveMouth.z, 0.6), "Gull Rock cave mouth clear");
  assert(gull.isCaveClear(points.caveCenter.x, points.caveCenter.y, points.caveCenter.z, 0.6), "Gull Rock cave center clear");
  assert(!gull.isSolid(points.lampSwitch.x, points.lampSwitch.y, points.lampSwitch.z, 0.5), "Gull Rock lamp switch point clear");
  assert(!gull.isSolid(points.mooringPoint.x, points.mooringPoint.y, points.mooringPoint.z, 1.0), "Gull Rock dock mooring point clear");
  assert(crateSpots.length === 3 && crateSpots.every((s) => !gull.isSolid(s.x, s.y + 0.65, s.z, 0.35)), "Gull Rock cave crate spots clear above ledge");

  // Verify far LOD is substantially lighter than near LOD
  const nearStats = countGroupStats(nearGroup);
  const farStats = countGroupStats(farGroup);
  assert(
    farStats.meshes < nearStats.meshes && farStats.tris * 3 < nearStats.tris,
    `Gull Rock far LOD lighter than near (${farStats.meshes}m/${farStats.tris}t vs ${nearStats.meshes}m/${nearStats.tris}t)`,
  );

  // Verify LOD swap when approaching
  const mNear = lod.update(center.x, center.z + 250);
  assert(mNear === "near" && nearGroup.visible && !farGroup.visible && lod.active, "Gull Rock swaps to near at 250 m");
  const mFar = lod.update(center.x, center.z + 350);
  assert(mFar === "far" && !nearGroup.visible && farGroup.visible && !lod.active, "Gull Rock returns to far at 350 m");

  // Verify geometry has finite positions
  let finiteOk = true;
  nearGroup.traverse((o) => {
    if (!o.isMesh) return;
    const arr = o.geometry.attributes.position.array;
    for (let i = 0; i < arr.length; i++) if (!Number.isFinite(arr[i])) finiteOk = false;
  });
  assert(finiteOk, "Gull Rock geometry positions are all finite");

  gull.dispose();
}

/* ---- 3. The Wreck ---- */
{
  const scene = new THREE.Scene();
  const wreck = buildWreck(scene);
  const { center, depth, wreckY, nearGroup, farGroup, points, lootSpots, spawned, lod } = wreck;

  assert(depth >= 15 && depth <= 25, `Wreck depth in 15-25 m range (got ${depth} m, wreckY=${wreckY})`);
  assert(WRECK_SPEC.defaultSeaY - depth >= -25 && WRECK_SPEC.defaultSeaY - depth <= -15, "Wreck world y in -25..-15");
  assert(scene.children.includes(wreck.rootGroup), "Wreck rootGroup added to scene");
  assert(lod.mode === "far" && farGroup.visible && !nearGroup.visible, "Wreck starts in far LOD");
  assert(
    lod.active === false && spawned.guards.length === 0 && spawned.boats.length === 0 && spawned.divers.length === 0,
    "Wreck spawns 0 guards/boats/divers when idle",
  );

  // Verify outer hull walls are solid
  assert(wreck.isSolid(center.x + 14, wreckY, center.z, 0.2), "Wreck bow hull is solid");
  assert(wreck.isSolid(center.x - 14, wreckY, center.z, 0.2), "Wreck stern hull is solid");
  assert(wreck.isSolid(center.x - 15, wreckY + 5, center.z, 0.2), "Wreck bridge is solid");
  assert(wreck.isSolid(center.x, wreckY - 3.5, center.z, 0.2), "Wreck strongroom floor is solid");
  assert(wreck.isSolid(center.x, wreckY + 2.6, center.z, 0.2), "Wreck strongroom ceiling is solid");
  assert(wreck.isSolid(center.x, wreckY, center.z - 5.0, 0.2), "Wreck port wall is solid");
  assert(wreck.isSolid(center.x - 4.0, wreckY, center.z + 5.0, 0.2), "Wreck starboard left wall is solid");
  assert(wreck.isSolid(center.x + 4.0, wreckY, center.z + 5.0, 0.2), "Wreck starboard right wall is solid");

  // Verify cut-open strongroom is reachable by swimming straight in from open water
  let swimOk = true;
  for (let dz = 6.5; dz >= -2.5; dz -= 0.5) {
    if (!wreck.isStrongroomClear(center.x, wreckY - 0.8, center.z + dz, 0.6)) {
      fail(`Wreck strongroom path blocked at dz=${dz}`);
      swimOk = false;
      break;
    }
  }
  if (swimOk) ok("Wreck strongroom swim path clear from cut door (dz=6.5) to interior (dz=-2.5)");

  // Verify approach, door, center, air-tank drop line, and loot spots
  assert(!wreck.isSolid(points.strongroomApproach.x, points.strongroomApproach.y, points.strongroomApproach.z, 0.8), "Wreck approach outside door clear");
  assert(wreck.isStrongroomClear(points.strongroomDoor.x, points.strongroomDoor.y, points.strongroomDoor.z, 0.6), "Wreck strongroom door clear");
  assert(wreck.isStrongroomClear(points.strongroomCenter.x, points.strongroomCenter.y, points.strongroomCenter.z, 0.6), "Wreck strongroom center clear");
  assert(!wreck.isSolid(points.airTankDrop.x, points.airTankDrop.y, points.airTankDrop.z, 0.6), "Wreck air-tank drop point clear");
  assert(lootSpots.length === 2 && lootSpots.every((s) => wreck.isStrongroomClear(s.x, s.y + 0.5, s.z, 0.4)), "Wreck loot spots reachable inside strongroom");

  // Verify far LOD is substantially lighter than near LOD
  const nearStats = countGroupStats(nearGroup);
  const farStats = countGroupStats(farGroup);
  assert(
    farStats.meshes < nearStats.meshes && farStats.tris * 3 < nearStats.tris,
    `Wreck far LOD lighter than near (${farStats.meshes}m/${farStats.tris}t vs ${nearStats.meshes}m/${nearStats.tris}t)`,
  );

  // Verify seaY offset support (e.g. world SEA_Y = -2.2)
  const wreckOffset = buildWreck(null, { seaY: -2.2, depth: 20 });
  assert(Math.abs(wreckOffset.wreckY - (-22.2)) < 1e-6, `Wreck respects seaY offset (${wreckOffset.wreckY})`);
  wreckOffset.dispose();

  wreck.dispose();
}

// A-merge3: the islands' default spots are the ones docs/handoff/sea.md gives now that 41.1's far sea is live,
// all inside the sea box and out past the old 150 m strip.
{
  const { seaBox, farOut } = await import("../src/game/sea-far.js");
  const { CORAL_KEY_SPEC } = await import("../src/game/isles/coral-key.js");
  const { KINGFISHER_SPEC } = await import("../src/game/isles/kingfisher.js");
  const { SALTPAN_RIG_SPEC } = await import("../src/game/isles/saltpan-rig.js");
  const { ANCHORAGE_SPEC } = await import("../src/game/isles/anchorage.js");
  const box = seaBox();
  const spots = [
    ["Gull Rock", GULL_ROCK_SPEC.defaultCenter, [-400, 590]], ["the wreck", WRECK_SPEC.defaultCenter, [-180, 690]],
    ["Coral Key", CORAL_KEY_SPEC.defaultCenter, [40, 780]], ["the Anchorage", ANCHORAGE_SPEC.defaultCenter, [550, 500]],
    ["Saltpan Rig", SALTPAN_RIG_SPEC.defaultCenter, [830, -60]], ["Kingfisher Island", KINGFISHER_SPEC.defaultCenter, [780, 740]],
  ];
  for (const [n, c, [x, z]] of spots) {
    assert(c.x === x && c.z === z, `${n} at (${x}, ${z}) as in sea.md (got ${c.x}, ${c.z})`);
    assert(c.x > box.x0 && c.x < box.x1 && c.z > box.z0 && c.z < box.z1 && farOut(c.x, c.z) > 150, `${n} in the far sea, inside the edge`);
  }
}

if (bad) {
  console.log(`\ncheck:isles FAILED (${bad} failure${bad === 1 ? "" : "s"})`);
  process.exit(1);
}
console.log("\ncheck:isles PASSED");

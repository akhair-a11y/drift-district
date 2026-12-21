#!/usr/bin/env node
// Headless check for Stage 41.5: Saltpan Rig and The Anchorage (stub).
// Verifies footprint, interaction points, LOD swap at 300 m, lighter far LOD,
// zero idle guards, lazy heist-only vessel spawning, clean disposal, and unknown-kind rejection.
import assert from "node:assert/strict";
import * as THREE from "three";
import { SALTPAN_RIG_SPEC, buildSaltpanRig } from "../src/game/isles/saltpan-rig.js";
import { ANCHORAGE_SPEC, createAnchorageManager } from "../src/game/isles/anchorage.js";
import { SEA_Y } from "../src/game/world-plan.js";

function insideWallOrProp(col, p) {
  if (col.kind !== "wall" && col.kind !== "prop" && col.kind !== "cover") return false;
  return p.x > col.x0 && p.x < col.x1 && p.z > col.z0 && p.z < col.z1 && p.y > col.y0 && p.y < col.h;
}

// ---------------------------------------------------------------------------
// 1. Saltpan Rig
// ---------------------------------------------------------------------------
{
  const scene = new THREE.Scene();
  assert.ok(Math.abs(SALTPAN_RIG_SPEC.footprint.width - 80) <= 5, "Saltpan Rig width should be ~80 m");
  assert.ok(Math.abs(SALTPAN_RIG_SPEC.footprint.depth - 80) <= 5, "Saltpan Rig depth should be ~80 m");
  assert.ok(SALTPAN_RIG_SPEC.defaultCenter.x >= 800, "Saltpan Rig should sit ~500 m east of the city shore");
  assert.equal(SALTPAN_RIG_SPEC.seaY, SEA_Y);
  assert.equal(SALTPAN_RIG_SPEC.lodDist, 300);

  const rig = buildSaltpanRig(scene, { lodDist: 300 });
  assert.ok(scene.children.includes(rig.root), "Saltpan Rig root should be added to scene");

  // Required interaction points present and finite
  for (const key of ["serverTerminal", "craneControls", "helipad", "boatDock"]) {
    const p = rig.points[key];
    assert.ok(p, `Missing Saltpan Rig point: ${key}`);
    assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z), `${key} coords must be finite`);
    assert.ok(p.radius > 0 && typeof p.label === "string", `${key} needs radius and label`);
  }

  // Colliders well-formed and key interaction points unobstructed
  assert.ok(rig.colliders.length >= 10, "Saltpan Rig should define solid deck/wall/leg/prop colliders");
  for (const c of rig.colliders) {
    assert.ok(c.x1 > c.x0 && c.z1 > c.z0 && c.h > c.y0, `Invalid collider bounds: ${c.tag}`);
    assert.equal(insideWallOrProp(c, rig.points.serverTerminal), false, `serverTerminal blocked by ${c.tag}`);
    assert.equal(insideWallOrProp(c, rig.points.craneControls), false, `craneControls blocked by ${c.tag}`);
  }

  // Deck collider spans ~80 m footprint
  const deck = rig.colliders.find((c) => c.tag === "cargo_deck");
  assert.ok(deck, "Missing cargo_deck collider");
  assert.equal(deck.x1 - deck.x0, 80);
  assert.equal(deck.z1 - deck.z0, 80);

  // Far LOD strictly lighter than near LOD
  const stats = rig.getStats();
  assert.ok(stats.farMeshes > 0 && stats.farMeshes < stats.nearMeshes, `Expected farMeshes (${stats.farMeshes}) < nearMeshes (${stats.nearMeshes})`);
  assert.ok(stats.farTriangles > 0 && stats.farTriangles < stats.nearTriangles, `Expected farTriangles (${stats.farTriangles}) < nearTriangles (${stats.nearTriangles})`);

  // Zero idle guards
  assert.equal(rig.guards.length, 0, "Saltpan Rig must spawn zero guards when idle");
  assert.equal(stats.guardCount, 0, "guardCount must be 0 when idle");

  // LOD swaps cleanly at 300 m
  const cx = rig.center.x;
  const cz = rig.center.z;
  const nearInside = rig.updateLod(cx + 299, cz, { heistActive: false });
  assert.equal(nearInside.mode, "near");
  assert.equal(rig.nearGroup.visible, true);
  assert.equal(rig.farGroup.visible, false);
  assert.equal(nearInside.guardCount, 0);

  const nearEdge = rig.updateLod(cx, cz + 300, { heistActive: false });
  assert.equal(nearEdge.mode, "near");
  assert.equal(rig.nearGroup.visible, true);
  assert.equal(rig.farGroup.visible, false);

  const farJustOut = rig.updateLod(cx + 301, cz, { heistActive: false });
  assert.equal(farJustOut.mode, "far");
  assert.equal(rig.nearGroup.visible, false);
  assert.equal(rig.farGroup.visible, true);
  assert.equal(farJustOut.guardCount, 0);

  const farActive = rig.updateLod(cx + 420, cz, { heistActive: true });
  assert.equal(farActive.mode, "far");
  assert.equal(farActive.heistActive, true);
  assert.equal(rig.guards.length, 0);

  const backNear = rig.updateLod(cx, cz, { heistActive: false });
  assert.equal(backNear.mode, "near");
  assert.equal(backNear.heistActive, false);

  // Configurable center shifts coordinates accurately
  const custom = buildSaltpanRig(scene, { center: { x: 1000, z: 200 }, lodDist: 300 });
  assert.equal(custom.root.position.x, 1000);
  assert.equal(custom.root.position.z, 200);
  assert.equal(custom.points.serverTerminal.x - rig.points.serverTerminal.x, 1000 - cx);
  assert.equal(custom.points.serverTerminal.z - rig.points.serverTerminal.z, 200 - cz);

  custom.dispose();
  rig.dispose();
  assert.equal(scene.children.length, 0, "Disposed rigs should be removed from scene");
  console.log(`saltpan-rig OK: 80x80 m, near ${stats.nearMeshes} meshes (${stats.nearTriangles} tris) vs far ${stats.farMeshes} meshes (${stats.farTriangles} tris), ${stats.colliders} colliders, 0 idle guards`);
}

// ---------------------------------------------------------------------------
// 2. The Anchorage
// ---------------------------------------------------------------------------
{
  const scene = new THREE.Scene();
  const kinds = ANCHORAGE_SPEC.moorings.map((m) => m.kind);
  assert.deepEqual(kinds, ["superyacht", "freighter", "casino_boat"]);

  const distSE = Math.hypot(ANCHORAGE_SPEC.defaultCenter.x - 300, ANCHORAGE_SPEC.defaultCenter.z - 240);
  assert.ok(distSE >= 320 && distSE <= 420, `Anchorage should sit ~350 m SE of Coral Point (got ${distSE.toFixed(1)} m)`);

  const mgr = createAnchorageManager(scene);
  assert.ok(scene.children.includes(mgr.root), "Anchorage root should be added to scene");
  assert.equal(mgr.buoysGroup.children.length, 3, "All 3 faint mooring buoys should be placed");
  assert.equal(mgr.vesselsGroup.children.length, 0, "Zero vessels should spawn when idle");
  assert.equal(mgr.getActiveVessels().length, 0, "getActiveVessels() must be empty when idle");
  for (const kind of kinds) {
    assert.equal(mgr.getMooring(kind).spawned, false, `${kind} must start unspawned`);
    assert.equal(mgr.getMooring(kind).heistActive, false, `${kind} must start inactive`);
  }

  // Unknown kinds must be rejected
  assert.throws(() => mgr.setHeistActive("submarine", true), /Unknown anchorage vessel kind/);
  assert.throws(() => mgr.setHeistActive("barge", false), /Unknown anchorage vessel kind/);
  assert.throws(() => mgr.getMooring("pirate_ship"), /Unknown anchorage vessel kind/);

  // Spawn ONLY superyacht
  const yacht = mgr.setHeistActive("superyacht", true);
  assert.equal(yacht.spawned, true);
  assert.equal(yacht.heistActive, true);
  assert.ok(yacht.group && mgr.vesselsGroup.children.includes(yacht.group));
  assert.ok(yacht.points.anchorChain && yacht.points.safeRoom && yacht.points.engineRoom && yacht.points.tenderDock);
  assert.ok(yacht.colliders.length >= 2);
  assert.equal(mgr.getActiveVessels().length, 1);
  assert.equal(mgr.vesselsGroup.children.length, 1);
  assert.equal(mgr.getMooring("freighter").spawned, false);
  assert.equal(mgr.getMooring("casino_boat").spawned, false);

  // Idempotent double activation must not duplicate mesh
  const yachtAgain = mgr.setHeistActive("superyacht", true);
  assert.equal(yachtAgain.group, yacht.group);
  assert.equal(mgr.vesselsGroup.children.length, 1);

  // Spawn freighter while superyacht is active
  const freighter = mgr.setHeistActive("freighter", true);
  assert.equal(freighter.spawned, true);
  assert.ok(freighter.points.bridgeManifest && freighter.points.crane && freighter.points.bargeDock);
  assert.equal(freighter.points.containerRows.length, 3);
  assert.equal(mgr.getActiveVessels().length, 2);
  assert.equal(mgr.getMooring("casino_boat").spawned, false);

  // End superyacht heist -> disposes cleanly, freighter stays
  const yachtOff = mgr.setHeistActive("superyacht", false);
  assert.equal(yachtOff.spawned, false);
  assert.equal(yachtOff.heistActive, false);
  assert.equal(yachtOff.group, null);
  assert.equal(yachtOff.colliders.length, 0);
  assert.equal(mgr.getActiveVessels().length, 1);
  assert.equal(mgr.getActiveVessels()[0].kind, "freighter");
  assert.equal(mgr.vesselsGroup.children.length, 1);

  // Idempotent double deactivation
  assert.equal(mgr.setHeistActive("superyacht", false).spawned, false);

  // Spawn casino_boat
  const casino = mgr.setHeistActive("casino_boat", true);
  assert.equal(casino.spawned, true);
  assert.ok(casino.points.mainLounge && casino.points.cashCage && casino.points.keycardDoorA && casino.points.keycardDoorB);
  assert.equal(mgr.getActiveVessels().length, 2);
  assert.equal(mgr.vesselsGroup.children.length, 2);

  // Dispose manager -> removes everything
  mgr.dispose();
  assert.equal(mgr.getActiveVessels().length, 0);
  assert.equal(mgr.vesselsGroup.children.length, 0);
  assert.equal(scene.children.length, 0);
  console.log(`anchorage OK: 3 moorings (${kinds.join(", ")}), 0 idle vessels, lazy spawn/dispose verified, unknown kind rejected`);
}

console.log("check:saltpan PASS");

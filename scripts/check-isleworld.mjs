// check:isleworld (online plan 41.2-41.5 in the live world, isles/isle-world.js), in the real game code:
//  1. nothing at load: no island mesh built at the start, the ground hooks registered; building never draws on the
//     shared random numbers (seeded checks keep their city, traffic and people);
//  2. the ground: each island's height where its meshes are (Gull Rock's rock and stair, Coral Key's sand, terrace and
//     villa rise, Kingfisher Island's beach, terrace, plateau and vault floor); dry land there, water round it, the
//     cave and the wreck under water; the beaches shelve into wading water;
//  3. lazy: a place is built once you come within 600 m of its edge (one a frame), shows its simple far shape past
//     300 m from its centre and its detailed place nearer, is hidden past the fog and removed again far away;
//  4. solid only near: its colliders and decks are on within 120 m of its edge and off further out; walls stop you,
//     decks hold you (the cave roof, the tower platforms, the vault's ceiling);
//  5. walking: swim to Coral Key, wade out and walk up the beach; walk back into the sea and swim; a boat driven at the
//     beach grounds on the shore; Kingfisher's ladders take you up a tower and down into the vault (and back);
//  6. the maps draw every place (the minimap and the full map through drawSeaBack) and the full map names them;
//  7. frame cost: the step is cheap, the far shapes few, the near places merged into few draw calls;
//  8. the Coral Key villa is a buyable home on the island (the server sells it; its door on the island);
//  9. Kingfisher Island's job: on the board in the PLAN's range, night only (the start opens 8 PM - 5:30 AM), the
//     island held while it runs (the full run, the server's pay, repeats and guests: check:kingfisherjob).
// Exit code 1 on any failure.   npm run check:isleworld
import { bootGame } from "./headless.mjs";

let bad = 0;
const fail = (msg) => { bad++; console.log("FAIL " + msg); };
const ok = (msg) => console.log("ok   " + msg);
const expect = (c, msg, info) => (c ? ok(msg) : fail(msg + (info !== undefined ? ": " + JSON.stringify(info) : "")));

const m = await bootGame();
const { NEWMAP } = await import("../src/game/map-mode.js");
if (!NEWMAP) { console.log("old map: no islands"); process.exit(0); }
const V = m["04"], P = m["05"], S = m["35"], K = m["06"].keys, LAW = m["11"].law, Z = m["00"];
const IW = await import("../src/game/isles/isle-world.js");
const SF = await import("../src/game/sea-far.js");
const W = await import("../src/game/water.js");
const B = await import("../src/game/boat.js");
const SW = await import("../src/game/swim.js");
const CL = await import("../src/game/01-city-layout.js");
const DK = await import("../src/game/decks.js");
const MAPS = await import("../src/game/32-maps.js");
const { terrainAt } = await import("../src/game/terrain.js");
const { landHeightAt } = await import("../src/game/02-city-build.js");
const { SEA_Y } = await import("../src/game/world-plan.js");
const site = IW.isleSite;
let t = 0;
const calm = () => { LAW.stars = 0; LAW.heat = 0; if (LAW.reports) LAW.reports.length = 0; m["18"].pl.hp = 100; };
const step = (n = 1) => { for (let i = 0; i < n; i++) { t += 1 / 60; S.step(1 / 60, t); calm(); } };
const keysOff = () => { for (const k in K) if (typeof K[k] === "boolean") K[k] = false; };
const pl = P.player;
const onFoot = (x, y, z) => { keysOff(); if (P.session.mode !== "foot") { V.set_car(V.ownCar); P.session.mode = "foot"; } SW.stopSwim(); pl.air = null; pl.climb = null; pl.down = 0; pl.tumble = null; pl.vel.set(0, 0, 0); pl.pos.set(x, y, z); };
const cam = () => m["06"].camState.pos.set(pl.pos.x - Math.sin(pl.heading) * 6, pl.pos.y + 3, pl.pos.z - Math.cos(pl.heading) * 6);
step(30);

// ---------------------------------------------------------------- 1. nothing at load
{
  const built = IW.ISLE_SITES.filter((s) => s.obj || s.builds);
  expect(!built.length && SF.SEA_BED.length >= 4 && SF.SEA_BED.includes(IW.kingGround), "at the start no island is built (the ground hooks are in, pure functions: no mesh, no random number)", built.map((s) => s.id));
  let calls = 0;
  const real = Math.random;
  Math.random = () => { calls++; return real(); };
  const s0 = site("kingfisher");
  try { IW.__isleTest.buildSite(s0); } finally { Math.random = real; }
  expect(calls === 0 && s0.obj, "building an island (Kingfisher, the biggest) draws no number from the shared Math.random", calls);
  IW.__isleTest.dropSite(s0);
  expect(!s0.obj && !Z.scene.children.some((o) => o.name === "isle-kingfisher"), "and dropping it takes it out of the scene");
}

// ---------------------------------------------------------------- 2. the ground
{
  const at = (c, lx, lz) => terrainAt(c.x + lx, c.z + lz);
  const GC = { x: -400, z: 590 }, CC = { x: 40, z: 780 }, KC = { x: 780, z: 740 };
  const want = [
    ["Gull Rock: the lighthouse bluff", at(GC, 0, -18), SEA_Y + 11], ["Gull Rock: the west shoulder", at(GC, -20, 0), SEA_Y + 8.5],
    ["Gull Rock: the stair's foot by the dock", at(GC, 29.3, -4.6), SEA_Y + 1.1], ["Gull Rock: the stair's head", at(GC, 29.3, -18.3), SEA_Y + 7.5],
    ["Coral Key: the sand", at(CC, 30, -60), SEA_Y + 1.6], ["Coral Key: the resort terrace", at(CC, 6, 6), SEA_Y + 2.1], ["Coral Key: the villa's rise", at(CC, -40, 12), SEA_Y + 3.0],
    ["Kingfisher: the beach", at(KC, 0, 150), 0], ["Kingfisher: the mid terrace", at(KC, -90, 0), 5.5], ["Kingfisher: the plateau", at(KC, 0, 30), 11], ["Kingfisher: the vault floor (under the mansion)", at(KC, 0, -8), 3.0],
  ];
  const off = want.filter(([, h, w]) => Math.abs(h - w) > 0.05).map(([n, h, w]) => [n, +h.toFixed(2), w]);
  expect(!off.length, `the islands' ground is where their meshes are (${want.length} spots: rock tops, the stair, sand, terraces, the plateau, the vault floor)`, off);
  const dry = [[GC, 0, -18], [CC, 0, 0], [CC, -40, 12], [KC, 0, 30], [KC, -150, 0]].every(([c, lx, lz]) => !W.waterAt(c.x + lx, c.z + lz));
  const cave = W.waterAt(GC.x, GC.z), cave2 = cave && cave.depth, wreck = W.waterAt(-180, 690), wd = wreck && wreck.depth;
  expect(dry && cave2 > 4 && wd > 20 && wd < 26, `dry land on the islands; Gull Rock's cave is open water (${cave2 && cave2.toFixed(1)} m), the wreck lies ${wd && wd.toFixed(1)} m down`);
  // beaches: going out from the dry sand the water starts shallow (wading) before it gets deep
  const shelf = (c, ang, r0, r1) => { const out = []; for (let r = r0; r <= r1; r += 1) { const w = W.waterAt(c.x + Math.sin(ang) * r, c.z + Math.cos(ang) * r); out.push(w ? w.depth : 0); } return out; };
  const cs = shelf(CC, Math.PI, 70, 120), ks = shelf(KC, 0, 160, 200);
  const wades = (a) => { const i = a.findIndex((d) => d > 0); return i >= 0 && a[i] < W.SWIM_DEPTH && a[a.length - 1] > W.SWIM_DEPTH * 2; };
  expect(wades(cs) && wades(ks), "the beaches (Coral Key, Kingfisher) shelve into wading water before it gets deep", { cs: cs.filter((_, i) => i % 5 === 0).map((d) => +d.toFixed(1)), ks: ks.filter((_, i) => i % 5 === 0).map((d) => +d.toFixed(1)) });
  // the near city's bed is untouched (the islands are all past the ground grid)
  expect(Math.abs(terrainAt(0, 470) - (SEA_Y - 7.5)) < 0.05 && Math.abs(terrainAt(520, 0) - (SEA_Y - 7.5)) < 0.05, "the bed near the city is as it was");
}

// ---------------------------------------------------------------- 3 + 4. lazy build, LOD, solid near
const view = (x, z, me = null) => { Z.camera.position.set(x, 40, z); IW.stepIsles(1 / 60, me || { x, y: 0, z, foot: false }); };
{
  for (const s of IW.ISLE_SITES) IW.__isleTest.dropSite(s);
  // far away: nothing
  view(0, -300); view(0, -300);
  expect(IW.ISLE_SITES.every((s) => !s.obj), "from the north of the city nothing is built");
  // coming towards Coral Key: built within 600 m of its edge, one place a frame
  const cc = site("coral-key");
  view(40, 780 - 90 - 640);
  expect(!cc.obj, "Coral Key: not built 640 m from its edge");
  let frames = 0;
  for (; frames < 12 && !cc.obj; frames++) view(40, 780 - 90 - 560);
  const builtNow = IW.ISLE_SITES.filter((s) => s.obj).length;
  expect(cc.obj && cc.host && cc.host.parent === Z.scene, `Coral Key: built 560 m from its edge (after ${frames} frame(s); ${builtNow} place(s) in range, one a frame)`);
  view(40, 780 - 450);
  expect(cc.obj.farGroup.visible && !cc.obj.nearGroup.visible && cc.host.visible, "Coral Key at 450 m: its simple far shape shows, the detailed place doesn't");
  view(40, 780 - 260);
  expect(!cc.obj.farGroup.visible && cc.obj.nearGroup.visible, "Coral Key at 260 m: the detailed place shows, the far shape doesn't");
  expect(cc.cols.length > 5 && cc.cols.every((c) => c.off) && !cc.solid, `Coral Key at 260 m (170 m off its beach): ${cc.cols.length} colliders, all off`);
  view(40, 780 - 150);
  expect(cc.solid && cc.cols.every((c) => !c.off && CL.colliders.includes(c)), "Coral Key from 60 m off the beach: its colliders are on");
  view(40, 780 - 450);
  expect(!cc.solid && cc.cols.every((c) => c.off), "back out at 450 m: off again");
  // fog: past the fog's far edge the place is hidden (drawn as nothing anyway)
  const ff = Z.scene.fog ? Z.scene.fog.far : 540;
  view(40, 780 - 90 - ff - 50);
  expect(cc.obj && !cc.host.visible, `Coral Key ${Math.round(ff + 50)} m from its edge (past the fog): hidden`);
  view(0, -300); view(0, -300);
  expect(!cc.obj && !Z.scene.children.some((o) => o.name === "isle-coral-key"), "far away again: removed from the scene");
  // the wreck: under the water, shown only near
  view(-180, 690 - 500); view(-180, 690 - 500);
  const wr = site("wreck");
  expect(wr.obj && !wr.host.visible, "the wreck 500 m off: built, not shown");
  view(-180, 690 - 120);
  expect(wr.host.visible && wr.obj.nearGroup.visible, "the wreck 120 m off: shown, the detailed hull");
  // every place builds near and drops far
  const got = [];
  for (const s of IW.ISLE_SITES) {
    for (let k = 0; k < 8 && !s.obj; k++) view(s.c.x, s.c.z - s.r - 50);   // (one place a frame: others in range go first)
    view(s.c.x, s.c.z - s.r - 50);
    const near = !!s.obj && s.solid && s.host.visible;
    view(-200, -500); view(-200, -500); view(-200, -500);
    got.push([s.id, near, !s.obj && !s.solid]);
  }
  expect(got.every((g) => g[1] && g[2]), "every place (Gull Rock, the wreck, Coral Key, Kingfisher, the Saltpan Rig, the Anchorage) builds and turns solid near, and is gone far away", got);
}

// ---------------------------------------------------------------- 4 + 5. walking on the islands
{
  // Coral Key: swim in from the north-east (clear of the landing stage), wade out, walk up the beach
  const cc = site("coral-key"), sx = 40 + 70, sz = 780 - 70;
  onFoot(sx, SEA_Y - 1.2, sz); pl.heading = Math.atan2(40 - sx, 780 - sz);
  for (let i = 0; i < 30; i++) { cam(); step(); }
  const swam = !!pl.swim;
  K.f = true;
  let walked = false, maxY = pl.pos.y;
  for (let i = 0; i < 60 * 14 && !walked; i++) { cam(); step(); maxY = Math.max(maxY, pl.pos.y); if (!pl.swim && Math.hypot(pl.pos.x - 40, pl.pos.z - 780) < 70) walked = true; }
  keysOff();
  for (let i = 0; i < 30; i++) { cam(); step(); }
  const gy = landHeightAt(pl.pos.x, pl.pos.z, pl.pos.y + 0.5);
  expect(swam && walked && !pl.swim && Math.abs(pl.pos.y - gy) < 0.3 && pl.pos.y > SEA_Y + 1 && cc.solid,
    `Coral Key: swam in, waded out and walked up the beach (on the sand at ${(pl.pos.y - SEA_Y).toFixed(1)} m over the sea, ${Math.round(Math.hypot(pl.pos.x - 40, pl.pos.z - 780))} m from the middle)`, { swam, walked, y: pl.pos.y, gy });
  // and back into the sea: swimming again
  pl.heading = Math.atan2(sx - 40, sz - 780);
  K.f = true;
  let swimming = false;
  for (let i = 0; i < 60 * 14 && !swimming; i++) { cam(); step(); if (pl.swim) swimming = true; }
  keysOff();
  expect(swimming, "walked back into the sea: swimming again");
  // a wall: the villa's west wall stops you on foot
  onFoot(40 - 40 - 17 - 4, SEA_Y + 3, 780 + 12); pl.heading = Math.PI / 2;
  for (let i = 0; i < 20; i++) { cam(); step(); }
  K.f = true;
  for (let i = 0; i < 60 * 3; i++) { cam(); step(); }
  keysOff();
  expect(pl.pos.x < 40 - 40 - 17 + 0.2, `the villa's wall stops you (x ${(pl.pos.x - 40).toFixed(1)} local, the wall at -57.5)`);
  // a boat driven at the beach grounds on the shore
  const boat = B.BOATS.find((b) => b.boatKind === "speed") || B.BOATS[0];
  keysOff(); V.set_car(boat); P.session.mode = "drive";
  boat.wreck = false; boat.health = 100; boat.pos.set(40, W.WATER_Y, 780 - 220); boat.vel.set(0, 0, 0); boat.heading = 0; boat.group.position.copy(boat.pos);
  K.f = true;
  let minR = 1e9;
  for (let i = 0; i < 60 * 20; i++) { boat.heading = 0; step(); minR = Math.min(minR, Math.hypot(boat.pos.x - 40, boat.pos.z - 780)); }
  keysOff();
  expect(minR > 74 && !boat.wreck, `a boat run at Coral Key's beach grounds on the shore (stopped ${minR.toFixed(0)} m from the middle, the dry sand ends at 86)`, minR);
  V.set_car(V.ownCar); P.session.mode = "foot";
  // Kingfisher's ladders: up a tower, down into the vault and back
  const kf = site("kingfisher"), L = IW.KF_LADDERS;
  const tw = L.find((q) => q.id === "tower-sw"), vt = L.find((q) => q.id === "vault");
  const pin = (p) => { for (let i = 0; i < 60 * 1.3; i++) { if (Math.abs(pl.pos.y - p.y) < 1) { pl.pos.x = p.x; pl.pos.z = p.z; } cam(); step(); } };   // (stand at the spot till you're taken)
  onFoot(tw.a.x, tw.a.y, tw.a.z);
  pin(tw.a);
  for (let i = 0; i < 30; i++) { cam(); step(); }
  expect(kf.solid && Math.abs(pl.pos.y - tw.b.y) < 0.3 && Math.hypot(pl.pos.x - tw.b.x, pl.pos.z - tw.b.z) < 1.5, `Kingfisher: stand at the south-west tower's foot and you go up onto its platform (${pl.pos.y.toFixed(1)} m, the deck at ${tw.b.y.toFixed(1)})`, [pl.pos.x, pl.pos.y, pl.pos.z]);
  onFoot(vt.a.x, vt.a.y, vt.a.z);
  pin(vt.a);
  for (let i = 0; i < 30; i++) { cam(); step(); }
  const ceil = DK.ceilingAt(pl.pos.x, pl.pos.z, pl.pos.y);
  expect(Math.abs(pl.pos.y - IW.KF.vaultY) < 0.3 && Math.abs(ceil - IW.KF.ceil) < 0.05, `Kingfisher: the vault stairs take you down to the vault's floor (${pl.pos.y.toFixed(1)} m; its ceiling ${ceil.toFixed(1)} m keeps the camera under the mansion)`);
  // walk west across the vault into its wall: it holds
  pl.heading = -Math.PI / 2;
  K.f = true;
  for (let i = 0; i < 60 * 6; i++) { cam(); step(); }
  keysOff();
  expect(pl.pos.x > 780 + IW.KF.vault.x0 - 0.1 && Math.abs(pl.pos.y - IW.KF.vaultY) < 0.3, `the vault's walls hold you in (x ${(pl.pos.x - 780).toFixed(1)} local, its west wall at ${IW.KF.vault.x0})`);
  onFoot(vt.b.x, vt.b.y, vt.b.z);
  pin(vt.b);
  for (let i = 0; i < 20; i++) { cam(); step(); }
  expect(Math.abs(pl.pos.y - IW.KF.top) < 0.3, "and back up to the plateau");
  // Gull Rock: the stair from the dock; the cave's roof walkable, the cave under it open
  const g0 = landHeightAt(-400 + 29.3, 590 - 12, SEA_Y + 6), cr = landHeightAt(-400, 590, SEA_Y + 9.2), cu = landHeightAt(-400, 590, SEA_Y - 1);
  const gs = site("gull-rock");
  view(-400, 590 - 60, { x: -400, y: 0, z: 590 - 60, foot: true });
  const g1 = landHeightAt(-400 + 29.3, 590 - 12, SEA_Y + 6), c1 = landHeightAt(-400, 590, SEA_Y + 9.2), c2 = landHeightAt(-400, 590, SEA_Y - 1), cc2 = DK.ceilingAt(-400, 590, SEA_Y - 1);
  expect(gs.solid && g1 > SEA_Y + 4 && g1 < SEA_Y + 6 && Math.abs(c1 - (SEA_Y + 9)) < 0.05 && c2 < SEA_Y - 4 && Math.abs(cc2 - (SEA_Y + 4.2)) < 0.05,
    `Gull Rock: the stair climbs from the dock (${(g1 - SEA_Y).toFixed(1)} m half way), the cave's roof holds you (9 m) with the cave open under it (its roof at 4.2 m)`, { g0, g1, cr, c1, cu, c2, cc2 });
  const lh = CL.nearColliders(-400, 590 - 18, 1).some((c) => c.isle === "gull-rock" && !c.off && c.h > SEA_Y + 20);
  expect(lh, "Gull Rock: the lighthouse is solid near");
  // swim to the smugglers' dock and SPACE climbs out onto it
  onFoot(-400 + 33, SEA_Y - 1.2, 590 + 3.55); pl.heading = Math.PI;
  for (let i = 0; i < 60; i++) { cam(); step(); }
  const sw = !!pl.swim;
  K.hb = true; cam(); step(2); K.hb = false;
  for (let i = 0; i < 120; i++) { cam(); step(); }
  expect(sw && !pl.swim && Math.abs(pl.pos.y - (SEA_Y + 1.1)) < 0.1, `Gull Rock: swim to the smugglers' dock and SPACE climbs you out onto it (${(pl.pos.y - SEA_Y).toFixed(2)} m over the sea)`, { sw, y: pl.pos.y });
  for (const s of IW.ISLE_SITES) IW.__isleTest.dropSite(s);
  view(-200, -500); view(-200, -500);
}

// ---------------------------------------------------------------- 6. the maps
{
  const rects = [], arcs = [];
  const g = { fillRect: (x, y, w, h) => rects.push([x, y, w, h]), arc: (x, y, r) => arcs.push([x, y, r]), beginPath() {}, fill() {}, strokeRect() {}, save() {}, restore() {}, setLineDash() {}, fillText() {}, strokeText() {} };
  const X = (x) => 500 - x * 0.25, Y = (z) => 400 - z * 0.25;
  MAPS.drawSeaBack(g, X, Y);
  const near = (px, py, x, z, tol) => Math.hypot(px - X(x), py - Y(z)) < tol;
  const has = (x, z) => arcs.some((a) => near(a[0], a[1], x, z, 3)) || rects.some((r) => near(r[0] + r[2] / 2, r[1] + r[3] / 2, x, z, 12));
  const spots = [["Kingfisher", 780, 740], ["Coral Key", 40, 780], ["Gull Rock", -400, 590], ["the wreck", -180, 690], ["the rig", 830, -60]];
  const miss = spots.filter(([, x, z]) => !has(x, z)).map(([n]) => n);
  expect(!miss.length && rects[0] && arcs.length >= 6, `the maps (drawSeaBack: the minimap and the full map) draw the islands, the wreck, the rig and the Anchorage's buoys (${arcs.length} round shapes, ${rects.length - 1} boxes)`, miss);
  const names = [];
  IW.drawIslesLabels({ ...g, fillText: (s) => names.push(s) }, X, Y);
  expect(["GULL ROCK", "CORAL KEY", "KINGFISHER ISLAND", "SALTPAN RIG", "THE ANCHORAGE", "THE WRECK"].every((n) => names.includes(n)), "the full map names them", names);
  const fs = await import("node:fs");
  const mp = fs.readFileSync(new URL("../src/game/32-maps.js", import.meta.url), "utf8");
  expect(/drawIslesMap\(g, X, Y\)/.test(mp) && /drawIslesLabels\(g, X, Y\)/.test(mp), "32-maps.js draws them (in drawSeaBack, and the labels on the full map)");
}

// ---------------------------------------------------------------- 7. frame cost
{
  const meshes = (o) => { let n = 0; if (o) o.traverse((q) => { if (q.isMesh && q.visible !== false) n++; }); return n; };
  for (const s of IW.ISLE_SITES) if (!s.obj) IW.__isleTest.buildSite(s);
  const near = Object.fromEntries(IW.ISLE_SITES.map((s) => [s.id, meshes(s.obj.nearGroup || s.host)]));
  const far = Object.fromEntries(IW.ISLE_SITES.filter((s) => s.obj.farGroup).map((s) => [s.id, meshes(s.obj.farGroup)]));
  const farAll = Object.values(far).reduce((a, b) => a + b, 0);
  expect(near.kingfisher <= 80 && Math.max(...Object.values(near)) <= 80 && farAll <= 24, `draw calls: the near places merged (${JSON.stringify(near)}; Kingfisher was 215 meshes), the far shapes ${farAll} in all`, { near, far });
  // the step with everything built: the cost of the whole frame's island work
  const me = { x: 300, y: 0, z: 300, foot: false };
  Z.camera.position.set(300, 30, 300);
  for (let i = 0; i < 200; i++) IW.stepIsles(1 / 60, me);
  const t0 = performance.now();
  for (let i = 0; i < 4000; i++) IW.stepIsles(1 / 60, me);
  const us = ((performance.now() - t0) / 4000) * 1000;
  expect(us < 40, `stepIsles costs ${us.toFixed(1)} µs a frame with every place built`, us);
  // the ground hooks: a terrain query off the grid near an island
  const q0 = performance.now();
  let sink = 0;
  for (let i = 0; i < 200000; i++) sink += terrainAt(600 + (i % 400), 600 + ((i * 7) % 400));
  const qus = ((performance.now() - q0) / 200000) * 1000;
  expect(qus < 2 && Number.isFinite(sink), `a far-sea terrain query with the island hooks: ${(qus * 1000).toFixed(0)} ns`);
  // on the mainland nothing is drawn: far from every island the places are hidden or gone
  for (const s of IW.ISLE_SITES) IW.__isleTest.dropSite(s);
  view(-100, -200); view(-100, -200); view(-100, -200);
  const shown = IW.ISLE_SITES.filter((s) => s.obj && s.host.visible).map((s) => s.id);
  expect(!shown.length, "in the middle of the city no island is drawn", shown);
}

// ---------------------------------------------------------------- 8. the Coral Key villa
{
  const PD = await import("../src/game/property-data.js");
  const v = PD.PROPERTY["villa-coral"];
  const { RES } = await import("../src/game/dense-residential.js");
  const doors = PD.resolveDoors(PD.plotsFrom(RES)), d = doors.get("villa-coral");
  const onIsle = d && Math.hypot(d.x - 40, d.z - 780) < 86 && terrainAt(d.x, d.z) > SEA_Y + 2 && !W.waterAt(d.x, d.z);
  expect(v && v.kind === "villa" && v.price >= 500000 && v.price <= 900000 && v.garage === 6 && v.vault === 1000000 && PD.isGuarded(v) && onIsle,
    `the Coral Key villa: a guarded villa ($${v && v.price.toLocaleString("en-US")}), its door on the island (${d && Math.round(d.x)}, ${d && Math.round(d.z)}), reached by boat or helicopter`, { v, d });
  const { makeWorld } = await import("./worker-harness.mjs");
  const Wd = await makeWorld();
  const u = await Wd.call("/api/signup", { name: "Villa_Buyer", password: "long enough 7" });
  const id = Wd.db.prepare("SELECT id FROM users WHERE name = ?").get("Villa_Buyer").id;
  let r = await Wd.call("/api/home/buy", { token: u.token, id: "villa-coral" });
  expect(!r.ok && /money/i.test(r.error), "the villa can't be bought on a new account's $1,000", r);
  Wd.world.wallet.change(id, 800000, "prize", "check-isleworld:fund");
  r = await Wd.call("/api/home/buy", { token: u.token, id: "villa-coral" });
  const h = (await Wd.call("/api/homes", { token: u.token })).homes.find((q) => q.id === "villa-coral");
  const b = Wd.world.wallet.balance(id);
  expect(r.ok && h && h.mine && b.cash + b.bank === 801000 - v.price, `the server sells the Coral Key villa ($${v.price.toLocaleString("en-US")} paid; it's mine on the list)`, [r, h, b]);
}

// ---------------------------------------------------------------- 9. Kingfisher Island's job
{
  const SD = await import("../src/game/missions/data/sea-jobs.js");
  const { missionById } = await import("../src/game/missions/catalogue.js");
  const J = SD.seaJobById("kingfisher-island"), d = missionById("kingfisher-island");
  expect(J && d && d.crewOnly && d.payout.min === 120000 && Math.round(d.payout.max * 1.1) <= 200000 && J.night && J.isle === "kingfisher" && d.minRep === 5,
    `Kingfisher Island is a crew job on the board: $${d && d.payout.min.toLocaleString("en-US")}-$${d && d.payout.max.toLocaleString("en-US")} (x1.1 scouted up to $${d && Math.round(d.payout.max * 1.1).toLocaleString("en-US")}), the smuggler's, Rep 5, night only`, d && d.payout);
  const SJ = await import("../src/game/missions/sea-jobs.js");
  SJ.registerSeaJobs();
  const A = await import("../src/game/activity.js"), TW = await import("../src/game/03-time-weather.js");
  const def = A.actDef("kingfisher-island");
  TW.set_tod(14); const day = A.cantStart(def);
  TW.set_tod(23); const nightW = A.cantStart(def);
  expect(def && /NIGHT/.test(day) && nightW === "", `its start circle opens only at night on the game's clock (2 PM: "${day}"; 11 PM: open)`);
  const kf = site("kingfisher");
  IW.isleForce("kingfisher", true);
  view(-100, -200);
  const held = kf.obj && kf.solid && kf.host.visible;
  IW.isleForce("kingfisher", false);
  view(-100, -200); view(-100, -200);
  expect(held && !kf.solid, "a run holds the island (built, shown, solid wherever you are) and lets it go after");
}

console.log(bad ? `\n${bad} island-world check(s) failed` : "\nthe islands in the world: all good");
process.exit(bad ? 1 : 0);

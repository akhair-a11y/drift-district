// B22–26. Exercise real traffic, player physics and the shared map without a browser.
import assert from "node:assert/strict";
import { bootGame } from "./headless.mjs";

const m = await bootGame();
m["35"].step(1 / 60, 0);
const { NET, lanePoint } = await import("../src/game/road-net.js");
const { roadY, wetStep } = await import("../src/game/road-surface.js");
const { terrainAt } = await import("../src/game/terrain.js");
const { waterAt } = await import("../src/game/water.js");
const { constrainChase } = await import("../src/game/35d-step-camera.js");
const { drawWaterways } = await import("../src/game/32-maps.js");
const { evalT } = await import("../src/game/07-traffic.js");
const { pedGround } = await import("../src/game/08-peds.js");
const { simVehicle } = await import("../src/game/34-vehicle-physics.js");
const { scene } = await import("../src/game/00-scene.js");
const v = m["04"].car;
const edges = NET.edges.filter(e => e.bridgeK?.some(Boolean));
assert.ok(edges.length >= 2);
let steps = 0, drives = 0, overWater = 0;
for (const e of edges) for (const dir of [-1, 1]) {
  const lo = e.cum[e.bridgeK.findIndex(Boolean) - 3], hi = e.cum[e.bridgeK.lastIndexOf(1) + 3];
  const from = dir > 0 ? lo : e.len - hi, to = dir > 0 ? hi : e.len - lo;
  const t = { e: e.id, dir, seg: 0, s0: 0, len: e.len, pos: v.pos.clone() };
  for (const offset of [0, 3, 5, e.w / 2 + e.walk / 2]) {
    let prev;
    for (let s = from; s <= to; s += 0.25) {
      const { x, z } = lanePoint(e, dir, s, offset);
      const y = roadY(x, z);
      assert.ok(!wetStep(x, z) && y > 0 && pedGround(x, z) === y, e.name + " wet sidewalk");
      assert.ok(prev == null || Math.abs(y - prev) < 0.22, e.name + " abrupt step " + s);
      assert.ok(Math.abs(m["02"].groundHeightAt(x, z, prev ?? y) - y) < 0.01);
      prev = y;
      steps++;
      if (offset !== 0) continue;
      t.s = s;
      evalT(t);
      if (waterAt(t.pos.x, t.pos.z)) {
        assert.ok(t.pos.y > 2 && t.pos.y - terrainAt(t.pos.x, t.pos.z) > 4);
        overWater++;
      }
      const eye = lanePoint(e, dir, s - 8, 0);
      eye.y = y - 1;
      constrainChase({ x, y, z }, eye);
      assert.ok(eye.y >= roadY(eye.x, eye.z) + 0.5, e.name + " camera below road");
    }
  }
  // Aim along the chord, then let the vehicle clear both approaches unassisted.
  const a = lanePoint(e, dir, from, 2), b = lanePoint(e, dir, to, 2);
  const h = Math.atan2(b.x - a.x, b.z - a.z);
  for (const speed of [7, 23]) {
    v.pos.set(a.x, roadY(a.x, a.z), a.z);
    v.lastGH = v.pos.y; v.vy = v.steer = 0; v.airborne = false; v.heading = h;
    v.vel.set(Math.sin(h) * speed, 0, Math.cos(h) * speed);
    let crossed = false;
    for (let i = 0; i < 900; i++) {
      simVehicle(v, 1 / 60, { steer: 0, f: v.vel.length() < speed });
      assert.ok(v.pos.y >= roadY(v.pos.x, v.pos.z) - 0.15 && v.pos.y > 0, e.name + " fell through");
      if ((v.pos.x - b.x) * Math.sin(h) + (v.pos.z - b.z) * Math.cos(h) >= 0) { crossed = true; break; }
    }
    assert.ok(crossed, e.name + " blocked at " + speed + " m/s, direction " + dir);
    drives++;
  }
}
assert.ok(overWater > 300);
const size = 920, water = new Uint8Array(size * size);
drawWaterways({ fillRect(x, z, w) { water.fill(1, z * size + x, z * size + x + w); } }, size, 1);
for (let i = 0; i < water.length; i++) {
  const x = 459.5 - i % size, z = 459.5 - Math.floor(i / size);
  assert.equal(water[i], Number(waterAt(x, z)?.kind === "sea"));
}
assert.ok(wetStep(-334, -58), "unbridged channel must block walkers");
let lots = 0;
scene.traverse(o => {
  if (!o.material?.userData?.groundBias) return;
  const { lotHeight, position } = o.geometry.attributes;
  assert.equal(lotHeight.count, position.count);
  lots++;
});
assert.ok(lots);
console.log({ steps, drives, overWater, mapPixels: water.length, lots });

// Stage 30.3. Exercise both halves of the yard in the real headless game.
import assert from "node:assert/strict";
import { bootGame } from "./headless.mjs";
const m = await bootGame();
const A = await import("../src/game/activity.js");
const { DM, ensureArena, toWorld } = await import("../src/game/dm-arena.js");
const { clearSegment } = await import("../src/game/dm-ai.js");
const { yardNav } = await import("../src/game/dm-nav.js");
const { ui } = await import("../src/game/ctx.js");
for (const k of ["actHudRef","actBigRef","actResRef"]) ui[k] = { current: { style: {}, dataset: {} } };
let t = 0;
function tick(n) {
  for (let i = 0; i < n; i++) m["35"].step(1/60, t += 1/60);
}
tick(15);
const arena = ensureArena(), nav = yardNav();
assert.equal(new Set(arena.meshes.map(m => m.material.map).filter(Boolean)).size, 1);
for (const s of [-1, 1]) {
  const point = (x,z,y=0) => ({ x: DM.cx+s*x, z: DM.cz+s*z, y: arena.y+y });
  for (const [x,z,d] of [[16,19,4],[-2,11,3]]) {
    assert(clearSegment(point(x,z-d,1.7), point(x,z+d,1.7)));
    assert(!clearSegment(point(x,z,1), point(x,z,4)));
    const path = nav.route(point(x,z-d), point(x,z+d));
    assert(path.length && path.length <= d*4+1 && path.every(n => n.y < .1));
  }
  const flank = nav.route(point(-29.5,3,3.25), point(-29.5,11,3.5));
  assert(flank.length && flank.length < 20 && flank.every(n => n.y >= 3.25));
}
console.log("Both loading bays, two container tunnels and both roof links clear.");

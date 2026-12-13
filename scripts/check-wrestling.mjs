// DD Arena + wrestling (headless, real game code):
//  the arena fills its city block and the rest of the city is untouched; you can walk in through the gate and up the
//  steps onto the apron; C climbs through the ropes and back, and down to the floor; the ropes keep you in the ring;
//  the lights only run when you're near.
// Exit code 1 on any failure.   npm run check:wrestle
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const S = m["35"], L = m["01"], P = m["05"], K = m["06"], W = m["11"], LL = m["14"], C = m["18"], WR = m["38"];
const { player } = P, keys = K.keys, A = WR.arena;
const { RING } = await import("../src/game/arena-model.js");
const { ui } = await import("../src/game/ctx.js");
let t = 0, bad = 0;
const fail = (msg) => { bad++; console.log("FAIL " + msg); };
const ok = (msg) => console.log("ok   " + msg);
const step = (n = 1) => { for (let i = 0; i < n; i++) { t += 1 / 60; S.step(1 / 60, t); C.pl.hp = 100; W.law.stars = 0; W.law.heat = 0; LL.clearPolice(); } };
const put = (x, y, z, h = 0) => { player.pos.set(x, y, z); player.vel.set(0, 0, 0); player.heading = h; player.air = null; player.down = 0; };
const local = () => ({ x: player.pos.x - A.cx, y: player.pos.y, z: player.pos.z - A.cz });
const walk = (dir, secs) => {   // dir: camera yaw to walk along (0 = +z)
  C.set_camDist(3); C.set_camYaw(dir);
  keys.f = true; step(Math.round(secs * 60)); keys.f = false; step(10);
};
const prompt = () => (ui.promptRef.current.style.opacity === "1" ? ui.promptRef.current.textContent : "");
const press = (code) => WR.arenaKey(code, keys);
step(30);

/* ---- 1. the arena replaces its block's buildings, nothing else changes ---- */
{
  const x0 = L.bx0(WR.ARENA_BLOCK[0]), z0 = L.bx0(WR.ARENA_BLOCK[1]);
  const inBlock = (b) => b.x >= x0 && b.x <= x0 + L.BLOCK && b.z >= z0 && b.z <= z0 + L.BLOCK;
  const ghosts = L.buildings.filter((b) => b.ghost);
  if (!ghosts.length) fail("no buildings were cleared for the arena");
  if (ghosts.some((b) => !inBlock(b))) fail("a building outside the arena block was hidden");
  if (L.buildings.some((b) => inBlock(b) && !b.ghost)) fail("a generated building still stands inside the arena block");
  if (ghosts.some((b) => b.col && !b.col.off)) fail("a hidden building still blocks movement");
  if (L.zoneOf(...WR.ARENA_BLOCK) !== "arena") fail("arena block isn't zoned as the arena");
  if (!bad) ok(`arena block: ${ghosts.length} buildings cleared, ${L.buildings.length - ghosts.length} others untouched`);
}

/* ---- 2. walk in from the street, through the gate and up the steps ---- */
{
  put(A.cx, 0, A.cz - 21, 0);
  walk(0, 4.5);
  const l = local();
  if (Math.abs(l.y - RING.floor) > 0.05) fail(`didn't reach the apron by the steps (y ${l.y.toFixed(2)}, z ${l.z.toFixed(2)})`);
  else if (l.z > -RING.rope + 0.05 || l.z < -RING.apron) fail(`stopped in the wrong place on the apron (z ${l.z.toFixed(2)})`);
  else ok(`walked in through the gate and up the steps onto the apron (z ${l.z.toFixed(2)})`);
  if (!/CLIMB IN/.test(prompt())) fail(`no climb-in prompt on the apron ("${prompt()}")`);
}

/* ---- 3. C climbs in; the ropes keep you inside ---- */
{
  if (!press("KeyC")) fail("C on the apron did nothing");
  step(60);
  if (!WR.inRing(player.pos.x, player.pos.z, player.pos.y)) fail(`C didn't put you in the ring (${JSON.stringify(local())})`);
  else ok("C climbed through the ropes into the ring");
  let out = 0, low = 0;
  for (const dir of [0, 1.2, 2.5, -2.2, Math.PI, -0.7, 0.4, 3.9]) {
    walk(dir, 1.6);
    const l = local();
    if (Math.abs(l.x) > RING.rope || Math.abs(l.z) > RING.rope) out++;
    if (Math.abs(l.y - RING.floor) > 0.05) low++;
  }
  if (out) fail(`walked out through the ropes ${out} times`);
  if (low) fail(`fell off the canvas ${low} times`);
  if (!out && !low) ok("running into every side, the ropes keep you on the canvas");
}

/* ---- 4. C climbs out to the apron, S + C climbs down to the floor ---- */
{
  put(A.cx + 0.5, RING.floor, A.cz + RING.inner - 0.2, 0);
  step(5);
  if (!/CLIMB OUT/.test(prompt())) fail(`no climb-out prompt by the ropes ("${prompt()}")`);
  press("KeyC"); step(60);
  let l = local();
  if (!(l.z > RING.rope && l.z < RING.apron && Math.abs(l.y - RING.floor) < 0.05)) fail(`C didn't put you on the apron (${JSON.stringify(l)})`);
  keys.b = true; press("KeyC"); keys.b = false; step(60);
  l = local();
  if (!(l.z > RING.apron && l.y < 0.05)) fail(`S + C didn't put you on the floor (${JSON.stringify(l)})`);
  else ok("climbed out onto the apron, then down to the floor");
  press("KeyC"); step(70);
  l = local();
  if (Math.abs(l.y - RING.floor) > 0.05) fail(`C from the floor didn't climb onto the apron (${JSON.stringify(l)})`);
  else ok("C from the floor climbs back onto the apron");
}

/* ---- 5. C still looks back away from the ring; lights only run nearby ---- */
{
  put(0, 0, -120, 0); step(60);
  if (press("KeyC")) fail("C was taken by the arena far from the ring");
  step(240);
  if (A.light.intensity > 0.05 || A.cones.visible) fail("arena lights still on across the city");
  put(A.cx, 0, A.cz - 10, 0); step(240);
  if (A.light.intensity < 1) fail("arena lights didn't come on nearby");
  if (!bad) ok("C keeps its normal job elsewhere; the lights switch on only near the arena");
}

console.log(bad ? `\n${bad} problem(s)` : "\nall wrestling checks passed");
process.exit(bad ? 1 : 0);

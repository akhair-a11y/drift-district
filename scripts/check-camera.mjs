// check:camera — the chase camera (stage 13.2), through the real game step:
//  1. driving fast in a straight line the camera holds a steady distance (no jitter, no far trailing lag);
//  2. reversing, it looks back past the car;
//  3. it is never inside the car you drive, even in hard turns;
//  4. on foot with your back to a wall, it is never inside the building, and when you walk away it eases back
//     out (no snap);
//  5. getting into a car, it glides over (no jump).
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const V = m["04"], P = m["05"], Z = m["00"], G = m["21"], L = m["01"];
const S = await import("../src/game/35-step.js");
const IN = await import("../src/game/06-skids-input.js");
let failed = 0;
const fail = (msg) => { failed++; console.error("FAIL:", msg); };
const ok = (msg) => console.log("ok:", msg);
const cam = Z.camera, keys = IN.keys;
let t = 0;
// while driving tests run, traffic near your car is moved well away: a crash into a crossing car is not a camera fault
let clearRoad = false;
const TR = m["07"].traffic;
const frame = () => {
  if (clearRoad) for (const q of TR) if (Math.hypot(q.pos.x - V.ownCar.pos.x, q.pos.z - V.ownCar.pos.z) < 30) q.pos.x += 400;
  t += 1 / 60; S.step(1 / 60, t); G.renderFrame(1 / 60);
};
// Follow every garage descent with the camera uphill, including the point
// at which the ramp rises through the unconstrained medium chase position.
const { DECKS, surfaceY } = await import("../src/game/decks.js");
const { constrainChase } = await import("../src/game/35d-step-camera.js");
let ramps = 0;
for (const d of DECKS) {
  if (d.bridge || d.fn || d.ya >= d.yb || d.alongX) continue;
  ramps++;
  const x = (d.x0 + d.x1)/2, dir = Math.sign(d.to - d.from);
  for (let z = d.from; Math.abs(d.to-z) > 6; z += dir * .25) {
    const focus = {x, z, y:surfaceY(d,x,z)};
    const eye = {x, z:z+dir*6, y:focus.y+1.9};
    constrainChase(focus,eye);
    if (eye.y < surfaceY(d,x,eye.z)+.5) fail("camera inside ramp when descending at " + z);
  }
}
if (L.LANDMARKS?.["5,8"] && ramps < 3) fail("garage ramp coverage missing");
console.log("Checked downhill camera on",ramps,"ramps");
const pl = P.player;
const insideBuilding = (p) => L.nearColliders(p.x, p.z, 0.5).some((c) => p.x > c.x0 && p.x < c.x1 && p.z > c.z0 && p.z < c.z1 && c.h > p.y && c.h > 2);
for (let i = 0; i < 30; i++) frame();

// get into your own car
const car = V.ownCar;
{
  const L2 = m["11"].law; L2.stars = 0; L2.heat = 0;
  const c = Math.cos(car.heading), s = Math.sin(car.heading);
  pl.pos.set(car.pos.x + 3 * c, 0, car.pos.z - 3 * s); pl.seq = { phase: "idle", t: 0 };
  for (let i = 0; i < 20; i++) frame();
  const prev = cam.position.clone(); let worst = 0;
  P.startEnter(car);
  let k = 0;
  while (P.session.mode !== "drive" && k++ < 60 * 25) { car.vel.set(0, 0, 0); frame(); worst = Math.max(worst, cam.position.distanceTo(prev)); prev.copy(cam.position); }
  for (let i = 0; i < 60; i++) { frame(); worst = Math.max(worst, cam.position.distanceTo(prev)); prev.copy(cam.position); }
  if (P.session.mode !== "drive") { fail("never got into the car"); process.exit(1); }
  if (worst > 1.2) fail(`getting in, the camera jumped ${worst.toFixed(2)} m in one frame`);
  else ok(`getting in: the camera glides over (largest step ${worst.toFixed(2)} m per frame)`);
}

// 1. fast and straight (buildings lifted for the run)
const saved = new Map(L.gridMap); L.gridMap.clear();
clearRoad = true;
const hdist = () => Math.hypot(cam.position.x - car.pos.x, cam.position.z - car.pos.z);
{
  car.heading = 0; car.pos.y = 0;
  keys.f = true;
  const d = [];
  for (let i = 0; i < 60 * 6; i++) {
    if (car.pos.z > 1500) car.pos.z -= 3000;   // (stay on the map; the camera is carried along)
    car.vel.set(0, 0, 40); car.heading = 0;
    frame();
    if (i > 120) d.push(hdist());
  }
  keys.f = false;
  const mean = d.reduce((a, b) => a + b, 0) / d.length;
  let jit = 0; for (let i = 1; i < d.length; i++) jit = Math.max(jit, Math.abs(d[i] - d[i - 1]));
  const rest = car.spec.camD;
  if (mean > rest + 5) fail(`at 144 km/h the camera trails ${mean.toFixed(1)} m behind (rest ${rest} m)`);
  else if (jit > 0.05) fail(`at 144 km/h the camera distance jitters by ${jit.toFixed(3)} m per frame (health ${car.health}, wreck ${car.wreck}, pos ${car.pos.x.toFixed(0)},${car.pos.z.toFixed(0)})`);
  else ok(`at 144 km/h the camera holds ${mean.toFixed(1)} m behind (rest ${rest} m), steady to ${jit.toFixed(3)} m per frame`);
}

// Compare the same road at constant speed with speed effects on and off.
{
  const cfg = (await import("../src/game/ctx.js")).ui.cfgRef.current;
  const old = cfg.speedFx;
  function measure(enabled) {
    cfg.speedFx = enabled;
    for (let i = 0; i < 120; i++) {
      car.pos.set(0, 0, 0);
      car.vel.set(0, 0, 32);
      car.heading = 0;
      frame();
    }
    return cam.position.y - car.pos.y;
  }
  const rise = measure(true) - measure(false);
  cfg.speedFx = old;
  if (!(rise > .25 && rise < .5)) fail("speed lift outside bounds " + rise);
  else ok("speed lift " + rise.toFixed(2) + " m, disabled by speed effects toggle");
}

// 2. reversing
{
  // up to 3 tries: traffic or a kerb right behind the car can stop it backing up, which is not the camera's fault
  let vF = 0, ahead = 0;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) { car.pos.x += 30; car.pos.y = 0; }
    car.vel.set(0, 0, 0);
    for (let i = 0; i < 60; i++) { car.vel.set(0, 0, 0); frame(); }
    keys.b = true;
    for (let i = 0; i < 60 * 3; i++) { car.heading = 0; frame(); }
    keys.b = false;
    const fx = Math.sin(car.heading), fz = Math.cos(car.heading);
    const look = IN.camState.look;
    ahead = (look.x - car.pos.x) * fx + (look.z - car.pos.z) * fz;
    vF = car.vel.x * fx + car.vel.z * fz;
    if (vF <= -2) break;
  }
  if (vF > -2) fail(`the car didn't reverse (${vF.toFixed(1)} m/s; mode ${P.session.mode}, veh ${pl.veh === car}, health ${car.health}, wreck ${car.wreck}, pos ${car.pos.x.toFixed(0)},${car.pos.z.toFixed(0)}, stars ${m["11"].law.stars}, pdown ${pl.down}, y ${car.pos.y.toFixed(2)}, keys.b ${keys.b})`);
  else if (ahead > 0) fail(`reversing, the camera still looks ${ahead.toFixed(1)} m ahead of the car`);
  else ok(`reversing at ${(-vF * 3.6).toFixed(0)} km/h the camera looks ${(-ahead).toFixed(1)} m behind the car`);
}

// 3. hard turns and handbrake slides: never inside the car
{
  let worstIn = 0;
  for (let i = 0; i < 60 * 8; i++) {
    keys.f = true; keys.l = i % 180 < 90; keys.r = !keys.l; keys.hb = i % 120 < 30;
    if (Math.hypot(car.pos.x, car.pos.z) > 1200) { car.pos.set(0, 0, 0); }
    frame();
    const lx = cam.position.x - car.pos.x, lz = cam.position.z - car.pos.z;
    const cx = lx * Math.cos(car.heading) - lz * Math.sin(car.heading), cz = lx * Math.sin(car.heading) + lz * Math.cos(car.heading);
    if (Math.abs(cx) < car.halfW && Math.abs(cz) < car.halfL && cam.position.y < car.pos.y + P.vehTop(car)) worstIn++;
  }
  keys.f = keys.l = keys.r = keys.hb = false;
  if (worstIn) fail(`the camera was inside the car in ${worstIn} frames`);
  else ok("hard turns and slides: the camera never goes inside the car");
}
for (const [k, v] of saved) L.gridMap.set(k, v);
clearRoad = false;

// 4. on foot, back to a wall
{
  for (let i = 0; i < 40; i++) { car.vel.set(0, 0, 0); frame(); }
  P.startExit(); let j = 0; while (P.session.mode !== "foot" && j++ < 600) frame();
  car.pos.set(0, 0, 2000); car.vel.set(0, 0, 0);   // park the car out of the way
  // a tall building, and a spot on the pavement 1 m from its north wall, facing north (camera behind = inside)
  const b = L.colliders.find((c) => c.h > 12 && c.x1 - c.x0 > 10 && c.z1 - c.z0 > 10 && !L.nearColliders((c.x0 + c.x1) / 2, c.z1 + 1.2, 0.6).some((o) => o !== c && (c.x0 + c.x1) / 2 > o.x0 - 0.5 && (c.x0 + c.x1) / 2 < o.x1 + 0.5 && c.z1 + 1.2 > o.z0 - 0.5 && c.z1 + 1.2 < o.z1 + 0.5));
  if (!b) fail("no building found to test against");
  else {
    const x = (b.x0 + b.x1) / 2, z = b.z1 + 1.0;
    let inside = 0;
    for (let i = 0; i < 60 * 2; i++) { pl.pos.set(x, 0, z); pl.vel.set(0, 0, 0); pl.heading = 0; IN.set_modeIdx(0); frame(); if (i > 30 && insideBuilding(cam.position)) { inside++; if (process.env.DBG) console.log("in@", i, cam.position.toArray().map((q) => q.toFixed(2)), b.x0, b.x1, b.z0, b.z1, b.h, IN.camState.pos.toArray().map((q) => q.toFixed(2))); } }
    const near = Math.hypot(cam.position.x - pl.pos.x, cam.position.z - pl.pos.z);
    // walk away from the wall: the camera should ease back out
    const steps = []; let prev = near;
    for (let i = 0; i < 60 * 3; i++) { pl.pos.set(x, 0, z + Math.min(12, i * 0.1)); pl.vel.set(0, 0, 0); frame(); const dd = Math.hypot(cam.position.x - pl.pos.x, cam.position.z - pl.pos.z); steps.push(dd - prev); prev = dd; if (insideBuilding(cam.position)) inside++; }
    const far = prev, jump = Math.max(...steps.slice(2));
    if (inside) fail(`the camera was inside a building in ${inside} frames`);
    else if (far < 3) fail(`away from the wall the camera stayed close (${far.toFixed(1)} m)`);
    else if (jump > 0.2) fail(`the camera snapped back out (${jump.toFixed(2)} m in one frame)`);
    else ok(`back to a wall the camera stays out of the building (${near.toFixed(1)} m behind you), then eases back to ${far.toFixed(1)} m (largest step ${jump.toFixed(2)} m)`);
  }
}

if (failed) { console.error(`camera: ${failed} problem(s)`); process.exit(1); }
console.log("camera: all good");
process.exit(0);

// check:cockpit — first-person driving (stage 13.4), through the real game step, in every car you can drive:
//  1. the view starts at your own eyes in the driver's seat, and your own head is hidden (no face in the way);
//  2. nothing is closer to the eye than the camera's near plane in any direction you can look (no clipping
//     through the roof, pillars, headrest or your own body);
//  3. looking ahead you see out through the windscreen, and the dials and the steering wheel are in view;
//  4. the steering wheel turns with the steering (clockwise, as the driver sees it, when you steer right) and the
//     needles move with speed and revs;
//  5. third person again: your head is back.
import { bootGame } from "./headless.mjs";
const TRF = await import("../src/game/07-traffic.js");   // (live binding: the traffic list is made at boot)

const m = await bootGame();
const THREE = await import("three");
const V = m["04"], P = m["05"], Z = m["00"], T = m["07"], L = m["01"];
const SF = await import("../src/game/seat-fit.js");
const S = await import("../src/game/35-step.js");
const IN = await import("../src/game/06-skids-input.js");
const CC = await import("../src/game/18-combat-core.js");
const CAM = await import("../src/game/35d-step-camera.js");
let failed = 0;
const fail = (msg) => { failed++; console.error("FAIL:", msg); };
const ok = (msg) => console.log("ok:", msg);
const cam = Z.camera;
let t = 0;
const calm = () => { const L = m["11"].law; L.stars = 0; L.heat = 0; L.reports.length = 0; m["18"].pl.hp = 100; };
const run = (sec) => { for (let i = 0; i < Math.round(sec * 60); i++) { t += 1 / 60; S.step(1 / 60, t); } };
const fp = (on) => { CC.set_camDist(on ? 3 : 0); IN.set_modeIdx(on ? 1 : 0); IN.set_blendStart(-10); };
run(0.5);
const cars = [["Ayan GT", () => V.ownCar], ["Police Cruiser", () => m["12"].buildPolice()], ["Ambulance", () => V.buildEmergency("ems")],
  ["Fire Truck", () => V.buildEmergency("fire")], ...T.TTYPES.map((ty) => [ty.name, () => V.buildFromTraffic(ty, 0x888888)])];
const ray = new THREE.Raycaster(), dir = new THREE.Vector3(), eye = new THREE.Vector3();
const isGlass = (o, h) => { const mt = Array.isArray(o.material) ? (h ? o.material[h.face.materialIndex] : null) : o.material; return mt && mt.transparent && mt.opacity < 0.95; };
// the near plane in the seat is FP_NEAR; anything in view is within about 60 degrees of where you look, so it is
// cut open only if it is closer than FP_NEAR / cos(60) = 2 * FP_NEAR
const NEAR = CAM.FP_NEAR * 2;
// what a ray hit, in words
const RIG = P.player.rig;
const who = (o, v) => {
  for (const [k, x] of Object.entries(RIG.P)) if (x === o) return "your " + k;
  for (const s of ["partsL", "partsR"]) if (RIG[s]) for (const [k, x] of Object.entries(RIG[s])) if (x === o) return "your " + k;
  for (let p = o; p; p = p.parent) if (p === RIG.g) return "your body";
  if (o === v.interior) return "seats";
  if (v.cockpit && o === v.cockpit.rim) return "steering wheel";
  if (v.cockpit && o === v.cockpit.binn) return "dials";
  if (v.cockpit && v.cockpit.needles.includes(o)) return "needle";
  return (o.material.type || "?") + (o.material === V.cabinMat ? " (dash)" : "") + (isGlass(o) ? " (glass)" : "");
};
// directions you can look in first person: yaw within the mouse-look range round the car, pitch within its limits
const dirs = [];
for (let yi = -12; yi <= 12; yi++) for (let pi = -6; pi <= 6; pi++) dirs.push([(yi / 12) * Math.PI, (pi / 6) * 1.35]);
let n = 0;
for (const [name, make] of cars) {
  const v = make();
  if (v.isBike || v.isHeli || !v.doors) continue;   // bikes and the helicopter keep the simple first-person view
  if (!V.vehicles.includes(v)) V.vehicles.push(v);
  calm(); fp(false);
  P.session.mode = "foot";
  P.player.pos.set(v.pos.x + 3, 0, v.pos.z); P.player.seq = { phase: "idle", t: 0 }; P.player.seat = 0;
  P.startEnter(v);
  let k = 0; while (P.session.mode !== "drive" && k++ < 60 * 25) { v.vel.set(0, 0, 0); if (k % 30 === 0) calm(); run(1 / 60); }
  if (P.session.mode !== "drive") { fail(`${name}: never got in`); continue; }
  n++;
  fp(true); v.vel.set(0, 0, 0); run(0.6);
  const H = P.player.rig.headG;
  if (H.visible) fail(`${name}: your own head is still drawn in first person`);
  CAM.fpEye(eye);
  if (cam.position.distanceTo(eye) > 0.03) fail(`${name}: the first-person camera is ${cam.position.distanceTo(eye).toFixed(2)} m from your eyes`);
  // 2. clipping
  v.body.updateMatrixWorld(true); P.player.rig.g.updateMatrixWorld(true);
  const targets = [];
  v.body.traverse((o) => { if (o.isMesh && o.visible && o !== P.player.rig.label) { for (let p = o; p; p = p.parent) if (!p.visible) return; targets.push(o); } });
  let worst = Infinity, wo = "";
  for (const [yaw, pitch] of dirs) {
    const h = v.heading + yaw;
    dir.set(Math.sin(h) * Math.cos(pitch), -Math.sin(pitch), Math.cos(h) * Math.cos(pitch));
    ray.set(cam.position, dir); ray.near = 0; ray.far = 1;
    const hit = ray.intersectObjects(targets, false)[0];
    if (hit && hit.distance < worst) { worst = hit.distance; wo = `${(yaw * 57.3).toFixed(0)} deg round, ${(pitch * 57.3).toFixed(0)} deg down (${who(hit.object, v)})`; }
  }
  if (worst < NEAR) fail(`${name}: something is ${worst.toFixed(3)} m from the eye looking ${wo}: it would be cut open by the camera`);
  // 3. the view ahead, the dials and the wheel
  // straight ahead (level, and a little down where the road is) nothing but glass for the first 4 m.
  // (The glass is drawn one-sided, facing out; for this look count it from inside too, to know where the cabin ends.)
  const sides = new Map();
  for (const o of targets) for (const mt of [].concat(o.material)) if (mt.transparent && !sides.has(mt)) { sides.set(mt, mt.side); mt.side = THREE.DoubleSide; }
  let ahead = null;
  for (const pc of [0, 0.06]) {
    dir.set(Math.sin(v.heading) * Math.cos(pc), -Math.sin(pc), Math.cos(v.heading) * Math.cos(pc));
    ray.set(cam.position, dir); ray.far = 4;
    const hits = ray.intersectObjects(targets, false), g = hits.find((h) => isGlass(h.object, h));
    // anything inside the cabin in the way is a fault; past the windscreen it's your own bonnet, which may show low down
    const hit = hits.find((h) => !isGlass(h.object, h) && (!g || h.distance < g.distance));
    if (hit) { fail(`${name}: looking ahead${pc ? " at the road" : ""}, ${who(hit.object, v)} blocks the view ${hit.distance.toFixed(2)} m away`); ahead = hit; }
    if (!g) fail(`${name}: looking ahead${pc ? " at the road" : ""} there is no windscreen`);
  }
  for (const [mt, sd] of sides) mt.side = sd;
  const ck = v.cockpit;
  if (!ck) { fail(`${name}: no cockpit (turning wheel, dials) in your own car`); continue; }
  const seen = [];
  for (const nd of ck.needles) {
    nd.updateWorldMatrix(true, false);
    const c = new THREE.Vector3(0, 0.005, 0).applyMatrix4(nd.matrixWorld);
    ray.set(cam.position, dir.copy(c).sub(cam.position).normalize()); ray.far = c.distanceTo(cam.position) + 0.02;
    const hit = ray.intersectObjects(targets, false)[0];
    const vis = !hit || hit.object === nd || hit.distance > c.distanceTo(cam.position) - 0.02;
    if (!vis && process.env.DBG) console.log("   dial blocked by", who(hit.object, v), hit.distance.toFixed(3), "of", c.distanceTo(cam.position).toFixed(3));
    seen.push(vis);
  }
  if (!seen.every(Boolean)) fail(`${name}: a dial is hidden from the driver (${seen.join(",")})`);
  // 4. the wheel turns and the needles move
  const keys = IN.keys;
  keys.r = true; run(0.5); const rR = ck.rim.rotation.z, sR = v.steer; keys.r = false; run(0.6);
  // clockwise as the driver sees it: the top of the rim moves to the driver's right
  ck.rim.updateWorldMatrix(true, false);
  const top = new THREE.Vector3(0, 0.165, 0).applyMatrix4(ck.rim.matrixWorld).sub(ck.rim.getWorldPosition(new THREE.Vector3()));
  const rightV = new THREE.Vector3(-Math.cos(v.heading), 0, Math.sin(v.heading));   // the driver's right (facing +z, right is -x)
  keys.r = true; run(0.5);
  ck.rim.updateWorldMatrix(true, false);
  const top2 = new THREE.Vector3(0, 0.165, 0).applyMatrix4(ck.rim.matrixWorld).sub(ck.rim.getWorldPosition(new THREE.Vector3()));
  keys.r = false;
  const moved = top2.clone().sub(top).dot(rightV);
  if (Math.abs(rR) < 0.5) fail(`${name}: steering right turns the wheel only ${rR.toFixed(2)} rad (steer ${sR.toFixed(2)})`);
  else if (moved <= 0) fail(`${name}: steering right turns the wheel the wrong way (top of the rim moves ${moved.toFixed(3)} m to the driver's right)`);
  // the cockpit stays inside the car
  {
    const pts = [], wp = new THREE.Vector3(), inv = new THREE.Matrix4().copy(v.body.matrixWorld).invert();
    for (const o of [ck.rim, ck.binn]) { o.updateWorldMatrix(true, false); const a = o.geometry.attributes.position; for (let i = 0; i < a.count; i++) pts.push(wp.fromBufferAttribute(a, i).applyMatrix4(o.matrixWorld).applyMatrix4(inv).clone()); }
    const out = SF.pointsOutside(v, pts);
    if (out.length) fail(`${name}: ${out.length} points of the steering wheel or dials stick out of the car` + (process.env.DBG ? ` e.g. ${out.slice(0, 4).map((p) => p.toArray().map((x) => x.toFixed(2)).join(",")).join(" ")}; wheel at ${ck.wheel.position.toArray().map((x) => x.toFixed(2)).join(",")}, eye lift ${ck.eyeDy.toFixed(2)}` : ""));
  }
  if (cam.near !== CAM.FP_NEAR) fail(`${name}: the near plane is ${cam.near} in first person`);
  const saved = new Map(L.gridMap); L.gridMap.clear();   // buildings lifted for the speed run
  v.vel.set(0, 0, 0); run(1);
  const n0 = ck.needles[0].rotation.z, r0 = ck.needles[1].rotation.z;
  const half = v.spec.maxSpd * 0.5;
  let vsum = 0;
  for (let i = 0; i < 90; i++) {   // half its top speed (the needle reads the speed after each step; average the last few)
    for (const q of TRF.traffic) if (Math.hypot(q.pos.x - v.pos.x, q.pos.z - v.pos.z) < 30) q.pos.x += 400;   // a crossing car isn't a needle fault
    // nor is a car left on the street by an earlier test (cars taken from traffic stay where they stopped)
    for (const q of V.vehicles) if (q !== v && Math.hypot(q.pos.x - v.pos.x, q.pos.z - v.pos.z) < 30) q.pos.x += 400;
    v.vel.set(Math.sin(v.heading) * half, 0, Math.cos(v.heading) * half); run(1 / 60);
    if (i >= 70) vsum += Math.abs(v.vel.x * Math.sin(v.heading) + v.vel.z * Math.cos(v.heading));
  }
  const n1 = ck.needles[0].rotation.z, r1 = ck.needles[1].rotation.z;
  const vF = vsum / 20;
  const want = -2.36 + 4.72 * Math.min(1, vF / (v.spec.maxSpd * 1.15));   // the dial reads to 115% of top speed
  if (vF < half * 0.3) fail(`${name}: couldn't get it moving for the needle test (${(vF * 3.6).toFixed(0)} km/h)`);
  else if (Math.abs(n1 - want) > 0.2) fail(`${name}: at ${(vF * 3.6).toFixed(0)} km/h the speed needle reads ${n1.toFixed(2)} rad (should be about ${want.toFixed(2)})`);
  if (r1 < -2.36 + 1) fail(`${name}: at half its top speed the rev needle reads only ${r1.toFixed(2)} rad`);
  v.vel.set(0, 0, 0);
  for (const [k2, x] of saved) L.gridMap.set(k2, x);
  // 5. back to third person
  fp(false); run(0.2);
  if (!H.visible) fail(`${name}: your head stays hidden after leaving first person`);
  // the near plane eases back up (cam-near.js rises gently so the ground never flickers): give it up to 3 s
  // (third person it may sit above 0.1 m: it rises with the camera's height, see cam-near.js and check:flicker)
  for (let t = 0; cam.near < 0.0995 && t < 3; t += 0.1) run(0.1);
  if (cam.near < 0.0995) fail(`${name}: the near plane stays at ${cam.near} after first person`);
  if ((v.winBacks || []).some((b) => !b.visible)) fail(`${name}: window backings stay hidden after first person`);
  console.log(`  ${name}: nearest thing ${worst.toFixed(2)} m from the eye (${wo}); view ahead ${ahead ? "blocked" : "clear"}; wheel ${rR.toFixed(2)} rad at full right; speed needle ${n0.toFixed(2)} -> ${n1.toFixed(2)}, revs ${r0.toFixed(2)} -> ${r1.toFixed(2)}`);
  P.startExit(); k = 0; while (P.session.mode !== "foot" && k++ < 60 * 10) run(1 / 60);
}
if (n < 5) fail(`only ${n} cars tried`);
if (failed) { console.error(`cockpit: ${failed} problem(s)`); process.exit(1); }
console.log(`cockpit: all good (${n} cars)`);
process.exit(0);

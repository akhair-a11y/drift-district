// check:cockpit — first-person driving (stage 13.4), through the real game step, in every car you can drive:
//  1. the view starts at your own eyes in the driver's seat, and your own head is hidden (no face in the way);
//  2. nothing is closer to the eye than the camera's near plane in any direction you can look (no clipping
//     through the roof, pillars, headrest or your own body);
//  3. looking ahead you see out through the windscreen, and the dials and the steering wheel are in view;
//  4. the steering wheel turns with the steering (clockwise, as the driver sees it, when you steer right) and the
//     needles move with speed and revs;
//  5. third person again: your head is back;
//  6. the central view cone (about 18 degrees either side of straight ahead, from just under the horizon to 10
//     degrees above it) is clear of anything car-shaped: only glass, then the world (the wheel and dials sit below
//     it). In both Ayan GT bodies (NEW and CLASSIC), every car, and on a bike and flying a helicopter.
//  7. (Dec 15, "pov glitch") your own body never fills the view: no dark copy of a person is made for the cabin's inside
//     (a copy of a skinned BASE body was drawn standing round the driver's eyes), and from the eyes the middle of the
//     view is clear of your body and clothes, in every BASE body (him and her, every build), in a tee, hoodie and
//     jacket, at the wheel, on a bike, in a helicopter and with a friend in the seat beside you.
// The whole check runs with the character model DD_CHAR (new, the default; classic; base): check:cockpit runs it with
// new and with base.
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
const ownHome = V.ownCar.pos.clone(), ownYaw = V.ownCar.heading;   // (where your car starts: dry ground, see part 7b)
// Settings > Graphics > Character model (35-step.js switches every person to it)
const UI = (await import("../src/game/ctx.js")).ui, BB = await import("../src/game/base-body.js");
const CHAR = process.env.DD_CHAR || "new";
UI.cfgRef.current.charModel = CHAR;
if (CHAR === "base") { BB.setBaseBodies(true); await BB.baseReady(); }
run(0.2);
if (CHAR === "base" && !(P.player.rig.base && P.player.rig.base.mesh.visible)) fail("DD_CHAR=base, but your BASE body isn't showing");
console.log(`character model: ${CHAR}`);
// a skinned body's ray test starts from its standing bounds, which a seated body can leave: give it room to be found
const roomy = (rig) => rig.g.traverse((o) => { if (o.isSkinnedMesh) o.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 50); });
const { setGTMode } = await import("../src/game/car-model.js");
const cars = [["Ayan GT", () => { setGTMode(V.ownCar, "new"); return V.ownCar; }], ["Ayan GT classic", () => { setGTMode(V.ownCar, "classic"); return V.ownCar; }], ["Police Cruiser", () => m["12"].buildPolice()], ["Ambulance", () => V.buildEmergency("ems")],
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
// 6. the central view cone: rays from the eye, in the car's own frame (yaw round, pitch up from level). Anything
// that isn't glass, met before the glass (or within CONE_FAR when there is none, as on a bike), is car-shaped
// clutter in the middle of the view. The steering wheel and dials are allowed: they sit low, below the cone.
const CONE_FAR = 2.5;
function coneBlock(v, targets, half = 18) {
  const sides = new Map();
  for (const o of targets) for (const mt of [].concat(o.material)) if (mt.transparent && !sides.has(mt)) { sides.set(mt, mt.side); mt.side = THREE.DoubleSide; }
  const ckp = v.cockpit ? [v.cockpit.rim, v.cockpit.binn, ...v.cockpit.needles] : [];
  let bad = null, rays = 0;
  for (let yd = -half; yd <= half + 0.01; yd += half / 4) for (let pd = -3; pd <= 10; pd += 2.6) {
    const h = v.heading + yd / 57.3, pc = pd / 57.3;
    dir.set(Math.sin(h) * Math.cos(pc), Math.sin(pc), Math.cos(h) * Math.cos(pc));
    ray.set(cam.position, dir); ray.near = 0; ray.far = CONE_FAR + 3; rays++;
    const hits = ray.intersectObjects(targets, false).filter((x) => !ckp.includes(x.object));
    const g = hits.find((x) => isGlass(x.object, x));
    const hit = hits.find((x) => !isGlass(x.object, x) && (g ? x.distance < g.distance : x.distance < CONE_FAR));
    if (hit && (!bad || hit.distance < bad.d)) bad = { d: hit.distance, at: `${yd.toFixed(0)} deg round, ${pd.toFixed(0)} deg up (${who(hit.object, v)})` };
  }
  for (const [mt, sd] of sides) mt.side = sd;
  return { bad, rays };
}
// 6c. under the cone, where the road is: looking 4 to 24 degrees down, up to 25 degrees either side, how much of
// the view is taken by the cabin (dash, trim, pillars) in front of the glass, not counting the wheel and dials
function lowShare(v, targets) {
  const sides = new Map();
  for (const o of targets) for (const mt of [].concat(o.material)) if (mt.transparent && !sides.has(mt)) { sides.set(mt, mt.side); mt.side = THREE.DoubleSide; }
  const ckp = v.cockpit ? [v.cockpit.rim, v.cockpit.binn, ...v.cockpit.needles] : [];
  let inCab = 0, rays = 0;
  for (let yd = -25; yd <= 25.01; yd += 5) for (let pd = -4; pd >= -24.01; pd -= 2.5) {
    const h = v.heading + yd / 57.3, pc = pd / 57.3;
    dir.set(Math.sin(h) * Math.cos(pc), Math.sin(pc), Math.cos(h) * Math.cos(pc));
    ray.set(cam.position, dir); ray.near = 0; ray.far = 6; rays++;
    const hits = ray.intersectObjects(targets, false);
    const first = hits.find((x) => !isGlass(x.object, x));
    const g = hits.find((x) => isGlass(x.object, x));
    if (first && !ckp.includes(first.object) && (!g || first.distance < g.distance)) inCab++;
  }
  // and straight ahead, the highest the cabin rises: the first pitch, going down from level, that meets it
  let top = -90;
  for (const yd of [-8, 0, 8]) for (let pd = 0; pd >= -40; pd -= 0.5) {
    const h = v.heading + yd / 57.3, pc = pd / 57.3;
    dir.set(Math.sin(h) * Math.cos(pc), Math.sin(pc), Math.cos(h) * Math.cos(pc));
    ray.set(cam.position, dir); ray.near = 0; ray.far = 6;
    const hits = ray.intersectObjects(targets, false);
    const first = hits.find((x) => !isGlass(x.object, x)), g = hits.find((x) => isGlass(x.object, x));
    if (first && !ckp.includes(first.object) && (!g || first.distance < g.distance)) { top = Math.max(top, pd); break; }
  }
  let topW = -90;   // the top of the wheel and dials, straight ahead
  for (let pd = 0; pd >= -40; pd -= 0.5) {
    const pc = pd / 57.3;
    dir.set(Math.sin(v.heading) * Math.cos(pc), Math.sin(pc), Math.cos(v.heading) * Math.cos(pc));
    ray.set(cam.position, dir); ray.near = 0; ray.far = 2;
    if (ray.intersectObjects(ckp, false).length) { topW = pd; break; }
  }
  for (const [mt, sd] of sides) mt.side = sd;
  return { share: inCab / rays, top, topW };
}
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
  fp(true); v.vel.set(0, 0, 0); run(0.6); roomy(P.player.rig);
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
  { const { bad } = coneBlock(v, targets); if (bad) fail(`${name}: in the middle of the first-person view, ${bad.d.toFixed(2)} m away looking ${bad.at}`); }
  // 6c. the dash and the wheel sit low: you look almost level, along the road, and straight ahead the cabin starts
  // well below that, the wheel's top a little higher (it was the wheel and the dash in the middle of the view)
  const low = lowShare(v, targets);
  const look = Math.asin(new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion).y) * 57.3;
  if (look > 0.5 || look < -3) fail(`${name}: first person looks ${(-look).toFixed(1)} deg down (should be almost level)`);
  if (low.top > -10) fail(`${name}: straight ahead the dash rises to ${low.top} deg, into the middle of the view`);
  if (low.topW > -6) fail(`${name}: straight ahead the steering wheel's top is at ${low.topW} deg, into the middle of the view`);
  // 6d. from inside, the cabin is closed: looking steeply down (at the floor, the doors, the sills) you see the car,
  // not the road through it (its body is drawn facing out, so from inside it used to vanish). Shaped cars with a
  // glasshouse (the ones fpInner lines); a boxy cab or a one-box van still shows the road low through its nose.
  if (v.form && !v.oneBox) {
    let open = 0, tot = 0;
    const all = [];
    v.group.traverse((o) => { if (o.isMesh && o.visible && o !== P.player.rig.label) { for (let p = o; p; p = p.parent) if (!p.visible) return; all.push(o); } });
    P.player.rig.g.traverse((o) => { if (o.isMesh && o.visible) { for (let p = o; p; p = p.parent) if (!p.visible) return; all.push(o); } });
    // (looking out through a window is fine: count the glass from inside too, as it is one-sided)
    const sides = new Map();
    for (const o of all) for (const mt of [].concat(o.material)) if (mt.transparent && !sides.has(mt)) { sides.set(mt, mt.side); mt.side = THREE.DoubleSide; }
    for (let yd = -150; yd <= 150; yd += 15) for (const pd of [-30, -40, -50, -62, -75]) {
      const h = v.heading + yd / 57.3, pc = pd / 57.3;
      dir.set(Math.sin(h) * Math.cos(pc), Math.sin(pc), Math.cos(h) * Math.cos(pc));
      ray.set(cam.position, dir); ray.near = 0; ray.far = 3; tot++;
      if (!ray.intersectObjects(all, false).length) { open++; if (process.env.DBG) console.log("   open", yd, pd); }
    }
    for (const [mt, sd] of sides) mt.side = sd;
    if (open) fail(`${name}: looking down inside the car, ${open} of ${tot} looks see straight through it to the road`);
  }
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
// 6b. on a bike and flying the helicopter: first person from your own eyes, your head hidden, the middle clear
const rides = [["Helicopter", () => V.buildHeli(0x3a6ea5)], ...T.TTYPES.filter((ty) => ty.bike).map((ty) => [ty.name, () => V.buildFromTraffic(ty, 0x888888)])];
let nr = 0;
for (const [name, make] of rides) {
  const v = make();
  if (!V.vehicles.includes(v)) V.vehicles.push(v);
  calm(); fp(false);
  P.session.mode = "foot";
  P.player.pos.set(v.pos.x + 3, 0, v.pos.z); P.player.seq = { phase: "idle", t: 0 }; P.player.seat = 0;
  P.startEnter(v);
  let k = 0; while (P.session.mode !== "drive" && k++ < 60 * 25) { v.vel.set(0, 0, 0); if (k % 30 === 0) calm(); run(1 / 60); }
  if (P.session.mode !== "drive" || P.player.veh !== v) { fail(`${name}: never got on`); continue; }
  nr++;
  fp(true);
  for (let i = 0; i < 36; i++) { for (const q of TRF.traffic) if (Math.hypot(q.pos.x - v.pos.x, q.pos.z - v.pos.z) < 30) q.pos.x += 400; v.vel.set(0, 0, 0); calm(); run(1 / 60); }
  if (P.player.rig.headG.visible) fail(`${name}: your own head is still drawn in first person`);
  CAM.fpEye(eye);
  if (cam.position.distanceTo(eye) > 0.05) fail(`${name}: the first-person camera is ${cam.position.distanceTo(eye).toFixed(2)} m from your eyes`);
  v.group.updateMatrixWorld(true); P.player.rig.g.updateMatrixWorld(true); roomy(P.player.rig);
  const targets = [];
  const add = (o) => { if (o.isMesh && o.visible && o !== P.player.rig.label) { for (let p = o; p; p = p.parent) if (!p.visible) return; targets.push(o); } };
  v.group.traverse(add); P.player.rig.g.traverse(add);
  // the helicopter's canopy has a centre frame bar (part of its design) running down the middle of the bubble; from
  // the pilot's seat, 0.42 m to the side of it, it sits about 18 degrees off the line of sight, so its cone is 15
  const { bad } = coneBlock(v, targets, v.isHeli ? 15 : 18);
  if (bad) fail(`${name}: in the middle of the first-person view, ${bad.d.toFixed(2)} m away looking ${bad.at}`);
  fp(false); run(0.2);
  if (!P.player.rig.headG.visible) fail(`${name}: your head stays hidden after leaving first person`);
  console.log(`  ${name}: first person from your eyes, middle of the view ${bad ? "blocked" : "clear"}`);
  P.startExit(); k = 0; while (P.session.mode !== "foot" && k++ < 60 * 10) run(1 / 60);
}
if (nr < 2) fail(`only ${nr} bikes / helicopters tried`);

// 7. your own body never fills the view, in every BASE body, build and top (and the model DD_CHAR picked)
{
  // every drawn triangle of your body and clothes, where it is now (skinned meshes bent by their bones), skipping the
  // ones folded to nothing (your head in first person): its corners, world space
  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _ab = new THREE.Vector3(), _ac = new THREE.Vector3();
  const bodyPoints = (root) => {
    root.updateMatrixWorld(true);
    const pts = [];
    root.traverse((o) => {
      if (!o.isMesh || !o.visible) return;
      for (let p = o; p; p = p.parent) if (!p.visible) return;
      const mats = [].concat(o.material);
      if (mats.every((q) => q.visible === false)) return;
      const pos = o.geometry.attributes.position; if (!pos) return;
      if (o.isSkinnedMesh) o.skeleton.update();
      const at = (i, out) => { out.fromBufferAttribute(pos, i); if (o.isSkinnedMesh) o.boneTransform(i, out); return out.applyMatrix4(o.matrixWorld); };
      const idx = o.geometry.index, n = idx ? idx.count : pos.count;
      const groups = o.geometry.groups.length ? o.geometry.groups : [{ start: 0, count: n, materialIndex: 0 }];
      const cache = new Map(), get = (i) => { let v = cache.get(i); if (!v) { v = at(i, new THREE.Vector3()); cache.set(i, v); } return v; };
      for (const gr of groups) {
        const mt = mats[gr.materialIndex] || mats[0];
        if (!mt || mt.visible === false) continue;
        for (let t = gr.start; t + 2 < Math.min(n, gr.start + gr.count); t += 3) {
          const ia = idx ? idx.getX(t) : t, ib = idx ? idx.getX(t + 1) : t + 1, ic = idx ? idx.getX(t + 2) : t + 2;
          _a.copy(get(ia)); _b.copy(get(ib)); _c.copy(get(ic));
          if (_ab.subVectors(_b, _a).cross(_ac.subVectors(_c, _a)).lengthSq() < 1e-12) continue;   // folded away
          pts.push(get(ia), get(ib), get(ic));
        }
      }
    });
    return pts;
  };
  // from the eyes: what of your body is within 1 m in the middle of the view (30 degrees either side, 12 down to
  // 10 up; your arms reach down to the wheel, below it), and the nearest any of it ahead of your eyes comes (the near
  // plane would cut it open)
  const look = (v, rig) => {
    const pts = bodyPoints(rig.g), e = cam.position, f = new THREE.Vector3(Math.sin(v.heading), 0, Math.cos(v.heading)), r = new THREE.Vector3(f.z, 0, -f.x);
    let inMid = 0, near = 9, mid = null;
    const d = new THREE.Vector3();
    for (const p of pts) {
      d.subVectors(p, e); const L = d.length();
      const fw = d.dot(f); if (fw <= 0) continue;   // (behind your eyes is your neck, round the folded head)
      near = Math.min(near, L);
      if (L > 1) continue;
      const yd = Math.atan2(d.dot(r), fw) * 57.3, pd = Math.atan2(d.y, Math.hypot(fw, d.dot(r))) * 57.3;
      if (Math.abs(yd) <= 30 && pd >= -12 && pd <= 10) { inMid++; if (!mid || L < mid.d) mid = { d: L, at: `${yd.toFixed(0)} deg round, ${pd.toFixed(0)} deg up` }; }
    }
    return { inMid, near, mid, n: pts.length };
  };
  const copies = (root) => { let c = 0; root.traverse((o) => { if (o.userData.fpInner) c++; }); return c; };
  const drive = (v) => {
    if (!V.vehicles.includes(v)) V.vehicles.push(v);
    calm(); fp(false); P.session.mode = "foot";
    P.player.pos.set(v.pos.x + 3, 0, v.pos.z); P.player.seq = { phase: "idle", t: 0 }; P.player.seat = 0;
    P.startEnter(v);
    let k = 0; while (P.session.mode !== "drive" && k++ < 60 * 25) { v.vel.set(0, 0, 0); if (k % 30 === 0) calm(); run(1 / 60); }
    return P.session.mode === "drive" && P.player.veh === v;
  };
  const out = () => { fp(false); P.startExit(); let k = 0; while (P.session.mode !== "foot" && k++ < 60 * 10) run(1 / 60); };
  const report = (what, L) => {
    if (L.inMid) fail(`${what}: ${L.inMid} points of your own body are in the middle of the first-person view, the nearest ${L.mid.d.toFixed(2)} m away looking ${L.mid.at}`);
    if (L.near < NEAR) fail(`${what}: your own body comes ${L.near.toFixed(3)} m from your eyes: the camera would cut it open`);
  };
  // a. a friend in the passenger seat when first person lines the cabin: neither of you is copied
  {
    const v = V.buildFromTraffic(T.TTYPES.find((ty) => ty.name === "sedan"), 0x888888);
    const friend = P.makeHuman({ skin: 0x8d5a3b, hair: 0x111522, top: 0x224466, bottom: 0x333333, shoe: 0x111111 });
    if (drive(v)) {
      v.body.add(friend.g); friend.g.position.set(-0.42, 0.3, 0.1);
      fp(true); run(0.4);
      if (!v.fpInner || !v.fpInner.length) fail("sedan: first person didn't line the cabin, so the friend test means nothing");
      const c = copies(P.player.rig.g) + copies(friend.g);
      if (c) fail(`first person made ${c} dark copies of the people in the car (you or your friend): a copy is drawn unbent, round your eyes`);
      report(`sedan (${CHAR}) with a friend beside you`, look(v, P.player.rig));
      v.body.remove(friend.g); out();
    } else fail("sedan: never got in");
  }
  // b. every BASE body and build, in a tee, hoodie and jacket: at the wheel of three cars, on a bike, in a helicopter
  const UIc = UI.cfgRef.current, was = UIc.charModel, look0 = { ...UI.lookRef.current };
  UIc.charModel = "base"; BB.setBaseBodies(true); await BB.baseReady(); run(0.2);
  // (stage 28: the earlier parts drive your car about, and it can end up in the sea at the east edge; put it back home)
  V.ownCar.pos.copy(ownHome); V.ownCar.vel.set(0, 0, 0); V.ownCar.heading = ownYaw;
  const rides7 = [["Ayan GT", () => V.ownCar], ["sedan", () => V.buildFromTraffic(T.TTYPES.find((ty) => ty.name === "sedan"), 0x888888)],
    ["bus", () => V.buildFromTraffic(T.TTYPES.find((ty) => ty.name === "bus"), 0x888888)], ["Helicopter", () => V.buildHeli(0x3a6ea5)],
    ["bike", () => V.buildFromTraffic(T.TTYPES.find((ty) => ty.bike), 0x888888)]];
  let tried = 0, nearest = 9;
  for (const [name, make] of rides7) {
    const v = make();
    if (!drive(v)) { fail(`${name}: never got in (BASE body)`); continue; }
    fp(true); run(0.4);
    for (const g of ["m", "f"]) for (const b of BB.BASE_BUILDS) for (const top of ["tee", "hoodie", "jacket"]) {
      P.applyLook(P.player.rig, { ...look0, gender: g, build: b, topType: top, hat: "none" });
      for (let i = 0; i < 4; i++) { v.vel.set(0, 0, 0); calm(); run(1 / 60); }
      tried++;
      const rig = P.player.rig;
      if (!(rig.base && rig.base.mesh.visible)) { fail(`${name} ${g}_${b}: the BASE body isn't showing`); continue; }
      if (copies(rig.g)) fail(`${name} ${g}_${b} ${top}: first person made a dark copy of your body`);
      CAM.fpEye(eye);
      if (cam.position.distanceTo(eye) > 0.05) fail(`${name} ${g}_${b} ${top}: the camera is ${cam.position.distanceTo(eye).toFixed(2)} m from your eyes`);
      const L = look(v, rig);
      if (process.env.DBG) console.log(`   ${name} ${g}_${b} ${top}: ${L.n} points, ${L.inMid} in the middle, nearest ${L.near.toFixed(3)}`);
      report(`${name} ${g}_${b} ${top}`, L); nearest = Math.min(nearest, L.near);
    }
    out();
    P.applyLook(P.player.rig, look0); run(0.1);
    if (P.player.rig.headG.scale.x !== 1) fail(`${name}: after first person your head stays folded away`);
  }
  UIc.charModel = was; run(0.2);
  if (tried < 100) fail(`only ${tried} BASE bodies tried in first person`);
  ok(`your own body stays out of the first-person view: ${tried} BASE bodies, builds and tops in 5 rides (nearest ${nearest.toFixed(2)} m), and with a friend in the car`);
}
if (failed) { console.error(`cockpit: ${failed} problem(s)`); process.exit(1); }
console.log(`cockpit: all good (${n} cars)`);
process.exit(0);

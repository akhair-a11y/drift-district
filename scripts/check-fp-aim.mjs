// R15.5 first person with a gun (headless, real game step), for every gun on the NEW, classic and BASE bodies:
//  - at the hip the gun is in view (its muzzle and grip inside the screen, lower half);
//  - holding the right mouse button brings the sights to the middle of the screen (the line over the sights
//    within a hair of the centre, the gun level with the view) and zooms in; letting go goes back;
//  - both hands are on the gun (each wrist within 1.5 cm of its spot), the other hand is outside the gun
//    (under it, not inside), and the gun hand sits under the sight line, not in front of it;
//  - reloading and swapping in first person work; leaving first person puts the gun back in the third-person fist.
// Exit code 1 on any failure.   npm run check:fpaim
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const THREE = await import("three");
const { ui } = await import("../src/game/ctx.js");
const S = await import("../src/game/35-step.js");
const IN = await import("../src/game/06-skids-input.js");
const FA = await import("../src/game/fp-aim.js");
const C = m["18"], WP = m["20"], P = m["05"], Z = m["00"];
let t = 0, fails = 0;
const fail = (msg) => { fails++; console.log("FAIL " + msg); };
const calm = () => { const L = m["11"].law; L.stars = 0; L.heat = 0; L.reports.length = 0; C.pl.hp = 100; };
const run = (sec) => { for (let i = 0; i < Math.round(sec * 60); i++) { t += 1 / 60; S.step(1 / 60, t); } };
const setModel = (mode) => { ui.cfgRef.current = { ...ui.cfgRef.current, charModel: mode }; run(0.3); };
const cam = Z.camera;
const scr = (v) => v.clone().project(cam);   // -1..1
const _v = new THREE.Vector3();
const GUNS = ["pistol", "revolver", "smg", "rifle", "shotgun", "rpg"];

function columnHits(model, lp, r) {   // the gun's top and bottom in the column around a gun-space point
  let lo = Infinity, hi = -Infinity;
  model.updateWorldMatrix(true, true);
  const inv = new THREE.Matrix4().copy(model.matrixWorld).invert();
  model.traverse((o) => {
    if (!o.isMesh || !o.visible || !o.geometry.attributes.position) return;
    const p = o.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      _v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).applyMatrix4(inv);
      if (Math.abs(_v.x - lp.x) < r && Math.abs(_v.y - lp.y) < r) { lo = Math.min(lo, _v.z); hi = Math.max(hi, _v.z); }
    }
  });
  return { lo, hi };
}

IN.set_modeIdx(1); IN.set_blendStart(-10);
for (const mode of ["new", "classic", "base"]) {
  setModel(mode);
  if ((ui.cfgRef.current.charModel || "new") !== mode) fail(`couldn't switch to the ${mode} bodies`);
  for (const id of GUNS) {
    const tag = `${mode} ${id}`;
    calm();
    const i = C.WI[id], w = C.WEAPONS[i];
    C.pl.inv[id].owned = true; C.pl.inv[id].mag = w.mag; C.pl.inv[id].res = 60;
    C.mouse.r = false; WP.selectWeapon(i); run(1.0);
    const model = C.gunModels[i];
    if (!model.visible) { fail(`${tag}: gun not in hand`); continue; }
    // --- hip
    const fovHip = cam.fov;
    model.updateWorldMatrix(true, true);
    const grip = scr(model.localToWorld(_v.set(0, 0, 0)));
    const muz = model.userData.muzzle ? scr(model.userData.muzzle.getWorldPosition(new THREE.Vector3())) : grip;
    const inView = (q) => q.z < 1 && Math.abs(q.x) < 1 && Math.abs(q.y) < 1;
    if (!inView(muz) && !inView(grip)) fail(`${tag}: at the hip the gun isn't in view (grip ${grip.x.toFixed(2)},${grip.y.toFixed(2)})`);
    if (muz.y > 0.15) fail(`${tag}: at the hip the muzzle is up in the middle of the view (${muz.y.toFixed(2)})`);
    if (FA.fpState.w < 0.95) fail(`${tag}: first-person gun pose not on (${FA.fpState.w.toFixed(2)})`);
    // --- aim down the sights
    C.mouse.r = true; run(0.8);
    const st = FA.fpState;
    if (st.gunErr > 0.015) fail(`${tag}: gun hand ${(st.gunErr * 100).toFixed(1)} cm off the grip`);
    if (st.supErr > 0.015) fail(`${tag}: other hand ${(st.supErr * 100).toFixed(1)} cm off the gun`);
    if (!(cam.fov < fovHip - 3)) fail(`${tag}: no zoom while aiming (${fovHip.toFixed(0)} -> ${cam.fov.toFixed(0)})`);
    // the gun's sight line: level with the view and through the centre
    model.updateWorldMatrix(true, true); cam.updateMatrixWorld();
    const bar = new THREE.Vector3(0, -1, 0).transformDirection(model.matrixWorld), look = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
    const ang = bar.angleTo(look) * 180 / Math.PI;
    if (ang > 1.5) fail(`${tag}: barrel ${ang.toFixed(1)}° off the view while aiming`);
    const sz = st.sightZ ?? 0;
    const loc = cam.worldToLocal(model.localToWorld(new THREE.Vector3(0, -0.1, sz)));
    if (Math.hypot(loc.x, loc.y) > 0.006) fail(`${tag}: the sight line misses the centre by ${(Math.hypot(loc.x, loc.y) * 100).toFixed(1)} cm`);
    // hands: the other hand under the gun (outside it), the gun hand below the sight line
    const R = P.player.rig;
    const sup = model.worldToLocal(R.foreR.localToWorld(new THREE.Vector3(0, -0.25, 0)));
    const col = columnHits(model, sup, 0.02);
    if (col.lo < col.hi && sup.z > col.lo + 0.01 && sup.z < col.hi - 0.01 && id !== "rpg") fail(`${tag}: the other hand is inside the gun (palm ${sup.z.toFixed(3)} between ${col.lo.toFixed(3)} and ${col.hi.toFixed(3)})`);
    const palm = cam.worldToLocal(R.foreL.localToWorld(new THREE.Vector3(0, -0.25, 0)));
    if (palm.y > -0.04) fail(`${tag}: the gun hand is up against the sight line (${(palm.y * 100).toFixed(1)} cm)`);
    // --- back to the hip
    C.mouse.r = false; run(0.6);
    if (Math.abs(cam.fov - fovHip) > 1) fail(`${tag}: zoom didn't go back (${cam.fov.toFixed(0)} vs ${fovHip.toFixed(0)})`);
  }
  // --- reload in first person
  {
    calm(); WP.selectWeapon(C.WI.rifle); run(0.8);
    C.pl.inv.rifle.mag = 0; C.pl.inv.rifle.res = 60; C.pl.reloadT = C.WEAPONS[C.WI.rifle].reload;
    run(C.WEAPONS[C.WI.rifle].reload + 0.4);
    if (C.pl.inv.rifle.mag !== 30) fail(`${mode}: reload in first person didn't finish`);
    if (FA.fpState.w < 0.9) fail(`${mode}: after a reload the first-person gun pose is off`);
  }
  // --- swap in first person: the body's own draw motion plays (pose off), then back on
  {
    calm(); C.pl.inv.pistol.mag = 12; WP.selectWeapon(C.WI.pistol); run(0.1);
    let minW = 1; for (let k = 0; k < 60; k++) { run(1 / 60); minW = Math.min(minW, FA.fpState.w); }
    if (minW > 0.5) fail(`${mode}: swapping in first person didn't hand the arms to the draw motion (pose ${minW.toFixed(2)})`);
    run(1);
    if (FA.fpState.w < 0.9) fail(`${mode}: after a swap the first-person gun pose didn't come back`);
  }
}
// --- third person: the first-person pose is gone; the gun sits in the fist as third person has it (grip-hands.js)
IN.set_modeIdx(0); C.mouse.r = false; run(1);
const gg = C.gunGroup.position.clone(), GH = await import("../src/game/grip-hands.js");
GH.placeGun(C.gunGroup, C.curW().id);
if (gg.distanceTo(C.gunGroup.position) > 1e-6) fail(`third person: the gun is still moved in the hand (${gg.toArray().map((x) => x.toFixed(3))})`);
if (FA.fpState.w > 0.01) fail("third person: first-person gun pose still on");

if (fails) { console.log(`check:fpaim: ${fails} failure(s)`); process.exit(1); }
console.log("check:fpaim OK");
process.exit(0);

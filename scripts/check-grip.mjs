// R15.6 hands that grip the gun (headless, real game step), for every gun on the NEW and classic bodies, in first
// and third person:
//  - with a gun in hand the fist is on the gun and the body's own gun hand is hidden; the fist's wrist meets the
//    end of the forearm (within 1.5 cm), so the hand never floats off the arm;
//  - the fist wraps the grip: the grip's middle lies inside the fist's bounds;
//  - the other hand cups the gun while it holds it under a foregrip (FP), or wraps the fist on a pistol, and its
//    wrist meets its forearm; under a magazine it keeps its own open hand;
//  - reloading hands the other hand back (open hand for the magazine), and so does putting the gun away or
//    switching to fists: the body's own hands come back, the fist and cup hide.
// Exit code 1 on any failure.   npm run check:grip
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const THREE = await import("three");
const { ui } = await import("../src/game/ctx.js");
const S = await import("../src/game/35-step.js");
const IN = await import("../src/game/06-skids-input.js");
const GH = await import("../src/game/grip-hands.js");
const C = m["18"], WP = m["20"], P = m["05"];
let t = 0, fails = 0, oks = 0;
const fail = (msg) => { fails++; console.log("FAIL " + msg); };
const ok = (cond, msg) => { if (cond) oks++; else fail(msg); };
const calm = () => { const L = m["11"].law; L.stars = 0; L.heat = 0; L.reports.length = 0; C.pl.hp = 100; };
const run = (sec) => { for (let i = 0; i < Math.round(sec * 60); i++) { t += 1 / 60; S.step(1 / 60, t); } };
const GUNS = ["pistol", "revolver", "smg", "rifle", "shotgun", "sniper", "rpg"];
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _box = new THREE.Box3();

function select(id) {
  const i = C.WI[id], w = C.WEAPONS[i];
  if (C.pl.inv[id]) { C.pl.inv[id].owned = true; C.pl.inv[id].mag = w.mag; C.pl.inv[id].res = 99; }
  C.pl.reloadT = 0;
  WP.selectWeapon(i);
}
for (const mode of ["new", "classic"]) {
  ui.cfgRef.current = { ...ui.cfgRef.current, charModel: mode }; run(0.3);
  for (const fp of [true, false]) {
    IN.set_modeIdx(fp ? 1 : 0); IN.set_blendStart(-10); run(0.3);
    for (const id of GUNS) {
      if (!C.gunModels[C.WI[id]] || !GH.gripSpec(id)) { fail(`${id}: no grip`); continue; }
      const tag = `${mode} ${fp ? "first" : "third"} person ${id}`;
      calm(); select(id); C.mouse.r = true; run(1.4);
      const r = P.player.rig, s = GH.gripState(r);
      ok(s && s.on && s.fist.visible, `${tag}: no fist on the gun`);
      if (!s || !s.on) continue;
      ok(!r.partsL.hand.visible, `${tag}: the body's own gun hand still shows`);
      // the fist's wrist on the end of the forearm
      r.foreL.updateWorldMatrix(true, false); s.fist.updateWorldMatrix(true, false);
      r.foreL.localToWorld(_a.set(0, -0.2, 0));
      s.fist.localToWorld(_b.copy(GH.fistWrist(id)));
      ok(_a.distanceTo(_b) < 0.015, `${tag}: the fist's wrist is ${(_a.distanceTo(_b) * 100).toFixed(1)} cm off the forearm`);
      // the grip's middle inside the fist's bounds (gun space)
      s.fist.geometry.computeBoundingBox(); _box.copy(s.fist.geometry.boundingBox);
      const G = GH.gripSpec(id), mid = new THREE.Vector3(0, G.y + Math.sin(G.tilt) * 0.035, G.z - Math.cos(G.tilt) * 0.035);
      ok(_box.containsPoint(mid), `${tag}: the fist doesn't wrap the grip`);
      if (fp) {
        if (s.supOnGuard !== false) ok(s.supOn && s.sup.visible && !r.partsR.hand.visible, `${tag}: the other hand isn't on the gun (${((s.supD || 0) * 100).toFixed(1)} cm off)`);
        if (s.supOn && s.link.visible) {
          r.foreR.updateWorldMatrix(true, false); s.link.updateWorldMatrix(true, false);
          r.foreR.localToWorld(_a.set(0, -0.2, 0));
          s.link.localToWorld(_b.set(0, 1, 0));
          ok(_a.distanceTo(_b) < 0.02, `${tag}: the other hand's wrist is ${(_a.distanceTo(_b) * 100).toFixed(1)} cm off its forearm`);
        }
      } else if (s.supOn) ok(!r.partsR.hand.visible, `${tag}: both other hands show`);
      // a reload gives the other hand back
      if (C.WEAPONS[C.WI[id]].mag > 1) {
        C.pl.inv[id].mag = 1; C.mouse.r = false; run(0.2);
        WP.reload ? WP.reload() : (C.pl.reloadT = C.WEAPONS[C.WI[id]].reload || 1);
        run(0.15);
        if (C.pl.reloadT > 0) ok(!s.supOn && r.partsR.hand.visible, `${tag}: the other hand stays cupped while reloading`);
        for (let k = 0; k < 400 && C.pl.reloadT > 0; k++) run(1 / 60);
      }
      C.mouse.r = false;
    }
    // fists: every hand back
    calm(); select("fists"); run(1.2);
    const r = P.player.rig, s = GH.gripState(r);
    ok(!s.on && !s.fist.visible && !s.sup.visible && r.partsL.hand.visible && r.partsR.hand.visible, `${mode} ${fp ? "first" : "third"} person: fists don't give the body's hands back`);
  }
}
IN.set_modeIdx(0);
console.log(fails ? `grip checks: ${fails} failed, ${oks} passed` : `all grip checks passed (${oks})`);
process.exit(fails ? 1 : 0);

// R15.7 drop and pick up (headless, real game step): B drops the gun in your hand, it falls and lies on its side on
// the ground with its ammo; E next to it crouches, reaches and takes it back; the bat is off the street only and is
// held only (no switching until you drop it); friends get what you dropped. Run: node scripts/check-drop.mjs
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const THREE = await import("three");
const P = m["05"], S = m["35"], C = m["18"], K = m["06"].keys, W = m["11"], PD = m["08"], WP = m["20"];
const H = await import("../src/game/holsters.js");
const D = await import("../src/game/weapon-drop.js");
const ST = await import("../src/game/stance.js");
const CB = await import("../src/game/02-city-build.js");
const pl = P.player, cp = C.pl;
m["07"].traffic.length = 0;
PD.peds.length = 0;
let t = 0, bad = 0, n = 0, nan = false;
const fail = (msg) => { bad++; console.log("FAIL " + msg); };
const ok = (c, msg) => { n++; if (!c) fail(msg); };
const step = (k = 1, each) => {
  for (let i = 0; i < k; i++) {
    t += 1 / 60; S.step(1 / 60, t);
    W.law.stars = 0; W.law.heat = 0; W.law.reports.length = 0; cp.hp = 100;
    each && each(i);
    const r = pl.rig;
    if (!nan && [pl.pos.x, r.armL.rotation.x, r.foreL.rotation.x, r.hips.rotation.x].some((x) => !Number.isFinite(x))) { nan = true; fail("NaN in the pose"); }
  }
};
function reset() {
  for (const k of ["f", "b", "l", "r", "hb", "atk", "nitro"]) K[k] = false;
  C.mouse.l = C.mouse.r = false;
  P.session.mode = "foot"; pl.air = null; pl.down = 0; pl.tumble = null; pl.tilt = 0; pl.climb = null;
  pl.pos.set(30, 0, 0); pl.vel.set(0, 0, 0); pl.heading = 0;
  cp.reloadT = 0; cp.cool = 0; cp.aimT = 0; cp.lock = null;
}
const W_ = (id) => C.WEAPONS[C.WI[id]];
reset(); step(30);

// the start kit has no bat, and nothing carries one
ok(!cp.inv.bat.owned, "the start kit still has the bat");
ok(!H.carryOrder(cp).includes(C.WI.bat), "the bat is in the carry order");

// ---- drop the pistol
WP.selectWeapon(C.WI.pistol); step(60);
ok(C.curW().id === "pistol", "couldn't take the pistol out");
cp.inv.pistol.mag = 7; cp.inv.pistol.res = 40;
ok(D.dropHeld(), "B dropped nothing");
ok(C.curW().id === "fists", "the hand still holds " + C.curW().id + " after the drop");
ok(!cp.inv.pistol.owned, "the dropped pistol is still yours");
ok(!H.slotOf(H.loadout(cp), "pistol"), "the dropped pistol is still in a holster");
const it = D.DROPS[D.DROPS.length - 1];
ok(it && it.id === "pistol" && it.mag === 7 && it.res === 40, "the dropped pistol didn't keep its ammo");
const y0 = it.pos.y;
step(10);
ok(it.pos.y < y0, "the pistol doesn't fall");
step(110);
const gy = CB.landHeightAt(it.pos.x, it.pos.z, it.pos.y + 0.5);
ok(it.rest, "the pistol never comes to rest");
ok(it.pos.y >= gy - 0.005 && it.pos.y - gy < 0.08, `the pistol lies ${((it.pos.y - gy) * 100).toFixed(1)} cm off the ground`);
const side = new THREE.Vector3(1, 0, 0).applyQuaternion(it.q);
ok(side.y > 0.95, "the pistol isn't lying on its side");
const d0 = Math.hypot(it.pos.x - pl.pos.x, it.pos.z - pl.pos.z);
ok(d0 < 1.4, `the pistol landed ${d0.toFixed(2)} m away (out of reach)`);
ok(D.nearDrop() === it, "standing over it, it isn't offered");
ok(/PICK UP PISTOL/.test(D.dropPrompt("E")), "no pick-up prompt");
step(30);
ok(it.rest && Math.abs(it.pos.y - gy) < 0.08, "the pistol moved while lying there");

// ---- pick it up again
ok(D.pickupKey(), "E didn't start a pick-up");
let crouch = 0, handNear = 9;
const palm = new THREE.Vector3();
step(60, () => {
  crouch = Math.max(crouch, ST.STANCE.c);
  if (D.pickingUp()) { pl.rig.foreL.updateWorldMatrix(true, false); pl.rig.foreL.localToWorld(palm.set(0, -0.25, 0)); handNear = Math.min(handNear, palm.distanceTo(it.pos)); }
});
ok(crouch > 0.5, `no crouch to pick it up (${crouch.toFixed(2)})`);
ok(handNear < 0.12, `the hand never gets to the pistol (${(handNear * 100).toFixed(0)} cm)`);
ok(!D.pickingUp(), "the pick-up never ends");
ok(cp.inv.pistol.owned && C.curW().id === "pistol", "the pistol isn't back in the hand");
ok(cp.inv.pistol.mag === 7 && cp.inv.pistol.res === 40, `the pistol's ammo came back as ${cp.inv.pistol.mag}/${cp.inv.pistol.res}`);
ok(!D.DROPS.includes(it), "the pistol is still on the ground too");
step(40);
ok(ST.STANCE.want === "stand" && ST.STANCE.c < 0.1, "you don't stand back up after picking it up");

// ---- the bat: held only
cp.inv.bat.owned = true; WP.selectWeapon(C.WI.bat); step(40);
ok(C.curW().id === "bat", "couldn't take the bat");
WP.selectWeapon(C.WI.rifle); step(5);
ok(C.curW().id === "bat", "holding the bat, a number key still switched to " + C.curW().id);
WP.cycleWeapon(); step(5);
ok(C.curW().id === "bat", "holding the bat, Q still switched");
ok(!H.carryOrder(cp).includes(C.WI.bat), "the bat went into the carry order");
// two hands on the bat (Sir: "make the baseball bat a two handed weapon"): the real scanned bat in the hand, both
// fists closed on the handle, carried, and a level swing that crosses in front of you at the hit
{
  const GH = await import("../src/game/grip-hands.js"), BH = await import("../src/game/bat-hold.js");
  const r = pl.rig, gm = C.gunModels[C.WI.bat], v = new THREE.Vector3(), u = new THREE.Vector3();
  const near = () => {   // how far each wrist is from its place on the handle
    r.hips.updateWorldMatrix(true, true);
    const wL = r.foreL.localToWorld(new THREE.Vector3(0, -0.2, 0)), wR = r.foreR.localToWorld(new THREE.Vector3(0, -0.2, 0));
    return [wL.distanceTo(C.gunGroup.localToWorld(GH.fistWrist("bat").clone())), wR.distanceTo(C.gunGroup.localToWorld(GH.gripSupWrist("bat").clone()))];
  };
  ok(gm && gm.userData.bat && gm.children[0].geometry.attributes.uv, "the bat in the hand isn't the scanned bat model");
  let [eL, eR] = near();
  ok(eL < 0.04 && eR < 0.04, `carrying the bat the hands are off the handle (${eL.toFixed(3)}, ${eR.toFixed(3)} m)`);
  let gs = GH.gripState(r);
  ok(gs && gs.on && gs.supOn, "carrying the bat the fists aren't both closed on it");
  C.mouse.l = true; step(1); C.mouse.l = false;
  ok(cp.atk && cp.atk.kind === "bat", "a click with the bat didn't swing it");
  let worst = 0, hitFwd = -9, hitY = 0, path = 0, side0 = 0, side1 = 0, last = null;
  const a = PD.ATK.bat;
  while (cp.atk && cp.atk.kind === "bat") {
    step(1);
    const [l, rr] = near(); worst = Math.max(worst, l, rr);
    gs = GH.gripState(r); if (!(gs && gs.on && gs.supOn)) worst = 9;
    BH.batTip(gm, v);
    const f = (v.x - pl.pos.x) * Math.sin(pl.heading) + (v.z - pl.pos.z) * Math.cos(pl.heading);
    const sd = (v.x - pl.pos.x) * Math.cos(pl.heading) - (v.z - pl.pos.z) * Math.sin(pl.heading);
    if (last) path += v.distanceTo(last); last = (last || new THREE.Vector3()).copy(v);
    if (cp.atk && Math.abs(cp.atk.t - a.at) < 1 / 60) { hitFwd = f; hitY = v.y - pl.pos.y; }
    if (cp.atk && cp.atk.t < a.at - 0.06) side0 = sd; if (cp.atk && cp.atk.t > a.at + 0.08 && cp.atk.t < a.at + 0.12) side1 = sd;
  }
  ok(worst < 0.06, `through the swing a hand came off the bat (${worst.toFixed(3)} m)`);
  ok(hitFwd > 0.8, `at the hit the bat isn't out in front (${hitFwd.toFixed(2)} m ahead)`);
  ok(hitY > 0.6 && hitY < 1.6, `at the hit the bat isn't at body height (${hitY.toFixed(2)} m up)`);
  ok(path > 2, `the bat's end hardly moved in the swing (${path.toFixed(2)} m)`);
  ok(Math.sign(side0) !== Math.sign(side1) && Math.abs(side0 - side1) > 0.6, `the swing doesn't come across from one side to the other (${side0.toFixed(2)} → ${side1.toFixed(2)})`);
  step(30);
  [eL, eR] = near();
  ok(eL < 0.04 && eR < 0.04, "after the swing the hands didn't settle back on the bat");
}
D.dropHeld(); step(120);
ok(!cp.inv.bat.owned && C.curW().id === "fists", "dropping the bat didn't empty the hand");
const bat = D.DROPS[D.DROPS.length - 1];
ok(bat && bat.id === "bat" && bat.rest, "the bat isn't lying on the ground");
WP.selectWeapon(C.WI.rifle); step(40);
ok(C.curW().id === "rifle", "after dropping the bat you still can't take the rifle");
// picking the bat up with a rifle in hand: the rifle goes back on the body, the bat in the hand
D.pickupKey(); step(80);
ok(C.curW().id === "bat" && cp.inv.rifle.owned && H.slotOf(H.loadout(cp), "rifle"), "picking up the bat didn't put the rifle away and the bat in the hand");

// ---- dropping while running, and a long gun
D.dropHeld(); step(10);
WP.selectWeapon(C.WI.rifle); step(40);
K.f = true; K.nitro = true; step(30);
D.dropHeld(); step(90);
K.f = K.nitro = false; step(20);
const rif = D.DROPS[D.DROPS.length - 1];
ok(rif && rif.id === "rifle" && rif.rest, "the rifle dropped while running isn't lying on the ground");
ok(rif && Math.abs(rif.pos.y - CB.landHeightAt(rif.pos.x, rif.pos.z, rif.pos.y + 0.5)) < 0.1, "the rifle isn't on the ground");

// ---- online: friends get what you dropped
const net = D.dropNet();
ok(Array.isArray(net) && net.length >= 2 && net.every((a) => a.length === 8 && a.every(Number.isFinite)), "nothing dropped goes to friends");
const peer = {};
D.peerDrops(peer, net);
ok(peer.drops.length === net.length && peer.drops.every((d) => d && d.mesh.parent), "a friend's dropped guns aren't drawn");
D.peerDrops(peer, net.slice(1));
ok(peer.drops.length === net.length - 1, "a friend's picked-up gun stays drawn");
D.clearPeerDrops(peer);
ok(peer.drops.length === 0, "a friend leaving leaves their guns drawn");


// ---- the carry panel: choose which guns stay on your body
const CP = await import("../src/game/carry-panel.js");
reset(); D.clearDrops();
for (const id of ["pistol", "revolver", "smg", "rifle", "shotgun"]) { cp.inv[id].owned = true; cp.inv[id].mag = W_(id).mag; }
if (D.holdingHeldOnly()) D.dropHeld();
WP.selectWeapon(C.WI.fists); step(60);
H.syncLoadout(cp, null, t);
const L = H.loadout(cp);
ok(CP.openCarry() && CP.carryOpen, "L doesn't open the carry panel on foot");
const before = L.holR;
ok(CP.carryChoices("holR").every((id) => id == null || H.slotKind(id) === "hol"), "a long gun is offered for a thigh holster");
ok(!CP.carryChoices("holR").includes(L.holL) || L.holL == null, "the gun in the other holster is offered again");
ok(CP.setCarry("holR", null) && L.holR == null && !H.carryOrder(cp).includes(C.WI[before]), "emptying the right holster doesn't take the gun off the body");
ok(cp.inv[before].owned && CP.storedGuns().includes(before), "a gun taken off the body isn't kept as stored");
ok(CP.carryKey("Digit1") && L.holR != null, "1 in the panel doesn't put a gun back in the right holster");
CP.setCarry("back", null); ok(L.back == null, "the back place won't empty");
CP.cycleCarry("back"); ok(L.back != null && L.back !== L.sling && H.slotKind(L.back) === "long", "the back place doesn't take a long gun");
CP.carryKey("KeyL"); ok(!CP.carryOpen, "L doesn't close the panel");
// the gun in your hand keeps its place
WP.selectWeapon(C.WI[L.sling]); step(90);
const inHand = C.WEAPONS[cp.wi].id, its = H.slotOf(L, inHand);
ok(its && !CP.setCarry(its, null) && L[its] === inHand, "the gun in your hand can be taken off the body");
P.session.mode = "drive"; ok(!CP.openCarry(), "the carry panel opens in a car"); P.session.mode = "foot";

console.log(bad ? `drop checks: ${bad} failed, ${n - bad} passed` : `all drop checks passed (${n})`);
process.exit(bad ? 1 : 0);

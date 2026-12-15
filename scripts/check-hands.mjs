// One- and two-handed weapons, the parachute pack, shooting under the canopy (stage 14.6), in the real game code:
//  1. every weapon is one-handed (pistol, revolver, SMG) or two-handed (rifle, shotgun, sniper, rocket launcher, bat);
//  2. handling follows: one-handed guns come up quicker, swap quicker and walk nearly full pace while aiming;
//     two-handed ones are slower to raise and swap, slower to walk with aimed and a touch slower at a sprint;
//  3. the pack: none on the ground; on your back (behind the torso, not in it) once a parachute is ready; flatter with
//     the handle gone once the canopy is out; gone a little after you land;
//  4. under the canopy: a two-handed gun is swapped for your best one-handed gun (and comes back when you land); a
//     two-handed one can't be picked or cycled to; the canopy has to be fully open first (freefall shooting is check:airgun, stage 14.8);
//  5. shooting one-handed under the canopy: shots go off at targets to the side and below, the barrel on the aim, the
//     other hand stays up on its toggle, the canopy keeps its heading, recoil is harder than two hands; not behind you;
//  6. online: my snapshots carry the pack and the arm's aim; a friend's pack shows and their gun arm points where they aim;
//  7. no NaN.
// Exit code 1 on any failure.   npm run check:hands
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const THREE = await import("three");
const P = m["05"], S = m["35"], C = m["18"], K = m["06"].keys, W = m["11"], PD = m["08"];
const HD = await import("../src/game/handed.js");
const WP = await import("../src/game/20-weapons.js");
const { landHeightAt } = await import("../src/game/02-city-build.js");
const { holdState } = await import("../src/game/35b-step-people.js");
const { ui } = await import("../src/game/ctx.js");
const pl = P.player, cp = C.pl, mouse = C.mouse, WI = C.WI, WEAPONS = C.WEAPONS;
m["07"].traffic.length = 0;
PD.peds.length = 0;
let t = 0, bad = 0, nan = false;
const fail = (msg) => { bad++; console.log("FAIL " + msg); };
const deg = (r) => (r * 180) / Math.PI;
const step = (n = 1, each) => {
  for (let i = 0; i < n; i++) {
    t += 1 / 60; S.step(1 / 60, t);
    W.law.stars = 0; W.law.heat = 0; W.law.reports.length = 0; cp.hp = 100;
    each && each(i);
    const r = pl.rig;
    if (!nan && [pl.pos.x, pl.pos.y, r.armL.rotation.x, r.armR.rotation.x, r.foreL.rotation.x, r.hips.rotation.y, C.gunGroup.quaternion.w].some((x) => !Number.isFinite(x))) { nan = true; fail("NaN in the pose"); }
  }
};
// (the redeveloped map, stage 27: an open level spot of its own instead of the old map's middle)
const NEWM = (await import("../src/game/map-mode.js")).NEWMAP, ORG = NEWM ? (await import("./test-spots.mjs")).openSpot(60) : { x: 0, y: 0, z: 0 };
const SP = { x: ORG.x + (NEWM ? 0 : 30), z: ORG.z }, G0 = landHeightAt(SP.x, SP.z, 0);
const give = (id) => { cp.inv[id].owned = true; cp.inv[id].mag = WEAPONS[WI[id]].mag || 1; cp.inv[id].res = 100; };
function reset(id = "pistol") {
  for (const k of ["f", "b", "l", "r", "hb", "atk", "nitro"]) K[k] = false;
  mouse.l = mouse.r = false; ui.cfgRef.current.autoAim = true;
  P.session.mode = "foot"; pl.air = null; pl.down = 0; pl.tumble = null; pl.tilt = 0; pl.climb = null; pl.chutePack = false;
  pl.pos.set(SP.x, G0, SP.z); pl.vel.set(0, 0, 0); pl.heading = 0;
  for (const g of ["pistol", "revolver", "smg", "rifle", "shotgun", "sniper", "rpg", "bat"]) cp.inv[g].owned = false;
  give(id); cp.wi = WI[id]; cp.canopyPrev = null; cp.oneLast = null;
  cp.reloadT = 0; cp.cool = 0; cp.recoil = 0; cp.lock = null; cp.lockHold = 0; cp.aimT = 0; cp.stam = 1; cp.stamOut = 0;
  step(20);
}
const tgt = { pos: new THREE.Vector3(), seat: 0, state: "walk", ko: false };
const lockAt = (v) => { tgt.pos.set(v.x, v.y - 1.15, v.z); cp.lock = { ped: tgt, pos: tgt.pos }; cp.lockHold = 9; };

/* ---- 1. one hand or two ---- */
{
  const want = { pistol: 1, revolver: 1, smg: 1, rifle: 2, shotgun: 2, sniper: 2, rpg: 2, bat: 2, axe: 2 };
  for (const w of WEAPONS) if (w.id !== "fists" && HD.handsOf(w) !== want[w.id]) fail(`${w.name} counts as ${HD.handsOf(w)}-handed, should be ${want[w.id]}`);
  if (HD.isOneHanded(WEAPONS[WI.fists]) || HD.isOneHanded(WEAPONS[WI.bat])) fail("fists or the bat count as a one-handed gun");
  console.log("weapons: " + WEAPONS.filter((w) => w.id !== "fists").map((w) => `${w.id} ${HD.handsOf(w)}`).join(", "));
}

/* ---- 2. handling ---- */
{
  const aimIn = (id) => {   // how long until the gun is up
    reset(id); mouse.r = true; let n = 0;
    step(60, () => { lockAt(new THREE.Vector3(SP.x, 1.25, SP.z + 20)); if (holdState.aim < 0.9) n++; });
    mouse.r = false; cp.lock = null; return n / 60;
  };
  const walkAim = (id) => {   // pace walking forward while aiming
    reset(id); mouse.r = true; K.f = true; let d = 0, z0 = 0;
    step(120, (i) => { lockAt(new THREE.Vector3(pl.pos.x, 1.25, pl.pos.z + 20)); if (i === 60) z0 = pl.pos.z; });
    d = (pl.pos.z - z0) / (59 / 60); K.f = false; mouse.r = false; cp.lock = null; return d;
  };
  const sprint = (id) => { reset(id); pl.pos.set(ORG.x, landHeightAt(ORG.x, ORG.z, 0), ORG.z); K.f = true; K.nitro = true; let p0 = null; step(100, (i) => { if (i === 60) p0 = pl.pos.clone(); }); K.f = K.nitro = false; return Math.hypot(pl.pos.x - p0.x, pl.pos.z - p0.z) / (39 / 60); };
  const swap = (id) => { reset(id === "pistol" ? "rifle" : "pistol"); give(id); WP.selectWeapon(WI[id]); return cp.cool; };
  const r = {};
  for (const id of ["pistol", "rifle"]) r[id] = { aim: aimIn(id), walk: walkAim(id), run: sprint(id), swap: swap(id) };
  console.log(`handling: aim up pistol ${r.pistol.aim.toFixed(2)} s / rifle ${r.rifle.aim.toFixed(2)} s; walking aimed ${r.pistol.walk.toFixed(2)} / ${r.rifle.walk.toFixed(2)} m/s; sprint ${r.pistol.run.toFixed(2)} / ${r.rifle.run.toFixed(2)} m/s; swap ${r.pistol.swap.toFixed(2)} / ${r.rifle.swap.toFixed(2)} s`);
  if (!(r.pistol.aim < r.rifle.aim - 0.03)) fail("a pistol doesn't come up quicker than a rifle");
  if (r.pistol.walk < 5.3 * 0.88) fail(`walking aimed with a pistol is too slow (${r.pistol.walk.toFixed(2)} m/s)`);
  if (!(r.rifle.walk < r.pistol.walk * 0.9)) fail("walking aimed with a rifle isn't slower than with a pistol");
  if (!(r.rifle.run < r.pistol.run - 0.2)) fail("sprinting with a rifle isn't any slower");
  if (!(r.rifle.swap > r.pistol.swap + 0.1)) fail("swapping to a rifle isn't slower than to a pistol");
}

/* ---- 3 and 4. the pack; under the canopy ---- */
const packOn = () => { const g = pl.rig.chutePack; return g && g.visible ? g : null; };
function dropIn(h = 160, id = "rifle", extra = []) {
  reset(id); for (const e of extra) give(e);
  pl.pos.y = G0 + h;
  pl.air = { vx: 0, vz: 0, vy: -3, chute: false, t: 1, hbPrev: false, openT: 0 };
  step(20);
}
const openChute = (n = 45) => { K.hb = true; step(1); K.hb = false; step(n); };
const landNow = (max = 3000) => { let n = 0; while (pl.air && n++ < max) step(1); };
{
  reset("pistol");
  if (packOn()) fail("a parachute pack shows on the ground");
  dropIn(160, "rifle", ["smg"]);
  const g = packOn();
  if (!g) fail("no pack on the back with a parachute ready");
  else {
    pl.rig.g.updateWorldMatrix(true, true);
    const box = new THREE.Box3().setFromObject(g.userData.pack), c = box.getCenter(new THREE.Vector3());
    const behind = -pl.rig.hips.worldToLocal(c.clone()).z;   // the body's own back, whichever way it's lying
    const tb = pl.rig.P.torso.geometry.boundingBox || (pl.rig.P.torso.geometry.computeBoundingBox(), pl.rig.P.torso.geometry.boundingBox);
    const pb = g.userData.pack.children[0].geometry; pb.computeBoundingBox();
    const packFront = g.userData.pack.position.z + pb.boundingBox.max.z * g.userData.pack.scale.z;   // its front face, hips space
    console.log(`pack: ${(behind * 100).toFixed(0)} cm behind the hips' centre line, front face ${((packFront - tb.min.z) * 100).toFixed(1)} cm into the torso's back, ${(box.max.y - box.min.y).toFixed(2)} m tall`);
    if (behind < 0.12) fail("the pack isn't on the back");
    if (packFront - tb.min.z > 0.02) fail("the pack sits inside the torso");
    if (packFront - tb.min.z < -0.03) fail("the pack floats off the back");
    if (!g.userData.handle.visible) fail("the packed pack has no handle");
  }
  // a two-handed gun can't go under the canopy: swapped for the SMG (owned), back when you land
  openChute();
  const cur = WEAPONS[cp.wi];
  if (HD.handsOf(cur) !== 1) fail(`under the canopy you still hold a ${cur.name}`);
  else console.log(`canopy open: rifle swapped for the ${cur.name}`);
  WP.selectWeapon(WI.rifle);
  if (cp.wi === WI.rifle) fail("picked the rifle under the canopy");
  for (let k = 0; k < 6; k++) { WP.cycleWeapon(1); if (HD.handsOf(WEAPONS[cp.wi]) === 2) { fail(`cycled to the ${WEAPONS[cp.wi].name} under the canopy`); break; } }
  const g2 = packOn();
  if (!g2) fail("the pack went away when the canopy opened");
  else if (g2.userData.handle.visible || g2.userData.pack.scale.z > g2.userData.pack.scale.x * 0.8) fail("the pack doesn't look empty once the canopy is out");
  landNow();
  step(10);
  if (cp.wi !== WI.rifle) fail(`after landing you hold the ${WEAPONS[cp.wi].name}, not the rifle back`);
  step(240);
  if (packOn()) fail("the pack is still on 4 s after landing");
}

/* ---- 5. shooting one-handed under the canopy ---- */
function canopyShot(yawDeg, below, label, o = {}) {
  dropIn(170, "pistol");
  if (!o.freefall) openChute(o.openFrames ?? 45);
  const h0 = pl.heading, mag0 = cp.inv.pistol.mag;
  const aimAt = () => { const h = pl.heading + (yawDeg * Math.PI) / 180; return new THREE.Vector3(pl.pos.x + Math.sin(h) * 25, pl.pos.y + 1.4 - below, pl.pos.z + Math.cos(h) * 25); };
  let shots = 0, worstOff = 0, toggleLow = 9, kick = 0, n = 0, inChest = -9;
  step(o.frames ?? 50, (i) => {
    lockAt(aimAt()); mouse.l = i % 6 === 0; if (cp.recoil > kick) kick = cp.recoil;
    if (i > 20 && cp.recoil < 0.04 && C.gunGroup.visible) {   // between shots, once the kick has settled
      const gm = C.gunModels[cp.wi]; gm.updateWorldMatrix(true, false);
      const bar = new THREE.Vector3(0, -1, 0).transformDirection(gm.matrixWorld);
      const mz = gm.userData.muzzle.getWorldPosition(new THREE.Vector3()), want = aimAt().sub(mz).normalize();
      worstOff = Math.max(worstOff, deg(Math.acos(Math.min(1, bar.dot(want))))); n++;
      pl.rig.g.updateWorldMatrix(true, true);
      const hand = pl.rig.foreR.localToWorld(new THREE.Vector3(0, -0.25, 0)), sh = pl.rig.armR.getWorldPosition(new THREE.Vector3());
      toggleLow = Math.min(toggleLow, hand.y - sh.y);
      // the gun arm stays out of the chest: elbow and hand outside the torso (hips space, shoulders turned with it)
      const r = pl.rig;
      for (const pt of [r.foreL.getWorldPosition(new THREE.Vector3()), r.foreL.localToWorld(new THREE.Vector3(0, -0.25, 0)), r.foreL.localToWorld(new THREE.Vector3(0, -0.12, 0))]) {
        const q = r.hips.worldToLocal(pt);
        if (q.y > 0.05 && q.y < 0.56 && Math.abs(q.x) < 0.2) inChest = Math.max(inChest, 0.12 - Math.abs(q.z));
      }
    }
  });
  mouse.l = false;
  shots = mag0 - cp.inv.pistol.mag;
  const dh = Math.abs(pl.heading - h0);
  return { shots, off: worstOff, toggle: toggleLow, dh, kick, n, label, inChest };
}
{
  const R = [canopyShot(0, 12, "ahead and below"), canopyShot(70, 6, "to the left"), canopyShot(92, 15, "across to the left, below"), canopyShot(-80, 20, "to the right, well below"), canopyShot(-110, 4, "far right")];
  for (const r of R) {
    console.log(`canopy, target ${r.label}: ${r.shots} shots, barrel within ${r.off.toFixed(1)}°, toggle hand ${(r.toggle * 100).toFixed(0)} cm above its shoulder, heading moved ${deg(r.dh).toFixed(1)}°`);
    if (r.shots < 3) fail(`under the canopy at a target ${r.label}: only ${r.shots} shots went off`);
    if (r.off > 6) fail(`under the canopy at a target ${r.label}: the barrel is ${r.off.toFixed(1)}° off the aim`);
    if (r.toggle < 0.15) fail(`under the canopy at a target ${r.label}: the other hand left its toggle`);
    if (r.inChest > 0) fail(`under the canopy at a target ${r.label}: the gun arm goes ${(r.inChest * 100).toFixed(0)} cm into the chest`);
    if (deg(r.dh) > 2) fail(`under the canopy at a target ${r.label}: shooting turned the canopy ${deg(r.dh).toFixed(1)}°`);
  }
  const kick2 = WEAPONS[WI.pistol].kick;
  if (!(R[0].kick > kick2 * 1.2)) fail(`one-handed recoil (${R[0].kick.toFixed(2)}) isn't harder than two-handed (${kick2})`);
  const behind = canopyShot(175, 5, "behind");
  if (behind.shots > 0) fail(`shot at a target behind you through your own canopy (${behind.shots})`);
  const early = canopyShot(0, 12, "ahead, canopy still opening", { openFrames: 4, frames: 20 });
  if (early.shots > 0) fail("shot before the canopy had opened");
  console.log(`not behind you (${behind.shots} shots), not while it opens (${early.shots})`);
  cp.lock = null;
}

/* ---- 6. online ---- */
{
  const net = m["00"].net, ON = m["23"];
  const sent = [];
  net.state = "on"; net.id = "me"; net.host = "me"; net.name = "Abby";
  net.ws = { readyState: 1, send: (x) => sent.push(JSON.parse(x)), close() {} };
  dropIn(170, "pistol"); openChute();
  sent.length = 0;
  step(40, (i) => { const h = pl.heading + 1; lockAt(new THREE.Vector3(pl.pos.x + Math.sin(h) * 25, pl.pos.y - 5, pl.pos.z + Math.cos(h) * 25)); mouse.l = i % 8 === 0; });
  mouse.l = false; cp.lock = null;
  const mine = sent.filter((o) => o.t === "s");
  const last = mine[mine.length - 1] || {};
  if (last.pk !== 2) fail(`my snapshot doesn't say the pack is open (pk ${last.pk})`);
  if (!(Math.abs((last.ay ?? 9) - 1) < 0.1)) fail(`my snapshot's arm aim is ${last.ay}, should be about 1`);
  // a friend under the canopy shooting to their left and down
  ON.addPeer("fr", "Sam");
  const fr = net.peers.get("fr");
  const L0 = ui.lookRef.current;
  const LK = [L0.skin, L0.hair, 0x2a9d4a, L0.bot, L0.shoe, L0.style, 0, "", "none", 0x3b2a1a, "none", 0x1d1d22, "m", "tee", 0x1d1d22, "pants", "sneakers"];
  const at = [SP.x + 10, G0 + 120, SP.z];
  const snap = () => ON.peerState({ t: "s", f: "fr", m: "f", p: at, h: 0.3, sp: 0, w: WI.pistol, a: 1, ai: 2, cs: 2, pk: 2, ay: 0.9, ap: -0.35, lk: LK });
  for (let i = 0; i < 40; i++) { if (i % 5 === 0) snap(); step(1); }
  const g = fr.rig.chutePack;
  if (!g || !g.visible) fail("a friend's pack doesn't show");
  const gm = fr.gun.children[0];
  if (!gm) fail("a friend under the canopy has no gun in hand");
  else {
    gm.updateWorldMatrix(true, false);
    const bar = new THREE.Vector3(0, -1, 0).transformDirection(gm.matrixWorld);
    const h = fr.h + 0.9, want = new THREE.Vector3(Math.sin(h) * Math.cos(-0.35), Math.sin(-0.35), Math.cos(h) * Math.cos(-0.35));
    const off = deg(Math.acos(Math.min(1, bar.dot(want))));
    fr.rig.g.updateWorldMatrix(true, true);
    const hand = fr.rig.foreR.localToWorld(new THREE.Vector3(0, -0.25, 0)), sh = fr.rig.armR.getWorldPosition(new THREE.Vector3());
    console.log(`friend under the canopy: pack ${g && g.visible ? "on" : "missing"}, gun ${off.toFixed(1)}° off where they aim, toggle hand ${((hand.y - sh.y) * 100).toFixed(0)} cm above the shoulder`);
    if (off > 10) fail(`a friend's gun points ${off.toFixed(1)}° off where they aim`);
    if (hand.y - sh.y < 0.15) fail("a friend's toggle hand isn't up");
  }
  ON.removePeer("fr");
  net.state = "off"; net.ws = null;
}

console.log(bad ? `\n${bad} hands check(s) failed` : "hands OK");
process.exit(bad ? 1 : 0);

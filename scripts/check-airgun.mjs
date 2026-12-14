// Shooting in the air and heavier weapons (stage 14.8), in the real game code:
//  1. a jump: the rifle fires mid-air with both hands on it (the other hand on the foregrip), the barrel on the aim,
//     and you turn to the aim; fists can't punch in the air;
//  2. a short drop off a ledge: aiming keeps you upright (not tipping onto your belly) and the gun fires;
//  3. freefall: a rifle goes on your back as you leave and the pistol comes out; you can't pick the rifle; shots go
//     ahead and below once you've settled (not in the first half second, not behind you); the gun arm points at the
//     aim while the body stays flat on the air;
//  4. heavier weapons slow you a tiny bit: walking with the rocket launcher is 3 to 8% slower than with a pistol, a rifle
//     a little, fists and the pistol not at all;
//  5. online: a hop is sent as upright (ai 3) with my aim; a friend mid-jump is drawn standing with the gun held and can
//     be hit; a friend in freefall points the gun where they aim;
//  6. no NaN.
// Exit code 1 on any failure.   npm run check:airgun
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const THREE = await import("three");
const P = m["05"], S = m["35"], C = m["18"], K = m["06"].keys, W = m["11"], PD = m["08"];
const HD = await import("../src/game/handed.js");
const WP = await import("../src/game/20-weapons.js");
const { landHeightAt } = await import("../src/game/02-city-build.js");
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
const give = (id) => { cp.inv[id].owned = true; cp.inv[id].mag = WEAPONS[WI[id]].mag || 1; cp.inv[id].res = 300; };
function reset(id = "pistol", extra = []) {
  for (const k of ["f", "b", "l", "r", "hb", "atk", "nitro"]) K[k] = false;
  mouse.l = mouse.r = false; ui.cfgRef.current.autoAim = true;
  P.session.mode = "foot"; pl.air = null; pl.down = 0; pl.tumble = null; pl.tilt = 0; pl.climb = null; pl.chutePack = false;
  pl.pos.set(SP.x, G0, SP.z); pl.vel.set(0, 0, 0); pl.heading = 0;
  for (const g of ["pistol", "revolver", "smg", "rifle", "shotgun", "sniper", "rpg", "bat"]) cp.inv[g].owned = false;
  give(id); for (const e of extra) give(e); cp.wi = WI[id]; cp.canopyPrev = null; cp.oneLast = null;
  cp.reloadT = 0; cp.cool = 0; cp.recoil = 0; cp.lock = null; cp.lockHold = 0; cp.aimT = 0; cp.stam = 1; cp.stamOut = 0; cp.atk = null;
  step(20);
}
const tgt = { pos: new THREE.Vector3(), seat: 0, state: "walk", ko: false };
const lockAt = (v) => { tgt.pos.set(v.x, v.y - 1.15, v.z); cp.lock = { ped: tgt, pos: tgt.pos }; cp.lockHold = 9; };
const barrelOff = (at) => {
  const gm = C.gunModels[cp.wi]; gm.updateWorldMatrix(true, false);
  const bar = new THREE.Vector3(0, -1, 0).transformDirection(gm.matrixWorld);
  const mz = gm.userData.muzzle.getWorldPosition(new THREE.Vector3());
  return deg(Math.acos(Math.min(1, bar.dot(at.clone().sub(mz).normalize()))));
};
const ammo = (id) => cp.inv[id].mag + cp.inv[id].res;

/* ---- 1. a jump ---- */
{
  reset("rifle");
  const at = () => new THREE.Vector3(SP.x + 18, G0 + 1.4, SP.z + 18);   // off to the right-front: you turn to it
  let shotsAir = 0, airFrames = 0, worst = 0, support = 9, n = 0, maxTilt = 0;
  const a0 = ammo("rifle");
  K.hb = true;
  step(80, (i) => {
    if (i === 1) K.hb = false;
    lockAt(at()); mouse.l = i % 7 === 0;
    const before = ammo("rifle");
    if (pl.air) {
      airFrames++; maxTilt = Math.max(maxTilt, Math.abs(pl.tilt || 0));
      if (i > 14 && cp.recoil < 0.05 && C.gunGroup.visible) {
        worst = Math.max(worst, barrelOff(at())); n++;
        const r = pl.rig; r.g.updateWorldMatrix(true, true);
        const hand = r.foreR.localToWorld(new THREE.Vector3(0, -0.25, 0));
        const gm = C.gunModels[cp.wi], grip = gm.localToWorld(new THREE.Vector3(0, -0.35, 0));   // somewhere along the barrel
        support = Math.min(support, hand.distanceTo(grip));
      }
    }
    void before;
  });
  mouse.l = false; cp.lock = null;
  // shots fired while in the air: count from the ammo use during the airborne frames
  shotsAir = a0 - ammo("rifle");
  const faced = Math.abs(((pl.heading - Math.PI / 4 + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
  console.log(`jump: ${airFrames} frames in the air, ${shotsAir} rifle shots, barrel within ${worst.toFixed(1)}° (${n} looks), other hand ${(support * 100).toFixed(0)} cm from the barrel, turned to ${deg(faced).toFixed(1)}° off the target, tilt ${maxTilt.toFixed(2)}`);
  if (airFrames < 20) fail(`the jump only lasted ${airFrames} frames`);
  if (shotsAir < 2) fail(`only ${shotsAir} rifle shots in a jump`);
  if (n < 3) fail("the gun wasn't up mid-jump");
  else if (worst > 6) fail(`mid-jump the barrel is ${worst.toFixed(1)}° off the aim`);
  if (support > 0.45) fail(`mid-jump the other hand is ${(support * 100).toFixed(0)} cm from the rifle`);
  if (deg(faced) > 12) fail(`mid-jump you didn't turn to the aim (${deg(faced).toFixed(1)}° off)`);
  if (maxTilt > 0.05) fail(`the jump tipped you over (${maxTilt.toFixed(2)})`);
  // fists: no punching in the air
  reset("pistol"); cp.wi = WI.fists;
  K.hb = true; let punched = false;
  step(30, (i) => { if (i === 1) K.hb = false; if (pl.air) { mouse.l = i % 2 === 0; if (cp.atk) punched = true; } });
  mouse.l = false;
  if (punched) fail("threw a punch in mid-air");
  step(60);
}

/* ---- 2. a short drop ---- */
{
  const drop = (aim) => {
    reset("pistol"); pl.pos.y = G0 + 14; pl.heading = 0;
    pl.air = { vx: 0, vz: 3, vy: 0, chute: false, t: 0.4, hbPrev: true, openT: 0, noChute: true };
    const a0 = ammo("pistol"); let maxTilt = 0, frames = 0;
    step(200, (i) => {
      if (!pl.air) return; frames++;
      if (aim) { lockAt(new THREE.Vector3(pl.pos.x, G0 + 1.2, pl.pos.z + 20)); mouse.l = i % 6 === 0; }
      if (i > 8) maxTilt = Math.max(maxTilt, Math.abs(pl.tilt || 0));   // (the first couple of frames before the aim is up)
    });
    mouse.l = false; cp.lock = null;
    return { shots: a0 - ammo("pistol"), maxTilt, frames };
  };
  const plain = drop(false), aimed = drop(true);
  console.log(`14 m drop: not aiming you tip to ${plain.maxTilt.toFixed(2)}; aiming you stay at ${aimed.maxTilt.toFixed(2)} and fire ${aimed.shots} shots in ${aimed.frames} frames`);
  if (aimed.maxTilt > 0.05) fail(`aiming in a drop still tipped you over (${aimed.maxTilt.toFixed(2)})`);
  if (aimed.shots < 3) fail(`only ${aimed.shots} shots in a 14 m drop`);
}

/* ---- 3. freefall ---- */
{
  const fall = (yawDeg, below, frames) => {
    reset("rifle", ["pistol"]); pl.pos.y = G0 + 400;
    pl.air = { vx: 0, vz: 0, vy: -3, chute: false, t: 0, hbPrev: false, openT: 0 };
    step(1);
    const held = WEAPONS[cp.wi].id;
    WP.selectWeapon(WI.rifle);
    const picked = WEAPONS[cp.wi].id;
    const at = () => { const h = pl.heading + (yawDeg * Math.PI) / 180; return new THREE.Vector3(pl.pos.x + Math.sin(h) * 25, pl.pos.y + 1 - below, pl.pos.z + Math.cos(h) * 25); };
    let early = 0, worst = 0, n = 0, tilt = 9;
    const a0 = ammo("pistol");
    step(frames, (i) => {
      lockAt(at()); mouse.l = i % 6 === 0;
      if (i === 24) early = a0 - ammo("pistol");   // what had gone by 0.42 s in
      if (i > 50 && cp.recoil < 0.04 && C.gunGroup.visible) { worst = Math.max(worst, barrelOff(at())); n++; tilt = Math.min(tilt, pl.tilt); }
    });
    mouse.l = false; cp.lock = null;
    const shots = a0 - ammo("pistol");
    return { held, picked, early, shots, worst, n, tilt };
  };
  const R = [fall(0, 25, 110), fall(-60, 10, 110), fall(55, 30, 110)];
  for (const [k, r] of R.entries()) {
    console.log(`freefall ${["ahead, below", "to the right", "to the left, below"][k]}: holding the ${r.held} (picking the rifle gave the ${r.picked}), ${r.early} shots in the first 0.4 s, ${r.shots} in all, barrel within ${r.worst.toFixed(1)}° (${r.n} looks), body tilt ${r.tilt.toFixed(2)}`);
    if (r.held !== "pistol") fail(`in freefall you still hold the ${r.held}`);
    if (r.picked === "rifle") fail("picked the rifle in freefall");
    if (r.early > 0) fail(`shot ${r.early} times before settling into the fall`);
    if (r.shots < 4) fail(`only ${r.shots} shots in freefall`);
    if (r.n < 3) fail("the gun arm never came up in freefall");
    else if (r.worst > 8) fail(`in freefall the barrel is ${r.worst.toFixed(1)}° off the aim`);
    if (r.tilt < 0.9) fail(`shooting in freefall stood you up (tilt ${r.tilt.toFixed(2)})`);
  }
  const behind = fall(178, 5, 80);
  if (behind.shots > 0) fail(`shot behind you in freefall (${behind.shots})`);
  console.log(`freefall, target behind: ${behind.shots} shots`);
  // landing gives the rifle back
  pl.air.chute = false; let k = 0; while (pl.air && k++ < 6000) { pl.air.vy = Math.max(pl.air.vy, -8); step(1); }
  step(10);
  if (WEAPONS[cp.wi].id !== "rifle") fail(`after landing from freefall you hold the ${WEAPONS[cp.wi].id}, not the rifle`);
}

/* ---- 4. weight ---- */
{
  const pace = (id) => {
    reset(id); if (id === "fists") cp.wi = WI.fists;
    pl.pos.set(ORG.x, landHeightAt(ORG.x, ORG.z, 0), ORG.z); K.f = true; let p0 = null;
    step(120, (i) => { if (i === 60) p0 = pl.pos.clone(); }); K.f = false;
    return Math.hypot(pl.pos.x - p0.x, pl.pos.z - p0.z) / (59 / 60);
  };
  const v = {}; for (const id of ["fists", "pistol", "rifle", "rpg"]) v[id] = pace(id);
  console.log(`walking: fists ${v.fists.toFixed(2)}, pistol ${v.pistol.toFixed(2)}, rifle ${v.rifle.toFixed(2)}, rocket launcher ${v.rpg.toFixed(2)} m/s`);
  if (Math.abs(v.fists - v.pistol) > 0.02) fail("a pistol slows you down");
  const kr = v.rpg / v.pistol, kf = v.rifle / v.pistol;
  if (!(kr > 0.92 && kr < 0.97)) fail(`the rocket launcher changes your pace by ${((1 - kr) * 100).toFixed(1)}%, want 3 to 8%`);
  if (!(kf > kr && kf < 0.995)) fail(`a rifle should slow you a little, less than the launcher (${((1 - kf) * 100).toFixed(1)}%)`);
}

/* ---- 5. online ---- */
{
  const net = m["00"].net, ON = m["23"];
  const sent = [];
  net.state = "on"; net.id = "me"; net.host = "me"; net.name = "Abby";
  net.ws = { readyState: 1, send: (x) => sent.push(JSON.parse(x)), close() {} };
  reset("rifle"); sent.length = 0;
  K.hb = true; let mid = null;
  step(40, (i) => { if (i === 1) K.hb = false; lockAt(new THREE.Vector3(SP.x, G0 + 1.3, SP.z + 20)); mouse.l = i % 8 === 0; if (pl.air && i === 18) mid = sent.length; });
  mouse.l = false; cp.lock = null;
  const hop = sent.slice(0, mid ?? sent.length).filter((o) => o.t === "s" && o.ai);
  const last = hop[hop.length - 1] || {};
  if (last.ai !== 3) fail(`my jump is sent as ai ${last.ai}, should be 3 (upright)`);
  if (!last.a) fail("my jump's snapshot doesn't say I'm aiming");
  step(60);
  const L0 = ui.lookRef.current;
  const LK = [L0.skin, L0.hair, 0x2a9d4a, L0.bot, L0.shoe, L0.style, 0, "", "none", 0x3b2a1a, "none", 0x1d1d22, "m", "tee", 0x1d1d22, "pants", "sneakers"];
  // a friend mid-jump, aiming a rifle
  ON.addPeer("fr", "Sam");
  const fr = net.peers.get("fr");
  const at = [SP.x + 6, G0 + 0.8, SP.z];
  for (let i = 0; i < 30; i++) { if (i % 5 === 0) ON.peerState({ t: "s", f: "fr", m: "f", p: at, h: 0.4, sp: 0, w: WI.rifle, a: 1, ai: 3, tl: 0, ay: 0, ap: -0.1, lk: LK }); step(1); }
  fr.rig.g.updateWorldMatrix(true, true);
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(fr.rig.g.getWorldQuaternion(new THREE.Quaternion()));
  const gm = fr.gun.children[0];
  let off = 99;
  if (gm) {
    gm.updateWorldMatrix(true, false);
    const bar = new THREE.Vector3(0, -1, 0).transformDirection(gm.matrixWorld), h = fr.h;
    off = deg(Math.acos(Math.min(1, bar.dot(new THREE.Vector3(Math.sin(h) * Math.cos(-0.1), Math.sin(-0.1), Math.cos(h) * Math.cos(-0.1)).normalize()))));
  }
  const RT = m["00"].remoteTargets, target = RT.some((r) => r.peer === fr);
  console.log(`friend mid-jump: body ${deg(Math.acos(Math.min(1, up.y))).toFixed(1)}° from upright, rifle ${off.toFixed(1)}° off their aim, can be hit: ${target}`);
  if (up.y < 0.97) fail("a friend mid-jump is drawn lying down");
  if (off > 12) fail(`a friend's rifle mid-jump points ${off.toFixed(1)}° off their aim`);
  if (!target) fail("a friend mid-jump can't be hit");
  // the same friend in freefall, shooting ahead and below with a pistol
  for (let i = 0; i < 30; i++) { if (i % 5 === 0) ON.peerState({ t: "s", f: "fr", m: "f", p: [SP.x + 6, G0 + 200, SP.z], h: 0.4, sp: 0, w: WI.pistol, a: 1, ai: 1, tl: 1.35, dv: [0, 0, 0], ay: -0.5, ap: -0.6, lk: LK }); step(1); }
  const gp = fr.gun.children[0];
  if (!gp) fail("a friend in freefall has no gun in hand");
  else {
    gp.updateWorldMatrix(true, false);
    const bar = new THREE.Vector3(0, -1, 0).transformDirection(gp.matrixWorld), h = fr.h - 0.5;
    const o2 = deg(Math.acos(Math.min(1, bar.dot(new THREE.Vector3(Math.sin(h) * Math.cos(-0.6), Math.sin(-0.6), Math.cos(h) * Math.cos(-0.6)).normalize()))));
    console.log(`friend in freefall: pistol ${o2.toFixed(1)}° off their aim`);
    if (o2 > 12) fail(`a friend's pistol in freefall points ${o2.toFixed(1)}° off their aim`);
  }
  ON.removePeer("fr");
  net.state = "off"; net.ws = null;
}

console.log(bad ? `\n${bad} air-gun check(s) failed` : "airgun OK");
process.exit(bad ? 1 : 0);

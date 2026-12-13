// Shooting feel (stage 14.3) in the real game code:
//  1. the gun is held properly: barrel on the aim point (level, up, down, walking), the other hand on the grip / foregrip,
//     the gun clear of the head; a friend aiming holds it the same way;
//  2. recoil is per weapon: heavy guns kick and flip more and settle slower; a held full-auto climbs only so far;
//  3. the muzzle flash comes from the gun you can see and shoots out along the shot, bigger on bigger guns;
//  4. brass flies out to the right and lands; shotgun / sniper shells come out when the action is worked;
//     reloads drop the mag (revolver: six cases); the free hand goes to the belt and back during a reload;
//  5. impacts: dust off the street and walls, sparks off cars; the hit marker turns into a kill marker;
//  6. nothing old breaks: damage, headshots, sniper scope, drive-by, ammo counts; no NaN.
// Exit code 1 on any failure.   npm run check:shoot
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const THREE = await import("three");
const P = m["05"], S = m["35"], C = m["18"], K = m["06"].keys, W = m["11"], PD = m["08"], N = m["31"], V = m["04"];
const { ui } = await import("../src/game/ctx.js");
const GH = await import("../src/game/gun-hold.js");
const pl = P.player, cp = C.pl, mouse = C.mouse;
m["07"].traffic.length = 0;
PD.peds.length = 1;
const dummy = PD.peds[0];
const parkDummy = () => Object.assign(dummy, { state: "walk", hp: 100, ko: false, seat: 0 }) && dummy.pos.set(400, 0, 400);
parkDummy();
let t = 0, bad = 0, nan = false;
const fail = (msg) => { bad++; console.log("FAIL " + msg); };
const deg = (r) => (r * 180) / Math.PI;
const step = (n = 1, each) => {
  for (let i = 0; i < n; i++) {
    t += 1 / 60; S.step(1 / 60, t);
    W.law.stars = 0; W.law.heat = 0; W.law.reports.length = 0; cp.hp = 100;
    each && each(i);
    const r = pl.rig;
    if (!nan && [pl.pos.x, r.armL.rotation.x, r.armR.rotation.z, r.foreR.rotation.x, C.gunGroup.quaternion.w].some((x) => !Number.isFinite(x))) { nan = true; fail("NaN in the pose"); }
  }
};
const SP = { x: 30, z: 0 };
// a pretend target the sticky aim holds on to (aim point = its position + 1.15 up)
const tgt = { pos: new THREE.Vector3(), seat: 0, state: "walk", ko: false };
const lockAt = (x, y, z) => { tgt.pos.set(x, y - 1.15, z); cp.lock = { ped: tgt, pos: tgt.pos }; cp.lockHold = 9; };
function setup(id, o = {}) {
  for (const k of ["f", "b", "l", "r", "hb", "atk"]) K[k] = false;
  mouse.l = mouse.r = false;
  ui.cfgRef.current.autoAim = true;
  P.session.mode = "foot"; pl.air = null; pl.down = 0; pl.tumble = null; pl.tilt = 0;
  pl.pos.set(SP.x, 0, SP.z); pl.vel.set(0, 0, 0); pl.heading = 0;
  cp.inv[id].owned = true; cp.wi = C.WI[id]; cp.inv[id].mag = C.WEAPONS[cp.wi].mag || 1; cp.inv[id].res = 200;
  cp.reloadT = 0; cp.cool = 0; cp.recoil = 0; cp.recoilCam = 0; cp.ejectT = 0; cp.hitMark = 0; cp.hitKill = 0;
  lockAt(SP.x, o.y ?? 1.25, SP.z + (o.d ?? 20));
  mouse.r = true;
  step(o.settle ?? 40, () => lockAt(SP.x, o.y ?? 1.25, SP.z + (o.d ?? 20)));
}
const gunOf = () => C.gunModels[cp.wi];
function hold(model, id, aimAt, rig = pl.rig) {
  model.updateWorldMatrix(true, false);
  const bar = new THREE.Vector3(0, -1, 0).transformDirection(model.matrixWorld);
  const mz = model.userData.muzzle.getWorldPosition(new THREE.Vector3());
  const want = aimAt.clone().sub(mz).normalize();
  rig.foreR.updateWorldMatrix(true, false);
  const hand = rig.foreR.localToWorld(new THREE.Vector3(0, -0.25, 0));
  const grip = GH.gripPoint(model, id, new THREE.Vector3());
  const head = rig.headG.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.1, 0));
  const stock = model.localToWorld(new THREE.Vector3(0, 0.3, 0));
  const near = new THREE.Line3(stock, mz).closestPointToPoint(head, true, new THREE.Vector3());
  return { off: deg(Math.acos(Math.min(1, bar.dot(want)))), hand: hand.distanceTo(grip), head: near.distanceTo(head), pitch: deg(Math.asin(bar.y)), mz };
}
const GUNS = ["pistol", "revolver", "smg", "rifle", "shotgun", "sniper", "rpg"];

/* ---- 1. holding the gun ---- */
{
  let worst = { off: 0, hand: 0, head: 9 }, rows = [];
  for (const id of GUNS) {
    for (const [lbl, y] of [["level", 1.25], ["up", 9], ["down", -3]]) {
      setup(id, { y });
      const aimAt = new THREE.Vector3(SP.x, y, SP.z + 20);
      const h = hold(gunOf(), id, aimAt);
      worst.off = Math.max(worst.off, h.off); worst.hand = Math.max(worst.hand, h.hand); worst.head = Math.min(worst.head, h.head);
      if (h.off > 3) fail(`${id} aiming ${lbl}: the barrel is ${h.off.toFixed(1)}° off the aim point`);
      if (h.hand > (lbl === "level" ? 0.03 : 0.05)) fail(`${id} aiming ${lbl}: the other hand is ${(h.hand * 100).toFixed(0)} cm off the grip`);
      if (h.head < 0.12) fail(`${id} aiming ${lbl}: the gun passes ${(h.head * 100).toFixed(0)} cm from the head centre`);
      if (lbl === "level") rows.push(`${id} ${h.off.toFixed(1)}°/${(h.hand * 100).toFixed(1)}cm`);
    }
  }
  // strafing while aiming
  setup("rifle");
  K.l = true; step(50, () => lockAt(pl.pos.x, 1.25, pl.pos.z + 20)); K.l = false;
  const hs = hold(gunOf(), "rifle", new THREE.Vector3(pl.pos.x, 1.25, pl.pos.z + 20));
  if (hs.off > 4) fail(`rifle while strafing: barrel ${hs.off.toFixed(1)}° off`);
  if (hs.hand > 0.05) fail(`rifle while strafing: other hand ${(hs.hand * 100).toFixed(0)} cm off the foregrip`);
  console.log(`grip (barrel off aim / hand off grip): ${rows.join(", ")}; worst over level/up/down ${worst.off.toFixed(1)}°, ${(worst.hand * 100).toFixed(1)} cm, gun ≥ ${(worst.head * 100).toFixed(0)} cm from the head; strafing ${hs.off.toFixed(1)}°, ${(hs.hand * 100).toFixed(1)} cm`);
}
{
  // a friend: posePeer on a spare rig with its own gun group (as a peer gets)
  {
    const r = P.makeHuman({ skin: 0xc68642, hair: 0x222222, top: 0x3366aa, bottom: 0x222233, shoe: 0x111111 }), gun = new THREE.Group(); gun.position.y = -0.25; r.foreL.add(gun);
    const p = { rig: r, walkT: 0, x: 60, y: 0, z: 0, h: 0.4, gun, gunIdx: -1 };
    let worst = { off: 0, hand: 0 };
    for (const id of ["pistol", "rifle", "shotgun"]) {
      const s = { sp: 0, w: C.WI[id], a: 1 };
      for (let i = 0; i < 30; i++) N.posePeer(p, s, 1 / 60, 0);
      const h = hold(gun.children[0], id, new THREE.Vector3(60 + Math.sin(0.4) * 30, 1.3, Math.cos(0.4) * 30), r);
      worst.off = Math.max(worst.off, h.off); worst.hand = Math.max(worst.hand, h.hand);
    }
    if (worst.off > 3) fail(`a friend's barrel is ${worst.off.toFixed(1)}° off where they face`);
    if (worst.hand > 0.03) fail(`a friend's other hand is ${(worst.hand * 100).toFixed(0)} cm off the grip`);
    console.log(`friend aiming: barrel ${worst.off.toFixed(1)}° off, hand ${(worst.hand * 100).toFixed(1)} cm off`);
  }
}

/* ---- 2. recoil ---- */
const shoot = () => { mouse.l = true; cp.cool = 0; step(1, () => lockAt(SP.x, 1.25, SP.z + 20)); mouse.l = false; };
{
  const res = {};
  for (const id of ["pistol", "revolver", "shotgun", "sniper", "rifle"]) {
    setup(id);
    const p0 = hold(gunOf(), id, new THREE.Vector3(SP.x, 1.25, SP.z + 20)).pitch;
    shoot();
    let peak = 0, settle = -1;
    for (let i = 0; i < 90; i++) {
      step(1, () => lockAt(SP.x, 1.25, SP.z + 20));
      const pr = hold(gunOf(), id, new THREE.Vector3(SP.x, 1.25, SP.z + 20)).pitch - p0;
      peak = Math.max(peak, pr);
      if (settle < 0 && i > 2 && pr < 0.6) settle = (i + 1) / 60;
    }
    res[id] = { peak, settle };
  }
  const txt = Object.entries(res).map(([k, v]) => `${k} +${v.peak.toFixed(1)}° back in ${v.settle.toFixed(2)} s`).join(", ");
  console.log(`muzzle flip: ${txt}`);
  if (!(res.revolver.peak > res.pistol.peak * 1.5)) fail("the revolver doesn't flip harder than the pistol");
  if (!(res.shotgun.peak > res.rifle.peak)) fail("the shotgun doesn't flip harder than the rifle");
  if (!(res.sniper.settle > res.pistol.settle)) fail("the sniper settles as fast as the pistol");
  for (const [k, v] of Object.entries(res)) {
    if (v.peak < 1.5) fail(`${k}: no visible muzzle flip (${v.peak.toFixed(1)}°)`);
    if (v.settle < 0 || v.settle > 0.8) fail(`${k}: the barrel doesn't come back down within 0.8 s`);
  }
  // full auto held for 2 s
  setup("rifle"); cp.inv.rifle.mag = 30;
  let camMax = 0, shots0 = cp.inv.rifle.mag;
  mouse.l = true;
  step(120, () => { lockAt(SP.x, 1.25, SP.z + 20); camMax = Math.max(camMax, cp.recoilCam); if (cp.inv.rifle.mag < 3) cp.inv.rifle.mag = 30; });
  mouse.l = false;
  const w = C.WEAPONS[C.WI.rifle];
  console.log(`rifle held 2 s: view climb peaks at ${camMax.toFixed(3)} (cap ${w.climb})`);
  if (camMax > w.climb + 1e-6) fail("a held rifle's view climb isn't capped");
  if (camMax < 0.05) fail("a held rifle doesn't climb at all");
  void shots0;
}

/* ---- 3. muzzle flash ---- */
{
  const sz = {};
  for (const id of ["smg", "pistol", "shotgun"]) {
    setup(id);
    const head0 = C.flHead;
    shoot();
    const f = C.flashes[head0];
    const g = gunOf(); g.updateWorldMatrix(true, false);
    const mz = g.userData.muzzle.getWorldPosition(new THREE.Vector3());
    const dir = new THREE.Vector3(0, 1, 0).applyQuaternion(f.quaternion);
    const want = new THREE.Vector3(SP.x, 1.25, SP.z + 20).sub(f.position).normalize();
    const d = f.position.distanceTo(mz);
    if (!f.visible) fail(`${id}: no muzzle flash`);
    if (d > 0.15) fail(`${id}: the flash is ${(d * 100).toFixed(0)} cm from the muzzle`);
    if (dir.dot(want) < 0.95) fail(`${id}: the flash doesn't shoot out along the shot`);
    if (!f.children[0].visible) fail(`${id}: the flame tongue isn't shown`);
    sz[id] = (f.userData.t0 - 0.035) / 0.012;   // the gun's own flash size (the drawn size has a random ±15% on top)
  }
  console.log(`flash at the muzzle; size smg ${sz.smg.toFixed(2)}, pistol ${sz.pistol.toFixed(2)}, shotgun ${sz.shotgun.toFixed(2)}`);
  if (!(sz.shotgun > sz.pistol * 1.3 && sz.pistol > sz.smg * 0.95)) fail("bigger guns don't flash bigger");
}

/* ---- 4. brass, shells, mags, reload hands ---- */
const liveCas = () => C.cas.filter((c) => c.life > 0);
{
  for (const c of C.cas) c.life = 0;
  setup("pistol"); shoot();
  const c = liveCas()[0];
  if (!c) fail("the pistol ejected no brass");
  else {
    const right = new THREE.Vector3(-Math.cos(pl.heading), 0, Math.sin(pl.heading));
    step(5, () => lockAt(SP.x, 1.25, SP.z + 20));
    const side = c.v.x * right.x + c.v.z * right.z;
    step(100, () => lockAt(SP.x, 1.25, SP.z + 20));
    console.log(`brass: flies ${side > 0 ? "right" : "LEFT"} (${side.toFixed(2)} m/s), lands at y ${c.p.y.toFixed(3)}`);
    if (side <= 0) fail("brass doesn't fly out to the right");
    if (c.p.y > 0.06) fail("brass didn't land");
  }
  for (const c2 of C.cas) c2.life = 0;
  setup("shotgun"); shoot();
  const early = liveCas().length;
  step(30, () => lockAt(SP.x, 1.25, SP.z + 20));
  const later = liveCas().length;
  console.log(`shotgun shell: ${early} at the shot, ${later} after the pump`);
  if (early !== 0 || later !== 1) fail("the shotgun shell doesn't come out with the pump");
  for (const c2 of C.cas) c2.life = 0;
  setup("revolver"); cp.inv.revolver.mag = 0; cp.reloadT = C.WEAPONS[C.WI.revolver].reload; step(2);
  const rv = liveCas().length;
  for (const c2 of C.cas) c2.life = 0;
  setup("rifle"); cp.inv.rifle.mag = 0; cp.reloadT = C.WEAPONS[C.WI.rifle].reload;
  step(2);
  const mags = liveCas().filter((c) => c.s > 3).length;
  console.log(`reload: revolver dumps ${rv} cases, rifle drops ${mags} mag`);
  if (rv !== 6) fail("the revolver reload doesn't dump six cases");
  if (mags !== 1) fail("the rifle reload doesn't drop the mag");
  // the free hand goes to the belt and back
  const r = pl.rig;
  let farthest = 0, minBelt = 9;
  const L = C.WEAPONS[C.WI.rifle].reload;
  for (let i = 0; i < Math.round(L * 60) + 20; i++) {
    step(1);
    r.foreR.updateWorldMatrix(true, false);
    const hand = r.foreR.localToWorld(new THREE.Vector3(0, -0.25, 0));
    const grip = GH.gripPoint(gunOf(), "rifle", new THREE.Vector3());
    farthest = Math.max(farthest, hand.distanceTo(grip));
    minBelt = Math.min(minBelt, hand.distanceTo(r.hips.localToWorld(new THREE.Vector3(0.17, 0.02, 0.13))));
  }
  console.log(`rifle reload: free hand travels ${(farthest * 100).toFixed(0)} cm from the grip, gets within ${(minBelt * 100).toFixed(0)} cm of the belt; mag ${cp.inv.rifle.mag}/${C.WEAPONS[C.WI.rifle].mag}`);
  if (farthest < 0.2) fail("the free hand doesn't move during a reload");
  if (minBelt > 0.08) fail("the free hand never reaches the belt for a fresh mag");
  if (cp.inv.rifle.mag !== 30) fail("the reload didn't refill the mag");
}

/* ---- 5. impacts and the kill marker ---- */
const alive = () => P.parts.filter((p) => p.alive).length;
{
  for (const p of P.parts) p.alive = false;
  setup("rifle", { y: -2.9, d: 6 });   // aim at the street 6 m ahead
  const holes0 = C.holeHead;
  shoot();
  const dust = alive();
  console.log(`street hit: ${dust} particles, bullet hole ${C.holeHead !== holes0 ? "yes" : "NO"}`);
  if (dust < 4) fail("a bullet into the street throws up too little");
  if (C.holeHead === holes0) fail("no bullet hole in the street");
  // a car
  const v = V.vehicles.find((x) => !x.isHeli && !x.isBike) || V.vehicles[0];
  const vp = v.pos.clone(), vh = v.heading, hp0 = v.health;
  v.pos.set(SP.x, 0, SP.z + 7); v.heading = Math.PI / 2; v.group.position.copy(v.pos);
  for (const p of P.parts) p.alive = false;
  setup("pistol", { y: 0.9, d: 7 });
  shoot();
  const sparks = alive();
  console.log(`car hit: ${sparks} sparks`);
  if (sparks < 4) fail("a bullet into a car throws too few sparks");
  v.pos.copy(vp); v.heading = vh; v.group.position.copy(vp); v.health = hp0;
  // damage, headshot, kill marker
  Object.assign(dummy, { state: "walk", hp: 100, ko: false, seat: 0, cop: false, fighter: false, armed: false });
  dummy.pos.set(SP.x, 0, SP.z + 5); dummy.vel && dummy.vel.set(0, 0, 0);
  setup("pistol", { y: 1.25, d: 5 });
  dummy.pos.set(SP.x, 0, SP.z + 5);
  const before = dummy.hp;
  lockAt(SP.x, 1.15, SP.z + 5); mouse.l = true; cp.cool = 0; step(1, () => { dummy.pos.set(SP.x, 0, SP.z + 5); lockAt(SP.x, 1.15, SP.z + 5); }); mouse.l = false;
  const body = before - dummy.hp, mark = cp.hitMark;
  Object.assign(dummy, { state: "walk", hp: 100, ko: false });
  dummy.pos.set(SP.x, 0, SP.z + 5);
  cp.cool = 0; cp.hitKill = 0;
  lockAt(SP.x, 1.7, SP.z + 5); mouse.l = true; step(1, () => { dummy.pos.set(SP.x, 0, SP.z + 5); lockAt(SP.x, 1.7, SP.z + 5); }); mouse.l = false;
  const head = 100 - dummy.hp, kill = cp.hitKill;
  console.log(`pistol on a person 5 m away: body ${body}, head ${head} (kill marker ${kill > 0 ? "shown" : "NOT shown"}), hit marker ${mark > 0 ? "shown" : "NOT shown"}`);
  if (body !== 34) fail(`a pistol body shot did ${body}, not 34`);
  if (head < 1000) fail("a headshot no longer kills");
  if (!(mark > 0)) fail("no hit marker on a hit");
  if (!(kill > 0)) fail("no kill marker on a kill");
  parkDummy();
}

/* ---- 6. still works: sniper scope, drive-by ---- */
{
  setup("sniper"); mouse.r = true; step(3, () => lockAt(SP.x, 1.25, SP.z + 20));
  const scope = C.scoped;
  if (!scope) fail("the sniper scope no longer opens");
  mouse.r = false; step(2);
  // drive-by from the player's car
  const car = V.car;
  P.session.mode = "drive"; car.pos.set(SP.x, 0, SP.z); car.vel.set(0, 0, 0);
  cp.wi = C.WI.smg; cp.inv.smg.mag = 30; cp.reloadT = 0; cp.cool = 0;
  const flashes0 = C.flHead;
  mouse.l = mouse.r = true; step(10); mouse.l = mouse.r = false;
  const fired = 30 - cp.inv.smg.mag;
  console.log(`sniper scope ${scope ? "opens" : "BROKEN"}; drive-by: ${fired} shots in 10 frames, flash ${C.flHead !== flashes0 ? "yes" : "no"}`);
  if (fired < 1) fail("drive-by no longer fires");
  P.session.mode = "foot";
}

if (nan) fail("NaN somewhere");
if (bad) { console.log(`\n${bad} shooting check(s) failed`); process.exit(1); }
console.log("\nshooting OK");
process.exit(0);

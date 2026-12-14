// check:driveby — P4 drive-bys, in the real game code:
//  1. behind the wheel a two-handed gun is swapped for a one-handed one (and a two-handed one picked while driving is
//     swapped too); getting out hands the two-handed gun back;
//  2. aiming out of your own window: the gun comes out, you lean out (the gun past the side of the car, your feet
//     still in the footwell) and the barrel points at the aim; firing uses up a round and shoves you back in a little;
//  3. aiming across the car you lean in only a little; you can't swing round to shoot straight back;
//  4. the lean spring: a little overshoot as you lunge out, cornering throws you about;
//  5. online: my aim is sent while I drive; a friend at the wheel is drawn in the seat, leaning out with the gun when
//     they aim and with no gun out when they don't; riding with a friend I lean out of my own window;
//  6. no NaN.
// Exit code 1 on any failure.   npm run check:driveby
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const THREE = await import("three");
const V = m["04"], P = m["05"], S = m["35"], C = m["18"], K = m["06"].keys, W = m["11"], T = m["07"];
const PS = await import("../src/game/25-passengers.js");
const ON = await import("../src/game/23-online.js");
const DBM = await import("../src/game/driveby.js");
const NET = m["00"].net, cam = m["00"].camera;
const { landHeightAt } = await import("../src/game/02-city-build.js");
const pl = P.player, cp = C.pl, mouse = C.mouse, WI = C.WI;
T.traffic.length = 0;
m["08"].peds.length = 0;
let t = 0, bad = 0, nan = false;
const fail = (msg) => { bad++; console.log("FAIL " + msg); };
const ok = (msg) => console.log("ok: " + msg);
const deg = (r) => (r * 180) / Math.PI;
const step = (n = 1, each) => {
  for (let i = 0; i < n; i++) {
    t += 1 / 60; S.step(1 / 60, t);
    W.law.stars = 0; W.law.heat = 0; W.law.reports.length = 0; cp.hp = 100;
    each && each(i);
    const r = pl.rig;
    if (!nan && [pl.pos.x, r.hips.position.x, r.hips.rotation.z, r.legL.position.x, r.armL.rotation.x, V.car.pos.x, DBM.DB.l].some((x) => !Number.isFinite(x))) { nan = true; fail("NaN"); }
  }
};
const give = (id, mag = 30) => { cp.inv[id].owned = true; cp.inv[id].mag = mag; cp.inv[id].res = 90; };
give("pistol", 12); give("rifle"); give("shotgun", 8);
// (stage 27 redeveloped map: (30, 0) stands by buildings; a level open stretch running east, both cars on it)
const NEWM = (await import("../src/game/map-mode.js")).NEWMAP, OS = NEWM ? (await import("./test-spots.mjs")).openSpot(60, Math.PI / 2) : null;
const SP = OS ? { x: OS.x + 15, z: OS.z } : { x: 30, z: 0 }, G0 = landHeightAt(SP.x, SP.z, 0);
const ndc = new THREE.Vector3(), tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3();
const cursorAt = (at) => () => { ndc.copy(at).project(cam); if (ndc.z > 1 || Math.abs(ndc.x) > 1 || Math.abs(ndc.y) > 1) return; mouse.in = true; mouse.x = (ndc.x * 0.5 + 0.5) * 1280; mouse.y = (-ndc.y * 0.5 + 0.5) * 720; mouse.r = true; };
const calm = () => { for (const k of ["f", "b", "l", "r", "hb", "atk", "nitro"]) K[k] = false; mouse.l = mouse.r = false; mouse.in = false; cp.lock = null; };
// a point in the car's frame (+x = the car's left)
const local = (v, x, z, y = 1.2) => { P.vLocalToWorld(v, x, z, tmp2); return new THREE.Vector3(tmp2.x, v.pos.y + y, tmp2.z); };
const toLocal = (v, w) => { const dx = w.x - v.pos.x, dz = w.z - v.pos.z, c = Math.cos(v.heading), s = Math.sin(v.heading); return { x: dx * c - dz * s, z: dx * s + dz * c }; };
function barrelOff(at) {
  const gm = C.gunModels[cp.wi];
  if (!gm || !gm.visible) return null;
  gm.updateWorldMatrix(true, false);
  const bar = new THREE.Vector3(0, -1, 0).transformDirection(gm.matrixWorld);
  const mz = gm.userData.muzzle.getWorldPosition(new THREE.Vector3());
  return { off: deg(Math.acos(Math.min(1, bar.dot(at.clone().sub(mz).normalize())))), mz };
}

/* ---- get in the car ---- */
calm(); P.session.mode = "foot";
cp.wi = WI.rifle;
const car = V.buildFromTraffic(T.TTYPES[0], 0x3366cc);
if (!V.vehicles.includes(car)) V.vehicles.push(car);
car.pos.set(SP.x, NEWM ? G0 : 0, SP.z); car.heading = 0; car.group.position.copy(car.pos); car.group.rotation.y = 0;
pl.pos.set(SP.x + 3, G0, SP.z); pl.seq = { phase: "idle", t: 0 }; pl.seat = 0;
P.startEnter(car);
{ let k = 0; while (P.session.mode !== "drive" && k++ < 60 * 25) { car.vel.set(0, 0, 0); step(1); } }
if (P.session.mode !== "drive") { console.log("FAIL never got into the car"); process.exit(1); }
const hold = () => { car.vel.set(0, 0, 0); car.pos.set(SP.x, car.pos.y, SP.z); car.heading = 0; };

/* ---- 1. one hand on the wheel ---- */
step(5, hold);
if (C.WEAPONS[cp.wi].id === "rifle") fail("behind the wheel you still hold the assault rifle (needs both hands)");
else if (!["pistol", "smg", "revolver"].includes(C.WEAPONS[cp.wi].id)) fail(`behind the wheel the rifle became ${C.WEAPONS[cp.wi].id}, not a one-handed gun`);
cp.wi = WI.shotgun; step(3, hold);
if (C.WEAPONS[cp.wi].id === "shotgun") fail("picking the shotgun while driving isn't swapped for a one-handed gun");
if (!bad) ok("driving: two-handed guns are swapped for the pistol");

/* ---- 2. lean out of your own window ---- */
const seatSide = car.doors[0].side;   // +1: the driver sits on the left
const own = local(car, seatSide * 14, 3), across = local(car, -seatSide * 14, 3), behind = local(car, 0.3 * seatSide, -16);
calm(); mouse.r = true;
let maxL = 0;
// the camera pans at the screen's edge while you aim (the side window is off screen behind the car)
const pan = (sd, n) => step(n, () => { hold(); mouse.in = true; mouse.r = true; mouse.x = sd > 0 ? 10 : 1270; mouse.y = 360; });
pan(seatSide, 45);
console.log(`camera panned ${deg(C.carCamOff).toFixed(0)}° toward the driver's window`);
if (C.carCamOff * seatSide < 0.8) fail(`aiming at the screen's edge from the driver's seat, the camera turns only ${deg(C.carCamOff).toFixed(0)}°`);
maxL = 0;
step(50, (i) => { hold(); cursorAt(own)(); maxL = Math.max(maxL, Math.abs(DBM.DB.l)); });
{
  const r = pl.rig; r.g.updateWorldMatrix(true, true);
  const DB = DBM.DB, b = barrelOff(cp.aimAt || own);
  const shoulder = r.armL.getWorldPosition(new THREE.Vector3()), foot = r.shinL ? r.shinL.getWorldPosition(new THREE.Vector3()) : r.legL.getWorldPosition(new THREE.Vector3());
  const sx = toLocal(car, shoulder).x * seatSide, fx = Math.abs(toLocal(car, foot).x), gx = b ? toLocal(car, b.mz).x * seatSide : 0;
  console.log(`own side: aim weight ${DB.w.toFixed(2)}, lean ${DB.l.toFixed(2)} (peak ${maxL.toFixed(2)}), shoulder ${sx.toFixed(2)} m out, muzzle ${gx.toFixed(2)} m out (car half width ${car.halfW.toFixed(2)}), knee ${fx.toFixed(2)} m from the middle, barrel ${b ? b.off.toFixed(1) : "-"}° off`);
  if (!(cp.aimT > 0) || DB.w < 0.8) fail("holding aim behind the wheel doesn't bring the gun up");
  if (!b) fail("aiming from the driver's seat, no gun in your hand");
  else {
    if (b.off > 20) fail(`the gun points ${b.off.toFixed(1)}° off the aim out of the window`);
    if (gx < car.halfW) fail(`leaning out, the muzzle is still inside the car (${gx.toFixed(2)} m from the middle, side at ${car.halfW.toFixed(2)})`);
  }
  if (DB.l * seatSide < 0.75) fail(`aiming out of your own window you lean out only ${DB.l.toFixed(2)}`);
  if (fx > car.halfW - 0.05) fail(`leaning out, your knee leaves the footwell (${fx.toFixed(2)} m out)`);
  // fire
  const gid = C.WEAPONS[cp.wi].id, mag0 = cp.inv[gid].mag, v0 = DB.v;
  cp.cool = 0; mouse.l = true; step(1, () => { hold(); cursorAt(own)(); mouse.l = true; }); mouse.l = false;
  if (cp.inv[gid].mag !== mag0 - 1) fail(`firing out of the window didn't fire (mag ${mag0} -> ${cp.inv[gid].mag})`);
  if (!(DB.v * seatSide < v0 * seatSide - 0.2)) fail("the kick doesn't shove you back in");
  if (!bad) ok("leaning out of your window: the gun out past the car's side, feet in, barrel on the aim, a shot kicks you in");
}

/* ---- 3. across the car, and not straight back ---- */
pan(-seatSide, 90);
step(50, () => { hold(); cursorAt(across)(); });
{
  const DB = DBM.DB, b = barrelOff(cp.aimAt || across);
  console.log(`across the car: lean ${DB.l.toFixed(2)}, yaw ${deg(DB.yaw).toFixed(0)}°, barrel ${b ? b.off.toFixed(1) : "-"}° off`);
  if (DB.l * seatSide > 0 || Math.abs(DB.l) > 0.35) fail(`shooting across the car the lean is ${DB.l.toFixed(2)} (want a little toward the far side)`);
  if (!b || b.off > 25) fail(`shooting across the car the gun is ${b ? b.off.toFixed(1) : "not out"}° off`);
}
// as far round as the camera goes, the cursor at the edge: past the arc, the aim is put on its edge (not through the seat)
pan(seatSide, 150);
{
  const DB = DBM.DB;
  console.log(`aiming round behind: camera ${deg(C.carCamOff).toFixed(0)}°, aim ${deg(DB.yaw).toFixed(0)}°`);
  if (Math.abs(DB.yaw) > DBM.DRIVEBY.arcOwn + 0.01) fail(`the driver swings round ${deg(DB.yaw).toFixed(0)}°, through the seat`);
  if (Math.abs(DBM.clampDriver(Math.PI * 0.95, 1)) > DBM.DRIVEBY.arcOwn + 1e-6 || Math.abs(DBM.clampDriver(-Math.PI * 0.95, 1)) > DBM.DRIVEBY.arcFar + 1e-6) fail("the arc isn't clamped");
}
mouse.in = false; mouse.r = false; calm();
step(150, hold);
if (Math.abs(C.carCamOff) > 0.05) fail(`stopped aiming, the camera stays turned ${deg(C.carCamOff).toFixed(0)}°`);
if (Math.abs(DBM.DB.l) > 0.03 || DBM.DB.w > 0.05) fail(`stopped aiming, still leaning (${DBM.DB.l.toFixed(2)}) or gun up`);
if (C.gunModels[cp.wi] && C.gunModels[cp.wi].visible) fail("stopped aiming, the gun stays in your hand on the wheel");
if (Math.abs(pl.rig.hips.position.x) > 1e-6) fail("back in the seat, the hips stay shifted");

/* ---- 4. the spring ---- */
{
  const a = { l: 0, v: 0 }, b2 = { l: 0, v: 0 };
  let pk = 0;
  for (let i = 0; i < 120; i++) { DBM.leanStep(a, 1, 0, 1 / 60); pk = Math.max(pk, a.l); DBM.leanStep(b2, 1, 8, 1 / 60); }
  console.log(`spring: peak ${pk.toFixed(2)}, settles at ${a.l.toFixed(2)}; turning hard toward your side ${b2.l.toFixed(2)}`);
  if (pk < 1.02 || pk > 1.25) fail(`the lean's overshoot is ${pk.toFixed(2)} (want a small one)`);
  if (Math.abs(a.l - 1) > 0.02) fail("the lean doesn't settle");
  if (!(b2.l < a.l - 0.06)) fail("cornering doesn't throw the body back");
  if (!bad) ok("the lean overshoots a little, settles, and cornering throws you about");
}

/* ---- 1b. get out: the rifle comes back ---- */
cp.wi = WI.shotgun; step(2, hold);   // (picked the shotgun: it's what you get back)
P.startExit();
{ let k = 0; while (P.session.mode !== "foot" && k++ < 60 * 10) step(1, hold); }
step(2);
if (P.session.mode !== "foot") fail("couldn't get out");
else if (C.WEAPONS[cp.wi].id !== "shotgun") fail(`out of the car you hold ${C.WEAPONS[cp.wi].id}, not the shotgun you picked`);
else ok("out of the car the two-handed gun is back");
if (Math.abs(pl.rig.hips.position.x) > 1e-6 || Math.abs(pl.rig.legL.position.x - pl.rig.legL.userData.p0.x) > 1e-6) fail("on foot the body is still shifted by a lean");

/* ---- 5. online ---- */
const sent = [];
NET.state = "on"; NET.id = "me"; NET.host = "me"; NET.name = "Abby";
NET.ws = { readyState: 1, send: (x) => sent.push(JSON.parse(x)), close() {} };
ON.addPeer("fr", "Sam");
const fr = NET.peers.get("fr");
const FCAR = { x: SP.x + 30, z: SP.z };
const frState = (extra = {}) => ON.peerState({ t: "s", f: "fr", m: "d", p: [FCAR.x, G0, FCAR.z], h: 0, sp: 0, w: WI.pistol, a: 0, ...extra,
  v: { k: "jacked", ty: 0, c: 0x3366cc, x: FCAR.x, y: 0, z: FCAR.z, h: 0, vx: 0, vz: 0, b: 0, hp: 100, wr: 0 } });
// my aim goes out while I drive
{
  pl.pos.set(SP.x + 3, G0, SP.z); pl.seq = { phase: "idle", t: 0 }; pl.seat = 0; calm();
  P.startEnter(car);
  let k = 0; while (P.session.mode !== "drive" && k++ < 60 * 25) step(1, () => { car.vel.set(0, 0, 0); });
  pan(seatSide, 45); step(30, () => { hold(); cursorAt(own)(); });
  sent.length = 0; ON.sendState();
  const st = sent.find((o) => o.t === "s");
  if (!st || !st.a || st.ay == null) fail(`aiming at the wheel, my aim isn't sent (a ${st && st.a}, ay ${st && st.ay})`);
  else if (Math.abs(st.ay - DBM.DB.yaw) > 0.05) fail(`sent aim ${st.ay} isn't my aim ${DBM.DB.yaw.toFixed(2)}`);
  else ok(`my aim from the wheel is sent (${deg(st.ay).toFixed(0)}°)`);
  calm(); step(30, hold);
}
// a friend at the wheel
{
  frState(); step(5, () => { hold(); frState(); });
  const r = fr.rig;
  if (!r.g.visible) fail("a friend driving isn't drawn in their seat");
  if (fr.gun.visible && fr.gun.children[0]) fail("a friend driving, not aiming, has a gun out on the wheel");
  const fside = fr.veh.doors[0].side;
  step(40, () => { hold(); frState({ a: 1, ay: 1.5 * fside, ap: 0 }); });
  r.g.updateWorldMatrix(true, true);
  const sh = r.armL.getWorldPosition(new THREE.Vector3()), sx = toLocal(fr.veh, sh).x * fside;
  const gm = fr.gun.children[0];
  console.log(`friend aiming out of their window: drawn ${r.g.visible}, lean ${fr.db ? fr.db.l.toFixed(2) : "-"}, shoulder ${sx.toFixed(2)} m out, gun shown ${fr.gun.visible}`);
  if (!fr.db || fr.db.l * fside < 0.7) fail("a friend aiming out of their window isn't drawn leaning out");
  if (!gm || !fr.gun.visible) fail("a friend aiming from the wheel has no gun");
  else {
    gm.updateWorldMatrix(true, false);
    const bar = new THREE.Vector3(0, -1, 0).transformDirection(gm.matrixWorld);
    const want = new THREE.Vector3(Math.sin(1.5 * fside), 0, Math.cos(1.5 * fside));
    const off = deg(Math.acos(Math.min(1, bar.dot(want))));
    if (off > 22) fail(`a friend's gun points ${off.toFixed(0)}° off their aim`);
  }
  step(80, () => { hold(); frState(); });
  if (fr.db.l > 0.05 || fr.gun.visible) fail("a friend who stopped aiming stays leaning out with the gun");
  // the friend gets out: back to normal
  ON.peerState({ t: "s", f: "fr", m: "f", p: [FCAR.x + 3, G0, FCAR.z], h: 0, sp: 0, w: WI.pistol, a: 0 });
  step(3, hold);
  if (Math.abs(r.hips.position.x) > 1e-6) fail("a friend on foot is still shifted by a lean");
  if (!bad) ok("a friend at the wheel: drawn in the seat, leans out and aims when they shoot, sits back after");
}
// riding with a friend: I lean out of my window
{
  calm(); P.startExit();
  { let k = 0; while (P.session.mode !== "foot" && k++ < 60 * 10) step(1, hold); }
  frState(); step(2, () => frState());
  pl.pos.set(FCAR.x + 2.2, G0, FCAR.z);
  PS.startRide(fr, 0);
  if (!PS.riding) fail("couldn't ride with Sam");
  else {
    const v = fr.veh, s0 = new THREE.Vector3(); PS.seatLocal(v, 0, s0);
    const side = Math.sign(s0.x);
    give("rifle"); cp.wi = WI.rifle;   // passengers can use two hands
    const at = local(v, side * 14, 2, 1.0);
    C.set_carCamOff(side * 1.3); step(40, () => frState());
    step(50, () => { frState(); cursorAt(at)(); });
    const DB = DBM.DB;
    console.log(`riding, aiming out of my window (seat side ${side}): lean ${DB.l.toFixed(2)}, weapon ${C.WEAPONS[cp.wi].id}`);
    if (C.WEAPONS[cp.wi].id !== "rifle") fail("a passenger can't hold the assault rifle");
    if (DB.l * side < 0.6) fail(`riding, aiming out of my own window I lean out only ${DB.l.toFixed(2)}`);
    const b = barrelOff(cp.aimAt || at);
    if (!b || b.off > 22) fail(`riding and leaning out, the rifle is ${b ? b.off.toFixed(1) : "not out"}° off`);
    calm(); PS.endRide(true); step(5);
    if (!bad) ok("riding along: leaning out of your own window with a two-handed gun");
  }
}
console.log(bad ? `${bad} drive-by problem(s)` : "driveby OK");
process.exit(bad ? 1 : 0);

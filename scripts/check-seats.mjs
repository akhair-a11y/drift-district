// check:seats — P5 seats and E, in the real game code:
//  1. seat counts: two-seaters (Ayan GT, supercar, box truck, van, ambulance) take one passenger, the other cars three,
//     the helicopter two (3 people in all);
//  2. online, next to a friend at the wheel: a tap of E asks their game to pull them out ("yank"), not for a seat; when
//     their game says they're out, you get into the same car (its kind, colour, spot and damage), and they don't
//     appear twice; a friend going fast can't be pulled out;
//  3. holding E there asks for a seat instead (a ride along), and letting go afterwards doesn't also take the car;
//  4. the other side: pulled out of your own car you're on foot, your car is back home and your friend is told
//     where it was; a stolen car you were in is gone from your world; mid-race nobody can pull you out;
//  5. riding along: A / D turn the camera round the car (it doesn't snap back behind), aiming behind the car turns
//     your body in the seat with the legs left in the footwell and the gun pointing at the aim; my aim is sent to
//     friends, and a friend riding with someone is drawn turned toward their aim;
//  6. keys: F gets you into a parked car and out again, E next to a car doesn't, X is the kick / fire key, and a save
//     still on the old E / F defaults moves to the new ones (a changed key is kept);
//  7. no NaN.
// Exit code 1 on any failure.   npm run check:seats
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const THREE = await import("three");
const V = m["04"], P = m["05"], S = m["35"], C = m["18"], K = m["06"].keys, W = m["11"], T = m["07"];
const PS = await import("../src/game/25-passengers.js");
const RA = await import("../src/game/ride-aim.js");
const ON = await import("../src/game/23-online.js");
const NET = m["00"].net;
const { landHeightAt } = await import("../src/game/02-city-build.js");
const pl = P.player, cp = C.pl, mouse = C.mouse, WI = C.WI, WEAPONS = C.WEAPONS;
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
    if (!nan && [pl.pos.x, pl.pos.y, r.hips.rotation.y, r.legL.rotation.x, r.armL.rotation.x, V.car.pos.x].some((x) => !Number.isFinite(x))) { nan = true; fail("NaN"); }
  }
};

/* ---- 1. seat counts ---- */
{
  const want = { "Ayan GT": 1, Police: 3, Ambulance: 1, "Fire Truck": 3, Helicopter: 2, sedan: 3, suv: 3, truck: 1, taxi: 3, super: 1, van: 1, bus: 3 };
  const cars = [["Ayan GT", V.ownCar], ["Police", m["12"].buildPolice()], ["Ambulance", V.buildEmergency("ems")], ["Fire Truck", V.buildEmergency("fire")],
    ["Helicopter", V.buildHeli(0xffffff)], ...T.TTYPES.filter((ty) => !ty.bike).map((ty) => [ty.name, V.buildFromTraffic(ty, 0x888888)])];
  const got = [];
  for (const [n, v] of cars) {
    const s = PS.rideSeats(v);
    got.push(`${n} ${s + 1}`);
    if (want[n] == null) fail(`no seat count set for ${n}`);
    else if (s !== want[n]) fail(`${n} seats ${s + 1} people, want ${want[n] + 1}`);
    if (v !== V.ownCar) V.disposeVehicle(v);
  }
  console.log("seats (driver included): " + got.join(", "));
}

/* ---- online setup: me and a friend, Sam ---- */
const sent = [];
NET.state = "on"; NET.id = "me"; NET.host = "me"; NET.name = "Abby";
NET.ws = { readyState: 1, send: (x) => sent.push(JSON.parse(x)), close() {} };
const SP = { x: 30, z: 0 }, G0 = landHeightAt(SP.x, SP.z, 0);
function footAt(x, z) {
  for (const k of ["f", "b", "l", "r", "hb", "atk", "nitro"]) K[k] = false;
  mouse.l = mouse.r = false; cp.lock = null; cp.aimT = 0;
  if (PS.riding) PS.endRide(true);
  if (P.session.mode !== "foot") { P.session.mode = "foot"; if (pl.attached) { m["00"].scene.attach(pl.rig.g); pl.attached = false; } }
  if (V.car !== V.ownCar) { V.set_car(V.ownCar); }
  pl.seat = 0; pl.air = null; pl.down = 0; pl.tumble = null; pl.tilt = 0; pl.seq = { phase: "idle", t: 0 };
  pl.pos.set(x, G0, z); pl.vel.set(0, 0, 0); pl.heading = 0;
  V.ownCar.pos.set(SP.x - 60, 0, SP.z - 60); V.ownCar.group.position.copy(V.ownCar.pos);   // out of reach
}
ON.addPeer("fr", "Sam");
const fr = NET.peers.get("fr");
const FCAR = { x: SP.x, z: SP.z + 6 };
const frState = (vx = 0) => ON.peerState({ t: "s", f: "fr", m: "d", p: [FCAR.x, G0, FCAR.z], h: 0, sp: 0, w: 0,
  v: { k: "jacked", ty: 0, c: 0x3366cc, x: FCAR.x, y: 0, z: FCAR.z, h: 0, vx, vz: 0, b: 0, hp: 77, wr: 0 } });
function friendDriving(vx = 0) {
  frState(vx); fr.veh.pos.set(FCAR.x, 0, FCAR.z); fr.veh.heading = 0; fr.veh.group.position.copy(fr.veh.pos); fr.veh.group.visible = true;
}
const sentK = (k) => sent.filter((o) => o.t === "d" && o.to === "fr" && o.k === k);
step(10);

/* ---- 2. tap E: take the car ---- */
{
  friendDriving();
  footAt(FCAR.x + fr.veh.halfW + 1.0, FCAR.z);
  if (PS.friendRideNear() !== fr) fail("standing at Sam's door, Sam's car isn't the one in reach");
  sent.length = 0;
  PS.ePress(fr); step(6, () => frState()); PS.eRelease(); step(2, () => frState());
  if (!sentK("yank").length) fail("a tap of E next to Sam's car didn't ask to pull them out");
  if (sentK("ride").length) fail("a tap of E asked for a seat");
  // Sam's game says they're out
  ON.directMsg({ t: "d", f: "fr", k: "yanked", ok: 1, v: { k: "jacked", ty: 0, c: 0x3366cc, x: FCAR.x, y: 0, z: FCAR.z, h: 0, vx: 0, vz: 0, hp: 77 } });
  const v = V.car;
  if (P.session.mode !== "enter" && P.session.mode !== "drive") fail(`after Sam was pulled out you're ${P.session.mode}, not getting in`);
  else if (v === fr.veh || v === V.ownCar) fail("you got into the wrong car");
  else {
    if (Math.hypot(v.pos.x - FCAR.x, v.pos.z - FCAR.z) > 0.01) fail("the car you took isn't where Sam's was");
    if (v.col !== 0x3366cc) fail("the car you took isn't Sam's colour");
    if (Math.round(v.health) !== 77) fail(`the car you took has ${v.health} health, Sam's had 77`);
    if (!V.vehicles.includes(v) || v.remote) fail("the car you took isn't yours to drive");
    if (fr.veh.group.visible) fail("Sam's copy of the car is still drawn on top of yours");
    let k = 0; while (P.session.mode !== "drive" && k++ < 60 * 20) step(1);
    if (P.session.mode !== "drive") fail("never got behind the wheel of the car you took");
    else ok("a tap of E pulled Sam out and you drove off in their car");
  }
  // too fast to pull out
  footAt(FCAR.x + 2.2, FCAR.z); friendDriving(12); sent.length = 0;
  PS.ePress(fr); step(3, () => frState(12)); PS.eRelease();
  if (sentK("yank").length) fail("a friend doing 43 km/h can be pulled out");
}

/* ---- 3. hold E: ride along ---- */
{
  footAt(FCAR.x + 2.2, FCAR.z); friendDriving(); sent.length = 0;
  PS.ePress(fr); step(Math.ceil(PS.E_HOLD * 60) + 6, () => frState());
  const asked = sentK("ride").length;
  PS.eRelease(); step(2, () => frState());
  if (!asked) fail(`holding E for ${PS.E_HOLD + 0.1} s next to Sam's car didn't ask for a seat`);
  if (sentK("yank").length) fail("holding E also tried to pull Sam out");
  if (asked) ok("holding E asked Sam for a seat");
}

/* ---- 4. pulled out of my own car ---- */
{
  footAt(SP.x, SP.z);
  const v = V.ownCar; v.pos.set(SP.x + 3, 0, SP.z + 20); v.heading = 0.4; v.vel.set(0, 0, 0); v.group.position.copy(v.pos);
  P.startEnter(v); let k = 0; while (P.session.mode !== "drive" && k++ < 60 * 20) { v.vel.set(0, 0, 0); step(1); }
  if (P.session.mode !== "drive") fail("couldn't get into my own car for the pull-out test");
  sent.length = 0;
  ON.directMsg({ t: "d", f: "fr", k: "yank" });
  const r = sent.find((o) => o.k === "yanked");
  if (P.session.mode !== "foot") fail(`pulled out, you're still ${P.session.mode}`);
  if (!r || !r.ok) fail("Sam wasn't told they got you out");
  else if (r.v.k !== "own" || Math.hypot(r.v.x - (SP.x + 3), r.v.z - (SP.z + 20)) > 0.1) fail("Sam was told the wrong car or spot");
  const SPN = m["06"].SPAWN;
  if (Math.hypot(v.pos.x - SPN.x, v.pos.z - SPN.z) > 0.1) fail("your own car didn't go home when Sam took it");
  step(90);
  if (!Number.isFinite(pl.pos.x)) fail("NaN after being pulled out");
  // a stolen car I was in leaves my world
  footAt(SP.x, SP.z);
  const jv = V.buildFromTraffic(T.TTYPES[0], 0xaa3322); jv.pos.set(SP.x + 3, 0, SP.z); jv.group.position.copy(jv.pos);
  P.startEnter(jv); k = 0; while (P.session.mode !== "drive" && k++ < 60 * 20) { jv.vel.set(0, 0, 0); step(1); }
  ON.directMsg({ t: "d", f: "fr", k: "yank" });
  if (V.vehicles.includes(jv)) fail("a stolen car someone took from you is still in your world");
  if (V.car !== V.ownCar) fail("after losing a stolen car the camera car isn't your own");
  step(30);
  // mid-race: refused
  footAt(SP.x, SP.z);
  const rv = V.buildFromTraffic(T.TTYPES[0], 0x22aa33); rv.pos.set(SP.x + 3, 0, SP.z); rv.group.position.copy(rv.pos);
  P.startEnter(rv); k = 0; while (P.session.mode !== "drive" && k++ < 60 * 20) { rv.vel.set(0, 0, 0); step(1); }
  rv.racing = true; sent.length = 0;
  ON.directMsg({ t: "d", f: "fr", k: "yank" });
  const r2 = sent.find((o) => o.k === "yanked");
  if (!r2 || r2.ok) fail("mid-race you could be pulled out");
  if (P.session.mode !== "drive") fail("a refused pull-out still took you out of the car");
  rv.racing = false;
  if (!bad) ok("pulled out: on foot, own car home, stolen car gone, never mid-race");
}

/* ---- 5. riding along: turn round and aim ---- */
{
  footAt(FCAR.x + 2.2, FCAR.z); friendDriving();
  PS.startRide(fr, 1);
  if (!PS.riding) fail("couldn't ride with Sam");
  else {
    C.set_carCamOff(0);
    K.l = true; step(30, () => frState()); K.l = false;
    const off1 = C.carCamOff;
    step(20, () => frState());
    if (Math.abs(off1) < 0.6) fail(`A turned a passenger's camera only ${deg(off1).toFixed(0)}° in half a second`);
    if (Math.abs(C.carCamOff) < Math.abs(off1) * 0.8) fail("a passenger's camera snapped back behind the car");
    // aim behind the car (and a bit to the left, the seat's own side) with the cursor, the camera turned round
    cp.inv.pistol.owned = true; cp.inv.pistol.mag = 12; cp.wi = WI.pistol;
    const at = new THREE.Vector3(FCAR.x + 6, 0.6, FCAR.z - 25), ndc = new THREE.Vector3(), cam = m["00"].camera;
    C.set_carCamOff(Math.PI); step(50, () => frState());   // let the camera swing round first
    const cursor = () => { ndc.copy(at).project(cam); if (ndc.z > 1) return; mouse.in = true; mouse.x = (ndc.x * 0.5 + 0.5) * 1280; mouse.y = (-ndc.y * 0.5 + 0.5) * 720; mouse.r = true; };
    step(40, () => { frState(); cursor(); });
    const r = pl.rig;
    r.g.updateWorldMatrix(true, true);
    const aimAt = cp.aimAt.clone(), yawWant = Math.atan2(aimAt.x - pl.pos.x, aimAt.z - pl.pos.z);
    if (Math.abs(RA.wrapA(Math.atan2(at.x - pl.pos.x, at.z - pl.pos.z) - yawWant)) > 0.15) fail('the cursor on a spot behind the car doesn\'t aim there');
    // the body turned
    const fwd = new THREE.Vector3(0, 0, 1).transformDirection(r.hips.matrixWorld); fwd.y = 0; fwd.normalize();
    const bodyYaw = Math.atan2(fwd.x, fwd.z);
    const legD = new THREE.Vector3(0, -1, 0).transformDirection(r.legL.matrixWorld); legD.y = 0; legD.normalize();
    const legYaw = Math.atan2(legD.x, legD.z);
    console.log(`riding, aiming ${deg(RA.wrapA(yawWant)).toFixed(0)}°: body ${deg(bodyYaw).toFixed(0)}°, thighs ${deg(legYaw).toFixed(0)}°, aim weight ${RA.RA.w.toFixed(2)}`);
    if (!(cp.aimT > 0)) fail("riding, holding aim doesn't aim");
    if (Math.abs(RA.wrapA(bodyYaw - 0)) < 1.4) fail(`aiming behind the car the body turns only ${deg(bodyYaw).toFixed(0)}° in the seat`);
    if (Math.abs(RA.wrapA(legYaw)) > 0.35) fail(`turning to aim, the thighs swing ${deg(legYaw).toFixed(0)}° out of the footwell`);
    const gm = C.gunModels[cp.wi];
    if (gm && gm.visible) {
      gm.updateWorldMatrix(true, false);
      const bar = new THREE.Vector3(0, -1, 0).transformDirection(gm.matrixWorld);
      const mz = gm.userData.muzzle.getWorldPosition(new THREE.Vector3());
      const off = deg(Math.acos(Math.min(1, bar.dot(aimAt.clone().sub(mz).normalize()))));
      console.log(`  pistol ${off.toFixed(1)}° off the aim`);
      if (off > 20) fail(`riding, the pistol points ${off.toFixed(1)}° off an aim behind the car`);
    } else fail("riding, no gun in hand while aiming");
    // my aim goes to friends
    sent.length = 0; ON.sendState();
    const st = sent.find((o) => o.t === "s");
    if (!st || !st.rd || st.ay == null || Math.abs(RA.wrapA(st.ay - RA.wrapA(yawWant))) > 0.15) fail(`my aim as a passenger isn't sent to friends (ay ${st && st.ay})`);
    mouse.r = false; mouse.in = false; cp.lock = null;
    step(120, () => frState());
    if (RA.RA.w > 0.05) fail("stopped aiming, the passenger stays turned");
    if (!bad) ok("riding along: the camera turns round, the body turns to an aim behind the car, the gun points at it, friends are told");
    PS.endRide(true);
  }
}

/* ---- 5b. a friend riding with Sam, aiming behind ---- */
{
  footAt(SP.x, SP.z - 20); friendDriving();
  ON.addPeer("jo", "Jo");
  const jo = NET.peers.get("jo");
  const LK = null;
  for (let i = 0; i < 30; i++) {
    frState();
    if (i % 5 === 0) ON.peerState({ t: "s", f: "jo", m: "f", p: [FCAR.x, G0, FCAR.z], h: 0, sp: 0, w: WI.pistol, a: 1, ay: 2.8, ap: 0, rd: ["fr", 1] });
    step(1);
  }
  jo.rig.g.updateWorldMatrix(true, true);
  const fwd = new THREE.Vector3(0, 0, 1).transformDirection(jo.rig.hips.matrixWorld); fwd.y = 0; fwd.normalize();
  const by = RA.wrapA(Math.atan2(fwd.x, fwd.z) - fr.veh.heading);
  console.log(`friend riding, aiming 160°: body turned ${deg(by).toFixed(0)}°`);
  if (Math.abs(by) < 1.4) fail(`a friend riding along and aiming behind is drawn turned only ${deg(by).toFixed(0)}°`);
  ON.removePeer("jo");
}

/* ---- 5c. Dec 14 (Abdallah: "the passenger player still can rotate 360 to aim"): out of your own window only ---- */
{
  const FIRE = await import("../src/game/19-melee-npc.js");
  // the arc itself: every direction lands on the seat's own side, between the front and back edges; inside it, unchanged
  let arcBad = 0;
  for (const side of [1, -1, 0]) for (let a = -180; a <= 180; a += 5) {
    const y = a / 57.2958, c = RA.clampRideYaw(y, side);
    if (side) {
      const own = c * side;
      if (own < RA.PASS.arcIn - 1e-6 || own > RA.PASS.arcOut + 1e-6) arcBad++;
      if (y * side >= RA.PASS.arcIn && y * side <= RA.PASS.arcOut && Math.abs(c - y) > 1e-6) arcBad++;
    } else if (Math.abs(c) < RA.PASS.bikeIn - 1e-6 || Math.abs(c) > RA.PASS.bikeOut + 1e-6) arcBad++;
  }
  if (arcBad) fail(`passenger aim arc: ${arcBad} directions land outside the seat's own side`);
  for (const p of [-1.2, -0.3, 0, 0.3, 1.2]) { const c = RA.clampRidePitch(p); if (c < RA.PASS.pitchDown - 1e-6 || c > RA.PASS.pitchUp + 1e-6) fail(`passenger pitch ${p} not limited`); }
  // riding for real in the front passenger seat (seat 0, the right) and the left back seat (seat 1)
  cp.inv.pistol.owned = true; cp.inv.pistol.mag = 12; cp.wi = WI.pistol;
  const cam = m["00"].camera, ndc = new THREE.Vector3();
  for (const seat of [0, 1]) {
    footAt(FCAR.x + 2.2, FCAR.z); friendDriving();
    PS.startRide(fr, seat);
    if (!PS.riding) { fail(`couldn't ride in seat ${seat}`); continue; }
    const side = PS.rideSide(fr.veh, seat);
    if (side !== (seat === 0 ? -1 : 1)) fail(`seat ${seat} is on side ${side}`);
    const ownSide = (yaw) => yaw * side >= RA.PASS.arcIn - 0.02 && yaw * side <= RA.PASS.arcOut + 0.02;
    cp.inv.pistol.mag = 12; cp.wi = WI.pistol; cp.reloadT = 0;
    // a. look across the car (to the far side) and aim: the view swings back to your own side
    C.set_carCamOff(-side * Math.PI / 2); mouse.in = false; mouse.r = true;
    step(40, () => frState());
    const camOff = RA.wrapA(C.carCamOff);
    if (!ownSide(camOff)) fail(`seat ${seat}: aiming, the camera still looks across the car (${deg(camOff).toFixed(0)}°)`);
    // b. the cursor on a spot ahead and across (through the windscreen and the driver): the aim is pulled to your side
    C.set_carCamOff(0); step(2, () => frState());
    const across = new THREE.Vector3(FCAR.x - side * 8, 0.8, FCAR.z + 14);
    let yawAim = 0, twMax = 0, wrong = 0;
    step(40, (i) => {
      frState();
      ndc.copy(across).project(cam);
      if (ndc.z < 1) { mouse.in = true; mouse.x = (ndc.x * 0.5 + 0.5) * 1280; mouse.y = (-ndc.y * 0.5 + 0.5) * 720; }
      mouse.r = true;
      if (cp.aimAt) { yawAim = RA.wrapA(Math.atan2(cp.aimAt.x - pl.pos.x, cp.aimAt.z - pl.pos.z) - fr.veh.heading); if (i > 10 && !ownSide(yawAim)) wrong++; }
      twMax = Math.max(twMax, Math.abs(RA.RA.twist));
      if (RA.RA.twist * side < -0.05) wrong++;
    });
    if (!cp.aimAt) fail(`seat ${seat}: no aim point`);
    else if (wrong) fail(`seat ${seat}: aiming across the car, the aim or the body turned to the far side (${deg(yawAim).toFixed(0)}°)`);
    if (twMax > RA.TWIST + 1e-3) fail(`seat ${seat}: the body turned ${deg(twMax).toFixed(0)}° in the seat`);
    // c. the shot goes where the clamped aim says, never across
    cp.inv.pistol.mag = 12; cp.reloadT = 0;
    FIRE.playerFire();
    const shotYaw = RA.wrapA(pl.heading - fr.veh.heading);
    if (!ownSide(shotYaw)) fail(`seat ${seat}: the shot went across the car (${deg(shotYaw).toFixed(0)}°)`);
    // d. straight back over your shoulder: held at the back edge, still your side
    const back = new THREE.Vector3(FCAR.x, 0.8, FCAR.z - 30);
    const pt = back.clone(); PS.clampRideAt(pt);
    const by = RA.wrapA(Math.atan2(pt.x - pl.pos.x, pt.z - pl.pos.z) - fr.veh.heading);
    if (!ownSide(by)) fail(`seat ${seat}: straight back isn't held at your own side's back edge (${deg(by).toFixed(0)}°)`);
    // e. my aim sent to friends is the clamped one
    sent.length = 0; ON.sendState();
    const st = sent.find((o) => o.t === "s");
    if (!st || st.ay == null || !ownSide(st.ay)) fail(`seat ${seat}: the aim sent to friends isn't on my side (${st && st.ay})`);
    console.log(`seat ${seat} (${side > 0 ? "left" : "right"}): camera ${deg(camOff).toFixed(0)}°, aim at a spot across ${deg(yawAim).toFixed(0)}°, shot ${deg(shotYaw).toFixed(0)}°, body turn up to ${deg(twMax).toFixed(0)}°`);
    mouse.r = false; mouse.in = false;
    step(30, () => frState());
    PS.endRide(true);
  }
  // f. a friend riding on the left (seat 1) whose (old) game sends an aim across to the right: drawn turned to the left
  footAt(SP.x, SP.z - 20); friendDriving();
  ON.addPeer("jo", "Jo");
  const jo = NET.peers.get("jo");
  for (let i = 0; i < 30; i++) {
    frState();
    if (i % 5 === 0) ON.peerState({ t: "s", f: "jo", m: "f", p: [FCAR.x, G0, FCAR.z], h: 0, sp: 0, w: WI.pistol, a: 1, ay: -2.0, ap: 0, rd: ["fr", 1] });
    step(1);
  }
  jo.rig.g.updateWorldMatrix(true, true);
  const jf = new THREE.Vector3(0, 0, 1).transformDirection(jo.rig.hips.matrixWorld); jf.y = 0; jf.normalize();
  const jy = RA.wrapA(Math.atan2(jf.x, jf.z) - fr.veh.heading);
  console.log(`friend on the left aiming across to the right: drawn turned ${deg(jy).toFixed(0)}°`);
  if (jy < -0.05) fail(`a friend on the left seat is drawn turned across the car (${deg(jy).toFixed(0)}°)`);
  ON.removePeer("jo");
  if (!bad) ok("passengers aim only out of their own window: camera, aim, body, shot, what friends see");
}

/* ---- 6. keys: F gets in and out, E is "use", X kicks ---- */
{
  ON.removePeer("fr"); NET.state = "off"; NET.ws = null;
  const IH = await import("../src/game/33-input-handlers.js");
  const CF = await import("../src/config.js");
  const { ui } = await import("../src/game/ctx.js");
  ui.menuCtl ||= {}; ui.menuCtl.current = { isOpen: false, open() {}, close() {} };
  ui.setStarted ||= () => {}; ui.garageApi ||= { current: null };
  const press = (code, fn = IH.onKeyDown) => fn({ code, key: code.slice(-1).toLowerCase(), repeat: false, shiftKey: false, target: {}, preventDefault() {} });
  const tap = (code) => { press(code); press(code, IH.onKeyUp); };
  // not your own car: footAt parks that out of reach (inside a block, where a push now takes you straight out)
  const v = V.vehicles.find((c) => !c.isHeli && !c.isBike && !c.ai && !c.wreck && c !== V.ownCar);
  const atCar = () => { footAt(v.pos.x + Math.cos(v.heading) * (v.halfW + 0.8), v.pos.z - Math.sin(v.heading) * (v.halfW + 0.8)); v.vel.set(0, 0, 0); step(2); };
  atCar();
  if (!P.nearestVehicle(2.8)) fail("key test: standing next to the car, it isn't in reach");
  tap("KeyE"); step(2);
  if (P.session.mode !== "foot") fail(`E next to a car should do nothing now, but you're ${P.session.mode}`);
  else ok("E next to a car doesn't get you in");
  tap("KeyF"); let k = 0; while (P.session.mode !== "drive" && k++ < 60 * 10) { v.vel.set(0, 0, 0); step(1); }
  if (P.session.mode !== "drive") fail(`F next to a car didn't get you in (${P.session.mode})`); else ok("F gets you in");
  tap("KeyF"); k = 0; while (P.session.mode !== "foot" && k++ < 60 * 10) { v.vel.set(0, 0, 0); step(1); }
  if (P.session.mode !== "foot") fail(`F in a stopped car didn't get you out (${P.session.mode})`); else ok("F gets you out");
  press("KeyX"); const atk = K.atk; press("KeyX", IH.onKeyUp);
  if (!atk || K.atk) fail("X isn't the kick / fire key"); else ok("X is the kick / fire key");
  const old = CF.migrateCfg({ ver: 4, binds: { ...CF.DEFAULT_BINDS, enter: "KeyE", attack: "KeyF", jump: "KeyJ" } });
  const B = { ...CF.DEFAULT_BINDS, ...old.binds };
  if (B.enter !== "KeyF" || B.attack !== "KeyX" || B.use !== "KeyE" || B.jump !== "KeyJ") fail(`old saved keys didn't move: enter ${B.enter}, attack ${B.attack}, use ${B.use}, jump ${B.jump}`);
  else ok("a save on the old defaults moves to F / E / X and keeps a changed key");
  const mine = CF.migrateCfg({ ver: 4, binds: { enter: "KeyR", attack: "KeyL" } });
  if (mine.binds.enter !== "KeyR" || mine.binds.attack !== "KeyL") fail("a changed enter / kick key was reset");
}

NET.state = "off"; NET.ws = null;
console.log(bad ? `\n${bad} seat check(s) failed` : "seats OK");
process.exit(bad ? 1 : 0);

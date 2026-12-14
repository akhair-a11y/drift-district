// check:bikecrash — bikes don't fly away (Abdallah, Dec 14), in the real game code:
//  1. shoot the rider off a traffic bike doing 54 km/h: the rider comes off at about the bike's speed, low over the
//     road; the bike never speeds up, tips onto its side within a second and scrapes to a stop like a real bike
//     (12 to 30 m, within 5 s), not the slow 25 m+ roll of a free car;
//  2. an explosion 2 m from a parked riderless bike slides it (no more than 13 m/s, stops within 20 m), not launched;
//     a bike you can ride (not traffic) gets the same limit;
//  3. a car hitting a ridden bike hard knocks the rider off, and ploughs through (Abdallah, Dec 14: "you bounce off when
//     you hit a biker"): the car keeps going forward with most of its speed, the bike is shoved away faster than it was
//     going and spins; a slow nudge into a bike doesn't throw the car back either;
//  3b. online: my car into a friend's bike keeps most of its speed; on the bike, a friend's car shoves me and knocks me
//     off; a guest's car into the host's bike keeps going and tells the host to knock the rider off;
//  4. no NaN.
// Exit code 1 on any failure.   npm run check:bikecrash
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const THREE = await import("three");
const T = m["07"], D = m["10"], V = m["04"], PD = m["08"];
let bad = 0;
const fail = (msg) => { bad++; console.log("FAIL " + msg); };
const ok = (msg) => console.log("ok: " + msg);
const BT = T.TTYPES.find((ty) => ty.bike);
const X0 = 40, Z0 = 0;
function bike(speed, rider = true) {
  const t = T.traffic[0];
  t.type = BT; t.pos.set(X0, 0, Z0); t.heading = 0; t.speed = speed; t.vel.set(0, 0, speed);
  t.mode = speed > 0 ? "ai" : "free"; t.riderGone = !rider; t.driverDead = false; t.tilt = rider ? 0 : 1.4; t.ang = 0; t.freeT = 0;
  t.dmg = 0; t.wreck = false; t.burnT = 0;
  return t;
}
const run = (t, sec, each) => {
  const dt = 1 / 60;
  for (let i = 0; i < Math.round(sec * 60); i++) { if (t.mode === "free") T.updateTrafficFree(t, dt); T.renderTraffic(dt); each && each(i * dt); }
};

/* ---- 1. shot off at 54 km/h ---- */
{
  const t = bike(15);
  const peds0 = PD.peds.filter((p) => p.state === "down").length;
  D.trafficOccupantHit(t, new THREE.Vector3(X0, BT.body[3] + 0.8, Z0), new THREE.Vector3(1, 0, 0), false);
  if (!t.riderGone) fail("a shot at the rider didn't knock them off");
  const rider = PD.peds.find((p) => p.state === "down" && Math.abs(p.pos.x - X0) < 0.01 && Math.abs(p.pos.z - Z0) < 0.01);
  if (!rider) fail("no rider came off the bike");
  else {
    const hv = Math.hypot(rider.vel.x, rider.vel.z);
    console.log(`rider off at ${hv.toFixed(1)} m/s across, ${rider.vel.y.toFixed(1)} m/s up (bike 15 m/s)`);
    if (hv > 15 * 1.3) fail(`the rider is thrown at ${hv.toFixed(1)} m/s, faster than the bike was going`);
    if (hv < 15 * 0.5) fail(`the rider stops dead (${hv.toFixed(1)} m/s) instead of carrying on`);
    if (rider.vel.y > 3.5) fail(`the rider is thrown ${rider.vel.y.toFixed(1)} m/s up into the air`);
  }
  let vmax = 0, tiltAt1 = 0, stopT = -1, nan = false;
  run(t, 6, (s) => {
    const sp = Math.hypot(t.vel.x, t.vel.z); vmax = Math.max(vmax, sp);
    if (s < 1 && s + 1 / 60 >= 1) tiltAt1 = Math.abs(t.tilt);
    if (stopT < 0 && sp < 0.05) stopT = s;
    if (![t.pos.x, t.pos.z, t.heading, t.tilt].every(Number.isFinite)) nan = true;
  });
  const dist = Math.hypot(t.pos.x - X0, t.pos.z - Z0);
  console.log(`bike: top ${vmax.toFixed(1)} m/s after the shot, on its side ${(tiltAt1 * 57.3).toFixed(0)}° at 1 s, stopped after ${stopT.toFixed(1)} s and ${dist.toFixed(1)} m`);
  if (nan) fail("NaN in the bike");
  if (vmax > 15.01) fail(`the bike speeds up to ${vmax.toFixed(1)} m/s when the rider is shot`);
  if (tiltAt1 < 1.2) fail(`after 1 s the riderless bike leans only ${(tiltAt1 * 57.3).toFixed(0)}°`);
  if (stopT < 0 || stopT > 5) fail(`the riderless bike is still sliding after 5 s`);
  if (dist < 12 || dist > 30) fail(`the riderless bike stopped ${dist.toFixed(1)} m on (want 12 to 30 m)`);
  if (!bad) ok("shot off at 54 km/h: rider carries on low, bike tips over and scrapes to a stop");
}

/* ---- 2. explosions ---- */
{
  const b0 = bad;
  const t = bike(0, false);
  D.explodeAt(X0 - 2, Z0, 1, null, false);
  const v0 = Math.hypot(t.vel.x, t.vel.z);
  run(t, 6);
  const dist = Math.hypot(t.pos.x - X0, t.pos.z - Z0);
  console.log(`explosion 2 m away: bike pushed to ${v0.toFixed(1)} m/s, slid ${dist.toFixed(1)} m`);
  if (v0 > 13) fail(`an explosion launches a bike at ${v0.toFixed(1)} m/s`);
  if (dist > 20) fail(`a bike slid ${dist.toFixed(1)} m from an explosion`);
  if (t.vel.length() > 0.05) fail("a bike pushed by an explosion never stops");
  // a bike you can ride
  const rb = V.buildFromTraffic(BT, 0x3355aa);
  rb.pos.set(X0 + 60, 0, Z0); rb.vel.set(0, 0, 0); rb.group.position.copy(rb.pos);
  D.explodeAt(X0 + 58, Z0, 1, null, false);
  const rv = rb.vel.length();
  console.log(`explosion 2 m from a rideable bike: ${rv.toFixed(1)} m/s`);
  if (rv > 13) fail(`an explosion launches a rideable bike at ${rv.toFixed(1)} m/s`);
  V.disposeVehicle(rb);
  if (bad === b0) ok("explosions slide bikes away, they aren't launched");
}

/* ---- 3. a car hits a ridden bike ---- */
{
  const b0 = bad;
  const t = bike(8); t.mode = "free";   // (free: no road path needed; still ridden)
  m["05"].player.pos.set(X0 + 4, 0, Z0); m["05"].session.mode = "foot";   // the traffic around you is what's simulated
  const v = V.buildFromTraffic(T.TTYPES.find((ty) => ty.name === "sedan"), 0x999999);
  v.pos.set(X0, 0, Z0 - 2.6); v.heading = 0; v.vel.set(0, 0, 22); v.group.position.copy(v.pos);
  // the collision pass is in updateTraffic: run it with only this bike in play
  const keep = T.traffic.map((o) => o.mode);
  for (const o of T.traffic) if (o !== t) o.mode = "off";
  const spawn = T.traffic.map((o) => o);
  let minVz = 99;
  for (let i = 0; i < 40; i++) {
    for (const o of T.traffic) if (o !== t) { o.mode = "off"; o.pos.set(9999, 0, 9999); }
    v.pos.z += v.vel.z / 60;
    T.updateTraffic(1 / 60, 100 + i / 60);
    minVz = Math.min(minVz, v.vel.z);
  }
  const bsp = Math.hypot(t.vel.x, t.vel.z);
  console.log(`car 22 m/s into a bike at 8 m/s: car slowed to ${minVz.toFixed(1)} m/s, bike shoved to ${bsp.toFixed(1)} m/s, spin ${Math.abs(t.ang).toFixed(2)}`);
  if (!t.riderGone) fail("a car at 79 km/h into a bike at 29 km/h didn't knock the rider off");
  else ok("a hard hit from a car knocks the rider off");
  if (minVz < 22 * 0.85) fail(`hitting a bike slowed the car from 22 to ${minVz.toFixed(1)} m/s: it bounced off`);
  else ok("the car ploughs through, losing only a little speed");
  if (bsp < 12) fail(`the bike was only shoved to ${bsp.toFixed(1)} m/s by a car at 22 m/s`);
  // a slow nudge into a stopped bike: the car doesn't spring back
  {
    const t2 = bike(0); t2.tilt = 0; t2.riderGone = false;
    v.pos.set(X0, 0, Z0 - 1.9); v.heading = 0; v.vel.set(0, 0, 3); v.group.position.copy(v.pos);
    let back = 99;
    for (let i = 0; i < 30; i++) {
      for (const o of T.traffic) if (o !== t2) { o.mode = "off"; o.pos.set(9999, 0, 9999); }
      v.pos.z += v.vel.z / 60; T.updateTraffic(1 / 60, 200 + i / 60); back = Math.min(back, v.vel.z);
    }
    console.log(`car at 3 m/s into a standing bike: lowest car speed ${back.toFixed(2)} m/s`);
    if (back < 2.2) fail(`a slow nudge into a bike knocked the car back (${back.toFixed(2)} m/s)`);
    else ok("a slow nudge pushes the bike aside, the car rolls on");
  }
  V.disposeVehicle(v);
  T.traffic.forEach((o, i) => { if (o !== t) o.mode = keep[i]; });
  void spawn; void b0;
}

/* ---- 3b. online ---- */
{
  const ON = await import("../src/game/31-online-sync.js");
  const NET = m["00"].net, P = m["05"];
  const mine = V.buildFromTraffic(T.TTYPES.find((ty) => ty.name === "sedan"), 0x888888);
  const theirs = ON.buildRemoteVehicle({ k: "t", ty: T.TTYPES.indexOf(BT), c: 0x2244aa });
  V.set_car(mine); P.session.mode = "drive";
  mine.pos.set(X0, 0, Z0 - 2.5); mine.heading = 0; mine.vel.set(0, 0, 20);
  theirs.pos.set(X0, 0, Z0); theirs.heading = Math.PI / 2; theirs.vel.set(0, 0, 0);
  for (let i = 0; i < 20; i++) { mine.pos.z += mine.vel.z / 60; ON.remoteVehContact(theirs, true); }
  console.log(`my car 20 m/s into a friend's bike: ${mine.vel.z.toFixed(1)} m/s after`);
  if (mine.vel.z < 17) fail(`my car bounced off a friend's bike (${mine.vel.z.toFixed(1)} m/s)`);
  else ok("online: my car ploughs through a friend's bike");
  // now I'm the one on the bike, a friend's car hits me
  const myBike = V.buildFromTraffic(BT, 0x22aa44);
  const theirCar = ON.buildRemoteVehicle({ k: "t", ty: T.TTYPES.findIndex((ty) => ty.name === "sedan"), c: 0x777777 });
  V.set_car(myBike); myBike.bail = false;
  myBike.pos.set(X0 + 30, 0, Z0); myBike.heading = Math.PI / 2; myBike.vel.set(0, 0, 0);
  theirCar.pos.set(X0 + 30, 0, Z0 - 2.4); theirCar.heading = 0; theirCar.vel.set(0, 0, 18);
  for (let i = 0; i < 10; i++) { theirCar.pos.z += 18 / 60; ON.remoteVehContact(theirCar, true); }
  console.log(`on my bike, a friend's car at 18 m/s: shoved to ${myBike.vel.length().toFixed(1)} m/s, knocked off ${!!myBike.bail}`);
  if (!myBike.bail) fail("a friend's car hitting my bike didn't knock me off");
  if (myBike.vel.length() < 10) fail("a friend's car barely moved my bike");
  else ok("online: a friend's car shoves my bike and knocks me off");
  // a guest's car into the host's bike
  const sent = []; NET.state = "on"; NET.host = "h"; NET.id = "g"; NET.ws = { readyState: 1, send: (x) => sent.push(JSON.parse(x)) };
  const t = bike(0); t.tilt = 0; t.riderGone = false; t.mode = "free"; t.nx = X0; t.nz = Z0; t.nh = 0; t.nt = 0;
  V.set_car(mine); mine.pos.set(X0, 0, Z0 - 2.5); mine.heading = 0; mine.vel.set(0, 0, 20);
  for (const o of T.traffic) if (o !== t) { o.mode = "off"; o.pos.set(9999, 0, 9999); }
  for (let i = 0; i < 12; i++) { mine.pos.z += mine.vel.z / 60; try { ON.guestTraffic(1 / 60); } catch (e) { fail("guestTraffic: " + e.message); break; } }
  const tp = sent.find((x) => x.k === "tp" || x.t === "tp" || (x.e && x.e.k === "tp"));
  console.log(`guest car into the host's bike: ${mine.vel.z.toFixed(1)} m/s after, told host: ${JSON.stringify(tp || null)}`);
  if (mine.vel.z < 17) fail(`a guest's car bounced off the host's bike (${mine.vel.z.toFixed(1)} m/s)`);
  if (!tp || !(tp.kn >= 1 || (tp.e && tp.e.kn >= 1))) fail("a guest's car into the host's bike didn't tell the host to knock the rider off");
  else ok("online guest: the car keeps going, the host is told to knock the rider off");
  NET.state = "off"; NET.ws = null; P.session.mode = "foot";
}

console.log(bad ? `\n${bad} bike crash check(s) failed` : "bikecrash OK");
process.exit(bad ? 1 : 0);

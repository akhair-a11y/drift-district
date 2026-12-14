// check:bikecrash — bikes don't fly away (Abdallah, Dec 14), in the real game code:
//  1. shoot the rider off a traffic bike doing 54 km/h: the rider comes off at about the bike's speed, low over the
//     road; the bike never speeds up, tips onto its side within a second and scrapes to a stop like a real bike
//     (12 to 30 m, within 5 s), not the slow 25 m+ roll of a free car;
//  2. an explosion 2 m from a parked riderless bike slides it (no more than 13 m/s, stops within 20 m), not launched;
//     a bike you can ride (not traffic) gets the same limit;
//  3. a car hitting a ridden bike hard knocks the rider off;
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
  for (let i = 0; i < 20 && !t.riderGone; i++) {
    for (const o of T.traffic) if (o !== t) { o.mode = "off"; o.pos.set(9999, 0, 9999); }
    v.pos.z += v.vel.z / 60;
    T.updateTraffic(1 / 60, 100 + i / 60);
  }
  if (!t.riderGone) fail("a car at 79 km/h into a bike at 29 km/h didn't knock the rider off");
  else ok("a hard hit from a car knocks the rider off");
  V.disposeVehicle(v);
  T.traffic.forEach((o, i) => { if (o !== t) o.mode = keep[i]; });
  void spawn; void b0;
}

console.log(bad ? `\n${bad} bike crash check(s) failed` : "bikecrash OK");
process.exit(bad ? 1 : 0);

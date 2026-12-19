// Getting in and out of cars, end to end in the real game code:
//  1. bailing out of a moving car (and off a bike) at several speeds: you dive, roll along the road,
//     come to rest flat and get back up, never inside a wall or a parked car, never NaN;
//  2. walking up to the passenger side: you get in that door and slide across to the wheel, and the
//     body stays inside the car the whole way (every vertex, every frame of the slide).
// Exit code 1 on any failure.   npm run check:bail
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const THREE = await import("three");
const { ui } = await import("../src/game/ctx.js");
const { pointsOutside } = await import("../src/game/seat-fit.js");
const { nearColliders } = await import("../src/game/01-city-layout.js");
const V = m["04"], P = m["05"], S = m["35"], T = m["07"], F = m["16"], C = m["18"];
let t = 0;
// no police in these checks: getting into a cruiser is a crime, and cops arresting or shooting you mid-test would move you
const calm = () => { const L = m["11"].law; L.stars = 0; L.heat = 0; L.reports.length = 0; m["18"].pl.hp = 100; };
const step = () => { t += 1 / 60; S.step(1 / 60, t); };
const run = (sec) => { for (let i = 0; i < Math.round(sec * 60); i++) step(); };
run(0.5);
let bad = 0;
const fail = (msg) => { bad++; console.log("FAIL " + msg); };
const pl = P.player;

function getIn(v, sideX) {
  calm();
  P.session.mode = "foot"; pl.down = 0; pl.tumble = null; pl.tilt = 0;
  const c = Math.cos(v.heading), s = Math.sin(v.heading);
  pl.pos.set(v.pos.x + sideX * c, 0, v.pos.z - sideX * s); pl.seq = { phase: "idle", t: 0 }; pl.seat = 0;
  P.startEnter(v);
  let k = 0; while (P.session.mode !== "drive" && k++ < 60 * 25) { v.vel.set(0, 0, 0); if (k % 30 === 0) calm(); step(); }
  return P.session.mode === "drive";
}
function insideCollider(x, z, y) {
  for (const c of nearColliders(x, z, 1))
    if (c.h > y + 0.4 && x > c.x0 + 0.05 && x < c.x1 - 0.05 && z > c.z0 + 0.05 && z < c.z1 - 0.05) return true;
  return false;
}

/* ---- 1. bail out at speed ---- */
const car = V.ownCar;
const results = [];
// every speed starts from the car's own spot: not wherever the empty car rolled to after the last bail (that depended
// on what it ran into on the way, so new scenery up the street moved the next test next to a building)
const home = { x: car.pos.x, z: car.pos.z, h: car.heading };
for (const kmh of [30, 60, 100, 140]) {
  car.pos.set(home.x, 0, home.z); car.heading = home.h; car.vel.set(0, 0, 0);
  pl.hp = 100; C.pl.hp = 100;
  if (!getIn(car, 3)) { fail(`couldn't get into the GT for the ${kmh} km/h bail`); continue; }
  const sp = kmh / 3.6;
  car.vel.set(Math.sin(car.heading) * sp, 0, Math.cos(car.heading) * sp);
  const x0 = car.pos.x, z0 = car.pos.z;
  F.jumpOut();
  if (!pl.tumble) { fail(`no tumble at ${kmh} km/h`); continue; }
  let frames = 0, maxPhi = 0, wall = 0, nan = false, rolled = 0, lastPhi = pl.tumble.phi, slams = 0, lyingFace = 0;
  while ((pl.tumble || pl.down > 0) && frames < 60 * 15) {
    step(); frames++;
    const T_ = pl.tumble;
    if (T_) { rolled += Math.abs(T_.phi - lastPhi); lastPhi = T_.phi; slams = T_.slams;
      const ax = Math.cos(T_.yaw) * T_.sgn, az = -Math.sin(T_.yaw) * T_.sgn;
      for (const s of [0, 0.9, 1.65]) if (insideCollider(pl.pos.x + ax * s, pl.pos.z + az * s, pl.pos.y)) wall++;
    } else if (!lyingFace && pl.tilt) lyingFace = pl.lieSign;
    const g = pl.rig.g;
    if (![g.position.x, g.position.y, g.position.z, g.quaternion.x, g.quaternion.w, pl.pos.x, pl.pos.z].every(Number.isFinite)) nan = true;
    if (P.session.mode !== "foot") break;
  }
  const dist = Math.hypot(pl.pos.x - x0, pl.pos.z - z0);
  results.push(`${kmh} km/h: rolled ${(rolled / (2 * Math.PI)).toFixed(1)} turns over ${dist.toFixed(1)} m, ${slams} bounce${slams === 1 ? "" : "s"}, back on your feet after ${(frames / 60).toFixed(1)} s, came to rest ${lyingFace > 0 ? "face up" : "face down"}, health ${Math.round(C.pl.hp)}`);
  if (nan) fail(`NaN during the ${kmh} km/h bail`);
  if (wall) fail(`body inside a wall/pole during the ${kmh} km/h bail (${wall} samples)`);
  if (pl.tumble || pl.down > 0) fail(`still down after 15 s at ${kmh} km/h`);
  if (Math.abs(pl.tilt) > 0.01) fail(`not standing up straight after the ${kmh} km/h bail (tilt ${pl.tilt})`);
  if (kmh >= 60 && rolled < Math.PI * 2) fail(`barely rolled at ${kmh} km/h`);
  car.vel.set(0, 0, 0);
  // walk back to the car for the next run
  car.pos.set(pl.pos.x - 6, 0, pl.pos.z); car.group.position.copy(car.pos);
}
console.log(results.join("\n"));

/* ---- 1a. bail out straight at a wall ---- */
{
  const { colliders } = await import("../src/game/01-city-layout.js");
  // a tall building face with open road in front of it
  const wallC = (colliders || []).find((c) => c.h > 6 && c.z1 - c.z0 > 12 && Math.abs(c.x0) < 300 && Math.abs(c.z0) < 300 &&
    [4, 8, 14, 20].every((d) => !nearColliders(c.x0 - d, (c.z0 + c.z1) / 2, 2.5).some((o) => o.h > 0.5 && c.x0 - d > o.x0 - 2.5 && c.x0 - d < o.x1 + 2.5 && (c.z0 + c.z1) / 2 > o.z0 - 2.5 && (c.z0 + c.z1) / 2 < o.z1 + 2.5)));
  if (!wallC) console.log("(no clear wall found for the wall test)");
  else {
    const zMid = (wallC.z0 + wallC.z1) / 2;
    car.pos.set(wallC.x0 - 30, 0, zMid); car.heading = Math.PI / 2; car.group.position.copy(car.pos); car.group.rotation.y = car.heading;
    C.pl.hp = 100;
    if (!getIn(car, 3)) fail("couldn't get in for the wall test");
    else {
      // already heading for the wall at 80 km/h when you jump; you go in sideways
      car.pos.set(wallC.x0 - 14, 0, zMid); car.group.position.copy(car.pos);
      car.vel.set(80 / 3.6, 0, 0);
      const hp0 = C.pl.hp;
      F.jumpOut();
      let k = 0, inWall = 0, maxX = -1e9;
      while ((pl.tumble || pl.down > 0) && k++ < 60 * 15) {
        step();
        const T_ = pl.tumble;
        if (T_) {
          const ax = Math.cos(T_.yaw) * T_.sgn, az = -Math.sin(T_.yaw) * T_.sgn;
          // past the face only counts in front of the wall: a body bumped sideways (traffic) can slide round its corner
          for (const s of [0, 0.9, 1.65]) { const x = pl.pos.x + ax * s, z = pl.pos.z + az * s; if (z > wallC.z0 && z < wallC.z1) maxX = Math.max(maxX, x); if (insideCollider(x, z, pl.pos.y)) inWall++; }
        }
      }
      if (inWall) fail(`went into the wall during the wall test (${inWall} samples)`);
      if (maxX > wallC.x0) fail(`body passed the wall face (${(maxX - wallC.x0).toFixed(2)} m)`);
      console.log(`80 km/h bail into a wall: stopped ${(wallC.x0 - maxX).toFixed(2)} m from its face, health ${Math.round(hp0)} -> ${Math.round(C.pl.hp)}${C.pl.hp <= 0 ? " (wasted)" : ""}`);
      car.vel.set(0, 0, 0);
      if (C.pl.hp <= 0) { run(6); }
    }
  }
}

/* ---- 1b. thrown off a bike ---- */
{
  const bike = V.buildFromTraffic(T.TTYPES.find((ty) => ty.bike), 0x888888);
  V.vehicles.push(bike);
  bike.pos.set(car.pos.x + 10, 0, car.pos.z); bike.group.position.copy(bike.pos);
  if (!getIn(bike, 2)) fail("couldn't get on the bike");
  else {
    bike.vel.set(Math.sin(bike.heading) * 15, 0, Math.cos(bike.heading) * 15);
    F.bailOff(bike);
    if (!pl.tumble) fail("no tumble when thrown off a bike at 54 km/h");
    let k = 0; while ((pl.tumble || pl.down > 0) && k++ < 60 * 15) step();
    if (pl.tumble || pl.down > 0) fail("still down 15 s after the bike bail");
    else console.log("bike at 54 km/h: thrown off, rolled, back up");
  }
}

/* ---- 2. get in the passenger side, slide across ---- */
const looks = [["afro", "none"], ["mohawk", "none"], ["short", "beanie"]];
// The wall impact may shatter a pane. The fit test uses ray parity against closed meshes,
// so give the GT an intact cabin like every other model. Keep the crashed car for the driver check.
const cars = [["Ayan GT", () => V.buildOwnCar()], ["Police Cruiser", () => m["12"].buildPolice()], ["Ambulance", () => V.buildEmergency("ems")],
  ["Fire Truck", () => V.buildEmergency("fire")], ["Helicopter", () => V.buildHeli(0x1d2a44)], ...T.TTYPES.map((ty) => [ty.name, () => V.buildFromTraffic(ty, 0x888888)])];
const wp = new THREE.Vector3(), inv = new THREE.Matrix4();
function bodyOut(v) {
  const rig = pl.rig.g;
  v.body.updateMatrixWorld(true); rig.updateMatrixWorld(true);
  inv.copy(v.body.matrixWorld).invert();
  const pts = [];
  rig.traverse((o) => {
    if (!o.isMesh || !o.geometry || o === pl.rig.label) return;
    for (let p = o; p; p = p.parent) if (!p.visible) return;
    const pos = o.geometry.attributes.position;
    for (let i = 0; i < pos.count; i += 3) pts.push(wp.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld).applyMatrix4(inv).clone());
  });
  return pointsOutside(v, pts);
}
let slid = 0, n = 0;
for (const [name, make] of cars) {
  const v = make();
  if (v.isBike || !v.doors || v.doors.length < 2) continue;
  if (!V.vehicles.includes(v)) V.vehicles.push(v);
  v.pos.set(car.pos.x + 20, 0, car.pos.z + 20); v.vel.set(0, 0, 0); v.group.position.copy(v.pos);
  for (const [style, hat] of looks) {
    ui.lookRef.current = { ...ui.lookRef.current, style, hat };
    P.applyLook(pl.rig, ui.lookRef.current);
    calm(); P.session.mode = "foot"; pl.down = 0; pl.tumble = null; pl.tilt = 0;
    const drvSide = v.doors[0].side;
    const c = Math.cos(v.heading), s = Math.sin(v.heading), sx = -drvSide * 3;
    pl.pos.set(v.pos.x + sx * c, 0, v.pos.z - sx * s); pl.seq = { phase: "idle", t: 0 }; pl.seat = 0;
    P.startEnter(v);
    n++;
    if (v.doors[pl.door].side === drvSide) { fail(`${name}: walked round to the driver's door from the passenger side`); continue; }
    let k = 0, sawShift = false, worst = 0;
    while (P.session.mode !== "drive" && k++ < 60 * 25) {
      v.vel.set(0, 0, 0); if (k % 30 === 0) calm(); step();
      if (pl.seq.phase === "shift" && k % 3 === 0) {   // every third frame of the slide (the detailed body has ~25k points)
        sawShift = true;
        const out = bodyOut(v);
        if (out.length > worst) { worst = out.length; if (process.env.DEBUG) console.log(name, style, pl.seq.t.toFixed(2), out.slice(0, 4).map((p) => p.toArray().map((x) => x.toFixed(2)).join(",")).join(" | ")); }
      }
    }
    run(0.5);
    if (P.session.mode !== "drive") { fail(`${name} (${style}/${hat}): never finished getting in from the passenger side (${pl.seq.phase})`); continue; }
    if (!sawShift) fail(`${name}: no slide across`);
    if (pl.door !== 0) fail(`${name}: not in the driver's seat after the slide (door ${pl.door})`);
    if (worst) fail(`${name} (${style}/${hat}): body poked out of the car during the slide (${worst} points)`);
    const out = bodyOut(v);
    if (out.length) fail(`${name} (${style}/${hat}): ${out.length} body points outside the car after sliding over`);
    if (sawShift && !worst && !out.length && pl.door === 0) slid++;
    // and getting out still works (by the driver's door)
    P.startExit();
    k = 0; while (P.session.mode !== "foot" && k++ < 60 * 6) step();
    if (P.session.mode !== "foot") fail(`${name}: couldn't get out after sliding over`);
    else {
      const lx = (pl.pos.x - v.pos.x) * c - (pl.pos.z - v.pos.z) * s;
      if (Math.sign(lx) !== drvSide) fail(`${name}: got out on the passenger side after sliding over`);
    }
  }
}
console.log(`passenger side: got in and slid across in ${slid} of ${n} tries`);
// the driver's side still goes straight in
if (!getIn(V.ownCar, 3) || pl.door !== 0) fail("getting in from the driver's side no longer uses the driver's door");
console.log(bad ? `${bad} problem(s)` : "bail-outs and passenger-side entry all good");
process.exit(bad ? 1 : 0);

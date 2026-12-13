// Fit check: nobody sitting in any vehicle may poke out of it (head, hair/hat, shoulders).
// Builds every drivable vehicle with the real game code (headless) and checks each seat
// against the vehicle's meshes. Exit code 1 if any seat can't be fitted.   npm run check:fit
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const V = m["04"], T = m["07"];
const { seatFit, seatPokesOut, pointsOutside } = await import("../src/game/seat-fit.js");
const THREE = await import("three");
const { seatLocal } = m["25"];
const verbose = process.argv.includes("-v");
const designs = [["Ayan GT (own car)", () => V.ownCar], ["Police Cruiser", () => m["12"].buildPolice()],
  ["Ambulance", () => V.buildEmergency("ems")], ["Fire Truck", () => V.buildEmergency("fire")], ["Helicopter", () => V.buildHeli(0x2c8a5a)]];
for (const ty of T.TTYPES) designs.push([`${ty.name} (stolen traffic)`, () => V.buildFromTraffic(ty, 0x888888)]);
let bad = 0;
const t0 = Date.now();
for (const [name, make] of designs) {
  const v = make();
  if (v.isBike) { if (verbose) console.log(`ok   ${name}: open bike, rider sits on top`); continue; }
  const seats = [];
  // every door's seat (what the driver gets) and every passenger seat, exactly as the game fits them
  v.doors.forEach((d, k) => { if (!d.dummy) seats.push([`door ${k}`, v.seatX ?? d.side * 0.42, v.spec.seatY, d.hingeZ - 0.52, () => seatFit(v, v.seatX ?? d.side * 0.42, v.spec.seatY, d.hingeZ - 0.52)]); });
  const offered = m["25"].rideSeats(v), full = v.isHeli ? 2 : v.twoSeater ? 1 : 3;
  if (offered < full) console.log(`note ${name}: ${full - offered} back seat(s) too tight for a passenger, so the game doesn't offer them`);
  for (let k = 0; k < offered; k++) {
    const p = seatLocal(v, k, new THREE.Vector3(), true);
    seats.push([`passenger ${k}`, p.x, p.y, p.z, () => { const q = seatLocal(v, k, new THREE.Vector3()); return { ...q, x: q.x, y: q.y, z: q.z, rec: q.rec, legsOut: q.legsOut, ok: !seatPokesOut(v, q.x, q.y, q.z, q.rec), why: seatPokesOut(v, q.x, q.y, q.z, q.rec) }; }]);
  }
  for (const [seat, x, y, z, fit] of seats) {
    const f = fit();
    const before = verbose ? seatPokesOut(v, x, y, z) : null;
    if (!f.ok) { bad++; console.log(`FAIL ${name} ${seat}: ${f.why}`); }
    else if (f.legsOut) { bad++; console.log(`FAIL ${name} ${seat}: feet poke out (no leg angle keeps them in the footwell)`); }
    else if (verbose) console.log(`ok   ${name} ${seat}${before ? ` (unfitted: ${before} out)` : ""}: recline ${f.rec}, legs ${f.leg}, lower ${(-(f.y - y)).toFixed(2)}, back ${(z - f.z).toFixed(2)}`);
  }
}
// interiors (interior.js): seats and steering wheel are visual only, but they must stay inside the car too, both
// before anyone has sat in the back (seats at their nominal spots) and once every seat has been fitted.
// (Door cards sit between the closed door skin and the body and only show when a door opens, so they aren't tested.)
{
  const { furnish } = await import("../src/game/interior.js");
  for (const [name, make] of designs) {
    const v = make();
    if (v.isBike || v.isHeli) continue;
    seatFit(v, v.seatX ?? v.doors[0].side * 0.42, v.spec.seatY, v.doors[0].hingeZ - 0.52);
    for (const stage of ["nominal", "fitted"]) {
      if (stage === "fitted") { const n = m["25"].rideSeats(v); for (let k = 0; k < n; k++) seatLocal(v, k, new THREE.Vector3()); }
      furnish(v, true);
      if (v.interiorOut.length) { bad++; console.log(`FAIL ${name} interior (${stage} seats): ${v.interiorOut.join(" ")} stick out of the body`); }
      else if (verbose) console.log(`ok   ${name}: interior inside (${stage} seats)`);
    }
  }
}
// traffic drivers (drawn by 07-traffic.js in see-through cars): head and body must sit inside too
for (const ty of T.TTYPES) {
  if (!T.SEE_THRU[ty.name]) continue;
  const v = V.buildFromTraffic(ty, 0x888888), b = ty.body, u = ty.up;
  const d = T.driverSpot(ty), pts = [];
  for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2; for (const el of [0, 0.6, 1.2, 1.5707]) pts.push(new THREE.Vector3(d.dx + 0.105 * Math.cos(el) * Math.sin(a), d.hy + 0.125 * Math.sin(el), d.dz - 0.02 + 0.115 * Math.cos(el) * Math.cos(a))); }
  for (const sx of [-0.2, 0.2]) for (const sz of [-0.14, 0.14]) pts.push(new THREE.Vector3(d.dx + sx, d.hy - 0.13, d.dz + sz));
  const out = pointsOutside(v, pts);
  if (out.length) { bad++; console.log(`FAIL traffic driver in ${ty.name}: ${out.length} point(s) outside`); }
  else if (verbose) console.log(`ok   traffic driver in ${ty.name}`);
}
console.log(bad ? `${bad} seat(s) let the occupant poke out` : `all seats fit (${designs.length} vehicles, ${((Date.now() - t0) / 1000).toFixed(1)} s)`);
process.exit(bad ? 1 : 0);

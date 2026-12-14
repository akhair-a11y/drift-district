// check:copcap (QA, Dec 14): a long chase must not fill the city with officers on foot.
// Found by the QA police soak: with 5 stars held (the iamgod cheat keeps them forever), every police car that pulls
// up sends out two officers; the car is cleared once it is out of view, a new car comes and sends out two more, and
// officers on foot are never sent home while you're wanted. After 8-12 minutes 30+ of the city's 44 pedestrians are
// armed officers round you and no civilians are left.
// The run: iamgod on, 5 stars held, 10 simulated minutes, alternating 2 minutes driving round town and 2 minutes on
// foot. Fails if more than COP_CAP officers are on foot near you at once, or fewer than half the pedestrians are
// civilians at the end.   npm run check:copcap
import { bootGame } from "./headless.mjs";

const COP_CAP = +(process.env.COP_CAP || 14), MIN = +(process.env.MIN || 10);
let rs = 4;
const rnd = () => ((rs = (rs * 16807) % 2147483647) / 2147483647);
const m = await bootGame();
const L = m["01"], CB = m["02"], V = m["04"], P = m["05"], K = m["06"].keys, PD = m["08"], D = m["10"], W = m["11"], C = m["18"], S = m["35"];
let bad = 0;
const fail = (msg) => { bad++; console.log("FAIL " + msg); };
C.set_god(true);
P.session.mode = "drive"; V.set_car(V.ownCar);
let goal = { x: 0, z: 0 }, stillT = 0, t = 0, maxNear = 0, maxAt = 0;
const newGoal = () => { const a = L.roadPos[Math.floor(rnd() * L.roadPos.length)], b = (rnd() * 2 - 1) * (L.HALF - 40); goal = rnd() < 0.5 ? { x: a, z: b } : { x: b, z: a }; };
newGoal();
for (let f = 0; f < MIN * 3600; f++) {
  t += 1 / 60;
  W.law.stars = 5; W.law.heat = W.STAR_HEAT[5]; W.law.lastSeen = D.simNow; C.pl.hp = 100;
  if (f % 7200 === 0 && f > 0) {
    const p = (P.session.mode === "drive" ? V.car : P.player).pos;
    if (P.session.mode === "drive") { P.session.mode = "foot"; P.player.pos.set(p.x + 3, CB.landHeightAt(p.x + 3, p.z, 20), p.z); }
    else { P.session.mode = "drive"; V.set_car(V.ownCar); V.ownCar.pos.set(p.x, 0, p.z); V.ownCar.vel.set(0, 0, 0); }
  }
  if (P.session.mode === "drive") {
    const v = V.car, dx = goal.x - v.pos.x, dz = goal.z - v.pos.z;
    if (Math.hypot(dx, dz) < 25 || f % 2400 === 0) newGoal();
    let e = Math.atan2(dx, dz) - v.heading; while (e > Math.PI) e -= 2 * Math.PI; while (e < -Math.PI) e += 2 * Math.PI;
    K.f = true; K.l = e > 0.15; K.r = e < -0.15; K.hb = Math.abs(e) > 1.4 && v.vel.length() > 12;
    stillT = v.vel.length() < 1 ? stillT + 1 / 60 : 0;
    if (stillT > 2) { K.f = false; K.b = true; if (stillT > 3.2) { stillT = 0; K.b = false; newGoal(); } } else K.b = false;
    if (v.wreck || v.health <= 0) { v.health = 100; v.wreck = false; }
  } else { for (const k in K) K[k] = false; K.f = rnd() < 0.5; }
  S.step(1 / 60, t);
  if (f % 60) continue;
  const me = (P.session.mode === "drive" ? V.car : P.player).pos;
  const near = PD.peds.filter((q) => q.cop && q.state === "cop" && Math.hypot(q.pos.x - me.x, q.pos.z - me.z) < 150).length;
  if (near > maxNear) { maxNear = near; maxAt = t; }
}
const cops = PD.peds.filter((q) => q.cop).length;
console.log(`after ${MIN} min at 5 stars: most officers on foot near you at once ${maxNear} (at ${(maxAt / 60).toFixed(1)} min); officers now ${cops} of ${PD.peds.length} pedestrians`);
if (maxNear > COP_CAP) fail(`${maxNear} officers on foot near you at once (cap ${COP_CAP})`);
if (cops > PD.peds.length / 2) fail(`${cops} of ${PD.peds.length} pedestrians are officers: the city has run out of civilians`);
console.log(bad ? `${bad} failure(s)` : "copcap OK");
process.exit(bad ? 1 : 0);

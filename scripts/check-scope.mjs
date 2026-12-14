// Sniper scope movement (stage 14 P1), in the real game code:
//  while scoped, W walks where the scope looks, S backs away, D steps to the right of the view and A to the left
//  (they were all flipped, because "forward" was taken from a camera that sits in front of you when scoped);
//  the normal third-person camera still walks you forward with W.
import { bootGame } from "./headless.mjs";
const m = await bootGame();
const P = m["05"], S = m["35"], C = m["18"], K = m["06"].keys, W = m["11"], I = m["06"];
const pl = P.player, cp = C.pl; m["07"].traffic.length = 0; m["08"].peds.length = 0;
let t = 0; const step = () => { t += 1 / 60; S.step(1 / 60, t); W.law.stars = 0; cp.hp = 100; };
const problems = []; const fail = (s) => problems.push(s);
// (the redeveloped map, stage 27: an open level spot of its own instead of the old map's middle)
const NEWM = (await import("../src/game/map-mode.js")).NEWMAP, ORG = NEWM ? (await import("./test-spots.mjs")).openSpot(60) : { x: 0, y: 0, z: 0 };
P.session.mode = "foot"; pl.pos.set(ORG.x, ORG.y, ORG.z);
cp.inv.sniper.owned = true; cp.inv.sniper.mag = 5; cp.inv.sniper.res = 50; cp.wi = C.WI.sniper;
for (let i = 0; i < 60; i++) step();
const ALL = [["f", "W", 1, 0], ["r", "D", 0, 1], ["b", "S", -1, 0], ["l", "A", 0, -1]];
const keyTest = (label, want, list = ALL) => {
  for (const [k, name, wf, wr] of list) {
    pl.pos.set(ORG.x, pl.pos.y, ORG.z); pl.vel.set(0, 0, 0); for (let i = 0; i < 10; i++) step();
    const cs = I.camState, fx = cs.look.x - cs.pos.x, fz = cs.look.z - cs.pos.z, L = Math.hypot(fx, fz);
    const x0 = pl.pos.x, z0 = pl.pos.z; K[k] = true; for (let i = 0; i < 40; i++) step(); K[k] = false;
    const dx = pl.pos.x - x0, dz = pl.pos.z - z0, d = Math.hypot(dx, dz) || 1;
    const f = (dx * fx + dz * fz) / L / d, r = (dx * -fz + dz * fx) / L / d;   // (-fz, fx) is the view's right
    if (want() !== true) fail(`${label}: not in the expected camera mode for ${name}`);
    if (d < 0.8) fail(`${label}: ${name} barely moved (${d.toFixed(2)} m)`);
    else if (f * wf + r * wr < 0.9) fail(`${label}: ${name} went the wrong way (forward ${f.toFixed(2)}, right ${r.toFixed(2)})`);
  }
};
keyTest("third person", () => !C.scoped, ALL.slice(0, 1));   // the chase camera swings round behind you on the others
C.mouse.r = true; for (let i = 0; i < 40; i++) step();
keyTest("sniper scope", () => C.scoped);
// turn while scoped, then walk: still where the scope looks
C.set_camYaw(C.camYaw + 1.1); for (let i = 0; i < 20; i++) step();
keyTest("sniper scope, turned", () => C.scoped);
C.mouse.r = false; for (let i = 0; i < 20; i++) step();
if (problems.length) { console.error(problems.join("\n")); console.error(`${problems.length} problem(s)`); process.exit(1); }
console.log("scope OK (W/A/S/D follow the view in the scope; W still walks forward in third person)");
process.exit(0);

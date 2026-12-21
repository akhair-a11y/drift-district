import { bootGame } from "./headless.mjs";
const m = await bootGame();
const S = m["35"];
let t = 0; const run = (sec) => { for (let i = 0; i < Math.round(sec * 60); i++) { t += 1 / 60; S.step(1 / 60, t); } };
const settle = async (n = 40) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)); };
run(1); await settle(); run(0.2); await settle(); run(0.2); await settle(); run(0.2); await settle(); run(0.2);
const A = await import("../src/game/activity.js");
const AP = await import("../src/game/activity-places.js");
for (const id of ["convoy-ambush","prison-break","hostage-walkup","hostage-offices","base-raid"]) {
  const d = A.actDef(id); let p = null; try { p = AP.place(id); } catch (e) { p = e.message; }
  console.log(id, !!d, d && d.canStart && d.canStart(), p && Math.round(p.x), p && Math.round(p.z));
}
const CV = await import("../src/game/missions/convoy.js");
for (let li = 0; li < 3; li++) { const lp = CV.convoyLoop(li); console.log("loop", li, lp && Math.round(lp.len)); }
console.log(CV.convoySpots());
const RS = await import("../src/game/missions/rescue.js");
const P = RS.prisonPlace(); console.log("prison", P && P.start, P && P.safe, P && P.R.out);
const HG = await import("../src/game/missions/hostage.js");
for (const H of HG.hostagePlaces()) console.log(H.def.id, Math.round(H.lot.x), Math.round(H.lot.z), H.door, H.start, H.safe);
const BR = await import("../src/game/missions/base-raid.js");
console.log(BR.baseSpots());
const TY = await import("../src/game/tank-yard.js"); console.log("yard", TY.YARD && TY.YARD.bays.map(b=>!!b.v));
process.exit(0);

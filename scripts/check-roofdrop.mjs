// QA: a helicopter coming down hard onto the roofs of the hollow buildings (walls plus a roof: Ayan Autos, Race HQ,
// the style studio, the gun shop, the respray canopy) lands on the roof and never drops into the building.
// Every roof is at least 4.8 m up, so the heli going below 4 m over one is a fall through it.
// npm run check:roofdrop   (exit 1 on any fall-through)
import { bootGame } from "./headless.mjs";
const m = await bootGame();
await m["39"].warmupAll();
const { ui } = await import("../src/game/ctx.js");
ui.menuCtl.current = { isOpen: false, open: () => {}, close: () => {} };
const V = m["04"], P = m["05"], K = m["06"].keys, S = m["35"], C = m["18"], W = m["11"];
const G17 = await import("../src/game/17-garage-style.js"), R26 = await import("../src/game/26-race-core.js");
const GS = await import("../src/game/gunshop.js"), H13 = await import("../src/game/13-police-heli-hq.js"), BK = await import("../src/game/bank.js");
C.set_god(true);
const mid = (b) => [(b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2];
const spots = [
  ["Ayan Autos", [G17.GARAGE.x, G17.GARAGE.z]],
  ["Race HQ", mid(R26.RHQ)],
  ["style studio", [G17.STYLE.x, G17.STYLE.z]],
  ["gun shop", mid(GS.GUNSHOP)],
  ["respray canopy", [H13.RESPRAY.x, H13.RESPRAY.z]],
  ["Meridian Trust bank", [BK.BANK.x, (BK.BANK.z0 + BK.BANK.z1) / 2]],
];
const heli = V.buildHeli(0x2c8a5a); V.vehicles.push(heli);
let bad = 0, t = 0;
for (const [name, [x, z]] of spots) for (const fps of [60, 30, 20]) for (const [dx, dz] of [[0, 0], [2.5, -1.5]]) for (const vy of [-8, -30]) {
  for (const k in K) K[k] = false;
  V.set_car(heli); P.session.mode = "drive";
  heli.pos.set(x + dx, 18, z + dz); heli.vel.set(0, 0, 0); heli.vy = vy; heli.heading = 0.4;
  heli.airborne = true; heli.spool = 1; heli.coll = -1; heli.health = 1e9; heli.wreck = false; heli.roll = 0; heli.pitch = 0;
  heli.group.position.copy(heli.pos);
  K.nitro = true;   // Shift: full descent
  let low = 1e9;
  for (let f = 0; f < 3 * fps; f++) {
    W.law.stars = 0; t += 1 / fps; S.step(1 / fps, t);
    if (P.session.mode !== "drive") break;
    low = Math.min(low, heli.pos.y);
  }
  if (low < 4) { bad++; console.log(`FAIL ${name}: heli at ${fps} fps coming down at ${-vy} m/s dropped to ${low.toFixed(2)} m, inside the building`); }
}
K.nitro = false;
console.log(bad ? `${bad} roof drop(s) went through` : `ok   helicopters land on the roofs of ${spots.map((s) => s[0]).join(", ")}`);
process.exit(bad ? 1 : 0);

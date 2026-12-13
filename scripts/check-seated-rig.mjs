// End-to-end fit check: the real player character gets into every car through the real door
// animation, wearing each of the biggest looks (afro, mohawk, long and wavy hair, bob, braids, every hat, both builds, jacket, hoodie, boots), and every
// vertex of the seated body must end up inside the car (the helicopter too). Exit code 1 if anything pokes out.
// Slower than check-seat-fit.mjs (about 20 s).   npm run check:rig
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const THREE = await import("three");
const { ui } = await import("../src/game/ctx.js");
const { pointsOutside } = await import("../src/game/seat-fit.js");
const V = m["04"], P = m["05"], S = m["35"], T = m["07"];
let t = 0;
// no police in these checks: getting into a cruiser is a crime, and cops arresting or shooting you mid-test would move you
const calm = () => { const L = m["11"].law; L.stars = 0; L.heat = 0; L.reports.length = 0; m["18"].pl.hp = 100; };
const run = (sec) => { for (let i = 0; i < Math.round(sec * 60); i++) { t += 1 / 60; S.step(1 / 60, t); } };
run(0.5);
// the biggest looks: hair that reaches furthest, every hat, both builds, the bulkiest clothes
const looks = [["afro", "none"], ["mohawk", "none"], ["long", "none"], ["short", "cap"], ["short", "beanie"],
  ["wavy", "none", { gender: "f", topType: "jacket", shoeType: "boots" }], ["bob", "beret", { gender: "f", topType: "hoodie" }],
  ["braids", "none", { gender: "f", botType: "shorts" }], ["afro", "headband", { topType: "jacket", facial: "beard", shades: true }],
  ["pony", "cap", { topType: "hoodie", shoeType: "boots" }], ["sidepart", "none", { topType: "shirt", botType: "joggers" }]];
const cars = [["Ayan GT", () => V.ownCar], ["Police Cruiser", () => m["12"].buildPolice()], ["Ambulance", () => V.buildEmergency("ems")],
  ["Fire Truck", () => V.buildEmergency("fire")], ["Helicopter", () => V.buildHeli(0x2c8a5a)], ...T.TTYPES.map((ty) => [ty.name, () => V.buildFromTraffic(ty, 0x888888)])];
const wp = new THREE.Vector3(), inv = new THREE.Matrix4();
let bad = 0, n = 0;
const t0 = Date.now();
for (const [name, make] of cars) {
  const v = make();
  if (v.isBike || !v.doors) continue;   // open bikes: the rider sits on top by design
  if (!V.vehicles.includes(v)) V.vehicles.push(v);
  for (const [style, hat, extra] of looks) {
    ui.lookRef.current = { ...ui.lookRef.current, gender: "m", topType: "tee", botType: "pants", shoeType: "sneakers", facial: "none", shades: false, ...extra, style, hat };
    P.applyLook(P.player.rig, ui.lookRef.current);
    calm();
    P.session.mode = "foot";
    P.player.pos.set(v.pos.x + 3, 0, v.pos.z); P.player.seq = { phase: "idle", t: 0 }; P.player.seat = 0;
    P.startEnter(v);
    let k = 0; while (P.session.mode !== "drive" && k++ < 60 * 25) { v.vel.set(0, 0, 0); if (k % 30 === 0) calm(); run(1 / 60); }   // parked; traffic and people can slow the walk round
    run(1);
    n++;
    if (P.session.mode !== "drive") { bad++; console.log(`FAIL ${name} (${style}/${hat}): never finished getting in (${P.player.seq.phase}, door ${P.player.door}, t ${P.player.seq.t.toFixed(1)}, heading ${v.heading.toFixed(2)}, car at ${v.pos.x.toFixed(1)},${v.pos.z.toFixed(1)} moving ${v.vel.length().toFixed(1)}, me at ${P.player.pos.x.toFixed(1)},${P.player.pos.z.toFixed(1)})`); continue; }
    const rig = P.player.rig.g;
    v.body.updateMatrixWorld(true); rig.updateMatrixWorld(true);
    inv.copy(v.body.matrixWorld).invert();
    const pts = [];
    rig.traverse((o) => {
      if (!o.isMesh || !o.geometry || o === P.player.rig.label) return;
      for (let p = o; p; p = p.parent) if (!p.visible) return;
      const pos = o.geometry.attributes.position;
      for (let i = 0; i < pos.count; i += 2) pts.push(wp.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld).applyMatrix4(inv).clone());
    });
    const out = pointsOutside(v, pts);
    if (out.length) {
      bad++;
      const top = out.reduce((a, p) => (p.y > a.y ? p : a));
      console.log(`FAIL ${name} (${style}/${hat}): ${out.length} of ${pts.length} body points outside the car, highest at ${top.x.toFixed(2)}, ${top.y.toFixed(2)}, ${top.z.toFixed(2)}`);
    }
    P.session.mode = "foot"; v.driver = null;
  }
}
console.log(bad ? `${bad} of ${n} seatings let the body poke out` : `the seated character stays inside every car (${n} seatings, ${((Date.now() - t0) / 1000).toFixed(0)} s)`);
process.exit(bad ? 1 : 0);

// check:newcars: stage 15.4, the muscle car and the pickup (CC0 models from the "Rally Cars Low Poly 3D Models" pack,
// packed by tools/cars/pack-car.mjs; src/game/car-model.js). Headless, real game code:
//   both are in traffic (a share of the spawns, the spawn shares still add up to one) and carjackable into a full car
//   each wears its model: one door a side with the model's door skin, swinging on the model's hinge, seats behind it
//   the seat-fit hull is never drawn and stops no bullet; the cabin lining and dashboard are there
//   the muscle car drives like one (quicker than a sedan, slower than the supercar, its own V8 sound), the pickup is
//   heavier than a sedan
//   the credit for the pack is in assets/models/CREDITS-cars.md
// (Model packing, seats, dents and the NEW/CLASSIC switch: check:model. Breaking windows: check:glassbreak and
// check:trafficglass. Both list these two cars.)
import { bootGame } from "./headless.mjs";
import { readFileSync } from "node:fs";

const m = await bootGame();
const V = m["04"], T = m["07"];
const CM = await import("../src/game/car-model.js");
let bad = 0;
const fail = (msg) => { bad++; console.log("FAIL " + msg); };
const ok = (msg) => console.log("ok   " + msg);

const sum = T.TTYPES.reduce((s, t) => s + t.weight, 0);
if (Math.abs(sum - 1) > 1e-9) fail(`traffic spawn shares add up to ${sum}, not 1 (the last types would never spawn)`);
for (const [name, label, col] of [["muscle", "Muscle Car", 0xd2461a], ["pickup", "Pickup", 0x1c2a52]]) {
  const ty = T.TTYPES.find((t) => t.name === name);
  if (!ty) { fail(`no ${name} in traffic`); continue; }
  if (!(ty.weight > 0)) fail(`${name}: never spawns`);
  if (CM.MODEL_OF[name] !== name || !CM.MODELS[name]) fail(`${name}: no model`);
  if (!T.TSHAPE[name] || !T.TSHAPE[name].neu) fail(`${name}: instanced traffic doesn't wear the model`);
  const v = V.buildFromTraffic(ty, col);
  if (v.name !== label) fail(`${name}: called "${v.name}"`);
  if (!v.cm || v.cm.key !== name) { fail(`${name}: not dressed with its model`); continue; }
  const P = CM.carModel(name);
  if (v.doors.length !== 2) fail(`${name}: ${v.doors.length} doors (the model has one a side)`);
  for (const d of v.doors) {
    const want = P["DoorF" + (d.side > 0 ? "L" : "R")];
    if (!d.skin || d.skin.geometry !== want.geo) fail(`${name}: a door doesn't wear the model's door`);
    want.geo.computeBoundingBox();
    if (Math.abs(d.pivot.position.z - want.geo.boundingBox.max.z) > 0.03) fail(`${name}: a door's hinge is ${d.pivot.position.z.toFixed(2)}, the model's door front is ${want.geo.boundingBox.max.z.toFixed(2)}`);
    if (!(d.hingeZ - 0.52 < d.pivot.position.z - 0.3)) fail(`${name}: the seat isn't behind the door's hinge`);
  }
  let hull = null;
  v.group.traverse((o) => { if (o.userData.fitHull) hull = o; });
  if (!hull) fail(`${name}: no seat-fit hull`);
  else if (hull.material.colorWrite !== false || hull.material.depthWrite !== false || !hull.material.transparent || hull.castShadow) fail(`${name}: the seat-fit hull would show (draws colour, depth or a shadow)`);
  if (!P.Liner || !P.Dash) fail(`${name}: no cabin lining or dashboard`);
  if (v.spec !== V.HANDLING[name]) fail(`${name}: doesn't use its own handling`);
  ok(`${label}: in traffic (${(ty.weight * 100).toFixed(0)}% of spawns), dressed, ${v.doors.length} doors on the model's hinges`);
  V.disposeVehicle(v);
}
const H = V.HANDLING;
if (!(H.muscle.engine > H.sedan.engine && H.muscle.maxSpd > H.sedan.maxSpd && H.muscle.maxSpd < H.super.maxSpd)) fail("the muscle car isn't between the sedan and the supercar");
if (H.muscle.sound !== "muscle") fail("the muscle car doesn't use the V8 sound");
if (!(H.pickup.mass > H.sedan.mass)) fail("the pickup isn't heavier than a sedan");
ok("handling: muscle car between sedan and supercar with the V8 sound, pickup heavier than a sedan");
const credits = readFileSync(new URL("../assets/models/CREDITS-cars.md", import.meta.url), "utf8");
if (!/Rally Cars Low Poly 3D Models/.test(credits) || !/Kayque Rotondo/.test(credits) || !/CC0/.test(credits)) fail("assets/models/CREDITS-cars.md doesn't credit the rally car pack (CC0, Kayque Rotondo)");
else ok("assets/models/CREDITS-cars.md credits the rally car pack");
console.log(bad ? `check:newcars: ${bad} problem(s)` : "check:newcars passed");
process.exit(bad ? 1 : 0);

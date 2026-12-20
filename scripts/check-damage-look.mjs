// check:damagelook — stage 15.1 damage stages. For every car design: hits bring it down through light, moderate,
// heavy and critical damage, and each stage shows (scratched paint, cracked glass, headlamps out, small flames),
// a wreck turns burnt (sooty glass, matte paint), repair puts every material back, a friend's car (health set
// from a snapshot, no hits) shows the same stage, and no shared window material is ever changed in place.
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const V = m["04"], T = m["07"], D = m["10"];
const L = await import("../src/game/damage-look.js");
let failed = 0;
const fail = (msg) => { failed++; console.error("FAIL:", msg); };
const ty = (n) => T.TTYPES.find((t) => t.name === n);
const makers = {
  gt: () => V.ownCar,
  sedan: () => V.buildFromTraffic(ty("sedan"), 0x2f5d9c),
  suv: () => V.buildFromTraffic(ty("suv"), 0xe8e8e6),
  super: () => V.buildFromTraffic(ty("super"), 0xd81b1b),
  van: () => V.buildFromTraffic(ty("van"), 0xdedcd6),
  bus: () => V.buildFromTraffic(ty("bus"), 0xf2b531),
  police: () => m["12"].buildPolice(),
  fire: () => V.buildEmergency("fire"),
};
const glassSnap = (mat) => [mat.opacity, mat.roughness, mat.map, mat.color.getHex()].join();
const shared = [V.glassMat, V.shapeGlassMat], before = shared.map(glassSnap);
const mats = (v) => { const out = []; v.group.traverse((o) => { if (o.isMesh && !o.isInstancedMesh) out.push(...[].concat(o.material)); }); return out; };
const kinds = (v) => mats(v).map((x) => x.userData.damaged).filter(Boolean);
const setTo = (v, h) => {   // hits from the side until health is at or below h
  let guard = 0;
  while (v.health > h && guard++ < 50) D.damageVehicle(v, Math.min(9, v.health - h + 0.6), v.pos.x + 1.2, v.pos.z, false);
  D.vehicleFx(v, 0.016);
};
for (const [name, make] of Object.entries(makers)) {
  const v = make();
  v.pos.set(0, 0, 0); v.heading = 0; v.wreck = false; v.health = 100; v.racing = false;
  D.repairVehicle(v);
  const r0 = v.paint.roughness, glass0 = mats(v).length;
  D.vehicleFx(v, 0.016);
  if (L.damageStage(v) !== 0 || kinds(v).length) fail(`${name}: a clean car shows damage`);
  setTo(v, 75);
  if (L.damageStage(v) !== 1) fail(`${name}: at ${v.health.toFixed(0)} health it isn't light damage`);
  if (!(v.paint.roughness > r0 + 0.05)) fail(`${name}: light damage doesn't scratch the paint (${r0} -> ${v.paint.roughness})`);
  if (kinds(v).length) fail(`${name}: glass cracked at light damage`);
  setTo(v, 50);
  const cr = kinds(v).filter((k) => k === "cracked").length;
  if (L.damageStage(v) !== 2 || !cr) fail(`${name}: moderate damage has no cracked glass (${cr})`);
  setTo(v, 30);
  if (L.damageStage(v) !== 3) fail(`${name}: not heavy at ${v.health.toFixed(0)}`);
  if ((v.lamps || []).some((x) => x.visible)) fail(`${name}: headlamps still lit at heavy damage`);
  setTo(v, 8);
  if (L.damageStage(v) !== 4) fail(`${name}: not critical at ${v.health.toFixed(0)}`);
  D.explodeVehicle(v); D.vehicleFx(v, 0.016);
  if (!kinds(v).includes("sooty") || kinds(v).includes("cracked")) fail(`${name}: the wreck's glass isn't sooty`);
  if (!(v.paint.roughness > 0.8)) fail(`${name}: the wreck's paint isn't burnt matte (${v.paint.roughness})`);
  D.repairVehicle(v); D.vehicleFx(v, 0.016);
  if (kinds(v).length) fail(`${name}: repair left damaged glass`);
  if (Math.abs(v.paint.roughness - r0) > 1e-6) fail(`${name}: repair didn't restore the paint`);
  if (mats(v).length !== glass0) fail(`${name}: material count changed`);
  // a friend's car: only its health arrives
  v.health = 45; D.vehicleFx(v, 0.016);
  if (!kinds(v).includes("cracked")) fail(`${name}: a car whose health is set from a snapshot shows no cracks`);
  D.repairVehicle(v);
  console.log(`${name}: ok (cracked windows ${cr})`);
}
if (shared.map(glassSnap).join("|") !== before.join("|")) fail("a shared window material was changed in place");
if (!L.crackedOf(V.glassMat).map) fail("cracked glass has no crack texture");
// Effects pack only visible slots, even across expiration and ring-buffer reuse.
const P = m["05"], S = m["00"], mesh = P.pMesh2;
S.camera.position.set(0, 0, 0);
P.updateParts(10);
if (mesh.visible || mesh.count) fail("idle particles still drawn");
const head = P.pHead;
P.spawnP(10, 0, 0, 5, 1, 0, .05, .2, 0xffd07a);
P.spawnP(12, 0, 0, 0, 2, 0, .35, .6, 0xff7a1a);
P.spawnP(14, 0, 0, 0, 10, 0, .28, .55, 0xbceaff);
P.updateParts(.05);
const mat = mesh.instanceMatrix.array;
if (!mesh.visible || mesh.count !== 3 || mesh.instanceMatrix.updateRange.count !== 48 ||
    P.parts[head].v.y >= 1 || Math.abs(mat[4]) < .05 || P.parts[(head + 2) % P.PCOUNT].v.y >= 10)
  fail("spark or spray motion, stretch or packed uploads");
const red = mesh.instanceColor.array[3];
P.updateParts(.16);
if (mesh.count !== 2 || mat[12] !== 12 || mesh.instanceColor.array[0] !== red || !(P.pAlpha[0] > 0))
  fail("flame did not move into expired slot with its color and opacity");
P.updateParts(1);
for (let i = 0; i <= P.PCOUNT; i++) P.spawnP(100, 0, 0, 0, 0, 0, .3, .8, 0xb9a184);
S.gfxFlags.hdr = false;
P.updateParts(.1);
if (mesh.count) fail("distant dust still rendered in standard graphics");
S.gfxFlags.hdr = true;
P.updateParts(.1);
if (mesh.count !== P.PCOUNT || mat[5] >= mat[0] || mesh.instanceColor.array.length !== P.PCOUNT * 3)
  fail("dust shape or pool capacity");
console.log("particle instances idle 0, impact 3, after expiry 2, distant standard 0, HDR", mesh.count);
if (failed) { console.error(`check:damagelook FAILED (${failed})`); process.exit(1); }
console.log("check:damagelook passed");
process.exit(0);

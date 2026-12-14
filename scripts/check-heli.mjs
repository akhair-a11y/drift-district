// Helicopter model checks (headless, real game code):
//  1. the fuselage is a closed, outward-facing shell (seat fit depends on it): cabin points in, points just outside out;
//  2. it stays light enough for 3 to 4 players in the browser (triangle and draw-call budget);
//  3. spinning up blurs the blades into a disc and flashes the beacons; parked, the blades are solid;
//  4. a crash dents the shell and a repair restores it; disposing one helicopter leaves the shared parts intact for the rest;
//  5. the police helicopter builds and animates.
// Exit code 1 on any failure.   npm run check:heli
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const THREE = await import("three");
const { pointsOutside } = await import("../src/game/seat-fit.js");
const { heliRotorFx } = await import("../src/game/heli-model.js");
const V = m["04"], D = m["10"];
let bad = 0;
const fail = (msg) => { bad++; console.log("FAIL " + msg); };
const P = (x, y, z) => new THREE.Vector3(x, y, z);

const v = V.buildHeli(0x2c8a5a);
const { NEWMAP } = await import("../src/game/map-mode.js");
if (NEWMAP) { const pd = V.HELIPADS[0]; v.pos.set(pd.x, pd.y || 0, pd.z); }   // stage 27 new map: the middle of the map is built up, so fly from the main pad
/* 1. closed shell */
const ins = [P(0.3, 1.4, 0.5), P(-0.4, 1.5, -0.9), P(0, 1.1, 2.7), P(0.6, 0.8, 1.5), P(0.42, 1.95, 0.83)];
const outs = [P(0.3, 2.35, 1.5), P(1.15, 1.4, 0.5), P(0, 1.1, 3.0), P(0, 0.4, 0), P(-1.1, 1.0, -0.6), P(0, 1.6, -2.6).setX(0.5)];
if (pointsOutside(v, ins).length) fail(`${pointsOutside(v, ins).length} cabin point(s) read as outside the helicopter`);
const o2 = pointsOutside(v, outs).length;
if (o2 !== outs.length) fail(`${outs.length - o2} point(s) outside the helicopter read as inside (shell not closed?)`);
const hull = v.heliParts.hull.geometry;
hull.computeBoundingBox();
const c = hull.boundingBox.getCenter(new THREE.Vector3()), pa = hull.attributes.position, na = hull.attributes.normal;
let inward = 0;
for (let i = 0; i < pa.count; i += 7) { const dx = pa.getX(i) - c.x, dy = pa.getY(i) - c.y; if (dx * na.getX(i) + dy * na.getY(i) < -0.05) inward++; }
if (inward > pa.count / 7 * 0.05) fail(`fuselage normals face inward (${inward})`);
/* 2. budget */
let tris = 0;
v.group.traverse((o) => { if (o.isMesh) { const g = o.geometry; tris += (g.index ? g.index.count : g.attributes.position.count) / 3; } });
console.log(`helicopter: ${tris} triangles`);
if (tris > 12000) fail(`too heavy: ${tris} triangles`);
let draws = 0; v.group.traverse((o) => { if (o.isMesh) draws += Array.isArray(o.material) ? o.geometry.groups.filter((g) => g.count).length : 1; });
console.log(`helicopter: ${draws} draw calls`);
if (draws > 40) fail(`too many draw calls: ${draws}`);
/* 3. rotor fx */
heliRotorFx(v.heliParts, 0, 0);
if (v.heliParts.blurMat.opacity !== 0 || v.heliParts.bladeMat.opacity !== 1) fail("parked rotor isn't solid blades");
heliRotorFx(v.heliParts, 1, 0.05);
if (!(v.heliParts.blurMat.opacity > 0.1) || !(v.heliParts.bladeMat.opacity < 0.6)) fail("spinning rotor doesn't blur");
if (v.heliParts.beaconMat.color.r < 0.9) fail("beacon doesn't flash");
let r0 = v.rotor.rotation.y;
const inp = { f: true, b: false, hb: true, nitro: false, steer: 0, mthr: 0 };
for (let i = 0; i < 60 * 4; i++) m["34"].simHeli(v, 1 / 60, inp);
if (!(v.rotor.rotation.y > r0 + 10)) fail("rotor doesn't turn when flying");
if (!(v.pos.y > 1)) fail(`helicopter didn't lift off (${v.pos.y.toFixed(2)} m)`);
if (!(v.heliParts.blurMat.opacity > 0.1)) fail("no rotor blur in flight");
console.log(`flew: ${v.pos.y.toFixed(1)} m up after 4 s, rotor blur ${v.heliParts.blurMat.opacity.toFixed(2)}`);
/* 4. dents, repair, dispose */
const orig = Float32Array.from(hull.attributes.position.array);
D.damageVehicle(v, 60, v.pos.x + Math.sin(v.heading) * 3, v.pos.z + Math.cos(v.heading) * 3);
let moved = 0; for (let i = 0; i < orig.length; i++) if (Math.abs(orig[i] - hull.attributes.position.array[i]) > 1e-4) moved++;
if (!moved) fail("a crash didn't dent the fuselage");
D.repairVehicle(v);
for (let i = 0; i < orig.length; i++) if (Math.abs(orig[i] - hull.attributes.position.array[i]) > 1e-5) { fail("repair didn't restore the fuselage"); break; }
const shared = []; v.body.traverse((o) => { if (o.isMesh && !v.geoms.includes(o.geometry)) shared.push(o.geometry); });
V.disposeVehicle(v);
const v2 = V.buildHeli(0x8a1d1d);
if (shared.some((g) => !g.attributes.position)) fail("disposing one helicopter broke the shared parts");
if (pointsOutside(v2, ins).length) fail("second helicopter isn't closed");
V.disposeVehicle(v2);
/* 5. police helicopter */
const H = m["13"].heli;
if (!H.parts || !H.rotor || !H.tail) fail("police helicopter missing its parts");
else { heliRotorFx(H.parts, 1, 0.05); if (!(H.parts.blurMat.opacity > 0.1)) fail("police rotor doesn't blur"); }
console.log(bad ? `${bad} problem(s)` : "helicopter checks passed");
process.exit(bad ? 1 : 0);

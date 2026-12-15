import { bootGame } from "../headless.mjs";
import * as THREE from "three";
const m = await bootGame();
await m["39"].warmupAll();
const { ui } = await import("../../src/game/ctx.js");
ui.menuCtl.current = { isOpen: false, open: () => {}, close: () => {} };
const L = m["01"], CB = m["02"], V = m["04"], P = m["05"], S = m["35"], W = m["11"], C = m["18"];
const TR = await import("../../src/game/terrain.js");
const TK = await import("../../src/game/tank.js");
C.set_god(true);
// steep clear spots
const spots = [];
for (let x = L.PLAY.x0 + 30; x < L.PLAY.x1 - 30 && spots.length < 400; x += 23) for (let z = L.PLAY.z0 + 30; z < L.PLAY.z1 - 30; z += 23) {
  const g = (a, b) => CB.groundHeightAt(a, b);
  const sx = (g(x + 2, z) - g(x - 2, z)) / 4, sz = (g(x, z + 2) - g(x, z - 2)) / 4, s = Math.hypot(sx, sz);
  if (s < 0.15 || s > 0.5) continue;
  if (L.nearColliders(x, z, 8).some((c) => !c.off && c.x1 > x - 6 && c.x0 < x + 6 && c.z1 > z - 6 && c.z0 < z + 6)) continue;
  if (V.vehicles.some((v) => Math.hypot(v.pos.x - x, v.pos.z - z) < 12)) continue;
  spots.push({ x, z, s });
}
spots.sort((a, b) => b.s - a.s);
console.log("spots", spots.length, spots.slice(0, 3).map((s) => s.s.toFixed(2)).join(" "));
const _p = new THREE.Vector3();
function contacts(v) {
  v.group.updateMatrixWorld(true);
  const pts = [];
  if (v.isHeli) for (const sx of [1.12, -1.12]) for (const z of [1.8, -1.5]) pts.push(_p.set(sx, 0.01, z).applyMatrix4(v.body.matrixWorld).clone());
  else if (v.isTank) for (const sx of [1.38, -1.38]) for (const z of [2.35, -2.3]) pts.push(_p.set(sx, 0, z).applyMatrix4(v.group.matrixWorld).clone());
  else for (const w of v.wheels) pts.push(_p.set(w.g.position.x, 0, w.g.position.z).applyMatrix4(w.g.parent.matrixWorld).clone());
  return pts.map((p) => p.y - CB.groundHeightAt(p.x, p.z));
}
const kinds = {
    tank: () => TK.buildTank(0x556b2f),
};
let simT = 0;
for (const [name, mk] of Object.entries(kinds)) {
  const v = mk();
  if (!V.vehicles.includes(v)) V.vehicles.push(v);
  if (!v.group.parent) m["00"].scene.add(v.group);
  let worstIn = 0, worstOut = 0;
  for (const sp of spots.slice(0, 12)) for (const h of [0, 0.8, 1.6, 2.4, 3.2, 4.0, 4.8, 5.6]) {
    v.pos.set(sp.x, CB.groundHeightAt(sp.x, sp.z), sp.z); v.heading = h; v.vel.set(0, 0, 0); v.vy = 0; v.airborne = false; v.lastGH = v.pos.y; v.wreck = false; v.health = 1e9;
    v.group.position.copy(v.pos);
    if (V.car !== v) P.session.mode = "foot";
    for (let i = 0; i < 90; i++) { C.pl.hp = 100; W.law.stars = 0; simT += 1 / 60; S.step(1 / 60, simT); }
    const c = contacts(v);
    worstIn = Math.min(worstIn, ...c); worstOut = Math.max(worstOut, Math.min(...c));
    if (Math.min(...c) > 0.3 || Math.min(...c) < -0.15) console.log(' ', name, sp.x, sp.z, h, c.map((q) => q.toFixed(2)).join(' '), 'lift', (v.gTL||v.restL||0).toFixed(2), 'tilt', (v.gTP||0).toFixed(2), (v.gTR||0).toFixed(2), 'air', v.airborne, 'y-g', (v.pos.y-CB.groundHeightAt(v.pos.x,v.pos.z)).toFixed(2), 'moved', Math.hypot(v.pos.x-sp.x, v.pos.z-sp.z).toFixed(2));
  }
  console.log(name, "deepest contact below ground", worstIn.toFixed(2), "highest lowest-contact above", worstOut.toFixed(2));
  v.pos.set(0, -500, 0);
}
process.exit(0);

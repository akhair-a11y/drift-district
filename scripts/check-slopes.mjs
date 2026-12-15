// Every vehicle stands on a hillside the way a real one would: on its wheels, tracks or skids, tilted to the slope,
// never sunk into the ground (his report, Dec 15: a parked helicopter half buried in a hillside, "heli shouldnt be
// into the ground, also tilted physcis liek with cars ... tiled physics good for every vehicle").
// Headless, real game code, on the map that's built (the new map's hills; DD_NEWMAP=0: the old map's ramps):
//  1. parked on the steepest clear hillsides (12 spots x 8 headings): your helicopter, your car, a bus, a bike and a
//     tank. Each contact point (skid ends, wheel bottoms, track ends) is never more than 0.15 m under the ground,
//     and the lowest one never more than 0.35 m above it (resting on it, not hovering);
//  2. a helicopter flown down onto a hillside lands on its skids, tilted to the slope, and is level again once it
//     lifts off;
//  3. a friend's helicopter parked on a hillside (the copy drawn in my game) rests on it the same way;
//  4. a car and a tank driven down the steepest hill road stay on it (nothing more than 0.15 m under the ground).
// Exit code 1 on any failure.   npm run check:slopes
import { bootGame } from "./headless.mjs";
import * as THREE from "three";
const m = await bootGame();
await m["39"].warmupAll();
const { ui } = await import("../src/game/ctx.js");
ui.menuCtl.current = { isOpen: false, open: () => {}, close: () => {} };
const L = m["01"], CB = m["02"], V = m["04"], P = m["05"], K = m["06"].keys, T = m["07"], S = m["35"], W = m["11"], C = m["18"];
const TK = await import("../src/game/tank.js");
const ON = await import("../src/game/23-online.js");
const NET = (await import("../src/game/00-scene.js")).net;
const NEWM = (await import("../src/game/map-mode.js")).NEWMAP;
C.set_god(true);
let bad = 0;
const fail = (s) => { bad++; console.log("FAIL " + s); };
const ok = (s) => console.log("ok   " + s);
const DEEP = 0.15, FLOAT = 0.35;
let simT = 0;
const step = (n, each) => { for (let i = 0; i < n; i++) { for (const k of ["f", "b", "l", "r", "hb", "nitro"]) if (!each) K[k] = false; if (each) each(i); C.pl.hp = 100; W.law.stars = 0; W.law.heat = 0; simT += 1 / 60; S.step(1 / 60, simT); } };
for (const t of T.traffic) { t.mode = "off"; if (t.group) t.group.visible = false; }

// the steepest clear spots: hillsides on the new map; the old map has none, so its ramps stand in
const spots = [];
const g = (a, b) => CB.groundHeightAt(a, b);
for (let x = L.PLAY.x0 + 30; x < L.PLAY.x1 - 30; x += 11) for (let z = L.PLAY.z0 + 30; z < L.PLAY.z1 - 30; z += 11) {
  const sx = (g(x + 2, z) - g(x - 2, z)) / 4, sz = (g(x, z + 2) - g(x, z - 2)) / 4, s = Math.hypot(sx, sz);
  if (s < 0.1 || s > 0.55) continue;
  // dry land all round (below sea level is the shore and the sea bed: no place to park), and no cliff or sea wall
  let lo = 1e9, hi = -1e9;
  for (let a = 0; a < 8; a++) for (const r of [3, 7]) { const q = g(x + Math.cos(a * 0.785) * r, z + Math.sin(a * 0.785) * r); lo = Math.min(lo, q); hi = Math.max(hi, q); }
  if (NEWM && lo < 0.5) continue;
  if (hi - lo > 7 * 0.7 * 2) continue;
  // the old map's slopes are its jump ramps: their sides and lips are drops (like a kerb or a wall), not ground to
  // rest on, so only spots well inside a ramp's face count there
  if (!NEWM) { let kink = 0; const g0 = g(x, z); for (let a = 0; a < 4; a++) for (const r of [3, 7]) { const c = Math.cos(a * 0.785) * r, d = Math.sin(a * 0.785) * r; kink = Math.max(kink, Math.abs(g(x + c, z + d) + g(x - c, z - d) - 2 * g0)); } if (kink > 0.2) continue; }
  if (L.nearColliders(x, z, 9).some((c) => !c.off && c.x1 > x - 7 && c.x0 < x + 7 && c.z1 > z - 7 && c.z0 < z + 7)) continue;
  if (V.vehicles.some((v) => Math.hypot(v.pos.x - x, v.pos.z - z) < 14)) continue;
  spots.push({ x, z, s });
}
spots.sort((a, b) => b.s - a.s);
const pick = [];
for (const s of spots) if (pick.length < 12 && pick.every((q) => Math.hypot(q.x - s.x, q.z - s.z) > 40)) pick.push(s);
console.log(`${spots.length} sloping spots; testing the ${pick.length} steepest, slope ${pick.map((s) => s.s.toFixed(2)).join(" ")}`);
if (NEWM ? pick.length < 8 || pick[0].s < 0.3 : !pick.length) fail("not enough steep hillsides found: the test doesn't test hills");

const _p = new THREE.Vector3();
// how far each contact point is above (+) or below (-) the ground
function contacts(v) {
  v.group.updateMatrixWorld(true);
  const pts = [];
  if (v.isHeli) for (const sx of [1.12, -1.12]) for (const z of [1.8, -1.5]) pts.push(_p.set(sx, 0.01, z).applyMatrix4(v.body.matrixWorld).clone());
  else if (v.isTank) for (const sx of [1.38, -1.38]) for (const z of [2.35, -2.3]) pts.push(_p.set(sx, 0, z).applyMatrix4(v.group.matrixWorld).clone());
  else for (const w of v.wheels) pts.push(_p.set(w.g.position.x, 0, w.g.position.z).applyMatrix4(w.g.parent.matrixWorld).clone());
  return pts.map((p) => p.y - CB.groundHeightAt(p.x, p.z, p.y + 1));
}
function place(v, x, z, h) {
  v.pos.set(x, CB.groundHeightAt(x, z), z); v.heading = h; v.vel.set(0, 0, 0); v.vy = 0; v.airborne = false; v.lastGH = v.pos.y;
  v.wreck = false; v.health = 1e9; v.burnT = 0; v.fallen = false; v.spool = 0;
  v.group.position.copy(v.pos); v.group.visible = true;
  if (!V.vehicles.includes(v)) V.vehicles.push(v);
  // you stand nearby (a stolen car or bike far from you is cleared away)
  if (P.session.mode === "foot") { P.player.pos.set(x + 9, CB.groundHeightAt(x + 9, z), z); P.player.vel.set(0, 0, 0); }
}
const away = (v) => { v.pos.set(L.PLAY.x0 + 5, 0, L.PLAY.z0 + 5); v.vel.set(0, 0, 0); v.group.position.copy(v.pos); };

/* ---- 1. parked on hillsides ---- */
const busT = T.TTYPES.find((t) => t.name === "bus") || T.TTYPES.find((t) => t.body[2] > 8);
const bikeT = T.TTYPES.find((t) => t.bike);
const KINDS = [
  ["helicopter", () => V.buildHeli(0x5b2a86)],
  ["your car", () => V.ownCar],
  ["bus", () => V.buildFromTraffic(busT, 0xd9a321)],
  ["bike", () => V.buildFromTraffic(bikeT, 0x2a6ad9)],
  ["tank", () => TK.buildTank(0x556b2f)],
];
P.session.mode = "foot";
for (const [name, mk] of KINDS) {
  const v = mk();
  if (!V.vehicles.includes(v)) V.vehicles.push(v);
  if (!v.group.parent) m["00"].scene.add(v.group);
  let deep = 0, flo = 0, where = "", wf = "", n = 0;
  for (const sp of pick) for (let h = 0; h < 8; h++) {
    place(v, sp.x, sp.z, h * 0.785 + 0.2);
    step(90);
    const c = contacts(v), lo = Math.min(...c);
    if (lo < deep) { deep = lo; where = `${sp.x.toFixed(0)},${sp.z.toFixed(0)} heading ${(h * 45 + 11).toFixed(0)}°`; }
    if (lo > flo) { flo = lo; wf = `${sp.x.toFixed(0)},${sp.z.toFixed(0)} heading ${(h * 45 + 11).toFixed(0)}°`; }
    n++;
  }
  const msg = `${name} parked on ${n} hillside spots: deepest point ${(-deep).toFixed(2)} m under the ground, lowest point at most ${flo.toFixed(2)} m above it`;
  if (-deep > DEEP) fail(`${msg} (deepest at ${where})`);
  else if (flo > FLOAT) fail(`${msg} (floating at ${wf})`);
  else ok(msg);
  if (v !== V.ownCar) { const i = V.vehicles.indexOf(v); if (v.isTank) TK.clearTank(v); else { if (i >= 0) V.vehicles.splice(i, 1); v.group.visible = false; } }
  else away(v);
}

/* ---- 2. a helicopter landing on a hillside, then lifting off ---- */
{
  const heli = V.buildHeli(0x2a7a5b);
  if (!V.vehicles.includes(heli)) V.vehicles.push(heli);
  if (!heli.group.parent) m["00"].scene.add(heli.group);
  let deep = 0, tiltBad = 0, flo = 0, levelBad = 0;
  for (const sp of pick.slice(0, 6)) {
    place(heli, sp.x, sp.z, 1.1); heli.pos.y += 10; heli.spool = 1; heli.vy = 0; heli.group.position.copy(heli.pos);
    V.set_car(heli); P.session.mode = "drive";
    step(400, () => { K.nitro = true; K.hb = false; K.f = K.b = K.l = K.r = false; });   // hold descend till it's down
    step(60, () => { K.nitro = false; });
    const c = contacts(heli), lo = Math.min(...c);
    deep = Math.min(deep, lo); flo = Math.max(flo, lo);
    // the body follows the slope it stands on
    const sl = Math.hypot(heli.pitch, heli.roll), gs = Math.atan(sp.s);
    if (sp.s > 0.2 && sl < gs * 0.5) tiltBad++;
    // lift off: level again in the air
    step(180, () => { K.hb = true; });
    step(120, () => { K.hb = false; });
    if (Math.abs(heli.pitch) > 0.12 || Math.abs(heli.roll) > 0.12 || (heli.restL || 0) > 0.05) levelBad++;
  }
  K.hb = K.nitro = false;
  const msg = `helicopter landed on 6 hillsides: deepest skid ${(-deep).toFixed(2)} m under, lowest skid at most ${flo.toFixed(2)} m above`;
  if (-deep > DEEP || flo > FLOAT) fail(msg); else ok(msg);
  if (tiltBad) fail(`a landed helicopter stands level on ${tiltBad} hillsides instead of tilting with them`);
  else ok("a landed helicopter tilts with the hillside");
  if (levelBad) fail(`after lifting off a hillside the helicopter stays tilted ${levelBad} times`);
  else ok("lifting off, it levels out in the air");
  P.session.mode = "foot"; V.set_car(V.ownCar);
  const i = V.vehicles.indexOf(heli); if (i >= 0) V.vehicles.splice(i, 1); heli.group.visible = false;
}

/* ---- 3. a friend's helicopter parked on a hillside ---- */
{
  NET.state = "on"; NET.id = NET.id || "me";
  ON.addPeer("hx", "Hex");
  const p = NET.peers.get("hx");
  let deep = 0, flo = 0;
  for (const sp of pick.slice(0, 6)) {
    const y = CB.groundHeightAt(sp.x, sp.z);
    const st = { t: "s", f: "hx", m: "f", p: [sp.x + 6, y, sp.z], h: 0, sp: 0, w: 0,
      v: { k: "heli", ty: -1, c: 0x7a2a5b, x: sp.x, y, z: sp.z, h: 2.1, vx: 0, vz: 0, b: 0, hp: 100, wr: 0 } };
    p.vx = sp.x; p.vz = sp.z; p.vy = y; p.vh = 2.1;
    step(90, (i) => { if (i % 5 === 0) ON.peerState(st); });
    if (!p.veh || !p.veh.isHeli) { fail("no copy of the friend's helicopter"); break; }
    const c = contacts(p.veh), lo = Math.min(...c);
    deep = Math.min(deep, lo); flo = Math.max(flo, lo);
  }
  const msg = `a friend's helicopter on 6 hillsides: deepest skid ${(-deep).toFixed(2)} m under, lowest skid at most ${flo.toFixed(2)} m above`;
  if (-deep > DEEP || flo > FLOAT) fail(msg); else ok(msg);
  ON.removePeer("hx");
}

/* ---- 4. driving down the steepest hill road ---- */
{
  const RN = await import("../src/game/road-net.js");
  let best = null;
  for (const e of RN.NET.edges) {
    if (!e.len || e.len < 60) continue;
    for (let s = 10; s < e.len - 40; s += 8) {
      const a = RN.pointAt(e, s), b = RN.pointAt(e, s + 30);
      const drop = g(a.x, a.z) - g(b.x, b.z);
      if (L.nearColliders(a.x, a.z, 10).some((c) => !c.off && !(c.y0 > 2) && c.x1 > a.x - 8 && c.x0 < a.x + 8 && c.z1 > a.z - 8 && c.z0 < a.z + 8)) continue;
      if (!best || drop > best.drop) best = { a, b, drop, h: Math.atan2(b.x - a.x, b.z - a.z) };
    }
  }
  if (!best) fail("no hill road found");
  else {
    console.log(`hill road: drops ${best.drop.toFixed(1)} m over 30 m`);
    if (NEWM && best.drop < 3) fail("the steepest road found hardly drops: the test doesn't test a hill");
    const tank = TK.buildTank(0x556b2f);
    if (!V.vehicles.includes(tank)) V.vehicles.push(tank);
    for (const [name, v] of [["your car", V.ownCar], ["tank", tank]]) {
      let deep = 0;
      for (const spd of [4, 10, 16]) {
        place(v, best.a.x, best.a.z, best.h); v.vel.set(Math.sin(best.h) * spd, 0, Math.cos(best.h) * spd);
        V.set_car(v); P.session.mode = "drive";
        step(120, (i) => { K.f = i < 60; K.b = false; K.l = K.r = false; if (i >= 5) deep = Math.min(deep, Math.min(...contacts(v))); });   // (from the 5th frame: it was just put there)
      }
      const msg = `${name} driven down the hill road at 4 to 16 m/s: deepest point ${(-deep).toFixed(2)} m under the ground`;
      if (-deep > DEEP) fail(msg); else ok(msg);
    }
    P.session.mode = "foot"; V.set_car(V.ownCar); away(V.ownCar);
    TK.clearTank(tank);
  }
}

for (const v of V.vehicles) for (const k of ["x", "y", "z"]) if (!Number.isFinite(v.pos[k])) { fail(`NaN in a vehicle's position`); break; }
console.log(bad ? `\n${bad} slope check(s) failed` : "\nall vehicles rest on slopes");
process.exit(bad ? 1 : 0);

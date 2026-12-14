// Stages 25.1 and 25.2: the TANK and the TANK YARD, headless:
//  - the model: hull, two track belts, 16 wheels (road wheels, sprocket, idler), turret and gun groups, lamps, a
//    couple of dozen meshes and a sensible triangle count; the seat keeps the crew inside the hull;
//  - the yard: on its place and block, three bays filled with tanks while you're near;
//  - driving: in at the seat, a little police interest for taking one, it moves (slowly), the treads and wheels turn,
//    it turns on the spot when stopped;
//  - the turret turns to the aim point at its set speed, the cannon fires a shell (a rocket) with a reload, and police
//    take an interest;
//  - armour: a direct hit takes about a third, three finish it;
//  - the yard refills a bay once its tank has gone, never more than TANK.max tanks; tanks and bays left far away are
//    cleared; a friend's tank (online) is built with its turret.
// Exit code 1 on any failure.   npm run check:tank
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const A = await import("../src/game/activity.js");
const TK = await import("../src/game/tank.js");
const TY = await import("../src/game/tank-yard.js");
const AP = await import("../src/game/activity-places.js");
const L = await import("../src/game/01-city-layout.js");
const SF = await import("../src/game/seat-fit.js");
const WS = await import("../src/game/world-sites.js");
const { NEWMAP } = await import("../src/game/map-mode.js");
const DX = await import("../src/game/10-damage-explosions.js");
const OS = await import("../src/game/31-online-sync.js");
const { keys } = await import("../src/game/06-skids-input.js");
const V = m["04"], P = m["05"], LW = m["11"], LL = m["14"];
const S = m["35"];
let fails = 0;
const fail = (msg) => { fails++; console.log("FAIL " + msg); };
const ok = (msg) => console.log("ok   " + msg);
const guard = (name, fn) => { try { fn(); } catch (e) { fail(`${name}: ${e.stack || e.message}`); } };
let t = 0;
const run = (sec) => { for (let i = 0; i < Math.round(sec * 60); i++) { t += 1 / 60; S.step(1 / 60, t); } };
const tanks = () => V.vehicles.filter((v) => v.isTank);
const calm = () => { LW.law.stars = 0; LW.law.heat = 0; LW.law.reports.length = 0; LW.law.cd = {}; LL.clearPolice(); };

run(1);
const Y = () => TY.YARD;
guard("yard", () => {
  const y = Y(), p = AP.place("tankyard");
  if (!y) { fail("the tank yard wasn't built"); return; }
  if (Math.abs(y.x - p.x) > 0.01 || (NEWMAP ? Math.hypot(p.x - WS.site("tankyard").x, p.z - WS.site("tankyard").z) > 0.01 : L.zoneOf(...TY.YARD_BLOCK) !== "tankyard")) fail("the yard isn't on its place / block");
  if (y.bays.length !== 3) fail(`${y.bays.length} bays`);
  A.dismountNow(y.x, y.z + 22, 0); run(1.5);
  const n = y.bays.filter((b) => b.v).length;
  if (n !== 3) fail(`only ${n} bays filled near the yard`);
  else ok(`the yard: on its place and block, three tanks in the bays (${tanks().length} tanks)`);
});

guard("model", () => {
  const v = Y().bays[0].v;
  let meshes = 0, tris = 0;
  v.group.traverse((o) => { if (o.isMesh) { meshes++; const g = o.geometry; tris += (g.index ? g.index.count : g.attributes.position.count) / 3; } });
  if (!v.turret || !v.turret.gun || v.wheels.length !== 16 || v.treads.length !== 2 || v.lamps.length !== 2) fail(`parts: turret ${!!v.turret}, ${v.wheels.length} wheels, ${v.treads.length} treads, ${v.lamps.length} lamps`);
  if (meshes > 50 || tris > 40000 || tris < 3000) fail(`${meshes} meshes, ${Math.round(tris)} triangles`);
  const f = SF.doorSeat(v, 0);
  if (!f || SF.seatPokesOut(v, f.x, f.y, f.z, f.rec || 0)) fail(`the seat doesn't keep the crew inside: ${JSON.stringify(f)}`);
  else ok(`the model: ${meshes} meshes, ${Math.round(tris)} triangles, 16 wheels, 2 tracks, turret and gun; the crew sits inside the hull`);
});

let T;
guard("drive", () => {
  calm();
  T = Y().bays[1].v;
  A.seatNow(T); run(0.3);
  if (P.session.mode !== "drive" || V.car !== T) { fail("couldn't get into the tank"); return; }
  if (!LW.law.heat && !LW.law.reports.length && !LW.law.stars) fail("taking a tank from the yard drew no police interest");
  const z0 = T.pos.z, run0 = T.trackRun[0], w0 = T.wheels[0].t.rotation.x;
  keys.f = true; run(4); keys.f = false;
  const sp = T.vel.length(), moved = Math.hypot(T.pos.x - Y().bays[1].x, T.pos.z - z0);
  if (moved < 4 || sp > V.HANDLING.tank.maxSpd + 1) fail(`drove ${moved.toFixed(1)} m, ${sp.toFixed(1)} m/s`);
  if (Math.abs(T.trackRun[0] - run0) < 2 || Math.abs(T.wheels[0].t.rotation.x - w0) < 1) fail("the tracks / wheels didn't turn");
  // stop, then steer only: it turns on the spot
  keys.b = true; for (let i = 0; i < 300 && T.vel.length() > 0.3; i++) run(1 / 60); keys.b = false; run(0.3);
  const h0 = T.heading, x0 = T.pos.x, zz = T.pos.z, r0 = [...T.trackRun];
  keys.l = true; run(2); keys.l = false; run(0.5);
  const turned = Math.abs(T.heading - h0), drift = Math.hypot(T.pos.x - x0, T.pos.z - zz);
  const opp = Math.sign(T.trackRun[0] - r0[0]) !== Math.sign(T.trackRun[1] - r0[1]);
  if (turned < 0.5 || drift > 1.5 || !opp) fail(`turn on the spot: ${turned.toFixed(2)} rad, moved ${drift.toFixed(2)} m, tracks opposite ${opp}`);
  else ok(`driving: in at the seat (police interest), ${moved.toFixed(1)} m in 4 s (top ${V.HANDLING.tank.maxSpd} m/s), treads and wheels turn, ${turned.toFixed(2)} rad on the spot with the tracks running opposite ways`);
});

guard("turret and cannon", () => {
  calm();
  const side = { x: T.pos.x + Math.cos(T.heading) * 40, y: 1, z: T.pos.z - Math.sin(T.heading) * 40 };
  TK.aimTankAt(T, side); const want = T.turret.want, need = Math.abs(want - T.turret.yaw);
  let k = 0; for (; k < 300 && Math.abs(T.turret.yaw - want) > 0.02; k++) { TK.aimTankAt(T, side); TK.stepTank(T, 1 / 60); }
  const secs = k / 60;
  if (Math.abs(T.turret.yaw - want) > 0.02 || secs < need / TK.TANK.traverse * 0.8) fail(`turret: wanted ${want.toFixed(2)}, at ${T.turret.yaw.toFixed(2)} after ${secs.toFixed(2)} s`);
  const r0 = DX.rockets.length, f0 = TK.tankStats.fired;
  const a = TK.fireTank(T, true), b = TK.fireTank(T, true);
  if (!a || b || DX.rockets.length !== r0 + 1) fail(`fire: first ${a}, second straight after ${b}, rockets ${r0} -> ${DX.rockets.length}`);
  if (!LW.law.heat && !LW.law.reports.length && !LW.law.stars) fail("the cannon drew no police interest");
  run(TK.TANK.reload + 0.2);
  if (!TK.fireTank(T, true) || TK.tankStats.fired !== f0 + 2) fail("didn't fire again after the reload");
  else ok(`turret: ${need.toFixed(2)} rad in ${secs.toFixed(2)} s; cannon: a shell, then nothing until the ${TK.TANK.reload} s reload; police interest`);
  run(2);
});

guard("armour", () => {
  const v = TK.buildTank(); v.pos.set(Y().x + 60, 0, Y().z + 60); v.group.position.copy(v.pos);
  DX.blowUp(v);
  const h1 = v.health;
  if (v.wreck || h1 > 75 || h1 < 55) fail(`one direct hit: health ${h1}, wreck ${v.wreck}`);
  DX.blowUp(v); DX.blowUp(v); run(0.1);
  if (v.health > 2) fail(`three hits left ${v.health}`);
  else ok(`armour: a direct hit takes ${100 - Math.round(h1)}, three finish it`);
  TK.clearTank(v);
});

guard("yard upkeep", () => {
  calm();
  TK.TANK.refill = 1;
  const b = Y().bays[1];
  if (b.v) fail("the bay still holds the tank you drove off");
  P.player.pos.set(Y().x + 40, 0, Y().z + 40); A.dismountNow(Y().x + 40, Y().z + 40, 0);
  run(3);
  if (!b.v) fail("the bay didn't refill");
  if (tanks().length > TK.TANK.max) fail(`${tanks().length} tanks (max ${TK.TANK.max})`);
  // far away: everything goes
  A.dismountNow(Y().x - 700, Y().z + 600, 0); run(3);
  const left = tanks().filter((v) => v !== V.car).length;
  if (left) fail(`${left} tanks still there when you're far away`);
  else ok(`upkeep: a bay refills once its tank has gone (max ${TK.TANK.max}), and everything is cleared when you're far away`);
  TK.TANK.refill = 90;
});

guard("online", () => {
  const v = OS.buildRemoteVehicle({ k: "tank", c: 0x5d6b3d });
  if (!v.isTank || !v.turret || V.vehicles.indexOf(v) >= 0) fail("a friend's tank isn't a tank");
  else ok("online: a friend's tank is built with its turret (drawn only)");
  TK.clearTank(v);
});

console.log(fails ? `\n${fails} FAILED` : "\nall tank checks passed");
process.exit(fails ? 1 : 0);

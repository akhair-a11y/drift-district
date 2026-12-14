// QA fall fuzz: bail out of a helicopter at random heights/speeds over random spots (roofs, streets, map edge) and
// skydive with random controls (open, cut away, steer), and jump out of cars at random speeds. Follows the body to
// the end: NaN, under the ground, inside buildings, stuck in the air or on the ground, outside the map, exceptions.
// node scripts/qa/fall-fuzz.mjs [seed] [trials]
import { bootGame } from "../headless.mjs";

const SEED = +(process.argv[2] || 1), N = +(process.argv[3] || 40);
let rs = SEED * 69621 + 5;
const rnd = () => ((rs = (rs * 16807) % 2147483647) / 2147483647);
const m = await bootGame();
await m["39"].warmupAll();
const { ui } = await import("../../src/game/ctx.js");
ui.menuCtl.current = { isOpen: false, open: () => {}, close: () => {} };
const L = m["01"], CB = m["02"], V = m["04"], P = m["05"], K = m["06"].keys, W = m["11"], F = m["16"], C = m["18"], S = m["35"], LL = m["14"];
const player = P.player;
const fin = (...a) => a.every(Number.isFinite);
const issues = new Map();
let simT = 0, desc = "";
const note = (k, msg) => { const e = issues.get(k); if (e) e.n++; else { issues.set(k, { n: 1, msg, desc }); console.log(`${k}: ${msg}   [${desc}]`); } };
function inside(p, r = 0.3) {
  for (const c of L.nearColliders(p.x, p.z, 1))
    if (p.x > c.x0 + r && p.x < c.x1 - r && p.z > c.z0 + r && p.z < c.z1 - r && p.y + 0.9 > (c.y0 || 0) && p.y + 0.9 < (c.y0 || 0) + c.h) return c;
  return null;
}
const step = () => { simT += 1 / 60; try { S.step(1 / 60, simT); } catch (e) { note("exception", e.stack.split("\n").slice(0, 3).join(" | ")); } W.law.stars = 0; W.law.heat = 0; };
const heli = V.buildHeli(0x2c8a5a);
const cars = [V.ownCar, V.buildFromTraffic(m["07"].TTYPES[0], 0x777777)];
const bike = m["07"].TTYPES.find((t) => /bike/i.test(t.name)); if (bike) cars.push(V.buildFromTraffic(bike, 0x222222));
let landed = 0;
for (let i = 0; i < N; i++) {
  const isHeli = i % 2 === 0;
  const x = (rnd() * 2 - 1) * (L.HALF - 20), z = (rnd() * 2 - 1) * (L.HALF - 20), h = rnd() * 6.28;
  for (const k in K) K[k] = false;
  C.pl.hp = 100; player.down = 0; player.tumble = null; player.air = null; player.getup = null;
  if (LL.overlayT > 0) LL.set_overlayT(0);
  let v;
  if (isHeli) {
    v = heli; const alt = [15, 35, 80, 200, 450][Math.floor(rnd() * 5)], spd = rnd() * 40;
    desc = `heli bail ${alt} m up, ${spd.toFixed(0)} m/s at ${x.toFixed(0)},${z.toFixed(0)}`;
    V.set_car(v); P.session.mode = "drive";
    v.pos.set(x, CB.groundHeightAt(x, z) + alt, z); v.heading = h; v.vel.set(Math.sin(h) * spd, 0, Math.cos(h) * spd); v.vy = 0; v.airborne = true; v.health = 100; v.wreck = false;
    v.group.position.copy(v.pos);
    step(); step();
    try { F.heliBail(); } catch (e) { note("exception", e.stack.split("\n").slice(0, 3).join(" | ")); continue; }
  } else {
    v = cars[i % cars.length]; const spd = [8, 15, 25, 40, 60, 80][Math.floor(rnd() * 6)];
    desc = `jump out of ${v.type ? v.type.name : "own car"} at ${spd} m/s at ${x.toFixed(0)},${z.toFixed(0)}`;
    if (!V.vehicles.includes(v)) V.vehicles.push(v);
    V.set_car(v); P.session.mode = "drive";
    v.pos.set(x, CB.groundHeightAt(x, z), z); v.heading = h; v.vel.set(Math.sin(h) * spd, 0, Math.cos(h) * spd); v.vy = 0; v.airborne = false; v.health = 100; v.wreck = false; v.bail = false;
    v.group.position.copy(v.pos);
    step(); step();
    try { F.jumpOut(); } catch (e) { note("exception", e.stack.split("\n").slice(0, 3).join(" | ")); continue; }
  }
  let airT = 0, downT = 0, inT = 0, under = 0, fr = 0, endOk = false;
  for (; fr < 60 * 120; fr++) {
    if (fr % 45 === 0) { K.f = rnd() < 0.4; K.b = !K.f && rnd() < 0.2; K.l = rnd() < 0.25; K.r = !K.l && rnd() < 0.25; K.hb = rnd() < 0.15; }
    if (C.pl.hp < 20) C.pl.hp = 100;
    step();
    const p = player.pos;
    if (!fin(p.x, p.y, p.z)) { note("nan", "player NaN"); break; }
    if (P.session.mode !== "foot") { if (LL.overlayT > 0) { endOk = true; break; } continue; }
    if (player.air) airT += 1 / 60; else airT = 0;
    if (airT > 100) { note("stuck-in-air", `still in the air after 100 s at ${p.x.toFixed(0)},${p.y.toFixed(1)},${p.z.toFixed(0)}`); break; }
    if (player.down > 0 || player.tumble) downT += 1 / 60; else downT = 0;
    if (downT > 25) { note("stuck-down", `on the ground for 25 s (down ${player.down.toFixed(1)}, tumble ${!!player.tumble})`); break; }
    const g = CB.landHeightAt(p.x, p.z, p.y + 0.5);
    if (p.y < g - 0.8) { under++; if (under > 20) { note("under-ground", `${(g - p.y).toFixed(2)} m under at ${p.x.toFixed(1)},${p.z.toFixed(1)} (air ${!!player.air}, tumble ${!!player.tumble})`); break; } } else under = 0;
    if (inside(p)) { inT++; if (inT > 60) { note("in-building", `body inside a building at ${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)} (air ${!!player.air}, tumble ${!!player.tumble})`); break; } } else inT = 0;
    if (Math.abs(p.x) > L.HALF + 160 || Math.abs(p.z) > L.HALF + 160) { note("out-of-map", `at ${p.x.toFixed(0)},${p.z.toFixed(0)}`); break; }
    if (!player.air && !player.tumble && player.down <= 0 && player.getup == null && fr > 30) { endOk = true; break; }
    if (LL.overlayT > 0) { endOk = true; break; }   // wasted
  }
  if (process.env.V) console.log(desc, "->", (fr / 60).toFixed(1), "s", P.session.mode, player.pos.y.toFixed(1), "overlay", LL.overlayT.toFixed(1), LL.lastFate, "hp", C.pl.hp.toFixed(0), "tumble", !!player.tumble);
  if (endOk) landed++;
  else if (![...issues.values()].some((e) => e.desc === desc)) note("never-ended", `no landing / standing after ${(fr / 60).toFixed(0)} s, mode ${P.session.mode}`);
  // give the next trial a clean start
  for (let k = 0; k < 120 && LL.overlayT > 0; k++) step();
  P.session.mode = "foot";
}
console.log(`seed ${SEED}: ${N} falls, ${landed} ended on their feet or wasted; issues ${issues.size}`);
for (const [k, v] of issues) console.log(`  ${k} x${v.n}: ${v.msg} [${v.desc}]`);
process.exit(0);

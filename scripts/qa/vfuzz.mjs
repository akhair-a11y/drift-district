// QA vehicle fuzz: every drivable design, thrown at random spots (roads, ramps, buildings, garage, map edge) at
// random speeds up to extreme, random controls, full game step. Watches for NaN, tunnelling into buildings,
// falling under the ground, leaving the map, runaway speed and exceptions.
// node scripts/qa/vfuzz.mjs [seed] [trialsPerDesign]
import { bootGame } from "../headless.mjs";

const SEED = +(process.argv[2] || 1), TRIALS = +(process.argv[3] || 20);
let rs = SEED * 104729 + 7;
const rnd = () => ((rs = (rs * 16807) % 2147483647) / 2147483647);
const m = await bootGame();
const { ui } = await import("../../src/game/ctx.js");
ui.menuCtl.current = { isOpen: false, open: () => {}, close: () => {} };
const L = m["01"], CB = m["02"], V = m["04"], P = m["05"], K = m["06"].keys, T = m["07"], S = m["35"], W = m["11"];
const designs = [["own", () => V.ownCar], ["police", () => m["12"].buildPolice()], ["ems", () => V.buildEmergency("ems")],
  ["fire", () => V.buildEmergency("fire")], ["heli", () => V.buildHeli(0x2c8a5a)]];
for (const ty of T.TTYPES) designs.push([ty.name, () => V.buildFromTraffic(ty, 0x888888)]);
const only = process.env.ONLY;
const fin = (...a) => a.every(Number.isFinite);
const issues = new Map();
let simT = 0, curName = "", trialDesc = "";
const note = (k, msg) => { const key = k + "|" + curName; const e = issues.get(key); if (e) e.n++; else { issues.set(key, { n: 1, msg, trial: trialDesc }); console.log(`${curName}: ${k}: ${msg}   [${trialDesc}]`); } };
function insideBuilding(p, r = 0.2) {
  for (const c of L.nearColliders(p.x, p.z, 1)) {
    if (p.x > c.x0 + r && p.x < c.x1 - r && p.z > c.z0 + r && p.z < c.z1 - r && p.y + 0.3 > (c.y0 || 0) && p.y + 0.3 < (c.y0 || 0) + c.h) return c;
  }
  return null;
}
// spots: random roads, near colliders (aimed at the wall), ramps, map edge
function spot(kind) {
  const H = L.HALF;
  if (kind === "edge") { const s = rnd() < 0.5 ? -1 : 1, x = s * (H - 8 - rnd() * 20); return { x, z: (rnd() * 2 - 1) * (H - 40), h: s > 0 ? Math.PI / 2 : -Math.PI / 2 }; }
  if (kind === "wall") {
    const c = L.colliders[Math.floor(rnd() * L.colliders.length)];
    const cx = (c.x0 + c.x1) / 2, cz = (c.z0 + c.z1) / 2, side = Math.floor(rnd() * 4);
    const d = 12 + rnd() * 20;
    const pts = [[c.x0 - d, cz, Math.PI / 2], [c.x1 + d, cz, -Math.PI / 2], [cx, c.z0 - d, 0], [cx, c.z1 + d, Math.PI]];
    const [x, z, h] = pts[side]; return { x, z, h };
  }
  const x = (rnd() * 2 - 1) * (H - 40), z = (rnd() * 2 - 1) * (H - 40);
  return { x, z, h: rnd() * Math.PI * 2 };
}
const made = new Map();
let trials = 0;
const t0 = Date.now();
for (const [name, make] of designs) {
  if (only && !name.toLowerCase().includes(only)) continue;
  curName = name;
  const v = made.get(name) || make(); made.set(name, v);
  if (!V.vehicles.includes(v)) V.vehicles.push(v);
  for (let tr = 0; tr < TRIALS; tr++) {
    trials++;
    rs = (SEED * 104729 + [...name].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) % 1000003, 7) * 7919 + tr * 131 + 1) % 2147483646 + 1; rnd(); rnd();
    const kind = ["road", "wall", "wall", "edge", "road"][tr % 5];
    const s = spot(kind);
    // don't start inside a building
    s.x = Math.max(-L.WALL + 6, Math.min(L.WALL - 6, s.x)); s.z = Math.max(-L.WALL + 6, Math.min(L.WALL - 6, s.z));
    let tries = 0; while (insideBuilding({ x: s.x, y: 0.5, z: s.z }, -1.5) && tries++ < 20) { Object.assign(s, spot("road")); }
    const spd = [8, 20, 35, 55, 80][Math.floor(rnd() * 5)];
    const yStart = v.isHeli ? 2 + rnd() * 60 : CB.groundHeightAt(s.x, s.z);
    trialDesc = `trial ${tr} ${kind} at ${s.x.toFixed(0)},${s.z.toFixed(0)} h${s.h.toFixed(2)} ${spd} m/s`;
    V.set_car(v); P.session.mode = "drive";
    v.pos.set(s.x, yStart, s.z); v.heading = s.h; v.vel.set(Math.sin(s.h) * spd, 0, Math.cos(s.h) * spd); v.vy = 0; v.steer = 0;
    v.airborne = v.isHeli; v.lastGH = 0; v.health = 100; v.wreck = false; v.burnT = 0; v.roll = 0; v.pitch = 0;
    if (v.bail !== undefined) v.bail = false;
    v.group.position.copy(v.pos);
    for (const k in K) K[k] = false;
    K.f = rnd() < 0.8;
    let inT = 0, underT = 0, last = v.pos.clone(), maxV = 0;
    for (let f = 0; f < 60 * 12; f++) {
      simT += 1 / 60;
      if (f % 40 === 0) { K.l = rnd() < 0.25; K.r = !K.l && rnd() < 0.3; K.hb = rnd() < 0.15; K.nitro = rnd() < 0.3; K.b = rnd() < 0.1; K.f = !K.b && rnd() < 0.85; }
      W.law.stars = 0; W.law.heat = 0;
      try { S.step(1 / 60, simT); } catch (e) { note("exception", e.stack.split("\n").slice(0, 3).join(" | ")); break; }
      if (P.session.mode !== "drive" || V.car !== v) break;   // wrecked / bailed / got out
      const p = v.pos;
      if (!fin(p.x, p.y, p.z, v.vel.x, v.vel.z, v.heading, v.vy || 0)) { note("NaN", `pos ${p.x},${p.y},${p.z}`); break; }
      const sp = Math.hypot(v.vel.x, v.vel.z); maxV = Math.max(maxV, sp);
      if (sp > 120) note("runaway", `speed ${sp.toFixed(0)} m/s`);
      const jump = p.distanceTo(last); if (jump > 6 && !v.racing) { note("teleport", `moved ${jump.toFixed(1)} m in one frame from ${last.x.toFixed(1)},${last.y.toFixed(1)},${last.z.toFixed(1)} to ${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)} f${f}`); }
      last.copy(p);
      const lim = v.isHeli ? L.HALF + 151 : L.HALF + 5;
      if (Math.abs(p.x) > lim || Math.abs(p.z) > lim) { if (!v.racing) { note("out-of-map", `at ${p.x.toFixed(0)},${p.z.toFixed(0)}`); break; } }
      const c = insideBuilding(p, 0.35);
      if (c) { inT += 1 / 60; if (inT > 0.4) { note("inside-building", `centre inside collider [${c.x0.toFixed(1)}..${c.x1.toFixed(1)}]x[${c.z0.toFixed(1)}..${c.z1.toFixed(1)}] h${c.h} y0 ${c.y0} at ${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)}`); break; } } else inT = 0;
      if (!v.isHeli) {
        const g = CB.groundHeightAt(p.x, p.z);
        if (p.y < g - 1.2) { underT += 1 / 60; if (underT > 0.3) { note("under-ground", `${(g - p.y).toFixed(2)} m under at ${p.x.toFixed(1)},${p.z.toFixed(1)}`); break; } } else underT = 0;
      } else if (p.y < CB.groundHeightAt(p.x, p.z) - 0.5) { note("heli-under-ground", `heli ${p.y.toFixed(2)} at ${p.x.toFixed(1)},${p.z.toFixed(1)}`); break; }
    }
  }
}
console.log(`seed ${SEED}: ${trials} trials in ${((Date.now() - t0) / 1000).toFixed(0)} s; issues ${issues.size}`);
for (const [k, v] of issues) console.log(`  ${k} x${v.n}: ${v.msg} [${v.trial}]`);
process.exit(0);

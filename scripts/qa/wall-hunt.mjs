// QA wall hunt: drives, flies, runs and throws you at walls of every kind (thin rails and posts, building walls,
// corners, garage walls) at many speeds and angles, at 60, 30 and 20 frames a second (a slow frame is when things
// slip through), with the full game step. Flags:
//   pass-through  the centre crossed into or through a wall within one frame
//   centre-in     the centre ended up inside a wall
//   body-clip     the car body sank more than CLIP m into a wall (seen as the car going into the wall)
//   through-roof  (what=roof) a helicopter coming down onto a roof ended up below it with its centre over it
// node scripts/qa/wall-hunt.mjs [seed] [trials] [what=car,bike,heli,foot,knock,sky,roof] [fps=60,30,20]
import { bootGame } from "../headless.mjs";

const SEED = +(process.argv[2] || 1), TRIALS = +(process.argv[3] || 60);
const WHAT = (process.argv[4] || "car,bike,police,heli,foot,knock,sky,roof").split(",");
const FPS = (process.argv[5] || "60,30,20").split(",").map(Number);
const CLIP = +(process.env.CLIP || 0.3), V_ = !!process.env.V;
let rs = SEED * 69621 + 3;
const rnd = () => ((rs = (rs * 16807) % 2147483647) / 2147483647);
const m = await bootGame();
await m["39"].warmupAll();
const { ui } = await import("../../src/game/ctx.js");
ui.menuCtl.current = { isOpen: false, open: () => {}, close: () => {} };
const L = m["01"], CB = m["02"], V = m["04"], P = m["05"], K = m["06"].keys, T = m["07"], S = m["35"], W = m["11"], C = m["18"], F = m["16"];
C.set_god(true);
const player = P.player;
const cols = L.colliders.filter((c) => !c.off);
// walls to throw things at: standing ones only (a raised piece or roof slab is never aimed at, so roofs added
// over hollow buildings don't change which walls a seed picks)
const standing = cols.filter((c) => !(c.y0 > 0.5));
const thin = standing.filter((c) => Math.min(c.x1 - c.x0, c.z1 - c.z0) < 1);
// roofs a heli can come down on: roof slabs over hollow buildings (addRoofOf) and building tops, 3 m up or more
const slabs = cols.filter((c) => c.y0 > 2 && c.x1 - c.x0 > 4 && c.z1 - c.z0 > 4);
const tops3 = cols.filter((c) => !c.y0 && c.h > 3 && c.x1 - c.x0 > 4 && c.z1 - c.z0 > 4);
const tops = (c) => c.h;                 // the game treats h as the collider's top height
// (lo, hi: the lowest and highest the body was this frame, so passing under a beam or stepping onto a block isn't a wall)
const appliesCar = (c, lo, hi) => !(c.y0 && (lo + 1.6 < c.y0 || hi > c.h - 0.15)) && !(!c.y0 && hi > c.h - 0.15);
const appliesFoot = (c, lo, hi) => c.h > hi + 0.4 && !(c.y0 > lo + 1.7);
function segHits(c, x0, z0, x1, z1, inset) {   // does the segment cross the rect (shrunk by inset)?
  const ax = c.x0 + inset, bx = c.x1 - inset, az = c.z0 + inset, bz = c.z1 - inset;
  if (ax >= bx || az >= bz) {   // paper-thin wall: test crossing its middle line
    const mx = (c.x0 + c.x1) / 2, mz = (c.z0 + c.z1) / 2;
    if (c.x1 - c.x0 < c.z1 - c.z0) { if ((x0 - mx) * (x1 - mx) >= 0) return false; const t = (mx - x0) / (x1 - x0), z = z0 + t * (z1 - z0); return z > c.z0 && z < c.z1; }
    if ((z0 - mz) * (z1 - mz) >= 0) return false; const t = (mz - z0) / (z1 - z0), x = x0 + t * (x1 - x0); return x > c.x0 && x < c.x1;
  }
  let t0 = 0, t1 = 1; const dx = x1 - x0, dz = z1 - z0;
  for (const [p, q] of [[-dx, x0 - ax], [dx, bx - x0], [-dz, z0 - az], [dz, bz - z0]]) {
    if (Math.abs(p) < 1e-12) { if (q < 0) return false; continue; }
    const r = q / p; if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; }
  }
  return t0 <= t1;
}
function obbDepth(v, c) {   // overlap of the car's box with the collider (SAT), 0 if apart
  const s = Math.sin(v.heading), co = Math.cos(v.heading), hw = v.halfW, hl = v.halfL;
  const fx = s, fz = co, rx = co, rz = -s;
  const cx = (c.x0 + c.x1) / 2, cz = (c.z0 + c.z1) / 2, ex = (c.x1 - c.x0) / 2, ez = (c.z1 - c.z0) / 2;
  const dx = cx - v.pos.x, dz = cz - v.pos.z;
  let best = Infinity;
  for (const [ax, az] of [[1, 0], [0, 1], [fx, fz], [rx, rz]]) {
    const ra = hw * Math.abs(rx * ax + rz * az) + hl * Math.abs(fx * ax + fz * az);
    const rb = ex * Math.abs(ax) + ez * Math.abs(az);
    const o = ra + rb - Math.abs(dx * ax + dz * az);
    if (o <= 0) return 0;
    best = Math.min(best, o);
  }
  return best;
}
const issues = new Map();
let desc = "";
const note = (k, msg) => { const e = issues.get(k); if (e) { e.n++; if (e.ex.length < 4) e.ex.push(desc + " :: " + msg); } else { issues.set(k, { n: 1, ex: [desc + " :: " + msg] }); if (V_) console.log(`${k}: ${msg} [${desc}]`); } };
function freeAt(x, z, r) { for (const c of L.nearColliders(x, z, r + 1)) if (x > c.x0 - r && x < c.x1 + r && z > c.z0 - r && z < c.z1 + r) return false; return Math.abs(x) < L.WALL - 4 && Math.abs(z) < L.WALL - 4; }
// a start spot `d` m from a random face of a random wall, aimed at a random point on that face, at a random angle
function aim(d, r) {
  for (let tries = 0; tries < 200; tries++) {
    const c = rnd() < 0.5 ? thin[Math.floor(rnd() * thin.length)] : standing[Math.floor(rnd() * standing.length)];
    const side = Math.floor(rnd() * 4), u = rnd();
    let px, pz, nx, nz;
    if (side === 0) { px = c.x0; pz = c.z0 + u * (c.z1 - c.z0); nx = -1; nz = 0; }
    else if (side === 1) { px = c.x1; pz = c.z0 + u * (c.z1 - c.z0); nx = 1; nz = 0; }
    else if (side === 2) { px = c.x0 + u * (c.x1 - c.x0); pz = c.z0; nx = 0; nz = -1; }
    else { px = c.x0 + u * (c.x1 - c.x0); pz = c.z1; nx = 0; nz = 1; }
    const ang = (rnd() * 2 - 1) * 1.2;   // up to ~70 degrees off square
    const ox = nx * Math.cos(ang) - nz * Math.sin(ang), oz = nz * Math.cos(ang) + nx * Math.sin(ang);
    const x = px + ox * d, z = pz + oz * d;
    if (!freeAt(x, z, r)) continue;
    return { x, z, h: Math.atan2(-ox, -oz), c, ang };
  }
  return null;
}
const designs = { roof: () => V.buildHeli(0x2c8a5a), car: () => V.ownCar, bike: () => V.buildFromTraffic(T.TTYPES.find((t) => /bike|moto/i.test(t.name)) || T.TTYPES[0], 0x884444), heli: () => V.buildHeli(0x2c8a5a), police: () => m["12"].buildPolice() };
const built = {};
let trials = 0, worstClip = 0, worstDesc = "";
const t0 = Date.now();
let simT = 0;
for (const what of WHAT) for (const fps of FPS) for (let tr = 0; tr < TRIALS; tr++) {
  const dt = 1 / fps;
  rs = (SEED * 69621 + what.length * 7907 + fps * 131 + tr * 7) % 2147483646 + 1; rnd(); rnd();
  for (const k in K) K[k] = false;
  W.law.stars = 0; W.law.heat = 0;
  const isVeh = what === "car" || what === "bike" || what === "heli" || what === "police" || what === "roof";
  let v = null, spd = 0, roofC = null;
  if (what === "roof") {   // a heli over a roof (half the time a hollow building's), coming down onto it
    const pool = rnd() < 0.5 && slabs.length ? slabs : tops3;
    const c = pool[Math.floor(rnd() * pool.length)]; roofC = c;
    v = built.roof || (built.roof = designs.roof()); if (!V.vehicles.includes(v)) V.vehicles.push(v);
    const edge = rnd() < 0.4, u = rnd(), w = rnd();
    const x = edge ? (u < 0.5 ? c.x0 + 0.3 : c.x1 - 0.3) : c.x0 + 1 + (c.x1 - c.x0 - 2) * u, z = c.z0 + 1 + (c.z1 - c.z0 - 2) * w;
    const y = c.h + 0.5 + rnd() * 15, vy = -rnd() * 30;
    let clash = false;   // start clear of anything taller round the heli (a tower standing on this roof)
    for (const o of L.nearColliders(x, z, 4)) if (o !== c && o.h - 0.3 > y && !(y + 2.8 < o.y0) && x > o.x0 - 2.5 && x < o.x1 + 2.5 && z > o.z0 - 2.5 && z < o.z1 + 2.5) clash = true;
    if (clash) continue;
    V.set_car(v); P.session.mode = "drive";
    v.pos.set(x, y, z); v.heading = rnd() * 6.28; spd = rnd() < 0.5 ? 0 : rnd() * 20;
    v.vel.set(Math.sin(v.heading) * spd, 0, Math.cos(v.heading) * spd); v.vy = vy; v.steer = 0;
    v.airborne = true; v.lastGH = y; v.health = 1e9; v.wreck = false; v.burnT = 0; v.roll = 0; v.pitch = 0;
    v.spool = 1; v.coll = -1; v.group.position.copy(v.pos);
    K.nitro = true; K.f = spd > 0 && rnd() < 0.5;
    desc = `roof heli ${fps}fps from y ${y.toFixed(1)} vy ${vy.toFixed(0)} at ${x.toFixed(1)},${z.toFixed(1)} roof ${c.x0.toFixed(1)}..${c.x1.toFixed(1)} x ${c.z0.toFixed(1)}..${c.z1.toFixed(1)} top ${c.h.toFixed(2)}${c.y0 ? ' slab from ' + c.y0.toFixed(2) : ''}`;
  } else if (isVeh) {
    const veh = what === "car" && rnd() < 0.3 ? "police" : what;
    v = built[veh] || (built[veh] = designs[veh]()); if (!V.vehicles.includes(v)) V.vehicles.push(v);
    const a = aim(6 + rnd() * 20, Math.max(v.halfL, 2) + 0.5); if (!a) continue;
    spd = [12, 25, 40, 55, 70, 90][Math.floor(rnd() * 6)];
    if (v.isHeli) spd = Math.min(spd, v.spec.maxSpd || 60);
    V.set_car(v); P.session.mode = "drive";
    const y = v.isHeli ? Math.min(Math.max(1.5, tops(a.c) - 2), 2 + rnd() * 6) : CB.groundHeightAt(a.x, a.z);
    if (v.isHeli && y > tops(a.c) - 1) continue;
    v.pos.set(a.x, y, a.z); v.heading = a.h; v.vel.set(Math.sin(a.h) * spd, 0, Math.cos(a.h) * spd); v.vy = 0; v.steer = 0;
    v.airborne = !!v.isHeli; v.lastGH = y; v.health = 1e9; v.wreck = false; v.burnT = 0; v.roll = 0; v.pitch = 0; if (v.bail !== undefined) v.bail = false;
    if (v.isHeli) { v.spool = 1; v.coll = 0; }
    v.group.position.copy(v.pos);
    K.f = true; K.nitro = rnd() < 0.5;
    desc = `${veh} ${fps}fps ${spd} m/s ang ${(a.ang * 57).toFixed(0)} at ${a.x.toFixed(1)},${a.z.toFixed(1)} h ${a.h.toFixed(2)} wall ${a.c.x0.toFixed(1)}..${a.c.x1.toFixed(1)} x ${a.c.z0.toFixed(1)}..${a.c.z1.toFixed(1)} top ${a.c.h}`;
  } else {
    if (P.session.mode !== "foot") { V.set_car(V.ownCar); P.session.mode = "foot"; }
    player.down = 0; player.air = null; player.getup = null; player.tumble = null; player.climb = null; player.vel.set(0, 0, 0);
    if (P.player.dvel) player.dvel.set(0, 0, 0);
    const a = aim(what === "sky" ? 8 + rnd() * 20 : 0.6 + rnd() * 3, 0.5); if (!a) continue;
    if (tops(a.c) < 1.2 && what !== "sky") continue;
    const g = CB.groundHeightAt(a.x, a.z);
    player.pos.set(a.x, g, a.z); player.heading = a.h;
    if (what === "foot") { K.f = true; K.nitro = rnd() < 0.6; if (C.set_camYaw) { C.set_camDist(3); C.set_camYaw(a.h); } desc = `foot ${K.nitro ? "sprint" : "run"} ${fps}fps ang ${(a.ang * 57).toFixed(0)} at ${a.x.toFixed(2)},${a.z.toFixed(2)} wall ${a.c.x0.toFixed(1)}..${a.c.x1.toFixed(1)} x ${a.c.z0.toFixed(1)}..${a.c.z1.toFixed(1)} top ${a.c.h}`; }
    else if (what === "knock") { spd = 4 + rnd() * 26; F.knockPlayer(Math.sin(a.h) * spd, Math.cos(a.h) * spd, spd, 2.4, 0); desc = `knocked ${spd.toFixed(0)} m/s ${fps}fps at ${a.x.toFixed(2)},${a.z.toFixed(2)} wall ${a.c.x0.toFixed(1)}..${a.c.x1.toFixed(1)} x ${a.c.z0.toFixed(1)}..${a.c.z1.toFixed(1)}`; }
    else { if (tops(a.c) < 6) continue; spd = 10 + rnd() * 45; const y = g + 2 + rnd() * (tops(a.c) - 4);
      player.pos.y = y; player.air = { vx: Math.sin(a.h) * spd, vz: Math.cos(a.h) * spd, vy: 0, chute: false, t: 1, hbPrev: true, openT: 0, noChute: false };
      desc = `sky ${spd.toFixed(0)} m/s ${fps}fps y ${y.toFixed(0)} at ${a.x.toFixed(1)},${a.z.toFixed(1)} wall ${a.c.x0.toFixed(1)}..${a.c.x1.toFixed(1)} x ${a.c.z0.toFixed(1)}..${a.c.z1.toFixed(1)} top ${a.c.h}`; }
  }
  trials++;
  desc = `#${what}/${fps}/${tr} ` + desc;
  const trace = process.env.TRACE === `${what}/${fps}/${tr}`; globalThis.__T = trace;
  const body = () => (isVeh ? v.pos : player.pos);
  let px = body().x, pz = body().z, py = body().y;
  const frames = Math.round((isVeh ? 2.5 : 2) * fps);
  for (let f = 0; f < frames; f++) {
    simT += dt;
    C.pl.hp = 100; W.law.stars = 0; W.law.heat = 0;
    try { S.step(dt, simT); } catch (e) { note("exception", e.stack.split("\n").slice(0, 2).join(" | ")); break; }
    if (isVeh && (P.session.mode !== "drive" || V.car !== v)) break;
    if (!isVeh && P.session.mode !== "foot") break;
    const p = body(), y = p.y, lo = Math.min(p.y, py), hi = Math.max(p.y, py) + (!isVeh && player.air ? 0.6 : 0);   // (a falling body lands a little low)
    if (roofC) {   // through the roof: the centre is over it and now well below its top, having started above it
      const c = roofC, over = p.x > c.x0 + 0.05 && p.x < c.x1 - 0.05 && p.z > c.z0 + 0.05 && p.z < c.z1 - 0.05;
      if (over && y < c.h - 0.35) note("through-roof", `f${f} y ${y.toFixed(2)} at ${p.x.toFixed(2)},${p.z.toFixed(2)} (top ${c.h.toFixed(2)})`);
    }
    const fl = isVeh ? (v.isHeli ? (c, l, h) => h <= c.h - 0.3 && !(h + 2.8 < c.y0) : appliesCar) : appliesFoot;   // (the heli's own rule: over a roof less 0.3 m it flies)
    for (const c of L.nearColliders(p.x, p.z, isVeh ? Math.max(v.halfL, 2) + 3 : 3)) {
      if (!fl(c, lo, hi)) continue;
      if (Math.hypot(p.x - px, p.z - pz) < 30 && segHits(c, px, pz, p.x, p.z, 0.02)) {
        const inNow = p.x > c.x0 + 0.02 && p.x < c.x1 - 0.02 && p.z > c.z0 + 0.02 && p.z < c.z1 - 0.02;
        note(inNow ? "centre-in" : "pass-through", `f${f} from ${px.toFixed(2)},${pz.toFixed(2)} to ${p.x.toFixed(2)},${p.z.toFixed(2)} through ${c.x0.toFixed(2)}..${c.x1.toFixed(2)} x ${c.z0.toFixed(2)}..${c.z1.toFixed(2)} top ${c.h} y ${y.toFixed(2)}${isVeh ? '' : (player.climb ? ' climbing' : '') + (player.down > 0 ? ' down' : '') + (player.air ? ' air' : '')}`);
      }
      if (isVeh && !(v.isHeli && process.env.HELICLIP === "0")) { const d = obbDepth(v, c); if (d > worstClip) { worstClip = d; worstDesc = desc; } if (d > CLIP) note("body-clip", `${d.toFixed(2)} m into ${c.x0.toFixed(1)}..${c.x1.toFixed(1)} x ${c.z0.toFixed(1)}..${c.z1.toFixed(1)}`); }
    }
    if (trace && isVeh) for (const c of L.nearColliders(p.x, p.z, 6)) { const d = obbDepth(v, c); if (d > 0.05) console.log(`   in ${d.toFixed(2)} ${c.x0.toFixed(1)}..${c.x1.toFixed(1)} x ${c.z0.toFixed(1)}..${c.z1.toFixed(1)} top ${c.h}${c.y0 ? ' y0 ' + c.y0 : ''}`); }
    if (trace) console.log(`f${f} ${p.x.toFixed(3)},${y.toFixed(2)},${p.z.toFixed(3)} h ${(isVeh ? v.heading : player.heading).toFixed(2)}${isVeh ? ' v ' + Math.hypot(v.vel.x, v.vel.z).toFixed(1) : ' st ' + (player.climb ? 'climb ' : '') + (player.down > 0 ? 'down ' : '') + (player.air ? 'air' : '')}`);
    px = p.x; pz = p.z; py = p.y;
  }
}
// B9's original building moved. Restore its exact box after the random trials,
// isolating it from today's street furniture without changing the seeded hunt.
if (SEED === 7 && FPS.includes(30)) {
  const { simVehicle } = await import("../../src/game/34-vehicle-physics.js");
  for (const c of L.nearColliders(294, 100, 20)) c.off = true;
  L.addCollider(289.75, 295.61, 101.86, 105.26, 2.9);
  const wall = L.lastCollider;
  for (const kind of ["car", "police"]) if (WHAT.includes(kind)) {
    const v = designs[kind]();
    V.set_car(v); P.session.mode = "drive";
    for (let milli = 200; milli <= 260; milli += 2) {
      const h = milli / 1000;
      desc = `B9 ${kind} 30fps 90 m/s heading ${h}`;
      v.pos.set(294.2, CB.groundHeightAt(294.2, 90.8), 90.8);
      v.vel.set(Math.sin(h) * 90, 0, Math.cos(h) * 90);
      Object.assign(v, {heading:h, steer:0, vy:0, airborne:false, lastGH:v.pos.y, health:1e9, wreck:false, burnT:0, roll:0, pitch:0});
      let depth = 0;
      for (let frame = 0; frame < 8; frame++) {
        simVehicle(v, 1/30, {f:true, steer:0});
        depth = Math.max(depth, obbDepth(v, wall));
      }
      if (depth > worstClip) { worstClip = depth; worstDesc = desc; }
      if (!Number.isFinite(depth + v.pos.z) || (milli === 200 && v.vel.z >= 0) || (milli === 260 && v.pos.z < wall.z1))
        note("corner-replay", "expected a bounce at 0.20 and clearance at 0.26");
      if (depth > CLIP) note("body-clip", depth.toFixed(3) + " m");
      trials++;
    }
  }
}
console.log(`seed ${SEED}: ${trials} trials (${WHAT.join(",")} at ${FPS.join("/")} fps) in ${((Date.now() - t0) / 1000).toFixed(0)} s; deepest car body overlap ${worstClip.toFixed(2)} m`);
for (const [k, e] of issues) { console.log(`  ${k} x${e.n}`); for (const x of e.ex) console.log("     " + x); }
process.exit(issues.size ? 1 : 0);

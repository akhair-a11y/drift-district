// Online plan 38.2: the courier run (data: data/delivery.js). Two real jobs through the 37.5 minigame bridge, solo:
//  1. Step into the start circle by the pickup (on foot or in a car). You get the package; in a road car you keep it,
//     otherwise a courier van waits on the road beside the circle with you at the wheel.
//  2. Drive it to the drop (the GPS and a beacon) before the timer (the road route's length / 10 m/s + 40 s).
//  3. A few seconds in, rival cars turn up behind you (out of sight) and chase you down the roads, then ram you once
//     they're close (15-services.js serviceInput routes them, as 38.5's vigilante suspect). Shoot or wreck them and
//     they're out; one left far behind comes round again.
//  Stop within 9 m of the drop: delivered. Top-up = the job's top-up x (half for the timer left, half for the
//  package's condition: the damage your vehicle took on the way), whole $50s; the server caps it at the job's range.
//  Lost: time up, the package's vehicle wrecked with you in it (you're wasted or busted: the activity's own rules).
// Guests play it for fun: no pay and no API call (the bridge does nothing for guests).
// The helpers at the top (seeded numbers, the beacon, the GPS line, open spots) are shared with smuggle.js and
// cargo-drop.js.
import * as THREE from "three";
import { scene } from "../00-scene.js";
import { landHeightAt } from "../02-city-build.js";
import { attachHeadlights, buildFromTraffic, car, disposeVehicle, ownCar, set_car, vehicles } from "../04-vehicles.js";
import { player, session } from "../05-player.js";
import { TTYPES, inView } from "../07-traffic.js";
import { flash } from "../14-law-loop.js";
import { serviceInput } from "../15-services.js";
import { actFmt, dismountNow, registerActivity, seatNow } from "../activity.js";
import { definePlace } from "../activity-places.js";
import { NEWMAP } from "../map-mode.js";
import { openDry } from "../mg-bounty.js";
import { NET, nearestRoad, pointAt, routeBetween } from "../road-net.js";
import { roadY, wetStep } from "../road-surface.js";
import { WP, clearWaypoint, setWaypoint } from "../waypoint.js";
import { WORLD } from "../world-net.js";
import { COURIER, COURIERS, courierLoot, courierTimer, courierTop, packageCondition } from "./data/delivery.js";
import { jobMarks, jobStep, jobTimer, xz } from "./job-steps.js";

// ---------------------------------------------------------------- shared helpers (smuggle.js, cargo-drop.js)
export function rng(seed) {   // mulberry32: the run's own numbers, so a replay of a seed is the same job
  let a = (seed >>> 0) || 1;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const usd = (n) => "$" + Math.round(n).toLocaleString("en-US");
export const focus = () => (session.mode === "drive" ? car.pos : player.pos);
export const speedOf = (v) => Math.hypot(v.vel.x, v.vel.z);
export const siteXZ = (id) => { const s = (WORLD.sites || []).find((q) => q.id === id); return s ? [s.x, s.z] : null; };
// one tall see-through beacon per job kind (made on first use; y: the beacon's foot, default the ground)
export function makeBeacon() {
  let m = null;
  return (P, col, y) => {
    if (!P) { if (m) m.visible = false; return; }
    if (!m) {
      m = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 60, 18, 1, true),
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }));
      m.renderOrder = 2; scene.add(m);
    }
    m.material.color.set(col || "#ffd34d");
    m.position.set(P.x, (Number.isFinite(y) ? y : landHeightAt(P.x, P.z, 0)) + 30, P.z); m.visible = true;
  };
}
// the GPS waypoint on P (null: off). D.gps remembers that this run set it.
export function gpsTo(D, P, name) {
  if (!P) { if (D.gps) { D.gps = 0; clearWaypoint(); } return; }
  if (!WP.on || Math.hypot(WP.x - P.x, WP.z - P.z) > 1) { setWaypoint(P.x, P.z); WP.name = name; WP.placeId = ""; }
  D.gps = 1;
}
// get out of (if you're in it) and remove a job vehicle
export function dropVehicle(v) {
  if (!v) return;
  if (car === v) {
    if (session.mode === "drive") dismountNow(v.pos.x + Math.cos(v.heading) * 2.4, v.pos.z - Math.sin(v.heading) * 2.4, v.heading);
    set_car(ownCar); attachHeadlights(ownCar);
  }
  try { disposeVehicle(v); } catch { /* already gone */ }
}
// the road beside a spot: { x, z, h } on the near lane, heading along the road, gap: from the spot to the road's edge
export function roadBeside(x, z) {
  const q = nearestRoad(x, z, 40);
  if (!q) return null;
  const e = NET.edges[q.e], p = pointAt(e, q.s);
  const nx = x - q.x, nz = z - q.z, l = Math.hypot(nx, nz) || 1, lat = Math.min(e.w / 4, Math.max(0, q.d - 0.5));
  return { x: q.x + (nx / l) * lat, z: q.z + (nz / l) * lat, h: Math.atan2(p.tx, p.tz), gap: q.d - e.w / 2 };
}
// an open spot near a point, 3-14 m off a ground-level road, facing it (the courier's circle and its drop). Cached.
const SPOTS = new Map();
export function curbNear(key, at, pad = 2.5) {
  if (SPOTS.has(key)) return SPOTS.get(key);
  if (!at) return null;   // (the map isn't laid out yet: ask again later)
  let out = null;
  if (NEWMAP) for (let k = 0; k < 700 && !out; k++) {
    const a = k * 2.4, d = k ? 1 + k * 0.42 : 0, x = at[0] + Math.cos(a) * d, z = at[1] + Math.sin(a) * d;
    if (!openDry(x, z, pad)) continue;
    const R = roadBeside(x, z);
    if (!R || R.gap < 3 || R.gap > 14 || wetStep(R.x, R.z) || Math.abs(roadY(R.x, R.z) - landHeightAt(R.x, R.z, 0.5)) > 1.5) continue;
    out = { x, z, h: Math.atan2(R.x - x, R.z - z), road: R };
  }
  SPOTS.set(key, out);
  return out;
}
// the host's shared state for a crew job (the leader's game owns it): ctx.data.S for the leader, the last received
// for a friend (null: nothing yet)
export function hostState(ctx) {
  if (ctx.owner) return ctx.data.S || null;
  const h = ctx.host();
  return h && h.d && typeof h.d === "object" ? h.d : null;
}
// a friend's side of a crew job: follow the leader's state (won / lost), show their HUD line. true: handled
export function followHost(ctx, S, line) {
  if (ctx.owner) return false;
  if (!S) { if (ctx.t > 8) ctx.lose("HOST LEFT"); else ctx.hud("waiting for the leader"); return true; }
  if (S.lost) { ctx.lose(String(S.why || "JOB OFF").slice(0, 24)); return true; }
  if (S.won) { ctx.setScore(S.loot); ctx.finish(S.loot); return true; }
  ctx.hud(line(S));
  return true;
}

// ---------------------------------------------------------------- the courier
export const CR = { col: "#7fd6ff", startR: 5, van: "van", sleep: (ms) => new Promise((res) => setTimeout(res, ms)) };
export function configureCourier(o = {}) { Object.assign(CR, o); }
const beacon = makeBeacon();
export function courierSpots(c) {
  const from = curbNear("cr-from:" + c.id, siteXZ(c.from)), to = curbNear("cr-to:" + c.id, siteXZ(c.to), 1.5);
  return from && to ? { from, to } : null;
}
// the road route's length from the pickup to the drop (metres; the straight line if no route)
const ROUTES = new Map();
export function routeLength(c) {
  if (ROUTES.has(c.id)) return ROUTES.get(c.id);
  const sp = courierSpots(c);
  if (!sp) return 0;
  const r = routeBetween(sp.from.road.x, sp.from.road.z, sp.to.road.x, sp.to.road.z);
  let L = 0;
  if (r && r.pts && r.pts.length > 1) for (let k = 1; k < r.pts.length; k++) L += Math.hypot(r.pts[k][0] - r.pts[k - 1][0], r.pts[k][1] - r.pts[k - 1][1]);
  else L = Math.hypot(sp.to.x - sp.from.x, sp.to.z - sp.from.z) * 1.3;
  ROUTES.set(c.id, L);
  return L;
}
const roadCar = () => session.mode === "drive" && car && !car.isHeli && !car.isBoat && !car.wreck;

// a rival on the road rivalSpawn metres from you, out of sight (seeded); null if there's no such road
function spawnRival(D, rnd) {
  const f = focus(), E = NET.edges;
  for (let k = 0; k < 120 && E.length; k++) {
    const e = E[(rnd() * E.length) | 0];
    if (!e || e.len < 20) continue;
    const p = pointAt(e, e.len * (0.2 + 0.6 * rnd())), d = Math.hypot(p.x - f.x, p.z - f.z);
    if (d < COURIER.rivalSpawn[0] || d > COURIER.rivalSpawn[1] || wetStep(p.x, p.z) || inView(p.x, p.z, 400)) continue;
    if (Math.abs(roadY(p.x, p.z) - landHeightAt(p.x, p.z, 0.5)) > 1.2) continue;   // not a deck or a bridge
    if (vehicles.some((o) => Math.hypot(o.pos.x - p.x, o.pos.z - p.z) < 8)) continue;
    const v = buildFromTraffic(TTYPES.find((t) => t.name === "muscle") || TTYPES[0], [0x1d1f24, 0x5a1414, 0x23303d][D.rivals.length % 3]);
    v.mission = true; v.courierRival = true; v.kind = "rival";   // (not a stolen car: the street code leaves it alone)
    v.health = COURIER.rivalHp;
    const h = Math.atan2(f.x - p.x, f.z - p.z);
    v.pos.set(p.x, roadY(p.x, p.z), p.z); v.heading = h; v.lastGH = v.pos.y; v.vel.set(0, 0, 0);
    v.group.position.copy(v.pos); v.group.rotation.set(0, h, 0);
    if (!vehicles.includes(v)) vehicles.push(v);
    v.ai = { active: true, role: "suspect", phase: "go", target: new THREE.Vector3(f.x, 0, f.z), wp: null, prev: null, cur: null, stuckT: 0, revT: 0, revSteer: 1, age: 0, scan: 0, direct: false };
    const R = { v, inp: { f: false, b: false, hb: false, steer: 0, nitro: false }, out: false };
    v.motorInput = R.inp;
    return R;
  }
  return null;
}
// a rival chases you: the roads (serviceInput) while far, straight at you once close
function driveRival(R, dt) {
  const v = R.v, f = focus(), tv = session.mode === "drive" ? car.vel : player.vel || { x: 0, z: 0 };
  const d = Math.hypot(f.x - v.pos.x, f.z - v.pos.z), inp = R.inp;
  if (d < COURIER.ramR) {
    let e = Math.atan2(f.x + tv.x * 0.4 - v.pos.x, f.z + tv.z * 0.4 - v.pos.z) - v.heading;
    while (e > Math.PI) e -= Math.PI * 2;
    while (e < -Math.PI) e += Math.PI * 2;
    inp.steer = Math.max(-1, Math.min(1, e * 2.4)); inp.f = Math.abs(e) < 2.2; inp.b = !inp.f; inp.hb = false;
    return;
  }
  v.ai.target.set(f.x + tv.x * 1.5, 0, f.z + tv.z * 1.5);   // (a little ahead of you, so it never "arrives" and stops)
  if (v.ai.wp && Math.hypot(v.ai.wp.x - v.pos.x, v.ai.wp.z - v.pos.z) > 120) v.ai.wp = v.ai.route = null;
  const i = serviceInput(v, dt);
  const fast = speedOf(v) < COURIER.rivalSpeed;
  inp.f = i.f && fast; inp.b = i.b; inp.hb = i.hb; inp.steer = i.steer;
}
function tidy(ctx) {
  const D = ctx.data;
  for (const R of D.rivals || []) { R.v.motorInput = null; dropVehicle(R.v); }
  D.rivals = [];
  if (D.van) { dropVehicle(D.van); D.van = null; }
  beacon(null);
}
function setup(c, ctx) {
  const D = ctx.data, sp = courierSpots(c);
  D.sp = sp; D.won = 0; D.loot = 0; D.dmg = 0; D.rivals = []; D.respawns = 0; D.van = null; D.lastV = null; D.lastHp = 0;
  D.rnd = rng(ctx.seed || 1);
  D.timer = courierTimer(routeLength(c));
  if (!sp) return;
  if (!roadCar()) {   // a courier van on the road beside the circle
    const v = D.van = buildFromTraffic(TTYPES.find((t) => t.name === CR.van) || TTYPES[0], 0xd8dde3);
    v.mission = true; v.sideJob = "courier";   // (not a street car: it can't be registered, chopped or sold)
    const R = sp.from.road;
    let x = R.x, z = R.z;
    for (let k = 0; k < 6 && vehicles.some((o) => o !== v && Math.hypot(o.pos.x - x, o.pos.z - z) < 7); k++) { x += Math.sin(R.h) * 8; z += Math.cos(R.h) * 8; }
    v.pos.set(x, roadY(x, z), z); v.heading = R.h; v.vel.set(0, 0, 0); v.vy = 0; v.airborne = false; v.lastGH = v.pos.y;
    v.group.position.copy(v.pos); v.group.rotation.set(0, R.h, 0);
    if (!vehicles.includes(v)) vehicles.push(v);
    seatNow(v);
  }
  flash(`${c.name.toUpperCase()} · ${actFmt(D.timer)} TO THE DROP`, CR.col, 2.4);
}
function step(dt, ctx, c) {
  const D = ctx.data, sp = D.sp, f = focus(), t = ctx.t;
  if (!sp) { ctx.lose("NOT ON THIS MAP"); return; }
  const left = D.timer - t;
  if (left <= 0) { ctx.lose("TOO LATE"); return; }
  // the package's condition: whatever your vehicle loses on the way
  if (session.mode === "drive" && car && !car.isHeli) {
    if (D.lastV === car && car.health < D.lastHp) D.dmg = Math.min(100, D.dmg + (D.lastHp - car.health));
    D.lastV = car; D.lastHp = car.health;
    if (car.wreck && car === D.lastV) { ctx.lose("THE PACKAGE WENT UP WITH THE CAR"); return; }
  } else D.lastV = null;
  // the rivals
  if (t >= COURIER.rivalAfter) {
    D.spawnWait = (D.spawnWait || 0) - dt;
    if (D.rivals.length < c.rivals && D.spawnWait <= 0) {   // (one a frame; no road for one yet: try again in a second)
      const R = spawnRival(D, D.rnd);
      if (R) { D.rivals.push(R); if (D.rivals.length === 1) flash("RIVALS ON YOUR TAIL", "#ff6b5c", 2); } else D.spawnWait = 1;
    }
    for (const R of D.rivals) {
      if (R.out) continue;
      if (!vehicles.includes(R.v) || R.v.wreck || R.v.health <= 15 || car === R.v) { R.out = true; R.v.motorInput = null; continue; }   // (wrecked, or you took it)
      if (Math.hypot(R.v.pos.x - f.x, R.v.pos.z - f.z) > 420 && D.respawns < 6 && !inView(R.v.pos.x, R.v.pos.z, 420)) {   // left far behind: it comes round again
        const n = spawnRival(D, D.rnd);
        if (n) { dropVehicle(R.v); Object.assign(R, n); D.respawns++; continue; }
      }
      driveRival(R, dt);
    }
  }
  const P = sp.to.road;
  beacon(P, CR.col);
  const d = Math.hypot(f.x - P.x, f.z - P.z), slow = session.mode !== "drive" || speedOf(car) < COURIER.stopSpeed;
  // 40.6: the tracker (the drop is its target: the yellow route), the job's own timer, the rivals marked
  jobTimer(ctx, () => Math.max(0, D.timer - ctx.t));
  jobStep(ctx, d < COURIER.dropR * 5 ? 1 : 0);
  const live = D.rivals.filter((R) => !R.out);
  jobMarks(ctx, `${live.length}|${live.map((R) => R.v.id ?? "").join(",")}`, () => [{ at: xz(P), kind: "dropoff", label: "Drop" },
    ...live.map((R) => ({ at: () => (R.out ? null : [R.v.pos.x, R.v.pos.z]), kind: "kill", label: "Rival" }))]);
  if (d < COURIER.dropR && slow) {
    D.loot = courierLoot(c, left / D.timer, D.dmg);
    D.won = 1; ctx.setScore(D.loot); ctx.finish(D.loot);
    flash(`DELIVERED · ${usd(D.loot)} TOP-UP`, "#9fe870", 2.4);
    return;
  }
  const out = D.rivals.filter((R) => !R.out).length;
  ctx.hud(`${actFmt(Math.max(0, left))} left · ${c.name.toLowerCase()}<br><b>GET THE PACKAGE TO THE DROP</b> · ${Math.round(d)} m · package ${Math.round(packageCondition(D.dmg) * 100)}%${out ? ` · <span style="color:#ff6b5c">${out} rival${out > 1 ? "s" : ""}</span>` : ""}`);
}

let registered = false;
export const COURIER_DEFS = {};
export function registerCouriers() {
  if (registered) return;
  registered = true;
  if (!NEWMAP) return;
  for (const c of COURIERS) {
    definePlace({ id: c.id, name: "COURIER PICKUP", r: CR.startR, col: CR.col,
      at: () => { const s = courierSpots(c); return s ? [s.from.x, s.from.z] : siteXZ(c.from) || [0, 0]; },
      h: () => { const s = courierSpots(c); return s ? s.from.h : 0; } });
    COURIER_DEFS[c.id] = registerActivity({
      id: c.id, name: "COURIER", col: CR.col, min: 1, max: 1, solo: true,
      blurb: c.desc,
      noPolice: true, noCheats: true, noWeapons: false, noPvp: true, restore: false,
      duration: COURIER.maxTime - 60, scoreLabel: "TOP-UP", lowWins: false,
      rules: () => [
        "Take the package to the drop before the timer (bring a car, or a van waits for you).",
        `${c.rivals} rival cars come after you and ram you: every dent is a dent in the package.`,
        `Pays $${c.payout.min.toLocaleString("en-US")}-$${c.payout.max.toLocaleString("en-US")}: the quicker and the cleaner, the more.`,
      ],
      canStart: () => (courierSpots(c) ? "" : "NOT ON THIS MAP"),
      // 40.6: the tracker's steps (the drop's road spot is their target)
      objectives: (ctx) => { const sp = ctx ? ctx.data.sp : courierSpots(c), P = sp ? sp.to.road : null; return [
        { id: "drive", text: "Drive the package to the drop", at: xz(P), kind: "deliver" },
        { id: "stop", text: "Stop at the drop", at: xz(P), kind: "deliver" },
      ]; },
      setup: (ctx) => setup(c, ctx),
      step: (dt, ctx) => { if (!ctx.data.won) step(dt, ctx, c); },
      result: (ctx) => ctx.done === 1 && !!ctx.data.won,
      // 37.5 bridge: the top-up the run measured; the server caps it at the job's own range
      missionLoot: (ctx) => (ctx.data.won ? Math.min(courierTop(c), ctx.data.loot) : 0),
      winText: "DELIVERED",
      resultSummary: (ctx) => (ctx.data.won ? `top-up $${ctx.data.loot.toLocaleString("en-US")}` : ""),
      onEnd(ctx) { tidy(ctx); },
      cleanup(ctx) { tidy(ctx); },
    });
  }
}
export const __test = { spawnRival, driveRival, curbNear, roadBeside };

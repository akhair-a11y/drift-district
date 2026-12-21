// Online plan 38.5: the getaway driver job and the four side jobs (taxi, ambulance, firefighter, vigilante), on the
// redeveloped map. Data and pay: data/jobs.js. Street races for cash are Race HQ's (28-race-flow.js, race-pot.js).
//
// Getaway driver (two jobs from the fixer, Nadia Voss; real jobs through the 37.5 minigame bridge, like pack 1):
//  1. Take the job at the meeting point in a car (yours or one you took). The GPS shows the place the crew is robbing;
//     a timer says when they come out (45-70 s).
//  2. Be outside, stopped, when they come out: the three of them run to your car and get in. If nobody's there within
//     25 s the cops get them (failed).
//  3. The alarm: 2-3 stars. Lose the cops, then drop the crew at the safehouse (stopped, in the same car).
//  Pay (server-capped): the job's base + its top-up x (half for time from the pickup to the drop, half for the car's
//  condition), whole $50s. Lost: the getaway car wrecked, time up, wasted or busted.
//
// Side jobs (one start circle each; solo; one run = one call; each won run asks the server for one prize, sj-<svc>-<tier>):
//  - TAXI at the hotel's rank: a taxi is waiting for you. Pick up the fare at the curb, drive them to their stop.
//    Tier by the fare's distance. Lost: the taxi wrecked, time up.
//  - AMBULANCE at the clinic by the mall: drive to the patient, stop beside them while the crew loads them (3 s), bring
//    them back to the clinic. Tier by how far the patient is.
//  - FIREFIGHTER at Station 7 by the construction site: drive the engine to the call, park within 18 m of each fire
//    and the hose puts it out (the same spray the AI fire crews use, 15-services.js hoseSpray). Tier by fire count.
//  - VIGILANTE at the police HQ: the scanner gives you a suspect's car; it drives the road grid (15-services.js
//    serviceInput, as the AI ambulances do). Ram it or shoot it until it's disabled. Tier by the suspect's car. Lost:
//    it gets 380 m away once you've seen it, time up.
// Guests play every one for fun: no prize asked, no API call (economy.js requestPrize asks nothing for a guest).
// Peds used for the fare, the patient and the crew are borrowed from the street (state "mg", so the AI services and
// the street code leave them alone) and given back when the run ends; the run never depends on them being there.
import * as THREE from "three";
import { scene } from "../00-scene.js";
import { landHeightAt } from "../02-city-build.js";
import { attachHeadlights, buildEmergency, buildFromTraffic, car, disposeVehicle, ownCar, set_car, vehicles } from "../04-vehicles.js";
import { player, session, spawnP } from "../05-player.js";
import { TTYPES, focusPos, rr2 } from "../07-traffic.js";
import { pedGround, peds, rejoinWalk, respawnPed, turnToward } from "../08-peds.js";
import { addStars, law } from "../11-wanted.js";
import { buildPolice } from "../12-police.js";
import { flash } from "../14-law-loop.js";
import { hoseSpray, serviceInput } from "../15-services.js";
import { actFmt, dismountNow, registerActivity, seatNow } from "../activity.js";
import { definePlace, place } from "../activity-places.js";
import { prizeId, requestPrize, serverMoney } from "../economy.js";
import { NEWMAP } from "../map-mode.js";
import { openDry } from "../mg-bounty.js";
import { NET, nearestRoad, pointAt } from "../road-net.js";
import { roadY, wetStep } from "../road-surface.js";
import { objRun } from "../obj-run.js";   // 40.6: the objective tracker's steps (its target is the job's GPS)
import { WORLD } from "../world-net.js";
import { GETAWAY, GETAWAYS, SIDE_IDS, SIDE_JOBS, getawayCondition, getawayLoot, sideKind, sidePay, sideTier } from "./data/jobs.js";

export const SJ = {
  col: { getaway: "#e0a43a", taxi: "#f2c12e", ambulance: "#e8f0ff", fire: "#ff5a3a", vigilante: "#4a8dff" },
  startR: 5, roadGap: [3, 14],
  site: { taxi: "hotel", ambulance: "mall", fire: "construction", vigilante: "pd" },
  off: { taxi: [-45, -10], ambulance: [0, 0], fire: [0, 0], vigilante: [30, -10] },   // (clear of the bank heist and the bail bondsman)
  duration: { taxi: 300, ambulance: 300, fire: 300, vigilante: 240 },
  stopR: 10, stopSpeed: 2, hold: 1, load: 3,
  near: 70,                       // the fare / patient appears when you're this close
  fare: [[250, 450], [450, 750], [750, 1100]], pickup: [120, 320],
  patient: [[150, 300], [300, 500], [500, 750]],
  scene: [200, 600], fireR: 18, fireSec: 3, fireSpread: 12,
  suspect: [200, 380], spotR: 140, escapeR: 380, downAt: 25,
  suspectCar: [["sedan", 45], ["muscle", 60], ["super", 70]],
  outFor: 45,                     // seconds out of your job vehicle before the run is lost
  sleep: (ms) => new Promise((res) => setTimeout(res, ms)),
};
export function configureSideJobs(o = {}) { Object.assign(SJ, o); }
const IDS = { taxi: "sj-taxi", ambulance: "sj-ambulance", fire: "sj-fire", vigilante: "sj-vigilante" };

// ---------------------------------------------------------------- small helpers
function rng(seed) {   // mulberry32: the run's own numbers (the scene, the fare), so a replay of a seed is the same job
  let a = (seed >>> 0) || 1;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const focus = () => (session.mode === "drive" ? car.pos : player.pos);
const speedOf = (v) => Math.hypot(v.vel.x, v.vel.z);
const dist = (a, x, z) => Math.hypot(a.x - x, a.z - z);
const usd = (n) => "$" + Math.round(n).toLocaleString("en-US");
const siteXZ = (id) => { const s = (WORLD.sites || []).find((q) => q.id === id); return s ? [s.x, s.z] : null; };
// the road beside a spot: { x, z, h } on the near lane, heading along the road (null if no road within 40 m)
function roadBeside(x, z) {
  const q = nearestRoad(x, z, 40);
  if (!q) return null;
  const e = NET.edges[q.e], p = pointAt(e, q.s);
  const nx = x - q.x, nz = z - q.z, l = Math.hypot(nx, nz) || 1, lat = Math.min(e.w / 4, Math.max(0, q.d - 0.5));
  return { x: q.x + (nx / l) * lat, z: q.z + (nz / l) * lat, h: Math.atan2(p.tx, p.tz), gap: q.d - e.w / 2 };
}
// an open spot near a built place, 3-14 m off a road, facing it (start circles, the robbery's door, the safehouse).
// (It doesn't look at the other activities' places: resolving theirs from here could cache one half worked out, as a
// contract's is while it looks at ours. check:sidejobs checks that none of ours overlaps another.)
const SPOTS = new Map();
function spotNear(key, at, pad = 2.5) {
  if (SPOTS.has(key)) return SPOTS.get(key);
  if (!at) return null;   // (the map isn't laid out yet: ask again later)
  let out = null;
  if (NEWMAP && at) {
    for (let k = 0; k < 700 && !out; k++) {
      const a = k * 2.4, d = k ? 1 + k * 0.42 : 0, x = at[0] + Math.cos(a) * d, z = at[1] + Math.sin(a) * d;
      if (!openDry(x, z, pad)) continue;
      const R = roadBeside(x, z);
      if (!R || R.gap < SJ.roadGap[0] || R.gap > SJ.roadGap[1] || wetStep(R.x, R.z) || Math.abs(roadY(R.x, R.z) - landHeightAt(R.x, R.z, 0.5)) > 1.5) continue;
      out = { x, z, h: Math.atan2(R.x - x, R.z - z), road: R };
    }
  }
  SPOTS.set(key, out);
  return out;
}
// a curb spot lo-hi metres from (x, z), seeded: on a sidewalk beside a ground-level road, with its lane point
function curbSpot(rnd, x, z, lo, hi, avoid = null) {
  let best = null, bs = -1e9;
  const E = NET.edges;
  for (let k = 0; k < 160 && E.length; k++) {
    const e = E[(rnd() * E.length) | 0];
    if (!e || e.len < 24) continue;
    const p = pointAt(e, e.len * (0.2 + 0.6 * rnd())), side = rnd() < 0.5 ? -1 : 1;
    const nx = p.tz * side, nz = -p.tx * side, off = e.w / 2 + 1.6;
    const sx = p.x + nx * off, sz = p.z + nz * off;
    if (wetStep(p.x, p.z) || !openDry(sx, sz, 0.5)) continue;
    const gy = landHeightAt(p.x, p.z, 0.5);
    if (Math.abs(roadY(p.x, p.z) - gy) > 1.2 || Math.abs(landHeightAt(sx, sz, 0.5) - gy) > 1.2) continue;   // not a deck or a ramp
    const d = Math.hypot(sx - x, sz - z), da = avoid ? Math.hypot(sx - avoid[0], sz - avoid[1]) : 1e9;
    const sc = (d >= lo && d <= hi ? 100 : -Math.min(Math.abs(d - lo), Math.abs(d - hi))) + Math.min(da, 150) * 0.05;
    if (sc > bs) { bs = sc; best = { x: sx, z: sz, h: Math.atan2(-nx, -nz), rx: p.x + nx * e.w / 4, rz: p.z + nz * e.w / 4, rh: Math.atan2(p.tx, p.tz) }; }
    if (bs >= 100) break;
  }
  return best;
}
// borrow a street ped for a part (the fare, the patient, a robber): the one farthest from you, put at (x, z)
function grabPed(x, z, h, step) {
  let best = null, bd = -1;
  for (const p of peds) {
    if (p.seat > 0 || p.cop || p.worker || p.emsBy || p.mg || p.veh || p.state !== "walk") continue;
    const d = p.pos.distanceToSquared(focusPos);
    if (d > bd) { bd = d; best = p; }
  }
  if (!best) return null;
  best.pos.set(x, pedGround(x, z), z); best.vel.set(0, 0, 0); best.cross = null;
  best.state = "mg"; best.tilt = 0; best.lift = 0; best.seat = 0; best.heading = h || 0; best.ko = false;
  best.mg = { sj: true, step: step || (() => 0), canDamage: () => false };
  return best;
}
function releasePed(p, hide) {
  if (!p || !p.mg || !p.mg.sj) return;
  p.mg = null; p.ko = false; p.tilt = 0; p.lift = 0;
  if (hide) respawnPed(p, 120, 220, true); else rejoinWalk(p);
}
// one tall see-through beacon over where you're going
let beaconMesh = null;
function beacon(P, col) {
  if (!beaconMesh) {
    beaconMesh = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 60, 18, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }));
    beaconMesh.visible = false; beaconMesh.renderOrder = 2; scene.add(beaconMesh);
  }
  if (!P) { beaconMesh.visible = false; return; }
  beaconMesh.material.color.set(col || "#ffd34d");
  beaconMesh.position.set(P.x, landHeightAt(P.x, P.z, 0) + 30, P.z); beaconMesh.visible = true;
}
// where the job sends you now (the tracker's current step points here; the player's own waypoint stays theirs)
function gps(D, P, name) { D.gpsAt = P || null; D.gpsName = P ? name : ""; }
const gpsXZ = (ctx) => () => { const P = ctx && ctx.data && ctx.data.gpsAt; return P ? [P.x, P.z] : null; };
// 40.6: the tracker's steps for each job (its phase picks the step; the target is wherever gps() points)
const SJ_STEPS = {
  taxi: (at) => [{ id: "pick", text: "Pick up the fare at the curb", at }, { id: "ride", text: "Drive the fare to their stop", kind: "drive", at }],
  ambulance: (at) => [{ id: "pick", text: "Get to the patient and stop", at }, { id: "load", text: "Hold still while they load", kind: "hold", at },
    { id: "back", text: "Bring them back to the clinic", kind: "deliver", at }],
  fire: (at) => [{ id: "go", text: "Drive the engine to the fire", kind: "drive", at }, { id: "hose", text: `Park within ${SJ.fireR} m and hose it`, kind: "kill", at }],
  vigilante: (at) => [{ id: "find", text: "Find the suspect's car", at }, { id: "down", text: "Ram or shoot it until it stops", kind: "kill", at }],
};
function sjObj(ctx, svc) {
  const T = objRun(ctx, IDS[svc]), D = ctx.data;
  if (!T.on || D.ph === "done") return;
  if (svc === "taxi") T.step(D.ph === "ride" ? 1 : 0);
  else if (svc === "ambulance") T.step(D.ph === "back" ? 2 : D.hold > 0 ? 1 : 0);
  else if (svc === "fire") {
    const live = D.fires.filter((q) => q.hp > 0), P = D.gpsAt;
    T.step(P && inJob(D) && dist(car.pos, P.x, P.z) < SJ.fireR ? 1 : 0);
    T.progress(D.fires.length - live.length, D.fires.length);
    T.marks(live.length + ":" + D.fires.length, () => live.map((q) => ({ at: [q.x, q.z], kind: "target", label: "FIRE" })));
  } else if (svc === "vigilante") {
    const hp0 = SJ.suspectCar[D.tier - 1][1], v = D.sus;
    T.step(D.seen ? 1 : 0);
    if (D.seen && v) T.progress(Math.round(hp0 - Math.max(SJ.downAt, v.health)), hp0 - SJ.downAt);
    T.marks(v ? "s" : "", () => (v ? [{ at: () => [v.pos.x, v.pos.z], kind: "target", label: "SUSPECT" }] : []));
  }
}
// the getaway: the job (wait outside), the pickup (the crew getting in), losing the cops, the safehouse
const GA_STEPS = (at) => [{ id: "go", text: "Wait outside the job, stopped", at }, { id: "pick", text: "Pull up and let the crew in", kind: "hold", at },
  { id: "cops", text: "Lose the cops", kind: "escape" }, { id: "drop", text: "Drop the crew at the safehouse", kind: "deliver", at }];
function gaObj(ctx, g) {
  const T = objRun(ctx, g.id), D = ctx.data;
  if (!T.on || D.ph === "done") return;
  T.step({ go: 0, out: 1, escape: 2, drop: 3 }[D.ph] ?? 0);
  if (D.ph === "out") {
    T.progress(D.aboard, GETAWAY.crew);
    if (!D.aboard) T.timer("win", () => (D.ph === "out" && !D.aboard ? Math.max(0, GETAWAY.window - (ctx.t - D.outT)) : null));
    else T.timer("run", () => (ctx.done ? null : ctx.left));
  } else T.timer("run", () => (ctx.done ? null : ctx.left));
}
// a vehicle for the job, on the road beside its start, you at the wheel
function spawnFor(svc, R) {
  let v;
  if (svc === "taxi") v = buildFromTraffic(TTYPES.find((t) => t.taxi) || TTYPES[0], 0xf2c12e);
  else if (svc === "ambulance") v = buildEmergency("ems");
  else if (svc === "fire") v = buildEmergency("fire");
  else { v = buildPolice(); v.playerCar = true; if (v.ai) v.ai.active = false; }
  v.mission = true; v.sideJob = svc;   // not a street car: it can't be registered, chopped or sold
  let x = R.x, z = R.z;
  for (let k = 0; k < 6 && vehicles.some((o) => o !== v && Math.hypot(o.pos.x - x, o.pos.z - z) < 7); k++) { x += Math.sin(R.h) * 8; z += Math.cos(R.h) * 8; }
  v.pos.set(x, NEWMAP ? roadY(x, z) : 0, z); v.heading = R.h; v.vel.set(0, 0, 0); v.vy = 0; v.airborne = false; v.lastGH = v.pos.y;
  v.group.position.copy(v.pos); v.group.rotation.set(0, R.h, 0);
  if (!vehicles.includes(v)) vehicles.push(v);
  return v;
}
function dropVehicle(v) {
  if (!v) return;
  if (car === v) {
    if (session.mode === "drive") dismountNow(v.pos.x + Math.cos(v.heading) * 2.4, v.pos.z - Math.sin(v.heading) * 2.4, v.heading);
    set_car(ownCar); attachHeadlights(ownCar);
  }
  try { disposeVehicle(v); } catch { /* already gone */ }
}
// a won side-job run asks the server for its prize, once. "Too soon" (a run quicker than the tier's gap, or right after
// another prize) waits the server's `wait` and asks again with a fresh id (the first ask paid nothing). Guests: nothing.
export async function payRun(kind, sid) {
  if (!serverMoney()) return { ok: false, skipped: "guest" };
  let r = await requestPrize(kind, prizeId(sid));
  for (let i = 0; i < 3 && r && !r.ok && Number.isFinite(r.wait) && r.wait > 0 && r.wait <= 180; i++) {
    await SJ.sleep(r.wait * 1000 + 250);
    r = await requestPrize(kind, prizeId(sid));
  }
  return r;
}

// ---------------------------------------------------------------- the places
const anchorOf = (svc) => { const s = siteXZ(SJ.site[svc]), o = SJ.off[svc] || [0, 0]; return s ? [s[0] + o[0], s[1] + o[1]] : null; };
export const startOf = (svc) => spotNear("start:" + svc, anchorOf(svc));
export function getawaySpots(g) {
  const meet = spotNear("meet:" + g.id, siteXZ(g.meet)), pick = spotNear("pick:" + g.id, siteXZ(g.pickup), 1.2), safe = spotNear("safe:" + g.id, siteXZ(g.safe), 1.5);
  return meet && pick && safe ? { meet, pick, safe } : null;
}

// ---------------------------------------------------------------- the side jobs
function tidy(ctx) {
  const D = ctx.data;
  for (const p of [D.fare, D.patient, ...(D.crew || []).map((c) => c.p)]) releasePed(p, true);
  D.fare = D.patient = null;
  if (D.crew) for (const c of D.crew) c.p = null;
  if (D.sus) { D.sus.motorInput = null; dropVehicle(D.sus); D.sus = null; }
  if (D.v) { dropVehicle(D.v); D.v = null; }
  D.gpsAt = null;
  beacon(null);
}
// the run's scene (seeded): where the fare / patient / fires / suspect are and the tier it pays
function planScene(svc, ctx) {
  const D = ctx.data, S = startOf(svc), rnd = rng(ctx.seed || 1);
  if (svc === "taxi") {
    const P1 = curbSpot(rnd, S.x, S.z, SJ.pickup[0], SJ.pickup[1]);
    const want = SJ.fare[(rnd() * 3) | 0];
    const P2 = P1 && curbSpot(rnd, P1.x, P1.z, want[0], want[1], [S.x, S.z]);
    D.P1 = P1; D.P2 = P2; D.measure = P1 && P2 ? Math.hypot(P2.x - P1.x, P2.z - P1.z) : 0;
  } else if (svc === "ambulance") {
    const want = SJ.patient[(rnd() * 3) | 0];
    D.P1 = curbSpot(rnd, S.x, S.z, want[0], want[1]); D.measure = D.P1 ? Math.hypot(D.P1.x - S.x, D.P1.z - S.z) : 0;
  } else if (svc === "fire") {
    const P1 = curbSpot(rnd, S.x, S.z, SJ.scene[0], SJ.scene[1]), n = 1 + ((rnd() * 3) | 0);
    D.fires = [];
    if (P1) for (let k = 0; k < 60 && D.fires.length < n; k++) {
      const a = rnd() * Math.PI * 2, r = k ? 3 + rnd() * SJ.fireSpread : 0, x = P1.x + Math.cos(a) * r, z = P1.z + Math.sin(a) * r;
      if (openDry(x, z, 0.8) && D.fires.every((f) => Math.hypot(f.x - x, f.z - z) > 4)) D.fires.push({ x, z, hp: 1 });
    }
    D.P1 = P1; D.measure = D.fires.length;
  } else {
    D.P1 = curbSpot(rnd, S.x, S.z, SJ.suspect[0], SJ.suspect[1]); D.measure = 1 + ((rnd() * 3) | 0); D.rnd = rnd;
  }
  D.tier = sideTier(svc, D.measure);
  D.pay = sidePay(svc, D.tier);
}
function inJob(D) { return session.mode === "drive" && car === D.v; }
function stoppedAt(D, P, r = SJ.stopR) { return inJob(D) && P && dist(car.pos, P.x, P.z) < r && speedOf(car) < SJ.stopSpeed; }
// common: the job vehicle wrecked, or you out of it too long
function common(dt, ctx, svc) {
  const D = ctx.data;
  if (!D.v || D.v.wreck || !vehicles.includes(D.v)) { ctx.lose(`${SJ_NAMES[svc]} WRECKED`); return false; }
  D.outT = inJob(D) ? 0 : (D.outT || 0) + dt;
  if (D.outT > SJ.outFor) { ctx.lose("YOU LEFT THE " + SJ_NAMES[svc]); return false; }
  return true;
}
const SJ_NAMES = { taxi: "TAXI", ambulance: "AMBULANCE", fire: "ENGINE", vigilante: "CRUISER" };
function line(ctx, svc, text) {
  const D = ctx.data, tl = ctx.left;
  const back = D.outT > 0 ? `<br><b style="color:#ffb347">GET BACK IN THE ${SJ_NAMES[svc]} · ${Math.ceil(SJ.outFor - D.outT)} s</b>` : "";
  ctx.hud(`${Number.isFinite(tl) ? `${actFmt(Math.max(0, tl))} left · ` : ""}${SIDE_JOBS[svc].name.toLowerCase()} · tier ${D.tier} · pays ${usd(D.pay)}<br>${text}${back}`);
}
function win(ctx, text) { const D = ctx.data; D.won = 1; ctx.setScore(D.pay); ctx.finish(D.pay); flash(`${text} · ${usd(D.pay)}`, "#9fe870", 2.4); }

const STEPS = {
  taxi(dt, ctx) {
    const D = ctx.data, f = focus();
    if (D.ph === "pick") {
      gps(D, D.P1, "TAXI FARE"); beacon(D.P1, SJ.col.taxi);
      if (!D.fare && dist(f, D.P1.x, D.P1.z) < SJ.near) D.fare = grabPed(D.P1.x, D.P1.z, D.P1.h, (p, dt2) => { if (D.v) turnToward(p, D.v.pos.x - p.pos.x, D.v.pos.z - p.pos.z, 6, dt2); return 0; });
      D.hold = stoppedAt(D, D.P1) ? (D.hold || 0) + dt : 0;
      if (D.hold >= SJ.hold) { releasePed(D.fare, true); D.fare = null; D.ph = "ride"; D.hold = 0; flash("FARE IN · TO THEIR STOP", SJ.col.taxi, 2); }
      line(ctx, "taxi", `<b>PICK UP THE FARE</b> · ${Math.round(dist(f, D.P1.x, D.P1.z))} m · stop at the curb`);
    } else if (D.ph === "ride") {
      gps(D, D.P2, "FARE'S STOP"); beacon(D.P2, SJ.col.taxi);
      D.hold = stoppedAt(D, D.P2) ? (D.hold || 0) + dt : 0;
      if (D.hold >= SJ.hold) {
        D.ph = "done";
        const p = grabPed(D.P2.x, D.P2.z, D.P2.h); if (p) { p.mg = null; rejoinWalk(p); }   // the fare gets out and walks off
        win(ctx, "FARE PAID");
        return;
      }
      line(ctx, "taxi", `<b>DRIVE THE FARE TO THEIR STOP</b> · ${Math.round(dist(f, D.P2.x, D.P2.z))} m`);
    }
  },
  ambulance(dt, ctx) {
    const D = ctx.data, f = focus(), S0 = startOf("ambulance"), S = { x: S0.road.x, z: S0.road.z };   // (pull up on the road by the clinic)
    if (D.ph === "pick") {
      gps(D, D.P1, "PATIENT"); beacon(D.P1, SJ.col.ambulance);
      if (!D.patient && dist(f, D.P1.x, D.P1.z) < SJ.near) {
        const p = D.patient = grabPed(D.P1.x, D.P1.z, D.P1.h);
        if (p) { p.state = "down"; p.ko = true; p.koT = 0; p.timer = 5; p.tilt = -Math.PI / 2; p.lift = 0.13; p.vel.set(0, 0, 0); }
      }
      if (D.patient) { D.patient.koT = 0; D.patient.ko = true; }   // stays down until loaded
      D.hold = stoppedAt(D, D.P1) ? (D.hold || 0) + dt : 0;
      if (D.hold >= SJ.load) { releasePed(D.patient, true); D.patient = null; D.ph = "back"; D.hold = 0; flash("PATIENT LOADED · BACK TO THE CLINIC", SJ.col.ambulance, 2); }
      line(ctx, "ambulance", D.hold > 0 ? `<b>LOADING THE PATIENT</b> · ${Math.ceil(SJ.load - D.hold)} s` : `<b>GET TO THE PATIENT</b> · ${Math.round(dist(f, D.P1.x, D.P1.z))} m · stop beside them`);
    } else if (D.ph === "back") {
      gps(D, S, "CLINIC"); beacon(S, SJ.col.ambulance);
      D.hold = stoppedAt(D, S) ? (D.hold || 0) + dt : 0;
      if (D.hold >= SJ.hold) { D.ph = "done"; win(ctx, "PATIENT DELIVERED"); return; }
      line(ctx, "ambulance", `<b>BACK TO THE CLINIC</b> · ${Math.round(dist(f, S.x, S.z))} m`);
    }
  },
  fire(dt, ctx) {
    const D = ctx.data, f = focus();
    const live = D.fires.filter((q) => q.hp > 0);
    if (!live.length) { D.ph = "done"; win(ctx, "ALL FIRES OUT"); return; }
    let near = live[0], nd = Infinity;
    for (const q of live) { const d = dist(f, q.x, q.z); if (d < nd) { nd = d; near = q; } }
    gps(D, near, "FIRE"); beacon(near, SJ.col.fire);
    for (const q of live) {   // the flames (only near enough to see)
      if (dist(focusPos, q.x, q.z) > 260 || Math.random() > dt * 40 * q.hp + 0.05) continue;
      const y = landHeightAt(q.x, q.z, 0.5);
      spawnP(q.x + rr2(-1, 1), y + 0.3, q.z + rr2(-1, 1), rr2(-0.3, 0.3), rr2(2, 4.5), rr2(-0.3, 0.3), rr2(0.3, 0.6) * (0.5 + q.hp), 0.8, Math.random() < 0.7 ? (Math.random() < 0.5 ? 0xff6a1a : 0xffb020) : 0x3a3a3a);
    }
    const parked = inJob(D) && speedOf(car) < 1.5 && nd < SJ.fireR;
    if (parked) {
      const dx = near.x - car.pos.x, dz = near.z - car.pos.z, d = Math.hypot(dx, dz) || 1;
      hoseSpray({ x: car.pos.x, y: car.pos.y + 1.2, z: car.pos.z }, dx, dz, d); hoseSpray({ x: car.pos.x, y: car.pos.y + 1.2, z: car.pos.z }, dx, dz, d);
      near.hp -= dt / SJ.fireSec;
      if (near.hp <= 0) { near.hp = 0; flash("FIRE OUT", "#9fd8ff", 1.4); }
    }
    line(ctx, "fire", parked ? `<b>HOSING IT DOWN</b> · ${Math.round(near.hp * 100)}%` : `<b>${live.length} FIRE${live.length > 1 ? "S" : ""} TO PUT OUT</b> · ${Math.round(nd)} m · park the engine within ${SJ.fireR} m`);
  },
  vigilante(dt, ctx) {
    const D = ctx.data, f = focus(), v = D.sus;
    if (!v || !vehicles.includes(v)) { ctx.lose("THE SUSPECT GOT AWAY"); return; }
    const d = dist(f, v.pos.x, v.pos.z);
    if (d < SJ.spotR) D.seen = 1;
    if (v.wreck || v.health <= SJ.downAt || car === v) {   // (pulling the suspect out of their car counts too)
      v.motorInput = D.stop; D.ph = "done"; win(ctx, "SUSPECT DOWN"); return;
    }
    if (D.seen && d > SJ.escapeR) { ctx.lose("THE SUSPECT GOT AWAY"); return; }
    // the suspect drives the road grid away from you, like an ambulance going home (15-services.js serviceInput)
    if (dist(v.pos, v.ai.target.x, v.ai.target.z) < 45) newTarget(D, v);
    const i = serviceInput(v, dt);
    D.inp.f = i.f; D.inp.b = i.b; D.inp.hb = i.hb; D.inp.steer = i.steer; D.inp.nitro = false;
    v.motorInput = D.inp;
    gps(D, v.pos, "SUSPECT"); beacon(v.pos, SJ.col.vigilante);
    line(ctx, "vigilante", `<b>${D.seen ? "TAKE THE SUSPECT DOWN" : "FIND THE SUSPECT"}</b> · ${Math.round(d)} m · ${v.name.toUpperCase()} · damage ${Math.round(100 - v.health)}% (disabled at ${100 - SJ.downAt}%)`);
  },
};
function newTarget(D, v) {   // a junction far from you (seeded), for the suspect to run to
  const rnd = D.rnd, f = focus();
  let best = null, bd = -1;
  for (let k = 0; k < 10 && NET.nodes.length; k++) {
    const n = NET.nodes[(rnd() * NET.nodes.length) | 0];
    if (wetStep(n.x, n.z)) continue;
    const d = Math.hypot(n.x - f.x, n.z - f.z) + Math.hypot(n.x - v.pos.x, n.z - v.pos.z) * 0.3;
    if (d > bd) { bd = d; best = n; }
  }
  if (best) { v.ai.target.set(best.x, 0, best.z); v.ai.wp = v.ai.route = null; }
}
function setupService(svc, ctx) {
  const D = ctx.data, S = startOf(svc);
  D.ph = "pick"; D.hold = 0; D.outT = 0; D.won = 0; D.gpsAt = null;
  planScene(svc, ctx);
  D.v = spawnFor(svc, S.road);
  seatNow(D.v);
  if (svc === "vigilante" && D.P1) {
    const [type, hp] = SJ.suspectCar[D.tier - 1];
    const v = D.sus = buildFromTraffic(TTYPES.find((t) => t.name === type) || TTYPES[0], [0x2b2f36, 0x6b1d1d, 0x111111][D.tier - 1]);
    v.mission = true; v.sjSuspect = true; v.health = hp;
    v.kind = "suspect";   // not a stolen car: the street code would hand it back to traffic once it's 230 m off
    v.pos.set(D.P1.rx, roadY(D.P1.rx, D.P1.rz), D.P1.rz); v.heading = D.P1.rh; v.lastGH = v.pos.y;
    v.group.position.copy(v.pos); v.group.rotation.set(0, v.heading, 0);
    v.ai = { active: true, role: "suspect", phase: "go", target: new THREE.Vector3(), wp: null, prev: null, cur: null, stuckT: 0, revT: 0, revSteer: 1, age: 0, scan: 0, direct: false };
    D.inp = { f: false, b: false, hb: false, steer: 0, nitro: false }; D.stop = { f: false, b: true, hb: true, steer: 0, nitro: false };
    newTarget(D, v);
    D.seen = 0;
  }
  flash(`${SIDE_JOBS[svc].name} · TIER ${D.tier} · ${usd(D.pay)}`, SJ.col[svc], 2);
}
const RULES = {
  taxi: ["A taxi is waiting on the road. Pick up the fare at the curb (stop beside them).", "Drive them to their stop and stop at the curb. Longer fares pay more ($250-$800).", "Wreck the taxi and the fare's off."],
  ambulance: ["Drive the ambulance to the patient and stop beside them while the crew loads them.", "Bring them back to the clinic. Patients farther out pay more ($300-$1,000).", "Wreck the ambulance and the call's off."],
  fire: ["Drive the engine to the call. Park within 18 m of a fire and the hose puts it out.", "Put out every fire. More fires pay more ($350-$900).", "No speeding through the flames: stop to spray."],
  vigilante: ["The scanner has a suspect's car. Find it, then ram it or shoot it until it's disabled.", "Faster cars pay more ($300-$1,000). Lose it by 380 m and it got away.", "No wanted level while you're on the job."],
};

// ---------------------------------------------------------------- the getaway driver
function crewStep(c) { return () => (c.run ? 5.2 : 0); }
function setupGetaway(g, ctx) {
  const D = ctx.data, sp = getawaySpots(g), rnd = rng(ctx.seed || 1);
  D.sp = sp; D.ph = "go"; D.outAt = GETAWAY.wait[0] + rnd() * (GETAWAY.wait[1] - GETAWAY.wait[0]);
  D.crew = []; D.aboard = 0; D.cv = null; D.tPick = 0; D.loot = 0; D.gpsAt = null; D.won = 0;
  flash(`${g.name.toUpperCase()} · BE OUTSIDE WHEN THEY COME OUT`, SJ.col.getaway, 2.4);
}
function getawayStep(dt, ctx, g) {
  const D = ctx.data, sp = D.sp, f = focus(), t = ctx.t;
  if (!sp) { ctx.lose("NOT ON THIS MAP"); return; }
  const drv = session.mode === "drive" && !car.isHeli && !car.isBoat && !car.wreck ? car : null;
  const tl = ctx.left, clock = Number.isFinite(tl) ? `${actFmt(Math.max(0, tl))} left · ` : "";
  const P = sp.pick, Q = sp.safe;
  if (D.ph === "go") {
    gps(D, P, "THE JOB"); beacon(P, SJ.col.getaway);
    if (t >= D.outAt) {
      D.ph = "out"; D.outT = t;
      for (let k = 0; k < GETAWAY.crew; k++) {
        const a = P.h + Math.PI + (k - 1) * 0.5, x = P.x + Math.sin(a) * 1.5, z = P.z + Math.cos(a) * 1.5, c = { x, z, in: false, run: false, p: null };
        c.p = grabPed(x, z, P.h, crewStep(c));
        D.crew.push(c);
      }
      flash("THE CREW IS COMING OUT", "#ffb347", 2);
    }
    ctx.hud(`${clock}getaway for Nadia<br><b>BE OUTSIDE THE JOB, STOPPED</b> · ${Math.round(dist(f, P.x, P.z))} m · they come out in ${actFmt(Math.max(0, D.outAt - t))}`);
    return;
  }
  if (D.ph === "out") {
    gps(D, P, "THE JOB"); beacon(P, SJ.col.getaway);
    const ready = drv && dist(drv.pos, P.x, P.z) < GETAWAY.pickR && speedOf(drv) < GETAWAY.stopSpeed;
    for (const c of D.crew) {
      if (c.in) continue;
      c.run = !!ready;
      if (ready) {
        const dx = drv.pos.x - c.x, dz = drv.pos.z - c.z, d = Math.hypot(dx, dz) || 1, s = Math.min(d, 5.2 * dt);
        c.x += (dx / d) * s; c.z += (dz / d) * s;
        if (Math.hypot(drv.pos.x - c.x, drv.pos.z - c.z) < GETAWAY.boardR + (drv.halfW || 1)) { c.in = true; D.aboard++; releasePed(c.p, true); c.p = null; }
      }
      if (c.p) { c.p.pos.x = c.x; c.p.pos.z = c.z; c.p.pos.y = pedGround(c.x, c.z); if (drv) turnToward(c.p, drv.pos.x - c.x, drv.pos.z - c.z, 10, dt); }
    }
    if (D.aboard >= GETAWAY.crew) {
      D.cv = drv; D.ph = "escape"; D.tPick = t;
      addStars(Math.max(0, g.stars - (law.stars | 0)));
      flash(`GO GO GO · ${g.stars} STARS · LOSE THE COPS`, "#ff6b5c", 2.4);
    } else if (!D.aboard && t - D.outT > GETAWAY.window) { ctx.lose("THE COPS GOT THE CREW"); return; }
    ctx.hud(`${clock}getaway for Nadia<br><b>${D.aboard ? `THE CREW IS GETTING IN · ${D.aboard}/${GETAWAY.crew}` : `PULL UP AND STOP · ${Math.max(0, Math.ceil(GETAWAY.window - (t - D.outT)))} s`}</b> · ${Math.round(dist(f, P.x, P.z))} m`);
    return;
  }
  // with the crew in D.cv
  if (!D.cv || D.cv.wreck || !vehicles.includes(D.cv)) { ctx.lose("THE GETAWAY CAR IS WRECKED"); return; }
  const inCv = session.mode === "drive" && car === D.cv;
  const cond = `condition ${Math.round(getawayCondition(D.cv.health) * 100)}%`;
  if (D.ph === "escape") {
    gps(D, null); beacon(null);
    if ((law.stars | 0) === 0) { D.ph = "drop"; flash("COPS LOST · TO THE SAFEHOUSE", "#9fe870", 2); }
    ctx.hud(`${clock}getaway for Nadia<br><b>${inCv ? "LOSE THE COPS" : "GET BACK IN THE CAR · THE CREW IS IN IT"}</b> · ${cond}`);
    return;
  }
  if (D.ph === "drop") {
    if ((law.stars | 0) > 0) { D.ph = "escape"; return; }
    gps(D, Q.road, "SAFEHOUSE"); beacon(Q.road, SJ.col.getaway);
    if (inCv && dist(car.pos, Q.road.x, Q.road.z) < GETAWAY.dropR && speedOf(car) < GETAWAY.stopSpeed) {
      D.loot = getawayLoot(g, t - D.tPick, D.cv.health, D.cv.wreck);
      D.ph = "done"; D.won = 1;
      for (let k = 0; k < GETAWAY.crew; k++) { const p = grabPed(Q.x + (k - 1) * 1.2, Q.z, Q.h); if (p) { p.mg = null; rejoinWalk(p); } }   // they get out and walk off
      ctx.setScore(D.loot); ctx.finish(D.loot);
      flash(`CREW DELIVERED · ${usd(D.loot)} TOP-UP`, "#9fe870", 2.4);
      return;
    }
    const sec = t - D.tPick;
    ctx.hud(`${clock}getaway for Nadia<br><b>${inCv ? "DROP THE CREW AT THE SAFEHOUSE" : "GET BACK IN THE CAR · THE CREW IS IN IT"}</b> · ${Math.round(dist(f, Q.road.x, Q.road.z))} m · ${actFmt(sec)} since the pickup · ${cond}`);
  }
}

// ---------------------------------------------------------------- registering
let registered = false;
export const SIDE_DEFS = {};
export function registerSideJobs() {
  if (registered) return;
  registered = true;
  if (!NEWMAP) return;
  for (const svc of SIDE_IDS) {
    const id = IDS[svc], nm = SIDE_JOBS[svc].name, col = SJ.col[svc];
    const label = { taxi: "TAXI RANK", ambulance: "CLINIC (AMBULANCE)", fire: "STATION 7 (FIREFIGHTER)", vigilante: "POLICE SCANNER (VIGILANTE)" }[svc];
    definePlace({ id, name: label, r: SJ.startR, col,
      at: () => { const S = startOf(svc); return S ? [S.x, S.z] : anchorOf(svc) || [0, 0]; },
      h: () => { const S = startOf(svc); return S ? S.h : 0; } });
    SIDE_DEFS[svc] = registerActivity({
      id, name: nm, col, min: 1, max: 1, solo: true,
      objectives: (ctx) => SJ_STEPS[svc](gpsXZ(ctx)),
      blurb: { taxi: "Pick up fares and drive them to their stop.", ambulance: "Get patients to the clinic.", fire: "Put out fires around town.", vigilante: "Run down suspects from the police scanner." }[svc],
      noPolice: true, noCheats: true, noWeapons: svc !== "vigilante", noPvp: true, restore: true,
      duration: SJ.duration[svc], scoreLabel: "PAY", lowWins: false,
      rules: () => RULES[svc],
      canStart: () => (startOf(svc) ? "" : "NOT ON THIS MAP"),
      setup: (ctx) => setupService(svc, ctx),
      step(dt, ctx) {
        const D = ctx.data;
        if (D.won || D.ph === "done") return;
        if (!D.P1 && svc !== "fire") { ctx.lose("NO CALLS RIGHT NOW"); return; }
        if (svc === "fire" && !D.fires.length) { ctx.lose("NO CALLS RIGHT NOW"); return; }
        if (!common(dt, ctx, svc)) return;
        STEPS[svc](dt, ctx);
        sjObj(ctx, svc);   // 40.6
      },
      result: (ctx) => ctx.done === 1 && !!ctx.data.won,
      winText: { taxi: "FARE PAID", ambulance: "PATIENT SAVED", fire: "FIRES OUT", vigilante: "SUSPECT DOWN" }[svc],
      resultSummary: (ctx) => (ctx.data.won ? `tier ${ctx.data.tier} · ${usd(ctx.data.pay)}${serverMoney() ? "" : " (no pay as a guest)"}` : ""),
      onEnd(ctx, res) {
        const D = ctx.data;
        if (res && res.won && D.won) D.paying = payRun(sideKind(svc, D.tier), ctx.sid);   // the server pays the tier's prize, once
        tidy(ctx);
      },
      cleanup(ctx) { tidy(ctx); },
    });
  }
  for (const g of GETAWAYS) {
    definePlace({ id: g.id, name: `GETAWAY JOB (${g.stars} STARS)`, r: SJ.startR, col: SJ.col.getaway,
      at: () => { const s = getawaySpots(g); return s ? [s.meet.x, s.meet.z] : siteXZ(g.meet) || [0, 0]; },
      h: () => { const s = getawaySpots(g); return s ? s.meet.h : 0; } });
    SIDE_DEFS[g.id] = registerActivity({
      id: g.id, name: "GETAWAY", col: SJ.col.getaway, min: 1, max: 1, solo: true, needs: "car",
      blurb: g.desc,
      objectives: (ctx) => GA_STEPS(gpsXZ(ctx)),
      noPolice: false, noCheats: true, noWeapons: false, noPvp: true, restore: false,
      duration: GETAWAY.maxTime - 60, scoreLabel: "TOP-UP", lowWins: false,
      rules: () => [
        "Drive to the job and wait outside, stopped. The crew comes out when the timer says and runs to your car.",
        `Then ${g.stars} stars: lose the cops, and drop the crew at the safehouse.`,
        `Pays $${g.payout.min.toLocaleString("en-US")}-$${g.payout.max.toLocaleString("en-US")}: the quicker and the cleaner, the more.`,
      ],
      canStart: () => (getawaySpots(g) ? "" : "NOT ON THIS MAP"),
      setup: (ctx) => setupGetaway(g, ctx),
      step: (dt, ctx) => { if (!ctx.data.won) { getawayStep(dt, ctx, g); gaObj(ctx, g); } },   // (40.6: the tracker)
      result: (ctx) => ctx.done === 1 && !!ctx.data.won,
      // 37.5 bridge: the top-up the run measured; the server caps it at the job's own range
      missionLoot: (ctx) => (ctx.data.won ? ctx.data.loot : 0),
      winText: "CREW DELIVERED",
      resultSummary: (ctx) => (ctx.data.won ? `top-up $${ctx.data.loot.toLocaleString("en-US")}` : ""),
      onEnd(ctx) { tidy(ctx); },
      cleanup(ctx) { tidy(ctx); },
    });
  }
}
export const __test = { curbSpot, grabPed, releasePed, rng, spotNear, planScene, IDS, STEPS, spawnFor };

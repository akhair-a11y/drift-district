/*
  Online plan 35.4 (A-owncar): call your car (PLAN.md "Cars you own", "Call your car").

  Shift+K on foot (plain K is still the knife), or "Call it" in your garage list (owned-cars.js), calls your car:
  - Signed in only. A guest who presses it is told "sign in to own cars"; no API call is made.
  - The server (worker/vehicles.js Vehicles.call, POST /api/car/call) decides which car may come and keeps the 60 s
    cooldown: the car out comes to you; with none out, the one you drove last comes out of its garage (one car out at a
    time, 35.3); a destroyed or impounded car can't come. The browser keeps the same 60 s so a press in between makes
    no call.
  - The car appears out of sight, 150-300 m from you on a road: never in front of the camera, never close to another
    player online, on dry ground with nothing parked on it. It drives itself to you along the road network
    (road-net.js routeBetween, the same roads traffic uses) with the real car physics (v.motorInput, 35a-step-drive.js
    runs it like a police or ambulance driver), keeps to its lane, slows for corners, brakes for traffic, people and
    you, and parks at the kerb beside you with its tail lights flashing amber (hazards) for 30 s or until you get in.
  - No road where you stand (a field, a roof): it parks at the nearest road point and the blip stays there until you
    reach it.
  - Already out: if it's close it says so; otherwise it drives over the same way (from out of sight when it's more
    than 300 m away and you can't see it).
  - A blip on the minimap (pinned to the rim while it's far; 35e-step-hud.js drawCallMini) and a "YOUR CAR" place on
    the full map (car-register.js regGpsPlaces) while it comes.
  - Stuck (a crash, a jam): it backs up and tries again; after three tries, while nobody can see it, it skips ahead
    along its route.
  Hooks: stepCallCar (car-register.js stepCarRegister), the Shift+K key (a capture listener here, 33-input-handlers.js
  untouched), drawCallMini (35e-step-hud.js), callGpsPlaces (car-register.js). Gate: check:callcar.
*/
import { net } from "./00-scene.js";
import { car, vehicles } from "./04-vehicles.js";
import { player, session } from "./05-player.js";
import { camState } from "./06-skids-input.js";
import { traffic } from "./07-traffic.js";
import { peds } from "./08-peds.js";
import { flash } from "./14-law-loop.js";
import { mapOpen, remapEv } from "./32-maps.js";
import { actBusy } from "./activity.js";
import { ui } from "./ctx.js";
import { NET, nearestRoad, routeBetween } from "./road-net.js";
import { roadY, wetStep } from "./road-surface.js";
import { TYPE_NAMES } from "./04-vehicles.js";
import { NEWMAP } from "./map-mode.js";
import { adoptOut, dropOut, own, ownedCall, ownedNow, ownedSigned, refreshCars, setCallHook, spawnOwned } from "./owned-cars.js";

export const CALL = {
  minM: 150, maxM: 300,        // where it appears: this far from you (straight line)
  cooldownS: 60,               // one call a minute (the server keeps it too)
  hereM: 30,                   // closer than this it's "right here"
  roadM: 25,                   // a road closer than this: it parks beside you; else at the nearest road point
  farRoadM: 800,               // no road within this: it can't come
  cruise: 15,                  // m/s on the way (about 54 km/h)
  lane: 2.1,                   // metres right of the road's middle
  hazardS: 30,                 // hazards after it parks
  seeCos: 0.2,                 // in front of the camera if the angle's cosine is above this (about 78°)
  peerM: 120,                  // keep this far from other players
  skipM: 30,                   // a skip ahead when stuck (out of sight)
};

// the call in progress: v, path [[x, z]...] with cum lengths, k (segment), phase drive | stop | parked | wait (field)
export const callSt = { on: false, v: null, path: null, cum: null, k: 0, phase: "", t: 0, stuckT: 0, revT: 0, revSteer: 0, tries: 0, skips: 0,
  field: false, target: null, park: null, replanT: 0, hazT: 0, cdUntil: 0, busy: false, calls: 0, arrived: 0, spawnD: 0, spawnSeen: false, lastMsg: "" };
const inp = { f: false, b: false, hb: false, steer: 0, nitro: false, swing: 0 };

const nameOf = (model) => (TYPE_NAMES && TYPE_NAMES[model]) || String(model || "car");
const say = (msg, col = "#9fe8ff", s = 3) => { callSt.lastMsg = msg; flash(msg, col, s); };

/* ---------------- what the camera and other players can see ---------------- */
export function inSight(x, z) {
  const cp = camState && camState.pos, lk = camState && camState.look;
  if (!cp) return false;
  let fx = lk ? lk.x - cp.x : 0, fz = lk ? lk.z - cp.z : 1;
  const fl = Math.hypot(fx, fz) || 1; fx /= fl; fz /= fl;
  const dx = x - cp.x, dz = z - cp.z, d = Math.hypot(dx, dz);
  if (d < 12) return true;   // right by the camera counts as seen whichever way it looks
  return d < 600 && (dx * fx + dz * fz) / d > CALL.seeCos;
}
function nearPeer(x, z) {
  if (!net || !net.peers) return false;
  for (const p of net.peers.values()) {
    if (!p) continue;
    const px = p.veh && p.st && p.st.m === "d" ? p.veh.pos.x : p.x, pz = p.veh && p.st && p.st.m === "d" ? p.veh.pos.z : p.z;
    if (Number.isFinite(px) && Number.isFinite(pz) && Math.hypot(px - x, pz - z) < CALL.peerM) return true;
  }
  return false;
}
function busyAt(x, z, r) {
  for (const t of traffic || []) if (t.mode !== "off" && Math.abs(t.pos.x - x) < r && Math.abs(t.pos.z - z) < r) return true;
  for (const v of vehicles) if (Math.abs(v.pos.x - x) < r && Math.abs(v.pos.z - z) < r) return true;
  return false;
}

/* ---------------- planning: where it parks, where it appears, the road between ---------------- */
// where you are standing: the road point it heads for, and whether that's the nearest road of a field
export function callTarget(px, pz) {
  let q = nearestRoad(px, pz, CALL.roadM), field = false;
  if (!q) { q = nearestRoad(px, pz, CALL.farRoadM); field = true; }
  return q ? { q, field, px, pz } : null;
}
// the kerb beside you at the end of a route coming in along (dx, dz)
function parkSpot(T, dx, dz) {
  const E = NET.edges[T.q.e], w = (E && E.w) || 8;
  const rx = -dz, rz = dx;   // right of the way it drives (as road-net.js lanePoint)
  let side = (T.px - T.q.x) * rx + (T.pz - T.q.z) * rz;
  const off = Math.max(1.8, w / 2 - 1.6);
  side = side < -0.5 ? -1 : 1;
  let x = T.q.x + rx * side * off, z = T.q.z + rz * side * off;
  // you're standing in the road there: stop just short of you
  if (!T.field && Math.hypot(T.px - x, T.pz - z) < 3.5) { x -= dx * 6; z -= dz * 6; }
  return { x, z, h: Math.atan2(dx, dz) };
}
// a road route from (x, z) to the target, kept to the right lane, ending at the kerb spot. null: no road between
export function planPath(x, z, hx, hz, T) {
  const r = routeBetween(x, z, T.q.x, T.q.z, hx, hz, false);
  if (!r || r.pts.length < 2) return null;
  const P = [];
  for (const p of r.pts.slice(1, -1)) { const l = P[P.length - 1]; if (!l || Math.hypot(l[0] - p[0], l[1] - p[1]) > 0.5) P.push([p[0], p[1]]); }   // from its road point to yours
  if (P.length < 2) { const l = P[0] || [x, z]; if (Math.hypot(l[0] - T.q.x, l[1] - T.q.z) < 0.5) P.push([T.q.x + 0.01, T.q.z + 0.01]); else P.push([T.q.x, T.q.z]); }
  // to the right of the road's middle
  const n = P.length, L = [];
  for (let i = 0; i < n; i++) {
    const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)];
    let dx = b[0] - a[0], dz = b[1] - a[1];
    const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
    L.push([P[i][0] - dz * CALL.lane, P[i][1] + dx * CALL.lane]);
  }
  const a = P[n - 2], b = P[n - 1];
  let dx = b[0] - a[0], dz = b[1] - a[1];
  const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
  const park = parkSpot(T, dx, dz);
  L[n - 1] = [park.x, park.z];
  const cum = [0];
  for (let i = 1; i < n; i++) cum.push(cum[i - 1] + Math.hypot(L[i][0] - L[i - 1][0], L[i][1] - L[i - 1][1]));
  return { path: L, cum, park, len: cum[n - 1], h0: Math.atan2(L[Math.min(1, n - 1)][0] - L[0][0], L[Math.min(1, n - 1)][1] - L[0][1]) };
}
// a small seeded roll (the headless checks seed Math.random; a call must not shift what they roll)
let rollN = 0x35a4;
const roll = () => { rollN = (rollN * 1664525 + 1013904223) >>> 0; return rollN / 4294967296; };
// a road spot 150-300 m from you that nobody can see, with a road route to the target
export function spawnPlan(T, px = player.pos.x, pz = player.pos.z, lo = CALL.minM, hi = CALL.maxM) {
  const cands = [];
  for (const E of NET.edges) {
    if (E.noTraffic || !(E.len > 12)) continue;
    // quick reject: the edge's ends both too near or too far on the same side
    const step = 20;
    for (let s = 6; s < E.len - 6; s += step) {
      const P = E.pts, C = E.cum;
      let k = 0;
      while (k < C.length - 2 && C[k + 1] < s) k++;
      const f = (s - C[k]) / ((C[k + 1] - C[k]) || 1), x = P[k][0] + (P[k + 1][0] - P[k][0]) * f, z = P[k][1] + (P[k + 1][1] - P[k][1]) * f;
      const d = Math.hypot(x - px, z - pz);
      if (d < lo + 5 || d > hi - 5) continue;
      cands.push({ x, z, e: E.id, tx: (P[k + 1][0] - P[k][0]), tz: (P[k + 1][1] - P[k][1]) });
    }
  }
  // shuffled, then the first that is hidden, free, dry and has a route of a sensible length
  for (let i = cands.length - 1; i > 0; i--) { const j = Math.floor(roll() * (i + 1)); const t = cands[i]; cands[i] = cands[j]; cands[j] = t; }
  let tries = 0, best = null;
  for (const c of cands) {
    if (best && best.n >= 4) break;   // the shortest drive of the first few that work
    if (inSight(c.x, c.z) || nearPeer(c.x, c.z) || wetStep(c.x, c.z) || busyAt(c.x, c.z, 9)) continue;
    if (++tries > 16) break;
    for (const sg of roll() < 0.5 ? [1, -1] : [-1, 1]) {
      const tl = Math.hypot(c.tx, c.tz) || 1, hx = (c.tx / tl) * sg, hz = (c.tz / tl) * sg;
      // start in its lane, facing along the road
      const sx = c.x - hz * CALL.lane, sz = c.z + hx * CALL.lane;
      if (inSight(sx, sz) || wetStep(sx, sz)) continue;
      const pl = planPath(sx, sz, hx, hz, T);
      if (!pl || pl.len > 1100 || pl.len < lo * 0.7) continue;
      const n = best ? best.n + 1 : 1;
      if (!best || pl.len < best.plan.len) best = { x: sx, z: sz, h: Math.atan2(hx, hz), plan: pl, n };
      else best.n = n;
      break;
    }
  }
  return best;
}

/* ---------------- the call ---------------- */
// Shift+K or "Call it": true when something happened (a message at least)
export async function callCar(id = null) {
  if (!NEWMAP) return { ok: false, skipped: true };
  if (!ownedSigned()) { say("SIGN IN TO OWN CARS · THEN YOU CAN CALL YOURS", "#ffd38a", 2.5); return { ok: false, guest: true }; }
  if (callSt.busy) return { ok: false, busy: true };
  if (actBusy()) { say("NOT DURING A MINIGAME", "#ffd38a", 2); return { ok: false, code: "busy" }; }
  const o = own.out, live = o && vehicles.indexOf(o.v) >= 0 && !o.v.wreck ? o.v : null;
  if (live && live === car && session.mode !== "foot") { say("YOU'RE IN IT", "#9fe8ff", 2); return { ok: false, code: "inside" }; }
  if (session.mode !== "foot") { say("STEP OUT TO CALL YOUR CAR", "#ffd38a", 2); return { ok: false, code: "drive" }; }
  if (live && (id == null || id === o.id) && Math.hypot(live.pos.x - player.pos.x, live.pos.z - player.pos.z) < CALL.hereM) {
    say(`YOUR ${nameOf(o.v.type && o.v.type.name).toUpperCase()} IS RIGHT HERE`, "#9fe870", 2); return { ok: true, here: true };
  }
  const t = ownedNow();
  if (t < callSt.cdUntil) { const s = Math.ceil((callSt.cdUntil - t) / 1000); say(`YOU CAN CALL YOUR CAR AGAIN IN ${s} S`, "#ffd38a", 2); return { ok: false, code: "cooldown", wait: s }; }
  if (own.loaded && !own.cars.some((c) => c.status === "registered")) { say("YOU DON'T OWN A CAR YET · REGISTER ONE AT CLEAN PLATES", "#ffd38a", 3); return { ok: false, code: "none" }; }
  const T = callTarget(player.pos.x, player.pos.z);
  if (!T) { say("NO ROAD NEAR YOU · YOUR CAR CAN'T GET HERE", "#ffb08a", 3); return { ok: false, code: "noroad" }; }
  callSt.busy = true; callSt.calls++;
  const r = await ownedCall("/api/car/call", { id: id ?? (live ? o.id : null) });
  callSt.busy = false;
  if (!r.ok) {
    if (r.code === "cooldown" && r.wait) callSt.cdUntil = ownedNow() + r.wait * 1000;
    say((r.error || "YOUR CAR CAN'T COME RIGHT NOW").toUpperCase(), "#ffb08a", 3);
    return r;
  }
  callSt.cdUntil = ownedNow() + CALL.cooldownS * 1000;
  const info = r.car;
  let v = r.already && own.out && own.out.id === info.id && vehicles.indexOf(own.out.v) >= 0 && !own.out.v.wreck ? own.out.v : null;
  const T2 = callTarget(player.pos.x, player.pos.z) || T;   // (you may have moved while the server answered)
  let plan = null;
  if (v && !(Math.hypot(v.pos.x - player.pos.x, v.pos.z - player.pos.z) > CALL.maxM && !inSight(v.pos.x, v.pos.z))) {
    plan = planPath(v.pos.x, v.pos.z, Math.sin(v.heading), Math.cos(v.heading), T2);   // it drives over from where it is
  }
  if (!plan) {
    const sp = spawnPlan(T2) || spawnPlan(T2, player.pos.x, player.pos.z, 90, 500);   // (an edge of the map: a little nearer or farther)
    if (sp) {
      if (v) { place(v, sp.x, sp.z, sp.h); }
      else { if (own.out) dropOut(true); v = spawnOwned(info, sp); if (v) adoptOut(v, info); }
      plan = sp.plan;
      callSt.spawnD = Math.hypot(sp.x - player.pos.x, sp.z - player.pos.z); callSt.spawnSeen = inSight(sp.x, sp.z);
    } else if (v) plan = planPath(v.pos.x, v.pos.z, Math.sin(v.heading), Math.cos(v.heading), T2);
  }
  if (!v || !plan) {
    // nowhere hidden to come from (a tiny island of road): it waits at the kerb nearest you
    const q = T2.q, E = NET.edges[q.e], P = E.pts;
    const hx = P[P.length - 1][0] - P[0][0], hz = P[P.length - 1][1] - P[0][1], hl = Math.hypot(hx, hz) || 1;
    const pk = parkSpot(T2, hx / hl, hz / hl);
    if (!v) { if (own.out) dropOut(true); v = spawnOwned(info, pk); if (v) adoptOut(v, info); }
    else place(v, pk.x, pk.z, pk.h);
    if (!v) { say("YOUR CAR CAN'T COME RIGHT NOW", "#ffb08a", 3); return { ok: false, code: "spawn" }; }
    start(v, null, T2);
    arrive(true);
    refreshCars();
    return { ...r, waiting: true };
  }
  start(v, plan, T2);
  say(T2.field ? `NO ROAD HERE · YOUR ${nameOf(info.model).toUpperCase()} WILL WAIT AT THE NEAREST ROAD (SEE THE MAP)` : `YOUR ${nameOf(info.model).toUpperCase()} (${info.plate}) IS ON ITS WAY`, "#9fe870", 3);
  refreshCars();
  return r;
}
setCallHook((id) => callCar(id));

function place(v, x, z, h) {
  v.pos.set(x, roadY(x, z), z); v.vel.set(0, 0, 0); v.heading = h;
  if (v.group) { v.group.position.copy(v.pos); v.group.rotation.y = h; }
}
function start(v, plan, T) {
  stopHazards();
  Object.assign(callSt, { on: true, v, path: plan ? plan.path : null, cum: plan ? plan.cum : null, k: 0, phase: plan ? "drive" : "parked", t: 0, stuckT: 0, revT: 0, tries: 0, skips: 0,
    field: T.field, target: { x: T.px, z: T.pz }, park: plan ? plan.park : null, replanT: 3, hazT: 0, arrived: 0 });
  if (plan) { place(v, v.pos.x, v.pos.z, v.heading); v.motorInput = inp; inp.f = inp.b = inp.hb = false; inp.steer = 0; }
}
export function endCall() {
  const v = callSt.v;
  if (v && v.motorInput === inp) v.motorInput = null;
  stopHazards();
  callSt.on = false; callSt.v = null; callSt.path = null; callSt.phase = "";
}

/* ---------------- hazards: the tail lights blink amber ---------------- */
function setHaz(v, on) {
  const m = v && v.tailMat;
  if (!m || !m.emissive) return;
  if (on) { if (m.userData.hazOld == null) m.userData.hazOld = m.emissive.getHex(); m.emissive.setHex(0xffa21a); }
  else if (m.userData.hazOld != null) { m.emissive.setHex(m.userData.hazOld); m.userData.hazOld = null; }
}
function stopHazards() { const v = callSt.v; if (v) setHaz(v, false); callSt.hazT = 0; }
export const hazardsOn = () => callSt.hazT > 0;

/* ---------------- driving (every frame, after the physics step) ---------------- */
function arrive(waiting) {
  const v = callSt.v;
  callSt.phase = "parked"; callSt.arrived = ownedNow();
  if (v && v.motorInput === inp) v.motorInput = null;
  if (v) { v.vel.set(0, 0, 0); callSt.hazT = CALL.hazardS; }
  const nm = nameOf(v && v.type && v.type.name).toUpperCase();
  if (callSt.field || waiting) say(`YOUR ${nm} IS WAITING AT THE NEAREST ROAD (SEE THE MAP)`, "#9fe870", 3);
  else say(`YOUR ${nm} IS HERE`, "#9fe870", 2.5);
}
// skip ahead along the route by m metres (only while nobody can see the car or where it lands)
function skipAhead(v, m) {
  const P = callSt.path, C = callSt.cum, n = P.length;
  let s = C[callSt.k] + m;
  if (s >= C[n - 1] - 8) s = Math.max(C[callSt.k], C[n - 1] - 8);
  let k = callSt.k;
  while (k < n - 2 && C[k + 1] < s) k++;
  const f = (s - C[k]) / ((C[k + 1] - C[k]) || 1), x = P[k][0] + (P[k + 1][0] - P[k][0]) * f, z = P[k][1] + (P[k + 1][1] - P[k][1]) * f;
  if (inSight(x, z) || inSight(v.pos.x, v.pos.z) || busyAt(x, z, 5)) return false;
  place(v, x, z, Math.atan2(P[k + 1][0] - P[k][0], P[k + 1][1] - P[k][1]));
  callSt.k = k; callSt.skips++;
  return true;
}
const _o = { x: 0, z: 0 };
// something in the way ahead: the gap (m) to it, or Infinity. shift: the lane it's passing in (m to the right of its
// heading line, negative = left). gapWhy / gapStatic: what it is and whether it stands still (a parked car, a wreck)
export let gapWhy = null, gapStatic = false;
function gapAhead(v, fx, fz, reach, shift) {
  let gap = Infinity, kind = "";
  gapWhy = null; gapStatic = false;
  const hw = v.halfW || 1;
  const look = (x, z, half, still) => {
    const dx = x - v.pos.x, dz = z - v.pos.z;
    if (Math.abs(dx) > reach + 6 || Math.abs(dz) > reach + 6) return;
    const ahead = dx * fx + dz * fz;
    if (ahead <= 0 || ahead > reach) return;
    const lat = -(dx * fz - dz * fx) - shift;   // + = to its right
    if (Math.abs(lat) > hw + half + 0.35) return;
    const g = ahead - (v.halfL || 2.3) - half;
    if (g < gap) { gap = g; gapWhy = [kind, Math.round(ahead * 10) / 10, Math.round(lat * 10) / 10]; gapStatic = still; }
  };
  kind = "traffic"; for (const t of traffic || []) if (t.mode !== "off") look(t.pos.x, t.pos.z, 1.1, t.mode !== "ai");
  kind = "vehicle"; for (const o of vehicles) if (o !== v) look(o.pos.x, o.pos.z, o.halfW || 1.1, o.vel.length() < 0.3);
  kind = "ped"; for (const p of peds) if (p.seat === 0 || p.seat == null) look(p.pos.x, p.pos.z, 0.35, false);
  kind = "you"; if (session.mode === "foot") look(player.pos.x, player.pos.z, 0.4, false);
  return gap;
}
export function stepCallCar(dt) {
  const C = callSt;
  if (!C.on) return;
  const v = C.v;
  if (!ownedSigned() || !own.out || own.out.v !== v || vehicles.indexOf(v) < 0 || v.wreck) { endCall(); return; }
  if (v === car && session.mode !== "foot") { endCall(); return; }   // you got in (or are getting in)
  C.t += dt;
  if (C.phase === "parked") {
    C.hazT = Math.max(0, C.hazT - dt);
    setHaz(v, C.hazT > 0 && Math.floor(C.hazT * 2.4) % 2 === 0);
    if (v.tailMat && C.hazT > 0) v.tailMat.emissiveIntensity = Math.floor(C.hazT * 2.4) % 2 === 0 ? 3.4 : 0.15;
    const d = Math.hypot(player.pos.x - v.pos.x, player.pos.z - v.pos.z);
    if (C.hazT <= 0 && (!C.field || d < 12)) { endCall(); return; }
    if (C.hazT <= 0 && C.t > 600) endCall();
    return;
  }
  // follow the player if they walk off a long way (every few seconds)
  C.replanT -= dt;
  if (C.replanT <= 0) {
    C.replanT = 3;
    if (Math.hypot(player.pos.x - C.target.x, player.pos.z - C.target.z) > 35) {
      const T = callTarget(player.pos.x, player.pos.z);
      const pl = T && planPath(v.pos.x, v.pos.z, Math.sin(v.heading), Math.cos(v.heading), T);
      if (pl) { C.path = pl.path; C.cum = pl.cum; C.park = pl.park; C.k = 0; C.field = T.field; C.target = { x: T.px, z: T.pz }; }
    }
  }
  const P = C.path, Cu = C.cum, n = P.length;
  // where it is along the route (the nearest of the next few segments)
  let bk = C.k, bd = Infinity, bf = 0;
  for (let i = C.k; i < Math.min(n - 1, C.k + 5); i++) {
    const ax = P[i][0], az = P[i][1], dx = P[i + 1][0] - ax, dz = P[i + 1][1] - az, l2 = dx * dx + dz * dz || 1;
    const f = Math.max(0, Math.min(1, ((v.pos.x - ax) * dx + (v.pos.z - az) * dz) / l2));
    const d = Math.hypot(v.pos.x - ax - dx * f, v.pos.z - az - dz * f);
    if (d < bd - 0.01) { bd = d; bk = i; bf = f; }
  }
  C.k = bk;
  const s = Cu[bk] + (Cu[bk + 1] - Cu[bk]) * bf, left = Cu[n - 1] - s;
  const sp = v.vel.length(), vF = v.vel.x * Math.sin(v.heading) + v.vel.z * Math.cos(v.heading);
  if (left < 1.6 || (left < 4 && Math.abs(vF) < 0.6)) { arrive(false); return; }
  // the point to steer for, a little ahead along the route
  const look = Math.min(left, 5 + Math.abs(vF) * 0.55);
  let k = bk;
  while (k < n - 2 && Cu[k + 1] < s + look) k++;
  const f = Math.max(0, Math.min(1, (s + look - Cu[k]) / ((Cu[k + 1] - Cu[k]) || 1)));
  _o.x = P[k][0] + (P[k + 1][0] - P[k][0]) * f; _o.z = P[k][1] + (P[k + 1][1] - P[k][1]) * f;
  // passing a car parked in its lane: steer for the lane to the left for a few seconds
  C.passT = Math.max(0, (C.passT || 0) - dt);
  const shift = C.passT > 0 && left > 20 ? -2.8 : 0;
  if (shift) { const sx = P[k + 1][0] - P[k][0], sz = P[k + 1][1] - P[k][1], sl = Math.hypot(sx, sz) || 1; _o.x += (-sz / sl) * shift; _o.z += (sx / sl) * shift; }   // right of the way = (-tz, tx)
  let e = Math.atan2(_o.x - v.pos.x, _o.z - v.pos.z) - v.heading;
  while (e > Math.PI) e -= Math.PI * 2;
  while (e < -Math.PI) e += Math.PI * 2;
  // how much the road bends in the next 25 m: slow for it
  let bend = 0;
  for (let i = bk; i < n - 2 && Cu[i + 1] < s + 25; i++) {
    const ax = P[i + 1][0] - P[i][0], az = P[i + 1][1] - P[i][1], bx = P[i + 2][0] - P[i + 1][0], bz = P[i + 2][1] - P[i + 1][1];
    const la = Math.hypot(ax, az) || 1, lb = Math.hypot(bx, bz) || 1;
    bend = Math.max(bend, Math.acos(Math.max(-1, Math.min(1, (ax * bx + az * bz) / (la * lb)))));
  }
  let tgt = CALL.cruise * (1 - Math.min(0.66, bend / 1.6)) * (1 - Math.min(0.8, Math.abs(e) / 1.4));
  tgt = Math.min(tgt, Math.sqrt(2 * 3.2 * Math.max(0, left - 1.2)));   // a gentle stop at the kerb
  const fx = Math.sin(v.heading), fz = Math.cos(v.heading);
  const gap = gapAhead(v, fx, fz, 6 + Math.abs(vF) * 1.4, shift);
  let blocked = false;
  if (gap < Infinity) { tgt = Math.min(tgt, Math.max(0, (gap - 2.5) * 0.9)); blocked = true; }
  // held up: something in the last stretch -> it stops there; a parked car or a queue that doesn't move -> it pulls
  // out and passes; a jam that never clears -> it skips ahead while nobody can see it
  C.holdT = blocked && Math.abs(vF) < 0.5 ? (C.holdT || 0) + dt : 0;
  if (C.holdT > 2 && (left < 25 || Math.hypot(player.pos.x - v.pos.x, player.pos.z - v.pos.z) < 15)) { arrive(false); return; }
  if (left >= 25 && C.passT <= 0 && C.holdT > (gapStatic ? 2.5 : 8) && C.holdT < 20) C.passT = 4;
  if (C.holdT > 20 && skipAhead(v, CALL.skipM)) C.holdT = 0;
  if (C.revT > 0) {
    C.revT -= dt;
    inp.f = false; inp.b = true; inp.hb = false; inp.steer = C.revSteer;
  } else {
    inp.steer = Math.max(-1, Math.min(1, e * 2.2));
    inp.f = vF < tgt; inp.b = vF > tgt + 1.5; inp.hb = tgt < 0.3 && Math.abs(vF) < 1;
    // stuck (a wall, a wreck, a jam that doesn't move): back up and try again; after three, skip ahead unseen
    if (Math.abs(vF) < 0.7 && tgt > 2.5 && !blocked) C.stuckT += dt; else C.stuckT = Math.max(0, C.stuckT - dt * 2);
    if (C.stuckT > 2.2) {
      C.stuckT = 0; C.tries++;
      if (C.tries >= 3 && skipAhead(v, CALL.skipM)) C.tries = 0;
      else { C.revT = 1.2; C.revSteer = -(Math.sign(e) || 1); }
    }
  }
}

/* ---------------- the map ---------------- */
const blipOn = () => callSt.on && callSt.v && (callSt.phase === "drive" || (callSt.phase === "parked" && callSt.field));
// minimap (35e-step-hud.js, inside the turned map like drawActMini): your car, pinned to the rim while it's far
export function drawCallMini(g, fx, fz, MS, zoom, R) {
  if (!blipOn()) return;
  const v = callSt.v;
  let dx = (fx - v.pos.x) * MS, dy = (fz - v.pos.z) * MS;
  const L = Math.hypot(dx, dy);
  if (L > R) { dx *= R / L; dy *= R / L; }
  const pulse = 1 + 0.18 * Math.sin(ownedNow() / 160);
  g.fillStyle = "#2ee6d0"; g.strokeStyle = "#ffffff"; g.lineWidth = 1.6 / zoom;
  g.beginPath(); g.arc(dx, dy, (5.4 * pulse) / zoom, 0, Math.PI * 2); g.fill(); g.stroke();
  g.fillStyle = "#0d1a1c"; g.fillRect(dx - 2.2 / zoom, dy - 1.4 / zoom, 4.4 / zoom, 2.8 / zoom);
}
// full map and GPS (car-register.js regGpsPlaces): "YOUR CAR" while it comes or waits at the nearest road
export function callGpsPlaces() {
  if (!blipOn()) return [];
  const v = callSt.v;
  return [{ id: "callcar", name: callSt.phase === "drive" ? "YOUR CAR (ON ITS WAY)" : "YOUR CAR", group: "You", use: "car", at: () => (callSt.v === v ? [v.pos.x, v.pos.z] : null) }];
}

/* ---------------- the key: Shift+K (plain K stays the knife) ---------------- */
// a capture listener on the window: it runs before 33-input-handlers.js and keeps Shift+K from drawing the knife
export function callKeyDown(ev) {
  if (!ev || ev.repeat) return false;
  const tg = ev.target;
  if (tg && (tg.tagName === "INPUT" || tg.tagName === "TEXTAREA" || tg.isContentEditable)) return false;
  const e = remapEv ? remapEv(ev) : ev;
  if (!e || e.code !== "KeyK" || !ev.shiftKey || ev.ctrlKey || ev.metaKey || ev.altKey) return false;
  if (mapOpen || (ui.menuCtl && ui.menuCtl.current && ui.menuCtl.current.isOpen)) return false;
  if (!NEWMAP) return false;
  if (ev.stopImmediatePropagation) ev.stopImmediatePropagation();
  if (ev.stopPropagation) ev.stopPropagation();
  if (ev.preventDefault) ev.preventDefault();
  callCar();
  return true;
}
let keyOn = false;
export function startCallCar() {
  if (keyOn || typeof window === "undefined" || !window.addEventListener) return;
  keyOn = true;
  window.addEventListener("keydown", callKeyDown, true);
}

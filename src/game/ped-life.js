// Stage 20.1, pedestrian AI: people who do more than walk the block. Now and then a walker sits on a bench, waits
// at a bus stop, stops outside a shop or on the phone, chats with someone they pass, takes a walk through the park,
// crosses the road at a junction (new map), stops to stare at a crash, runs from a blast, and once in a while two of
// them have a scuffle. People who keep walking into a wall or a car step round it or turn back. Walkers far from
// you are updated less often. Same people count as before, and only a few light states (no path finding):
//   lgo    walking straight to a spot (a bench, a shelter, a point in the park), then lsit or lstand
//   lsit   sitting (p.sitB eases the body down; renderPeds in 08-peds.js draws it)
//   lstand standing still with a pose (p.lpose: phone, browse, chat, gawk, look)
//   lback  walking straight back to where they left the sidewalk, then on along it as before
//   xwait  at a junction (new map), waiting for a gap in the traffic; xcross crossing
//   spar   a scuffle between two people (the boxing poses of 08-peds.js)
// Anything else (a punch, a scare, a car) takes them out of these states the usual way; they then find their way
// back to a sidewalk with rejoinWalk, as before.
import { colliders, nearColliders, PLAY } from "./01-city-layout.js";
import { NET, lanePoint, nearestRoad } from "./road-net.js";
import { NEWMAP } from "./map-mode.js";
import { counters } from "./race-frontage.js";
import { shoreCounters } from "./waterfront.js";
import { nightF } from "./03-time-weather.js";
import { roadY } from "./road-surface.js";
import { car, vehicles } from "./04-vehicles.js";
import { session } from "./05-player.js";
import { focusPos, inView, rr2, traffic } from "./07-traffic.js";
import { ATK, knockPed, nextCorner, pedGround, peds, rejoinWalk, scarePed, turnToward } from "./08-peds.js";
import { DISTRICTS, LAKES } from "./world-plan.js";
import { inPoly } from "./world-layout.js";

export const LIFE_STATES = new Set(["lgo", "lsit", "lstand", "lback", "xwait", "xcross", "spar"]);
// places to sit or wait: { kind: "bench" | "bus", x, z, ax, az (along the seat), by (who sits there) }. Benches and
// bus shelters are found from their colliders once the city is built; a builder can also add its own with addPedSpot
export const SPOTS = [];
export function addPedSpot(kind, x, z, ax = 1, az = 0) { SPOTS.push({ kind, x, z, ax, az, by: null, user: false }); }
let found = false;
function findSpots() {
  found = true;
  const near = (a, b, t) => Math.abs(a - b) < t;
  for (const c of colliders) {
    const w = c.x1 - c.x0, d = c.z1 - c.z0, h = c.h - (c.y0 > 0.01 ? c.y0 : 0);
    const lng = Math.max(w, d), shrt = Math.min(w, d), alongX = w >= d;
    const x = (c.x0 + c.x1) / 2, z = (c.z0 + c.z1) / 2;
    if (near(lng, 1.8, 0.06) && near(shrt, 0.5, 0.06) && near(h, 0.5, 0.06))   // a bench (world-places.js, city-designs.js)
      SPOTS.push({ kind: "bench", x, z, ax: alongX ? 1 : 0, az: alongX ? 0 : 1, by: null, y: c.y0 > 0.01 ? c.y0 : 0 });
    else if (near(lng, 3.4, 0.06) && near(shrt, 0.11, 0.04) && near(h, 2.45, 0.08)) {   // a bus shelter's back glass
      // the seat runs along the inside of the glass, on the road side
      const nx = alongX ? 0 : 1, nz = alongX ? 1 : 0;
      const q1 = nearestRoad(x + nx * 2, z + nz * 2, 30), q2 = nearestRoad(x - nx * 2, z - nz * 2, 30);
      const s = q1 && (!q2 || q1.d < q2.d) ? 1 : -1;
      SPOTS.push({ kind: "bus", x: x + nx * s * 0.32, z: z + nz * s * 0.32, ax: alongX ? 1 : 0, az: alongX ? 0 : 1, by: null, face: [nx * s, nz * s] });
    }
  }
}
const tm = { t: 0, next: 0, fightAt: 30, lastCar: 0, carT: 0 };
export const LIFE = { spar: null, incidents: 0, stats: {} };   // for the check (check:pedlife)

// ---- small helpers
const free = (p) => p.state === "walk" && !p.cop && !p.worker && !p.emsBy && !p.mg && p.seat === 0 && !(p.mad > 0);
const onRoadNew = (x, z) => {
  const q = nearestRoad(x, z, 14, (id) => NET.edges[id].cls === "walk");
  return !!q && q.d < NET.edges[q.e].w / 2 + 0.2;
};
// a straight walk from a to b that meets no wall, water or road (ignore: the collider of the bench they're going to)
function clearPath(ax, az, bx, bz, ignore = null, road = true) {
  const d = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(d / 0.6));
  for (let i = 1; i <= n; i++) {
    const x = ax + ((bx - ax) * i) / n, z = az + ((bz - az) * i) / n;
    if (x < PLAY.x0 + 2 || x > PLAY.x1 - 2 || z < PLAY.z0 + 2 || z > PLAY.z1 - 2) return false;
    for (const c of nearColliders(x, z, 0.4)) {
      if (c === ignore || c.y0 > 1.7) continue;
      if (x > c.x0 - 0.3 && x < c.x1 + 0.3 && z > c.z0 - 0.3 && z < c.z1 + 0.3) return false;
    }
    if (NEWMAP) {
      if (roadY(x, z) < -0.25) return false;   // the lake, the sea
      if (road && i < n && onRoadNew(x, z)) return false;
    }
    if (Math.abs(pedGround(x, z) - pedGround(ax, az)) > 2.5) return false;   // a cliff or a drop
  }
  return true;
}
function benchCollider(s) {
  for (const c of nearColliders(s.x, s.z, 0.2)) if (Math.abs((c.x0 + c.x1) / 2 - s.x) < 0.05 && Math.abs((c.z0 + c.z1) / 2 - s.z) < 0.05) return c;
  return null;
}
// leave the sidewalk loop for a while, and come back to the same place and the same way on
function leaveWalk(p) {
  p.lret = { bi: p.bi, bj: p.bj, k: p.k, cw: p.cw, x: p.pos.x, z: p.pos.z, tx: p.target.x, ty: p.target.y, tz: p.target.z };
}
function backToWalk(p) {
  const r = p.lret;
  p.lret = null; p.lpose = null; p.lpal = null; p.lspot = null; p.lvia = null; p.lviaBack = null;
  if (!r) { rejoinWalk(p); return; }
  p.bi = r.bi; p.bj = r.bj; p.k = r.k; p.cw = r.cw;
  p.target.set(r.tx, r.ty, r.tz);
  p.state = "walk";
}
function goTo(p, x, z, then, dur, extra) {
  p.state = "lgo"; p.lg = { x, z }; p.lthen = then; p.ldur = dur; p.lt = 0; p.lstuck = 0; p.lbest = 1e9;
  Object.assign(p, extra || {});
}
function stand(p, pose, dur, face) {
  p.state = "lstand"; p.lpose = pose; p.ltimer = dur; p.lface = face;
}
const faceAng = (fx, fz) => Math.atan2(fx, fz);
function turnTo(p, ang, rate, dt) { turnToward(p, Math.sin(ang), Math.cos(ang), rate, dt); }
// walk straight at (x, z); returns the speed, or -1 when there
function walkAt(p, x, z, spd, dt) {
  const dx = x - p.pos.x, dz = z - p.pos.z, d = Math.hypot(dx, dz);
  if (d < 0.2) return -1;
  const s = Math.min(spd * dt, d), nx = p.pos.x + (dx / d) * s, nz = p.pos.z + (dz / d) * s;
  if (NEWMAP && roadY(nx, nz) < -0.3 && roadY(nx, nz) < roadY(p.pos.x, p.pos.z)) { p.lstuck = 99; return spd; }   // not into the lake or the sea
  p.pos.x = nx; p.pos.z = nz;
  turnToward(p, dx, dz, 8, dt);
  // not getting there (a wall, a car parked across the way): give up
  if (d < p.lbest - 0.05) { p.lbest = d; p.lstuck = 0; } else p.lstuck += dt;
  return spd;
}
const lifeCount = () => { let n = 0; for (const p of peds) if (LIFE_STATES.has(p.state) && p.state !== "xwait" && p.state !== "xcross") n++; return n; };

// ---- the things a walker may decide to do (called now and then for a walker near you)
function trySpot(p, go = true, R = 13, keep = false) {
  if (!go) return false;
  let best = null, bd = R;
  for (const s of SPOTS) {
    if (s.by) continue;
    const d = Math.hypot(s.x - p.pos.x, s.z - p.pos.z);
    if (d < bd) { bd = d; best = s; }
  }
  if (!best) return false;
  // sit facing away from the seat's middle on the side they come from (a bench); in the shelter, facing the road
  let fx, fz;
  if (best.face) [fx, fz] = best.face;
  else {
    fx = -best.az; fz = best.ax;
    if ((p.pos.x - best.x) * fx + (p.pos.z - best.z) * fz < 0) { fx = -fx; fz = -fz; }
  }
  const off = best.kind === "bench" ? 0.55 : 0.35;
  const ax = best.x + fx * off, az = best.z + fz * off;
  const ign = best.kind === "bench" ? benchCollider(best) : null;
  // a shelter: round the end of its back glass (the sidewalk is behind it)
  let via = null;
  if (best.kind === "bus") {
    const ends = [1, -1].map((e) => [best.x + best.ax * e * 2.2 + fx * 0.45, best.z + best.az * e * 2.2 + fz * 0.45]);
    ends.sort((a, b) => Math.hypot(a[0] - p.pos.x, a[1] - p.pos.z) - Math.hypot(b[0] - p.pos.x, b[1] - p.pos.z));
    via = ends.find(([vx, vz]) => clearPath(p.pos.x, p.pos.z, vx, vz, null, false) && clearPath(vx, vz, ax, az, null, false));
    if (!via) return false;
  } else if (!clearPath(p.pos.x, p.pos.z, ax, az, ign)) return false;
  if (keep) {   // from a walk in the park: the way back to the sidewalk from the seat must be clear too
    if (!p.lret || !clearPath(ax, az, p.lret.x, p.lret.z)) return false;
    p.lpath = null;
  } else leaveWalk(p);
  p.lvia = via; p.lviaBack = via;
  best.by = p; p.lspot = best;
  goTo(p, ax, az, "sit", best.kind === "bus" ? rr2(12, 30) : rr2(10, 28), { lsit: [best.x + fx * (best.kind === "bench" ? 0.05 : 0), best.z + fz * (best.kind === "bench" ? 0.05 : 0), faceAng(fx, fz)] });
  return true;
}
const PARK = DISTRICTS.find((D) => D.id === "park");
function tryPark(p) {
  if (!NEWMAP || !PARK || !inPoly(p.pos.x, p.pos.z, PARK.poly)) return false;
  // a few points in the park, each a straight, clear walk from the last
  const pts = [];
  let x = p.pos.x, z = p.pos.z;
  for (let i = 0; i < 12 && pts.length < 3; i++) {
    const a = Math.random() * Math.PI * 2, r = rr2(8, 22);
    const nx = x + Math.cos(a) * r, nz = z + Math.sin(a) * r;
    if (!inPoly(nx, nz, PARK.poly) || LAKES.some((L) => inPoly(nx, nz, L.poly))) continue;
    if (!clearPath(x, z, nx, nz)) continue;
    pts.push([nx, nz]); x = nx; z = nz;
  }
  if (!pts.length) return false;
  // and the way back must be clear too, from the last point
  if (!clearPath(x, z, p.pos.x, p.pos.z)) pts.length = 0;
  if (!pts.length) return false;
  leaveWalk(p);
  p.lpath = pts;
  const [px, pz] = pts.shift();
  goTo(p, px, pz, "park", rr2(2, 5));
  return true;
}
function shopStreet(x, z) {
  if (!NEWMAP) return true;
  for (const D of DISTRICTS) if (["downtown", "midtown", "entertainment", "waterfront"].includes(D.kind) && inPoly(x, z, D.poly)) return true;
  return false;
}
function tryShop(p) {
  if (!shopStreet(p.pos.x, p.pos.z)) return false;
  // face away from the road (the shop fronts)
  let fx = 0, fz = 1;
  if (NEWMAP) {
    const q = nearestRoad(p.pos.x, p.pos.z, 30, (id) => NET.edges[id].cls === "walk");
    if (!q) return false;
    fx = p.pos.x - q.x; fz = p.pos.z - q.z;
  } else { fx = p.pos.x - p.target.x; fz = p.pos.z - p.target.z; }
  const l = Math.hypot(fx, fz) || 1;
  leaveWalk(p);
  stand(p, Math.random() < 0.6 ? "browse" : "phone", rr2(4, 11), faceAng(fx / l, fz / l));
  return true;
}
function tryPhone(p) {
  leaveWalk(p);
  stand(p, "phone", rr2(3, 8), p.heading);
  return true;
}
// two walkers passing each other stop for a chat
function tryChat(p) {
  for (const o of peds) {
    if (o === p || !free(o)) continue;
    const dx = o.pos.x - p.pos.x, dz = o.pos.z - p.pos.z, d = Math.hypot(dx, dz);
    if (d > 2.4 || d < 0.6) continue;
    const dur = rr2(6, 14);
    leaveWalk(p); leaveWalk(o);
    stand(p, "chat", dur, faceAng(dx / d, dz / d)); p.lpal = o;
    stand(o, "chat", dur + rr2(-0.5, 0.5), faceAng(-dx / d, -dz / d)); o.lpal = p;
    o.ltalk = 1.5; p.ltalk = 0;
    return true;
  }
  return false;
}
// Reserve one place at the counter during the visit. A scare, interruption
// or respawn releases it through the existing pedestrian activity cleanup.
export function visitCounter(p) {
  if (!NEWMAP || !free(p)) return false;
  for (const group of [counters, shoreCounters]) for (const stop of group) {
    if (stop.by || (!stop.coffee && nightF > 0.55)) continue;
    const dx = p.pos.x - stop.x, dz = p.pos.z - stop.z;
    if (dx*dx + dz*dz > 81) continue;
    const face = stop.face ?? Math.PI / 2;
    if (dx * Math.sin(face) + dz * Math.cos(face) > 0.001) continue;
    if (!clearPath(p.pos.x, p.pos.z, stop.x, stop.z)) continue;
    leaveWalk(p);
    p.lspot = stop; stop.by = p;
    goTo(p, stop.x, stop.z, "counter", stop.coffee ? 7 : 11);
    return true;
  }
  return false;
}
function decide(p) {
  if (lifeCount() > peds.length * 0.25) return;   // most people are still out walking
  if (trySpot(p, Math.random() < 0.5)) return;      // a seat nearby: often taken
  const r = Math.random();
  if (r < 0.65 && visitCounter(p)) return;
  if (r < 0.25) tryPark(p);
  else if (r < 0.37) tryChat(p);
  else if (r < 0.5) tryShop(p);
  else if (r < 0.57) tryPhone(p);
  // else: just walk on
}

// ---- a crash, a blast: people near stop to look, the closest run
export function pedAlarm(x, z, r, run = true) {
  for (const p of peds) {
    if (p.seat > 0 || p.cop || p.worker || p.mg || p.state === "down" || p.state === "getup" || p.state === "fight" || p.state === "flee") continue;
    const d = Math.hypot(p.pos.x - x, p.pos.z - z);
    if (d > r || d < 0.1) continue;
    if (run) { endLife(p); scarePed(p, p.pos.x - x, p.pos.z - z, rr2(5, 9)); }
    else if (d < 7) { endLife(p); scarePed(p, p.pos.x - x, p.pos.z - z, rr2(2.5, 4)); }
    else if ((p.state === "walk" || p.state === "lstand" && p.lpose !== "gawk" || p.state === "lgo")) {
      if (p.state === "walk") leaveWalk(p); else if (p.state === "lgo") freeSpot(p);
      stand(p, "gawk", rr2(3, 7), faceAng((x - p.pos.x) / d, (z - p.pos.z) / d));
      p.lgx = x; p.lgz = z;
    }
  }
  LIFE.incidents++;
}
function freeSpot(p) { if (p.lspot && p.lspot.by === p) p.lspot.by = null; p.lspot = null; }
// called when something else takes them over (a scare, a punch): no seat kept, no partner left talking to the air
export function endLife(p) {
  freeSpot(p);
  if (p.lpal && p.lpal.lpal === p && p.lpal.state === "lstand") p.lpal.ltimer = Math.min(p.lpal.ltimer, 0.6);
  p.lpal = null; p.lpose = null;
  if (p.spar) endSpar(p.spar, null);
}

// ---- a scuffle: square up, trade a few swings, one of them goes down, the other walks off
function trySpar() {
  if (LIFE.spar) return;
  const pool = peds.filter((p) => free(p) && !p.armed && Math.hypot(p.pos.x - focusPos.x, p.pos.z - focusPos.z) < 90);
  for (const a of pool) for (const b of pool) {
    if (a === b) continue;
    const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z, d = Math.hypot(dx, dz);
    if (d > 5 || d < 0.5) continue;
    leaveWalk(a); leaveWalk(b);
    const S = { a, b, t: 0, turn: 0, hits: 0, max: 3 + Math.floor(Math.random() * 4), who: Math.random() < 0.5 ? a : b, end: 0 };
    for (const p of [a, b]) { p.state = "spar"; p.spar = S; p.fs = "guard"; p.fsT = 0; }
    LIFE.spar = S;
    // people near stop and stare
    for (const o of peds) if (o !== a && o !== b && free(o) && Math.hypot(o.pos.x - a.pos.x, o.pos.z - a.pos.z) < 14) {
      const od = Math.hypot(a.pos.x - o.pos.x, a.pos.z - o.pos.z) || 1;
      leaveWalk(o); stand(o, "gawk", rr2(5, 9), faceAng((a.pos.x - o.pos.x) / od, (a.pos.z - o.pos.z) / od));
    }
    return;
  }
}
function endSpar(S, loser) {
  if (LIFE.spar === S) LIFE.spar = null;
  for (const p of [S.a, S.b]) {
    if (p.spar !== S) continue;
    p.spar = null; p.fs = "approach";
    if (p.state !== "spar") continue;
    if (p === loser) { const o = p === S.a ? S.b : S.a, dx = p.pos.x - o.pos.x, dz = p.pos.z - o.pos.z, d = Math.hypot(dx, dz) || 1; knockPed(p, (dx / d) * 4, (dz / d) * 4, 5); p.lret = null; }
    else backToWalk(p);
  }
}
const KINDS = ["jab", "cross", "hook", "upper"];
function stepSpar(p, dt) {
  const S = p.spar;
  if (!S) { backToWalk(p); return 0; }
  const o = p === S.a ? S.b : S.a;
  if (o.state !== "spar" || o.spar !== S) { endSpar(S, null); return 0; }   // the other one was pulled away (a punch, a car)
  const dx = o.pos.x - p.pos.x, dz = o.pos.z - p.pos.z, d = Math.hypot(dx, dz) || 1;
  turnToward(p, dx, dz, 10, dt);
  let spd = 0;
  if (d > 1.15) { const s = Math.min(2.2 * dt, d - 1.1); p.pos.x += (dx / d) * s; p.pos.z += (dz / d) * s; spd = 2.2; }
  if (p !== S.a) return spd;   // one of them runs the clock
  S.t += dt;
  if (S.end) { if (S.t > S.end) endSpar(S, S.loser); return spd; }
  if (S.t < 1.1) return spd;   // squaring up
  const at = S.who, df = at === S.a ? S.b : S.a, k = S.t - 1.1 - S.turn * 1.0;
  const kind = KINDS[(S.turn * 7 + (at === S.a ? 1 : 3)) % KINDS.length];
  at.atkKind = ATK[kind] ? kind : "jab";
  if (k < 0.38) { at.fs = "windup"; at.fsDur = 0.38; at.fsT = 0.38 - k; }
  else if (k < 0.6) {
    if (at.fs !== "strike") {   // the swing lands (most of the time) or they block it
      const blocked = Math.random() < 0.3;
      df.fs = blocked ? "block" : "guard";
      if (!blocked) { df.react = 0.42; df.reactKind = kind === "hook" ? "hook" : kind === "upper" ? "upper" : "head"; df.reactSide = Math.random() < 0.5 ? 1 : -1; df.reactAmp = 0.8; S.hits++; S.lastHit = df; }
    }
    at.fs = "strike"; at.fsDur = 0.22; at.fsT = 0.6 - k;
  } else if (k < 1.0) { at.fs = "guard"; df.fs = "guard"; }
  else {
    S.turn++;
    if (S.hits >= S.max) { S.loser = S.lastHit; S.end = S.t + 0.25; return spd; }
    if (Math.random() < 0.6) S.who = df;
  }
  return spd;
}

// ---- crossing the road at a junction (new map; the old map has its own, with the lights)
const XSTEP = 14;
export function tryCross(p) {
  if (!NEWMAP || Math.random() > 0.35) return false;
  const e = NET.edges[p.bi];
  if (!e || e.cls === "walk" || !(e.walk > 0)) return false;
  const n = Math.max(1, Math.round(e.len / XSTEP));
  if (p.k !== 0 && p.k !== n) return false;
  // cross a little back from the junction's middle, clear of the cross street
  const inset = Math.min(e.len / 2, e.w / 2 + 5.5), s = p.k === 0 ? inset : e.len - inset;
  const lat = e.w / 2 + e.walk / 2, A = { x: 0, z: 0, h: 0 }, B = { x: 0, z: 0, h: 0 };
  lanePoint(e, 1, s, p.bj * lat, A); lanePoint(e, 1, s, -p.bj * lat, B);
  if (!clearPath(p.pos.x, p.pos.z, A.x, A.z, null, false) || !clearPath(A.x, A.z, B.x, B.z, null, false)) return false;
  leaveWalk(p);
  p.state = "xwait"; p.lt = 0; p.xa = A; p.xb = B; p.lbest = 1e9; p.lstuck = 0;
  return true;
}
// is a car coming at the crossing (or about to be on it)?
function carComing(x, z) {
  const near = (px, pz, vx, vz) => {
    const dx = x - px, dz = z - pz, d = Math.hypot(dx, dz);
    if (d < 6) return true;
    const sp = Math.hypot(vx, vz);
    return d < 34 && sp > 1 && (dx * vx + dz * vz) / (d * sp) > 0.5;
  };
  for (const t of traffic) if (t.mode !== "off" && near(t.pos.x, t.pos.z, t.vel.x, t.vel.z)) return true;
  if (session.mode === "drive" && near(car.pos.x, car.pos.z, car.vel.x, car.vel.z)) return true;
  return false;
}

// ---- one walker in one of the states above; returns the walking speed (for the legs)
export function stepLife(p, dt) {
  const st = p.state;
  if (st === "lgo") {
    p.lt += dt;
    if (p.lvia) {
      const sv = walkAt(p, p.lvia[0], p.lvia[1], p.walkSpd, dt);
      if (sv < 0) { p.lvia = null; p.lbest = 1e9; p.lstuck = 0; }
      else if (p.lstuck < 2.5) return sv;
    }
    const spd = walkAt(p, p.lg.x, p.lg.z, p.walkSpd * (p.lthen === "park" ? 0.85 : 1), dt);
    if (spd >= 0 && p.lstuck < 2.5 && p.lt < 40) return spd;
    if (spd >= 0) { freeSpot(p); p.state = "lback"; p.lbest = 1e9; p.lstuck = 0; return 0; }   // stuck: go back
    if (p.lthen === "counter") stand(p, "browse", p.ldur, p.lspot?.face ?? Math.PI / 2);
    else if (p.lthen === "sit") {
      const [sx, sz, a] = p.lsit;
      p.state = "lsit"; p.ltimer = p.ldur; p.lface = a; p.lsx = sx; p.lsz = sz;
    } else if (p.lthen === "park") stand(p, Math.random() < 0.5 ? "look" : "phone", p.ldur, p.heading);
    else stand(p, "look", p.ldur, p.heading);
    return 0;
  }
  if (st === "lsit") {
    turnTo(p, p.lface, 8, dt);
    // slide onto the seat as they sit, and stand up the same way
    p.pos.x += (p.lsx - p.pos.x) * Math.min(1, 6 * dt); p.pos.z += (p.lsz - p.pos.z) * Math.min(1, 6 * dt);
    p.ltimer -= dt;
    if (p.ltimer <= 0) { freeSpot(p); p.state = "lback"; p.lbest = 1e9; p.lstuck = 0; }
    return 0;
  }
  if (st === "lstand") {
    turnTo(p, p.lface, 6, dt);
    p.ltimer -= dt;
    if (p.lpose === "chat") { p.ltalk = (p.ltalk || 0) - dt; if (p.ltalk < -1.6) p.ltalk = 1.6; }   // take turns to talk
    if (p.ltimer > 0) return 0;
    if (p.lpath && Math.random() < 0.4 && trySpot(p, true, 25, true)) return 0;   // the park: a bench to sit on
    if (p.lpath && p.lpath.length) {   // the park: on to the next point
      const [x, z] = p.lpath.shift();
      goTo(p, x, z, "park", rr2(1.5, 5));
      return 0;
    }
    if (p.lthen === "counter") freeSpot(p);
    p.lpath = null; p.lpal = null;
    p.state = "lback"; p.lbest = 1e9; p.lstuck = 0;
    return 0;
  }
  if (st === "lback") {
    const r = p.lret;
    if (!r) { rejoinWalk(p); return 0; }
    if (p.lviaBack) {
      const sv = walkAt(p, p.lviaBack[0], p.lviaBack[1], p.walkSpd, dt);
      if (sv < 0 || p.lstuck > 2.5) { p.lviaBack = null; p.lbest = 1e9; p.lstuck = 0; }
      else return sv;
    }
    const spd = walkAt(p, r.x, r.z, p.walkSpd, dt);
    if (spd < 0) { backToWalk(p); return 0; }
    if (p.lstuck > 3) { p.lret = null; rejoinWalk(p); }
    return spd;
  }
  if (st === "xwait") {
    p.lt += dt;
    const spd = walkAt(p, p.xa.x, p.xa.z, p.walkSpd, dt);
    if (spd >= 0 && p.lstuck < 2.5) return spd;
    const dx = p.xb.x - p.pos.x, dz = p.xb.z - p.pos.z;
    turnToward(p, dx, dz, 6, dt);
    if (p.lt > 25 || p.lstuck >= 2.5 && spd >= 0) { p.state = "walk"; p.lret = null; nextCorner(p); return 0; }   // gave up: walk on
    if (!carComing((p.xa.x + p.xb.x) / 2, (p.xa.z + p.xb.z) / 2)) { p.state = "xcross"; p.lbest = 1e9; p.lstuck = 0; p.lt = 0; }
    return 0;
  }
  if (st === "xcross") {
    p.lt += dt;
    const spd = walkAt(p, p.xb.x, p.xb.z, p.walkSpd * 1.15, dt);
    if (spd >= 0 && !(p.lstuck > 4)) return spd;
    // over: on along the other side of the road, the way they were going
    p.bj = -p.bj; p.cw = -p.cw; p.lret = null;
    p.state = "walk"; nextCorner(p);
    return 0;
  }
  if (st === "spar") return stepSpar(p, dt);
  return 0;
}

// ---- once a frame: who decides to do something, crashes to look at, scuffles, bodies easing onto seats
const _seen = new WeakSet();
export function lifeFrame(dt, now) {
  if (!found) findSpots();
  for (const p of peds) {
    const sitting = p.state === "lsit";
    p.sitB = (p.sitB || 0) + ((sitting ? 1 : 0) - (p.sitB || 0)) * Math.min(1, (sitting ? 4 : 6) * dt);
    if (p.sitB < 0.002) p.sitB = 0;
    if (!LIFE_STATES.has(p.state) && (p.lpose || p.lspot || p.spar)) endLife(p);
  }
  tm.t += dt;
  // a car that just crashed (traffic knocked into free physics, or your car stopped dead): people stop and look
  if (tm.t >= tm.next) {
    for (const t of traffic) {
      if (t.mode === "free") { if (!_seen.has(t)) { _seen.add(t); pedAlarm(t.pos.x, t.pos.z, 22, false); } }
      else _seen.delete(t);
    }
    const cs = session.mode === "drive" ? car.vel.length() : 0;
    if (tm.lastCar - cs > 7 && tm.t - tm.carT > 3) { tm.carT = tm.t; pedAlarm(car.pos.x, car.pos.z, 22, false); }
    tm.lastCar = cs;
  }
  if (tm.t < tm.next) return;
  tm.next = tm.t + 0.25;
  // a few walkers near you think about what to do next
  for (const p of peds) {
    if (!free(p)) continue;
    if (p.lnext === undefined) p.lnext = tm.t + rr2(2, 14);
    if (tm.t < p.lnext) continue;
    p.lnext = tm.t + rr2(7, 18);
    const d = Math.hypot(p.pos.x - focusPos.x, p.pos.z - focusPos.z);
    if (d > 110) continue;
    decide(p);
  }
  // two walkers meeting on the sidewalk sometimes stop to talk (a few chats at a time at most)
  let chats = 0;
  for (const p of peds) if (p.lpose === "chat") chats++;
  if (chats < 4 && lifeCount() < peds.length * 0.25)
    for (const p of peds) {
      if (!free(p) || Math.random() > 0.03 || Math.hypot(p.pos.x - focusPos.x, p.pos.z - focusPos.z) > 90) continue;
      if (tryChat(p)) break;
    }
  if (tm.t > tm.fightAt) { tm.fightAt = tm.t + rr2(45, 110); if (Math.random() < 0.7) trySpar(); }
  if (LIFE.spar && LIFE.spar.a.state !== "spar" && LIFE.spar.b.state !== "spar") LIFE.spar = null;
}
// far from you and out of sight, a walker only needs updating now and then (08-peds.js asks this every frame)
export function farSkip(p, far, dt) {
  if (p.state !== "walk" || far < 95 || p.mg || p.cop) { p.lodA = 0; return dt; }
  if (inView(p.pos.x, p.pos.z, 150)) { p.lodA = 0; return dt; }
  p.lodA = (p.lodA || 0) + dt;
  if (p.lodA < 0.1) return 0;
  const d = p.lodA; p.lodA = 0;
  return d;
}
// a respawned walker starts clean
export function lifeReset(p) { freeSpot(p); p.lret = null; p.lvia = null; p.lviaBack = null; p.ldet = null; p.lpose = null; p.lpal = null; p.lpath = null; p.sitB = 0; p.spar = null; p.lodA = 0; }
// for the check
export function _lifeTm() { return tm; }
export { findSpots as _findSpots };

// ---- walking round a car parked across the way (your car, a friend's, traffic stopped on the kerb): when one is in
// the way, the walker heads for the car's nearest corner (or two corners) that gets them round it, then on
const _u = { x: 0, z: 0 };
function inBox(x, z, B, pad) {
  const dx = x - B.x, dz = z - B.z;
  if (Math.abs(dx) > 7 || Math.abs(dz) > 7) return false;
  const c = Math.cos(B.h), s = Math.sin(B.h), lx = dx * c - dz * s, lz = dx * s + dz * c;
  return Math.abs(lx) < B.hw + pad && Math.abs(lz) < B.hl + pad;
}
const _B = { x: 0, z: 0, h: 0, hw: 0, hl: 0 };
function blockerAt(x, z) {
  const set = (px, pz, h, hw, hl) => { _B.x = px; _B.z = pz; _B.h = h; _B.hw = hw; _B.hl = hl; return inBox(x, z, _B, 0.35) ? _B : null; };
  if (set(car.pos.x, car.pos.z, car.heading, car.halfW || 1, car.halfL || 2.2)) return _B;
  for (const v of vehicles) if (v !== car && set(v.pos.x, v.pos.z, v.heading, v.halfW, v.halfL)) return _B;
  for (const t of traffic) if (t.mode !== "off" && t.speed < 1.5 && set(t.pos.x, t.pos.z, t.heading, t.type.body[0] / 2, t.type.body[2] / 2)) return _B;
  return null;
}
const wallAt = (x, z) => nearColliders(x, z, 0.4).some((c) => !(c.y0 > 1.7) && x > c.x0 - 0.3 && x < c.x1 + 0.3 && z > c.z0 - 0.3 && z < c.z1 + 0.3);
function segClear(ax, az, bx, bz, B) {
  const n = Math.max(4, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.25));
  for (let i = 1; i < n; i++) { const x = ax + ((bx - ax) * i) / n, z = az + ((bz - az) * i) / n; if (inBox(x, z, B, 0.3) || wallAt(x, z)) return false; }
  return true;
}
function detour(p, B, tx, tz, bad) {
  const c = Math.cos(B.h), s = Math.sin(B.h), P = 0.75;
  // corners in world space, in order round the box
  const K = [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([a, b]) => { const lx = a * (B.hw + P), lz = b * (B.hl + P); return [B.x + lx * c + lz * s, B.z - lx * s + lz * c]; });
  const ok = K.map(([x, z]) => !wallAt(x, z) && !bad.some(([bx, bz]) => Math.hypot(bx - x, bz - z) < 0.5));
  const L = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), me = [p.pos.x, p.pos.z], T = [tx, tz];
  let best = null, bl = 1e9;
  for (let i = 0; i < 4; i++) {
    if (!ok[i] || !segClear(me[0], me[1], K[i][0], K[i][1], B)) continue;
    if (segClear(K[i][0], K[i][1], tx, tz, B)) { const l = L(me, K[i]) + L(K[i], T); if (l < bl) { bl = l; best = [K[i]]; } }
    for (const j of [(i + 1) % 4, (i + 3) % 4]) {
      if (!ok[j] || !segClear(K[j][0], K[j][1], tx, tz, B)) continue;
      const l = L(me, K[i]) + L(K[i], K[j]) + L(K[j], T);
      if (l < bl) { bl = l; best = [K[i], K[j]]; }
    }
  }
  return best;
}
export function steerAround(p, ux, uz, dt = 1 / 60) {
  _u.x = ux; _u.z = uz;
  if (p.ldet) {   // no headway to the corner (a post, a bin in the way): try another corner
    p.ldetT += dt;
    const [x, z] = p.ldet[0], d = Math.hypot(x - p.pos.x, z - p.pos.z);
    if (d < p.ldetD - 0.05) { p.ldetD = d; p.ldetT = 0; }
    else if (p.ldetT > 1.2) { (p.ldetBad || (p.ldetBad = [])).push(p.ldet[0]); p.ldet = null; }
  }
  if (!p.ldet) {
    let B = null;
    for (const k of [0.6, 1.2, 1.8]) if ((B = blockerAt(p.pos.x + ux * k, p.pos.z + uz * k))) break;
    if (!B) { p.ldetBad = null; return _u; }
    p.ldet = detour(p, B, p.target.x, p.target.z, p.ldetBad || []); p.ldetT = 0; p.ldetD = 1e9;
    if (!p.ldet) return _u;   // no way round: walkStuck turns them back
    LIFE.stats.detours = (LIFE.stats.detours || 0) + 1;
  }
  const [x, z] = p.ldet[0], dx = x - p.pos.x, dz = z - p.pos.z, d = Math.hypot(dx, dz);
  if (d < 0.3) { p.ldet.shift(); p.ldetD = 1e9; p.ldetT = 0; if (!p.ldet.length) p.ldet = null; return _u; }
  _u.x = dx / d; _u.z = dz / d;
  return _u;
}
// a walker who hasn't got any closer to the next sidewalk point for a few seconds (walked into a wall's corner, a
// gap too small) skips to the point after; if that keeps happening, back to the nearest sidewalk, and last of all,
// out of sight, they're moved to another street
export function walkStuck(p, d, dt) {
  if (p.wtx !== p.target.x || p.wtz !== p.target.z) { p.wtx = p.target.x; p.wtz = p.target.z; p.wbest = d; p.wst = 0; return; }
  if (d < p.wbest - 0.05) { p.wbest = d; p.wst = 0; p.wsc = Math.max(0, (p.wsc || 0) - dt * 0.05); return; }
  p.wst += dt;
  if (p.wst < (p.ldet ? 7 : 3)) return;   // (going round a car takes a moment)
  p.wst = 0; p.wsc = (p.wsc || 0) + 1;
  LIFE.stats.unstuck = (LIFE.stats.unstuck || 0) + 1;
  if (p.wsc >= 3 && !inView(p.pos.x, p.pos.z, 150)) { p.wsc = 0; p.state = "init"; return; }   // respawned next frame
  if (p.wsc >= 2) rejoinWalk(p); else nextCorner(p);
}
export const _try = { spot: trySpot, park: tryPark, chat: tryChat, shop: tryShop, spar: trySpar };

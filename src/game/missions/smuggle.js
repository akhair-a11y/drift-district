// Online plan 38.2: boat smuggling (data: data/delivery.js SMUGGLE, SMUGGLES). Two real jobs from the smuggler (Iko
// Brandt), crew 1-4, through the 37.5 minigame bridge:
//  1. Step into the start circle on the quay. A job boat (a Sea Viper) waits in the water beside it with you at the
//     helm; already at the helm of a boat, you take yours.
//  2. Pick up the cargo at sea (one of the job's spots, seeded per run; the GPS and a beacon): stop beside the floating
//     crates (slower than 4 m/s within 14 m) for 3 s.
//  3. Get past the patrol boats (Coast Patrol launches circling between you and the cove, driven by this file with
//     the real boat physics): one within 80 m sees you with the cargo aboard: 2 stars, and the coast guard
//     (coast-guard.js) joins in. A patrol boat within 10 m for 3 s while you're slow boards you: the cargo's seized.
//     Every 15 points of damage your boat takes with the cargo aboard washes a crate overboard; none left: lost.
//  4. Drop at the cove: stop there for 2 s with no stars. Loot = the crates you still have (whole crates).
//  Lost: the boat sunk or wrecked, boarded, every crate lost, 45 s out of the boat, time up.
// Online: the leader's game owns the run (the boat, the patrols, the cargo: hostNet); friends ride along in the
// leader's boat (the passenger seats) or follow in their own, and their run ends with the leader's.
// Guests play it for fun: no pay and no API call.
import * as THREE from "three";
import { scene } from "../00-scene.js";
import { PLAY } from "../01-city-layout.js";
import { car, vehicles } from "../04-vehicles.js";
import { player, session } from "../05-player.js";
import { addStars, law } from "../11-wanted.js";
import { flash } from "../14-law-loop.js";
import { actFmt, registerActivity, seatNow } from "../activity.js";
import { definePlace } from "../activity-places.js";
import { BOAT_TYPES, buildBoat, clearAt, fitGuard } from "../boat.js";
import { NEWMAP } from "../map-mode.js";
import { openDry } from "../mg-bounty.js";
import { WATER_Y, waterAt } from "../water.js";
import { SMUGGLE, SMUGGLES, cratesLeft } from "./data/delivery.js";
import { dropVehicle, followHost, hostState, makeBeacon, rng, speedOf, usd } from "./courier.js";
import { jobMarks, jobStep } from "./job-steps.js";
import { hostCopy } from "./crew-run.js";   // crew-mg2: the host hand-over (the cargo passes on)

export const SM = { col: "#3fe0c0", startR: 4, outFor: 45 };
export function configureSmuggle(o = {}) { Object.assign(SM, o); }
const beacon = makeBeacon();

// ---------------------------------------------------------------- the water
export function openSea(x, z, depth = 1.5) {
  if (x < PLAY.x0 + 6 || x > PLAY.x1 - 6 || z < PLAY.z0 + 6 || z > PLAY.z1 - 6) return false;
  const w = waterAt(x, z);
  return !!w && w.kind === "sea" && w.depth > depth;
}
const seaLine = (x, z, dx, dz, n) => { for (let i = 1; i <= n; i++) if (!openSea(x + (dx * i) / n, z + (dz * i) / n, 1.2)) return false; return true; };
const PROBE = { speed: { bt: BOAT_TYPES.speed, pos: { y: WATER_Y } }, patrol: { bt: BOAT_TYPES.patrol, pos: { y: WATER_Y } } };
// a boat of this kind fits here, facing h (clear of land, docks and piers)
export const boatFits = (kind, x, z, h) => openSea(x, z) && clearAt(PROBE[kind] || PROBE.speed, x, z, h);

// the start circle (open dry ground on the quay) and the job boat's spot in the water beside it. Cached.
const STARTS = new Map();
export function smuggleStart(s) {
  if (STARTS.has(s.id)) return STARTS.get(s.id);
  let out = null;
  if (NEWMAP) for (let k = 0; k < 500 && !out; k++) {
    const a = k * 2.4, d = k ? 1 + k * 0.4 : 0, x = s.start[0] + Math.cos(a) * d, z = s.start[1] + Math.sin(a) * d;
    if (!openDry(x, z, 2)) continue;
    for (let j = 0; j < 16 && !out; j++) {   // the boat: 9-24 m off, in the water, nose pointing out to sea
      const b = (j * Math.PI) / 8, r = 9 + (j % 4) * 5, bx = x + Math.cos(b) * r, bz = z + Math.sin(b) * r;
      const h = Math.atan2(Math.cos(b), Math.sin(b));   // (heading away from the quay)
      if (boatFits("speed", bx, bz, h) && openSea(bx + Math.sin(h) * 14, bz + Math.cos(h) * 14, 1.5)) out = { x, z, h: Math.atan2(bx - x, bz - z), boat: { x: bx, z: bz, h } };
    }
  }
  STARTS.set(s.id, out);
  return out;
}
export const smugglePickup = (s, seed) => s.pickups[Math.floor(rng(seed || 1)() * s.pickups.length) % s.pickups.length];

// ---------------------------------------------------------------- the patrol boats
// steer a boat toward (tx, tz) at up to maxSpd, round land: a short fan of headings, checked five times a second
function steerBoat(P, tx, tz, maxSpd, dt) {
  const v = P.v, inp = P.inp, spd = v.vel.length();
  P.think -= dt;
  if (P.think <= 0) {
    P.think = 0.2;
    const want = Math.atan2(tx - v.pos.x, tz - v.pos.z), ahead = 8 + spd * 0.7;
    P.go = false;
    for (const o of [0, 0.45, -0.45, 0.95, -0.95, 1.6, -1.6, Math.PI]) {
      const h = want + o, x = Math.sin(h) * ahead, z = Math.cos(h) * ahead;
      if (!openSea(v.pos.x + x, v.pos.z + z, 1.2) || !seaLine(v.pos.x, v.pos.z, x, z, 4) || !clearAt(v, v.pos.x + x, v.pos.z + z, h)) continue;
      P.course = h; P.go = true;
      break;
    }
  }
  const turn = P.course - v.heading;
  inp.steer = THREE.MathUtils.clamp(2 * Math.atan2(Math.sin(turn), Math.cos(turn)), -1, 1);
  inp.f = P.go && spd < maxSpd;
  inp.b = !P.go && spd > 4;
}
function spawnPatrol(ring, rnd) {
  for (let k = 0; k < 24; k++) {
    const a = rnd() * Math.PI * 2, x = ring[0] + Math.cos(a) * ring[2], z = ring[1] + Math.sin(a) * ring[2], h = a + Math.PI / 2;
    if (!boatFits("patrol", x, z, h) || vehicles.some((o) => Math.hypot(o.pos.x - x, o.pos.z - z) < 14)) continue;
    const v = buildBoat("patrol");
    fitGuard(v);
    v.mission = true; v.smugglePatrol = true;
    v.pos.set(x, WATER_Y, z); v.heading = h; v.vel.set(0, 0, 0); v.group.position.copy(v.pos); v.group.rotation.y = h;
    if (!vehicles.includes(v)) vehicles.push(v);
    const P = { v, ring, a, inp: { f: false, b: false, hb: false, steer: 0 }, think: 0, course: h, go: false, chase: 0 };
    v.motorInput = P.inp;
    return P;
  }
  return null;
}

// ---------------------------------------------------------------- the run
const meshes = { crates: null, deck: null };
function crateBox(n, col = 0x8a6a3a) {
  const g = new THREE.Group(), geo = new THREE.BoxGeometry(1, 0.8, 1), mat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.9 });
  for (let i = 0; i < n; i++) { const m = new THREE.Mesh(geo, mat); m.position.set((i % 3) - 1, 0.4 + Math.floor(i / 3) * 0.8, ((i / 3) | 0) % 2 ? 0.6 : -0.6); g.add(m); }
  g.userData.dispose = () => { geo.dispose(); mat.dispose(); };
  return g;
}
function freeMesh(m) { if (!m) return; if (m.parent) m.parent.remove(m); if (m.userData.dispose) m.userData.dispose(); }
function tidy(ctx) {
  const D = ctx.data;
  for (const P of D.patrols || []) { P.v.motorInput = null; dropVehicle(P.v); }
  D.patrols = [];
  freeMesh(meshes.crates); freeMesh(meshes.deck); meshes.crates = meshes.deck = null;
  if (D.jobBoat) { dropVehicle(D.jobBoat); D.jobBoat = null; }
  beacon(null);
}
function setup(s, ctx) {
  const D = ctx.data;
  D.won = 0; D.patrols = []; D.jobBoat = null; D.boat = null;
  if (!ctx.owner) return;   // (friends: the leader's game owns the boat, the patrols and the cargo)
  const st = smuggleStart(s);
  D.S = { ph: "pick", c: s.crates, dmg: 0, spot: 0, won: 0, lost: 0, why: "", loot: 0, d: 0 };
  D.pick = smugglePickup(s, ctx.seed);
  D.rnd = rng((ctx.seed || 1) * 7 + 3);
  D.hold = 0; D.board = 0; D.outT = 0;
  if (session.mode === "drive" && car && car.isBoat && !car.wreck) D.boat = car;   // your own boat
  else if (st) {
    const v = D.jobBoat = D.boat = buildBoat(SMUGGLE.boat);
    v.mission = true; v.sideJob = "smuggle";
    v.pos.set(st.boat.x, WATER_Y, st.boat.z); v.heading = st.boat.h; v.vel.set(0, 0, 0);
    v.group.position.copy(v.pos); v.group.rotation.y = v.heading;
    if (!vehicles.includes(v)) vehicles.push(v);
    seatNow(v);
  }
  for (const ring of s.patrols) { const P = spawnPatrol(ring, D.rnd); if (P) D.patrols.push(P); }
  meshes.crates = crateBox(Math.min(6, s.crates));
  meshes.crates.position.set(D.pick[0], WATER_Y - 0.25, D.pick[1]);
  scene.add(meshes.crates);
  flash(`${s.name.toUpperCase()} · ${s.crates} CRATES`, SM.col, 2.4);
}
function lose(ctx, why) { const S = ctx.data.S; S.lost = 1; S.why = why; ctx.lose(why); }
// crew-mg2: the leader's game left the run: the cargo passes to this game. At the helm of a boat of your own: the cargo
// is in it now (the crates the old boat still had). Otherwise the old leader's boat stays where it was with the cargo
// aboard (a job boat of this game's now): get in and go on (you're seated if you were right there, riding along).
// The patrols start again on their rings.
export const HANDOVER = { seatR: 14, grace: 60 };
function adoptSmuggle(s, ctx, last) {
  const D = ctx.data, S = hostCopy(last, ["b"]);
  if (!S) return;
  for (const P of D.patrols || []) { P.v.motorInput = null; dropVehicle(P.v); }
  D.patrols = [];
  freeMesh(meshes.crates); freeMesh(meshes.deck); meshes.crates = meshes.deck = null;
  S.dmg = Number(S.dmg) || 0;
  D.S = S;
  D.pick = smugglePickup(s, ctx.seed);
  D.rnd = rng((ctx.seed || 1) * 7 + 5);
  D.hold = 0; D.board = 0; D.outT = 0; D.won = 0;
  const b = Array.isArray(last.b) ? last.b : null;
  if (session.mode === "drive" && car && car.isBoat && !car.wreck) D.boat = car;   // my own boat: the cargo's in it
  else if (b || smuggleStart(s)) {
    const st = smuggleStart(s), at = b ? { x: b[0], z: b[1], h: b[2] || 0 } : st.boat;
    const v = D.jobBoat = D.boat = buildBoat(SMUGGLE.boat);
    v.mission = true; v.sideJob = "smuggle";
    v.pos.set(at.x, WATER_Y, at.z); v.heading = at.h; v.vel.set(0, 0, 0);
    v.group.position.copy(v.pos); v.group.rotation.y = v.heading;
    if (b && Number.isFinite(b[3])) v.health = Math.max(1, b[3]);
    if (!vehicles.includes(v)) vehicles.push(v);
    const me = session.mode === "drive" && car ? car.pos : player.pos;
    if (Math.hypot(me.x - at.x, me.z - at.z) < HANDOVER.seatR) seatNow(v);
    else D.outT = -HANDOVER.grace;   // (time to get to it)
  }
  D.hp = D.boat ? D.boat.health : 100;
  for (const ring of s.patrols) { const P = spawnPatrol(ring, D.rnd); if (P) D.patrols.push(P); }
  if (S.ph === "pick") {
    meshes.crates = crateBox(Math.min(6, s.crates));
    meshes.crates.position.set(D.pick[0], WATER_Y - 0.25, D.pick[1]);
    scene.add(meshes.crates);
  } else if (D.boat && D.boat.body) {
    meshes.deck = crateBox(Math.min(3, s.crates)); meshes.deck.scale.setScalar(0.55); meshes.deck.position.set(0, 0.55, -D.boat.bt.L * 0.22);
    D.boat.body.add(meshes.deck);
  }
}
// 40.6: the tracker: out to the crates (the run's pickup spot, the same for the crew: seeded), load them, run them to
// the cove (crates left as its progress), land them with no stars. The patrol boats are marked once they've seen you.
function smSteps(ctx, s) {
  const pk = smugglePickup(s, ctx ? ctx.seed : 1), P = [pk[0], pk[1]], C = [s.cove[0], s.cove[1]];
  return [
    { id: "out", text: "Head out to the cargo at sea", at: P, kind: "go" },
    { id: "load", text: "Stop beside the crates to load", at: P, kind: "collect" },
    { id: "run", text: "Run the cargo to the cove", at: C, kind: "deliver" },
    { id: "land", text: "Stop at the cove with no stars", at: C, kind: "deliver" },
  ];
}
function smTrack(ctx, s, S) {
  const D = ctx.data, near = S.d > 0 && S.d < (S.ph === "pick" ? SMUGGLE.pickR * 2 : SMUGGLE.dropR * 3);
  const k = S.ph === "pick" ? (near ? 1 : 0) : near ? 3 : 2;
  jobStep(ctx, k, k >= 2 ? S.c : null, s.crates);
  const hunt = ctx.owner ? (D.patrols || []).filter((P) => P.chase > 0) : [];
  jobMarks(ctx, `${S.ph}|${hunt.length}`, () => [
    ...(S.ph === "pick" ? [{ at: () => { const pk = smugglePickup(s, ctx.seed); return [pk[0], pk[1]]; }, kind: "pickup", label: "Crates" }] : [{ at: [s.cove[0], s.cove[1]], kind: "dropoff", label: "Cove" }]),
    ...hunt.map((P) => ({ at: () => [P.v.pos.x, P.v.pos.z], kind: "kill", label: "Patrol" })),
  ]);
}
function step(dt, ctx, s) {
  const D = ctx.data;
  { const S0 = hostState(ctx); if (S0 && !S0.won && !S0.lost) smTrack(ctx, s, S0); }   // 40.6 (the crew follows the leader's state)
  if (!ctx.owner) {
    followHost(ctx, hostState(ctx), (S) => `${s.name.toLowerCase()} · ${S.c} crate${S.c === 1 ? "" : "s"}<br><b>${S.ph === "pick" ? "THE LEADER'S PICKING UP THE CARGO" : S.spot ? "SPOTTED · LOSE THE PATROL" : "RUN IT TO THE COVE"}</b> · ${S.d} m`);
    return;
  }
  const S = D.S, v = D.boat;
  if (!v) { lose(ctx, "NOT ON THIS MAP"); return; }
  if (v.wreck || v.health <= 0 || !vehicles.includes(v)) { lose(ctx, "THE BOAT WENT DOWN"); return; }
  const aboard = session.mode === "drive" && car === v;
  D.outT = aboard ? 0 : D.outT + dt;
  if (D.outT > SM.outFor) { lose(ctx, "YOU LEFT THE BOAT"); return; }
  const loaded = S.ph === "run";
  // the cargo: hits wash crates overboard
  if (loaded) {
    if (v.health < D.hp) S.dmg += D.hp - v.health;
    const c = cratesLeft(s, S.dmg);
    if (c < S.c) flash(c ? `A CRATE WENT OVERBOARD · ${c} LEFT` : "THE LAST CRATE WENT OVERBOARD", "#ff6b5c", 1.8);
    S.c = c;
    if (!c) { lose(ctx, "CARGO LOST"); return; }
  }
  D.hp = v.health;
  // the patrols
  let near = Infinity;
  for (const P of D.patrols) {
    const pv = P.v;
    if (car === pv && pv.motorInput) pv.motorInput = null;   // (you took a patrol boat: it's yours to drive now)
    if (pv.wreck || pv.health <= 0 || !vehicles.includes(pv) || car === pv) continue;
    const d = Math.hypot(pv.pos.x - v.pos.x, pv.pos.z - v.pos.z);
    near = Math.min(near, d);
    if (loaded && d < SMUGGLE.spotR) {
      if (!P.chase) flash("SPOTTED BY THE PATROL", "#ff6b5c", 2);
      P.chase = SMUGGLE.chaseSec;
      if ((law.stars | 0) < SMUGGLE.stars) addStars(SMUGGLE.stars - (law.stars | 0));
      S.spot = 1;
    }
    if (P.chase > 0 && (d > SMUGGLE.giveUpR || !loaded)) P.chase = 0;
    P.chase = Math.max(0, P.chase - dt);
    if (P.chase > 0) steerBoat(P, v.pos.x + v.vel.x, v.pos.z + v.vel.z, SMUGGLE.chaseSpeed, dt);
    else {   // round its ring
      if (Math.hypot(pv.pos.x - (P.ring[0] + Math.cos(P.a) * P.ring[2]), pv.pos.z - (P.ring[1] + Math.sin(P.a) * P.ring[2])) < 25) P.a += 0.35;
      steerBoat(P, P.ring[0] + Math.cos(P.a) * P.ring[2], P.ring[1] + Math.sin(P.a) * P.ring[2], SMUGGLE.patrolSpeed, dt);
    }
  }
  if (!D.patrols.some((P) => P.chase > 0) && !(law.stars | 0)) S.spot = 0;
  // boarded: a patrol right beside you while you're slow, with the cargo aboard
  D.board = loaded && near < SMUGGLE.boardR && speedOf(v) < SMUGGLE.slow ? D.board + dt : 0;
  if (D.board >= SMUGGLE.boardSec) { lose(ctx, "BOARDED · CARGO SEIZED"); return; }
  const slow = speedOf(v) < SMUGGLE.slow;
  if (S.ph === "pick") {
    const P = { x: D.pick[0], z: D.pick[1] }, d = Math.hypot(v.pos.x - P.x, v.pos.z - P.z);
    beacon(P, SM.col, WATER_Y);
    D.hold = aboard && d < SMUGGLE.pickR && slow ? D.hold + dt : 0;
    S.d = Math.round(d);
    if (D.hold >= SMUGGLE.pickSec) {
      S.ph = "run"; D.hold = 0; D.hp = v.health;
      freeMesh(meshes.crates); meshes.crates = null;
      meshes.deck = crateBox(Math.min(3, s.crates)); meshes.deck.scale.setScalar(0.55); meshes.deck.position.set(0, 0.55, -v.bt.L * 0.22);
      v.body.add(meshes.deck);
      flash("CARGO ABOARD · TO THE COVE", SM.col, 2.2);
    }
    ctx.hud(`${clock(ctx)}${s.name.toLowerCase()}<br><b>${D.hold > 0 ? `LOADING · ${Math.ceil(SMUGGLE.pickSec - D.hold)} s` : "PICK UP THE CARGO AT SEA"}</b> · ${S.d} m · stop beside the crates${back(D)}`);
    return;
  }
  const C = { x: s.cove[0], z: s.cove[1] }, d = Math.hypot(v.pos.x - C.x, v.pos.z - C.z);
  beacon(C, SM.col, WATER_Y);
  S.d = Math.round(d);
  const clean = !(law.stars | 0);
  D.hold = aboard && d < SMUGGLE.dropR && slow && clean ? D.hold + dt : 0;
  if (D.hold >= SMUGGLE.dropSec) {
    S.loot = S.c * s.crate; S.won = 1; S.ph = "done";
    ctx.setScore(S.loot); ctx.finish(S.loot);
    flash(`CARGO LANDED · ${S.c} CRATES · ${usd(S.loot)}`, "#9fe870", 2.6);
    return;
  }
  const what = d < SMUGGLE.dropR * 2 && !clean ? "LOSE THE STARS BEFORE YOU LAND IT" : S.spot ? "SPOTTED · LOSE THE PATROL, THEN THE COVE" : "RUN THE CARGO TO THE COVE";
  ctx.hud(`${clock(ctx)}${s.name.toLowerCase()} · ${S.c} crate${S.c === 1 ? "" : "s"} · ${usd(S.c * s.crate)}<br><b>${D.hold > 0 ? `UNLOADING · ${Math.ceil(SMUGGLE.dropSec - D.hold)} s` : what}</b> · ${S.d} m${back(D)}`);
}
const clock = (ctx) => (Number.isFinite(ctx.left) ? `${actFmt(Math.max(0, ctx.left))} left · ` : "");
const back = (D) => (D.outT > 0 ? `<br><b style="color:#ffb347">GET BACK IN THE BOAT · ${Math.ceil(SM.outFor - D.outT)} s</b>` : "");

let registered = false;
export const SMUGGLE_DEFS = {};
export function registerSmuggling() {
  if (registered) return;
  registered = true;
  if (!NEWMAP) return;
  for (const s of SMUGGLES) {
    definePlace({ id: s.id, name: "SMUGGLING RUN", r: SM.startR, col: SM.col,
      at: () => { const st = smuggleStart(s); return st ? [st.x, st.z] : [s.start[0], s.start[1]]; },
      h: () => { const st = smuggleStart(s); return st ? st.h : 0; } });
    SMUGGLE_DEFS[s.id] = registerActivity({
      id: s.id, name: "SMUGGLING", col: SM.col, min: 1, max: 4, solo: true,
      blurb: s.desc,
      noPolice: false, noCheats: true, noWeapons: false, noPvp: true, restore: true,
      duration: SMUGGLE.maxTime - 60, scoreLabel: "CARGO", lowWins: false,
      rules: () => [
        "Take the job boat, pick up the crates at sea (stop beside them), then land them at the cove.",
        "Patrol boats: one close by sees the cargo (stars, and the coast guard comes). Alongside you while you're slow: boarded.",
        `${s.crates} crates, ${usd(s.crate)} each: hits wash them overboard. Land them with no stars.`,
      ],
      canStart: () => (smuggleStart(s) ? "" : "NOT ON THIS MAP"),
      objectives: (ctx) => smSteps(ctx, s),   // 40.6
      setup: (ctx) => setup(s, ctx),
      step: (dt, ctx) => { const S = ctx.data.S; if (!(S && (S.won || S.lost))) step(dt, ctx, s); },
      hostNet(ctx) {
        const S = ctx.data.S, v = ctx.data.boat, r1 = (x) => Math.round(x * 10) / 10;
        return S ? { ph: S.ph, c: S.c, dmg: Math.round(S.dmg * 10) / 10, spot: S.spot, won: S.won, lost: S.lost, why: S.why, loot: S.loot, d: S.d,
          b: v && vehicles.includes(v) && !v.wreck ? [r1(v.pos.x), r1(v.pos.z), Math.round(v.heading * 100) / 100, Math.round(v.health)] : undefined } : null;
      },
      adoptHost: (ctx, last) => adoptSmuggle(s, ctx, last),   // crew-mg2: the host hand-over (the cargo passes on)
      yieldHost(ctx) {   // a returning old host: the patrols and its own job boat go (the new host's game runs them)
        const D = ctx.data;
        for (const P of D.patrols || []) { P.v.motorInput = null; dropVehicle(P.v); }
        D.patrols = [];
        freeMesh(meshes.crates); freeMesh(meshes.deck); meshes.crates = meshes.deck = null;
        if (D.jobBoat) { dropVehicle(D.jobBoat); D.jobBoat = null; }
        D.boat = null;
      },
      result: (ctx) => ctx.done === 1 && !!(hostState(ctx) && hostState(ctx).won),
      // 37.5 bridge: the crates landed (the leader's game); the server caps and checks it (whole crates)
      missionLoot: (ctx) => { const S = ctx.data.S; return S && S.won ? Math.min(S.loot, s.crates * s.crate) : 0; },
      winText: "CARGO LANDED",
      resultSummary: (ctx) => { const S = hostState(ctx); return S && S.won ? `${S.c} crates · ${usd(S.loot)}` : ""; },
      onEnd(ctx) { tidy(ctx); },
      cleanup(ctx) { tidy(ctx); },
    });
  }
}
export const __test = { steerBoat, spawnPatrol, meshes };

// Online plan 38.6 (co-op R76): random street events (PLAN.md "Missions": "random street events"). Every few minutes
// of free roam, something happens on a street near you: a mugging, a gang shootout, a crashed armored van, a car being
// stolen, a police chase, a rare car someone wants delivered. A circle and a beacon mark it; walk (or drive) in and
// press E (or ENTER) to step in. Friends nearby see it open and join by coming into the circle, as with any activity
// (activity.js lobby): the event runs as an activity of its own ("sev-<kind>"), so the crew gets the usual countdown,
// HUD, results, and the host's game runs the enemies (mg-npc.js) while friends see and shoot them.
//
// Pay: each player who stepped in and won asks the server for the event's prize ("ev-<kind>", data in daily.js:
// $300-$3,000, worker/prizes.js): the amount is the server's, a run pays once per player, and one shared prize group
// paces it (at most one event pay every minute or two per player, inside the 24-hour prize cap). Guests play events for
// fun: no prize asked, no API call (economy.js asks nothing for a guest).
//
// Cheap and lazy: nothing is built or borrowed until someone steps in; an event that nobody takes fades after two
// minutes or when you go far away. Events never start while you're on a job, in an activity, wanted, dead, flying or
// sailing, and never in the headless checks unless a check switches them on (SE.auto), so seeded runs don't shift.
// Car events (the thief, the chase, the rare car) are one player's: the car is only in that player's world.
import * as THREE from "three";
import { scene } from "../00-scene.js";
import { landHeightAt } from "../02-city-build.js";
import { attachHeadlights, buildFromTraffic, car, disposeVehicle, ownCar, set_car, vehicles } from "../04-vehicles.js";
import { player, session } from "../05-player.js";
import { TTYPES } from "../07-traffic.js";
import { law } from "../11-wanted.js";
import { flash, overlayT } from "../14-law-loop.js";
import { serviceInput } from "../15-services.js";
import { actCur, actFmt, cantStart, dismountNow, onActivityNetTick, onActivityTick, open as openActivity, registerActivity, sharedActivity } from "../activity.js";
import { allPlaces, definePlace, movePlace } from "../activity-places.js";
import { serverMoney } from "../economy.js";
import { NEWMAP } from "../map-mode.js";
import { openDry } from "../mg-bounty.js";
import { clearHostEnemies, endSquad, hostRigCount, livingEnemies, makeArena, mgHurt, newSquad, playerTargets, showHostEnemies, spawnEnemy, squadNet, stepHostEnemies, tickSquad } from "../mg-npc.js";
import { NET, pointAt } from "../road-net.js";
import { roadY, wetStep } from "../road-surface.js";
import { EVENT_KINDS, STREET_EVENTS, eventKind } from "./daily.js";
import { missions } from "./engine.js";
import { payRun } from "./side-jobs.js";
import { foeMarks, objRun } from "../obj-run.js";   // 40.6: the objective tracker's steps

// tuning (the checks shorten some of these)
export const SE = {
  auto: !globalThis.__DD_HEADLESS,   // spawn on their own (the checks switch it on themselves)
  claim: !globalThis.__DD_HEADLESS,  // ask the server to pay a daily challenge as soon as a status shows it done
  first: 120, every: [180, 360],     // seconds of free roam before the first event, and between events
  dist: [60, 130],                   // how far from you one starts
  life: 120, farR: 320,              // it fades if nobody steps in this long, or once you're this far off
  startR: 7, col: "#ff9f43",
  dur: { mugging: 90, shootout: 180, van: 180, carjack: 150, chase: 180, rare: 240 },
  arena: 28, outR: 70, outT: 12,     // fights: the flow grid's half-size; this far off the scene this long and you're out
  grabR: 3.5, grabSec: 3,            // the van: stand at its back doors this long to take the cash
  spotR: 160, escapeR: 320, downAt: 25,   // car events: seen within, got away past, disabled at this health
  thief: ["sedan", 45], suspect: ["muscle", 60],
  drop: [350, 600], dropR: 9, stopSpeed: 3,   // the rare car: where it goes, and stopping there
  look: { skin: [0xf1c8a4, 0xe0ac7e, 0xc68642, 0x8d5524], top: [0x23262d, 0x3b2f4a, 0x4a3a1a], bot: [0x1d1f26, 0x2b2d33], hair: [0x1a1a1f, 0x2a1a12] },
  guardLook: { skin: [0xf1c8a4, 0xc68642, 0x8d5524], top: [0x2f3a40], bot: [0x22252a], hair: [0x1a1a1f] },
};
export function configureStreetEvents(o = {}) { Object.assign(SE, o); }
const OFF = "sev-none";   // a place that doesn't exist: an event's activity with no live event has no marker or zone
const ACT = (k) => "sev-" + k;

// ---------------------------------------------------------------- helpers
const focus = () => (session.mode === "drive" ? car.pos : player.pos);
const dist = (a, x, z) => Math.hypot(a.x - x, a.z - z);
const usd = (n) => "$" + Math.round(n).toLocaleString("en-US");
function rng(seed) {   // mulberry32: an event's own numbers, so friends who join build the same scene
  let a = (seed >>> 0) || 1;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
// a curb spot lo-hi metres from (x, z): on a sidewalk beside a ground-level road, with its lane point (side-jobs.js's)
export function curbSpot(rnd, x, z, lo, hi) {
  let best = null, bs = -1e9;
  const E = NET.edges;
  // never on top of another activity's start circle (a robbery house, a job, a minigame): its E would start that instead
  let circles = [];
  try { circles = allPlaces().filter((q) => q && !String(q.id).startsWith("sev-")); } catch { circles = []; }
  const onCircle = (px, pz) => circles.some((q) => Math.hypot(q.x - px, q.z - pz) < (q.r || 6) + 4);
  for (let k = 0; k < 160 && E.length; k++) {
    const e = E[(rnd() * E.length) | 0];
    if (!e || e.len < 24) continue;
    const p = pointAt(e, e.len * (0.2 + 0.6 * rnd())), side = rnd() < 0.5 ? -1 : 1;
    const nx = p.tz * side, nz = -p.tx * side, off = e.w / 2 + 1.6;
    const sx = p.x + nx * off, sz = p.z + nz * off;
    if (wetStep(p.x, p.z) || !openDry(sx, sz, 0.5) || onCircle(sx, sz)) continue;
    const gy = landHeightAt(p.x, p.z, 0.5);
    if (Math.abs(roadY(p.x, p.z) - gy) > 1.2 || Math.abs(landHeightAt(sx, sz, 0.5) - gy) > 1.2) continue;
    const d = Math.hypot(sx - x, sz - z), sc = d >= lo && d <= hi ? 100 : -Math.min(Math.abs(d - lo), Math.abs(d - hi));
    if (sc > bs) { bs = sc; best = { x: sx, z: sz, h: Math.atan2(-nx, -nz), rx: p.x + nx * e.w / 4, rz: p.z + nz * e.w / 4, rh: Math.atan2(p.tx, p.tz) }; }
    if (bs >= 100) break;
  }
  return best;
}
let beaconMesh = null;
function beacon(P) {
  if (!beaconMesh) {
    beaconMesh = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 50, 14, 1, true),
      new THREE.MeshBasicMaterial({ color: SE.col, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide }));
    beaconMesh.visible = false; beaconMesh.renderOrder = 2; scene.add(beaconMesh);
  }
  if (!P) { beaconMesh.visible = false; return; }
  beaconMesh.position.set(P.x, landHeightAt(P.x, P.z, 0) + 25, P.z); beaconMesh.visible = true;
}
function placeCar(v, x, z, h) {
  v.pos.set(x, NEWMAP ? roadY(x, z) : 0, z); v.heading = h; v.vel.set(0, 0, 0); v.vy = 0; v.airborne = false; v.lastGH = v.pos.y;
  v.group.position.copy(v.pos); v.group.rotation.set(0, h, 0);
  if (!vehicles.includes(v)) vehicles.push(v);
  return v;
}
function dropCar(v) {
  if (!v) return;
  v.motorInput = null;
  if (car === v) {
    if (session.mode === "drive") dismountNow(v.pos.x + Math.cos(v.heading) * 2.4, v.pos.z - Math.sin(v.heading) * 2.4, v.heading);
    set_car(ownCar); attachHeadlights(ownCar);
  }
  if (vehicles.includes(v)) { try { disposeVehicle(v); } catch { /* already gone */ } }
}
const aiOf = () => ({ active: true, role: "suspect", phase: "go", target: new THREE.Vector3(), wp: null, prev: null, cur: null, stuckT: 0, revT: 0, revSteer: 1, age: 0, scan: 0, direct: false });

// ---------------------------------------------------------------- the live events (at most one of mine, plus a friend's)
// LIVE[kind] = { kind, x, z, h, rx, rz, rh, seed, born, remote (a friend's lobby id) | null, used }
const LIVE = {};
const DEFS = {};
export const SE_STATE = { wait: 0, spawned: 0, faded: 0, last: null };
const ended = new Set();   // event seeds already played (ENTER at the results can't play one again)
function show(kind, ev) {
  const d = DEFS[kind];
  if (!d) return;
  LIVE[kind] = ev;
  if (!ev) { d.place = OFF; return; }
  definePlace({ id: ACT(kind), name: STREET_EVENTS[kind].name, r: SE.startR, col: SE.col, at: () => [ev.x, ev.z], h: () => ev.h });
  movePlace(ACT(kind), ev.x, ev.z, ev.h);
  d.place = undefined;   // its own place again: the zone, the minimap dot and the map label are back
}
const mine = () => EVENT_KINDS.find((k) => LIVE[k] && !LIVE[k].remote) || null;
export const liveEvent = (kind) => LIVE[kind] || null;
// on a job? (the mission engine's run, a board job going, any activity)
function onJob() {
  const c = missions.current && missions.current();
  return !!(c && c.phase !== "done" && c.phase !== "failed");
}
// why no event can start near me right now ("" = it can)
export function whyNot() {
  if (!NEWMAP) return "map";
  if (actCur() || sharedActivity()) return "activity";
  if (onJob()) return "job";
  if (overlayT > 0 || law.stars > 0) return "busy";
  if (session.mode !== "foot" && session.mode !== "drive") return "mode";
  if (session.mode === "drive" && (car.isHeli || car.isBoat || car.wreck)) return "vehicle";
  if (player.pos.y > 60 && session.mode === "foot") return "inside";   // (the robbery interiors and the like are up there)
  const d = DEFS.mugging;
  if (d && cantStart({ ...d, needs: "", canStart: null })) return "busy";
  return "";
}
// start one now (kind or a weighted pick), near (x, z) or near me. Returns the event or null
export function spawnEvent(kind, at, rnd = Math.random) {
  if (!NEWMAP) return null;
  if (!kind) {
    const tot = EVENT_KINDS.reduce((s, k) => s + STREET_EVENTS[k].w, 0);
    let r = rnd() * tot;
    kind = EVENT_KINDS.find((k) => (r -= STREET_EVENTS[k].w) < 0) || EVENT_KINDS[0];
  }
  if (!DEFS[kind]) return null;
  const f = at ? { x: at[0], z: at[1] } : focus(), seed = 1 + ((rnd() * 2147483645) | 0);
  const s = curbSpot(rng(seed), f.x, f.z, SE.dist[0], SE.dist[1]);
  if (!s) return null;
  for (const k of EVENT_KINDS) if (LIVE[k] && !LIVE[k].remote) show(k, null);
  const ev = { kind, ...s, seed, born: Date.now() / 1000, t: 0, remote: null, used: false };
  show(kind, ev);
  SE_STATE.spawned++; SE_STATE.last = kind;
  const E = STREET_EVENTS[kind];
  flash(`STREET EVENT · ${E.text.toUpperCase()} · ${Math.round(dist(focus(), s.x, s.z))} m · STEP IN WITH E`, SE.col, 3);
  return ev;
}
export function clearEvents() { for (const k of EVENT_KINDS) show(k, null); beacon(null); }

// ---------------------------------------------------------------- the runs
// the scene's numbers (the same for everyone in it): the event's seed
function setupRun(kind, ctx) {
  const D = ctx.data, P = ctx.params || {};
  D.kind = kind; D.ev = { x: P.x, z: P.z, h: P.h, rx: P.rx, rz: P.rz, rh: P.rh };
  D.rnd = rng(P.seed || ctx.seed || 1);
  D.st = "fight"; D.won = 0; D.lost = 0; D.outT = 0; D.grab = 0; D.seen = 0; D.used = ended.has(P.seed);
  const ev = LIVE[kind];
  if (ev) ev.used = true;
  if (kind === "van") {   // the crashed van, in everyone's game (a wreck you can't drive, solid, smoking)
    const T = TTYPES.find((t) => t.name === "van") || TTYPES[0];
    const v = D.van = buildFromTraffic(T, 0x4f5a60);
    v.kind = "armored"; v.origin = "mission"; v.noEnter = true; v.motorHold = true; v.mission = true;
    placeCar(v, P.rx, P.rz, P.rh + 0.5);
    v.group.rotation.z = 0.12;
  }
  if (ctx.owner && (kind === "mugging" || kind === "shootout" || kind === "van")) {
    D.arena = makeArena(P.x, P.z, SE.arena);
    D.S = newSquad({ arena: D.arena, targets: () => playerTargets(ctx, !ctx.done) });
  }
  flash(STREET_EVENTS[kind].name, SE.col, 2);
}
function onGo(kind, ctx) {
  const D = ctx.data, P = D.ev, n = ctx.members.length;
  if (D.used) return;
  if (D.S) {
    const ring = (count, r, k0, look, h) => {
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2 + D.rnd() * 0.6, x = P.x + Math.sin(a) * r, z = P.z + Math.cos(a) * r;
        spawnEnemy(D.S, typeof k0 === "function" ? k0(i) : k0, openDry(x, z, 0.4) ? x : P.x, openDry(x, z, 0.4) ? z : P.z, { look, h: a + Math.PI });
      }
    };
    if (kind === "mugging") ring(n > 1 ? 2 : 1, 3, "thug", SE.look);
    else if (kind === "shootout") ring(Math.min(7, 4 + n - 1), 6, (i) => (i % 3 === 2 ? "thug" : "gunman"), SE.look);
    else if (kind === "van") {
      const b = D.van ? { x: D.van.pos.x, z: D.van.pos.z } : P;
      for (let i = 0; i < Math.min(5, 2 + n - 1); i++) {
        const a = D.rnd() * Math.PI * 2, x = b.x + Math.sin(a) * 5, z = b.z + Math.cos(a) * 5;
        spawnEnemy(D.S, "gunman", openDry(x, z, 0.4) ? x : P.x, openDry(x, z, 0.4) ? z : P.z, { look: SE.guardLook, h: a });
      }
    }
    D.n0 = D.S.peds.length;
    D.S.T = D.S.targets();   // (the ped loop may step them before the squad's first tick; they stand still until it)
  }
  if (kind === "carjack" || kind === "chase") {   // the car pulls away from the curb
    const [type, hp] = kind === "carjack" ? SE.thief : SE.suspect;
    const v = D.sus = buildFromTraffic(TTYPES.find((t) => t.name === type) || TTYPES[0], kind === "carjack" ? 0x7a2f2f : 0x1b1d22);
    v.mission = true; v.kind = "suspect"; v.health = hp; v.ai = aiOf();
    placeCar(v, P.rx, P.rz, P.rh);
    D.inp = { f: false, b: false, hb: false, steer: 0, nitro: false }; D.stop = { f: false, b: true, hb: true, steer: 0, nitro: false };
    newTarget(D, v);
    if (kind === "chase") {   // a cruiser on its tail, lights on (it only follows: the police stay out of it)
      const T = TTYPES[0], c = D.cop = buildFromTraffic(T, 0x15171c);
      c.kind = "evcop"; c.name = "Police Cruiser"; c.mission = true; c.noEnter = true; c.siren = true; c.ai = aiOf();
      placeCar(c, P.rx - Math.sin(P.rh) * 14, P.rz - Math.cos(P.rh) * 14, P.rh);
      D.cinp = { f: false, b: false, hb: false, steer: 0, nitro: false };
    }
  }
  if (kind === "rare") {   // the car at the curb, and where it goes
    const T = TTYPES.find((t) => t.name === "super") || TTYPES[0];
    const v = D.rare = buildFromTraffic(T, 0xd8a400);
    v.mission = true; v.name = "Rare " + (v.name || "car");
    placeCar(v, P.rx, P.rz, P.rh);
    D.drop = curbSpot(D.rnd, P.x, P.z, SE.drop[0], SE.drop[1]);
    D.st = "deliver";
  }
}
function newTarget(D, v) {   // a junction far from you, for the car to run to
  const f = focus();
  let best = null, bd = -1;
  for (let k = 0; k < 10 && NET.nodes.length; k++) {
    const n = NET.nodes[(D.rnd() * NET.nodes.length) | 0];
    if (wetStep(n.x, n.z)) continue;
    const d = Math.hypot(n.x - f.x, n.z - f.z) + Math.hypot(n.x - v.pos.x, n.z - v.pos.z) * 0.3;
    if (d > bd) { bd = d; best = n; }
  }
  if (best) { v.ai.target.set(best.x, 0, best.z); v.ai.wp = v.ai.route = null; }
}
// the host's fight (mugging, shootout, van): enemies, then (the van) the cash
function hostFight(dt, ctx) {
  const D = ctx.data, S = D.S;
  if (!S || D.st === "won" || D.lost) return;
  tickSquad(S, dt);
  S.frozen = false;
  const left = livingEnemies(S);
  if (D.st === "fight" && left === 0 && D.n0 > 0) {
    if (D.kind === "van") { D.st = "grab"; flash("GUARDS DOWN · TAKE THE CASH FROM THE BACK OF THE VAN", SE.col, 2.4); }
    else D.st = "won";
  }
  if (D.st === "grab" && D.van) {
    const s = Math.sin(D.van.heading), c = Math.cos(D.van.heading), r = D.van.halfL + 0.9, bx = D.van.pos.x - s * r, bz = D.van.pos.z - c * r;
    const at = (S.T || []).some((t) => t.alive && t.foot && Math.hypot(t.x - bx, t.z - bz) < SE.grabR);
    D.grab = at ? D.grab + dt : Math.max(0, D.grab - dt * 0.5);
    if (D.grab >= SE.grabSec) D.st = "won";
  }
}
function shared(ctx) {   // { st, l, g, v, x } from the host (mine, or theirs)
  const D = ctx.data;
  if (ctx.owner) return { st: D.st, l: D.S ? livingEnemies(D.S) : 0, g: D.grab, v: D.st === "won" ? 1 : 0, x: D.lost };
  const h = ctx.host();
  return h && h.d ? { ...h.d, age: h.age } : null;
}
function stepRun(dt, ctx) {
  const D = ctx.data, k = D.kind, E = STREET_EVENTS[k], f = focus(), P = D.ev;
  if (D.used) { ctx.lose("THE EVENT IS OVER"); return; }
  if (D.won || D.lost) return;
  const win = (text) => { D.won = 1; ctx.setScore(E.pay); ctx.finish(E.pay); flash(`${text} · ${usd(E.pay)}`, "#9fe870", 2.4); };
  const tl = Number.isFinite(ctx.left) ? `${actFmt(Math.max(0, ctx.left))} left · ` : "";
  if (D.S || k === "mugging" || k === "shootout" || k === "van") {
    const sh = shared(ctx);
    if (!sh) { ctx.hud("waiting for the host"); return; }
    if (!ctx.owner && sh.age > 3.5 && ctx.t > 4) { ctx.lose("HOST LEFT"); return; }
    if (sh.v) { win(k === "van" ? "CASH TAKEN" : k === "mugging" ? "MUGGER DOWN" : "SHOOTOUT OVER"); return; }
    sevObj(ctx, sh);   // 40.6
    const off = dist(f, P.x, P.z) > SE.outR;
    D.outT = off ? D.outT + dt : 0;
    if (D.outT > SE.outT) { ctx.lose("LEFT THE SCENE"); return; }
    const what = sh.st === "grab" ? `<b>TAKE THE CASH</b> · stand at the van's back doors ${Math.round(Math.min(1, (sh.g || 0) / SE.grabSec) * 100)}%`
      : `<b>${k === "mugging" ? "STOP THE MUGGER" : k === "van" ? "TAKE OUT THE GUARDS" : "WIN THE SHOOTOUT"}</b> · ${sh.l} left`;
    ctx.hud(`${tl}${E.name.toLowerCase()} · pays ${usd(E.pay)}<br>${what}${off ? ` · <b style="color:#ff6b5c">BACK TO THE SCENE ${Math.ceil(SE.outT - D.outT)}s</b>` : ""}`);
    return;
  }
  if (k === "carjack" || k === "chase") {
    const v = D.sus;
    if (!v || !vehicles.includes(v)) { ctx.lose("IT GOT AWAY"); return; }
    const d = dist(f, v.pos.x, v.pos.z);
    if (d < SE.spotR) D.seen = 1;
    if (v.wreck || v.health <= SE.downAt || car === v) { v.motorInput = D.stop; win(k === "chase" ? "SUSPECT STOPPED" : "THIEF STOPPED"); return; }
    if (D.seen && d > SE.escapeR) { ctx.lose("IT GOT AWAY"); return; }
    if (dist(v.pos, v.ai.target.x, v.ai.target.z) < 45) newTarget(D, v);
    const i = serviceInput(v, dt);
    D.inp.f = i.f; D.inp.b = i.b; D.inp.hb = i.hb; D.inp.steer = i.steer; D.inp.nitro = false;
    v.motorInput = D.inp;
    if (D.cop && vehicles.includes(D.cop) && !D.cop.wreck) {   // the cruiser follows (its route redone every couple of seconds)
      D.copT = (D.copT || 0) - dt;
      if (D.copT <= 0) { D.copT = 2; D.cop.ai.target.set(v.pos.x, 0, v.pos.z); D.cop.ai.wp = D.cop.ai.route = null; }
      const c = serviceInput(D.cop, dt);
      D.cinp.f = c.f; D.cinp.b = c.b; D.cinp.hb = c.hb; D.cinp.steer = c.steer;
      D.cop.motorInput = D.cinp;
    }
    beacon(v.pos);
    sevObj(ctx, null);   // 40.6
    ctx.hud(`${tl}${E.name.toLowerCase()} · pays ${usd(E.pay)}<br><b>${D.seen ? (k === "chase" ? "TAKE THE SUSPECT DOWN" : "STOP THE THIEF") : "FIND THE CAR"}</b> · ${Math.round(d)} m · damage ${Math.round(100 - v.health)}% (stopped at ${100 - SE.downAt}%)`);
    return;
  }
  if (k === "rare") {
    const v = D.rare, Q = D.drop;
    if (!v || !vehicles.includes(v) || v.wreck) { ctx.lose("THE CAR IS WRECKED"); return; }
    if (!Q) { ctx.lose("NOWHERE TO TAKE IT"); return; }
    const inIt = session.mode === "drive" && car === v, d = dist(v.pos, Q.rx, Q.rz);
    beacon(inIt ? { x: Q.rx, z: Q.rz } : v.pos);
    if (inIt && d < SE.dropR && Math.hypot(v.vel.x, v.vel.z) < SE.stopSpeed) { win("DELIVERED"); return; }
    sevObj(ctx, null);   // 40.6
    ctx.hud(`${tl}${E.name.toLowerCase()} · pays ${usd(E.pay)}<br><b>${inIt ? "DELIVER IT" : "GET IN THE CAR"}</b> · ${Math.round(inIt ? d : dist(f, v.pos.x, v.pos.z))} m · don't wreck it`);
  }
}
// 40.6: the tracker's steps for each event: get to the scene, the fight (enemies down as progress, the ones still up
// marked), the van's cash; the car events: find the car, then stop it (damage as progress); the rare car: get in,
// deliver it. The targets follow the scene, the car, the drop-off.
const SEV_NEAR = 30;
function sevSteps(k, ctx) {
  const D = ctx && ctx.data, scene = () => (D && D.ev && Number.isFinite(D.ev.x) ? [D.ev.x, D.ev.z] : null);
  const carAt = (key) => () => { const v = D && D[key]; return v ? [v.pos.x, v.pos.z] : null; };
  const vanBack = () => { const v = D && D.van; if (!v) return scene(); const r = v.halfL + 0.9; return [v.pos.x - Math.sin(v.heading) * r, v.pos.z - Math.cos(v.heading) * r]; };
  if (k === "mugging") return [{ id: "go", text: "Get to the mugging", at: scene }, { id: "fight", text: "Take the mugger down", kind: "kill", at: scene }];
  if (k === "shootout") return [{ id: "go", text: "Get to the shootout", at: scene }, { id: "fight", text: "Take out both crews", kind: "kill", at: scene }];
  if (k === "van") return [{ id: "go", text: "Get to the crashed van", at: scene }, { id: "fight", text: "Take out the guards", kind: "kill", at: scene },
    { id: "grab", text: "Grab the cash from the back doors", kind: "hold", at: vanBack }];
  if (k === "carjack") return [{ id: "find", text: "Find the stolen car", at: carAt("sus") }, { id: "stop", text: "Ram or shoot it until it stops", kind: "kill", at: carAt("sus") }];
  if (k === "chase") return [{ id: "find", text: "Find the suspect's car", at: carAt("sus") }, { id: "stop", text: "Ram or shoot it until it stops", kind: "kill", at: carAt("sus") }];
  return [{ id: "get", text: "Get in the rare car", kind: "steal", at: carAt("rare") },
    { id: "drop", text: "Deliver it to the buyer", kind: "deliver", at: () => (D && D.drop ? [D.drop.rx, D.drop.rz] : null) }];
}
function sevObj(ctx, sh) {
  const D = ctx.data, k = D.kind, T = objRun(ctx, ACT(k)), f = focus(), P = D.ev;
  if (!T.on || D.won || D.lost) return;
  if (sh) {   // the fights
    if (dist(f, P.x, P.z) < SEV_NEAR || (sh.l || 0) < (D.oMax || 0) || sh.st === "grab") D.oNear = 1;
    D.oMax = Math.max(D.oMax || 0, sh.l || 0);
    T.step(sh.st === "grab" ? 2 : D.oNear ? 1 : 0);
    if (sh.st === "grab") T.progress(Math.round(Math.min(1, (sh.g || 0) / SE.grabSec) * 100), 100);
    else if (D.oNear) T.progress(D.oMax - (sh.l || 0), D.oMax);
    const fm = foeMarks(D, ctx.owner ? D.S : null, ctx.owner ? null : sh.e, 12, "");
    T.marks(sh.st === "grab" ? "" : fm.key, () => (sh.st === "grab" ? [] : fm.list));
    return;
  }
  if (k === "carjack" || k === "chase") {
    const v = D.sus, hp0 = (k === "carjack" ? SE.thief : SE.suspect)[1];
    T.step(D.seen ? 1 : 0);
    if (D.seen && v) T.progress(Math.round(hp0 - Math.max(SE.downAt, v.health)), hp0 - SE.downAt);
    T.marks(v ? "s" : "", () => (v ? [{ at: () => [v.pos.x, v.pos.z], kind: "target", label: k === "chase" ? "SUSPECT" : "THIEF" }] : []));
  } else if (k === "rare") {
    const inIt = session.mode === "drive" && car === D.rare;
    if (inIt) D.oIn = 1;
    T.step(D.oIn ? 1 : 0);
    T.target(D.oIn && !inIt ? "car" : "", D.oIn && !inIt ? () => (D.rare ? [D.rare.pos.x, D.rare.pos.z] : null) : null);   // got out: back to the car
    T.marks(D.drop ? "d" : "", () => (D.drop ? [{ at: [D.drop.rx, D.drop.rz], kind: "dropoff", label: "BUYER" }] : []));
  }
}
function tidy(ctx) {
  const D = ctx.data;
  if (D.S) { endSquad(D.S); D.S = null; }
  clearHostEnemies();
  for (const k of ["van", "sus", "cop"]) if (D[k]) { dropCar(D[k]); D[k] = null; }
  if (D.rare) {   // delivered: the buyer takes it; otherwise it's left where it is (a car like any other)
    if (D.won) dropCar(D.rare);
    else { D.rare.mission = false; }
    D.rare = null;
  }
  beacon(null);
  if (ctx.params && ctx.params.seed) ended.add(ctx.params.seed);
  const ev = D.kind && LIVE[D.kind];
  if (ev && ev.used) {
    if (!ev.remote) SE_STATE.wait = Math.max(SE_STATE.wait, nextWait());   // (the next one comes along a few minutes later)
    show(D.kind, null);
  }
}
const nextWait = () => SE.every[0] + Math.random() * (SE.every[1] - SE.every[0]);
const RULES = {
  mugging: ["Someone's being mugged. Take the mugger down: fists or a gun.", "Pays $300 once (signed in)."],
  shootout: ["Two crews are shooting it out. Take them all down.", "Pays $2,000 once each (signed in). Stay near the scene."],
  van: ["An armored van crashed and its guards are holding it. Take them out,", "then stand at the back doors to grab the cash. Pays $3,000 once each (signed in)."],
  carjack: ["Someone's car is being stolen. Stop the thief: ram it or shoot it until it's disabled.", "Pays $800 (signed in). Let it get 320 m away and it's gone."],
  chase: ["The police are after a suspect. Help: ram or shoot the car until it's disabled.", "Pays $1,500 (signed in). The police stay out of your way."],
  rare: ["A collector's car is parked here. Get in and deliver it to the spot on the map.", "Stop there in it. Wreck it and it's off. Pays $2,500 (signed in)."],
};

// ---------------------------------------------------------------- registering
let registered = false;
export function registerStreetEvents() {
  if (registered) return;
  registered = true;
  if (!NEWMAP) return;
  for (const k of EVENT_KINDS) {
    const E = STREET_EVENTS[k], car1 = E.max === 1;
    const d = DEFS[k] = registerActivity({
      id: ACT(k), place: OFF, name: E.name, col: SE.col, min: 1, max: E.max, solo: true,
      needs: k === "carjack" || k === "chase" ? "car" : k === "rare" ? "foot" : "",
      blurb: `${E.text}. Step in for ${usd(E.pay)}.`,
      objectives: (ctx) => sevSteps(k, ctx),
      noPolice: true, noCheats: true, noWeapons: false, noPvp: true, restore: false,
      duration: SE.dur[k], scoreLabel: "PAY", lowWins: false,
      rules: () => RULES[k],
      // the host's event: its spot and seed go to friends with the lobby (ao[6]), so they build the same scene
      settings: () => { const ev = LIVE[k]; return ev ? { x: ev.x, z: ev.z, h: ev.h, rx: ev.rx, rz: ev.rz, rh: ev.rh, seed: ev.seed } : {}; },
      configure: (action) => { if (action === "use") openActivity(d); },   // E in the circle steps in (activity.js actKey)
      settingLabel: (K) => `${K("use")} — STEP IN${car1 ? "" : " · FRIENDS CAN JOIN"}`,
      canStart: () => (!LIVE[k] ? "THE EVENT IS OVER" : onJob() ? "FINISH YOUR JOB FIRST" : ""),
      setup: (ctx) => setupRun(k, ctx),
      onGo: (ctx) => onGo(k, ctx),
      step: (dt, ctx) => stepRun(dt, ctx),
      hostNet(ctx) {
        const D = ctx.data;
        if (!D.S) return null;
        return { st: D.st, l: livingEnemies(D.S), g: Math.round(D.grab * 10) / 10, v: D.st === "won" ? 1 : 0, x: D.lost ? 1 : 0, e: squadNet(D.S) };
      },
      onDirect(m) { if (m.k === "mg") mgHurt(m); },
      result: (ctx) => ctx.done === 1 && !!ctx.data.won,
      winText: E.name + " · DONE",
      resultSummary: (ctx) => (ctx.data.won ? `${usd(E.pay)}${serverMoney() ? "" : " (no pay as a guest)"}` : ""),
      onEnd(ctx, res) {
        const D = ctx.data;
        if (res && res.won && D.won && !D.used) {   // each player in it asks for the event's prize, once; the server pays it
          D.paying = payRun(eventKind(k), ctx.sid).then((r) => { if (r && r.ok) missions.refresh().catch(() => {}); return r; });   // (a daily may be done)
        }
        tidy(ctx);
      },
      cleanup(ctx) { tidy(ctx); },
    });
  }
  // every frame: the host's fights, my event's beacon and timer, a friend's open event
  onActivityTick((dt, now, myDef, myPhase) => {
    const c = actCur();
    if (c && c.ctx && Object.values(DEFS).includes(c.def) && c.ctx.owner && myPhase === "run") hostFight(dt, c.ctx);
    tickWorld(dt);
  });
  onActivityNetTick((dt) => {   // a member: the host's enemies, drawn and shootable
    const c = actCur(), ctx = c && c.ctx;
    const ours = c && Object.values(DEFS).includes(c.def);
    const member = ours && (c.phase === "count" || c.phase === "run") && ctx && !ctx.owner;
    if (!member) { if (ours && hostRigCount()) clearHostEnemies(); return; }
    const h = ctx.host();
    if (h && h.d && h.d.e) showHostEnemies(h.d.e, h.p);
    stepHostEnemies(dt);
  });
  // 38.6 dailies: a status that shows one done and not yet paid asks the server to pay it (once per status; the server
  // counts and pays, the browser only asks), and a newly paid one flashes. (Off in the headless checks: SE.claim.)
  let paidSeen = null, claiming = false;
  missions.onChange(() => {
    const dl = (missions.status() || {}).daily;
    if (!dl || !dl.list) return;
    if (SE.claim && !claiming && serverMoney() && dl.list.some((x) => x.done && !x.paid && !x.held)) {
      claiming = true;
      missions.claimDaily().catch(() => {}).finally(() => { claiming = false; });
    }
    const now = new Set(dl.list.filter((x) => x.paid).map((x) => dl.day + ":" + x.id));
    if (paidSeen) for (const x of dl.list) if (x.paid && !paidSeen.has(dl.day + ":" + x.id)) flash(`DAILY DONE · ${x.text.toUpperCase()} · +${usd(x.reward)}`, "#9fe870", 3);
    paidSeen = now;
  });
  SE_STATE.wait = SE.first;
}
// the free-roam side: a friend's open event shows here too; my event fades; the next one comes along
function tickWorld(dt) {
  const c = actCur();
  // a friend opened one: show it at their spot, so walking in joins (activity.js)
  const sh = sharedActivity();
  for (const k of EVENT_KINDS) {
    const ev = LIVE[k];
    const theirs = sh && sh.def === DEFS[k] && sh.ao[2] === 0 && sh.ao[6] && Number.isFinite(sh.ao[6].x) ? sh : null;
    if (theirs && (!ev || ev.remote !== theirs.ao[0]) && !(c && c.def === DEFS[k])) {
      const P = theirs.ao[6];
      show(k, { kind: k, x: P.x, z: P.z, h: P.h, rx: P.rx, rz: P.rz, rh: P.rh, seed: P.seed, born: 0, t: 0, remote: theirs.ao[0], used: false });
    } else if (ev && ev.remote && !theirs && !(c && c.def === DEFS[k])) show(k, null);
  }
  const k = mine(), ev = k && LIVE[k];
  if (ev) {
    const inIt = c && c.def === DEFS[k];
    if (!inIt) {
      ev.t += dt;
      const d = dist(focus(), ev.x, ev.z);
      beacon(d < SE.farR ? ev : null);
      if (ev.used || ev.t > SE.life || d > SE.farR) { show(k, null); beacon(null); SE_STATE.faded++; SE_STATE.wait = nextWait(); }
    }
    return;
  }
  if (!SE.auto || whyNot()) return;
  SE_STATE.wait -= dt;
  if (SE_STATE.wait > 0) return;
  SE_STATE.wait = nextWait();
  spawnEvent();
}
export const __test = { LIVE, DEFS, ended, shared, tickWorld, show };

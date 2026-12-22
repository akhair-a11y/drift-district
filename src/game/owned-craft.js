/*
  Online plan 35.6 (A-owncraft, from co-op R66): boats and helicopters you own, the cars' rules scoped small
  (PLAN.md "Cars you own"; the server is worker/vehicles.js registerCraft / craftOut / callCraft, routes /api/craft/*).

  - One shared marina and one shared helipad (DESKS below, new map only). Each has a desk on foot (a ring and a sign):
      MARINA OFFICE   on the quay in front of Marina Bay's harbour office; your boats come out in the water beside it
      HELIPAD DESK    at the west edge of the main helipads' apron; your helicopters come out on open ground next to it
  - Registering: bring one of the public boats (the docks' Bayrunner, Sea Viper or Harbor Queen; not the Coast Patrol
    launch) into the water by the marina, stopped, or land one of the helipads' helicopters by the desk, and press E.
    The fee is the cars' (15% of the value, min $1,000; craft-values.js), paid Bank first. Up to 3 of each kind; no
    plates, no garage slot. You step out, the public one goes back to its dock / pad and yours is waiting at the
    berth / pad: it's yours and out.
  - The desk's list (E on foot): Take out (at the berth / pad here), Bring it here (one that's out), Claim insurance
    (destroyed: 2% of the value, $500-$5,000, as cars).
  - Calling: on foot at any dock's berth or any helipad (not a roof), E — CALL YOUR BOAT / HELICOPTER HERE. Nothing
    drives or flies there: it appears at the nearest free berth / pad spot that you can't see (else the nearest), the
    one out is moved there. One call a minute per kind (the server keeps the cooldown).
  - One boat and one helicopter out at a time (beside your car). They go home exactly as cars do: destroyed (the
    claim), nobody near for 10 minutes, no word for 3 minutes, signing out or closing the tab. Busted with one out:
    it goes back to its berth / pad (no impound). Locked to you online like your car (25-passengers.js via
    owned-cars.js ownedRefuse).
  - Guests: nothing changes. No desks, no prompts, no API call.
  Hooks: stepOwnedCraft, craftDriveHint, craftKey, craftGpsPlaces (car-register.js), the on-foot hint and the lock
  through owned-cars.js ownedHooks. Gate: check:ownedcraft.
*/
import * as THREE from "three";
import { net, scene } from "./00-scene.js";
import { nearColliders } from "./01-city-layout.js";
import { landHeightAt } from "./02-city-build.js";
import { HELIPADS, attachHeadlights, buildHeli, car, disposeVehicle, ownCar, set_car, vehicles } from "./04-vehicles.js";
import { nearestVehicle, player, session, startExit } from "./05-player.js";
import { keys } from "./06-skids-input.js";
import { law } from "./11-wanted.js";
import { flash, lastFate, overlayT } from "./14-law-loop.js";
import { heliToPad } from "./16-onfoot-falls.js";
import { god, set_unlockQuiet } from "./18-combat-core.js";
import { race } from "./26-race-core.js";
import { account, beforeSignOut, onAccount, sessionToken } from "./account.js";
import { actBusy } from "./activity.js";
import { BOATS, BOAT_TYPES, boatHome, buildBoat, clearAt as boatClear } from "./boat.js";
import { BOAT_SPOTS } from "./boat-docks.js";
import { ISLE_BERTHS } from "./isles/isle-world.js";
import { inSight } from "./call-car.js";
import { CRAFT_MAX, craftValue } from "./craft-values.js";
import { refreshEcon } from "./economy.js";
import { floats } from "./float-wheels.js";
import { groundDecal } from "./ground-order.js";
import { NEWMAP } from "./map-mode.js";
import { OWNED, own, ownedBeacon, ownedCall, ownedHooks, ownedNow, refreshCars } from "./owned-cars.js";
import { nearestRoad } from "./road-net.js";
import { wetStep } from "./road-surface.js";
import { terrainAt } from "./terrain.js";
import { WATER_Y } from "./water.js";

// the two desks (probed for dry, level, open ground; check:ownedcraft proves it every run). zone: where a public boat
// / helicopter is registered (stopped, landed); at: where its berth / pad search starts
export const DESKS = {
  marina: { kind: "boat", name: "MARINA OFFICE", desk: { x: 300.5, z: 65 }, zone: { x: 316, z: 70, r: 24 }, at: { x: 311, z: 66 } },
  helipad: { kind: "heli", name: "HELIPAD DESK", desk: { x: -73, z: -106 }, zone: { x: -62, z: -108, r: 22 }, at: { x: -76, z: -108 } },
};
export const CRAFT = { deskR: 3.5, menuR: 6, berthR: 16, padR: 14, hereM: 30, cooldownS: 60, goneS: 25, maxSpdBoat: 2, maxSpdHeli: 1.5 };
const deskOf = (kind) => (kind === "boat" ? DESKS.marina : DESKS.helipad);
const WHAT = { boat: "BOAT", heli: "HELICOPTER" };

export const craftSt = { out: { boat: null, heli: null }, busy: false, menu: null, calls: 0, cool: { boat: 0, heli: 0 }, fate: false, started: false, gone: [], pending: null, lastCar: null, last: null };

const signed = () => account.state === "signed" && !account.guest;
const fmt$ = (n) => "$" + Math.round(n).toLocaleString("en-US");
const kindOfModel = (model) => (String(model).startsWith("boat:") ? "boat" : "heli");
const nameOf = (model) => ((craftValue(model) || {}).name || "craft").toUpperCase();
const mine = (kind) => (own.craft || []).filter((c) => c.kind === kind);
function call(path, body) { craftSt.calls++; return ownedCall(path, body).then((r) => { craftSt.last = r; return r; }); }
const money = () => { try { refreshEcon(); } catch (e) { /* the HUD catches up on its own */ } };

// three.js ids meshes and materials with Math.random: build on a local generator so nothing here shifts the seeded
// Math.random the headless checks replay (as car-register.js buildShops does)
let seed = 0x3561;
function local(fn) {
  const rnd = Math.random;
  Math.random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  try { return fn(); } finally { Math.random = rnd; }
}

/* ---------------- the public boats and helicopters, as reported ---------------- */
const keyChars = "abcdefghijklmnopqrstuvwxyz0123456789";
let keyN = 0;
function newKey(kind) {
  const b = new Uint8Array(15);
  if (globalThis.crypto && globalThis.crypto.getRandomValues) globalThis.crypto.getRandomValues(b);
  else { const t = Date.now() + ++keyN * 7919; for (let i = 0; i < 15; i++) b[i] = (t / (i + 1) + keyN * 31 + i * 17) & 255; }
  let s = kind === "boat" ? "b" : "h";
  for (const x of b) s += keyChars[x % keyChars.length];
  return s;
}
export const isPublicCraft = (v) => !!v && !v.craftId && (v.isBoat ? BOATS.includes(v) && !!v.home && v.boatKind !== "patrol" : v.isHeli ? (HELIPADS || []).some((p) => p.v === v) : false);
export const craftModel = (v) => (v && v.isBoat ? "boat:" + v.boatKind : v && v.isHeli ? "heli" : "");
export function craftReport(v) {
  if (!v.craftKey) { v.craftKey = newKey(v.isBoat ? "boat" : "heli"); v.craftCheat = !!god || !!floats(v); }
  return {
    key: v.craftKey, model: craftModel(v), col: v.col,
    damage: Math.round(Math.max(0, Math.min(100, 100 - (v.wreck ? 0 : v.health)))), wanted: law ? law.stars : 0,
    flags: {
      public: isPublicCraft(v), cheatSpawned: !!v.cheatRacer, stolenWithCheats: !!v.craftCheat, police: v.boatKind === "patrol" || v.kind === "police",
      raceEvent: !!v.racing || !!(race && race.loaner === v), minigame: !!v.pvrCar || actBusy(), mission: !!v.mission,
    },
  };
}

/* ---------------- where they come out: berths in the water, pads on open ground ---------------- */
const blockedAt = (x, z, r, ymax) => nearColliders(x, z, r + 0.5).some((c) => !c.off && (c.y0 || 0) < ymax &&
  Math.hypot(Math.max(c.x0 - x, 0, x - c.x1), Math.max(c.z0 - z, 0, z - c.z1)) < r);
const vehAt = (x, z, r) => vehicles.some((o) => o.group && o.group.parent && Math.hypot(o.pos.x - x, o.pos.z - z) < r + (o.halfL || 2));
const peerAt = (x, z, r) => { if (!net || !net.peers) return false; for (const p of net.peers.values()) { const v = p && p.veh; if (v && v.group && v.group.visible && Math.hypot(v.pos.x - x, v.pos.z - z) < r + (v.halfL || 2)) return true; } return false; };
// a boat of this kind fits at x, z facing h: water deep enough, clear of land, docks and other boats
export function berthOk(kind, x, z, h, skip) {
  const T = BOAT_TYPES[kind] || BOAT_TYPES.motor;
  const probe = { bt: T, pos: { y: WATER_Y } };
  if (terrainAt(x, z) > WATER_Y - T.D - 0.6) return false;
  if (!boatClear(probe, x, z, h) || hullHits(T, x, z, h)) return false;
  const others = vehicles.filter((o) => o !== skip && o.group && o.group.parent);
  return !others.some((o) => Math.hypot(o.pos.x - x, o.pos.z - z) < T.L / 2 + (o.halfL || 2) + 2) && !peerAt(x, z, T.L / 2 + 2);
}
// anything solid at the waterline along the hull (quay walls, dock decks, piles: boat.js pushes a hull out of them)
function hullHits(T, x, z, h) {
  const bot = WATER_Y - T.D, top = WATER_Y + T.top, R = T.B / 2 + 0.9, c = Math.cos(h), s = Math.sin(h);
  for (const lz of [-T.L * 0.45, -T.L * 0.32, 0, T.L * 0.32, T.L * 0.45]) {
    const cx = x + lz * s, cz = z + lz * c;
    for (const col of nearColliders(cx, cz, R + 1)) {
      if (col.off || col.y0 > top || col.h < bot) continue;
      if (Math.hypot(cx - Math.max(col.x0, Math.min(cx, col.x1)), cz - Math.max(col.z0, Math.min(cz, col.z1))) < R) return true;
    }
  }
  return false;
}
// open water ahead of the bow (a boat length and more), so it can drive straight off its berth
function roomAhead(kind, x, z, h) {
  const T = BOAT_TYPES[kind] || BOAT_TYPES.motor, probe = { bt: T, pos: { y: WATER_Y } };
  for (const k of [0.6, 1.2, 1.8]) { const ax = x + Math.sin(h) * T.L * k, az = z + Math.cos(h) * T.L * k; if (terrainAt(ax, az) > WATER_Y - T.D - 0.6 || !boatClear(probe, ax, az, h) || hullHits(T, ax, az, h)) return false; }
  return true;
}
// a helicopter fits at x, z: dry, level, open (the rotor's 5 m and more), off the road, clear of other vehicles
export function padOk(x, z, y, skip) {
  if (wetStep && wetStep(x, z)) return false;
  const g = landHeightAt(x, z, y + 6);
  if (Math.abs(g - y) > 1.5) return false;
  for (let a = 0; a < 8; a++) if (Math.abs(landHeightAt(x + 4.5 * Math.cos(a * Math.PI / 4), z + 4.5 * Math.sin(a * Math.PI / 4), g + 6) - g) > 0.3) return false;
  if (blockedAt(x, z, 6.2, g + 8)) return false;
  const road = nearestRoad(x, z, 12);
  if (road && Math.hypot(road.x - x, road.z - z) < 8) return false;
  const others = vehicles.filter((o) => o !== skip && o.group && o.group.parent);
  return !others.some((o) => Math.hypot(o.pos.x - x, o.pos.z - z) < 7 + (o.isHeli ? 6 : o.halfL || 2)) && !peerAt(x, z, 11);
}
// the spots near an anchor, nearest first (up to 40 m): { x, y, z, h }
export function spotsNear(kind, at, skip, max = 6) {
  const out = [], y0 = at.y != null ? at.y : landHeightAt(at.x, at.z, 50);
  const hs = kind === "boat" ? [at.h ?? 0, (at.h ?? 0) + Math.PI / 2, (at.h ?? 0) + Math.PI, (at.h ?? 0) - Math.PI / 2] : [0];
  for (let r = 0; r <= 40 && out.length < max; r += 2) {
    const n = r === 0 ? 1 : Math.max(8, Math.round(r * 1.2));
    for (let i = 0; i < n && out.length < max; i++) {
      const a = (i / n) * Math.PI * 2, x = at.x + Math.cos(a) * r, z = at.z + Math.sin(a) * r;
      if (out.some((p) => Math.hypot(p.x - x, p.z - z) < 8)) continue;
      if (kind === "boat") { const h = hs.find((hh) => berthOk(at.kind || "motor", x, z, hh, skip) && roomAhead(at.kind || "motor", x, z, hh)); if (h != null) out.push({ x, y: WATER_Y, z, h }); }
      else if (padOk(x, z, y0, skip)) out.push({ x, y: landHeightAt(x, z, y0 + 6), z, h: Math.atan2(at.x - x, at.z - z) || 0 });
    }
  }
  return out;
}
// where it comes out: the nearest free spot by `at` that you can't see, else the nearest free one
export function pickSpot(kind, boatKind, at, skip) {
  const list = spotsNear(kind, { ...at, kind: boatKind }, skip, 10);
  return list.find((p) => !inSight(p.x, p.z)) || list[0] || null;
}
// the call anchors: every dock berth (boat-docks.js BOAT_SPOTS, not the Coast Patrol's, and the islands' isle-world.js
// ISLE_BERTHS: Coral Key's landing, the villa's dock) and every helipad on the ground
export function callAnchors(kind) {
  if (!NEWMAP) return [];
  if (kind === "boat") return [...BOAT_SPOTS.filter((s) => s.kind !== "patrol"), ...ISLE_BERTHS].map((s) => ({ x: s.x, z: s.z, h: s.h, r: CRAFT.berthR }));   // (41.6: and Coral Key's landing)
  return (HELIPADS || []).filter((p) => !p.roof).map((p) => ({ x: p.x, z: p.z, y: p.y || 0, h: 0, r: CRAFT.padR }));
}

/* ---------------- one out, in the world ---------------- */
export function spawnCraft(info, spot) {
  const model = info.model, kind = kindOfModel(model), col = info.look && info.look.col;
  const v = local(() => (kind === "boat" ? buildBoat(model.slice(5), col || undefined) : buildHeli(col || 0x1b2a4a)));
  v.origin = "owned";
  placeAt(v, spot);
  return v;
}
function placeAt(v, s) {
  v.vel.set(0, 0, 0); v.heading = s.h || 0; v.spool = 0; v.pitch = 0; v.roll = 0; v.yawV = 0;
  if (v.isBoat) { v.pos.set(s.x, WATER_Y, s.z); if (v.waterMask) v.waterMask.visible = true; }
  else { v.pos.set(s.x, s.y != null ? s.y : landHeightAt(s.x, s.z, 50), s.z); v.vy = 0; v.airborne = false; }
  if (v.body) v.body.rotation.set(0, 0, 0);
  v.group.position.copy(v.pos); v.group.rotation.y = v.heading;
}
export function adoptCraft(v, info) {
  const kind = kindOfModel(info.model), o = craftSt.out[kind];
  if (o && o.v !== v) dropCraft(kind, true);
  v.craftId = info.id; v.ownedTrip = info.trip; v.stored = true;
  craftSt.out[kind] = { id: info.id, trip: info.trip, kind, model: info.model, v, lastNear: ownedNow(), pingAt: ownedNow() };
  return v;
}
// it stops being yours out here; remove = take it off the water / pad (never from under you)
export function dropCraft(kind, remove) {
  const o = craftSt.out[kind];
  if (!o) return;
  craftSt.out[kind] = null;
  const v = o.v;
  v.craftId = null; v.stored = false;
  if (vehicles.indexOf(v) < 0) return;
  if (!remove) { craftSt.gone.push({ v, t: 0 }); return; }   // a wreck burns on, then goes
  if (v === car) {
    if (session.mode !== "foot") { craftSt.gone.push({ v, t: 0 }); return; }
    set_car(ownCar); attachHeadlights(ownCar);
  }
  disposeVehicle(v);
}
function report(kind, what) {
  const o = craftSt.out[kind];
  if (!o) return Promise.resolve(null);
  dropCraft(kind, what !== "destroyed");
  return call("/api/car/event", { id: o.id, trip: o.trip, kind: what }).then((r) => {
    if (r.ok && what === "destroyed") flash(`YOUR ${nameOf(o.model)} WAS DESTROYED · CLAIM THE INSURANCE (${fmt$(r.due)}) AT THE ${deskOf(kind).name}`, "#ffb08a", 4);
    if (r.ok && what === "arrested") flash(`YOUR ${nameOf(o.model)} WENT BACK TO THE ${kind === "boat" ? "MARINA" : "HELIPAD"}`, "#9fe8ff", 3);
    refreshCars();
    return r;
  });
}
function ping(kind, near) {
  const o = craftSt.out[kind];
  if (!o) return Promise.resolve(null);
  o.pingAt = ownedNow();
  return call("/api/car/ping", { id: o.id, trip: o.trip, near: !!near }).then((r) => {
    if (craftSt.out[kind] !== o) return r;
    if (r.home) { dropCraft(kind, true); if (r.ok) flash(`YOUR ${nameOf(o.model)} WENT BACK TO THE ${kind === "boat" ? "MARINA" : "HELIPAD"}`, "#9fe8ff", 3); refreshCars(); }
    return r;
  });
}

/* ---------------- per frame (car-register.js stepCarRegister) ---------------- */
export function stepOwnedCraft(dt) {
  if (!NEWMAP) return;
  if (!craftSt.started) startOwnedCraft();
  // a released wreck burns on for a while, then goes (once you're out of it and it's out of sight)
  for (let i = craftSt.gone.length - 1; i >= 0; i--) {
    const g = craftSt.gone[i];
    g.t += dt;
    if (vehicles.indexOf(g.v) < 0) { craftSt.gone.splice(i, 1); continue; }
    if (g.t < CRAFT.goneS || (g.v === car && session.mode !== "foot") || inSight(g.v.pos.x, g.v.pos.z)) continue;
    craftSt.gone.splice(i, 1);
    if (g.v === car) { set_car(ownCar); attachHeadlights(ownCar); }
    disposeVehicle(g.v);
  }
  if (built) for (const D of Object.values(DESKS)) if (D.ring) D.ring.visible = D.sign.visible = signed();
  if (!signed()) { dropCraft("boat", false); dropCraft("heli", false); if (craftSt.menu) closeCraftMenu(); craftSt.pending = null; return; }
  // a new key each time you take a public boat or helicopter (one registration per take)
  if (session.mode === "drive" && car && car !== craftSt.lastCar) { craftSt.lastCar = car; if (isPublicCraft(car)) { car.craftKey = newKey(car.isBoat ? "boat" : "heli"); car.craftCheat = !!god || !!floats(car); } }
  else if (session.mode !== "drive") craftSt.lastCar = null;
  // just registered: once you're out, the public one goes back and yours waits at the berth / pad
  const P = craftSt.pending;
  if (P && session.mode === "foot") {
    craftSt.pending = null;
    if (P.v.isBoat) boatHome(P.v); else heliToPad(P.v);
    const spot = pickSpot(P.kind, P.info.model.slice(5), deskOf(P.kind).at) || deskOf(P.kind).at;
    adoptCraft(spawnCraft(P.info, spot), P.info);
  }
  // busted with one out: it goes back to its berth / pad
  if (overlayT > 0 && lastFate === "busted") { if (!craftSt.fate) { craftSt.fate = true; for (const k of ["boat", "heli"]) if (craftSt.out[k]) report(k, "arrested"); } }
  else if (!(overlayT > 0)) craftSt.fate = false;
  const t = ownedNow();
  for (const kind of ["boat", "heli"]) {
    const o = craftSt.out[kind];
    if (!o) continue;
    const v = o.v;
    if (vehicles.indexOf(v) < 0) report(kind, "home");   // taken off the water / pad by something else
    else if (v.wreck) report(kind, "destroyed");
    else {
      const near = (v === car && session.mode !== "foot") || Math.hypot(player.pos.x - v.pos.x, player.pos.z - v.pos.z) < OWNED.nearM;
      if (near) o.lastNear = t;
      const away = t - o.lastNear >= OWNED.abandonMs;
      if (t - o.pingAt >= OWNED.pingS * 1000 || (away && t - o.pingAt >= 5000)) ping(kind, near);
    }
  }
  if (craftSt.menu) {
    for (const k in keys) keys[k] = false;   // you stand still while the list is open
    const d = craftSt.menu.D.desk;
    if (session.mode !== "foot" || Math.hypot(player.pos.x - d.x, player.pos.z - d.z) > CRAFT.menuR) closeCraftMenu();
  }
  buildDesks();
}

/* ---------------- prompts and E ---------------- */
export function nearDesk() {
  if (!NEWMAP || !signed() || session.mode !== "foot") return null;
  for (const D of Object.values(DESKS)) if (Math.hypot(player.pos.x - D.desk.x, player.pos.z - D.desk.z) < CRAFT.deskR) return D;
  return null;
}
// on foot by a berth / pad with one of yours to call there (and nothing to get into right beside you)
export function nearCall() {
  if (!NEWMAP || !signed() || session.mode !== "foot" || nearDesk()) return null;
  if (nearestVehicle(2.8)) return null;   // (the "GET IN" prompt shows there)
  for (const kind of ["boat", "heli"]) {
    if (!mine(kind).some((c) => c.state !== "wrecked")) continue;
    for (const a of callAnchors(kind)) {
      if (Math.hypot(player.pos.x - a.x, player.pos.z - a.z) >= a.r) continue;
      const o = craftSt.out[kind];
      if (o && Math.hypot(o.v.pos.x - a.x, o.v.pos.z - a.z) < CRAFT.hereM) return null;   // it's already here
      return { kind, a };
    }
  }
  return null;
}
// in a public boat / helicopter at the marina / helipad, stopped (landed)
export function atRegister() {
  if (!NEWMAP || session.mode !== "drive" || !car || car.wreck || !(car.isBoat || car.isHeli)) return null;
  const D = car.isBoat ? DESKS.marina : DESKS.helipad;
  if (Math.hypot(car.pos.x - D.zone.x, car.pos.z - D.zone.z) > D.zone.r) return null;
  if (car.vel.length() > (car.isBoat ? CRAFT.maxSpdBoat : CRAFT.maxSpdHeli) || (car.isHeli && car.airborne)) return null;
  return D;
}
export function craftFootHint(kU) {
  const D = nearDesk();
  if (D) {
    if (craftSt.menu) return `${kU} — CLOSE THE ${D.name}`;
    const n = mine(D.kind).length;
    return `${kU} — ${D.name} · YOUR ${WHAT[D.kind]}S (${n}/${CRAFT_MAX})`;
  }
  const c = nearCall();
  if (c) return `${kU} — CALL YOUR ${WHAT[c.kind]} HERE` + (craftSt.cool[c.kind] > ownedNow() ? ` (IN ${Math.ceil((craftSt.cool[c.kind] - ownedNow()) / 1000)} S)` : "");
  return "";
}
export function craftDriveHint(kU) {
  const D = atRegister();
  if (!D) return "";
  if (car.craftId) return "";
  const what = WHAT[D.kind];
  if (!signed()) return `SIGN IN TO REGISTER ${what}S`;
  if (craftSt.busy) return "CHECKING IT OVER…";
  if (craftSt.pending) return "";
  const q = isPublicCraft(car) && craftValue(craftModel(car));
  return `${kU} — REGISTER THIS ${what}` + (q ? ` (${fmt$(q.fee)})` : "");
}
// E (car-register.js regKey): true when the key was used here
export function craftKey() {
  if (!NEWMAP) return false;
  if (session.mode === "drive") {
    const D = atRegister();
    if (!D || car.craftId) return false;
    if (!signed()) { flash(`SIGN IN TO REGISTER ${WHAT[D.kind]}S`, "#ffd38a", 2.5); return true; }
    if (!craftSt.busy && !craftSt.pending) registerCraft(car, D);
    return true;
  }
  if (!signed()) return false;
  const D = nearDesk();
  if (D) { if (craftSt.menu) closeCraftMenu(); else openCraftMenu(D); return true; }
  const c = nearCall();
  if (c) { callCraft(c.kind, null, c.a); return true; }
  return false;
}

/* ---------------- what the buttons do (the check calls these too) ---------------- */
export async function registerCraft(v, D) {
  if (craftSt.busy) return { ok: false, busy: true };
  const token = sessionToken();
  if (!signed() || !token) return { ok: false, skipped: true };
  craftSt.busy = true;
  const r = await call("/api/craft/register", { craft: craftReport(v) });
  craftSt.busy = false;
  if (!r.ok) { flash((r.error || "REFUSED").toUpperCase(), "#ffb08a", 3); return r; }
  v.craftKey = null;
  money();
  flash(`REGISTERED · YOUR ${String(r.name).toUpperCase()} · ${fmt$(r.fee)} · IT'S WAITING AT THE ${D.kind === "boat" ? "BERTH" : "PAD"}`, "#9fe870", 4);
  craftSt.pending = { v, kind: D.kind, info: r.car };
  if (v === car && session.mode === "drive") startExit();
  refreshCars();
  return r;
}
export async function takeOutCraft(id) {
  const c = (own.craft || []).find((x) => x.id === id);
  if (craftSt.busy || !c) return { ok: false, busy: craftSt.busy };
  craftSt.busy = true;
  const r = await call("/api/craft/out", { id });
  craftSt.busy = false;
  if (!r.ok) { flash((r.error || "REFUSED").toUpperCase(), "#ffb08a", 3); renderCraftMenu(); return r; }
  const kind = kindOfModel(r.car.model);
  for (const s of r.sentHome || []) if (craftSt.out[kind] && craftSt.out[kind].id === s) dropCraft(kind, true);
  const D = deskOf(kind), spot = pickSpot(kind, r.car.model.slice(5), D.at) || D.at;
  adoptCraft(spawnCraft(r.car, spot), r.car);
  closeCraftMenu();
  flash(`YOUR ${nameOf(r.car.model)} IS AT THE ${kind === "boat" ? "BERTH" : "PAD"}`, "#9fe870", 3);
  refreshCars();
  return r;
}
// call it to the berth / pad `a` (the nearest anchor, or the desk's when called from its list)
export async function callCraft(kind, id, a) {
  const now = ownedNow();
  if (craftSt.cool[kind] > now) { flash(`CALL AGAIN IN ${Math.ceil((craftSt.cool[kind] - now) / 1000)} S`, "#ffd38a", 2); return { ok: false, code: "cooldown", local: true }; }
  const o = craftSt.out[kind];
  if (o && o.v === car && session.mode !== "foot") { flash("YOU'RE IN IT", "#ffd38a", 2); return { ok: false, local: true }; }
  if (o && Math.hypot(o.v.pos.x - a.x, o.v.pos.z - a.z) < CRAFT.hereM) { flash(`YOUR ${nameOf(o.model)} IS RIGHT HERE`, "#9fe870", 2); return { ok: false, local: true, here: true }; }
  if (craftSt.busy) return { ok: false, busy: true };
  craftSt.busy = true;
  const r = await call("/api/craft/call", { kind, id });
  craftSt.busy = false;
  if (!r.ok) { flash((r.error || "REFUSED").toUpperCase(), "#ffb08a", 3); return r; }
  craftSt.cool[kind] = ownedNow() + CRAFT.cooldownS * 1000;
  const cur = craftSt.out[kind];
  const keep = r.already && cur && cur.id === r.car.id && vehicles.indexOf(cur.v) >= 0 ? cur.v : null;
  const spot = pickSpot(kind, r.car.model.slice(5), a, keep);
  if (!spot) { flash(`NO ROOM FOR YOUR ${WHAT[kind]} HERE`, "#ffb08a", 3); return { ...r, noRoom: true }; }
  if (keep) { placeAt(keep, spot); cur.lastNear = ownedNow(); }
  else adoptCraft(spawnCraft(r.car, spot), r.car);
  closeCraftMenu();
  flash(`YOUR ${nameOf(r.car.model)} IS AT THE ${kind === "boat" ? "BERTH" : "PAD"}`, "#9fe870", 3);
  refreshCars();
  return { ...r, spot };
}
export async function claimCraft(id) {
  const r = await call("/api/car/claim", { id });
  if (r.ok) { money(); flash(`INSURANCE PAID ${fmt$(r.paid)} · IT'S BACK`, "#9fe870", 3); }
  else flash((r.error || "REFUSED").toUpperCase(), "#ffb08a", 3);
  await refreshCars();
  renderCraftMenu();
  return r;
}
// owned-cars.js ownedRefuse: true = a friend may not take your helicopter from you online
export function craftRefuse(v, from) {
  const o = v && v.craftId && craftSt.out[v.isBoat ? "boat" : "heli"];
  if (!o || o.v !== v) return false;
  const name = String((from && from.name) || "").toLowerCase();
  if ((own.friends || []).some((f) => String(f).toLowerCase() === name)) { dropCraft(v.isBoat ? "boat" : "heli", false); return false; }
  flash(`${name.toUpperCase() || "SOMEONE"} TRIED TO TAKE YOUR ${v.isBoat ? "BOAT" : "HELICOPTER"} · IT'S LOCKED TO YOU`, "#ffd38a", 2.5);
  return true;
}

/* ---------------- the desk's list (plain DOM, like the garage's) ---------------- */
export function craftRows(kind) {
  return mine(kind).map((c) => {
    const label = String(c.name);
    if (c.state === "wrecked") return { c, label, note: "destroyed", act: ["claim", `Claim insurance ${fmt$(c.due || c.claim)}`] };
    if (c.state === "out") return { c, label, note: "out", act: ["call", "Bring it here"] };
    return { c, label, note: `worth ${fmt$(c.value)}`, act: ["out", "Take out"] };
  });
}
let el = null;
export function openCraftMenu(D) {
  craftSt.menu = { D };
  try { if (document.pointerLockElement && document.exitPointerLock) { set_unlockQuiet(true); document.exitPointerLock(); } } catch (e) { /* no pointer lock */ }
  refreshCars().then(() => renderCraftMenu());
  renderCraftMenu();
}
export function closeCraftMenu() { craftSt.menu = null; removeEl(); }
function removeEl() { if (el) { try { el.remove ? el.remove() : el.parentNode && el.parentNode.removeChild(el); } catch (e) { /* gone */ } el = null; } }
const h = (tag, css, text) => { const e = document.createElement(tag); if (css) e.style.cssText = css; if (text != null) e.textContent = text; return e; };
const btn = (label, fn) => { const b = h("button", "margin-left:8px;padding:4px 10px;background:#2b3b52;color:#e8f4ff;border:1px solid #5d7fa8;border-radius:4px;cursor:pointer;font:600 12px sans-serif", label); b.onclick = (ev) => { if (ev && ev.stopPropagation) ev.stopPropagation(); fn(); }; return b; };
function renderCraftMenu() {
  if (!craftSt.menu || typeof document === "undefined" || !document.body) return;
  removeEl();
  const D = craftSt.menu.D, rows = craftRows(D.kind);
  el = h("div", "position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:60;min-width:340px;max-width:92vw;max-height:80vh;overflow:auto;background:rgba(14,18,26,0.94);color:#e8f4ff;border:1px solid #3c5578;border-radius:8px;padding:14px 16px;font:13px sans-serif");
  el.appendChild(h("div", "font:700 15px sans-serif;margin-bottom:6px", `${D.name} · YOUR ${WHAT[D.kind]}S (${rows.length} OF ${CRAFT_MAX})`));
  if (!rows.length) el.appendChild(h("div", "opacity:.75;margin:6px 0", own.loaded ? (D.kind === "boat" ? "No boats yet. Bring one of the docks' boats here and register it." : "No helicopters yet. Land one of the helipads' helicopters here and register it.") : "Loading…"));
  for (const r of rows) {
    const line = h("div", "display:flex;align-items:center;justify-content:space-between;margin:4px 0");
    line.appendChild(h("span", "", `${r.label} — ${r.note}`));
    if (r.act) line.appendChild(btn(r.act[1], () => (r.act[0] === "out" ? takeOutCraft(r.c.id) : r.act[0] === "claim" ? claimCraft(r.c.id) : callCraft(D.kind, r.c.id, D.at))));
    el.appendChild(line);
  }
  el.appendChild(btn("Close (E)", () => closeCraftMenu()));
  document.body.appendChild(el);
}

/* ---------------- the desks on the map (signed in only) ---------------- */
let built = false;
function signTex(text) {
  const cv = document.createElement("canvas"); cv.width = 512; cv.height = 128;
  const g = cv.getContext("2d");
  if (g) { g.fillStyle = "#10202e"; g.fillRect(0, 0, 512, 128); g.fillStyle = "#8fe3ff"; g.font = "bold 50px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(text, 256, 66); }
  return new THREE.CanvasTexture(cv);
}
function buildDesks() {
  if (built || !NEWMAP || !scene || typeof document === "undefined") return;
  built = true;
  local(() => {
    for (const D of Object.values(DESKS)) {
      const y = landHeightAt(D.desk.x, D.desk.z, 50);
      const ring = new THREE.Mesh(new THREE.RingGeometry(CRAFT.deskR - 2.3, CRAFT.deskR - 1.8, 40).rotateX(-Math.PI / 2),
        groundDecal(new THREE.MeshBasicMaterial({ color: 0x46c8ff, transparent: true, opacity: 0.75, depthWrite: false }), 0.06));
      ring.position.set(D.desk.x, y + 0.06, D.desk.z); ring.name = "craft-desk"; scene.add(ring);
      const board = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.9, 0.12),
        [0, 0, 0, 0, 0, 0].map((_, i) => (i === 4 || i === 5 ? new THREE.MeshBasicMaterial({ map: signTex(D.kind === "boat" ? "MARINA DESK" : "HELIPAD DESK") }) : new THREE.MeshStandardMaterial({ color: 0x23262d }))));
      board.position.set(D.desk.x, y + 3.2, D.desk.z); board.name = "craft-sign"; scene.add(board);
      D.ring = ring; D.sign = board;
    }
  });
}

/* ---------------- the map (car-register.js regGpsPlaces; signed-in players only) ---------------- */
export function craftGpsPlaces() {
  if (!NEWMAP || !signed()) return [];
  return [
    { id: "craft:marina", name: "MARINA OFFICE (YOUR BOATS)", group: "Places", use: "boat", at: () => [DESKS.marina.desk.x, DESKS.marina.desk.z] },
    { id: "craft:helipad", name: "HELIPAD DESK (YOUR HELICOPTERS)", group: "Places", use: "heli", at: () => [DESKS.helipad.desk.x, DESKS.helipad.desk.z] },
  ];
}

/* ---------------- signing in and out, closing the game ---------------- */
export function startOwnedCraft() {
  if (craftSt.started) return;
  craftSt.started = true;
  ownedHooks.hint = craftFootHint;
  ownedHooks.refuse = craftRefuse;
  // (signing in: owned-cars.js already sends everything the server has out home; nothing of ours is on the water)
  let was = account.state;
  onAccount((a) => {
    if (a.state === was) return;
    was = a.state;
    dropCraft("boat", true); dropCraft("heli", true); craftSt.pending = null; craftSt.cool.boat = craftSt.cool.heli = 0;
  });
  beforeSignOut(() => {
    const outs = ["boat", "heli"].map((k) => craftSt.out[k]).filter(Boolean);
    if (!outs.length) return null;
    for (const o of outs) dropCraft(o.kind, true);
    return Promise.all(outs.map((o) => ownedCall("/api/car/event", { id: o.id, trip: o.trip, kind: "home" })));
  });
  // closing the tab: one last call each (the server also sends them home after 3 minutes without word)
  if (globalThis.addEventListener) globalThis.addEventListener("pagehide", () => {
    const token = sessionToken();
    for (const k of ["boat", "heli"]) { const o = craftSt.out[k]; if (token && o) ownedBeacon("/api/car/event", { token, id: o.id, trip: o.trip, kind: "home" }); }
  });
}

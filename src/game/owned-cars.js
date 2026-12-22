/*
  Online plan 35.3 (A-owncar): garage slots, one car out, insurance, impound, sell back (PLAN.md "Cars you own").

  The server (worker/vehicles.js, routes /api/car/* in worker/world.js) decides every fee and every state; this file
  only shows them and reports what the game saw. Signed-in players only: a guest sees nothing new and makes no call.

  - Your garage: at the door of a home you own (property-data.js doorOf; the motel room is everyone's) the prompt says
    "E — GARAGE". E opens a small list: the cars kept at this home (Take out), cars wrecked (Claim insurance),
    impounded (at a police station), parked for the day by 35.2 (Register, once a slot is free), and the friends you
    allow to drive your cars. A car you take out appears at the kerb in front of the door with its colour, mods and
    plates. One personal car out at a time: taking out another sends the first home.
  - Locked to you: online, a friend who taps E at your door to take the car (25-passengers.js yankRequest) is refused
    unless they're on your list (riding along as a passenger is still fine).
  - It goes home by itself when: it's destroyed (reported once per trip; the insurance claim, $500-$5,000 by value, is
    due before it can come out again), you're arrested while it's out (impounded: $500 at a police station, where it
    comes out again), nobody has driven it or been within 100 m for 10 minutes (abandoned: the server's clock decides
    from the pings this file sends every 30 s), or you sign out / close the game (a closing call; a car that stops
    hearing from you for 3 minutes goes home anyway).
  - Sell back: drive it onto a Clean Plates ring and press E: 50% of its value, once (car-register.js regHint/regKey).
  - Registering a stolen car at Clean Plates (35.2) makes it your car out right away.
  After any fee or sale the money HUD refreshes (economy.js refreshEcon).
  Hooks: stepOwnedCars (car-register.js stepCarRegister), ownedKey (car-register.js regKey, E), ownedHint
  (35b-step-people.js, the on-foot prompt), ownedRefuse (25-passengers.js yankRequest). Gate: check:ownedcar.
*/
import { nearColliders } from "./01-city-layout.js";
import { landHeightAt } from "./02-city-build.js";
import { TYPE_NAMES, attachHeadlights, buildFromTraffic, car, disposeVehicle, ownCar, set_car, setNeon, vehicles } from "./04-vehicles.js";
import { player, session, startExit } from "./05-player.js";
import { keys } from "./06-skids-input.js";
import { TTYPES } from "./07-traffic.js";
import { STATIONS } from "./13-police-heli-hq.js";
import { flash, lastFate, overlayT } from "./14-law-loop.js";
import { set_unlockQuiet } from "./18-combat-core.js";
import { account, beforeSignOut, onAccount, sessionToken } from "./account.js";
import { applyStyleMods, setFinish, setRim, setSpoiler, setTint } from "./car-style.js";
import { RES } from "./dense-residential.js";
import { refreshEcon } from "./economy.js";
import { NEWMAP } from "./map-mode.js";
import { PROPERTY, doorOf, plotsFrom, resolveDoors } from "./property-data.js";
import { NET, nearestRoad } from "./road-net.js";
import { wetStep } from "./road-surface.js";

export const OWNED = { pingS: 30, nearM: 100, abandonMs: 10 * 60 * 1000, doorR: 3.5, stationR: 9, menuR: 6 };

// the outside world, swappable for the headless check
const env = {
  fetch: (...a) => globalThis.fetch(...a),
  beacon: (url, body) => { try { return !!(globalThis.navigator && navigator.sendBeacon && navigator.sendBeacon(url, body)); } catch (e) { return false; } },
  now: () => Date.now(),
  base: "",
};
export function configureOwned(o = {}) { for (const k of Object.keys(o)) if (o[k] !== undefined) env[k] = o[k]; }

// out: { id, trip, v } while one of your cars is in the world
export const own = { cars: [], craft: [], slots: null, homes: [], friends: [], loaded: false, out: null, busy: false, calls: 0, last: null, menu: null, lastNear: 0, pingAt: 0, fate: false, started: false };

const signed = () => account.state === "signed" && !account.guest;
const fmt$ = (n) => "$" + Math.round(n).toLocaleString("en-US");
const nameOf = (model) => (TYPE_NAMES && TYPE_NAMES[model]) || String(model || "car");
const homeName = (id) => (PROPERTY[id] ? PROPERTY[id].name : "a home");

async function post(path, body) {
  own.calls++;
  try {
    const res = await env.fetch(env.base + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), credentials: "same-origin" });
    const j = JSON.parse(await res.text());
    return j && typeof j.ok === "boolean" ? j : { ok: false, error: "The garage is closed right now." };
  } catch (e) { return { ok: false, error: "The garage is closed right now." }; }
}
function call(path, body = {}) {
  const token = sessionToken();
  if (!signed() || !token) return Promise.resolve({ ok: false, skipped: true });
  return post(path, { token, ...body }).then((r) => { own.last = r; return r; });
}
// 35.4 (call-car.js): the same signed-in call, clock and check that this file uses
export const ownedCall = (path, body) => call(path, body);
export const ownedNow = () => env.now();
export const ownedSigned = () => signed();
// 35.6 (owned-craft.js, which imports this file): its on-foot prompt and its online lock, and a closing-tab call
export const ownedHooks = { hint: null, refuse: null };
export const ownedBeacon = (path, body) => env.beacon(env.base + path, JSON.stringify(body));
const money = () => { try { refreshEcon(); } catch (e) { /* the HUD catches up on its own */ } };

/* ---------------- the garage list ---------------- */
export async function refreshCars() {
  const r = await call("/api/cars");
  if (!r.ok) return r;
  own.cars = r.cars || []; own.craft = r.craft || []; own.slots = r.slots || null; own.homes = r.homes || []; own.friends = r.friends || []; own.loaded = true;
  // the server sent it home (abandoned, or no word from us): it leaves the street
  if (own.out && (r.back || []).some((b) => b.id === own.out.id)) dropOut(true);
  renderMenu();
  return r;
}

/* ---------------- the car in the world ---------------- */
function typeFor(model) { return (TTYPES || []).find((t) => t.name === model && !t.taxi) || (TTYPES || []).find((t) => t.name === model) || null; }
const clearAt = (x, z, r) => !nearColliders(x, z, r + 0.5).some((c) => !c.off && (c.y0 || 0) < 2.5 &&
  Math.hypot(Math.max(c.x0 - x, 0, x - c.x1), Math.max(c.z0 - z, 0, z - c.z1)) < r);
const dryAt = (x, z) => !(wetStep && wetStep(x, z));
// where a car comes out for a door: on the drive in front of it (facing out), else the kerb side of the nearest road
// (along the road), else the road's middle
export function kerbSpot(door) {
  const road = nearestRoad(door.x, door.z, 60), E = road && NET.edges[road.e];
  const fl = door.h || 0, tries = [];
  for (const k of [5.5, 7.5, 9.5]) tries.push({ x: door.x + Math.sin(fl) * k, z: door.z + Math.cos(fl) * k, h: fl });
  if (E) {
    const P = E.pts;
    let k = 0, bd = Infinity;
    for (let i = 0; i < P.length - 1; i++) {
      const mx = (P[i][0] + P[i + 1][0]) / 2, mz = (P[i][1] + P[i + 1][1]) / 2, d = Math.hypot(mx - road.x, mz - road.z);
      if (d < bd) { bd = d; k = i; }
    }
    const tx = P[k + 1][0] - P[k][0], tz = P[k + 1][1] - P[k][1], tl = Math.hypot(tx, tz) || 1;
    let nx = door.x - road.x, nz = door.z - road.z;
    const nl = Math.hypot(nx, nz) || 1; nx /= nl; nz /= nl;
    const h = Math.atan2(tx / tl, tz / tl), w = (E.w || 8) / 2;
    for (const off of [w - 1.8, w - 3, 1.5, 0]) if (off >= 0) tries.push({ x: road.x + nx * off, z: road.z + nz * off, h });
  }
  const good = (p) => clearAt(p.x, p.z, 2.4) && dryAt(p.x, p.z), close = (p) => Math.hypot(p.x - door.x, p.z - door.z) <= 30;
  const hit = tries.find((p) => close(p) && good(p));
  if (hit) return hit;
  // a fence or a hedge in front: the nearest open, dry ground out in front of the door (never behind it, in the garden)
  for (let r = 4; r <= 30; r += 2) for (let i = 0; i <= 8; i++) {
    const a = fl + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * (Math.PI / 8), p = { x: door.x + Math.sin(a) * r, z: door.z + Math.cos(a) * r, h: a };
    if (good(p)) return p;
  }
  return tries.find(good) || tries[tries.length - 1];
}
// the station's lot: where you pay, and where the car comes out
export function stationSpots(S) {
  const front = S.front ?? S.z - 17;
  return { pay: { x: S.x, z: front + 9 }, car: { x: S.x, z: front + 12, h: Math.PI } };
}
export function spawnOwned(info, at) {
  const type = typeFor(info.model);
  if (!type) return null;
  const L = info.look || {}, M = L.mods || {};
  const v = buildFromTraffic(type, L.col ?? 0x7c8896);
  v.origin = "owned";
  v.mods.engine = M.engine | 0; v.mods.brakes = M.brakes | 0; v.mods.nitro = !!M.nitro;
  v.mods.handling = Math.max(0, Math.min(3, M.handling | 0));   // 35.5: everything Ayan Autos fits comes back
  applyStyleMods(v);
  if (M.rim != null) setRim(v, M.rim);
  if (M.neon != null) setNeon(v, M.neon);
  if (M.finish | 0) setFinish(v, M.finish | 0);
  if (M.tint | 0) setTint(v, M.tint | 0);
  if (M.spoiler | 0) setSpoiler(v, M.spoiler | 0);   // (sports cars only, as in the shop)
  v.heading = at.h || 0;
  v.pos.set(at.x, landHeightAt(at.x, at.z, 50), at.z); v.vel.set(0, 0, 0);
  v.group.position.copy(v.pos); v.group.rotation.y = v.heading;
  return v;
}
// a car is yours and out: kept off the stolen-car clean-ups (stored), plates and the server's trip on it
export function adoptOut(v, info) {
  if (own.out && own.out.v !== v) dropOut(true);
  v.ownedId = info.id; v.ownedTrip = info.trip; v.regId = info.id;
  if (info.plate) v.plate = info.plate;
  v.stored = true;
  own.out = { id: info.id, trip: info.trip, v };
  own.lastNear = env.now(); own.pingAt = env.now();
  return v;
}
// the car stops being your out car (home, destroyed, impounded, sold); leave = keep the object (a wreck burns on)
function release(v) { v.ownedId = null; v.stored = false; }
export function dropOut(remove) {
  const o = own.out;
  if (!o) return;
  own.out = null;
  const v = o.v;
  release(v);
  if (!remove || vehicles.indexOf(v) < 0) return;
  if (v === car) {
    if (session.mode !== "foot") return;   // never out from under you (the server already has it home)
    set_car(ownCar); attachHeadlights(ownCar);
  }
  if (v.victim) { v.victim.state = "init"; v.victim = null; }
  disposeVehicle(v);
}
// tell the server what happened to the out car (once: it stops being the out car here first)
function report(kind) {
  const o = own.out;
  if (!o) return Promise.resolve(null);
  dropOut(kind === "home");
  return call("/api/car/event", { id: o.id, trip: o.trip, kind }).then((r) => {
    if (r.ok && kind === "destroyed") flash(`YOUR CAR WAS DESTROYED · CLAIM THE INSURANCE (${fmt$(r.due)}) AT YOUR GARAGE`, "#ffb08a", 4);
    if (r.ok && kind === "arrested") flash("YOUR CAR WAS IMPOUNDED · $500 AT A POLICE STATION", "#6aa8ff", 4);
    refreshCars();
    return r;
  });
}

/* ---------------- per frame (car-register.js stepCarRegister) ---------------- */
export function stepOwnedCars(dt) {
  if (!own.started) startOwnedCars();
  if (!signed()) { if (own.out) dropOut(false); if (own.menu) closeMenu(); own.loaded = false; return; }
  // busted (14-law-loop busted(): the overlay starts with lastFate "busted") while a car is out: impounded
  if (overlayT > 0 && lastFate === "busted") { if (!own.fate) { own.fate = true; if (own.out) report("arrested"); } }
  else if (!(overlayT > 0)) own.fate = false;
  const o = own.out, t = env.now();
  if (o) {
    const v = o.v;
    if (vehicles.indexOf(v) < 0) report("home");   // taken off the street by something else (a friend you allow took it)
    else if (v.wreck) report("destroyed");
    else {
      const near = (v === car && session.mode !== "foot") || Math.hypot(player.pos.x - v.pos.x, player.pos.z - v.pos.z) < OWNED.nearM;
      if (near) own.lastNear = t;
      const away = t - own.lastNear >= OWNED.abandonMs;
      if ((t - own.pingAt >= OWNED.pingS * 1000 || (away && t - own.pingAt >= 5000)) && !own.busy) ping(near);
    }
  }
  if (own.menu) {
    for (const k in keys) keys[k] = false;   // you stand still while the list is open
    const d = own.menu.door;
    if (session.mode !== "foot" || Math.hypot(player.pos.x - d.x, player.pos.z - d.z) > OWNED.menuR) closeMenu();
  }
}
export function ping(near) {
  const o = own.out;
  if (!o) return Promise.resolve(null);
  own.pingAt = env.now();
  return call("/api/car/ping", { id: o.id, trip: o.trip, near: !!near }).then((r) => {
    if (own.out !== o) return r;
    if (r.ok && r.home) { dropOut(true); flash("YOUR CAR WENT BACK TO ITS GARAGE", "#9fe8ff", 3); refreshCars(); }
    else if (!r.ok && r.home) { dropOut(true); refreshCars(); }   // the server has it somewhere else already
    return r;
  });
}

/* ---------------- doors, the station, prompts, E ---------------- */
function doors() {
  if (!NEWMAP) return [];
  if (!doorOf("motel") && RES && (RES.lots || []).length) resolveDoors(plotsFrom(RES));
  return (own.homes.length ? own.homes : ["motel"]).map((id) => ({ id, d: doorOf(id) })).filter((x) => x.d);
}
// the garage door you're standing at (on foot), or null
export function nearDoor() {
  if (!signed() || session.mode !== "foot") return null;
  let best = null, bd = OWNED.doorR;
  for (const x of doors()) { const d = Math.hypot(player.pos.x - x.d.x, player.pos.z - x.d.z); if (d < bd) { bd = d; best = x; } }
  return best;
}
// 39.4: a car impounded because its house was taken in a raid is free to collect (the server's due = 0); those first
const freeImpound = (c) => !!c && c.state === "impound" && c.due === 0;
const impounded = () => own.cars.find(freeImpound) || own.cars.find((x) => x.state === "impound");
// the police station lot you're in (on foot or in a car) while one of your cars is impounded
export function nearImpound() {
  if (!signed() || !own.cars.some((c) => c.state === "impound")) return null;
  const p = session.mode === "drive" && car ? car.pos : player.pos;
  for (const S of STATIONS || []) { const s = stationSpots(S); if (Math.hypot(p.x - s.pay.x, p.z - s.pay.z) < OWNED.stationR) return S; }
  return null;
}
export function ownedHint(kU) {
  if (!signed()) return "";
  if (nearImpound()) { const c = impounded(); return `${kU} — GET YOUR ${nameOf(c.model).toUpperCase()} BACK (${freeImpound(c) ? "FREE" : "$500"})`; }
  const D = nearDoor();
  if (!D) return ownedHooks.hint ? ownedHooks.hint(kU) : "";   // 35.6 the marina / helipad desks, calling a boat or helicopter
  if (own.menu) return `${kU} — CLOSE THE GARAGE`;
  const n = own.cars.filter((c) => c.status === "registered" && c.home === D.id).length;
  return `${kU} — GARAGE` + (own.loaded ? ` (${n} CAR${n === 1 ? "" : "S"})` : "");
}
// E (car-register.js regKey): true when the key was used here
export function ownedKey() {
  if (!signed()) return false;
  const S = nearImpound();
  if (S) { const c = impounded(); releaseCar(c.id, S); return true; }
  const D = nearDoor();
  if (!D) return false;
  if (own.menu) closeMenu(); else openMenu(D.id);
  return true;
}

/* ---------------- what the buttons do (the check calls these too) ---------------- */
export async function takeOut(id, at) {
  if (own.busy) return { ok: false, busy: true };
  own.busy = true;
  const r = await call("/api/car/out", { id, at });
  own.busy = false;
  if (!r.ok) { flash((r.error || "REFUSED").toUpperCase(), "#ffb08a", 3); renderMenu(); return r; }
  if (own.out) dropOut(true);   // the one that was out went home
  const d = doorOf(at) || { x: player.pos.x, z: player.pos.z, h: 0 };
  const v = spawnOwned(r.car, kerbSpot(d));
  if (v) adoptOut(v, r.car);
  closeMenu();
  flash(`YOUR ${nameOf(r.car.model).toUpperCase()} (${r.car.plate}) IS OUT FRONT`, "#9fe870", 3);
  refreshCars();
  return r;
}
export async function claimInsurance(id) {
  const r = await call("/api/car/claim", { id });
  if (r.ok) { money(); flash(`INSURANCE PAID ${fmt$(r.paid)} · IT'S BACK IN THE GARAGE`, "#9fe870", 3); }
  else flash((r.error || "REFUSED").toUpperCase(), "#ffb08a", 3);
  await refreshCars();
  return r;
}
export async function releaseCar(id, S) {
  if (own.busy) return { ok: false, busy: true };
  own.busy = true;
  const r = await call("/api/car/release", { id });
  own.busy = false;
  if (!r.ok) { flash((r.error || "REFUSED").toUpperCase(), "#ffb08a", 3); return r; }
  money();
  if (own.out) dropOut(true);
  const st = S || (STATIONS || [])[0];
  const v = st ? spawnOwned(r.car, stationSpots(st).car) : null;
  if (v) adoptOut(v, r.car);
  flash(`${r.paid ? `PAID ${fmt$(r.paid)}` : "FREE"} · YOUR ${nameOf(r.car.model).toUpperCase()} IS IN THE LOT`, "#9fe870", 3);
  refreshCars();
  return r;
}
export async function registerParked(id) {
  const r = await call("/api/car/regparked", { id });
  if (r.ok) { money(); flash(`REGISTERED · PLATES ${r.plate} · ${fmt$(r.fee)}`, "#9fe870", 3); }
  else flash((r.error || "REFUSED").toUpperCase(), "#ffb08a", 3);
  await refreshCars();
  return r;
}
export async function setFriend(op, name) {
  const r = await call("/api/car/friends", { op, name });
  if (r.ok) own.friends = r.friends || [];
  else flash((r.error || "REFUSED").toUpperCase(), "#ffb08a", 2.5);
  renderMenu();
  return r;
}
// at a Clean Plates ring in your out car (car-register.js): the sell-back price, and selling it
export const isMine = (v) => !!(v && own.out && own.out.v === v);
export function sellQuote(v) { const c = isMine(v) && own.cars.find((x) => x.id === own.out.id); return c ? c.sell : null; }
export async function sellBack(v) {
  const o = own.out;
  if (!o || o.v !== v || own.busy) return { ok: false, skipped: true };
  own.busy = true;
  const r = await call("/api/car/sell", { id: o.id, trip: o.trip });
  own.busy = false;
  if (!r.ok) { flash((r.error || "REFUSED").toUpperCase(), "#ffb08a", 3); return r; }
  if (own.out === o) { own.out = null; release(v); }
  v.regGone = true;   // car-register.js: you step out and it goes
  if (v === car && session.mode === "drive") startExit();
  money();
  flash(`SOLD BACK · +${fmt$(r.paid)}`, "#9fe870", 3.5);
  refreshCars();
  return r;
}
// 35.2 registration at Clean Plates: the car you're in is now yours and out
export function registeredNow(v, r) {
  if (!r || !r.ok || !r.trip) return;
  adoptOut(v, { id: r.id, trip: r.trip, plate: r.plate });
  money();
  refreshCars();
}
// 25-passengers.js yankRequest: true = a friend may not take this car from you (they're told no)
export function ownedRefuse(v, from) {
  if (v && v.craftId && ownedHooks.refuse) return ownedHooks.refuse(v, from);   // 35.6 your boat or helicopter
  if (!v || !v.ownedId || !isMine(v)) return false;
  const name = String((from && from.name) || "").toLowerCase();
  if (own.friends.some((f) => String(f).toLowerCase() === name)) { release(v); return false; }   // allowed: it leaves your world with them
  flash(`${name.toUpperCase() || "SOMEONE"} TRIED TO TAKE YOUR CAR · IT'S LOCKED TO YOU`, "#ffd38a", 2.5);
  return true;
}

// 35.4: "Call it" in the list (call-car.js sets the handler, so this file doesn't import it)
let callHook = null;
export function setCallHook(fn) { callHook = fn; }
function callFromMenu(id) { closeMenu(); if (callHook) callHook(id); }

/* ---------------- the garage list on screen (plain DOM) ---------------- */
let el = null;
export function openMenu(at) {
  const d = doorOf(at);
  if (!d) return;
  own.menu = { at, door: d };
  try { if (document.pointerLockElement && document.exitPointerLock) { set_unlockQuiet(true); document.exitPointerLock(); } } catch (e) { /* no pointer lock */ }
  refreshCars();
  renderMenu();
}
export function closeMenu() {
  own.menu = null;
  if (el) { try { el.remove ? el.remove() : el.parentNode && el.parentNode.removeChild(el); } catch (e) { /* gone */ } el = null; }
}
const h = (tag, css, text) => { const e = document.createElement(tag); if (css) e.style.cssText = css; if (text != null) e.textContent = text; return e; };
const btn = (label, fn) => { const b = h("button", "margin-left:8px;padding:4px 10px;background:#2b3b52;color:#e8f4ff;border:1px solid #5d7fa8;border-radius:4px;cursor:pointer;font:600 12px sans-serif", label); b.onclick = (ev) => { if (ev && ev.stopPropagation) ev.stopPropagation(); fn(); }; return b; };
// the rows the menu shows for this home (exported for the check)
export function menuRows(at) {
  const rows = [];
  for (const c of own.cars) {
    const label = `${nameOf(c.model)}${c.plate ? " · " + c.plate : ""}`;
    if (c.status === "parked") rows.push({ c, label, note: `parked for the day (${Math.max(0, Math.ceil(((c.until || 0) - env.now()) / 3600000))} h left)`, act: own.slots && own.slots.free ? ["register", `Register ${fmt$(c.fee)}`] : null });
    else if (c.state === "wrecked") rows.push({ c, label, note: "destroyed", act: ["claim", `Claim insurance ${fmt$(c.due || c.claim)}`] });
    else if (c.state === "impound") rows.push({ c, label, note: freeImpound(c) ? "impounded after a raid: free at a police station" : "impounded: $500 at a police station", act: null });
    else if (c.state === "out") rows.push({ c, label, note: "out", act: ["call", "Call it"] });   // 35.4: it drives to you
    else if (c.home !== at && own.homes.includes(c.home)) rows.push({ c, label, note: `in the garage at ${homeName(c.home)}`, act: ["call", "Call it"] });
    else rows.push({ c, label, note: `sells back for ${fmt$(c.sell)}`, act: ["out", "Take out"] });
  }
  return rows;
}
function renderMenu() {
  if (!own.menu || typeof document === "undefined" || !document.body) return;
  if (el) closeMenuEl();
  const at = own.menu.at;
  el = h("div", "position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:60;min-width:360px;max-width:92vw;max-height:80vh;overflow:auto;background:rgba(14,18,26,0.94);color:#e8f4ff;border:1px solid #3c5578;border-radius:8px;padding:14px 16px;font:13px sans-serif");
  el.appendChild(h("div", "font:700 15px sans-serif;margin-bottom:6px", `GARAGE · ${homeName(at).toUpperCase()}`));
  if (own.slots) el.appendChild(h("div", "opacity:.75;margin-bottom:8px", `Slots used ${own.slots.used} of ${own.slots.total}`));
  const rows = menuRows(at);
  if (!rows.length) el.appendChild(h("div", "opacity:.75;margin:6px 0", own.loaded ? "No cars yet. Register a stolen car at a Clean Plates shop." : "Loading…"));
  for (const r of rows) {
    const line = h("div", "display:flex;align-items:center;justify-content:space-between;margin:4px 0");
    line.appendChild(h("span", "", `${r.label} — ${r.note}`));
    if (r.act) line.appendChild(btn(r.act[1], () => (r.act[0] === "out" ? takeOut(r.c.id, at) : r.act[0] === "claim" ? claimInsurance(r.c.id) : r.act[0] === "call" ? callFromMenu(r.c.id) : registerParked(r.c.id))));
    el.appendChild(line);
  }
  el.appendChild(h("div", "font:700 13px sans-serif;margin:12px 0 4px", "FRIENDS WHO MAY DRIVE YOUR CARS"));
  for (const f of own.friends) { const line = h("div", "margin:2px 0", f); line.appendChild(btn("Remove", () => setFriend("remove", f))); el.appendChild(line); }
  const inp = h("input", "padding:4px;width:160px;background:#0b0f16;color:#e8f4ff;border:1px solid #3c5578;border-radius:4px");
  inp.placeholder = "player name";
  if (inp.addEventListener) inp.addEventListener("keydown", (e) => e.stopPropagation && e.stopPropagation());
  const add = h("div", "margin:4px 0");
  add.appendChild(inp); add.appendChild(btn("Allow", () => setFriend("add", inp.value)));
  el.appendChild(add);
  el.appendChild(btn("Close (E)", () => closeMenu()));
  document.body.appendChild(el);
}
function closeMenuEl() { try { el.remove ? el.remove() : el.parentNode && el.parentNode.removeChild(el); } catch (e) { /* gone */ } el = null; }

/* ---------------- signing in and out, closing the game ---------------- */
export function startOwnedCars() {
  if (own.started) return;
  own.started = true;
  // signing in: nothing of yours is on this street yet, so any car the server still has out goes home first
  onAccount((a) => {
    if (a.state === "signed") call("/api/car/home").then(() => refreshCars());
    else { own.cars = []; own.craft = []; own.friends = []; own.homes = []; own.loaded = false; }
  });
  if (signed()) call("/api/car/home").then(() => refreshCars());
  // signing out: the car out goes home (31.4's hook, while the session still exists)
  beforeSignOut(() => { const o = own.out; if (!o) return null; dropOut(true); return call("/api/car/event", { id: o.id, trip: o.trip, kind: "home" }); });
  // closing the tab: one last call that survives it (the server also sends it home after 3 minutes without word)
  if (globalThis.addEventListener) globalThis.addEventListener("pagehide", () => {
    const token = sessionToken(), o = own.out;
    if (token && o) env.beacon(env.base + "/api/car/event", JSON.stringify({ token, id: o.id, trip: o.trip, kind: "home" }));
  });
}

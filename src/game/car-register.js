/*
  Online plan 35.2 (A-register): registration shops, the chop shop and trackers (PLAN.md "Cars you own").

  - Three "Clean Plates" registration shops and one chop shop, "Rustbucket Salvage", on the new map (SHOPS below; the
    old map ?map=old has none). Each is a drive-in ring with a sign. Drive a stolen street car onto the ring, stop and
    press E (use):
      Clean Plates   registers it: the server (worker/vehicles.js, POST /api/car/register) checks the car below 50%
                     damage, no wanted level, a free garage slot and enough money, takes the fee (15% of the
                     catalogue value, min $1,000) and gives plates with your username. Refused for no slot or not
                     enough money: press E again to park it at home for 24 real hours (/api/car/park).
      Rustbucket     buys it for 10-20% of its value (/api/car/chop), once per car, at most 4 a day.
    The shop says why it refuses. A parked or sold car leaves you (you step out, it goes).
  - The server decides money, value and ownership. The game reports the car: its key (one per stolen car), model id,
    colour and mods, damage (100 - health), the wanted level and its flags (street origin, cheat-spawned, police,
    emergency, military, race, minigame, stolen with cheats on). See carReport().
  - Trackers: some Sport and Exotic street cars carry one (decided when you first drive it). After 30 s in it a wanted
    star comes, unless you've lost the cops by then: no police car or officer within TRACK_R metres. Leaving the car
    pauses it; a car you register loses it.
  - Signed in only. A guest (account.guest) sees no shops on the map, gets no trackers and makes no API call; at a
    shop the prompt says "sign in to register cars".
  Hooks: stepCarRegister (35c-step-world.js), regHint (35b-step-people.js prompt), regKey (33-input-handlers.js, E),
  regGpsPlaces (gps.js map places, uses "plates" and "chop"; 35.4 adds "YOUR CAR" while it's called), and v.origin = "street" set by 09-carjack.js startJack
  (parked cars are known by v.parkSpot). Gate: check:register.
*/
import * as THREE from "three";
import { scene } from "./00-scene.js";
import { landHeightAt } from "./02-city-build.js";
import { attachHeadlights, car, disposeVehicle, ownCar, set_car, vehicles } from "./04-vehicles.js";
import { session, startExit } from "./05-player.js";
import { peds } from "./08-peds.js";
import { addStars, law } from "./11-wanted.js";
import { flash } from "./14-law-loop.js";
import { god } from "./18-combat-core.js";
import { race } from "./26-race-core.js";
import { account, sessionToken } from "./account.js";
import { actBusy } from "./activity.js";
import { floats } from "./float-wheels.js";
import { groundDecal } from "./ground-order.js";
import { NEWMAP } from "./map-mode.js";
import { streetValue } from "./vehicle-values.js";
import { isMine, ownedHint, ownedKey, registeredNow, sellBack, sellQuote, stepOwnedCars } from "./owned-cars.js";   // 35.3
import { refreshEcon } from "./economy.js";
import { callGpsPlaces, startCallCar, stepCallCar } from "./call-car.js";   // 35.4
import { startCarMods } from "./car-mods-save.js";   // 35.5
import { craftDriveHint, craftGpsPlaces, craftKey, stepOwnedCraft } from "./owned-craft.js";   // 35.6

// the shops: drive-in rings beside a road, on dry, level, open ground (check:register proves it)
export const SHOP_R = 5;
export const SHOPS = [
  { id: "plates-west", kind: "plates", name: "CLEAN PLATES (WEST END)", x: -278, z: -150 },
  { id: "plates-beach", kind: "plates", name: "CLEAN PLATES (BEACH LOT)", x: -110, z: 280 },
  { id: "plates-harbour", kind: "plates", name: "CLEAN PLATES (HARBOUR)", x: 280, z: 40 },
  { id: "chop", kind: "chop", name: "RUSTBUCKET SALVAGE", x: 234, z: -296 },
];
export const TRACK_S = 30, TRACK_R = 200;
const TRACK_TIERS = ["Sport", "Exotic"];

// the outside world, swappable for the headless check
const env = { fetch: (...a) => globalThis.fetch(...a), base: "" };
export function configureRegister(o = {}) { if (o.fetch) env.fetch = o.fetch; if (o.base !== undefined) env.base = o.base; }
export const regState = { busy: false, offer: null, calls: 0, last: null };

const signed = () => account.state === "signed" && !account.guest;
const fmt$ = (n) => "$" + Math.round(n).toLocaleString("en-US");

/* ---------------- the car as the game reports it ---------------- */
let jackN = 0;
const keyChars = "abcdefghijklmnopqrstuvwxyz0123456789";
// (not Math.random: the headless checks seed it, and a key must not shift what they roll)
let keyN = 0;
function newKey() {
  const b = new Uint8Array(15);
  if (globalThis.crypto && globalThis.crypto.getRandomValues) globalThis.crypto.getRandomValues(b);
  else { const t = Date.now() + ++keyN * 7919; for (let i = 0; i < 15; i++) b[i] = (t / (i + 1) + keyN * 31 + i * 17) & 255; }
  let s = "c";
  for (const x of b) s += keyChars[x % keyChars.length];
  return s;
}
export const isStreet = (v) => !!v && v.kind === "jacked" && !!v.type && (v.origin === "street" || !!v.parkSpot) && !v.cheatRacer && !v.remote;
export const modelOf = (v) => (v && v.type ? v.type.name : v ? v.kind : "");
// the first time you drive a car: its key, whether cheats were on when you took it, and maybe a tracker
export function meetCar(v) {
  if (!v || v.regMet) return v;
  v.regMet = true;
  v.regKey = newKey();
  v.regCheat = !!god || !!floats(v);
  const q = isStreet(v) && streetValue(modelOf(v));
  if (q && TRACK_TIERS.includes(q.tier) && signed()) {
    const seed = v.parkSpot ? v.parkSpot.id + 1 : ++jackN;
    if (((seed * 2654435761) >>> 0) % 100 < 50) v.tracker = { t: TRACK_S, done: false };
  }
  return v;
}
export function carReport(v) {
  meetCar(v);
  const k = v.kind;
  return {
    key: v.regKey, model: modelOf(v), col: v.col, mods: v.mods || {},
    damage: Math.round(Math.max(0, Math.min(100, 100 - (v.wreck ? 0 : v.health)))), wanted: law ? law.stars : 0,
    regId: v.regId ?? null,
    flags: {
      street: isStreet(v), cheatSpawned: !!v.cheatRacer, stolenWithCheats: !!v.regCheat,
      police: k === "police", emergency: k === "ems" || k === "fire", military: k === "tank" || !!v.army,
      raceEvent: !!v.racing || !!(race && race.loaner === v), minigame: !!v.pvrCar || actBusy(), mission: !!v.mission,
    },
  };
}

/* ---------------- the shops ---------------- */
let built = false;
function signTex(text, col) {
  const cv = document.createElement("canvas"); cv.width = 512; cv.height = 128;
  const g = cv.getContext("2d");
  if (g) { g.fillStyle = "#14161b"; g.fillRect(0, 0, 512, 128); g.fillStyle = col; g.font = "bold 54px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(text, 256, 66); }
  return new THREE.CanvasTexture(cv);
}
export function buildShops() {
  if (built || !NEWMAP || !scene) return;
  built = true;
  // three.js ids its meshes, materials and textures with Math.random: build on a local generator so the shops never
  // shift the seeded Math.random the headless checks replay (a no-op difference in the browser)
  const rnd = Math.random;
  let st = 0x35a2;
  Math.random = () => { st = (st * 1664525 + 1013904223) >>> 0; return st / 4294967296; };
  try { buildShopMeshes(); } finally { Math.random = rnd; }
}
function buildShopMeshes() {
  for (const s of SHOPS) {
    s.y = landHeightAt(s.x, s.z, 50);
    const col = s.kind === "chop" ? 0xff8a2a : 0x3ad17a;
    const ring = new THREE.Mesh(new THREE.RingGeometry(SHOP_R - 0.6, SHOP_R, 48).rotateX(-Math.PI / 2),
      groundDecal(new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.75, depthWrite: false }), 0.06));
    ring.position.set(s.x, s.y + 0.06, s.z); ring.name = "reg-ring"; scene.add(ring); s.ring = ring;
    // a sign over the ring's back edge (no collider: it stands high, you drive under it)
    const board = new THREE.Mesh(new THREE.BoxGeometry(6, 1.5, 0.15),
      [0, 0, 0, 0, 0, 0].map((_, i) => (i === 4 || i === 5 ? new THREE.MeshBasicMaterial({ map: signTex(s.kind === "chop" ? "RUSTBUCKET" : "CLEAN PLATES", s.kind === "chop" ? "#ffb35a" : "#7dffb0") }) : new THREE.MeshStandardMaterial({ color: 0x23262d }))));
    board.position.set(s.x, s.y + 5.2, s.z); board.name = "reg-sign"; scene.add(board); s.sign = board;
  }
}

export function shopAt(x, z) { return NEWMAP ? SHOPS.find((s) => Math.hypot(x - s.x, z - s.z) < SHOP_R) || null : null; }
// the shop you're stopped in with a car (null otherwise)
export function nearShop() {
  if (session.mode !== "drive" || !car || car.isHeli || car.isBoat || car.wreck) return null;
  if (car.vel && car.vel.length() > 3.5) return null;
  return shopAt(car.pos.x, car.pos.z);
}

// the prompt line at a shop (35b-step-people.js)
export function regHint(kU) {
  const ch = craftDriveHint(kU);   // 35.6: a boat at the marina, a helicopter at the helipad desk (owned-craft.js)
  if (ch) return ch;
  const s = nearShop();
  if (!s) return "";
  if (!signed()) return s.kind === "chop" ? "SIGN IN TO SELL CARS HERE" : "SIGN IN TO REGISTER CARS";
  if (regState.busy) return s.kind === "chop" ? "THE CHOP SHOP LOOKS IT OVER…" : "CHECKING THE CAR…";
  if (car.regGone) return "";
  if (isMine(car)) {   // 35.3: your own registered car sells back here (Clean Plates), not at the chop shop
    const p = sellQuote(car);
    return s.kind === "chop" ? "YOUR OWN CAR: SELL IT BACK AT CLEAN PLATES" : `${kU} — SELL IT BACK` + (p ? ` (${fmt$(p)}, 50%)` : "");
  }
  const q = streetValue(modelOf(car));
  if (s.kind === "chop") return `${kU} — SELL TO THE CHOP SHOP` + (q && isStreet(car) ? ` (ABOUT ${fmt$(q.value * 0.1)}-${fmt$(q.value * 0.2)})` : "");
  if (regState.offer && regState.offer.v === car) return `${kU} — PARK IT AT HOME FOR 24 H`;
  return `${kU} — REGISTER THIS CAR` + (q && isStreet(car) ? ` (${fmt$(q.fee)})` : "");
}

async function post(path, body) {
  regState.calls++;
  try {
    const res = await env.fetch(env.base + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), credentials: "same-origin" });
    const j = JSON.parse(await res.text());
    return j && typeof j.ok === "boolean" ? j : { ok: false, error: "The shop is closed right now." };
  } catch (e) { return { ok: false, error: "The shop is closed right now." }; }
}

// what happens when the server answers (exported for the check)
export function applyAnswer(v, kind, r) {
  regState.last = r;
  if (!r.ok) {
    if (kind === "register" && r.canPark) regState.offer = { v };
    flash((r.error || "REFUSED").toUpperCase(), "#ffb08a", 3);
    return;
  }
  regState.offer = null;
  try { refreshEcon(); } catch (e) { /* the money HUD catches up on its own */ }
  if (kind === "register") {
    v.regId = r.id; v.plate = r.plate;
    if (v.tracker) v.tracker.done = true;   // new plates, the tracker is gone
    flash(`REGISTERED · PLATES ${r.plate} · ${fmt$(r.fee)}`, "#9fe870", 3.5);
    registeredNow(v, r);   // 35.3: it's your car out now
  } else {
    v.regGone = true;
    if (v.tracker) v.tracker.done = true;
    flash(kind === "chop" ? `SOLD TO THE CHOP SHOP · +${fmt$(r.paid)}` : "PARKED AT HOME FOR 24 HOURS", "#9fe870", 3.5);
    if (v === car && session.mode === "drive") startExit();
  }
}

// E at a shop (33-input-handlers.js): true when the key was used here
export function regKey() {
  if (ownedKey()) return true;   // 35.3: a garage door of yours, or a police station with your impounded car
  if (craftKey()) return true;   // 35.6: the marina / helipad desks, registering or calling a boat or helicopter
  const s = nearShop();
  if (!s) return false;
  if (!signed()) { flash(s.kind === "chop" ? "SIGN IN TO SELL CARS HERE" : "SIGN IN TO REGISTER CARS", "#ffd38a", 2.5); return true; }
  if (regState.busy || car.regGone) return true;
  if (isMine(car)) { if (s.kind !== "chop") sellBack(car); return true; }   // 35.3: sell your own car back (50%)
  const v = car, token = sessionToken();
  if (!token) return true;
  const kind = s.kind === "chop" ? "chop" : regState.offer && regState.offer.v === v ? "park" : "register";
  regState.busy = true;
  post("/api/car/" + kind, { token, car: carReport(v) }).then((r) => { regState.busy = false; applyAnswer(v, kind, r); });
  return true;
}

/* ---------------- trackers ---------------- */
// lost the cops: no police car or officer within TRACK_R of the car
export function copsNear(x, z, r = TRACK_R) {
  for (const v of vehicles) if (v.kind === "police" && !v.wreck && Math.hypot(v.pos.x - x, v.pos.z - z) < r) return true;
  for (const p of peds) if (p.cop && p.state !== "down" && p.state !== "dead" && Math.hypot(p.pos.x - x, p.pos.z - z) < r) return true;
  return false;
}
export function stepTracker(v, dt) {
  const T = v && v.tracker;
  if (!T || T.done || v !== car || session.mode !== "drive") return;
  if (T.t === TRACK_S) flash(`THIS CAR HAS A TRACKER · LOSE THE COPS IN ${TRACK_S} S`, "#ffcb77", 3);
  T.t -= dt;
  if (T.t > 0) return;
  T.done = true;
  if (copsNear(v.pos.x, v.pos.z)) { addStars(1, "tracker"); flash("THE TRACKER LED THE POLICE TO YOU", "#ff6b5c", 3); }
  else flash("TRACKER LOST · NO COPS AROUND", "#9fe870", 2.5);
}

/* ---------------- per frame (35c-step-world.js) ---------------- */
export function stepCarRegister(dt) {
  if (!NEWMAP) return;
  buildShops();
  stepOwnedCars(dt);   // 35.3: your car out, garage doors, insurance, impound (owned-cars.js)
  startCallCar(); stepCallCar(dt);   // 35.4: Shift+K calls your car; it drives itself to you (call-car.js)
  startCarMods();   // 35.5: Ayan Autos work on your registered car is saved to it (car-mods-save.js)
  stepOwnedCraft(dt);   // 35.6: boats and helicopters you own (owned-craft.js)
  if (session.mode === "drive" && car && car !== ownCar) { meetCar(car); stepTracker(car, dt); }
  if (regState.offer && regState.offer.v !== car) regState.offer = null;
  // a parked or sold car goes once you're out of it
  if (session.mode === "foot") for (const v of vehicles) if (v.regGone && !v.regDisposed) {
    v.regDisposed = true;
    if (v === car) { set_car(ownCar); attachHeadlights(ownCar); }
    disposeVehicle(v);
    break;
  }
}

/* ---------------- the map (gps.js) ---------------- */
// signed-in players only: a guest's map stays as it was
export function regGpsPlaces() {
  if (!NEWMAP || !signed()) return [];
  return SHOPS.map((s) => ({ id: "reg:" + s.id, name: s.name, group: "Places", use: s.kind === "chop" ? "chop" : "plates", at: () => [s.x, s.z] }))
    .concat(callGpsPlaces())   // 35.4: your car while it drives to you (call-car.js)
    .concat(craftGpsPlaces());   // 35.6: the marina office and the helipad desk (owned-craft.js)
}

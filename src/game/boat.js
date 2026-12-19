// Stage 28.2: boats. Four kinds, all built in code (a lofted V hull, then each kind's own deck, seats and gear), driven
// with an arcade boat model in simBoat (35a-step-drive.js calls it for v.isBoat, as it calls simHeli for helicopters):
//   - throttle pushes the boat up to its top speed through water drag; S slows it and then backs it up, slowly;
//   - the rudder turns it more the faster it goes (a little at a standstill with the throttle on), and the hull
//     slides out of a hard turn before the water grips it again; SPACE cuts the grip for a tighter, sliding turn;
//   - it floats at the water's level, bobs and rocks on the swell, lifts its bow as it gets going, leans into turns;
//   - shallow water grounds it (it grinds to a stop and can back off), dry land, quays, docks and bridge piers are
//     walls to it: it never drives up onto land;
//   - a wake and bow spray behind and around it, more the faster it goes.
// The boats wait at the docks (boat-docks.js BOAT_SPOTS) and go back there when left far away, as helicopters
// go back to their pads. Getting in and out: 05-player.js asks boatEnter / boatExitLocal here (step aboard from a
// dock, or climb aboard from the water; step off onto a dock beside you, or into the water and swim).
// Old map (?map=old): no water, so no boats.
import * as THREE from "three";
import { scene } from "./00-scene.js";
import { nearColliders } from "./01-city-layout.js";
import { terrainAt } from "./terrain.js";
import { ceilingAt } from "./decks.js";
import { HANDLING, car, glassMat, newVehicle, ownCar, set_car, vehicles, attachHeadlights } from "./04-vehicles.js";
import { player, session, spawnP } from "./05-player.js";
import { damageVehicle, repairVehicle, simNow } from "./10-damage-explosions.js";
import { landHeightAt } from "./02-city-build.js";
import { PLAY } from "./01-city-layout.js";
import { NEWMAP } from "./map-mode.js";
import { SWIM_DEPTH, WATER_Y, splash, waterAt } from "./water.js";
import { stopSwim } from "./swim.js";
import { BOAT_SPOTS } from "./boat-docks.js";

// L length, B beam, D draft (keel under the waterline), F freeboard (gunwale over it at the stern), sheer (how much
// higher the bow's gunwale is), top (the highest part over the waterline: what a dock or a bridge has to clear)
// maxSpd m/s, acc m/s², turn rad/s at speed, grip (how fast a slide dies), lean, lift (bow rise at full speed)
export const BOAT_TYPES = {
  motor: { name: "Bayrunner", L: 6.2, B: 2.3, D: 0.45, F: 0.75, sheer: 0.35, top: 1.9, maxSpd: 20, acc: 6.5, turn: 1.25, grip: 2.4, lean: 0.010, lift: 0.07, col: 0xf4f4f0, trim: 0x1f6fb0, mass: 1.1, camD: 9, camH: 3.4 },
  speed: { name: "Sea Viper", L: 7.6, B: 2.4, D: 0.4, F: 0.62, sheer: 0.22, top: 1.5, maxSpd: 31, acc: 9, turn: 1.15, grip: 2.0, lean: 0.009, lift: 0.1, col: 0xc8202a, trim: 0xf2f2ee, mass: 1.2, camD: 10, camH: 3.3 },
  cruiser: { name: "Harbor Queen", L: 10.5, B: 3.3, D: 0.7, F: 1.0, sheer: 0.45, top: 3.6, maxSpd: 15, acc: 3.6, turn: 0.75, grip: 2.8, lean: 0.006, lift: 0.04, col: 0xeef0f2, trim: 0x1d3a5a, mass: 2.4, camD: 14, camH: 5.2 },
  patrol: { name: "Coast Patrol", L: 8.4, B: 2.7, D: 0.55, F: 0.85, sheer: 0.35, top: 3.1, maxSpd: 26, acc: 7.5, turn: 1.1, grip: 2.6, lean: 0.009, lift: 0.08, col: 0xe8eaec, trim: 0xe8641c, mass: 1.7, camD: 11, camH: 4.0 },
};
export const BOAT_KINDS = Object.keys(BOAT_TYPES);
export const boatKindOfCol = (c) => BOAT_KINDS.find((k) => BOAT_TYPES[k].col === c) || "motor";

/* ---------------- the hull: cross sections lofted from the stern (t = 0) to the bow (t = 1) ---------------- */
function section(T, t) {
  const b = T.B / 2, hb = t < 0.55 ? b * (0.9 + 0.1 * (t / 0.55)) : b * Math.pow(Math.max(0, 1 - Math.pow((t - 0.55) / 0.45, 1.8)), 0.55);
  const keel = -T.D * (t < 0.62 ? 1 : 1 - 0.9 * Math.pow((t - 0.62) / 0.38, 1.4));
  const gun = T.F + T.sheer * t * t;
  const chineY = Math.max(keel + 0.05, -T.D * 0.32 * (t < 0.62 ? 1 : 1 - (t - 0.62) / 0.38));
  return { z: -T.L / 2 + t * T.L, hb, keel, gun, chine: chineY, cx: hb * 0.86 };
}
// one surface from a grid of points: rows along the length, columns across
function gridGeo(rows) {
  const pos = [];
  for (let r = 0; r < rows.length - 1; r++) for (let c = 0; c < rows[r].length - 1; c++) {
    const a = rows[r][c], b = rows[r][c + 1], d = rows[r + 1][c], e = rows[r + 1][c + 1];
    pos.push(...a, ...d, ...b, ...b, ...d, ...e);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}
const NS = 18;
function hullParts(T) {
  const S = [];
  for (let i = 0; i <= NS; i++) S.push(section(T, i / NS));
  // topsides (gunwale to chine) and the bottom (chine to keel), port to starboard
  const top = [], bot = [], stripe = [], cap = [];
  for (const s of S) {
    top.push([[-s.hb, s.gun, s.z], [-s.cx, s.chine, s.z]], [[s.cx, s.chine, s.z], [s.hb, s.gun, s.z]]);
    bot.push([[-s.cx, s.chine, s.z], [0, s.keel, s.z], [s.cx, s.chine, s.z]]);
    const at = (k, side) => [side * (s.hb + (s.cx - s.hb) * k) + side * 0.012, s.gun + (s.chine - s.gun) * k, s.z];
    stripe.push([at(0.16, -1), at(0.3, -1)], [at(0.3, 1), at(0.16, 1)]);
    const inn = Math.max(0, s.hb - 0.13);
    cap.push([[-s.hb, s.gun + 0.03, s.z], [-inn, s.gun + 0.03, s.z]], [[inn, s.gun + 0.03, s.z], [s.hb, s.gun + 0.03, s.z]]);
  }
  const side = (list, k) => list.filter((_, i) => i % 2 === k);
  const topsides = [gridGeo(side(top, 0)), gridGeo(side(top, 1))];
  const g = merge([...topsides, transom(S[0])]);
  return { hull: g, bottom: gridGeo(bot), stripe: merge([gridGeo(side(stripe, 0)), gridGeo(side(stripe, 1))]), cap: merge([gridGeo(side(cap, 0)), gridGeo(side(cap, 1))]), S };
}
function transom(s) {   // the flat stern
  const p = [[-s.hb, s.gun], [-s.cx, s.chine], [0, s.keel], [s.cx, s.chine], [s.hb, s.gun]], pos = [];
  for (let i = 1; i < p.length - 1; i++) pos.push(p[0][0], p[0][1], s.z, p[i + 1][0], p[i + 1][1], s.z, p[i][0], p[i][1], s.z);
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  return g;
}
function merge(list) {
  let n = 0; for (const g of list) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3);
  let o = 0;
  for (const g0 of list) { const g = g0.index ? g0.toNonIndexed() : g0; pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); o += g.attributes.position.count; }
  const m = new THREE.BufferGeometry();
  m.setAttribute("position", new THREE.BufferAttribute(pos, 3)); m.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  return m;
}
// a deck over the hull from t0 to t1 at the gunwale (foredeck) or level at y (the cockpit floor)
function deckGeo(S, i0, i1, y, inset = 0.02, crown = 0.06) {
  const rows = [];
  for (let i = i0; i <= i1; i++) {
    const s = S[i], w = Math.max(0, s.hb - inset), yy = y == null ? s.gun + 0.01 : y;
    rows.push([[w, yy, s.z], [0, yy + (y == null ? crown : 0), s.z], [-w, yy, s.z]]);
  }
  return gridGeo(rows);
}

/* ---------------- shared materials ---------------- */
let M = null;
function mats() {
  if (M) return M;
  const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.05, ...o });
  M = {
    bottomRed: std(0x7a1f1f, { roughness: 0.8, side: THREE.DoubleSide }),
    bottomBlue: std(0x1d2a44, { roughness: 0.8, side: THREE.DoubleSide }),
    // Depth only, after opaque interiors and before the transparent lake.
    dry: new THREE.MeshBasicMaterial({colorWrite:false, depthWrite:true, transparent:true}),
    deck: std(0xe8e2d4, { roughness: 0.85, side: THREE.DoubleSide }),
    teak: std(0x9a6a40, { roughness: 0.75 }),
    seat: std(0xf2efe6, { roughness: 0.7 }),
    dark: std(0x23262b, { roughness: 0.55, metalness: 0.3 }),
    metal: std(0xc8ccd2, { roughness: 0.3, metalness: 0.85 }),
    black: std(0x141518, { roughness: 0.5 }),
    red: new THREE.MeshStandardMaterial({ color: 0x400808, emissive: 0xff2233, emissiveIntensity: 1.2 }),
    blue: new THREE.MeshStandardMaterial({ color: 0x081040, emissive: 0x2a5cff, emissiveIntensity: 1.2 }),
    navG: new THREE.MeshStandardMaterial({ color: 0x0a3010, emissive: 0x22ff55, emissiveIntensity: 0.9 }),
    navR: new THREE.MeshStandardMaterial({ color: 0x300a0a, emissive: 0xff2a2a, emissiveIntensity: 0.9 }),
  };
  return M;
}
const _texCache = {};
function textTex(txt, fg, bg) {
  const k = txt + fg + bg;
  if (_texCache[k]) return _texCache[k];
  const c = document.createElement("canvas"); c.width = 512; c.height = 64;
  const g = c.getContext("2d");
  if (g) {
    g.fillStyle = bg; g.fillRect(0, 0, 512, 64);
    g.fillStyle = fg; g.font = "bold 44px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(txt, 256, 34);
  }
  const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding;
  return (_texCache[k] = t);
}

/* ---------------- building one boat ---------------- */
function mesh(v, geo, mat, x = 0, y = 0, z = 0, cast = true) {
  v.geoms.push(geo);
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = true;
  v.body.add(m);
  return m;
}
const bx = (v, w, h, d, mat, x, y, z, cast) => mesh(v, new THREE.BoxGeometry(w, h, d), mat, x, y, z, cast);
const cy = (v, r, h, mat, x, y, z, seg = 10, r1 = r) => mesh(v, new THREE.CylinderGeometry(r1, r, h, seg), mat, x, y, z);

export function buildBoat(kind = "motor", col) {
  const T = BOAT_TYPES[kind] || BOAT_TYPES.motor;
  const spec = HANDLING.boat_ || (HANDLING.boat_ = { maxSpd: 31, engine: 0, brake: 0, grip: 0, hbGrip: 0, steer: 0, wb: 3, mass: 1.5, camD: 10, camH: 3.6, seatY: 0.3 });
  const v = newVehicle("boat", { ...spec, maxSpd: T.maxSpd, mass: T.mass, camD: T.camD, camH: T.camH }, col ?? T.col);
  v.isBoat = true; v.boatKind = kind; v.bt = T; v.name = T.name; v.fitKey = "boat-" + kind;
  v.halfW = T.B / 2; v.halfL = T.L / 2; v.bodyY = 0.2; v.headZ = T.L / 2; v.half = T.L / 2 - T.B / 2 + 0.2; v.rad = T.B / 2;
  v.topH = T.top;
  v.paint.metalness = 0.1; v.paint.roughness = 0.35; v.paint.side = THREE.DoubleSide;
  const K = mats();
  const H = hullParts(T), S = H.S;
  const hull = mesh(v, H.hull, v.paint);
  v.dents.push({ mesh: hull, geo: H.hull, orig: H.hull.attributes.position.array.slice() });
  mesh(v, H.bottom, kind === "patrol" || kind === "speed" ? K.bottomBlue : K.bottomRed);
  v.trimMat = new THREE.MeshStandardMaterial({ color: T.trim, roughness: 0.45, metalness: 0.1, side: THREE.DoubleSide });
  (v.extraMats = v.extraMats || []).push(v.trimMat);
  mesh(v, H.stripe, v.trimMat, 0, 0, 0, false);
  mesh(v, H.cap, K.dark, 0, 0, 0, false);
  // the cockpit floor (aft) and the foredeck (forward), at heights that suit each kind
  const fi = Math.round(NS * (kind === "cruiser" ? 0.42 : kind === "speed" ? 0.6 : 0.68));
  // Seal the opening at the gunwale, following the same sections and
  // pitch/heel as the hull. From below the water the mask is back-facing.
  const lid = gridGeo(S.map(s => [[-s.hb, s.gun, s.z], [s.hb, s.gun, s.z]]));
  const dry = mesh(v, lid, K.dry, 0, 0, 0, false);
  v.waterMask = dry;
  dry.name = "cockpit water mask";
  dry.renderOrder = 1;
  dry.receiveShadow = false;
  dry.userData.noFit = true;
  const floorY = 0.05;
  mesh(v, deckGeo(S, 0, fi, floorY, 0.08), K.deck, 0, 0, 0, false);
  mesh(v, deckGeo(S, fi, NS, null, 0.01), K.deck);
  v.floorY = floorY;
  const sternZ = -T.L / 2;
  // navigation lights at the bow (green to starboard, red to port), as at sea
  const bow = S[NS - 2];
  bx(v, 0.08, 0.06, 0.12, K.navG, -bow.hb - 0.02, bow.gun + 0.02, bow.z, false);
  bx(v, 0.08, 0.06, 0.12, K.navR, bow.hb + 0.02, bow.gun + 0.02, bow.z, false);
  if (kind === "motor") dressMotor(v, T, K, floorY, sternZ);
  else if (kind === "speed") dressSpeed(v, T, K, floorY, sternZ);
  else if (kind === "cruiser") dressCruiser(v, T, K, floorY, sternZ, S, fi);
  else dressPatrol(v, T, K, floorY, sternZ, S);
  // one helm seat: the driver's door is a token (boats have no doors): it lets the seat code work as for cars
  v.doors.push({ pivot: new THREE.Group(), side: 1, hingeZ: v.helm.z + 0.52, open: 0, target: 0 });
  v.seatAt = () => v.helmSeat || (v.helmSeat = { x: v.helm.x, y: v.helm.y, z: v.helm.z, rec: 0, ok: true, leg: v.helm.leg ?? 1.45 });
  v.pos.y = WATER_Y;
  v.spool = 0; v.yawV = 0; v.wakeT = 0; v.home = null;
  return v;
}
// helm: where the driver's rig sits (body frame). A seated rig's hips are 0.42 over its origin, so the origin is the
// cushion's top less that.
function helm(v, x, cushion, z, leg) { v.helm = { x, y: cushion - 0.45, z, leg }; }
function seat(v, K, x, y, z, w = 0.6, d = 0.55) {
  bx(v, w, 0.12, d, K.seat, x, y + 0.06, z);
  bx(v, w, 0.5, 0.1, K.seat, x, y + 0.3, z - d / 2 + 0.05);
  bx(v, w * 0.8, y - v.floorY, d * 0.8, K.dark, x, (y + v.floorY) / 2, z, false);
}
function wheel(v, K, x, y, z, tilt = 0.9) {
  const w = mesh(v, new THREE.TorusGeometry(0.19, 0.025, 6, 16), K.black, x, y, z);
  w.rotation.x = tilt;
}
function outboard(v, K, x, z, big) {
  const s = big ? 1.25 : 1;
  // Tapered engine cowling with a wraparound trim band.
  const shell = new THREE.CylinderGeometry(0.215*s, 0.255*s, 0.55*s, 10);
  shell.scale(1, 1, 1.23);
  mesh(v, shell, K.dark, x, 0.75*s, z - 0.25);
  const band = new THREE.CylinderGeometry(0.244*s, 0.249*s, 0.055*s, 10, 1, true);
  band.scale(1, 1, 1.23);
  mesh(v, band, v.trimMat, x, 0.66*s, z - 0.25, false);
  bx(v, 0.14, 0.95 * s, 0.22, K.dark, x, 0.05, z - 0.35);
  bx(v, 0.24, 0.12, 0.36, K.black, x, -0.42 * s, z - 0.38);
  v.prop = cy(v, 0.13, 0.04, K.metal, x, -0.42 * s, z - 0.6, 6);
  v.prop.rotation.x = Math.PI / 2;
}
function dressMotor(v, T, K, fy, sz) {
  // a centre console with a windscreen and a wheel, a seat behind it, a bench at the stern, an outboard
  const cz = -0.2;
  bx(v, 0.8, 0.95, 0.75, v.paint, 0, fy + 0.48, cz);
  const ws = bx(v, 0.86, 0.36, 0.05, glassMat, 0, fy + 1.12, cz + 0.32); ws.rotation.x = -0.45;
  bx(v, 0.6, 0.06, 0.3, K.dark, 0, fy + 0.98, cz + 0.12);
  wheel(v, K, 0, fy + 1.05, cz - 0.42);
  seat(v, K, 0, fy + 0.62, cz - 1.15, 0.75);
  helm(v, 0, fy + 0.68, cz - 1.1, 1.3);
  bx(v, T.B - 0.5, 0.38, 0.5, K.seat, 0, fy + 0.2, sz + 0.55);
  outboard(v, K, 0, sz, false);
  for (const s of [-1, 1]) cy(v, 0.03, 0.5, K.metal, s * (T.B / 2 - 0.25), T.F + 0.25, T.L / 2 - 1.2, 5);   // bow rails
}
function dressSpeed(v, T, K, fy, sz) {
  // a low wrap-round windscreen, two bucket seats, the engine hatch behind them, racing stripes on the deck
  const wz = 0.55;
  const ws = bx(v, T.B - 0.4, 0.34, 0.05, glassMat, 0, T.F + 0.2, wz); ws.rotation.x = -0.6;
  bx(v, T.B - 0.35, 0.14, 0.55, v.paint, 0, T.F - 0.06, wz + 0.25);
  bx(v, 0.5, 0.1, 0.3, K.dark, 0.45, T.F - 0.05, wz);
  wheel(v, K, 0.45, T.F + 0.02, wz - 0.25, 1.0);
  seat(v, K, 0.45, fy + 0.42, wz - 0.95, 0.58);
  seat(v, K, -0.45, fy + 0.42, wz - 0.95, 0.58);
  helm(v, 0.45, fy + 0.48, wz - 0.9, 1.5);
  bx(v, T.B - 0.6, 0.32, 1.9, v.paint, 0, fy + 0.16, sz + 1.25);   // engine hatch
  for (const x of [-0.3, 0.3]) bx(v, 0.12, 0.33, 1.9, v.trimMat, x, fy + 0.165, sz + 1.25, false);
  for (const s of [-1, 1]) bx(v, 0.12, 0.02, 2.4, v.trimMat, s * 0.18, T.F + T.sheer * 0.6 + 0.04, T.L / 2 - 2.0, false);
  outboard(v, K, -0.45, sz, true); outboard(v, K, 0.45, sz, true);
}
function dressCruiser(v, T, K, fy, sz, S, fi) {
  // a cabin over the front half with windows all round, a raised helm behind it under a hard top, a swim platform,
  // rails round the foredeck
  const c0 = S[fi].z - 0.4, c1 = S[Math.round(NS * 0.86)].z, cw = T.B - 0.7, ch = 1.35;
  const y0 = T.F + 0.05;
  bx(v, cw, ch, c1 - c0, v.paint, 0, y0 + ch / 2, (c0 + c1) / 2);
  for (const s of [-1, 1]) bx(v, 0.04, 0.45, (c1 - c0) * 0.8, glassMat, s * (cw / 2 + 0.01), y0 + ch * 0.62, (c0 + c1) / 2, false);
  const fw = bx(v, cw - 0.2, 0.5, 0.05, glassMat, 0, y0 + ch * 0.6, c1 + 0.02, false); fw.rotation.x = -0.35;
  bx(v, cw + 0.1, 0.08, c1 - c0 + 0.2, v.trimMat, 0, y0 + ch + 0.04, (c0 + c1) / 2);
  // the helm station aft of the cabin: console, wheel, seat, and a hard top on four posts
  const hz = c0 - 0.6;
  bx(v, 0.9, 1.0, 0.5, v.paint, 0.55, fy + 0.5, hz + 0.1);
  wheel(v, K, 0.55, fy + 1.1, hz - 0.2);
  seat(v, K, 0.55, fy + 0.62, hz - 0.9, 0.7);
  helm(v, 0.55, fy + 0.68, hz - 0.85, 1.3);
  seat(v, K, -0.55, fy + 0.62, hz - 0.9, 0.7);
  bx(v, T.B - 0.4, 0.4, 0.55, K.seat, 0, fy + 0.2, sz + 1.0);   // the stern bench
  const tz0 = hz - 1.6, tz1 = c0 + 0.1;
  for (const x of [-1, 1]) for (const z of [tz0, tz1]) cy(v, 0.04, 2.05, K.metal, x * (T.B / 2 - 0.35), fy + 1.02 + 0.03, z, 6);
  bx(v, T.B - 0.4, 0.08, tz1 - tz0 + 0.4, v.trimMat, 0, fy + 2.1, (tz0 + tz1) / 2);
  bx(v, 0.6, 0.1, 0.6, K.dark, 0, fy + 2.2, (tz0 + tz1) / 2);   // radar dome base
  cy(v, 0.28, 0.22, K.seat, 0, fy + 2.36, (tz0 + tz1) / 2, 12);
  bx(v, T.B - 0.3, 0.08, 0.7, K.teak, 0, -0.05, sz - 0.33);   // swim platform
  for (const s of [-1, 1]) for (let i = fi + 1; i < NS - 1; i += 2) cy(v, 0.025, 0.55, K.metal, s * (S[i].hb - 0.12), S[i].gun + 0.28, S[i].z, 5);
  bx(v, 0.3, 0.3, 0.4, K.dark, 0, 0.0, sz - 0.05, false);   // inboard drive leg
}
function dressPatrol(v, T, K, fy, sz, S) {
  // a centre console under a T-top with a light bar, a wide bench, the service's markings on both sides, twin outboards
  const cz = 0.2;
  bx(v, 1.0, 1.0, 0.9, v.paint, 0, fy + 0.5, cz);
  const ws = bx(v, 1.05, 0.42, 0.05, glassMat, 0, fy + 1.2, cz + 0.4); ws.rotation.x = -0.4;
  wheel(v, K, 0, fy + 1.1, cz - 0.5);
  seat(v, K, 0, fy + 0.62, cz - 1.25, 0.95, 0.6);
  helm(v, 0, fy + 0.68, cz - 1.2, 1.3);
  for (const x of [-1, 1]) for (const z of [cz - 1.7, cz + 0.45]) cy(v, 0.045, 1.95, K.metal, x * 0.75, fy + 1.0 + 0.97, z, 6);
  bx(v, 1.8, 0.1, 2.6, K.dark, 0, fy + 2.0, cz - 0.6);
  // the light bar: red and blue, flashing while someone drives it with the lights on (28.4 uses them in chases)
  v.lbR = new THREE.MeshStandardMaterial({ color: 0x400808, emissive: 0xff2233, emissiveIntensity: 0.15 });
  v.lbB = new THREE.MeshStandardMaterial({ color: 0x081040, emissive: 0x2a5cff, emissiveIntensity: 0.15 });
  bx(v, 0.6, 0.12, 0.22, v.lbR, -0.32, fy + 2.11, cz - 0.6, false);
  bx(v, 0.6, 0.12, 0.22, v.lbB, 0.32, fy + 2.11, cz - 0.6, false);
  cy(v, 0.03, 0.9, K.metal, 0, fy + 2.5, cz - 1.5, 5);   // antenna
  bx(v, T.B - 0.5, 0.38, 0.5, K.seat, 0, fy + 0.2, sz + 0.6);
  outboard(v, K, -0.5, sz, true); outboard(v, K, 0.5, sz, true);
  // the markings: an orange band (the stripe) and the name on both bows
  const mat = new THREE.MeshBasicMaterial({ map: textTex("COAST PATROL", "#16314f", "#e8eaec"), transparent: false });
  v.extraMats.push(mat);
  const s = S[Math.round(NS * 0.55)];
  for (const side of [-1, 1]) {
    const p = mesh(v, new THREE.PlaneGeometry(2.6, 0.32), mat, side * (s.hb + 0.03), s.gun - 0.32, s.z, false);
    p.rotation.y = side * Math.PI / 2;
  }
}

/* ---------------- the ride ---------------- */
const _f = new THREE.Vector3();
// sample points round the hull (body frame x, z): bow, two shoulders, two stern corners
function hullPts(v) {
  const T = v.bt, h = T.L / 2, b = T.B / 2;
  return v._pts || (v._pts = [[0, h], [b * 0.5, h * 0.75], [-b * 0.5, h * 0.75], [b * 0.8, h * 0.45], [-b * 0.8, h * 0.45], [b * 0.9, -h * 0.85], [-b * 0.9, -h * 0.85], [b * 0.95, 0], [-b * 0.95, 0]]);
}
// is the boat, centred at x, z facing h, clear of land, docks and things overhead it can't pass under?
export function clearAt(v, x, z, h) {
  const c = Math.cos(h), s = Math.sin(h), T = v.bt;
  for (const [lx, lz] of hullPts(v)) {
    const wx = x + lx * c + lz * s, wz = z - lx * s + lz * c;
    if (terrainAt(wx, wz) > WATER_Y - 0.12) return false;                       // dry land (a beach, a bank, a quay)
    if (ceilingAt(wx, wz, v.pos.y - T.D) < Math.max(v.pos.y + T.top, WATER_Y + 4.5)) return false;   // a dock or a pier: boats never go under one (bridges are higher)
  }
  return true;
}
const LEFT = (h, o) => o.set(Math.cos(h), 0, -Math.sin(h));
export function simBoat(v, dt, inp) {
  const T = v.bt;
  if (!NEWMAP) return false;
  const pilot = !!inp && !v.wreck && v.health > 0;
  v.spool = THREE.MathUtils.clamp(v.spool + (pilot ? 1.2 : -0.5) * dt, 0, 1);
  const fx = Math.sin(v.heading), fz = Math.cos(v.heading);
  LEFT(v.heading, _f);
  let fs = v.vel.x * fx + v.vel.z * fz, ls = v.vel.x * _f.x + v.vel.z * _f.z;
  const w = waterAt(v.pos.x, v.pos.z);
  const depth = w ? w.y - w.bed : 0;
  const aground = !w || depth < T.D + 0.15;
  const thr = pilot ? (inp.f ? 1 : 0) - (inp.b ? 1 : 0) : 0;
  const steer = pilot ? inp.steer || 0 : 0, slide = pilot && inp.hb;
  // throttle and drag
  if (thr > 0) fs += T.acc * thr * (1 - Math.max(0, fs) / T.maxSpd) * dt * (aground ? 0.15 : 1);
  else if (thr < 0) fs += (fs > 0.5 ? -T.acc * 1.1 : -T.acc * 0.45 * (1 + fs / (T.maxSpd * 0.35))) * dt * (aground ? 0.6 : 1);
  fs *= Math.exp(-(thr ? 0.06 : 0.45) * dt - (aground ? 2.5 * dt : 0));
  ls *= Math.exp(-(slide ? T.grip * 0.25 : T.grip) * dt - (aground ? 3 * dt : 0));
  // turning: the rudder bites with speed; the motor's thrust turns it a little at a standstill; backing up turns the
  // other way, as with a car
  const bite = THREE.MathUtils.clamp(Math.abs(fs) / 7, 0, 1) + (thr ? 0.25 : 0);
  const yawT = steer * T.turn * Math.min(1, bite) * (fs < -0.3 ? -1 : 1) * (slide ? 1.35 : 1) * (1 - 0.35 * Math.max(0, fs / T.maxSpd - 0.6));
  v.yawV = (v.yawV || 0) + (yawT - (v.yawV || 0)) * Math.min(1, 3.2 * dt);
  v.heading += v.yawV * dt;
  // a turn throws the hull outward: some of the forward speed becomes a slide (it carries on the way it was going)
  ls -= v.yawV * fs * 0.12 * dt * (slide ? 3 : 1);
  const nfx = Math.sin(v.heading), nfz = Math.cos(v.heading);
  LEFT(v.heading, _f);
  v.vel.set(nfx * fs + _f.x * ls, 0, nfz * fs + _f.z * ls);
  // move, sliding along a shore or a quay rather than stopping dead
  const x0 = v.pos.x, z0 = v.pos.z, nx = x0 + v.vel.x * dt, nz = z0 + v.vel.z * dt;
  let hit = 0;
  if (clearAt(v, nx, nz, v.heading)) { v.pos.x = nx; v.pos.z = nz; }
  else if (clearAt(v, nx, z0, v.heading)) { v.pos.x = nx; hit = Math.abs(v.vel.z); v.vel.z *= -0.2; }
  else if (clearAt(v, x0, nz, v.heading)) { v.pos.z = nz; hit = Math.abs(v.vel.x); v.vel.x *= -0.2; }
  else {
    hit = Math.hypot(v.vel.x, v.vel.z); v.vel.multiplyScalar(-0.25);
    if (!clearAt(v, x0, z0, v.heading)) v.heading -= v.yawV * dt;   // the turn itself swung it into the bank: undo it
    v.yawV = 0;
  }
  // walls and solid things at the waterline (bridge piers, quay walls, moored hulls, buoys): pushed out of them
  const bot = v.pos.y - T.D, topY = v.pos.y + T.top, c = Math.cos(v.heading), s = Math.sin(v.heading), R = T.B / 2 + 0.05;
  for (const lz of [-T.L * 0.32, 0, T.L * 0.32]) {
    const cx = v.pos.x + lz * s, cz = v.pos.z + lz * c;
    for (const col of nearColliders(cx, cz, R + 1)) {
      if (col.y0 > topY || col.h < bot) continue;
      const qx = THREE.MathUtils.clamp(cx, col.x0, col.x1), qz = THREE.MathUtils.clamp(cz, col.z0, col.z1);
      let dx = cx - qx, dz = cz - qz, d = Math.hypot(dx, dz);
      if (d >= R) continue;
      if (d < 1e-4) { dx = cx - (col.x0 + col.x1) / 2; dz = cz - (col.z0 + col.z1) / 2; d = Math.hypot(dx, dz) || 1; }
      const nxn = dx / d, nzn = dz / d, pen = R - Math.min(d, R);
      v.pos.x += nxn * pen; v.pos.z += nzn * pen;
      const vn = v.vel.x * nxn + v.vel.z * nzn;
      if (vn < 0) { v.vel.x -= 1.25 * vn * nxn; v.vel.z -= 1.25 * vn * nzn; hit = Math.max(hit, -vn); }
    }
  }
  if (hit > 4) {
    damageVehicle(v, (hit - 4) * 3 * (v === car && session.mode === "drive" ? 1 : 0.5), v.pos.x + nfx * T.L * 0.45, v.pos.z + nfz * T.L * 0.45);
    if (hit > 6) splash(v.pos.x + nfx * T.L * 0.5, WATER_Y, v.pos.z + nfz * T.L * 0.5, 16, 1.1);
  }
  // the open sea's edge: the play area stops there
  v.pos.x = THREE.MathUtils.clamp(v.pos.x, PLAY.x0 + 4, PLAY.x1 - 4);
  v.pos.z = THREE.MathUtils.clamp(v.pos.z, PLAY.z0 + 4, PLAY.z1 - 4);
  // float: at the surface, riding the swell; aground it sits on the bed
  const w2 = waterAt(v.pos.x, v.pos.z);
  const t = simNow, sp = Math.hypot(v.vel.x, v.vel.z), sk = sp / T.maxSpd;
  const swell = 0.07 * Math.sin(t * 1.3 + v.pos.x * 0.07) + 0.04 * Math.sin(t * 2.1 + v.pos.z * 0.09);
  let yT = (w2 ? w2.y : WATER_Y) + swell * (1 - 0.5 * sk) + T.lift * 2 * sk * sk;
  if (w2) yT = Math.max(yT, Math.min(w2.y, w2.bed + T.D) - 0.02); else yT = Math.max(terrainAt(v.pos.x, v.pos.z) + T.D, yT - 0.3);
  // Wrecks flood over eight seconds and settle keel-down on the actual bed.
  const flood = v.wreck && w2 ? THREE.MathUtils.smoothstep(v.burnT, 0, 8) : 0;
  if (flood) yT += (w2.bed + T.D - yT) * flood;
  v.waterMask.visible = flood < 0.08;
  v.pos.y += (yT - v.pos.y) * Math.min(1, 4 * dt);
  v.vy = 0; v.airborne = false;
  // trim and heel: the bow rises as it gets going (most just before it planes), it heels into a turn, it rocks
  const acc = (fs - (v._fs || 0)) / Math.max(dt, 1e-3); v._fs = fs;
  const pitchT = -T.lift * (Math.sin(Math.min(1, sk * 1.4) * Math.PI) * 0.8 + sk) - THREE.MathUtils.clamp(acc * 0.004, -0.03, 0.04);
  const rollT = THREE.MathUtils.clamp(v.yawV * fs * T.lean, -0.22, 0.22);
  v.pitch += (pitchT - v.pitch) * Math.min(1, 2.2 * dt);
  v.roll += (rollT - v.roll) * Math.min(1, 2.5 * dt);
  const rk = (1 - 0.6 * sk) * (aground ? 0.2 : 1);
  v.group.position.copy(v.pos); v.group.rotation.y = v.heading;
  // Keep the stern lip above the water even when planing into a tight turn.
  const heel = v.roll + 0.03 * rk * Math.sin(t * 0.9 + v.pos.x * 0.05);
  const pitch = v.pitch + 0.018 * rk * Math.sin(t * 1.1 + v.pos.z * 0.05);
  const free = T.F * Math.cos(heel) - T.B * 0.45 * Math.abs(Math.sin(heel)) + v.pos.y - WATER_Y;
  v.body.rotation.set(Math.max(pitch, -Math.atan2(Math.max(0, free - 0.06), T.L / 2)), 0, heel + flood * 0.33);
  if (v.prop) v.prop.rotation.y += v.spool * (8 + 40 * Math.abs(thr)) * dt;
  if (v.lbR) { const on = pilot && (v === car || v.guard) && v.sirenOn; const p = Math.sin(t * 14) > 0; v.lbR.emissiveIntensity = on ? (p ? 2.2 : 0.15) : 0.15; v.lbB.emissiveIntensity = on ? (p ? 0.15 : 2.2) : 0.15; }
  if (!v.wreck) wake(v, sp, fs, thr, dt, w2);
  if (!pilot) boatDrift(v);
  return false;
}
// white water: a trail behind the stern, spray off the bow at speed, churn from the motor under throttle
function wake(v, sp, fs, thr, dt, w) {
  if (!w || sp < 1.2) return;
  const T = v.bt, s = Math.sin(v.heading), c = Math.cos(v.heading), sk = Math.min(1, sp / T.maxSpd);
  v.wakeT += dt * (8 + 30 * sk);
  const near = Math.hypot(v.pos.x - player.pos.x, v.pos.z - player.pos.z) < 160;
  if (!near) { v.wakeT = 0; return; }
  while (v.wakeT > 1) {
    v.wakeT -= 1;
    const side = Math.random() < 0.5 ? -1 : 1, back = -T.L / 2 - 0.2;
    const lx = side * (T.B * 0.3 + Math.random() * 0.4), wx = v.pos.x + lx * c + back * s, wz = v.pos.z - lx * s + back * c;
    spawnP(wx, w.y + 0.05, wz, -v.vel.x * 0.15 + side * c * 1.2, 0.3 + sk * 1.2, -v.vel.z * 0.15 - side * s * 1.2, 0.35 + sk * 0.6, 0.9 + sk * 0.8, 0xf2fbff, 0.8);
    if (sk > 0.35 && Math.random() < 0.6) {   // bow spray out to the sides
      const bz = T.L * 0.3, bxl = side * T.B * 0.48, sx = v.pos.x + bxl * c + bz * s, sz = v.pos.z - bxl * s + bz * c;
      spawnP(sx, w.y + 0.15, sz, side * c * (2 + 3 * sk) + v.vel.x * 0.5, 1.2 + 2.2 * sk, -side * s * (2 + 3 * sk) + v.vel.z * 0.5, 0.25 + 0.3 * sk, 0.5, 0xffffff, 0.85);
    }
  }
  if (thr && Math.random() < dt * 20) {
    const back = -T.L / 2 - 0.5;
    spawnP(v.pos.x + back * s, w.y + 0.02, v.pos.z + back * c, (Math.random() - 0.5), 0.6, (Math.random() - 0.5), 0.3, 0.6, 0xe6f6ff, 0.7);
  }
}

/* ---------------- docks: where the boats wait, and going home ---------------- */
export const BOATS = [];
export function initBoats() {
  BOATS.length = 0;
  if (!NEWMAP) return;
  for (const sp of BOAT_SPOTS) {
    const v = buildBoat(sp.kind);
    v.home = sp;
    placeHome(v);
    v.berth = BOATS.length;
    BOATS.push(v);
  }
}
function placeHome(v) {
  v.waterMask.visible = true;
  const sp = v.home;
  v.pos.set(sp.x, WATER_Y, sp.z); v.heading = sp.h; v.vel.set(0, 0, 0); v.yawV = 0; v.spool = 0; v.pitch = 0; v.roll = 0;
  v.group.position.copy(v.pos); v.group.rotation.y = v.heading; v.body.rotation.set(0, 0, 0);
}
export function boatHome(v) {
  if (!v.home) return;
  if (v.wreck || v.health < 100) repairVehicle(v);
  placeHome(v);
  if (car === v && session.mode === "foot") { set_car(ownCar); attachHeadlights(ownCar); }
}
// a boat left adrift far from its dock (and from you) goes back there, as helicopters do; a wreck after a while
function boatDrift(v) {
  if (!v.home || (v === car && session.mode !== "foot")) return;
  v._chk = (v._chk || 0) + 1;
  if (v._chk % 30) return;
  const away = Math.hypot(v.pos.x - v.home.x, v.pos.z - v.home.z) > 20;
  const youFar = Math.hypot(player.pos.x - v.pos.x, player.pos.z - v.pos.z) > 120 && Math.hypot(player.pos.x - v.home.x, player.pos.z - v.home.z) > 90;
  if ((v.wreck && v.burnT > 20) || (away && youFar)) boatHome(v);
}

/* ---------------- getting in and out (05-player.js) ---------------- */
// One continuous path in the rocking boat frame. Lift outside the hull,
// cross above the rail, then lower onto the cushion. Reverse to step off.
export function boardArc(out, outside, seat, progress, v) {
  const smooth = (lo, hi) => THREE.MathUtils.smoothstep(progress, lo, hi);
  const across = smooth(0.24, 0.86);
  const high = Math.max(outside.y, v.bt.F + v.bt.sheer + 0.14, seat.y + 0.55);
  out.lerpVectors(outside, seat, across);
  out.y = THREE.MathUtils.lerp(outside.y, high, smooth(0, 0.34))
    + 0.12 * Math.sin(Math.PI * progress) + (seat.y - high) * smooth(0.68, 1);
}

// step aboard: no door to walk round to; from a dock or from the water you go straight to the helm
export function boatEnter(ch, v) {
  if (ch === player) stopSwim();
  ch.door = 0; ch.path = [];
  v.doors[0].target = 1;   // (the token door "opens" at once: it's what lets the seat code begin)
  ch.seq = { phase: "open", t: 0 };
}
// where you go when you leave the boat (body frame, written into out): onto a dock beside the boat if there's one
// within reach (either side, or off the bow), else over the side into the water. Also sets ch.boatOff, the world
// height to stand at (a dock) or null (the water: you swim)
const _o = new THREE.Vector3();
export function boatExitLocal(v, ch, out) {
  const T = v.bt, c = Math.cos(v.heading), s = Math.sin(v.heading);
  let best = null;
  const cand = [];
  for (let lz = -T.L / 2 + 0.6; lz <= T.L / 2 - 0.6 + 1e-6; lz += (T.L - 1.2) / 8) for (const sx of [1, -1]) cand.push([sx * (T.B / 2 + 0.75), lz]);
  cand.push([0, T.L / 2 + 0.8], [0, -T.L / 2 - 0.8]);
  for (const [lx, lz] of cand) {
    _o.set(v.pos.x + lx * c + lz * s, 0, v.pos.z - lx * s + lz * c);
    const g = landHeightAt(_o.x, _o.z, v.pos.y + 3.4);
    if (g <= WATER_Y + 0.05 || g > v.pos.y + 3.4) continue;
    const d = Math.hypot(lx - v.helm.x, lz - v.helm.z);   // the nearest deck to the helm
    if (!best || d < best.d) best = { lx, lz, g, d };
  }
  if (best) { out.set(best.lx, best.g - v.pos.y, best.lz); ch.boatOff = best.g; }
  else { out.set(T.B / 2 + 0.7, -SWIM_DEPTH, -0.3); ch.boatOff = null; }
  return out;
}
// at the end of getting out: stand on the dock, or drop into the water swimming
export function boatExitDone(v, ch) {
  if (ch.boatOff != null) { ch.pos.y = ch.boatOff; return; }
  const w = waterAt(ch.pos.x, ch.pos.z);
  ch.pos.y = (w ? w.y : WATER_Y) - SWIM_DEPTH;
  if (ch === player) splash(ch.pos.x, w ? w.y : WATER_Y, ch.pos.z, 10, 0.6);
}
export const boatsInScene = () => BOATS.filter((v) => v.group.parent === scene && vehicles.includes(v));

// Coast Patrol launch. Seated pilot under the T-top in a high visibility flotation vest.
export function fitGuard(v) {
  const K = mats(), z = v.helm.z;
  const vest = new THREE.MeshStandardMaterial({ color: 0xed641c, roughness: 0.85 });
  const skin = new THREE.MeshStandardMaterial({ color: 0xa76d4a, roughness: 0.9 });
  v.extraMats.push(vest, skin);
  bx(v,0.45,0.61,0.28,K.dark,0,1.13,z);
  bx(v,0.48,0.43,0.32,vest,0,1.19,z);
  bx(v,0.49,0.06,0.33,K.deck,0,1.24,z);
  cy(v,0.15,0.31,skin,0,1.57,z);
  cy(v,0.17,0.1,K.dark,0,1.73,z);
  bx(v,0.29,0.03,0.18,K.dark,0,1.7,z+0.15);
  for (const s of [-1,1]) {
    bx(v,0.16,0.16,0.57,K.dark,s*0.12,0.84,z+0.23);
    bx(v,0.15,0.48,0.16,K.dark,s*0.12,0.59,z+0.47);
    bx(v,0.13,0.14,0.63,K.dark,s*0.25,1.21,z+0.28).rotation.x=0.28;
    cy(v,0.075,0.13,skin,s*0.24,1.12,z+0.62);
  }
}

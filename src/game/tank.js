// Stage 25.1 / 25.2: the TANK. A drivable vehicle like any car (same object, doors, seat, damage, online sync), with:
//  - a detailed code-built model: a sloped, bevelled hull with fenders and side skirts, tracks that run round a front
//    sprocket, six road wheels and a rear idler (the track belt is one ribbon per side; its tread texture scrolls with
//    the ground speed, each side on its own so a turn on the spot shows the tracks going opposite ways), a faceted
//    turret with a commander's cupola, hatches, periscopes, smoke launchers, a rear basket and an antenna, and a long
//    gun with a mantlet, a bore evacuator and a muzzle brake. Fictional paint: a two-tone camo pattern, the
//    DRIFT DISTRICT GUARD chevron and a hull number. No real army's markings.
//  - handling (HANDLING.tank in 04-vehicles): slow and very heavy, turns on the spot when nearly stopped
//    (34-vehicle-physics), armour (v.armor): crashes, bullets and blasts do a third of the damage; a direct hit from a
//    rocket or a tank shell takes about a third of its health instead of blowing it up (10-damage-explosions).
//  - the turret follows the crosshair (it turns at a set speed, the gun lifts and dips a little), and the cannon
//    fires on the attack button with a reload (TANK.reload): the shell is the game's rocket (10-damage-explosions:
//    hits, blasts, chain reactions, friends see it through net-rockets.js), with a muzzle blast, smoke, the gun
//    recoiling and the hull rocking.
//  - free roam (25.2): three parked in the TANK YARD at the docks (tank-yard.js). Taking one from the yard draws a
//    little police interest; firing the cannon draws a lot (crime "tank"). A bay refills TANK.refill seconds after
//    its tank has gone, only while nobody stands near it; tanks left far away are cleared, so there are never more
//    than TANK.max in the world.
import * as THREE from "three";
import { BufferGeometryUtils } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { HANDLING, car, disposeVehicle, headLampMat, newVehicle, reflectList, vehicles } from "./04-vehicles.js";
import { session, spawnP } from "./05-player.js";
import { keys } from "./06-skids-input.js";
import { rr2 } from "./07-traffic.js";
import { boomFx, camShake, fireRocket, set_camShake } from "./10-damage-explosions.js";
import { crime } from "./11-wanted.js";
import { overlayT } from "./14-law-loop.js";
import { mouse, shotsHeard } from "./18-combat-core.js";
import { heliAim, wheelOpen } from "./20-weapons.js";
import { actBlocks } from "./activity.js";
import { cnv, toTex } from "./interior-kit.js";

export const TANK = {
  reload: 2.6, shellSpeed: 105, armor: 0.32, hitDmg: 110, traverse: 1.25, elev: [-0.12, 0.32], elevRate: 0.6,
  max: 6, refill: 90, keepR: 230, yardR: 320,
};
export const tankStats = { built: 0, fired: 0, live: 0 };

/* ---------------- shared pieces (made once) ---------------- */
let G = null;   // geometries and textures every tank shares
const nonIdx = (g) => (g.index ? g.toNonIndexed() : g);
function merge(list) {
  const parts = list.map((g) => { const n = nonIdx(g); if (!n.attributes.uv) n.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(n.attributes.position.count * 2), 2)); return n; });
  for (const p of parts) for (const k of Object.keys(p.attributes)) if (k !== "position" && k !== "normal" && k !== "uv") p.deleteAttribute(k);
  return BufferGeometryUtils.mergeBufferGeometries(parts, false);
}
const box = (w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) => { const g = new THREE.BoxGeometry(w, h, d); if (rx || ry || rz) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz))); return g.translate(x, y, z); };
const cylX = (r, w, x, y, z, seg = 16) => new THREE.CylinderGeometry(r, r, w, seg).rotateZ(Math.PI / 2).translate(x, y, z);
const cylZ = (r0, r1, len, x, y, z, seg = 14) => new THREE.CylinderGeometry(r1, r0, len, seg).rotateX(Math.PI / 2).translate(x, y, z + len / 2);
const cylY = (r, h, x, y, z, seg = 14) => new THREE.CylinderGeometry(r, r, h, seg).translate(x, y, z);
// a side profile (z, y) pushed across x (centred), corners bevelled
function profile(pts, width, bev = 0.03) {
  const sh = new THREE.Shape(); pts.forEach(([z, y], i) => (i ? sh.lineTo(z, y) : sh.moveTo(z, y)));
  const g = new THREE.ExtrudeGeometry(sh, { depth: width - 2 * bev, bevelEnabled: bev > 0, bevelThickness: bev, bevelSize: bev, bevelSegments: 1 });
  return g.rotateY(-Math.PI / 2).translate(width / 2 - bev, 0, 0);
}
// a top view (x, z) pushed up h, with the sides chamfered (the turret)
function plan(pts, h, bev) {
  const sh = new THREE.Shape(); pts.forEach(([x, z], i) => (i ? sh.lineTo(x, -z) : sh.moveTo(x, -z)));
  const g = new THREE.ExtrudeGeometry(sh, { depth: h - 2 * bev, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: 2 });
  return g.rotateX(-Math.PI / 2).translate(0, bev, 0);
}
// the track: the belt round the sprocket, the road wheels, the idler and the return rollers (their convex hull),
// as one ribbon with an outer and an inner face; v runs along the belt (link pitch) so the tread scrolls on it
export const TRACK = { x: 1.38, w: 0.62, t: 0.075, pitch: 0.36,
  wheels: [2.35, 1.42, 0.49, -0.44, -1.37, -2.3], wy: 0.4, wr: 0.36, spr: [3.06, 0.7, 0.34], idl: [-3.1, 0.62, 0.32], roll: [1.55, 0.02, -1.5] };
function trackGeo() {
  const C = [[TRACK.spr[0], TRACK.spr[1], TRACK.spr[2]], [TRACK.idl[0], TRACK.idl[1], TRACK.idl[2]], ...TRACK.wheels.map((z) => [z, TRACK.wy, TRACK.wr]), ...TRACK.roll.map((z) => [z, 0.93, 0.1])];
  const pts = [], N = 220;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2, dz = Math.cos(a), dy = Math.sin(a);
    let best = -1e9, bp = null;
    for (const [z, y, r] of C) { const s = z * dz + y * dy + r; if (s > best + 1e-6) { best = s; bp = [z + r * dz, y + r * dy, dz, dy]; } }
    const L = pts[pts.length - 1];
    if (!L || Math.hypot(bp[0] - L[0], bp[1] - L[1]) > 1e-4) pts.push(bp);
  }
  pts.push(pts[0]);
  const pos = [], nor = [], uv = [];
  let s = 0;
  const hw = TRACK.w / 2, T = TRACK.t;
  for (let i = 0; i < pts.length - 1; i++) {
    const [z0, y0, nz0, ny0] = pts[i], [z1, y1, nz1, ny1] = pts[i + 1];
    const ds = Math.hypot(z1 - z0, y1 - y0), v0 = s / TRACK.pitch, v1 = (s + ds) / TRACK.pitch; s += ds;
    for (const [off, flip] of [[T, 1], [0, -1]]) {   // outer face (pushed out by the belt's thickness), inner face
      const a0 = [z0 + nz0 * off, y0 + ny0 * off], a1 = [z1 + nz1 * off, y1 + ny1 * off];
      const quad = [[-hw, a0, v0, nz0, ny0], [hw, a0, v0, nz0, ny0], [hw, a1, v1, nz1, ny1], [-hw, a1, v1, nz1, ny1]];
      const tri = flip > 0 ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3];
      for (const k of tri) { const [x, [z, y], vv, nz, ny] = quad[k]; pos.push(x, y, z); nor.push(0, ny * flip, nz * flip); uv.push(x > 0 ? 1 : 0, vv); }
    }
  }
  // the belt's edges (so it isn't paper thin from the side)
  for (let i = 0; i < pts.length - 1; i++) {
    const [z0, y0, nz0, ny0] = pts[i], [z1, y1, nz1, ny1] = pts[i + 1];
    for (const sx of [-hw, hw]) {
      const q = [[z0, y0], [z1, y1], [z1 + nz1 * T, y1 + ny1 * T], [z0 + nz0 * T, y0 + ny0 * T]];
      const tri = sx > 0 ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3];
      for (const k of tri) { pos.push(sx, q[k][1], q[k][0]); nor.push(Math.sign(sx), 0, 0); uv.push(0.5, 0.5); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  return g;
}
function treadTex() {
  const [c, g] = cnv(64, 128);
  g.fillStyle = "#1f2022"; g.fillRect(0, 0, 64, 128);
  for (let k = 0; k < 2; k++) {   // two links per repeat
    const y = k * 64;
    g.fillStyle = "#3b3d40"; g.fillRect(3, y + 4, 58, 52);                      // the shoe
    g.fillStyle = "#55585c"; g.fillRect(3, y + 22, 58, 12);                     // the grouser bar across it
    g.fillStyle = "#6b6e72"; g.fillRect(3, y + 22, 58, 3);
    g.fillStyle = "#141516"; g.fillRect(28, y + 4, 8, 52);                      // the guide horn slot
    g.fillStyle = "#2a2b2d"; g.fillRect(0, y + 58, 64, 6);                      // the hinge between links
    g.fillStyle = "#77797c"; for (const x of [8, 56]) { g.beginPath(); g.arc(x, y + 61, 2.5, 0, 7); g.fill(); }
  }
  const t = toTex(c, { repeat: true }); t.wrapS = THREE.ClampToEdgeWrapping; return t;
}
function camoTex() {
  const [c, g] = cnv(256, 256);
  g.fillStyle = "#ffffff"; g.fillRect(0, 0, 256, 256);
  let s = 41; const R = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (const [col, n] of [["#b9b9b9", 16], ["#7d7d7d", 12]]) {
    g.fillStyle = col;
    for (let i = 0; i < n; i++) {
      const x = R() * 256, y = R() * 256, r = 14 + R() * 26;
      for (const ox of [-256, 0, 256]) for (const oy of [-256, 0, 256]) {
        g.beginPath(); g.ellipse(x + ox, y + oy, r * (1 + R() * 0.8), r * 0.7, R() * 3, 0, 7); g.fill();
      }
    }
  }
  for (let i = 0; i < 2500; i++) { g.fillStyle = `rgba(0,0,0,${0.03 + R() * 0.05})`; g.fillRect(R() * 256, R() * 256, 2, 2); }   // wear
  const t = toTex(c, { repeat: true }); t.repeat.set(0.35, 0.35); return t;
}
// the turret side marking: the DRIFT DISTRICT GUARD chevron in a ring, and the hull number
function markTex(num) {
  const [c, g] = cnv(256, 128);
  g.clearRect(0, 0, 256, 128);
  g.strokeStyle = "rgba(236,232,214,0.9)"; g.lineWidth = 6; g.beginPath(); g.arc(56, 64, 40, 0, 7); g.stroke();
  g.fillStyle = "rgba(236,232,214,0.9)";
  g.beginPath(); g.moveTo(30, 50); g.lineTo(56, 34); g.lineTo(82, 50); g.lineTo(82, 64); g.lineTo(56, 48); g.lineTo(30, 64); g.closePath(); g.fill();
  g.beginPath(); g.moveTo(30, 72); g.lineTo(56, 56); g.lineTo(82, 72); g.lineTo(82, 86); g.lineTo(56, 70); g.lineTo(30, 86); g.closePath(); g.fill();
  g.font = "700 54px 'Arial Narrow', Arial, sans-serif"; g.textAlign = "left"; g.textBaseline = "middle";
  g.fillText(num, 112, 58);
  g.font = "700 16px Arial, sans-serif"; g.fillText("D.D. GUARD", 114, 98);
  return toTex(c);
}
function shared() {
  if (G) return G;
  // hull: the lower tub between the tracks, the upper hull and fenders over them (sloped glacis, sloped rear)
  const hullP = merge([
    profile([[-3.25, 0.34], [2.7, 0.34], [3.45, 0.96], [3.45, 1.06], [-3.36, 1.06], [-3.36, 0.6]], 2.12),
    profile([[3.62, 1.02], [3.62, 1.13], [2.15, 1.58], [-2.85, 1.62], [-3.38, 1.37], [-3.38, 1.02]], 3.44),
    // side skirts: four panels each side, a hand's width apart, over the top of the tracks
    ...[-1, 1].flatMap((sx) => [[2.05, 1.25], [0.85, 1.15], [-0.4, 1.25], [-1.75, 1.35]].map(([z, l]) => box(0.05, 0.42, l, sx * 1.735, 0.83, z, 0, 0, sx * -0.06))),
    // storage bins on the rear fenders, the front fender tips
    ...[-1, 1].flatMap((sx) => [box(0.42, 0.34, 1.0, sx * 1.42, 1.3, -2.15), box(0.42, 0.26, 0.7, sx * 1.42, 1.26, -0.95), box(0.62, 0.05, 0.42, sx * 1.38, 1.1, 3.62, -0.35)]),
    // driver's hatch and its ring on the front deck
    cylY(0.36, 0.06, -0.55, 1.6, 2.1, 18), cylY(0.3, 0.06, -0.55, 1.66, 2.1, 18),
  ]);
  const hullD = merge([
    // engine deck: grilles (slats) and the exhaust box at the back
    ...Array.from({ length: 9 }, (_, k) => box(2.2, 0.05, 0.06, 0, 1.64, -1.55 - k * 0.14)),
    box(2.3, 0.04, 1.35, 0, 1.615, -2.1),
    box(1.6, 0.38, 0.22, 0, 1.15, -3.45), ...Array.from({ length: 6 }, (_, k) => box(1.5, 0.03, 0.06, 0, 1.0 + k * 0.06, -3.57)),
    // tow hooks, spare track links on the glacis, the driver's periscopes, the light guards, tools on the deck
    ...[-0.75, 0.75].flatMap((x) => [box(0.12, 0.18, 0.3, x, 0.72, 3.48), box(0.12, 0.18, 0.3, x, 0.72, -3.4)]),
    ...[-0.6, 0.0, 0.6].map((x) => box(0.5, 0.05, 0.3, x, 1.33, 2.95, -0.3)),
    ...[-0.75, -0.55, -0.35].map((x) => box(0.12, 0.1, 0.12, x, 1.66, 2.45)),
    ...[-1, 1].flatMap((sx) => [box(0.04, 0.24, 0.3, sx * 1.12, 1.27, 3.5), box(0.04, 0.24, 0.3, sx * 1.58, 1.27, 3.5), box(0.5, 0.04, 0.3, sx * 1.35, 1.4, 3.5)]),
    box(0.08, 0.08, 1.4, 1.2, 1.65, 0.6), box(0.22, 0.06, 0.5, 1.2, 1.65, 1.35), box(0.08, 0.08, 1.2, -1.25, 1.65, 0.4),
  ]);
  // the turret (its own group: it turns): faceted body, cupola, hatches, sight, smoke launchers, rear basket
  const turP = merge([
    plan([[0.55, 2.0], [1.2, 1.15], [1.32, -0.9], [1.1, -1.7], [-1.1, -1.7], [-1.32, -0.9], [-1.2, 1.15], [-0.55, 2.0]], 0.66, 0.13),
    cylY(0.37, 0.22, -0.5, 0.77, -0.55, 18),                      // commander's cupola
    cylY(0.32, 0.05, 0.55, 0.69, -0.4, 18),                       // loader's hatch
    box(0.36, 0.3, 0.46, 0.78, 0.8, 0.6),                         // gunner's sight housing
    ...[-1, 1].map((sx) => box(0.36, 0.3, 0.8, sx * 1.15, 0.35, -1.98)),   // basket ends
  ]);
  const turD = merge([
    cylY(1.12, 0.12, 0, -0.02, 0, 26),                            // turret ring
    ...Array.from({ length: 6 }, (_, k) => { const a = (k / 6) * Math.PI * 2; return box(0.12, 0.08, 0.09, -0.5 + Math.sin(a) * 0.38, 0.86, -0.55 + Math.cos(a) * 0.38, 0, a); }),   // cupola periscopes
    box(0.3, 0.2, 0.04, 0.78, 0.82, 0.84),                        // sight window
    ...[-1, 1].flatMap((sx) => [0, 1, 2, 3].map((k) => new THREE.CylinderGeometry(0.055, 0.055, 0.34, 8).rotateX(Math.PI / 2 - 0.5).rotateY(sx * 0.35).translate(sx * (1.02 + k * 0.07), 0.42 + (k % 2) * 0.1, 1.15 - k * 0.08))),   // smoke launchers
    ...[0.2, 0.5].map((y) => box(2.5, 0.05, 0.05, 0, y, -2.4)), ...[-0.9, -0.3, 0.3, 0.9].map((x) => box(0.05, 0.4, 0.05, x, 0.35, -2.4)),   // basket rails
    box(0.42, 0.06, 0.1, -0.5, 0.92, -0.85),                      // cupola machine gun mount
    cylZ(0.035, 0.035, 0.95, -0.5, 1.0, -0.9, 8), box(0.14, 0.16, 0.32, -0.5, 1.0, -0.75),
    cylY(0.05, 0.12, -0.95, 0.72, -1.45, 8), cylY(0.012, 2.4, -0.95, 1.95, -1.45, 6),   // antenna
  ]);
  // the gun (its own group: it lifts): mantlet, barrel, bore evacuator, muzzle brake
  const gunP = merge([box(1.05, 0.52, 0.55, 0, 0, 0.1), box(0.7, 0.4, 0.3, 0, 0, 0.45)]);
  const barD = merge([
    cylZ(0.12, 0.09, 4.7, 0, 0, 0.5, 16), cylZ(0.16, 0.16, 0.62, 0, 0, 2.7, 16), cylZ(0.1, 0.1, 0.12, 0, 0, 2.6, 16),
    cylZ(0.135, 0.135, 0.42, 0, 0, 5.1, 14), ...[-1, 1].map((sx) => box(0.05, 0.17, 0.12, sx * 0.12, 0, 5.32)),
  ]);
  // a road wheel: rubber tyre with a painted dished hub and bolt heads (so you can see it turn)
  const tyre = cylX(TRACK.wr, 0.56, 0, 0, 0, 22);
  const hub = merge([cylX(TRACK.wr * 0.72, 0.6, 0, 0, 0, 18), ...Array.from({ length: 6 }, (_, k) => { const a = (k / 6) * Math.PI * 2; return box(0.62, 0.06, 0.06, 0, Math.sin(a) * 0.12, Math.cos(a) * 0.12); }), cylX(0.06, 0.66, 0, 0, 0, 10)]);
  // the sprocket: a toothed ring
  const spr = merge([cylX(TRACK.spr[2] * 0.82, 0.5, 0, 0, 0, 18), ...Array.from({ length: 11 }, (_, k) => { const a = (k / 11) * Math.PI * 2; return box(0.46, 0.1, 0.12, 0, Math.sin(a) * TRACK.spr[2] * 0.9, Math.cos(a) * TRACK.spr[2] * 0.9, a); })]);
  G = { hullP, hullD, turP, turD, gunP, barD, tyre, hub, spr, track: trackGeo(), tread: treadTex(), camo: camoTex(), mark: new Map(),
    dark: new THREE.MeshStandardMaterial({ color: 0x2c2f2a, roughness: 0.72, metalness: 0.35 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: 0.92 }),
    lens: new THREE.MeshStandardMaterial({ color: 0x0e1418, roughness: 0.1, metalness: 0.7 }),
    lampG: new THREE.CylinderGeometry(0.11, 0.11, 0.08, 14).rotateX(Math.PI / 2), tailG: new THREE.BoxGeometry(0.16, 0.1, 0.04),
    markG: new THREE.PlaneGeometry(0.9, 0.45) };
  return G;
}
const PAINTS = [0x5d6b3d, 0x8a7a55, 0x4f5a4c, 0x6b6a45];

export function buildTank(col) {
  const S = shared();
  const v = newVehicle("tank", HANDLING.tank, col ?? PAINTS[0]);
  v.name = "Tank"; v.isTank = true; v.armor = TANK.armor;
  v.halfW = 1.76; v.halfL = 3.6; v.bodyY = 1.0; v.headZ = 3.6; v.half = 1.8; v.rad = 1.85;
  // matte camo paint: a plain standard material with a map (the same shader the city's textured walls use,
  // so the first tank in view builds no new shader), swapped in for the glossy car paint
  { const old = v.paint, k = reflectList.indexOf(old);
    v.paint = new THREE.MeshStandardMaterial({ color: old.color, map: S.camo, metalness: 0.12, roughness: 0.82, envMapIntensity: 0.45 });
    if (k >= 0) reflectList[k] = v.paint; old.dispose(); }
  const mesh = (geo, mat, parent = v.body) => { const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m; };
  mesh(S.hullP, v.paint); mesh(S.hullD, S.dark);
  // tracks: each side its own tread texture (offset per side)
  v.treads = [];
  for (const sx of [-1, 1]) {
    const tex = S.tread.clone(); tex.needsUpdate = true; tex.repeat.set(1, 1);
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, metalness: 0.3 });
    const tm = mesh(S.track, mat); tm.position.x = sx * TRACK.x; tm.userData.noFit = true;
    v.treads.push({ tex, mat, sx });
  }
  v.extraMats = v.treads.map((t) => t.mat);
  v.trackRun = [0, 0];
  // road wheels, sprocket and idler: in v.wheels so the physics (and a friend's copy online) turns them
  const wheel = (geoA, matA, geoB, matB, x, y, z) => {
    const g = new THREE.Group(); g.position.set(x, y, z);
    const t = new THREE.Mesh(geoA, matA), h = new THREE.Mesh(geoB, matB);
    t.castShadow = true; t.userData.noFit = h.userData.noFit = true;
    g.add(t, h); v.body.add(g);
    v.wheels.push({ g, t, h, front: false });
  };
  v.hubMat = v.paint.clone(); v.hubMat.map = null;   // (disposeVehicle frees it)
  for (const sx of [-1, 1]) {
    for (const z of TRACK.wheels) wheel(S.tyre, S.rubber, S.hub, v.hubMat, sx * TRACK.x, TRACK.wy, z);
    wheel(S.spr, S.dark, S.hub, v.hubMat, sx * TRACK.x, TRACK.spr[1], TRACK.spr[0]);
    wheel(S.tyre, S.rubber, S.hub, v.hubMat, sx * TRACK.x, TRACK.idl[1], TRACK.idl[0]);
  }
  v.wr = TRACK.wr;
  // headlights (smash like a car's) and tail lights
  for (const sx of [-1, 1]) {
    const l = mesh(S.lampG, headLampMat); l.position.set(sx * 1.35, 1.27, 3.55); v.lamps.push(l);
    const t = mesh(S.tailG, v.tailMat); t.position.set(sx * 1.45, 1.22, -3.41);
  }
  // turret and gun
  const tur = new THREE.Group(); tur.position.set(0, 1.6, -0.25); v.body.add(tur);
  mesh(S.turP, v.paint, tur); mesh(S.turD, S.dark, tur);
  const num = String(10 + Math.floor(Math.random() * 89));
  let mt = S.mark.get(num); if (!mt) S.mark.set(num, (mt = new THREE.MeshBasicMaterial({ map: markTex(num), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })));
  for (const sx of [-1, 1]) { const d = new THREE.Mesh(S.markG, mt); d.position.set(sx * 1.452, 0.36, -0.35); d.rotation.y = sx * Math.PI / 2; d.userData.noFit = true; tur.add(d); }
  const hatch = mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.05, 18).translate(0, 0, -0.34), v.paint, tur); hatch.position.set(-0.5, 0.9, -0.21); hatch.rotation.x = -1.15;
  v.geoms.push(hatch.geometry);
  const gun = new THREE.Group(); gun.position.set(0, 0.36, 1.92); tur.add(gun);
  mesh(S.gunP, v.paint, gun);
  const bar = new THREE.Group(); gun.add(bar); mesh(S.barD, S.dark, bar);
  v.turret = { g: tur, gun, bar, yaw: 0, want: 0, elev: 0, wantE: 0, cool: 0, kick: 0 };
  // two doors (hatches): no panel to swing, just where you climb in from (the seat fit keeps you inside the hull)
  for (const side of [1, -1]) {
    const pivot = new THREE.Group(); pivot.position.set(side * (v.halfW + 0.01), 1.1, 1.1); v.body.add(pivot);
    v.doors.push({ pivot, side, hingeZ: 1.1, open: 0, target: 0 });
  }
  v.seatX = 0.42;
  tankStats.built++;
  return v;
}

/* ---------------- per frame ---------------- */
const _o = new THREE.Vector3(), _d = new THREE.Vector3(), _aim = new THREE.Vector3(), _tw = new THREE.Vector3();
const wrapA = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
// the gun's tip and its direction in the world
export function muzzle(v, outP, outD) {
  v.turret.bar.updateWorldMatrix(true, false);
  outP.set(0, 0, 5.45).applyMatrix4(v.turret.bar.matrixWorld);
  if (outD) v.turret.bar.getWorldDirection(outD);
  return outP;
}
// point the turret at a world point (turret turns at TANK.traverse, the gun within its limits)
export function aimTankAt(v, p) {
  const T = v.turret;
  T.g.getWorldPosition(_tw);
  T.want = wrapA(Math.atan2(p.x - _tw.x, p.z - _tw.z) - v.heading);
  const dist = Math.hypot(p.x - _tw.x, p.z - _tw.z);
  T.wantE = THREE.MathUtils.clamp(Math.atan2(p.y - (_tw.y + 0.36), Math.max(1, dist)), TANK.elev[0], TANK.elev[1]);
}
// fire the cannon (when it's loaded); who: the vehicle to skip (the shooter), byPlayer: police care
export function fireTank(v, byPlayer) {
  const T = v.turret;
  if (!T || T.cool > 0 || v.wreck) return false;
  T.cool = TANK.reload; T.kick = 1;
  muzzle(v, _o, _d);
  fireRocket(_o.clone(), _d.clone(), v, null, TANK.shellSpeed, 0);
  boomFx(_o.x, _o.y, _o.z, 0.32);
  for (let i = 0; i < 14; i++) spawnP(_o.x, _o.y, _o.z, _d.x * rr2(2, 6) + rr2(-1.5, 1.5), rr2(0.2, 1.6), _d.z * rr2(2, 6) + rr2(-1.5, 1.5), rr2(0.5, 1.1), rr2(0.8, 1.6), i % 2 ? 0xbdbcb8 : 0x8d8c88, 1);
  v.pitch -= 0.04; v.vel.addScaledVector(_d.set(_d.x, 0, _d.z), -0.8);   // the hull rocks back
  tankStats.fired++;
  if (byPlayer) {
    shotsHeard(_o.x, _o.z, true);
    if (!actBlocks("Police")) crime("tank");
    if (v === car) set_camShake(Math.max(camShake, 0.35));
  }
  return true;
}
export const tankGun = () => session.mode === "drive" && car && car.isTank && !car.wreck && overlayT <= 0 && !actBlocks("Weapons");
// turret motion, recoil and the tread scroll for every tank; the one you drive aims and fires
export function updateTanks(dt) {
  let live = 0;
  for (const v of vehicles) {
    if (!v.isTank) continue;
    live++;
    stepTank(v, dt);
  }
  tankStats.live = live;
  if (tankGun()) {
    aimTankAt(car, heliAim(_aim));
    if (!wheelOpen && (mouse.l || keys.atk)) fireTank(car, true);
  }
  if (yardHook.step) yardHook.step(dt);
}
export function stepTank(v, dt) {
  const T = v.turret;
  if (!T) return;
  T.cool = Math.max(0, T.cool - dt);
  if (!v.wreck) {
    const dy = wrapA(T.want - T.yaw);
    T.yaw = wrapA(T.yaw + THREE.MathUtils.clamp(dy, -TANK.traverse * dt, TANK.traverse * dt));
    T.elev += THREE.MathUtils.clamp(T.wantE - T.elev, -TANK.elevRate * dt, TANK.elevRate * dt);
  }
  T.g.rotation.y = T.yaw; T.gun.rotation.x = -T.elev;
  T.kick = Math.max(0, T.kick - dt * 2.2); T.bar.position.z = -0.42 * Math.sin(Math.min(1, T.kick) * Math.PI * 0.5) * T.kick;
  // the tracks: ground speed, plus the turn (each side runs at its own speed)
  const f = Math.sin(v.heading), c = Math.cos(v.heading);
  const vF = v.vel.x * f + v.vel.z * c;
  const dh = wrapA(v.heading - (v.lastH ?? v.heading)); v.lastH = v.heading;
  for (let k = 0; k < 2; k++) {
    const tr = v.treads[k];
    v.trackRun[k] += vF * dt - dh * TRACK.x * tr.sx;
    tr.tex.offset.y = -v.trackRun[k] / TRACK.pitch;
  }
}
// tank-yard.js hooks in its bay upkeep here (so the yard is optional for checks)
export const yardHook = { step: null };
export function clearTank(v) { if (v && vehicles.indexOf(v) >= 0) { disposeVehicle(v); for (const t of v.treads || []) t.tex.dispose(); } }
export function isTankKind(k) { return k === "tank"; }
export function tankNear(x, z, r) { return vehicles.find((v) => v.isTank && !v.wreck && Math.hypot(v.pos.x - x, v.pos.z - z) < r) || null; }

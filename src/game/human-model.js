// Human body shapes for the player, friends and online police (makeHuman in 05-player.js), and rounded
// unit parts for the instanced pedestrians (08-peds.js).
//  - bodies: a shaped torso (chest, waist, shoulders; a female build with a narrower waist and a bust),
//    rounded pelvis, neck, an oval head with a jaw and ears, tapered arms and legs with knees and calves,
//    hands with a thumb, and shoes with a sole
//  - face: almond eyes with irises, brows, nose, lips (lashes on the female build)
//  - hair: every style is a shell cut along a real hairline, so nothing hangs over the eyes
//  - clothes: tee, long sleeve, tank, hoodie, open jacket over a tee; pants or shorts; sneakers or boots
//  - hats: cap, beanie (sits above the brows), beret, headband
// Every geometry here is built once and shared by all characters (userData.shared: disposeGroup in
// 23-online.js leaves those alone). scripts/check-characters.mjs checks every option and combination.
import * as THREE from "three";
import { creaseNormals } from "./car-detail.js";
import { blenderPart, playerModelMeta } from "./player-model.js";

// Two looks (Settings > Graphics > Character model): "new" = realistic parts made in Blender (tools/blender/players.py,
// read by player-model.js), "classic" = the shapes built in code below. Each look has its own cache; in "new" a part
// Blender made replaces the code-built one under the same key, and parts laid onto others (buttons, pockets, the
// print...) are worked out again on the new shapes. The joints are the same in both, so every pose, animation, seat
// and hitbox is unchanged. 05-player.js setCharModel() switches every character.
let MODE = "new";
const MAKERS = new Map();   // key -> make, filled as parts are first asked for
export function humanMode() { return MODE; }
const CACHE = new Map();
function keep(key, make) {
  const ck = MODE + ":" + key;
  if (!MAKERS.has(key)) MAKERS.set(key, make);
  let g = CACHE.get(ck);
  if (!g) {
    g = (MODE === "new" && blenderPart(key)) || make();
    for (const [sub, x] of g && g.isBufferGeometry ? [["", g]] : Object.entries(g || {})) if (x && x.isBufferGeometry) {
      x.userData.shared = true; x.userData.hmKey = key; x.userData.hmSub = sub;
      // the new look's materials use vertex colours (Blender's baked shading); a code-built part gets plain white
      if (MODE === "new" && !x.attributes.color && x.attributes.position) {
        const c = new Float32Array(x.attributes.position.count * 3).fill(1);
        x.setAttribute("color", new THREE.BufferAttribute(c, 3));
      }
    }
    CACHE.set(ck, g);
  }
  return g;
}
// the same part in the current look (for switching a built character over): key and sub from userData
export function partByKey(key, sub) {
  const make = MAKERS.get(key);
  if (!make) return null;
  const g = keep(key, make);
  return g && g.isBufferGeometry ? g : g ? g[sub] || null : null;
}
export const EMPTY = new THREE.BufferGeometry();   // stand-in for a part that isn't worn
EMPTY.setAttribute("position", new THREE.Float32BufferAttribute([], 3));
EMPTY.userData.shared = true;
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// make a geometry's triangles face out from a centre line (points on the y axis) and give it smooth normals
function outward(g, crease = 70, cx = 0, cz = 0) {
  g = g.index ? g.toNonIndexed() : g;
  const p = g.attributes.position.array;
  let dot = 0;
  for (let f = 0; f < p.length; f += 9) {
    const ax = p[f], ay = p[f + 1], az = p[f + 2], bx = p[f + 3] - ax, by = p[f + 4] - ay, bz = p[f + 5] - az, qx = p[f + 6] - ax, qy = p[f + 7] - ay, qz = p[f + 8] - az;
    const nx = by * qz - bz * qy, ny = bz * qx - bx * qz, nz = bx * qy - by * qx;
    dot += nx * (ax - cx) + nz * (az - cz) + ny * 0;
  }
  if (dot < 0) for (let f = 0; f < p.length; f += 9) for (let k = 0; k < 3; k++) { const t = p[f + 3 + k]; p[f + 3 + k] = p[f + 6 + k]; p[f + 6 + k] = t; }
  delete g.userData.flip; delete g.userData.groups;
  return creaseNormals(g, crease);
}
// same, but out from a point (heads, hair, hats)
function outwardFrom(g, c, crease = 70) {
  g = g.index ? g.toNonIndexed() : g;
  const p = g.attributes.position.array;
  let dot = 0;
  for (let f = 0; f < p.length; f += 9) {
    const ax = p[f], ay = p[f + 1], az = p[f + 2], bx = p[f + 3] - ax, by = p[f + 4] - ay, bz = p[f + 5] - az, qx = p[f + 6] - ax, qy = p[f + 7] - ay, qz = p[f + 8] - az;
    dot += (by * qz - bz * qy) * (ax - c[0]) + (bz * qx - bx * qz) * (ay - c[1]) + (bx * qy - by * qx) * (az - c[2]);
  }
  if (dot < 0) for (let f = 0; f < p.length; f += 9) for (let k = 0; k < 3; k++) { const t = p[f + 3 + k]; p[f + 3 + k] = p[f + 6 + k]; p[f + 6 + k] = t; }
  delete g.userData.flip; delete g.userData.groups;
  return creaseNormals(g, crease);
}
function merge(list) {
  const parts = list.map((g) => (g.index ? g.toNonIndexed() : g));
  let n = 0; for (const g of parts) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3);
  let o = 0;
  for (const g of parts) { pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); o += g.attributes.position.count; }
  const m = new THREE.BufferGeometry();
  m.setAttribute("position", new THREE.BufferAttribute(pos, 3)); m.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  return m;
}

/* ---------- turned (lathe) shapes ---------- */
// profile [[radius, y], ...] from bottom to top; seg = steps round; ends closed where radius is 0
function lathe(pts, seg = 16, phiStart = 0, phiLen = Math.PI * 2) {
  return new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(Math.max(r, 1e-4), y)), seg, phiStart, phiLen);
}
// round cross-section -> rounded rectangle with half-width a, half-depth b (n: 2 = ellipse, higher = boxier)
function boxy(g, a, b, n = 2.6) {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), r = Math.hypot(x, z);
    if (r < 1e-6) continue;
    const c = Math.abs(x / r), s = Math.abs(z / r), k = 1 / Math.pow(c ** n + s ** n, 1 / n);
    p.setX(i, x * k * a); p.setZ(i, z * k * b);
  }
  return g;
}
// a tapered limb from yTop down to yBot with rounded ends; mid = [[y, r], ...] bulges in between
function limbProfile(yTop, yBot, rTop, rBot, mid = [], closed = true) {
  const pts = [];
  if (closed) for (let k = 0; k <= 4; k++) { const a = -Math.PI / 2 + (k / 4) * (Math.PI / 2); pts.push([rBot * Math.cos(a), yBot + rBot + rBot * Math.sin(a)]); }
  else pts.push([rBot, yBot]);
  for (const [y, r] of [...mid].sort((p, q) => p[0] - q[0])) pts.push([r, y]);
  if (closed) for (let k = 0; k <= 4; k++) { const a = (k / 4) * (Math.PI / 2); pts.push([rTop * Math.cos(a), yTop - rTop + rTop * Math.sin(a)]); }
  else pts.push([rTop, yTop]);
  return pts;
}
const limb = (yTop, yBot, rTop, rBot, mid, seg = 12) => outward(lathe(limbProfile(yTop, yBot, rTop, rBot, mid), seg));
const tube = (yTop, yBot, rTop, rBot, mid, seg = 12) => outward(lathe(limbProfile(yTop, yBot, rTop, rBot, mid, false), seg));

/* ---------- head shape ---------- */
// every head-hugging part (hair, beard, hats) is bent by the same function as the head, so they fit it
export function headShape(x, y, z, f) {
  x *= f ? 0.9 : 0.93; y *= 1.04;
  const t = sstep(-0.01, -0.13, y);                    // the jaw narrows toward the chin
  x *= 1 - (f ? 0.3 : 0.22) * t;
  if (z > 0) z *= 1 + 0.05 * t; else z *= 1 - 0.22 * t; // chin forward, the back of the lower head tucks into the neck
  if (z < 0 && y > 0) z *= 1 + 0.06 * Math.min(1, y / 0.08);   // fuller back of the skull
  return [x, y, z];
}
// a surface on a sphere of radius r round the head centre: u, v in 0..1 map to (azimuth, polar angle)
function sheet(r, nu, nv, map, f, opts = {}) {
  const pos = [];
  const P = (u, v) => {
    const [az, th] = map(u, v), s = Math.sin(th), rr = r + (opts.rad ? opts.rad(az, th, u, v) : 0);
    let x = rr * s * Math.sin(az), y = rr * Math.cos(th), z = rr * s * Math.cos(az);
    if (opts.ys) y *= opts.ys;
    [x, y, z] = headShape(x, y, z, f);
    if (opts.dy) y += opts.dy;
    return [x, y, z];
  };
  const grid = [];
  for (let j = 0; j <= nv; j++) { const row = []; for (let i = 0; i <= nu; i++) row.push(P(i / nu, j / nv)); grid.push(row); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = grid[j][i], b = grid[j][i + 1], c = grid[j + 1][i], d = grid[j + 1][i + 1];
    pos.push(...a, ...c, ...b, ...b, ...c, ...d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return outwardFrom(g, [0, opts.dy || 0, 0], opts.crease ?? 80);
}
// hairline: polar angle of the edge at azimuth az (0 = straight ahead), from front / side / back edges
const edge = (az, eF, eS, eB) => { const c = Math.cos(az); return eS + (eB - eS) * Math.max(0, -c) ** 1.2 + (eF - eS) * Math.max(0, c) ** 1.5; };
// a cap of hair (or a hat) cut along a hairline
function capSheet(r, eF, eS, eB, f, opts) {
  return sheet(r, 28, 12, (u, v) => { const az = -Math.PI + u * Math.PI * 2; return [az, v * edge(az, eF, eS, eB)]; }, f, opts);
}
// a band just above the hairline (a beanie's folded cuff)
function bandSheet(r, eF, eS, eB, w, f, opts) {
  return sheet(r, 28, 3, (u, v) => { const az = -Math.PI + u * Math.PI * 2, e = edge(az, eF, eS, eB); return [az, e - w + v * w]; }, f, opts);
}

/* ---------- body ---------- */
const TORSO = {
  m: { a: 0.23, b: 0.105, prof: [[0, -0.27], [0.8, -0.27], [0.86, -0.24], [0.84, -0.15], [0.9, -0.02], [0.98, 0.1], [1.0, 0.16], [0.95, 0.205], [0.8, 0.235], [0.5, 0.255], [0.33, 0.262], [0, 0.262]] },
  f: { a: 0.21, b: 0.1, prof: [[0, -0.27], [0.86, -0.27], [0.88, -0.23], [0.74, -0.12], [0.78, -0.02], [0.93, 0.08], [0.98, 0.14], [0.94, 0.2], [0.8, 0.232], [0.5, 0.252], [0.33, 0.26], [0, 0.26]] },
};
// tw: torso width (the back print is sized to it); armX: the shoulder joints' distance from the middle. The new look has
// real shoulders (about 0.5 m across the deltoids instead of 0.68), so its shoulder joints sit closer in.
const BUILDS = { classic: { m: { tw: 0.46, armX: 0.28 }, f: { tw: 0.42, armX: 0.27 } }, new: { m: { tw: 0.36, armX: 0.215 }, f: { tw: 0.33, armX: 0.195 } } };
export let BUILD = BUILDS.new;
// the new look's head is real size: the head and everything on it (hair, hats, beards, shades) is scaled by this in
// its own group (rig.headS); a scale keeps every fit the classic shapes had (hair over the head, hats over the hair)
export const HEAD_S = { classic: [1, 1, 1], new: [0.6, 0.78, 0.72] };
export function setHumanMode(m) { MODE = m === "classic" ? "classic" : "new"; BUILD = BUILDS[MODE]; }
function bust(g, a) {   // the female chest, in front only
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (z <= 0) continue;
    const k = Math.exp(-(((y - 0.095) / 0.06) ** 2)) * Math.exp(-(((Math.abs(x) - a * 0.36) / (a * 0.3)) ** 2));
    p.setZ(i, z * (1 + 0.32 * k));
  }
  return g;
}
export function torsoGeo(f, inflate = 0) {   // inflate: a shell over the torso (the jacket)
  return keep(`torso${f}${inflate}`, () => {
    const T = TORSO[f ? "f" : "m"], s = 1 + inflate;
    let prof = T.prof;
    if (inflate) prof = [[0, -0.31], [1.02, -0.31], ...T.prof.slice(2)];   // a jacket hangs a little lower and wider over the belt
    const g = boxy(lathe(prof, 20), T.a * s + inflate * 0.08, T.b * s + inflate * 0.06);
    if (f) bust(g, T.a * s);
    return outward(g, 60);
  });
}
// open jacket: the torso shell with the front cut away (the tee shows through)
export function jacketGeo(f) {
  return keep(`jacket${f}`, () => {
    const T = TORSO[f ? "f" : "m"], s = 1.08;
    const prof = [[1.02, -0.31], ...T.prof.slice(2, -1)];
    const g = boxy(lathe(prof, 20, 0.42, Math.PI * 2 - 0.84), T.a * s + 0.006, T.b * s + 0.005);
    if (f) bust(g, T.a * s);
    return outward(g, 60);
  });
}
export function collarGeo(f) {   // jacket collar standing round the back of the neck
  return keep(`collar${f}`, () => outward(boxy(lathe([[0.95, 0.225], [1.0, 0.255], [0.92, 0.29]], 16, 0.7, Math.PI * 2 - 1.4), (f ? 0.1 : 0.108), 0.075), 60));
}
export function teeCollarGeo(f) {
  return keep(`teecollar${f}`, () => outward(boxy(lathe([[1.0, 0.248], [1.0, 0.262]], 18), (f ? 0.083 : 0.087), 0.06), 60));
}
export function hoodGeo() {   // a hood lying down behind the neck
  return keep("hood", () => {
    const g = outward(boxy(lathe([[0.7, 0.2], [1.0, 0.25], [0.95, 0.31], [0.55, 0.335]], 16, 1.25, Math.PI * 2 - 2.5), 0.15, 0.1), 60);
    g.translate(0, 0, -0.035);
    return g;
  });
}
export function pocketGeo(f) {   // hoodie pocket + drawstrings
  return keep(`pocket${f}`, () => {
    const T = TORSO[f ? "f" : "m"];
    const pk = new THREE.BoxGeometry(0.2, 0.1, 0.012).translate(0, -0.17, T.b * 0.86 + 0.004);
    const s1 = new THREE.CylinderGeometry(0.004, 0.004, 0.11, 5).translate(-0.03, 0.17, T.b * 0.97 + 0.004);
    const s2 = new THREE.CylinderGeometry(0.004, 0.004, 0.11, 5).translate(0.03, 0.17, T.b * 0.97 + 0.004);
    return merge([pk, s1, s2]);
  });
}
// where the torso's (or the open jacket's) surface is: z at (x, y) in torso space, in front or behind
// the real (faceted) surface: a ray straight in from the front or the back onto the mesh itself, so trim lies exactly on it
const _rc = new THREE.Raycaster(), _ro = new THREE.Vector3(), _rd = new THREE.Vector3(), _probe = new Map();
function meshZ(geo, x, y, back) {
  let m = _probe.get(geo);
  if (!m) { m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })); _probe.set(geo, m); }
  _rc.set(_ro.set(x, y, back ? -1 : 1), _rd.set(0, 0, back ? 1 : -1));
  const h = _rc.intersectObject(m, false);
  return h.length ? h[0].point.z : 0;
}
export function torsoZ(f, x, y, back = false, jacket = false) {
  return meshZ(jacket ? jacketGeo(f) : torsoGeo(f), x, y, back);
}
const PELVIS = [[0, -0.16], [0.55, -0.16], [0.85, -0.12], [0.97, -0.06], [1.0, 0.0], [0.96, 0.05], [0.9, 0.065], [0, 0.065]];
// a flat patch (w x h, centred at cx, cy) laid onto a surface: zAt(x, y) gives the surface depth, the patch sits off above it
function laidPatch(w, h, cx, cy, zAt, off, nx = 6, ny = 6, back = false) {
  const g = new THREE.PlaneGeometry(w, h, nx, ny);
  if (back) g.rotateY(Math.PI);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i) + cx, y = p.getY(i) + cy; p.setXYZ(i, x, y, zAt(x, y) + (back ? -off : off)); }
  g.computeVertexNormals();
  return g;
}
// polo: a soft collar folded down round the neck, open at the front, and a short button placket
// shirt: a standing collar with points, a full button placket and cuffs (the cuffs are ARM.cuff)
export function shirtCollarGeo(kind, f) {
  return keep(`scollar${kind}${f}`, () => {
    const a = f ? 0.083 : 0.087;
    const prof = kind === "polo" ? [[1.0, 0.242], [1.06, 0.262], [1.2, 0.268], [1.3, 0.254]] : [[1.0, 0.244], [1.02, 0.282], [1.1, 0.287], [1.2, 0.27]];
    const g = boxy(lathe(prof, 20, 0.3, Math.PI * 2 - 0.6), a, 0.062);
    const parts = [outward(g, 60)];
    for (const sx of [-1, 1]) {   // collar points lying on the chest either side of the opening
      const x = sx * 0.034, y = kind === "polo" ? 0.238 : 0.25, z = torsoZ(f, x, y) + 0.004;
      const pt = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(sx * 0.012, y + 0.028, z - 0.012), new THREE.Vector3(sx * 0.055, y + 0.02, z - 0.01), new THREE.Vector3(x, y - 0.03, z)]);
      pt.computeVertexNormals();
      parts.push(outwardFrom(pt, [0, y, 0], 80));
    }
    return merge(parts);
  });
}
export function placketGeo(kind, f) {   // the button strip down the front, and its buttons (returned separately)
  return keep(`placket${kind}${f}`, () => {
    const yTop = 0.23, yBot = kind === "polo" ? 0.12 : -0.25, n = kind === "polo" ? 2 : 6;
    const strip = [], btn = [];
    const steps = Math.max(2, Math.round((yTop - yBot) / 0.015));
    strip.push(laidPatch(0.026, yTop - yBot, 0, (yTop + yBot) / 2, (x, y) => torsoZ(f, x, y), 0.0018, 2, steps));
    for (let k = 0; k < n; k++) {
      const y = yTop - 0.022 - (k * (yTop - yBot - 0.04)) / Math.max(1, n - 1);
      const z0 = torsoZ(f, 0, y), b = new THREE.SphereGeometry(0.0065, 6, 4).scale(1, 1, 0.45);
      // new (Blender) torso: the button follows the chest's curves under it, so it never sinks into a dip or floats off a slope
      if (MODE === "new") { const q = b.attributes.position; for (let i = 0; i < q.count; i++) q.setZ(i, q.getZ(i) + torsoZ(f, q.getX(i), y + q.getY(i)) + 0.0045); q.needsUpdate = true; b.translate(0, y, 0); }
      else b.translate(0, y, z0 + 0.0045);
      btn.push(outwardFrom(b, [0, y, z0]));
    }
    return { strip: merge(strip), buttons: merge(btn) };
  });
}
// jeans: back pockets on the seat; joggers: elastic cuffs at the ankle (the legs are LEG.joggers)
export function backPocketsGeo(f) {
  return keep(`bpockets${f}`, () => {
    const parts = [];
    for (const sx of [-1, 1]) parts.push(laidPatch(0.07, 0.075, sx * 0.068, -0.055, (x, y) => meshZ(pelvisGeo(f), x, y, true), 0.0022, 5, 5, true));
    return merge(parts);
  });
}
export function pelvisGeo(f) {
  return keep(`pelvis${f}`, () => outward(boxy(lathe(PELVIS, 18), f ? 0.218 : 0.22, 0.11), 60));
}
export function neckGeo() { return keep("neck", () => limb(0.16, -0.03, 0.05, 0.056, [], 10)); }   // hips-relative: 0.53 .. 0.67

// arms: the arm group pivots at the shoulder; the elbow (forearm group) is 0.27 below it
export const ARM = {
  deltoid: () => keep("deltoid", () => outwardFrom(new THREE.SphereGeometry(0.062, 12, 9).scale(1, 0.95, 0.95).translate(0, -0.005, 0), [0, -0.005, 0])),
  upper: () => keep("upperArm", () => limb(0.02, -0.29, 0.054, 0.045, [[-0.09, 0.055], [-0.18, 0.049]])),
  sleeveShort: () => keep("sleeveShort", () => tube(0.05, -0.15, 0.07, 0.064, [[-0.05, 0.068]])),
  sleeveLong: () => keep("sleeveLong", () => tube(0.05, -0.3, 0.07, 0.058, [[-0.09, 0.066], [-0.2, 0.061]])),
  elbow: () => keep("elbow", () => outwardFrom(new THREE.SphereGeometry(0.047, 10, 8), [0, 0, 0])),
  elbowSleeve: () => keep("elbowSleeve", () => outwardFrom(new THREE.SphereGeometry(0.058, 10, 8), [0, 0, 0])),
  fore: () => keep("fore", () => limb(0.02, -0.215, 0.046, 0.034, [[-0.05, 0.047], [-0.15, 0.039]])),
  sleeveFore: () => keep("sleeveFore", () => tube(0.03, -0.2, 0.057, 0.045, [[-0.06, 0.056]])),
  cuff: () => keep("cuff", () => tube(-0.18, -0.205, 0.047, 0.047, [])),
};
// the hand: palm, fingers together, thumb (three r128 has no capsule, so stretched spheres)
ARM.hand = () => keep("hand", () => {
  const palm = outwardFrom(new THREE.SphereGeometry(1, 12, 9).scale(0.04, 0.05, 0.023).translate(0, -0.25, 0), [0, -0.25, 0]);
  const fing = outwardFrom(new THREE.SphereGeometry(1, 10, 8).scale(0.037, 0.036, 0.02).translate(0, -0.292, 0.004), [0, -0.292, 0.004]);
  const th = outwardFrom(new THREE.SphereGeometry(1, 8, 6).scale(0.013, 0.03, 0.013).rotateZ(0.5).rotateY(0).translate(0, -0.26, 0.022), [0, -0.26, 0.022]);
  return merge([palm, fing, th]);
});
// legs: the leg group pivots at the hip; the ankle is about 0.8 below it
export const LEG = {
  skin: () => keep("legSkin", () => limb(0.02, -0.8, 0.078, 0.04, [[-0.12, 0.08], [-0.3, 0.066], [-0.43, 0.051], [-0.55, 0.057], [-0.62, 0.056], [-0.72, 0.043]], 14)),
  pants: () => keep("legPants", () => {
    const g = tube(0.035, -0.79, 0.086, 0.072, [[-0.12, 0.09], [-0.3, 0.078], [-0.43, 0.066], [-0.55, 0.068], [-0.66, 0.066]], 14);
    return g;
  }),
  joggers: () => keep("legJoggers", () => merge([
    tube(0.035, -0.715, 0.088, 0.05, [[-0.12, 0.092], [-0.3, 0.08], [-0.43, 0.068], [-0.55, 0.066], [-0.66, 0.058]], 14),
    tube(-0.705, -0.765, 0.056, 0.054, [[-0.735, 0.057]], 14),
  ])),
  shorts: () => keep("legShorts", () => tube(0.035, -0.37, 0.088, 0.078, [[-0.12, 0.092], [-0.28, 0.082]], 14)),
  sneaker: () => keep("sneaker", () => {
    const up = new THREE.SphereGeometry(1, 16, 10);
    const p = up.attributes.position;
    for (let i = 0; i < p.count; i++) { if (p.getY(i) < -0.35) p.setY(i, -0.35); if (p.getZ(i) < 0 && p.getY(i) > 0) p.setY(i, p.getY(i) * 1.25); }   // flat underside, a higher heel collar
    up.scale(0.054, 0.05, 0.118).translate(0, -0.84, 0.052);
    return outwardFrom(up, [0, -0.85, 0.052]);
  }),
  boot: () => keep("boot", () => {
    const up = new THREE.SphereGeometry(1, 16, 10);
    const p = up.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getY(i) < -0.35) p.setY(i, -0.35);
    up.scale(0.056, 0.05, 0.117).translate(0, -0.84, 0.05);
    const shaft = lathe(limbProfile(-0.72, -0.86, 0.052, 0.054, [], true), 12);
    return merge([outwardFrom(up, [0, -0.85, 0.05]), outward(shaft)]);
  }),
  sole: () => keep("sole", () => outward(boxy(new THREE.CylinderGeometry(1, 1, 0.026, 18, 1), 0.06, 0.124, 4).translate(0, -0.873, 0.05), 50, 0, 0.05)),
};
// the knee joint: legs bend at KNEE_Y (leg space). A leg part is cut there into a thigh piece (stays in the leg group)
// and a shin piece (moved into shin space, the shin group hangs at KNEE_Y); a ball the size of the leg fills the knee
export const KNEE_Y = -0.43;
export function splitLeg(name) {
  return keep(`${name}Split`, () => {
    let g = LEG[name]();
    if (g.index) g = g.toNonIndexed();   // the Blender parts are indexed
    const P = g.attributes.position.array, N = g.attributes.normal.array, C = g.attributes.color ? g.attributes.color.array : null;
    const top = [[], [], []], low = [[], [], []];
    for (let f = 0; f < P.length; f += 9) {
      const cy = (P[f + 1] + P[f + 4] + P[f + 7]) / 3, dst = cy > KNEE_Y ? top : low, dy = cy > KNEE_Y ? 0 : -KNEE_Y;
      for (let k = 0; k < 9; k++) { dst[0].push(P[f + k] + (k % 3 === 1 ? dy : 0)); dst[1].push(N[f + k]); if (C) dst[2].push(C[f + k]); }
    }
    const mk = ([p, n, c]) => {
      const o = new THREE.BufferGeometry(); o.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); o.setAttribute("normal", new THREE.Float32BufferAttribute(n, 3));
      if (c.length) o.setAttribute("color", new THREE.Float32BufferAttribute(c, 3));
      return o;
    };
    return { top: mk(top), low: mk(low) };
  });
}
export const KNEE_R = { skin: 0.051, pants: 0.0665, joggers: 0.0685 };
export function kneeGeo(kind) { return keep(`knee${kind}`, () => new THREE.SphereGeometry(KNEE_R[kind], 12, 8)); }
export function shoeShin(kind) { return keep(`${kind}Shin`, () => LEG[kind]().clone().translate(0, -KNEE_Y, 0)); }

export function earGeo(f) {
  return keep(`ears${f}`, () => {
    const e = [];
    for (const s of [-1, 1]) {
      const [x] = headShape(s * 0.135, 0, 0, f);
      e.push(outwardFrom(new THREE.SphereGeometry(1, 8, 6).scale(0.012, 0.03, 0.022).translate(x, -0.005, -0.006), [x, -0.005, -0.006]));
    }
    return merge(e);
  });
}
export function headGeo(f) {
  return keep(`head${f}`, () => sheet(0.14, 28, 18, (u, v) => [-Math.PI + u * Math.PI * 2, v * Math.PI], f));
}
// the front of the head at (x, y): features sit on it
export function faceZ(x, y, f) {
  // bisect the head's polar angle at this azimuth for the surface point with this height
  let best = 0, bd = Infinity;
  for (let i = 0; i <= 60; i++) for (let j = 0; j <= 30; j++) {
    const th = 0.6 + (i / 60) * 1.8, az = -0.8 + (j / 30) * 1.6, s = Math.sin(th);
    const [px, py, pz] = headShape(0.14 * s * Math.sin(az), 0.14 * Math.cos(th), 0.14 * s * Math.cos(az), f);
    const d = (px - x) ** 2 + (py - y) ** 2;
    if (d < bd) { bd = d; best = pz; }
  }
  return best;
}
// points on the eyes, the nose and the lips in the head group's frame, in the current look (scripts/check-characters.mjs aims at them)
export function faceTargets(f) {
  if (MODE === "new") {
    const F = playerModelMeta().face?.[f ? "true" : "false"];
    if (F) {
      const S = HEAD_S.new, w = (p) => [p[0] * S[0], p[1] * S[1], p[2] * S[2]];
      return { eye: (s) => w([s * F.eye[0], F.eye[1], F.eye[2]]), nose: w(F.nose), lip: w(F.lip) };
    }
  }
  const z = (x, y) => faceZ(x, y, f);
  return { eye: (s) => [s * 0.045, 0.02, z(s * 0.045, 0.02)], nose: [0, -0.01, z(0, -0.01) + 0.01], lip: [0, -0.06, z(0, -0.06)] };
}
export function faceGeo(f) {   // eye whites, nose, lips (skin-toned parts use their own materials in makeHuman)
  return keep(`face${f}`, () => {
    const out = { whites: [], irises: [], brows: [], lids: [], nose: null, lips: null };
    for (const s of [-1, 1]) {
      const ex = s * 0.045, ey = 0.02, ez = faceZ(ex, ey, f);
      out.whites.push(outwardFrom(new THREE.SphereGeometry(1, 12, 8).scale(0.021, 0.012, 0.009).translate(ex, ey, ez - 0.002), [ex, ey, ez - 0.002]));
      out.irises.push(outwardFrom(new THREE.SphereGeometry(1, 10, 8).scale(0.0095, 0.0095, 0.004).translate(ex, ey, ez + 0.0055), [ex, ey, ez + 0.0055]));
      const by = 0.05, bz = faceZ(s * 0.047, by, f);
      out.brows.push(new THREE.BoxGeometry(0.044, f ? 0.007 : 0.011, 0.008).rotateZ(s * -0.12).translate(s * 0.047, by, bz + 0.002));
      if (f) out.lids.push(new THREE.BoxGeometry(0.044, 0.005, 0.006).rotateZ(s * -0.08).translate(ex, ey + 0.012, ez + 0.003));   // lashes
    }
    const nz = faceZ(0, -0.005, f);
    const nose = new THREE.SphereGeometry(1, 10, 8);
    nose.scale(0.016, 0.03, 0.02).rotateX(-0.25).translate(0, -0.01, nz + 0.002);
    out.nose = outwardFrom(nose, [0, -0.01, nz + 0.002]);
    const lz = faceZ(0, -0.058, f);
    out.lips = merge([
      outwardFrom(new THREE.SphereGeometry(1, 12, 6).scale(f ? 0.026 : 0.027, f ? 0.007 : 0.006, 0.008).translate(0, -0.054, lz), [0, -0.054, lz]),
      outwardFrom(new THREE.SphereGeometry(1, 12, 6).scale(f ? 0.025 : 0.025, f ? 0.008 : 0.006, 0.008).translate(0, -0.065, lz - 0.001), [0, -0.065, lz - 0.001]),
    ]);
    out.whites = merge(out.whites); out.irises = merge(out.irises); out.brows = merge(out.brows);
    out.lids = out.lids.length ? merge(out.lids) : null;
    return out;
  });
}

/* ---------- facial hair ---------- */
const beardTop = (az) => { const a = Math.abs(az); return a < 0.5 ? 2.1 - 0.15 * (a / 0.5) : a < 1.3 ? 1.95 - 0.35 * ((a - 0.5) / 0.8) : 1.6 - 0.12 * Math.min(1, (a - 1.3) / 0.35); };
export function facialGeo(kind, f) {
  return keep(`facial${kind}${f}`, () => {
    if (kind === "beard") return sheet(0.149, 22, 8, (u, v) => { const az = -1.65 + u * 3.3, t = beardTop(az); return [az, t + v * (2.92 - t)]; }, f);
    if (kind === "stubble") return sheet(0.1425, 22, 8, (u, v) => { const az = -1.65 + u * 3.3, t = beardTop(az) - 0.05; return [az, t + v * (2.92 - t)]; }, f);
    if (kind === "goatee") return sheet(0.149, 8, 6, (u, v) => { const az = -0.42 + u * 0.84; return [az, 2.12 + v * 0.75]; }, f);
    if (kind === "mustache") return sheet(0.151, 10, 3, (u, v) => { const az = -0.46 + u * 0.92; return [az, 1.84 + v * 0.13 + 0.06 * Math.abs(az)]; }, f);
    return null;
  });
}

/* ---------- hair ---------- */
// each style: cap edges (front / side / back polar angles; front <= 1.12 keeps it above the brows) + extras
export const HAIR_STYLES = ["short", "buzz", "sidepart", "long", "wavy", "bob", "pony", "bun", "braids", "curly", "spiky", "mohawk", "afro", "bald"];
const HAIRCUT = {
  short: [0.153, 1.05, 1.55, 1.85], buzz: [0.145, 1.02, 1.5, 1.8], sidepart: [0.154, 1.0, 1.55, 1.85],
  long: [0.154, 1.0, 1.7, 1.9], wavy: [0.156, 0.98, 1.75, 1.9], bob: [0.156, 0.95, 2.15, 2.1],
  pony: [0.152, 1.0, 1.5, 1.85], bun: [0.152, 1.0, 1.5, 1.75], braids: [0.152, 1.0, 1.5, 1.8],
  curly: [0.153, 1.05, 1.55, 1.85], spiky: [0.15, 1.08, 1.5, 1.8], mohawk: [0.1445, 1.1, 1.5, 1.8], afro: null, bald: null,
};
// In the classic look, without a hat the hair is the stylised cartoon cut (the new look has realistic hair, below): chunky locks that swirl out of the crown, a little extra volume on
// top, a fringe cut into points that never reaches the brows, pointed ends at the sides and the back, and a painted
// shine band (vertex colours). Under a hat (hatted) it's the plain close cut, so every hat still fits over it.
const tri = (x) => { const q = x - Math.floor(x); return 1 - Math.abs(q * 2 - 1); };   // 0..1..0 every unit
function lockCap(cut, f, o = {}) {
  const [r, eF, eS, eB] = cut, N = o.locks ?? 20, tw = o.twist ?? 0.9, vol = o.vol ?? 0.0055, crown = o.crown ?? 0.006;
  // the edge: notches cut up into the fringe at the front, pointed locks hanging a little at the sides and back
  const edgeT = (az) => {
    const w = sstep(0.25, 0.7, Math.cos(az)), k = tri(az / (Math.PI * 2) * N + 0.5);
    return edge(az, eF, eS, eB) - w * (o.fringe ?? 0.07) * (1 - k) + (1 - w) * (o.tips ?? 0.075) * k;
  };
  return sheet(r, 60, 13, (u, v) => { const az = -Math.PI + u * Math.PI * 2; return [az, v * edgeT(az)]; }, f, {
    rad: (az, th, u, v) => {
      const flow = az + tw * v + (o.part ?? 0) * (1 - v);            // locks curve round from the crown
      const ridge = Math.abs(Math.cos(flow * N / 2)) ** 0.7;         // a rounded lock with a groove each side
      return vol + crown * (1 - v) ** 2 + 0.0055 * ridge * sstep(0.12, 0.45, v) * (1 - 0.35 * v);
    },
  });
}
// a lock: a tapered, slightly flattened teardrop from a to b (cartoon spike, pony tip, mohawk fin)
function lockSpike(a, b, r0, flat = 0.75, bend = null, seg = 8) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), L = A.distanceTo(B);
  const g = new THREE.CylinderGeometry(0, 1, 1, seg, 6, false);   // tip at the top
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) + 0.5, w = r0 * Math.sin(Math.min(1, (1 - t) * 1.15) * Math.PI / 2) ** 0.8 * (t > 0.999 ? 0 : 1);
    const x = p.getX(i), z = p.getZ(i), d = Math.hypot(x, z) || 1;
    let X = (x / d) * w, Z = (z / d) * w * flat, Y = t * L;
    if (bend) { X += bend[0] * t * t * L; Z += bend[1] * t * t * L; }   // curls over at the tip
    p.setXYZ(i, X, Y, Z);
  }
  const dir = B.clone().sub(A).normalize();
  g.applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir))).translate(...a);
  g.computeVertexNormals();
  return g;
}
// painted shading: a bright shine band across the upper head broken into strokes, darker grooves and darker roots
function paintHair(g, shine = true) {
  const p = g.attributes.position, n = g.attributes.normal, c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i) - 0.01, z = p.getZ(i), L = Math.hypot(x, y, z) || 1;
    const facing = (n.getX(i) * x + n.getY(i) * y + n.getZ(i) * z) / L;          // grooves turn away from the centre
    let v = 0.72 + 0.28 * Math.max(0, facing) ** 1.5;
    if (shine) {
      const el = y / L, az = Math.atan2(x, z);
      const band = Math.exp(-(((el - 0.62) / 0.11) ** 2)) * (0.55 + 0.45 * Math.cos(az * 9 + el * 6));
      v += 0.42 * band * Math.max(0, facing);
    }
    v *= 1 - 0.22 * sstep(-0.02, -0.16, y);                                         // roots and ends a shade deeper
    c[i * 3] = c[i * 3 + 1] = c[i * 3 + 2] = v;
  }
  g.setAttribute("color", new THREE.BufferAttribute(c, 3));
  return g;
}
/* ---------- realistic hair (the new look, no hat) ---------- */
// The new look's hair is built to read as real hair rather than cartoon locks: the same cuts and hairlines (so the
// face stays clear and every fit check still holds), but made of fine clumps of strands that flow out of a crown
// whorl, a soft uneven hairline with small wisps instead of points, and baked strand shading: each strand a little
// lighter or darker, darker roots and undersides, and a thin broken highlight across the top, the way light catches
// real hair. Everything stays one mesh and one material, so a person costs the same draw calls.
const hh = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };   // 0..1 hash
function vnoise(x, y) {   // smooth value noise
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  const n = (p, q) => hh(p * 57 + q * 131);
  return (n(i, j) * (1 - a) + n(i + 1, j) * a) * (1 - b) + (n(i, j + 1) * (1 - a) + n(i + 1, j + 1) * a) * b;
}
const wrapN = (x, y, P) => { const k = ((x % P) + P) % P; return vnoise(k, y) * (1 - k / P) + vnoise(k - P, y) * (k / P); };   // seamless round the head
// the scalp: how far out the head reaches in each direction (from its own mesh), so the hairline can lie right on it
const SCALP = new Map();
const SB = [72, 36];   // bins round (azimuth) and down (polar angle)
function scalp(f, ears = false) {
  let t = SCALP.get(f + "" + ears);
  if (t) return t;
  const raw = new Float32Array(SB[0] * SB[1]);
  for (const g of ears ? [headGeo(f), earGeo(f)] : [headGeo(f)]) for (let i = 0, p = g.attributes.position; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), R = Math.hypot(x, y, z);
    if (R < 1e-4) continue;
    const a = Math.min(SB[0] - 1, Math.floor((Math.atan2(x, z) + Math.PI) / (Math.PI * 2) * SB[0])), b = Math.min(SB[1] - 1, Math.floor(Math.acos(y / R) / Math.PI * SB[1]));
    raw[b * SB[0] + a] = Math.max(raw[b * SB[0] + a], R);
  }
  t = new Float32Array(raw.length);   // each bin: the farthest the head reaches there or next to it
  for (let b = 0; b < SB[1]; b++) for (let a = 0; a < SB[0]; a++) {
    let m = 0;
    for (let db = -1; db <= 1; db++) for (let da = -1; da <= 1; da++) { const bb = b + db; if (bb < 0 || bb >= SB[1]) continue; m = Math.max(m, raw[bb * SB[0] + (a + da + SB[0]) % SB[0]]); }
    t[b * SB[0] + a] = m;
  }
  SCALP.set(f + "" + ears, t);
  return t;
}
const scalpAt = (t, x, y, z) => { const R = Math.hypot(x, y, z) || 1; const a = Math.min(SB[0] - 1, Math.floor((Math.atan2(x, z) + Math.PI) / (Math.PI * 2) * SB[0])), b = Math.min(SB[1] - 1, Math.floor(Math.acos(y / R) / Math.PI * SB[1])); return t[b * SB[0] + a]; };
// a cap of strands: o.clumps (count round the head), o.twist (how far they swirl from the crown), o.part (side part),
// o.vol / o.crown (lift), o.wisp (how far wisps hang at the sides and back), o.curl (coil bumps). Toward the
// hairline it thins down onto the scalp, so the hair grows out of the head instead of sitting on it like a helmet.
function strandCap(cut, f, o = {}) {
  const [r, , eS, eB] = cut, eF = Math.min(1.1, cut[1] + (o.low ?? 0.04)), N = o.clumps ?? 26, tw = o.twist ?? 0.9, vol = o.vol ?? 0.009, crown = o.crown ?? 0.012;
  const sc = scalp(f, o.ears), hug = o.hug ?? 0.0035;
  const edgeT = (az) => {
    const w = sstep(0.25, 0.7, Math.cos(az)), u = (az + Math.PI) / (Math.PI * 2);
    const jag = wrapN(u * 46, 0.5, 46), wisp = Math.max(0, wrapN(u * 23, 3.7, 23) - 0.35) / 0.65;
    // the front hairline only ever moves up (off the brows); at the sides and back a few wisps hang a little
    // sideburns in front of the ears (men), a short taper at the nape
    const burn = f ? 0 : (o.burn ?? 0.2) * Math.exp(-(((Math.abs(az) - 1.25) / 0.12) ** 2));
    return edge(az, eF, eS, eB) - w * (0.006 + 0.02 * jag) + (1 - w) * (o.wisp ?? 0.04) * wisp ** 1.6 + burn;
  };
  const lenAt = (az, th, rr) => { const s = Math.sin(th); const q = headShape(rr * s * Math.sin(az), rr * Math.cos(th) * (o.ys || 1), rr * s * Math.cos(az), f); return q; };
  return sheet(r, o.nu ?? 96, o.nv ?? 18, (u, v) => { const az = -Math.PI + u * Math.PI * 2; return [az, v * edgeT(az)]; }, f, {
    rad: (az, th, u, v) => {
      const flow = az + tw * v + (o.part ?? 0) * (1 - v);
      const fu = ((flow / (Math.PI * 2)) % 1 + 1) % 1;
      const clump = wrapN(fu * N, v * 2.2, N);                              // soft clumps of strands, uneven in size
      let d = vol + crown * (1 - v) ** 2 + (o.amp ?? 0.0065) * clump * sstep(0.08, 0.35, v) * (1 - 0.4 * v);
      if (o.curl) d += o.curl * vnoise(fu * 60, v * 10) * sstep(0.05, 0.3, v);
      if (o.lift) d += o.lift(az, v);
      // how far out the scalp is here: the hair may never sink into it, and near the hairline it lies on it
      let rr = r;
      for (let k = 0; k < 2; k++) { const q = lenAt(az, th, rr), R = Math.hypot(...q); rr *= (scalpAt(sc, ...q) + hug) / R; }
      const dHug = rr - r, e = o.noHug ? 0 : sstep(o.hugFrom ?? 0.55, 1, v);
      return Math.max(dHug, d * (1 - e) + dHug * e + 0.0025 * clump * e);
    },
  });
}
// a bundle of strands from a to b (pony tail, spike, braid tuft): round, gently tapered, grooved along its length,
// the end feathered rather than sharp; bend curls it toward the tip
function strandBundle(a, b, r0, { flat = 0.85, bend = null, seg = 16, grooves = 9, tip = 0.25, len = 10 } = {}) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), L = A.distanceTo(B);
  const g = new THREE.CylinderGeometry(1, 1, 1, seg, len, false);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) + 0.5, x = p.getX(i), z = p.getZ(i), d = Math.hypot(x, z), ang = Math.atan2(x, z);
    const body = Math.sin(Math.min(1, t * 6 + 0.2) * Math.PI / 2) * (1 - (1 - tip) * t ** 1.4);   // swells from the tie, then tapers
    const w = r0 * body * (1 + 0.1 * Math.abs(Math.cos(ang * grooves / 2 + t * 2.5)) ** 0.6) * (d < 1e-3 ? 0 : 1);
    let X = (d ? x / d : 0) * w, Z = (d ? z / d : 0) * w * flat, Y = (1 - t) * L;
    if (bend) { const s = (1 - t) ** 2 * L; X += bend[0] * s; Z += bend[1] * s; }
    p.setXYZ(i, X, Y, Z);
  }
  const dir = B.clone().sub(A).normalize();
  g.applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir))).translate(...a);
  return outwardFrom(g.toNonIndexed(), [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], 80);
}
// a coiled ball (curls, a bun): a sphere with a spiral of strands wound round it
function coil(r, x, y, z, turns = 3, sw = 14, sh = 10, sx = 1, sy = 1, sz = 1) {
  const g = new THREE.SphereGeometry(r, sw, sh);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const X = p.getX(i), Y = p.getY(i), Z = p.getZ(i), az = Math.atan2(X, Z), th = Math.acos(Math.max(-1, Math.min(1, Y / r)));
    const k = 1 + 0.12 * Math.abs(Math.sin(az + th * turns * 2)) ** 0.7 - 0.06;
    p.setXYZ(i, X * k * sx, Y * k * sy, Z * k * sz);
  }
  return outwardFrom(g.translate(x, y, z), [x, y, z], 80);
}
// baked strand shading for the realistic hair (vertex colours): strands, roots, undersides and a thin highlight
function paintStrands(g, o = {}) {
  const p = g.attributes.position, n = g.attributes.normal, c = new Float32Array(p.count * 3), done = new Map();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i) - 0.01, z = p.getZ(i), L = Math.hypot(x, y, z) || 1;
    const nx = n.getX(i), ny = n.getY(i), nz = n.getZ(i);
    const key = (Math.round(x * 1e5) * 73856093) ^ (Math.round(y * 1e5) * 19349663) ^ (Math.round(z * 1e5) * 83492791) ^ (Math.round(nx * 20 + 20) << 4) ^ Math.round(ny * 20 + 20);   // a grid point is in up to six triangles: shade it once
    const had = done.get(key);
    if (had !== undefined) { c[i * 3] = c[i * 3 + 1] = c[i * 3 + 2] = had; continue; }
    const facing = (nx * x + ny * y + nz * z) / L, el = y / L, az = Math.atan2(x, z), u = (az + Math.PI) / (Math.PI * 2);
    const fl = u + (o.twist ?? 0.9) * Math.acos(Math.max(-1, Math.min(1, el))) / 1.6 / (Math.PI * 2);   // roughly along the flow from the crown
    const strand = wrapN(fl * 64, el * 1.2, 64), fine = hh(Math.floor(((fl % 1) + 1) % 1 * 96) + 0.5), clump = wrapN(fl * 26, el * 1.5, 26);
    let v = 0.6 + 0.18 * strand + 0.06 * fine + 0.08 * clump;
    v *= 0.78 + 0.22 * Math.max(0, facing) ** 1.2;                                // grooves and the gaps between clumps
    v *= 0.82 + 0.18 * sstep(-0.6, 0.4, ny);                                        // undersides in shadow
    v *= 1 - 0.18 * sstep(0.85, 1, el) * (o.part ? 0 : 1);                         // roots at the crown a touch darker
    const hl = Math.exp(-(((el - (o.band ?? 0.6)) / 0.07) ** 2)) * Math.max(0, facing) * (0.35 + 0.65 * strand ** 2);
    v += 0.34 * hl;                                                                  // a thin highlight, broken by the strands
    v *= 1 - 0.2 * sstep(-0.04, -0.2, y);                                            // lengths fall a shade deeper below the head
    c[i * 3] = c[i * 3 + 1] = c[i * 3 + 2] = v = Math.min(1.15, v);
    done.set(key, v);
  }
  g.setAttribute("color", new THREE.BufferAttribute(c, 3));
  return g;
}
// how each realistic cut lies (clumps, swirl, side part, wisps, lift, curl)
const STRANDS = {
  short: { clumps: 26, wisp: 0.035 }, buzz: { clumps: 40, vol: 0.0016, crown: 0.0015, amp: 0.0012, wisp: 0.01, nv: 14, hugFrom: 0.3 },
  sidepart: { clumps: 30, twist: 1.4, part: 0.7, wisp: 0.03 }, long: { clumps: 34, wisp: 0.03 }, wavy: { clumps: 28, twist: 1.5, wisp: 0.035 },
  bob: { clumps: 26, wisp: 0.02, ears: true }, pony: { clumps: 32, twist: 0.35, wisp: 0.015 }, bun: { clumps: 32, twist: 0.25, wisp: 0.015 },
  braids: { clumps: 28, twist: 0.15, wisp: 0.015 }, curly: { clumps: 22, twist: 2.0, wisp: 0.035, curl: 0.006 }, spiky: { clumps: 28, wisp: 0.03 },
  mohawk: { clumps: 40, vol: 0.0016, crown: 0.0015, amp: 0.0012, wisp: 0.01, nv: 14, hugFrom: 0.3, burn: 0.15 },
};
function realHair(style, f) {
  const parts = [], cut = HAIRCUT[style], o = STRANDS[style] || {};
  if (cut) parts.push(strandCap(cut, f, style === "sidepart"
    ? { ...o, lift: (az, v) => 0.012 * Math.exp(-(((az - 0.35) / 0.8) ** 2)) * (1 - v) * sstep(0, 0.3, v) }   // the swept side stands up a little
    : o));
  if (style === "long" || style === "wavy") {   // lengths down the back: fine clumps, layered uneven ends (never longer than before)
    const len = 0.4, wavy = style === "wavy";
    const g = new THREE.CylinderGeometry(0.15, 0.125, len, 60, 12, true, Math.PI - 0.95, 1.9);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i), t = (len / 2 - y) / len;
      let x = p.getX(i), z = p.getZ(i), yy = y;
      const a = Math.atan2(x, z), ua = (a + Math.PI) / (Math.PI * 2);
      if (wavy) { const w = 1 + 0.05 * Math.sin(t * 13 + a * 3); x *= w; z *= w; }
      const w = 1 + (0.022 * vnoise(ua * 60, t * 2) + 0.006 * Math.abs(Math.cos(a * 40))) * sstep(0.05, 0.3, t);
      x *= w; z *= w;
      if (t > 0.99) yy += 0.05 * vnoise(ua * 40, 9.1) ** 1.3;   // layered ends, cut a little shorter in places
      p.setXYZ(i, x * (f ? 0.92 : 0.95), yy, z * 0.92);
    }
    g.translate(0, 0.0 - len / 2, -0.02);
    parts.push(outward(g, 80, 0, -0.02));
  }
  if (style === "bob") parts.push(strandCap([0.162, 0.9, 1.25, 1.4], f, { clumps: 26, wisp: 0.012, vol: 0.004, crown: 0.005, nu: 72, nv: 12, noHug: true, ears: true, low: 0 }));
  if (style === "pony") {   // a tie, then the tail: a grooved bundle that swings out and feathers at the end
    parts.push(coil(0.028, 0, -0.06, -0.142, 2, 12, 8));
    parts.push(strandBundle([0, -0.05, -0.15], [0, -0.25, -0.2], 0.042, { flat: 0.85, bend: [0, 0.22], grooves: 11, tip: 0.3 }));
  }
  if (style === "bun") {   // a wound bun with a band at its base
    parts.push(coil(0.06, 0, 0.12, -0.115, 3, 22, 16));
    parts.push(outwardFrom(new THREE.TorusGeometry(0.045, 0.006, 6, 20).rotateX(0.9).translate(0, 0.098, -0.1), [0, 0.1, -0.1]));
  }
  if (style === "braids") for (const s of [-1, 1]) {   // three-strand plaits: lobes that cross left and right down each braid
    for (let k = 0; k < 9; k++) {
      const yy = -0.02 - k * 0.03, side = k % 2 ? 1 : -1;
      const g = coil(0.02, 0, 0, 0, 1, 10, 7, 1.15, 1.05, 0.9);
      g.rotateZ(side * 0.5).translate(s * (0.075 + k * 0.003) + side * 0.006, yy, -0.125 + k * 0.003);
      parts.push(g);
    }
    parts.push(outwardFrom(new THREE.TorusGeometry(0.012, 0.004, 5, 12).rotateX(Math.PI / 2).translate(s * 0.101, -0.272, -0.1), [s * 0.101, -0.272, -0.1]));   // the tie
    parts.push(strandBundle([s * 0.1, -0.276, -0.1], [s * 0.104, -0.33, -0.095], 0.016, { grooves: 7, tip: 0.45, seg: 10, len: 5 }));
  }
  if (style === "curly") {   // tight curls over the crown and sides, none over the forehead
    const K = 42;
    for (let k = 0; k < K; k++) {
      const az = (k / K) * Math.PI * 2 * 3 + hh(k) * 0.3, th = 0.25 + 0.62 * hh(k + 40);
      if (Math.cos(az) > 0.6 && th > 0.7) continue;
      const [x, y, z] = headShape(0.15 * Math.sin(th) * Math.sin(az), 0.15 * Math.cos(th), 0.15 * Math.sin(th) * Math.cos(az), f);
      parts.push(coil(0.024 + 0.008 * hh(k + 9), x, y, z, 2 + (k % 2), 8, 6));
    }
    parts.push(coil(0.046, 0, 0.15, -0.01, 3, 12, 9));
  }
  if (style === "spiky") for (let k = 0; k < 17; k++) {   // textured, gelled pieces lifting out of the crown
    const K = 16, az = (k / K) * Math.PI * 2 + hh(k) * 0.25, th = k === 16 ? 0.05 : 0.42 + 0.22 * hh(k + 3);
    const [x, y, z] = headShape(0.15 * Math.sin(th) * Math.sin(az), 0.15 * Math.cos(th), 0.15 * Math.sin(th) * Math.cos(az), f);
    const d = new THREE.Vector3(x, y + 0.03, z).normalize(), L = 0.055 + 0.025 * hh(k + 7);
    const e = d.clone().multiplyScalar(L).add(new THREE.Vector3(0, 0.004, -0.014));
    parts.push(strandBundle([x - d.x * 0.03, y - d.y * 0.03, z - d.z * 0.03], [x + e.x, y + e.y, z + e.z], 0.026, { flat: 0.75, grooves: 5, tip: 0.12, seg: 10, len: 6 }));
  }
  if (style === "mohawk") {   // a crest of gelled strands down the middle, no taller than before
    for (let k = 0; k < 9; k++) {
      const z0 = 0.11 - k * 0.03, y0 = 0.1 + 0.02 * Math.cos((k - 4) * 0.35), hgt = 0.085 - Math.abs(k - 4) * 0.007;
      parts.push(strandBundle([0, y0 - 0.02, z0], [0, y0 + hgt, z0 - 0.04], 0.022, { flat: 0.45, grooves: 6, tip: 0.15, seg: 10, len: 6 }));
    }
    parts.push(outwardFrom(new THREE.SphereGeometry(1, 14, 10).scale(0.022, 0.05, 0.15).translate(0, 0.13, -0.01), [0, 0.13, -0.01]));
  }
  if (style === "afro") parts.push(sheet(0.2, 64, 26, (u, v) => { const az = -Math.PI + u * Math.PI * 2; return [az, v * edge(az, 1.45, 1.95, 2.15)]; }, false, {
    // a cloud of tight coils: lots of small bumps, never bigger than the old afro
    rad: (az, th) => { const u = (az + Math.PI) / (Math.PI * 2); return -0.012 * (1 - wrapN(u * 70, th * 11, 70)) - 0.004 * (1 - wrapN(u * 24, th * 4, 24)); },
  }).translate(0, 0.07, -0.03));
  return parts.length ? paintStrands(merge(parts), { part: style === "sidepart", twist: o.twist }) : null;
}
export function hairGeo(style, f, hatted = false) {
  return keep(`hair${style}${f}${hatted ? "h" : ""}`, () => {
    if (MODE === "new" && !hatted) return realHair(style, f);   // the new look: realistic hair (the classic look keeps the cartoon cut)
    const parts = [];
    const cut = HAIRCUT[style];
    const ball = (r, x, y, z, sx = 1, sy = 1, sz = 1, sw = 9, sh = 6) => outwardFrom(new THREE.SphereGeometry(r, sw, sh).scale(sx, sy, sz).translate(x, y, z), [x, y, z]);
    const toon = !hatted;
    if (cut) parts.push(toon ? lockCap(cut, f, LOCKS[style] || {}) : capSheet(cut[0], cut[1], cut[2], cut[3], f));
    if (style === "long" || style === "wavy") {   // hair down the back, a curved sheet from the crown to below the shoulders
      const len = 0.4, wavy = style === "wavy";
      const g = new THREE.CylinderGeometry(0.15, 0.125, len, toon ? 36 : 16, 8, true, Math.PI - 0.95, 1.9);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const y = p.getY(i), t = (len / 2 - y) / len;
        let x = p.getX(i), z = p.getZ(i), yy = y;
        if (wavy) { const w = 1 + 0.06 * Math.sin(t * 14 + x * 30); x *= w; z *= w; }
        if (toon) {
          const a = Math.atan2(x, z), lk = Math.abs(Math.cos(a * 18)) ** 0.7;
          const w = 1 + 0.035 * lk * t; x *= w; z *= w;                 // locks down the back
          if (t > 0.99) yy += 0.06 * (1 - tri(a / Math.PI * 9));          // ends cut into points (never longer than before)
        }
        p.setXYZ(i, x * (f ? 0.92 : 0.95), yy, z * 0.92);
      }
      g.translate(0, 0.0 - len / 2, -0.02);   // starts below any hat's edge, under the hair cap
      parts.push(outward(g, 80, 0, -0.02));
    }
    if (style === "bob") parts.push(toon ? lockCap([0.162, 0.9, 1.25, 1.4], f, { locks: 22, tips: 0.02, fringe: 0.05, vol: 0.004, crown: 0.005 }) : capSheet(0.162, 0.9, 1.25, 1.4, f, { dy: 0.004 }));   // a fuller crown
    if (style === "sidepart") {   // swept-over top
      if (toon) {
        const g = ball(0.09, 0.05, 0.115, 0.02, 1.15, 0.45, 1.32, 16, 10); g.rotateZ(-0.25).translate(0, 0.014, 0); parts.push(g);
        parts.push(lockSpike([0.07, 0.15, 0.07], [0.135, 0.125, 0.105], 0.03, 0.6, [0.0, -0.35]));   // the swoop over the front
      } else { const g = ball(0.09, 0.05, 0.115, 0.02, 1.1, 0.42, 1.3); g.rotateZ(-0.25).translate(0, 0.012, 0); parts.push(g); }
    }
    if (style === "pony") {
      if (toon) {   // a tie, then a thick tail that swings out and curls to a point
        parts.push(ball(0.032, 0, -0.06, -0.142, 1, 1, 1, 12, 8));
        parts.push(lockSpike([0, -0.05, -0.15], [0, -0.25, -0.2], 0.045, 0.85, [0, 0.25], 12));
      } else { const g = outwardFrom(new THREE.SphereGeometry(1, 10, 8).scale(0.036, 0.1, 0.034).rotateX(0.35).translate(0, -0.14, -0.165), [0, -0.14, -0.165]); parts.push(g, ball(0.03, 0, -0.06, -0.14)); }
    }
    if (style === "bun") {
      parts.push(ball(0.062, 0, 0.12, -0.115, 1, 1, 1, toon ? 16 : 9, toon ? 12 : 6));
      if (toon) for (let k = 0; k < 3; k++) { const g = new THREE.TorusGeometry(0.05 - k * 0.012, 0.009, 6, 18).rotateX(0.9).translate(0, 0.128 + k * 0.012, -0.112 + k * 0.006); parts.push(outwardFrom(g, [0, 0.13, -0.11])); }   // the twist
    }
    if (style === "braids") for (const s of [-1, 1]) for (let k = 0; k < 7; k++) {
      if (toon) { const g = ball(0.024, s * (0.075 + k * 0.004 + (k % 2 ? 0.006 : -0.006)), -0.02 - k * 0.038, -0.125 + k * 0.004, 1.05, 1.2, 0.95, 12, 8); g.rotateZ(0); parts.push(g); }
      else parts.push(ball(0.024, s * (0.075 + k * 0.004), -0.02 - k * 0.038, -0.125 + k * 0.004, 1, 1.15, 1));
    }
    if (toon && style === "braids") for (const s of [-1, 1]) parts.push(lockSpike([s * 0.1, -0.275, -0.1], [s * 0.104, -0.33, -0.095], 0.018, 0.9));   // tufts below the ties
    if (style === "curly") {   // a crown of curls on top of the cap, none over the forehead
      const K = toon ? 22 : 16;
      for (let k = 0; k < K; k++) {
        const az = (k / K) * Math.PI * 2, th = 0.45 + 0.4 * ((k * 7) % 3) / 2;
        if (Math.cos(az) > 0.6 && th > 0.7) continue;
        const [x, y, z] = headShape(0.15 * Math.sin(th) * Math.sin(az), 0.15 * Math.cos(th), 0.15 * Math.sin(th) * Math.cos(az), f);
        parts.push(toon ? ball(0.038 + 0.008 * ((k * 5) % 3) / 2, x, y, z, 1, 1, 1, 12, 9) : ball(0.042, x, y, z));
      }
      parts.push(ball(0.05, 0, 0.15, -0.01, 1, 1, 1, toon ? 14 : 9, toon ? 10 : 6));
    }
    if (style === "spiky") for (let k = 0; k < (toon ? 13 : 11); k++) {   // spikes pointing out of the crown
      const K = toon ? 13 : 11, az = (k / K) * Math.PI * 2, th = k === 0 ? 0 : 0.6;
      const [x, y, z] = headShape(0.15 * Math.sin(th) * Math.sin(az), 0.15 * Math.cos(th), 0.15 * Math.sin(th) * Math.cos(az), f);
      const d = new THREE.Vector3(x, y + 0.03, z).normalize();
      if (toon) {   // thicker, sharper spikes that sweep back a little, like a cartoon hero's
        const e = d.clone().multiplyScalar(0.082).add(new THREE.Vector3(0, 0.004, -0.018));
        parts.push(outwardFrom(lockSpike([x - d.x * 0.03, y - d.y * 0.03, z - d.z * 0.03], [x + e.x, y + e.y, z + e.z], 0.034, 0.8, null, 7), [x, y - 0.02, z]));
      } else {
        const c = new THREE.ConeGeometry(0.03, 0.075, 6).translate(0, 0.03, 0);
        c.applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d))).translate(x, y, z);
        parts.push(outwardFrom(c, [x, y - 0.02, z]));
      }
    }
    if (style === "mohawk") {
      if (toon) {   // a fin of five swept points, no taller than the old crest
        for (let k = 0; k < 5; k++) {
          const z0 = 0.1 - k * 0.055, y0 = 0.1 + 0.02 * Math.cos((k - 2) * 0.6);
          parts.push(outwardFrom(lockSpike([0, y0 - 0.02, z0], [0, y0 + 0.092 - Math.abs(k - 2) * 0.012, z0 - 0.05], 0.03, 0.42, null, 8), [0, y0, z0]));
        }
        parts.push(outwardFrom(new THREE.SphereGeometry(1, 14, 10).scale(0.022, 0.05, 0.15).translate(0, 0.13, -0.01), [0, 0.13, -0.01]));
      } else parts.push(outwardFrom(new THREE.SphereGeometry(1, 12, 10).scale(0.024, 0.085, 0.15).translate(0, 0.13, -0.01), [0, 0.13, -0.01]));
    }
    if (style === "afro") parts.push(sheet(0.2, toon ? 48 : 28, toon ? 20 : 14, (u, v) => { const az = -Math.PI + u * Math.PI * 2; return [az, v * edge(az, 1.45, 1.95, 2.15)]; }, false, {
      dy: 0.0,
      // cloud-like puffs: dips between them, never bigger than the old afro
      rad: toon ? (az, th) => -0.014 * (1 - (Math.abs(Math.sin(az * 4.5)) * Math.abs(Math.sin(th * 5.5))) ** 0.5) : null,
    }).translate(0, 0.07, -0.03));
    return parts.length ? paintHair(merge(parts), toon) : null;
  });
}
// how each style's locks lie (count, swirl, side part, fringe notches, hanging tips, volume)
const LOCKS = {
  short: { locks: 20, tips: 0.06 }, buzz: { locks: 30, tips: 0.02, fringe: 0.03, vol: 0.002, crown: 0.002 },
  sidepart: { locks: 18, twist: 1.3, part: 0.6, tips: 0.05 }, long: { locks: 22, tips: 0.05 }, wavy: { locks: 18, twist: 1.6, tips: 0.06 },
  bob: { locks: 22, tips: 0.04 }, pony: { locks: 18, twist: 0.4, tips: 0.03, fringe: 0.08 }, bun: { locks: 18, twist: 0.3, tips: 0.03 },
  braids: { locks: 16, twist: 0.2, tips: 0.03 }, curly: { locks: 14, twist: 2.2, tips: 0.07 }, spiky: { locks: 14, tips: 0.08, fringe: 0.09 },
  mohawk: { locks: 30, tips: 0.02, fringe: 0.03, vol: 0.002, crown: 0.002 },
};
// hair that would burst through a hat is swapped for a cropped cut under it
export const HIDES_UNDER_HAT = { afro: "short", curly: "short", spiky: "short", mohawk: "buzz", bun: "short", sidepart: "short" };

/* ---------- hats and eyewear ---------- */
export const HATS = ["none", "cap", "beanie", "beret", "headband"];
export function hatGeo(kind, f, big = false) {
  return keep(`hat${kind}${f}${big}`, () => {
    if (kind === "beanie") return merge([capSheet(0.17, 1.14, 1.48, 1.72, f, { ys: 1.08, dy: 0.008 }), bandSheet(0.177, 1.14, 1.48, 1.72, 0.3, f, { ys: 1.08, dy: 0.008 })]);
    if (kind === "cap") {
      const dome = capSheet(0.163, 1.2, 1.45, 1.5, f, { dy: 0.004 });
      const brim = new THREE.RingGeometry(0.13, 0.215, 18, 1, -Math.PI / 2 - 0.95, 1.9);
      brim.rotateX(-Math.PI / 2);
      const p = brim.attributes.position;
      for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setXYZ(i, x * (f ? 0.9 : 0.93), 0.062 - 1.1 * x * x - 0.12 * Math.max(0, z - 0.12), z); }
      brim.computeVertexNormals();
      const btn = outwardFrom(new THREE.SphereGeometry(0.012, 6, 4).translate(0, 0.168, 0), [0, 0.168, 0]);
      return merge([dome, brim.toNonIndexed(), btn]);
    }
    if (kind === "beret") return outwardFrom(new THREE.SphereGeometry(1, 18, 10).scale(0.165, 0.055, 0.17).rotateZ(-0.18).translate(0.012, 0.13, -0.01), [0.012, 0.13, -0.01]);
    if (kind === "headband") {
      const r = big ? 0.205 : 0.152, y = big ? 0.1 : 0.078;
      const g = new THREE.TorusGeometry(r, 0.012, 6, 28).rotateX(Math.PI / 2);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setXYZ(i, x * (f ? 0.9 : 0.93) * (big ? 1.06 : 1), p.getY(i) + y + (z > 0 ? 0.012 * z / r : 0), z * (z < 0 && !big ? 1.07 : 1) + (big ? -0.03 : 0)); }
      return outward(g.toNonIndexed(), 70, 0, big ? -0.03 : 0);
    }
    return null;
  });
}
export function shadesGeo(f) {
  return keep(`shades${f}`, () => {
    const parts = [];
    for (const s of [-1, 1]) { const x = s * 0.046, z = faceZ(x, 0.022, f) + 0.014; parts.push(outwardFrom(new THREE.SphereGeometry(1, 12, 8).scale(0.032, 0.022, 0.008).translate(x, 0.022, z), [x, 0.022, z])); }
    parts.push(new THREE.BoxGeometry(0.03, 0.007, 0.007).translate(0, 0.032, faceZ(0, 0.032, f) + 0.012));
    for (const s of [-1, 1]) { const [x] = headShape(s * 0.143, 0.03, 0, f); parts.push(new THREE.BoxGeometry(0.006, 0.007, 0.12).translate(x, 0.032, 0.05)); }
    return merge(parts);
  });
}


// handling table, vehicle builder, car body kit (shapes, paint, rims, plates), own car, helicopter, motorbike, emergency vehicles, headlights
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { bikePanels, dressHeavy } from "./heavy-detail.js";
import { scene } from "./00-scene.js";
import { BLOCK, addCollider, bcen } from "./01-city-layout.js";
import { NEWMAP } from "./map-mode.js";
import { WORLD } from "./world-net.js";
import { ROOF_HELIS } from "./world-places.js";
import { poolTex } from "./03-time-weather.js";
import { TTYPES } from "./07-traffic.js";
import { buildHeliModel, dressHeliDoor } from "./heli-model.js";
import { bodyDetails, bodyForm, cabinGeo, creaseNormals, densify, glassForm, sculpt } from "./car-detail.js";
import { groundDecal } from "./ground-order.js";
import { MODEL_OF, dressCar, dressGT, liftWithRoof, setCarMode } from "./car-model.js";
import { ui } from "./ctx.js";
import { initBoats } from "./boat.js";

// state owned by this file
export let darkTrim, glassMat, boxMat, reflectList, signMat, headLampMat, tyreMat, hubMat;
export let vWheelGeo, vHubGeo, plateTex, plateMat, chromeMat2, blobTex, blobMat, tyreLathe;
export let rimGeo, caliperGeo, caliperMat, handleGeo, headGeoV, tailGeoV, TRUCK_CAB, decCan, dctx, decTex;
export let decMat, decGeo, HANDLING, vehicles, trafficReady, tyreGeoV, TYPE_NAMES, shapeGlassMat;
export let cabinMat, slimHeadGeo, slimTailGeo, SHAPED, chromeMat, coneGeo, coneMat, headRig, ownCar;
export let car, HELIPADS, lampGlowMat;
// setters for other files
export function set_trafficReady(v) { return (trafficReady = v); }
export function set_car(v) { return (car = v); }

/* ---- car bodies: a curved side profile (wheel arches, bonnet, boot) extruded across the car with
   rounded edges, a raked glasshouse, a painted roof and dark trim (bumpers, grille, mirrors, skirts).
   Shared by traffic (instanced) and every drivable car, so a stolen car looks identical. ---- */
export function mergeGeos(list) {   // tiny merge for non-indexed geometries (position + normal)
  const parts = list.map((g) => (g.index ? g.toNonIndexed() : g));
  let n = 0; for (const g of parts) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3);
  let o = 0;
  for (const g of parts) { pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); o += g.attributes.position.count; }
  const m = new THREE.BufferGeometry();
  m.setAttribute("position", new THREE.BufferAttribute(pos, 3)); m.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  return m;
}
// corners rounded with quadratic curves (points flagged true stay sharp — e.g. the dense wheel-arch arcs)
export function roundShape(pts, r) {
  const sh = new THREE.Shape(), n = pts.length;
  const P = (i) => pts[(i + n) % n];
  const cut = (i, j) => { const [ax, ay] = P(i), [bx, by] = P(j), L = Math.hypot(bx - ax, by - ay) || 1, k = Math.min(r, L * 0.45) / L; return [ax + (bx - ax) * k, ay + (by - ay) * k]; };
  for (let i = 0; i < n; i++) {
    const v = P(i);
    if (v[2]) { if (i === 0) sh.moveTo(v[0], v[1]); else sh.lineTo(v[0], v[1]); continue; }
    const a2 = cut(i, i - 1), b2 = cut(i, i + 1);
    if (i === 0) sh.moveTo(a2[0], a2[1]); else sh.lineTo(a2[0], a2[1]);
    sh.quadraticCurveTo(v[0], v[1], b2[0], b2[1]);
  }
  sh.closePath();
  return sh;
}
export function extrudeSide(pts, width, bevel, round = 0) {   // pts are [z, y]; centred across x
  const sh = round > 0 ? roundShape(pts, round) : (() => { const q = new THREE.Shape(); pts.forEach(([z, y], k) => (k ? q.lineTo(z, y) : q.moveTo(z, y))); q.closePath(); return q; })();
  const depth = Math.max(0.05, width - 2 * bevel);
  const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 4, curveSegments: 6 });
  g.rotateY(-Math.PI / 2); g.translate(depth / 2, 0, 0);
  g.computeVertexNormals();
  return g;
}
// merge [geometry, [r,g,b]] pairs into one geometry with a colour per vertex (for MeshBasicMaterial vertexColors)
export function colorMerge(list) {
  const g = mergeGeos(list.map((e) => e[0])), n = g.attributes.position.count, col = new Float32Array(n * 3);
  let o = 0;
  for (const [geo, c] of list) { const k = (geo.index ? geo.index.count : geo.attributes.position.count); for (let i = 0; i < k; i++, o++) col.set(c, o * 3); }
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  return g;
}
// split a non-indexed geometry in two by face: pick(faceNormal, faceCentre) true goes to the first part
export function splitFaces(geo, pick) {
  const p = geo.attributes.position.array, nr = geo.attributes.normal.array, A = [[], []], B = [[], []];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), cen = new THREE.Vector3();
  for (let i = 0; i < p.length; i += 9) {
    a.fromArray(p, i); b.fromArray(p, i + 3); c.fromArray(p, i + 6);
    n.set(nr[i] + nr[i + 3] + nr[i + 6], nr[i + 1] + nr[i + 4] + nr[i + 7], nr[i + 2] + nr[i + 5] + nr[i + 8]).normalize();
    cen.copy(a).add(b).add(c).divideScalar(3);
    const T = pick(n, cen) ? A : B;
    for (let k = 0; k < 9; k++) { T[0].push(p[i + k]); T[1].push(nr[i + k]); }
  }
  return [A, B].map(([P, N]) => { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3)); return g; });
}
// d = { body:[w,h,l,y], up:[w,h,l,y,z], wr, wz, oneBox, rake, rear }
export function carShape(key, d) {
  const C = carShape.cache || (carShape.cache = {});
  if (C[key]) return C[key];
  const b = d.body, u = d.up, bev = 0.085;
  const L = b[2] / 2 - bev, W = b[0];
  const yS = b[3] - b[1] / 2 + 0.03 + bev, yb = b[3] + b[1] / 2 - bev;
  const zf = u[4] + u[2] / 2, zr = u[4] - u[2] / 2, yr = u[3] + u[1] / 2;
  const wz = d.wz, wr = d.wr, ar = wr + 0.085;
  const arch = (cz) => {   // a lipped cut over the wheel, rear edge to front edge (kept sharp)
    const out = [], dy = Math.max(-ar * 0.9, Math.min(ar * 0.9, yS - wr)), a0 = Math.asin(dy / ar);
    for (let k = 0; k <= 16; k++) { const a = Math.PI - a0 - (k / 16) * (Math.PI - 2 * a0); out.push([cz + Math.cos(a) * ar, wr + Math.sin(a) * ar, true, 1]); }
    return out;
  };
  const rake = (yr - yb) * (d.rake ?? 1.2), rear = (yr - yb) * (d.rear ?? 0.8);
  let pts;
  if (d.oneBox) {   // van: short bonnet, windscreen straight up into a long roof
    pts = [[-L + 0.06, yS, true], ...arch(-wz), ...arch(wz), [L - 0.05, yS], [L, yS + 0.14], [L + 0.01, yb - 0.18], [L - 0.12, yb - 0.01], [zf + 0.1, yb + 0.06],
      [zf - rake, yr - 0.08], [zf - rake - 0.35, yr], [-L + 0.2, yr], [-L, yr - 0.16], [-L - 0.01, yS + 0.14]];
  } else {
    pts = [[-L + 0.06, yS, true], ...arch(-wz), ...arch(wz), [L - 0.06, yS], [L + 0.01, yS + 0.12], [L + 0.02, yb - 0.14], [L - 0.14, yb - 0.02], [L - 0.62, yb + 0.04],
      [zf + 0.1, yb + 0.08], [zr - 0.05, yb + 0.08], [-L + 0.36, yb + 0.05], [-L + 0.04, yb - 0.04], [-L - 0.01, yb - 0.14], [-L + 0.01, yS + 0.1]];
  }
  // the bonnet and boot lid rise over the wheel arches (a fender line), so the arch cut never reaches the top
  // surface and the wheel tubs inside stay hidden under the panels
  const archTop = wr + ar, clr = 0.075;
  const lift = (q) => {
    if (q[3] || q[1] < yS + 0.22 || (q[0] < zf + 0.05 && q[0] > zr - 0.12)) return q;   // not under the glasshouse
    const dz = Math.min(Math.abs(q[0] - wz), Math.abs(q[0] + wz));
    const up = archTop + clr - q[1];
    if (up <= 0) return q;
    const f = Math.exp(-((Math.max(0, dz - ar * 0.45) / (ar * 0.6)) ** 2));
    return [q[0], q[1] + up * f, q[2]];
  };
  let body = extrudeSide(densify(pts).map(lift), W, bev, 0.16);
  if (!d.oneBox) {   // painted rocker panels between the arches, down over the dark floor pan (no black slab under the doors)
    const rl = Math.max(0.3, 2 * (wz - ar) - 0.1), rLo = 0.2, rHi = yS + 0.04;
    body = mergeGeos([body, ...[-1, 1].map((sx) => new THREE.BoxGeometry(0.07, rHi - rLo, rl, 1, 2, 6).translate(sx * (W / 2 - 0.06), (rHi + rLo) / 2, 0))]);
  }
  const gw = d.oneBox ? W - 0.2 : u[0];
  const S = { yS, yb, yr, zf, zr, wz, ar, wr, W, L: L + bev, lampY: (yS + 0.12 + yb - 0.14) / 2, rake, rear, gw, oneBox: !!d.oneBox };
  const form = bodyForm(S), gform = glassForm(S, d.lean ?? 0.11);
  sculpt(body, form);
  let glass = null, roof = null;
  if (!d.oneBox) {
    // one glasshouse up to the roof line; its top faces become the painted roof, so the roof is flush with the glass
    // (no separate lid sitting on top) and the cabin keeps the same headroom
    glass = extrudeSide(densify([[zf + 0.16, yb + 0.07], [zf - rake, yr - 0.002], [zr + rear, yr - 0.002], [zr - 0.1, yb + 0.07]], 0.2), gw, 0.06, 0.12);
    sculpt(glass, gform);
  } else {
    glass = extrudeSide([[zf + 0.06, yb + 0.12], [zf - rake + 0.04, yr - 0.14], [zf - rake - 0.02, yr - 0.14], [zf + 0.0, yb + 0.12]], W - 0.2, 0.03);
    sculpt(glass, form);
  }
  const bx = (w, h, dd, x, y, z) => new THREE.BoxGeometry(w, h, dd).translate(x, y, z);
  const Lo = L + bev;
  const det = bodyDetails(S, d);
  const trimParts = [
    bx(W * 0.98, 0.11, 0.12, 0, yS + 0.02, Lo - 0.03),              // front splitter / bumper lip
    bx(W * 0.98, 0.11, 0.12, 0, yS + 0.02, -Lo + 0.03),             // rear bumper / diffuser
    ...det.trim,
  ];
  for (const sx of [-1, 1]) {
    trimParts.push(bx(0.05, 0.09, Math.max(0.2, 2 * (wz - ar) - 0.1), sx * (W / 2 + 0.008), yS - bev + 0.04, 0));   // side skirts
  }
  // floor pan under the cabin, between the wheel arches (keeps a low-seated driver inside the car)
  trimParts.push(bx(W - 0.34, yS - bev - 0.12 + 0.04, Math.max(0.3, 2 * (wz - ar) - 0.16), 0, (yS - bev + 0.04 + 0.12) / 2, 0));
  // wheel tubs: the arch is only cut where the tyres are; inboard of them it's closed (feet stay in the footwell)
  for (const cz of [-wz, wz]) trimParts.push(bx(W - 0.48, wr + ar - (yS - bev) + 0.02, 2 * ar, 0, (wr + ar + yS - bev) / 2, cz));
  const upperParts = [...det.upper];
  if (d.rails) for (const sx of [-1, 1]) upperParts.push(bx(0.05, 0.05, Math.abs(zf - rake - (zr + rear)) * 0.9, sx * (u[0] / 2 - 0.12), yr + 0.04, (zf - rake + zr + rear) / 2));
  const trim = mergeGeos([sculpt(mergeGeos(trimParts), form), sculpt(mergeGeos(upperParts.length ? upperParts : [bx(0.001, 0.001, 0.001, 0, yb, 0)]), d.oneBox ? form : gform)]);
  creaseNormals(trim, 40);
  // brightwork: belt-line strips, grille surround, exhaust tips, handles, reflectors, fog lights
  const chromeParts = [...det.chrome];
  for (const sx of d.twinPipe ? [-0.35, 0.35] : [-0.45]) chromeParts.push(new THREE.CylinderGeometry(0.045, 0.05, 0.16, 12).rotateX(Math.PI / 2).translate(sx, yS + 0.0, -Lo - 0.02));
  const beltParts = [];
  if (!d.oneBox) for (const sx of [-1, 1]) beltParts.push(bx(0.02, 0.025, Math.abs(zf - zr) + 0.2, sx * (u[0] / 2 + 0.005), yb + 0.08, (zf + zr) / 2));
  const chrome = mergeGeos([sculpt(mergeGeos(chromeParts), form), ...(beltParts.length ? [sculpt(mergeGeos(beltParts), gform)] : [])]);
  creaseNormals(chrome, 40);
  creaseNormals(body); if (glass) creaseNormals(glass);
  // the roof is the flat top between the windscreen's top edge and the rear window's top edge. (Going by height
  // and normal alone also painted the top of a steeply raked windscreen, like the Ayan GT's: a tilted painted panel.)
  if (glass && !d.oneBox) [roof, glass] = splitFaces(glass, (n, c) => n.y > 0.62 && c.y > yr - 0.16 && c.z < zf - rake + 0.02 && c.z > zr + rear - 0.02);
  // number plates (front and back)
  const plate = mergeGeos([new THREE.PlaneGeometry(0.52, 0.12).translate(0, yS + 0.17, Lo + 0.016), new THREE.PlaneGeometry(0.52, 0.12).rotateY(Math.PI).translate(0, yS + 0.24, -Lo - 0.016)]);
  { const uv = []; for (let q = 0; q < 2; q++) uv.push(0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 1, 1); plate.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); }
  // lamp glass that is lit by itself (vertex coloured, one draw call): tail-lamp lens bodies and a full-width
  // light bar across the boot between them. The bright lamp signatures on top are the per-car lamp meshes.
  const lx = d.lampX ?? 0.6, glowParts = [];
  for (const sx of [-1, 1]) glowParts.push([bx(0.5, 0.115, 0.012, sx * lx, S.lampY + 0.02, -Lo - 0.002), [0.32, 0.015, 0.03]]);
  if (!d.oneBox) glowParts.push([bx(Math.max(0.1, 2 * lx - 0.5), 0.028, 0.012, 0, S.lampY + 0.02, -Lo - 0.006), [0.85, 0.05, 0.06]]);
  const glow = colorMerge(glowParts);
  // soft contact shadow under the car
  const blob = new THREE.PlaneGeometry(W + 0.7, b[2] + 0.8).rotateX(-Math.PI / 2).translate(0, 0.045, 0);
  // interior liner: the body is a solid extrusion, so under the glasshouse its top is a flat painted deck at the
  // belt line (yb + 0.165 with the bevel). Seen through the tinted glass it read as a body-coloured panel filling the
  // windows. A thin dark liner over that deck, inside the glass, makes the cabin read as a dark interior.
  let liner = null;
  if (!d.oneBox) {
    const yl = yb + 0.165, k = (yl - (yb + 0.07)) / (yr - yb - 0.072);
    const lf = zf + 0.16 - k * (0.16 + rake) + 0.06, lr = zr - 0.1 + k * (rear + 0.1) - 0.06;   // where the glass meets the deck
    // a grid laid on the deck (heights found by dropping rays on the body), 8 mm above it. Each point is kept inside
    // the glasshouse (tested against the glass itself): near the windscreen and rear window, where the deck curves up
    // into the bonnet or boot, it drops under the glass line (and under the paint), and at the sides it follows the
    // windows as they lean in, so none of the liner ever shows outside the glass.
    const deck = new THREE.Mesh(body), shell = new THREE.Mesh(mergeGeos([glass, roof]), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    const ray = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0), up = new THREE.Vector3(0, 1, 0), o = new THREE.Vector3();
    const inside = (x, y, z) => { ray.set(o.set(x, y + 0.005, z), up); return ray.intersectObject(shell, false).length % 2 === 1; };
    const NX = 8, NZ = 22, grid = [];
    for (let r = 0; r <= NZ; r++) {
      const z = lr + ((lf - lr) * r) / NZ, row = [];
      for (let c = 0; c <= NX; c++) {
        const u = (c / NX) * 2 - 1;
        let x = u * (gw / 2) * gform(yl), y = yl;
        ray.set(o.set(x * 0.98, yr + 0.5, z), down); const h = ray.intersectObject(deck, false)[0];
        if (h) y = h.point.y + 0.008;
        for (let k = 0; k < 8 && !inside(x, y, z); k++) x *= 0.985;                    // pull in from the side glass
        for (let k = 0; k < 12 && !inside(x, y, z); k++) y = Math.max(yb, y - 0.012);  // duck under the glass line
        row.push([x, y, z]);
      }
      grid.push(row);
    }
    const pos = [];
    for (let r = 0; r < NZ; r++) for (let c = 0; c < NX; c++) {
      const a = grid[r][c], b = grid[r][c + 1], cc = grid[r + 1][c + 1], dd = grid[r + 1][c];
      pos.push(...a, ...cc, ...b, ...a, ...dd, ...cc);
    }
    liner = new THREE.BufferGeometry(); liner.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); liner.computeVertexNormals();
  }
  return (C[key] = { body, glass, roof, trim, chrome, plate, blob, glow, liner, yS, yb, yr, zf, zr, wz, ar, wr, W, L: Lo, lampY: S.lampY, rake, rear, gw, form, oneBox: !!d.oneBox, cabin: d.oneBox ? null : mergeGeos([cabinGeo(S), liner]) });
}
export function newVehicle(kind, spec, col) {
  const v = {
    kind, spec, type: null, col,
    group: new THREE.Group(), body: new THREE.Group(), doors: [], wheels: [], geoms: [],
    paint: new THREE.MeshPhysicalMaterial({ color: col, metalness: 0.55, roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.07, envMapIntensity: 1.15 }),
    tailMat: new THREE.MeshStandardMaterial({ color: 0x30060a, emissive: 0xff2233, emissiveIntensity: 0.8 }),
    pos: new THREE.Vector3(), heading: 0, vel: new THREE.Vector3(), vy: 0, steer: 0,
    airborne: false, lastGH: 0, roll: 0, pitch: 0, wheelSpin: 0, wr: 0.38,
    skidAcc: 0, smokeAcc: 0, exhaustAcc: 0, lastUsed: 0, victim: null,
    halfW: 0.95, halfL: 2.1, bodyY: 0.55, headZ: 2.1, half: 1.25,
    health: 100, wreck: false, burnT: 0, fxT: 0, dents: [], lamps: [], ai: null,
    baseCol: new THREE.Color(col), rad: 0.98, baseSpec: spec, nitroFuel: 1,
    mods: { engine: 0, brakes: 0, nitro: false, rim: null, neon: null },
  };
  v.group.add(v.body);
  scene.add(v.group);
  reflectList.push(v.paint);
  vehicles.push(v);
  return v;
}
export function vBox(v, w, h, d, mat, x, y, z, dent) {
  // painted (dentable) panels are rounded boxes: soft edges instead of sharp blocks (stage 12); a crash still dents them
  const g = dent
    ? new RoundedBoxGeometry(w, h, d, 3, Math.min(0.14, Math.min(w, h, d) * 0.22))
    : new THREE.BoxGeometry(w, h, d);
  v.geoms.push(g);
  const m = new THREE.Mesh(g, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  v.body.add(m);
  if (dent) v.dents.push({ mesh: m, geo: g, orig: g.attributes.position.array.slice() });
  if (mat === glassMat && !v.isBike) {
    // a flat window box sits on (or around) a solid painted cab, so through the see-through glass you saw the paint:
    // the window read as a tinted, painted-over panel. A dark backing just inside the glass makes it read as a window.
    const bg = new THREE.BoxGeometry(Math.max(0.01, w - 0.01), Math.max(0.01, h - 0.008), Math.max(0.01, d - 0.01));
    v.geoms.push(bg);
    const bk = new THREE.Mesh(bg, cabinMat); bk.position.set(x, y, z); bk.userData.noFit = true; v.body.add(bk);
    (v.winBacks || (v.winBacks = [])).push(bk);   // hidden in first person, so the driver can see out
  }
  return m;
}
export function addDoor(v, side, hingeZ, len, h, y, decal) {
  const pivot = new THREE.Group();
  pivot.position.set(side * (v.halfW + 0.01), y, hingeZ);
  const g = v.form ? new THREE.BoxGeometry(0.05, h, len, 1, 6, 5) : new THREE.BoxGeometry(0.05, h, len);
  if (v.form) {   // shaped car: the door panel follows the body's curves (bulge, tuck, plan taper)
    const p = g.attributes.position.array;
    for (let i = 0; i < p.length; i += 3) p[i] += side * v.halfW * (v.form(y + p[i + 1], hingeZ - len / 2 + p[i + 2]) - 1);
    g.computeVertexNormals();
  }
  v.geoms.push(g);
  const panel = new THREE.Mesh(g, v.paint);
  panel.position.set(0, 0, -len / 2);
  panel.castShadow = true;
  pivot.add(panel);
  {   // door card on the inside: a trim panel with an armrest and a pull (one mesh, visual only)
    const cg = mergeGeos([new THREE.BoxGeometry(0.02, h * 0.7, len * 0.86, 1, 4, 4).translate(-side * 0.032, -h * 0.05, -len / 2),
      new THREE.BoxGeometry(0.07, 0.045, len * 0.45).translate(-side * 0.07, -h * 0.02, -len * 0.55),
      new THREE.BoxGeometry(0.03, 0.03, 0.16).translate(-side * 0.05, h * 0.16, -len * 0.72)]);
    if (v.form) {
      const p = cg.attributes.position.array;
      for (let i = 0; i < p.length; i += 3) p[i] += side * v.halfW * (v.form(y + p[i + 1], hingeZ + p[i + 2]) - 1);
    }
    v.geoms.push(cg);
    const card = new THREE.Mesh(cg, cabinMat);
    card.userData.noFit = true;
    pivot.add(card);
  }
  if (!v.form) {   // boxy cab: where the door crosses the side window band, give it a window (dark backing + glass) so the
    // painted door panel doesn't show through the glass as a painted-over window
    for (const c of v.body.children) {
      const P = c.material === glassMat && c.geometry.parameters;
      if (!P || P.width / 2 < v.halfW - 0.15) continue;
      const y0 = Math.max(y - h / 2, c.position.y - P.height / 2) + 0.02, y1 = Math.min(y + h / 2, c.position.y + P.height / 2) - 0.02;
      const z0 = Math.max(hingeZ - len, c.position.z - P.depth / 2) + 0.05, z1 = Math.min(hingeZ, c.position.z + P.depth / 2) - 0.05;
      if (y1 - y0 < 0.08 || z1 - z0 < 0.1) continue;
      const wy = (y0 + y1) / 2 - y, wz = (z0 + z1) / 2 - hingeZ;
      const bk = new THREE.Mesh(new THREE.BoxGeometry(0.008, y1 - y0, z1 - z0), cabinMat); bk.position.set(side * 0.029, wy, wz); bk.userData.noFit = true;
      const gl = new THREE.Mesh(new THREE.BoxGeometry(0.008, y1 - y0, z1 - z0), glassMat); gl.position.set(side * 0.038, wy, wz); gl.userData.noFit = true; gl.renderOrder = 2;
      v.geoms.push(bk.geometry, gl.geometry);
      pivot.add(bk, gl);
      (v.winBacks || (v.winBacks = [])).push(bk);
    }
  }
  const handle = new THREE.Mesh(handleGeo, darkTrim);
  handle.position.set(side * (0.045 + (v.form ? v.halfW * (v.form(y + h * 0.28, hingeZ - len * 0.84) - 1) : 0)), h * 0.28, -len * 0.84);
  pivot.add(handle);
  if (decal) {
    const d = new THREE.Mesh(decGeo, decMat);
    d.position.set(side * 0.032, 0, -len / 2);
    d.rotation.y = (side * Math.PI) / 2;
    pivot.add(d);
  }
  v.body.add(pivot);
  v.doors.push({ pivot, side, hingeZ, open: 0, target: 0 });
}
export function addWheels(v, wx, wz, r, onBody, width = 1) {
  v.hubMat = hubMat.clone();                 // per-vehicle so rims can be repainted
  reflectList.push(v.hubMat);
  const pts = onBody ? [[0, wz, true], [0, -wz, false]] : [[-wx, wz, true], [wx, wz, true], [-wx, -wz, false], [wx, -wz, false]];
  for (const [sx, sz, front] of pts) {
    const g = new THREE.Group();
    g.position.set(sx, r, sz);
    const t = new THREE.Mesh(tyreGeoV || (tyreGeoV = tyreLathe(1, 0.3)), tyreMat);
    t.scale.set(width, r, r);
    t.castShadow = true;
    const h = new THREE.Mesh(rimGeo, v.hubMat);
    h.scale.set(width * 0.3, r * 2, r * 2);
    g.add(t, h);
    if (!onBody) {   // brake caliper hugging the disc, behind the spokes (on the steering group, so it doesn't spin)
      const c = new THREE.Mesh(caliperGeo, caliperMat);
      c.scale.set(0.07 * width, 0.11 * r / 0.36, 0.17 * r / 0.36);
      c.position.set(Math.sign(sx) * 0.035 * width, r * 0.4, -r * 0.28);
      c.rotation.x = -0.62;
      c.userData.noFit = true;
      g.add(c);
    }
    (onBody ? v.body : v.group).add(g);
    v.wheels.push({ g, t, h, front });
  }
  v.wr = r;
}
export function addLamps(v, y, zf, zr, sx = 0.62, slim = false) {
  for (const x of sx === 0 ? [0] : [-sx, sx]) {
    const hl = new THREE.Mesh(slim ? slimHeadGeo : headGeoV, headLampMat);
    hl.position.set(x, y, zf);
    v.body.add(hl);
    v.lamps.push(hl);
    const tl = new THREE.Mesh(slim ? slimTailGeo : tailGeoV, v.tailMat);
    tl.position.set(x, y + 0.02, zr);
    v.body.add(tl);
  }
}
// doors are listed driver-first: side +1 is the car's left (local +x)
export function buildOwnCar() {
  const v = newVehicle("own", HANDLING.sports, 0x17c3b2);
  v.name = "Ayan GT"; v.twoSeater = true;   // P5: a two-seat coupe
  v.paint.metalness = 0.75; v.paint.roughness = 0.24;
  const shp = carShape("gt", { body: [1.9, 0.5, 4.2, 0.55], up: [1.52, 0.44, 1.85, 0.99, -0.3], wr: 0.38, wz: 1.35, rake: 1.7, rear: 1.4, twinPipe: true });
  shapedBody(v, shp);
  vBox(v, 1.7, 0.05, 0.38, darkTrim, 0, 0.98, -1.95);                           // ducktail spoiler
  for (const sx of [-0.62, 0.62]) vBox(v, 0.05, 0.16, 0.2, darkTrim, sx, 0.9, -1.95);
  const span = 2 * (shp.wz - shp.ar) - 0.08, dl = span / 2 - 0.02, top = shp.yb + 0.04, bot = shp.yS + 0.02;
  for (const side of [1, -1]) {
    addDoor(v, side, span / 2, dl, top - bot, (top + bot) / 2, true);
    addDoor(v, side, -0.02, dl, top - bot, (top + bot) / 2, false);
  }
  addLamps(v, shp.lampY, shp.L + 0.01, -shp.L - 0.01, 0.6, true);
  addWheels(v, 0.88, 1.35, 0.38);
  v.owned = true;
  // the Blender-made body (src/game/car-model.js); the classic one above stays, hidden, for Settings > Car model
  dressGT(v, { paint: v.paint, glass: shapeGlassMat, trim: darkTrim, chrome: chromeMat2, cabin: cabinMat, housing: chromeMat2,
    lamp_head: headLampMat, lamp_tail: v.tailMat, lamp_glow: lampGlowMat, rim_face: v.hubMat, tyre: tyreMat, plate: plateMat, mode: carModelMode() });
  return v;
}
// Settings > Graphics > Car model: "new" (made in Blender) or "classic" (built in code), for every Ayan GT in the world
export function carModelMode() { const c = ui.cfgRef && ui.cfgRef.current; return (c && c.carModel) === "classic" ? "classic" : "new"; }
export function syncCarModels() {
  const mode = carModelMode();
  if (mode === syncCarModels.last) return;
  syncCarModels.last = mode;
  for (const v of vehicles) if (v.cm) setCarMode(v, mode);
}
// ---- helicopter: same vehicle object as a car (door, seat, damage), its own flight model
export function buildHeli(col) {
  const v = newVehicle("heli", HANDLING.heli, col);
  v.name = "Helicopter"; v.isHeli = true;
  v.halfW = 1.05; v.halfL = 2.4; v.bodyY = 1.0; v.headZ = 2.4; v.half = 1.7; v.rad = 1.2;
  v.paint.metalness = 0.55; v.paint.roughness = 0.3;
  const parts = buildHeliModel(v.body, {
    paint: v.paint, glass: glassMat, lamp: headLampMat,
    hullGeo: (geo) => { v.geoms.push(geo); if (!v.dents.length) v.dents.push({ mesh: null, geo, orig: geo.attributes.position.array.slice() }); },
  });
  v.dents[0].mesh = parts.hull;
  v.heliParts = parts; v.rotor = parts.rotor; v.tailRotor = parts.tailRotor;
  v.extraMats = parts.mats;
  v.lamps.push(parts.landLight);
  // a door each side, like a car: the pilot's (left) and the co-pilot's; get in on the right and you slide across
  addDoor(v, 1, 1.35, 1.25, 0.9, 1.43, false);
  addDoor(v, -1, 1.35, 1.25, 0.9, 1.43, false);
  for (const d of v.doors) dressHeliDoor(d, v.paint, glassMat);
  v.seatX = 0.42;
  v.spool = 0; v.pitch = 0; v.roll = 0;
  return v;
}
// a drivable twin of a traffic vehicle (same dims + paint, so the swap is invisible)
export function buildFromTraffic(type, col) {
  const v = newVehicle("jacked", HANDLING[type.taxi ? "sedan" : type.name], col);
  v.type = type;
  v.name = TYPE_NAMES[type.name] || "Car";
  const b = type.body, u = type.up;
  v.halfW = b[0] / 2; v.halfL = b[2] / 2; v.bodyY = b[3]; v.headZ = b[2] / 2; v.half = type.half;
  v.rad = b[0] / 2 + 0.03;
  if (type.bike) { buildBike(v); return v; }
  // no back seat: one passenger at most (P5: the supercar, the box truck's cab and the cargo van seat two in all)
  if (type.name === "super" || type.name === "truck" || type.name === "van" || type.name === "muscle" || type.name === "pickup") v.twoSeater = true;
  const shp = SHAPED[type.name] ? (type.shape || (TTYPES.find((t) => t.name === SHAPED[type.name]) || {}).shape || null) : null;
  if (shp) shapedBody(v, shp);
  else {
    vBox(v, b[0], b[1], b[2], v.paint, 0, b[3], 0, true);
    vBox(v, u[0], u[1], u[2], type.upPaint ? v.paint : type.box ? boxMat : glassMat, 0, u[3], u[4], !!type.upPaint);
  }
  if (type.glass) for (const g of type.glass) vBox(v, g[0], g[1], g[2], glassMat, 0, g[3], g[4]);
  if (type.box) vBox(v, TRUCK_CAB[0], TRUCK_CAB[1], TRUCK_CAB[2], v.paint, 0, TRUCK_CAB[3], TRUCK_CAB[4], true);
  let sign = null;
  if (type.taxi) { sign = vBox(v, 0.6, 0.22, 0.3, signMat, 0, u[3] + u[1] / 2 + 0.12, u[4]); sign.castShadow = false; sign.userData.keep = true; }
  if (type.name === "bus") {
    for (const side of [1, -1]) addDoor(v, side, b[2] / 2 - 0.35, 1.0, 1.9, 1.35, false);
  } else if (type.name === "van") {
    for (const side of [1, -1]) addDoor(v, side, u[4] + u[2] / 2 + 0.05, 0.92, 1.4, b[3] + 0.38, false);
  } else if (shp && type.twoDoor) {   // stage 15.4 coupes and pickups: one long door a side, hinged where the model's is
    const [hz, dl, seatZ] = type.twoDoor, top = shp.yb + 0.04, bot = shp.yS + 0.02;
    if (type.seatX) v.seatX = type.seatX;
    for (const side of [1, -1]) {
      addDoor(v, side, hz, dl, top - bot, (top + bot) / 2, false);
      v.doors[v.doors.length - 1].hingeZ = seatZ + 0.52;   // (seats, getting in and out go by hingeZ - 0.52; the pivot stays on the real hinge)
    }
  } else if (shp) {   // doors fit between the wheel arches
    const span = 2 * (shp.wz - shp.ar) - 0.08, dl = span / 2 - 0.02, top = shp.yb + 0.04, bot = shp.yS + 0.02;
    for (const side of [1, -1]) {
      addDoor(v, side, type.hinges?.[0] ?? span / 2, dl, top - bot, (top + bot) / 2, false);
      addDoor(v, side, type.hinges?.[1] ?? -0.02, dl, top - bot, (top + bot) / 2, false);
    }
  } else {
    const dh = type.box ? 1.0 : b[1] * 0.9, dy = type.box ? b[3] + 0.32 : b[3];
    const zf = type.box ? TRUCK_CAB[4] + TRUCK_CAB[2] / 2 - 0.02 : u[4] + u[2] / 2 + 0.1;
    for (const side of [1, -1]) {
      addDoor(v, side, zf, 0.92, dh, dy, false);
      if (!type.box) addDoor(v, side, zf - 0.95, 0.9, dh, dy, false);
    }
  }
  if (shp) addLamps(v, shp.lampY, shp.L + 0.01, -shp.L - 0.01, type.lampX ?? 0.6, true);
  else addLamps(v, b[3] + 0.06, b[2] / 2 + 0.02, -b[2] / 2 - 0.02, type.lampX ?? 0.62);
  addWheels(v, type.wx ?? b[0] / 2 - 0.06, type.wz ?? b[2] / 2 - 0.85, type.wr);
  if (type.name === "truck" || type.name === "bus") dressHeavy(v, type.name);
  if (MODEL_OF[type.name]) {   // the Blender-made body (car-model.js); the code-built one stays for Settings > Car model: CLASSIC
    dressCar(v, MODEL_OF[type.name], { paint: v.paint, glass: shapeGlassMat, trim: darkTrim, chrome: chromeMat2, cabin: cabinMat, housing: chromeMat2, cargo: boxMat,
      lamp_head: headLampMat, lamp_tail: v.tailMat, lamp_glow: lampGlowMat, lamp_amber: lampGlowMat, rim_face: v.hubMat, tyre: tyreMat, plate: plateMat, mode: carModelMode() });
    if (sign) liftWithRoof(v, [sign], u[4]);
  }
  return v;
}
export function shapedBody(v, shp) {
  const geo = shp.body.clone();                 // its own copy so crashes can dent it
  v.geoms.push(geo);
  const m = new THREE.Mesh(geo, v.paint); m.castShadow = true; m.receiveShadow = true;
  v.body.add(m);
  v.dents.push({ mesh: m, geo, orig: geo.attributes.position.array.slice() });
  if (shp.glass && shp.roof) {   // glasshouse and painted roof as one closed mesh (two materials), so the seat fit sees a sealed cabin top
    if (!shp.shell) {
      shp.shell = mergeGeos([shp.glass, shp.roof]);
      const ng = shp.glass.attributes.position.count;
      shp.shell.addGroup(0, ng, 0); shp.shell.addGroup(ng, shp.roof.attributes.position.count, 1);
    }
    const gm = new THREE.Mesh(shp.shell, [shapeGlassMat, v.paint]); gm.castShadow = true; gm.renderOrder = 2; v.body.add(gm);
  } else if (shp.glass) { const gm = new THREE.Mesh(shp.glass, shapeGlassMat); gm.castShadow = true; gm.renderOrder = 2; v.body.add(gm); }
  const tm = new THREE.Mesh(shp.trim, darkTrim); tm.castShadow = true; v.body.add(tm);
  v.body.add(new THREE.Mesh(shp.chrome, chromeMat2), new THREE.Mesh(shp.plate, plateMat));
  if (shp.glow) v.body.add(new THREE.Mesh(shp.glow, lampGlowMat));
  const bl = new THREE.Mesh(shp.blob, blobMat); bl.renderOrder = 1; v.group.add(bl); v.blob = bl;
  v.shaped = true;
  v.form = shp.form; v.oneBox = shp.oneBox;   // a one-box van's windscreen is a pane laid on its solid nose
  if (shp.cabin) {   // dashboard and console you can see through the glass (visual only, not part of the seat fit)
    const cb = new THREE.Mesh(shp.cabin, cabinMat); cb.userData.noFit = true; v.body.add(cb);
  }
}
export function buildBike(v) {
  v.isBike = true; v.seatX = 0;
  v.halfW = 0.3; v.rad = 0.32;
  v.pose = { leg: 1.05, arm: 1.2, hipY: 0.48, lean: 0.35 };
  // stage 12: a round tank, a tapered tail and a nose fairing (painted; the tank and tail dent), tinted screen, and
  // the bike kit from heavy-detail.js (engine with fins, frame, swingarm, seats, exhaust, bars, mirrors, lamps)
  const P = bikePanels();
  for (const [geo, dent] of [[P.tank, true], [P.tail, true], [P.fairing, false]]) {
    v.geoms.push(geo);
    const m = new THREE.Mesh(geo, v.paint);
    m.castShadow = true;
    v.body.add(m);
    if (dent) v.dents.push({ mesh: m, geo, orig: geo.attributes.position.array.slice() });
  }
  v.geoms.push(P.screen);
  const scr = new THREE.Mesh(P.screen, shapeGlassMat);
  scr.renderOrder = 2;
  v.body.add(scr);
  for (const s of [-1, 1]) {                                    // forks
    const g = new THREE.BoxGeometry(0.05, 0.75, 0.05);
    v.geoms.push(g);
    const f = new THREE.Mesh(g, chromeMat);
    f.position.set(s * 0.09, 0.66, 0.74);
    f.rotation.x = 0.38;
    v.body.add(f);
  }
  dressHeavy(v, "bike");
  v.bodyY = 0.78; v.headZ = 0.94;
  addLamps(v, 0.92, 0.99, -1.11, 0);
  for (const m of v.body.children.slice(-2)) m.scale.set(0.42, 0.55, 1);   // bike-sized lamps (the car lamps are too big)
  addWheels(v, 0, 0.68, 0.34, true, 0.5);
  // no doors on a bike: a virtual one keeps the enter/exit sequence happy
  v.doors.push({ pivot: new THREE.Object3D(), side: 1, hingeZ: 0.45, open: 0, target: 0, dummy: true });
  // the Blender-made bike (car-model.js, tools/blender/bike.py); the code-built one stays for Settings > Car model: CLASSIC
  dressCar(v, "bike", { paint: v.paint, glass: shapeGlassMat, trim: darkTrim, chrome: chromeMat2, cabin: cabinMat, housing: chromeMat2,
    lamp_head: headLampMat, lamp_tail: v.tailMat, lamp_glow: lampGlowMat, lamp_amber: lampGlowMat, rim_face: v.hubMat, tyre: tyreMat, plate: plateMat, mode: carModelMode() });
}
// emergency vehicles: ambulance + fire truck (crewed by AI, stealable once the crew is out)
export function buildEmergency(role) {
  const amb = role === "ems";
  const v = newVehicle(role, HANDLING[amb ? "ambulance" : "firetruck"], amb ? 0xf4f4f2 : 0xc8161c);
  v.name = amb ? "Ambulance" : "Fire Truck";
  if (amb) v.twoSeater = true;   // P5: two up front (the back is the patient's)
  const b = amb ? [2.0, 0.85, 5.3, 0.74] : [2.45, 1.0, 8.2, 0.85];
  v.halfW = b[0] / 2; v.halfL = b[2] / 2; v.bodyY = b[3]; v.headZ = b[2] / 2;
  v.half = amb ? 1.6 : 3.2; v.rad = b[0] / 2 + 0.03;
  vBox(v, b[0], b[1], b[2], v.paint, 0, b[3], 0, true);
  const redMat = new THREE.MeshStandardMaterial({ color: 0xd11f2a, metalness: 0.3, roughness: 0.45 });
  v.extraMats = [redMat];
  let zf, dy, dh;
  if (amb) {
    vBox(v, 2.0, 1.3, 3.6, v.paint, 0, 1.82, -0.85, true);      // patient box
    vBox(v, 2.03, 0.22, 3.62, redMat, 0, 1.45, -0.85);          // red stripe
    vBox(v, 1.8, 0.55, 0.05, glassMat, 0, 1.55, 1.0);            // windshield
    vBox(v, 1.84, 0.6, 0.9, glassMat, 0, 1.445, 1.45);          // cab glass (down to the body: no gap)
    vBox(v, 1.88, 0.1, 0.98, v.paint, 0, 1.79, 1.44, true);      // cab roof over the glass
    zf = 1.98; dy = 1.15; dh = 1.2;
  } else {
    vBox(v, 2.45, 1.55, 2.3, v.paint, 0, 2.12, 2.85, true);     // crew cab
    vBox(v, 2.2, 0.62, 0.05, glassMat, 0, 2.35, 4.01);           // windshield
    vBox(v, 2.48, 0.55, 1.6, glassMat, 0, 2.38, 2.9);            // cab side glass
    vBox(v, 2.45, 1.15, 5.3, v.paint, 0, 1.93, -1.35, true);    // equipment body
    vBox(v, 2.48, 0.12, 5.3, chromeMat, 0, 1.45, -1.35);         // chrome rub strip
    for (const s of [-1, 1]) vBox(v, 0.08, 0.14, 6.2, chromeMat, s * 0.42, 2.66, -0.9);   // ladder rails
    for (let k = 0; k < 9; k++) vBox(v, 0.84, 0.05, 0.06, chromeMat, 0, 2.66, -3.8 + k * 0.72);
    zf = 3.98; dy = 1.55; dh = 1.4;
  }
  for (const side of [1, -1]) addDoor(v, side, zf, 0.95, dh, dy, false);
  // light bar (kept in both car models: it flashes)
  const lbY = amb ? 2.55 : 2.98, lbZ = amb ? 0.9 : 3.3, bar = [];
  bar.push(vBox(v, 1.3, 0.1, 0.32, darkTrim, 0, lbY - 0.04, lbZ));
  v.lbR = new THREE.MeshBasicMaterial({ color: 0xff2030 });
  v.lbB = new THREE.MeshBasicMaterial({ color: amb ? 0xffffff : 0xff2030 });
  v.lbCols = [0xff2030, amb ? 0xffffff : 0xff6a20];
  for (const [mat, x] of [[v.lbR, -0.36], [v.lbB, 0.36]]) {
    const g = new THREE.BoxGeometry(0.52, 0.13, 0.3);
    v.geoms.push(g);
    const m = new THREE.Mesh(g, mat);
    m.position.set(x, lbY + 0.06, lbZ);
    v.body.add(m); bar.push(m);
  }
  for (const m of bar) m.userData.keep = true;
  addLamps(v, b[3] + 0.08, b[2] / 2 + 0.02, -b[2] / 2 - 0.02, amb ? 0.7 : 0.9);
  addWheels(v, b[0] / 2 - 0.06, amb ? 1.75 : 2.9, amb ? 0.42 : 0.52);
  dressHeavy(v, amb ? "ems" : "fire");
  // the Blender-made body (car-model.js); the code-built one stays for Settings > Car model: CLASSIC
  dressCar(v, amb ? "ems" : "fire", { paint: v.paint, glass: shapeGlassMat, trim: darkTrim, chrome: chromeMat2, cabin: cabinMat, housing: chromeMat2, cargo: boxMat, stripe: redMat,
    lamp_head: headLampMat, lamp_tail: v.tailMat, lamp_glow: lampGlowMat, lamp_amber: lampGlowMat, rim_face: v.hubMat, tyre: tyreMat, plate: plateMat, mode: carModelMode() });
  liftWithRoof(v, bar, lbZ);
  return v;
}
// garage mods → handling
export function applyMods(v) {
  const m = v.mods, b = v.baseSpec;
  v.spec = Object.assign({}, b, {
    engine: b.engine * (1 + 0.16 * m.engine),
    maxSpd: b.maxSpd * (1 + 0.07 * m.engine),
    brake: b.brake * (1 + 0.14 * m.brakes),
  });
}
export function setNeon(v, col) {
  v.mods.neon = col;
  if (col == null) { if (v.neon) v.neon.visible = false; return; }
  if (!v.neon) {
    const g = new THREE.PlaneGeometry(v.halfW * 2 + 1.0, v.halfL * 2 + 1.0).rotateX(-Math.PI / 2);
    v.geoms.push(g);
    v.neonMat = new THREE.MeshBasicMaterial({ map: poolTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.8 });
    v.neon = new THREE.Mesh(g, v.neonMat);
    v.neon.position.y = 0.05;
    v.group.add(v.neon);
  }
  v.neon.visible = true;
  v.neonMat.color.setHex(col);
}
export function disposeVehicle(v) {
  scene.remove(v.group);
  v.geoms.forEach((g) => g.dispose());
  for (const m of [v.paint, v.hubMat]) { const k = reflectList.indexOf(m); if (k >= 0) reflectList.splice(k, 1); }
  v.paint.dispose();
  v.tailMat.dispose();
  for (const m of [v.hubMat, v.neonMat, v.lbR, v.lbB, ...(v.extraMats || [])]) if (m) m.dispose();
  const i = vehicles.indexOf(v);
  if (i >= 0) vehicles.splice(i, 1);
}
export function attachHeadlights(v) {
  for (const h of headRig) {
    v.group.add(h.cone, h.spot, h.tgt);
    const sx = v.isBike ? h.sx * 0.12 : h.sx;
    h.cone.position.set(sx, v.bodyY + 0.05, v.headZ);
    h.spot.position.set(sx, v.bodyY + 0.2, v.headZ - 0.1);
    h.tgt.position.set(h.sx * 1.5, 0.2, 26);
  }
}

export function init() {
  /* =====================================================================
     DRIVABLE VEHICLES — your own car + any car you steal. Each one has
     its own model, hinged doors, handling and physics state; `car`
     points at whichever one you're using.
     ===================================================================== */
  darkTrim = new THREE.MeshStandardMaterial({ color: 0x17191f, metalness: 0, roughness: 0.62 });   // matte plastic
  glassMat = new THREE.MeshStandardMaterial({
    color: 0x0e1420, metalness: 0.9, roughness: 0.12, envMapIntensity: 1.2, transparent: true, opacity: 0.42, depthWrite: false,
  });
  boxMat = new THREE.MeshStandardMaterial({ color: 0xe8e6e0, metalness: 0.3, roughness: 0.4 });
  reflectList = [];
 // per-vehicle materials that pick up the live reflection cube
  signMat = new THREE.MeshBasicMaterial({ color: 0xffe9a0 });
  headLampMat = new THREE.MeshBasicMaterial({ color: 0xfff1c9 });
  tyreMat = new THREE.MeshStandardMaterial({ color: 0x18191c, metalness: 0, roughness: 0.95 });   // matte rubber
  hubMat = new THREE.MeshStandardMaterial({ color: 0xb9bdc6, metalness: 0.8, roughness: 0.3, vertexColors: true });
  vWheelGeo = new THREE.CylinderGeometry(1, 1, 0.3, 14).rotateZ(Math.PI / 2);
 // (replaced by the lathed tyre below)
  vHubGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.32, 8).rotateZ(Math.PI / 2);
  plateTex = (() => { const c = document.createElement("canvas"); c.width = 256; c.height = 64; const g = c.getContext("2d");
    g.fillStyle = "#f4f2ea"; g.fillRect(0, 0, 256, 64); g.strokeStyle = "#1c2a5a"; g.lineWidth = 6; g.strokeRect(3, 3, 250, 58);
    g.fillStyle = "#1c2a5a"; g.font = "900 40px 'Segoe UI', Arial"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("DRFT·D1", 128, 35);
    const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4; return t; })();
  plateMat = new THREE.MeshStandardMaterial({ map: plateTex, roughness: 0.5 });
  chromeMat2 = new THREE.MeshStandardMaterial({ color: 0xdfe3ea, metalness: 1, roughness: 0.12, envMapIntensity: 1.3 });
  blobTex = (() => { const c = document.createElement("canvas"); c.width = 64; c.height = 128; const g = c.getContext("2d");
    for (let y = 0; y < 128; y++) for (let x = 0; x < 64; x++) { const dx = (x - 31.5) / 32, dy = (y - 63.5) / 64, r = Math.max(Math.abs(dx) ** 3 + Math.abs(dy) ** 3, 0); const a = Math.max(0, 1 - r) ** 1.6; g.fillStyle = `rgba(0,0,0,${a.toFixed(3)})`; g.fillRect(x, y, 1, 1); }
    return new THREE.CanvasTexture(c); })();
  blobMat = new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, opacity: 0.62, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -8 });
  // a real tyre: rounded sidewalls (lathed), unit radius 1 / width 0.3 like the old cylinder
  tyreLathe = (R, Wd) => { const pr = [[0.6, -0.5], [0.86, -0.52], [0.95, -0.46], [1, -0.3], [1, 0.3], [0.95, 0.46], [0.86, 0.52], [0.6, 0.5]].map(([r, y]) => new THREE.Vector2(r * R, y * Wd)); return new THREE.LatheGeometry(pr, 28).rotateZ(Math.PI / 2); };
  // rims (unit radius 0.5 like the tyre, axle along x, width 1 = tyre width): a barrel with a bright lip, five
  // tapered twin spokes set back from each face (recessed), a hub with lug nuts, and a dark brake disc behind the
  // spokes (vertex colours: the rim paint colour multiplies them). The caliper is per car, on the steering group.
  {
    const W = [1, 1, 1], LIP = [1.15, 1.15, 1.15], DARK = [0.22, 0.22, 0.24], DISC = [0.42, 0.42, 0.44], NUT = [0.8, 0.8, 0.8];
    const parts = [
      [new THREE.CylinderGeometry(0.34, 0.34, 1, 24, 1, true).rotateZ(Math.PI / 2), DARK],               // barrel (inside face)
      [new THREE.CylinderGeometry(0.27, 0.27, 0.16, 24).rotateZ(Math.PI / 2), DISC],                    // brake disc
      [new THREE.CylinderGeometry(0.075, 0.075, 0.2, 12).rotateZ(Math.PI / 2), DARK],                   // disc hat
    ];
    for (const sx of [-1, 1]) {   // about 700 triangles in all (traffic draws up to four per car)
      parts.push([new THREE.CylinderGeometry(0.34, 0.3, 0.1, 24, 1, true).rotateZ(Math.PI / 2).translate(sx * 0.45, 0, 0), LIP]);   // bright lip, sloping in to the face
      parts.push([new THREE.CylinderGeometry(0.09, 0.105, 0.14, 12).rotateZ(Math.PI / 2).translate(sx * 0.38, 0, 0), W]);   // hub
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2;
        for (const da of [-0.11, 0.11]) {   // twin spoke: two slim arms that splay toward the lip
          parts.push([new THREE.BoxGeometry(0.09, 0.23, 0.032).translate(0, 0.2, 0).rotateX(a + da).translate(sx * 0.38, 0, 0), W]);
        }
        parts.push([new THREE.BoxGeometry(0.05, 0.026, 0.026).translate(sx * 0.45, 0.062 * Math.cos(a + 0.63), 0.062 * Math.sin(a + 0.63)), NUT]);   // lug nut
      }
    }
    rimGeo = colorMerge(parts);
  }
  caliperGeo = new THREE.BoxGeometry(1, 1, 1);
  caliperMat = new THREE.MeshStandardMaterial({ color: 0xb8202a, metalness: 0.3, roughness: 0.45 });
  handleGeo = new THREE.BoxGeometry(0.03, 0.05, 0.2);
  headGeoV = new THREE.BoxGeometry(0.34, 0.14, 0.06);
  tailGeoV = new THREE.BoxGeometry(0.4, 0.12, 0.06);
  TRUCK_CAB = [2.0, 1.25, 1.6, 1.605, 1.75];
 // w, h, l, y, z

  // "Ayan" door decals (canvas texture — no external assets)
  decCan = document.createElement("canvas");
  decCan.width = 512;
 decCan.height = 128;
  dctx = decCan.getContext("2d");
  dctx.font = "italic 900 92px 'Segoe UI', Arial, sans-serif";
  dctx.textAlign = "center";
 dctx.textBaseline = "middle";
  dctx.lineWidth = 12;
 dctx.strokeStyle = "rgba(4,38,36,0.95)";
  dctx.strokeText("Ayan", 256, 68);
  dctx.fillStyle = "#fff7e6";
  dctx.fillText("Ayan", 256, 68);
  decTex = new THREE.CanvasTexture(decCan);
  decTex.encoding = THREE.sRGBEncoding;
  decTex.anisotropy = 8;
  decMat = new THREE.MeshBasicMaterial({ map: decTex, transparent: true });
  decGeo = new THREE.PlaneGeometry(0.78, 0.24);
  // per-class handling. wb = wheelbase (turn radius), seatY = seat height in the body
  // per-class handling, tuned to real-world pace (engine = launch accel in m/s², brake in m/s²).
  // maxSpd is the power asymptote; drag caps true top speed below it.
  //   sports ≈ 0-100 km/h in 4.5 s, top ~155 · sedan ≈ 8 s, top ~120 · suv ≈ 10 s, top ~110 · truck top ~85
  HANDLING = {
    sports: { maxSpd: 70, engine: 9.5, brake: 11, grip: 9.0, hbGrip: 2.1, steer: 0.6, wb: 2.7, mass: 1.0, camD: 7.8, camH: 3.0, seatY: 0.02 },
    sedan: { maxSpd: 55, engine: 6.0, brake: 9.5, grip: 8.4, hbGrip: 2.3, steer: 0.58, wb: 2.7, mass: 1.0, camD: 7.8, camH: 3.0, seatY: 0.05 },
    suv: { maxSpd: 50, engine: 5.4, brake: 9.0, grip: 7.6, hbGrip: 2.5, steer: 0.54, wb: 3.0, mass: 1.35, camD: 8.6, camH: 3.4, seatY: 0.25 },
    truck: { maxSpd: 40, engine: 3.4, brake: 7.5, grip: 7.0, hbGrip: 2.9, steer: 0.5, wb: 3.8, mass: 2.3, camD: 10.5, camH: 4.4, seatY: 0.62 },
    super: { maxSpd: 90, engine: 12.5, brake: 12, grip: 9.8, hbGrip: 2.0, steer: 0.62, wb: 2.6, mass: 0.95, camD: 7.6, camH: 2.8, seatY: -0.05 },
    van: { maxSpd: 46, engine: 4.6, brake: 8.5, grip: 7.4, hbGrip: 2.6, steer: 0.52, wb: 3.2, mass: 1.6, camD: 9.4, camH: 3.8, seatY: 0.32 },
    bus: { maxSpd: 34, engine: 2.4, brake: 6.5, grip: 6.6, hbGrip: 3.2, steer: 0.68, wb: 6.4, mass: 4.5, camD: 17, camH: 6.5, seatY: 0.75 },
    bike: { maxSpd: 75, engine: 11, brake: 10, grip: 10.5, hbGrip: 2.6, steer: 0.34, wb: 1.5, mass: 0.35, camD: 5.2, camH: 2.1, seatY: 0.42 },
    ambulance: { maxSpd: 52, engine: 5.6, brake: 9, grip: 7.6, hbGrip: 2.6, steer: 0.54, wb: 3.3, mass: 1.8, camD: 9.6, camH: 3.9, seatY: 0.32 },
    firetruck: { maxSpd: 40, engine: 3.6, brake: 7, grip: 7.0, hbGrip: 3.0, steer: 0.66, wb: 5.2, mass: 3.6, camD: 14, camH: 5.6, seatY: 0.75 },
    heli: { maxSpd: 46, engine: 0, brake: 0, grip: 0, hbGrip: 0, steer: 0, wb: 3, mass: 2.2, camD: 13, camH: 4.6, seatY: 0.6 },
    tank: { maxSpd: 17, engine: 4.2, brake: 9, grip: 13, hbGrip: 7, steer: 0.5, wb: 3.6, mass: 9, camD: 13.5, camH: 5.4, seatY: 0.3 },   // stage 25 (tank.js): slow, very heavy, turns on the spot
    muscle: { maxSpd: 74, engine: 10.5, brake: 10, grip: 8.4, hbGrip: 1.8, steer: 0.58, wb: 2.7, mass: 1.15, camD: 8.0, camH: 3.0, seatY: 0.02, sound: "muscle" },   // stage 15.4: big V8, loose rear
    luxury: { sound: "luxury", maxSpd: 65, engine: 7.6, brake: 10.1, grip: 8.8, hbGrip: 2.6, steer: .54, wb: 2.99, mass: 1.24, camD: 8.4, camH: 3.2, seatY: .15 },
    trail: { sound: "trail", maxSpd: 48, engine: 6.6, brake: 9.4, grip: 8.5, hbGrip: 2.7, steer: .59, wb: 2.78, mass: 1.48, camD: 8.7, camH: 3.5, seatY: .24 },
    pickup: { maxSpd: 52, engine: 6.2, brake: 9, grip: 7.8, hbGrip: 2.4, steer: 0.55, wb: 3.1, mass: 1.4, camD: 9.0, camH: 3.5, seatY: 0.25 },
    police: { maxSpd: 60, engine: 7.6, brake: 11, grip: 9.2, hbGrip: 2.3, steer: 0.6, wb: 2.7, mass: 1.15, camD: 7.8, camH: 3.0, seatY: 0.05 },
  };
  vehicles = [];
  trafficReady = false;
  tyreGeoV = null;
  TYPE_NAMES = { sedan: "Sedan", suv: "SUV", truck: "Box Truck", taxi: "Taxi", super: "Supercar", van: "Van", bus: "City Bus", bike: "Motorcycle", muscle: "Muscle Car", pickup: "Pickup", luxury: "Luxury Sedan", trail: "Off-road SUV" };
  shapeGlassMat = new THREE.MeshStandardMaterial({ color: 0x0f151d, metalness: 0.6, roughness: 0.04, envMapIntensity: 1.5, transparent: true, opacity: 0.8, depthWrite: false });   // smoky tint you can see the cabin through
  // lamp lenses: rounded, bevelled shapes instead of flat slabs
  const lens = (w, h, r) => { const sh = new THREE.Shape(), x = w / 2, y = h / 2; sh.moveTo(-x + r, -y); sh.lineTo(x - r, -y); sh.quadraticCurveTo(x, -y, x, -y + r); sh.lineTo(x, y - r); sh.quadraticCurveTo(x, y, x - r, y); sh.lineTo(-x + r, y); sh.quadraticCurveTo(-x, y, -x, y - r); sh.lineTo(-x, -y + r); sh.quadraticCurveTo(-x, -y, -x + r, -y); return new THREE.ExtrudeGeometry(sh, { depth: 0.02, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.01, bevelSegments: 2, curveSegments: 4 }).translate(0, 0, -0.02); };
  // headlamp signature: a running-light strip along the top of the lamp and two projector lenses under it
  // (over the chrome reflector in the housing); tail lamp signature: a lit ring round a darker red lens
  const disc = (x, y, r) => new THREE.CylinderGeometry(r, r, 0.022, 16).rotateX(Math.PI / 2).translate(x, y, -0.005);
  slimHeadGeo = mergeGeos([lens(0.44, 0.024, 0.011).translate(0, 0.034, 0), disc(-0.1, -0.014, 0.036), disc(0.1, -0.014, 0.036), lens(0.1, 0.018, 0.008).translate(0.17, -0.016, 0)]);
  slimTailGeo = mergeGeos([lens(0.46, 0.022, 0.01).translate(0, 0.044, 0), lens(0.46, 0.022, 0.01).translate(0, -0.044, 0), lens(0.022, 0.11, 0.01).translate(-0.219, 0, 0), lens(0.022, 0.11, 0.01).translate(0.219, 0, 0), lens(0.12, 0.03, 0.012)]);
  lampGlowMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  cabinMat = new THREE.MeshStandardMaterial({ color: 0x1b1d22, roughness: 0.75, metalness: 0.1 });
  SHAPED = { sedan: "sedan", taxi: "sedan", suv: "suv", super: "super", van: "van", muscle: "muscle", pickup: "pickup", luxury: "luxury", trail: "trail" };
  // motorcycle: frame, tank, seat, forks, bars — wheels ride on the leaning body
  chromeMat = new THREE.MeshStandardMaterial({ color: 0xd8dce4, metalness: 1, roughness: 0.18 });
  // one pair of real headlights that rides on whichever car you're driving
  coneGeo = new THREE.ConeGeometry(1.7, 13, 20, 1, true);
  coneGeo.rotateX(-Math.PI / 2);
  coneGeo.translate(0, 0, 6.5);
  coneMat = new THREE.MeshBasicMaterial({
    color: 0xffd9a0, transparent: true, opacity: 0.06,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  });
  headRig = [-0.62, 0.62].map((sx) => {
    const cone = new THREE.Mesh(coneGeo, coneMat);
    cone.rotation.x = 0.055;
    const spot = new THREE.SpotLight(0xffe2b0, 1.5, 55, 0.42, 0.55, 1.2);
    const tgt = new THREE.Object3D();
    spot.target = tgt;
    return { sx, cone, spot, tgt };
  });
  ownCar = buildOwnCar();
  car = ownCar;
  // helipads in the slalom yard, a short walk east of where you start
  HELIPADS = [{ x: 104, z: -122, h: 0, col: 0x1b2a4a }, { x: 104, z: -108, h: 0, col: 0xc8161c }];
  // new map (stage 27): the pair stands on its own apron near Ayan Autos, the heliports where world-layout.js found room
  const HP = NEWMAP ? WORLD.sites.filter((S) => S.heli) : null, MP = HP && HP.find((S) => S.id === "hp-main");
  if (MP) HELIPADS = [{ x: MP.x, z: MP.z - 7, y: MP.y, h: 0, col: 0x1b2a4a }, { x: MP.x, z: MP.z + 7, y: MP.y, h: 0, col: 0xc8161c }];
  {   // heliports: a concrete apron with a pad and a little control tower
    const HCOLS = [0x2c8a5a, 0xf2c12e, 0x2a7bd4, 0x6a2a8a, 0xd8641e, 0xe6e6e3, 0x16171b, 0xb81d24];
    const apron = groundDecal(new THREE.MeshStandardMaterial({ color: 0x6f6d68, roughness: 0.9 }), 0.02), towerM = new THREE.MeshStandardMaterial({ color: 0xd8d4cc, roughness: 0.7 });
    const towerG = new THREE.MeshStandardMaterial({ color: 0x15202c, metalness: 0.6, roughness: 0.15 });
    let k = 0;
    const spots = HP ? HP.filter((S) => S !== MP).map((S) => [S.x, S.z, S.y || 0, S.w])
      : ["1,2", "12,7", "8,12", "2,9", "5,1", "13,10", "10,13", "0,5"].map((key) => { const [bi, bj] = key.split(",").map(Number); return [bcen(bi), bcen(bj), 0]; });
    for (const [cx, cz, y, aw = BLOCK - 2] of spots) {
      const a = new THREE.Mesh(new THREE.PlaneGeometry(aw, aw).rotateX(-Math.PI / 2), apron);
      a.position.set(cx, y + 0.02, cz); a.receiveShadow = true; scene.add(a);
      const tw = new THREE.Mesh(new THREE.BoxGeometry(4, 9, 4), towerM); tw.position.set(cx + 12, y + 4.5, cz + 12); tw.castShadow = true; scene.add(tw);
      const tg = new THREE.Mesh(new THREE.BoxGeometry(4.6, 1.6, 4.6), towerG); tg.position.set(cx + 12, y + 9.6, cz + 12); scene.add(tg);
      addCollider(cx + 10, cx + 14, cz + 10, cz + 14, y + 10.4);
      HELIPADS.push({ x: cx - 3, z: cz - 3, y, h: (k * Math.PI) / 2, col: HCOLS[k++ % HCOLS.length] });
    }
    if (NEWMAP) for (const r of ROOF_HELIS) HELIPADS.push({ ...r, roof: true });   // roof pads (Hotel Coraline): drawn by the roof itself
    if (MP) {   // the main pair's apron
      const a = new THREE.Mesh(new THREE.PlaneGeometry(MP.w, MP.d).rotateX(-Math.PI / 2), apron);
      a.position.set(MP.x, MP.y + 0.02, MP.z); a.receiveShadow = true; scene.add(a);
    }
  }
  {
    const c = document.createElement("canvas"); c.width = c.height = 256;
    const g = c.getContext("2d");
    g.fillStyle = "rgba(20,22,30,0.85)"; g.beginPath(); g.arc(128, 128, 124, 0, Math.PI * 2); g.fill();
    g.strokeStyle = "#ffd38a"; g.lineWidth = 10; g.beginPath(); g.arc(128, 128, 108, 0, Math.PI * 2); g.stroke();
    g.fillStyle = "#ffffff"; g.font = "bold 150px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("H", 128, 136);
    const tex = new THREE.CanvasTexture(c); tex.encoding = THREE.sRGBEncoding;
    const padMat = new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -8 });
    for (const pad of HELIPADS) {
      if (!pad.roof) { const m = new THREE.Mesh(new THREE.PlaneGeometry(9, 9).rotateX(-Math.PI / 2), padMat); m.position.set(pad.x, (pad.y || 0) + 0.03, pad.z); m.receiveShadow = true; scene.add(m); }
      pad.v = buildHeli(pad.col);
      pad.v.pos.set(pad.x, pad.y || 0, pad.z); pad.v.heading = pad.h;
      pad.v.group.position.copy(pad.v.pos); pad.v.group.rotation.y = pad.h;
    }
  }
  initBoats();   // stage 28.2: the boats at their docks (boat.js)
  attachHeadlights(car);
}

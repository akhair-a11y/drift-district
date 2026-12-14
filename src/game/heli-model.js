// The helicopter model: a light five-seat utility helicopter (original design), shared by the flyable
// helicopters (04-vehicles buildHeli) and the police helicopter (13-police-heli-hq).
// Body frame: +z forward, +x the left side, y up from the bottom of the skids.
//
// The fuselage is one closed, smoothly lofted shell. Its triangles are split into paint, glass (a bubble
// canopy you can see the crew through, overhead skylights, rear cabin windows) and an accent stripe.
// A dark lining on the inside of the painted part stops you seeing through the cabin wall from outside.
// Seat fit (seat-fit.js) tests occupants against closed meshes, so every open mesh here is marked noFit.
import * as THREE from "three";

// fuselage profile: z, bottom y, top y, half width, superellipse exponent (higher = boxier)
const HULL = [
  [-2.15, 1.42, 1.92, 0.2, 2.2],
  [-1.9, 1.06, 2.06, 0.55, 2.4],
  [-1.55, 0.74, 2.14, 0.86, 2.6],
  [-1.15, 0.58, 2.17, 1.0, 2.7],
  [-0.5, 0.55, 2.18, 1.04, 2.7],
  [0.5, 0.55, 2.18, 1.05, 2.7],
  [1.15, 0.57, 2.13, 1.03, 2.6],
  [1.7, 0.62, 2.0, 0.97, 2.45],
  [2.15, 0.7, 1.8, 0.85, 2.3],
  [2.5, 0.8, 1.56, 0.66, 2.2],
  [2.75, 0.92, 1.33, 0.42, 2.1],
  [2.88, 1.03, 1.16, 0.16, 2.0],
];
// engine and gearbox fairing on the cabin roof
const COWL = [
  [-2.05, 1.95, 2.18, 0.26, 2.4],
  [-1.65, 1.95, 2.5, 0.5, 2.6],
  [-0.7, 1.95, 2.66, 0.6, 2.8],
  [0.35, 1.95, 2.63, 0.58, 2.8],
  [0.85, 1.95, 2.42, 0.46, 2.5],
  [1.1, 1.95, 2.12, 0.18, 2.2],
];
// tail boom: round, tapering, rising toward the fin
const BOOM = [
  [-1.85, 1.2, 2.1, 0.42, 2],
  [-3.0, 1.38, 2.06, 0.34, 2],
  [-4.5, 1.58, 2.06, 0.24, 2],
  [-5.6, 1.71, 2.09, 0.19, 2],
  [-6.2, 1.79, 2.11, 0.15, 2],
];

// Catmull-Rom through a table column (densifies a profile so the shell is smooth)
function sampleProfile(rows, step) {
  const out = [], n = rows.length;
  for (let i = 0; i < n - 1; i++) {
    const p0 = rows[Math.max(0, i - 1)], p1 = rows[i], p2 = rows[i + 1], p3 = rows[Math.min(n - 1, i + 2)];
    const k = Math.max(1, Math.round((p2[0] - p1[0]) / step));
    for (let j = 0; j < k; j++) {
      const t = j / k, t2 = t * t, t3 = t2 * t;
      out.push(p1.map((_, c) => 0.5 * (2 * p1[c] + (-p0[c] + p2[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 + (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * t3)));
    }
  }
  out.push(rows[n - 1].slice());
  return out;
}
// a closed loft: superellipse rings along z, capped at both ends. groupOf(x, y, z) picks each triangle's material slot.
// levels: heights where every ring gets a vertex on both sides, so window edges and stripes run in straight lines
function loft(rows, seg, step, groupOf, nGroups = 1, levels = null) {
  const S = sampleProfile(rows, step), pos = [], half = seg / 2;
  for (const [z, yb, yt, hw, n] of S) {
    const yc = (yb + yt) / 2, hh = (yt - yb) / 2, e = 2 / n;
    // angles down one side (0 = top, PI = bottom), with the nearest free one snapped onto each level
    const th = []; for (let k = 0; k <= half; k++) th.push((k / half) * Math.PI);
    if (levels) {
      const used = new Set([0, half]);
      for (const Y of levels) {
        const q = (Y - yc) / hh;
        if (Math.abs(q) > 0.97) continue;
        const t = Math.acos(Math.sign(q) * Math.abs(q) ** (1 / e));
        let best = -1, bd = 1e9;
        for (let k = 1; k < half; k++) if (!used.has(k) && Math.abs((k / half) * Math.PI - t) < bd) { bd = Math.abs((k / half) * Math.PI - t); best = k; }
        if (best < 0) continue;
        // keep the order: only snap if it stays between its neighbours
        if (t <= th[best - 1] || t >= th[best + 1]) continue;
        th[best] = t; used.add(best);
      }
    }
    for (let k = 0; k < seg; k++) {
      const a = k <= half ? th[k] : Math.PI * 2 - th[seg - k], s = Math.sin(a), c = Math.cos(a);
      pos.push(hw * Math.sign(s) * Math.abs(s) ** e, yc + hh * Math.sign(c) * Math.abs(c) ** e, z);
    }
  }
  const back = pos.length / 3; pos.push(0, (S[0][1] + S[0][2]) / 2, S[0][0]);
  const L = S.length - 1, front = pos.length / 3; pos.push(0, (S[L][1] + S[L][2]) / 2, S[L][0]);
  const buckets = Array.from({ length: nGroups }, () => []);
  const P = (i) => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
  const tri = (a, b, c) => {
    const A = P(a), B = P(b), C = P(c);
    const g = groupOf ? groupOf((A[0] + B[0] + C[0]) / 3, (A[1] + B[1] + C[1]) / 3, (A[2] + B[2] + C[2]) / 3) : 0;
    buckets[g].push(a, b, c);
  };
  for (let r = 0; r < L; r++)
    for (let k = 0; k < seg; k++) {
      const a = r * seg + k, b = r * seg + ((k + 1) % seg), c = a + seg, d = b + seg;
      tri(a, c, b); tri(b, c, d);
    }
  for (let k = 0; k < seg; k++) { tri(back, k, (k + 1) % seg); tri(front, L * seg + ((k + 1) % seg), L * seg + k); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  const idx = [];
  buckets.forEach((b, g) => { geo.addGroup(idx.length, b.length, g); idx.push(...b); });
  geo.setIndex(idx);
  // outward-facing triangles (one test: the top of the first ring must face up)
  geo.computeVertexNormals();
  if (geo.attributes.normal.array[1] < 0) {   // ring 0, angle 0 is the top point
    const ia = geo.index.array;
    for (let i = 0; i < ia.length; i += 3) { const t = ia[i + 1]; ia[i + 1] = ia[i + 2]; ia[i + 2] = t; }
    geo.computeVertexNormals();
  }
  geo.buckets = buckets;
  return geo;
}
// which part of the fuselage skin is glass: the bubble canopy (with a centre frame and a door post), the
// skylights over the crew, the chin windows, and the rear cabin windows
const G_PAINT = 0, G_GLASS = 1, G_ACCENT = 2;
const LEVELS = [0.88, 1.0, 1.2, 1.32, 1.93, 2.02];
function hullGroup(x, y, z) {
  const ax = Math.abs(x);
  if (z > 0.17 && (y > 1.2 || (z > 1.95 && y > 0.88)) && !(y > 2.02 && z < 1.0)) return G_GLASS;   // bubble canopy, skylights, chin windows
  if (z > -1.2 && z < -0.08 && y > 1.32 && y < 1.93 && ax > 0.6) return G_GLASS;  // rear cabin windows
  if (y > 0.88 && y < 1.0 && ax > 0.4 && z < 1.95 && z > -1.45) return G_ACCENT;            // livery stripe
  return G_PAINT;
}
// the fuselage surface at height y (one side), for frames that follow it
function hullX(z, y) {
  const r = sampleProfile(HULL, 0.02).reduce((a, b) => (Math.abs(b[0] - z) < Math.abs(a[0] - z) ? b : a));
  const [, yb, yt, hw, n] = r, q = Math.min(1, Math.abs((y - (yb + yt) / 2) / ((yt - yb) / 2)));
  return hw * (1 - q ** n) ** (1 / n);
}
function hullTop(z) {
  const r = sampleProfile(HULL, 0.02).reduce((a, b) => (Math.abs(b[0] - z) < Math.abs(a[0] - z) ? b : a));
  return r[2];
}

// shared parts (never disposed: every helicopter uses them)
let S = null;
function shared() {
  if (S) return S;
  S = {};
  S.cowl = loft(COWL, 18, 0.2);
  S.boom = loft(BOOM, 14, 0.35);
  // vertical fin + ventral fin, swept back, as one extruded plate
  const fin = new THREE.Shape([
    new THREE.Vector2(-5.45, 2.02), new THREE.Vector2(-5.95, 3.05), new THREE.Vector2(-6.32, 3.14),
    new THREE.Vector2(-6.34, 1.95), new THREE.Vector2(-6.44, 1.24), new THREE.Vector2(-6.26, 1.2), new THREE.Vector2(-5.92, 1.82),
  ]);
  S.fin = new THREE.ExtrudeGeometry(fin, { depth: 0.09, bevelEnabled: false }).rotateY(-Math.PI / 2).translate(0.045, 0, 0);
  S.stab = new THREE.BoxGeometry(1.9, 0.06, 0.44);
  S.endplate = new THREE.BoxGeometry(0.05, 0.36, 0.34);
  // skids: a long tube with an upturned toe, and two arched cross tubes
  const skid = (sx) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
    new THREE.Vector3(sx, 0.07, -1.5), new THREE.Vector3(sx, 0.06, 0.2), new THREE.Vector3(sx, 0.06, 1.8),
    new THREE.Vector3(sx, 0.14, 2.15), new THREE.Vector3(sx, 0.36, 2.32)]), 26, 0.055, 8);
  S.skidL = skid(1.12); S.skidR = skid(-1.12);
  const cross = (z) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1.12, 0.06, z), new THREE.Vector3(-1.02, 0.42, z), new THREE.Vector3(-0.6, 0.6, z),
    new THREE.Vector3(0.6, 0.6, z), new THREE.Vector3(1.02, 0.42, z), new THREE.Vector3(1.12, 0.06, z)]), 20, 0.048, 7);
  S.crossF = cross(1.15); S.crossR = cross(-0.85);
  S.step = new THREE.BoxGeometry(0.22, 0.035, 0.36);
  // canopy frame: a centre bar over the bubble and a pillar each side between the door and the windscreen
  const bar = []; for (let z = 0.95; z <= 2.86; z += 0.08) bar.push(new THREE.Vector3(0, hullTop(z) + 0.012, z));
  S.centreBar = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(bar), 30, 0.032, 6);
  const pillar = (sx) => { const pts = []; for (let y = 1.2; y <= 2.06; y += 0.06) pts.push(new THREE.Vector3(sx * (hullX(1.42, y) + 0.012), y, 1.42)); return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.035, 6); };
  S.pillarL = pillar(1); S.pillarR = pillar(-1);
  const sill = (sx) => { const pts = []; for (let z = 0.17; z <= 2.0; z += 0.1) pts.push(new THREE.Vector3(sx * (hullX(z, 1.2) + 0.01), 1.2, z)); return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 20, 0.022, 5); };
  S.sillL = sill(1); S.sillR = sill(-1);
  // rotor head: mast, swashplate, hub, blade grips
  S.mast = new THREE.CylinderGeometry(0.08, 0.1, 0.42, 10);
  S.swash = new THREE.CylinderGeometry(0.24, 0.24, 0.07, 14);
  S.hub = new THREE.CylinderGeometry(0.3, 0.26, 0.14, 12);
  S.hubCap = new THREE.SphereGeometry(0.16, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2);
  S.grip = new THREE.BoxGeometry(0.42, 0.1, 0.16);
  // main blade: tapered toward the tip with a swept tip, 4.6 m long
  const blade = new THREE.BoxGeometry(4.6, 0.045, 0.32, 10, 1, 1).translate(2.65, 0, 0);
  const bp = blade.attributes.position;
  for (let i = 0; i < bp.count; i++) {
    const x = bp.getX(i), u = (x - 0.35) / 4.6, z = bp.getZ(i);
    const chord = 1 - 0.18 * u - (u > 0.94 ? (u - 0.94) * 6 : 0);
    bp.setZ(i, z * chord - (u > 0.94 ? (u - 0.94) * 1.2 : 0));
    bp.setY(i, bp.getY(i) - 0.04 * u * u);   // a little droop at rest
  }
  blade.computeVertexNormals(); S.blade = blade;
  S.tip = new THREE.BoxGeometry(0.3, 0.05, 0.3).translate(4.82, -0.04, -0.02);
  S.disc = new THREE.RingGeometry(0.55, 4.98, 48, 1).rotateX(-Math.PI / 2);
  S.tailHub = new THREE.CylinderGeometry(0.08, 0.08, 0.16, 8).rotateZ(Math.PI / 2);
  S.tailBlade = new THREE.BoxGeometry(0.035, 1.3, 0.13);
  S.tailBox = new THREE.BoxGeometry(0.16, 0.24, 0.3);
  S.tailDisc = new THREE.CircleGeometry(0.66, 24).rotateY(Math.PI / 2);
  S.exhaust = new THREE.CylinderGeometry(0.11, 0.13, 0.5, 10).rotateX(Math.PI / 2 + 0.35);
  S.intake = new THREE.BoxGeometry(0.06, 0.2, 0.42);
  S.light = new THREE.SphereGeometry(0.055, 8, 6);
  S.beacon = new THREE.SphereGeometry(0.075, 8, 6);
  S.landLight = new THREE.CylinderGeometry(0.11, 0.11, 0.06, 12);
  S.antenna = new THREE.CylinderGeometry(0.01, 0.016, 0.6, 5);
  S.bladeAnt = new THREE.BoxGeometry(0.03, 0.22, 0.3);
  S.pitot = new THREE.CylinderGeometry(0.015, 0.015, 0.4, 5).rotateX(Math.PI / 2);
  // cabin interior
  S.cushion = new THREE.BoxGeometry(0.5, 0.2, 0.5);
  S.backrest = new THREE.BoxGeometry(0.5, 0.72, 0.1);
  S.bench = new THREE.BoxGeometry(1.5, 0.2, 0.5);
  S.benchBack = new THREE.BoxGeometry(1.5, 0.75, 0.1);
  S.panel = new THREE.BoxGeometry(1.5, 0.28, 0.24);
  S.glare = new THREE.BoxGeometry(1.56, 0.04, 0.34);
  S.screen = new THREE.PlaneGeometry(0.3, 0.2);
  S.pedestal = new THREE.BoxGeometry(0.22, 0.5, 0.55);
  S.stick = new THREE.CylinderGeometry(0.018, 0.022, 0.46, 6);
  S.grip2 = new THREE.CylinderGeometry(0.03, 0.03, 0.09, 6);
  // door: lower panel, window, frame
  S.doorLow = new THREE.BoxGeometry(0.05, 0.3, 1.25);
  S.doorGlass = new THREE.BoxGeometry(0.04, 0.56, 1.13);
  S.doorBar = new THREE.BoxGeometry(0.05, 0.04, 1.25);
  S.doorPost = new THREE.BoxGeometry(0.05, 0.6, 0.06);
  // materials
  S.lining = new THREE.MeshStandardMaterial({ color: 0x2b2e35, roughness: 0.92, side: THREE.BackSide });
  S.seat = new THREE.MeshStandardMaterial({ color: 0x23252b, roughness: 0.8 });
  S.metal = new THREE.MeshStandardMaterial({ color: 0x8d939c, metalness: 0.85, roughness: 0.32 });
  S.dark = new THREE.MeshStandardMaterial({ color: 0x17191f, metalness: 0.5, roughness: 0.45 });
  S.exh = new THREE.MeshStandardMaterial({ color: 0x3a3330, metalness: 0.7, roughness: 0.55 });
  S.screenMat = new THREE.MeshBasicMaterial({ color: 0x1f4f74 });
  S.red = new THREE.MeshBasicMaterial({ color: 0xff2a2a });
  S.green = new THREE.MeshBasicMaterial({ color: 0x2aff6a });
  S.white = new THREE.MeshBasicMaterial({ color: 0xf4f6ff });
  S.tipMat = new THREE.MeshStandardMaterial({ color: 0xd8d8d2, roughness: 0.5 });
  S.accentLight = new THREE.MeshPhysicalMaterial({ color: 0xe9ebef, metalness: 0.3, roughness: 0.3, clearcoat: 1 });
  S.accentDark = new THREE.MeshPhysicalMaterial({ color: 0x1b1e25, metalness: 0.5, roughness: 0.3, clearcoat: 1 });
  return S;
}

// merge placed copies of shared parts into one geometry per material (a helicopter is ~25 draw calls, not ~90)
const _mm = new THREE.Matrix4(), _me = new THREE.Euler(), _mq = new THREE.Quaternion(), _mv = new THREE.Vector3(), _ms = new THREE.Vector3(1, 1, 1);
function mergeParts(list) {
  let n = 0;
  const flat = list.map(([geo, x, y, z, rx, ry, rz]) => {
    const g = (geo.index ? geo.toNonIndexed() : geo.clone());
    g.applyMatrix4(_mm.compose(_mv.set(x, y, z), _mq.setFromEuler(_me.set(rx, ry, rz)), _ms));
    if (!g.attributes.normal) g.computeVertexNormals();
    n += g.attributes.position.count; return g;
  });
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3);
  let o = 0;
  for (const g of flat) { pos.set(g.attributes.position.array, o); nor.set(g.attributes.normal.array, o); o += g.attributes.position.array.length; g.dispose(); }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  out.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  out.computeBoundingSphere();
  return out;
}
// where every shared part goes (body frame, or the rotor's / tail rotor's own frame)
function mergedParts() {
  if (S.M) return S.M;
  const B = {}, put = (key, geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => (B[key] = B[key] || []).push([geo, x, y, z, rx, ry, rz]);
  put("paint", S.cowl); put("paint", S.boom); put("paint", S.fin);
  put("paint", S.stab, 0, 1.9, -5.0);
  for (const sx of [-1, 1]) put("paint", S.endplate, sx * 0.97, 1.96, -5.0);
  put("paint", S.tailBox, 0.08, 2.72, -6.08);
  for (const geo of [S.centreBar, S.pillarL, S.pillarR]) put("paintOpen", geo);
  for (const geo of [S.skidL, S.skidR, S.crossF, S.crossR]) put("metal", geo);
  put("metal", S.mast, 0, 2.78, 0.1);
  put("metal", S.pitot, 0.3, 2.19, 0.9);
  for (const sx of [-1, 1]) {
    put("dark", S.step, sx * 1.0, 0.4, 0.92);
    put("dark", S.intake, sx * 0.57, 2.38, 0.15);
    put("exh", S.exhaust, sx * 0.3, 2.36, -1.78);
  }
  for (const geo of [S.sillL, S.sillR]) put("dark", geo);
  put("dark", S.antenna, 0, 2.3, -3.2, -0.35);
  put("dark", S.bladeAnt, 0, 0.46, 0.6);
  // cabin interior: crew seats, rear bench, instrument panel with screens, centre console, cyclic
  for (const [x, z] of [[0.42, 0.83], [-0.42, 0.55]]) { put("seat", S.cushion, x, 0.72, z); put("seat", S.backrest, x, 1.18, z - 0.3, -0.12); }
  put("seat", S.bench, 0, 0.72, -0.7);
  put("seat", S.benchBack, 0, 1.18, -1.0, -0.1);
  put("inner", S.panel, 0, 1.34, 1.74);
  put("inner", S.glare, 0, 1.49, 1.7);
  put("inner", S.pedestal, 0, 0.88, 1.48);
  put("inner", S.stick, 0.42, 0.82, 1.2, 0.15);
  put("inner", S.grip2, 0.42, 1.06, 1.24);
  for (const x of [-0.45, 0, 0.45]) put("screen", S.screen, x, 1.36, 1.615, 0, Math.PI);
  // lights: nav (red left, green right), white tail light, red anti-collision beacons (fin top, belly)
  put("red", S.light, 0.99, 1.96, -4.84);
  put("green", S.light, -0.99, 1.96, -4.84);
  put("white", S.light, 0, 1.98, -6.24);
  put("beacon", S.beacon, 0, 3.17, -6.15);
  put("beacon", S.beacon, 0, 0.55, -0.4);
  // rotor head and four blades (rotor frame)
  put("rotorMetal", S.swash, 0, -0.18, 0);
  put("rotorDark", S.hub); put("rotorDark", S.hubCap, 0, 0.07, 0);
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2;
    put("rotorDark", S.grip, 0.38 * Math.cos(a), 0, -0.38 * Math.sin(a), 0, a);
    put("blades", S.blade, 0, 0, 0, 0, a);
    put("tips", S.tip, 0, 0, 0, 0, a);
  }
  // tail rotor (its own frame, turning about x)
  put("tailDark", S.tailHub);
  for (const a of [0, Math.PI / 2]) put("tailBlades", S.tailBlade, 0.05, 0, 0, a);
  S.M = {};
  for (const k in B) S.M[k] = mergeParts(B[k]);
  return S.M;
}
// Builds the helicopter into group g.
//   o.paint, o.glass: materials; o.accent (optional) overrides the stripe colour; o.lamp: landing light material;
//   o.hullGeo(geo): called with the per-helicopter fuselage geometries (to dispose and dent them).
// Returns { rotor, tailRotor, hull, bladeMat, tipMat, blurMat, tailBlurMat, beaconMat, landLight, mats }.
export function buildHeliModel(g, o) {
  const s = shared(), M = mergedParts();
  const add = (geo, mat, parent = g, x = 0, y = 0, z = 0, shadow = true) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = shadow;
    m.userData.noFit = true;   // only the fuselage shell counts for seat fit
    parent.add(m); return m;
  };
  const lum = o.paint.color.r * 0.3 + o.paint.color.g * 0.59 + o.paint.color.b * 0.11;
  const accent = o.accent || (lum > 0.55 ? s.accentDark : s.accentLight);
  // fuselage skin (one per helicopter: it dents) and its inner lining (painted part only)
  const hullGeo = loft(HULL, 40, 0.12, hullGroup, 3, LEVELS);
  if (o.hullGeo) o.hullGeo(hullGeo);
  const hull = new THREE.Mesh(hullGeo, [o.paint, o.glass, accent]); hull.castShadow = true; g.add(hull);
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute("position", hullGeo.attributes.position);
  lineGeo.setAttribute("normal", hullGeo.attributes.normal);
  lineGeo.setIndex([...hullGeo.buckets[G_PAINT], ...hullGeo.buckets[G_ACCENT]]);
  delete hullGeo.buckets;
  if (o.hullGeo) o.hullGeo(lineGeo);
  add(lineGeo, s.lining, g, 0, 0, 0, false);
  add(M.paint, o.paint); add(M.paintOpen, o.paint);
  add(M.metal, s.metal); add(M.dark, s.dark); add(M.exh, s.exh);
  add(M.seat, s.seat, g, 0, 0, 0, false); add(M.inner, s.dark, g, 0, 0, 0, false); add(M.screen, s.screenMat, g, 0, 0, 0, false);
  add(M.red, s.red, g, 0, 0, 0, false); add(M.green, s.green, g, 0, 0, 0, false); add(M.white, s.white, g, 0, 0, 0, false);
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0x3a0808 });
  add(M.beacon, beaconMat, g, 0, 0, 0, false);
  const landLight = add(s.landLight, o.lamp || s.white, g, 0, 0.82, 2.45, false); landLight.rotation.x = 0.5;
  // main rotor
  const rotor = new THREE.Group(); rotor.position.set(0, 2.98, 0.1); g.add(rotor);
  const bladeMat = new THREE.MeshStandardMaterial({ color: 0x1a1c22, metalness: 0.35, roughness: 0.5, transparent: true });
  const tipMat = s.tipMat.clone(); tipMat.transparent = true;
  add(M.rotorMetal, s.metal, rotor); add(M.rotorDark, s.dark, rotor);
  add(M.blades, bladeMat, rotor); add(M.tips, tipMat, rotor);
  const blurMat = new THREE.MeshBasicMaterial({ color: 0x15171c, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
  add(s.disc, blurMat, rotor, 0, -0.02, 0, false).renderOrder = 2;
  // tail rotor on the left of the fin, high up
  const tailRotor = new THREE.Group(); tailRotor.position.set(0.17, 2.72, -6.08); g.add(tailRotor);
  add(M.tailDark, s.dark, tailRotor); add(M.tailBlades, bladeMat, tailRotor);
  const tailBlurMat = blurMat.clone();
  add(s.tailDisc, tailBlurMat, g, 0.23, 2.72, -6.08, false).renderOrder = 2;
  return { rotor, tailRotor, hull, bladeMat, tipMat, blurMat, tailBlurMat, beaconMat, landLight, mats: [bladeMat, tipMat, blurMat, tailBlurMat, beaconMat] };
}
// a heli door (either side, hinged at the front): painted lower panel, a framed window above
export function dressHeliDoor(door, paint, glass) {
  const p = door.pivot, panel = p.children[0], handle = p.children[1], s = shared();
  // door is 0.9 tall around the pivot (y -0.45..0.45), 1.25 long (z 0..-1.25)
  panel.geometry = s.doorLow; panel.position.set(0, -0.3, -0.625);
  const add = (geo, mat, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(0, y, z); m.castShadow = true; p.add(m); return m; };
  add(s.doorGlass, glass, 0.13, -0.625);
  add(s.doorBar, paint, 0.43, -0.625);
  add(s.doorPost, paint, 0.13, -0.03);
  add(s.doorPost, paint, 0.13, -1.22);
  if (handle) handle.position.set((door.side || 1) * 0.045, -0.24, -1.05);
}
// rotor blur and the blinking beacon, from how fast the rotor turns (0..1) and the time
export function heliRotorFx(parts, spool, t) {
  const k = Math.min(1, Math.max(0, (spool - 0.25) / 0.6));
  parts.bladeMat.opacity = parts.tipMat.opacity = 1 - 0.55 * k;
  parts.blurMat.opacity = 0.2 * k;
  parts.tailBlurMat.opacity = 0.28 * k;
  const on = spool > 0.05 && (t * 1.1) % 1 < 0.12;
  parts.beaconMat.color.setHex(on ? 0xff2020 : 0x3a0808);
}
// Shift + A / D tail swing (34-vehicle-physics.js simHeli, friends in 31-online-sync.js): the body yaws a little behind
// the turn, so the tail visibly kicks out and settles when the swing stops
export function heliSwingPose(v, swK, dt) {
  v.tailKick = v.tailKick || 0;
  v.tailKick += (-swK * 0.14 - v.tailKick) * Math.min(1, 5 * dt);
  if (Math.abs(v.tailKick) < 1e-4) v.tailKick = 0;
}

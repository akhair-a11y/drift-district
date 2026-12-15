// Car body detail shared by every shaped car (traffic and drivable), used by carShape() in 04-vehicles.js:
//  - sculpting: the extruded side profile is bent into a real car body (sides that bulge out at the
//    shoulder and tuck in at the sills, a nose and tail that narrow in plan view, a glasshouse that leans in)
//  - crease normals: smooth shading over the rounded panels while keeping sharp panel edges crisp
//  - details: headlight and tail-light housings, a framed grille with slats, lower intake, fog lights,
//    badge, door seams and handles, B-pillars, wipers, shaped mirrors, antenna fin, diffuser, boot lip,
//    arch trims on the tall cars, and a dashboard for the cars you can drive.
// All of it merges into the few parts carShape already had, so traffic stays at the same draw calls.
import * as THREE from "three";

export function mergeList(list) {   // non-indexed position + normal merge
  const parts = list.map((g) => (g.index ? g.toNonIndexed() : g));
  let n = 0; for (const g of parts) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3);
  let o = 0;
  for (const g of parts) { pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); o += g.attributes.position.count; }
  const m = new THREE.BufferGeometry();
  m.setAttribute("position", new THREE.BufferAttribute(pos, 3)); m.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  return m;
}
// split long straight runs of a profile so the sculpting can bend them (new points stay sharp: they're on a line)
export function densify(pts, step = 0.18) {
  const out = [], n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    out.push(a);
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (a[2] && b[2]) continue;                       // inside the dense wheel-arch arcs
    const k = Math.floor(L / step);
    // keep clear of the corners that get rounded, so the rounding still has room
    for (let j = 1; j < k; j++) {
      const t = j / k;
      if (t * L < 0.2 || (1 - t) * L < 0.2) continue;
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, true]);
    }
  }
  return out;
}
// x' = x * f(y, z) for every vertex
export function sculpt(geo, f) {
  const p = geo.attributes.position.array;
  for (let i = 0; i < p.length; i += 3) p[i] *= f(p[i + 1], p[i + 2]);
  geo.attributes.position.needsUpdate = true;
  return geo;
}
// smooth normals across faces that meet at less than `deg`, sharp edges elsewhere (non-indexed geometry)
// scratch arrays shared by every call (one call at a time), so a dent's re-shade makes no garbage
let _fn = new Float32Array(0), _un = new Float32Array(0);
export function creaseNormals(geo, deg = 38, inPlace = false) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const p = g.attributes.position.array, nV = p.length / 3, nF = nV / 3;
  if (_fn.length < nF * 3) { _fn = new Float32Array(nF * 3); _un = new Float32Array(nF * 3); }
  const fn = _fn, un = _un;
  for (let f = 0; f < nF; f++) {
    // area-weighted face normal: (c - b) x (b - a), negated
    const o = f * 9;
    const abx = p[o + 3] - p[o], aby = p[o + 4] - p[o + 1], abz = p[o + 5] - p[o + 2];
    const bcx = p[o + 6] - p[o + 3], bcy = p[o + 7] - p[o + 4], bcz = p[o + 8] - p[o + 5];
    const x = -(bcy * abz - bcz * aby), y = -(bcz * abx - bcx * abz), z = -(bcx * aby - bcy * abx);
    fn[f * 3] = x; fn[f * 3 + 1] = y; fn[f * 3 + 2] = z;
    const l = Math.sqrt(x * x + y * y + z * z) || 1;
    un[f * 3] = x / l; un[f * 3 + 1] = y / l; un[f * 3 + 2] = z / l;
  }
  // vertices that share a spot (cached: a dent moves them together, so the grouping still holds)
  let groups = g.userData.groups;
  if (!groups) {
    const map = new Map();
    for (let v = 0; v < nV; v++) {
      const k = `${Math.round(p[v * 3] * 2000)},${Math.round(p[v * 3 + 1] * 2000)},${Math.round(p[v * 3 + 2] * 2000)}`;
      let L = map.get(k); if (!L) map.set(k, (L = [])); L.push(v);
    }
    groups = g.userData.groups = [...map.values()];
  }
  const cos = Math.cos((deg * Math.PI) / 180);
  const na = g.attributes.normal;
  const nor = inPlace && na && na.itemSize === 3 && na.array.length === nV * 3 && na.array instanceof Float32Array ? na.array : new Float32Array(nV * 3);
  for (const L of groups) {
    for (const v of L) {
      const f = (v / 3) | 0;
      let x = 0, y = 0, z = 0;
      for (const w of L) {
        const h = (w / 3) | 0;
        if (un[f * 3] * un[h * 3] + un[f * 3 + 1] * un[h * 3 + 1] + un[f * 3 + 2] * un[h * 3 + 2] < cos) continue;
        x += fn[h * 3]; y += fn[h * 3 + 1]; z += fn[h * 3 + 2];
      }
      const l = Math.sqrt(x * x + y * y + z * z) || 1;
      nor[v * 3] = x / l; nor[v * 3 + 1] = y / l; nor[v * 3 + 2] = z / l;
    }
  }
  // pick the sign that agrees with three's computeVertexNormals (worked out once per geometry)
  if (g.userData.flip === undefined) {
    const ref = g.clone(); ref.computeVertexNormals();
    const rn = ref.attributes.normal.array;
    let dot = 0; for (let i = 0; i < rn.length; i++) dot += rn[i] * nor[i];
    g.userData.flip = dot < 0;
    ref.dispose();
  }
  if (g.userData.flip) for (let i = 0; i < nor.length; i++) nor[i] = -nor[i];
  if (nor !== (na && na.array)) g.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  g.userData.crease = deg;
  return g;
}
// re-shade after a dent (keeps the crease look instead of going faceted).
// Writes the normals into the geometry's own normal buffer: no new arrays, no new GPU buffer per dent.
export function reshade(geo) {
  if (!geo.userData.crease) { geo.computeVertexNormals(); return; }
  const n = creaseNormals(geo, geo.userData.crease, true);
  if (n !== geo) geo.setAttribute("normal", n.attributes.normal);
  geo.attributes.normal.needsUpdate = true;
}

const bx = (w, h, d, x, y, z, sx = 1, sy = 1, sz = 1) => new THREE.BoxGeometry(w, h, d, sx, sy, sz).translate(x, y, z);

// the body's cross-section and plan shape, as a width factor at height y and length z
export function bodyForm(s) {
  const { yS, yb, L, oneBox } = s;
  const zc = L - (oneBox ? 0.45 : 0.8);
  return (y, z) => {
    const h = Math.min(1.25, Math.max(0, (y - yS) / (yb - yS)));
    const tuck = h < 0.32 ? 0.05 * ((0.32 - h) / 0.32) ** 1.5 : 0;               // sills tuck in under the doors
    const roll = h > 0.72 ? 0.07 * Math.min(1, (h - 0.72) / 0.5) ** 2 : 0;        // shoulder rolls in toward the glass
    const e = Math.min(1, Math.max(0, (Math.abs(z) - zc) / (L - zc)));
    const plan = (oneBox ? 0.04 : 0.06 + 0.05 * Math.min(1, h)) * e * e;          // nose and tail narrow in plan view
    return (1 - tuck) * (1 - roll) * (1 - plan);
  };
}
export function glassForm(s, lean = 0.11) {
  const { yb, yr } = s;
  return (y) => 1 - lean * Math.min(1, Math.max(0, (y - yb) / (yr - yb)));
}

// everything dark (trim) and bright (chrome) that goes on a shaped body. Returns { trim, chrome, upper }:
// trim and chrome follow the body's shape, upper (dark, at window height) follows the glasshouse.
export function bodyDetails(s, d) {
  const { yS, yb, yr, zf, zr, wz, ar, W, L: Lo, lampY, rake, rear, gw, oneBox } = s;
  const trim = [], chrome = [], upper = [];
  const lx = d.lampX ?? 0.6;
  // headlight housings with a bright reflector behind the lamp
  for (const sx of [-1, 1]) {
    trim.push(bx(0.56, 0.17, 0.05, sx * lx, lampY, Lo - 0.012));
    chrome.push(bx(0.5, 0.11, 0.02, sx * lx, lampY, Lo + 0.006));
    // tail-light housings and a lens frame
    trim.push(bx(0.6, 0.16, 0.05, sx * lx, lampY + 0.02, -Lo + 0.012));
  }
  // rear light bar between the tail lights (a thin dark strip across the boot)
  if (!oneBox) trim.push(bx(W * 0.42, 0.035, 0.03, 0, lampY + 0.02, -Lo + 0.004));
  // grille: dark backing, bright frame, horizontal slats, badge
  const gy = (yS + yb) / 2 - 0.03, gW = W * (oneBox ? 0.5 : 0.44), gH = oneBox ? 0.2 : 0.15;
  trim.push(bx(gW, gH, 0.04, 0, gy, Lo - 0.005));
  chrome.push(bx(gW + 0.04, 0.025, 0.035, 0, gy + gH / 2, Lo + 0.012), bx(gW + 0.04, 0.025, 0.035, 0, gy - gH / 2, Lo + 0.012),
    bx(0.025, gH, 0.035, gW / 2 + 0.008, gy, Lo + 0.012), bx(0.025, gH, 0.035, -gW / 2 - 0.008, gy, Lo + 0.012));
  for (let k = 1; k < 4; k++) chrome.push(bx(gW, 0.012, 0.02, 0, gy - gH / 2 + (k * gH) / 4, Lo + 0.01));
  chrome.push(new THREE.CylinderGeometry(0.045, 0.045, 0.02, 16).rotateX(Math.PI / 2).translate(0, gy + gH / 2 + 0.045, Lo + 0.012));
  // lower intake with ribs, and fog lights at its ends
  const iy = yS + 0.1;
  trim.push(bx(W * 0.56, 0.075, 0.04, 0, iy, Lo - 0.002));
  for (const x of [-0.25, -0.08, 0.08, 0.25]) trim.push(bx(0.02, 0.075, 0.05, x * W, iy, Lo + 0.006));
  for (const sx of [-1, 1]) {
    trim.push(new THREE.CylinderGeometry(0.075, 0.075, 0.04, 14).rotateX(Math.PI / 2).translate(sx * W * 0.36, iy, Lo - 0.004));
    chrome.push(new THREE.CylinderGeometry(0.05, 0.05, 0.02, 14).rotateX(Math.PI / 2).translate(sx * W * 0.36, iy, Lo + 0.012));
  }
  // rear diffuser fins
  for (const x of [-0.3, -0.1, 0.1, 0.3]) trim.push(bx(0.025, 0.1, 0.22, x * W, yS + 0.0, -Lo + 0.08));
  // boot lip spoiler
  if (!oneBox && !d.noLip) trim.push(bx(W * 0.82, 0.03, 0.14, 0, yb + 0.07, -Lo + 0.33));
  // doors: seams and handles (the cars you drive have real doors over these)
  if (!oneBox) {
    const span = 2 * (wz - ar) - 0.08, dl = span / 2 - 0.02, top = yb + 0.04, bot = yS + 0.02;
    const seams = [span / 2, -0.01, -span / 2 + 0.0];
    for (const sx of [-1, 1]) {
      for (const z of seams) trim.push(bx(0.012, top - bot, 0.012, sx * (W / 2 + 0.003), (top + bot) / 2, z, 1, 4, 1));
      for (const hz of [span / 2, -0.02]) chrome.push(bx(0.025, 0.04, 0.17, sx * (W / 2 + 0.008), (top + bot) / 2 + (top - bot) * 0.28, hz - dl * 0.84));
    }
  }
  // shaped mirrors on short stalks
  if (!d.noMirror) for (const sx of [-1, 1]) {
    trim.push(new THREE.SphereGeometry(0.5, 10, 7).scale(0.2, 0.12, 0.13).translate(sx * (W / 2 + 0.1), yb + 0.15, zf - 0.04));
    trim.push(bx(0.12, 0.035, 0.06, sx * (W / 2 + 0.02), yb + 0.11, zf - 0.04));
    chrome.push(bx(0.16, 0.085, 0.01, sx * (W / 2 + 0.11), yb + 0.15, zf - 0.105));
  }
  // wheel-arch trims on the tall cars
  if (d.archTrim) for (const cz of [-wz, wz]) for (const sx of [-1, 1]) {
    const pts = [];
    const dy = Math.max(-ar * 0.9, Math.min(ar * 0.9, yS - (s.wr))), a0 = Math.asin(dy / ar);
    for (let k = 0; k <= 12; k++) { const a = Math.PI - a0 - (k / 12) * (Math.PI - 2 * a0); pts.push(new THREE.Vector3(sx * (W / 2 + 0.005), s.wr + Math.sin(a) * (ar + 0.02), cz + Math.cos(a) * (ar + 0.02))); }
    trim.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 14, 0.035, 5, false));
  }
  if (!oneBox) {
    // B-pillars (dark, over the side glass) and a window surround along the roof edge
    const gy0 = yb + 0.07, gy1 = yr - 0.05;
    for (const sx of [-1, 1]) {
      upper.push(bx(0.012, gy1 - gy0, 0.1, sx * (gw / 2 + 0.004), (gy0 + gy1) / 2, -0.02, 1, 3, 1));
      upper.push(bx(0.012, 0.03, Math.abs(zf - rake - (zr + rear)) - 0.05, sx * (gw / 2 + 0.004), gy1 - 0.02, (zf - rake + zr + rear) / 2, 1, 1, 6));
    }
    // wipers on the cowl
    for (const x of [-0.22, 0.28]) upper.push(new THREE.BoxGeometry(0.55, 0.018, 0.03).rotateY(0.12).translate(x, yb + 0.11, zf + 0.06));
    // shark-fin antenna at the back of the roof
    if (!d.rails) {
      const fin = new THREE.Shape(); fin.moveTo(0, 0); fin.lineTo(0.2, 0); fin.quadraticCurveTo(0.03, 0.02, 0, 0.07); fin.closePath();
      upper.push(new THREE.ExtrudeGeometry(fin, { depth: 0.05, bevelEnabled: false }).rotateY(Math.PI / 2).translate(-0.025, yr - 0.005, zr + rear + 0.32));
    }
  } else {
    // van: wipers, and a wide window rubber round the windscreen base
    for (const x of [-0.3, 0.3]) upper.push(bx(0.6, 0.018, 0.03, x, yb + 0.16, zf + 0.06));
  }
  return { trim, chrome, upper };
}

// dashboard + centre console for the cars you can drive (visual only: not part of the seat fit)
export function cabinGeo(s) {
  const { yb, zf, rake, gw } = s;
  const w = gw - 0.3, z = zf - rake * 0.35 - 0.12;
  return mergeList([
    bx(w, 0.12, 0.42, 0, yb + 0.1, z),                                   // dash top
    bx(w, 0.18, 0.08, 0, yb - 0.0, z - 0.2),                             // dash face
    bx(0.34, 0.06, 0.16, w * 0.28, yb + 0.18, z - 0.12),                 // gauge hood (driver side)
    bx(0.2, 0.2, 0.6, 0, yb - 0.12, z - 0.5),                            // centre console
  ]);
}

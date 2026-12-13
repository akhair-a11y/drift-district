// The DD Arena: an open-air wrestling venue that fills one city block (38-wrestling.js runs the matches).
// Everything here is built once, in local coordinates around the ring centre, and merged per material
// so the whole venue costs a couple of dozen draw calls. Nothing animates except the light flicker
// and the crowd glow, which 38-wrestling.js drives through `arena.fx`.
import * as THREE from "three";
import { addCollider } from "./01-city-layout.js";
import { mergeGeos } from "./04-vehicles.js";
import { canvasTex } from "./26-race-core.js";

// sizes (metres, local to the ring centre)
export const RING = {
  floor: 1.1,      // canvas height above the arena floor
  rope: 3.75,      // rope line (posts stand here)
  inner: 3.2,      // how far a wrestler's centre can go from the middle
  apron: 4.4,      // platform edge
  ropeY: [0.45, 0.9, 1.35],   // above the canvas
  barr: 6.6,       // ringside barricade
  seat0: 8.6,      // first row of seats
  wall: 15.6,      // outer wall
  aisle: 1.1,      // half-width of the entrance aisle (south side, -z)
};

const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z).toNonIndexed();
const cyl = (r0, r1, h, x, y, z, seg = 10) => new THREE.CylinderGeometry(r0, r1, h, seg).translate(x, y, z).toNonIndexed();
// a rope or bar between two points
function bar(a, b, r, seg = 6) {
  const d = new THREE.Vector3().subVectors(b, a), L = d.length();
  const g = new THREE.CylinderGeometry(r, r, L, seg, 1, true);
  g.rotateX(Math.PI / 2);
  const m = new THREE.Matrix4().lookAt(new THREE.Vector3(), d, new THREE.Vector3(0, 1, 0));
  g.applyMatrix4(m);
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return g.toNonIndexed();
}

function logo(g, cx, cy, s, dark) {
  g.save(); g.translate(cx, cy); g.scale(s, s);
  g.textAlign = "center"; g.textBaseline = "middle";
  g.fillStyle = dark ? "rgba(255,255,255,0.08)" : "#b3141f";
  g.beginPath(); g.arc(0, 0, 120, 0, Math.PI * 2); g.fill();
  g.lineWidth = 10; g.strokeStyle = dark ? "rgba(255,255,255,0.25)" : "#f1d36a"; g.stroke();
  g.fillStyle = dark ? "rgba(255,255,255,0.35)" : "#ffffff";
  g.font = "900 110px ui-sans-serif, system-ui, sans-serif"; g.fillText("DDW", 0, -8);
  g.font = "700 24px ui-sans-serif, system-ui, sans-serif"; g.fillText("DRIFT DISTRICT", 0, 62);
  g.restore();
}

export function buildArena(scene, cx, cz) {
  const R = RING, F = R.floor;
  const root = new THREE.Group();
  root.position.set(cx, 0, cz);
  const mat = (col, o = {}) => new THREE.MeshStandardMaterial({ color: col, roughness: 0.8, ...o });
  const M = {
    floor: mat(0x1d1e25, { roughness: 0.95 }),
    post: mat(0x24262c, { metalness: 0.6, roughness: 0.35 }),
    pad: mat(0xb3141f, { roughness: 0.6 }),
    ropeR: mat(0xb3141f, { roughness: 0.5 }),
    ropeW: mat(0xe8e8ec, { roughness: 0.5 }),
    steel: mat(0x9aa0a8, { metalness: 0.75, roughness: 0.3 }),
    barr: mat(0x15161b, { roughness: 0.55 }),
    tier: mat(0x4a4d5c, { roughness: 0.95 }),
    seatA: mat(0x2f5fb8, { roughness: 0.7 }),
    seatB: mat(0x8a1c2b, { roughness: 0.7 }),
    wall: mat(0x353a4c, { roughness: 0.9 }),
    trim: mat(0xf1d36a, { roughness: 0.5, metalness: 0.3 }),
    truss: mat(0x8a9099, { metalness: 0.7, roughness: 0.35 }),
    lamp: new THREE.MeshBasicMaterial({ color: 0xfff2d6 }),
  };
  const G = {}; for (const k in M) G[k] = [];
  const add = (k, g) => G[k].push(g);

  /* --- floor inside the walls --- */
  add("floor", box(2 * R.wall, 0.04, 2 * R.wall, 0, 0.02, 0));

  /* --- ring: platform sides (textured apron), canvas, posts, pads, ropes --- */
  const apronTex = canvasTex(1024, 128, (g, w, h) => {
    g.fillStyle = "#0e0e12"; g.fillRect(0, 0, w, h);
    g.fillStyle = "#b3141f"; g.fillRect(0, h - 10, w, 10); g.fillRect(0, 0, w, 6);
    g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = "#ffffff";
    g.font = "900 62px ui-sans-serif, system-ui, sans-serif"; g.fillText("DRIFT DISTRICT WRESTLING", w / 2, h / 2 + 2);
    g.fillStyle = "#f1d36a"; g.font = "900 62px ui-sans-serif, system-ui, sans-serif";
    g.fillText("★", 70, h / 2 + 2); g.fillText("★", w - 70, h / 2 + 2);
  });
  const apronMat = new THREE.MeshStandardMaterial({ map: apronTex, roughness: 0.85 });
  for (let k = 0; k < 4; k++) {
    const side = new THREE.Mesh(new THREE.PlaneGeometry(2 * R.apron, F), apronMat);
    const a = (k * Math.PI) / 2;
    side.position.set(Math.sin(a) * R.apron, F / 2, Math.cos(a) * R.apron);
    side.rotation.y = a;
    root.add(side);
  }
  const canvasTop = canvasTex(1024, 1024, (g, w, h) => {
    g.fillStyle = "#d9d6cf"; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * 0.035})`; g.fillRect(Math.random() * w, Math.random() * h, 3 + Math.random() * 30, 2 + Math.random() * 8); }
    logo(g, w / 2, h / 2, 2.2, true);
    g.strokeStyle = "rgba(0,0,0,0.12)"; g.lineWidth = 6; g.strokeRect(40, 40, w - 80, h - 80);
  });
  const top = new THREE.Mesh(new THREE.PlaneGeometry(2 * R.apron, 2 * R.apron).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ map: canvasTop, roughness: 0.97 }));
  top.position.y = F + 0.005; top.receiveShadow = true;
  root.add(top);
  const P = R.rope;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    add("post", cyl(0.09, 0.09, F + 1.6, sx * P, (F + 1.6) / 2, sz * P, 10));
    add("post", cyl(0.13, 0.13, 0.12, sx * P, F + 1.6, sz * P, 10));
    for (const ry of R.ropeY) {   // turnbuckle pads
      const pg = box(0.24, 0.3, 0.24, 0, 0, 0);
      pg.rotateY(Math.PI / 4).translate(sx * (P - 0.08), F + ry, sz * (P - 0.08));
      add("pad", pg);
    }
  }
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  R.ropeY.forEach((ry, i) => {
    const y = F + ry, k = i === 1 ? "ropeW" : "ropeR";
    add(k, bar(V(-P, y, -P), V(P, y, -P), 0.028));
    add(k, bar(V(-P, y, P), V(P, y, P), 0.028));
    add(k, bar(V(-P, y, -P), V(-P, y, P), 0.028));
    add(k, bar(V(P, y, -P), V(P, y, P), 0.028));
  });
  // steel steps on the south side (the aisle side)
  add("steel", box(1.4, 0.74, 0.36, 0, 0.37, -R.apron - 0.18));
  add("steel", box(1.4, 0.37, 0.36, 0, 0.185, -R.apron - 0.54));
  for (const z of [-R.apron - 0.02, -R.apron - 0.38]) add("trim", box(1.42, 0.03, 0.04, 0, z === -R.apron - 0.02 ? 0.755 : 0.385, z - 0.16));

  /* --- ringside barricades (gap for the aisle) --- */
  const B = R.barr, bh = 1.1;
  const barrSeg = (x0, x1, z0, z1) => {
    const w = Math.max(0.08, x1 - x0), d = Math.max(0.08, z1 - z0), x = (x0 + x1) / 2, z = (z0 + z1) / 2;
    add("barr", box(w, bh, d, x, bh / 2, z));
    add("steel", box(w + 0.04, 0.05, d + 0.04, x, bh + 0.02, z));
  };
  barrSeg(-B, B, B - 0.04, B + 0.04);
  barrSeg(-B - 0.04, -B + 0.04, -B, B);
  barrSeg(B - 0.04, B + 0.04, -B, B);
  barrSeg(-B, -R.aisle - 0.3, -B - 0.04, -B + 0.04);
  barrSeg(R.aisle + 0.3, B, -B - 0.04, -B + 0.04);

  /* --- stepped seating on all four sides (south split by the aisle) --- */
  const tiers = 4, dep = (R.wall - 0.3 - R.seat0) / tiers, rise = 0.85;
  const seatBlock = (axis, sgn, a0, a1) => {   // a0..a1 = extent along the side
    for (let t = 0; t < tiers; t++) {
      const n0 = R.seat0 + t * dep, n1 = R.wall - 0.3, h = (t + 1) * rise;
      const along = a1 - a0, mid = (a0 + a1) / 2, nm = (n0 + n1) / 2, nd = n1 - n0;
      const gx = axis === "z" ? mid : sgn * nm, gz = axis === "z" ? sgn * nm : mid;
      const gw = axis === "z" ? along : nd, gd = axis === "z" ? nd : along;
      add("tier", box(gw, rise, gd, gx, h - rise / 2, gz));
      // a row of seat backs on each step
      const sb = R.seat0 + t * dep + dep * 0.72;
      const sx = axis === "z" ? mid : sgn * sb, sz = axis === "z" ? sgn * sb : mid;
      add(t % 2 ? "seatB" : "seatA", box(axis === "z" ? along - 0.2 : 0.12, 0.42, axis === "z" ? 0.12 : along - 0.2, sx, h + 0.21, sz));
      add(t % 2 ? "seatB" : "seatA", box(axis === "z" ? along - 0.2 : 0.5, 0.08, axis === "z" ? 0.5 : along - 0.2,
        axis === "z" ? mid : sgn * (sb - 0.3), h + 0.04, axis === "z" ? sgn * (sb - 0.3) : mid));
    }
    const n0 = R.seat0, n1 = R.wall - 0.3;
    if (axis === "z") addCollider(cx + a0, cx + a1, cz + Math.min(sgn * n0, sgn * n1), cz + Math.max(sgn * n0, sgn * n1), tiers * rise);
    else addCollider(cx + Math.min(sgn * n0, sgn * n1), cx + Math.max(sgn * n0, sgn * n1), cz + a0, cz + a1, tiers * rise);
  };
  const W0 = R.wall - 0.3;
  seatBlock("z", 1, -W0, W0);
  seatBlock("x", -1, -R.seat0 + 0.01, R.seat0 - 0.01);
  seatBlock("x", 1, -R.seat0 + 0.01, R.seat0 - 0.01);
  seatBlock("z", -1, -W0, -2.8);
  seatBlock("z", -1, 2.8, W0);

  /* --- outer walls with the entrance on the south side --- */
  const WL = R.wall, wh = 10, wt = 0.6, gate = 2.6;
  const wallSeg = (x0, x1, z0, z1, y0 = 0, h = wh, collide = true) => {
    add("wall", box(x1 - x0, h, z1 - z0, (x0 + x1) / 2, y0 + h / 2, (z0 + z1) / 2));
    if (collide) addCollider(cx + x0, cx + x1, cz + z0, cz + z1, y0 + h);
  };
  wallSeg(-WL - wt, WL + wt, WL, WL + wt);
  wallSeg(-WL - wt, -WL, -WL - wt, WL);
  wallSeg(WL, WL + wt, -WL - wt, WL);
  wallSeg(-WL - wt, -gate, -WL - wt, -WL);
  wallSeg(gate, WL + wt, -WL - wt, -WL);
  wallSeg(-gate, gate, -WL - wt, -WL, 4.2, wh - 4.2, false);   // over the doorway
  for (let k = -3; k <= 3; k++) {   // ribs and a gold band round the top
    if (Math.abs(k) === 0) continue;
    const s = (k / 3) * (WL - 1);
    add("trim", box(0.25, wh, 0.12, s, wh / 2, -WL - wt - 0.06));
    add("trim", box(0.25, wh, 0.12, s, wh / 2, WL + wt + 0.06));
    add("trim", box(0.12, wh, 0.25, -WL - wt - 0.06, wh / 2, s));
    add("trim", box(0.12, wh, 0.25, WL + wt + 0.06, wh / 2, s));
  }
  add("trim", box(2 * (WL + wt) + 0.3, 0.35, 0.3, 0, wh - 0.2, -WL - wt / 2));
  add("trim", box(2 * (WL + wt) + 0.3, 0.35, 0.3, 0, wh - 0.2, WL + wt / 2));
  add("trim", box(0.3, 0.35, 2 * (WL + wt) + 0.3, -WL - wt / 2, wh - 0.2, 0));
  add("trim", box(0.3, 0.35, 2 * (WL + wt) + 0.3, WL + wt / 2, wh - 0.2, 0));
  // the sign over the door, facing the street
  const signTex = canvasTex(1024, 256, (g, w, h) => {
    g.fillStyle = "#0e0e12"; g.fillRect(0, 0, w, h);
    g.strokeStyle = "#f1d36a"; g.lineWidth = 10; g.strokeRect(8, 8, w - 16, h - 16);
    logo(g, 130, h / 2, 0.85, false);
    g.textAlign = "left"; g.textBaseline = "middle"; g.fillStyle = "#ffffff";
    g.font = "900 84px ui-sans-serif, system-ui, sans-serif"; g.fillText("DD ARENA", 270, h / 2 - 28);
    g.fillStyle = "#f1d36a"; g.font = "800 38px ui-sans-serif, system-ui, sans-serif"; g.fillText("WRESTLING EVERY NIGHT", 274, h / 2 + 48);
  });
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(9, 2.25), new THREE.MeshBasicMaterial({ map: signTex, toneMapped: false }));
  sign.position.set(0, 6.9, -WL - wt - 0.08); sign.rotation.y = Math.PI;
  root.add(sign);

  /* --- lighting truss on four towers, lamps pointing at the ring --- */
  const T = 9.4, ty = 11.2;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    add("truss", box(0.4, ty, 0.4, sx * (R.barr + 0.9), ty / 2, sz * (R.barr + 0.9)));
    addCollider(cx + sx * (R.barr + 0.9) - 0.2, cx + sx * (R.barr + 0.9) + 0.2, cz + sz * (R.barr + 0.9) - 0.2, cz + sz * (R.barr + 0.9) + 0.2, ty);
  }
  const E = R.barr + 0.9;
  for (const s of [-1, 1]) {
    add("truss", box(2 * E + 0.4, 0.4, 0.4, 0, ty, s * E));
    add("truss", box(0.4, 0.4, 2 * E + 0.4, s * E, ty, 0));
    add("truss", box(2 * E, 0.25, 0.25, 0, ty, s * 2.2));
  }
  const lamps = [];
  for (const s of [-1, 1]) for (let k = -2; k <= 2; k++) lamps.push([k * 2.2, s * 2.2], [s * E, k * 2.6], [k * 2.6, s * E]);
  for (const [x, z] of lamps) {
    add("post", cyl(0.22, 0.28, 0.45, x, ty - 0.4, z, 8));
    add("lamp", cyl(0.2, 0.2, 0.04, x, ty - 0.64, z, 8));
  }
  // soft light cones under the truss (cheap additive cones, no real spotlights)
  const coneMat = new THREE.MeshBasicMaterial({ color: 0xfff1d0, transparent: true, opacity: 0.045, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
  const coneG = new THREE.ConeGeometry(1.6, ty - 1.2, 18, 1, true).translate(0, -(ty - 1.2) / 2, 0);
  const cones = new THREE.Group();
  for (const [x, z] of [[-2.2, -2.2], [2.2, -2.2], [-2.2, 2.2], [2.2, 2.2]]) {
    const c = new THREE.Mesh(coneG, coneMat); c.position.set(x * 0.6, ty - 0.66, z * 0.6); cones.add(c);
  }
  root.add(cones);
  // one real (shadowless) light over the ring, switched on only when someone's near
  const light = new THREE.PointLight(0xfff0d8, 0, 26, 1.6);
  light.position.set(0, ty - 1.4, 0);
  root.add(light);

  /* --- merge per material --- */
  for (const k in G) {
    if (!G[k].length) continue;
    const m = new THREE.Mesh(mergeGeos(G[k]), M[k]);
    m.castShadow = k !== "floor" && k !== "lamp";
    m.receiveShadow = k !== "lamp";
    root.add(m);
  }
  scene.add(root);

  /* --- colliders: ring platform (walkable top), steps, rope lines, posts, barricades --- */
  const A = R.apron;
  addCollider(cx - A, cx + A, cz - A, cz + A, F);
  addCollider(cx - 0.7, cx + 0.7, cz - A - 0.36, cz - A, 0.74);
  addCollider(cx - 0.7, cx + 0.7, cz - A - 0.72, cz - A - 0.36, 0.37);
  const rl = 0.04;
  addCollider(cx - P, cx + P, cz + P - rl, cz + P + rl, 2.0);
  addCollider(cx - P, cx + P, cz - P - rl, cz - P + rl, 2.0);
  addCollider(cx - P - rl, cx - P + rl, cz - P, cz + P, 2.0);
  addCollider(cx + P - rl, cx + P + rl, cz - P, cz + P, 2.0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) addCollider(cx + sx * P - 0.12, cx + sx * P + 0.12, cz + sz * P - 0.12, cz + sz * P + 0.12, F + 1.6);
  addCollider(cx - B, cx + B, cz + B - 0.05, cz + B + 0.05, bh);
  addCollider(cx - B - 0.05, cx - B + 0.05, cz - B, cz + B, bh);
  addCollider(cx + B - 0.05, cx + B + 0.05, cz - B, cz + B, bh);
  addCollider(cx - B, cx - R.aisle - 0.3, cz - B - 0.05, cz - B + 0.05, bh);
  addCollider(cx + R.aisle + 0.3, cx + B, cz - B - 0.05, cz - B + 0.05, bh);

  return { root, light, cones, cx, cz };
}

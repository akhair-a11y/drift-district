// The three interiors you can drive or walk into: Ayan Autos (garage), Race HQ and SYDNEY SWEENEY JEANS (style studio).
// The shells (walls, roof, door sign, gameplay rings) stay in 17-garage-style.js and 26-race-core.js; this file
// fits them out: floors, wall cladding, ceiling lights, screens and furniture. Built with interior-kit.js,
// so each room is about a dozen merged meshes. Every room keeps its drive-in path, its ring and (for the garage)
// the shop camera's orbit clear; check:interiors proves it.
import * as THREE from "three";
import { cnv, toTex, grain, rrect, pool, hexPath, std, glow, indoor, M, makeRoom, tyreGeo, toolCabinet, palette, palUV } from "./interior-kit.js";
import { groundDecal } from "./ground-order.js";
import { STYLE_NAME } from "./01-city-layout.js";

const TAU = Math.PI * 2;

// a floor plane covering [x0..x1] x [z0..z1] with a canvas drawn in world metres (draw(g, X, Z, ppm))
// plus a low-res glow map (light pools, LED inlays) drawn the same way (lit(g, X, Z, ppm))
export function paintedFloor(room, x0, x1, z0, z1, px, draw, lit, o = {}) {
  const w = x1 - x0, d = z1 - z0, ppm = px / Math.max(w, d);
  const [c, g] = cnv(Math.round(w * ppm), Math.round(d * ppm));
  draw(g, (x) => (x - x0) * ppm, (z) => (z - z0) * ppm, ppm, c.width, c.height);
  const ep = 0.25 * ppm;
  const [ce, ge] = cnv(Math.round(w * ep), Math.round(d * ep));
  ge.fillStyle = o.base ?? "#262626"; ge.fillRect(0, 0, ce.width, ce.height);      // base indoor light
  lit(ge, (x) => (x - x0) * ep, (z) => (z - z0) * ep, ep, ce.width, ce.height);
  const mat = new THREE.MeshStandardMaterial({
    map: toTex(c), emissiveMap: toTex(ce), emissive: new THREE.Color(o.emissive ?? 0xffffff), emissiveIntensity: o.ei ?? 0.5,
    roughness: o.rough ?? 0.22, metalness: o.metal ?? 0.2, envMapIntensity: o.env ?? 0.45,
  });
  mat.name = "int-floor-" + room.name;
  groundDecal(mat, 0.04);   // the floor lies 4 cm up: drawn above the ground layers under it (no flicker)
  room.flat(mat, w, d, (x0 + x1) / 2, 0.04, (z0 + z1) / 2, false, 0, "floor");
}
// soft dark edge along a wall (fake ambient occlusion) in floor canvas space
export function aoEdge(g, x0, y0, x1, y1, dir, len, a = 0.45) {
  const gr = dir === "x" ? g.createLinearGradient(x0, 0, x0 + len, 0) : g.createLinearGradient(0, y0, 0, y0 + len);
  gr.addColorStop(0, `rgba(0,0,0,${a})`); gr.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = gr;
  if (dir === "x") g.fillRect(Math.min(x0, x0 + len), y0, Math.abs(len), y1 - y0); else g.fillRect(x0, Math.min(y0, y0 + len), x1 - x0, Math.abs(len));
}
export function aoBox(g, x0, y0, x1, y1, pad, a = 0.5) {
  g.save(); g.shadowColor = `rgba(0,0,0,${a})`; g.shadowBlur = pad; g.fillStyle = `rgba(0,0,0,${a * 0.6})`;
  g.fillRect(x0, y0, x1 - x0, y1 - y0); g.restore();
}
function screenMat(name, w, h, draw, k = 1.25) {
  const [c, g] = cnv(w, h); draw(g, w, h);
  const m = new THREE.MeshBasicMaterial({ map: toTex(c), color: new THREE.Color(k, k, k) });
  m.name = "int-screen-" + name;
  return m;
}
// vertical panelled wall cladding: one tile = `tile` metres, panels `pw` wide
function claddingMat(name, tile, pw, top, bot, groove, extra) {
  const S = 512, [c, g] = cnv(S, S), ppm = S / tile;
  const gr = g.createLinearGradient(0, 0, 0, S); gr.addColorStop(0, top); gr.addColorStop(1, bot);
  g.fillStyle = gr; g.fillRect(0, 0, S, S);
  grain(g, S, S, 6, name.length * 31);
  g.fillStyle = groove;
  for (let x = 0; x <= tile + 1e-6; x += pw) { g.fillRect(x * ppm - 2, 0, 4, S); }
  g.fillStyle = "rgba(255,255,255,0.05)";
  for (let x = 0; x <= tile + 1e-6; x += pw) g.fillRect(x * ppm + 2, 0, 2, S);
  if (extra) extra(g, S, ppm);
  const m = indoor(new THREE.MeshStandardMaterial({ map: toTex(c, { repeat: true }), roughness: 0.55, metalness: 0.25, envMapIntensity: 0.3 }), 0.2);
  m.name = "int-wall-" + name;
  return m;
}
// a sports car side view in glowing line art (screens and wall graphics)
function carLines(g, x, y, s, col, lw = 3) {
  g.save(); g.translate(x, y); g.scale(s, s); g.strokeStyle = col; g.lineWidth = lw / s; g.shadowColor = col; g.shadowBlur = 14;
  g.beginPath();
  g.moveTo(-200, 20); g.lineTo(-205, -8); g.bezierCurveTo(-200, -24, -170, -30, -120, -34);
  g.bezierCurveTo(-80, -38, -60, -70, -10, -74); g.bezierCurveTo(40, -76, 80, -60, 110, -40);
  g.bezierCurveTo(150, -36, 195, -30, 205, -12); g.lineTo(206, 20); g.closePath(); g.stroke();
  for (const wx of [-130, 130]) { g.beginPath(); g.arc(wx, 20, 34, 0, TAU); g.stroke(); g.beginPath(); g.arc(wx, 20, 20, 0, TAU); g.stroke(); }
  g.beginPath(); g.moveTo(-60, -38); g.bezierCurveTo(-40, -62, 30, -68, 70, -42); g.closePath(); g.stroke();
  g.restore();
}

let _peg = null;
// pegboard tool wall (shared by Ayan Autos and Race HQ)
function pegboardMat() {
  if (_peg) return _peg;
  const [c, g] = cnv(512, 256);
  g.fillStyle = "#1c1c21"; g.fillRect(0, 0, 512, 256);
  g.fillStyle = "#0b0b0d"; for (let x = 8; x < 512; x += 16) for (let y = 8; y < 256; y += 16) g.fillRect(x - 1.5, y - 1.5, 3, 3);
  g.fillStyle = "#b9bec8"; g.strokeStyle = "#b9bec8"; g.lineCap = "round";
  const R = (n) => (Math.sin(n * 91.7) * 0.5 + 0.5);
  for (let k = 0; k < 18; k++) {
    const x = 22 + k * 27, top = 30 + (k % 3) * 8, L = 60 + R(k) * 70;
    g.save(); g.shadowColor = "rgba(0,0,0,0.8)"; g.shadowBlur = 6; g.shadowOffsetY = 3;
    if (k % 3 === 0) { g.lineWidth = 7; g.beginPath(); g.moveTo(x, top); g.lineTo(x, top + L); g.stroke(); g.beginPath(); g.arc(x, top, 9, 0, TAU); g.fill(); }
    else if (k % 3 === 1) { g.fillStyle = "#c22a33"; rrect(g, x - 6, top, 12, 40, 4); g.fill(); g.fillStyle = "#c6cbd3"; g.fillRect(x - 2, top + 40, 4, L - 30); }
    else { g.lineWidth = 5; g.beginPath(); g.moveTo(x, top + 8); g.lineTo(x, top + L); g.stroke(); g.fillStyle = "#2ee6d0"; rrect(g, x - 7, top, 14, 18, 4); g.fill(); }
    g.restore(); g.fillStyle = "#b9bec8";
  }
  for (let k = 0; k < 6; k++) { g.fillStyle = "#d4d8e0"; rrect(g, 30 + k * 80, 190, 50, 34, 6); g.fill(); g.fillStyle = "#2a2c33"; g.fillRect(36 + k * 80, 197, 38, 6); }
  const m = _peg = indoor(new THREE.MeshStandardMaterial({ map: toTex(c), roughness: 0.6, metalness: 0.3, envMapIntensity: 0.3 }), 0.2); m.name = "int-pegboard"; return m;
}

/* =========================================================================================
   AYAN AUTOS: a performance tuning lab. Graphite walls, hex LED ceiling, a turntable bay,
   a diagnostics video wall, tool cabinets, a tyre rack, rims and paint samples, a reception counter.
   ========================================================================================= */
export function buildAyanInterior(scene, addCollider0, o0) {
  // stage 27: laid out where the garage stood on the old map (x0 -29, z0 -125), then moved to where it stands now
  const MX = o0.x0 + 29, MZ = o0.z0 + 125, o = { ...o0, x0: o0.x0 - MX, x1: o0.x1 - MX, z0: o0.z0 - MZ, z1: o0.z1 - MZ, rx: o0.rx - MX, rz: o0.rz - MZ };
  const addCollider = (a, b, c, d, ...r) => addCollider0(a + MX, b + MX, c + MZ, d + MZ, ...r);
  const { x0, x1, z0, z1, H, t, rx, rz, paints = [] } = o;
  const ix0 = x0 + t, iz0 = z0 + t, iz1 = z1 - t, ix1 = x1;      // inner faces (open to the east)
  const fd = iz1 - iz0, fw = ix1 - ix0, zc = (iz0 + iz1) / 2;
  const room = makeRoom("ayan", { x0: ix0, x1: ix1, z0: iz0, z1: iz1, H }, MX || MZ ? { dx: MX, dz: MZ } : null);
  const TEAL = 0x2ee6d0, PINK = 0xff3fd2;
  const teal = glow(TEAL, 2.4), pink = glow(PINK, 2.2), warm = glow(0xfff1dc, 2.0);
  const lamps = [];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) lamps.push([rx - 5 + i * 5, rz - 5 + j * 5]);

  /* ---- floor: graphite epoxy, big format seams, turntable bay, chevrons in from the door ---- */
  paintedFloor(room, ix0, ix1, iz0, iz1, 1024, (g, X, Z, p, W, Hh) => {
    g.fillStyle = "#29292f"; g.fillRect(0, 0, W, Hh);
    grain(g, W, Hh, 9, 11);
    for (const [lx, lz] of lamps) pool(g, X(lx), Z(lz), 3.6 * p, "rgba(255,248,236,A)", 0.13);
    g.strokeStyle = "rgba(0,0,0,0.35)"; g.lineWidth = 2;
    for (let x = ix0 + 2.5; x < ix1; x += 2.5) { g.beginPath(); g.moveTo(X(x), 0); g.lineTo(X(x), Hh); g.stroke(); }
    for (let z = iz0 + 2.5; z < iz1; z += 2.5) { g.beginPath(); g.moveTo(0, Z(z)); g.lineTo(W, Z(z)); g.stroke(); }
    // service bay box
    g.strokeStyle = "rgba(236,236,240,0.55)"; g.lineWidth = 0.09 * p; g.setLineDash([0.6 * p, 0.35 * p]);
    g.strokeRect(X(rx - 5.6), Z(rz - 5.6), 11.2 * p, 11.2 * p); g.setLineDash([]);
    // turntable: brushed disc, tick ring, inner ring
    const cx = X(rx), cz = Z(rz);
    const dg = g.createRadialGradient(cx, cz, 0, cx, cz, 4.7 * p);
    dg.addColorStop(0, "#3d3e46"); dg.addColorStop(0.8, "#34353d"); dg.addColorStop(1, "#2b2c33");
    g.fillStyle = dg; g.beginPath(); g.arc(cx, cz, 4.7 * p, 0, TAU); g.fill();
    g.strokeStyle = "rgba(255,255,255,0.05)"; g.lineWidth = 1;
    for (let r = 0.3; r < 4.6; r += 0.12) { g.beginPath(); g.arc(cx, cz, r * p, 0, TAU); g.stroke(); }
    g.strokeStyle = "#15161a"; g.lineWidth = 0.08 * p; g.beginPath(); g.arc(cx, cz, 4.72 * p, 0, TAU); g.stroke();
    g.strokeStyle = "rgba(220,240,240,0.5)"; g.lineWidth = 0.03 * p;
    for (let k = 0; k < 72; k++) { const a = k / 72 * TAU, r0 = (k % 6 ? 4.35 : 4.15) * p; g.beginPath(); g.moveTo(cx + Math.cos(a) * r0, cz + Math.sin(a) * r0); g.lineTo(cx + Math.cos(a) * 4.55 * p, cz + Math.sin(a) * 4.55 * p); g.stroke(); }
    g.strokeStyle = "rgba(0,0,0,0.4)"; g.lineWidth = 0.05 * p; g.beginPath(); g.arc(cx, cz, 2.0 * p, 0, TAU); g.stroke();
    // chevrons from the door to the bay
    g.fillStyle = "rgba(240,240,240,0.45)";
    for (let k = 0; k < 3; k++) {
      const ax = X(ix1 - 1.2 - k * 1.3), w2 = 0.9 * p;
      g.beginPath(); g.moveTo(ax, cz - w2); g.lineTo(ax - 0.55 * p, cz); g.lineTo(ax, cz + w2); g.lineTo(ax + 0.22 * p, cz + w2); g.lineTo(ax - 0.33 * p, cz); g.lineTo(ax + 0.22 * p, cz - w2); g.closePath(); g.fill();
    }
    // drain grate across the doorway
    g.fillStyle = "#151519"; g.fillRect(X(ix1 - 0.55), 0, 0.22 * p, Hh);
    g.fillStyle = "rgba(160,165,175,0.35)"; for (let y = 0; y < Hh; y += 0.12 * p) g.fillRect(X(ix1 - 0.55), y, 0.22 * p, 0.03 * p);
    // soft shadows along the walls and under the furniture
    aoEdge(g, 0, 0, W, Hh, "x", 0.9 * p);
    aoEdge(g, 0, 0, W, Hh, "z", 0.9 * p); aoEdge(g, 0, Hh, W, Hh, "z", -0.9 * p);
    aoBox(g, X(ix0), Z(iz0 + 0.2), X(ix0 + 0.7), Z(rz - 4), 0.3 * p);
    aoBox(g, X(ix0), Z(rz + 4), X(ix0 + 0.7), Z(iz1 - 0.2), 0.3 * p);
    aoBox(g, X(-27.7), Z(iz0), X(-22.3), Z(iz0 + 0.7), 0.25 * p);
    aoBox(g, X(-15.6), Z(iz1 - 0.9), X(-11.4), Z(iz1), 0.25 * p);
  }, (g, X, Z, p) => {
    for (const [lx, lz] of lamps) pool(g, X(lx), Z(lz), 3.4 * p, "rgba(255,246,232,A)", 0.28);
    g.strokeStyle = "rgba(46,230,208,0.9)"; g.lineWidth = Math.max(1, 0.06 * p); g.beginPath(); g.arc(X(rx), Z(rz), 4.8 * p, 0, TAU); g.stroke();
    pool(g, X(ix0 + 0.3), Z(rz), 4 * p, "rgba(120,200,255,A)", 0.25);      // video wall spill
  }, { emissive: 0xffffff, ei: 0.55, rough: 0.2 });

  /* ---- wall cladding: graphite panels, kick plate, light slots ---- */
  const wallM = claddingMat("ayan", 2.4, 1.2, "#34333c", "#24232a", "#0c0c0f", (g, S, p) => {
    g.fillStyle = "rgba(0,0,0,0.25)"; g.fillRect(0, S - 0.12 * p, S, 0.12 * p);
    g.fillStyle = "rgba(200,205,215,0.35)"; for (const x of [0.12, 1.08, 1.32, 2.28]) for (const y of [0.15, 2.25]) { g.beginPath(); g.arc(x * p, S - y * p, 3, 0, TAU); g.fill(); }
  });
  const WH = H - 0.06;
  room.panel(wallM, fd, WH, ix0 + 0.01, WH / 2, zc, Math.PI / 2, 2.4, "clad");
  room.panel(wallM, fw, WH, (ix0 + ix1) / 2, WH / 2, iz0 + 0.01, 0, 2.4, "clad");
  room.panel(wallM, fw, WH, (ix0 + ix1) / 2, WH / 2, iz1 - 0.01, Math.PI, 2.4, "clad");
  const kick = M.brushed();
  room.box(kick, 0.03, 0.14, fd, ix0 + 0.03, 0.07, zc, 0, "trim");
  room.box(kick, fw, 0.14, 0.03, (ix0 + ix1) / 2, 0.07, iz0 + 0.03, 0, "trim");
  room.box(kick, fw, 0.14, 0.03, (ix0 + ix1) / 2, 0.07, iz1 - 0.03, 0, "trim");
  for (const y of [0.16, 4.25]) {
    const m = y < 1 ? teal : warm;
    room.box(m, 0.02, 0.025, fd - 0.2, ix0 + 0.05, y, zc, 0, "light");
    room.box(m, fw - 0.4, 0.025, 0.02, (ix0 + ix1) / 2 - 0.2, y, iz0 + 0.05, 0, "light");
    room.box(m, fw - 0.4, 0.025, 0.02, (ix0 + ix1) / 2 - 0.2, y, iz1 - 0.05, 0, "light");
  }
  // doorway: teal header and jamb lines
  room.box(teal, 0.06, 0.05, fd - 0.2, ix1 - 0.3, H - 0.25, zc, 0, "light");
  for (const z of [iz0 + 0.06, iz1 - 0.06]) room.box(teal, 0.05, H - 0.4, 0.03, ix1 - 0.3, (H - 0.4) / 2 + 0.1, z, 0, "light");

  /* ---- ceiling: hexagon LED grid over the bay, dark acoustic ceiling elsewhere ---- */
  room.flat(M.matteBlack(), fw, fd, (ix0 + ix1) / 2, H - 0.015, zc, true, 0, "ceiling");
  {
    const S = 1024, span = 14.5, p = S / span, [c, g] = cnv(S, S);
    g.fillStyle = "#050506"; g.fillRect(0, 0, S, S);
    const r = 1.05 * p, hx = Math.sqrt(3) * r;
    g.strokeStyle = "#f4fbff"; g.lineWidth = 0.075 * p; g.shadowColor = "#cfefff"; g.shadowBlur = 10; g.lineJoin = "round";
    for (let row = -1; row * 1.5 * r < S + r; row++) for (let col = -1; col * hx < S + hx; col++) {
      const cx = col * hx + (row % 2 ? hx / 2 : 0), cy = row * 1.5 * r;
      if (Math.hypot(cx - S / 2, cy - S / 2) > S * 0.47) continue;
      hexPath(g, cx, cy, r * 0.9); g.stroke();
    }
    g.shadowBlur = 0; g.strokeStyle = "#f4fbff"; g.lineWidth = 0.1 * p; g.beginPath(); g.arc(S / 2, S / 2, S * 0.5 - 6, 0, TAU); g.stroke();
    const hexM = new THREE.MeshBasicMaterial({ map: toTex(c), color: new THREE.Color(1.7, 1.7, 1.7) });
    hexM.name = "int-hex";
    room.flat(hexM, span, span, rx, H - 0.05, rz, true, 0, "ceiling-light");
  }

  /* ---- back wall: diagnostics video wall between two tool-cabinet runs ---- */
  const scr = screenMat("ayan-diag", 1024, 400, (g, W, Hh) => {
    const bg = g.createLinearGradient(0, 0, W, Hh); bg.addColorStop(0, "#071019"); bg.addColorStop(1, "#0d0a1c");
    g.fillStyle = bg; g.fillRect(0, 0, W, Hh);
    g.strokeStyle = "rgba(46,230,208,0.08)"; g.lineWidth = 1;
    for (let x = 0; x < W; x += 32) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, Hh); g.stroke(); }
    for (let y = 0; y < Hh; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
    g.font = "italic 900 54px 'Segoe UI', Arial, sans-serif"; g.fillStyle = "#ffd8f6"; g.shadowColor = "#ff3fd2"; g.shadowBlur = 18;
    g.fillText("AYAN AUTOS", 36, 70);
    g.shadowBlur = 0; g.font = "600 20px 'Segoe UI', Arial, sans-serif"; g.fillStyle = "#7fe9dc"; g.fillText("PERFORMANCE LAB  ·  BAY 01  ·  LIVE", 40, 104);
    carLines(g, 330, 250, 1.15, "#2ee6d0");
    // tyre / brake temperature callouts
    g.font = "700 16px 'Segoe UI', Arial, sans-serif";
    for (const [x, y, l] of [[150, 340, "FL 82°"], [450, 340, "FR 84°"], [150, 160, "AERO OK"], [470, 160, "ECU MAP 3"]]) {
      g.strokeStyle = "rgba(46,230,208,0.6)"; rrect(g, x - 52, y - 20, 104, 32, 8); g.stroke(); g.fillStyle = "#c9fff7"; g.textAlign = "center"; g.fillText(l, x, y + 2);
    }
    g.textAlign = "left";
    // dyno chart
    const gx = 640, gy = 60, gw = 350, gh = 190;
    g.strokeStyle = "rgba(255,255,255,0.18)"; g.strokeRect(gx, gy, gw, gh);
    g.fillStyle = "#9aa7b8"; g.font = "600 14px 'Segoe UI', Arial, sans-serif"; g.fillText("DYNO  ·  POWER / TORQUE", gx, gy - 10);
    const curve = (f, col) => { g.strokeStyle = col; g.lineWidth = 3; g.shadowColor = col; g.shadowBlur = 10; g.beginPath(); for (let i = 0; i <= 60; i++) { const u = i / 60, y = gy + gh - f(u) * gh; i ? g.lineTo(gx + u * gw, y) : g.moveTo(gx, y); } g.stroke(); g.shadowBlur = 0; };
    curve((u) => 0.1 + 0.85 * Math.sin(u * 1.45) * (1 - 0.25 * u * u), "#ff3fd2");
    curve((u) => 0.2 + 0.6 * Math.sin(0.4 + u * 1.9) * (1 - 0.3 * u), "#2ee6d0");
    // tune bars
    const bars = [["ENGINE", 0.82, "#2ee6d0"], ["BRAKES", 0.64, "#7aa8ff"], ["NITRO", 0.9, "#ff3fd2"], ["GRIP", 0.72, "#ffd34d"]];
    bars.forEach(([l, v, col], k) => {
      const y = 290 + k * 26;
      g.fillStyle = "#c9d3e0"; g.font = "700 14px 'Segoe UI', Arial, sans-serif"; g.fillText(l, gx, y + 11);
      g.fillStyle = "rgba(255,255,255,0.1)"; g.fillRect(gx + 80, y, 260, 12);
      g.fillStyle = col; g.fillRect(gx + 80, y, 260 * v, 12);
    });
  });
  {
    const sw = 7.0, sh = 2.75, sy = 2.45, sx = ix0 + 0.13;
    room.box(M.satinBlack(), 0.12, sh + 0.16, sw + 0.16, ix0 + 0.06, sy, rz, 0, "screen");
    room.panel(scr, sw, sh, sx, sy, rz, Math.PI / 2, 0, "screen");
    room.box(pink, 0.03, 0.025, sw + 0.3, sx + 0.01, sy - sh / 2 - 0.16, rz, 0, "light");
    // low console under the screen
    room.block(M.satinBlack(), 0.5, 0.55, sw - 0.6, ix0 + 0.25, 0, rz, 0, "console");
    room.box(teal, 0.02, 0.02, sw - 0.8, ix0 + 0.51, 0.45, rz, 0, "light");
    addCollider(ix0, ix0 + 0.5, rz - sw / 2 + 0.3, rz + sw / 2 - 0.3, 0.55);
  }
  const red = std("candyRed", { color: 0xa5121c, metalness: 0.55, roughness: 0.28, envMapIntensity: 0.8 });
  const pegTex = pegboardMat();
  for (const [za, zb] of [[iz0 + 0.3, rz - 3.9], [rz + 3.9, iz1 - 0.3]]) {
    const n = 2, w = (zb - za) / n;
    for (let k = 0; k < n; k++) toolCabinet(room, ix0 + 0.62, za + w * (k + 0.5), Math.PI / 2, w - 0.06, 0.92, red, teal);
    addCollider(ix0, ix0 + 0.68, za, zb, 1.05);
    room.panel(pegTex, zb - za, 1.35, ix0 + 0.03, 2.35, (za + zb) / 2, Math.PI / 2, 0, "toolwall");
    room.box(M.gunmetal(), 0.22, 0.06, zb - za, ix0 + 0.12, 3.12, (za + zb) / 2, 0, "toolwall");
    room.box(warm, 0.03, 0.02, zb - za - 0.1, ix0 + 0.2, 3.08, (za + zb) / 2, 0, "light");
  }

  /* ---- south wall: tyre rack, workbench with a monitor, nitro fill station ---- */
  {
    const ra = -27.6, rb = -22.4, dz = 0.6, zf = iz0 + 0.04 + dz;
    for (const x of [ra, (ra + rb) / 2, rb]) room.block(M.gunmetal(), 0.07, 2.3, dz, x, 0, zf - dz / 2, 0, "rack");
    const shelves = [0.22, 0.95, 1.68];
    for (const y of shelves) room.block(M.brushed(), rb - ra, 0.04, dz, (ra + rb) / 2, y, zf - dz / 2, 0, "rack");
    const tg = tyreGeo(0.32, 0.25, true);
    shelves.forEach((y, s) => {
      for (let k = 0; k < 12; k++) {
        const x = ra + 0.3 + k * 0.42 + (s % 2) * 0.1; if (x > rb - 0.25) continue;
        if ((k + s * 5) % 7 === 6) continue;            // a few gaps, like a real rack
        room.geo(M.rubber(), tg.clone(), x, y + 0.04 + 0.32, zf - dz / 2, 0, "tyre");
        room.cyl(M.brushed(), 0.17, 0.17, 0.252, x, y + 0.36, zf - dz / 2, 12, "tyre", 0, Math.PI / 2);
      }
    });
    addCollider(ra - 0.05, rb + 0.05, iz0, zf, 2.3);
    // workbench
    const bx = -19, bw = 3, bd = 0.8, bz = iz0 + 0.04 + bd / 2;
    room.block(M.brushed(), bw, 0.05, bd, bx, 0.92, bz, 0, "bench");
    for (const sx of [-1, 1]) room.block(M.gunmetal(), 0.07, 0.92, bd - 0.1, bx + sx * (bw / 2 - 0.1), 0, bz, 0, "bench");
    room.block(M.gunmetal(), bw - 0.2, 0.04, bd - 0.1, bx, 0.25, bz, 0, "bench");
    room.block(red, 0.9, 0.55, bd - 0.15, bx - 0.8, 0.3, bz, 0, "bench");
    room.box(teal, bw - 0.1, 0.015, 0.015, bx, 0.9, bz + bd / 2 + 0.01, 0, "light");
    const mon = screenMat("ayan-bench", 256, 144, (g, W, Hh) => {
      g.fillStyle = "#08121a"; g.fillRect(0, 0, W, Hh);
      g.strokeStyle = "#2ee6d0"; g.lineWidth = 2; g.beginPath();
      for (let i = 0; i <= 40; i++) { const x = 10 + i * 5.9, y = 80 - Math.sin(i * 0.5) * 24 * Math.exp(-i * 0.03); i ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke();
      g.fillStyle = "#ffd8f6"; g.font = "700 14px 'Segoe UI', Arial, sans-serif"; g.fillText("OBD SCAN  ·  NO FAULTS", 12, 128);
    }, 1.2);
    room.block(M.gunmetal(), 0.06, 0.35, 0.06, bx + 0.5, 0.97, bz - 0.2, 0, "bench");
    room.box(M.satinBlack(), 0.92, 0.55, 0.04, bx + 0.5, 1.55, bz - 0.2, 0, "bench");
    room.panel(mon, 0.86, 0.49, bx + 0.5, 1.55, bz - 0.177, 0, 0, "bench");
    // parts on the bench: brake disc + caliper, a turbo
    room.cyl(M.brushed(), 0.17, 0.17, 0.03, bx - 0.9, 0.98, bz + 0.05, 24, "bench");
    room.block(red, 0.14, 0.07, 0.09, bx - 0.75, 0.97, bz + 0.05, 0, "bench");
    room.cyl(M.chrome(), 0.11, 0.11, 0.16, bx + 1.1, 1.05, bz, 16, "bench", Math.PI / 2);
    room.cyl(M.brushed(), 0.06, 0.08, 0.14, bx + 1.1, 1.05, bz + 0.15, 12, "bench", Math.PI / 2);
    addCollider(bx - bw / 2, bx + bw / 2, iz0, iz0 + bd + 0.04, 1.0);
    // nitro fill station (a tall glowing column) by the door
    const nx = -12.4, nz = iz0 + 0.55;
    room.cyl(M.satinBlack(), 0.34, 0.38, 2.2, nx, 1.1, nz, 24, "station");
    for (const y of [0.55, 1.15, 1.75]) room.torus(teal, 0.362, 0.018, nx, y, nz, Math.PI / 2, 32, "station");
    room.cyl(teal, 0.3, 0.3, 0.02, nx, 2.21, nz, 24, "station");
    room.cyl(M.chrome(), 0.03, 0.03, 0.6, nx + 0.32, 1.3, nz + 0.1, 8, "station", 0, 0.5);
    addCollider(nx - 0.42, nx + 0.42, iz0, nz + 0.42, 2.2);
  }

  /* ---- north wall: rim display + paint samples, lounge, reception counter ---- */
  {
    const wz = iz1 - 0.02;
    // paint sample board
    const sw = screenMat("ayan-swatch", 512, 128, (g, W, Hh) => {
      g.fillStyle = "#16161b"; g.fillRect(0, 0, W, Hh);
      const cols = paints.length ? paints : [0x17c3b2, 0xb81d24, 0x1f4f9a, 0xe6e6e3, 0x16171b, 0xf2c12e];
      const n = cols.length, cw = (W - 20) / n;
      cols.forEach((c, k) => {
        const hex = "#" + c.toString(16).padStart(6, "0"), x = 10 + k * cw;
        const gr = g.createLinearGradient(x, 18, x + cw, 100); gr.addColorStop(0, hex); gr.addColorStop(0.55, hex); gr.addColorStop(1, "rgba(255,255,255,0.5)");
        g.fillStyle = gr; rrect(g, x + 4, 16, cw - 8, 70, 8); g.fill();
      });
      g.fillStyle = "#c8ccd6"; g.font = "700 18px 'Segoe UI', Arial, sans-serif"; g.fillText("PAINT · PEARL · CHROME · MATTE", 14, 116);
    }, 1.0);
    room.box(M.satinBlack(), 4.7, 1.0, 0.05, -24, 1.25, wz - 0.03, 0, "swatch");
    room.panel(sw, 4.6, 0.92, -24, 1.25, wz - 0.06, Math.PI, 0, "swatch");
    // three rims on wall pegs above it
    for (const [k, x] of [-26, -24, -22].entries()) {
      const y = 2.6, zz = wz - 0.14, mat = k === 1 ? std("gold", { color: 0xd4a537, metalness: 1, roughness: 0.25, envMapIntensity: 0.9 }) : k === 2 ? M.satinBlack() : M.chrome();
      room.cyl(M.rubber(), 0.36, 0.36, 0.22, x, y, zz, 24, "rim", Math.PI / 2);
      room.cyl(mat, 0.27, 0.27, 0.235, x, y, zz, 24, "rim", Math.PI / 2);
      for (let s = 0; s < 5; s++) { const a = s / 5 * TAU; room.put(mat, new THREE.BoxGeometry(0.05, 0.25, 0.03), x + Math.sin(a) * 0.12, y + Math.cos(a) * 0.12, zz - 0.12, 0, 0, -a, "rim"); }
      room.cyl(red, 0.09, 0.09, 0.03, x, y, zz - 0.13, 12, "rim", Math.PI / 2);
      room.box(warm, 0.9, 0.02, 0.02, x, 3.15, wz - 0.06, 0, "light");
    }
    // lounge: low sofa, table, plant
    const lx = -18.6, lz = wz - 0.5;
    room.block(M.leatherBlack(), 2.4, 0.42, 0.85, lx, 0.08, lz, 0, "sofa");
    room.block(M.leatherBlack(), 2.4, 0.5, 0.18, lx, 0.4, lz + 0.33, 0, "sofa");
    for (const sx of [-1, 1]) room.block(M.leatherBlack(), 0.18, 0.62, 0.85, lx + sx * 1.21, 0.08, lz, 0, "sofa");
    room.block(M.gunmetal(), 2.4, 0.08, 0.8, lx, 0, lz, 0, "sofa");
    room.block(M.glass(), 1.2, 0.03, 0.5, lx, 0.42, lz - 0.88, 0, "table");
    room.block(M.chrome(), 1.1, 0.4, 0.04, lx, 0.02, lz - 0.88, 0, "table");
    addCollider(lx - 1.35, lx + 1.35, lz - 1.13, iz1, 0.8);
    const px = lx + 2.0, pz = wz - 0.4;
    room.cyl(M.satinBlack(), 0.28, 0.22, 0.6, px, 0.3, pz, 16, "plant");
    const leaf = std("leaf", { color: 0x2f6b3a, roughness: 0.7 });
    for (let k = 0; k < 7; k++) { const a = k / 7 * TAU; room.put(leaf, new THREE.SphereGeometry(0.22, 8, 6), px + Math.cos(a) * 0.15, 0.95 + (k % 3) * 0.18, pz + Math.sin(a) * 0.15, 0, 0, 0, "plant"); }
    addCollider(px - 0.3, px + 0.3, pz - 0.3, iz1, 1.2);
    // reception counter with a glowing front
    const cx = -13.4, cl = 3.6, cz2 = wz - 0.95;
    room.block(M.satinBlack(), cl, 1.0, 0.55, cx, 0, cz2, 0, "counter");
    room.block(M.white(), cl + 0.1, 0.06, 0.7, cx, 1.0, cz2 + 0.05, 0, "counter");
    room.box(pink, cl - 0.2, 0.02, 0.02, cx, 0.12, cz2 - 0.29, 0, "light");
    room.box(teal, cl - 0.2, 0.02, 0.02, cx, 0.92, cz2 - 0.29, 0, "light");
    const logo = screenMat("ayan-logo", 512, 96, (g, W, Hh) => {
      g.fillStyle = "#0e0c14"; g.fillRect(0, 0, W, Hh);
      g.font = "italic 900 56px 'Segoe UI', Arial, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
      g.shadowColor = "#ff3fd2"; g.shadowBlur = 16; g.fillStyle = "#ffd8f6"; g.fillText("AYAN AUTOS", W / 2, Hh / 2 + 2);
    }, 1.3);
    room.panel(logo, 2.6, 0.49, cx, 0.55, cz2 - 0.281, Math.PI, 0, "counter");
    room.box(M.satinBlack(), 0.5, 0.32, 0.03, cx + 1.1, 1.25, cz2 + 0.15, 0, "counter");
    for (const sx of [-0.8, 0.8]) {
      room.cyl(M.chrome(), 0.2, 0.22, 0.03, cx + sx, 0.015, cz2 - 0.85, 16, "stool");
      room.cyl(M.chrome(), 0.03, 0.03, 0.68, cx + sx, 0.35, cz2 - 0.85, 8, "stool");
      room.cyl(M.leatherBlack(), 0.2, 0.18, 0.08, cx + sx, 0.72, cz2 - 0.85, 16, "stool");
    }
    addCollider(cx - cl / 2, cx + cl / 2, cz2 - 0.35, iz1, 1.05);
    addCollider(cx - 1.05, cx + 1.05, cz2 - 1.1, cz2 - 0.6, 0.76);
  }
  return room.finish(scene);
}

/* =========================================================================================
   RACE HQ: a motorsport pit garage. Carbon and concrete walls, kerb-striped floor with numbered pit boxes,
   light trusses and a halo ring over the start pad, a timing video wall over the pit wall desk, tyre stacks,
   tool cabinets, a sim rig, a trophy cabinet with helmets, a lounge and a drinks fridge.
   ========================================================================================= */
// one parking spot cars come back to after a race (28-race-flow.js raceReturn)
const raceSpot = (x0, s) => [x0 + 7 + 6.5 * (s % 3), -121 + (6 * Math.floor(s / 3)) % 18];
export function buildRaceInterior(scene, addCollider0, o0) {
  // stage 27: laid out where Race HQ stood on the old map (x0 9, z0 -126), then moved to where it stands now
  const MX = o0.x0 - 9, MZ = o0.z0 + 126, o = { ...o0, x0: o0.x0 - MX, x1: o0.x1 - MX, z0: o0.z0 - MZ, z1: o0.z1 - MZ, rx: o0.rx - MX, rz: o0.rz - MZ };
  const addCollider = (a, b, c, d, ...r) => addCollider0(a + MX, b + MX, c + MZ, d + MZ, ...r);
  const { x0, x1, z0, z1, H, t, rx, rz, rr, laps = 3, sectors = 8 } = o;
  const ix0 = x0, ix1 = x1 - t, iz0 = z0 + t, iz1 = z1 - t;      // open to the west (door at x0)
  const fw = ix1 - ix0, fd = iz1 - iz0, xc = (ix0 + ix1) / 2, zc = (iz0 + iz1) / 2;
  const room = makeRoom("race", { x0: ix0, x1: ix1, z0: iz0, z1: iz1, H }, MX || MZ ? { dx: MX, dz: MZ } : null);
  const RED = 0xff2a3a, AMBER = 0xffc23a;
  const red = glow(RED, 2.4), amber = glow(AMBER, 2.2), warm = glow(0xfff1dc, 2.0), white = glow(0xf2f6ff, 2.2);
  const lamps = [];
  for (const z of [-119.5, -110.5]) for (let x = 13; x <= 33; x += 4) lamps.push([x, z]);
  const spots = [0, 1, 2, 3].map((s) => raceSpot(x0, s));
  const compound = [red, amber, white];   // tyre compound stripes

  /* ---- floor: sealed concrete, kerb band along the walls, numbered pit boxes, launch pad, start line ---- */
  paintedFloor(room, ix0, ix1, iz0, iz1, 1024, (g, X, Z, p, W, Hh) => {
    g.fillStyle = "#232328"; g.fillRect(0, 0, W, Hh);
    grain(g, W, Hh, 12, 23);
    for (let k = 0; k < 140; k++) { const x = Math.sin(k * 12.9898) * 0.5 + 0.5, y = Math.sin(k * 78.233) * 0.5 + 0.5; pool(g, x * W, y * Hh, (0.4 + (k % 5) * 0.3) * p, "rgba(0,0,0,A)", 0.06); }   // mottled concrete
    for (const [lx, lz] of lamps) pool(g, X(lx), Z(lz), 3.2 * p, "rgba(255,246,232,A)", 0.12);
    g.strokeStyle = "rgba(0,0,0,0.4)"; g.lineWidth = 2;
    for (let x = ix0 + 4; x < ix1; x += 4) { g.beginPath(); g.moveTo(X(x), 0); g.lineTo(X(x), Hh); g.stroke(); }
    for (let z = iz0 + 4; z < iz1; z += 4) { g.beginPath(); g.moveTo(0, Z(z)); g.lineTo(W, Z(z)); g.stroke(); }
    // red/white kerb band along the three walls
    const kerb = (x, y, w, h, horiz) => {
      const n = Math.ceil((horiz ? w : h) / (0.9 * p));
      for (let k = 0; k < n; k++) { g.fillStyle = k % 2 ? "#e9e9ee" : "#c8121e"; if (horiz) g.fillRect(x + k * 0.9 * p, y, 0.9 * p, h); else g.fillRect(x, y + k * 0.9 * p, w, 0.9 * p); }
    };
    kerb(X(ix0 + 1.0), Z(iz0 + 1.45), X(ix1 - 0.9) - X(ix0 + 1.0), 0.3 * p, true);
    kerb(X(ix0 + 1.0), Z(iz1 - 1.75), X(ix1 - 0.9) - X(ix0 + 1.0), 0.3 * p, true);
    kerb(X(ix1 - 2.85), Z(iz0 + 1.45), 0.3 * p, Z(iz1 - 1.45) - Z(iz0 + 1.45), false);
    // start line: chequered strip across the doorway
    for (let i = 0; i < Math.ceil(fd / 0.35); i++) for (let j = 0; j < 3; j++) { g.fillStyle = (i + j) % 2 ? "#f2f2f2" : "#111114"; g.fillRect(X(ix0 + 0.9 + j * 0.35), Z(iz0 + i * 0.35), 0.35 * p + 1, 0.35 * p + 1); }
    // pit lane lines from the door to the pad
    g.strokeStyle = "rgba(240,240,240,0.7)"; g.lineWidth = 0.12 * p;
    for (const dz of [-4.0, 4.0]) { g.beginPath(); g.moveTo(X(ix0 + 2.2), Z(rz + dz)); g.lineTo(X(rx - rr - 0.6), Z(rz + dz)); g.stroke(); }
    g.font = `900 ${0.9 * p}px 'Segoe UI', Arial, sans-serif`; g.fillStyle = "rgba(240,240,240,0.55)"; g.textAlign = "center"; g.textBaseline = "middle";
    g.save(); g.translate(X(ix0 + 4.0), Z(rz)); g.rotate(Math.PI / 2); g.fillText("PIT IN", 0, 0); g.restore();
    // numbered pit boxes where cars come back after a race
    spots.forEach(([sx, sz], k) => {
      if (Math.hypot(sx - rx, sz - rz) < rr + 3) return;
      g.strokeStyle = "rgba(255,210,77,0.75)"; g.lineWidth = 0.1 * p; g.strokeRect(X(sx - 2.7), Z(sz - 1.45), 5.4 * p, 2.9 * p);
      g.fillStyle = "rgba(255,210,77,0.8)"; g.font = `900 ${1.0 * p}px 'Segoe UI', Arial, sans-serif`;
      g.save(); g.translate(X(sx - 2.0), Z(sz)); g.rotate(Math.PI / 2); g.fillText(String(k + 1), 0, 0); g.restore();
      aoBox(g, X(sx - 2.1), Z(sz - 0.85), X(sx + 2.1), Z(sz + 0.85), 0.5 * p, 0.18);
    });
    // launch pad: dark disc with radial speed lines
    const cx = X(rx), cz = Z(rz);
    g.fillStyle = "#18181c"; g.beginPath(); g.arc(cx, cz, (rr + 0.9) * p, 0, TAU); g.fill();
    g.strokeStyle = "rgba(255,42,58,0.35)"; g.lineWidth = 0.05 * p;
    for (let k = 0; k < 48; k++) { const a = k / 48 * TAU; g.beginPath(); g.moveTo(cx + Math.cos(a) * (rr + 0.15) * p, cz + Math.sin(a) * (rr + 0.15) * p); g.lineTo(cx + Math.cos(a) * (rr + 0.8) * p, cz + Math.sin(a) * (rr + 0.8) * p); g.stroke(); }
    g.font = `italic 900 ${1.6 * p}px 'Segoe UI', Arial, sans-serif`; g.fillStyle = "rgba(255,255,255,0.08)";
    g.save(); g.translate(cx, cz); g.rotate(Math.PI / 2); g.fillText("RHQ", 0, 0); g.restore();
    // soft shadows
    aoEdge(g, W, 0, W, Hh, "x", -0.9 * p);
    aoEdge(g, 0, 0, W, Hh, "z", 0.9 * p); aoEdge(g, 0, Hh, W, Hh, "z", -0.9 * p);
    aoBox(g, X(ix1 - 1.2), Z(rz - 3.6), X(ix1), Z(rz + 3.6), 0.3 * p);
    aoBox(g, X(11), Z(iz0), X(27.6), Z(iz0 + 0.8), 0.3 * p);
    aoBox(g, X(11.4), Z(iz1 - 2.2), X(33.8), Z(iz1), 0.3 * p, 0.35);
  }, (g, X, Z, p) => {
    for (const [lx, lz] of lamps) pool(g, X(lx), Z(lz), 3 * p, "rgba(255,246,232,A)", 0.3);
    g.strokeStyle = "rgba(255,42,58,0.9)"; g.lineWidth = Math.max(1, 0.08 * p); g.beginPath(); g.arc(X(rx), Z(rz), (rr + 0.9) * p, 0, TAU); g.stroke();
    pool(g, X(ix1 - 0.3), Z(rz), 5 * p, "rgba(255,120,90,A)", 0.22);
    pool(g, X(rx), Z(rz), (rr + 1) * p, "rgba(255,60,60,A)", 0.12);
  }, { ei: 0.55, rough: 0.28, base: "#222" });

  /* ---- walls: carbon lower band, concrete above, LED lines ---- */
  const carbon = (() => {
    const S = 256, [c, g] = cnv(S, S);
    g.fillStyle = "#141417"; g.fillRect(0, 0, S, S);
    const q = 8;
    for (let y = 0; y < S; y += q) for (let x = 0; x < S; x += q) {
      const o = ((x / q + y / q) % 4) < 2;
      const gr = o ? g.createLinearGradient(x, y, x + q, y) : g.createLinearGradient(x, y, x, y + q);
      gr.addColorStop(0, "#1c1d22"); gr.addColorStop(0.5, "#2e3038"); gr.addColorStop(1, "#18191d");
      g.fillStyle = gr; g.fillRect(x + 0.5, y + 0.5, q - 1, q - 1);
    }
    g.fillStyle = "#08080a"; g.fillRect(0, 0, 3, S); g.fillRect(0, 0, S, 3);
    const m = indoor(new THREE.MeshStandardMaterial({ map: toTex(c, { repeat: true }), roughness: 0.28, metalness: 0.45, envMapIntensity: 0.6 }), 0.18);
    m.name = "int-wall-carbon"; return m;
  })();
  const concrete = claddingMat("race", 4, 2, "#3a3a40", "#2e2e34", "rgba(0,0,0,0.35)", (g, S, p) => {
    for (let k = 0; k < 60; k++) pool(g, (Math.sin(k * 3.1) * 0.5 + 0.5) * S, (Math.sin(k * 7.7) * 0.5 + 0.5) * S, 20 + (k % 4) * 14, "rgba(0,0,0,A)", 0.07);
    g.fillStyle = "rgba(0,0,0,0.45)"; for (const x of [0.5, 1.5, 2.5, 3.5]) for (const y of [0.6, 2.0, 3.4]) { g.beginPath(); g.arc(x * p, y * p, 4, 0, TAU); g.fill(); }
  });
  const LB = 2.6, UH = H - 0.06 - LB;
  room.panel(carbon, fd, LB, ix1 - 0.01, LB / 2, zc, -Math.PI / 2, 2.0, "clad");
  room.panel(carbon, fw, LB, xc, LB / 2, iz0 + 0.01, 0, 2.0, "clad");
  room.panel(carbon, fw, LB, xc, LB / 2, iz1 - 0.01, Math.PI, 2.0, "clad");
  room.panel(concrete, fd, UH, ix1 - 0.01, LB + UH / 2, zc, -Math.PI / 2, 4, "clad");
  room.panel(concrete, fw, UH, xc, LB + UH / 2, iz0 + 0.01, 0, 4, "clad");
  room.panel(concrete, fw, UH, xc, LB + UH / 2, iz1 - 0.01, Math.PI, 4, "clad");
  // door-side wall stubs (inside faces) get the same treatment
  for (const [za, zb] of [[iz0, z0 + 4.4], [z1 - 4.4, iz1]]) {
    room.panel(carbon, zb - za, LB, ix0 + 0.61, LB / 2, (za + zb) / 2, Math.PI / 2, 2.0, "clad");
    room.panel(concrete, zb - za, UH, ix0 + 0.61, LB + UH / 2, (za + zb) / 2, Math.PI / 2, 4, "clad");
  }
  room.box(M.brushed(), 0.04, 0.05, fd, ix1 - 0.03, LB, zc, 0, "trim");
  room.box(M.brushed(), fw, 0.05, 0.04, xc, LB, iz0 + 0.03, 0, "trim");
  room.box(M.brushed(), fw, 0.05, 0.04, xc, LB, iz1 - 0.03, 0, "trim");
  for (const [y, m] of [[0.14, red], [LB + 0.06, amber], [H - 0.35, warm]]) {
    room.box(m, 0.02, 0.025, fd - 0.2, ix1 - 0.05, y, zc, 0, "light");
    room.box(m, fw - 1.0, 0.025, 0.02, xc + 0.4, y, iz0 + 0.05, 0, "light");
    room.box(m, fw - 1.0, 0.025, 0.02, xc + 0.4, y, iz1 - 0.05, 0, "light");
  }
  // doorway portal: red lines on the lintel and the jambs
  room.box(red, 0.05, 0.04, z1 - z0 - 8.9, ix0 + 0.66, H - 1.45, zc, 0, "light");
  for (const z of [z0 + 4.45, z1 - 4.45]) room.box(red, 0.05, H - 1.5, 0.04, ix0 + 0.3, (H - 1.5) / 2, z, 0, "light");

  /* ---- side wall banners: diagonal race stripes ---- */
  const banner = screenMat("race-banner", 1024, 192, (g, W, Hh) => {
    g.fillStyle = "#121216"; g.fillRect(0, 0, W, Hh);
    const cols = ["#c8121e", "#f2f2f2", "#ffc23a"];
    for (let k = 0; k < 3; k++) { g.fillStyle = cols[k]; g.beginPath(); const x = 40 + k * 70; g.moveTo(x, Hh); g.lineTo(x + 90, 0); g.lineTo(x + 130, 0); g.lineTo(x + 40, Hh); g.closePath(); g.fill(); }
    g.font = "italic 900 70px 'Segoe UI', Arial, sans-serif"; g.fillStyle = "#f4f4f6"; g.textBaseline = "middle";
    g.fillText("STREET RACE SERIES", 330, Hh / 2 - 10);
    g.font = "700 22px 'Segoe UI', Arial, sans-serif"; g.fillStyle = "#ffc23a"; g.fillText("DRIFT DISTRICT RACEWAY  ·  DRIVE IN · STOP ON THE PAD · RACE", 334, Hh - 34);
    g.fillStyle = "#c8121e"; g.fillRect(0, Hh - 8, W, 8);
  }, 1.05);
  room.panel(banner, 12, 2.25, 20.5, 4.35, iz0 + 0.03, 0, 0, "banner");
  room.panel(banner, 12, 2.25, 20.5, 4.35, iz1 - 0.03, Math.PI, 0, "banner");

  /* ---- ceiling: dark deck, two light trusses, the halo ring over the start pad ---- */
  room.flat(M.matteBlack(), fw, fd, xc, H - 0.015, zc, true, 0, "ceiling");
  const ty = H - 0.8;
  for (const z of [-119.5, -110.5]) {
    const xa = ix0 + 1.5, xb = ix1 - 0.6, L = xb - xa, xm = (xa + xb) / 2;
    for (const [dy, dz] of [[0.25, -0.22], [0.25, 0.22], [-0.2, 0]]) room.cyl(M.gunmetal(), 0.035, 0.035, L, xm, ty + dy, z + dz, 8, "truss", 0, Math.PI / 2);
    for (let x = xa; x < xb - 0.01; x += 0.5) {
      for (const dz of [-0.22, 0.22]) room.put(M.gunmetal(), new THREE.CylinderGeometry(0.018, 0.018, 0.64, 6), x + 0.25, ty + 0.025, z + dz / 2, 0, 0, (Math.floor((x - xa) / 0.5) % 2 ? 1 : -1) * 0.66, "truss");
    }
    room.box(warm, L - 0.4, 0.04, 0.12, xm, ty - 0.26, z, 0, "ceiling-light");
    for (const x of [xa + 0.5, xm, xb - 0.5]) room.cyl(M.gunmetal(), 0.012, 0.012, H - ty - 0.3, x, (H + ty + 0.3) / 2, z, 6, "truss");
  }
  room.torus(red, rr, 0.07, rx, H - 1.25, rz, Math.PI / 2, 64, "ceiling-light");
  room.torus(white, rr - 0.22, 0.025, rx, H - 1.25, rz, Math.PI / 2, 64, "ceiling-light");
  room.torus(M.satinBlack(), rr + 0.12, 0.06, rx, H - 1.2, rz, Math.PI / 2, 64, "ceiling-light");
  for (let k = 0; k < 4; k++) { const a = Math.PI / 4 + k * Math.PI / 2; room.cyl(M.gunmetal(), 0.012, 0.012, 1.2, rx + Math.cos(a) * (rr + 0.1), H - 0.6, rz + Math.sin(a) * (rr + 0.1), 6, "truss"); }

  /* ---- back wall: timing video wall over the pit wall desk ---- */
  const vw = screenMat("race-video", 1024, 384, (g, W, Hh) => {
    const bg = g.createLinearGradient(0, 0, 0, Hh); bg.addColorStop(0, "#0d0b14"); bg.addColorStop(1, "#1a0a10");
    g.fillStyle = bg; g.fillRect(0, 0, W, Hh);
    // track map with coloured sectors
    const pts = [];
    for (let i = 0; i < 120; i++) { const a = i / 120 * TAU; const r = 120 + 34 * Math.sin(3 * a) + 18 * Math.cos(5 * a + 1); pts.push([230 + Math.cos(a) * r * 1.25, 196 + Math.sin(a) * r * 0.8]); }
    const sc = ["#ff2a3a", "#ffc23a", "#f2f2f2", "#2ee6d0"];
    g.lineWidth = 10; g.lineCap = "round"; g.lineJoin = "round";
    g.strokeStyle = "#2a2a33"; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.stroke();
    g.lineWidth = 4;
    for (let s = 0; s < sectors; s++) {
      g.strokeStyle = sc[s % sc.length]; g.shadowColor = g.strokeStyle; g.shadowBlur = 10; g.beginPath();
      for (let i = Math.floor(s * 120 / sectors); i <= Math.floor((s + 1) * 120 / sectors); i++) { const [x, y] = pts[i % 120]; i === Math.floor(s * 120 / sectors) ? g.moveTo(x, y) : g.lineTo(x, y); }
      g.stroke();
    }
    g.shadowBlur = 0; g.fillStyle = "#fff"; g.fillRect(pts[0][0] - 3, pts[0][1] - 14, 6, 28);
    // title + race info
    g.font = "italic 900 64px 'Segoe UI', Arial, sans-serif"; g.fillStyle = "#ffe2c2"; g.shadowColor = "#ff2a3a"; g.shadowBlur = 20;
    g.fillText("RACE HQ", 520, 88); g.shadowBlur = 0;
    g.font = "700 22px 'Segoe UI', Arial, sans-serif"; g.fillStyle = "#ffc23a";
    g.fillText(`STREET RACE  ·  ${laps} LAPS  ·  ${sectors} SECTORS`, 524, 124);
    // timing tower
    g.font = "700 20px 'Segoe UI', Arial, sans-serif";
    for (let k = 0; k < 4; k++) {
      const y = 160 + k * 44;
      g.fillStyle = k === 0 ? "#c8121e" : "rgba(255,255,255,0.08)"; rrect(g, 520, y, 460, 36, 6); g.fill();
      g.fillStyle = "#fff"; g.fillText(`P${k + 1}`, 534, y + 25);
      g.fillStyle = "#c9cdd6"; g.fillText(`PIT BOX ${k + 1}`, 590, y + 25);
      g.fillStyle = "#ffc23a"; g.fillText("--:--.--", 860, y + 25);
    }
    g.fillStyle = "#8b8f9a"; g.font = "600 16px 'Segoe UI', Arial, sans-serif"; g.fillText("STOP ON THE PAD TO OPEN A RACE  ·  FRIENDS JOIN FROM THE MAP", 520, 356);
  }, 1.3);
  {
    const sw = 11, sh = 4.0, sy = 3.75, sx = ix1 - 0.13;
    room.box(M.satinBlack(), 0.12, sh + 0.2, sw + 0.2, ix1 - 0.06, sy, rz, 0, "screen");
    room.panel(vw, sw, sh, sx, sy, rz, -Math.PI / 2, 0, "screen");
    room.box(red, 0.03, 0.03, sw + 0.4, sx - 0.01, sy - sh / 2 - 0.16, rz, 0, "light");
    // pit wall desk with timing monitors and two stools
    const dl = 7.2, dd = 0.75, dx = ix1 - dd / 2 - 0.05;
    room.block(M.satinBlack(), dd, 1.0, dl, dx, 0, rz, 0, "desk");
    room.block(M.brushed(), dd + 0.1, 0.05, dl + 0.1, dx - 0.05, 1.0, rz, 0, "desk");
    room.box(red, 0.02, 0.02, dl - 0.2, dx - dd / 2 - 0.01, 0.9, rz, 0, "light");
    const mon = screenMat("race-timing", 256, 144, (g, W, Hh) => {
      g.fillStyle = "#0b0a10"; g.fillRect(0, 0, W, Hh);
      g.font = "700 13px 'Segoe UI', Arial, sans-serif";
      for (let k = 0; k < 6; k++) { g.fillStyle = k % 2 ? "#15141c" : "#1d1b26"; g.fillRect(6, 8 + k * 20, W - 12, 18); g.fillStyle = ["#ff2a3a", "#ffc23a", "#f2f2f2"][k % 3]; g.fillText(`S${k + 1}`, 12, 22 + k * 20); g.fillStyle = "#c9cdd6"; g.fillText("––.–––", 60, 22 + k * 20); g.fillStyle = "#2ee6d0"; g.fillRect(150, 12 + k * 20, 20 + k * 11, 8); }
    }, 1.2);
    for (let k = 0; k < 5; k++) {
      const z = rz - 2.8 + k * 1.4;
      room.box(M.satinBlack(), 0.05, 0.5, 0.86, dx + 0.1, 1.38, z, 0, "desk");
      room.panel(mon, 0.8, 0.45, dx + 0.07, 1.38, z, -Math.PI / 2, 0, "desk");
      room.block(M.gunmetal(), 0.05, 0.13, 0.05, dx + 0.12, 1.05, z, 0, "desk");
    }
    for (const dz of [-1.4, 1.4]) {
      const sx2 = dx - dd / 2 - 0.55;
      room.cyl(M.chrome(), 0.22, 0.24, 0.03, sx2, 0.015, rz + dz, 16, "stool");
      room.cyl(M.chrome(), 0.03, 0.03, 0.72, sx2, 0.37, rz + dz, 8, "stool");
      room.cyl(std("seatRed", { color: 0x9e101a, roughness: 0.5 }), 0.21, 0.19, 0.09, sx2, 0.76, rz + dz, 16, "stool");
    }
    addCollider(ix1 - dd - 0.1, ix1, rz - dl / 2, rz + dl / 2, 1.05);
    addCollider(dx - dd / 2 - 0.8, dx - dd / 2 - 0.3, rz - 1.65, rz + 1.65, 0.8);
  }

  /* ---- south wall: tyre stacks on trolleys, tool cabinets with a pegboard, charge column ---- */
  {
    const wz = iz0 + 0.04;
    const tg = tyreGeo(0.33, 0.27, false);
    for (let k = 0; k < 5; k++) {
      const x = 11.6 + k * 0.85, z = wz + 0.45;
      room.block(M.gunmetal(), 0.78, 0.06, 0.78, x, 0.08, z, 0, "tyres");
      for (const [cx, cz] of [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]]) room.cyl(M.rubber(), 0.04, 0.04, 0.06, x + cx, 0.04, z + cz, 8, "tyres");
      const n = 3 + (k % 2);
      for (let s = 0; s < n; s++) {
        room.geo(M.rubber(), tg.clone(), x, 0.14 + 0.135 + s * 0.275, z, 0, "tyres");
        room.torus(compound[k % 3], 0.26, 0.012, x, 0.14 + 0.275 * (s + 1) + 0.002, z, Math.PI / 2, 24, "tyres");
      }
      room.cyl(std("blanket", { color: 0x8a1018, roughness: 0.85 }), 0.345, 0.345, 0.04, x, 0.14 + 0.275 * n + 0.02, z, 18, "tyres");
    }
    addCollider(11.1, 15.7, wz, wz + 0.9, 1.3);
    const cab = std("candyRed", { color: 0xa5121c, metalness: 0.55, roughness: 0.28, envMapIntensity: 0.8 });
    for (let k = 0; k < 3; k++) toolCabinet(room, 17.6 + k * 2.0, wz + 0.62, 0, 1.94, 0.95, cab, red);
    addCollider(16.6, 22.6, wz, wz + 0.68, 1.05);
    room.panel(pegboardMat(), 6, 1.4, 19.6, 2.0, wz + 0.01, 0, 0, "toolwall");
    room.box(M.gunmetal(), 6, 0.06, 0.22, 19.6, 2.78, wz + 0.11, 0, "toolwall");
    room.box(warm, 5.9, 0.02, 0.03, 19.6, 2.74, wz + 0.2, 0, "light");
    // charge column
    const nx = 25.2, nz = wz + 0.5;
    room.cyl(M.satinBlack(), 0.34, 0.38, 2.2, nx, 1.1, nz, 24, "station");
    for (const y of [0.55, 1.15, 1.75]) room.torus(red, 0.362, 0.018, nx, y, nz, Math.PI / 2, 32, "station");
    room.cyl(amber, 0.3, 0.3, 0.02, nx, 2.21, nz, 24, "station");
    addCollider(nx - 0.42, nx + 0.42, wz, nz + 0.42, 2.2);
    // a spare front wing on wall brackets
    room.box(M.satinBlack(), 2.2, 0.05, 0.45, 30.5, 1.7, wz + 0.3, 0, "wing");
    for (const s of [-1, 1]) room.box(cab, 0.05, 0.35, 0.5, 30.5 + s * 1.1, 1.78, wz + 0.3, 0, "wing");
    for (const s of [-0.6, 0.6]) room.box(M.gunmetal(), 0.05, 0.05, 0.3, 30.5 + s, 1.65, wz + 0.15, 0, "wing");
  }

  /* ---- north wall: sim rig, trophy cabinet + helmets, lounge, drinks fridge ---- */
  {
    const wz = iz1 - 0.04;
    // sim rig: frame, seat, wheel, three screens on the wall side
    const sx = 13.0, sz = wz - 1.15;
    room.block(M.gunmetal(), 0.9, 0.08, 1.6, sx, 0, sz, 0, "sim");
    room.block(std("seatRed", { color: 0x9e101a, roughness: 0.5 }), 0.55, 0.12, 0.55, sx, 0.32, sz - 0.35, 0, "sim");
    room.put(std("seatRed", { color: 0x9e101a, roughness: 0.5 }), new THREE.BoxGeometry(0.55, 0.75, 0.12), sx, 0.75, sz - 0.62, -0.25, 0, 0, "sim");
    room.block(M.gunmetal(), 0.08, 0.32, 0.08, sx, 0.08, sz - 0.35, 0, "sim");
    room.block(M.gunmetal(), 0.08, 0.6, 0.08, sx, 0.08, sz + 0.3, 0, "sim");
    room.torus(M.satinBlack(), 0.16, 0.02, sx, 0.78, sz + 0.22, 0, 24, "sim");
    const sim = screenMat("race-sim", 512, 160, (g, W, Hh) => {
      const sky = g.createLinearGradient(0, 0, 0, Hh); sky.addColorStop(0, "#1b2240"); sky.addColorStop(0.55, "#ff6a4a"); sky.addColorStop(0.56, "#2a2a30"); sky.addColorStop(1, "#141418");
      g.fillStyle = sky; g.fillRect(0, 0, W, Hh);
      g.fillStyle = "#3a3a44"; g.beginPath(); g.moveTo(W * 0.42, Hh * 0.56); g.lineTo(W * 0.58, Hh * 0.56); g.lineTo(W * 0.95, Hh); g.lineTo(W * 0.05, Hh); g.closePath(); g.fill();
      g.strokeStyle = "#f2f2f2"; g.setLineDash([12, 10]); g.lineWidth = 3; g.beginPath(); g.moveTo(W / 2, Hh * 0.58); g.lineTo(W / 2, Hh); g.stroke(); g.setLineDash([]);
      g.fillStyle = "#ffc23a"; g.font = "700 16px 'Segoe UI', Arial, sans-serif"; g.fillText("LAP 2/3   1:12.48", 12, 22);
    }, 1.2);
    for (const k of [-1, 0, 1]) {
      const ang = k * 0.45, cxs = sx + Math.sin(ang) * 0.0 + k * 0.62, czs = wz - 0.32 + Math.abs(k) * 0.1;
      room.box(M.satinBlack(), 0.66, 0.4, 0.04, cxs, 1.15, czs, -k * 0.45, "sim");
      room.panel(sim, 0.62, 0.36, cxs - Math.sin(k * 0.45) * 0.025, 1.15, czs - Math.cos(k * 0.45) * 0.025, Math.PI - k * 0.45, 0, "sim");
    }
    room.block(M.gunmetal(), 0.06, 0.95, 0.06, sx, 0, wz - 0.3, 0, "sim");
    addCollider(sx - 0.95, sx + 0.95, sz - 0.85, wz, 1.3);
    // trophy cabinet: glass box with lit shelves, gold cups
    const tx = 17.6, tw = 3.2, td = 0.5, tz = wz - td / 2;
    room.block(M.satinBlack(), tw + 0.1, 0.12, td + 0.05, tx, 0, tz, 0, "trophy");
    room.block(M.satinBlack(), tw + 0.1, 0.08, td + 0.05, tx, 2.3, tz, 0, "trophy");
    room.panel(glow(0xfff1dc, 1.1), tw, 2.15, tx, 1.2, wz - 0.01, Math.PI, 0, "trophy");
    const gold = std("gold", { color: 0xd4a537, metalness: 1, roughness: 0.25, envMapIntensity: 0.9 });
    for (const y of [0.12, 0.85, 1.55]) {
      room.block(M.glass(), tw, 0.02, td - 0.04, tx, y, tz, 0, "trophy");
      for (let k = 0; k < 4; k++) {
        const cx = tx - tw / 2 + 0.4 + k * 0.8, hh = 0.32 + ((k + y * 3) % 3) * 0.07;
        room.cyl(M.matteBlack(), 0.08, 0.1, 0.08, cx, y + 0.06, tz, 12, "trophy");
        room.cyl(gold, 0.025, 0.03, hh * 0.4, cx, y + 0.1 + hh * 0.2, tz, 8, "trophy");
        room.cyl(gold, 0.12, 0.05, hh * 0.5, cx, y + 0.1 + hh * 0.4 + hh * 0.25, tz, 16, "trophy");
      }
    }
    room.block(M.glass(), tw, 2.18, 0.02, tx, 0.12, wz - td, 0, "trophy");
    addCollider(tx - tw / 2 - 0.05, tx + tw / 2 + 0.05, wz - td - 0.05, wz, 2.4);
    // two helmets on plinths
    const shell = [std("helmA", { color: 0xe8e8ee, metalness: 0.2, roughness: 0.18, envMapIntensity: 0.9 }), std("helmB", { color: 0xc8121e, metalness: 0.3, roughness: 0.16, envMapIntensity: 0.9 })];
    [20.2, 21.1].forEach((hx, k) => {
      room.block(M.satinBlack(), 0.45, 1.05, 0.45, hx, 0, wz - 0.4, 0, "helmet");
      room.box(white, 0.4, 0.015, 0.015, hx, 1.03, wz - 0.62, 0, "light");
      room.put(shell[k], new THREE.SphereGeometry(0.17, 18, 12), hx, 1.24, wz - 0.4, 0, 0, 0, "helmet");
      room.put(M.glass(), new THREE.SphereGeometry(0.172, 16, 8, -0.9, 1.8, 1.25, 0.55), hx, 1.24, wz - 0.4, 0, Math.PI, 0, "helmet");
      room.box(compound[k], 0.02, 0.02, 0.36, hx, 1.33, wz - 0.4, 0, "helmet");
    });
    addCollider(19.9, 21.4, wz - 0.65, wz, 1.4);
    // lounge: sofa facing the room, low table
    const lx = 25.5, lz = wz - 0.48;
    room.block(M.leatherBlack(), 3.2, 0.42, 0.85, lx, 0.08, lz, 0, "sofa");
    room.block(M.leatherBlack(), 3.2, 0.5, 0.18, lx, 0.4, lz + 0.33, 0, "sofa");
    for (const s of [-1, 1]) room.block(M.leatherBlack(), 0.18, 0.62, 0.85, lx + s * 1.61, 0.08, lz, 0, "sofa");
    room.block(M.gunmetal(), 3.2, 0.08, 0.8, lx, 0, lz, 0, "sofa");
    room.box(red, 3.1, 0.015, 0.015, lx, 0.07, lz - 0.43, 0, "light");
    room.block(M.glass(), 1.4, 0.03, 0.5, lx, 0.4, lz - 0.88, 0, "table");
    room.block(M.chrome(), 1.3, 0.38, 0.04, lx, 0.02, lz - 0.88, 0, "table");
    addCollider(lx - 1.75, lx + 1.75, lz - 1.13, wz, 0.8);
    // drinks fridge: glass door, lit shelves of cans
    const fx = 31.6, fz = wz - 0.38;
    room.block(M.satinBlack(), 0.9, 2.0, 0.72, fx, 0, fz, 0, "fridge");
    const cans = screenMat("race-fridge", 128, 256, (g, W, Hh) => {
      g.fillStyle = "#dfe8f2"; g.fillRect(0, 0, W, Hh);
      const cc = ["#c8121e", "#2ee6d0", "#ffc23a", "#3a7bff", "#f2f2f2"];
      for (let r = 0; r < 5; r++) { g.fillStyle = "#9aa3ad"; g.fillRect(0, 44 + r * 48, W, 4); for (let k = 0; k < 6; k++) { g.fillStyle = cc[(r + k) % cc.length]; rrect(g, 6 + k * 20, 12 + r * 48, 14, 30, 3); g.fill(); } }
    }, 1.0);
    room.panel(cans, 0.78, 1.8, fx, 1.05, fz - 0.37, Math.PI, 0, "fridge");
    room.box(M.chrome(), 0.03, 0.8, 0.04, fx + 0.34, 1.1, fz - 0.4, 0, "fridge");
    addCollider(fx - 0.45, fx + 0.45, fz - 0.42, wz, 2.0);
  }
  return room.finish(scene);
}

/* =========================================================================================
   SYDNEY SWEENEY JEANS (was FEEL BLONDE, then SYDNEY SWEENEY JEANS): a luxe, futuristic salon-boutique. White marble floor with a gold-ringed changing spot,
   fluted panels under blush plaster, halo pendants, a neon brand arch, two styling stations with ring-light
   mirrors and salon chairs, chrome rails of clothes, wig heads and folded stacks on lit shelves, mannequins,
   a reception podium, a lounge pouf and plants.
   ========================================================================================= */
export function buildBlondeInterior(scene, addCollider, o) {
  const { x0, x1, z0, z1, H, t, rx, rz, door, rails } = o;
  const ix0 = x0 + t, ix1 = x1 - t, iz0 = z0 + t, iz1 = z1 - t;
  const fw = ix1 - ix0, fd = iz1 - iz0, xc = (ix0 + ix1) / 2, zc = (iz0 + iz1) / 2;
  const room = makeRoom("blonde", { x0: ix0, x1: ix1, z0: iz0, z1: iz1, H });
  const LIL = 0xe7a8ff, PINK = 0xff7ad9;
  const lil = glow(LIL, 2.0), pink = glow(PINK, 2.2), warm = glow(0xfff0dc, 2.0), soft = glow(0xfff3ea, 1.25);
  const gold = std("gold", { color: 0xd4a537, metalness: 1, roughness: 0.25, envMapIntensity: 0.9 });
  const halos = [[xc - 5, zc + 0.5], [xc + 5, zc + 0.5]];

  /* ---- floor: white marble tiles, gold inlay rings around the changing spot ---- */
  paintedFloor(room, ix0, ix1, iz0, iz1, 1024, (g, X, Z, p, W, Hh) => {
    g.fillStyle = "#ece8e3"; g.fillRect(0, 0, W, Hh);
    // marble veins: long soft wandering strokes
    const R = (k) => Math.sin(k * 12.9898) * 0.5 + 0.5;
    for (let k = 0; k < 22; k++) {
      let x = R(k) * W, y = R(k + 50) * Hh, a = 0.6 + (R(k + 99) - 0.5) * 0.8;      // veins run mostly one way, like a cut slab
      g.strokeStyle = `rgba(${128 + (k % 3) * 18},${122 + (k % 3) * 16},${132 + (k % 3) * 14},${0.07 + R(k + 7) * 0.12})`;
      g.lineWidth = 0.5 + R(k + 3) * 1.6; g.beginPath(); g.moveTo(x, y);
      for (let s = 0; s < 70; s++) { a += (R(k * 70 + s) - 0.5) * 0.22; x += Math.cos(a) * 14; y += Math.sin(a) * 14; g.lineTo(x, y); }
      g.stroke();
    }
    grain(g, W, Hh, 5, 41);
    for (const [lx, lz] of halos) pool(g, X(lx), Z(lz), 3.4 * p, "rgba(255,236,214,A)", 0.16);
    pool(g, X(rx), Z(rz), 2.6 * p, "rgba(255,206,236,A)", 0.18);
    // tile joints
    g.strokeStyle = "rgba(150,140,140,0.35)"; g.lineWidth = 1.5;
    for (let x = ix0 + 1.2; x < ix1; x += 1.2) { g.beginPath(); g.moveTo(X(x), 0); g.lineTo(X(x), Hh); g.stroke(); }
    for (let z = iz0 + 1.2; z < iz1; z += 1.2) { g.beginPath(); g.moveTo(0, Z(z)); g.lineTo(W, Z(z)); g.stroke(); }
    // changing spot: pale disc + gold rings
    const cx = X(rx), cz = Z(rz);
    g.fillStyle = "rgba(246,214,236,0.85)"; g.beginPath(); g.arc(cx, cz, 2.0 * p, 0, TAU); g.fill();
    g.strokeStyle = "#c9a04a"; g.lineWidth = 0.06 * p; g.beginPath(); g.arc(cx, cz, 2.0 * p, 0, TAU); g.stroke();
    g.lineWidth = 0.03 * p; g.beginPath(); g.arc(cx, cz, 2.6 * p, 0, TAU); g.stroke();
    // entry runner from the door
    g.fillStyle = "rgba(226,170,200,0.35)"; g.fillRect(X(rx - door / 2 + 0.4), Z(rz + 2.8), (door - 0.8) * p, Z(iz1) - Z(rz + 2.8));
    g.strokeStyle = "#c9a04a"; g.lineWidth = 0.03 * p; g.strokeRect(X(rx - door / 2 + 0.4), Z(rz + 2.8), (door - 0.8) * p, Z(iz1) - Z(rz + 2.8));
    // soft shadows
    aoEdge(g, 0, 0, W, Hh, "x", 0.7 * p, 0.25); aoEdge(g, W, 0, W, Hh, "x", -0.7 * p, 0.25);
    aoEdge(g, 0, 0, W, Hh, "z", 0.7 * p, 0.25); aoEdge(g, 0, Hh, W, Hh, "z", -0.7 * p, 0.25);
    for (const r of rails) aoBox(g, X(r.x - 0.45), Z(r.z0), X(r.x + 0.45), Z(r.z1), 0.3 * p, 0.2);
  }, (g, X, Z, p) => {
    for (const [lx, lz] of halos) pool(g, X(lx), Z(lz), 3.2 * p, "rgba(255,236,214,A)", 0.35);
    g.strokeStyle = "rgba(255,170,230,0.9)"; g.lineWidth = Math.max(1, 0.05 * p); g.beginPath(); g.arc(X(rx), Z(rz), 2.6 * p, 0, TAU); g.stroke();
    pool(g, X(rx), Z(rz), 2.2 * p, "rgba(255,190,235,A)", 0.3);
  }, { ei: 0.4, rough: 0.14, metal: 0.05, env: 0.6, base: "#5a5552" });

  /* ---- walls: fluted panels under blush plaster, gold trim, lilac cove light ---- */
  const fluted = (() => {
    const S = 256, [c, g] = cnv(S, S), n = 8, w = S / n;
    for (let k = 0; k < n; k++) {
      const gr = g.createLinearGradient(k * w, 0, (k + 1) * w, 0);
      gr.addColorStop(0, "#d9d3d8"); gr.addColorStop(0.3, "#f7f4f6"); gr.addColorStop(0.7, "#efeaee"); gr.addColorStop(1, "#cfc8ce");
      g.fillStyle = gr; g.fillRect(k * w, 0, w, S);
    }
    const m = indoor(new THREE.MeshStandardMaterial({ map: toTex(c, { repeat: true }), roughness: 0.45, envMapIntensity: 0.4 }), 0.22);
    m.name = "int-wall-fluted"; return m;
  })();
  const plaster = claddingMat("blonde", 3, 3, "#f0dde9", "#e7d2e0", "rgba(0,0,0,0)", (g, S) => {
    for (let k = 0; k < 50; k++) pool(g, (Math.sin(k * 5.3) * 0.5 + 0.5) * S, (Math.sin(k * 2.9) * 0.5 + 0.5) * S, 30 + (k % 5) * 10, "rgba(255,255,255,A)", 0.06);
  });
  plaster.roughness = 0.8; plaster.metalness = 0; plaster.emissive.setScalar(0.24);
  const LB = 1.2, UH = H - 0.06 - LB, dl = rx - door / 2, dr = rx + door / 2;
  const wallRun = (w, x, z, ry) => {
    room.panel(fluted, w, LB, x, LB / 2, z, ry, 0.6, "clad");
    room.panel(plaster, w, UH, x, LB + UH / 2, z, ry, 3, "clad");
  };
  wallRun(fw, xc, iz0 + 0.01, 0);
  wallRun(fd, ix0 + 0.01, zc, Math.PI / 2);
  wallRun(fd, ix1 - 0.01, zc, -Math.PI / 2);
  wallRun(dl - ix0, (ix0 + dl) / 2, iz1 - 0.01, Math.PI);
  wallRun(ix1 - dr, (dr + ix1) / 2, iz1 - 0.01, Math.PI);
  room.box(gold, fw, 0.04, 0.03, xc, LB, iz0 + 0.03, 0, "trim");
  room.box(gold, 0.03, 0.04, fd, ix0 + 0.03, LB, zc, 0, "trim");
  room.box(gold, 0.03, 0.04, fd, ix1 - 0.03, LB, zc, 0, "trim");
  room.box(gold, dl - ix0, 0.04, 0.03, (ix0 + dl) / 2, LB, iz1 - 0.03, 0, "trim");
  room.box(gold, ix1 - dr, 0.04, 0.03, (dr + ix1) / 2, LB, iz1 - 0.03, 0, "trim");
  for (const y of [H - 0.3]) {
    room.box(lil, fw - 0.2, 0.025, 0.02, xc, y, iz0 + 0.05, 0, "light");
    room.box(lil, 0.02, 0.025, fd - 0.2, ix0 + 0.05, y, zc, 0, "light");
    room.box(lil, 0.02, 0.025, fd - 0.2, ix1 - 0.05, y, zc, 0, "light");
  }
  // doorway: gold frame and a pink glow line under the lintel
  room.box(gold, door + 0.1, 0.06, 0.06, rx, H - 1.16, iz1 - 0.03, 0, "trim");
  for (const x of [dl - 0.03, dr + 0.03]) room.box(gold, 0.06, H - 1.19, 0.06, x, (H - 1.19) / 2, iz1 - 0.03, 0, "trim");
  room.box(pink, door - 0.2, 0.02, 0.02, rx, H - 1.2, iz1 - 0.04, 0, "light");

  /* ---- ceiling: soft white, two halo pendants, a big pink halo over the changing spot ---- */
  room.flat(std("ceilWhite", { color: 0xf3eef2, roughness: 0.9, emissive: 0x4a464a }), fw, fd, xc, H - 0.015, zc, true, 0, "ceiling");
  for (const [hx, hz] of halos) {
    room.torus(gold, 0.85, 0.045, hx, H - 1.0, hz, Math.PI / 2, 48, "ceiling-light");
    room.torus(warm, 0.8, 0.03, hx, H - 1.03, hz, Math.PI / 2, 48, "ceiling-light");
    for (let k = 0; k < 3; k++) { const a = k / 3 * TAU; room.cyl(gold, 0.008, 0.008, 0.98, hx + Math.cos(a) * 0.85, H - 0.5, hz + Math.sin(a) * 0.85, 6, "ceiling-light"); }
  }
  room.torus(gold, 1.95, 0.05, rx, H - 0.7, rz, Math.PI / 2, 64, "ceiling-light");
  room.torus(pink, 1.88, 0.03, rx, H - 0.73, rz, Math.PI / 2, 64, "ceiling-light");
  for (let k = 0; k < 4; k++) { const a = Math.PI / 4 + k * Math.PI / 2; room.cyl(gold, 0.008, 0.008, 0.68, rx + Math.cos(a) * 1.95, H - 0.35, rz + Math.sin(a) * 1.95, 6, "ceiling-light"); }

  /* ---- back wall: neon brand arch between two styling stations ---- */
  const arch = screenMat("blonde-arch", 512, 384, (g, W, Hh) => {
    const bg = g.createLinearGradient(0, 0, 0, Hh); bg.addColorStop(0, "#2a1230"); bg.addColorStop(1, "#160a1c");
    g.fillStyle = bg; g.fillRect(0, 0, W, Hh);
    g.strokeStyle = "#ffb3f0"; g.lineWidth = 7; g.shadowColor = "#ff4fd8"; g.shadowBlur = 22;
    g.beginPath(); g.moveTo(96, Hh - 20); g.lineTo(96, 190); g.arc(W / 2, 190, W / 2 - 96, Math.PI, 0); g.lineTo(W - 96, Hh - 20); g.stroke();
    g.font = "italic 900 44px 'Segoe UI', Arial, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = "#fbe8ff";
    // the name in up to three lines inside the arch (STYLE_NAME in 01-city-layout.js)
    const words = STYLE_NAME.split(" "), y0 = 228 - (words.length - 1) * 25;
    words.forEach((w, k) => g.fillText(w, W / 2, y0 + k * 50, W - 220));
    g.shadowBlur = 0; g.font = "600 18px 'Segoe UI', Arial, sans-serif"; g.fillStyle = "#e7a8ff"; g.fillText("HAIR · STYLE · LOOKS", W / 2, 318);
  }, 1.2);
  room.box(gold, 4.1, 3.2, 0.06, rx, 2.25, iz0 + 0.04, 0, "brand");
  room.panel(arch, 4.0, 3.0, rx, 2.25, iz0 + 0.08, 0, 0, "brand");
  const leather = std("blushLeather", { color: 0xe9b7cf, roughness: 0.42, envMapIntensity: 0.5 });
  const prod = palette("products", [0xff7ad9, 0xffffff, 0xd4a537, 0x2a2a30, 0xb48cff, 0x7fe9dc, 0xf6d2ff, 0xc23b3b]);
  for (const sx of [-1, 1]) {
    const mx = rx + sx * 5.5, wz = iz0 + 0.04;
    // ring-light mirror
    room.cyl(M.chrome(), 0.62, 0.62, 0.03, mx, 1.95, wz + 0.04, 40, "station", Math.PI / 2);
    room.torus(warm, 0.66, 0.035, mx, 1.95, wz + 0.07, 0, 48, "station");
    room.torus(gold, 0.7, 0.025, mx, 1.95, wz + 0.05, 0, 48, "station");
    // vanity shelf with products
    room.block(M.white(), 1.5, 0.05, 0.42, mx, 0.86, wz + 0.21, 0, "station");
    room.block(gold, 0.04, 0.86, 0.04, mx - 0.7, 0, wz + 0.38, 0, "station");
    room.block(gold, 0.04, 0.86, 0.04, mx + 0.7, 0, wz + 0.38, 0, "station");
    for (let k = 0; k < 6; k++) {
      const px = mx - 0.6 + k * 0.24, h = 0.12 + (k % 3) * 0.05;
      room.geo(prod, palUV(new THREE.CylinderGeometry(0.035, 0.04, h, 10), prod, k + (sx > 0 ? 3 : 0)), px, 0.885 + h / 2, wz + 0.22, 0, "station");
      room.geo(prod, palUV(new THREE.CylinderGeometry(0.015, 0.02, 0.04, 8), prod, 3), px, 0.885 + h + 0.02, wz + 0.22, 0, "station");
    }
    // salon chair facing the mirror (its back to the room)
    const cz = wz + 1.25;
    room.cyl(M.chrome(), 0.32, 0.34, 0.04, mx, 0.02, cz, 24, "chair");
    room.cyl(M.chrome(), 0.06, 0.07, 0.42, mx, 0.25, cz, 12, "chair");
    room.block(leather, 0.6, 0.14, 0.58, mx, 0.46, cz, 0, "chair");
    room.put(leather, new THREE.BoxGeometry(0.58, 0.68, 0.12), mx, 0.92, cz + 0.3, 0.12, 0, 0, "chair");
    for (const s of [-1, 1]) { room.block(leather, 0.08, 0.06, 0.45, mx + s * 0.33, 0.68, cz + 0.02, 0, "chair"); room.block(M.chrome(), 0.03, 0.12, 0.03, mx + s * 0.33, 0.56, cz + 0.1, 0, "chair"); }
    room.block(M.chrome(), 0.4, 0.03, 0.12, mx, 0.18, cz - 0.42, 0, "chair");
    addCollider(mx - 0.75, mx + 0.75, iz0, cz + 0.45, 1.3);
  }

  /* ---- side walls: chrome rails of clothes, lit shelves with wig heads (west) and folded stacks (east) ---- */
  const cloth = palette("cloth", [0xc23b3b, 0x2f5fa8, 0xe8e2d6, 0x2e2f36, 0x3d7a4f, 0xd9a03a, 0x7a4fa8, 0xff4fd8, 0xf2efe9, 0x8fa6b8]);
  for (const [ri, r] of rails.entries()) {
    const wx = r.x < xc ? ix0 : ix1, s = r.x < xc ? 1 : -1, L = r.z1 - r.z0, zm = (r.z0 + r.z1) / 2;
    room.cyl(M.chrome(), 0.022, 0.022, L, r.x, 1.82, zm, 10, "rail", Math.PI / 2);
    for (const z of [r.z0 + 0.05, r.z1 - 0.05]) { room.block(M.chrome(), 0.04, 1.82, 0.04, r.x, 0, z, 0, "rail"); room.block(M.chrome(), 0.5, 0.03, 0.04, r.x, 0, z, 0, "rail"); }
    const n = Math.floor((L - 0.5) / 0.3);
    for (let k = 0; k < n; k++) {
      const z = r.z0 + 0.35 + k * 0.3, ci = (k * 3 + ri * 5) % 10, kind = k % 3;
      room.put(M.chrome(), new THREE.TorusGeometry(0.035, 0.006, 4, 10, Math.PI * 1.4), r.x, 1.85, z, 0, Math.PI / 2, 0, "garment");
      room.box(M.brushed(), 0.42, 0.015, 0.015, r.x, 1.76, z, 0, "garment");
      const len = kind === 2 ? 0.9 : 0.66, wid = kind === 1 ? 0.5 : 0.44;
      room.geo(cloth, palUV(new THREE.BoxGeometry(wid, len, 0.05), cloth, ci), r.x, 1.74 - len / 2, z, 0, "garment");
      if (kind !== 2) for (const sx of [-1, 1]) room.put(cloth, palUV(new THREE.BoxGeometry(0.14, 0.24, 0.045), cloth, ci), r.x + sx * (wid / 2 + 0.03), 1.6, z, 0, 0, sx * 0.25, "garment");
    }
    addCollider(r.x - 0.35, r.x + 0.35, r.z0, r.z1, 2);
    // shelves above the rail with a lit back panel
    room.panel(soft, L - 0.4, 1.2, wx + s * 0.02, 2.95, zm, s > 0 ? Math.PI / 2 : -Math.PI / 2, 0, "shelf");
    for (const y of [2.4, 3.2]) room.block(M.white(), 0.34, 0.04, L - 0.4, wx + s * 0.19, y, zm, 0, "shelf");
    if (s > 0) {
      // wig heads: the hair colours of the studio
      const skin = std("mannequinSkin", { color: 0xe9dfd8, roughness: 0.5 });
      const hair = palette("hair", [0xf3d27a, 0xf4ecd8, 0xff8ad8, 0x1d1a1c, 0x8a3b1e, 0xb48cff, 0xe7c48f, 0x5a3a26]);
      for (const [row, y] of [[0, 2.44], [1, 3.24]]) {
        for (let k = 0; k < 5; k++) {
          const z = r.z0 + 1.0 + k * ((L - 2) / 4), hx = wx + 0.19, i = k + row * 3;
          room.cyl(skin, 0.035, 0.05, 0.12, hx, y + 0.06, z, 10, "wig");
          room.put(skin, new THREE.SphereGeometry(0.1, 14, 10).scale(0.85, 1.12, 0.9), hx, y + 0.24, z, 0, 0, 0, "wig");
          const hg = palUV(new THREE.SphereGeometry(0.118, 14, 10, 0, TAU, 0, 1.75).scale(0.95, 1.0 + (i % 3) * 0.12, 1.0), hair, i);
          room.geo(hair, hg, hx - 0.012, y + 0.27, z, 0, "wig");
          if (i % 2 === 0) room.geo(hair, palUV(new THREE.BoxGeometry(0.1, 0.22 + (i % 3) * 0.06, 0.2), hair, i), hx - 0.06, y + 0.13, z, 0, "wig");
        }
      }
    } else {
      // folded stacks
      for (const y of [2.44, 3.24]) for (let k = 0; k < 7; k++) {
        const z = r.z0 + 0.7 + k * ((L - 1.4) / 6), n2 = 3 + (k % 3);
        for (let j = 0; j < n2; j++) room.geo(cloth, palUV(new THREE.BoxGeometry(0.28, 0.055, 0.34), cloth, (k * 2 + j + (y > 3 ? 5 : 0)) % 10), wx - 0.19, y + 0.03 + j * 0.06, z, (j % 2) * 0.05, "stack");
      }
    }
    room.box(lil, 0.02, 0.02, L - 0.5, wx + s * 0.35, 2.38, zm, 0, "light");
  }

  /* ---- mannequins on lit plinths ---- */
  const body = std("mannequin", { color: 0xf1ece8, roughness: 0.35, envMapIntensity: 0.6 });
  for (const [k, mx] of [rx - 4.8, rx + 4.8].entries()) {
    const mz = rz + 3.8;
    room.cyl(M.white(), 0.45, 0.48, 0.14, mx, 0.07, mz, 32, "mannequin");
    room.torus(pink, 0.475, 0.012, mx, 0.07, mz, Math.PI / 2, 40, "mannequin");
    for (const sx of [-1, 1]) room.cyl(body, 0.065, 0.05, 0.85, mx + sx * 0.1, 0.57, mz, 12, "mannequin");
    room.geo(cloth, palUV(new THREE.CylinderGeometry(0.2, 0.17, 0.3, 16), cloth, 3), mx, 1.09, mz, 0, "mannequin");
    room.geo(cloth, palUV(new THREE.CylinderGeometry(0.22, 0.2, 0.62, 18), cloth, k ? 7 : 1), mx, 1.48, mz, 0, "mannequin");
    room.geo(cloth, palUV(new THREE.SphereGeometry(0.22, 16, 8, 0, TAU, 0, Math.PI / 2).scale(1.2, 0.45, 0.8), cloth, k ? 7 : 1), mx, 1.78, mz, 0, "mannequin");
    for (const sx of [-1, 1]) room.put(cloth, palUV(new THREE.CylinderGeometry(0.055, 0.045, 0.62, 10), cloth, k ? 7 : 1), mx + sx * 0.3, 1.5, mz, 0, 0, sx * 0.12, "mannequin");
    room.cyl(body, 0.045, 0.05, 0.12, mx, 1.86, mz, 10, "mannequin");
    room.put(body, new THREE.SphereGeometry(0.11, 16, 12).scale(0.85, 1.15, 0.95), mx, 2.02, mz, 0, 0, 0, "mannequin");
    room.cyl(M.chrome(), 0.02, 0.02, 0.15, mx, 0.2, mz, 6, "mannequin");
    addCollider(mx - 0.5, mx + 0.5, mz - 0.5, mz + 0.5, 1.9);
  }

  /* ---- front corners: reception podium (east), lounge pouf and plant (west) ---- */
  {
    const fz = iz1 - 0.75;
    const px = ix1 - 1.6;
    room.cyl(M.white(), 0.55, 0.6, 1.0, px, 0.5, fz, 32, "podium");
    room.torus(gold, 0.58, 0.02, px, 1.0, fz, Math.PI / 2, 40, "podium");
    room.torus(pink, 0.6, 0.012, px, 0.12, fz, Math.PI / 2, 40, "podium");
    room.cyl(M.white(), 0.6, 0.6, 0.04, px, 1.02, fz, 32, "podium");
    room.put(M.satinBlack(), new THREE.BoxGeometry(0.32, 0.02, 0.22), px, 1.1, fz, -0.35, 0, 0, "podium");
    addCollider(px - 0.65, px + 0.65, fz - 0.65, iz1, 1.1);
    const ox = ix0 + 1.3;
    room.cyl(leather, 0.42, 0.42, 0.38, ox, 0.19, fz, 28, "pouf");
    room.torus(leather, 0.4, 0.05, ox, 0.38, fz, Math.PI / 2, 28, "pouf");
    addCollider(ox - 0.45, ox + 0.45, fz - 0.45, fz + 0.45, 0.45);
    const leaf = std("leaf", { color: 0x2f6b3a, roughness: 0.7 });
    for (const [lx2, lz2] of [[ix0 + 0.45, fz + 0.2], [ix1 - 0.45, iz0 + 0.45], [ix0 + 0.45, iz0 + 0.45]]) {
      room.cyl(M.white(), 0.24, 0.18, 0.55, lx2, 0.275, lz2, 18, "plant");
      for (let k = 0; k < 8; k++) { const a = k / 8 * TAU; room.put(leaf, new THREE.SphereGeometry(0.2, 8, 6).scale(1, 1.4, 1), lx2 + Math.cos(a) * 0.12, 0.9 + (k % 3) * 0.2, lz2 + Math.sin(a) * 0.12, 0, 0, 0, "plant"); }
      addCollider(lx2 - 0.28, lx2 + 0.28, lz2 - 0.28, lz2 + 0.28, 1.3);
    }
  }
  return room.finish(scene);
}

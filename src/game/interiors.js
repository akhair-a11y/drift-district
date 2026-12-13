// The three interiors you can drive or walk into: Ayan Autos (garage), Race HQ and FEEL BLONDE (style studio).
// The shells (walls, roof, door sign, gameplay rings) stay in 17-garage-style.js and 26-race-core.js; this file
// fits them out: floors, wall cladding, ceiling lights, screens and furniture. Built with interior-kit.js,
// so each room is about a dozen merged meshes. Every room keeps its drive-in path, its ring and (for the garage)
// the shop camera's orbit clear; check:interiors proves it.
import * as THREE from "three";
import { cnv, toTex, grain, rrect, pool, hexPath, std, glow, indoor, M, makeRoom, tyreGeo, toolCabinet } from "./interior-kit.js";

const TAU = Math.PI * 2;

// a floor plane covering [x0..x1] x [z0..z1] with a canvas drawn in world metres (draw(g, X, Z, ppm))
// plus a low-res glow map (light pools, LED inlays) drawn the same way (lit(g, X, Z, ppm))
function paintedFloor(room, x0, x1, z0, z1, px, draw, lit, o = {}) {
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
  room.flat(mat, w, d, (x0 + x1) / 2, 0.04, (z0 + z1) / 2, false, 0, "floor");
}
// soft dark edge along a wall (fake ambient occlusion) in floor canvas space
function aoEdge(g, x0, y0, x1, y1, dir, len, a = 0.45) {
  const gr = dir === "x" ? g.createLinearGradient(x0, 0, x0 + len, 0) : g.createLinearGradient(0, y0, 0, y0 + len);
  gr.addColorStop(0, `rgba(0,0,0,${a})`); gr.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = gr;
  if (dir === "x") g.fillRect(Math.min(x0, x0 + len), y0, Math.abs(len), y1 - y0); else g.fillRect(x0, Math.min(y0, y0 + len), x1 - x0, Math.abs(len));
}
function aoBox(g, x0, y0, x1, y1, pad, a = 0.5) {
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

/* =========================================================================================
   AYAN AUTOS: a performance tuning lab. Graphite walls, hex LED ceiling, a turntable bay,
   a diagnostics video wall, tool cabinets, a tyre rack, rims and paint samples, a reception counter.
   ========================================================================================= */
export function buildAyanInterior(scene, addCollider, o) {
  const { x0, x1, z0, z1, H, t, rx, rz, paints = [] } = o;
  const ix0 = x0 + t, iz0 = z0 + t, iz1 = z1 - t, ix1 = x1;      // inner faces (open to the east)
  const fd = iz1 - iz0, fw = ix1 - ix0, zc = (iz0 + iz1) / 2;
  const room = makeRoom("ayan", { x0: ix0, x1: ix1, z0: iz0, z1: iz1, H });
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
  const pegTex = (() => {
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
    const m = indoor(new THREE.MeshStandardMaterial({ map: toTex(c), roughness: 0.6, metalness: 0.3, envMapIntensity: 0.3 }), 0.2); m.name = "int-pegboard"; return m;
  })();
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

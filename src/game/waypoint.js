// map waypoint: mark any spot on the full map (M) and the minimap guides you there along the roads.
// Local to each player (never sent online), kept through respawns, cleared on arrival or from the map.
import * as THREE from "three";
import { scene } from "./00-scene.js";
import { PLAY } from "./01-city-layout.js";
import { landHeightAt } from "./02-city-build.js";
import { car } from "./04-vehicles.js";
import { session, player } from "./05-player.js";
import { flash } from "./14-law-loop.js";
import { groundDecal } from "./ground-order.js";
import { routeBetween } from "./road-net.js";

export const WP_COL = "#b36bff";   // route + marker colour (friends are pink, races gold)
const OFF_ROUTE = 14;     // further than this from the route counts as having left it
const CHECK_EVERY = 0.3;  // seconds between route checks (no per-frame pathfinding)

// state: on, target, route (polyline [[x,z]...] from the point you're at to the target), counters for the checks
export const WP = { on: false, name: "", placeId: "", x: 0, y: 0, z: 0, route: [], direct: false, left: 0, check: 0, plans: 0, reached: 0, beacon: null, t: 0 };

const inCity = (x, z, pad = 0) => x > PLAY.x0 - 3 - pad && x < PLAY.x1 + 3 + pad && z > PLAY.z0 - 3 - pad && z < PLAY.z1 + 3 + pad;   // PLAY = +-(HALF - 3) on the old map
const clampI = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

// shortest road route from (px,pz) to (tx,tz); hx,hz = the way you face when driving (null on foot).
// Returns { pts: [[x,z]...], cost, direct }. Straight line when either end is outside the city or they're very close.
export function planRoute(px, pz, tx, tz, hx = null, hz = null) {
  WP.plans++;
  if (!inCity(px, pz, 2) || !inCity(tx, tz, 2) || (hx === null && Math.hypot(tx - px, tz - pz) < 24))
    return { pts: [[px, pz], [tx, tz]], cost: Math.hypot(tx - px, tz - pz), direct: true };
  // along the road network (road-net.js, stage 27.1): grid roads and curved roads alike
  const r = routeBetween(px, pz, tx, tz, hx, hz, hx !== null);
  if (!r) return { pts: [[px, pz], [tx, tz]], cost: Math.hypot(tx - px, tz - pz), direct: true };
  return { pts: simplify(r.pts), cost: r.cost, direct: false };
}

// drop repeated points and points in the middle of a straight line
function simplify(p) {
  const out = [];
  for (const q of p) {
    const l = out[out.length - 1];
    if (l && Math.hypot(q[0] - l[0], q[1] - l[1]) < 0.3) { if (out.length > 1) out[out.length - 1] = q; continue; }   // keep both ends exact
    if (out.length >= 2) {
      const a = out[out.length - 2], cr = (l[0] - a[0]) * (q[1] - l[1]) - (l[1] - a[1]) * (q[0] - l[0]);
      const dot = (l[0] - a[0]) * (q[0] - l[0]) + (l[1] - a[1]) * (q[1] - l[1]);
      if (Math.abs(cr) < 0.05 && dot > 0) { out[out.length - 1] = q; continue; }
    }
    out.push(q);
  }
  return out;
}

export function routeLength(pts) { let L = 0; for (let k = 1; k < pts.length; k++) L += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]); return L; }

// nearest point on the route: { d, k (segment), x, z }
function nearestOnRoute(pts, x, z) {
  let best = { d: Infinity, k: 0, x: pts[0][0], z: pts[0][1] };
  for (let k = 0; k + 1 < pts.length; k++) {
    const [ax, az] = pts[k], [bx, bz] = pts[k + 1], vx = bx - ax, vz = bz - az, L2 = vx * vx + vz * vz || 1;
    const t = clampI(((x - ax) * vx + (z - az) * vz) / L2, 0, 1), qx = ax + vx * t, qz = az + vz * t, d = Math.hypot(x - qx, z - qz);
    if (d < best.d) best = { d, k, x: qx, z: qz };
  }
  return best;
}

function you() {
  const drive = session.mode === "drive" && car;
  const p = drive ? car.pos : null;
  return { drive: !!drive, heli: !!(drive && car.isHeli), heading: drive ? car.heading : 0, pos: p };
}

function replan(x, z) {
  const y = you();
  const r = y.heli ? { pts: [[x, z], [WP.x, WP.z]], direct: true } : planRoute(x, z, WP.x, WP.z, y.drive ? Math.sin(y.heading) : null, y.drive ? Math.cos(y.heading) : null);
  WP.vehicle = y.drive ? car : null;
  WP.route = r.pts; WP.direct = r.direct;
}

export function setWaypoint(x, z) {
  // a spot outside the wall goes to the nearest point inside it (the raceway, far away, stays as it is)
  if (inCity(x, z, 1200)) { x = clampI(x, PLAY.x0 + 2, PLAY.x1 - 2); z = clampI(z, PLAY.z0 + 2, PLAY.z1 - 2); }
  WP.on = true; WP.x = x; WP.z = z; WP.y = landHeightAt(x, z, 60); WP.route = []; WP.check = 0;
  // Map clicks can happen while simulation is paused. Draw the road route
  // on that same frame, including when changing from helicopter to car.
  const pos = you().pos || player.pos;
  replan(pos.x, pos.z);
  WP.left = routeLength(WP.route);
  WP.name = ""; WP.placeId = "";   // a named place (gps.js) sets these after
  return WP;
}
export function clearWaypoint() {
  WP.on = false; WP.route = [];
  if (WP.beacon) WP.beacon.visible = false;
}

// per frame (from the HUD step): keep the route current, cheaply, and notice arrival
export function updateWaypoint(dt, fpos) {
  if (!WP.on) return;
  const y = you(), x = fpos.x, z = fpos.z;
  WP.t += dt;
  if (Math.hypot(WP.x - x, WP.z - z) < (y.heli ? 22 : y.drive ? 12 : 8)) {
    clearWaypoint(); WP.reached++;
    flash(WP.name ? "ARRIVED · " + WP.name : "DESTINATION REACHED", WP_COL, 2.2);
    return;
  }
  WP.check -= dt;
  if (!WP.route.length || WP.vehicle !== (y.drive ? car : null)) { replan(x, z); WP.check = CHECK_EVERY; }
  else if (WP.check <= 0) {
    WP.check = CHECK_EVERY;
    const wantDirect = y.heli || !inCity(x, z, 2) || !inCity(WP.x, WP.z, 2);
    if (WP.direct || wantDirect) replan(x, z);   // straight line: just follow you
    else {
      const n = nearestOnRoute(WP.route, x, z);
      if (n.d > OFF_ROUTE) replan(x, z);         // you left it: new route from here
      else WP.route = [[n.x, n.z], ...WP.route.slice(n.k + 1)];   // trim what you've passed
    }
  }
  WP.left = Math.hypot(WP.route[0][0] - x, WP.route[0][1] - z) + routeLength(WP.route);
  updateBeacon(x, z);
}

// a soft light column at the spot, so you can see it in the street
function updateBeacon(x, z) {
  if (!WP.beacon) {
    const mat = new THREE.MeshBasicMaterial({ color: 0xb36bff, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide });
    const g = new THREE.Group();
    const col = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 70, 16, 1, true), mat);
    col.position.y = 35;
    const ring = new THREE.Mesh(new THREE.RingGeometry(2.2, 3, 32).rotateX(-Math.PI / 2), groundDecal(mat.clone(), 0.06));
    ring.position.y = 0.06;
    g.add(col, ring); g.userData = { col, ring };
    WP.beacon = g; scene.add(g);
  }
  const b = WP.beacon, d = Math.hypot(WP.x - x, WP.z - z);
  b.visible = true;
  b.position.set(WP.x, WP.y, WP.z);
  const pulse = 0.5 + 0.5 * Math.sin(WP.t * 3);
  b.userData.col.material.opacity = (0.16 + 0.1 * pulse) * THREE.MathUtils.clamp(d / 25, 0.35, 1);
  b.userData.ring.material.opacity = 0.35 + 0.3 * pulse;
}

/* ---------------- drawing ---------------- */
// minimap: g is already turned and scaled so the world point (x,z) sits at ((fx-x)*MS, (fz-z)*MS); R = rim radius in those units
export function drawWaypointMini(g, fx, fz, MS, zoom, R) {
  if (!WP.on || !WP.route.length) return;
  const P = (p) => [(fx - p[0]) * MS, (fz - p[1]) * MS];
  g.lineJoin = "round"; g.lineCap = "round";
  for (const [w, col] of [[5.5, "rgba(16,10,30,0.8)"], [3.2, WP_COL]]) {
    g.strokeStyle = col; g.lineWidth = w / zoom;
    g.beginPath(); g.moveTo(0, 0);
    for (const p of WP.route) { const [a, b] = P(p); g.lineTo(a, b); }
    g.stroke();
  }
  let [dx, dy] = P([WP.x, WP.z]);
  const L = Math.hypot(dx, dy);
  if (L > R) { dx *= R / L; dy *= R / L; }
  g.fillStyle = WP_COL; g.strokeStyle = "#ffffff"; g.lineWidth = 1.6 / zoom;
  g.beginPath(); g.arc(dx, dy, 5.2 / zoom, 0, Math.PI * 2); g.fill(); g.stroke();
  g.fillStyle = "#ffffff"; g.beginPath(); g.arc(dx, dy, 1.6 / zoom, 0, Math.PI * 2); g.fill();
}
// minimap distance tag (screen space, under the map)
export function drawWaypointTag(g, W) {
  if (!WP.on || !WP.route.length) return;
  const txt = WP.left >= 1000 ? (WP.left / 1000).toFixed(1) + " km" : Math.round(WP.left / 5) * 5 + " m";
  g.font = "700 11px ui-sans-serif, system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
  const w = g.measureText(txt).width + 14, y = W - 15;
  g.fillStyle = "rgba(16,10,30,0.78)"; g.beginPath();
  if (g.roundRect) g.roundRect(W / 2 - w / 2, y - 8, w, 16, 8); else g.rect(W / 2 - w / 2, y - 8, w, 16);
  g.fill();
  g.fillStyle = "#e2ccff"; g.fillText(txt, W / 2, y + 0.5);
}
// full map: X/Y turn world x/z into screen pixels
export function drawWaypointBig(g, X, Y, fx, fz) {
  if (!WP.on) return;
  const pts = WP.route.length ? WP.route : [[WP.x, WP.z]];
  g.lineJoin = "round"; g.lineCap = "round";
  for (const [w, col] of [[7, "rgba(16,10,30,0.75)"], [4, WP_COL]]) {
    g.strokeStyle = col; g.lineWidth = w;
    g.beginPath(); g.moveTo(X(fx), Y(fz));
    for (const p of pts) g.lineTo(X(p[0]), Y(p[1]));
    g.stroke();
  }
  // pin
  const px = X(WP.x), py = Y(WP.z);
  g.fillStyle = WP_COL; g.strokeStyle = "#ffffff"; g.lineWidth = 2;
  g.beginPath(); g.moveTo(px, py); g.bezierCurveTo(px - 11, py - 14, px - 9, py - 26, px, py - 26); g.bezierCurveTo(px + 9, py - 26, px + 11, py - 14, px, py); g.closePath(); g.fill(); g.stroke();
  g.fillStyle = "#ffffff"; g.beginPath(); g.arc(px, py - 17, 3.4, 0, Math.PI * 2); g.fill();
  const txt = (WP.name || "WAYPOINT") + (WP.route.length ? " · " + (WP.left >= 1000 ? (WP.left / 1000).toFixed(1) + " km" : Math.round(WP.left) + " m") : "");
  g.font = "700 11px ui-sans-serif, system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
  g.lineWidth = 3; g.strokeStyle = "rgba(10,10,18,0.85)"; g.strokeText(txt, px, py - 36); g.fillStyle = "#e2ccff"; g.fillText(txt, px, py - 36);
}
// is a click (screen px) on the waypoint pin?
export function hitsWaypoint(X, Y, mx, my) { return WP.on && Math.hypot(X(WP.x) - mx, Y(WP.z) - 14 - my) < 16; }

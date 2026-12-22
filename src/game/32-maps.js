// minimap background, full map (M)
import { drawIslesLabels, drawIslesMap } from "./isles/isle-world.js";
import { T as UI_T } from "../ui/hudTheme.js";
import { gpsTo, mapPlaces as playablePlaces, placesVersion } from "./gps.js";
import { ACT_DEFS, actHides, drawActBig } from "./activity.js";
import * as THREE from "three";
import { buildRemap, hexCss } from "../config.js";
import { ui } from "./ctx.js";
import { net } from "./00-scene.js";
import { bcen, BLOCK, buildings, bx0, HALF, N, PLAY, ROAD, STYLE_NAME, zoneOf } from "./01-city-layout.js";
import { site } from "./world-sites.js";
import { HELIPADS, car, ownCar, vehicles } from "./04-vehicles.js";
import { player, session } from "./05-player.js";
import { keys } from "./06-skids-input.js";
import { peds } from "./08-peds.js";
import { liveHelis } from "./13-police-heli-hq.js";
import { set_unlockQuiet } from "./18-combat-core.js";
import { pickups } from "./19-melee-npc.js";
import { race, rtNow } from "./26-race-core.js";
import { TO, TRK } from "./27-race-track.js";
import { onTrack } from "./28-race-flow.js";
import { clearWaypoint, drawWaypointBig, hitsWaypoint, setWaypoint } from "./waypoint.js";
import { drawObjBig } from "./objectives.js";   // 40.6: the current objective's route, pin and markers
import { NET, sectionRect } from "./road-net.js";
import { NEWMAP } from "./map-mode.js";
import { DISTRICTS, LAKES, SEA_Y } from "./world-plan.js";

// state owned by this file
export let MS, mmBg, mmZoom, zoneName, zoneHideAt, zoneCheck, hintBinds, lastShiftT;
export let mapOpen, mapView, mapCv, onMapWheel, onMapDown, onMapMove, onMapUp, remapFor;
export let remap, remapEv, onMapCtx;
// setters for other files
// half the width of the map picture: the old 14x14 city, or the whole new island (stage 27)
export let MH = 460;
export function set_mmZoom(v) { return (mmZoom = v); }
export function set_zoneName(v) { return (zoneName = v); }
export function set_zoneHideAt(v) { return (zoneHideAt = v); }
export function set_zoneCheck(v) { return (zoneCheck = v); }
export function set_hintBinds(v) { return (hintBinds = v); }
export function set_lastShiftT(v) { return (lastShiftT = v); }

export function toggleMap(v) {
  mapOpen = v === undefined ? !mapOpen : v;
  ui.setMapOn(mapOpen);
  pins = [];
  mapPlaces = mapOpen ? playablePlaces().filter(p => p.id !== "mycar") : [];   // R82: only places with a use
  placesSeen = placesVersion;
  if (mapOpen) {
    const fp = session.mode === "drive" ? car.pos : player.pos;
    const tr = onTrack();
    mapView.cx = tr ? TO.x + 200 : fp.x * 0.5; mapView.cz = tr ? TO.z - 135 : fp.z * 0.5;
    const cv = ui.mapRef.current;
    mapView.s = cv ? Math.min(cv.clientWidth || 800, cv.clientHeight || 600) / (tr ? 1000 : MH * 2) * 0.92 : 1;
    mapView.s0 = mapView.s;
    if (document.pointerLockElement && document.exitPointerLock) { set_unlockQuiet(true); document.exitPointerLock(); }
    for (const k in keys) keys[k] = false;
  }
}
const FRIEND_COL = UI_T.friend;
// full-map screen <-> world (same orientation as the minimap: +x and +z point left and up)
function mapXY(cv) {
  const W = cv.clientWidth, H = cv.clientHeight, S = mapView.s;
  return { X: (x) => W / 2 + (mapView.cx - x) * S, Y: (z) => H / 2 + (mapView.cz - z) * S, S, W, H };
}
// click on the map: set a waypoint there, or remove it when you click its pin (right click also removes it)
export function mapClick(mx, my, button = 0) {
  const cv = ui.mapRef.current;
  if (!cv) return;
  const { X, Y, S, W, H } = mapXY(cv);
  if (button === 2 || hitsWaypoint(X, Y, mx, my)) { clearWaypoint(); return; }
  const pin = pins.find(q => Math.hypot(q.x-mx, q.y-my) <= 11);
  if (pin && gpsTo(pin.p.id)) return;
  setWaypoint(mapView.cx - (mx - W / 2) / S, mapView.cz - (my - H / 2) / S);
}
export function drawBigMap() {
  const cv = ui.mapRef.current;
  if (!cv) return;
  const W = cv.clientWidth, H = cv.clientHeight, dpr = Math.min(2, window.devicePixelRatio || 1);
  if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
  const g = cv.getContext("2d"), S = mapView.s;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = "#121119"; g.fillRect(0, 0, W, H);
  const X = (x) => W / 2 + (mapView.cx - x) * S, Y = (z) => H / 2 + (mapView.cz - z) * S;   // same orientation as the minimap
  g.imageSmoothingEnabled = true;
  const atTrack = onTrack() && TRK.bg;
  if (atTrack) g.drawImage(TRK.bg, X(TO.x + TRK.BGH), Y(TO.z + TRK.BGH), TRK.BGH * 2 * S, TRK.BGH * 2 * S);
  else { if (NEWMAP) drawSeaBack(g, X, Y); g.drawImage(mmBg, X(MH), Y(MH), (MH * 2) * S, (MH * 2) * S); if (NEWMAP) drawIslesLabels(g, X, Y); }
  const dot = (x, z, r, col, ring) => { g.fillStyle = col; g.beginPath(); g.arc(X(x), Y(z), r, 0, Math.PI * 2); g.fill(); if (ring) { g.strokeStyle = ring; g.lineWidth = 1.5; g.stroke(); } };
  const label = (txt, x, z, col, dy = -12) => {
    g.font = "700 11px ui-sans-serif, system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
    g.lineWidth = 3; g.strokeStyle = "rgba(10,10,18,0.85)"; g.strokeText(txt, X(x), Y(z) + dy); g.fillStyle = col; g.fillText(txt, X(x), Y(z) + dy);
  };
  const racing = race && (race.phase === "count" || race.phase === "run" || race.phase === "done");
  if (atTrack) {
    const Mm = TRK.main;
    label("DRIFT DISTRICT RACEWAY", TO.x + Mm.px[0], TO.z + Mm.pz[0], "#ffd34d", 20);
    for (const P of TRK.paths.slice(1)) label(P.name, TO.x + P.px[P.N >> 1], TO.z + P.pz[P.N >> 1], "#f2c12e", 0);
    for (const r of race ? race.rivals : []) { dot(r.v.pos.x, r.v.pos.z, 5, "#ff9a3a", "#ffffff"); label(r.name, r.v.pos.x, r.v.pos.z, "#ffcf9a", -12); }
    if (racing) { const ci = TRK.cpIdx[race.prog % TRK.cpIdx.length]; dot(TO.x + Mm.px[ci], TO.z + Mm.pz[ci], 8, "#ffd34d", "#15151c"); label("NEXT", TO.x + Mm.px[ci], TO.z + Mm.pz[ci], "#ffd34d", -16); }
  }
  // Preserve live objectives and zone rings. Static starts use the GPS symbols.
  if (!atTrack) drawPlaces(g, X, Y, W, H);
  drawActBig((x,z,r,col,ring) => {
    if (r !== 6 || ring !== "#15151c") dot(x,z,r,col,ring);
  }, (name,...args) => {
    if (!ACT_DEFS.some(d => d.name === name)) label(name,...args);
  }, (x,z,r,col) => {
    g.strokeStyle = col; g.fillStyle = col + "33"; g.lineWidth = 2;
    g.beginPath(); g.arc(X(x), Y(z), r*S, 0, Math.PI*2); g.fill(); g.stroke();
  });
  for (const pk of pickups) if (pk.g.visible) dot(pk.pos.x, pk.pos.z, 3, hexCss(pk.col));
  for (const v of vehicles) {
    if (v === car && session.mode === "drive") continue;
    if (v.kind === "police") dot(v.pos.x, v.pos.z, 4, Math.sin(rtNow() * 13) > 0 ? "#ff3040" : "#3070ff");
    else if (v === ownCar || v.stored) dot(v.pos.x, v.pos.z, 3.5, "#2ee6d0");
    else if (v.isHeli) dot(v.pos.x, v.pos.z, 3.5, "#ffd38a");
  }
  for (const p of peds) if (p.cop && p.state === "cop") dot(p.pos.x, p.pos.z, 2.5, "#5aa0ff");
  for (const h of liveHelis()) dot(h.pos.x, h.pos.z, 5, Math.sin(rtNow() * 13) > 0 ? "#ff3040" : "#3070ff", "#ffffff");   // police helicopters
  for (const p of net.peers.values()) {
    if (!p.st || actHides(p.id)) continue;   // (a hidden fugitive in Manhunt)
    const px = p.st.m === "d" && p.veh ? p.veh.pos.x : p.x, pz = p.st.m === "d" && p.veh ? p.veh.pos.z : p.z;
    dot(px, pz, 6, FRIEND_COL, "#ffffff"); label(p.name, px, pz, FRIEND_COL, -14);   // R25 friend colour (hudTheme.js T.friend)
  }
  // you
  const fp = session.mode === "drive" ? car.pos : player.pos, hd = session.mode === "drive" ? car.heading : player.heading;
  drawWaypointBig(g, X, Y, fp.x, fp.z);
  drawObjBig(g, X, Y, fp.x, fp.z);
  g.save(); g.translate(X(fp.x), Y(fp.z)); g.rotate(-hd);
  g.fillStyle = "#ffffff"; g.strokeStyle = "rgba(0,0,0,0.7)"; g.lineWidth = 1.5;
  g.beginPath(); g.moveTo(0, -11); g.lineTo(8, 8); g.lineTo(0, 4); g.lineTo(-8, 8); g.closePath(); g.fill(); g.stroke();
  g.restore();
  label("YOU", fp.x, fp.z, "#ffffff", 18);
}

export function init() {
  /* ---------------- minimap background (pre-rendered once) ---------------- */
  MS = 1.0;
  MH = NEWMAP ? 460 : HALF;
 // px per metre
  mmBg = document.createElement("canvas");
  mmBg.width = mmBg.height = Math.ceil(MH * 2 * MS);
  {
    const g = mmBg.getContext("2d");
    g.fillStyle = "#3a3d4f"; g.fillRect(0, 0, mmBg.width, mmBg.height);
    const MMC = { style: "#7a4f8a", police: "#3a4f8a", precinct: "#3a4f8a", park: "#4f7a45", donut: "#8a7560", slalom: "#8a7560", stunt: "#8f6f55",
      industrial: "#5d5f66", suburb: "#6e7280", arena: "#8a3a44", downtown: "#5d6275", midtown: "#646a7e", spire: "#5d6275" };
    if (NEWMAP) drawIsland(g, MMC);
    else for (let bi = 0; bi < N; bi++)
      for (let bj = 0; bj < N; bj++) {
        g.fillStyle = MMC[zoneOf(bi, bj)] || "#646a7e";
        g.fillRect((MH - bx0(bi) - BLOCK) * MS, (MH - bx0(bj) - BLOCK) * MS, BLOCK * MS, BLOCK * MS);
      }
    // stage 27 sections: their ground over the dropped grid roads, then their curved roads (road-net.js)
    for (const S of NEWMAP ? [] : NET.sections) {
      const r = sectionRect(S);
      g.fillStyle = MMC.suburb; g.fillRect((MH - r.x1) * MS, (MH - r.z1) * MS, (r.x1 - r.x0) * MS, (r.z1 - r.z0) * MS);
      g.strokeStyle = "#3a3d4f"; g.lineWidth = ROAD * MS; g.lineCap = "round"; g.lineJoin = "round";
      for (const id of S.edges) {
        const P = NET.edges[id].pts;
        g.beginPath(); P.forEach(([x, z], k) => (k ? g.lineTo : g.moveTo).call(g, (MH - x) * MS, (MH - z) * MS)); g.stroke();
      }
    }
    g.fillStyle = "#ff4fd8";
    g.fillRect((MH - site("respray").x - 5) * MS, (MH - site("respray").z - 5) * MS, 10 * MS, 10 * MS);
    g.fillStyle = "#2ee6d0";
    g.fillRect((MH - (site("garage").x + 5) - 5) * MS, (MH - site("garage").z - 5) * MS, 10 * MS, 10 * MS);   // Ayan Autos
    g.font = "bold 13px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
    for (const pad of HELIPADS) {
      g.fillStyle = "#ffd38a"; g.beginPath(); g.arc((MH - pad.x) * MS, (MH - pad.z) * MS, 6, 0, Math.PI * 2); g.fill();
      g.fillStyle = "#191430"; g.fillText("H", (MH - pad.x) * MS, (MH - pad.z) * MS + 1);
    }
    g.fillStyle = "rgba(20,20,32,0.55)";
    for (const b of buildings)
      if (!b.ghost) g.fillRect((MH - b.x - b.w / 2) * MS, (MH - b.z - b.d / 2) * MS, b.w * MS, b.d * MS);
  }
  mmZoom = 1.5, zoneName = "", zoneHideAt = 0, zoneCheck = 0, hintBinds = null, lastShiftT = -9;
  /* ---------------- full city map (M): wheel zooms, drag pans ---------------- */
  mapOpen = false;
  mapView = { cx: 0, cz: 0, s: 1, drag: null };
  mapCv = ui.mapRef.current;
  onMapWheel = (e) => {
    e.preventDefault(); e.stopPropagation();
    const k = e.deltaY > 0 ? 1 / 1.2 : 1.2;
    mapView.s = THREE.MathUtils.clamp(mapView.s * k, mapView.s0 * (NEWMAP ? 0.42 : 0.8), mapView.s0 * 8);   // 41.1: out far enough to see the whole sea
  };
  onMapDown = (e) => {
    e.stopPropagation();
    if (e.button === 2) { e.preventDefault(); const r = mapCv.getBoundingClientRect(); mapClick(e.clientX - r.left, e.clientY - r.top, 2); return; }
    mapView.drag = { x: e.clientX, y: e.clientY, cx: mapView.cx, cz: mapView.cz, moved: 0 };
  };
  onMapMove = (e) => {
    if (!mapView.drag) return;
    mapView.drag.moved = Math.max(mapView.drag.moved, Math.hypot(e.clientX - mapView.drag.x, e.clientY - mapView.drag.y));
    mapView.cx = mapView.drag.cx + (e.clientX - mapView.drag.x) / mapView.s;
    mapView.cz = mapView.drag.cz + (e.clientY - mapView.drag.y) / mapView.s;
  };
  onMapUp = (e) => {
    const d = mapView.drag;
    mapView.drag = null;
    // a click (not a drag) marks a waypoint there
    if (d && d.moved < 5 && e && mapCv && mapOpen) { const r = mapCv.getBoundingClientRect(); mapClick(e.clientX - r.left, e.clientY - r.top, 0); }
  };
  onMapCtx = (e) => e.preventDefault();
  if (mapCv) {
    mapCv.addEventListener("wheel", onMapWheel, { passive: false });
    mapCv.addEventListener("mousedown", onMapDown);
    mapCv.addEventListener("contextmenu", onMapCtx);
    window.addEventListener("mousemove", onMapMove);
    window.addEventListener("mouseup", onMapUp);
  }
  remapFor = undefined, remap = new Map();
  remapEv = (ev) => {
    const b = ui.cfgRef.current.binds;
    if (b !== remapFor) { remapFor = b; remap = b ? buildRemap(b) : new Map(); }
    const code = remap.has(ev.code) ? remap.get(ev.code) : ev.code;
    if (!code) return null;
    return { code, repeat: ev.repeat, target: ev.target, preventDefault: () => ev.preventDefault() };
  };
}

// online plan 41.1: the open sea past the map picture (it grew to about 700 m south and east): the play area's box in
// the sea's colour under the picture, its edge a thin dashed line. X, Y: world -> canvas (full map or minimap frame).
export function drawSeaBack(g, X, Y) {
  const xa = X(PLAY.x0), xb = X(PLAY.x1), ya = Y(PLAY.z0), yb = Y(PLAY.z1);
  const x = Math.min(xa, xb), y = Math.min(ya, yb), w = Math.abs(xb - xa), h = Math.abs(yb - ya);
  g.fillStyle = "#244360"; g.fillRect(x, y, w, h);
  g.save(); g.strokeStyle = "rgba(220,235,255,0.35)"; g.lineWidth = 1.5; g.setLineDash && g.setLineDash([6, 6]); g.strokeRect(x, y, w, h); g.restore();
  drawIslesMap(g, X, Y);   // 41.2-41.5: the islands, the wreck, the rig, the Anchorage's buoys (isles/isle-world.js)
}
// the new island's map picture (stage 27, the map since R4): sea, land by district, the lake, then every road at its width
const KIND_COL = { downtown: "#5d6275", midtown: "#646a7e", apartments: "#626878", entertainment: "#6e5a78", waterfront: "#5f7182",
  beach: "#b8a57a", industrial: "#5d5f66", luxury: "#6a7266", park: "#4f7a45", suburb: "#6e7280", countryside: "#7a7450", coast: "#6f7a5c" };
// Rasterize once into the shared map background. Runs of submerged
// terrain include the cut, lake and the actual shoreline after road grading.
import { terrainAt } from "./terrain.js";
export function drawWaterways(g, size, scale) {
  g.fillStyle = "#244360";
  for (let row = 0; row < size; row++) {
    const z = (size / 2 - row - 0.5) / scale;
    let start = -1;
    for (let col = 0; col <= size; col++) {
      if (col < size && terrainAt((size / 2 - col - 0.5) / scale, z) < SEA_Y - 0.02) {
        if (start < 0) start = col;
      } else if (start >= 0) {
        g.fillRect(start, row, col - start, 1);
        start = -1;
      }
    }
  }
}
function drawIsland(g, MMC) {
  const P = (poly) => { g.beginPath(); poly.forEach(([x, z], k) => (k ? g.lineTo : g.moveTo).call(g, (MH - x) * MS, (MH - z) * MS)); g.closePath(); };
  g.fillStyle = "#c2ae80"; g.fillRect(0, 0, mmBg.width, mmBg.height);
  for (const D of DISTRICTS) { g.fillStyle = KIND_COL[D.kind] || MMC.suburb; P(D.poly); g.fill(); }
  for (const L of LAKES) if (L.island) { g.fillStyle = MMC.park; P(L.island); g.fill(); }
  drawWaterways(g, mmBg.width, MS);
  g.strokeStyle = "#34364a"; g.lineCap = "round"; g.lineJoin = "round";
  for (const e of NET.edges) {
    if (!e || !e.pts || e.tunnel) continue;
    g.lineWidth = Math.max(4, e.w || ROAD) * MS;
    g.beginPath(); e.pts.forEach(([x, z], k) => (k ? g.lineTo : g.moveTo).call(g, (MH - x) * MS, (MH - z) * MS)); g.stroke();
  }
}

let mapPlaces = [], pins = [], placesSeen = 0;
const symbols = new Map();
export function layoutPins(places, X, Y, W, H, zoom) {
  const visible = [], gap = zoom < 2 ? 22 : 25;
  for (const p of places) {
    const pos = p.at();
    if (!pos) continue;
    const x = X(pos[0]), y = Y(pos[1]);
    if (x < 0 || y < 0 || x > W || y > H) continue;
    if (visible.some(q => (q.x-x)**2 + (q.y-y)**2 < gap*gap)) continue;
    visible.push({ p, x, y });
  }
  return visible;
}
function drawPlaces(g, X, Y, W, H) {
  // the GPS panel's JOBS layer toggled, or the job board loaded, while the map is open: pin the new list
  if (mapOpen && placesSeen !== placesVersion) { placesSeen = placesVersion; mapPlaces = playablePlaces().filter(p => p.id !== "mycar"); }
  const zoom = mapView.s / mapView.s0;
  pins = layoutPins(mapPlaces, X, Y, W, H, zoom);
  const labels = [];
  g.save();
  g.lineJoin = g.lineCap = "round";
  g.font = "bold 11px system-ui";
  g.textAlign = "center"; g.textBaseline = "middle";
  for (const {p,x,y} of pins) {
    g.beginPath(); g.arc(x,y,10,0,2*Math.PI);
    g.fillStyle = "#101522"; g.fill();
    g.strokeStyle = p.color; g.lineWidth = 1.5; g.stroke();
    if (typeof Path2D !== "undefined") {
      if (!symbols.has(p.icon)) symbols.set(p.icon, new Path2D(p.icon));
      g.save(); g.translate(x-8,y-8); g.stroke(symbols.get(p.icon)); g.restore();
    } else { g.fillStyle = p.color; g.fillText(p.name[0],x,y); }
    if (zoom < 1.5) continue;
    const name = p.id === "blonde" ? STYLE_NAME : p.name;
    const w = g.measureText(name).width / 2 + 4;
    for (const cy of [y+20,y-20]) {
      if (x < w || x+w > W || cy < 8 || cy > H-8) continue;
      if (pins.some(q => Math.abs(q.x-x) < w+11 && Math.abs(q.y-cy) < 19)) continue;
      if (labels.some(q => Math.abs(q.x-x) < w+q.w && Math.abs(q.y-cy) < 16)) continue;
      labels.push({x,y:cy,w});
      g.globalAlpha = Math.min(1,(zoom-1.5)*2);
      g.lineWidth = 3; g.strokeStyle = "#111422"; g.strokeText(name,x,cy);
      g.fillStyle = p.color; g.fillText(name,x,cy); g.globalAlpha = 1;
      break;
    }
  }
  g.restore();
}

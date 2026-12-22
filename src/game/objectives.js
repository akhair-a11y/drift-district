// Online plan 40.6: the mission objective tracker. One shared tracker for every mission, job, heist, minigame and
// activity (online and offline, guests too): a checklist panel in the top-right corner (the title, the current step
// highlighted with its progress and distance, the next steps dimmed, done steps ticked), a title card when a job
// starts, a timer line when the job has one, a pass or fail card with the payout or the reason, a yellow marker and
// GPS route to the current step's target on the minimap and the full map, and markers above targets, pickups and
// drop-offs in the world. The player's own purple waypoint (waypoint.js) stays separate.
//
// API (docs/handoff/objectives.md):
//   objBegin({ id, title, subtitle?, steps: [{ id?, text, at?, kind?, count? }], timer?, payout?, markers? })
//   objStep(i | id)  objProgress(i, have, need)  objTarget(posOrFn)  objMarkers([{ at, kind, label }])  objTimer(sec)
//   objEnd({ pass, headline?, reason?, payout?, lines? })  objPaid(id, amount)  objClear()  objState()  objAudit()
// `at` is [x, z] or [x, z, y], { x, z } or { x, y, z }, a function returning one of those (a moving target: read every
// frame), or null (no map marker). y (optional) is the floor to draw the world markers on: the jobs' insides are built
// high above their lots, so a target in there gives the room's floor (shown there while you're on that floor; the
// maps only use x and z).
// Automatic: activity.js begins one for every activity (its `objectives`, else a default step from its blurb) and
// ends it with the result; missions/engine.js begins one for a job taken on the board (its steps) and ticks it.
// Never sent online: each player's own tracker (a crew member's activity gives them the same steps locally).
import * as THREE from "three";
import { scene } from "./00-scene.js";
import { landHeightAt } from "./02-city-build.js";
import { player, session } from "./05-player.js";
import { ui } from "./ctx.js";
import { groundDecal } from "./ground-order.js";
import { drawRouteBig, drawRouteMini, followRoute, guideArrive, planGuide } from "./waypoint.js";

export const OBJ_COL = "#E9C46A";   // objective yellow (hudTheme HC.gold); the player's own waypoint is purple
export const OBJ_KINDS = Object.freeze(["go", "kill", "collect", "hold", "escape", "deliver", "defend", "talk", "drive", "steal", "hack", "survive", "win"]);
const KIND_COL = { kill: "#EF6461", target: "#EF6461", collect: "#7BD389", pickup: "#7BD389", deliver: "#E9C46A", dropoff: "#E9C46A",
  escape: "#7AA7E0", defend: "#9CC9E8", go: "#E9C46A" };
export const CARD_SEC = 3.2;    // title card on begin
export const END_SEC = 4.2;     // pass / fail card
const MAX_MARKERS = 24;
export const SKY_Y = 150;   // a floor this far over the ground is one of the insides built high above a lot (robbery, holdup, ...)
const ON_FLOOR = 6;         // you're on such a floor when your feet are this close to it
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const money = (n) => "$" + Math.round(n).toLocaleString("en-US");
const fmtT = (s) => { s = Math.max(0, Math.ceil(s)); const m = Math.floor(s / 60), r = s % 60; return m + ":" + (r < 10 ? "0" : "") + r; };
const fmtD = (m) => (m >= 1000 ? (m / 1000).toFixed(1) + " km" : Math.max(10, Math.round(m / 10) * 10) + " m");

// the tracker (one at a time)
const S = { on: false, id: "", title: "", subtitle: "", crew: "", steps: [], cur: 0, timer: null, payout: null, markers: [], over: null,
  ver: 0, t: 0, card: 0, end: null, job: "", src: "", defaults: false, begun: 0 };
// its route (a guide for waypoint.js's followRoute): target, route, distance left
const G = { x: 0, z: 0, route: [], direct: false, vehicle: null, check: 0, left: 0, plans: 0, has: false, near: false, y: 0, gy: 0, in: false };
let fx = 0, fz = 0;   // where you were last frame

const bump = () => { S.ver++; };
function normStep(s, i) {
  const o = typeof s === "string" ? { text: s } : s || {};
  return { id: o.id != null ? String(o.id) : null, text: String(o.text || "").trim().slice(0, 90), at: o.at ?? null, kind: OBJ_KINDS.includes(o.kind) ? o.kind : o.kind ? String(o.kind) : "go",
    count: Number.isFinite(o.count) && o.count > 0 ? Math.round(o.count) : 0, have: Number.isFinite(o.have) ? o.have : 0, done: false, i };
}
// problems with an objective list ([] = fine): a title and at least one step with a text (activity.js and the
// mission catalogue use the same rule)
export function objProblems(o) {
  const bad = [];
  if (!o || typeof o !== "object") return ["not an object"];
  if (typeof o.title !== "string" || !o.title.trim()) bad.push("title: a name to show");
  if (!Array.isArray(o.steps) || !o.steps.length) bad.push("steps: at least one");
  else if (!o.steps.some((s) => (typeof s === "string" ? s.trim() : s && typeof s.text === "string" && s.text.trim()))) bad.push("steps: at least one with a text");
  return bad;
}
function normTimer(t) {
  if (t == null || t === false) return null;
  if (typeof t === "number") return Number.isFinite(t) ? { until: Date.now() + t * 1000 } : null;
  if (typeof t === "function") return { left: t };
  if (typeof t.left === "function") return { left: t.left };
  if (Number.isFinite(t.seconds)) return { until: Date.now() + t.seconds * 1000 };
  if (Number.isFinite(t.until)) return { until: t.until };
  return null;
}
function normMarkers(list) {
  return (Array.isArray(list) ? list : []).filter((m) => m && m.at != null).slice(0, MAX_MARKERS)
    .map((m) => ({ at: m.at, kind: m.kind || "go", label: m.label ? String(m.label).slice(0, 24) : "" }));
}

// start a tracker (replaces any other). Throws on a list with no title or no step text (objProblems).
export function objBegin(o) {
  const bad = objProblems(o);
  if (bad.length) throw new Error(`objBegin ${o && o.id}: ${bad.join("; ")}`);
  S.on = true; S.id = String(o.id || o.title); S.title = o.title.trim().slice(0, 40); S.subtitle = o.subtitle ? String(o.subtitle).slice(0, 60) : ""; S.crew = "";
  S.steps = o.steps.map(normStep).filter((s) => s.text); S.cur = 0; S.timer = normTimer(o.timer); S.payout = Number.isFinite(o.payout) ? o.payout : null;
  S.markers = normMarkers(o.markers); S.over = null; S.end = null; S.card = o.card === false ? 0 : CARD_SEC; S.job = o.job ? String(o.job) : "";
  S.src = o.src || "api"; S.defaults = !!o.defaults; S.begun = S.t; idleSent = false;
  G.route = []; G.has = false; G.near = false; G.check = 0;
  bump();
  return S.id;
}
// move to step i (a number) or the step with that id; no argument: the next one. Earlier steps tick.
// Past the last step: all ticked, nothing current (end it with objEnd).
export function objStep(i) {
  if (!S.on) return -1;
  let k = i === undefined ? S.cur + 1 : typeof i === "number" ? i : S.steps.findIndex((s) => s.id === String(i));
  if (k < 0) return S.cur;
  k = Math.max(0, Math.min(S.steps.length, Math.round(k)));
  for (const s of S.steps) s.done = s.i < k;
  if (k !== S.cur) { S.cur = k; S.over = null; G.route = []; G.has = false; G.near = false; }
  bump();
  return S.cur;
}
// progress on step i (null: the current one): "2/4"
export function objProgress(i, have, need) {
  if (!S.on) return;
  const s = S.steps[i == null ? S.cur : i];
  if (!s) return;
  const h = Math.max(0, Math.round(have || 0)), n = Number.isFinite(need) ? Math.max(0, Math.round(need)) : s.count;
  if (s.have !== h || s.count !== n) { s.have = h; s.count = n; bump(); }
}
// override the current step's target ([x, z], a function, or null to go back to the step's own); cleared on objStep
export function objTarget(posOrFn) { if (!S.on) return; S.over = posOrFn === undefined ? null : posOrFn; G.route = []; G.has = false; bump(); }
// world and map markers over targets, pickups and drop-offs: [{ at, kind, label }] (replaces the last list)
export function objMarkers(list) { S.markers = normMarkers(list); bump(); }
// a countdown: seconds from now, { until: ms }, a function returning seconds left, or null to hide it
export function objTimer(t) { S.timer = normTimer(t); bump(); }
// end it: the pass or fail card (~4 s) with the payout or the reason, then nothing
export function objEnd(o = {}) {
  const pass = !!o.pass;
  if (pass) for (const s of S.steps) s.done = true;
  const pay = Number.isFinite(o.payout) ? o.payout : pass && Number.isFinite(S.payout) ? S.payout : null;
  S.end = { pass, headline: o.headline ? String(o.headline).slice(0, 30) : pass ? (S.src === "mission" || S.job ? "JOB DONE" : "COMPLETE") : "FAILED",
    reason: o.reason ? String(o.reason).slice(0, 60) : "", payout: pay, lines: (o.lines || []).slice(0, 3).map((l) => String(l).slice(0, 60)),
    t: END_SEC, id: S.id, job: S.job, title: S.title, tone: o.tone || (pass ? "good" : "bad"), at: S.t };
  S.lastEnd = S.end;
  S.on = false; S.card = 0; S.markers = []; G.has = false; idleSent = true;
  bump();
}
// the server paid (a prize, a job's finish): the amount on that run's or job's end card. The answer can come late
// (a slow connection, the server's minimum time): the card comes back for a moment with the amount if it's already
// gone, even if another tracker began since (within PAID_LATE seconds of the end)
const PAID_LATE = 90;
const paidFor = (e, id) => !!(e && (e.id === id || (e.job && e.job === id)));
export function objPaid(id, amount) {
  if (!(amount > 0)) return false;
  const e = paidFor(S.end, id) ? S.end : paidFor(S.lastEnd, id) && S.t - S.lastEnd.at < PAID_LATE ? S.lastEnd : null;
  if (!e || !e.pass) return false;
  e.payout = amount; e.t = Math.max(e.t, 2.6); S.end = e; bump();
  return true;
}
// crew-mg: a crew job's crew line under the title (who leads, who's down, out or gone; activity.js sets it each moment
// during a crew job's run); "" hides it
export function objCrew(line) {
  if (!S.on) return;
  const v = line ? String(line).slice(0, 96) : "";
  if (v !== S.crew) { S.crew = v; bump(); }
}
export function objClear() { S.on = false; S.crew = ""; S.end = null; S.card = 0; S.markers = []; S.steps = []; S.id = ""; G.has = false; idleSent = false; bump(); }
// called once each time the tracker goes quiet (ended and its card gone, or cleared): a job taken on the board that's
// still running puts its own steps back after a minigame or a table took the tracker over (missions/engine.js)
const IDLE = [];
let idleSent = true;
export function onObjIdle(f) { if (!IDLE.includes(f)) IDLE.push(f); }
export const objActive = (id) => S.on && (id == null || S.id === id);

// where the current step points now ([x, z] or null)
function at(a) {
  if (a == null) return null;
  let p;
  try { p = typeof a === "function" ? a() : a; } catch { p = null; }
  if (!p) return null;
  if (Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])) return Number.isFinite(p[2]) ? [p[0], p[1], p[2]] : [p[0], p[1]];
  if (Number.isFinite(p.x) && Number.isFinite(p.z)) return Number.isFinite(p.y) ? [p.x, p.z, p.y] : [p.x, p.z];
  return null;
}
// the floor high above the city you're standing on (one of the insides), or null (each frame, stepObjectives)
let sky = null;
function skyNow() {
  if (!session || session.mode !== "foot" || !player || !player.pos) return null;
  const y = player.pos.y;
  return Number.isFinite(y) && y > SKY_Y && y - landHeightAt(player.pos.x, player.pos.z, 60) > SKY_Y ? y : null;
}
// the height to draw a target or marker at (p from at(), g: the ground under it): its own floor when that's one high
// above its lot and you're on it; a target with no height close to you while you're up on such a floor (an inside a
// job didn't give a height for): your floor; else the ground under it
function floorAt(p, g) {
  const y = p[2];
  if (Number.isFinite(y) && y - g > SKY_Y) return sky != null && Math.abs(sky - y) < ON_FLOOR ? y : g;
  if (!Number.isFinite(y) && sky != null && Math.hypot(p[0] - player.pos.x, p[1] - player.pos.z) < 40) return sky;
  return g;
}
const curStep = () => (S.on ? S.steps[S.cur] || null : null);
export function objTargetNow() { const s = curStep(); if (!s) return null; return at(S.over != null ? S.over : s.at); }
function timerLeft() {
  const T = S.timer;
  if (!T) return null;
  if (T.left) { let v; try { v = T.left(); } catch { v = null; } return Number.isFinite(v) ? Math.max(0, v) : null; }
  return Math.max(0, (T.until - Date.now()) / 1000);
}

// a snapshot (checks, the HUD, docs)
export function objState() {
  const tg = objTargetNow();
  return { on: S.on, id: S.id, title: S.title, subtitle: S.subtitle, crew: S.on ? S.crew : "", src: S.src, job: S.job, defaults: S.defaults, cur: S.cur, ver: S.ver,
    steps: S.steps.map((s) => ({ id: s.id, text: s.text, kind: s.kind, done: s.done, current: S.on && s.i === S.cur, have: s.have, count: s.count, at: at(s.at) })),
    target: tg, route: G.has ? G.route.map((p) => p.slice()) : [], left: G.has ? G.left : null, near: G.near, plans: G.plans,
    timer: S.on ? timerLeft() : null, markers: S.markers.map((m) => ({ kind: m.kind, label: m.label, at: at(m.at) })),
    card: S.card > 0, end: S.end && S.end.t > 0 ? { ...S.end } : null, beacon: !!(beacon && beacon.visible),
    beaconY: beacon && beacon.visible ? beacon.position.y : null, indoor: !!(beacon && beacon.visible && G.in),
    markerYs: inst && inst.visible ? markYs.slice(0, instN) : [] };
}

/* ---------------------------------------------------------------- per frame (35e-step-hud.js) */
export function stepObjectives(dt, fpos) {
  S.t += dt;
  if (S.card > 0) { S.card -= dt; if (S.card <= 0) bump(); }
  if (S.end && S.end.t > 0) { S.end.t -= dt; if (S.end.t <= 0) { bump(); idleSent = false; } }
  if (!idleSent && !S.on && !(S.end && S.end.t > 0)) { idleSent = true; for (const f of IDLE) { try { f(); } catch (e) { console.error(e); } } }
  if (fpos) { fx = fpos.x; fz = fpos.z; }
  sky = S.on ? skyNow() : null;
  const tg = S.on ? objTargetNow() : null;
  if (tg && fpos) {
    if (!G.has || Math.hypot(tg[0] - G.x, tg[1] - G.z) > 6) {   // a new or moved target: a fresh route
      G.x = tg[0]; G.z = tg[1]; G.gy = landHeightAt(tg[0], tg[1], 60); G.has = true;
      planGuide(G, fx, fz);
    } else followRoute(G, dt, fx, fz);
    // the light column's floor: the ground, or the room's floor high above it (an inside: a target with a height, or
    // close to you while you're up there)
    const fy = floorAt(tg, G.gy);
    G.y = fy; G.in = fy - G.gy > SKY_Y;
    G.near = Math.hypot(G.x - fx, G.z - fz) < guideArrive() + 2;
  } else if (G.has && !tg) { G.has = false; G.route = []; }
  try { updateWorld(dt); } catch (e) { if (!worldErr) { worldErr = true; console.error(e); } }   // never take the frame down
  renderHud();
}
let worldErr = false;

/* ---------------------------------------------------------------- the world: beacon and markers (built lazily) */
let beacon = null, inst = null, instN = 0;
const INDOOR_COL = 2.8;   // the light column's height inside a room (the insides are 3-3.8 m tall)
const markYs = [];        // each drawn marker's floor (checks)
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _c = new THREE.Color(), _up = new THREE.Vector3(0, 1, 0);
function buildBeacon() {
  const mat = new THREE.MeshBasicMaterial({ color: 0xe9c46a, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide });
  const g = new THREE.Group();
  const col = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 60, 12, 1, true), mat);
  col.position.y = 30;
  const ring = new THREE.Mesh(new THREE.RingGeometry(2.4, 3.1, 32).rotateX(-Math.PI / 2), groundDecal(mat.clone(), 0.06));
  ring.position.y = 0.06;
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.9), new THREE.MeshBasicMaterial({ color: 0xe9c46a, fog: false }));
  gem.scale.set(1, 1.5, 1);
  g.add(col, ring, gem); g.userData = { col, ring, gem }; g.name = "objective-beacon";
  scene.add(g);
  return g;
}
function buildMarkers() {
  const m = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.55), new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false }), MAX_MARKERS);
  m.count = 0; m.frustumCulled = false; m.name = "objective-markers";
  scene.add(m);
  return m;
}
function updateWorld() {
  const show = S.on && G.has;
  if (show && !beacon) beacon = buildBeacon();
  if (beacon) {
    beacon.visible = show;
    if (show) {
      const d = Math.hypot(G.x - fx, G.z - fz), pulse = 0.5 + 0.5 * Math.sin(S.t * 3);
      beacon.position.set(G.x, G.y, G.z);
      // inside a room: a short column under its ceiling and the gem at head height; outside: the tall column
      const col = beacon.userData.col;
      if (G.in) { col.scale.y = INDOOR_COL / 60; col.position.y = INDOOR_COL / 2; } else { col.scale.y = 1; col.position.y = 30; }
      col.material.opacity = (0.14 + 0.1 * pulse) * THREE.MathUtils.clamp(d / 25, 0.3, 1);
      beacon.userData.ring.material.opacity = 0.3 + 0.3 * pulse;
      const gem = beacon.userData.gem; gem.position.y = (G.in ? 2.1 : 4.2) + (G.in ? 0.12 : 0.35) * Math.sin(S.t * 2.2); gem.rotation.y = S.t * 1.6;
    }
  }
  const n = S.on ? S.markers.length : 0;
  if (n && !inst) inst = buildMarkers();
  if (!inst) return;
  let k = 0;
  for (let i = 0; i < n; i++) {
    const m = S.markers[i], p = at(m.at);
    if (!p) continue;
    if (m.g == null || m.px !== p[0] || m.pz !== p[1]) { m.g = landHeightAt(p[0], p[1], 60); m.px = p[0]; m.pz = p[1]; }
    const y = floorAt(p, m.g), inside = y - m.g > SKY_Y;   // (inside a room: lower, under its ceiling)
    markYs[k] = y;
    _q.setFromAxisAngle(_up, S.t * 1.8 + i);
    _p.set(p[0], y + (inside ? 1.7 : 2.6) + (inside ? 0.1 : 0.25) * Math.sin(S.t * 2.4 + i), p[1]); if (inside) _s.set(0.7, 1, 0.7); else _s.set(1, 1.4, 1);
    inst.setMatrixAt(k, _m.compose(_p, _q, _s));
    inst.setColorAt(k, _c.set(KIND_COL[m.kind] || OBJ_COL));
    k++;
  }
  if (k !== instN || k) { inst.count = k; instN = k; inst.instanceMatrix.needsUpdate = true; if (inst.instanceColor) inst.instanceColor.needsUpdate = true; }
  inst.visible = k > 0;
}

/* ---------------------------------------------------------------- maps */
// minimap (inside its rotated, scaled transform, like drawWaypointMini): route, the target pinned to the rim, markers
export function drawObjMini(g, x0, z0, MS, zoom, R) {
  if (!S.on) return;
  for (const m of S.markers) {
    const p = at(m.at);
    if (!p) continue;
    const dx = (x0 - p[0]) * MS, dy = (z0 - p[1]) * MS;
    if (Math.hypot(dx, dy) > R) continue;
    const r = 3.6 / zoom;
    g.fillStyle = KIND_COL[m.kind] || OBJ_COL; g.strokeStyle = "#15151c"; g.lineWidth = 1.2 / zoom;
    g.beginPath(); g.moveTo(dx, dy - r); g.lineTo(dx + r, dy); g.lineTo(dx, dy + r); g.lineTo(dx - r, dy); g.closePath(); g.fill(); g.stroke();
  }
  if (!G.has) return;
  drawRouteMini(g, G.near ? [] : G.route, G.x, G.z, x0, z0, MS, zoom, R, OBJ_COL, "rgba(34,26,6,0.8)");
}
// full map (X, Y: world -> screen px)
export function drawObjBig(g, X, Y, x0, z0) {
  if (!S.on) return;
  const label = (txt, x, y, col) => { g.font = "700 11px ui-sans-serif, system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
    g.lineWidth = 3; g.strokeStyle = "rgba(10,10,18,0.85)"; g.strokeText(txt, x, y); g.fillStyle = col; g.fillText(txt, x, y); };
  for (const m of S.markers) {
    const p = at(m.at);
    if (!p) continue;
    const x = X(p[0]), y = Y(p[1]), r = 6;
    g.fillStyle = KIND_COL[m.kind] || OBJ_COL; g.strokeStyle = "#15151c"; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(x, y - r); g.lineTo(x + r, y); g.lineTo(x, y + r); g.lineTo(x - r, y); g.closePath(); g.fill(); g.stroke();
    if (m.label) label(m.label, x, y - 13, KIND_COL[m.kind] || OBJ_COL);
  }
  if (!G.has) return;
  const s = curStep(), txt = (s ? s.text.toUpperCase().slice(0, 34) : S.title) + (G.route.length && !G.near ? " · " + fmtD(G.left) : "");
  drawRouteBig(g, X, Y, x0, z0, G.route, G.x, G.z, OBJ_COL, "rgba(34,26,6,0.75)", txt, "#F3E2B4");
}

/* ---------------------------------------------------------------- the HUD (direct DOM; written only on changes) */
const DIM = "rgba(242,242,239,0.58)", FAINT = "rgba(242,242,239,0.36)", TXT = "#F2F2EF", GOOD = "#7BD389", BAD = "#EF6461", WARN = "#E2A365";
const MONO = "ui-monospace,SFMono-Regular,Menlo,monospace";
// the checklist panel: title, the last done step (ticked; older ones counted), the current step, the next two
export function objPanelHtml(st) {
  if (!st || !st.on) return "";
  const rows = [], done = st.steps.filter((s) => s.done), cur = st.steps.find((s) => s.current), next = st.steps.filter((s) => !s.done && !s.current).slice(0, 2);
  if (done.length > 1) rows.push(`<div class="ddobj-old" style="color:${FAINT};font-size:10.5px;padding-left:19px">${done.length - 1} done</div>`);
  if (done.length) {
    const d = done[done.length - 1];
    rows.push(`<div class="ddobj-done" style="display:flex;gap:7px;align-items:flex-start;color:${FAINT}"><span style="color:${GOOD};width:12px;flex-shrink:0">✓</span><span style="text-decoration:line-through;text-decoration-color:rgba(242,242,239,0.25)">${esc(d.text)}</span></div>`);
  }
  if (cur) {
    const prog = cur.count > 0 ? `<span style="margin-left:auto;padding-left:8px;font-family:${MONO};color:${OBJ_COL};font-weight:700">${Math.min(cur.have, cur.count)}/${cur.count}</span>` : "";
    const dist = st.left != null && !st.near && st.target ? `<div style="font-family:${MONO};font-size:10.5px;color:${DIM};margin-top:1px">${fmtD(st.left)}</div>` : "";
    rows.push(`<div class="ddobj-cur" style="display:flex;gap:7px;align-items:flex-start;color:${TXT};font-weight:650"><span style="width:12px;flex-shrink:0;color:${OBJ_COL}">▸</span><div style="flex:1;min-width:0"><div style="display:flex">${esc(cur.text)}${prog}</div>${dist}</div></div>`);
  }
  for (const s of next) rows.push(`<div class="ddobj-next" style="display:flex;gap:7px;align-items:flex-start;color:${FAINT}"><span style="width:12px;flex-shrink:0">○</span><span>${esc(s.text)}</span></div>`);
  const tl = st.timer;
  const timer = tl != null ? `<div style="display:flex;justify-content:space-between;margin-top:6px;padding-top:5px;border-top:1px solid rgba(255,255,255,0.09)"><span style="font-size:10px;letter-spacing:1.4px;color:${DIM}">TIME</span><span style="font-family:${MONO};font-weight:700;color:${tl <= 10 ? BAD : tl <= 30 ? WARN : TXT}">${fmtT(tl)}</span></div>` : "";
  return `<div style="font-size:10px;letter-spacing:1.6px;color:${OBJ_COL};font-weight:700">${esc((st.subtitle || "OBJECTIVE").toUpperCase())}</div>` +
    `<div style="font-size:13.5px;font-weight:750;letter-spacing:0.3px;margin:1px 0 6px;color:${TXT}">${esc(st.title)}</div>` +
    (st.crew ? `<div class="ddobj-crew" style="font-size:10px;letter-spacing:0.8px;color:${DIM};margin:-3px 0 6px">${esc(st.crew)}</div>` : "") +
    `<div style="display:flex;flex-direction:column;gap:4px;font-size:12px;line-height:1.3">${rows.join("")}</div>${timer}`;
}
// the title card on begin
export function objCardHtml(st) {
  if (!st || !st.on || !st.card) return "";
  const first = st.steps.find((s) => s.current);
  return `<div style="font-size:10.5px;letter-spacing:2.4px;color:${OBJ_COL};font-weight:700">${esc((st.subtitle || "NEW OBJECTIVE").toUpperCase())}</div>` +
    `<div style="font-size:26px;font-weight:800;letter-spacing:1.5px;margin-top:2px">${esc(st.title.toUpperCase())}</div>` +
    (first ? `<div style="font-size:13px;color:${DIM};margin-top:4px">${esc(first.text)}</div>` : "");
}
// the pass / fail card: "JOB DONE · $12,500" / "FAILED · the target got away"
export function objEndHtml(st) {
  const e = st && st.end;
  if (!e) return "";
  const col = e.tone === "good" ? GOOD : e.tone === "bad" ? BAD : OBJ_COL;
  const tail = e.pass && e.payout > 0 ? money(e.payout) : !e.pass && e.reason ? e.reason : "";
  return `<div style="font-size:10.5px;letter-spacing:2.4px;color:${DIM};font-weight:700">${esc(e.title.toUpperCase())}</div>` +
    `<div style="font-size:24px;font-weight:800;letter-spacing:1.5px;color:${col};margin-top:2px">${esc(e.headline)}${tail ? `<span style="color:${TXT}"> · ${esc(tail)}</span>` : ""}</div>` +
    (e.pass && e.reason ? `<div style="font-size:12.5px;color:${DIM};margin-top:3px">${esc(e.reason)}</div>` : "") +
    e.lines.map((l) => `<div style="font-size:12px;color:${DIM};margin-top:2px">${esc(l)}</div>`).join("");
}
const last = { panel: "", card: "", end: "" };
function put(ref, k, html) {
  const el = ref && ref.current;
  if (!el) return;
  if (last[k] !== html) { last[k] = html; el.innerHTML = html; }
  const d = html ? "block" : "none";
  if (el.style.display !== d) el.style.display = d;
}
let hudKey = "";
function renderHud() {
  // rebuild only when something shown changed: the state, the distance (10 m steps) or the timer (whole seconds)
  const tl = S.on ? timerLeft() : null;
  const key = S.ver + "|" + (G.has && !G.near ? Math.round(G.left / 10) : -1) + "|" + (tl == null ? -1 : Math.ceil(tl)) + "|" + (S.card > 0) + "|" + !!(S.end && S.end.t > 0);
  if (key === hudKey) return;
  hudKey = key;
  const st = objState();
  put(ui.objRef, "panel", objPanelHtml(st));
  put(ui.objCardRef, "card", objCardHtml(st));
  put(ui.objEndRef, "end", objEndHtml(st));
}

/* ---------------------------------------------------------------- audit */
// sources register a lister: () => [{ id, kind: "activity" | "mission", file, defaults: true when it has only the
// made-up step }] (activity.js, missions/engine.js)
const SOURCES = new Map();
export function registerObjSource(name, f) { SOURCES.set(name, f); }
// which activities and missions still show only default objective steps, grouped by the file that registers them
export function objAudit() {
  const out = { total: 0, defaults: 0, byFile: {}, ids: [] };
  for (const f of SOURCES.values()) {
    let rows = [];
    try { rows = f() || []; } catch { rows = []; }
    for (const r of rows) {
      out.total++;
      if (!r.defaults) continue;
      out.defaults++; out.ids.push(r.id);
      (out.byFile[r.file || "?"] ||= []).push(r.id);
    }
  }
  return out;
}
// a fresh game (new session): no tracker
export function resetObjectives() { objClear(); S.end = null; S.lastEnd = null; G.has = false; G.route = []; if (beacon) beacon.visible = false; if (inst) inst.visible = false; }

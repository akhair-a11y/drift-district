// Stage 22.3: HELICOPTER RACING (built on the activity manager, activity.js).
// Three routes through the city skyline, each starting on a heliport apron (walk, drive or fly onto it, ENTER):
//  - SKYLINE SLALOM: between the downtown towers (above the low roofs, below the tall ones), a climb over the top of the tallest tower and a dive, finish on a helipad;
//  - HELIPAD HOP: from heliport to heliport, low over the pads and up over the middle of the city;
//  - RING ROAD RUSH: low and fast round the outer roads.
// Everyone gets their own race helicopter (the normal one, flight unchanged), hovering at a start slot over the
// apron and held there through the countdown. Fly through the rings in order: the next ring glows, the one after
// is faint, the minimap and map show the way. First through the last ring wins; solo it's a time trial with
// your best time kept on this device. Weapons (the heli guns too), police and the cheat are off while it runs.
// Every ring is in activity-places.js (one place per route, rings worked out from the street grid), so the
// map makeover (stage 27) can move a route; check:heliroute flies each one and checks it clears the buildings.
import * as THREE from "three";
import { scene } from "./00-scene.js";
import { bcen, roadPos } from "./01-city-layout.js";
import { attachHeadlights, buildHeli, car, disposeVehicle, ownCar, set_car } from "./04-vehicles.js";
import { session } from "./05-player.js";
import { flash } from "./14-law-loop.js";
import { actFmt, dismountNow, registerActivity, seatNow } from "./activity.js";
import { definePlace, piece, place } from "./activity-places.js";
import { NEWMAP } from "./map-mode.js";
import { heliRoute, heliSite } from "./world-heli.js";
import { objRun } from "./obj-run.js";   // 40.6: the objective tracker's steps

export const HR = { ringR: 7, hitR: 8.5, startY: 16, mp: 240, solo: 180, crashT: 1.2 };

// the routes: [id, name, heliport block, colour, rings as [x, z, y] in world metres (from the street grid)]
// b(i) = a block's centre, r(i) = a road's centre line, so rings sit over roads, between the towers
const ROUTES = [
  ["heli-skyline", "SKYLINE SLALOM", [12, 7], "#4ad6ff", (b, r) => [[r(11), r(7), 30], [r(9), r(7), 40], [r(8), r(7), 48], [r(8), r(5), 50], [r(6), r(5), 48], [r(6), r(7), 50], [r(6), r(6), 160], [b(6), b(6), 166], [r(7), r(7), 152], [r(7), r(9), 50], [r(9), r(9), 45], [r(9), r(11), 30], [b(8) - 3, b(12) - 3, 12]]],
  ["heli-hop", "HELIPAD HOP", [1, 2], "#b98cff", (b, r) => [[b(5) - 3, b(1) - 3, 12], [r(7), r(3), 35], [r(7), r(6), 40], [r(7), r(7), 36], [r(5), r(7), 30], [r(3), r(8), 24], [b(2) - 3, b(9) - 3, 12], [r(1), r(6), 26], [b(0) - 3, b(5) - 3, 10]]],
  ["heli-ringroad", "RING ROAD RUSH", [13, 10], "#ffb44a", (b, r) => [[r(14), r(8), 14], [r(14), r(4), 12], [r(14), r(1), 14], [r(14), r(0), 14], [r(12), r(0), 12], [r(8), r(0), 16], [r(4), r(0), 12], [r(2), r(1), 20], [b(5) - 3, b(1) - 3, 10]]],
];
// hovering start slots over the apron, clear of the parked heli and the tower (local to the heliport's centre)
const SLOTS = [[-6, 7], [7, -6], [-7, -12], [-13, 6]];
// the new map (stage 27): each race starts on a heliport and follows the roads past the places it names; rings and
// heights are worked out from the buildings as built (world-heli.js)
const NEW_ROUTES = {
  "heli-skyline": { from: "hp-pd", via: [[205, -55], "plaza", [109, -55], "hotel", "parking", [200, 30], "hp-pd"], base: 34, step: 90, end: "pad" },
  "heli-hop": { from: "hp-park", via: ["hp-main", "skatepark", "hp-creek", "diner", "hp-park"], base: 26, step: 95, end: "pad" },
  "heli-ringroad": { from: "hp-docks", via: [[300, -250], [112, -232], [-6, -226], [-122, -224], [-280, -240], "hp-creek"], base: 16, step: 100, end: "pad" },
};

export const HELI_RACES = [];
const pbKey = (id) => "dd-heli-pb-" + id;
function getPB(id) { try { const v = parseFloat(globalThis.localStorage && localStorage.getItem(pbKey(id))); return v > 0 ? v : 0; } catch { return 0; } }
function setPB(id, s) { try { if (globalThis.localStorage) localStorage.setItem(pbKey(id), String(s)); } catch { /* private mode */ } }

// ring meshes: one bright (next), one faint (after), shared geometry; made on first use, hidden when idle
let ringGeo = null, ringNext = null, ringAfter = null;
function ringMeshes() {
  if (ringNext) return;
  ringGeo = new THREE.TorusGeometry(HR.ringR, 0.55, 8, 40);
  const mk = (op) => { const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false })); m.visible = false; m.frustumCulled = false; scene.add(m); return m; };
  ringNext = mk(0.95); ringAfter = mk(0.32);
}
const _z = new THREE.Vector3(0, 0, 1), _d = new THREE.Vector3();
function placeRing(m, rings, k, col) {
  if (k >= rings.length) { m.visible = false; return; }
  const R = rings[k], P = k > 0 ? rings[k - 1] : null;
  m.position.set(R.x, R.y, R.z);
  if (P) _d.set(R.x - P.x, R.y - P.y, R.z - P.z); else _d.set(0, 0, 1);
  if (_d.lengthSq() < 1e-6) _d.set(0, 0, 1);
  m.quaternion.setFromUnitVectors(_z, _d.normalize());
  m.material.color.set(k === rings.length - 1 ? "#ffffff" : col);
  m.visible = true;
}
// did the heli pass through the ring this frame? (closest point of the frame's path to the ring's centre)
function crossed(a, b, R) {
  const vx = b.x - a.x, vy = b.y - a.y, vz = b.z - a.z, L = vx * vx + vy * vy + vz * vz;
  let t = L > 1e-9 ? ((R.x - a.x) * vx + (R.y - a.y) * vy + (R.z - a.z) * vz) / L : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(a.x + vx * t - R.x, a.y + vy * t - R.y, a.z + vz * t - R.z) < HR.hitR;
}
export const heliRings = (id) => piece(id, "rings");
export const heliSlots = (id) => piece(id, "slots");

let done = false;
export function registerHeliRaces() {
  if (done) return;
  done = true;
  for (const [id, name, [bi, bj], col, ringsOf] of ROUTES) {
    // the start: the heliport's apron. Rings and slots are stored relative to it (pieces), so moving it moves the route
    if (NEWMAP) {
      const spec = NEW_ROUTES[id];
      let R = null;
      const route = () => R || (R = heliRoute(spec));
      definePlace({
        id, name, at: () => [heliSite(spec.from).x, heliSite(spec.from).z], h: 0, r: 9, col, exit: [6, 6], y: () => heliSite(spec.from).y || 0,
        pieces: (p) => ({
          rings: route().rings.map(([x, z, y]) => [x - p.x, z - p.z, y]),
          slots: SLOTS.map(([x, z]) => [x, z, route().y + HR.startY]),
        }),
      });
      HELI_RACES.push(registerActivity(makeRace(id, name, col)));
      continue;
    }
    definePlace({
      id, name, at: () => [bcen(bi), bcen(bj)], h: 0, r: 9, col, exit: [6, 6],
      pieces: (p) => ({
        rings: ringsOf(bcen, (i) => roadPos[i]).map(([x, z, y]) => [x - p.x, z - p.z, y]),
        slots: SLOTS.map(([x, z]) => [x, z, HR.startY]),
      }),
    });
    HELI_RACES.push(registerActivity(makeRace(id, name, col)));
  }
}

// 40.6: the tracker's steps: the rings in order (count, the next one as the target), then the finish ring
function heliSteps(id, ctx) {
  const ring = (k) => () => { const D = ctx && ctx.data, R = D && D.rings, q = R && R[Math.min(k == null ? D.k : k, R.length - 1)]; return q ? [q.x, q.z] : null; };
  return [
    { id: "rings", text: "Fly through the rings in order", kind: "drive", at: ring(null), count: Math.max(1, heliRings(id).length - 1) },
    { id: "finish", text: "Fly through the finish ring", kind: "win", at: ring(1e9) },
  ];
}

function makeRace(id, name, col) {
  return {
    objectives: (ctx) => heliSteps(id, ctx),
    id, name, col, min: 1, max: 4, solo: true, scoreLabel: "TIME",
    blurb: "Fly the rings in order. First through the last one wins.",
    duration: (ctx) => (ctx.solo ? HR.solo : HR.mp),
    noPolice: true, noWeapons: true, noCheats: true, restore: true, lowWins: true,
    rules(ctx) {
      const pb = getPB(id), n = heliRings(id).length;
      return [`${n} rings: the next glows, the one after is faint.`, "W / S fly, A / D turn, Space up, Shift down.", ctx.solo ? (pb ? `Time trial · your best ${actFmt(pb)}` : "Time trial · set your first time") : "First through the last ring wins."];
    },
    setup(ctx) {
      const D = ctx.data, rings = heliRings(id), slots = heliSlots(id), s = slots[ctx.slot % slots.length];
      ringMeshes();
      D.rings = rings; D.k = 0; D.crashT = 0; D.best = getPB(id);
      // my race helicopter, hovering at my slot facing the first ring
      const v = buildHeli(new THREE.Color(col).getHex());
      v.raceHeli = true;
      v.pos.set(s.x, s.y, s.z); v.heading = Math.atan2(rings[0].x - s.x, rings[0].z - s.z);
      v.spool = 1; v.vy = 0; v.coll = 0; v.airborne = true;
      v.group.position.copy(v.pos); v.group.rotation.y = v.heading;
      D.heli = v; D.slot = { x: s.x, y: s.y, z: s.z, h: v.heading };
      seatNow(v);
      D.last = v.pos.clone();
      placeRing(ringNext, rings, 0, col); placeRing(ringAfter, rings, 1, col);
      ctx.setExtra(0);
    },
    // held at the start slot through the countdown, rotor spinning
    stepCount(dt, ctx) {
      const v = ctx.data.heli, s = ctx.data.slot;
      if (!v) return;
      v.pos.set(s.x, s.y, s.z); v.vel.set(0, 0, 0); v.vy = 0; v.coll = 0; v.spool = 1; v.heading = s.h; v.yawV = 0;
      v.group.position.copy(v.pos); v.group.rotation.y = v.heading;
      ctx.data.last.copy(v.pos);
    },
    step(dt, ctx) {
      const D = ctx.data, v = D.heli, rings = D.rings;
      // out of it: the heli wrecked (you crashed), or you left it on the ground
      if (!v || v.wreck || v.health <= 0) { D.crashT += dt; if (D.crashT > HR.crashT) { ctx.lose("CRASHED"); return; } }
      const me = session.mode === "drive" && car === v ? v.pos : null;
      if (me) {
        if (crossed(D.last, me, rings[D.k])) {
          D.k++;
          ctx.setExtra(D.k);
          if (D.k >= rings.length) {
            const t = ctx.t;
            ctx.finish(t);
            if (ctx.solo && (!D.best || t < D.best)) { setPB(id, t); flash(`NEW BEST · ${actFmt(t)}`, "#ffd34d", 3); }
            ringNext.visible = ringAfter.visible = false;
            return;
          }
          flash(D.k === rings.length - 1 ? "LAST RING" : `RING ${D.k} / ${rings.length}`, col, 1);
          placeRing(ringNext, rings, D.k, col); placeRing(ringAfter, rings, D.k + 1, col);
        }
        D.last.copy(me);
      } else if (v && !v.wreck) D.last.copy(v.pos);
      { const T = objRun(ctx, id); T.step(D.k >= rings.length - 1 ? 1 : 0); if (D.k < rings.length - 1) T.progress(D.k, rings.length - 1); }   // 40.6
      // the HUD line: ring count, distance, climb or dive, your place
      const R = rings[D.k], p = me || v.pos;
      const dist = Math.hypot(R.x - p.x, R.z - p.z), dy = R.y - p.y;
      let place = 1;
      for (const q of ctx.peers()) if (!q.gone && (q.done === 1 || (q.done === 0 && (Number(q.extra) || 0) > D.k))) place++;
      const n = ctx.members.length;
      ctx.hud(`ring ${D.k + 1} / ${rings.length} · ${Math.round(dist)} m${Math.abs(dy) > 6 ? (dy > 0 ? ` · ▲ up ${Math.round(dy)} m` : ` · ▼ down ${Math.round(-dy)} m`) : ""}${n > 1 ? ` · ${place}${["st", "nd", "rd"][place - 1] || "th"} of ${n}` : D.best ? ` · best ${actFmt(D.best)}` : ""}${me ? "" : " · get back in your helicopter"}`);
    },
    cleanup(ctx) {
      const D = ctx.data, v = D.heli;
      if (ringNext) ringNext.visible = ringAfter.visible = false;
      if (!v) return;
      if (car === v) {
        if (session.mode === "drive") dismountNow(v.pos.x, v.pos.z, v.heading);
        set_car(ownCar); attachHeadlights(ownCar);
      }
      disposeVehicle(v);
      D.heli = null;
    },
    drawMini(g, fx, fz, MS, zoom, R, ctx) {
      const D = ctx.data;
      if (!D.rings || D.k >= D.rings.length) return;
      g.lineWidth = 1.6 / zoom; g.strokeStyle = col + "88";
      g.beginPath();
      for (let k = D.k; k < D.rings.length; k++) { const q = D.rings[k], x = (fx - q.x) * MS, y = (fz - q.z) * MS; if (k === D.k) g.moveTo(x, y); else g.lineTo(x, y); }
      g.stroke();
      for (const [k, rad, a] of [[D.k + 1, 3.2, 0.5], [D.k, 5, 1]]) {
        const q = D.rings[k];
        if (!q) continue;
        let x = (fx - q.x) * MS, y = (fz - q.z) * MS;
        const L = Math.hypot(x, y);
        if (L > R) { if (k !== D.k) continue; x *= R / L; y *= R / L; }
        g.globalAlpha = a; g.fillStyle = k === D.rings.length - 1 ? "#ffffff" : col; g.strokeStyle = "#15151c";
        g.beginPath(); g.arc(x, y, rad / zoom, 0, Math.PI * 2); g.fill(); g.stroke(); g.globalAlpha = 1;
      }
    },
    drawBig(dot, label, ring, ctx) {
      const D = ctx.data;
      if (!D.rings) return;
      for (let k = D.k; k < D.rings.length; k++) {
        const q = D.rings[k];
        ring(q.x, q.z, HR.ringR, k === D.k ? col : "#8a8f99");
        label(k === D.rings.length - 1 ? "FINISH" : String(k + 1), q.x, q.z, k === D.k ? col : "#c9ccd2", -12);
      }
    },
  };
}

// the route's place for checks and the map work
export const heliPlace = (id) => place(id);

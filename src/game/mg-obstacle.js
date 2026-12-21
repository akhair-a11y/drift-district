// Stage 22.4: OBSTACLE COURSE (built on the activity manager, activity.js).
// A sky course floating over the Stunt Park (block 3,3), high enough that stunt cars still jump underneath.
// It only exists while someone is playing it: the platforms switch on for the players (and show, without
// collisions, to friends who aren't playing), so free roam and the park are exactly as before the rest of the time.
// The way round: start platform, stepping stones (jump gaps), a narrow walkway, checkpoint 1, a sloped ramp up,
// two rotating barriers (jump them or time them; they knock you off), a sliding platform, checkpoint 2, a wall to
// climb, checkpoint 3, a lift up, a last jump to the finish. Fall off and you're back on your latest checkpoint
// before you land. Up to 4 players, first to the finish wins; solo it's a time trial with your best time kept.
// The moving parts run on the shared world clock, so friends see them in the same place. They carry you through
// the game's usual "standing on something that moves" code (moving-tops.js, read by vehicleTopAt in 05-player.js).
// Every piece is local to the place "obstacle" (activity-places.js), so the map makeover can move the course.
import * as THREE from "three";
import { scene } from "./00-scene.js";
import { addCollider, lastCollider } from "./01-city-layout.js";
import { siteXZ } from "./world-sites.js";
import { player, session } from "./05-player.js";
import { flash } from "./14-law-loop.js";
import { pl } from "./18-combat-core.js";
import { actFmt, dismountNow, onActivityTick, registerActivity } from "./activity.js";
import { definePlace, place, toWorld } from "./activity-places.js";
import { MOVING_TOPS } from "./moving-tops.js";
import { objRun } from "./obj-run.js";   // 40.6: the objective tracker's steps

export const OB = { id: "obstacle", fallY: 7, mp: 240, solo: 180, knock: 5.5, hop: 3.2, knockCool: 0.7, barLo: 0.3, barHi: 1.0, barR: 0.55, thick: 0.6 };

// ---- the course, local to the park's centre (x across, z along; y = the top you stand on)
// platforms: [cx, cz, top, w, l, kind]  kind: 0 start, 1 stone, 2 walkway, 3 checkpoint, 4 plain, 5 climb wall, 6 finish
const PLATS = [
  [-12, -12, 9, 6, 6, 0],            // start (4 slots)
  [-12, -5.5, 9.3, 4, 4, 1],         // stepping stones (Dec 14, his report: made doable): 4 m stones, 1.5 m gaps,
  [-13.5, 0, 9.7, 4, 4, 1],          //   zig-zag, each 0.4 m higher; a walk or sprint jump from anywhere in the
  [-11.5, 5.5, 10.1, 4, 4, 1],       //   last 1.5 m before the edge lands on the next one (check:obstacle sweeps it)
  [-11, 9, 10.1, 1, 3, 2],           // narrow walkway
  [-12, 13, 10.1, 6, 5, 3],          // checkpoint 1
  [6, 13, 12.5, 14, 6, 4],           // the barrier deck
  [11.5, -11, 12.5, 5, 6, 3],        // checkpoint 2
  [5.5, -12, 14.2, 7, 6, 5],         // climb wall (1.7 m above checkpoint 2) = checkpoint 3 on top
  [-6.25, -12, 17.5, 5, 4, 6],       // finish (1.35 m jump from the lift at the top)
];
// sloped ramp: [x0, x1, z0, z1, from top, to top, steps] rising along +x (stepped colliders under one smooth slab)
const RAMPS = [[-9, -1, 11.5, 14.5, 10.1, 12.5, 16]];
// moving platforms: [cx0, cz0, top0, cx1, cz1, top1, w, l, period, dwell, phase]
const MOVERS = [
  [11.5, 8.6, 12.5, 11.5, -6.6, 12.5, 3, 3, 12, 2, 0],      // slides between the barrier deck and checkpoint 2
  [-0.4, -12, 14.2, -0.4, -12, 17.5, 4, 4, 11, 2.5, 3],     // lift from checkpoint 3 up to the finish level
];
// rotating barriers: [pivot x, pivot z, floor top, half length, rad/s]
const BARS = [[2.5, 13, 12.5, 2.9, 1.1], [8.5, 13, 12.5, 2.9, -1.3]];
// checkpoints: [x, z, y, heading] (0 = start; the last platform of each section). Heading: 0 = +z, PI/2 = +x
const CPS = [[-12, -12, 9, 0], [-12.5, 13, 10.1, Math.PI / 2], [11.5, -11.5, 12.5, -Math.PI / 2], [5, -12, 14.2, -Math.PI / 2]];
const CP_PLAT = [0, 5, 7, 8];   // which platform each checkpoint is
const FINISH = 9;
const SLOTS = [[-13.5, -13.5], [-10.5, -13.5], [-13.5, -10.5], [-10.5, -10.5]];
const COLS = [0x3d8bff, 0xe0a040, 0xd8d0c0, 0x5ad17a, 0x9aa3b0, 0xc8783c, 0xffffff];

const pbKey = "dd-obstacle-pb";
function getPB() { try { const v = parseFloat(globalThis.localStorage && localStorage.getItem(pbKey)); return v > 0 ? v : 0; } catch { return 0; } }
function setPB(s) { try { if (globalThis.localStorage) localStorage.setItem(pbKey, String(s)); } catch { /* private mode */ } }

// ---- the built course (made on first use; remade if the map work moved the place)
let C = null;
// a local rectangle -> world [x0, x1, z0, z1] (the place turns in quarter turns; colliders stay axis-aligned)
function rectW(p, lx0, lx1, lz0, lz1) {
  const a = toWorld(p, lx0, lz0), b = toWorld(p, lx1, lz1);
  return [Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[1], b[1])];
}
function col(r, top, y0) { addCollider(r[0], r[1], r[2], r[3], top, y0); const c = lastCollider; c.off = true; c.course = true; return c; }
function build() {
  const p = place(OB.id);
  const key = `${p.x},${p.z},${p.h}`;
  if (C && C.key === key) return C;
  if (C) { for (const c of C.cols) c.off = true; scene.remove(C.group); for (const m of C.movers) m.top.on = false; }
  const group = new THREE.Group();
  group.position.set(p.x, 0, p.z); group.rotation.y = p.h; group.visible = false;
  const mats = COLS.map((c, k) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.55, metalness: 0.2, emissive: c, emissiveIntensity: k === 6 ? 0.5 : 0.12 }));
  const box = new THREE.BoxGeometry(1, 1, 1);
  const cols = [], plats = [];
  PLATS.forEach(([cx, cz, top, w, l, kind], k) => {
    const th = kind === 5 ? top - CPS[2][2] + OB.thick : OB.thick;   // the wall reaches down to the deck it rises from
    const m = new THREE.Mesh(box, mats[kind]);
    m.scale.set(w, th, l); m.position.set(cx, top - th / 2, cz);
    m.castShadow = m.receiveShadow = true;
    group.add(m);
    const r = rectW(p, cx - w / 2, cx + w / 2, cz - l / 2, cz + l / 2);
    cols.push(col(r, top, top - th));
    plats.push({ k, kind, top, r });
  });
  for (const [x0, x1, z0, z1, y0, y1, n] of RAMPS) {
    const L = x1 - x0, H = y1 - y0, sl = L / n;
    for (let k = 0; k < n; k++) cols.push(col(rectW(p, x0 + k * sl, x0 + (k + 1) * sl, z0, z1), y0 + (H * (k + 1)) / n, y0 - OB.thick));
    const m = new THREE.Mesh(box, mats[4]);
    const len = Math.hypot(L, H);
    m.scale.set(len, OB.thick, z1 - z0);
    m.position.set((x0 + x1) / 2, (y0 + y1) / 2 - OB.thick / 2 + H / n / 2, (z0 + z1) / 2);
    m.rotation.z = Math.atan2(H, L);
    m.castShadow = m.receiveShadow = true;
    group.add(m);
  }
  const movers = MOVERS.map(([ax, az, ay, bx, bz, by, w, l, P, dwell, ph]) => {
    const m = new THREE.Mesh(box, mats[1]);
    m.scale.set(w, OB.thick, l);
    m.castShadow = m.receiveShadow = true;
    group.add(m);
    const top = { pos: new THREE.Vector3(), heading: p.h, halfW: w / 2, halfL: l / 2, vel: new THREE.Vector3(), on: false, course: true };
    MOVING_TOPS.push(top);
    return { a: [ax, az, ay], b: [bx, bz, by], P, dwell, ph, mesh: m, top, w, l, u: 0 };
  });
  const bars = BARS.map(([px, pz, top, half, w]) => {
    const g = new THREE.Group();
    g.position.set(px, top, pz);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, OB.barHi + 0.2, 10), mats[5]);
    post.position.y = (OB.barHi + 0.2) / 2;
    const arm = new THREE.Mesh(box, new THREE.MeshStandardMaterial({ color: 0xff4a3d, emissive: 0xff4a3d, emissiveIntensity: 0.35, roughness: 0.4 }));
    arm.scale.set(half * 2, OB.barHi - OB.barLo, 0.35); arm.position.y = (OB.barLo + OB.barHi) / 2;
    arm.castShadow = true;
    g.add(post, arm);
    group.add(g);
    return { px, pz, top, half, w, g, a: 0 };
  });
  // checkpoint and finish markers: a glowing ring on each, the next one bright
  const ringGeo = new THREE.TorusGeometry(1.4, 0.12, 6, 28);
  const marks = [...CPS.slice(1), [-6, -12, 17.5, 0]].map(([x, z, y]) => {
    const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffd34d, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
    m.rotation.x = Math.PI / 2; m.position.set(x, y + 0.08, z);
    group.add(m);
    return m;
  });
  scene.add(group);
  C = { key, p, group, cols, plats, movers, bars, marks, on: false };
  return C;
}

const smooth = (s) => s * s * (3 - 2 * s);
// 0..1 along a mover's path: wait at each end, ease across
function moverU(m, now) {
  const P = m.P, half = P / 2, tr = half - m.dwell, u = (((now + m.ph) % P) + P) % P;
  if (u < m.dwell) return 0;
  if (u < half) return smooth((u - m.dwell) / tr);
  if (u < half + m.dwell) return 1;
  return 1 - smooth((u - half - m.dwell) / tr);
}
function placeMovers(now, dt) {
  const p = C.p;
  for (const m of C.movers) {
    const u = moverU(m, now);
    const lx = m.a[0] + (m.b[0] - m.a[0]) * u, lz = m.a[1] + (m.b[1] - m.a[1]) * u, y = m.a[2] + (m.b[2] - m.a[2]) * u;
    m.mesh.position.set(lx, y - OB.thick / 2, lz);
    const [x, z] = toWorld(p, lx, lz), t = m.top;
    if (dt > 0) t.vel.set((x - t.pos.x) / dt, (y - t.pos.y) / dt, (z - t.pos.z) / dt);
    t.pos.set(x, y, z);
    m.u = u;
  }
  for (const b of C.bars) { b.a = b.w * now; b.g.rotation.y = b.a; }
}

// is a world point standing on platform k?
function onPlat(k, x, y, z, pad = 0) {
  const q = C.plats[k];
  return x >= q.r[0] - pad && x <= q.r[1] + pad && z >= q.r[2] - pad && z <= q.r[3] + pad && Math.abs(y - q.top) < 0.35;
}
function cpWorld(k) {
  const [lx, lz, y, h] = CPS[k];
  const [x, z] = toWorld(C.p, lx, lz);
  return { x, y, z, h: h + C.p.h };
}
// put me (on foot) at a spot on the course, standing still
function putOn(x, y, z, h) {
  if (session.mode !== "foot") dismountNow(x, z, h);
  player.air = null; player.down = 0; player.tumble = null; player.vel.set(0, 0, 0);
  if (player.dvel) player.dvel.set(0, 0, 0);
  player.pos.set(x, y, z); player.heading = h; player.tilt = 0;
  pl.onObj = null; pl.kbx = pl.kbz = 0;
  player.rig.g.position.copy(player.pos); player.rig.g.rotation.set(0, player.heading, 0, "YXZ");
}

// the run in progress on this device (null when I'm not playing)
let R = null;
function respawn() {
  const at = R.fin ? finishSpot() : cpWorld(R.cp);
  putOn(at.x, at.y, at.z, at.h);
  R.falls++;
  R.knockT = 0.5;
  flash(R.fin ? "BACK ON THE FINISH" : R.cp ? `BACK TO CHECKPOINT ${R.cp}` : "BACK TO THE START", "#ffd38a", 1.2);
}
function finishSpot() { const [x, z] = toWorld(C.p, -6, -12); return { x, y: 17.5, z, h: C.p.h }; }

// the barriers: did one catch me? (2D distance to the arm, at arm height; jump it and you clear it)
function barHit(dt) {
  if (R.knockT > 0) { R.knockT -= dt; return; }
  const P = player.pos;
  for (const b of C.bars) {
    if (P.y < b.top - 0.2 || P.y > b.top + OB.barHi) continue;
    // the arm in local space: through the pivot, direction (cos a, -sin a) (three.js turns +x toward -z)
    const [lpx, lpz] = toLocal(P.x, P.z);
    const dx = lpx - b.px, dz = lpz - b.pz, ca = Math.cos(b.a), sa = -Math.sin(b.a);
    const along = THREE.MathUtils.clamp(dx * ca + dz * sa, -b.half, b.half);
    const ex = dx - along * ca, ez = dz - along * sa;
    if (Math.hypot(ex, ez) > OB.barR) continue;
    // pushed the way the arm is sweeping at that point (d/dt of along * (cos a, -sin a)), and a little off the arm
    const sx = -along * Math.sin(b.a) * b.w, sz = -along * Math.cos(b.a) * b.w;
    let kx = sx + (ex || 0) * 0.5, kz = sz + (ez || 0) * 0.5;
    const L = Math.hypot(kx, kz) || 1;
    kx /= L; kz /= L;
    const c = Math.cos(C.p.h), s = Math.sin(C.p.h), wx = kx * c + kz * s, wz = -kx * s + kz * c;
    player.air = { vx: wx * OB.knock, vz: wz * OB.knock, vy: OB.hop, chute: false, t: 0, hbPrev: true, openT: 0, noChute: true, jump: true };
    pl.onObj = null;
    R.knockT = OB.knockCool; R.knocks++;
    flash("KNOCKED!", "#ff6b5c", 0.8);
    return;
  }
}
function toLocal(x, z) {
  const dx = x - C.p.x, dz = z - C.p.z, c = Math.cos(C.p.h), s = Math.sin(C.p.h);
  return [dx * c - dz * s, dx * s + dz * c];
}

// every frame: the moving parts follow the shared clock; on for me while I play, shown to friends while one runs
function tick(dt, now, myDef, myPhase, friendDef) {
  pl.course = !!R && myPhase === "run";   // course jumping (20-weapons): a late jump still counts, the run-up is capped
  const mine = !!R, shown = mine || (friendDef && friendDef.id === OB.id);
  if (!shown && !(C && C.group.visible)) return;
  build();
  if (C.on !== mine) { C.on = mine; for (const c of C.cols) c.off = !mine; for (const m of C.movers) m.top.on = mine; }
  C.group.visible = !!shown;
  if (!shown) return;
  placeMovers(now, dt);
  if (!mine) return;
  for (let k = 0; k < C.marks.length; k++) C.marks[k].material.opacity = k === R.cp ? 0.95 : k > R.cp ? 0.3 : 0.08;
  // a fall: back on the latest checkpoint before you land (also after you've finished, waiting on the others)
  if (session.mode === "foot" && player.pos.y < OB.fallY && !(myPhase === "count")) respawn();
  else if (session.mode === "foot" && myPhase === "run" && !R.fin) barHit(dt);
}

export let OBSTACLE = null;
let done = false;
export function registerObstacle() {
  if (done) return;
  done = true;
  // the start: on the ground in the middle of the Stunt Park; the course floats above it (pieces are local)
  definePlace({ id: OB.id, name: "OBSTACLE COURSE", at: () => siteXZ("stunt"), h: 0, r: 6, col: "#5ad17a",
    pieces: { plats: PLATS, ramps: RAMPS, movers: MOVERS, bars: BARS, checkpoints: CPS, slots: SLOTS } });
  onActivityTick(tick);
  // 40.6: the tracker's steps: each checkpoint (the next one the target), then the finish up the lift
  const at = (k) => () => { if (!C) return null; const q = k < CPS.length ? cpWorld(k) : finishSpot(); return q ? [q.x, q.z] : null; };
  const obSteps = [
    { id: "cp1", text: "Checkpoint 1: over the stones", at: at(1) },
    { id: "cp2", text: "Checkpoint 2: past the barriers", at: at(2) },
    { id: "cp3", text: "Checkpoint 3: climb the wall", at: at(3) },
    { id: "fin", text: "Ride the lift to the finish", kind: "win", at: at(CPS.length) },
  ];
  OBSTACLE = registerActivity({
    objectives: obSteps,
    id: OB.id, name: "OBSTACLE COURSE", col: "#5ad17a", min: 1, max: 4, solo: true, scoreLabel: "TIME",
    blurb: "Up over the Stunt Park: jumps, a ramp, barriers, moving platforms, a wall. First to the finish wins.",
    duration: (ctx) => (ctx.solo ? OB.solo : OB.mp),
    noPolice: true, noWeapons: true, noCheats: true, restore: true, lowWins: true,
    rules(ctx) {
      const pb = getPB();
      return ["3 checkpoints. Fall off and you're back on the last one.", "SPACE jumps (jump the red barriers), walk into the wall to climb.", ctx.solo ? (pb ? `Time trial · your best ${actFmt(pb)}` : "Time trial · set your first time") : "First to the finish wins."];
    },
    setup(ctx) {
      build();
      R = { cp: 0, fin: false, falls: 0, knocks: 0, knockT: 0, best: getPB() };
      ctx.data.R = R;
      const [lx, lz] = SLOTS[ctx.slot % SLOTS.length], [x, z] = toWorld(C.p, lx, lz);
      R.slot = { x, y: CPS[0][2], z, h: C.p.h };
      // switch it on now so the start platform holds me through the countdown
      C.on = true; for (const c of C.cols) c.off = false; for (const m of C.movers) m.top.on = true;
      C.group.visible = true;
      putOn(x, R.slot.y, z, R.slot.h);
      ctx.setExtra(0);
    },
    stepCount(dt, ctx) {   // held on my slot, facing the course
      const s = ctx.data.R && ctx.data.R.slot;
      if (s && (Math.hypot(player.pos.x - s.x, player.pos.z - s.z) > 0.3 || Math.abs(player.pos.y - s.y) > 0.3 || player.air)) putOn(s.x, s.y, s.z, s.h);
      else if (s) { player.vel.set(0, 0, 0); }
    },
    step(dt, ctx) {
      const D = ctx.data.R;
      if (!D || session.mode !== "foot") return;
      const P = player.pos;
      if (!player.air) {
        // reached the next checkpoint, or the finish
        if (D.cp < CPS.length - 1 && onPlat(CP_PLAT[D.cp + 1], P.x, P.y, P.z)) {
          D.cp++;
          ctx.setExtra(D.cp);
          flash(`CHECKPOINT ${D.cp} / ${CPS.length - 1}`, "#5ad17a", 1);
        } else if (D.cp === CPS.length - 1 && onPlat(FINISH, P.x, P.y, P.z)) {
          D.fin = true;
          const t = ctx.t;
          ctx.setExtra(CPS.length);
          ctx.finish(t);
          if (ctx.solo && (!D.best || t < D.best)) { setPB(t); flash(`NEW BEST · ${actFmt(t)}`, "#ffd34d", 3); }
          for (const m of C.marks) m.material.opacity = 0.08;
          return;
        }
      }
      objRun(ctx, OB.id).step(Math.min(D.cp, CPS.length - 1));   // 40.6
      let place = 1;
      for (const q of ctx.peers()) if (!q.gone && (q.done === 1 || (q.done === 0 && (Number(q.extra) || 0) > D.cp))) place++;
      const n = ctx.members.length;
      ctx.hud(`checkpoint ${D.cp} / ${CPS.length - 1}${D.falls ? ` · falls ${D.falls}` : ""}${n > 1 ? ` · ${place}${["st", "nd", "rd"][place - 1] || "th"} of ${n}` : D.best ? ` · best ${actFmt(D.best)}` : ""}`);
    },
    cleanup() {
      R = null; pl.course = false;
      if (!C) return;
      C.on = false; for (const c of C.cols) c.off = true; for (const m of C.movers) m.top.on = false;
      C.group.visible = false;
      pl.onObj = null;
      // still up on it (quit or time up): down to the ground; putBack then takes me to where I started
      if (session.mode === "foot" && player.pos.y > 4) { const [x, z] = toWorld(C.p, 0, 0); putOn(x, 0, z, C.p.h); }
    },
    drawMini(g, fx, fz, MS, zoom, Rr, ctx) {
      if (!C) return;
      g.globalAlpha = 0.85;
      for (const q of C.plats) {
        g.fillStyle = q.kind === 6 ? "#ffffff" : q.kind === 3 || q.kind === 5 ? "#5ad17a" : "#9aa3b0";
        const x0 = (fx - q.r[1]) * MS, y0 = (fz - q.r[3]) * MS;
        g.fillRect(x0, y0, (q.r[1] - q.r[0]) * MS, (q.r[3] - q.r[2]) * MS);
      }
      g.globalAlpha = 1;
      const D = ctx.data.R;
      if (!D || D.fin) return;
      const nx = D.cp < CPS.length - 1 ? cpWorld(D.cp + 1) : finishSpot();
      let x = (fx - nx.x) * MS, y = (fz - nx.z) * MS;
      const L = Math.hypot(x, y);
      if (L > Rr) { x *= Rr / L; y *= Rr / L; }
      g.fillStyle = "#ffd34d"; g.strokeStyle = "#15151c";
      g.beginPath(); g.arc(x, y, 4 / zoom, 0, Math.PI * 2); g.fill(); g.stroke();
    },
    drawBig(dot, label, ring, ctx) {
      if (!C) return;
      const D = ctx.data.R;
      for (let k = 1; k <= CPS.length; k++) {
        const q = k < CPS.length ? cpWorld(k) : finishSpot();
        const nextK = D ? (D.fin ? -1 : D.cp + 1) : 1;
        ring(q.x, q.z, 3, k === nextK ? "#5ad17a" : "#8a8f99");
        label(k === CPS.length ? "FINISH" : `CP ${k}`, q.x, q.z, k === nextK ? "#5ad17a" : "#c9ccd2", -12);
      }
    },
  });
}

// for checks and the map work
export const obstaclePlace = () => place(OB.id);
export const obstacleCourse = () => build();
export const obstacleRun = () => R;
export const OB_LAYOUT = { PLATS, RAMPS, MOVERS, BARS, CPS, CP_PLAT, FINISH, SLOTS };

// Stage 25.3: TANK BATTLE, played in the real city: the docks round the TANK YARD and the FREIGHT YARD (its containers,
// cranes and barrels are the cover; the yard adds containers, barriers and ramps, tank-yard.js). Built on the activity
// manager (activity.js) and the tank (tank.js).
//  - the start: the street by the yard's south gate (place "tankbattle"). 1 to 4 players, or solo practice.
//  - everyone gets a tank at their own spot round the play zone (a see-through green wall, a ring on both maps).
//    Leave the zone and your tank takes damage after a few seconds.
//  - with friends: free for all. Knock out a tank and it's your point (the knocked-out player says who hit them last,
//    23-online.js "kill"). You get a fresh tank a few seconds after yours goes, at the spot farthest from the others.
//    First to TB.goal, or the most when the clock runs out, wins.
//  - solo practice: one AI tank (it drives to fighting range, circles, aims with a little error, fires on a reload when
//    it can see you). Knock it out TB.soloGoal times before you lose all TB.lives tanks or the clock runs out.
//  - police off, cheats off. Everything is put back at the end (your car, your guns and health; the tanks go).
// Kept cheap: one wall mesh, at most one AI tank, nothing sent but the usual car state (the turret rides on it).
import * as THREE from "three";
import { scene } from "./00-scene.js";
import { nearColliders } from "./01-city-layout.js";
import { attachHeadlights, car, ownCar, set_car, vehicles } from "./04-vehicles.js";
import { session } from "./05-player.js";
import { landHeightAt } from "./02-city-build.js";
import { WRECK_COL, explodeAt, simNow } from "./10-damage-explosions.js";
import { hasLOS } from "./11-wanted.js";
import { flash } from "./14-law-loop.js";
import { netDirect } from "./23-online.js";
import { actFmt, dismountNow, registerActivity, seatNow } from "./activity.js";
import { definePlace, place, toWorld } from "./activity-places.js";
import { seeded } from "./interior-kit.js";
import { roadSpot, streetStep } from "./mg-npc.js";
import { TANK, aimTankAt, buildTank, clearTank, fireTank } from "./tank.js";
import { objRun } from "./obj-run.js";   // 40.6: the objective tracker's steps

export const TB = { R: 72, mp: 300, solo: 240, goal: 5, soloGoal: 3, lives: 3, respawn: 4, outGrace: 4, outDps: 9,
  npc: { far: 48, near: 24, fire: [3.2, 4.6], err: 1.8, range: 110 } };
const COLS = [0x5d6b3d, 0x8a7a55, 0x4f5a4c, 0x6b6a45];
const NPC_COL = 0x7a3b2e;

// the zone's middle: between the tank yard and the freight yard (local to the start place, so it moves with it)
const zoneOf = (P) => { const [x, z] = toWorld(P, 23, -20); return { x, z }; };
// spawn spots round the zone, on the street, seeded
export function spawnSpots(P, seed) {
  const Z = zoneOf(P), rnd = seeded(((seed || 1) % 2147483646) + 1), a0 = rnd() * Math.PI * 2, out = [];
  for (let k = 0; k < 8; k++) {
    const a = a0 + (k / 8) * Math.PI * 2, r = TB.R * (0.5 + rnd() * 0.12);
    // (stage 27: on the redeveloped map the nearest road can lie past the wall, by the water: then closer in)
    let [x, z] = roadSpot(Z.x + Math.cos(a) * r, Z.z + Math.sin(a) * r);
    for (const f of [0.6, 0.3, 0]) { if (Math.hypot(x - Z.x, z - Z.z) < TB.R - 8) break; [x, z] = roadSpot(Z.x + Math.cos(a) * r * f, Z.z + Math.sin(a) * r * f); }
    out.push({ x, z, h: Math.atan2(Z.x - x, Z.z - z) });
  }
  return out;
}
// 40.6: the tracker's steps: find a tank to fight (the AI tank, or the nearest rival), then the knock-outs
// (3 practice, first to 5); out of the green wall, the target is the zone's middle until you're back in
function rivalTank(ctx) {
  const D = ctx && ctx.data;
  if (!D || !D.myTank) return null;
  const me = D.myTank.pos;
  let best = null, bd = 1e9;
  const cands = [];
  if (D.npc && !D.npc.wreck) cands.push(D.npc.pos);
  for (const q of ctx.peers()) if (q.p && q.p.veh && !q.gone && !q.done) cands.push(q.p.veh.pos);
  for (const p of cands) { const d = Math.hypot(p.x - me.x, p.z - me.z); if (d < bd) { bd = d; best = p; } }
  return best ? { p: best, d: bd } : null;
}
function tankSteps(ctx) {
  const solo = !ctx || ctx.solo, at = () => { const r = rivalTank(ctx); return r ? [r.p.x, r.p.z] : null; };
  return solo ? [{ id: "find", text: "Find the AI tank", at }, { id: "ko", text: "Knock it out", kind: "kill", count: TB.soloGoal, at }]
    : [{ id: "find", text: "Find a rival tank", at }, { id: "ko", text: `Knock out ${TB.goal} tanks first`, kind: "kill", count: TB.goal, at }];
}
function tankObj(ctx, out) {
  const T = objRun(ctx, "tankbattle"), D = ctx.data;
  if (!T.on) return;
  const r = rivalTank(ctx);
  if (D.kills || D.deaths || (r && r.d < 70)) D.oFound = true;
  T.step(D.oFound ? 1 : 0);
  if (D.oFound) T.progress(D.kills, ctx.solo ? TB.soloGoal : TB.goal);
  T.target(out ? "zone" : "", out ? [D.Z.x, D.Z.z] : null);
}
let wall = null;
function showWall(Z) {
  if (!wall) {
    wall = new THREE.Mesh(new THREE.CylinderGeometry(TB.R, TB.R, 7, 72, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x7dff6a, transparent: true, opacity: 0.13, depthWrite: false, side: THREE.DoubleSide }));
    wall.renderOrder = 2; scene.add(wall);
  }
  wall.visible = !!Z;
  if (Z) wall.position.set(Z.x, 3.5, Z.z);
}
function putTank(v, s) {
  v.pos.set(s.x, landHeightAt(s.x, s.z, 0.5), s.z); v.heading = s.h; v.lastH = s.h; v.vel.set(0, 0, 0); v.vy = 0; v.airborne = false; v.lastGH = v.pos.y;
  v.group.position.copy(v.pos); v.group.rotation.set(0, s.h, 0);
  if (v.turret) { v.turret.yaw = v.turret.want = 0; }
  v.battle = true;
  return v;
}
// knocked out: a blast and a burnt shell (no "wasted": you're given a new one)
function knockOut(v) {
  v.wreck = true; v.health = 0; v.burnT = 0;
  v.paint.color.copy(WRECK_COL); v.lamps.forEach((m) => { m.visible = false; }); v.tailMat.emissiveIntensity = 0;
  v.vy = 4; v.airborne = true; v.pos.y += 0.05;
  explodeAt(v.pos.x, v.pos.z, 1, v, false, v.pos.y + 1);
}
// the spot farthest from every other tank
function bestSpot(D, ctx) {
  const others = [];
  for (const q of ctx.peers()) if (q.p && q.p.veh) others.push(q.p.veh.pos);
  if (D.npc && !D.npc.wreck) others.push(D.npc.pos);
  if (D.myTank && !D.myTank.wreck && D.myTank !== car) others.push(D.myTank.pos);
  let best = D.spots[0], bs = -1;
  for (const s of D.spots) {
    let m = 1e9; for (const o of others) m = Math.min(m, Math.hypot(o.x - s.x, o.z - s.z));
    if (m > bs) { bs = m; best = s; }
  }
  return best;
}
function newMine(D, s, ctx) {
  const v = putTank(buildTank(COLS[Math.max(0, ctx.members.indexOf(ctx.me)) % COLS.length]), s);
  D.tanks.push(v); D.myTank = v; D.outT = 0;
  car.hitBy = null;
  seatNow(v);
  v.hitBy = null;
  return v;
}
function newNpc(D, s) {
  const v = putTank(buildTank(NPC_COL), s);
  v.npcTank = true; v.ai = null; v.ainp = { f: false, b: false, hb: false, steer: 0, nitro: false };
  v.aiS = { fireT: 2.5, err: { x: 0, z: 0 }, stuckT: 0, backT: 0, losT: 0, los: false, open: false, side: Math.random() < 0.5 ? 1 : -1 };
  v.tankAI = npcInput;
  D.tanks.push(v); D.npc = v;
  return v;
}
// the practice tank: drive to fighting range, circle, back off when close, get unstuck; aim and fire when it can see you
// nothing solid on the straight run toward (tx, tz) for len metres, with room for the hull
function clearRun(x, z, tx, tz, len) {
  const L = Math.hypot(tx - x, tz - z) || 1, ux = (tx - x) / L, uz = (tz - z) / L;
  for (let s = 3; s <= len; s += 2) {
    const px = x + ux * s, pz = z + uz * s;
    for (const c of nearColliders(px, pz, 3)) if (c.h > 0.6 && (c.y0 || 0) < 1 && px > c.x0 - 2 && px < c.x1 + 2 && pz > c.z0 - 2 && pz < c.z1 + 2) return false;
  }
  return true;
}
export function npcInput(v, dt) {
  const S = v.aiS, I = v.ainp, tg = session.mode === "drive" && car.isTank ? car : null;
  I.f = I.b = I.hb = false; I.steer = 0;
  S.fireT -= dt;
  if (!tg || tg.wreck) return I;
  const dx = tg.pos.x - v.pos.x, dz = tg.pos.z - v.pos.z, d = Math.hypot(dx, dz);
  S.losT -= dt; if (S.losT <= 0) { S.losT = 0.4; S.los = hasLOS(v.pos, tg.pos); S.open = S.los && clearRun(v.pos.x, v.pos.z, tg.pos.x, tg.pos.z, Math.min(d - 4, 18)); }
  let want;
  if (!S.open && d > TB.npc.near) {                                    // walls or containers in the way: follow the streets
    const w = streetStep(v.pos.x, v.pos.z, tg.pos.x, tg.pos.z);
    want = Math.atan2(w.x - v.pos.x, w.z - v.pos.z);
  } else {
    want = Math.atan2(dx, dz);
    if (d < TB.npc.far && d > TB.npc.near) want += S.side * 1.15;     // circle at fighting range
    else if (d <= TB.npc.near) want += Math.PI;                          // too close: pull away
  }
  let e = want - v.heading; while (e > Math.PI) e -= Math.PI * 2; while (e < -Math.PI) e += Math.PI * 2;
  const sp = Math.hypot(v.vel.x, v.vel.z);
  if (S.backT > 0) { S.backT -= dt; I.b = true; I.steer = -S.side; }
  else {
    I.steer = THREE.MathUtils.clamp(e * 1.6, -1, 1);
    I.f = Math.abs(e) < 1.3;
    S.stuckT = I.f && sp < 0.6 ? S.stuckT + dt : 0;
    if (S.stuckT > 1.6) { S.stuckT = 0; S.backT = 1.4; S.side = -S.side; }
  }
  // aim (with this shot's error) and fire
  _p.set(tg.pos.x + tg.vel.x * (d / TANK.shellSpeed) + S.err.x, tg.pos.y + 1.2, tg.pos.z + tg.vel.z * (d / TANK.shellSpeed) + S.err.z);
  aimTankAt(v, _p);
  const T = v.turret, aimErr = Math.abs(((T.want - T.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
  if (S.fireT <= 0 && T.cool <= 0 && aimErr < 0.05 && d < TB.npc.range && S.los) {
    fireTank(v, false);
    S.fireT = TB.npc.fire[0] + Math.random() * (TB.npc.fire[1] - TB.npc.fire[0]);
    S.err.x = (Math.random() - 0.5) * 2 * TB.npc.err; S.err.z = (Math.random() - 0.5) * 2 * TB.npc.err;
  }
  return I;
}
const _p = new THREE.Vector3();

export let TB_DEF = null;
export function registerTankBattle() {
  // the start: the street by the tank yard's south gate (moves with the yard)
  definePlace({ id: "tankbattle", name: "TANK BATTLE", at: () => { const y = place("tankyard"); return [y.x, y.z + 23]; }, h: 0, r: 8, col: "#9fb86a" });
  TB_DEF = registerActivity({
    id: "tankbattle", name: "TANK BATTLE", col: "#9fb86a", min: 1, max: 4, solo: true, scoreLabel: "KILLS", lowWins: false,
    blurb: "Tanks in the docks. Knock the others out.",
    objectives: tankSteps,
    duration: (ctx) => (ctx.solo ? TB.solo : TB.mp),
    noPolice: true, noCheats: true, noWeapons: false, noPvp: false, restore: true,
    rules: (ctx) => ctx.solo
      ? [`Practice: knock out the AI tank ${TB.soloGoal} times. You have ${TB.lives} tanks.`, "Aim with the mouse, fire with the left button. The cannon reloads between shots.", `Stay inside the green wall. ${actFmt(TB.solo)} on the clock.`]
      : [`Free for all: knock out a tank for a point. First to ${TB.goal} wins, or the most when the clock runs out.`, "Aim with the mouse, fire with the left button. A new tank comes a few seconds after yours goes.", `Stay inside the green wall. ${actFmt(TB.mp)} on the clock.`],
    setup(ctx) {
      const D = ctx.data, P = ctx.place;
      D.Z = zoneOf(P); D.spots = spawnSpots(P, ctx.seed); D.tanks = []; D.kills = 0; D.deaths = 0; D.npcKills = 0; D.deadT = 0; D.npcDeadT = 0;
      const i = Math.max(0, ctx.members.indexOf(ctx.me));
      newMine(D, D.spots[(i * 2) % 8], ctx);
      if (ctx.solo) newNpc(D, D.spots[(i * 2 + 4) % 8]);
      showWall(D.Z);
      flash(ctx.solo ? "TANK BATTLE · PRACTICE" : "TANK BATTLE", "#9fb86a", 2.2);
    },
    stepCount(dt, ctx) { const D = ctx.data; for (const v of D.tanks) v.vel.set(0, 0, 0); },
    step(dt, ctx) {
      const D = ctx.data, me = D.myTank;
      // my tank out: count it, tell whoever hit me last, then a new one after a few seconds
      if (me && !D.deadT && (me.health <= 0 || me.wreck)) {
        D.deaths++; D.deadT = simNow;
        if (!me.wreck) knockOut(me);
        const by = car.hitBy && performance.now() / 1000 - (car.hitT || 0) < 10 ? car.hitBy : null;
        if (by && !ctx.solo) netDirect(by, { k: "kill" });
        if (ctx.solo && D.deaths >= TB.lives) { ctx.lose("OUT OF TANKS"); flash("OUT OF TANKS", "#ff6b5c", 2.4); return; }
        flash(ctx.solo ? `TANK LOST · ${TB.lives - D.deaths} LEFT` : "TANK DESTROYED · NEW ONE COMING", "#ff6b5c", 2.2);
      }
      if (D.deadT && simNow - D.deadT > TB.respawn) {
        D.deadT = 0;
        const old = D.myTank;
        newMine(D, bestSpot(D, ctx), ctx);
        D.tanks.splice(D.tanks.indexOf(old), 1); clearTank(old);
      }
      // the practice tank
      if (D.npc) {
        if (!D.npcDeadT && D.npc.health <= 0) { D.npcDeadT = simNow; if (!D.npc.wreck) knockOut(D.npc); D.kills++; D.npcKills++; flash(`AI TANK DOWN · ${D.kills}/${TB.soloGoal}`, "#9fe870", 2); }
        if (D.npcDeadT && simNow - D.npcDeadT > TB.respawn && D.kills < TB.soloGoal) {
          D.npcDeadT = 0; const old = D.npc;
          newNpc(D, bestSpot(D, ctx));
          D.tanks.splice(D.tanks.indexOf(old), 1); clearTank(old);
        }
      }
      ctx.setScore(D.kills); ctx.setExtra(`${D.kills}K`);
      // the zone
      const p = me ? me.pos : car.pos, out = Math.hypot(p.x - D.Z.x, p.z - D.Z.z) > TB.R;
      D.outT = out && !D.deadT ? D.outT + dt : 0;
      tankObj(ctx, out && !D.deadT);   // 40.6
      if (D.outT > TB.outGrace && me && !me.wreck) me.health = Math.max(0, me.health - TB.outDps * dt);
      // the end
      if (ctx.solo) {
        if (D.kills >= TB.soloGoal) { ctx.finish(D.kills); flash("PRACTICE DONE", "#9fe870", 2.4); return; }
        if (ctx.left <= 0) { ctx.lose("TIME UP"); return; }
      } else {
        const peers = ctx.peers();
        if (D.kills >= TB.goal) { ctx.finish(D.kills); flash(`FIRST TO ${TB.goal}`, "#9fe870", 2.4); return; }
        const won = peers.find((q) => q.done === 1);
        if (won) { ctx.finish(D.kills); flash(`${won.name} GOT ${TB.goal}`, "#ffd34d", 2.4); return; }
        if (ctx.left <= 0 || !peers.some((q) => !q.gone)) { ctx.finish(D.kills); return; }
      }
      const T = me && me.turret, gun = !T || D.deadT ? "" : T.cool > 0 ? `reloading ${T.cool.toFixed(1)}s` : "<b>READY</b>";
      const goal = ctx.solo ? `${D.kills}/${TB.soloGoal} · ${TB.lives - D.deaths} tanks left` : `${D.kills} kills · first to ${TB.goal}`;
      ctx.hud(`TANK BATTLE · ${goal}${gun ? ` · cannon ${gun}` : ""}${me && !D.deadT ? ` · armour ${Math.ceil(me.health)}` : ""}${out ? ` · <b style="color:#ff6b5c">OUTSIDE THE ZONE${D.outT > TB.outGrace ? "" : ` ${Math.ceil(TB.outGrace - D.outT)}s`}</b>` : ""}`);
    },
    onDirect(m, ctx) { if (m.k === "kill") ctx.data.kills++; },
    aiRows: (ctx) => (ctx.solo && ctx.data.npc ? [{ id: "ai:tank", name: "PRACTICE TANK (AI)", score: ctx.data.deaths, done: 2, msg: "" }] : []),
    result: (ctx, rows) => ctx.done === 1 && (ctx.solo || !!(rows[0] && rows[0].me)),
    drawMini(g, fx, fz, MS, zoom, R, ctx) {
      const Z = ctx.data.Z; if (!Z) return;
      g.beginPath(); g.arc((fx - Z.x) * MS, (fz - Z.z) * MS, TB.R * MS, 0, Math.PI * 2); g.strokeStyle = "#7dff6a"; g.lineWidth = 2.5 / zoom; g.stroke();
    },
    drawBig(dot, label, ring, ctx) { const Z = ctx.data.Z; if (Z) { ring(Z.x, Z.z, TB.R, "#7dff6a"); label("TANK BATTLE ZONE", Z.x, Z.z, "#7dff6a", -14); } },
    winText: "YOU WIN THE BATTLE",
    onEnd(ctx) { stopAll(ctx); },
    cleanup(ctx) { stopAll(ctx); },
  });
}
function stopAll(ctx) {
  const D = ctx.data;
  showWall(null);
  for (const v of D.tanks || []) {
    if (car === v) {
      // The final explosion can still trigger barrels during the results.
      // Exit at the gate, clear of the tank that just blew up.
      if (session.mode === "drive") {
        const slot = Math.max(0, ctx.members.indexOf(ctx.me));
        dismountNow(ctx.place.x + slot * 1.1, ctx.place.z, ctx.place.h);
      }
      set_car(ownCar); attachHeadlights(ownCar);
    }
    if (vehicles.indexOf(v) >= 0) clearTank(v);
  }
  D.tanks = []; D.myTank = null; D.npc = null;
}

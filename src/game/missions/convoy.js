// Online plan 38.4 (co-op R70): the CONVOY AMBUSH (data/rescues.js CONVOY). One real job from the gang boss (Rep 3, a
// crew of 2-4), run as an activity of the same id at the contact's meeting spot, so the 37.5 minigame bridge reserves
// it, invites the crew by account name and pays once through the server when the run is won. Guests (and a signed-in
// player alone: the job needs a crew of 2 on the server) play it for fun: no pay.
//
// The run:
//  1. A police prisoner van drives one of three road loops (picked per run from the seed), a cruiser in front of it and
//     one behind. They move as one along the loop's right lane (placed, not driven: they slow for bends and for
//     whatever is in front of the lead car; held up by traffic out of everyone's sight they skip on; held up for long in
//     plain sight they shove through). The GPS follows the van.
//  2. Stop it: shoot the van up (bullets count x3: tyres, engine; a blast as it is), take an escort down (ram or shoot it
//     under half), or box the convoy in (it can't move for 3 s with one of you in its way). Stopped: 3 stars for whoever
//     is near, and the officers get out shooting (2 a cruiser + the van's driver, +1 per extra crew member, at most 6).
//     Seven minutes on its rounds without being stopped: it gets to the county lockup and the job is off.
//  3. The van's back doors: hold E 2 s to break the lock, or any blast at the stopped van. Dez's man comes out and
//     follows whoever opened it (rescue.js followers; E on him: he follows you).
//  4. Get him in a car (drive up to him: he gets in) and to the safehouse on your GPS with no stars. Won when he's there.
//     Pay: the fee + the top-up for speed from the release (data/rescues.js rescueLoot), server-capped.
//  Lost: time up, the leader down, the van gone, the lockup. Leaving fails it (no pay, no cooldown).
//
// Online: the leader's game moves the convoy and owns the job (hostNet: the three vehicles' places, the van's damage,
// the escorts' health, the doors, the prisoner, the officers). Friends build copies placed from that state; what their
// copies lose goes to the host as { k: "mg", rs: 1, a: "hit", w (0 the van, 1 the lead, 2 the tail), d, b }.
import * as THREE from "three";
import { buildFromTraffic, disposeVehicle, vehicles } from "../04-vehicles.js";
import { player, session } from "../05-player.js";
import { TTYPES, traffic } from "../07-traffic.js";
import { peds } from "../08-peds.js";
import { boomLight, boomT } from "../10-damage-explosions.js";
import { law } from "../11-wanted.js";
import { buildPolice } from "../12-police.js";
import { flash } from "../14-law-loop.js";
import { inSight } from "../call-car.js";
import { actCur, actFmt, onActivityTick, registerActivity } from "../activity.js";
import { definePlace, place } from "../activity-places.js";
import { NEWMAP } from "../map-mode.js";
import { clearHostEnemies, newSquad, playerTargets, spawnEnemy, tickSquad } from "../mg-npc.js";
import { roadY } from "../road-surface.js";
import { CONVOY, RESCUE, rescueLoot } from "./data/rescues.js";
import { backOf, loopPath, meetSpot } from "./armored-truck.js";
import {
  LOOKS, applyFollow, bar, beacon, crewOf, dropFollowers, endGuards, enemyNet, follower, followTarget, friendEnemies, getawayAt, getawaySteps, mgHurt, myPos,
  openNear, paidRun, report, sendAct, sharedOf, showFollowers, stamp, stepFollowers, usd,
} from "./rescue.js";
import { jobMarks, jobStep, xz } from "./job-steps.js";
import { adoptSquad, crewDown, hostCopy } from "./crew-run.js";   // crew-mg: a crew job fails only when the whole crew is down; the hand-over

export const CV = { col: "#e8b04a", startR: 2.6, look: 7, paint: 0xe8ecf0, stripe: 0x1d3a8a };

// ---------------------------------------------------------------- the loop
function along(lp, s) {
  s = ((s % lp.len) + lp.len) % lp.len;
  let k = 0;
  while (k < lp.path.length - 2 && lp.cum[k + 1] < s) k++;
  const a = lp.path[k], b = lp.path[k + 1], f = (s - lp.cum[k]) / ((lp.cum[k + 1] - lp.cum[k]) || 1);
  return { x: a[0] + (b[0] - a[0]) * f, z: a[1] + (b[1] - a[1]) * f };
}
// a smooth place and heading at s (the heading from 2.5 m behind to 2.5 m ahead: no snap at the corners)
function poseAt(lp, s) {
  const p = along(lp, s), a = along(lp, s - 2.5), b = along(lp, s + 2.5);
  return { x: p.x, z: p.z, h: Math.atan2(b.x - a.x, b.z - a.z) };
}
function nearestS(lp, x, z) {
  let bs = 0, bd = Infinity;
  for (let i = 0; i < lp.path.length - 1; i++) {
    const a = lp.path[i], b = lp.path[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1;
    const f = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l2));
    const d = Math.hypot(x - a[0] - dx * f, z - a[1] - dz * f);
    if (d < bd) { bd = d; bs = lp.cum[i] + (lp.cum[i + 1] - lp.cum[i]) * f; }
  }
  return bs;
}
export const convoyLoop = (li) => loopPath(CONVOY, li);
let spots = null;
export function convoySpots() {
  if (spots) return spots;
  if (!NEWMAP) return null;
  const meet = meetSpot(CONVOY), safe = openNear(CONVOY.safe, 2.5, 3, 14);
  if (!meet || !safe || !convoyLoop(0)) return null;
  spots = { meet, safe };
  return spots;
}

// ---------------------------------------------------------------- the vehicles
let stripeMat = null;
function makeVan(copy) {
  const T = TTYPES.find((t) => t.name === "van") || TTYPES[0];
  const v = buildFromTraffic(T, CV.paint);
  v.kind = "armored"; v.origin = "mission"; v.noEnter = true; v.chain = true; v.armor = 1; v.mission = true; v.convoy = true;
  v.name = "Prisoner Van"; v.motorHold = true;
  try {
    stripeMat = stripeMat || new THREE.MeshStandardMaterial({ color: CV.stripe, roughness: 0.5 });
    const u = T.up;
    for (const sx of [-1, 1]) { const s = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.22, u[2] * 0.9), stripeMat); s.position.set(sx * (u[0] / 2 + 0.03), u[3] - 0.1, u[4]); s.userData.keep = true; v.group.add(s); }
  } catch { /* headless: no meshes needed */ }
  if (copy) v.copy = true;
  return v;
}
function makeEscort() {
  const v = buildPolice();
  v.playerCar = true;   // (not a pursuit car: clearPolice leaves it, the police AI doesn't drive it)
  if (v.ai) v.ai.active = false;
  v.origin = "mission"; v.noEnter = true; v.mission = true; v.convoy = true; v.motorHold = true;
  return v;
}
function put(v, x, z, h, sp) {
  if (!v) return;
  v.pos.set(x, roadY(x, z), z); v.heading = h; v.vel.set(Math.sin(h) * sp, 0, Math.cos(h) * sp); v.lastGH = v.pos.y;
  if (v.group) { v.group.position.copy(v.pos); v.group.rotation.y = h; }
  if (!vehicles.includes(v)) vehicles.push(v);
}
const alive = (v) => !!v && vehicles.indexOf(v) >= 0;
function dropAll(D) {
  for (const v of [D.v, ...(D.e || [])]) if (v && vehicles.indexOf(v) >= 0) { try { disposeVehicle(v); } catch { /* gone */ } }
  D.v = null; D.e = [];
}
function freshBoom(v) {
  return !!(v && boomLight && boomT > 0.45 && Math.hypot(boomLight.position.x - v.pos.x, boomLight.position.z - v.pos.z) < CONVOY.blastR);
}

// ---------------------------------------------------------------- moving the convoy (the host's game, every frame)
function ahead(ctx, D, lead, reach) {
  let gap = Infinity, byPlayer = false;
  const fx = Math.sin(lead.heading), fz = Math.cos(lead.heading), hw = lead.halfW || 1.1;
  const look = (x, z, half, pl) => {
    const dx = x - lead.pos.x, dz = z - lead.pos.z;
    if (Math.abs(dx) > reach + 6 || Math.abs(dz) > reach + 6) return;
    const a = dx * fx + dz * fz;
    if (a <= 0 || a > reach || Math.abs(dx * fz - dz * fx) > hw + half + 0.4) return;
    const g = a - (lead.halfL || 2.3) - half;
    if (g < gap) { gap = g; byPlayer = pl; }
  };
  if (!(D.shoveT > 0)) {
    for (const t of traffic || []) if (t.mode !== "off") look(t.pos.x, t.pos.z, 1.1, false);
    for (const p of peds) if ((p.seat === 0 || p.seat == null) && !p.mg) look(p.pos.x, p.pos.z, 0.35, false);
  }
  for (const c of crewOf(ctx)) if (c.alive && Number.isFinite(c.x)) look(c.x, c.z, c.drive ? 1.1 : 0.4, true);
  return { gap, byPlayer };
}
function move(ctx, D, dt) {
  const S = D.S, lp = D.lp, lead = D.e[0] && alive(D.e[0]) ? D.e[0] : D.v;
  const p0 = poseAt(lp, D.s), p1 = poseAt(lp, D.s + 18);
  let bend = Math.abs(p1.h - p0.h); if (bend > Math.PI) bend = Math.PI * 2 - bend;
  let tgt = CONVOY.cruise * (1 - Math.min(0.6, bend / 1.5));
  const ob = ahead(ctx, D, lead, 6 + D.spd * 1.4);
  if (ob.gap < Infinity) tgt = Math.min(tgt, Math.max(0, (ob.gap - 2.5) * 0.9));
  D.spd += Math.max(-8 * dt, Math.min(3 * dt, tgt - D.spd));
  D.shoveT = Math.max(0, (D.shoveT || 0) - dt);
  const held = D.spd < 0.5 && ob.gap < Infinity;
  const near = crewOf(ctx).some((c) => c.alive && Number.isFinite(c.x) && Math.hypot(c.x - D.v.pos.x, c.z - D.v.pos.z) < CONVOY.blockR);
  if (held && (ob.byPlayer || near)) D.blockT += dt; else D.blockT = Math.max(0, D.blockT - dt * 2);
  if (D.blockT > CONVOY.blockSec) { halt(ctx, D, "BOXED IN"); return; }
  if (held && !ob.byPlayer && !near) {
    D.jamT += dt;
    if (D.jamT > 6) {
      const q = poseAt(lp, D.s + 30);
      if (!inSight(D.v.pos.x, D.v.pos.z) && !inSight(q.x, q.z)) { D.s += 30; D.jamT = 0; }
      else if (D.jamT > 10) { D.shoveT = 3; D.jamT = 0; }
    }
  } else D.jamT = Math.max(0, D.jamT - dt);
  D.s += D.spd * dt; S.ht += dt;
  place3(D, D.spd);
}
function place3(D, sp) {
  const lp = D.lp, pv = poseAt(lp, D.s);
  put(D.v, pv.x, pv.z, pv.h, sp);
  if (alive(D.e[0])) { const q = poseAt(lp, D.s + CONVOY.gap); put(D.e[0], q.x, q.z, q.h, sp); }
  if (alive(D.e[1])) { const q = poseAt(lp, D.s - CONVOY.gap); put(D.e[1], q.x, q.z, q.h, sp); }
}
function halt(ctx, D, why) {
  const S = D.S;
  if (!S || S.stop) return;
  S.stop = 1; S.why = why; S.sx = D.v.pos.x; S.sz = D.v.pos.z; S.al = 1; D.spd = 0;
  for (const v of [D.v, ...D.e]) if (alive(v)) v.vel.set(0, 0, 0);
  flash(`THE CONVOY IS STOPPED (${why}) · THE OFFICERS ARE OUT`, "#ffd34d", 2.4);
  // the officers: two from each cruiser still there, and the van's driver
  const sq = D.sq = newSquad({ targets: () => playerTargets(ctx, !ctx.done) });
  sq.frozen = false;
  const from = [];
  for (const v of D.e) if (alive(v) && !v.wreck) from.push(v, v);
  from.push(D.v);
  const n = Math.min(CONVOY.officersMax, from.length + Math.max(0, ctx.members.length - 1));
  for (let i = 0; i < n; i++) {
    const v = from[i % from.length], side = i % 2 ? -1 : 1, s = Math.sin(v.heading), c = Math.cos(v.heading);
    const x = v.pos.x + c * side * ((v.halfW || 1) + 1) + s * (i >= from.length ? -2 : 0), z = v.pos.z - s * side * ((v.halfW || 1) + 1) + c * (i >= from.length ? -2 : 0);
    spawnEnemy(sq, "gunman", x, z, { name: "officer", h: v.heading + side * 1.4, look: LOOKS.police });
  }
}
// host: what the van and the escorts lost (mine, or a friend's copy's sent to me): d = health lost; blast: an explosion did it
function hitVan(ctx, D, w, d, blast) {
  const S = D.S;
  if (!S || !(d > 0)) return;
  if (w === 0) {
    blast = blast && d >= CONVOY.blastMin;
    S.eng = Math.min(100, S.eng + (blast ? d : d * CONVOY.shotMul));
    if (!S.stop && S.eng >= CONVOY.stopAt) halt(ctx, D, blast ? "BLOWN UP" : "SHOT UP");
    else if (S.stop && blast && !S.open) openVan(ctx, D, "", "THE BLAST TORE THE DOORS");
  } else {
    S.esc[w - 1] = Math.max(0, S.esc[w - 1] - d);
    if (!S.stop && S.esc[w - 1] < CONVOY.escortDown) halt(ctx, D, "AN ESCORT IS DOWN");
  }
}
function openVan(ctx, D, who, text) {
  const S = D.S;
  if (S.open || !S.stop) return false;
  S.open = 1; S.rel = D.t;
  const b = backOf(D.v), f = S.fl[0];
  f.x = Math.round(b.x * 10) / 10; f.z = Math.round(b.z * 10) / 10; f.st = "free";
  if (!who) {   // (a blast: he follows whoever is nearest)
    let bd = Infinity;
    for (const c of crewOf(ctx)) if (c.alive && Number.isFinite(c.x)) { const d = Math.hypot(c.x - b.x, c.z - b.z); if (d < bd) { bd = d; who = c.id; } }
  }
  f.f = who || "";
  flash(`${text} · GET HIM OUT`, "#9fe870", 2.4);
  return true;
}
export function apply(ctx, m, who) {
  const D = ctx.data, S = D.S;
  if (!S || S.won || S.lost) return false;
  switch (m.a) {
    case "hit": hitVan(ctx, D, Math.max(0, Math.min(2, m.w | 0)), Math.min(120, Number(m.d) || 0), !!m.b); return true;
    case "open": return openVan(ctx, D, who, "THE LOCK IS BROKEN");
    case "follow": return applyFollow(S, m.i, who);
  }
  return false;
}
function hostTick(ctx, dt) {
  const D = ctx.data, S = D.S;
  if (!S || S.won || S.lost) return;
  D.t += dt;
  if (crewDown(ctx)) { S.lost = 1; S.why = "down"; return; }
  if (!alive(D.v)) { S.lost = 1; S.why = "gone"; return; }
  // damage: the van's meter (it never burns), the escorts' own health
  const lost = D.hp - D.v.health;
  if (lost > 0.01) hitVan(ctx, D, 0, lost, freshBoom(D.v));
  D.hp = D.v.health = Math.max(CONVOY.floor, 100 - S.eng); D.v.burnT = 0; D.v.wreck = false;
  D.e.forEach((v, k) => {
    if (!alive(v)) { if (S.esc[k] > 0) hitVan(ctx, D, k + 1, S.esc[k], false); return; }
    const l = D.ehp[k] - v.health;
    if (l > 0.01) hitVan(ctx, D, k + 1, l, false);
    D.ehp[k] = v.health;
  });
  if (!S.stop) {
    move(ctx, D, dt);
    if (S.ht > CONVOY.dropSec) { S.lost = 1; S.why = "lockup"; flash("THE CONVOY GOT TO THE LOCKUP", "#ff6b5c", 2.4); return; }
  }
  if (D.sq) tickSquad(D.sq, dt);
  stepFollowers(ctx, S, dt, {});
  const f = S.fl[0];
  if (!S.stop) S.st = "hunt";
  else if (!S.open) S.st = "doors";
  else S.st = f.st === "car" ? "drive" : "car";
  if (S.open && (f.st === "free" || f.st === "car") && f.f) {
    const L = crewOf(ctx).find((c) => c.id === f.f);
    if (L && Math.hypot(f.x - D.sp.safe.x, f.z - D.sp.safe.z) < RESCUE.safeR + (f.st === "car" ? 3 : 0)) {
      if (L.stars > 0) S.st = "cops";
      else { f.st = "safe"; S.won = 1; S.st = "won"; S.loot = rescueLoot(CONVOY, D.t - S.rel); flash(`DELIVERED · ${usd(S.loot)} TOP-UP`, "#9fe870", 2.6); }
    }
  }
}

// ---------------------------------------------------------------- a friend's copy of the convoy
function friendCopy(ctx, sh, dt) {
  const D = ctx.data;
  if (!sh.c || !Number.isFinite(sh.c[0])) return;
  if (!alive(D.v)) { D.v = makeVan(true); D.hp = D.v.health = 100; put(D.v, sh.c[0], sh.c[1], sh.c[2], 0); }
  sh.es.forEach((q, k) => {
    if (!q) { if (alive(D.e[k])) { try { disposeVehicle(D.e[k]); } catch { /* gone */ } } return; }
    if (!alive(D.e[k])) { D.e[k] = makeEscort(); D.ehp[k] = D.e[k].health = q[3]; put(D.e[k], q[0], q[1], q[2], 0); }
  });
  // what my copies lost goes to the host, then they take the host's numbers back
  const send = (v, w, hp) => {
    const l = hp - v.health;
    if (l > 0.01) sendAct(ctx, apply, "hit", { w, d: Math.round(l * 10) / 10, b: freshBoom(v) ? 1 : 0 });
  };
  send(D.v, 0, D.hp);
  D.e.forEach((v, k) => { if (alive(v)) send(v, k + 1, D.ehp[k]); });
  const k = 1 - Math.exp(-10 * dt), glide = (v, x, z, h, sp) => {
    let dh = h - v.heading;
    while (dh > Math.PI) dh -= Math.PI * 2;
    while (dh < -Math.PI) dh += Math.PI * 2;
    put(v, v.pos.x + (x - v.pos.x) * k, v.pos.z + (z - v.pos.z) * k, v.heading + dh * k, sp);
  };
  glide(D.v, sh.c[0], sh.c[1], sh.c[2], sh.sp || 0);
  D.hp = D.v.health = Math.max(CONVOY.floor, sh.hp || 100); D.v.burnT = 0;
  sh.es.forEach((q, i) => { const v = D.e[i]; if (q && alive(v)) { glide(v, q[0], q[1], q[2], sh.sp || 0); D.ehp[i] = v.health = q[3]; } });
}

// ---------------------------------------------------------------- E, the HUD
function useTarget(ctx, sh) {
  const D = ctx.data, v = D.v;
  if (!sh || sh.won || sh.lost || session.mode !== "foot") return null;
  const ft = followTarget(ctx, sh, 0);
  if (ft) return { kind: "follow", i: ft.i, sec: 0, ...ft, text: "TELL HIM TO FOLLOW YOU" };
  if (!v || !sh.stop || sh.open) return null;
  const b = backOf(v);
  return Math.hypot(player.pos.x - b.x, player.pos.z - b.z) < CONVOY.backR ? { kind: "open", sec: CONVOY.lockSec, x: b.x, z: b.z, text: "BREAK THE VAN'S LOCK" } : null;
}
function step(dt, ctx) {
  const D = ctx.data, sh = sharedOf(ctx);
  if (!sh) { if (!ctx.owner && ctx.t > 6) ctx.lose("HOST LEFT"); ctx.hud("waiting for the leader"); return; }
  if (sh.lost) { flash(sh.why === "lockup" ? "THE CONVOY GOT TO THE LOCKUP · THE JOB'S OFF" : "THE JOB'S OFF", "#ff6b5c", 2.2); ctx.lose(sh.why === "lockup" ? "MISSED IT" : "JOB OFF"); return; }
  if (sh.won) { ctx.setScore(sh.loot); ctx.finish(sh.loot); return; }
  if (!ctx.owner) friendCopy(ctx, sh, dt);
  const v = D.v, mp = myPos();
  if (sh.al && v) stamp(D, CONVOY.stars, Math.hypot(mp.x - v.pos.x, mp.z - v.pos.z) < RESCUE.starR);
  showFollowers(ctx, sh.fl, dt, { hide: (f) => f.st === "held" });
  if (D.task) {
    const T = D.task;
    if (Math.hypot(player.pos.x - T.x, player.pos.z - T.z) > CONVOY.backR + 0.8 || session.mode !== "foot" || !useTarget(ctx, sh)) { D.task = null; flash("STOPPED", "#ffd38a", 1); }
    else { T.t += dt; if (T.t >= T.sec) { D.task = null; sendAct(ctx, apply, T.kind); } }
  }
  const f = sh.fl[0], mine = f && f.f === ctx.me;
  cvTrack(ctx, sh, f, mine);   // 40.6: the tracker follows the van, then the prisoner, then the safehouse
  if (sh.open && mine) beacon(D.sp.safe, CV.col); else beacon(null);
  report(ctx);
  ctx.setScore(sh.open ? 1 : 0);
  ctx.hud(hudLine(ctx, sh, f, mine));
}
// 40.6: the tracker: stop the convoy (the van, moving), open the van, then the getaway (rescue.js getawaySteps)
function cvSteps(ctx) {
  const D = ctx ? ctx.data : { sp: convoySpots() }, van = () => (alive(D.v) ? [D.v.pos.x, D.v.pos.z] : null);
  const fol = () => { const sh = ctx && sharedOf(ctx); return sh && sh.fl ? sh.fl[0] : null; };
  return [
    { id: "stop", text: "Stop the prisoner convoy", at: van, kind: "kill" },
    { id: "doors", text: "Break open the van's back doors", at: () => (alive(D.v) ? xz(backOf(D.v)) : null), kind: "hack" },
    ...getawaySteps(fol, D.sp ? D.sp.safe : null, "him"),
  ];
}
function cvTrack(ctx, sh, f, mine) {
  const D = ctx.data, k = !sh.stop ? 0 : !sh.open ? 1 : 2 + getawayAt(sh, f, mine);
  jobStep(ctx, k);
  jobMarks(ctx, `${k}|${alive(D.v) ? 1 : 0}`, () => (k === 0 ? [{ at: () => (alive(D.v) ? [D.v.pos.x, D.v.pos.z] : null), kind: "kill", label: "Van" },
    ...D.e.map((e) => ({ at: () => (alive(e) ? [e.pos.x, e.pos.z] : null), kind: "target", label: "Escort" }))]
    : k === 1 ? [{ at: () => (alive(D.v) ? xz(backOf(D.v)) : null), kind: "target", label: "Van doors" }]
      : [{ at: () => { const s2 = sharedOf(ctx), q = s2 && s2.fl && s2.fl[0]; return q && q.st === "free" ? [q.x, q.z] : null; }, kind: "pickup", label: "Prisoner" },
        { at: xz(D.sp && D.sp.safe), kind: "dropoff", label: "Safehouse" }]));
}
function hudLine(ctx, sh, f, mine) {
  const D = ctx.data, u = D.task ? null : useTarget(ctx, sh), parts = [], v = D.v, mp = myPos();
  if (D.task) parts.push(`<b>${D.task.text}</b> ${bar(D.task.t / D.task.sec, "#ffd34d")}`);
  else if (u) parts.push(`<b>E</b> — ${u.text}`);
  if (sh.st === "hunt") parts.push(`lockup in ${actFmt(Math.max(0, sh.drop || 0))} · <b>STOP THE CONVOY</b> ${bar((sh.eng || 0) / CONVOY.stopAt, "#ff6b5c")} shoot the van, take an escort down, or box it in${v ? ` · ${Math.round(Math.hypot(mp.x - v.pos.x, mp.z - v.pos.z))} m` : ""}`);
  else if (sh.st === "doors") parts.push("<b>OPEN THE VAN</b>: break the lock at the back (E) or blow it");
  else {
    const d = Math.round(Math.hypot(mp.x - D.sp.safe.x, mp.z - D.sp.safe.z));
    parts.push(mine ? (f.st === "car" ? ((law.stars | 0) ? `<b style="color:#ff6b5c">LOSE THE COPS</b> · then the safehouse (${d} m)` : `<b>TO THE SAFEHOUSE</b> · ${d} m`) : "<b>GET HIM IN A CAR</b> · drive up to him") : "cover the getaway");
    parts.push(`top-up now ${usd(rescueLoot(CONVOY, sh.el || 0))}`);
  }
  if (!paidRun(ctx)) parts.push("<span style=\"color:#aaa\">pays with a crew of 2-4 signed in</span>");
  const tl = ctx.left;
  return `CONVOY AMBUSH${Number.isFinite(tl) ? ` · ${actFmt(Math.max(0, tl))} left` : ""}<br>${parts.join(" · ")}`;
}

// ---------------------------------------------------------------- the activity
let registered = false;
export const CONVOY_DEFS = [];
export function register() {
  if (registered) return;
  registered = true;
  if (!NEWMAP) return;   // the old map (?map=old) has none of these roads
  definePlace({ id: CONVOY.id, name: "CONVOY AMBUSH", r: CV.startR, col: CV.col, at: () => { const s = convoySpots(); return s ? [s.meet.x, s.meet.z] : [CONVOY.meet[0], CONVOY.meet[1]]; } });
  CONVOY_DEFS.push(registerActivity({
    id: CONVOY.id, name: "CONVOY AMBUSH", col: CV.col, min: 1, max: 4, solo: true,
    blurb: "Break Dez's man out of a police prisoner convoy.",
    noPolice: false, noCheats: true, noWeapons: false, noPvp: true, restore: false,
    duration: CONVOY.maxTime - 60, scoreLabel: "OUT", lowWins: false, trackDepartures: true,
    rules: () => [
      "The prisoner van is on its rounds with a cruiser in front and one behind: the GPS follows it.",
      "Stop it: shoot the van up, take an escort down, or box the convoy in. The officers get out shooting (3 stars).",
      "Break the van's lock at the back (hold E) or blow it. Dez's man follows whoever opened it.",
      "Drive up to him and he gets in. To the safehouse with no stars; the quicker, the more it pays.",
      "Pays with a crew of 2-4 signed in. Seven minutes and the convoy gets to the lockup.",
    ],
    canStart: () => (convoySpots() ? "" : "THE CONVOY'S ROUTE ISN'T ON THIS MAP"),
    objectives: (ctx) => cvSteps(ctx),   // 40.6
    setup(ctx) {
      const D = ctx.data;
      D.sp = convoySpots(); D.task = null; D.stamped = 0; D.t = 0; D.v = null; D.e = []; D.ehp = [100, 100]; D.sq = null; D.fp = [];
      D.spd = 0; D.blockT = 0; D.jamT = 0; D.shoveT = 0;
      const li = (ctx.seed || 0) % CONVOY.loops.length;
      D.li = convoyLoop(li) ? li : 0;
      D.lp = convoyLoop(D.li);
      if (ctx.owner) D.S = { st: "hunt", stop: 0, why: "", eng: 0, esc: [100, 100], open: 0, al: 0, sx: 0, sz: 0, ht: 0, rel: null, fl: [follower(0, 0, 0)], won: 0, lost: 0, loot: 0, li: D.li };
      flash("CONVOY AMBUSH", CV.col, 2);
    },
    onGo(ctx) {
      const D = ctx.data;
      if (!ctx.owner || !D.lp) return;   // (friends: their copies come with the host's state)
      D.s = nearestS(D.lp, D.sp.meet.x, D.sp.meet.z) + CONVOY.spawnAhead;
      D.v = makeVan(false); D.e = [makeEscort(), makeEscort()];
      place3(D, 0);
      D.hp = D.v.health = 100; D.ehp = D.e.map((v) => v.health);
    },
    // crew-mg2: the leader's game left the run: this game drives the convoy from the old host's last state (where the
    // van and the escorts were, their damage, the clock to the lockup, the doors, the prisoner and who he follows);
    // its copies of the vehicles become the real ones; the officers still standing stay where they stood. The
    // prisoner, if he followed the leader who left, waits for someone to tell him to follow (E).
    adoptHost: (ctx, last) => adoptConvoy(ctx, last),
    yieldHost(ctx) {
      const D = ctx.data;
      endGuards(D);
      for (const v of [D.v, ...(D.e || [])]) if (v) v.copy = true;
    },
    step: (dt, ctx) => step(dt, ctx),
    onUse(ctx) {
      const D = ctx.data;
      if (D.task) return true;
      const u = useTarget(ctx, sharedOf(ctx));
      if (!u) return false;
      if (!u.sec) { sendAct(ctx, apply, u.kind, { i: u.i }); return true; }
      D.task = { ...u, t: 0 };
      return true;
    },
    hostNet(ctx) {
      const D = ctx.data, S = D.S, v = D.v;
      if (!S) return null;
      const r1 = (x) => Math.round(x * 10) / 10, h2 = (x) => Math.round(x * 100) / 100;
      return { st: S.st, c: v ? [r1(v.pos.x), r1(v.pos.z), h2(v.heading)] : null, sp: r1(D.spd || 0), hp: v ? Math.round(v.health) : 100,
        es: D.e.map((e) => (alive(e) ? [r1(e.pos.x), r1(e.pos.z), h2(e.heading), Math.round(e.health)] : null)),
        eng: Math.round(S.eng), stop: S.stop, open: S.open, al: S.al, rel: S.rel, el: S.rel != null ? Math.round(D.t - S.rel) : 0, fl: S.fl,
        won: S.won, lost: S.lost, why: S.why, loot: S.loot, drop: Math.round(CONVOY.dropSec - S.ht), e: enemyNet(D) };
    },
    onDirect(m, ctx, from) {
      if (m.rs) { if (ctx.owner) apply(ctx, m, from); return; }
      if (m.k === "mg") mgHurt(m);
    },
    result: (ctx) => ctx.done === 1 && !!(sharedOf(ctx) && sharedOf(ctx).won),
    missionLoot: (ctx) => { const S = ctx.data.S; return S && S.won ? S.loot : 0; },
    winText: "BROKEN OUT",
    resultSummary: (ctx) => { const sh = sharedOf(ctx); return sh && sh.won ? `top-up ${usd(sh.loot)}` : ""; },
    onEnd(ctx) { tidy(ctx); },
    cleanup(ctx) { tidy(ctx); },
  }));
  onActivityTick((dt, now, myDef, myPhase) => {
    const c = actCur();
    if (!c || !CONVOY_DEFS.includes(myDef) || !c.ctx) return;
    if (c.ctx.owner && myPhase === "run") hostTick(c.ctx, dt);
  });
  friendEnemies(CONVOY_DEFS);
}
function adoptConvoy(ctx, last) {
  const D = ctx.data, S = hostCopy(last, ["e", "el", "c", "es", "sp", "hp", "drop"]);
  if (!S || !D.lp) return;
  D.t = ctx.t;
  S.ht = Math.max(0, CONVOY.dropSec - (Number(last.drop) || 0));
  S.rel = last.rel != null ? D.t - (Number(last.el) || 0) : null;
  S.esc = [0, 1].map((k) => (Array.isArray(last.es) && last.es[k] ? Number(last.es[k][3]) || 0 : 0));
  S.why = S.why || ""; S.li = D.li;
  const c = Array.isArray(last.c) ? last.c : null;
  if (c) { S.sx = c[0]; S.sz = c[1]; }
  D.S = S;
  // the vehicles: my copies (or new ones where the old host's last state had them), now driven from here
  if (!alive(D.v) && c) { D.v = makeVan(false); put(D.v, c[0], c[1], c[2], 0); }
  if (D.v) D.v.copy = false;
  (Array.isArray(last.es) ? last.es : []).forEach((q, k) => {
    if (!q) { if (alive(D.e[k])) { try { disposeVehicle(D.e[k]); } catch { /* gone */ } } return; }
    if (!alive(D.e[k])) { D.e[k] = makeEscort(); put(D.e[k], q[0], q[1], q[2], 0); }
    D.ehp[k] = D.e[k].health = q[3];
  });
  if (alive(D.v)) { D.hp = D.v.health = Math.max(CONVOY.floor, 100 - S.eng); D.s = nearestS(D.lp, D.v.pos.x, D.v.pos.z); }
  D.spd = S.stop ? 0 : Number(last.sp) || 0; D.blockT = 0; D.jamT = 0; D.shoveT = 0;
  endGuards(D);
  clearHostEnemies();
  if (S.stop && Array.isArray(last.e) && last.e.length) {
    D.sq = newSquad({ targets: () => playerTargets(ctx, !ctx.done) });
    D.sq.frozen = false; D.sq.T = D.sq.targets();   // (the peds may step before the squad's next tick)
    adoptSquad(D.sq, last.e, { extra: () => ({ name: "officer", look: LOOKS.police }) });
  }
}
function tidy(ctx) {
  const D = ctx.data;
  D.task = null;
  endGuards(D);
  dropFollowers(D);
  beacon(null);
  dropAll(D);
}
export const convoyPlace = (id) => place(id);
// for the checks
export const __test = { apply, poseAt, nearestS, halt: (ctx, why) => halt(ctx, ctx.data, why), hitVan: (ctx, w, d, b) => hitVan(ctx, ctx.data, w, d, b) };

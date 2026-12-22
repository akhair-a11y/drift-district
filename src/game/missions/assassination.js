// Online plan 37.4: assassination contracts (PLAN.md "Missions": "Assassination contract: kill a named target; bonus
// for a specific method"). Three contracts from the broker, Elliot Crane (data/pack1.js CONTRACTS), each one real job
// run as an activity of the same id: the 37.5 minigame bridge (missions/engine.js) reserves it for a signed-in leader,
// invites the crew and pays once through the server when the run is won. Guests play every contract for fun (no pay,
// no API call).
//
// The run (solo or a crew of up to 4):
//  1. Take the contract at the broker's contact (the start circle, a street corner near the target's patch). The GPS
//     follows the target: standing at a spot, or walking a route of street corners, with 2-3 bodyguards at their side
//     (one more per extra crew member, at most 5).
//  2. The alarm: a guard or the target who's hurt and still standing, a guard down, or a player close in front of them
//     for a moment (a gun in hand is noticed from further away) sets it off. Then the guards fight (gunmen: a clear
//     line, bursts) and the target runs for a street spot 150 m off; if it gets there, the contract fails.
//  3. The target down: 1 star (2 if the alarm was on) for everyone near. The briefcase drops where they fell: E picks
//     it up (+$1,000, the job's loot). Get 60 m clear and lose the stars: the contract is won.
//  Method bonus (+25%, the client's ask, one per contract): melee (the leader's own blow, on foot with fists or a melee
//  weapon), car (the leader in a vehicle within 20 m when the target went down), quiet (no alarm before the kill).
//  Lost: time up, the target got away, or the leader down (wasted / busted).
//
// Online: the leader's game (the activity's host) runs the target and the guards (mg-npc.js peds with this file's own
// step; friends see and shoot them through showHostEnemies); friends send "case" (picked up the briefcase) as an "mg"
// direct message with as: 1. Each player gets their own stars and reports [stars] as their extra.
import * as THREE from "three";
import { online, scene } from "../00-scene.js";
import { car } from "../04-vehicles.js";
import { player, session } from "../05-player.js";
import { addStars, law } from "../11-wanted.js";
import { flash } from "../14-law-loop.js";
import { addTracer, curW, muzzleFlash, rayHit } from "../18-combat-core.js";
import { netDirect } from "../23-online.js";
import { ACT_DEFS, actCur, actFmt, onActivityNetTick, onActivityTick, registerActivity } from "../activity.js";
import { definePlace, place } from "../activity-places.js";
import { NEWMAP } from "../map-mode.js";
import { openDry } from "../mg-bounty.js";
import { KINDS, clearHostEnemies, endSquad, hostRigCount, mgHurt, newSquad, playerTargets, showHostEnemies, spawnEnemy, squadNet, stepHostEnemies, streetStep, tickSquad } from "../mg-npc.js";
import { NET, nearestRoad } from "../road-net.js";
import { WORLD } from "../world-net.js";
import { CONTRACT, CONTRACTS, METHODS } from "./data/pack1.js";
import { jobMarks, jobStep } from "./job-steps.js";
import { adoptSquad, crewDown, hostCopy, yieldSquads } from "./crew-run.js";   // crew-mg: a crew job fails only when the whole crew is down; crew-mg2: the hand-over

// tuning (the checks read these)
export const AS = {
  startR: 3, startFar: 85, walk: 1.3, pause: 3, flee: 4.2, guardRun: 3.3, maxGuards: 5, tgtHp: 0.35,
  see: 10, seeGun: 14, cone: 1.0, close: 3.5, seeRate: 0.9, calm: 0.3,
  range: 28, keep: 7, shot: [0.9, 1.5], acc: 0.38, losEvery: 0.4, leash: 80,
  carR: 20, starR: 120, caseR: 2.2, awayR: 5,
  col: "#c84a4a",
};
const GUARD_AT = [[-1.2, -1.1], [1.2, -1.1], [0, -2.0], [-1.8, 0.4], [1.8, 0.4]];

// ---------------------------------------------------------------- where things are (once, on the built map)
const siteXZ = (id) => { const s = (WORLD.sites || []).find((q) => q.id === id); return s ? [s.x, s.z] : null; };
// a sidewalk spot by the road nearest x, z (open, dry); the road's own middle if no side is open
export function sideSpot(x, z) {
  const q = nearestRoad(x, z, 120);
  if (!q) return openDry(x, z, 1) ? [x, z] : null;
  const w = NET.edges[q.e].w || 8;
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2, sx = q.x + Math.cos(a) * (w / 2 + 2), sz = q.z + Math.sin(a) * (w / 2 + 2);
    const q2 = nearestRoad(sx, sz, 30);
    if ((!q2 || q2.d > NET.edges[q2.e].w / 2 + 0.5) && openDry(sx, sz, 1)) return [sx, sz];
  }
  return [q.x, q.z];
}
let spots = null;   // id -> { route: [[x, z], ...], start: [x, z] }
export function contractSpots(id) {
  if (!spots) {
    spots = new Map();
    if (NEWMAP) for (const c of CONTRACTS) {
      const s = siteXZ(c.near);
      if (!s) continue;
      const route = [];   // (two offsets that land on the same corner count once)
      for (const [dx, dz] of c.route || [[0, 0]]) {
        const p = sideSpot(s[0] + dx, s[1] + dz);
        if (p && route.every((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) > 15)) route.push(p);
      }
      if (!route.length) continue;
      // the broker's contact: a sidewalk about 85 m from where the target starts, away from every other place
      // (the other activities' places, never a contract's own: those are being worked out right here)
      const [hx, hz] = route[0], others = ACT_DEFS.filter((d) => !CONTRACTS.some((q) => q.id === d.id)).map((d) => place(d.place || d.id)).filter(Boolean);
      let start = null;
      for (let k = 0; k < 24 && !start; k++) {
        const a = k * 0.9 + c.fee, d = AS.startFar + (k % 3) * 12, p = sideSpot(hx + Math.cos(a) * d, hz + Math.sin(a) * d);
        if (!p || !openDry(p[0], p[1], 1.2) || Math.hypot(p[0] - hx, p[1] - hz) < 50) continue;
        if (others.some((o) => Math.hypot(o.x - p[0], o.z - p[1]) < o.r + 25)) continue;
        start = p;
      }
      spots.set(c.id, { route, start: start || sideSpot(hx + AS.startFar, hz) });
    }
  }
  return spots.get(id) || null;
}

// ---------------------------------------------------------------- the run
const ownerId = () => { const c = actCur(); return c ? c.owner : null; };
const myPos = () => (session.mode === "drive" ? car.pos : player.pos);
function shared(ctx) {
  if (ctx.owner) return ctx.data.S || null;
  const h = ctx.host();
  return h && h.d && h.age < 6 ? h.d : null;
}
const wrap = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
function turnTo(p, dx, dz, rate, dt) { p.heading += wrap(Math.atan2(dx, dz) - p.heading) * Math.min(1, rate * dt); }
function walk(p, tx, tz, spd, dt) {
  let wx = tx, wz = tz;
  if (Math.hypot(tx - p.pos.x, tz - p.pos.z) > 14) { const w = streetStep(p.pos.x, p.pos.z, tx, tz); wx = w.x; wz = w.z; }
  const dx = wx - p.pos.x, dz = wz - p.pos.z, d = Math.hypot(dx, dz);
  if (d < 0.05) return 0;
  const s = Math.min(spd * dt, d);
  p.pos.x += (dx / d) * s; p.pos.z += (dz / d) * s;
  turnTo(p, dx, dz, 7, dt);
  return spd;
}
// a street spot `far` metres from (x, z), away from (ax, az)
function fleeSpot(x, z, ax, az, far) {
  const dx = x - ax, dz = z - az, d = Math.hypot(dx, dz) || 1;
  for (const turn of [0, 0.6, -0.6, 1.2, -1.2, 2]) {
    const a = Math.atan2(dx / d, dz / d) + turn, p = sideSpot(x + Math.sin(a) * far, z + Math.cos(a) * far);
    if (p && Math.hypot(p[0] - x, p[1] - z) > far * 0.6) return p;
  }
  return [x + (dx / d) * far, z + (dz / d) * far];
}

// one ped of the squad, one frame (the target or a guard)
const _o = new THREE.Vector3(), _d = new THREE.Vector3();
function pedStep(ctx, S0, p, dt, hit) {
  const D = ctx.data, S = D.S;
  if (p.mgDead || !S) return 0;
  if (p === D.tg) {
    p.mgAim = false;
    if (S.al) {   // running for it
      if (!D.flee) { const t = nearestPlayer(S0, p); D.flee = fleeSpot(p.pos.x, p.pos.z, t ? t.x : p.pos.x, t ? t.z : p.pos.z - 1, CONTRACT.fleeR); }
      if (Math.hypot(D.flee[0] - p.pos.x, D.flee[1] - p.pos.z) < AS.awayR) { S.away = 1; return 0; }
      return walk(p, D.flee[0], D.flee[1], AS.flee, dt);
    }
    const R = D.spots.route;
    if (R.length < 2) { turnTo(p, Math.sin(D.home.h), Math.cos(D.home.h), 2, dt); return 0; }
    if (D.wait > 0) { D.wait -= dt; return 0; }
    const w = R[D.wp];
    if (Math.hypot(w[0] - p.pos.x, w[1] - p.pos.z) < 1.5) {   // there: a pause, then on to the next (back and forth)
      D.wait = AS.pause;
      if (D.wp + D.dir >= R.length || D.wp + D.dir < 0) D.dir = -D.dir;
      D.wp += D.dir;
      return 0;
    }
    return walk(p, w[0], w[1], AS.walk, dt);
  }
  // a guard: at the target's side; in a fight, shoot the nearest player with a clear line, close in when there's none
  const tg = D.tg, k = p.mgSlot || 0;
  if (!S.al) {
    p.mgAim = false;
    if (!tg || tg.mgDead) return 0;
    const [ox, oz] = GUARD_AT[k % GUARD_AT.length], c = Math.cos(tg.heading), s = Math.sin(tg.heading);
    const gx = tg.pos.x + ox * c + oz * s, gz = tg.pos.z - ox * s + oz * c, d = Math.hypot(gx - p.pos.x, gz - p.pos.z);
    if (d < 0.3) { turnTo(p, Math.sin(tg.heading), Math.cos(tg.heading), 3, dt); return 0; }
    return walk(p, gx, gz, Math.min(AS.guardRun, AS.walk * (d > 2 ? 2 : 1.1)), dt);
  }
  const t = nearestPlayer(S0, p);
  if (!t) { p.mgAim = false; return 0; }
  const dx = t.x - p.pos.x, dz = t.z - p.pos.z, d = Math.hypot(dx, dz);
  const home = tg && !tg.mgDead ? tg.pos : D.kill ? { x: D.kill[0], z: D.kill[1] } : p.pos;
  if (d > AS.leash * 1.5) { p.mgAim = false; return 0; }   // long gone: they stop
  turnTo(p, dx, dz, 9, dt);
  p.mgLosT = (p.mgLosT || 0) - dt;
  if (p.mgLosT <= 0) {
    p.mgLosT = AS.losEvery;
    _o.set(p.pos.x + Math.sin(p.heading) * 0.5, 1.4, p.pos.z + Math.cos(p.heading) * 0.5);
    _d.set(dx, (t.y || 0) + 1.1 - 1.4, dz).normalize();
    const h = rayHit(_o, _d, Math.min(d + 1, AS.range + 2), p, null);
    p.mgLos = d < AS.range && (h.t >= d - 1.2 || h.kind === "player" || (h.kind === "veh" && !t.foot) || (h.kind === "ped" && h.obj && h.obj.remote));
  }
  p.mgAim = !!p.mgLos;
  let spd = 0;
  if ((!p.mgLos || d > AS.range * 0.85) && Math.hypot(home.x - p.pos.x, home.z - p.pos.z) < AS.leash) spd = walk(p, t.x, t.z, AS.guardRun, dt);
  p.mgCd = (p.mgCd || 0) - dt;
  if (p.mgLos && p.mgCd <= 0) {
    p.mgCd = AS.shot[0] + D.rng() * (AS.shot[1] - AS.shot[0]);
    p.mgFired = ((p.mgFired || 0) + 1) & 7;
    _o.set(p.pos.x + Math.sin(p.heading) * 0.5, 1.4, p.pos.z + Math.cos(p.heading) * 0.5);
    _d.set(t.x, (t.y || 0) + 1.2, t.z);
    try { muzzleFlash(_o, false); addTracer(_o, _d, true); } catch { /* no effects headless */ }
    if (D.rng() < AS.acc - d * 0.008 - (t.foot ? 0 : 0.1)) hit(t);
  }
  return spd;
}
function nearestPlayer(S0, p) {
  let best = null, bd = 1e9;
  for (const t of S0.T || []) { if (!t.alive) continue; const d = Math.hypot(t.x - p.pos.x, t.z - p.pos.z); if (d < bd) { bd = d; best = t; } }
  return best;
}

const TARGET_LOOK = { skin: [0xf1c8a4, 0xe0ac7e, 0x8d5524], top: [0x2a2a30, 0x3a2c4a], bot: [0x1d1f26], hair: [0x8a8a8a, 0x1a1a1f] };
const GUARD_LOOK = { skin: [0xe0ac7e, 0xc68642, 0x5c3a1e], top: [0x1d1d22], bot: [0x1d1f26], hair: [0x1a1a1f] };
function crewSquad(ctx, c) {
  const D = ctx.data, sp = D.spots, [hx, hz] = sp.route[0];
  D.home = { x: hx, z: hz, h: Math.atan2(sp.start[0] - hx, sp.start[1] - hz) };
  D.sq = newSquad({ nav: {}, brains: new Map(), targets: () => playerTargets(ctx, !ctx.done), rivalStep: (S, p, dt, hit) => pedStep(ctx, S, p, dt, hit) });
  D.sq.frozen = false;
  D.sq.onKill = (p, by) => onKill(ctx, c, p, by);
  return D.sq;
}
// crew-mg2: the leader's game left the run: this game hosts the contract from the old host's last state (the alarm,
// the target alive or down and where, the briefcase, the method bonus); the target and the guards still standing are
// back where they stood (the target goes on with its walk, or runs if it was running)
function adoptContract(ctx, c, last) {
  const D = ctx.data, S = hostCopy(last);
  if (!S || !D.spots) return;
  S.sus = Number(S.sus) || 0;
  D.S = S;
  yieldSquads(D);
  D.tg = null; D.flee = null; D.wait = 0; D.dir = 1;
  D.kill = S.dead ? [S.kx, S.kz] : null;
  crewSquad(ctx, c);
  let k = 0;
  adoptSquad(D.sq, last.e, {
    extra: (row) => (row[5] === KINDS.thug.id && !S.dead ? { hpMul: AS.tgtHp, name: "target", look: TARGET_LOOK } : { name: "guard", look: GUARD_LOOK }),
    after: (p, row) => {
      if (row[5] === KINDS.thug.id && !S.dead && !D.tg) { D.tg = p; return; }
      p.mgSlot = k++; p.mgAim = false;
    },
  });
  const R = D.spots.route;   // (the target's next stop: the nearest point of its walk)
  if (D.tg && R.length > 1) { let bd = Infinity; R.forEach((w, i) => { const d = Math.hypot(w[0] - D.tg.pos.x, w[1] - D.tg.pos.z); if (d < bd) { bd = d; D.wp = i; } }); }
  else D.wp = Math.min(1, R.length - 1);
}
function spawnCrew(ctx, c) {
  const D = ctx.data, sp = D.spots, [hx, hz] = sp.route[0];
  crewSquad(ctx, c);
  D.tg = spawnEnemy(D.sq, "thug", hx, hz, { hpMul: AS.tgtHp, name: "target", h: D.home.h, look: TARGET_LOOK });
  D.wp = Math.min(1, sp.route.length - 1); D.dir = 1; D.wait = 0; D.flee = null;
  const n = Math.min(AS.maxGuards, c.guards + Math.max(0, ctx.members.length - 1));   // 37.8: more guards for a bigger crew
  for (let k = 0; k < n; k++) {
    const [ox, oz] = GUARD_AT[k];
    const g = spawnEnemy(D.sq, "gunman", hx + ox, hz + oz, { name: "guard" + k, look: GUARD_LOOK });
    if (!g) break;
    g.mgSlot = k; g.mgAim = false;
  }
  D.S.g = D.sq.peds.length - 1;
}
// the target went down (host): the kill spot, the method, the alarm for the guards
function onKill(ctx, c, p, by) {
  const D = ctx.data, S = D.S;
  if (p !== D.tg) { if (!S.al) raise(ctx, "A GUARD WENT DOWN"); return; }
  if (S.dead) return;
  S.dead = 1; S.kx = Math.round(p.pos.x * 10) / 10; S.kz = Math.round(p.pos.z * 10) / 10; D.kill = [S.kx, S.kz];
  const mine = by === "me", w = typeof curW === "function" ? curW() : null;
  const ok = c.method === "quiet" ? !S.al
    : c.method === "melee" ? mine && session.mode === "foot" && !!(w && w.melee)
    : c.method === "car" ? mine && session.mode === "drive" && Math.hypot(car.pos.x - p.pos.x, car.pos.z - p.pos.z) < AS.carR : false;
  S.loud = S.al ? 1 : 0;
  S.mf = ok ? 1 : 0;
  S.al = 1;
  flash(ok ? `TARGET DOWN · ${c.method.toUpperCase()} BONUS` : "TARGET DOWN", "#9fe870", 2.4);
}
function raise(ctx, why) {
  const S = ctx.data.S;
  if (S.al) return;
  S.al = 1;
  flash(why || "THEY'VE SEEN YOU", "#ff6b5c", 2.2);
}
// host: once a frame while the run is on
function hostTick(ctx, c, dt) {
  const D = ctx.data, S = D.S;
  if (!S || S.won || S.lost) return;
  const sq = D.sq;
  if (sq) {
    // hurt and still standing: the alarm (a clean kill in one blow isn't seen in time)
    if (!S.al) for (const p of sq.peds) if (!p.mgDead && p.hp > 0 && !p.ko && p.hp < p.mgHp0 - 0.5) { raise(ctx, p === D.tg ? "THE TARGET IS RUNNING" : "THE GUARDS ARE ON TO YOU"); break; }
    if (!S.al && !S.dead) watch(ctx, dt);
    tickSquad(sq, dt);
    const t = D.tg;
    if (t && !t.mgDead) { S.tx = Math.round(t.pos.x); S.tz = Math.round(t.pos.z); }
  }
  if (S.away && !S.dead) { S.lost = 1; S.st = "lost"; flash("THE TARGET GOT AWAY", "#ff6b5c", 2.4); return; }
  if (crewDown(ctx)) { S.lost = 1; S.st = "lost"; return; }
  if (!S.dead) { S.st = S.al ? "chase" : "hunt"; return; }
  let stars = law.stars | 0;
  for (const q of ctx.peers()) { if (q.gone || q.done === 2) continue; const x = Array.isArray(q.extra) ? q.extra : null; if (x) stars = Math.max(stars, x[0] | 0); }
  const f = myPos(), far = Math.hypot(f.x - S.kx, f.z - S.kz) >= CONTRACT.clearR;
  S.st = stars || !far ? "escape" : "won";
  if (S.st === "won" && !S.won) { S.won = 1; S.loot = S.cs ? c.briefcase : 0; flash(`CONTRACT DONE${S.cs ? " · BRIEFCASE" : ""}`, "#9fe870", 2.6); }
}
// the guards' and the target's eyes before the alarm: someone close in front for a moment, or a gun seen further off
function watch(ctx, dt) {
  const D = ctx.data, S = D.S, sq = D.sq, w = typeof curW === "function" ? curW() : null, gun = session.mode === "foot" && w && !w.melee;
  let rate = 0;
  for (const p of sq.peds) {
    if (p.mgDead) continue;
    for (const t of sq.T || []) {
      if (!t.alive) continue;
      const dx = t.x - p.pos.x, dz = t.z - p.pos.z, d = Math.hypot(dx, dz);
      const reach = t.me && gun ? AS.seeGun : AS.see;
      if (d > reach) continue;
      if (Math.abs(wrap(Math.atan2(dx, dz) - p.heading)) > AS.cone) continue;
      if (d > AS.close && !(t.me && gun)) continue;   // unarmed and not in their face: nothing to see
      rate = Math.max(rate, AS.seeRate * (1.4 - d / reach) * (d < AS.close ? 2 : 1));
    }
  }
  S.sus = rate > 0 ? Math.min(1, (S.sus || 0) + rate * dt) : Math.max(0, (S.sus || 0) - AS.calm * dt);
  if (S.sus >= 1) raise(ctx, "THEY'VE SEEN YOU");
}

// ---------------------------------------------------------------- per frame, everyone
const bar = (v, col) => `<span style="display:inline-block;vertical-align:middle;width:64px;height:8px;background:#222;border:1px solid #555"><span style="display:block;height:100%;width:${Math.round(Math.max(0, Math.min(1, v)) * 100)}%;background:${col}"></span></span>`;
const _geoCase = new Map();
function caseMesh(D, sh) {
  if (!D.caseM) {
    if (!_geoCase.has("g")) { _geoCase.set("g", new THREE.BoxGeometry(0.45, 0.32, 0.12)); _geoCase.set("m", new THREE.MeshStandardMaterial({ color: 0x3a2a1a, roughness: 0.5 })); }
    D.caseM = new THREE.Mesh(_geoCase.get("g"), _geoCase.get("m"));
    scene.add(D.caseM);
  }
  D.caseM.position.set(sh.kx + 0.5, 0.18, sh.kz);
  D.caseM.visible = !sh.cs;
}
function step(dt, ctx, c) {
  const D = ctx.data, sh = shared(ctx);
  if (!sh) { if (!ctx.owner && ctx.t > 6) ctx.lose("HOST LEFT"); ctx.hud("waiting for the leader"); return; }
  if (sh.lost) { ctx.lose(sh.away ? "TARGET GOT AWAY" : "JOB OFF"); return; }
  if (sh.won) { ctx.setScore(sh.loot); ctx.finish(sh.loot); return; }
  const f = myPos();
  if (sh.dead) {
    if (!D.starMe) { D.starMe = 1; if (Math.hypot(f.x - sh.kx, f.z - sh.kz) < AS.starR) { const want = sh.loud ? 2 : 1; if ((law.stars | 0) < want) addStars(want - (law.stars | 0)); } }
    caseMesh(D, sh);
  }
  asTrack(ctx, c, sh);   // 40.6: the tracker follows the target (its first step's target moves with them)
  ctx.setExtra([law.stars | 0]);
  ctx.setScore(sh.cs ? c.briefcase : 0);
  const dist = sh.dead ? Math.hypot(f.x - sh.kx, f.z - sh.kz) : sh.tx != null ? Math.hypot(f.x - sh.tx, f.z - sh.tz) : 0;
  const parts = [];
  if (!sh.dead) {
    parts.push(`<b>${c.name.toUpperCase()}</b>: ${c.target} · ${Math.round(dist)} m`);
    parts.push(`bonus +25%: ${METHODS[c.method].toLowerCase()}`);
    if (sh.al) parts.push(`<b style="color:#ff6b5c">THE TARGET IS RUNNING</b>`);
    else if (sh.sus > 0.05) parts.push(`seen ${bar(sh.sus, sh.sus > 0.6 ? "#ff6b5c" : "#ffb347")}`);
  } else {
    if (!sh.cs && session.mode === "foot" && dist < AS.caseR) parts.push("<b>E</b> — TAKE THE BRIEFCASE (+$" + c.briefcase.toLocaleString("en-US") + ")");
    else if (!sh.cs) parts.push(`the briefcase is by the body (+$${c.briefcase.toLocaleString("en-US")})`);
    parts.push(dist < CONTRACT.clearR ? `get clear: ${Math.round(CONTRACT.clearR - dist)} m` : "");
    if (law.stars) parts.push(`<b style="color:#ff6b5c">LOSE THE COPS</b>`);
  }
  const tl = ctx.left;
  ctx.hud(`${sh.mf ? "METHOD BONUS · " : ""}${Number.isFinite(tl) ? `${actFmt(Math.max(0, tl))} left` : ""}<br>${parts.filter(Boolean).join(" · ")}`);
}
// 40.6: the tracker: the target (moving), the briefcase by the body, get clear, lose the cops
function asSteps(ctx, c) {
  return [
    { id: "kill", text: `Take out the target (${c.method} bonus)`.slice(0, 40), at: ctx ? () => asTarget(ctx) : (contractSpots(c.id) || { route: [null] }).route[0], kind: "kill" },
    { id: "case", text: "Grab the briefcase (optional)", at: ctx ? () => { const sh = shared(ctx); return sh && sh.dead ? [sh.kx, sh.kz] : null; } : null, kind: "collect" },
    { id: "clear", text: `Get ${CONTRACT.clearR} m clear of the body`, kind: "escape" },
    { id: "cops", text: "Lose the cops", kind: "escape" },
  ];
}
// where the target is now: the host's own ped, else the host's last word on it, else their first spot
function asTarget(ctx) {
  const D = ctx.data, sh = shared(ctx);
  if (sh && sh.dead) return null;
  if (ctx.owner && D.tg && !D.tg.mgDead) return [D.tg.pos.x, D.tg.pos.z];
  if (sh && sh.tx != null) return [sh.tx, sh.tz];
  return D.spots ? D.spots.route[0].slice() : null;
}
function asTrack(ctx, c, sh) {
  const f = myPos(), dist = sh.dead ? Math.hypot(f.x - sh.kx, f.z - sh.kz) : 0;
  const k = !sh.dead ? 0 : !sh.cs && dist < CONTRACT.clearR ? 1 : dist < CONTRACT.clearR ? 2 : 3;
  jobStep(ctx, k);
  jobMarks(ctx, `${sh.dead}|${sh.cs}`, () => (!sh.dead ? [{ at: () => asTarget(ctx), kind: "kill", label: "Target" }]
    : !sh.cs ? [{ at: [sh.kx + 0.5, sh.kz], kind: "pickup", label: "Briefcase" }] : []));
}
function onUse(ctx, c) {
  const D = ctx.data, sh = shared(ctx);
  if (!sh || !sh.dead || sh.cs || sh.won || session.mode !== "foot") return false;
  if (Math.hypot(player.pos.x - sh.kx, player.pos.z - sh.kz) > AS.caseR) return false;
  if (ctx.owner) takeCase(ctx, c);
  else { const to = ownerId(); if (to && online()) netDirect(to, { k: "mg", as: 1, a: "case" }); }
  D.tookCase = 1;
  flash(`BRIEFCASE · +$${c.briefcase.toLocaleString("en-US")}`, "#9fe870", 2);
  return true;
}
function takeCase(ctx) { const S = ctx.data.S; if (S && S.dead && !S.cs && !S.won && !S.lost) S.cs = 1; }

// ---------------------------------------------------------------- the activities (one per contract)
let registered = false;
export const CONTRACT_DEFS = [];
export function registerContracts() {
  if (registered) return;
  registered = true;
  if (!NEWMAP) return;
  for (const c of CONTRACTS) {
    definePlace({ id: c.id, name: (c.name + " (contract)").toUpperCase(), r: AS.startR, col: AS.col,
      at: () => { const s = contractSpots(c.id); return s ? s.start : [0, 0]; }, h: 0 });
    CONTRACT_DEFS.push(registerActivity({
      id: c.id, name: c.name.toUpperCase(), col: AS.col, min: 1, max: 4, solo: true,
      blurb: `A contract from Elliot Crane: ${c.target}.`,
      noPolice: false, noCheats: true, noWeapons: false, noPvp: true, restore: false,
      duration: CONTRACT.maxTime - 60, scoreLabel: "BRIEFCASE", lowWins: false, trackDepartures: true,
      rules: () => [
        `The target: ${c.target}. The GPS follows them; ${c.guards} bodyguards stay at their side.`,
        `Bonus +25%: ${METHODS[c.method].toLowerCase()}.`,
        "Hurt them without killing them, or get seen, and the target runs: if they get away, the contract fails.",
        "Take the briefcase from the body (+$1,000), get clear and lose the cops.",
      ],
      canStart: () => (contractSpots(c.id) ? "" : "THIS CONTRACT ISN'T ON THIS MAP"),
      objectives: (ctx) => asSteps(ctx, c),   // 40.6
      setup(ctx) {
        const D = ctx.data;
        D.spots = contractSpots(c.id); D.starMe = 0; D.kill = null;
        let seed = ctx.seed || 1;
        D.rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
        if (ctx.owner) D.S = { st: "hunt", al: 0, sus: 0, dead: 0, kx: 0, kz: 0, cs: 0, away: 0, mf: 0, loud: 0, won: 0, lost: 0, loot: 0, tx: null, tz: null, g: 0 };
        flash(c.name.toUpperCase(), AS.col, 2);
      },
      onGo(ctx) { if (ctx.owner && ctx.data.S) spawnCrew(ctx, c); },
      adoptHost: (ctx, last) => adoptContract(ctx, c, last),   // crew-mg2: the host hand-over
      yieldHost(ctx) { yieldSquads(ctx.data); ctx.data.tg = null; },
      step: (dt, ctx) => step(dt, ctx, c),
      onUse: (ctx) => onUse(ctx, c),
      hostNet(ctx) {
        const S = ctx.data.S;
        if (!S) return null;
        return { ...S, sus: Math.round(S.sus * 100) / 100, e: ctx.data.sq ? squadNet(ctx.data.sq) : [] };
      },
      onDirect(m, ctx) {
        if (m.as) { if (ctx.owner && m.a === "case") takeCase(ctx); return; }
        if (m.k === "mg") mgHurt(m);
      },
      result: (ctx) => ctx.done === 1 && !!(shared(ctx) && shared(ctx).won),
      // 37.5 bridge: the briefcase as loot, the method as the bonus flag; the server checks both against the data
      missionLoot: (ctx) => { const S = ctx.data.S; return S && S.won ? S.loot : 0; },
      missionFlags: (ctx) => { const S = ctx.data.S; return S && S.won && S.mf ? [c.method] : []; },
      winText: "CONTRACT DONE",
      resultSummary: (ctx) => { const sh = shared(ctx); return sh ? `${sh.mf ? c.method + " bonus" : "no bonus"}${sh.cs ? " · briefcase" : ""}` : ""; },
      onEnd(ctx) { tidy(ctx); },
      cleanup(ctx) { tidy(ctx); },
    }));
  }
  onActivityTick((dt, now, myDef, myPhase) => {
    const a = actCur();
    if (!a || !CONTRACT_DEFS.includes(myDef) || !a.ctx || !a.ctx.owner || myPhase !== "run") return;
    hostTick(a.ctx, CONTRACTS.find((c) => c.id === myDef.id), dt);
  });
  onActivityNetTick((dt) => {
    const a = actCur(), ctx = a && a.ctx;
    const mine = a && CONTRACT_DEFS.includes(a.def) && (a.phase === "count" || a.phase === "run") && ctx && !ctx.owner;
    if (!mine) { if (a && CONTRACT_DEFS.includes(a.def) && hostRigCount()) clearHostEnemies(); return; }
    const h = ctx.host();
    if (h && h.d && h.d.e) showHostEnemies(h.d.e, h.p);
    stepHostEnemies(dt);
  });
}
function tidy(ctx) {
  const D = ctx.data;
  if (D.sq) { endSquad(D.sq); D.sq = null; }
  clearHostEnemies();
  if (D.caseM) { scene.remove(D.caseM); D.caseM = null; }
}
export const contractPlace = (id) => place(id);
export const __test = { onKill, takeCase, fleeSpot };

// Stage 23.3: mini BATTLE ROYALE (built on the activity manager, activity.js, and the shared enemy system, mg-npc.js).
// Walk into the start at the gas station and press ENTER. Everyone (and a few AI rivals: 5 solo, fewer the more
// friends there are) is dropped at separate spots on the streets round a big circle, with the same gear: a pistol,
// an SMG and some armour. Crates on the streets inside the circle hold rifles, shotguns, a sniper, armour, health
// and ammo. The circle (a blue wall in the world, a ring on the minimap and the map) holds, then shrinks in five
// steps to nothing; outside it you lose health, faster each step. No respawns, police and the cheat off, friendly
// fire on. Last one standing wins; the score is your eliminations. Rounds run about 6 minutes (7:30 at most).
// The circle runs on the shared run clock and the round's seed, so every friend sees the same one with nothing sent.
// The host's game runs the AI rivals (and the zone hurting them); friends see and shoot them through mg-npc.js.
import * as THREE from "three";
import { scene } from "./00-scene.js";
import { N, WALL, bcen } from "./01-city-layout.js";
import { NEWMAP } from "./map-mode.js";
import { car } from "./04-vehicles.js";
import { player, session } from "./05-player.js";
import { flash } from "./14-law-loop.js";
import { WEAPONS, WI, pl, playerHurt } from "./18-combat-core.js";
import { selectWeapon } from "./20-weapons.js";
import { actCur, actFmt, dismountNow, onActivityNetTick, onActivityTick, registerActivity } from "./activity.js";
import { landmarkPoint } from "./world-sites.js";
import { definePlace } from "./activity-places.js";
import { objRun } from "./obj-run.js";   // 40.6: the objective tracker's steps
import { clearHostEnemies, endSquad, hostRigCount, mgHurt, newSquad, plainBlock, playerTargets, roadSpot, showHostEnemies, spawnEnemy, squadNet, stepHostEnemies, tickSquad } from "./mg-npc.js";

export const BR = {
  id: "royale", r0: 150, duration: 450, aiMax: 5, aiTotal: 6, hostStale: 3.5, armor: 50, crates: 16, pickR: 1.6,
  // [hold s, shrink s, radius after, damage per second outside]
  steps: [[60, 45, 100, 1.5], [40, 40, 60, 3], [30, 35, 32, 5], [25, 30, 14, 8], [20, 30, 0, 12]],
  loadout: { pistol: [12, 48], smg: [30, 90] },
  names: ["VIPER", "GHOST", "BLAZE", "NOMAD", "RAVEN"],
};
// crate kinds: weapon ids get the gun (or more ammo for it), "armor" +50, "health" +50, "ammo" for everything you have
const CRATE_KINDS = ["rifle", "shotgun", "rifle", "health", "armor", "ammo", "sniper", "shotgun", "health", "armor", "ammo", "rifle", "health", "ammo", "armor", "shotgun"];
const CRATE_COL = { rifle: 0x3d6ea8, shotgun: 0x3d6ea8, sniper: 0x6a3da8, health: 0xe8e8e8, armor: 0x2a4a8a, ammo: 0x4a5a2a };

// the round's random numbers (the same on every screen: seeded)
function rng(seed) { let x = (seed >>> 0) || 1; return () => { x ^= x << 13; x >>>= 0; x ^= x >> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; }; }
// the circle plan for a round: [{ t0 hold start, t1 shrink start, t2 shrink end, x0, z0, r0, x1, z1, r1, dps }]
// Downtown, Midtown and Neon Mile (world-plan.js districts)
const NEW_CENTRES = [[132, -78], [-10, -70], [110, 120]];
export function zonePlan(seed) {
  const R = rng(seed * 7919 + 13);
  const mid = Math.floor(N / 2), cand = [];
  for (let i = mid - 3; i <= mid + 2; i++) for (let j = mid - 3; j <= mid + 2; j++) if (plainBlock(i, j)) cand.push([i, j]);
  let x, z, r = BR.r0, t = 0;
  if (NEWMAP) {   // the redeveloped map (stage 27): the middle of a built-up district, on dry ground
    const [cx, cz] = NEW_CENTRES[Math.floor(R() * NEW_CENTRES.length)];
    x = cx; z = cz;
  } else {
    const [bi, bj] = cand.length ? cand[Math.floor(R() * cand.length)] : [mid, mid];
    x = bcen(bi); z = bcen(bj);
    const lim = WALL - 20;
    x = Math.max(-lim + r * 0.5, Math.min(lim - r * 0.5, x)); z = Math.max(-lim + r * 0.5, Math.min(lim - r * 0.5, z));
  }
  const plan = [];
  for (const [hold, shrink, r1, dps] of BR.steps) {
    const a = R() * Math.PI * 2, d = R() * Math.max(0, r - r1) * 0.8;
    const x1 = x + Math.cos(a) * d, z1 = z + Math.sin(a) * d;
    plan.push({ t0: t, t1: t + hold, t2: t + hold + shrink, x0: x, z0: z, r0: r, x1, z1, r1, dps });
    t += hold + shrink; x = x1; z = z1; r = r1;
  }
  return plan;
}
// the circle at time t (seconds since GO): { x, z, r, next: { x, z, r }, dps, shrinking, until }
export function zoneAt(plan, t) {
  for (const s of plan) {
    if (t < s.t1) return { x: s.x0, z: s.z0, r: s.r0, nx: s.x1, nz: s.z1, nr: s.r1, dps: s.dps, shrinking: false, until: s.t1 - t };
    if (t < s.t2) { const k = (t - s.t1) / (s.t2 - s.t1); return { x: s.x0 + (s.x1 - s.x0) * k, z: s.z0 + (s.z1 - s.z0) * k, r: s.r0 + (s.r1 - s.r0) * k, nx: s.x1, nz: s.z1, nr: s.r1, dps: s.dps, shrinking: true, until: s.t2 - t }; }
  }
  const L = plan[plan.length - 1];
  return { x: L.x1, z: L.z1, r: L.r1, nx: L.x1, nz: L.z1, nr: L.r1, dps: L.dps * 1.5, shrinking: false, until: 0 };
}
// drop spots round the first circle, on the streets: n of them, evenly spread, starting at a seeded angle
export function dropSpots(plan, seed, n) {
  const R = rng(seed * 31 + 7), s = plan[0], a0 = R() * Math.PI * 2, out = [];
  for (let k = 0; k < n; k++) { const a = a0 + (k / n) * Math.PI * 2; out.push(roadSpot(s.x0 + Math.cos(a) * s.r0 * 0.62, s.z0 + Math.sin(a) * s.r0 * 0.62)); }
  return out;
}
function cratesFor(plan, seed) {
  const R = rng(seed * 101 + 3), s = plan[0], out = [];
  for (let k = 0; k < BR.crates; k++) {
    const a = R() * Math.PI * 2, d = Math.sqrt(R()) * s.r0 * 0.85, [x, z] = roadSpot(s.x0 + Math.cos(a) * d, s.z0 + Math.sin(a) * d);
    out.push({ x, z, k: CRATE_KINDS[k % CRATE_KINDS.length], on: true });
  }
  return out;
}

// ---------------------------------------------------------------- the world bits: the blue wall and the crates
let V = null;
function visuals() {
  if (V) return V;
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 60, 64, 1, true), new THREE.MeshBasicMaterial({ color: 0x3d8bff, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false }));
  wall.position.y = 25; wall.visible = false; wall.renderOrder = 5;
  const box = new THREE.BoxGeometry(0.8, 0.55, 0.6), mats = {};
  for (const k in CRATE_COL) mats[k] = new THREE.MeshStandardMaterial({ color: CRATE_COL[k], emissive: CRATE_COL[k], emissiveIntensity: 0.35 });
  const crates = [];
  for (let k = 0; k < BR.crates; k++) { const m = new THREE.Mesh(box, mats.ammo); m.visible = false; m.castShadow = true; scene.add(m); crates.push(m); }
  scene.add(wall);
  V = { wall, crates, mats };
  return V;
}
const myPos = () => (session.mode === "drive" ? car.pos : player.pos);

export let ROYALE = null;
export const royaleVisuals = () => V;   // (for the check)
export function registerRoyale() {
// the start: the gas station's forecourt (the drop puts everyone on the streets round the circle)
definePlace({ id: BR.id, name: "GAS STATION", at: () => landmarkPoint("9,5", -12, 12).slice(0, 2), h: 0, r: 5, col: "#3d8bff" });

function loadout() {
  for (const w of WEAPONS) { const iv = pl.inv[w.id]; if (!iv || w.id === "fists") continue; const L = BR.loadout[w.id]; iv.owned = !!L; if (L) { iv.mag = L[0] || w.mag || 0; iv.res = L[1]; } }
  pl.armor = BR.armor; pl.hp = 100;
  if (WI.smg != null) selectWeapon(WI.smg);
}
function takeCrate(c) {
  const k = c.k;
  if (k === "health") { pl.hp = Math.min(100, pl.hp + 50); flash("+50 HEALTH", "#9fe870", 1); return; }
  if (k === "armor") { pl.armor = Math.min(100, pl.armor + 50); flash("+50 ARMOUR", "#6aa8ff", 1); return; }
  if (k === "ammo") { for (const w of WEAPONS) { const iv = pl.inv[w.id]; if (iv && iv.owned && w.mag) iv.res += w.mag * 2; } flash("AMMO", "#d8b040", 1); return; }
  const w = WEAPONS.find((q) => q.id === k), iv = pl.inv[k];
  if (!w || !iv) return;
  if (!iv.owned) { iv.owned = true; iv.mag = w.mag; iv.res = w.mag * 3; flash(`${w.name || k.toUpperCase()}`, "#6aa8ff", 1.2); }
  else { iv.res += w.mag * 2; flash(`${(w.name || k).toUpperCase()} AMMO`, "#d8b040", 1); }
}
function aiCount(n) { return Math.max(0, Math.min(BR.aiMax, BR.aiTotal - n)); }

// 40.6: the tracker's steps: gear up from the crates (marked) while the first circle holds, back inside the circle
// whenever you're out of it (its middle the target), then last one standing (eliminations as progress)
function brSteps(ctx) {
  const zc = () => { const D = ctx && ctx.data; if (!D || !D.plan) return null; const Z = zoneAt(D.plan, ctx.t); return [Z.nx, Z.nz]; };
  return [{ id: "loot", text: "Loot the crates and gear up", kind: "collect" }, { id: "zone", text: "Get inside the circle", kind: "go", at: zc },
    { id: "last", text: "Be the last one standing", kind: "kill", at: zc }];
}
function brObj(ctx, out, left) {
  const T = objRun(ctx, BR.id), D = ctx.data;
  if (!T.on) return;
  T.step(out ? 1 : ctx.t < D.plan[0].t1 ? 0 : 2);
  const all = ctx.members.length - 1 + (D.ai || 0);
  if (!out && ctx.t >= D.plan[0].t1) T.progress(Math.max(0, all - left), all);
  T.marks(D.crates.map((c) => (c.on ? 1 : 0)).join(""), () => D.crates.filter((c) => c.on).map((c) => ({ at: [c.x, c.z], kind: "pickup", label: "" })));
}

ROYALE = registerActivity({
  objectives: brSteps,
  id: BR.id, name: "BATTLE ROYALE", col: "#3d8bff", min: 1, max: 4, solo: true,
  blurb: "Last one standing in a shrinking circle.",
  duration: BR.duration, scoreLabel: "KILLS", lowWins: false, noPolice: true, noCheats: true, noWeapons: false, restore: true,
  rules: (ctx) => [
    `${ctx.solo ? `You and ${aiCount(1)} AI rivals` : "Everyone"} start round a big circle with the same gear. Crates hold better guns, armour and health.`,
    "The circle shrinks in steps: outside it you lose health, faster each time.",
    "No respawns. Last one standing wins.",
  ],
  setup(ctx) {
    const D = ctx.data, n = ctx.members.length, ai = aiCount(n);
    D.plan = zonePlan(ctx.seed); D.crates = cratesFor(D.plan, ctx.seed); D.ai = ai; D.seen = {}; D.pk = 0; D.aiSeen = null; D.t0 = 0;
    const spots = dropSpots(D.plan, ctx.seed, n + ai);
    D.spots = spots;
    const [x, z] = spots[ctx.slot % spots.length], s = D.plan[0];
    dismountNow(x, z, Math.atan2(s.x0 - x, s.z0 - z));   // dropped at your spot, facing the middle
    loadout();
    const v = visuals();
    D.crates.forEach((c, k) => { const m = v.crates[k]; m.material = v.mats[c.k]; m.position.set(c.x, 0.3, c.z); m.visible = true; });
    if (ctx.owner) {
      D.S = newSquad({ arena: null, targets: () => playerTargets(ctx, !ctx.done) });
      D.S.roam = (p, t) => roam(D, p, t);
      D.rivals = [];
      for (let k = 0; k < ai; k++) {
        const [rx, rz] = spots[(n + k) % spots.length];
        const p = spawnEnemy(D.S, "rival", rx, rz, { name: BR.names[k % BR.names.length] });
        if (p) D.rivals.push({ p, name: BR.names[k % BR.names.length], alive: true, kills: 0 });
      }
    }
    flash("BATTLE ROYALE", "#3d8bff", 2);
  },
  onGo(ctx) { loadout(); ctx.data.t0 = ctx.t; },
  step(dt, ctx) {
    const D = ctx.data;
    const h = ctx.owner ? null : ctx.host();
    if (!ctx.owner && (!h || h.age > BR.hostStale) && ctx.t > 4) { ctx.lose("HOST LEFT"); return; }
    const Z = zoneAt(D.plan, ctx.t), mp = myPos(), out = Math.hypot(mp.x - Z.x, mp.z - Z.z) > Z.r;
    if (out) { D.hurtAcc = (D.hurtAcc || 0) + Z.dps * dt; if (D.hurtAcc >= 1) { playerHurt(Math.floor(D.hurtAcc), mp.x, mp.z); D.hurtAcc -= Math.floor(D.hurtAcc); } }
    // who's still in
    const ai = ctx.owner ? D.rivals.map((r) => [r.name, r.alive ? 1 : 0, r.kills]) : (h && h.d && h.d.ai) || [];
    let left = 0;
    for (const q of ctx.peers()) {
      if (!q.gone && !q.done) left++;
      else if ((q.done === 2 || q.gone) && !D.seen[q.id]) { D.seen[q.id] = 1; flash(`${q.name} ELIMINATED`, "#ff6b5c", 2); }
    }
    for (const [name, alive] of ai) { if (alive) left++; else if (!D.seen["ai:" + name]) { D.seen["ai:" + name] = 1; flash(`${name} ELIMINATED`, "#ff6b5c", 2); } }
    D.aiRows = ai;
    const kills = D.pk + (ctx.owner ? D.S.byKills.me || 0 : (((h && h.d && h.d.k) || []).find(([id]) => id === ctx.me) || [0, 0])[1]);
    ctx.setScore(kills); ctx.setExtra(`${kills}K`);
    if (left === 0 && ctx.t > 1) { flash("LAST ONE STANDING", "#ffd34d", 2.6); ctx.finish(kills); return; }
    // crates
    if (session.mode === "foot") for (let k = 0; k < D.crates.length; k++) {
      const c = D.crates[k];
      if (c.on && Math.hypot(player.pos.x - c.x, player.pos.z - c.z) < BR.pickR) { c.on = false; takeCrate(c); if (V) V.crates[k].visible = false; }
    }
    brObj(ctx, out, left);   // 40.6
    const zt = Z.shrinking ? `circle shrinking ${Math.ceil(Z.until)}s` : Z.until > 0 ? `circle shrinks in ${Math.ceil(Z.until)}s` : "final circle";
    ctx.hud(`ALIVE ${left + 1} · ${zt} · ${kills} kills · ${actFmt(ctx.t - D.t0)}${out ? ` · <b style="color:#3d8bff">OUTSIDE THE CIRCLE</b>` : ""}`);
  },
  hostNet(ctx) {
    const D = ctx.data;
    if (!D.S) return null;
    const k = Object.entries(D.S.byKills).filter(([id]) => id !== "zone" && id !== "world").map(([id, n]) => [id === "me" ? ctx.me : id, n]);
    return { ai: D.rivals.map((r) => [r.name, r.alive ? 1 : 0, r.kills]), k, e: squadNet(D.S) };
  },
  onDirect(m, ctx) { if (m.k === "mg") mgHurt(m); else if (m.k === "kill") ctx.data.pk++; },
  aiRows: (ctx) => (ctx.data.aiRows || []).map(([name, alive, kills]) => ({ id: "ai:" + name, name: name + " (AI)", score: kills, done: alive ? 1 : 2, msg: alive ? "" : "OUT" })),
  drawMini(g, fx, fz, MS, zoom, R, ctx) {
    const Z = zoneAt(ctx.data.plan, ctx.t);
    const ring = (x, z, r, col, w, dash) => { g.beginPath(); g.setLineDash && g.setLineDash(dash ? [6 / zoom, 5 / zoom] : []); g.arc((fx - x) * MS, (fz - z) * MS, Math.max(0.5, r * MS), 0, Math.PI * 2); g.strokeStyle = col; g.lineWidth = w / zoom; g.stroke(); };
    ring(Z.x, Z.z, Z.r, "#3d8bff", 2.5, false);
    if (Z.nr < Z.r) ring(Z.nx, Z.nz, Z.nr, "#ffffff", 1.5, true);
    g.setLineDash && g.setLineDash([]);
  },
  drawBig(dot, label, ring, ctx) {
    const Z = zoneAt(ctx.data.plan, ctx.t);
    ring(Z.x, Z.z, Math.max(1, Z.r), "#3d8bff");
    if (Z.nr < Z.r) ring(Z.nx, Z.nz, Math.max(1, Z.nr), "#ffffff");
  },
  result: (ctx) => ctx.done === 1,
  winText: "LAST ONE STANDING",
  finishText: "LAST ONE STANDING",
  onEnd(ctx) { stopAll(ctx); },
  cleanup(ctx) { stopAll(ctx); },
});
function stopAll(ctx) {
  const D = ctx.data;
  if (D.S) { endSquad(D.S); D.S = null; }
  if (V) { V.wall.visible = false; for (const m of V.crates) m.visible = false; }
  clearHostEnemies();
}
// an AI rival: into the circle when outside it, at the nearest player when one is close, otherwise wandering
function roam(D, p, t) {
  const c = actCur(), ctx = c && c.ctx;
  if (!ctx || !D.plan) return null;
  const Z = zoneAt(D.plan, ctx.t);
  const dz = Math.hypot(p.pos.x - Z.nx, p.pos.z - Z.nz);
  if (Math.hypot(p.pos.x - Z.x, p.pos.z - Z.z) > Z.r - 4 || (Z.shrinking && dz > Z.nr * 0.8)) return { x: Z.nx, z: Z.nz, run: true };
  if (t && Math.hypot(t.x - p.pos.x, t.z - p.pos.z) < 55) return null;   // someone close: fight (mg-npc gunStep)
  if (!p.mgWp || Math.hypot(p.mgWp.x - p.pos.x, p.mgWp.z - p.pos.z) < 4 || Math.hypot(p.mgWp.x - Z.nx, p.mgWp.z - Z.nz) > Z.nr) {
    const a = Math.random() * Math.PI * 2, d = Math.random() * Math.max(5, Z.nr * 0.7);
    p.mgWp = { x: Z.nx + Math.cos(a) * d, z: Z.nz + Math.sin(a) * d, run: false };
  }
  return p.mgWp;
}
// the host: the rivals, the zone hurting them, who's out
function hostTick(dt, ctx) {
  const D = ctx.data;
  if (!D.S) return;
  const Z = zoneAt(D.plan, ctx.t);
  D.S.frozen = false;
  for (const r of D.rivals) {
    const p = r.p;
    if (!r.alive || p.mg !== D.S || p.mgDead) continue;
    if (Math.hypot(p.pos.x - Z.x, p.pos.z - Z.z) > Z.r) { p.hp -= Z.dps * dt; if (p.hp <= 0) p.mgBy = "zone"; }
  }
  tickSquad(D.S, dt);
  for (const r of D.rivals) if (r.alive && (r.p.mg !== D.S || r.p.mgDead)) r.alive = false;
}
// the wall for everyone playing; the host's rivals
onActivityTick((dt, now, myDef, myPhase) => {
  if (myDef !== ROYALE || !V) return;
  const c = actCur(), ctx = c && c.ctx;
  if (!ctx || !ctx.data.plan) return;
  const live = myPhase === "count" || myPhase === "run";
  const Z = zoneAt(ctx.data.plan, myPhase === "run" ? ctx.t : 0);
  V.wall.visible = live && Z.r > 0.5;
  V.wall.position.x = Z.x; V.wall.position.z = Z.z; V.wall.scale.set(Math.max(0.5, Z.r), 1, Math.max(0.5, Z.r));
  for (let k = 0; k < V.crates.length; k++) { const m = V.crates[k], cr = ctx.data.crates[k]; if (cr) m.visible = live && cr.on; m.rotation.y += dt; }
  if (ctx.owner && myPhase === "run") hostTick(dt, ctx);
});
onActivityNetTick((dt) => {
  const c = actCur(), ctx = c && c.ctx;
  const mine = c && c.def === ROYALE && (c.phase === "count" || c.phase === "run") && ctx && !ctx.owner;
  if (!mine) { if (c && c.def === ROYALE && hostRigCount()) clearHostEnemies(); return; }
  const h = ctx.host();
  if (h && h.d && h.d.e) showHostEnemies(h.d.e, h.p);
  stepHostEnemies(dt);
});
}

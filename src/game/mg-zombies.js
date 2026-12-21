// Stage 23.1: ZOMBIE SURVIVAL (built on the activity manager, activity.js, and the shared enemy system, mg-npc.js).
// The freight yard (block 12,1) turns into a dark, foggy holdout for whoever is playing: barricades with gaps,
// burnt-out cars, flickering work lights, health and ammo pickups. 1 to 4 players, police and the cheat off.
// After a short prep, waves of zombies (walkers; runners from wave 2; brutes from wave 3) come at you from the
// edges, never more than NPC.maxActive at once: more only come as earlier ones go down. Between waves you get
// a breather: some health back, ammo topped up, pickups back. Survive 5 waves to win (or ENDLESS: as long as you
// can). Down and you're out; it ends when everyone is out. Score: waves survived x 500 + your kills x 100.
// The host's game runs the zombies; friends see and shoot them through mg-npc.js. The yard pieces are local to the
// place "zombies" (activity-places.js), so the map makeover can move the whole thing.
import * as THREE from "three";
import { scene } from "./00-scene.js";
import { addCollider, lastCollider } from "./01-city-layout.js";
import { car } from "./04-vehicles.js";
import { player, session } from "./05-player.js";
import { flash } from "./14-law-loop.js";
import { WEAPONS, WI, pl } from "./18-combat-core.js";
import { selectWeapon } from "./20-weapons.js";
import { actCur, actFmt, onActivityNetTick, onActivityTick, registerActivity } from "./activity.js";
import { landmarkPoint } from "./world-sites.js";
import { definePlace, place, toWorld } from "./activity-places.js";
import { ACT_FOG } from "./act-fog.js";
import { objRun } from "./obj-run.js";   // 40.6: the objective tracker's steps
import { NPC, clearHostEnemies, endSquad, hostRigCount, livingEnemies, makeArena, mgHurt, newSquad, playerTargets, showHostEnemies, spawnEnemy, spawnSpot, squadNet, stepHostEnemies, tickSquad } from "./mg-npc.js";

export const ZB = {
  id: "zombies", half: 22, outR: 30, outT: 10, prep: 8, rest: 10, waves: [6, 9, 12, 16, 20], perExtra: 0.35, spawnGap: 0.55,
  restHp: 25, waveScore: 500, killScore: 100, pickR: 1.4, hostStale: 3.5,
  loadout: { pistol: [12, 72], smg: [30, 150], shotgun: [6, 24], bat: [0, 0] }, topUp: { pistol: 36, smg: 60, shotgun: 12 },
};
// spawn spots round the yard's edge, local to its centre (open lanes past the container rows)
const SPAWNS = [[-19.5, -15], [-19.5, -4], [-19.5, 6], [-19.5, 15], [19.5, -15], [19.5, -6], [19.5, 4], [19.5, 15], [-8, -19.5], [0, -19.5], [8, -19.5]];
// barricades (concrete barriers, with gaps): [x0, x1, z0, z1, h]; burnt-out cars [x, z, heading]; light masts [x, z]
const BARRIERS = [[-16, -11, 16.8, 17.4, 1.0], [-3, 3, 16.8, 17.4, 1.0], [11, 16, 16.8, 17.4, 1.0], [-17.4, -16.8, -16, -9, 1.0], [-17.4, -16.8, 0, 11, 1.0], [16.8, 17.4, -12, -3, 1.0], [16.8, 17.4, 6, 14, 1.0]];
const HUSKS = [[-9, 14.5, 0.4], [10.5, 12, 1.9], [-15.5, -2, 1.4]];
const MASTS = [[-15, 10], [15, 10], [-15, -12], [15, -12], [0, -15]];
const PICKUPS = [[-5, 11, 0], [5, 15, 1], [-15, 6, 1], [15, 6, 0], [0, -14.8, 1], [-15, -16, 0]];   // [x, z, 0 health / 1 ammo]
// the two start zones sit on the yard's open south strip: the yard's middle is (YX, YZ) from the "zombies" anchor
const YX = 8, YZ = -14;
const yw = (P, x, z) => toWorld(P, x + YX, z + YZ);   // yard-local -> world

let Y = null;   // the built yard
function build() {
  const p = place(ZB.id);
  const key = `${p.x},${p.z},${p.h}`;
  if (Y && Y.key === key) return Y;
  if (Y) { for (const c of Y.cols) c.off = true; scene.remove(Y.group); }
  const [gx, gz] = yw(p, 0, 0);
  const g = new THREE.Group(); g.position.set(gx, 0, gz); g.rotation.y = p.h; g.visible = false;
  const box = new THREE.BoxGeometry(1, 1, 1);
  const conc = new THREE.MeshStandardMaterial({ color: 0x8a8a84, roughness: 0.9 });
  const stripe = new THREE.MeshStandardMaterial({ color: 0xb8462e, roughness: 0.8 });
  const burnt = new THREE.MeshStandardMaterial({ color: 0x2a2624, roughness: 0.95, metalness: 0.3 });
  const rust = new THREE.MeshStandardMaterial({ color: 0x5a3a26, roughness: 0.9, metalness: 0.2 });
  const tyre = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.9 });
  const pole = new THREE.MeshStandardMaterial({ color: 0x55585c, roughness: 0.6, metalness: 0.5 });
  const lamp = new THREE.MeshStandardMaterial({ color: 0xfff1c8, emissive: 0xffe2a0, emissiveIntensity: 1.6 });
  const cols = [], world = (x0, x1, z0, z1) => { const a = yw(p, x0, z0), b = yw(p, x1, z1); return [Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[1], b[1])]; };
  const col = (x0, x1, z0, z1, h) => { const r = world(x0, x1, z0, z1); addCollider(r[0], r[1], r[2], r[3], h, 0); const c = lastCollider; c.off = true; cols.push(c); return c; };
  const add = (mat, sx, sy, sz, x, y, z, ry = 0) => { const m = new THREE.Mesh(box, mat); m.scale.set(sx, sy, sz); m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = m.receiveShadow = true; g.add(m); return m; };
  for (const [x0, x1, z0, z1, h] of BARRIERS) {
    const w = x1 - x0, l = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    add(conc, w, h, l, cx, h / 2, cz); add(stripe, w + 0.02, 0.12, l + 0.02, cx, h * 0.7, cz);
    col(x0, x1, z0, z1, h);
  }
  for (const [x, z, h] of HUSKS) {   // a burnt-out car: body, cabin, wheels on their rims
    const c = new THREE.Group(); c.position.set(x, 0, z); c.rotation.y = h; g.add(c);
    const b = new THREE.Mesh(box, burnt); b.scale.set(1.9, 0.7, 4.3); b.position.y = 0.55; c.add(b);
    const k = new THREE.Mesh(box, rust); k.scale.set(1.7, 0.6, 2.1); k.position.set(0, 1.18, -0.2); c.add(k);
    for (const [wx, wz] of [[-0.85, 1.3], [0.85, 1.3], [-0.85, -1.4], [0.85, -1.4]]) { const t = new THREE.Mesh(box, tyre); t.scale.set(0.3, 0.55, 0.55); t.position.set(wx, 0.27, wz); c.add(t); }
    const ca = Math.abs(Math.cos(h)), sa = Math.abs(Math.sin(h)), hx = 0.95 * ca + 2.15 * sa, hz = 0.95 * sa + 2.15 * ca;
    col(x - hx, x + hx, z - hz, z + hz, 1.5);
  }
  const lamps = [];
  for (const [x, z] of MASTS) {
    add(pole, 0.18, 7, 0.18, x, 3.5, z);
    const l = new THREE.Mesh(box, lamp.clone()); l.scale.set(0.9, 0.25, 0.5); l.position.set(x, 7.05, z); g.add(l); lamps.push(l);
    col(x - 0.15, x + 0.15, z - 0.15, z + 0.15, 7);
  }
  const pk = PICKUPS.map(([x, z, k]) => {
    const m = new THREE.Group(); m.position.set(x, 0.45, z); g.add(m);
    const b = new THREE.Mesh(box, new THREE.MeshStandardMaterial({ color: k ? 0x4a5a2a : 0xe8e8e8, emissive: k ? 0x2a3a10 : 0x400000, emissiveIntensity: 0.6 }));
    b.scale.set(0.6, 0.4, 0.45); m.add(b);
    const mk = new THREE.MeshStandardMaterial({ color: k ? 0xd8b040 : 0xd02020, emissive: k ? 0x6a5010 : 0x800000, emissiveIntensity: 0.8 });
    if (k) { const s = new THREE.Mesh(box, mk); s.scale.set(0.62, 0.08, 0.2); s.position.y = 0.1; m.add(s); }
    else { const a = new THREE.Mesh(box, mk); a.scale.set(0.3, 0.1, 0.09); a.position.set(0, 0, 0.23); m.add(a); const b2 = new THREE.Mesh(box, mk); b2.scale.set(0.09, 0.3, 0.09); b2.position.set(0, 0, 0.23); m.add(b2); }
    return { m, k, x, z, on: true };
  });
  scene.add(g);
  Y = { key, group: g, cols, lamps, pk, p };
  return Y;
}
// world -> yard-local (the inverse of yw)
const localOf = (P, x, z) => { const [ox, oz] = yw(P, 0, 0), dx = x - ox, dz = z - oz, c = Math.cos(P.h), s = Math.sin(P.h); return [dx * c - dz * s, dx * s + dz * c]; };
const myPos = () => (session.mode === "drive" ? car.pos : player.pos);

export let ZOMBIES = null, ZOMBIES_ENDLESS = null;
export const zombieYard = () => Y;   // (for the check)
export const zombieSpawns = () => SPAWNS.map(([x, z]) => yw(place(ZB.id), x, z));
export function registerZombies() {
// two start zones on the yard's open south strip (5 waves on the left, endless on the right); the yard follows "zombies"
definePlace({ id: ZB.id, name: "FREIGHT YARD", at: () => landmarkPoint("12,1", -YX, -YZ).slice(0, 2), h: () => landmarkPoint("12,1", 0, 0)[2], r: 4, col: "#8fd16a" });
definePlace({ id: ZB.id + "-endless", name: "FREIGHT YARD", at: () => { const p = place(ZB.id); return toWorld(p, YX * 2, 0); }, h: 0, r: 4, col: "#5fa83a" });

// ---------------------------------------------------------------- host: the waves
function waveSize(w, n) { const base = w <= ZB.waves.length ? ZB.waves[w - 1] : ZB.waves[ZB.waves.length - 1] + 4 * (w - ZB.waves.length); return Math.round(base * (1 + ZB.perExtra * (n - 1))); }
function kindFor(D) {
  const w = D.w, r = Math.random();
  // (from wave 3 at least one brute: the wave's last zombie is one if none came by chance)
  if (w >= 3 && D.brutes < Math.min(1 + (w - 3), 4) && (r < 0.12 || (D.brutes === 0 && D.toSpawn <= 1))) { D.brutes++; return "brute"; }
  // (from wave 2 at least one runner: the wave's last zombie is one if none came by chance)
  if (w >= 2 && (r < (w >= 4 ? 0.4 : 0.28) || (!D.runners && D.toSpawn <= 1))) { D.runners = (D.runners || 0) + 1; return "runner"; }
  return "walker";
}
const arenaCenter = () => yw(place(ZB.id), 0, 0);   // the yard's middle
function hostStart(ctx) {
  const D = ctx.data, [cx, cz] = arenaCenter();
  D.arena = makeArena(cx, cz, ZB.half);
  D.w = 0; D.st = "prep"; D.t = ZB.prep; D.toSpawn = 0; D.spT = 0; D.brutes = 0; D.runners = 0; D.won = false; D.over = false;
  D.S = newSquad({ arena: D.arena, targets: () => playerTargets(ctx, !ctx.done) });
}
function hostTick(dt, ctx) {
  const D = ctx.data;
  if (!D.S || D.over) return;
  const S = D.S, P = place(ZB.id);
  S.frozen = false;
  tickSquad(S, dt);
  const living = S.T.filter((t) => t.alive).length;
  if (!living) return;   // everyone's out: the manager ends it
  if (D.st === "prep" || D.st === "rest") {
    D.t -= dt;
    if (D.t <= 0) {
      D.w++; D.st = "wave"; D.toSpawn = waveSize(D.w, ctx.members.length); D.brutes = 0; D.runners = 0; D.spT = 0;
      flash(`WAVE ${D.w}${ctx.data.endless ? "" : "/" + ZB.waves.length}`, "#8fd16a", 2);
    }
    return;
  }
  // a wave: feed zombies in from the edges as room frees up
  D.spT -= dt;
  if (D.toSpawn > 0 && D.spT <= 0 && S.peds.length < NPC.maxActive) {
    const pts = SPAWNS.map(([x, z]) => yw(P, x, z));
    const s = spawnSpot(pts, (q) => S.T.some((t) => t.alive && Math.hypot(t.x - q[0], t.z - q[1]) < 8));
    const hpMul = D.w > ZB.waves.length ? 1 + 0.12 * (D.w - ZB.waves.length) : 1;
    if (spawnEnemy(S, kindFor(D), s[0] + (Math.random() - 0.5) * 2, s[1] + (Math.random() - 0.5) * 2, { hpMul })) D.toSpawn--;
    D.spT = ZB.spawnGap;
  }
  if (D.toSpawn <= 0 && livingEnemies(S) === 0) {
    if (!D.endless && D.w >= ZB.waves.length) { D.won = true; D.over = true; return; }
    D.st = "rest"; D.t = ZB.rest;
  }
}
// ---------------------------------------------------------------- everyone: score, pickups, staying in the yard
function myKills(ctx) {
  const D = ctx.data;
  if (ctx.owner) { if (D.S) D.myK = D.S.byKills.me || 0; return D.myK || 0; }
  const h = ctx.host(), k = h && h.d && h.d.k;
  if (!k) return D.myK || 0;
  for (const [id, n] of k) if (id === ctx.me) D.myK = n;
  return D.myK || 0;
}
function shared(ctx) {   // { w, st, t, left, won } from the host (mine, or theirs)
  const D = ctx.data;
  if (ctx.owner) return { w: D.w, st: D.st, t: D.t, left: D.S ? livingEnemies(D.S) + D.toSpawn : 0, won: D.won };
  const h = ctx.host();
  return h && h.d ? { w: h.d.w, st: h.d.st, t: h.d.t, left: h.d.l, won: !!h.d.v, age: h.age } : null;
}
function loadout() {
  for (const w of WEAPONS) { const iv = pl.inv[w.id]; if (!iv || w.id === "fists") continue; const L = ZB.loadout[w.id]; iv.owned = !!L; if (L) { iv.mag = L[0] || w.mag || 0; iv.res = L[1]; } }
  if (WI.pistol != null) selectWeapon(WI.pistol);
}
function breather() {
  pl.hp = Math.min(100, pl.hp + ZB.restHp);
  for (const id in ZB.topUp) if (pl.inv[id] && pl.inv[id].owned) pl.inv[id].res += ZB.topUp[id];
  if (Y) for (const k of Y.pk) k.on = true;
}
function pickups() {
  if (!Y || session.mode !== "foot") return;
  const [lx, lz] = localOf(Y.p, player.pos.x, player.pos.z);
  for (const k of Y.pk) {
    if (!k.on || Math.hypot(lx - k.x, lz - k.z) > ZB.pickR) continue;
    if (!k.k && pl.hp >= 100) continue;
    k.on = false;
    if (k.k) { for (const id in ZB.topUp) if (pl.inv[id] && pl.inv[id].owned) pl.inv[id].res += ZB.topUp[id]; flash("AMMO", "#d8b040", 1); }
    else { pl.hp = Math.min(100, pl.hp + 40); flash("+40 HEALTH", "#9fe870", 1); }
  }
}

// 40.6: the tracker's steps: ready in the yard, then one step a wave (endless: survive, breather, survive ...), with
// the zombies down in the wave as its progress; the pickups still up are markers
function zbSteps(endless) {
  const mid = () => arenaCenter();
  if (endless) return [{ id: "prep", text: "Get ready in the yard", at: mid }, { id: "wave", text: "Survive the wave", kind: "survive" },
    { id: "rest", text: "Breather: grab health and ammo", kind: "collect" }];
  return [{ id: "prep", text: "Get ready in the yard", at: mid }, ...ZB.waves.map((_, k) => ({ id: "w" + (k + 1), text: `Wave ${k + 1}: kill the zombies`, kind: "kill" }))];
}
function zbObj(ctx, sh, endless) {
  const T = objRun(ctx, endless ? "zombies-endless" : ZB.id);
  if (!T.on) return;
  const n = ZB.waves.length;
  if (endless) T.step(sh.st === "wave" ? 1 : sh.st === "rest" ? 2 : 0);
  else T.step(sh.st === "wave" ? Math.min(n, sh.w) : sh.st === "rest" ? Math.min(n, sh.w + 1) : 0);
  if (sh.st === "wave") { const size = waveSize(sh.w, ctx.members.length); T.progress(Math.max(0, size - (sh.left || 0)), size); }
  const P = Y && Y.p, on = Y ? Y.pk.map((k) => (k.on ? 1 : 0)).join("") : "";
  T.marks(on, () => (P ? Y.pk.filter((k) => k.on).map((k) => ({ at: yw(P, k.x, k.z), kind: "pickup", label: k.k ? "AMMO" : "HEALTH" })) : []));
}

function makeDef(endless) {
  const id = endless ? "zombies-endless" : ZB.id;
  return registerActivity({
    objectives: zbSteps(endless),
    id, name: endless ? "ZOMBIE ENDLESS" : "ZOMBIE SURVIVAL", col: "#8fd16a", min: 1, max: 4, solo: true,
    blurb: endless ? "Waves that never stop. How long can you last?" : "Hold the freight yard through 5 waves.",
    scoreLabel: "SCORE", lowWins: false, noPolice: true, noCheats: true, noWeapons: false, noPvp: true, restore: true,
    rules: (ctx) => [
      endless ? "Zombies come in waves that never end. Last as long as you can." : `Survive ${ZB.waves.length} waves of zombies in the yard.`,
      "Walkers, fast runners, and big brutes later on. Headshots count.",
      `A breather between waves: health and ammo back. Down and you're out${ctx.solo ? "" : ", your friends fight on"}.`,
    ],
    setup(ctx) {
      const D = ctx.data;
      D.endless = endless; D.outT = 0; D.myK = 0; D.lastW = 0; D.lastSt = "prep"; D.t0 = 0;
      for (const c of build().cols) c.off = false;   // the barricades, cars and masts are solid for the players
      for (const k of Y.pk) k.on = true;
      loadout();
      if (ctx.owner) hostStart(ctx);
      flash(endless ? "ZOMBIE ENDLESS" : "ZOMBIE SURVIVAL", "#8fd16a", 2);
    },
    onGo(ctx) { loadout(); ctx.data.t0 = ctx.t; },
    step(dt, ctx) {
      const D = ctx.data, sh = shared(ctx);
      if (!ctx.owner && (!sh || sh.age > ZB.hostStale) && ctx.t > 4) { ctx.lose("HOST LEFT"); return; }
      if (!sh) { ctx.hud("waiting for the host"); return; }
      if (sh.w !== D.lastW || sh.st !== D.lastSt) {   // the host moved on: a breather, a new wave
        if (sh.st === "rest" && D.lastSt === "wave") { breather(); flash(`WAVE ${D.lastW} CLEARED · BREATHER`, "#9fe870", 2.2); }
        D.lastW = sh.w; D.lastSt = sh.st;
      }
      const done = Math.max(0, sh.st === "wave" ? sh.w - 1 : sh.w);
      const kills = myKills(ctx), score = Math.min(done, endless ? 999 : ZB.waves.length) * ZB.waveScore + kills * ZB.killScore;
      ctx.setScore(score); ctx.setExtra(`W${sh.w} · ${kills}K`);
      if (sh.won) { ctx.setScore(ZB.waves.length * ZB.waveScore + kills * ZB.killScore); flash("THE YARD IS YOURS", "#ffd34d", 2.6); ctx.finish(ZB.waves.length * ZB.waveScore + kills * ZB.killScore); return; }
      pickups();
      zbObj(ctx, sh, endless);   // 40.6
      // stay in the yard
      const [cx, cz] = arenaCenter(), mp = myPos(), out = Math.hypot(mp.x - cx, mp.z - cz) > ZB.outR;
      D.outT = out ? D.outT + dt : 0;
      if (D.outT > ZB.outT) { ctx.lose("LEFT THE YARD"); return; }
      const tm = actFmt(ctx.t - D.t0);
      const top = sh.st === "wave" ? `WAVE ${sh.w}${endless ? "" : "/" + ZB.waves.length} · ${sh.left} zombies left` : sh.st === "prep" ? `get ready · wave 1 in ${Math.ceil(sh.t)}s` : `breather · wave ${sh.w + 1} in ${Math.ceil(sh.t)}s`;
      ctx.hud(`${top} · ${kills} kills · ${tm}${out ? ` · <b style="color:#ff6b5c">BACK TO THE YARD ${Math.ceil(ZB.outT - D.outT)}s</b>` : ""}`);
    },
    hostNet(ctx) {
      const D = ctx.data;
      if (!D.S) return null;
      const k = Object.entries(D.S.byKills).filter(([id]) => id !== "world").map(([id, n]) => [id === "me" ? ctx.me : id, n]);
      return { w: D.w, st: D.st, t: Math.round(D.t * 10) / 10, l: livingEnemies(D.S) + D.toSpawn, v: D.won ? 1 : 0, k, e: squadNet(D.S) };
    },
    onDirect(m) { if (m.k === "mg") mgHurt(m); },
    result: (ctx) => ctx.done === 1,
    winText: "YOU SURVIVED",
    finishText: "SURVIVED",
    onEnd(ctx) { stopAll(ctx); },
    cleanup(ctx) { stopAll(ctx); },
  });
}
function stopAll(ctx) {
  const D = ctx.data;
  if (D.S) { endSquad(D.S); D.S = null; }
  if (Y) { for (const c of Y.cols) c.off = true; Y.group.visible = false; }
  clearHostEnemies();
}
ZOMBIES = makeDef(false);
ZOMBIES_ENDLESS = makeDef(true);

// the host keeps the yard going even while they're out (their friends fight on); everyone sees the dressing and fog
let flick = 0;
onActivityTick((dt, now, myDef, myPhase) => {
  const mine = myDef === ZOMBIES || myDef === ZOMBIES_ENDLESS, live = mine && (myPhase === "count" || myPhase === "run");
  ACT_FOG.k += ((live ? 1 : 0) - ACT_FOG.k) * Math.min(1, dt * 0.8);
  if (ACT_FOG.k < 0.002) ACT_FOG.k = 0;
  if (!mine) return;
  const c = actCur(), ctx = c && c.ctx;
  if (!ctx) return;
  if (Y) {
    Y.group.visible = live;
    if (live) {   // work lights that sputter; pickups that turn
      flick -= dt;
      if (flick <= 0) { flick = 0.05 + Math.random() * 0.25; for (const l of Y.lamps) l.material.emissiveIntensity = Math.random() < 0.18 ? 0.1 : 1.2 + Math.random() * 0.6; }
      for (const k of Y.pk) { k.m.visible = k.on; k.m.rotation.y += dt * 1.5; }
    }
  }
  if (ctx.owner && myPhase === "run" && ctx.data.S) hostTick(dt, ctx);
});
// a member: the host's zombies, drawn and shootable
onActivityNetTick((dt) => {
  const c = actCur(), ctx = c && c.ctx;
  const mine = c && (c.def === ZOMBIES || c.def === ZOMBIES_ENDLESS) && (c.phase === "count" || c.phase === "run") && ctx && !ctx.owner;
  if (!mine) { if (c && (c.def === ZOMBIES || c.def === ZOMBIES_ENDLESS) && hostRigCount()) clearHostEnemies(); return; }
  const h = ctx.host();
  if (h && h.d && h.d.e) showHostEnemies(h.d.e, h.p);
  stepHostEnemies(dt);
});
}

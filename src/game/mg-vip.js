// Stage 23.2: PROTECT THE VIP (built on the activity manager, activity.js, and the shared enemy system, mg-npc.js).
// The open courts block (8,9) gets a ring of sandbags and concrete barriers round a VIP in a white suit, with a
// health bar over their head. Waves of hostiles come in from the edges: brawlers and gunmen, some after you, some
// after the VIP. Between waves: a breather with health and ammo, and the pickups come back. Hold out through all
// the waves with the VIP alive to win; the VIP going down, or everyone being out, loses. 1 to 4 players, co-op,
// police and the cheat off. Score: waves x 400 + your kills x 100 + the VIP's health left at the end.
// (Escort mode, the optional part of the spec, is left out: the stationary version covers the wave fights.)
// The host's game runs the enemies and the VIP; friends see them through mg-npc.js. Every piece is local to the
// place "vip" (activity-places.js), so the map makeover can move it.
import * as THREE from "three";
import { camera, scene } from "./00-scene.js";
import { addCollider, lastCollider } from "./01-city-layout.js";
import { car } from "./04-vehicles.js";
import { player, session } from "./05-player.js";
import { flash } from "./14-law-loop.js";
import { WEAPONS, WI, pl } from "./18-combat-core.js";
import { selectWeapon } from "./20-weapons.js";
import { actCur, actFmt, onActivityNetTick, onActivityTick, registerActivity } from "./activity.js";
import { landmarkPoint } from "./world-sites.js";
import { definePlace, place, toWorld } from "./activity-places.js";
import { objRun } from "./obj-run.js";   // 40.6: the objective tracker's steps
import { KINDS, NPC, clearHostEnemies, endSquad, hostRigCount, livingEnemies, makeArena, mgHurt, newSquad, playerTargets, showHostEnemies, spawnEnemy, spawnSpot, squadNet, stepHostEnemies, tickSquad } from "./mg-npc.js";

export const VP = {
  id: "vip", half: 22, outR: 30, outT: 10, prep: 8, rest: 8, waves: [5, 7, 9, 11], perExtra: 0.35, spawnGap: 0.8,
  vipHp: 400, restHp: 25, waveScore: 400, killScore: 100, pickR: 1.4, hostStale: 3.5, gunShare: [0.3, 0.4, 0.5, 0.55], vipShare: 0.45,
  loadout: { pistol: [12, 72], smg: [30, 150], rifle: [30, 90], bat: [0, 0] }, topUp: { pistol: 36, smg: 60, rifle: 30 },
};
// all local to the block's middle (the start zone is 12 m south of it, on the open ground)
const CX = 0, CZ = -12;
const vw = (P, x, z) => toWorld(P, x + CX, z + CZ);
const VIP_AT = [0, 0, Math.PI];   // where the VIP stands (and faces)
// cover: [x0, x1, z0, z1, h, kind 0 sandbags / 1 concrete / 2 armoured van]
const COVER = [[-5, -2, -5.6, -4.8, 1.1, 0], [2, 5, -5.6, -4.8, 1.1, 0], [-5.6, -4.8, -3, 2.5, 1.1, 0], [4.8, 5.6, -2.5, 3, 1.1, 0],
  [-3, 3, 4.6, 5.4, 1.1, 0], [-1.2, 1.2, -1.4, -0.9, 1.0, 1], [-13, -7, -12.4, -11.6, 1.0, 1], [7, 13, 11.6, 12.4, 1.0, 1], [8, 10.4, -14, -8.6, 2.2, 2]];
const SPAWNS = [[-19.5, -16], [-19.5, -4], [-19.5, 9], [19.5, -14], [19.5, 2], [19.5, 15], [-12, -19.5], [4, -19.5], [14, -19.5], [-8, 19.5]];
const PICKUPS = [[-3.5, 3, 0], [3.5, -3.2, 1], [-9, 8, 1], [11, -3, 0]];   // [x, z, 0 health / 1 ammo]

let Y = null;
function build() {
  const p = place(VP.id);
  const key = `${p.x},${p.z},${p.h}`;
  if (Y && Y.key === key) return Y;
  if (Y) { for (const c of Y.cols) c.off = true; scene.remove(Y.group); }
  const [gx, gz] = vw(p, 0, 0);
  const g = new THREE.Group(); g.position.set(gx, 0, gz); g.rotation.y = p.h; g.visible = false;
  const box = new THREE.BoxGeometry(1, 1, 1);
  const mats = [new THREE.MeshStandardMaterial({ color: 0xa89466, roughness: 0.95 }), new THREE.MeshStandardMaterial({ color: 0x9a9a94, roughness: 0.9 }), new THREE.MeshStandardMaterial({ color: 0x2c3138, roughness: 0.5, metalness: 0.5 })];
  const cols = [];
  for (const [x0, x1, z0, z1, h, k] of COVER) {
    const m = new THREE.Mesh(box, mats[k]); m.scale.set(x1 - x0, h, z1 - z0); m.position.set((x0 + x1) / 2, h / 2, (z0 + z1) / 2); m.castShadow = m.receiveShadow = true; g.add(m);
    const a = vw(p, x0, z0), b = vw(p, x1, z1);
    addCollider(Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[1], b[1]), h, 0);
    lastCollider.off = true; cols.push(lastCollider);
  }
  const pk = PICKUPS.map(([x, z, k]) => {
    const m = new THREE.Mesh(box, new THREE.MeshStandardMaterial({ color: k ? 0x4a5a2a : 0xe8e8e8, emissive: k ? 0x2a3a10 : 0x600000, emissiveIntensity: 0.6 }));
    m.scale.set(0.6, 0.4, 0.45); m.position.set(x, 0.45, z); g.add(m);
    return { m, k, x, z, on: true };
  });
  // the VIP's health bar: a background and a fill that face the camera
  const bar = new THREE.Group(); bar.visible = false;
  const bg = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.16), new THREE.MeshBasicMaterial({ color: 0x111111, depthTest: false, transparent: true, opacity: 0.8 }));
  const fill = new THREE.Mesh(new THREE.PlaneGeometry(1.14, 0.11), new THREE.MeshBasicMaterial({ color: 0x5ad17a, depthTest: false }));
  fill.position.z = 0.001; bg.renderOrder = 998; fill.renderOrder = 999; bar.add(bg); bar.add(fill);
  scene.add(g); scene.add(bar);
  Y = { key, group: g, cols, pk, p, bar, fill };
  return Y;
}
const localOf = (P, x, z) => { const [ox, oz] = vw(P, 0, 0), dx = x - ox, dz = z - oz, c = Math.cos(P.h), s = Math.sin(P.h); return [dx * c - dz * s, dx * s + dz * c]; };
const myPos = () => (session.mode === "drive" ? car.pos : player.pos);
const center = () => vw(place(VP.id), 0, 0);

export let VIP = null;
export const vipYard = () => Y;   // (for the check)
export const vipSpawns = () => SPAWNS.map(([x, z]) => vw(place(VP.id), x, z));
export function registerVip() {
definePlace({ id: VP.id, name: "THE COURTS", at: () => landmarkPoint("8,9", -CX, -CZ).slice(0, 2), h: () => landmarkPoint("8,9", 0, 0)[2], r: 4.5, col: "#f0d060" });

// ---------------------------------------------------------------- host
const waveSize = (w, n) => Math.round(VP.waves[w - 1] * (1 + VP.perExtra * (n - 1)));
function hostStart(ctx) {
  const D = ctx.data, P = place(VP.id), [cx, cz] = center();
  D.arena = makeArena(cx, cz, VP.half);
  D.w = 0; D.st = "prep"; D.t = VP.prep; D.toSpawn = 0; D.spT = 0; D.vipHp = VP.vipHp; D.lost = false; D.won = false; D.over = false;
  const S = newSquad({ arena: D.arena, targets: () => playerTargets(ctx, !ctx.done) });
  S.vip = () => D.vipPed;
  S.vipHurt = (dmg) => { if (D.over) return; D.vipHp = Math.max(0, D.vipHp - dmg); };
  const [vx, vz] = vw(P, VIP_AT[0], VIP_AT[1]);
  D.vipPed = spawnEnemy(S, "vip", vx, vz, { home: [vx, vz, VIP_AT[2] + P.h], h: VIP_AT[2] + P.h });
  D.S = S;
}
function hostTick(dt, ctx) {
  const D = ctx.data;
  if (!D.S || D.over) return;
  const S = D.S, P = place(VP.id);
  S.frozen = false;
  tickSquad(S, dt);
  if (D.vipHp <= 0) { D.lost = true; D.over = true; if (D.vipPed) { D.vipPed.state = "down"; D.vipPed.timer = 99; D.vipPed.vel.set(0, 1, 0); } return; }
  if (!S.T.some((t) => t.alive)) return;
  if (D.st === "prep" || D.st === "rest") {
    D.t -= dt;
    if (D.t <= 0) { D.w++; D.st = "wave"; D.toSpawn = waveSize(D.w, ctx.members.length); D.spT = 0; flash(`WAVE ${D.w}/${VP.waves.length}`, "#f0d060", 2); }
    return;
  }
  D.spT -= dt;
  if (D.toSpawn > 0 && D.spT <= 0 && S.peds.length < NPC.maxActive) {
    const pts = SPAWNS.map(([x, z]) => vw(P, x, z));
    const s = spawnSpot(pts, (q) => S.T.some((t) => t.alive && Math.hypot(t.x - q[0], t.z - q[1]) < 8));
    const kind = Math.random() < VP.gunShare[Math.min(D.w, VP.gunShare.length) - 1] ? "gunman" : "thug";
    // every wave sends someone for the players and someone for the VIP first (the rest roll the dice), so both
    // threats are always there (B-gunshop, after A-city's s28-water fix; check:vip passes on every seed)
    let goal = Math.random() < VP.vipShare ? "vip" : "players";
    if (D.plW !== D.w) goal = "players";
    else if (D.vpW !== D.w) goal = "vip";
    if (spawnEnemy(S, kind, s[0] + (Math.random() - 0.5) * 2, s[1] + (Math.random() - 0.5) * 2, { goal })) { D.toSpawn--; if (goal === "players") D.plW = D.w; else D.vpW = D.w; }
    D.spT = VP.spawnGap;
  }
  if (D.toSpawn <= 0 && livingEnemies(S) === 0) {
    if (D.w >= VP.waves.length) { D.won = true; D.over = true; return; }
    D.st = "rest"; D.t = VP.rest;
  }
}
// ---------------------------------------------------------------- everyone
function shared(ctx) {
  const D = ctx.data;
  if (ctx.owner) return { w: D.w, st: D.st, t: D.t, left: D.S ? livingEnemies(D.S) + D.toSpawn : 0, won: D.won, lost: D.lost, hp: D.vipHp };
  const h = ctx.host();
  return h && h.d ? { w: h.d.w, st: h.d.st, t: h.d.t, left: h.d.l, won: h.d.v === 1, lost: h.d.v === -1, hp: h.d.hp, age: h.age } : null;
}
function myKills(ctx) {
  const D = ctx.data;
  if (ctx.owner) { if (D.S) D.myK = D.S.byKills.me || 0; return D.myK || 0; }
  const h = ctx.host(), k = h && h.d && h.d.k;
  if (k) for (const [id, n] of k) if (id === ctx.me) D.myK = n;
  return D.myK || 0;
}
function loadout() {
  for (const w of WEAPONS) { const iv = pl.inv[w.id]; if (!iv || w.id === "fists") continue; const L = VP.loadout[w.id]; iv.owned = !!L; if (L) { iv.mag = L[0] || w.mag || 0; iv.res = L[1]; } }
  if (WI.smg != null) selectWeapon(WI.smg);
}
function breather() {
  pl.hp = Math.min(100, pl.hp + VP.restHp);
  for (const id in VP.topUp) if (pl.inv[id] && pl.inv[id].owned) pl.inv[id].res += VP.topUp[id];
  if (Y) for (const k of Y.pk) k.on = true;
}
function pickups() {
  if (!Y || session.mode !== "foot") return;
  const [lx, lz] = localOf(Y.p, player.pos.x, player.pos.z);
  for (const k of Y.pk) {
    if (!k.on || Math.hypot(lx - k.x, lz - k.z) > VP.pickR || (!k.k && pl.hp >= 100)) continue;
    k.on = false;
    if (k.k) { for (const id in VP.topUp) if (pl.inv[id] && pl.inv[id].owned) pl.inv[id].res += VP.topUp[id]; flash("AMMO", "#d8b040", 1); }
    else { pl.hp = Math.min(100, pl.hp + 40); flash("+40 HEALTH", "#9fe870", 1); }
  }
}
// 40.6: the tracker's steps: in position by the VIP, then one step a wave (enemies down as progress); the VIP and the
// pickups still up are markers
const vipAt = () => vw(place(VP.id), VIP_AT[0], VIP_AT[1]);
const vipSteps = [{ id: "prep", text: "Get in position by the VIP", at: vipAt },
  ...VP.waves.map((_, k) => ({ id: "w" + (k + 1), text: `Wave ${k + 1}: keep the VIP alive`, kind: "defend", at: vipAt }))];
function vipObj(ctx, sh) {
  const T = objRun(ctx, VP.id);
  if (!T.on) return;
  const n = VP.waves.length;
  T.step(sh.st === "wave" ? Math.min(n, sh.w) : sh.st === "rest" ? Math.min(n, sh.w + 1) : 0);
  if (sh.st === "wave") { const size = waveSize(sh.w, ctx.members.length); T.progress(Math.max(0, size - (sh.left || 0)), size); }
  const P = Y && Y.p, on = Y ? Y.pk.map((k) => (k.on ? 1 : 0)).join("") : "";
  T.marks(on, () => [{ at: vipAt(), kind: "defend", label: "VIP" },
    ...(P ? Y.pk.filter((k) => k.on).map((k) => ({ at: vw(P, k.x, k.z), kind: "pickup", label: k.k ? "AMMO" : "HEALTH" })) : [])]);
}
const scoreOf = (waves, kills, hp) => waves * VP.waveScore + kills * VP.killScore + Math.round(hp);

VIP = registerActivity({
  id: VP.id, name: "PROTECT THE VIP", col: "#f0d060", min: 1, max: 4, solo: true,
  blurb: "Keep the VIP alive through every wave.",
  objectives: vipSteps,
  scoreLabel: "SCORE", lowWins: false, noPolice: true, noCheats: true, noWeapons: false, noPvp: true, restore: true,
  rules: () => [
    `Keep the VIP in white alive through ${VP.waves.length} waves.`,
    "Brawlers and gunmen come from the edges: some for you, some for the VIP.",
    "A breather between waves. The VIP going down loses it for everyone.",
  ],
  setup(ctx) {
    const D = ctx.data;
    D.outT = 0; D.myK = 0; D.lastW = 0; D.lastSt = "prep"; D.t0 = 0;
    for (const c of build().cols) c.off = false;
    for (const k of Y.pk) k.on = true;
    loadout();
    if (ctx.owner) hostStart(ctx);
    flash("PROTECT THE VIP", "#f0d060", 2);
  },
  onGo(ctx) { loadout(); ctx.data.t0 = ctx.t; },
  step(dt, ctx) {
    const D = ctx.data, sh = shared(ctx);
    if (!ctx.owner && (!sh || sh.age > VP.hostStale) && ctx.t > 4) { ctx.lose("HOST LEFT"); return; }
    if (!sh) { ctx.hud("waiting for the host"); return; }
    D.vipHpSeen = sh.hp;
    if (sh.w !== D.lastW || sh.st !== D.lastSt) {
      if (sh.st === "rest" && D.lastSt === "wave") { breather(); flash(`WAVE ${D.lastW} HELD · BREATHER`, "#9fe870", 2.2); }
      D.lastW = sh.w; D.lastSt = sh.st;
    }
    const kills = myKills(ctx), waves = Math.max(0, sh.st === "wave" ? sh.w - 1 : sh.w);
    ctx.setScore(scoreOf(waves, kills, 0)); ctx.setExtra(`W${sh.w} · ${kills}K`);
    if (sh.lost) { flash("THE VIP IS DOWN", "#ff6b5c", 2.6); ctx.lose("VIP DOWN"); return; }
    if (sh.won) { const sc = scoreOf(VP.waves.length, kills, sh.hp); flash("THE VIP IS SAFE", "#ffd34d", 2.6); ctx.finish(sc); return; }
    pickups();
    vipObj(ctx, sh);   // 40.6
    const [cx, cz] = center(), mp = myPos(), out = Math.hypot(mp.x - cx, mp.z - cz) > VP.outR;
    D.outT = out ? D.outT + dt : 0;
    if (D.outT > VP.outT) { ctx.lose("LEFT THE VIP"); return; }
    const top = sh.st === "wave" ? `WAVE ${sh.w}/${VP.waves.length} · ${sh.left} left` : sh.st === "prep" ? `get in position · wave 1 in ${Math.ceil(sh.t)}s` : `breather · wave ${sh.w + 1} in ${Math.ceil(sh.t)}s`;
    const hpc = sh.hp > VP.vipHp * 0.5 ? "#9fe870" : sh.hp > VP.vipHp * 0.25 ? "#ffd34d" : "#ff6b5c";
    ctx.hud(`<b style="color:${hpc}">VIP ${Math.ceil(sh.hp)}/${VP.vipHp}</b> · ${top} · ${kills} kills · ${actFmt(ctx.t - D.t0)}${out ? ` · <b style="color:#ff6b5c">BACK TO THE VIP ${Math.ceil(VP.outT - D.outT)}s</b>` : ""}`);
  },
  hostNet(ctx) {
    const D = ctx.data;
    if (!D.S) return null;
    const k = Object.entries(D.S.byKills).filter(([id]) => id !== "world").map(([id, n]) => [id === "me" ? ctx.me : id, n]);
    return { w: D.w, st: D.st, t: Math.round(D.t * 10) / 10, l: livingEnemies(D.S) + D.toSpawn, v: D.won ? 1 : D.lost ? -1 : 0, hp: Math.round(D.vipHp), k, e: squadNet(D.S) };
  },
  onDirect(m) { if (m.k === "mg") mgHurt(m); },
  drawMini(g, fx, fz, MS, zoom) {   // the VIP: a gold dot
    const [x, z] = center();
    g.beginPath(); g.arc((fx - x) * MS, (fz - z) * MS, 4 / zoom, 0, Math.PI * 2); g.fillStyle = "#f0d060"; g.fill();
  },
  result: (ctx) => ctx.done === 1,
  winText: "VIP SAFE",
  finishText: "VIP SAFE",
  onEnd(ctx) { stopAll(ctx); },
  cleanup(ctx) { stopAll(ctx); },
});
function stopAll(ctx) {
  const D = ctx.data;
  if (D.S) { endSquad(D.S); D.S = null; D.vipPed = null; }
  if (Y) { for (const c of Y.cols) c.off = true; Y.group.visible = false; Y.bar.visible = false; }
  clearHostEnemies();
}

// the host keeps it going while they're out; the dressing and the VIP's health bar for everyone playing
onActivityTick((dt, now, myDef, myPhase) => {
  if (myDef !== VIP) return;
  const c = actCur(), ctx = c && c.ctx;
  if (!ctx || !Y) return;
  const live = myPhase === "count" || myPhase === "run";
  Y.group.visible = live;
  for (const k of Y.pk) { k.m.visible = k.on; k.m.rotation.y += dt * 1.5; }
  if (ctx.owner && myPhase === "run" && ctx.data.S) hostTick(dt, ctx);
  // the bar over the VIP's head
  let vp = null;
  if (ctx.owner) vp = ctx.data.vipPed && ctx.data.vipPed.pos;
  else { const h = ctx.host(), e = h && h.d && h.d.e && h.d.e.find((a) => a[5] === KINDS.vip.id); if (e) vp = { x: e[1], z: e[2] }; }
  Y.bar.visible = live && !!vp;
  if (vp) {
    Y.bar.position.set(vp.x, 2.35, vp.z); Y.bar.quaternion.copy(camera.quaternion);
    const f = Math.max(0, Math.min(1, (ctx.data.vipHpSeen ?? VP.vipHp) / VP.vipHp));
    Y.fill.scale.x = Math.max(0.001, f); Y.fill.position.x = -0.57 * (1 - f);
    Y.fill.material.color.setHex(f > 0.5 ? 0x5ad17a : f > 0.25 ? 0xf0d060 : 0xe04a3a);
  }
});
onActivityNetTick((dt) => {
  const c = actCur(), ctx = c && c.ctx;
  const mine = c && c.def === VIP && (c.phase === "count" || c.phase === "run") && ctx && !ctx.owner;
  if (!mine) { if (c && c.def === VIP && hostRigCount()) clearHostEnemies(); return; }
  const h = ctx.host();
  if (h && h.d && h.d.e) showHostEnemies(h.d.e, h.p);
  stepHostEnemies(dt);
});
}

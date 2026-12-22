// Online plan 38.3 (co-op R71): the gang boss's turf wars (PLAN.md "Missions": "turf war"). data/gangs.js CORNERS.
// Each is one real job from Dez Holloway (the gang boss), run as an activity of the same id at its corner, so the 37.5
// minigame bridge (missions/engine.js) reserves it, invites the crew by account name and pays once through the server
// when the corner holds (loot = the waves held, the take counting as one). Guests play every corner for fun: no pay and
// no API call.
//
// It is LAST STAND's hold-the-point (mg-holdout.js: waveSizeOf, steerToHold, ringCount, holdBar) on a street corner:
//  - a ring on open ground by a junction, with Dez's flag on a pole in it;
//  - defend: waves of Kestrel Street gunmen come up the streets for it. Enemies in the ring with none of you there fill
//    the bar (12 s); full and the corner is lost. One of you in the ring stops it and slowly drains it;
//  - take: a garrison of theirs holds it first. Stand in the ring with none of them in it to fill the take bar (10 s):
//    the corner is yours, and then they come back for it in waves;
//  - between waves a breather: health and ammo back. Hold the last wave and the corner is Dez's: won.
// 1 to 4 players, co-op, the police stay out of it, the cheat off, no PvP. Down and you're out; 10 s out of the area
// and you're out. Nothing in the city changes: the ring and the flag show only while someone plays there.
// The host's game runs the enemies and the bars; friends see the enemies through mg-npc.js (showHostEnemies) and the
// rest through the host's compact state.
import * as THREE from "three";
import { scene } from "../00-scene.js";
import { landHeightAt } from "../02-city-build.js";
import { car } from "../04-vehicles.js";
import { player, session } from "../05-player.js";
import { flash } from "../14-law-loop.js";
import { pl } from "../18-combat-core.js";
import { actCur, actFmt, onActivityNetTick, onActivityTick, registerActivity } from "../activity.js";
import { definePlace, place } from "../activity-places.js";
import { NEWMAP } from "../map-mode.js";
import { openDry } from "../mg-bounty.js";
import { holdBar, ringCount, steerToHold, waveSizeOf } from "../mg-holdout.js";
import { jobStep } from "./job-steps.js";
import { NPC, arenaBlocked, clearHostEnemies, endSquad, hostRigCount, livingEnemies, makeArena, mgHurt, newSquad, playerTargets, showHostEnemies, spawnEnemy, spawnSpot, squadNet, stepHostEnemies, tickSquad } from "../mg-npc.js";
import { CORNERS, TURF, turfUnits } from "./data/gangs.js";
import { adoptSquad, yieldSquads } from "./crew-run.js";   // crew-mg2: the host hand-over

// tuning (the checks read and shorten these)
export const TW = {
  prep: 8, rest: 10, takeT: 10, capT: 12, drainT: 24, spawnGap: 0.9, maxAlive: 9, perExtra: 0.3, pushNear: 8,
  outR: 36, outT: 10, startR: 3, restHp: 30, hostStale: 3.5, spawnR: [15, 22], minSpawns: 5,
  armorFrom: 3, armorMul: 1.6,
  loadout: { pistol: [12, 60], smg: [30, 120] },   // topped up for the run (the activity puts your own back after)
  topUp: { pistol: 24, smg: 60, shotgun: 8, rifle: 40 },
  look: { skin: [0xf1c8a4, 0xe0ac7e, 0xc68642, 0x8d5524], top: [0x8a2f1f, 0x5a1d14, 0x6b3a2a], bot: [0x2b2d33, 0x1d1f26], hair: [0x1a1a1f, 0x2a1a12] },   // the Kestrels: rust red
  armorLook: { skin: [0xf1c8a4, 0xc68642, 0x8d5524], top: [0x3a2a26, 0x2f2a28], bot: [0x22252a], hair: [0x1a1a1f] },
  ours: 0x2fb7a8, theirs: 0xb8442a,                 // Dez's flag, theirs
};

// ---------------------------------------------------------------- the corners on the map
const SITES = new Map();   // id -> { C, cx, cz, start: [x, z], spawns: [[x, z]] }
// the start circle: open dry ground a few metres off the ring, the side away from the nearest road if it can
function startOf(C) {
  const [cx, cz] = C.at;
  for (let r = TURF.holdR + 3; r < TURF.holdR + 14; r += 1)
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2 + 0.2, x = cx + Math.sin(a) * r, z = cz + Math.cos(a) * r;
      if (openDry(x, z, 1.2)) return [x, z];
    }
  return [cx + TURF.holdR + 4, cz];
}
export function cornerSite(id) {
  let s = SITES.get(id);
  if (s) return s;
  const C = CORNERS.find((c) => c.id === id);
  if (!C) return null;
  s = { C, cx: C.at[0], cz: C.at[1], start: startOf(C), spawns: null };
  SITES.set(id, s);
  return s;
}
// where they come from: open spots 15-22 m out that the flow grid can walk to the ring from (worked out per run, so
// parked cars and the like count)
function grow(A, cx, cz) {
  const n = A.n, seen = new Uint8Array(n * n), q = new Int32Array(n * n);
  const cell = (x, z) => { const i = Math.floor((x - A.x0) / A.cell), j = Math.floor((z - A.z0) / A.cell); return i < 0 || j < 0 || i >= n || j >= n ? -1 : j * n + i; };
  let h = 0, t = 0;
  const k0 = cell(cx, cz);
  if (k0 < 0) return () => false;
  seen[k0] = 1; q[t++] = k0;
  while (h < t) {
    const k = q[h++], i = k % n, j = (k - i) / n;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ii = i + di, jj = j + dj;
      if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue;
      const kk = jj * n + ii;
      if (seen[kk] || A.blk[kk]) continue;
      seen[kk] = 1; q[t++] = kk;
    }
  }
  return (x, z) => { const k = cell(x, z); return k >= 0 && seen[k] === 1; };
}
export function spawnsFor(s, A) {
  const ok = grow(A, s.cx, s.cz), out = [];
  for (let r = TW.spawnR[1]; r >= TW.spawnR[0] && out.length < 12; r -= 3.5)
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2 + r * 0.1, x = s.cx + Math.sin(a) * r, z = s.cz + Math.cos(a) * r;
      if (!arenaBlocked(A, x, z) && ok(x, z) && openDry(x, z, 0.8) && !out.some((p) => Math.hypot(p[0] - x, p[1] - z) < 5)) out.push([x, z]);
    }
  return out;
}

// ---------------------------------------------------------------- the ring and the flag (built once, lazily, per corner)
const LOOKS = new Map();   // id -> { group, flag, flagMat, ringMat, take }
function lookOf(s) {
  let Y = LOOKS.get(s.C.id);
  if (Y) return Y;
  const g = new THREE.Group(), y = landHeightAt(s.cx, s.cz, 0.5);
  g.position.set(s.cx, y, s.cz); g.visible = false;
  const pole = new THREE.MeshStandardMaterial({ color: 0x55585c, roughness: 0.6, metalness: 0.5 });
  const p = new THREE.Mesh(new THREE.BoxGeometry(0.12, 5, 0.12), pole); p.position.y = 2.5; g.add(p);
  const flagMat = new THREE.MeshStandardMaterial({ color: s.C.mode === "take" ? TW.theirs : TW.ours, side: THREE.DoubleSide, roughness: 0.8 });
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.75), flagMat); flag.position.set(0, 4.5, 0.62); flag.rotation.y = Math.PI / 2; g.add(flag);
  const ringMat = new THREE.MeshBasicMaterial({ color: 0x5ad1ff, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide });
  const ring = new THREE.Mesh(new THREE.RingGeometry(TURF.holdR - 0.25, TURF.holdR, 48), ringMat); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.07; g.add(ring);
  scene.add(g);
  Y = { group: g, flag, flagMat, ringMat };
  LOOKS.set(s.C.id, Y);
  return Y;
}

// ---------------------------------------------------------------- host: the take, the waves and the hold
// the next enemy's kind: the first of a wave is a gunman; then a rising share of guns, rivals (who push the ring) from wave 2
function kindFor(D) {
  if (D.spawned === 0) return "gunman";
  const w = D.w, r = D.rng(), gun = Math.min(0.85, 0.35 + 0.1 * (w - 1));
  if (r >= gun) return "thug";
  return D.rng() < (w >= 2 ? Math.min(0.6, 0.2 * (w - 1)) : 0) ? "rival" : "gunman";
}
function hostStart(ctx, s) {
  const D = ctx.data, C = s.C;
  D.hp = { pos: { x: s.cx, z: s.cz }, mgDead: false };   // the squad's "vip": the ring (its flow field leads pushers in)
  D.arena = makeArena(s.cx, s.cz, TURF.half);
  D.spawns = spawnsFor(s, D.arena);
  if (D.spawns.length < 3) D.spawns = [[s.cx + TW.spawnR[0], s.cz], [s.cx - TW.spawnR[0], s.cz], [s.cx, s.cz + TW.spawnR[0]]];
  D.w = 0; D.toSpawn = 0; D.spT = 0; D.spawned = 0; D.cap = 0; D.tk = 0; D.held = 0; D.won = false; D.lost = false; D.over = false; D.mix = {};
  D.st = C.mode === "take" ? "take" : "prep"; D.t = TW.prep;
  D.S = newSquad({
    arena: D.arena, targets: () => playerTargets(ctx, !ctx.done), vip: () => D.hp, vipHurt: () => {},
    roam: (p) => {   // a rival told to push the ring runs for a spot in it (each its own), then fights from there
      if (p.mgGoal !== "vip") return null;
      const a = p.mgR * Math.PI * 2;
      return { x: D.hp.pos.x + Math.sin(a) * (TURF.holdR - 2), z: D.hp.pos.z + Math.cos(a) * (TURF.holdR - 2), run: true };
    },
  });
}
// a take corner's garrison: on and round the ring
function garrison(ctx, s) {
  const D = ctx.data, n = Math.round(s.C.garrison * (1 + TW.perExtra * (ctx.members.length - 1)));
  for (let i = 0; i < n && D.S.peds.length < Math.min(NPC.maxActive, TW.maxAlive + 2); i++) {
    const a = (i / n) * Math.PI * 2 + 0.4, r = i % 2 ? TURF.holdR - 1.5 : TURF.holdR + 3;
    let x = s.cx + Math.sin(a) * r, z = s.cz + Math.cos(a) * r;
    if (arenaBlocked(D.arena, x, z)) { x = s.cx + Math.sin(a) * 1.5; z = s.cz + Math.cos(a) * 1.5; }
    spawnEnemy(D.S, i % 3 === 2 ? "thug" : "gunman", x, z, { look: TW.look, h: a + Math.PI });
  }
  D.g0 = D.S.peds.length;
}
function hostTick(dt, ctx, s) {
  const D = ctx.data;
  if (!D.S || D.over) return;
  const S = D.S, C = s.C;
  S.frozen = false;
  tickSquad(S, dt);
  if (!S.T.some((t) => t.alive)) return;   // everyone's out: the manager ends it
  steerToHold(S, s.cx, s.cz, TURF.holdR, TW.pushNear);
  const { foes, mates } = ringCount(S, s.cx, s.cz, TURF.holdR);
  D.foesIn = foes; D.matesIn = mates;
  if (D.st === "take") {   // theirs until we stand in the ring with none of them in it
    if (mates && !foes) D.tk = Math.min(1, D.tk + dt / TW.takeT);
    else if (!mates) D.tk = Math.max(0, D.tk - dt / TW.drainT);
    if (D.tk >= 1) { D.held = 1; D.st = "rest"; D.t = TW.prep; flash("THE CORNER IS YOURS · THEY'RE COMING BACK FOR IT", "#9fe870", 2.4); }
    return;
  }
  D.cap = holdBar(D.cap, foes, mates, dt, TW.capT, TW.drainT);
  if (D.cap >= 1) { D.lost = true; D.over = true; return; }
  if (D.st === "prep" || D.st === "rest") {
    D.t -= dt;
    if (D.t <= 0) {
      D.w++; D.st = "wave"; D.toSpawn = waveSizeOf(C.waves, D.w, ctx.members.length, TW.perExtra); D.spawned = 0; D.spT = 0;
      flash(`WAVE ${D.w}/${C.waves.length}`, "#ff8a5c", 2);
    }
    return;
  }
  // a wave: feed them in from the streets as room frees up
  D.spT -= dt;
  if (D.toSpawn > 0 && D.spT <= 0 && S.peds.length < Math.min(NPC.maxActive, TW.maxAlive)) {
    const sp = spawnSpot(D.spawns, (q) => S.T.some((t) => t.alive && Math.hypot(t.x - q[0], t.z - q[1]) < 9));
    const kind = kindFor(D), armor = D.w >= TW.armorFrom && D.rng() < 0.3;
    const p = spawnEnemy(S, kind, sp[0] + (D.rng() - 0.5) * 2, sp[1] + (D.rng() - 0.5) * 2, { hpMul: armor ? TW.armorMul : 1, look: armor ? TW.armorLook : TW.look });
    if (p) {
      D.toSpawn--; D.spawned++; p.mgArmor = armor;
      const m = D.mix[D.w] || (D.mix[D.w] = { n: 0, gun: 0, rival: 0 }); m.n++; if (p.mgK.gun) m.gun++; if (kind === "rival") m.rival++;   // (for the check)
    }
    D.spT = TW.spawnGap;
  }
  if (D.toSpawn <= 0 && livingEnemies(S) === 0) {
    D.held++;
    if (D.w >= C.waves.length) { D.won = true; D.over = true; return; }
    D.st = "rest"; D.t = TW.rest;
  }
}

// ---------------------------------------------------------------- everyone
function shared(ctx) {   // { st, w, t, left, tk, cap, held, won, lost } from the host (mine, or theirs)
  const D = ctx.data;
  if (ctx.owner) return D.S ? { st: D.st, w: D.w, t: D.t, left: livingEnemies(D.S) + D.toSpawn, tk: D.tk, cap: D.cap, held: D.held, won: D.won, lost: D.lost } : null;
  const h = ctx.host();
  return h && h.d ? { st: h.d.st, w: h.d.w, t: h.d.t, left: h.d.l, tk: h.d.tk || 0, cap: h.d.c || 0, held: h.d.h || 0, won: !!h.d.v, lost: !!h.d.x, age: h.age } : null;
}
function myKills(ctx) {
  const D = ctx.data;
  if (ctx.owner) { if (D.S) D.myK = D.S.byKills.me || 0; return D.myK || 0; }
  const h = ctx.host(), k = h && h.d && h.d.k;
  if (k) for (const [id, n] of k) if (id === ctx.me) D.myK = n;
  return D.myK || 0;
}
function loadout() {
  for (const id in TW.loadout) {
    const iv = pl.inv[id], L = TW.loadout[id];
    if (!iv) continue;
    iv.owned = true; iv.mag = Math.max(iv.mag || 0, L[0]); iv.res = Math.max(iv.res || 0, L[1]);
  }
}
function breather() {
  pl.hp = Math.min(100, pl.hp + TW.restHp);
  for (const id in TW.topUp) if (pl.inv[id] && pl.inv[id].owned) pl.inv[id].res += TW.topUp[id];
}
const bar = (v, hot) => `<span style="display:inline-block;vertical-align:middle;width:64px;height:8px;background:#222;border:1px solid #555"><span style="display:block;height:100%;width:${Math.round(Math.max(0, Math.min(1, v)) * 100)}%;background:${hot}"></span></span>`;
const myPos = () => (session.mode === "drive" ? car.pos : player.pos);

export const TURF_DEFS = [];
let registered = false;
export function registerTurf() {
  if (registered) return;
  registered = true;
  if (!NEWMAP) return;   // the corners are on the redeveloped map's streets
  for (const C of CORNERS) {
    definePlace({ id: C.id, name: C.name.toUpperCase(), r: TW.startR, col: "#ff8a5c",
      at: () => cornerSite(C.id).start, h: () => { const s = cornerSite(C.id); return Math.atan2(s.cx - s.start[0], s.cz - s.start[1]); } });
    TURF_DEFS.push(makeDef(C));
  }
  onActivityTick((dt, now, myDef, myPhase) => {
    if (!TURF_DEFS.includes(myDef)) return;
    const c = actCur(), ctx = c && c.ctx;
    if (!ctx || !ctx.data.site) return;
    const s = ctx.data.site, Y = lookOf(s), live = myPhase === "count" || myPhase === "run";
    Y.group.visible = live;
    if (live) {   // the ring shows the bar; the flag is theirs until it's taken, and comes down as the bar fills
      const sh = shared(ctx) || {}, cap = sh.cap || 0;
      Y.ringMat.color.setHex(sh.st === "take" ? 0xff8a5c : cap > 0.01 ? (cap > 0.6 ? 0xff5040 : 0xffa040) : 0x5ad1ff);
      Y.ringMat.opacity = 0.45 + (cap > 0.01 || sh.st === "take" ? 0.3 * Math.abs(Math.sin(now * 6)) : 0);
      Y.flagMat.color.setHex(sh.st === "take" ? TW.theirs : TW.ours);
      Y.flag.position.y = 4.5 - (sh.st === "take" ? (sh.tk || 0) : cap) * 3.6;
    }
    if (ctx.owner && myPhase === "run" && ctx.data.S) hostTick(dt, ctx, s);
  });
  onActivityNetTick((dt) => {   // a member: the host's enemies, drawn and shootable
    const c = actCur(), ctx = c && c.ctx;
    const mine = c && TURF_DEFS.includes(c.def) && (c.phase === "count" || c.phase === "run") && ctx && !ctx.owner;
    if (!mine) { if (c && TURF_DEFS.includes(c.def) && hostRigCount()) clearHostEnemies(); return; }
    const h = ctx.host();
    if (h && h.d && h.d.e) showHostEnemies(h.d.e, h.p);
    stepHostEnemies(dt);
  });
}
function makeDef(C) {
  const units = turfUnits(C), take = C.mode === "take";
  return registerActivity({
    id: C.id, name: `TURF WAR: ${C.name}`.toUpperCase(), col: "#ff8a5c", min: 1, max: 4, solo: true,
    blurb: take ? `Take the ${C.name} off the Kestrels for Dez Holloway, then hold it.` : `Hold Dez Holloway's ${C.name} against the Kestrels.`,
    scoreLabel: "HELD", lowWins: false, noPolice: true, noCheats: true, noWeapons: false, noPvp: true, restore: true,
    duration: TURF.maxTime - 60,
    rules: (ctx) => [
      take ? `${C.garrison} Kestrels hold the corner. Stand in the ring with none of them in it until it's yours.` : `The Kestrels come for Dez's corner in ${C.waves.length} waves.`,
      `Then hold it through ${C.waves.length} waves: if they stand in the ring with none of you there, the bar fills and the corner is lost.`,
      `A breather between waves: health and ammo back. Down and you're out${ctx.solo ? "" : ", your friends fight on"}; 10 s out of the area and you're out.`,
    ],
    canStart: () => (cornerSite(C.id) ? "" : "THIS CORNER ISN'T ON THIS MAP"),
    // 40.6: the tracker: (take: clear the ring and stand in it) then one step a wave, all at the ring
    objectives: (ctx) => {
      const s = ctx ? ctx.data.site : cornerSite(C.id), ring = s ? [s.cx, s.cz] : null;
      return [...(take ? [{ id: "take", text: "Take the corner: stand in the ring", at: ring, kind: "hold" }] : []),
        ...C.waves.map((_, i) => ({ id: "w" + (i + 1), text: `Hold the corner: wave ${i + 1} of ${C.waves.length}`, at: ring, kind: "defend" }))];
    },
    setup(ctx) {
      const D = ctx.data, s = cornerSite(C.id);
      D.site = s; D.outT = 0; D.myK = 0; D.lastW = 0; D.lastSt = take ? "take" : "prep"; D.t0 = 0;
      let seed = ctx.seed || 7;
      D.rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      lookOf(s);
      loadout();
      if (ctx.owner) hostStart(ctx, s);
      flash(`TURF WAR: ${C.name}`.toUpperCase(), "#ff8a5c", 2);
    },
    onGo(ctx) { loadout(); ctx.data.t0 = ctx.t; if (ctx.owner && ctx.data.S && take) garrison(ctx, ctx.data.site); },
    step(dt, ctx) {
      const D = ctx.data, sh = shared(ctx), s = D.site;
      if (!ctx.owner && (!sh || sh.age > TW.hostStale) && ctx.t > 4) { ctx.lose("HOST LEFT"); return; }
      if (!sh) { ctx.hud("waiting for the host"); return; }
      if (sh.lost) { flash("CORNER LOST", "#ff6b5c", 2.6); ctx.lose("CORNER LOST"); return; }
      if (sh.st !== D.lastSt || sh.w !== D.lastW) {   // the host moved on: a breather, a new wave
        if (sh.st === "rest" && D.lastSt === "wave") { breather(); flash(`WAVE ${D.lastW} HELD · BREATHER`, "#9fe870", 2.2); }
        D.lastW = sh.w; D.lastSt = sh.st;
      }
      const kills = myKills(ctx), score = sh.held * C.perWave;
      ctx.setScore(score); ctx.setExtra(`H${sh.held} · ${kills}K`);
      if (sh.won) { const loot = units * C.perWave; ctx.setScore(loot); flash("THE CORNER IS DEZ'S", "#ffd34d", 2.6); ctx.finish(loot); return; }
      // 40.6: the current step (the take, then the wave being fought or coming next) and its progress
      const base = take ? 1 : 0, wi = sh.st === "take" ? -1 : sh.st === "wave" ? sh.w - 1 : sh.w;
      if (wi < 0) jobStep(ctx, 0, Math.round((sh.tk || 0) * 100), 100);
      else jobStep(ctx, base + Math.min(C.waves.length - 1, Math.max(0, wi)));
      const mp = myPos(), out = Math.hypot(mp.x - s.cx, mp.z - s.cz) > TW.outR;
      D.outT = out ? D.outT + dt : 0;
      if (D.outT > TW.outT) { ctx.lose("LEFT THE CORNER"); return; }
      const top = sh.st === "take" ? `TAKE THE CORNER · ${sh.left} Kestrels · stand in the ring ${bar(sh.tk, "#9fe870")} ${Math.round(sh.tk * 100)}%`
        : sh.st === "wave" ? `WAVE ${sh.w}/${C.waves.length} · ${sh.left} left`
        : sh.st === "prep" ? `get ready · wave 1 in ${Math.ceil(sh.t)}s` : `breather · wave ${sh.w + 1} in ${Math.ceil(sh.t)}s`;
      const hold = sh.st === "take" ? "" : sh.cap > 0.01 ? ` · <b style="color:${sh.cap > 0.6 ? "#ff6b5c" : "#ffb347"}">HOLD ${bar(sh.cap, sh.cap > 0.6 ? "#ff6b5c" : "#ffb347")} ${Math.round(sh.cap * 100)}%</b>` : " · HOLD secure";
      ctx.hud(`${top}${hold} · held ${sh.held}/${units} · ${kills} kills · ${actFmt(ctx.t - D.t0)}${out ? ` · <b style="color:#ff6b5c">BACK TO THE CORNER ${Math.ceil(TW.outT - D.outT)}s</b>` : ""}`);
    },
    hostNet(ctx) {
      const D = ctx.data;
      if (!D.S) return null;
      const k = Object.entries(D.S.byKills).filter(([id]) => id !== "world").map(([id, n]) => [id === "me" ? ctx.me : id, n]);
      return { st: D.st, w: D.w, t: Math.round(D.t * 10) / 10, l: livingEnemies(D.S) + D.toSpawn, tk: Math.round(D.tk * 100) / 100, c: Math.round(D.cap * 100) / 100,
        h: D.held, v: D.won ? 1 : 0, x: D.lost ? 1 : 0, k, e: squadNet(D.S) };
    },
    onDirect(m) { if (m.k === "mg") mgHurt(m); },
    // crew-mg2: the leader's game left the run: this game holds the corner from the old host's last state (the take,
    // the wave, the breather's clock, the hold bar, the waves held, what's left to come); the Kestrels still standing
    // come back where they were
    adoptHost(ctx, d) {
      if (!d || typeof d !== "object") return;
      const D = ctx.data;
      yieldSquads(D, ["S"]);
      hostStart(ctx, D.site);
      const back = adoptSquad(D.S, Array.isArray(d.e) ? d.e : [], { extra: () => ({ look: TW.look }) }).length;
      D.w = d.w | 0; D.st = typeof d.st === "string" ? d.st : D.st; D.t = Number(d.t) || 0; D.cap = Number(d.c) || 0; D.tk = Number(d.tk) || 0;
      D.held = d.h | 0; D.toSpawn = D.st === "wave" ? Math.max(0, (d.l | 0) - back) : 0; D.spawned = Math.max(1, back);
      D.g0 = back; D.won = !!d.v; D.lost = !!d.x; D.over = D.won || D.lost;
    },
    yieldHost(ctx) { yieldSquads(ctx.data, ["S"]); },
    result: (ctx) => ctx.done === 1,
    // 37.5 bridge: the job's loot (the leader's game): the waves held and the take, all of them on a win; the server
    // caps and checks it
    missionLoot: (ctx) => { const sh = shared(ctx); return sh && sh.won ? units * C.perWave : 0; },
    winText: "THE CORNER IS DEZ'S",
    finishText: "HELD",
    onEnd(ctx) { stopAll(ctx); },
    cleanup(ctx) { stopAll(ctx); },
  });
}
function stopAll(ctx) {
  const D = ctx.data;
  if (D.S) { endSquad(D.S); D.S = null; }
  if (D.site) { const Y = LOOKS.get(D.site.C.id); if (Y) Y.group.visible = false; }
  clearHostEnemies();
}
export const turfPlace = (id) => place(id);

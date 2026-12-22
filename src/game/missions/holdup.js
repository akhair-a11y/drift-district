// Online plan 37.4: store holdups (PLAN.md "Missions": "Store holdup: rob a shop till; the clerk may fight back;
// escape the cops"). Three 24/7 marts on the Neon Mile (data/pack1.js STORES), each one real job from the gang boss,
// each run as an activity of the same id at the store's door, so the 37.5 minigame bridge (missions/engine.js)
// reserves the job, invites the crew by account name and pays once through the server when the run is won (loot = the
// cash in the bag). Guests can hold up every store for fun: no pay and no API call (the bridge does nothing for them).
//
// The run (solo or a crew of 2):
//  1. E at the door takes you in. The inside is a small box shop built once, lazily, high above its own lot (like the
//     37.3 houses): shelves, a fridge, the counter with the till and the clerk behind it.
//  2. Cover the clerk: a gun in hand, within 7.5 m, facing them. While someone covers them the clerk empties the till
//     into the bag (8-12 s by store); the silent alarm goes the moment they start. Stop covering them and they stop.
//     Some clerks keep a shotgun under the counter (a chance by store, rolled once per run): part-way through they
//     come up shooting. A clerk who's hurt fights back too.
//  3. E at the counter takes the bag (what's in it so far, whole $50s), or with the clerk down, E at the till takes
//     what's in the bag and half of what's left in the drawer.
//  4. Step out: the alarm brings 1-2 stars (by store). Lose them: the holdup is won (cash, no fence).
//  Lost: time up, or the leader down (wasted / busted: the job is the leader's). Leaving mid-job fails it.
//
// Online: the leader's game (the activity's host) owns the store: the clerk (an mg-npc.js ped, shown to friends with
// showHostEnemies), the bag, the alarm; friends send their actions ("mg" direct messages with hu: 1): covering the
// clerk, taking the bag. Each player moves themselves in and out and reports [inside, stars] as their extra.
import * as THREE from "three";
import { online, scene, camera } from "../00-scene.js";
import { addCollider, lastCollider } from "../01-city-layout.js";
import { landHeightAt } from "../02-city-build.js";
import { player, session } from "../05-player.js";
import { addStars, law } from "../11-wanted.js";
import { clearPolice, flash } from "../14-law-loop.js";
import { addTracer, curW, muzzleFlash } from "../18-combat-core.js";
import { netDirect } from "../23-online.js";
import { actCur, actFmt, onActivityNetTick, onActivityTick, registerActivity } from "../activity.js";
import { definePlace, place } from "../activity-places.js";
import { addDeck, DECKS } from "../decks.js";
import { M, glow, makeRoom, std } from "../interior-kit.js";
import { NEWMAP } from "../map-mode.js";
import { openDry } from "../mg-bounty.js";
import { clearHostEnemies, endSquad, hostRigCount, mgHurt, newSquad, playerTargets, showHostEnemies, spawnEnemy, squadNet, stepHostEnemies, tickSquad } from "../mg-npc.js";
import { WORLD } from "../world-net.js";
import { HOLDUP, PACK1_STEP, STORES } from "./data/pack1.js";
import { jobMarks, jobStep, xz, xzy } from "./job-steps.js";
import { adoptSquad, crewDown, hostCopy, yieldSquads } from "./crew-run.js";   // crew-mg: a crew job fails only when the whole crew is down

// tuning (the checks read these)
export const HU = {
  W: 10, D: 8, wallH: 3, near: 1.7, startR: 2.4,
  door: [-3, 3.1], clerk: [2.2, -2.6], till: [2.2, -1.25], counter: [0, -1.6, 4.2, -0.9],
  takeSec: 0.8, tillSec: 3, tillShare: 0.5,
  shot: [0.8, 1.3], acc: 0.55, range: 12, col: "#e86a3a",
};
const r50 = (v) => Math.floor(v / PACK1_STEP) * PACK1_STEP;

// ---------------------------------------------------------------- the stores on the built map
let stores = null;   // [{ def, i, lot, ux, uz, h, door: { x, z }, start: { x, z }, origin: { x, y, z }, room }]
function storeLot(s) {
  let best = null, bd = 3;
  for (const p of WORLD.parcels || []) {
    if (p.kind !== "venue") continue;
    const d = Math.hypot(p.x - s.near[0], p.z - s.near[1]);
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}
// each store's lot, its front (the way world-build.js turned the building to its road), the door and the start circle
export function holdupStores() {
  if (stores) return stores;
  stores = [];
  if (!NEWMAP || !WORLD.parcels) return stores;
  STORES.forEach((def, i) => {
    const lot = storeLot(def);
    if (!lot) return;
    const [fx, fz] = lot.face || [Math.cos(lot.ang), Math.sin(lot.ang)];
    let ang = Math.atan2(-fx, fz);
    const q4 = Math.round(ang / (Math.PI / 2)) * (Math.PI / 2);
    if (Math.abs(ang - q4) < 0.06) ang = q4;
    const ux = -Math.sin(ang), uz = Math.cos(ang);   // local +z, the shop front, in the world
    const front = lot.d / 2 - 2.5;
    const door = { x: lot.x + ux * (front + 0.8), z: lot.z + uz * (front + 0.8) };
    // the start circle: out in front, clear of the lot (built plots and activity places stay apart), on open ground
    let start = null;
    for (let out = lot.d / 2 + HU.startR + 1.4; out < lot.d / 2 + 14 && !start; out += 0.5)
      for (const side of [0, 1.5, -1.5, 3, -3]) {
        const x = lot.x + ux * out + uz * side, z = lot.z + uz * out - ux * side;
        if (openDry(x, z, 0.6)) { start = { x, z }; break; }
      }
    if (!start) start = { x: lot.x + ux * (lot.d / 2 + 4), z: lot.z + uz * (lot.d / 2 + 4) };
    stores.push({ def, i, lot, ux, uz, h: Math.atan2(ux, uz), door, start,
      origin: { x: lot.x, y: HOLDUP.skyY + i * HOLDUP.skyStep, z: lot.z }, room: null });
  });
  return stores;
}
export const storeOf = (id) => holdupStores().find((H) => H.def.id === id) || null;

// local [lx, lz] (front wall +z) -> world { x, z }
const W = (H, lx, lz) => ({ x: H.origin.x + lx, z: H.origin.z + lz });
const doorIn = (H) => W(H, HU.door[0], HU.door[1]);
const clerkAt = (H) => W(H, HU.clerk[0], HU.clerk[1]);
const tillAt = (H) => W(H, HU.till[0], HU.till[1]);
const counterUse = (H) => W(H, HU.till[0], HU.till[1] + 1.1);   // where you stand to take the bag (the shop side)
const doorOut = (H) => ({ x: H.door.x + H.ux * 1.0, z: H.door.z + H.uz * 1.0 });
const insideBox = (H, x, y, z) => Math.abs(y - H.origin.y) < 2.5 && Math.abs(x - H.origin.x) < HU.W / 2 + 0.5 && Math.abs(z - H.origin.z) < HU.D / 2 + 0.5;

// ---------------------------------------------------------------- the inside (built once, when its first run starts)
const MATS = {};
function mats() {
  if (MATS.wall) return MATS;
  Object.assign(MATS, {
    wall: std("hu-wall", { color: 0xe6e3da, roughness: 0.8 }), floor: std("hu-floor", { color: 0xb9b6ae, roughness: 0.6 }),
    ceil: std("hu-ceil", { color: 0xf2f1ec, roughness: 0.9 }), shelf: std("hu-shelf", { color: 0x8a96a3, metalness: 0.4, roughness: 0.5 }),
    goods: std("hu-goods", { color: 0xd0503a, roughness: 0.7 }), goods2: std("hu-goods2", { color: 0x3a7ad0, roughness: 0.7 }),
    counter: std("hu-counter", { color: 0x2f5a3c, roughness: 0.6 }), dark: M.matteBlack(), glass: M.glass(),
    lamp: glow(0xf6f2e4, 1.4), till: glow(0x40ff90, 1.4), mark: glow(0xffd34d, 2.0),
  });
  return MATS;
}
// the solid boxes (local): walls (the front one with no gap: E takes you through the door), counter, shelves, fridge
function solids() {
  const hw = HU.W / 2, hd = HU.D / 2, th = 0.2, c = HU.counter;
  return [
    [-hw, hd - th / 2, hw, hd + th / 2, HU.wallH, "wall"], [-hw, -hd - th / 2, hw, -hd + th / 2, HU.wallH, "wall"],
    [-hw - th / 2, -hd, -hw + th / 2, hd, HU.wallH, "wall"], [hw - th / 2, -hd, hw + th / 2, hd, HU.wallH, "wall"],
    [c[0], c[1], c[2], c[3], 1.0, "counter"],
    [-4.6, -3.5, -4.1, 2.5, 1.8, "shelf"], [-2.0, -3.2, -1.4, 0.6, 1.6, "shelf"], [3.6, 0.6, 4.2, 3.4, 1.6, "shelf"],
    [-3.5, -3.95, -0.5, -3.35, 2.0, "fridge"],
  ];
}
function buildInside(H) {
  if (H.room) { ensureDecks(H); return H.room; }
  const m = mats(), Y = H.origin.y, ox = H.origin.x, oz = H.origin.z, hw = HU.W / 2, hd = HU.D / 2;
  const room = makeRoom("holdup-" + H.def.id, { x0: ox - hw, x1: ox + hw, z0: oz - hd, z1: oz + hd });
  const wbox = (mat, b, y0, y1, tag) => room.box(mat, b[2] - b[0], y1 - y0, b[3] - b[1], ox + (b[0] + b[2]) / 2, (y0 + y1) / 2, oz + (b[1] + b[3]) / 2, 0, tag);
  room.box(m.floor, HU.W + 0.4, 0.2, HU.D + 0.4, ox, Y - 0.1, oz, 0, "floor");
  room.box(m.ceil, HU.W + 0.4, 0.2, HU.D + 0.4, ox, Y + HU.wallH + 0.1, oz, 0, "ceiling");
  for (const b of solids()) {
    const [, , , , h, kind] = b;
    if (kind === "wall") wbox(m.wall, b, Y, Y + h, "wall");
    else if (kind === "counter") { wbox(m.counter, b, Y, Y + h, "counter"); }
    else if (kind === "fridge") { wbox(m.dark, b, Y, Y + h, "fridge"); wbox(m.glass, [b[0] + 0.1, b[3] - 0.02, b[2] - 0.1, b[3] + 0.02], Y + 0.2, Y + h - 0.2, "fridge-door"); }
    else {   // a shelf unit with goods on three levels
      wbox(m.shelf, b, Y, Y + h, "shelf");
      for (const y of [0.45, 0.95, 1.45]) if (y < h) wbox(y > 0.9 ? m.goods2 : m.goods, [b[0] - 0.05, b[1] + 0.1, b[2] + 0.05, b[3] - 0.1], Y + y, Y + y + 0.25, "goods");
    }
  }
  const dw = W(H, HU.door[0], hd);
  room.box(m.glass, 1.2, 2.2, 0.06, dw.x, Y + 1.1, dw.z - 0.14, 0, "door");
  room.box(m.dark, 1.4, 0.08, 0.08, dw.x, Y + 2.24, dw.z - 0.14, 0, "frame");
  const t = tillAt(H);
  room.box(m.dark, 0.45, 0.25, 0.4, t.x, Y + 1.13, t.z, 0, "till");
  room.box(m.till, 0.3, 0.12, 0.02, t.x, Y + 1.3, t.z + 0.21, 0, "till-screen");
  for (let x = -hw + 2.5; x < hw; x += 5) room.box(m.lamp, 0.6, 0.05, 1.6, ox + x, Y + HU.wallH - 0.03, oz, 0, "lamp");
  H.room = room.finish(scene);
  H.room.group.visible = false;
  // the bag on the counter (shown while there's money in it and nobody has taken it) and a marker over the till
  H.bag = new THREE.Group();
  const bag = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.3, 0.3), m.dark);
  bag.position.set(t.x - 0.5, Y + 1.15, t.z); H.bag.add(bag);
  const mk = new THREE.Mesh(new THREE.OctahedronGeometry(0.12), m.mark);
  mk.position.set(t.x, Y + 1.7, t.z); H.bag.add(mk);
  H.bag.userData.bag = bag; H.bag.userData.mark = mk;
  H.bag.visible = false;
  scene.add(H.bag);
  H.cols = [];
  for (const b of solids()) { addCollider(ox + b[0], ox + b[2], oz + b[1], oz + b[3], Y + b[4], Y + 0.001); if (lastCollider) H.cols.push(lastCollider); }
  for (const c of H.cols) c.off = true;
  ensureDecks(H);
  return H.room;
}
function ensureDecks(H) {
  if (H.floor && DECKS.includes(H.floor)) return;
  const ox = H.origin.x, oz = H.origin.z, Y = H.origin.y, hw = HU.W / 2 + 0.3, hd = HU.D / 2 + 0.3;
  H.floor = addDeck(ox - hw, oz - hd, ox + hw, oz + hd, Y, Y);
  H.ceil = addDeck(ox - hw, oz - hd, ox + hw, oz + hd, Y + HU.wallH + 0.3, Y + HU.wallH + 0.3);
}
function activate(H, on) {
  if (!H || !H.room) return;
  H.room.group.visible = on;
  for (const c of H.cols) c.off = !on;
  if (!on && H.bag) H.bag.visible = false;
}

// ---------------------------------------------------------------- the run
const ownerId = () => { const c = actCur(); return c ? c.owner : null; };
function shared(ctx) {
  if (ctx.owner) return ctx.data.S || null;
  const h = ctx.host();
  return h && h.d && h.age < 6 ? h.d : null;
}
function act(ctx, H, a) {
  if (ctx.owner) return apply(ctx, H, a, ctx.me);
  const to = ownerId();
  if (to && online()) netDirect(to, { k: "mg", hu: 1, a });
  return true;
}
// does this player have the clerk covered: on foot, a gun in hand, close, facing them (or the camera on them)
const _f = new THREE.Vector3();
export function covering(H, cx, cz) {
  if (session.mode !== "foot" || !insideBox(H, player.pos.x, player.pos.y, player.pos.z)) return false;
  const w = typeof curW === "function" ? curW() : null;
  if (!w || w.melee) return false;
  const dx = cx - player.pos.x, dz = cz - player.pos.z, d = Math.hypot(dx, dz);
  if (d > HOLDUP.aimR) return false;
  let da = Math.atan2(dx, dz) - player.heading;
  while (da > Math.PI) da -= Math.PI * 2;
  while (da < -Math.PI) da += Math.PI * 2;
  if (Math.abs(da) < HOLDUP.aimCone) return true;
  if (!camera || !camera.getWorldDirection) return false;
  camera.getWorldDirection(_f);
  const fl = Math.hypot(_f.x, _f.z) || 1;
  return (_f.x * dx + _f.z * dz) / (fl * (d || 1)) > Math.cos(HOLDUP.aimCone * 0.7) && camera.position.distanceTo(player.pos) < 8;
}
// host: an action from me or a friend
export function apply(ctx, H, a, who) {
  const S = ctx.data.S;
  if (!S || S.won || S.lost) return false;
  switch (a) {
    case "enter": S.entered = 1; return true;
    case "aim": S.aimT = 0; return true;
    case "take":   // the bag, as it is (the clerk stops)
      if (S.got || S.ck === 3 || S.ck === 4 || S.bag < PACK1_STEP) return false;
      S.got = Math.min(H.def.till, r50(S.bag)); S.bag = 0; S.ck = 2;
      flash(`BAG TAKEN · $${S.got.toLocaleString("en-US")}`, "#9fe870", 2); return true;
    case "till":   // the clerk is down: the bag and half of what's left in the drawer
      if (S.got || S.ck !== 4) return false;
      S.got = Math.min(H.def.till, r50(S.bag + (H.def.till - S.bag) * HU.tillShare)); S.bag = 0;
      flash(`TILL EMPTIED · $${S.got.toLocaleString("en-US")}`, "#9fe870", 2); return true;
  }
  return false;
}
function alarm(S) { if (!S.al) { S.al = 1; } }
function clerkPed(ctx) { const sq = ctx.data.sq; return sq && sq.peds[0] ? sq.peds[0] : null; }

// the clerk: stands behind the counter facing whoever's inside; covered, they fill the bag; fighting, they shoot
const _o = new THREE.Vector3(), _d = new THREE.Vector3();
function clerkStep(ctx, H, S0, p, dt, hit) {
  const Y = H.origin.y, S = ctx.data.S;
  p.pos.y = Y;
  if (p.mgDead || !S) return 0;
  const c = clerkAt(H);
  p.pos.x = c.x; p.pos.z = c.z;
  let tg = null, bd = 1e9;
  for (const t of S0.T || []) {
    if (!t.alive || !insideBox(H, t.x, t.y || 0, t.z)) continue;
    const d = Math.hypot(t.x - p.pos.x, t.z - p.pos.z);
    if (d < bd) { bd = d; tg = t; }
  }
  p.hunch = S.ck === 2 || S.ck === 1 ? 0.35 : 0;   // (hands up, or ducking once they've handed it over)
  if (!tg) { p.mgAim = false; return 0; }
  let dh = Math.atan2(tg.x - p.pos.x, tg.z - p.pos.z) - p.heading;
  while (dh > Math.PI) dh -= Math.PI * 2;
  while (dh < -Math.PI) dh += Math.PI * 2;
  p.heading += dh * Math.min(1, 8 * dt);
  if (S.ck !== 3) { p.mgAim = false; return 0; }
  p.mgAim = true; p.hunch = 0;
  p.mgCd = (p.mgCd || 0) - dt;
  if (p.mgCd <= 0 && Math.abs(dh) < 0.35 && bd < HU.range) {
    p.mgCd = HU.shot[0] + ctx.data.rng() * (HU.shot[1] - HU.shot[0]);
    p.mgFired = (p.mgFired || 0) + 1;
    _o.set(p.pos.x + Math.sin(p.heading) * 0.5, Y + 1.4, p.pos.z + Math.cos(p.heading) * 0.5);
    _d.set(tg.x, Y + 1.2, tg.z);
    try { muzzleFlash(_o, false); addTracer(_o, _d, true); } catch { /* no effects headless */ }
    if (ctx.data.rng() < HU.acc - bd * 0.02) hit(tg);
  }
  return 0;
}
const CLERK_LOOK = { skin: [0xf1c8a4, 0xc68642, 0x8d5524], top: [0x2f8a4a], bot: [0x2b3a55], hair: [0x1a1a1f, 0x6b4a2b] };
function clerkSquad(ctx, H) {
  const sq = newSquad({ nav: {}, brains: new Map(), targets: () => playerTargets(ctx, !ctx.done), rivalStep: (S, p, dt, hit) => clerkStep(ctx, H, S, p, dt, hit) });
  sq.frozen = false;
  return sq;
}
function spawnClerk(ctx, H) {
  const D = ctx.data, c = clerkAt(H);
  D.sq = clerkSquad(ctx, H);
  const p = spawnEnemy(D.sq, "gunman", c.x, c.z, { name: "clerk", h: 0, look: CLERK_LOOK });
  if (p) { p.pos.y = H.origin.y; p.mgAim = false; }
}
// crew-mg2: the leader's game left the run: this game hosts the holdup from the old host's last state (the clerk's
// mood, the bag so far, what's taken, the alarm); the clerk, if still standing, stays behind the counter
function adoptHoldup(ctx, last) {
  const D = ctx.data, H = D.H, S = hostCopy(last, ["e", "fa"]);
  if (!S || !H) return;
  S.aimT = 99; S.fightAt = Number(last.fa) || 0;
  D.S = S;
  yieldSquads(D);
  D.sq = clerkSquad(ctx, H);
  adoptSquad(D.sq, last.e, { extra: () => ({ name: "clerk", h: 0, look: CLERK_LOOK }), after: (p) => { p.pos.y = H.origin.y; p.mgAim = false; } });
}

// host: once a frame while the run is on
function hostTick(ctx, H, dt) {
  const D = ctx.data, S = D.S;
  if (!S || S.won || S.lost) return;
  if (D.sq) tickSquad(D.sq, dt);
  const p = clerkPed(ctx), T = H.def;
  // my own cover (friends send theirs as "aim")
  if (p && !p.mgDead && D.in && covering(H, p.pos.x, p.pos.z)) S.aimT = 0;
  else S.aimT += dt;
  if (p && !p.mgDead) {
    if (p.hp < p.mgHp0 - 0.5 && S.ck !== 3) { S.ck = 3; alarm(S); flash("THE CLERK FIGHTS BACK", "#ff6b5c", 2); }
    if (S.ck === 0 && S.aimT < HOLDUP.aimHold) { S.ck = 1; alarm(S); flash("HANDS UP · THE CLERK IS FILLING THE BAG", "#ffd34d", 2); }
    if (S.ck === 1 && S.aimT < HOLDUP.aimHold) {
      S.bag = Math.min(T.till, S.bag + (T.till / T.fillSec) * dt);
      if (S.fightAt && S.bag >= S.fightAt * T.till) { S.ck = 3; flash("THE CLERK PULLED A SHOTGUN", "#ff6b5c", 2.2); }
      else if (S.bag >= T.till) { S.got = T.till; S.bag = 0; S.ck = 2; flash(`THE CLERK HANDED OVER THE BAG · $${T.till.toLocaleString("en-US")}`, "#9fe870", 2.2); }
    }
  } else if (S.ck !== 4 && !S.got) { S.ck = 4; alarm(S); flash("THE CLERK IS DOWN · EMPTY THE TILL", "#ffd38a", 2); }
  else if (S.ck !== 4) S.ck = 4;
  if (crewDown(ctx)) { S.lost = 1; S.st = "lost"; return; }   // crew-mg: the whole crew is down (not the leader alone)
  let inside = D.in ? 1 : 0, stars = law.stars | 0;
  for (const q of ctx.peers()) {
    if (q.gone || q.done === 2) continue;
    const x = Array.isArray(q.extra) ? q.extra : null;
    if (x) { inside += x[0] ? 1 : 0; stars = Math.max(stars, x[1] | 0); }
  }
  if (!S.entered || inside) S.st = S.entered ? "in" : "case";
  else if (!S.got) S.st = "case";   // out with nothing: go back in
  else if (stars) S.st = "escape";
  else if (!S.won) { S.won = 1; S.loot = S.got; S.st = "won"; flash(`CLEAN GETAWAY · $${S.loot.toLocaleString("en-US")}`, "#9fe870", 2.6); }
}

// ---------------------------------------------------------------- moving in and out (each player, themselves)
function teleport(x, y, z, h) {
  player.air = null; player.down = 0; player.tumble = null; player.vel.set(0, 0, 0);
  player.pos.set(x, y, z); player.heading = h; player.tilt = 0;
  if (player.rig) { player.rig.g.position.copy(player.pos); player.rig.g.rotation.set(0, h, 0, "YXZ"); }
}
function goIn(ctx, H) {
  if (session.mode !== "foot") { flash("ON FOOT ONLY", "#ff6b5c", 1.6); return; }
  const D = ctx.data, at = doorIn(H);
  D.held = Math.max(D.held || 0, law.stars | 0);   // nobody outside sees you in here: your stars wait for you
  law.stars = 0; law.heat = 0; law.reports.length = 0; law.contact = false;
  try { clearPolice(); } catch { /* not ready */ }
  teleport(at.x, H.origin.y + 0.02, at.z, Math.PI);
  D.in = 1;
  act(ctx, H, "enter");
}
function goOut(ctx, H, quiet) {
  const D = ctx.data;
  if (!D.in) return;
  D.in = 0; D.task = null;
  const o = doorOut(H);
  teleport(o.x, landHeightAt(o.x, o.z, 0.5), o.z, H.h);
  if (quiet) return;
  if (D.held) { addStars(Math.max(0, D.held - (law.stars | 0))); D.held = 0; }
  stampAlarm(ctx, H);
}
// the silent alarm: the store's stars for each player as they step out
function stampAlarm(ctx, H) {
  const D = ctx.data, sh = shared(ctx);
  if (!sh || !sh.al || D.in || D.alMe) return;
  D.alMe = 1;
  const want = H.def.stars;
  if ((law.stars | 0) < want) addStars(want - (law.stars | 0));
}

// ---------------------------------------------------------------- E
const near = (a, r = HU.near) => a && Math.hypot(player.pos.x - a.x, player.pos.z - a.z) < r;
function useTarget(ctx, H) {
  const D = ctx.data, sh = shared(ctx);
  if (!sh || sh.won || sh.lost || session.mode !== "foot") return null;
  if (!D.in) return near(H.door, 2.4) ? { kind: "in", sec: 0, ...H.door, text: "GO IN" } : null;
  const cu = counterUse(H);
  if (!sh.got && near(cu, 1.6)) {
    if (sh.ck === 1 && sh.bag >= PACK1_STEP) return { kind: "take", sec: HU.takeSec, ...cu, text: `TAKE THE BAG ($${r50(sh.bag).toLocaleString("en-US")} SO FAR)` };
    if (sh.ck === 4) return { kind: "till", sec: HU.tillSec, ...cu, text: "EMPTY THE TILL" };
  }
  const di = doorIn(H);
  if (near(di, 1.4)) return { kind: "out", sec: 0, ...di, text: "GO OUT" };
  return null;
}
function onUse(ctx, H) {
  const D = ctx.data;
  if (D.task) return true;
  const u = useTarget(ctx, H);
  if (!u) return false;
  if (!u.sec) { done(ctx, H, u); return true; }
  D.task = { ...u, t: 0 };
  return true;
}
function done(ctx, H, u) {
  if (u.kind === "in") goIn(ctx, H);
  else if (u.kind === "out") goOut(ctx, H);
  else act(ctx, H, u.kind);
}

// ---------------------------------------------------------------- per frame, everyone
const bar = (v, col) => `<span style="display:inline-block;vertical-align:middle;width:64px;height:8px;background:#222;border:1px solid #555"><span style="display:block;height:100%;width:${Math.round(Math.max(0, Math.min(1, v)) * 100)}%;background:${col}"></span></span>`;
const money = (v) => "$" + Math.round(v).toLocaleString("en-US");
function step(dt, ctx, H) {
  const D = ctx.data, sh = shared(ctx);
  if (!sh) { if (!ctx.owner && ctx.t > 6) ctx.lose("HOST LEFT"); ctx.hud("waiting for the leader"); return; }
  if (sh.lost) { flash("THE JOB'S OFF", "#ff6b5c", 2.2); ctx.lose("JOB OFF"); return; }
  if (sh.won) { ctx.setScore(sh.loot); ctx.finish(sh.loot); return; }
  if (D.in && !insideBox(H, player.pos.x, player.pos.y, player.pos.z)) {   // respawned elsewhere, or out of the shop somehow
    if (player.pos.y > H.origin.y - 3) goOut(ctx, H); else { D.in = 0; D.task = null; }
  }
  if (D.in) { if (law.stars || law.heat || law.reports.length) { D.held = Math.max(D.held || 0, law.stars | 0); law.stars = 0; law.heat = 0; law.reports.length = 0; } }
  else stampAlarm(ctx, H);
  // a friend covering the clerk tells the host a few times a second
  if (!ctx.owner && D.in && sh.ck !== 3 && sh.ck !== 4) {
    const c = clerkAt(H);
    D.aimT = (D.aimT || 0) - dt;
    if (D.aimT <= 0 && covering(H, c.x, c.z)) { D.aimT = 0.2; act(ctx, H, "aim"); }
  }
  if (D.task) {
    const T = D.task;
    if (!near(T, HU.near + 0.6) || session.mode !== "foot" || sh.got) { D.task = null; if (!sh.got) flash("STOPPED", "#ffd38a", 1); }
    else { T.t += dt; if (T.t >= T.sec) { D.task = null; done(ctx, H, T); } }
  }
  ctx.setExtra([D.in ? 1 : 0, law.stars | 0]);
  ctx.setScore(sh.got || r50(sh.bag || 0));
  huTrack(ctx, H, sh);   // 40.6
  ctx.hud(hudLine(ctx, H, sh));
}
// 40.6: the tracker: in, cover the clerk (the bag filling), the cash at the counter if the clerk is down, out, the cops
function huSteps(ctx, def) {
  const H = (ctx && ctx.data.H) || storeOf(def.id);
  return [
    { id: "in", text: "Go into the store", at: xz(H && H.door) },
    { id: "cover", text: "Hold up the clerk: keep them covered", at: ctx && H ? () => huClerk(ctx) : null, kind: "hold" },
    { id: "till", text: "Grab the cash at the counter", at: H ? xzy(counterUse(H), H.origin.y) : null, kind: "collect" },
    { id: "out", text: "Get out of the store", at: H ? xzy(doorIn(H), H.origin.y) : null, kind: "escape" },
    { id: "cops", text: "Lose the cops", kind: "escape" },
  ];
}
const huClerk = (ctx) => { const H = ctx.data.H, p = ctx.owner ? clerkPed(ctx) : null; return p && !p.mgDead ? [p.pos.x, p.pos.z, H.origin.y] : xzy(clerkAt(H), H.origin.y); };
function huTrack(ctx, H, sh) {
  const D = ctx.data;
  const k = sh.st === "escape" ? 4 : !sh.entered || (!D.in && !sh.got) ? 0 : sh.got ? 3 : sh.ck === 4 ? 2 : 1;
  jobStep(ctx, k, k === 1 ? r50(sh.bag || 0) : null, H.def.till);
  jobMarks(ctx, `${k}|${sh.ck}|${sh.bag >= PACK1_STEP ? 1 : 0}`, () => {
    if (k === 1 || k === 2) {
      const list = sh.ck === 4 ? [] : [{ at: () => huClerk(ctx), kind: "target", label: "Clerk" }];
      if (sh.ck === 4 || sh.bag >= PACK1_STEP) list.push({ at: xzy(counterUse(H), H.origin.y), kind: "pickup", label: "Bag" });
      return list;
    }
    return [];
  });
}
function hudLine(ctx, H, sh) {
  const D = ctx.data, u = D.task ? null : useTarget(ctx, H), parts = [];
  if (D.task) parts.push(`<b>${D.task.text}</b> ${bar(D.task.t / D.task.sec, "#ffd34d")}`);
  else if (u) parts.push(`<b>E</b> — ${u.text}`);
  if (sh.st === "case") parts.push(sh.entered ? "go back in: the till is still full" : "the door: E to go in");
  if (D.in && !sh.got) {
    if (sh.ck === 0) parts.push("aim your gun at the clerk");
    else if (sh.ck === 1) parts.push(`keep the clerk covered ${bar(sh.bag / H.def.till, "#9fe870")} ${money(r50(sh.bag))} of ${money(H.def.till)}`);
    else if (sh.ck === 3) parts.push(`<b style="color:#ff6b5c">THE CLERK IS SHOOTING</b>`);
  }
  if (sh.al) parts.push(`<b style="color:#ffb347">SILENT ALARM · ${H.def.stars} STAR${H.def.stars > 1 ? "S" : ""} OUTSIDE</b>`);
  if (sh.st === "escape") parts.push(`<b style="color:#ff6b5c">LOSE THE COPS</b>`);
  const tl = ctx.left;
  return `${sh.got ? `bag ${money(sh.got)}` : "the till"}${Number.isFinite(tl) ? ` · ${actFmt(Math.max(0, tl))} left` : ""}<br>${parts.join(" · ")}`;
}

// ---------------------------------------------------------------- the activities (one per store)
let registered = false;
export const HOLDUP_DEFS = [];
export function registerHoldups() {
  if (registered) return;
  registered = true;
  if (!NEWMAP) return;   // the old map (?map=old) has none of these lots
  for (const def of STORES) {
    definePlace({ id: def.id, name: def.name.toUpperCase(), r: HU.startR, col: HU.col,
      at: () => { const H = storeOf(def.id); return H ? [H.start.x, H.start.z] : [def.near[0], def.near[1]]; },
      h: () => { const H = storeOf(def.id); return H ? H.h : 0; } });
    HOLDUP_DEFS.push(registerActivity({
      id: def.id, name: ("HOLDUP: " + def.name).toUpperCase(), col: HU.col, min: 1, max: 2, solo: true, needs: "foot",
      blurb: `Hold up the ${def.name} for Dez Holloway.`,
      noPolice: false, noCheats: true, noWeapons: false, noPvp: true, restore: false,
      duration: HOLDUP.maxTime - 60, scoreLabel: "CASH", lowWins: false, trackDepartures: true,
      rules: () => [
        "Go in and aim your gun at the clerk: they empty the till into the bag while you keep them covered.",
        `Take the bag at the counter any time (E). The silent alarm brings ${def.stars} star${def.stars > 1 ? "s" : ""} as you step out.`,
        def.fight >= 0.3 ? "This clerk keeps a shotgun under the counter." : "The clerk might fight back. If they go down, empty the till yourself.",
        "Get out and lose the cops to keep the cash.",
      ],
      canStart: () => (storeOf(def.id) ? "" : "THIS STORE ISN'T ON THIS MAP"),
      objectives: (ctx) => huSteps(ctx, def),   // 40.6
      setup(ctx) {
        const H = storeOf(def.id), D = ctx.data;
        buildInside(H);
        activate(H, true);
        D.H = H; D.in = 0; D.task = null; D.held = 0; D.alMe = 0; D.aimT = 0;
        let seed = ctx.seed || 1;
        D.rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
        if (ctx.owner) {
          const fightAt = D.rng() < def.fight ? 0.3 + D.rng() * 0.4 : 0;   // (rolled once: does this clerk have a shotgun ready)
          D.S = { st: "case", entered: 0, ck: 0, bag: 0, got: 0, al: 0, aimT: 99, fightAt, won: 0, lost: 0, loot: 0 };
        }
        flash(def.name.toUpperCase(), HU.col, 2);
      },
      onGo(ctx) { if (ctx.owner && ctx.data.S) spawnClerk(ctx, ctx.data.H); },
      step: (dt, ctx) => step(dt, ctx, ctx.data.H),
      onUse: (ctx) => onUse(ctx, ctx.data.H),
      hostNet(ctx) {
        const S = ctx.data.S;
        if (!S) return null;
        return { st: S.st, entered: S.entered, ck: S.ck, bag: Math.round(S.bag), got: S.got, al: S.al, won: S.won, lost: S.lost, loot: S.loot, fa: S.fightAt, e: ctx.data.sq ? squadNet(ctx.data.sq) : [] };
      },
      adoptHost: (ctx, last) => adoptHoldup(ctx, last),   // crew-mg2: the host hand-over
      yieldHost(ctx) { yieldSquads(ctx.data); },
      onDirect(m, ctx, from) {
        if (m.hu) { if (ctx.owner) apply(ctx, ctx.data.H, m.a, from); return; }
        if (m.k === "mg") mgHurt(m);
      },
      result: (ctx) => ctx.done === 1 && !!(shared(ctx) && shared(ctx).won),
      // 37.5 bridge: the job's loot (the leader's game); the server caps and checks it
      missionLoot: (ctx) => { const S = ctx.data.S; return S && S.won ? S.loot : 0; },
      winText: "CLEAN GETAWAY",
      resultSummary: (ctx) => { const sh = shared(ctx); return sh ? `bag ${money(sh.got || 0)}` : ""; },
      onEnd(ctx) { tidy(ctx); },
      cleanup(ctx) { tidy(ctx); },
    }));
  }
  onActivityTick((dt, now, myDef, myPhase) => {
    const c = actCur();
    if (!c || !HOLDUP_DEFS.includes(myDef) || !c.ctx) return;
    const ctx = c.ctx, D = ctx.data, H = D.H;
    if (!H) return;
    if (myPhase === "count" || myPhase === "run") showBag(ctx, H);
    if (ctx.owner && myPhase === "run") hostTick(ctx, H, dt);
  });
  onActivityNetTick((dt) => {
    const c = actCur(), ctx = c && c.ctx;
    const mine = c && HOLDUP_DEFS.includes(c.def) && (c.phase === "count" || c.phase === "run") && ctx && !ctx.owner;
    if (!mine) { if (c && HOLDUP_DEFS.includes(c.def) && hostRigCount()) clearHostEnemies(); return; }
    const h = ctx.host();
    if (h && h.d && h.d.e) showHostEnemies(h.d.e, h.p);
    stepHostEnemies(dt);
  });
}
function showBag(ctx, H) {
  const sh = shared(ctx);
  if (!sh || !H.bag) return;
  H.bag.visible = !!ctx.data.in;
  H.bag.userData.bag.visible = !sh.got && sh.bag >= PACK1_STEP;
  H.bag.userData.mark.visible = !sh.got && (sh.ck === 1 || sh.ck === 4);
}
function tidy(ctx) {
  const D = ctx.data, H = D.H;
  if (D.in) goOut(ctx, H, true);
  if (D.sq) { endSquad(D.sq); D.sq = null; }
  clearHostEnemies();
  D.task = null;
  activate(H, false);
}
export const holdupPlace = (id) => place(id);
// for the checks
export const __test = { doorIn, clerkAt, tillAt, counterUse, doorOut, insideBox, solids, apply, buildInside };

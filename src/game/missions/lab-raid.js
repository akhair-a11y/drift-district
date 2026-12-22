// Online plan 38.3 (co-op R75): the gang boss's lab raids (PLAN.md "Missions": "drug-lab raid"; kept original: a
// rival crew's cook house / chem lab, "product" in crates, no real drug names). data/gangs.js LABS. Each is one real
// job from Dez Holloway (the gang boss), run as an activity of the same id at the door, so the 37.5 minigame bridge
// (missions/engine.js) reserves it, invites the crew by account name and pays once through the server when the run is
// won (loot = the crates the crew got clear with). Guests play both for fun: no pay and no API call.
//
//  1. E at the door takes you in. The inside is a box room built once, lazily, high above its own lot (like 38.1's
//     shop and bank, interior-kit.js makeRoom): nothing in the city changes.
//  2. The gunmen: 4 (the barn) or 6 (the warehouse), +1 per extra crew member, at their posts. Each watches a cone in
//     front of it: walk into one (or hurt one) and they all wake up, close in and shoot. Once the shooting starts the
//     neighbours hear it: stepping out after that brings 2 stars.
//  3. The product: crates on the cook tables, only once every gunman is down. E takes one (1 s, 6 kg, 24 kg a player:
//     four each; carrying slows you).
//  4. Out the door and away: a carrier 140 m from the door with no stars banks what they carry. Go back in for more.
//     Won once something is banked and nobody is inside or carrying, and the tables are empty or the leader calls it
//     (ENTER). Lost: time up, the leader down (the job is the leader's). A carrier who goes down loses what they carry.
//     Leaving mid-job fails it (no pay, no cooldown).
//
// Online: the leader's game owns the place (hostNet: what's taken, who carries what, banked, the alarm, the gunmen);
// friends send their actions as "mg" direct messages (lb: 1); each player moves themselves in and out, banks what they
// carry themselves (an action) and reports [inside, stars] as their extra.
import * as THREE from "three";
import { online, scene } from "../00-scene.js";
import { addCollider, lastCollider, nearColliders } from "../01-city-layout.js";
import { landHeightAt } from "../02-city-build.js";
import { car } from "../04-vehicles.js";
import { player, session } from "../05-player.js";
import { addStars, law } from "../11-wanted.js";
import { clearPolice, flash } from "../14-law-loop.js";
import { addTracer, muzzleFlash, pl } from "../18-combat-core.js";
import { netDirect } from "../23-online.js";
import { actCur, actFmt, onActivityNetTick, onActivityTick, registerActivity } from "../activity.js";
import { definePlace, place } from "../activity-places.js";
import { addDeck, DECKS } from "../decks.js";
import { M, glow, makeRoom, std } from "../interior-kit.js";
import { NEWMAP } from "../map-mode.js";
import { openDry } from "../mg-bounty.js";
import { clearHostEnemies, endSquad, hostRigCount, mgHurt, newSquad, playerTargets, showHostEnemies, spawnEnemy, squadNet, stepHostEnemies, tickSquad } from "../mg-npc.js";
import { WORLD } from "../world-net.js";
import { CARRY_KG, LAB, LABS } from "./data/gangs.js";
import { jobMarks, jobStep, xz, xzy } from "./job-steps.js";
import { DROP, adoptSquad, crewDown, dropKey, dropLoot, dropMarks, dropNear, hideDrops, hostCopy, showDrops, sweepCarried, yieldSquads } from "./crew-run.js";   // crew-mg: a crew job fails only when the whole crew is down; crew-mg2: the hand-over, dropped product

// tuning and the two rooms (local metres, the front wall +z; the checks read these)
//  tables: [cx, cz, w, d] (cook tables, solid), crates: [x, z] on the tables (in order: data LABS crates), props:
//  [cx, cz, w, d, h] (barrels, drums, pallets: solid), posts: [x, z, heading] for the gunmen (in order of who's there)
export const LR = {
  barn: { W: 12, D: 10, wallH: 3.8, door: [0, 4.4], col: "#c9e05a",
    tables: [[-3, -1.2, 3.4, 1.0], [3, -1.2, 3.4, 1.0]],
    crates: [[-4.1, -1.2], [-3, -1.2], [-1.9, -1.2], [1.9, -1.2], [3, -1.2], [4.1, -1.2]],
    props: [[-5.2, -4.1, 1.0, 1.0, 1.1], [5.2, -4.1, 1.0, 1.0, 1.1], [-5.2, 3.6, 0.8, 0.8, 1.0], [0, -4.3, 2.4, 0.8, 0.9]],
    posts: [[-4, 2.2, Math.PI], [4, 2.2, Math.PI], [-2, -3.4, 0], [2.5, -3.4, 0], [0, 0.8, Math.PI], [5, 0.6, -Math.PI / 2]] },
  warehouse: { W: 16, D: 12, wallH: 4.6, door: [0, 5.4], col: "#e0b45a",
    tables: [[-4.5, -1.5, 3.6, 1.0], [4.5, -1.5, 3.6, 1.0], [0, -4.2, 3.6, 1.0]],
    crates: [[-5.8, -1.5], [-4.9, -1.5], [-4.0, -1.5], [-3.1, -1.5], [3.1, -1.5], [4.0, -1.5], [4.9, -1.5], [5.8, -1.5], [-0.6, -4.2], [0.6, -4.2]],
    props: [[-7, -5, 1.2, 1.2, 1.2], [7, -5, 1.2, 1.2, 1.2], [-7, 4.4, 1.4, 1.0, 1.0], [7, 4.4, 1.4, 1.0, 1.0], [0, 2.2, 1.0, 1.0, 1.0]],
    posts: [[-5.5, 3.4, Math.PI], [5.5, 3.4, Math.PI], [-6.5, -3.4, Math.PI / 2], [6.5, -3.4, -Math.PI / 2], [-2.2, -2.8, Math.PI], [2.2, -2.8, Math.PI], [0, -5.4, 0], [-2.6, 1.2, Math.PI / 2]] },
  view: 11, cone: 1.0,           // a gunman sees a player this close, within this half-angle (rad) of where it faces
  shot: [0.85, 1.4], acc: 0.42, range: 16, dmg: 9, step: 1.5, keep: 4.5,
  slow: 0.45,                    // a full carry walks at 55%
  look: { skin: [0xf1c8a4, 0xe0ac7e, 0xc68642, 0x8d5524], top: [0x8a2f1f, 0x5a1d14], bot: [0x2b2d33, 0x1d1f26], hair: [0x1a1a1f, 0x2a1a12] },   // the Kestrels: rust red
};
const LT = (def) => LR[def.room];

// ---------------------------------------------------------------- the places on the built map
let places = null;   // [{ def, i, lot, ux, uz, h, door, start, origin, room }]
function lotOf(def, W0) {
  let best = null, bd = 3;
  for (const p of W0.parcels || []) {
    if (!def.kinds.includes(p.kind)) continue;
    const d = Math.hypot(p.x - def.near[0], p.z - def.near[1]);
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}
const solidAt = (x, z, pad) => nearColliders(x, z, pad + 1).some((c) => !c.off && c.h > 0.5 && !(c.y0 > 1.7) && x > c.x0 - pad && x < c.x1 + pad && z > c.z0 - pad && z < c.z1 + pad);
export function labPlaces() {
  if (places) return places;
  if (!NEWMAP || !WORLD.parcels) return [];
  places = [];
  LABS.forEach((def, i) => {
    const lot = lotOf(def, WORLD);
    if (!lot) return;
    const [fx, fz] = lot.face || [Math.cos(lot.ang), Math.sin(lot.ang)];
    let ang = Math.atan2(-fx, fz);
    const q4 = Math.round(ang / (Math.PI / 2)) * (Math.PI / 2);
    if (Math.abs(ang - q4) < 0.06) ang = q4;
    const ux = -Math.sin(ang), uz = Math.cos(ang);   // the front, in the world
    // the door: the first spot out from the lot's middle, past its front, that the building doesn't stand on
    let door = null;
    for (let out = lot.d / 2 - 1.7; out < lot.d / 2 + 5 && !door; out += 0.25) {
      const x = lot.x + ux * out, z = lot.z + uz * out;
      if (!solidAt(x, z, 0.35)) door = { x, z };
    }
    door = door || { x: lot.x + ux * (lot.d / 2 + 0.5), z: lot.z + uz * (lot.d / 2 + 0.5) };
    let start = null;
    for (let out = lot.d / 2 + LAB.startR + 1.4; out < lot.d / 2 + 18 && !start; out += 0.5)
      for (const side of [0, 1.5, -1.5, 3, -3, 4.5, -4.5, 6, -6]) {
        const x = lot.x + ux * out + uz * side, z = lot.z + uz * out - ux * side;
        if (openDry(x, z, 0.6)) { start = { x, z }; break; }
      }
    if (!start) start = { x: lot.x + ux * (lot.d / 2 + 4), z: lot.z + uz * (lot.d / 2 + 4) };
    places.push({ def, i, lot, ux, uz, h: Math.atan2(ux, uz), door, start,
      origin: { x: lot.x, y: LAB.skyY + i * LAB.skyStep, z: lot.z }, room: null });
  });
  return places;
}
export const labOf = (id) => labPlaces().find((H) => H.def.id === id) || null;

// local [lx, lz] (front wall +z) -> world { x, z }
const W = (H, lx, lz) => ({ x: H.origin.x + lx, z: H.origin.z + lz });
const doorIn = (H) => { const L = LT(H.def); return W(H, L.door[0], L.door[1]); };
const doorOut = (H) => ({ x: H.door.x + H.ux * 1.0, z: H.door.z + H.uz * 1.0 });
const insideBox = (H, x, y, z) => { const L = LT(H.def); return Math.abs(y - H.origin.y) < 2.5 && Math.abs(x - H.origin.x) < L.W / 2 + 0.5 && Math.abs(z - H.origin.z) < L.D / 2 + 0.5; };
// the crates: { x, z (world), use: { x, z } (where you stand: in front of the table), value, kg }
export function itemsOf(H) {
  if (H.items) return H.items;
  const L = LT(H.def), def = H.def;
  H.items = L.crates.slice(0, def.crates).map(([x, z]) => {
    const t = L.tables.find((b) => Math.abs(x - b[0]) <= b[2] / 2 && Math.abs(z - b[1]) <= b[3] / 2) || [x, z, 1, 1];
    return { ...W(H, x, z), use: W(H, x, t[1] + t[3] / 2 + 0.55), value: def.crate, kg: LAB.kg };
  });
  return H.items;
}
const totalOf = (H) => itemsOf(H).reduce((s, i) => s + i.value, 0);

// ---------------------------------------------------------------- the insides (built once, when the first run starts)
const MATS = {};
function mats() {
  if (MATS.wall) return MATS;
  Object.assign(MATS, {
    wall: std("lr-wall", { color: 0x7a7468, roughness: 0.95 }), floor: std("lr-floor", { color: 0x4f4a42, roughness: 0.9 }),
    ceil: std("lr-ceil", { color: 0x5e5a52, roughness: 0.95 }), wood: std("lr-wood", { color: 0x6a4e30, roughness: 0.85 }),
    steel: std("lr-steel", { color: 0x9aa2a8, metalness: 0.7, roughness: 0.35 }), drum: std("lr-drum", { color: 0x2f5a7a, roughness: 0.6, metalness: 0.3 }),
    crate: std("lr-crate", { color: 0xb08a52, roughness: 0.85 }), tarp: std("lr-tarp", { color: 0x2d4a3a, roughness: 0.95 }),
    dark: M.matteBlack(), glass: M.glass(), lamp: glow(0xfff0c8, 1.2), mark: glow(0xffd34d, 2.0), fume: glow(0x9fe8c8, 0.7),
  });
  return MATS;
}
// the solid boxes (local): [x0, z0, x1, z1, h, kind]
function solids(def) {
  const L = LT(def), hw = L.W / 2, hd = L.D / 2, th = 0.2, out = [
    [-hw, hd - th / 2, hw, hd + th / 2, L.wallH, "wall"], [-hw, -hd - th / 2, hw, -hd + th / 2, L.wallH, "wall"],
    [-hw - th / 2, -hd, -hw + th / 2, hd, L.wallH, "wall"], [hw - th / 2, -hd, hw + th / 2, hd, L.wallH, "wall"],
  ];
  for (const [x, z, w, d] of L.tables) out.push([x - w / 2, z - d / 2, x + w / 2, z + d / 2, 0.9, "table"]);
  for (const [x, z, w, d, h] of L.props) out.push([x - w / 2, z - d / 2, x + w / 2, z + d / 2, h, "prop"]);
  return out;
}
function buildInside(H) {
  if (H.room) { ensureDecks(H); return H.room; }
  const def = H.def, L = LT(def), m = mats(), Y = H.origin.y, ox = H.origin.x, oz = H.origin.z, hw = L.W / 2, hd = L.D / 2;
  const room = makeRoom("lab-" + def.id, { x0: ox - hw, x1: ox + hw, z0: oz - hd, z1: oz + hd });
  const wbox = (mat, b, y0, y1, tag) => room.box(mat, b[2] - b[0], y1 - y0, b[3] - b[1], ox + (b[0] + b[2]) / 2, (y0 + y1) / 2, oz + (b[1] + b[3]) / 2, 0, tag);
  room.box(m.floor, L.W + 0.4, 0.2, L.D + 0.4, ox, Y - 0.1, oz, 0, "floor");
  room.box(m.ceil, L.W + 0.4, 0.2, L.D + 0.4, ox, Y + L.wallH + 0.1, oz, 0, "ceiling");
  const sol = solids(def);
  let pi = 0;
  for (const b of sol) {
    const [, , , , h, kind] = b;
    if (kind === "wall") wbox(m.wall, b, Y, Y + h, "wall");
    else if (kind === "table") { wbox(m.steel, [b[0], b[1], b[2], b[3]], Y + h - 0.06, Y + h, "table-top"); wbox(m.dark, [b[0] + 0.1, b[1] + 0.1, b[2] - 0.1, b[3] - 0.1], Y, Y + h - 0.06, "table-legs"); }
    else wbox(pi++ % 2 ? m.wood : m.drum, b, Y, Y + h, "prop");
  }
  const dw = W(H, L.door[0], hd);
  room.box(m.wood, 1.4, 2.3, 0.08, dw.x, Y + 1.15, dw.z - 0.14, 0, "door");
  room.box(m.dark, 1.6, 0.08, 0.08, dw.x, Y + 2.34, dw.z - 0.14, 0, "frame");
  for (let x = -hw + 3; x < hw; x += 5) room.box(m.lamp, 0.6, 0.05, 0.6, ox + x, Y + L.wallH - 0.03, oz - 1, 0, "lamp");
  // the cook gear: glassware and burners along the tables, a sheet over the back wall's window, a vent
  for (const [x, z, w] of L.tables) {
    for (let k = -1; k <= 1; k += 2) room.box(m.glass, 0.25, 0.4, 0.25, ox + x + k * (w / 2 - 0.3), Y + 1.1, oz + z - 0.3, 0, "flask");
    room.box(m.fume, w - 0.6, 0.02, 0.1, ox + x, Y + 0.92, oz + z - 0.42, 0, "burner");
  }
  room.box(m.tarp, 3, 1.6, 0.04, ox, Y + 2.2, oz - hd + 0.13, 0, "sheet");
  room.box(m.steel, 1.2, 0.5, 1.2, ox + hw - 1.2, Y + L.wallH - 0.25, oz - hd + 1.2, 0, "vent");
  H.room = room.finish(scene);
  H.room.group.visible = false;
  // the parts that change during a run: the crates
  H.dyn = new THREE.Group();
  H.crateM = itemsOf(H).map((it) => { const c = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.45, 0.5), m.crate); c.position.set(it.x, Y + 0.9 + 0.23, it.z); H.dyn.add(c); return c; });
  H.mk = new THREE.Mesh(new THREE.OctahedronGeometry(0.12), m.mark);
  H.dyn.add(H.mk);
  H.dyn.visible = false;
  scene.add(H.dyn);
  H.cols = [];
  for (const b of sol) {
    addCollider(ox + b[0], ox + b[2], oz + b[1], oz + b[3], Y + b[4], Y + 0.001);
    if (lastCollider) H.cols.push(lastCollider);
  }
  for (const c of H.cols) c.off = true;
  ensureDecks(H);
  return H.room;
}
function ensureDecks(H) {
  if (H.floor && DECKS.includes(H.floor)) return;
  const L = LT(H.def), ox = H.origin.x, oz = H.origin.z, Y = H.origin.y, hw = L.W / 2 + 0.3, hd = L.D / 2 + 0.3;
  H.floor = addDeck(ox - hw, oz - hd, ox + hw, oz + hd, Y, Y);
  H.ceil = addDeck(ox - hw, oz - hd, ox + hw, oz + hd, Y + L.wallH + 0.3, Y + L.wallH + 0.3);
}
function activate(H, on) {
  if (!H || !H.room) return;
  H.room.group.visible = on;
  for (const c of H.cols) c.off = !on;
  if (H.dyn) H.dyn.visible = on;
  if (on) for (const c of H.crateM) c.visible = true;
}
function showState(H, sh) { if (H.crateM) H.crateM.forEach((c, i) => { c.visible = !(sh.tk || [])[i]; }); }

// ---------------------------------------------------------------- the run
const ownerId = () => { const c = actCur(); return c ? c.owner : null; };
function shared(ctx) {
  if (ctx.owner) return ctx.data.S || null;
  const h = ctx.host();
  return h && h.d && h.age < 6 ? h.d : null;
}
function act(ctx, H, a, i) {
  if (ctx.owner) return apply(ctx, H, { a, i }, ctx.me);
  const to = ownerId();
  if (to && online()) netDirect(to, { k: "mg", lb: 1, a, i });
  return true;
}
const carryOf = (S, who) => S.cy[who] || { v: 0, kg: 0 };
function wake(S) { if (!S.al) { S.al = 1; S.loud = 1; flash("THEY'VE SEEN YOU · THE KESTRELS ARE SHOOTING", "#ff6b5c", 2.2); } }
const livingGunmen = (D) => (D.sq ? D.sq.peds.filter((p) => !p.mgDead && p.hp > 0).length : 0);
// host: an action from me or a friend
export function apply(ctx, H, m, who) {
  const S = ctx.data.S;
  if (!S || S.won || S.lost) return false;
  const items = itemsOf(H);
  switch (m.a) {
    case "enter": S.entered = 1; return true;
    case "take": {   // a crate off a table: only once every gunman is down
      const i = m.i | 0, it = items[i];
      if (!it || S.tk[i] || S.left > 0) return false;
      const c = carryOf(S, who);
      if (c.kg + it.kg > CARRY_KG) return false;
      S.tk[i] = 1; S.cy[who] = { v: c.v + it.value, kg: c.kg + it.kg };
      return true;
    }
    case "bank": {   // a carrier got clear (far from the door, no stars)
      const c = S.cy[who];
      if (!c || !c.v) return false;
      S.dl += c.v; S.cy[who] = { v: 0, kg: 0 };
      flash(`PRODUCT AWAY · $${S.dl.toLocaleString("en-US")} SO FAR`, "#9fe870", 2);
      return true;
    }
    case "wrap": if (who === ctx.me) S.wrap = 1; return true;
    case "pick": {   // crew-mg2: what a crew member who's gone dropped (all of it, if I can carry it)
      const d = Array.isArray(S.dr) ? S.dr[m.i | 0] : null, c = carryOf(S, who);
      if (!d || c.kg + (d.kg || 0) > CARRY_KG) return false;
      S.cy[who] = { v: c.v + (d.v || 0), kg: c.kg + (d.kg || 0) };
      S.dr.splice(m.i | 0, 1);
      return true;
    }
  }
  return false;
}

// the gunmen: at their posts, each watching a cone; once woken they close in on whoever's inside and shoot
const _o = new THREE.Vector3(), _d = new THREE.Vector3();
const inSolid = (H, lx, lz, pad) => solids(H.def).some((b) => b[5] !== "wall" && lx > b[0] - pad && lx < b[2] + pad && lz > b[1] - pad && lz < b[3] + pad);
function gunStep(ctx, H, S0, p, dt, hit) {
  const Y = H.origin.y, S = ctx.data.S, L = LT(H.def);
  p.pos.y = Y;
  if (p.mgDead || !S) return 0;
  if (p.hp < p.mgHp0 - 0.5) wake(S);
  let tg = null, bd = 1e9;
  for (const t of S0.T || []) {
    if (!t.alive || !insideBox(H, t.x, t.y || 0, t.z)) continue;
    const d = Math.hypot(t.x - p.pos.x, t.z - p.pos.z);
    if (!S.al && d < LR.view) {   // asleep: does it see them?
      let a = Math.atan2(t.x - p.pos.x, t.z - p.pos.z) - p.heading;
      while (a > Math.PI) a -= Math.PI * 2;
      while (a < -Math.PI) a += Math.PI * 2;
      if (Math.abs(a) < LR.cone) wake(S);
    }
    if (d < bd) { bd = d; tg = t; }
  }
  if (!tg || !S.al) { p.mgAim = false; if (p.post && !S.al) { p.pos.x = p.post.x; p.pos.z = p.post.z; } return 0; }
  let dh = Math.atan2(tg.x - p.pos.x, tg.z - p.pos.z) - p.heading;
  while (dh > Math.PI) dh -= Math.PI * 2;
  while (dh < -Math.PI) dh += Math.PI * 2;
  p.heading += dh * Math.min(1, 8 * dt);
  p.mgAim = true;
  let spd = 0;
  if (bd > LR.keep) {   // close in, round the tables (a step that would go into one, or out of the room, isn't taken)
    const ux = (tg.x - p.pos.x) / bd, uz = (tg.z - p.pos.z) / bd, s = LR.step * dt;
    for (const [ax, az] of [[ux, uz], [ux, 0], [0, uz]]) {
      const nx = p.pos.x + ax * s, nz = p.pos.z + az * s, lx = nx - H.origin.x, lz = nz - H.origin.z;
      if (Math.abs(lx) > L.W / 2 - 0.5 || Math.abs(lz) > L.D / 2 - 0.5 || inSolid(H, lx, lz, 0.35) || (!ax && !az)) continue;
      p.pos.x = nx; p.pos.z = nz; spd = LR.step; break;
    }
  }
  p.mgCd = (p.mgCd || 0) - dt;
  if (p.mgCd <= 0 && Math.abs(dh) < 0.35 && bd < LR.range) {
    p.mgCd = LR.shot[0] + ctx.data.rng() * (LR.shot[1] - LR.shot[0]);
    p.mgFired = ((p.mgFired || 0) + 1) & 7; p.mgShots = (p.mgShots || 0) + 1;
    _o.set(p.pos.x + Math.sin(p.heading) * 0.5, Y + 1.4, p.pos.z + Math.cos(p.heading) * 0.5);
    _d.set(tg.x, Y + 1.2, tg.z);
    try { muzzleFlash(_o, false); addTracer(_o, _d, true); } catch { /* no effects headless */ }
    if (ctx.data.rng() < LR.acc - bd * 0.015) hit(tg);
  }
  return spd;
}
function gunSquad(ctx, H) {
  const sq = newSquad({ nav: {}, brains: new Map(), targets: () => playerTargets(ctx, !ctx.done), rivalStep: (S, p, dt, hit) => gunStep(ctx, H, S, p, dt, hit) });
  sq.frozen = false;
  return sq;
}
function spawnGunmen(ctx, H) {
  const D = ctx.data, L = LT(H.def), def = H.def;
  const n = Math.min(L.posts.length, def.maxGunmen, def.gunmen + Math.max(0, ctx.members.length - 1));
  D.sq = gunSquad(ctx, H);
  for (let i = 0; i < n; i++) {
    const [lx, lz, h] = L.posts[i], at = W(H, lx, lz);
    const p = spawnEnemy(D.sq, "gunman", at.x, at.z, { name: "Kestrel", h, look: LR.look });
    if (p) { p.pos.y = H.origin.y; p.post = at; p.mgAim = false; p.mgShots = 0; }
  }
  D.n0 = D.sq.peds.length;
}

// host: once a frame while the run is on
function hostTick(ctx, H, dt) {
  const D = ctx.data, S = D.S;
  if (!S || S.won || S.lost) return;
  if (D.sq) tickSquad(D.sq, dt);
  if (crewDown(ctx)) { S.lost = 1; S.st = "lost"; return; }   // crew-mg: the whole crew is down (not the leader alone)
  const was = S.left;
  S.left = livingGunmen(D);
  if (was > 0 && S.left === 0) flash("THE LAB IS CLEAR · TAKE THE PRODUCT", "#9fe870", 2.4);
  // (crew-mg2: a carrier gone or out for good drops what they carried where they were: any of the crew can pick it up)
  sweepCarried(ctx, (id) => !!(S.cy[id] && S.cy[id].v), (id, at, name) => {
    const c = S.cy[id];
    S.cy[id] = { v: 0, kg: 0 };
    dropLoot(S, at || { x: H.door.x, y: landHeightAt(H.door.x, H.door.z, 0.5), z: H.door.z }, { v: c.v, kg: c.kg });
    flash(`${name} IS DOWN · THEY DROPPED THE PRODUCT · PICK IT UP`, "#ffd34d", 2.2);
  });
  let inside = D.in ? 1 : 0;
  for (const q of ctx.peers()) {
    if (q.gone || q.done === 2) continue;
    const x = Array.isArray(q.extra) ? q.extra : null;
    if (x && x[0]) inside++;
  }
  const carried = Object.values(S.cy).reduce((s, c) => s + c.v, 0);
  const empty = S.tk.every(Boolean) && !(S.dr && S.dr.length);
  if (!S.entered) S.st = "door";
  else if (inside) S.st = S.left ? "fight" : "take";
  else if (carried) S.st = "away";
  else if (!S.dl) S.st = "door";
  else S.st = "banked";
  if (S.dl > 0 && !inside && !carried && (empty || S.wrap)) {
    S.won = 1; S.st = "won"; S.loot = Math.floor(Math.min(totalOf(H), S.dl) / H.def.crate) * H.def.crate;
    flash(`LAB SHUT DOWN · $${S.loot.toLocaleString("en-US")} OF PRODUCT`, "#9fe870", 2.6);
  }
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
  D.in = 1; D.stamped = 0;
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
  stamp(ctx);
}
// the shooting was heard: stars as each player steps out after it (once a trip)
function stamp(ctx) {
  const D = ctx.data, sh = shared(ctx);
  if (!sh || !sh.loud || D.in || D.stamped) return;
  D.stamped = 1;
  if ((law.stars | 0) < LAB.stars) addStars(LAB.stars - (law.stars | 0));
}

// ---------------------------------------------------------------- E and ENTER
const near = (a, r = LAB.near) => a && Math.hypot(player.pos.x - a.x, player.pos.z - a.z) < r;
function useTarget(ctx, H) {
  const D = ctx.data, sh = shared(ctx);
  if (!sh || sh.won || sh.lost || session.mode !== "foot") return null;
  const di0 = dropNear(sh.dr, player.pos.x, player.pos.y, player.pos.z);   // crew-mg2: what a crew member dropped
  if (di0 >= 0) {
    const d = sh.dr[di0], mine = carryOf(sh, ctx.me);
    if (mine.kg + (d.kg || 0) > CARRY_KG) return { kind: "full", sec: 0, x: d.x, z: d.z, text: `TOO HEAVY · YOU CARRY ${mine.kg} OF ${CARRY_KG} kg` };
    return { kind: "pick", i: di0, sec: DROP.sec, x: d.x, z: d.z, text: `PICK UP THE DROPPED PRODUCT ($${(d.v || 0).toLocaleString("en-US")})` };
  }
  if (!D.in) return near(H.door, 2.4) ? { kind: "in", sec: 0, ...H.door, text: "GO IN" } : null;
  const di = doorIn(H);
  if (near(di, 1.4)) return { kind: "out", sec: 0, ...di, text: "GO OUT" };
  const items = itemsOf(H), mine = carryOf(sh, ctx.me);
  let best = null, bd = 1.35;
  items.forEach((it, i) => {
    if ((sh.tk || [])[i]) return;
    const d = Math.hypot(player.pos.x - it.use.x, player.pos.z - it.use.z);
    if (d < bd) { bd = d; best = { it, i }; }
  });
  if (!best) return null;
  const { it, i } = best;
  if (sh.left > 0) return { kind: "busy", sec: 0, ...it.use, text: `CLEAR THE GUNMEN FIRST · ${sh.left} LEFT` };
  if (mine.kg + it.kg > CARRY_KG) return { kind: "full", sec: 0, ...it.use, text: `TOO HEAVY · YOU CARRY ${mine.kg} OF ${CARRY_KG} kg` };
  return { kind: "take", i, sec: LAB.grabSec, ...it.use, text: `TAKE A CRATE (${it.kg} kg, $${it.value.toLocaleString("en-US")})` };
}
function onUse(ctx, H) {
  const D = ctx.data;
  if (D.task) return true;
  const u = useTarget(ctx, H);
  if (!u) return false;
  if (u.kind === "full" || u.kind === "busy") { flash(u.text, "#ff6b5c", 1.6); return true; }
  if (!u.sec) { done(ctx, H, u); return true; }
  D.task = { ...u, t: 0 };
  return true;
}
function done(ctx, H, u) {
  if (u.kind === "in") goIn(ctx, H);
  else if (u.kind === "out") goOut(ctx, H);
  else act(ctx, H, u.kind, u.i);
}
function onEnter(ctx, H) {
  const sh = shared(ctx);
  if (!ctx.owner || !sh || !sh.dl || sh.won) return false;
  act(ctx, H, "wrap");
  flash("CALLING IT · EVERYONE OUT AND AWAY", "#ffd38a", 2);
  return true;
}

// ---------------------------------------------------------------- per frame, everyone
const bar = (v, col) => `<span style="display:inline-block;vertical-align:middle;width:64px;height:8px;background:#222;border:1px solid #555"><span style="display:block;height:100%;width:${Math.round(Math.max(0, Math.min(1, v)) * 100)}%;background:${col}"></span></span>`;
const money = (v) => "$" + Math.round(v).toLocaleString("en-US");
function step(dt, ctx, H) {
  const D = ctx.data, sh = shared(ctx);
  if (!sh) { if (!ctx.owner && ctx.t > 6) ctx.lose("HOST LEFT"); ctx.hud("waiting for the leader"); return; }
  if (sh.lost) { flash("THE RAID'S OFF", "#ff6b5c", 2.2); ctx.lose("RAID OFF"); return; }
  if (sh.won) { ctx.setScore(sh.loot); ctx.finish(sh.loot); return; }
  showState(H, sh);
  if (D.in && !insideBox(H, player.pos.x, player.pos.y, player.pos.z)) {   // respawned elsewhere, or out somehow
    if (player.pos.y > H.origin.y - 3) goOut(ctx, H); else { D.in = 0; D.task = null; }
  }
  if (D.in) { if (law.stars || law.heat || law.reports.length) { D.held = Math.max(D.held || 0, law.stars | 0); law.stars = 0; law.heat = 0; law.reports.length = 0; } }
  else stamp(ctx);
  const mine = carryOf(sh, ctx.me);
  if (mine.kg > 0 && session.mode === "foot") {   // carrying slows you (as the 37.3 houses)
    const f = 1 - LR.slow * (mine.kg / CARRY_KG), a = 1 - Math.exp(-10 * dt), k = Math.max(0, (1 - a / f) / (1 - a));
    player.vel.x *= k; player.vel.z *= k;
  }
  // away: far enough from the door with no stars banks what I carry
  const drv = session.mode === "drive", ep = drv ? car.pos : player.pos, far = Math.hypot(ep.x - H.door.x, ep.z - H.door.z);
  if (mine.v > 0 && !D.in && far >= LAB.clearR && !(law.stars | 0) && (D.bankT || 0) <= 0) { D.bankT = 1; D.stamped = 0; act(ctx, H, "bank"); }
  D.bankT = Math.max(0, (D.bankT || 0) - dt);
  if (D.task) {
    const T = D.task;
    if (!near(T, LAB.near + 0.6) || session.mode !== "foot" || !useTarget(ctx, H)) { D.task = null; flash("STOPPED", "#ffd38a", 1); }
    else { T.t += dt; if (T.t >= T.sec) { D.task = null; done(ctx, H, T); } }
  }
  if (H.mk) { const u = D.in && !D.task ? useTarget(ctx, H) : null; H.mk.visible = !!(u && u.kind === "take"); if (u) H.mk.position.set(u.x, H.origin.y + 1.9, u.z); }
  ctx.setExtra([D.in ? 1 : 0, law.stars | 0]);
  ctx.setScore((sh.dl || 0) + mine.v);
  lbTrack(ctx, H, sh, mine, far);   // 40.6
  showDrops(D, sh.dr);   // crew-mg2
  ctx.hud(hudLine(ctx, H, sh, mine, far));
}
// 40.6: the tracker: in, the gunmen (n/m down), the crates (n/m), out, get clear (no stars), then call it or go back in
function lbSteps(ctx, def) {
  const H = (ctx && ctx.data.H) || labOf(def.id);
  return [
    { id: "in", text: "Go into the lab", at: xz(H && H.door) },
    { id: "gunmen", text: "Take out the gunmen", kind: "kill" },
    { id: "crates", text: "Take the crates off the tables", at: ctx && H ? () => lbNext(ctx) : null, kind: "collect" },
    { id: "out", text: "Get out with the product", at: H ? () => xzy(doorIn(H), H.origin.y) : null, kind: "escape" },
    { id: "away", text: `Get ${LAB.clearR} m away, no stars`, kind: "escape" },
    { id: "call", text: "Go back for more, or call it (ENTER)", at: xz(H && H.door) },
  ];
}
function lbNext(ctx) {
  const D = ctx.data, H = D.H, sh = shared(ctx);
  if (!sh || !D.in) return xz(H.door);
  const mine = carryOf(sh, ctx.me);
  let best = null, bd = Infinity;
  itemsOf(H).forEach((it, i) => { if ((sh.tk || [])[i] || mine.kg + it.kg > CARRY_KG) return; const d = Math.hypot(it.use.x - player.pos.x, it.use.z - player.pos.z); if (d < bd) { bd = d; best = it.use; } });
  return xzy(best || doorIn(H), H.origin.y);
}
function lbTrack(ctx, H, sh, mine) {
  const D = ctx.data, items = itemsOf(H), took = (sh.tk || []).filter(Boolean).length;
  D.objN = Math.max(D.objN || 0, sh.left || 0, D.n0 || 0);   // (the gunmen at the start: the host knows, a friend sees the most)
  const fits = items.some((it, i) => !(sh.tk || [])[i] && mine.kg + it.kg <= CARRY_KG);
  let k, have = null, need = 0;
  if (!sh.entered) k = 0;
  else if (mine.v && !D.in) k = 4;
  else if (!D.in) k = sh.dl ? 5 : sh.left ? 0 : 2;
  else if (sh.left > 0) { k = 1; have = D.objN - sh.left; need = D.objN; }
  else if (fits) { k = 2; have = took; need = items.length; }
  else k = 3;
  jobStep(ctx, k, have, need);
  jobMarks(ctx, `${D.in ? 1 : 0}|${sh.left > 0 ? 1 : 0}|${(sh.tk || []).join("")}|${dropKey(sh.dr)}`, () => {
    const list = dropMarks(sh.dr, "Dropped product");
    if (!D.in || sh.left > 0) return list;
    items.forEach((it, i) => { if (!(sh.tk || [])[i]) list.push({ at: xzy(it, H.origin.y), kind: "pickup", label: "Crate" }); });
    return list;
  });
}
function hudLine(ctx, H, sh, mine, far) {
  const D = ctx.data, u = D.task ? null : useTarget(ctx, H), parts = [];
  if (D.task) parts.push(`<b>${D.task.text}</b> ${bar(D.task.t / D.task.sec, "#ffd34d")}`);
  else if (u) parts.push(`<b>E</b> — ${u.text}`);
  if (sh.st === "door") parts.push(sh.entered ? "go back in" : "the door: E to go in");
  if (D.in && sh.left > 0) parts.push(sh.al ? `<b style="color:#ff6b5c">${sh.left} GUNMEN LEFT</b>` : `${sh.left} gunmen inside · stay out of their sight or start shooting`);
  if (D.in && !sh.left) parts.push("the product: crates on the tables");
  if (mine.v && !D.in) parts.push(law.stars ? `<b style="color:#ffb347">LOSE YOUR STARS</b> · ${Math.round(far)} m from the lab` : `<b>GET CLEAR</b> · ${Math.round(Math.max(0, LAB.clearR - far))} m to go`);
  if (ctx.owner && sh.dl && !sh.won) parts.push("ENTER — call it (once everyone's out and nothing's carried)");
  const tl = ctx.left;
  return `away ${money(sh.dl || 0)}${mine.v ? ` · you carry ${money(mine.v)} (${mine.kg}/${CARRY_KG} kg)` : ""}${Number.isFinite(tl) ? ` · ${actFmt(Math.max(0, tl))} left` : ""}<br>${parts.join(" · ")}`;
}
// a raid needs a gun: a pistol with a couple of magazines if you have nothing (the activity puts your own back after)
function arm() {
  const iv = pl.inv.pistol;
  if (!iv) return;
  if (!iv.owned) { iv.owned = true; iv.mag = Math.max(iv.mag || 0, 12); iv.res = Math.max(iv.res || 0, 48); }
  else iv.res = Math.max(iv.res || 0, 36);
}

// ---------------------------------------------------------------- the activities (one per lab)
let registered = false;
export const LAB_DEFS = [];
export function registerLabs() {
  if (registered) return;
  registered = true;
  if (!NEWMAP) return;   // the old map (?map=old) has none of these lots
  for (const def of LABS) {
    const L = LT(def);
    definePlace({ id: def.id, name: def.name.toUpperCase(), r: LAB.startR, col: L.col,
      at: () => { const H = labOf(def.id); return H ? [H.start.x, H.start.z] : [def.near[0], def.near[1]]; },
      h: () => { const H = labOf(def.id); return H ? H.h : 0; } });
    LAB_DEFS.push(registerActivity({
      id: def.id, name: `LAB RAID: ${def.name}`.toUpperCase(), col: L.col, min: 1, max: 4, solo: true, needs: "foot",
      blurb: `Raid the Kestrels' ${def.name} for Dez Holloway.`,
      noPolice: false, noCheats: true, noWeapons: false, noPvp: true, restore: false,
      duration: LAB.maxTime - 60, scoreLabel: "PRODUCT", lowWins: false, trackDepartures: true,
      rules: () => [
        `Go in. ${def.gunmen} gunmen watch the room: walk into their sight, or shoot, and they all come for you.`,
        `Clear them, then take the crates off the tables (E): ${LAB.kg} kg each, ${CARRY_KG} kg a player.`,
        `Out the door and away: ${LAB.clearR} m from the lab with no stars banks what you carry. The shooting brings ${LAB.stars} stars.`,
        "The leader calls it with ENTER once something is banked, or it ends when the tables are empty.",
      ],
      canStart: () => (labOf(def.id) ? "" : "THIS PLACE ISN'T ON THIS MAP"),
      objectives: (ctx) => lbSteps(ctx, def),   // 40.6
      setup(ctx) {
        const H = labOf(def.id), D = ctx.data;
        buildInside(H);
        activate(H, true);
        arm();
        D.H = H; D.in = 0; D.task = null; D.held = 0; D.stamped = 0; D.bankT = 0;
        let seed = ctx.seed || 1;
        D.rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
        if (ctx.owner) D.S = { st: "door", entered: 0, tk: itemsOf(H).map(() => 0), cy: {}, dl: 0, al: 0, loud: 0, left: 0, wrap: 0, won: 0, lost: 0, loot: 0 };
        flash(def.name.toUpperCase(), L.col, 2);
      },
      onGo(ctx) { arm(); if (ctx.owner && ctx.data.S) { spawnGunmen(ctx, ctx.data.H); ctx.data.S.left = livingGunmen(ctx.data); } },
      step: (dt, ctx) => step(dt, ctx, ctx.data.H),
      onUse: (ctx) => onUse(ctx, ctx.data.H),
      onEnter: (ctx) => onEnter(ctx, ctx.data.H),
      hostNet(ctx) {
        const S = ctx.data.S;
        if (!S) return null;
        return { st: S.st, entered: S.entered, tk: S.tk, cy: S.cy, dl: S.dl, al: S.al, loud: S.loud, left: S.left, wrap: S.wrap, won: S.won, lost: S.lost, loot: S.loot,
          dr: S.dr || [], n0: ctx.data.n0 || 0, e: ctx.data.sq ? squadNet(ctx.data.sq) : [] };
      },
      // crew-mg2: the leader's game left the run: this game hosts the raid from the old host's last state (what's taken,
      // who carries what, what's away, the alarm); the Kestrels still standing stay where they stood (awake if it's loud).
      // What the old leader carried drops where they were (any of the crew picks it up).
      adoptHost(ctx, last) {
        const D = ctx.data, H = D.H, S = hostCopy(last, ["e", "n0"]);
        if (!S || !H) return;
        S.cy = S.cy && typeof S.cy === "object" ? S.cy : {}; S.dr = Array.isArray(S.dr) ? S.dr : []; S.wrap = S.wrap | 0;
        D.S = S;
        yieldSquads(D);
        D.sq = gunSquad(ctx, H);
        const L = LT(H.def);
        adoptSquad(D.sq, last.e, { extra: () => ({ name: "Kestrel", look: LR.look }),
          after: (p, row, i) => { p.pos.y = H.origin.y; const q = L.posts[i]; p.post = q ? W(H, q[0], q[1]) : { x: p.pos.x, z: p.pos.z }; p.mgAim = false; p.mgShots = 0; } });
        D.n0 = Math.max(Number(last.n0) || 0, D.sq.peds.length);
        S.left = livingGunmen(D);
      },
      yieldHost(ctx) { yieldSquads(ctx.data); },
      onDirect(m, ctx, from) {
        if (m.lb) { if (ctx.owner) apply(ctx, ctx.data.H, m, from); return; }
        if (m.k === "mg") mgHurt(m);
      },
      result: (ctx) => ctx.done === 1 && !!(shared(ctx) && shared(ctx).won),
      // 37.5 bridge: the job's loot (the leader's game); the server caps and checks it
      missionLoot: (ctx) => { const S = ctx.data.S; return S && S.won ? S.loot : 0; },
      winText: "LAB SHUT DOWN",
      resultSummary: (ctx) => { const sh = shared(ctx); return sh ? `got away with ${money(sh.dl || 0)}` : ""; },
      onEnd(ctx) { tidy(ctx); },
      cleanup(ctx) { tidy(ctx); },
    }));
  }
  onActivityTick((dt, now, myDef, myPhase) => {
    const c = actCur();
    if (!c || !LAB_DEFS.includes(myDef) || !c.ctx) return;
    const ctx = c.ctx, H = ctx.data.H;
    if (H && ctx.owner && myPhase === "run") hostTick(ctx, H, dt);
  });
  onActivityNetTick((dt) => {
    const c = actCur(), ctx = c && c.ctx;
    const mine = c && LAB_DEFS.includes(c.def) && (c.phase === "count" || c.phase === "run") && ctx && !ctx.owner;
    if (!mine) { if (c && LAB_DEFS.includes(c.def) && hostRigCount()) clearHostEnemies(); return; }
    const h = ctx.host();
    if (h && h.d && h.d.e) showHostEnemies(h.d.e, h.p);
    stepHostEnemies(dt);
  });
}
function tidy(ctx) {
  const D = ctx.data, H = D.H;
  hideDrops(D);
  if (D.in) goOut(ctx, H, true);
  if (D.sq) { endSquad(D.sq); D.sq = null; }
  clearHostEnemies();
  D.task = null;
  activate(H, false);
  if (H && H.dyn) H.dyn.visible = false;
}
export const labPlace = (id) => place(id);
// for the checks
export const __test = { doorIn, doorOut, insideBox, solids, apply, buildInside, itemsOf, totalOf, W, inSolid };

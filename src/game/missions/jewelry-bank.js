// Online plan 38.1 (co-op R64): the jewelry shop and the bank branch (PLAN.md "Missions"; data/robberies-2.js JEWEL,
// BANK). Each is one real job from the fixer, run as an activity of the same id at the door, so the 37.5 minigame
// bridge (missions/engine.js) reserves it, invites the crew by account name and pays once through the server when the
// run is won (loot = the cash the crew got to the getaway spot). Guests play both for fun: no pay and no API call.
//
// Both (crew 1-4):
//  1. E at the door takes you in. The inside is a box room built once, lazily, high above its own lot (like the 37.4
//     holdup stores, interior-kit.js makeRoom): nothing in the city changes.
//  2. The alarm: the police get there `police` seconds after it goes (45 s at the shop, 75 s at the bank). Step out
//     before that: 2 stars. After: 3, and the shop's shutters are down (nothing more to take).
//  3. Out the door with what you carry, to the getaway spot (the GPS shows it): reaching it banks what you carry and the
//     driver loses the cops for you. Go back in for more if there's time. Won once something is banked and nobody is
//     inside or carrying, when the place is empty, the police are there, or the leader calls it (ENTER).
//  Lost: time up, the leader down (wasted / busted: the job is the leader's). A carrier who goes down loses what they
//  carry. Leaving mid-job fails it (no pay, no cooldown).
//
// The jewelry shop: ten display cases; E by one smashes it (1.2 s) and you take what's in it (the first one sets the
//   alarm off). Light: rings and watches.
// The bank branch: the tellers' three drawers (E, 2 s, behind the counter: the alarm), the manager's desk (E, 3 s:
//   the vault keycard, quietly), the vault door (E at the reader with the card, 3 s, quiet; or E at the door to drill
//   it, 25 s, loud) and the vault's four bags (10 kg each, 24 kg a player; carrying slows you; taking one sets the
//   alarm off). Two guards (+1 per extra crew member, at most 4) stand by; once the alarm goes (or one of them is hurt)
//   they shoot.
//
// Online: the leader's game owns the place (hostNet: what's taken, who carries what, the alarm, the police timer, the
// vault, the guards); friends send their actions as "mg" direct messages (jb: 1); each player moves themselves in and
// out and reports [inside, stars] as their extra.
import * as THREE from "three";
import { online, scene } from "../00-scene.js";
import { addCollider, lastCollider, nearColliders } from "../01-city-layout.js";
import { landHeightAt } from "../02-city-build.js";
import { car } from "../04-vehicles.js";
import { player, session } from "../05-player.js";
import { addStars, law } from "../11-wanted.js";
import { clearPolice, flash } from "../14-law-loop.js";
import { addTracer, muzzleFlash } from "../18-combat-core.js";
import { netDirect } from "../23-online.js";
import { actCur, actFmt, onActivityNetTick, onActivityTick, registerActivity } from "../activity.js";
import { definePlace, place } from "../activity-places.js";
import { addDeck, DECKS } from "../decks.js";
import { M, glow, makeRoom, std } from "../interior-kit.js";
import { NEWMAP } from "../map-mode.js";
import { openDry } from "../mg-bounty.js";
import { clearHostEnemies, endSquad, hostRigCount, mgHurt, newSquad, playerTargets, showHostEnemies, spawnEnemy, squadNet, stepHostEnemies, tickSquad } from "../mg-npc.js";
import { nearestRoad } from "../road-net.js";
import { WORLD } from "../world-net.js";
import { BANK, CARRY_KG, JEWEL, SHOP, SHOPS } from "./data/robberies-2.js";
import { jobMarks, jobStep, xz, xzy } from "./job-steps.js";
import { DROP, adoptSquad, crewDown, dropKey, dropLoot, dropMarks, dropNear, hideDrops, hostCopy, showDrops, sweepCarried, yieldSquads } from "./crew-run.js";   // crew-mg: a crew job fails only when the whole crew is down; crew-mg2: the hand-over, dropped loot

// tuning (the checks read these)
export const JB = {
  jewel: { W: 12, D: 9, wallH: 3.2, door: [0, 3.9], col: "#e05aa8", caseW: 1.5, caseD: 0.7, caseH: 1.0 },
  bank: { W: 18, D: 14, wallH: 3.6, door: [0, 6.4], col: "#7fb2ff",
    counter: [-5, -0.4, 5, 0.4], vaultX: [-9, -3.4], vaultZ: [-7, -2.5], gate: [-6.0, -4.6], reader: [-3.9, -1.7], drill: [-5.3, -1.7],
    desk: [4.5, -5.5, 7.5, -4.5], drawer: [6, -3.8], posts: [[-7, 3], [7, 3], [-7, -1.2], [7.6, -2]] },
  shot: [0.9, 1.4], acc: 0.45, range: 14, stars: [2, 3], slow: 0.45,
};
const kindOf = (def) => (def === BANK ? "bank" : "jewel");
const LT = (def) => JB[kindOf(def)];
const stepOf = (def) => def.step;
const rStep = (def, v) => Math.floor(v / stepOf(def)) * stepOf(def);

// ---------------------------------------------------------------- the places on the built map
let places = null;   // [{ def, i, lot, ux, uz, h, door, start, escape, origin, room }]
function lotOf(def, WORLD) {
  let best = null, bd = 3;
  for (const p of WORLD.parcels || []) {
    if (!def.kinds.includes(p.kind)) continue;
    const d = Math.hypot(p.x - def.near[0], p.z - def.near[1]);
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}
const solidAt = (x, z, pad) => nearColliders(x, z, pad + 1).some((c) => !c.off && c.h > 0.5 && !(c.y0 > 1.7) && x > c.x0 - pad && x < c.x1 + pad && z > c.z0 - pad && z < c.z1 + pad);
// the getaway spot: open dry ground near `escape`, a few metres off a road
function escapeSpot(def) {
  for (let r = 0; r < 50; r += 2)
    for (let a = 0; a < 6.28; a += 0.4) {
      const x = def.escape[0] + Math.cos(a) * r, z = def.escape[1] + Math.sin(a) * r;
      const q = nearestRoad(x, z, 30);
      if (openDry(x, z, 2.5) && q && q.d < 14) return { x, z };
    }
  return { x: def.escape[0], z: def.escape[1] };
}
export function shopPlaces() {
  if (places) return places;
  if (!NEWMAP || !WORLD.parcels) return [];
  places = [];
  SHOPS.forEach((def, i) => {
    const lot = lotOf(def, WORLD);
    if (!lot) return;
    const [fx, fz] = lot.face || [Math.cos(lot.ang), Math.sin(lot.ang)];
    let ang = Math.atan2(-fx, fz);
    const q4 = Math.round(ang / (Math.PI / 2)) * (Math.PI / 2);
    if (Math.abs(ang - q4) < 0.06) ang = q4;
    const ux = -Math.sin(ang), uz = Math.cos(ang);   // the front, in the world
    // the door: the first spot out from the lot's middle, past its front, that the building doesn't stand on
    let door = null;
    for (let out = lot.d / 2 - 1.7; out < lot.d / 2 + 4 && !door; out += 0.25) {
      const x = lot.x + ux * out, z = lot.z + uz * out;
      if (!solidAt(x, z, 0.35)) door = { x, z };
    }
    door = door || { x: lot.x + ux * (lot.d / 2 + 0.5), z: lot.z + uz * (lot.d / 2 + 0.5) };
    let start = null;
    for (let out = lot.d / 2 + SHOP.startR + 1.4; out < lot.d / 2 + 16 && !start; out += 0.5)
      for (const side of [0, 1.5, -1.5, 3, -3, 4.5, -4.5]) {
        const x = lot.x + ux * out + uz * side, z = lot.z + uz * out - ux * side;
        if (openDry(x, z, 0.6)) { start = { x, z }; break; }
      }
    if (!start) start = { x: lot.x + ux * (lot.d / 2 + 4), z: lot.z + uz * (lot.d / 2 + 4) };
    places.push({ def, i, lot, ux, uz, h: Math.atan2(ux, uz), door, start, escape: escapeSpot(def),
      origin: { x: lot.x, y: SHOP.skyY + i * SHOP.skyStep, z: lot.z }, room: null });
  });
  return places;
}
export const shopOf = (id) => shopPlaces().find((H) => H.def.id === id) || null;

// local [lx, lz] (front wall +z) -> world { x, z }
const W = (H, lx, lz) => ({ x: H.origin.x + lx, z: H.origin.z + lz });
const doorIn = (H) => { const L = LT(H.def); return W(H, L.door[0], L.door[1]); };
const doorOut = (H) => ({ x: H.door.x + H.ux * 1.0, z: H.door.z + H.uz * 1.0 });
const insideBox = (H, x, y, z) => { const L = LT(H.def); return Math.abs(y - H.origin.y) < 2.5 && Math.abs(x - H.origin.x) < L.W / 2 + 0.5 && Math.abs(z - H.origin.z) < L.D / 2 + 0.5; };
// the things to take: { kind: case | teller | bag, x, z (world), use: { x, z } (where you stand), value, kg }
export function itemsOf(H) {
  if (H.items) return H.items;
  const def = H.def;
  if (def === JEWEL) H.items = JEWEL.cases.map((c) => ({ kind: "case", ...W(H, c.x, c.z), use: W(H, c.x, c.z), value: c.value, kg: c.kg }));
  else H.items = [
    ...BANK.tellers.map((c) => ({ kind: "teller", ...W(H, c.x, c.z), use: W(H, c.x, 1.0), value: c.value, kg: c.kg })),
    ...BANK.vault.map((c) => ({ kind: "bag", ...W(H, c.x, c.z), use: W(H, c.x, c.z), value: c.value, kg: c.kg })),
  ];
  return H.items;
}
const totalOf = (H) => itemsOf(H).reduce((s, i) => s + i.value, 0);

// ---------------------------------------------------------------- the insides (built once, when the first run starts)
const MATS = {};
function mats() {
  if (MATS.wall) return MATS;
  Object.assign(MATS, {
    wall: std("jb-wall", { color: 0xe9e4da, roughness: 0.8 }), floor: std("jb-floor", { color: 0x9c9488, roughness: 0.45 }),
    ceil: std("jb-ceil", { color: 0xf4f2ee, roughness: 0.9 }), wood: std("jb-wood", { color: 0x5a3a26, roughness: 0.6 }),
    stone: std("jb-stone", { color: 0xc9c3b6, roughness: 0.5 }), steel: std("jb-steel", { color: 0x8e979e, metalness: 0.8, roughness: 0.3 }),
    velvet: std("jb-velvet", { color: 0x3a1430, roughness: 0.9 }), gold: std("jb-gold", { color: 0xd9b24a, metalness: 0.9, roughness: 0.25 }),
    dark: M.matteBlack(), glass: M.glass(), lamp: glow(0xf6f2e4, 1.4), mark: glow(0xffd34d, 2.0), cash: std("jb-cash", { color: 0x2b2f26, roughness: 0.9 }),
  });
  return MATS;
}
// the solid boxes (local): [x0, z0, x1, z1, h, kind]
function solids(def) {
  const L = LT(def), hw = L.W / 2, hd = L.D / 2, th = 0.2;
  const out = [
    [-hw, hd - th / 2, hw, hd + th / 2, L.wallH, "wall"], [-hw, -hd - th / 2, hw, -hd + th / 2, L.wallH, "wall"],
    [-hw - th / 2, -hd, -hw + th / 2, hd, L.wallH, "wall"], [hw - th / 2, -hd, hw + th / 2, hd, L.wallH, "wall"],
  ];
  if (def === JEWEL) for (const c of JEWEL.cases) out.push([c.x - L.caseW / 2, c.z - L.caseD / 2, c.x + L.caseW / 2, c.z + L.caseD / 2, L.caseH, "case"]);
  else {
    const B = JB.bank, [vx0, vx1] = B.vaultX, [vz0, vz1] = B.vaultZ, [g0, g1] = B.gate;
    out.push([B.counter[0], B.counter[1], B.counter[2], B.counter[3], 1.1, "counter"]);
    out.push([vx0, vz1 - 0.15, g0, vz1 + 0.15, L.wallH, "vwall"], [g1, vz1 - 0.15, vx1, vz1 + 0.15, L.wallH, "vwall"]);
    out.push([vx1 - 0.15, vz0, vx1 + 0.15, vz1, L.wallH, "vwall"]);
    out.push([g0, vz1 - 0.15, g1, vz1 + 0.15, L.wallH, "vdoor"]);
    out.push([B.desk[0], B.desk[1], B.desk[2], B.desk[3], 0.8, "desk"]);
  }
  return out;
}
function buildInside(H) {
  if (H.room) { ensureDecks(H); return H.room; }
  const def = H.def, L = LT(def), m = mats(), Y = H.origin.y, ox = H.origin.x, oz = H.origin.z, hw = L.W / 2, hd = L.D / 2;
  const room = makeRoom("rob2-" + def.id, { x0: ox - hw, x1: ox + hw, z0: oz - hd, z1: oz + hd });
  const wbox = (mat, b, y0, y1, tag) => room.box(mat, b[2] - b[0], y1 - y0, b[3] - b[1], ox + (b[0] + b[2]) / 2, (y0 + y1) / 2, oz + (b[1] + b[3]) / 2, 0, tag);
  room.box(m.floor, L.W + 0.4, 0.2, L.D + 0.4, ox, Y - 0.1, oz, 0, "floor");
  room.box(m.ceil, L.W + 0.4, 0.2, L.D + 0.4, ox, Y + L.wallH + 0.1, oz, 0, "ceiling");
  H.vdoor = null;
  const sol = solids(def);
  for (const b of sol) {
    const [, , , , h, kind] = b;
    if (kind === "wall") wbox(m.wall, b, Y, Y + h, "wall");
    else if (kind === "vwall") wbox(m.stone, b, Y, Y + h, "vault-wall");
    else if (kind === "case") wbox(m.wood, b, Y, Y + h - 0.25, "case");
    else if (kind === "counter") { wbox(m.wood, b, Y, Y + h, "counter"); wbox(m.glass, [b[0], b[1] + 0.25, b[2], b[1] + 0.3], Y + h, Y + h + 0.9, "counter-glass"); }
    else if (kind === "desk") wbox(m.wood, b, Y, Y + h, "desk");
  }
  const dw = W(H, L.door[0], hd);
  room.box(m.glass, 1.4, 2.3, 0.06, dw.x, Y + 1.15, dw.z - 0.14, 0, "door");
  room.box(m.dark, 1.6, 0.08, 0.08, dw.x, Y + 2.34, dw.z - 0.14, 0, "frame");
  for (let x = -hw + 3; x < hw; x += 6) for (let z = -hd + 2.5; z < hd; z += 4.5) room.box(m.lamp, 0.8, 0.05, 0.8, ox + x, Y + L.wallH - 0.03, oz + z, 0, "lamp");
  if (def === BANK) {
    const B = JB.bank;
    for (const t of BANK.tellers) room.box(m.dark, 0.5, 0.3, 0.4, ox + t.x, Y + 1.25, oz + t.z + 0.6, 0, "till");
    const r = W(H, B.reader[0], B.reader[1] - 0.6);
    room.box(m.dark, 0.18, 0.28, 0.06, r.x, Y + 1.3, oz + JB.bank.vaultZ[1] + 0.18, 0, "reader");
    room.box(m.velvet, 3.2, 0.02, 1.8, ox - 6.2 + 0.8, Y + 0.01, oz + 4.5, 0, "rug");
  } else {
    room.box(m.velvet, 6, 0.02, 2.2, ox, Y + 0.01, oz + 2.8, 0, "rug");
    room.box(m.wood, 6, 1.0, 0.6, ox, Y + 0.5, oz - hd + 0.5, 0, "back-counter");
  }
  H.room = room.finish(scene);
  H.room.group.visible = false;
  // the parts that change during a run: the case tops (glass, then smashed), the vault door, the vault bags
  H.dyn = new THREE.Group();
  H.tops = []; H.bagM = [];
  if (def === JEWEL) for (const c of JEWEL.cases) {
    const g = new THREE.Group();
    const glass = new THREE.Mesh(new THREE.BoxGeometry(L.caseW - 0.06, 0.25, L.caseD - 0.06), m.glass);
    glass.position.set(ox + c.x, Y + L.caseH - 0.12, oz + c.z);
    const gems = new THREE.Mesh(new THREE.BoxGeometry(L.caseW - 0.3, 0.05, L.caseD - 0.3), m.gold);
    gems.position.set(ox + c.x, Y + L.caseH - 0.22, oz + c.z);
    g.add(glass); g.add(gems); H.dyn.add(g); H.tops.push({ glass, gems });
  }
  else {
    const B = JB.bank, [g0, g1] = B.gate;
    H.vdoor = new THREE.Mesh(new THREE.BoxGeometry(g1 - g0, L.wallH - 0.4, 0.3), m.steel);
    H.vdoor.position.set(ox + (g0 + g1) / 2, Y + (L.wallH - 0.4) / 2, oz + B.vaultZ[1]);
    H.dyn.add(H.vdoor);
    for (const c of BANK.vault) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.45, 0.45), m.cash); b.position.set(ox + c.x, Y + 0.23, oz + c.z); H.dyn.add(b); H.bagM.push(b); }
  }
  H.mk = new THREE.Mesh(new THREE.OctahedronGeometry(0.12), m.mark);
  H.dyn.add(H.mk);
  H.dyn.visible = false;
  scene.add(H.dyn);
  H.cols = []; H.vcol = null;
  for (const b of sol) {
    addCollider(ox + b[0], ox + b[2], oz + b[1], oz + b[3], Y + b[4], Y + 0.001);
    if (lastCollider) { H.cols.push(lastCollider); if (b[5] === "vdoor") H.vcol = lastCollider; }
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
  if (on) { for (const t of H.tops) { t.glass.visible = true; t.gems.visible = true; } for (const b of H.bagM) b.visible = true; if (H.vdoor) H.vdoor.visible = true; }
}
// show what's been taken and the vault (everyone, from the shared state)
function showState(H, sh) {
  if (!H.dyn) return;
  const tk = sh.tk || [];
  if (H.def === JEWEL) H.tops.forEach((t, i) => { t.glass.visible = !tk[i]; t.gems.visible = !tk[i]; });
  else {
    H.bagM.forEach((b, i) => { b.visible = !tk[BANK.tellers.length + i]; });
    if (H.vdoor) H.vdoor.visible = !sh.vault;
    if (H.vcol) H.vcol.off = !!sh.vault || !H.room.group.visible;
  }
}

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
  if (to && online()) netDirect(to, { k: "mg", jb: 1, a, i });
  return true;
}
const carryOf = (S, who) => S.cy[who] || { v: 0, kg: 0 };
function alarm(S, def) { if (!S.al) { S.al = 1; S.pt = def.police; flash(`ALARM · THE POLICE ARE ${def.police} s OUT`, "#ff6b5c", 2.2); } }
// host: an action from me or a friend
export function apply(ctx, H, m, who) {
  const S = ctx.data.S, def = H.def;
  if (!S || S.won || S.lost) return false;
  const items = itemsOf(H);
  switch (m.a) {
    case "enter": S.entered = 1; return true;
    case "take": {   // a case smashed, a drawer emptied, a bag taken
      const i = m.i | 0, it = items[i];
      if (!it || S.tk[i] || S.here) return false;
      if (it.kind === "bag" && !S.vault) return false;
      const c = carryOf(S, who);
      if (c.kg + it.kg > CARRY_KG) return false;
      S.tk[i] = 1; S.cy[who] = { v: c.v + it.value, kg: c.kg + it.kg };
      alarm(S, def);
      return true;
    }
    case "card": if (def !== BANK || S.card) return false; S.card = 1; flash("THE VAULT KEYCARD", "#9fe870", 1.8); return true;
    case "noise": if (def === BANK && !S.vault) alarm(S, def); return true;   // the drill started
    case "vault":   // the vault door opens (the card at the reader, or the drill done)
      if (def !== BANK || S.vault || (m.i === 1 && !S.card)) return false;
      S.vault = 1; flash("THE VAULT IS OPEN", "#9fe870", 2); return true;
    case "bank": {   // a carrier made the getaway spot
      const c = S.cy[who];
      if (!c || !c.v) return false;
      S.dl += c.v; S.cy[who] = { v: 0, kg: 0 };
      flash(`BANKED · $${S.dl.toLocaleString("en-US")} SO FAR`, "#9fe870", 2);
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

// the guards (the bank): stand at their posts; once the alarm goes they turn on whoever's inside and shoot
const _o = new THREE.Vector3(), _d = new THREE.Vector3();
function guardStep(ctx, H, S0, p, dt, hit) {
  const Y = H.origin.y, S = ctx.data.S;
  p.pos.y = Y;
  if (p.mgDead || !S) return 0;
  if (p.post) { p.pos.x = p.post.x; p.pos.z = p.post.z; }
  if (p.hp < p.mgHp0 - 0.5 && !S.al) alarm(S, H.def);
  let tg = null, bd = 1e9;
  for (const t of S0.T || []) {
    if (!t.alive || !insideBox(H, t.x, t.y || 0, t.z)) continue;
    const d = Math.hypot(t.x - p.pos.x, t.z - p.pos.z);
    if (d < bd) { bd = d; tg = t; }
  }
  if (!tg || !S.al) { p.mgAim = false; return 0; }
  let dh = Math.atan2(tg.x - p.pos.x, tg.z - p.pos.z) - p.heading;
  while (dh > Math.PI) dh -= Math.PI * 2;
  while (dh < -Math.PI) dh += Math.PI * 2;
  p.heading += dh * Math.min(1, 8 * dt);
  p.mgAim = true;
  p.mgCd = (p.mgCd || 0) - dt;
  if (p.mgCd <= 0 && Math.abs(dh) < 0.35 && bd < JB.range) {
    p.mgCd = JB.shot[0] + ctx.data.rng() * (JB.shot[1] - JB.shot[0]);
    p.mgFired = (p.mgFired || 0) + 1;
    _o.set(p.pos.x + Math.sin(p.heading) * 0.5, Y + 1.4, p.pos.z + Math.cos(p.heading) * 0.5);
    _d.set(tg.x, Y + 1.2, tg.z);
    try { muzzleFlash(_o, false); addTracer(_o, _d, true); } catch { /* no effects headless */ }
    if (ctx.data.rng() < JB.acc - bd * 0.02) hit(tg);
  }
  return 0;
}
const GUARD_LOOK = { skin: [0xf1c8a4, 0xc68642, 0x8d5524], top: [0x2d3a52], bot: [0x22252c], hair: [0x1a1a1f] };
function guardSquad(ctx, H) {
  const sq = newSquad({ nav: {}, brains: new Map(), targets: () => playerTargets(ctx, !ctx.done), rivalStep: (S, p, dt, hit) => guardStep(ctx, H, S, p, dt, hit) });
  sq.frozen = false;
  return sq;
}
function spawnGuards(ctx, H) {
  const D = ctx.data, n = H.def === BANK ? Math.min(JB.bank.posts.length, BANK.guards + Math.max(0, ctx.members.length - 1)) : 0;
  if (!n) return;
  D.sq = guardSquad(ctx, H);
  for (let i = 0; i < n; i++) {
    const at = W(H, JB.bank.posts[i][0], JB.bank.posts[i][1]);
    const p = spawnEnemy(D.sq, "gunman", at.x, at.z, { name: "bank guard", h: Math.PI, look: GUARD_LOOK });
    if (p) { p.pos.y = H.origin.y; p.post = at; p.mgAim = false; }
  }
}

// host: once a frame while the run is on
function hostTick(ctx, H, dt) {
  const D = ctx.data, S = D.S, def = H.def;
  if (!S || S.won || S.lost) return;
  if (D.sq) tickSquad(D.sq, dt);
  if (crewDown(ctx)) { S.lost = 1; S.st = "lost"; return; }   // crew-mg: the whole crew is down (not the leader alone)
  if (S.al && !S.here) { S.pt = Math.max(0, S.pt - dt); if (S.pt === 0) { S.here = 1; flash(def === JEWEL ? "THE POLICE ARE HERE · THE SHUTTERS ARE DOWN" : "THE POLICE ARE HERE", "#ff6b5c", 2.4); } }
  // (crew-mg2: a carrier gone or out for good drops what they carried where they were: any of the crew can pick it up)
  sweepCarried(ctx, (id) => !!(S.cy[id] && S.cy[id].v), (id, at, name) => {
    const c = S.cy[id];
    S.cy[id] = { v: 0, kg: 0 };
    dropLoot(S, at || { x: H.door.x, y: landHeightAt(H.door.x, H.door.z, 0.5), z: H.door.z }, { v: c.v, kg: c.kg });
    flash(`${name} IS DOWN · THEY DROPPED ${money(c.v)} · PICK IT UP`, "#ffd34d", 2.2);
  });
  let inside = D.in ? 1 : 0;
  for (const q of ctx.peers()) {
    if (q.gone || q.done === 2) continue;
    const x = Array.isArray(q.extra) ? q.extra : null;
    if (x && x[0]) inside++;
  }
  const carried = Object.values(S.cy).reduce((s, c) => s + c.v, 0);
  const empty = S.tk.every(Boolean) && !(S.dr && S.dr.length);
  if (!S.entered) S.st = "case";
  else if (inside) S.st = "in";
  else if (carried) S.st = "escape";
  else if (!S.dl) S.st = "case";
  else S.st = "banked";
  if (S.dl > 0 && !inside && !carried && (empty || S.here || S.wrap)) {
    S.won = 1; S.st = "won"; S.loot = rStep(def, Math.min(totalOf(H), S.dl));
    flash(`CLEAN GETAWAY · $${S.loot.toLocaleString("en-US")}`, "#9fe870", 2.6);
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
// the alarm's stars as each player steps out (more once the police are there)
function stamp(ctx) {
  const D = ctx.data, sh = shared(ctx);
  if (!sh || !sh.al || D.in) return;
  const want = sh.here ? JB.stars[1] : JB.stars[0];
  if ((D.stamped || 0) >= want) return;
  D.stamped = want;
  if ((law.stars | 0) < want) addStars(want - (law.stars | 0));
}

// ---------------------------------------------------------------- E and ENTER
const near = (a, r = SHOP.near) => a && Math.hypot(player.pos.x - a.x, player.pos.z - a.z) < r;
function useTarget(ctx, H) {
  const D = ctx.data, sh = shared(ctx), def = H.def;
  if (!sh || sh.won || sh.lost || session.mode !== "foot") return null;
  const di0 = dropNear(sh.dr, player.pos.x, player.pos.y, player.pos.z);   // crew-mg2: what a crew member dropped
  if (di0 >= 0) {
    const d = sh.dr[di0], mine = carryOf(sh, ctx.me);
    if (mine.kg + (d.kg || 0) > CARRY_KG) return { kind: "full", sec: 0, x: d.x, z: d.z, text: `TOO HEAVY · YOU CARRY ${mine.kg} OF ${CARRY_KG} kg` };
    return { kind: "pick", i: di0, sec: DROP.sec, x: d.x, z: d.z, text: `PICK UP WHAT THEY DROPPED (${money(d.v || 0)})` };
  }
  if (!D.in) return near(H.door, 2.4) ? { kind: "in", sec: 0, ...H.door, text: "GO IN" } : null;
  const di = doorIn(H);
  if (near(di, 1.4)) return { kind: "out", sec: 0, ...di, text: "GO OUT" };
  const items = itemsOf(H), mine = carryOf(sh, ctx.me);
  let best = null, bd = 1.35;
  items.forEach((it, i) => {
    if ((sh.tk || [])[i] || sh.here || (it.kind === "bag" && !sh.vault)) return;
    const d = Math.hypot(player.pos.x - it.use.x, player.pos.z - it.use.z);
    if (d < bd) { bd = d; best = { it, i }; }
  });
  if (best) {
    const { it, i } = best;
    if (mine.kg + it.kg > CARRY_KG) return { kind: "full", sec: 0, ...it.use, text: `TOO HEAVY · YOU CARRY ${mine.kg} OF ${CARRY_KG} kg` };
    const sec = it.kind === "case" ? JEWEL.smashSec : it.kind === "teller" ? BANK.tellerSec : BANK.grabSec;
    const what = it.kind === "case" ? "SMASH THE CASE" : it.kind === "teller" ? "EMPTY THE DRAWER" : `TAKE A BAG (${it.kg} kg)`;
    return { kind: "take", i, sec, ...it.use, text: `${what} ($${it.value.toLocaleString("en-US")})` };
  }
  if (def === BANK && !sh.vault) {
    const B = JB.bank, rd = W(H, B.reader[0], B.reader[1]), dr = W(H, B.drill[0], B.drill[1]), dk = W(H, B.drawer[0], B.drawer[1]);
    if (!sh.card && near(dk, 1.3)) return { kind: "card", sec: BANK.keySec, ...dk, text: "SEARCH THE MANAGER'S DESK" };
    if (sh.card && near(rd, 1.3)) return { kind: "vault", i: 1, sec: BANK.cardSec, ...rd, text: "SWIPE THE KEYCARD" };
    if (near(dr, 1.3)) return { kind: "vault", i: 2, sec: BANK.drillSec, ...dr, text: "DRILL THE VAULT DOOR (LOUD)" };
  }
  return null;
}
function onUse(ctx, H) {
  const D = ctx.data;
  if (D.task) return true;
  const u = useTarget(ctx, H);
  if (!u) return false;
  if (u.kind === "full") { flash(u.text, "#ff6b5c", 1.6); return true; }
  if (!u.sec) { done(ctx, H, u); return true; }
  D.task = { ...u, t: 0 };
  if (u.kind === "vault" && u.i === 2) act(ctx, H, "noise");   // the drill is loud from the first second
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
  flash("CALLING IT · EVERYONE TO THE GETAWAY SPOT", "#ffd38a", 2);
  return true;
}

// ---------------------------------------------------------------- per frame, everyone
const bar = (v, col) => `<span style="display:inline-block;vertical-align:middle;width:64px;height:8px;background:#222;border:1px solid #555"><span style="display:block;height:100%;width:${Math.round(Math.max(0, Math.min(1, v)) * 100)}%;background:${col}"></span></span>`;
const money = (v) => "$" + Math.round(v).toLocaleString("en-US");
function step(dt, ctx, H) {
  const D = ctx.data, sh = shared(ctx);
  if (!sh) { if (!ctx.owner && ctx.t > 6) ctx.lose("HOST LEFT"); ctx.hud("waiting for the leader"); return; }
  if (sh.lost) { flash("THE JOB'S OFF", "#ff6b5c", 2.2); ctx.lose("JOB OFF"); return; }
  if (sh.won) { ctx.setScore(sh.loot); ctx.finish(sh.loot); return; }
  showState(H, sh);
  if (D.in && !insideBox(H, player.pos.x, player.pos.y, player.pos.z)) {   // respawned elsewhere, or out somehow
    if (player.pos.y > H.origin.y - 3) goOut(ctx, H); else { D.in = 0; D.task = null; }
  }
  if (D.in) { if (law.stars || law.heat || law.reports.length) { D.held = Math.max(D.held || 0, law.stars | 0); law.stars = 0; law.heat = 0; law.reports.length = 0; } }
  else stamp(ctx);
  // carrying slows you (as the 37.3 houses)
  const mine = carryOf(sh, ctx.me);
  if (mine.kg > 0 && session.mode === "foot") {
    const f = 1 - JB.slow * (mine.kg / CARRY_KG), a = 1 - Math.exp(-10 * dt), k = Math.max(0, (1 - a / f) / (1 - a));
    player.vel.x *= k; player.vel.z *= k;
  }
  // the getaway spot: bank what I carry there (the driver loses the cops for me)
  const E = H.escape, drv = session.mode === "drive", ep = drv ? car.pos : player.pos;
  if (mine.v > 0 && !D.in && Math.hypot(ep.x - E.x, ep.z - E.z) < SHOP.escapeR + (drv ? 3 : 0) && (D.bankT || 0) <= 0) {
    D.bankT = 1;
    law.stars = 0; law.heat = 0; law.reports.length = 0; law.contact = false;
    try { clearPolice(); } catch { /* not ready */ }
    D.stamped = 9;   // (the driver took care of the alarm's stars for me)
    act(ctx, H, "bank");
  }
  D.bankT = Math.max(0, (D.bankT || 0) - dt);
  if (D.task) {
    const T = D.task;
    if (!near(T, SHOP.near + 0.6) || session.mode !== "foot" || !useTarget(ctx, H)) { D.task = null; flash("STOPPED", "#ffd38a", 1); }
    else { T.t += dt; if (T.t >= T.sec) { D.task = null; done(ctx, H, T); } }
  }
  jbTrack(ctx, H, sh, mine);   // 40.6: the tracker (the getaway spot is a step's target: the yellow route)
  showDrops(D, sh.dr);   // crew-mg2
  // a marker over the nearest thing to take
  if (H.mk) { const u = D.in && !D.task ? useTarget(ctx, H) : null; H.mk.visible = !!(u && u.kind !== "out"); if (u) H.mk.position.set(u.x, H.origin.y + 1.9, u.z); }
  ctx.setExtra([D.in ? 1 : 0, law.stars | 0]);
  ctx.setScore((sh.dl || 0) + mine.v);
  ctx.hud(hudLine(ctx, H, sh, mine));
}
function hudLine(ctx, H, sh, mine) {
  const D = ctx.data, u = D.task ? null : useTarget(ctx, H), parts = [], def = H.def;
  if (D.task) parts.push(`<b>${D.task.text}</b> ${bar(D.task.t / D.task.sec, "#ffd34d")}`);
  else if (u) parts.push(`<b>E</b> — ${u.text}`);
  if (sh.st === "case") parts.push(sh.entered ? "go back in" : "the door: E to go in");
  if (D.in && def === BANK && !sh.vault) parts.push(sh.card ? "the vault: swipe the keycard at the reader" : "the vault: the manager's keycard (desk, back right) or the drill");
  if (sh.al && !sh.here) parts.push(`<b style="color:#ffb347">ALARM · POLICE IN ${Math.ceil(sh.pt)} s</b>`);
  if (sh.here) parts.push(`<b style="color:#ff6b5c">THE POLICE ARE HERE</b>`);
  if (mine.v && !D.in) { const E = H.escape, p = session.mode === "drive" ? car.pos : player.pos; parts.push(`<b>TO THE GETAWAY SPOT</b> · ${Math.round(Math.hypot(p.x - E.x, p.z - E.z))} m`); }
  if (ctx.owner && sh.dl && !sh.won) parts.push("ENTER — call it (once everyone's out and nothing's carried)");
  const tl = ctx.left;
  return `banked ${money(sh.dl || 0)}${mine.v ? ` · you carry ${money(mine.v)}${mine.kg ? ` (${mine.kg}/${CARRY_KG} kg)` : ""}` : ""}${Number.isFinite(tl) ? ` · ${actFmt(Math.max(0, tl))} left` : ""}<br>${parts.join(" · ")}`;
}

// ---------------------------------------------------------------- 40.6: the objective tracker
// the shop: in, smash the cases (n/m), out, the getaway spot, then call it or go back in. The bank: in, the tellers'
// drawers (n/m), open the vault (the keycard from the desk at the reader, or the drill), the bags (n/m), out, the
// getaway spot, call it. The current step comes from the shared state (the crew sees the same).
function jbSteps(ctx, def) {
  const H = (ctx && ctx.data.H) || shopOf(def.id), B = JB.bank;
  if (!H) return [{ text: def === BANK ? "Rob the bank" : "Rob the jewelry shop" }];
  const E = H.escape, inner = () => xzy(doorIn(H), H.origin.y);
  const out = [
    { id: "out", text: "Get out with the loot", at: inner, kind: "escape" },
    { id: "getaway", text: "Get to the getaway spot", at: xz(E), kind: "deliver" },
    { id: "call", text: "Go back for more, or call it (ENTER)", at: xz(H.door) },
  ];
  if (def === JEWEL) return [{ id: "in", text: "Go into the shop", at: xz(H.door) },
    { id: "cases", text: "Smash the display cases", at: ctx ? () => jbNext(ctx, "case") : null, kind: "collect" }, ...out];
  return [{ id: "in", text: "Go into the bank", at: xz(H.door) },
    { id: "tellers", text: "Empty the tellers' drawers", at: ctx ? () => jbNext(ctx, "teller") : null, kind: "collect" },
    { id: "vault", text: "Open the vault: keycard or drill", at: () => { const sh = ctx && shared(ctx); return xzy(sh && sh.card ? W(H, B.reader[0], B.reader[1]) : W(H, B.drawer[0], B.drawer[1]), H.origin.y); }, kind: "hack" },
    { id: "bags", text: "Take the vault's cash bags", at: ctx ? () => jbNext(ctx, "bag") : null, kind: "collect" }, ...out];
}
// what's left of a kind that I can still carry: indexes
function jbLeft(ctx, H, sh, kind) {
  const mine = carryOf(sh, ctx.me), out = [];
  itemsOf(H).forEach((it, i) => { if (it.kind === kind && !(sh.tk || [])[i] && mine.kg + it.kg <= CARRY_KG) out.push(i); });
  return out;
}
function jbNext(ctx, kind) {
  const D = ctx.data, H = D.H, sh = shared(ctx);
  if (!sh || !D.in) return xz(H.door);
  let best = null, bd = Infinity;
  for (const i of jbLeft(ctx, H, sh, kind)) { const u = itemsOf(H)[i].use, d = Math.hypot(u.x - player.pos.x, u.z - player.pos.z); if (d < bd) { bd = d; best = u; } }
  return xzy(best || doorIn(H), H.origin.y);
}
function jbTrack(ctx, H, sh, mine) {
  const D = ctx.data, def = H.def, items = itemsOf(H), bank = def === BANK, o = bank ? 4 : 2;   // o: the first of the shared tail (out)
  const of = (kind) => items.filter((it) => it.kind === kind).length, took = (kind) => items.filter((it, i) => it.kind === kind && (sh.tk || [])[i]).length;
  let k, have = null, need = 0;
  if (!sh.entered) k = 0;
  else if (mine.v && !D.in) k = o + 1;
  else if (!D.in && !mine.v) k = sh.dl ? o + 2 : 0;
  else if (sh.here) k = o;
  else if (!bank) { if (jbLeft(ctx, H, sh, "case").length) { k = 1; have = took("case"); need = of("case"); } else k = o; }
  else if (jbLeft(ctx, H, sh, "teller").length) { k = 1; have = took("teller"); need = of("teller"); }
  else if (!sh.vault) k = 2;
  else if (jbLeft(ctx, H, sh, "bag").length) { k = 3; have = took("bag"); need = of("bag"); }
  else k = o;
  jobStep(ctx, k, have, need);
  jobMarks(ctx, `${D.in ? 1 : 0}|${(sh.tk || []).join("")}|${sh.card}|${sh.vault}|${mine.v ? 1 : 0}|${sh.here}|${dropKey(sh.dr)}`, () => jbMarks(ctx, H, sh, mine).concat(dropMarks(sh.dr)));
}
function jbMarks(ctx, H, sh, mine) {
  const D = ctx.data, items = itemsOf(H), bank = H.def === BANK;
  if (mine.v && !D.in) return [{ at: xz(H.escape), kind: "dropoff", label: "Getaway" }];
  if (!D.in || sh.here) return [];
  const list = [];
  items.forEach((it, i) => { if (!(sh.tk || [])[i] && (it.kind !== "bag" || sh.vault)) list.push({ at: xzy(it, H.origin.y), kind: "pickup", label: it.kind === "case" ? "Case" : it.kind === "teller" ? "Drawer" : "Bag" }); });
  if (bank && !sh.vault) {
    const B = JB.bank;
    if (!sh.card) list.push({ at: xzy(W(H, B.drawer[0], B.drawer[1]), H.origin.y), kind: "pickup", label: "Keycard" });
    list.push({ at: xzy(W(H, sh.card ? B.reader[0] : B.drill[0], sh.card ? B.reader[1] : B.drill[1]), H.origin.y), kind: "target", label: "Vault door" });
  }
  return list;
}

// ---------------------------------------------------------------- the activities (one per place)
let registered = false;
export const SHOP_DEFS = [];
export function registerShops() {
  if (registered) return;
  registered = true;
  if (!NEWMAP) return;   // the old map (?map=old) has none of these lots
  for (const def of SHOPS) {
    const L = LT(def), name = def === BANK ? `BANK JOB: ${def.name}` : `JEWELRY SHOP: ${def.name}`;
    definePlace({ id: def.id, name: def.name.toUpperCase(), r: SHOP.startR, col: L.col,
      at: () => { const H = shopOf(def.id); return H ? [H.start.x, H.start.z] : [def.near[0], def.near[1]]; },
      h: () => { const H = shopOf(def.id); return H ? H.h : 0; } });
    SHOP_DEFS.push(registerActivity({
      id: def.id, name: name.toUpperCase(), col: L.col, min: 1, max: 4, solo: true, needs: "foot",
      blurb: def === BANK ? `Rob the ${def.name} branch for Nadia Voss.` : `Clean out ${def.name} for Nadia Voss.`,
      noPolice: false, noCheats: true, noWeapons: false, noPvp: true, restore: false,
      duration: def.maxTime - 60, scoreLabel: "CASH", lowWins: false, trackDepartures: true,
      rules: () => def === BANK ? [
        "Go in. The tellers' drawers (E) set the alarm off; the police come 75 s after.",
        "The vault: the manager's keycard (search the desk, quiet) at the reader, or drill the door (25 s, loud).",
        `The vault's bags: ${BANK.vault[0].kg} kg each, ${CARRY_KG} kg a player. Two guards shoot once the alarm goes.`,
        "Out the door, to the getaway spot on your GPS: it banks what you carry and loses the cops.",
      ] : [
        "Go in and smash the display cases (E): the first one sets the alarm off.",
        `The police come ${def.police} s after: then the shutters drop. Get out before that for fewer stars.`,
        "Out the door, to the getaway spot on your GPS: it banks what you carry and loses the cops.",
        "The leader calls it with ENTER once something is banked, or it ends when the shop is empty.",
      ],
      canStart: () => (shopOf(def.id) ? "" : "THIS PLACE ISN'T ON THIS MAP"),
      objectives: (ctx) => jbSteps(ctx, def),   // 40.6
      setup(ctx) {
        const H = shopOf(def.id), D = ctx.data;
        buildInside(H);
        activate(H, true);
        D.H = H; D.in = 0; D.task = null; D.held = 0; D.stamped = 0; D.bankT = 0;
        let seed = ctx.seed || 1;
        D.rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
        if (ctx.owner) D.S = { st: "case", entered: 0, tk: itemsOf(H).map(() => 0), cy: {}, dl: 0, al: 0, pt: -1, here: 0, card: 0, vault: 0, wrap: 0, won: 0, lost: 0, loot: 0 };
        flash(def.name.toUpperCase(), L.col, 2);
      },
      onGo(ctx) { if (ctx.owner && ctx.data.S) spawnGuards(ctx, ctx.data.H); },
      step: (dt, ctx) => step(dt, ctx, ctx.data.H),
      onUse: (ctx) => onUse(ctx, ctx.data.H),
      onEnter: (ctx) => onEnter(ctx, ctx.data.H),
      hostNet(ctx) {
        const S = ctx.data.S;
        if (!S) return null;
        return { st: S.st, entered: S.entered, tk: S.tk, cy: S.cy, dl: S.dl, al: S.al, pt: Math.round(S.pt * 10) / 10, here: S.here, card: S.card, vault: S.vault,
          wrap: S.wrap, won: S.won, lost: S.lost, loot: S.loot, dr: S.dr || [], e: ctx.data.sq ? squadNet(ctx.data.sq) : [] };
      },
      // crew-mg2: the leader's game left the run: this game hosts it from the old host's last state (what's taken, who
      // carries what, banked, the alarm and the police clock, the keycard, the vault); the guards still standing stay
      // at their posts. What the old leader carried drops where they were (any of the crew picks it up).
      adoptHost(ctx, last) {
        const D = ctx.data, H = D.H, S = hostCopy(last);
        if (!S || !H) return;
        S.cy = S.cy && typeof S.cy === "object" ? S.cy : {}; S.dr = Array.isArray(S.dr) ? S.dr : []; S.wrap = S.wrap | 0;
        D.S = S;
        yieldSquads(D);
        if (Array.isArray(last.e) && last.e.length && H.def === BANK) {
          D.sq = guardSquad(ctx, H);
          adoptSquad(D.sq, last.e, { extra: () => ({ name: "bank guard", h: Math.PI, look: GUARD_LOOK }),
            after: (p, row, i) => { p.pos.y = H.origin.y; const q = JB.bank.posts[i]; p.post = q ? W(H, q[0], q[1]) : { x: p.pos.x, z: p.pos.z }; p.mgAim = false; } });
        }
      },
      yieldHost(ctx) { yieldSquads(ctx.data); },
      onDirect(m, ctx, from) {
        if (m.jb) { if (ctx.owner) apply(ctx, ctx.data.H, m, from); return; }
        if (m.k === "mg") mgHurt(m);
      },
      result: (ctx) => ctx.done === 1 && !!(shared(ctx) && shared(ctx).won),
      // 37.5 bridge: the job's loot (the leader's game); the server caps and checks it
      missionLoot: (ctx) => { const S = ctx.data.S; return S && S.won ? S.loot : 0; },
      winText: "CLEAN GETAWAY",
      resultSummary: (ctx) => { const sh = shared(ctx); return sh ? `banked ${money(sh.dl || 0)}` : ""; },
      onEnd(ctx) { tidy(ctx); },
      cleanup(ctx) { tidy(ctx); },
    }));
  }
  onActivityTick((dt, now, myDef, myPhase) => {
    const c = actCur();
    if (!c || !SHOP_DEFS.includes(myDef) || !c.ctx) return;
    const ctx = c.ctx, H = ctx.data.H;
    if (H && ctx.owner && myPhase === "run") hostTick(ctx, H, dt);
  });
  onActivityNetTick((dt) => {
    const c = actCur(), ctx = c && c.ctx;
    const mine = c && SHOP_DEFS.includes(c.def) && (c.phase === "count" || c.phase === "run") && ctx && !ctx.owner;
    if (!mine) { if (c && SHOP_DEFS.includes(c.def) && hostRigCount()) clearHostEnemies(); return; }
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
export const shopPlace = (id) => place(id);
// for the checks
export const __test = { doorIn, doorOut, insideBox, solids, apply, buildInside, itemsOf, totalOf, W };

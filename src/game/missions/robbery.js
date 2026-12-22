// Online plan 37.3: house robbery (PLAN.md "Missions": "House robbery, in detail"). Six target houses
// (data/houses-1.js; 38.6 adds data/houses-2.js, the fixer's and the broker's), each one real job, each run as an activity of the same id at the house's front
// door, so the 37.5 minigame bridge (missions/engine.js) reserves the job, invites the crew by account name, and pays
// once through the server when the run is won (loot = the cash taken + the valuables sold at the fence; bonus flags
// scouted and night). Guests can play every house for fun: no pay and no API call (the bridge does nothing for them).
//
// The run, for everyone in it (solo or a crew of up to 4):
//  1. Outside: optional scouting (E at the side window for 3 s: +10%, shows the guards, the alarm panel and the safe).
//     Then in, quiet or loud: E at the door picks the lock (5-9 s by tier) or E at the window forces it (4 s): the
//     alarm panel inside starts a 30 s count; ENTER at the door kicks it in: loud at once.
//  2. Inside (the interior is a cheap box house built once, lazily, high above its own plot; the door takes you up and
//     back, so the city stays as built): guards by tier patrol with view cones (a meter fills while one sees you,
//     slower crouched and at night); cut the alarm panel in time (E, 2 s) or it goes loud. Loud: the guards fight and
//     the police come 60-90 s later (2 stars, as you step out). Search drawers and lockers (cash), pick up valuables
//     (weight: 24 kg each, carrying slows you), open the safe: the keypad if someone found the code in a drawer (3 s),
//     otherwise the drill (14-22 s; noisy near guards).
//  3. Get out and lose the stars. With no valuables the run is won there; with valuables, take them to the fence
//     (fence.js, across town): each player carrying sells on arrival; the leader can cash out early (ENTER: the unsold
//     valuables are left). Won: the leader's game reports cash + sold as the job's loot (missionLoot) and the flags.
//  Lost: time up, or the leader down (wasted / busted: the job is the leader's).
//
// Online: the leader's game (the activity's host) owns the house: the alarm, the guards (mg-npc.js squad, shown to
// friends with showHostEnemies), what's been taken, who carries what, the cash and the sales; friends send their
// actions to it ("mg" direct messages with rob: 1) and read its state (hostNet). Each player moves themselves in and
// out. Police stars are each player's own: kept off while you're inside (nobody can see you there), put on as you
// step out once the police have come.
import * as THREE from "three";
import { net, online, scene } from "../00-scene.js";
import { addCollider, lastCollider, nearColliders } from "../01-city-layout.js";
import { landHeightAt } from "../02-city-build.js";
import { tod } from "../03-time-weather.js";
import { car } from "../04-vehicles.js";
import { player, session } from "../05-player.js";
import { addStars, law } from "../11-wanted.js";
import { clearPolice, flash } from "../14-law-loop.js";
import { addTracer, muzzleFlash, pl } from "../18-combat-core.js";
import { netDirect } from "../23-online.js";
import { actCur, actFmt, onActivityNetTick, onActivityTick, registerActivity } from "../activity.js";
import { definePlace, place } from "../activity-places.js";
import { addDeck, DECKS } from "../decks.js";
import { RES } from "../dense-residential.js";
import { atFence, fenceSpot, registerFence, stepFence } from "../fence.js";
import { M, glow, makeRoom, std } from "../interior-kit.js";
import { NEWMAP } from "../map-mode.js";
import { clearHostEnemies, endSquad, hostRigCount, mgHurt, newSquad, playerTargets, showHostEnemies, spawnEnemy, squadNet, stepHostEnemies, tickSquad } from "../mg-npc.js";
import { plotsFrom, resolveDoors } from "../property-data.js";
import { stanceLow } from "../stance.js";
import { CARRY_KG, HOUSES as HOUSES_1, ROBBERY_TIERS, houseLoot } from "./data/houses-1.js";
import { HOUSES_2, HOUSE_CONTACT_NAME } from "./data/houses-2.js";
import { jobMarks, jobStep, xz, xzy } from "./job-steps.js";
import { DROP, adoptSquad, crewDown, dropKey, dropLoot, dropMarks, dropNear, hideDrops, hostCopy, showDrops, sweepCarried, yieldSquads } from "./crew-run.js";   // crew-mg: a crew job fails only when the whole crew is down; crew-mg2: dropped valuables
// 38.6: every house, 37.3's six first (their plots and interiors stay where they were), then houses-2.js's
const HOUSES = [...HOUSES_1, ...HOUSES_2];

// tuning (the checks shorten some of these)
export const ROB = {
  skyY: 280, skyStep: 12,
  startOut: 4.2, startR: 2.6,  // the start circle: this far out from the front door, this big    // interiors sit this high over their plots, each house 12 m above the last
  wallH: 3, near: 1.7,       // room height; how close you stand to use something
  scoutSec: 3, jimmySec: 4, panelSec: 2, searchSec: 1.5, keypadSec: 3,
  alarmSec: 30, police: [60, 90], stars: 2,
  view: 10, cone: 0.96, seeRate: 0.8, calm: 0.2, crouchK: 0.5, nightK: 0.8, drillNoise: 0.3,   // guards' eyes (cone: half-angle, rad)
  patrol: 1.3, chase: 3.2, shoot: [0.9, 1.5], range: 18, acc: 0.45, maxGuards: 6,
  slow: 0.45,                // a full carry walks at 55% speed
  col: "#e0b04a",
};
const ALARM = ["armed", "count", "off", "loud"];

// ---------------------------------------------------------------- the interiors (local metres: x across, z depth;
// the front wall is +z, the door is in it). parts: full-depth walls at x with a doorway gap [z0, z1]; hparts: walls at
// z from x0 to x1 with a gap [x0, x1]. Spots are [x, z]. Odd houses of a tier are mirrored (x -> -x).
const TPL = {
  low: { W: 12, D: 9, parts: [{ x: 1, gap: [1.2, 2.6] }], hparts: [],
    door: -3.5, win: -1, panel: [-2.2, 4.2], safe: [5.3, -3.7],
    cash: [[-5.4, -3.9], [0.2, -3.9], [5.4, 3.9]], vals: [[-5.4, 0.8], [3.5, -4.1]],
    furn: [[-3.4, 0.5, 2.2, 0.9, 0.8, "sofa"], [3.5, 1.2, 2.0, 2.2, 0.55, "bed"], [-2, -2.2, 1.2, 0.8, 0.75, "table"]],
    patrol: [[-3, -1], [3.5, -2]] },
  mid: { W: 16, D: 11, parts: [{ x: -2, gap: [1.6, 3.0] }, { x: 3, gap: [-3.6, -2.2] }], hparts: [],
    door: -5.5, win: 2, panel: [-4.0, 5.2], safe: [7.3, -4.8],
    cash: [[-7.4, -5.0], [-3.0, -5.0], [2.4, 5.0], [7.4, 4.9]], vals: [[-7.4, 0.5], [0.5, -5.1], [6.0, 4.8]],
    furn: [[-5, -0.2, 2.4, 0.9, 0.8, "sofa"], [0.5, 0.5, 1.6, 0.9, 0.75, "table"], [5.5, 1.2, 2.0, 2.2, 0.55, "bed"]],
    patrol: [[-5, -2.5], [0.5, -2.5], [0.5, 3], [5.5, -1.5]] },
  high: { W: 20, D: 13, parts: [{ x: -4, gap: [2.6, 4.0] }, { x: 2, gap: [-5.6, -4.2] }], hparts: [{ z: -1, x0: 2, x1: 10, gap: [5, 6.4] }],
    door: -7.5, win: 3, panel: [-6.0, 6.2], safe: [9.2, -5.8],
    cash: [[-9.4, -6.0], [-5.0, -6.0], [1.4, 6.0], [9.4, 6.0], [-1.0, -6.0]], vals: [[-1.0, 6.1], [6.0, -3.9], [9.3, 0.5], [-7.0, 0.2]],
    furn: [[-7, -2.4, 2.4, 0.9, 0.8, "sofa"], [-1, 0.5, 2.0, 1.0, 0.75, "table"], [6, 3.5, 2.2, 2.2, 0.55, "bed"], [6, -4.6, 1.4, 0.8, 0.8, "table"], [-7, 1.2, 1.4, 0.7, 0.75, "desk"]],
    patrol: [[-7, -4.5], [-1, -3], [-1, 4], [6, -2.6], [6, 1], [-7, 3.5]] },
};

// ---------------------------------------------------------------- the houses on the built map
let houses = null;   // [{ def, tier, T, tpl, i, mirror, door: { x, z, h }, win: { x, z, h }, plot, origin: { x, y, z }, items, room }]
const blocked = (x, z, pad) => nearColliders(x, z, pad + 1).some((c) => !c.off && c.h > 0.5 && !(c.y0 > 1.7) && x > c.x0 - pad && x < c.x1 + pad && z > c.z0 - pad && z < c.z1 + pad);
// each house's plot, door, window and interior origin (once, on the built map; [] on the old map)
export function robberyHouses() {
  if (houses) return houses;
  houses = [];
  if (!NEWMAP || !RES || !RES.lots || !RES.lots.length) return houses;
  const plots = plotsFrom(RES), taken = new Set([...resolveDoors(plots).values()].map((d) => d.plot));
  const seen = {};
  HOUSES.forEach((def, i) => {
    let best = null, bd = Infinity;
    for (const P of plots) {
      if (taken.has(P) || !def.types.includes(P.type)) continue;
      const d = Math.hypot(P.x - def.near[0], P.z - def.near[1]);
      if (d < bd) { bd = d; best = P; }
    }
    if (!best) return;
    taken.add(best);
    const [fx, fz] = best.face, n = Math.hypot(fx, fz) || 1, ux = fx / n, uz = fz / n, half = (best.d || 10) / 2 + 0.8;
    const door = { x: best.x + ux * half, z: best.z + uz * half, h: Math.atan2(ux, uz) };
    // where the job starts (its activity place): out front, a few steps from the door, so the start circle stays off
    // the plot (check:dense keeps built plots and activity places apart)
    const R = best.src && Number.isFinite(best.src.ang) && best.src.w ? best.src : null;   // the whole plot (with its garden)
    const off = (x, z) => { if (!R) return 99; const c = Math.cos(R.ang), si = Math.sin(R.ang), dx = x - R.x, dz = z - R.z;
      return Math.hypot(Math.max(Math.abs(dx * c + dz * si) - R.w / 2, 0), Math.max(Math.abs(-dx * si + dz * c) - R.d / 2, 0)); };
    let out = ROB.startOut;
    while (out < 12 && off(door.x + ux * out, door.z + uz * out) < ROB.startR + 1.4) out += 0.5;
    const start = { x: door.x + ux * out, z: door.z + uz * out };
    // the window to scout and force: a side of the house that's open ground, else a front window beside the door
    let win = null;
    for (const s of [1, -1]) {
      const sx = uz * s, sz = -ux * s, w = (best.w || 10) / 2 + 0.8, x = best.x + sx * w, z = best.z + sz * w;
      if (!blocked(x, z, 0.5) && landHeightAt(x, z, 0.5) > -1) { win = { x, z, h: Math.atan2(sx, sz) }; break; }
    }
    if (!win) { const sx = uz, sz = -ux; win = { x: door.x + sx * 2.6, z: door.z + sz * 2.6, h: door.h }; }
    const tier = def.tier, k = (seen[tier] = (seen[tier] || 0) + 1);
    houses.push({ def, tier, T: ROBBERY_TIERS[tier], tpl: TPL[tier], i, mirror: k % 2 === 0, door, win, start, plot: best,
      origin: { x: best.x, y: ROB.skyY + i * ROB.skyStep, z: best.z }, items: null, room: null });
  });
  return houses;
}
export const houseOf = (id) => robberyHouses().find((h) => h.def.id === id) || null;

// local [lx, lz] -> world { x, z } for a house's interior
const W = (H, lx, lz) => ({ x: H.origin.x + (H.mirror ? -lx : lx), z: H.origin.z + lz });
// the inside's solid boxes (local): walls with their gaps, and the furniture
function boxes(H, raw = false) {
  const t = H.tpl, hw = t.W / 2, hd = t.D / 2, th = 0.2, walls = [], furn = [];
  const seg = (list, a0, a1, gap, mk) => { if (gap) { if (gap[0] > a0) list.push(mk(a0, gap[0])); if (a1 > gap[1]) list.push(mk(gap[1], a1)); } else list.push(mk(a0, a1)); };
  walls.push([-hw, hd - th / 2, hw, hd + th / 2]);     // front (the door in it stays shut: E takes you through)
  walls.push([-hw, -hd - th / 2, hw, -hd + th / 2]);   // back
  walls.push([-hw - th / 2, -hd, -hw + th / 2, hd]);   // left
  walls.push([hw - th / 2, -hd, hw + th / 2, hd]);     // right (the window side)
  for (const p of t.parts) seg(walls, -hd, hd, p.gap, (a, b) => [p.x - th / 2, a, p.x + th / 2, b]);
  for (const p of t.hparts) seg(walls, p.x0, p.x1, p.gap, (a, b) => [a, p.z - th / 2, b, p.z + th / 2]);
  for (const [x, z, w, d, h, kind] of t.furn) furn.push([x - w / 2, z - d / 2, x + w / 2, z + d / 2, h, kind]);
  // the drawers, lockers and the safe against their walls (sizes as built below)
  const cont = (x, z, w, d, h, kind) => furn.push([x - w / 2, z - d / 2, x + w / 2, z + d / 2, h, kind]);
  houseLoot(H.tier).forEach((it, k) => {
    const cs = t.cash, at = it.kind === "cash" ? cs[k] : it.kind === "safe" ? t.safe : null;
    if (!at) return;
    if (it.kind === "safe") cont(at[0], at[1], 0.8, 0.7, 1.0, "safe");
    else if (it.what === "locker") cont(at[0], at[1], 0.6, 0.5, 1.9, "locker");
    else cont(at[0], at[1], 1.0, 0.5, 0.85, "drawers");
  });
  const mir = (b) => (H.mirror && !raw ? [-b[2], b[1], -b[0], b[3], ...b.slice(4)] : b);
  return { walls: walls.map(mir), furn: furn.map(mir) };
}
// the searchables, in houseLoot() order: { ...loot, x, z (world), at: [lx, lz] }
function itemsOf(H) {
  if (H.items) return H.items;
  const t = H.tpl, loot = houseLoot(H.tier);
  let c = 0, v = 0;
  H.items = loot.map((it) => {
    const at = it.kind === "cash" ? t.cash[c++] : it.kind === "valuable" ? t.vals[v++] : t.safe;
    return { ...it, at, ...W(H, at[0], at[1]) };
  });
  return H.items;
}
// spots: where you arrive by the door and the window, and the alarm panel (world)
const doorIn = (H) => W(H, H.tpl.door, H.tpl.D / 2 - 0.9);
const winIn = (H) => W(H, H.tpl.W / 2 - 0.9, H.tpl.win);
const panelAt = (H) => W(H, H.tpl.panel[0], H.tpl.panel[1]);
const doorOut = (H) => ({ x: H.door.x + Math.sin(H.door.h) * 1.2, z: H.door.z + Math.cos(H.door.h) * 1.2 });

// ---------------------------------------------------------------- building an interior (once, when its run starts)
const MATS = {};
function mats() {
  if (MATS.wall) return MATS;
  Object.assign(MATS, {
    wall: std("rob-wall", { color: 0xd9d1c3, roughness: 0.85 }), floor: std("rob-floor", { color: 0x7a5a40, roughness: 0.7 }),
    ceil: std("rob-ceil", { color: 0xeeeae2, roughness: 0.9 }), wood: std("rob-wood", { color: 0x5a3e2c, roughness: 0.65 }),
    fabric: std("rob-fabric", { color: 0x44607a, roughness: 0.92 }), linen: std("rob-linen", { color: 0xf2ead8, roughness: 0.9 }),
    steel: std("rob-steel", { color: 0x6c737c, metalness: 0.6, roughness: 0.45 }), dark: M.matteBlack(), glass: M.glass(),
    lamp: glow(0xfff0c8, 1.3), panel: glow(0x40ff90, 1.6), gold: std("rob-gold", { color: 0xe0b040, metalness: 1, roughness: 0.25 }),
    art: std("rob-art", { color: 0x8a3a52, roughness: 0.6 }), mark: glow(0xffd34d, 2.0), markSafe: glow(0x5ad1ff, 2.0),
  });
  return MATS;
}
const _geoMark = new THREE.OctahedronGeometry(0.12);
function buildInterior(H) {
  if (H.room) { ensureDecks(H); return H.room; }
  const m = mats(), t = H.tpl, Y = H.origin.y, hw = t.W / 2, hd = t.D / 2, wh = ROB.wallH;
  const room = makeRoom("rob-" + H.def.id, { x0: H.origin.x - hw, x1: H.origin.x + hw, z0: H.origin.z - hd, z1: H.origin.z + hd });
  const ox = H.origin.x, oz = H.origin.z, B = boxes(H);
  const wbox = (mat, b, y0, y1, tag) => room.box(mat, b[2] - b[0], y1 - y0, b[3] - b[1], ox + (b[0] + b[2]) / 2, (y0 + y1) / 2, oz + (b[1] + b[3]) / 2, 0, tag);
  room.box(m.floor, t.W + 0.4, 0.2, t.D + 0.4, ox, Y - 0.1, oz, 0, "floor");
  room.box(m.ceil, t.W + 0.4, 0.2, t.D + 0.4, ox, Y + wh + 0.1, oz, 0, "ceiling");
  for (const b of B.walls) wbox(m.wall, b, Y, Y + wh, "wall");
  // the door (shut in the frame: you go through it with E) and a lintel; the window on the right wall
  const dw = W(H, t.door, hd);
  room.box(m.wood, 1.2, 2.15, 0.06, dw.x, Y + 1.08, dw.z - 0.14, 0, "door");
  room.box(m.dark, 1.4, 0.08, 0.08, dw.x, Y + 2.2, dw.z - 0.14, 0, "frame");
  const ww = W(H, hw, t.win);
  room.box(m.glass, 0.04, 1.3, 1.6, ww.x + (H.mirror ? 0.12 : -0.12), Y + 1.5, ww.z, 0, "window");
  // furniture
  for (const b of B.furn) {
    const kind = b[5], h = b[4];
    if (kind === "safe" || kind === "locker" || kind === "drawers") continue;   // (built with the items below)
    if (kind === "sofa") { wbox(m.fabric, b, Y, Y + 0.45, "sofa"); }
    else if (kind === "bed") { wbox(m.wood, b, Y, Y + 0.3, "bed"); wbox(m.linen, [b[0] + 0.05, b[1] + 0.05, b[2] - 0.05, b[3] - 0.05], Y + 0.3, Y + h, "bed"); }
    else { wbox(m.wood, [b[0], b[1], b[2], b[3]], Y + h - 0.06, Y + h, kind); for (const [x, z] of [[b[0] + 0.08, b[1] + 0.08], [b[2] - 0.08, b[1] + 0.08], [b[0] + 0.08, b[3] - 0.08], [b[2] - 0.08, b[3] - 0.08]]) room.box(m.wood, 0.07, h - 0.06, 0.07, ox + x, Y + (h - 0.06) / 2, oz + z, 0, "leg"); }
  }
  // ceiling lamps, one per room-ish
  for (let x = -hw + 3; x < hw; x += 6) room.box(m.lamp, 0.6, 0.05, 0.6, ox + x, Y + wh - 0.03, oz, 0, "lamp");
  // the containers: chests of drawers and lockers (cash), the safe, the alarm panel
  const items = itemsOf(H);
  for (const it of items) {
    const p = { x: it.x - ox, z: it.z - oz };
    if (it.kind === "cash") {
      if (it.what === "locker") room.box(m.steel, 0.6, 1.9, 0.5, it.x, Y + 0.95, it.z, 0, "locker");
      else { room.box(m.wood, 1.0, 0.85, 0.5, it.x, Y + 0.425, it.z, 0, "drawers"); for (const y of [0.2, 0.45, 0.7]) room.box(m.dark, 0.9, 0.04, 0.02, it.x, Y + y, it.z + (p.z > 0 ? -0.26 : 0.26), 0, "handle"); }
    } else if (it.kind === "safe") room.box(m.steel, 0.8, 1.0, 0.7, it.x, Y + 0.5, it.z, 0, "safe");
  }
  const pa = panelAt(H);
  room.box(m.dark, 0.35, 0.45, 0.06, pa.x, Y + 1.4, pa.z + 0.1, 0, "panel");
  room.box(m.panel, 0.22, 0.12, 0.02, pa.x, Y + 1.5, pa.z + 0.05, 0, "panel-screen");
  H.room = room.finish(scene);
  H.room.group.visible = false;
  // the valuables (each its own small mesh, hidden once taken) and a marker over each thing to search
  H.loose = items.map((it) => {
    const g = new THREE.Group();
    g.position.set(it.x, Y, it.z);
    let mesh = null;
    if (it.what === "tv") mesh = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.65, 0.08), m.dark), mesh.position.y = 1.0;
    else if (it.what === "painting") mesh = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.75, 0.05), m.art), mesh.position.y = 1.6;
    else if (it.what === "gold") mesh = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, 0.25), m.gold), mesh.position.y = 0.86;
    else if (it.what === "jewels") mesh = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.18, 0.22), m.wood), mesh.position.y = 0.95;
    else if (it.what === "laptop") mesh = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.03, 0.3), m.dark), mesh.position.y = 0.8;
    if (mesh) g.add(mesh);
    const mk = new THREE.Mesh(_geoMark, it.kind === "safe" ? m.markSafe : m.mark);
    mk.position.y = it.kind === "valuable" ? 2.1 : it.kind === "safe" ? 1.35 : it.what === "locker" ? 2.15 : 1.15;
    g.add(mk);
    g.userData.mark = mk; g.userData.item = mesh;
    g.visible = false;
    scene.add(g);
    return g;
  });
  // solids: the walls and the furniture (switched on only while a run is on here), a floor and a ceiling
  H.cols = [];
  const col = (b, y1) => { addCollider(ox + b[0], ox + b[2], oz + b[1], oz + b[3], y1, Y + 0.001); return lastCollider; };
  for (const b of B.walls) H.cols.push(col(b, Y + wh));
  for (const b of B.furn) H.cols.push(col(b, Y + b[4]));
  for (const c of H.cols) if (c) c.off = true;
  H.cols = H.cols.filter(Boolean);
  ensureDecks(H);
  H.nav = makeNav(H, boxes(H, true));   // (the guards' grid is in unmirrored local metres, like local())
  return H.room;
}
// the floor and ceiling are decks (decks.js: people and the camera use them); a world rebuild clears decks, so check
function ensureDecks(H) {
  if (H.floor && DECKS.includes(H.floor)) return;
  const t = H.tpl, ox = H.origin.x, oz = H.origin.z, Y = H.origin.y, hw = t.W / 2 + 0.3, hd = t.D / 2 + 0.3;
  H.floor = addDeck(ox - hw, oz - hd, ox + hw, oz + hd, Y, Y);
  H.ceil = addDeck(ox - hw, oz - hd, ox + hw, oz + hd, Y + ROB.wallH + 0.3, Y + ROB.wallH + 0.3);
}
function activate(H, on) {
  if (!H || !H.room) return;
  H.room.group.visible = on;
  for (const c of H.cols) c.off = !on;
  if (!on) for (const g of H.loose) g.visible = false;
}

// ---------------------------------------------------------------- guards' walking grid (0.5 m cells, local)
function makeNav(H, B) {
  const t = H.tpl, cell = 0.5, nx = Math.ceil(t.W / cell), nz = Math.ceil(t.D / cell), x0 = -t.W / 2, z0 = -t.D / 2, R = 0.3;
  const blk = new Uint8Array(nx * nz), q = new Int32Array(nx * nz);
  for (const b of [...B.walls, ...B.furn]) {
    // cells whose centre is within the body radius of the box (a 1.4 m doorway stays open)
    const i0 = Math.max(0, Math.ceil((b[0] - R - x0) / cell - 0.5)), i1 = Math.min(nx - 1, Math.floor((b[2] + R - x0) / cell - 0.5));
    const j0 = Math.max(0, Math.ceil((b[1] - R - z0) / cell - 0.5)), j1 = Math.min(nz - 1, Math.floor((b[3] + R - z0) / cell - 0.5));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) blk[j * nx + i] = 1;
  }
  for (let i = 0; i < nx; i++) { blk[i] = 1; blk[(nz - 1) * nx + i] = 1; }
  for (let j = 0; j < nz; j++) { blk[j * nx] = 1; blk[j * nx + nx - 1] = 1; }
  const N = { cell, nx, nz, x0, z0, blk, q, fields: new Map() };
  N.cellOf = (lx, lz) => { const i = Math.floor((lx - x0) / cell), j = Math.floor((lz - z0) / cell); return i < 0 || j < 0 || i >= nx || j >= nz ? -1 : j * nx + i; };
  // distances (cells) from srcs [[lx, lz], ...] into the field `key` (made once, refilled on each call)
  N.flow = (key, srcs) => {
    let d = N.fields.get(key);
    if (!d) { d = new Uint16Array(nx * nz); N.fields.set(key, d); }
    d.fill(65535);
    let h = 0, tl = 0;
    for (const [lx, lz] of srcs) { const k = N.cellOf(lx, lz); if (k >= 0 && d[k]) { d[k] = 0; q[tl++] = k; } }
    while (h < tl) {
      const k = q[h++], i = k % nx, j = (k - i) / nx, nd = d[k] + 1;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const ii = i + di, jj = j + dj;
        if (ii < 0 || jj < 0 || ii >= nx || jj >= nz) continue;
        const kk = jj * nx + ii;
        if (blk[kk] || d[kk] <= nd || (di && dj && (blk[j * nx + ii] || blk[jj * nx + i]))) continue;
        d[kk] = nd; q[tl++] = kk;
      }
    }
    return d;
  };
  // a patrol point's field, made the first time it's wanted
  N.to = (k, a) => N.fields.get("wp" + k) || N.flow("wp" + k, [a]);
  // the next point (local) down the field from (lx, lz), or null
  N.next = (d, lx, lz) => {
    const k = N.cellOf(lx, lz);
    if (k < 0 || !d) return null;
    const i = k % nx, j = (k - i) / nx;
    let bk = k, bd = d[k];
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const ii = i + di, jj = j + dj;
      if (ii < 0 || jj < 0 || ii >= nx || jj >= nz) continue;
      const kk = jj * nx + ii;
      if (d[kk] < bd) { bd = d[kk]; bk = kk; }
    }
    if (bk === k) return null;
    const bi = bk % nx;
    return [x0 + (bi + 0.5) * cell, z0 + ((bk - bi) / nx + 0.5) * cell];
  };
  // a clear line between two local points (no wall cell, furniture ignored: you can see over a sofa)
  N.walls = B.walls;
  N.see = (ax, az, bx, bz) => {
    const L = Math.hypot(bx - ax, bz - az), n = Math.ceil(L / 0.25);
    for (let k = 1; k < n; k++) {
      const x = ax + ((bx - ax) * k) / n, z = az + ((bz - az) * k) / n;
      for (const w of N.walls) if (x > w[0] && x < w[2] && z > w[1] && z < w[3]) return false;
    }
    return true;
  };
  return N;
}
const local = (H, x, z) => [H.mirror ? -(x - H.origin.x) : x - H.origin.x, z - H.origin.z];
const insideBox = (H, x, y, z) => Math.abs(y - H.origin.y) < 2.5 && Math.abs(x - H.origin.x) < H.tpl.W / 2 + 0.5 && Math.abs(z - H.origin.z) < H.tpl.D / 2 + 0.5;

// ---------------------------------------------------------------- the run
const isNight = (h = tod) => h >= 20 || h < 5.5;
const myPos = () => player.pos;
const ownerId = () => { const c = actCur(); return c ? c.owner : null; };
const carriedKg = (H, list) => (list || []).reduce((s, i) => s + (itemsOf(H)[i] ? itemsOf(H)[i].kg : 0), 0);
const carriedVal = (H, list) => (list || []).reduce((s, i) => s + (itemsOf(H)[i] ? itemsOf(H)[i].value : 0), 0);

// the host's shared state, compact (hostNet), or my own when I'm the host
function shared(ctx) {
  if (ctx.owner) return ctx.data.S || null;
  const h = ctx.host();
  return h && h.d && h.age < 6 ? h.d : null;
}
// one action: the host applies it; a friend sends it to the host
function act(ctx, H, a, i) {
  if (ctx.owner) return apply(ctx, H, a, i, ctx.me);
  const to = ownerId();
  if (to && online()) netDirect(to, { k: "mg", rob: 1, a, i: i ?? -1 });
  return true;
}
// host: an action from me or a friend (`who`: their id)
export function apply(ctx, H, a, i, who) {
  const D = ctx.data, S = D.S;
  if (!S || S.won || S.lost) return false;
  const items = itemsOf(H);
  switch (a) {
    case "scout": if (!S.entered) S.sc = 1; return true;
    case "pick": if (S.door) return false; S.door = 1; startCount(D); return true;
    case "jimmy": if (S.win) return false; S.win = 1; startCount(D); return true;
    case "kick": if (S.door === 2) return false; S.door = 2; goLoud(ctx, H, "YOU KICKED THE DOOR IN · THE ALARM IS RINGING"); return true;
    case "enter": S.entered = 1; return true;
    case "panel": if (S.al !== 1) return false; S.al = 2; S.at = 0; flash("ALARM CUT", "#9fe870", 1.8); return true;
    case "loud": goLoud(ctx, H, "THE ALARM IS RINGING"); return true;
    case "take": {
      const it = items[i];
      if (!it || S.tk[i] === "1") return false;
      const mine = S.cy[who] || [];
      if (it.kind === "valuable" && carriedKg(H, mine) + it.kg > CARRY_KG) return false;
      S.tk = S.tk.slice(0, i) + "1" + S.tk.slice(i + 1);
      if (it.kind === "valuable") S.cy[who] = mine.concat(i);
      else S.c += it.value;
      if (it.code) S.code = 1;
      return true;
    }
    case "sell": {
      const mine = S.cy[who];
      if (!mine || !mine.length) return false;
      S.s += carriedVal(H, mine); S.cy[who] = [];
      return true;
    }
    case "cashout": if (who !== ctx.me || S.st !== "fence") return false; win(ctx, H); return true;
    case "pickup": {   // crew-mg2: the valuables a crew member who's gone dropped (all of them, if I can carry them)
      const d = Array.isArray(S.dr) ? S.dr[i | 0] : null, mine = S.cy[who] || [];
      if (!d || !Array.isArray(d.l) || carriedKg(H, mine) + carriedKg(H, d.l) > CARRY_KG) return false;
      S.cy[who] = mine.concat(d.l);
      S.dr.splice(i | 0, 1);
      return true;
    }
  }
  return false;
}
function startCount(D) { const S = D.S; if (S.al === 0) { S.al = 1; S.at = ROB.alarmSec; } }
function goLoud(ctx, H, msg) {
  const D = ctx.data, S = D.S;
  if (!S || S.al === 3) return;
  S.al = 3; S.at = 0;
  S.pt = ROB.police[0] + D.rng() * (ROB.police[1] - ROB.police[0]);
  if (D.sq) for (const p of D.sq.peds) p.mgAlert = true;
  flash(msg || "THE ALARM IS RINGING", "#ff6b5c", 2.4);
}
function win(ctx, H) {
  const S = ctx.data.S;
  if (S.won) return;
  S.won = 1; S.loot = S.c + S.s; S.st = "won";
  flash(`CLEAN GETAWAY · $${S.loot.toLocaleString("en-US")}`, "#9fe870", 2.6);
}

// the guards: a squad of borrowed peds with their own step (patrol, view cone, then fight when it's loud)
function spawnGuards(ctx, H) {
  const D = ctx.data, T = H.T;
  if (!T.guards) return;
  let n = T.guards + Math.max(0, ctx.members.length - 1);   // 37.8: guard numbers scale with the crew
  if (D.S.n) n -= 1;                                        // fewer people home at night
  n = Math.max(1, Math.min(ROB.maxGuards, n));
  const pts = H.tpl.patrol, Y = H.origin.y;
  D.sq = guardSquad(ctx, H);
  for (let k = 0; k < n; k++) {
    const a = pts[k % pts.length], w = W(H, a[0], a[1]);
    const p = spawnEnemy(D.sq, "gunman", w.x, w.z, { name: "guard" + k, look: GUARD_LOOK });
    if (!p) break;
    p.pos.y = Y; p.mgWp = k % pts.length; p.mgWait = 0; p.mgAlert = false;
  }
}
const GUARD_LOOK = { skin: [0xe0ac7e, 0xc68642, 0x8d5524], top: [0x1f2a3a], bot: [0x1d1f26], hair: [0x1a1a1f] };
function guardSquad(ctx, H) {
  const sq = newSquad({ nav: {}, brains: new Map(), targets: () => playerTargets(ctx, !ctx.done), rivalStep: (S, p, dt, hit) => guardStep(ctx, H, S, p, dt, hit) });
  sq.frozen = false;
  return sq;
}
// crew-mg: the leader's game left the run: this game hosts it now, from the old host's last state (the house's alarm,
// what's taken and carried, the cash and sales) and its guards where they stood (the living ones; alert once loud)
function adoptRobbery(ctx, last) {
  const D = ctx.data, H = D.H, S = hostCopy(last);
  if (!S || !H) return;
  D.S = S;
  if (D.sq) { endSquad(D.sq); D.sq = null; }
  clearHostEnemies();
  if (Array.isArray(last.e) && last.e.length) {
    const pts = H.tpl.patrol;
    D.sq = guardSquad(ctx, H);
    adoptSquad(D.sq, last.e, { extra: (row, i) => ({ name: "guard" + i, look: GUARD_LOOK }),
      after: (p, row, i) => { p.pos.y = H.origin.y; p.mgWp = i % pts.length; p.mgWait = 0; p.mgAlert = S.al === 3; } });
  }
}
const _o = new THREE.Vector3(), _d = new THREE.Vector3();
function guardStep(ctx, H, S, p, dt, hit) {
  const Y = H.origin.y, N = H.nav, D = ctx.data;
  p.pos.y = Y;
  if (p.mgDead) return 0;
  const [lx, lz] = local(H, p.pos.x, p.pos.z);
  const move = (tx, tz, spd) => {   // local target
    const dx = tx - lx, dz = tz - lz, dd = Math.hypot(dx, dz);
    if (dd < 0.05) return 0;
    const s = Math.min(spd * dt, dd), mx = (dx / dd) * s, mz = (dz / dd) * s;
    p.pos.x += H.mirror ? -mx : mx; p.pos.z += mz;
    const hx = H.mirror ? -dx : dx;
    let dh = Math.atan2(hx, dz) - p.heading; while (dh > Math.PI) dh -= Math.PI * 2; while (dh < -Math.PI) dh += Math.PI * 2;
    p.heading += dh * Math.min(1, 8 * dt);
    return spd;
  };
  if (!p.mgAlert) {   // patrol: point to point, a look round at each
    p.mgAim = false;
    const pts = H.tpl.patrol, a = pts[p.mgWp % pts.length];
    if (p.mgWait > 0) { p.mgWait -= dt; p.heading += dt * 0.6 * Math.sin(p.mgWait * 2); return 0; }
    if (Math.hypot(a[0] - lx, a[1] - lz) < 0.4) { p.mgWp = (p.mgWp + 1) % pts.length; p.mgWait = 1.5; return 0; }
    const nx = N.see(lx, lz, a[0], a[1]) ? a : N.next(N.to(p.mgWp % pts.length, a), lx, lz) || a;
    return move(nx[0], nx[1], ROB.patrol);
  }
  // loud: the nearest player in the house; shoot with a clear line, else close in
  let tg = null, bd = 1e9;
  for (const t of S.T || []) {
    if (!t.alive || !insideBox(H, t.x, t.y || 0, t.z)) continue;
    const d = Math.hypot(t.x - p.pos.x, t.z - p.pos.z);
    if (d < bd) { bd = d; tg = t; }
  }
  if (!tg) { p.mgAim = false; return 0; }
  const [tx, tz] = local(H, tg.x, tg.z);
  if (bd < ROB.range && N.see(lx, lz, tx, tz)) {
    const hx = tg.x - p.pos.x, hz = tg.z - p.pos.z;
    let dh = Math.atan2(hx, hz) - p.heading; while (dh > Math.PI) dh -= Math.PI * 2; while (dh < -Math.PI) dh += Math.PI * 2;
    p.heading += dh * Math.min(1, 10 * dt);
    p.mgAim = true;
    p.mgCd = (p.mgCd || 0) - dt;
    if (p.mgCd <= 0 && Math.abs(dh) < 0.3) {
      p.mgCd = ROB.shoot[0] + D.rng() * (ROB.shoot[1] - ROB.shoot[0]);
      p.mgFired = (p.mgFired || 0) + 1;
      _o.set(p.pos.x + Math.sin(p.heading) * 0.5, Y + 1.4, p.pos.z + Math.cos(p.heading) * 0.5);
      _d.set(tg.x, Y + 1.2, tg.z);
      try { muzzleFlash(_o, false); addTracer(_o, _d, true); } catch { /* no effects headless */ }
      if (D.rng() < ROB.acc - bd * 0.01) hit(tg);
    }
    return 0;
  }
  p.mgAim = false;
  const nx = N.next(N.fields.get("chase"), lx, lz);
  return nx ? move(nx[0], nx[1], ROB.chase) : 0;
}
// host: does a guard see a player (stealth); the meter fills, at 1 it goes loud
function watch(ctx, H, dt) {
  const D = ctx.data, S = D.S, sq = D.sq;
  if (!sq || S.al === 3) return;
  let rate = 0;
  for (const p of sq.peds) {
    if (p.mgDead) continue;
    if (p.mgHp0 && p.hp < p.mgHp0 - 0.5) { goLoud(ctx, H, "A GUARD RAISED THE ALARM"); return; }   // hurt and still up: they shout
    const [gx, gz] = local(H, p.pos.x, p.pos.z);
    for (const t of sq.T || []) {
      if (!t.alive || !insideBox(H, t.x, t.y || 0, t.z)) continue;
      const dx = t.x - p.pos.x, dz = t.z - p.pos.z, d = Math.hypot(dx, dz);
      if (d > ROB.view) continue;
      let da = Math.atan2(dx, dz) - p.heading; while (da > Math.PI) da -= Math.PI * 2; while (da < -Math.PI) da += Math.PI * 2;
      if (d > 1.6 && Math.abs(da) > ROB.cone) continue;
      const [tx, tz] = local(H, t.x, t.z);
      if (!N_see(H, gx, gz, tx, tz)) continue;
      let r = (1.25 - d / ROB.view) * ROB.seeRate * (d < 1.6 ? 3 : 1);
      if (t.me && stanceLow()) r *= ROB.crouchK;
      if (S.n) r *= ROB.nightK;
      rate = Math.max(rate, r);
    }
    if (D.task && D.task.kind === "drill" && Math.hypot(p.pos.x - myPos().x, p.pos.z - myPos().z) < 8) rate = Math.max(rate, ROB.drillNoise);
  }
  S.sus = rate > 0 ? Math.min(1, S.sus + rate * dt) : Math.max(0, S.sus - ROB.calm * dt);
  if (S.sus >= 1) goLoud(ctx, H, "A GUARD SPOTTED YOU");
}
const N_see = (H, ax, az, bx, bz) => H.nav.see(ax, az, bx, bz);

// host: once a frame while the run is on (even if I'm out: my friends play on until it ends)
function hostTick(ctx, H, dt) {
  const D = ctx.data, S = D.S;
  if (!S || S.won || S.lost) return;
  if (S.al === 1) { S.at -= dt; if (S.at <= 0) goLoud(ctx, H, "THE ALARM WENT OFF"); }
  if (S.al === 3 && !S.pol) { S.pt -= dt; if (S.pt <= 0) { S.pol = 1; flash("THE POLICE ARE HERE", "#6aa8ff", 2.4); } }
  if (D.sq) {
    tickSquad(D.sq, dt);
    if (S.al === 3) {   // loud: one field to the players in the house, for every guard, a few times a second
      D.flowT = (D.flowT || 0) - dt;
      if (D.flowT <= 0) {
        D.flowT = 0.4;
        const src = (D.sq.T || []).filter((t) => t.alive && insideBox(H, t.x, t.y || 0, t.z)).map((t) => local(H, t.x, t.z));
        if (src.length) H.nav.flow("chase", src);
      }
    }
    for (const p of D.sq.peds) {   // they stand on the floor up here (a fall would take them to the street)
      if (p.pos.y < H.origin.y) { p.pos.y = H.origin.y; if (p.vel) p.vel.y = 0; }
      if (p.state === "down" && !p.ko && p.timer <= 0) { p.state = "getup"; p.timer = 0.9; }
    }
    watch(ctx, H, dt);
  }
  if (crewDown(ctx)) { S.lost = 1; S.st = "lost"; return; }   // crew-mg: the whole crew is down (not the leader alone)
  // where everyone is: in the house, stars
  let inside = D.in ? 1 : 0, stars = law.stars | 0;
  for (const q of ctx.peers()) {
    if (q.gone || q.done === 2) continue;
    const x = Array.isArray(q.extra) ? q.extra : null;
    if (x) { inside += x[0] ? 1 : 0; stars = Math.max(stars, x[1] | 0); }
  }
  // (crew-mg2: a carrier gone or out for good drops their valuables where they were: any of the crew can pick them up;
  // nowhere known: they go back where they were taken from)
  sweepCarried(ctx, (id) => Array.isArray(S.cy[id]) && S.cy[id].length > 0, (id, at, name) => {
    const l = S.cy[id];
    S.cy[id] = [];
    if (dropLoot(S, at, { l })) flash(`${name} IS DOWN · THEY DROPPED THE VALUABLES · PICK THEM UP`, "#ffd34d", 2.2);
    else { let tk = S.tk; for (const i of l) tk = tk.slice(0, i) + "0" + tk.slice(i + 1); S.tk = tk; }
  });
  const carried = Object.values(S.cy).reduce((s, l) => s + l.length, 0) + (Array.isArray(S.dr) ? S.dr.length : 0);
  if (!S.entered) S.st = "case";
  else if (inside) S.st = "in";
  else if (!S.c && !carried && !S.s) S.st = "case";   // out with nothing: go back in
  else if (stars) S.st = "escape";
  else if (!carried) win(ctx, H);
  else S.st = "fence";
}

// ---------------------------------------------------------------- moving in and out (each player, themselves)
function teleport(x, y, z, h) {
  player.air = null; player.down = 0; player.tumble = null; player.vel.set(0, 0, 0);
  player.pos.set(x, y, z); player.heading = h; player.tilt = 0;
  if (player.rig) { player.rig.g.position.copy(player.pos); player.rig.g.rotation.set(0, h, 0, "YXZ"); }
}
function goIn(ctx, H, via) {
  if (session.mode !== "foot") { flash("ON FOOT ONLY", "#ff6b5c", 1.6); return; }
  const D = ctx.data, at = via === "win" ? winIn(H) : doorIn(H);
  D.held = Math.max(D.held || 0, law.stars | 0);   // nobody sees you in here: your stars wait for you outside
  law.stars = 0; law.heat = 0; law.reports.length = 0; law.contact = false;
  try { clearPolice(); } catch { /* not ready */ }
  teleport(at.x, H.origin.y + 0.02, at.z, via === "win" ? (H.mirror ? Math.PI / 2 : -Math.PI / 2) : Math.PI);
  D.in = 1; D.via = via;
  act(ctx, H, "enter");
}
function goOut(ctx, H, quiet) {
  const D = ctx.data;
  if (!D.in) return;
  D.in = 0; D.task = null;
  const o = D.via === "win" ? { x: H.win.x + Math.sin(H.win.h) * 1.0, z: H.win.z + Math.cos(H.win.h) * 1.0 } : doorOut(H);
  teleport(o.x, landHeightAt(o.x, o.z, 0.5), o.z, D.via === "win" ? H.win.h : H.door.h);
  if (quiet) return;
  if (D.held) { addStars(Math.max(0, D.held - (law.stars | 0))); D.held = 0; }
  stampPolice(ctx);
}
// the police came (60-90 s after it went loud): 2 stars for each player outside, or as they step out
function stampPolice(ctx) {
  const D = ctx.data, sh = shared(ctx);
  if (!sh || !sh.pol || D.in || D.polMe) return;
  D.polMe = 1;
  if ((law.stars | 0) < ROB.stars) addStars(ROB.stars - (law.stars | 0));
}

// ---------------------------------------------------------------- E and ENTER
const near = (a, r = ROB.near) => a && Math.hypot(myPos().x - a.x, myPos().z - a.z) < r;
// the thing E would use right now: { kind, i?, sec, x, z, text }
function useTarget(ctx, H) {
  const D = ctx.data, sh = shared(ctx);
  if (!sh || sh.won || sh.lost) return null;
  const dk = session.mode === "foot" ? dropNear(sh.dr, myPos().x, myPos().y, myPos().z) : -1;   // crew-mg2: dropped valuables
  if (dk >= 0) {
    const d = sh.dr[dk], mine = (sh.cy && sh.cy[ctx.me]) || [], kg = carriedKg(H, d.l);
    if (carriedKg(H, mine) + kg > CARRY_KG) return { kind: "heavy", sec: 0, x: d.x, z: d.z, text: `TOO HEAVY · YOU CARRY ${carriedKg(H, mine)} OF ${CARRY_KG} kg` };
    return { kind: "pickup", i: dk, sec: DROP.sec, x: d.x, z: d.z, text: `PICK UP THE DROPPED VALUABLES (${money(carriedVal(H, d.l))}, ${kg} kg)` };
  }
  if (!D.in) {
    if (session.mode !== "foot") return null;
    const dW = Math.hypot(myPos().x - H.win.x, myPos().z - H.win.z), dD = Math.hypot(myPos().x - H.door.x, myPos().z - H.door.z);
    if (dW < 2.2 && dW < dD) {
      if (!sh.sc && !sh.entered) return { kind: "scout", sec: ROB.scoutSec, ...H.win, text: "LOOK IN THROUGH THE WINDOW (+10%)" };
      if (sh.win) return { kind: "in-win", sec: 0, ...H.win, text: "CLIMB IN" };
      return { kind: "jimmy", sec: ROB.jimmySec, ...H.win, text: "FORCE THE WINDOW (QUIET)" };
    }
    if (dD < 2.4) {
      if (sh.door) return { kind: "in-door", sec: 0, ...H.door, text: "GO IN" };
      return { kind: "pick", sec: H.T.lockSec, ...H.door, text: "PICK THE LOCK (QUIET)" };
    }
    return null;
  }
  const items = itemsOf(H);
  let best = null, bd = ROB.near;
  for (let i = 0; i < items.length; i++) {
    if (sh.tk[i] === "1") continue;
    const it = items[i], d = Math.hypot(myPos().x - it.x, myPos().z - it.z);
    if (d >= bd) continue;
    bd = d;
    if (it.kind === "safe") best = sh.code ? { kind: "keypad", i, sec: ROB.keypadSec, x: it.x, z: it.z, text: "OPEN THE SAFE (YOU HAVE THE CODE)" }
      : { kind: "drill", i, sec: H.T.drillSec, x: it.x, z: it.z, text: "DRILL THE SAFE" };
    else if (it.kind === "valuable") best = { kind: "grab", i, sec: 0.6, x: it.x, z: it.z, text: `TAKE THE ${it.name.toUpperCase()} ($${it.value.toLocaleString("en-US")}, ${it.kg} kg)` };
    else best = { kind: "search", i, sec: ROB.searchSec, x: it.x, z: it.z, text: `SEARCH THE ${it.name.toUpperCase()}` };
  }
  if (best) return best;
  const pa = panelAt(H);
  if (sh.al === 1 && near(pa)) return { kind: "panel", sec: ROB.panelSec, ...pa, text: "CUT THE ALARM" };
  const di = doorIn(H), wi = winIn(H);
  if (near(di, 1.4)) return { kind: "out", sec: 0, ...di, text: "GO OUT" };
  if ((sh.win || D.via === "win") && near(wi, 1.4)) return { kind: "out", sec: 0, ...wi, text: "CLIMB OUT" };
  return null;
}
function onUse(ctx, H) {
  const D = ctx.data;
  if (D.task) return true;
  const u = useTarget(ctx, H);
  if (!u) return false;
  if (u.kind === "heavy") { flash(u.text, "#ff6b5c", 2); return true; }
  if (u.kind === "grab") {   // too heavy: say so before trying
    const sh = shared(ctx), mine = (sh.cy && sh.cy[ctx.me]) || [], it = itemsOf(H)[u.i];
    if (carriedKg(H, mine) + it.kg > CARRY_KG) { flash(`TOO HEAVY · YOU CARRY ${carriedKg(H, mine)} OF ${CARRY_KG} kg`, "#ff6b5c", 2); return true; }
  }
  if (!u.sec) { done(ctx, H, u); return true; }
  D.task = { ...u, t: 0 };
  return true;
}
function done(ctx, H, u) {
  switch (u.kind) {
    case "scout": act(ctx, H, "scout"); flash("SCOUTED · GUARDS, PANEL AND SAFE MARKED", "#9fe870", 2.2); ctx.data.scoutedMe = 1; break;
    case "pick": act(ctx, H, "pick"); goIn(ctx, H, "door"); break;
    case "jimmy": act(ctx, H, "jimmy"); goIn(ctx, H, "win"); break;
    case "in-door": goIn(ctx, H, "door"); break;
    case "in-win": goIn(ctx, H, "win"); break;
    case "out": goOut(ctx, H); break;
    case "panel": act(ctx, H, "panel"); break;
    case "search": case "grab": case "keypad": case "drill": act(ctx, H, "take", u.i); break;
    case "pickup": act(ctx, H, "pickup", u.i); break;
  }
}
function onEnter(ctx, H) {
  const D = ctx.data, sh = shared(ctx);
  if (!sh || sh.won || sh.lost) return true;
  if (!D.in && near(H.door, 2.4) && !sh.door && session.mode === "foot") { act(ctx, H, "kick"); goIn(ctx, H, "door"); return true; }
  if (ctx.owner && sh.st === "fence") { act(ctx, H, "cashout"); return true; }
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
  // fell out of the house somehow, or respawned: back to the street side
  if (D.in && !insideBox(H, player.pos.x, player.pos.y, player.pos.z)) {   // respawned elsewhere, or out of the rooms somehow
    if (player.pos.y > H.origin.y - 3) goOut(ctx, H); else { D.in = 0; D.task = null; }
  }
  if (D.in) { if (law.stars || law.heat || law.reports.length) { D.held = Math.max(D.held || 0, law.stars | 0); law.stars = 0; law.heat = 0; law.reports.length = 0; } }
  else stampPolice(ctx);
  // a timed job (lock, window, search, safe, panel): stand still by it
  if (D.task) {
    const T = D.task;
    if (!near(T, ROB.near + 0.6) || session.mode !== "foot" || (T.kind !== "pickup" && T.i != null && sh.tk[T.i] === "1") || (T.kind === "pickup" && !(sh.dr && sh.dr[T.i]))) { D.task = null; flash("STOPPED", "#ffd38a", 1); }
    else { T.t += dt; if (T.t >= T.sec) { D.task = null; done(ctx, H, T); } }
  }
  // carrying slows you
  const mine = (sh.cy && sh.cy[ctx.me]) || [], kg = carriedKg(H, mine), cv = carriedVal(H, mine);
  if (kg > 0 && session.mode === "foot") {
    const f = 1 - ROB.slow * (kg / CARRY_KG), a = 1 - Math.exp(-10 * dt), k = Math.max(0, (1 - a / f) / (1 - a));
    player.vel.x *= k; player.vel.z *= k;
  }
  // sell at the fence
  if (sh.st === "fence" && mine.length && !D.in && !(law.stars | 0)) {
    const f = session.mode === "foot" ? player.pos : car.pos;
    if (atFence(f.x, f.z) && !D.sold) { D.sold = 1; act(ctx, H, "sell"); flash(`SOLD TO THE FENCE · ${money(cv)}`, "#9fe870", 2.2); }
  }
  if (!mine.length) D.sold = 0;
  robTrack(ctx, H, sh);   // 40.6: the tracker's step (the fence is its last step's target: the yellow route)
  showDrops(D, sh.dr);   // crew-mg2
  ctx.setExtra([D.in ? 1 : 0, law.stars | 0]);
  ctx.setScore(sh.c + sh.s);
  ctx.hud(hudLine(ctx, H, sh, kg, cv));
}
function hudLine(ctx, H, sh, kg, cv) {
  const D = ctx.data, u = D.task ? null : useTarget(ctx, H), parts = [];
  const tag = `${sh.sc ? "SCOUTED +10% · " : ""}${sh.n ? "NIGHT +20% · " : ""}`;
  if (D.task) parts.push(`<b>${D.task.text}</b> ${bar(D.task.t / D.task.sec, "#ffd34d")}`);
  else if (u) parts.push(`<b>E</b> — ${u.text}`);
  if (sh.st === "case") parts.push(sh.door || sh.win ? "the way in is open" : "front door: E pick the lock · ENTER kick it in (loud) · side window: E look in, then E force it");
  if (sh.al === 1) parts.push(`<b style="color:#ffb347">ALARM ${Math.ceil(sh.at)}s — cut the panel by the door</b>`);
  if (sh.al === 3) parts.push(sh.pol ? `<b style="color:#6aa8ff">POLICE OUTSIDE</b>` : `<b style="color:#ff6b5c">LOUD · POLICE IN ${Math.ceil(sh.pt)}s</b>`);
  else if (sh.g && D.in) parts.push(`seen ${bar(sh.sus, sh.sus > 0.6 ? "#ff6b5c" : "#ffb347")}`);
  if (sh.st === "escape") parts.push(`<b style="color:#ff6b5c">LOSE THE COPS</b>`);
  if (sh.st === "fence") {
    const s = fenceSpot(), f = myPos();
    parts.push(kg ? `<b>TAKE THE VALUABLES TO THE FENCE</b> (${money(cv)}) · ${Math.round(Math.hypot(s.x - f.x, s.z - f.z))} m` : "the crew is taking the valuables to the fence");
    if (ctx.owner) parts.push("ENTER — cash out now (leave the unsold valuables)");
  }
  const tl = ctx.left;
  return `${tag}cash ${money(sh.c)}${sh.s ? ` · fenced ${money(sh.s)}` : ""}${kg ? ` · carrying ${kg}/${CARRY_KG} kg` : ""}${Number.isFinite(tl) ? ` · ${actFmt(Math.max(0, tl))} left` : ""}<br>${parts.join(" · ")}`;
}

// ---------------------------------------------------------------- the activities (one per house)
let registered = false;
export const ROB_DEFS = [];
export function registerRobbery() {
  if (registered) return;
  registered = true;
  registerFence();
  if (!NEWMAP) return;   // the old map (?map=old) has none of these plots: no robbery houses there
  for (const def of HOUSES) {
    const T = ROBBERY_TIERS[def.tier];
    definePlace({ id: def.id, name: def.name.toUpperCase(), r: ROB.startR, col: ROB.col,
      at: () => { const H = houseOf(def.id); return H ? [H.start.x, H.start.z] : [def.near[0], def.near[1]]; },
      h: () => { const H = houseOf(def.id); return H ? H.door.h : 0; } });
    ROB_DEFS.push(registerActivity({
      id: def.id, name: def.name.toUpperCase(), col: ROB.col, min: 1, max: 4, solo: true, needs: "foot",
      blurb: `${T.label}-tier house robbery for ${HOUSE_CONTACT_NAME[def.contact] || "Nadia Voss"}.`,
      noPolice: false, noCheats: true, noWeapons: false, noPvp: true, restore: false,
      duration: T.maxTime - 60, scoreLabel: "LOOT", lowWins: false, trackDepartures: true,
      rules: () => [
        "Optional: look in through the side window first (+10%). Night jobs pay 20% more.",
        "Pick the lock or force the window and cut the alarm panel inside 30 s, or kick the door in: the police come a minute later.",
        T.guards ? "Guards patrol inside: stay out of their sight (crouch helps). Search the drawers, take the valuables, open the safe." : "Nobody home: search the drawers, take the valuables, open the safe.",
        "Get out and lose any stars. Cash pays at once; take the valuables to the fence across town.",
      ],
      canStart: () => (houseOf(def.id) ? "" : "THIS HOUSE ISN'T ON THIS MAP"),
      objectives: (ctx) => robSteps(ctx, def),   // 40.6: the same eight steps at every house, with its own targets
      setup(ctx) {
        const H = houseOf(def.id), D = ctx.data;
        buildInterior(H);
        activate(H, true);
        D.H = H; D.in = 0; D.task = null; D.held = 0; D.polMe = 0; D.sold = 0;
        let seed = ctx.seed || 1;
        D.rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
        if (ctx.owner) {
          D.S = { st: "case", door: 0, win: 0, al: 0, at: 0, pt: 0, pol: 0, tk: "0".repeat(itemsOf(H).length), c: 0, s: 0, cy: {}, sc: 0, n: isNight() ? 1 : 0,
            code: 0, sus: 0, g: 0, entered: 0, won: 0, lost: 0, loot: 0 };
        }
        flash(def.name.toUpperCase(), ROB.col, 2);
      },
      onGo(ctx) {
        const D = ctx.data, H = D.H;
        if (ctx.owner && D.S) { D.S.n = isNight() ? 1 : 0; spawnGuards(ctx, H); D.S.g = D.sq ? D.sq.peds.length : 0; }
      },
      step: (dt, ctx) => step(dt, ctx, ctx.data.H),
      adoptHost: adoptRobbery,   // crew-mg: the host hand-over
      yieldHost(ctx) { yieldSquads(ctx.data); },   // crew-mg2: a returning old host gives its guards back
      onUse: (ctx) => onUse(ctx, ctx.data.H),
      onEnter: (ctx) => onEnter(ctx, ctx.data.H),
      hostNet(ctx) {
        const S = ctx.data.S;
        if (!S) return null;
        return { ...S, at: Math.round(S.at * 10) / 10, pt: Math.round(S.pt * 10) / 10, sus: Math.round(S.sus * 100) / 100, e: ctx.data.sq ? squadNet(ctx.data.sq) : [] };
      },
      onDirect(m, ctx, from) {
        if (m.rob) { if (ctx.owner) apply(ctx, ctx.data.H, m.a, m.i, from); return; }
        if (m.k === "mg") mgHurt(m);
      },
      result: (ctx) => ctx.done === 1 && !!(shared(ctx) && shared(ctx).won),
      // 37.5 bridge: the job's loot (the leader's game) and its bonus flags; the server caps and checks both
      missionLoot: (ctx) => { const S = ctx.data.S; return S && S.won ? S.loot : 0; },
      missionFlags: (ctx) => { const S = ctx.data.S; return S && S.won ? [S.sc && "scouted", S.n && "night"].filter(Boolean) : []; },
      winText: "CLEAN GETAWAY",
      resultSummary: (ctx) => { const sh = shared(ctx); return sh ? `cash ${money(sh.c)} · fenced ${money(sh.s)}${sh.sc ? " · scouted" : ""}${sh.n ? " · night" : ""}` : ""; },
      onEnd(ctx) { tidy(ctx); },
      cleanup(ctx) { tidy(ctx); },
    }));
  }

  // the host keeps the house going (guards, alarm, police timer) while the run is on; everyone sees the inside
  onActivityTick((dt, now, myDef, myPhase) => {
    const f = myPos();
    if (f) stepFence(f.x, f.z);
    const c = actCur();
    if (!c || !ROB_DEFS.includes(myDef) || !c.ctx) return;
    const ctx = c.ctx, D = ctx.data, H = D.H;
    if (!H) return;
    const live = myPhase === "count" || myPhase === "run";
    if (live) showMarks(ctx, H);
    if (ctx.owner && myPhase === "run") hostTick(ctx, H, dt);
    if (D.in && (myPhase !== "run" || ctx.done)) { if (player.pos.y < H.origin.y - 3) D.in = 0; }
  });
  // a friend: the host's guards, drawn and shootable
  onActivityNetTick((dt) => {
    const c = actCur(), ctx = c && c.ctx;
    const mine = c && ROB_DEFS.includes(c.def) && (c.phase === "count" || c.phase === "run") && ctx && !ctx.owner;
    if (!mine) { if (c && ROB_DEFS.includes(c.def) && hostRigCount()) clearHostEnemies(); return; }
    const h = ctx.host();
    if (h && h.d && h.d.e) showHostEnemies(h.d.e, h.p);
    stepHostEnemies(dt);
  });
}
// markers over what's left to search (once scouted: the safe and panel too), the valuables still in place
function showMarks(ctx, H) {
  const sh = shared(ctx);
  if (!sh || !H.loose) return;
  const D = ctx.data, items = itemsOf(H);
  for (let i = 0; i < items.length; i++) {
    const g = H.loose[i], left = sh.tk[i] !== "1";
    g.visible = true;
    if (g.userData.item) g.userData.item.visible = left;
    g.userData.mark.visible = left && !!D.in;
  }
}
function tidy(ctx) {
  const D = ctx.data, H = D.H;
  hideDrops(D);
  if (D.in) goOut(ctx, H, true);
  if (D.sq) { endSquad(D.sq); D.sq = null; }
  clearHostEnemies();
  D.task = null;
  activate(H, false);
}
// ---------------------------------------------------------------- 40.6: the objective tracker
// one step list for every house (the targets are the house's own): scout, in, the panel, search, the safe, out, the
// cops, the fence. The current step comes from the shared state every frame (robTrack), so the crew sees the same.
export const ROB_STEPS = Object.freeze(["scout", "in", "panel", "search", "safe", "out", "cops", "fence"]);
// (ctx null: the list as the board or a check reads it before a run)
function robSteps(ctx, def) {
  const H = (ctx && ctx.data.H) || houseOf(def.id), run = (f) => (H && ctx ? f : null);
  return [
    { id: "scout", text: "Look in the side window (optional)", at: xz(H && H.win) },
    { id: "in", text: "Pick the lock or kick the door in", at: xz(H && H.door), kind: "steal" },
    { id: "panel", text: "Cut the alarm panel", at: H ? xzy(panelAt(H), H.origin.y) : null, kind: "hack" },
    { id: "search", text: "Search the house", at: run(() => robNext(ctx)), kind: "collect" },
    { id: "safe", text: "Open the safe", at: run(() => xzy(itemsOf(H).find((it) => it.kind === "safe"), H.origin.y)), kind: "steal" },
    { id: "out", text: "Get out of the house", at: run(() => xzy(ctx.data.via === "win" ? winIn(H) : doorIn(H), H.origin.y)), kind: "escape" },
    { id: "cops", text: "Lose the cops", kind: "escape" },
    { id: "fence", text: "Sell the valuables at the fence", at: () => xz(fenceSpot()), kind: "deliver" },
  ];
}
// what's left to search (cash, and valuables I can still carry), by index
function robLeft(ctx, H, sh) {
  const items = itemsOf(H), mine = (sh.cy && sh.cy[ctx.me]) || [], kg = carriedKg(H, mine), out = [];
  items.forEach((it, i) => { if (sh.tk[i] !== "1" && (it.kind === "cash" || (it.kind === "valuable" && kg + it.kg <= CARRY_KG))) out.push(i); });
  return out;
}
// the search step's target: the nearest thing left to search inside, the door from outside
function robNext(ctx) {
  const D = ctx.data, H = D.H, sh = shared(ctx);
  if (!D.in || !sh) return xz(H.door);
  let best = null, bd = Infinity;
  for (const i of robLeft(ctx, H, sh)) { const it = itemsOf(H)[i], d = Math.hypot(it.x - player.pos.x, it.z - player.pos.z); if (d < bd) { bd = d; best = it; } }
  return best ? xzy(best, H.origin.y) : xz(H.door);
}
function robTrack(ctx, H, sh) {
  const D = ctx.data, items = itemsOf(H), si = items.findIndex((it) => it.kind === "safe");
  const all = items.filter((it) => it.kind !== "safe").length, took = items.filter((it, i) => it.kind !== "safe" && sh.tk[i] === "1").length;
  let k;
  if (sh.st === "fence") k = 7;
  else if (sh.st === "escape") k = 6;
  else if (!sh.entered) k = sh.sc ? 1 : 0;
  else if (sh.al === 1) k = 2;
  else if (robLeft(ctx, H, sh).length) k = 3;
  else if (si >= 0 && sh.tk[si] !== "1") k = 4;
  else k = D.in ? 5 : 3;
  jobStep(ctx, k, k === 3 ? took : null, all);
  // markers: inside, what's left (the safe as a target), the alarm panel while it counts; out front, the window and
  // the door; on the way to the fence, the fence
  jobMarks(ctx, `${D.in ? 1 : 0}|${sh.tk}|${sh.al}|${sh.st}|${sh.entered}|${dropKey(sh.dr)}`, () => robMarks(ctx, H, sh, items).concat(dropMarks(sh.dr, "Dropped valuables")));
}
function robMarks(ctx, H, sh, items) {
  const D = ctx.data;
  if (sh.st === "fence") return [{ at: xz(fenceSpot()), kind: "dropoff", label: "Fence" }];
  if (!sh.entered) return [{ at: xz(H.win), kind: "go", label: "Window" }, { at: xz(H.door), kind: "go", label: "Door" }];
  if (!D.in) return [];
  const list = [];
  items.forEach((it, i) => { if (sh.tk[i] !== "1") list.push({ at: xzy(it, H.origin.y), kind: it.kind === "safe" ? "target" : "pickup", label: it.kind === "safe" ? "Safe" : it.kind === "cash" ? "Cash" : it.name }); });
  if (sh.al === 1) list.push({ at: xzy(panelAt(H), H.origin.y), kind: "target", label: "Alarm panel" });
  return list;
}
export const robberyPlace = (id) => place(id);
// for the checks
export const __test = { itemsOf, panelAt, doorIn, winIn, doorOut, boxes, local, insideBox, apply, robLeft };
export const __build = buildInterior;

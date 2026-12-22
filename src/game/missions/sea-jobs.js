// Online plan 41.8-41.11: the sea heists as real jobs (data: data/sea-jobs.js). Eight activities of the jobs' own
// ids, crew 1-4 (the jobs are crew only for pay: a signed-in player alone plays for no pay, the 37.5 bridge's rule),
// guests for fun with no pay and no API call. Built on C-anchorage's staged scripts (data/sea-2.js, sea-3.js: the
// roles, the paired actions, the barge's path) and the places of 41.5 (isles/anchorage.js, isles/saltpan-rig.js).
//
// Every member's game builds the place while the run is on (the ship at its mooring, the rig, the cash barge: fixed
// spots, the same on every game), walkable (decks) and solid (colliders), and takes it away after. Nothing is built at
// load. Each member gets their own ride by the start (a boat; the Saltpan Rig's role A a helicopter). The leader's game
// (ctx.owner) runs the job: it reads where each member stands (playerTargets: me and the peers) and moves the shared
// state on (hostNet); every game works out its own steps from that state, so a crew's checklists match.
//
// Roles: member 0 of the run is role A, member 1 role B; members 2-3 back them up (fight). Each role has its own steps
// in the parallel parts ("par" blocks). With one active player (a guest alone, or the partner gone) that player does
// A's steps, then B's, and the two-person parts use two-person.js's fallback: the paired presses within 15 s instead of
// 1 s, and the paired holds at 0.55 pace.
//
// Getting aboard: swim (or stop a boat) at a climb point and you go up onto the deck (each player, their own game).
// The rig: ladders between the boat landing, the cargo deck and the helipad (stand at one end for a moment).
import * as THREE from "three";
import { scene } from "../00-scene.js";
import { addCollider, colliders, lastCollider } from "../01-city-layout.js";
import { car, buildHeli, vehicles } from "../04-vehicles.js";
import { player, session } from "../05-player.js";
import { addStars, law } from "../11-wanted.js";
import { flash } from "../14-law-loop.js";
import { addTracer, muzzleFlash } from "../18-combat-core.js";
import { actCur, actFmt, dismountNow, onActivityNetTick, registerActivity, seatNow } from "../activity.js";
import { definePlace } from "../activity-places.js";
import { BOAT_TYPES, buildBoat, clearAt } from "../boat.js";
import { DECKS, addShapedDeck } from "../decks.js";
import { NEWMAP } from "../map-mode.js";
import { clearHostEnemies, endSquad, hostRigCount, newSquad, playerTargets, releaseEnemy, showHostEnemies, spawnEnemy, squadNet, stepHostEnemies, tickSquad } from "../mg-npc.js";
import { killGuard, placeGuard } from "../isles/isle-guards.js";   // crew-mg2: a new host's watch from the old host's
import { foeMarks } from "../obj-run.js";
import { SWIM, stopSwim } from "../swim.js";
import { stanceLow } from "../stance.js";
import { createWatch, endIsleResponse, isleNight, kingfisherWatch, startIsleResponse } from "../isles/guard-live.js";
import { WATER_Y } from "../water.js";
import { ANCHORAGE_SPEC } from "../isles/anchorage.js";
import { KF, LADDER, gullGround, isleAnchorage, isleForce, isleObj, isleSet, kingPt } from "../isles/isle-world.js";
import { GULL_ROCK_SPEC } from "../isles/gull-rock.js";
import { WRECK_SPEC } from "../isles/wreck.js";
import { tod } from "../03-time-weather.js";
import { createTwoPersonAction, triggerHalf } from "./two-person.js";
import { bargePosition } from "./data/sea-3.js";
import { SEA_JOBS, SEA_JOB_RULES, seaLoot, seaMainPrize } from "./data/sea-jobs.js";
import { cargoStart } from "./cargo-drop.js";
import { dropVehicle, followHost, hostState, rng, speedOf, usd } from "./courier.js";
import { openSea, smuggleStart } from "./smuggle.js";
import { jobMarks, jobRetrack, jobStep } from "./job-steps.js";
import { adoptSquad, hostCopy, soloNow } from "./crew-run.js";   // crew-mg: the last one left does both halves; the host hand-over

export const SJ = { col: "#5fd0ff", startR: 4.5, climbR: 4.2, boatClimbR: 7.5, climbSec: 0.8, ladderSec: 0.9, guardMax: 6, bargeSpeed: 2.5, bargeDelay: 8 };
export function configureSeaJobs(o = {}) { Object.assign(SJ, o); }
const R = SEA_JOB_RULES;
const rr = (a, b) => a + Math.random() * (b - a);

// ---------------------------------------------------------------- the places (built on first use, shown while a run is on)
// A ship: its deck (one walkable level, local x across, z along, `lz` forward is -z), climb points (from the water or
// a stopped boat, `c` -> landing `l`), and the job's spots, all in the ship's own frame (isles/anchorage.js builders).
const SHIPS = {
  superyacht: { deck: 2.875, w: 4.9, z0: -22, z1: 18.5, hull: [[-26, -16, 3.6], [-16, 19.5, 5.25]],
    climbs: [{ id: "stern", c: [0, 22], l: [0, 16.5] }, { id: "chain", c: [1.2, -27], l: [0, -19] }],
    spots: { stern: [0, 16.5], chain: [0, -19], cams: [0, 9.6], power: [1.8, 12.5], safe: [2.6, -3.5], relay: [-1.6, 12.2], extra: [1.8, 14.6], vault: [2.6, -3.5] },
    posts: [{ id: "port", route: [[-3, -17], [-3, 14]] }, { id: "stbd", route: [[3, 14], [3, -17]] }],
    esc: [[0, 30], [-8, 27], [8, 27], [0, 36]] },
  freighter: { deck: 4.9, w: 7.1, z0: -36, z1: 36, hull: [[-37, 37, 7.5]],
    climbs: [{ id: "port", c: [-10.5, 0], l: [-5.5, 0] }, { id: "starboard", c: [10.5, 0], l: [5.5, 0] }],
    spots: { manifest: [0, 17.5], rows: [[6.2, -20], [6.2, -8], [6.2, 4]], crane: [-2.2, 13.5], cover: [-1, 9], extra: [3, 17.5], alongside: [-14, 0] },
    posts: [{ id: "bow", route: [[-5, 30], [5, 30], [5, 22], [-5, 22]] }, { id: "stern", route: [[5, -30], [-5, -30], [-5, -22], [5, -22]] }, { id: "mid", route: [[-6, -12], [-6, 12]] }],
    esc: [[-16, 6], [16, 6], [-16, -6], [16, -6]] },
  casino_boat: { deck: 3.375, w: 6.6, z0: -27, z1: 27, hull: [[-28, 28, 7]],
    climbs: [{ id: "gangway", c: [8.8, -20], l: [5.8, -20] }, { id: "below", c: [0, -30.5], l: [0, -24.5], swimOnly: true }],
    spots: { gangway: [5.8, -20], below: [0, -24.5], table: [0, -8], crewCard: [-5.6, 21], doorA: [-2.4, 11.4], doorB: [2.4, 11.4], cage: [0, 13.4], extra: [3, -12] },
    posts: [{ id: "aft", route: [[-4, 16], [4, 16], [4, 24], [-4, 24]] }, { id: "fore", route: [[-4, -14], [4, -14]] }],
    esc: [[0, 34], [-10, 30], [10, 30], [0, 40]] },
};
// the places: the Anchorage (its buoys; the ships while their run is on) and the Saltpan Rig are in the world now
// (isles/isle-world.js builds them near and keeps them solid near; a run holds its place with isleForce)
const site = { get anch() { return isleObj("anchorage"); }, rig: null, barge: null, launch: null };
// the ship frame: local (lx, lz) <-> world
function shipFrame(kind) {
  const m = ANCHORAGE_SPEC.moorings.find((q) => q.kind === kind), c = ANCHORAGE_SPEC.defaultCenter;
  const wx = c.x + m.offset.x, wz = c.z + m.offset.z, h = m.heading, co = Math.cos(h), si = Math.sin(h);
  const toW = (lx, lz) => ({ x: wx + lx * co + lz * si, z: wz - lx * si + lz * co });
  const toL = (x, z) => { const dx = x - wx, dz = z - wz; return { lx: dx * co - dz * si, lz: dx * si + dz * co }; };
  return { wx, wz, h, toW, toL };
}
const SHIP_STATE = {};   // kind -> { on, F, deckY, deck, cols }
function shipOn(kind, on) {
  const P = SHIPS[kind];
  let st = SHIP_STATE[kind];
  if (!st) {
    const F = shipFrame(kind), y = WATER_Y + P.deck;
    st = SHIP_STATE[kind] = { on: false, F, y, P, deck: null, cols: [] };
    const inside = (x, z) => { const q = F.toL(x, z); return Math.abs(q.lx) <= P.w && q.lz >= P.z0 && q.lz <= P.z1; };
    st.inside = inside;
    // the hull, as solid boxes along its length (boats and swimmers stop at it; the deck is above their tops)
    for (const [a, b, half] of P.hull) {
      const n = Math.max(1, Math.ceil((b - a) / 7));
      for (let i = 0; i < n; i++) {
        const z0 = a + ((b - a) * i) / n, z1 = a + ((b - a) * (i + 1)) / n, pts = [[-half, z0], [half, z0], [-half, z1], [half, z1]].map(([lx, lz]) => F.toW(lx, lz));
        const xs = pts.map((p) => p.x), zs = pts.map((p) => p.z);
        addCollider(Math.min(...xs) + 0.6, Math.max(...xs) - 0.6, Math.min(...zs) + 0.6, Math.max(...zs) - 0.6, y - 0.35, WATER_Y - 2.5);
        lastCollider.off = true; lastCollider.seaJob = kind;
        st.cols.push(lastCollider);
      }
    }
  }
  if (on && !st.on) {
    isleForce("anchorage", true);
    isleAnchorage().setHeistActive(kind, true);
  } else if (!on && st.on) { if (site.anch) site.anch.setHeistActive(kind, false); isleForce("anchorage", false); }
  st.on = !!on;
  for (const c of st.cols) { if (!colliders.includes(c)) addBack(c); c.off = !on; }
  if (on && (!st.deck || !DECKS.includes(st.deck))) {
    const pts = [[-st.P.w, st.P.z0], [st.P.w, st.P.z0], [-st.P.w, st.P.z1], [st.P.w, st.P.z1]].map(([lx, lz]) => st.F.toW(lx, lz));
    const box = [Math.min(...pts.map((p) => p.x)), Math.min(...pts.map((p) => p.z)), Math.max(...pts.map((p) => p.x)), Math.max(...pts.map((p) => p.z))];
    st.deck = addShapedDeck(box, st.y - 0.6, st.y, (x, z) => (st.on && st.inside(x, z) ? st.y : -Infinity), () => st.y - 0.6);
  }
  return st;
}
// (a rebuilt map drops the colliders added after it: put ours back, same object, so the toggles keep working)
function addBack(c) { addCollider(c.x0, c.x1, c.z0, c.z1, c.h, c.y0); const n = lastCollider; colliders.splice(colliders.indexOf(n), 1, c); }
const shipPt = (kind, name, i) => {
  const st = SHIP_STATE[kind] || shipOn(kind, false), s = st.P.spots[name], q = Array.isArray(s[0]) ? s[i | 0] : s, w = st.F.toW(q[0], q[1]);
  return { x: w.x, z: w.z, y: st.y };
};

// the Saltpan Rig: axis aligned; its slabs are decks, the rest colliders (tagged seaJob "rig"), made by isle-world.js
// (in the world near it); the run holds it (built, shown, solid) while it's on
const RIG = { at: { x: 830, z: -60 }, L: { dock: WATER_Y + 1.4, deck: WATER_Y + 10.2, pad: WATER_Y + 16.0, up: WATER_Y + 15.2 } };
function rigOn(on) {
  if (!site.rig) site.rig = { L: RIG.L, on: false, get B() { return isleObj("saltpan-rig"); } };
  const st = site.rig;
  if (on && !st.on) isleForce("saltpan-rig", true);
  else if (!on && st.on) isleForce("saltpan-rig", false);
  st.on = !!on;
  return st;
}
const rigPt = (lx, lz, lvl) => ({ x: RIG.at.x + lx, z: RIG.at.z + lz, y: RIG.L[lvl] });
// ladders: [from, to] both ways (local x, z, level)
const LADDERS = [[[10.5, 10.5, "pad"], [7, 7, "deck"]], [[-27, -3, "deck"], [-33, -4, "dock"]]];
const RIG_CLIMB = { c: [-43, 0], l: [-36, 0, "dock"] };

// the cash barge on the Westwater Cut: a flat hull moving down the channel (sea-3.js bargePosition), its deck moves
// with it (a shaped deck), and anyone standing on it is carried along (each game moves its own player)
const BARGE = { L: 16, W: 6, deck: 1.2 };
function bargeOn(on) {
  if (!site.barge) {
    const g = new THREE.Group(), hull = new THREE.MeshStandardMaterial({ color: 0x3a4148, roughness: 0.8 }), deck = new THREE.MeshStandardMaterial({ color: 0x6b5a3e, roughness: 0.9 });
    const add = (w, h, d, x, y, z, m) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = true; g.add(b); return b; };
    add(BARGE.W, 1.6, BARGE.L, 0, BARGE.deck - 0.8, 0, hull);
    add(BARGE.W - 0.4, 0.1, BARGE.L - 0.4, 0, BARGE.deck + 0.02, 0, deck);
    add(3, 2.2, 3, 0, BARGE.deck + 1.1, BARGE.L / 2 - 2.2, hull);   // the wheelhouse
    const bags = [];
    for (let i = 0; i < 3; i++) bags.push(add(0.9, 0.7, 0.9, -1.4 + i * 1.4, BARGE.deck + 0.4, -3, new THREE.MeshStandardMaterial({ color: 0x2f5f3a, roughness: 0.9 })));
    g.visible = false; scene.add(g);
    const pts = bargePath();
    const box = [Math.min(...pts.map((p) => p[0])) - 14, Math.min(...pts.map((p) => p[1])) - 14, Math.max(...pts.map((p) => p[0])) + 14, Math.max(...pts.map((p) => p[1])) + 14];
    site.barge = { g, bags, on: false, pos: { x: pts[0][0], z: pts[0][1], h: 0 }, dist: 0, box, deck: null };
    site.barge.inside = (x, z) => { const B = site.barge, dx = x - B.pos.x, dz = z - B.pos.z, c = Math.cos(B.pos.h), s = Math.sin(B.pos.h); const lx = dx * c - dz * s, lz = dx * s + dz * c; return Math.abs(lx) <= BARGE.W / 2 && Math.abs(lz) <= BARGE.L / 2; };
  }
  const B = site.barge;
  B.on = !!on; B.g.visible = !!on;
  if (on) { for (const b of B.bags) b.visible = true; placeBarge(0); }
  if (on && (!B.deck || !DECKS.includes(B.deck)))
    B.deck = addShapedDeck(B.box, WATER_Y + BARGE.deck - 0.8, WATER_Y + BARGE.deck, (x, z) => (B.on && B.inside(x, z) ? WATER_Y + BARGE.deck : -Infinity), () => WATER_Y + BARGE.deck - 0.8);
  return B;
}
let PATH = null;
function bargePath() { if (!PATH) { PATH = []; for (let d = 0; ; d += 4) { const p = bargePosition(d); PATH.push([p.x, p.z]); if (p.end || d > 2000) break; } } return PATH; }
// the barge at this distance along the cut: moves the mesh and the deck; returns how far it moved (for whoever stands on it)
function placeBarge(dist) {
  const B = site.barge, p = bargePosition(dist), ox = B.pos.x, oz = B.pos.z;
  B.pos.x = p.x; B.pos.z = p.z; B.pos.h = p.heading; B.dist = dist; B.end = p.end;
  B.g.position.set(p.x, WATER_Y, p.z); B.g.rotation.y = p.heading;
  return { dx: p.x - ox, dz: p.z - oz };
}
const bargeLocal = (lx, lz) => { const B = site.barge, c = Math.cos(B.pos.h), s = Math.sin(B.pos.h); return { x: B.pos.x + lx * c + lz * s, z: B.pos.z - lx * s + lz * c, y: WATER_Y + BARGE.deck }; };
// the bridges over the cut, in order down the channel (found once: decks marked bridge), and the drop point
const CUT = { bridges: null, drop: null };
function cutBridges() {
  if (CUT.bridges) return CUT.bridges;
  const out = [], P = bargePath();
  let run = null;
  for (let i = 0; i < P.length; i++) {
    const [x, z] = P[i];
    let y = -Infinity;
    for (const d of DECKS) if (d.bridge && x >= d.x0 && x <= d.x1 && z >= d.z0 && z <= d.z1) y = Math.max(y, d.ya);
    if (y > -Infinity) { if (!run) run = { pts: [], y }; run.pts.push([x, z, i * 4]); run.y = Math.max(run.y, y); }
    else if (run) { out.push(run); run = null; }
  }
  if (run) out.push(run);
  CUT.bridges = out.map((r) => { const m = r.pts[Math.floor(r.pts.length / 2)]; return { x: m[0], z: m[1], y: r.y, s: m[2] }; });
  return CUT.bridges;
}

// ---------------------------------------------------------------- the jobs' scripts
// a step: { id, text (or textA / textB per role), who: "any" | "all" | "A" | "B", type, ... }; a block is a step or
// { par: [[A's steps], [B's steps]] }. Types: scout (optional, +10%), go, hold (sec), board (on the target's deck),
// pair (two spots at once: two-person.js keycards), duo (B holds, A covers within coverR; alone at the solo pace),
// escape (every active member escapeR from the target), and custom (the job's own test: done(S, M)).
function shipScript(J) {
  const K = J.vessel, sp = (n, i) => () => shipPt(K, n, i), center = () => { const F = shipFrame(K); return { x: F.wx, z: F.wz, y: WATER_Y }; };
  const scout = { id: "scout", text: J.vessel === "freighter" ? "Scout the freighter (optional, +10%)" : J.vessel === "casino_boat" ? "Scout the casino boat (optional, +10%)" : "Scout the yacht from a boat (optional, +10%)", who: "any", type: "scout", at: center, kind: "go" };
  const esc = { id: "escape", text: `Escape: everyone ${R.escapeR} m clear`, who: "all", type: "escape", at: center, kind: "escape" };
  if (K === "superyacht") return [
    scout,
    { id: "uniform", text: "Collect the waiter uniform from the caterer", who: "A", type: "go", at: () => quaySpot(J, "prep"), r: 3, kind: "collect", disguise: true },
    { par: [
      [{ id: "boardA", text: "Board the yacht at the stern", who: "A", type: "board", at: sp("stern"), kind: "go" }],
      [{ id: "boardB", text: "Climb the anchor chain", who: "B", type: "board", at: sp("chain"), kind: "go" },
        { id: "cams", text: "Loop the cameras in the engine room", who: "B", type: "hold", sec: 4, at: sp("cams"), r: 2.6, kind: "hack" },
        { id: "power", text: "Cut the power", who: "B", type: "hold", sec: 4, at: sp("power"), r: 2.6, kind: "hack" }],
    ] },
    { id: "pair", textA: "Turn the safe handle with the relay", textB: "Release the door relay with the handle", who: "pair", type: "pair", at: [sp("safe"), sp("relay")], r: 2.4, kind: "hack", alarm: true },
    { id: "loot", text: "Empty the safe", who: "any", type: "hold", sec: 5, at: sp("vault"), r: 2.6, kind: "collect", loot: true },
    esc,
  ];
  if (K === "freighter") return [
    scout,
    { id: "barge", textA: "Bring the work barge alongside the freighter", textB: "Head out to the freighter", who: "A", type: "go", at: sp("alongside"), r: 9, drive: true, kind: "drive" },
    { par: [
      [{ id: "boardA", text: "Board the freighter", who: "A", type: "board", at: sp("rows", 1), kind: "go" },
        { id: "manifest", text: "Read the manifest at the bridge door", who: "A", type: "hold", sec: 3, at: sp("manifest"), r: 2.6, kind: "hack", alarm: true, reveal: true }],
      [{ id: "boardB", text: "Board the freighter", who: "B", type: "board", at: sp("rows", 1), kind: "go" },
        { id: "row", text: "Find the container the spotter calls", who: "B", type: "hold", sec: 3, at: (S) => shipPt(K, "rows", S ? S.row : 0), r: 3.2, kind: "collect", needs: "read" }],
    ] },
    { id: "crane", textA: "Cover the crane operator", textB: "Run the crane onto the barge", who: "duo", type: "duo", sec: 10, at: sp("crane"), r: 2.8, cover: sp("cover"), coverR: 22, kind: "defend", loot: true },
    { ...esc, text: `Sail the barge ${R.escapeR} m clear` },
  ];
  return [
    scout,
    { id: "invite", text: "Pick up the invitation at the pier kiosk", who: "A", type: "go", at: () => quaySpot(J, "prep"), r: 3, kind: "collect", disguise: true },
    { par: [
      [{ id: "boardA", text: "Board the casino boat by the gangway", who: "A", type: "board", at: sp("gangway"), kind: "go" },
        { id: "table", text: "Play a hand at the manager's table", who: "A", type: "hold", sec: 6, at: sp("table"), r: 3.5, kind: "talk" }],
      [{ id: "boardB", text: "Board from below (swim to the bow)", who: "B", type: "board", at: sp("below"), kind: "go" },
        { id: "crew", text: "Take the crew card on the aft deck", who: "B", type: "hold", sec: 3, at: sp("crewCard"), r: 2.6, kind: "collect" }],
    ] },
    { id: "pair", textA: "Swipe the manager's card with the crew card", textB: "Swipe the crew card with the manager's card", who: "pair", type: "pair", at: [sp("doorA"), sp("doorB")], r: 1.8, kind: "hack", alarm: true },
    { id: "loot", text: "Empty the cash cage", who: "any", type: "hold", sec: 6, at: sp("cage"), r: 2.4, kind: "collect", loot: true },
    { ...esc, text: `Fight off and get ${R.escapeR} m clear` },
  ];
}
function rigScript() {
  const center = () => ({ x: RIG.at.x, z: RIG.at.z, y: WATER_Y }), pad = () => rigPt(20, 20, "pad"), term = () => rigPt(20, -20, "deck");
  return [
    { id: "scout", text: "Scout the rig from the air (optional, +10%)", who: "any", type: "scout", at: center, kind: "go" },
    { par: [
      [{ id: "land", text: "Land on the helipad and get out", who: "A", type: "custom", at: pad, kind: "go", done: (S, M) => M.A && onRig(M.A, "pad", 11) },
        { id: "ladder", text: "Take the ladder down to the server room", who: "A", type: "go", at: term, r: 6, kind: "go" }],
      [{ id: "dock", text: "Bring your boat to the rig's boat landing", who: "B", type: "custom", at: () => rigPt(-36, 0, "dock"), kind: "go", skipSolo: true, done: (S, M) => M.B && rigBoard(M.B) }],
    ] },
    { id: "download", textA: "Run the server download", textB: "Hold the rig: stairs, helipad and landing", who: "duo", type: "duo", sec: 45, at: term, r: 2.6, cover: () => rigPt(0, 0, "deck"), coverR: 60, coverTest: (t) => rigBoard(t), main: "A", kind: "hack", alarm: true, waves: 3, loot: true },
    { id: "heli", text: "Everyone back to the helicopter", textB: "Get clear: back to your boat or the helicopter", who: "A", type: "custom", at: pad, kind: "escape", done: (S, M) => M.A && !M.A.foot },
    { id: "escape", text: `Fly ${R.escapeR} m clear of the rig`, textB: `Get ${R.escapeR} m clear of the rig`, who: "all", type: "escape", at: center, kind: "escape" },
  ];
}
function cutScript() {
  const br = () => { const b = cutBridges()[0]; return b ? { x: b.x, z: b.z, y: b.y } : null; };
  const barge = () => (site.barge ? { x: site.barge.pos.x, z: site.barge.pos.z, y: WATER_Y + BARGE.deck } : null);
  return [
    { par: [
      [{ id: "bridge", text: "Get onto the bridge over the cut", who: "A", type: "custom", at: br, kind: "go", done: (S, M) => (M.A && onBarge(M.A)) || (M.A && nearBridge(M.A)) },
        { id: "drop", text: "Drop onto the cash barge", who: "A", type: "custom", at: barge, kind: "go", done: (S, M) => M.A && onBarge(M.A) }],
      [{ id: "follow", text: "Follow the barge in the speedboat", who: "B", type: "custom", at: barge, kind: "drive", done: (S, M) => !!M.B && !!site.barge && Math.hypot(M.B.x - site.barge.pos.x, M.B.z - site.barge.pos.z) < 40 }],
    ] },
    { id: "bags", textA: "Throw the bags overboard", textB: "Fish the bags out of the water", who: "any", type: "custom", at: barge, kind: "collect", done: (S) => S.got >= 3 },
    { id: "police", text: "Lose the police", who: "any", type: "custom", at: null, kind: "escape", done: () => !(law.stars | 0) },
    { id: "meet", text: "Meet at the drop point", who: "all", type: "go", at: () => cutDrop(), r: 10, kind: "deliver" },
  ];
}
// Kingfisher Island (41.11): the three preps in the run (the launch, the rotation, the charge), then at night the
// blackout, overwatch from a tower while the runner crosses, the breaker outside and the panel inside together (the
// vault under the mansion: isle-world.js's stairs), the vault, out by sea or in the island's helicopter
export const KFJ = { tower: "tower-sw", scout: [200, 420], escR: 430, cross: [32, -12], extra: [4, -13], heli: 0x2b2f36, launch: 0x1d2329 };
const kfSpot = (lx, lz, y) => ({ x: kingPt("center").x + lx, z: kingPt("center").z + lz, y });
const inVault = (e) => !!e && e.foot && e.y < KF.vaultY + 1.6 && e.x >= kingPt("center").x + KF.vault.x0 && e.x <= kingPt("center").x + KF.vault.x1 && e.z >= kingPt("center").z + KF.vault.z0 && e.z <= kingPt("center").z + KF.vault.z1;
function isleScript() {
  const P = (n) => () => kingPt(n), center = P("center"), tower = P(KFJ.tower);
  return [
    { id: "scout", text: "Scout the compound from the water (optional, +10%)", who: "any", type: "scout", at: center, band: KFJ.scout, kind: "go" },
    { id: "launch", text: "Steal the quiet launch at the boatyard", who: "A", type: "custom", at: () => (site.launch ? { x: site.launch.pos.x, z: site.launch.pos.z, y: WATER_Y } : null), kind: "drive",
      done: (S, M) => !!M.A && !M.A.foot && !!site.launch && Math.hypot(M.A.x - site.launch.pos.x, M.A.z - site.launch.pos.z) < 3 },
    { par: [
      [{ id: "berth", text: "Bring the launch in at the quiet berth", who: "A", type: "go", drive: true, at: P("berth"), r: 16, kind: "drive" },
        { id: "charge", text: "Plant the charge on the generator", who: "A", type: "hold", sec: 4, at: P("generator"), r: 3, kind: "hack" }],
      [{ id: "rotation", text: "Copy the guard rotation at the radio mast", who: "B", type: "hold", sec: 4, at: P("radioMast"), r: 3, kind: "hack" }],
    ] },
    { id: "blackout", text: "Black out the compound at the generator", textB: "Wait for the blackout", who: "A", type: "hold", sec: 3, at: P("generator"), r: 3, kind: "hack", blackout: true },
    { par: [
      [{ id: "tower", text: "Go up the south-west tower for overwatch", who: "A", type: "custom", at: tower, kind: "go", done: (S, M) => near(M.A, kingPt(KFJ.tower), 3.4) }],
      [{ id: "approach", text: "Get onto the mansion plateau", who: "B", type: "go", at: () => kfSpot(KFJ.cross[0], KFJ.cross[1] + 12, KF.top), r: 8, kind: "go" }],
    ] },
    { id: "cross", textA: "Cover the runner from the tower", textB: "Cross to the vault stairs while you're covered", who: "duo", type: "duo", sec: 3, main: "B",
      at: () => kfSpot(KFJ.cross[0], KFJ.cross[1], KF.top), r: 2.6, cover: tower, coverR: 3.4, kind: "go" },
    { par: [
      [{ id: "breaker", text: "Come down and take the breaker by the mansion", who: "A", type: "go", at: P("breaker"), r: 2.2, kind: "go" }],
      [{ id: "down", text: "Go down the vault stairs", who: "B", type: "custom", at: P("vaultIn"), kind: "go", done: (S, M) => inVault(M.B) }],
    ] },
    { id: "pair", textA: "Throw the breaker as the panel's pressed", textB: "Press the vault panel as the breaker's thrown", who: "pair", type: "pair", at: [P("breaker"), P("panel")], r: 2.2, kind: "hack", alarm: true },
    { id: "loot", text: "Empty the vault", who: "any", type: "hold", sec: 6, at: P("plinth"), r: 2.6, kind: "collect", loot: true },
    { id: "escape", text: `Escape by sea or in the island's helicopter: everyone ${KFJ.escR} m out`, who: "all", type: "escape", at: center, escR: KFJ.escR, kind: "escape" },
  ];
}
// 41.8 Gull Rock Cache and Deep Ledger (G-41-8's data/sea-1.js: roles, the two-person actions): Gull Rock and the wreck
// in the world (isle-world.js builds them at their spec spots; the run holds its place with isleForce). Spots from the
// specs (local x, z from the centre; y over the sea, the wreck's from its deck 20 m down).
const GC = GULL_ROCK_SPEC.defaultCenter, WC = WRECK_SPEC.defaultCenter, WRECK_Y = WATER_Y - WRECK_SPEC.depth;
export const GRJ = { scout: [60, 200], mouth: [0, 36], mouthR: 14, handR: 6, crateR: 2.4, crateSec: 2, extraSec: 2, near: 230, view: 26 };
export const DLJ = { scout: [45, 200], moorR: 10, cutSec: 14, rivalsAt: 1 / 3, tankEvery: 6, tankR: 10, winchSec: 6, deepY: WATER_Y - 8, near: 170, view: 30, extraSec: 2 };
const grL = (lx, lz, ly = 0) => ({ x: GC.x + lx, y: WATER_Y + ly, z: GC.z + lz });
const grPt = (name) => { const q = GULL_ROCK_SPEC.points[name]; return grL(q.x, q.z, q.y); };
const crateAt = (i) => { const q = GULL_ROCK_SPEC.crateSpots[Math.min(i, GULL_ROCK_SPEC.crateSpots.length - 1)]; return grL(q.x, q.z, q.y); };
const wrPt = (name) => { const q = WRECK_SPEC.points[name]; return { x: WC.x + q.x, y: (q.atSurface ? WATER_Y : WRECK_Y) + q.y, z: WC.z + q.z }; };
const wrLoot = (i) => { const q = WRECK_SPEC.lootSpots[i]; return { x: WC.x + q.x, y: WRECK_Y + q.y, z: WC.z + q.z }; };
// in the sea cave (swimming, under the rock: the chamber or the tunnel short of its mouth)
const caveXZ = (x, z) => { const lx = x - GC.x, lz = z - GC.z, C = GULL_ROCK_SPEC.cave; return (lx >= C.chamber.x0 && lx <= C.chamber.x1 && lz >= C.chamber.z0 && lz <= C.chamber.z1) || (lx >= C.tunnel.x0 && lx <= C.tunnel.x1 && lz >= C.tunnel.z0 && lz <= 20); };
const inCave = (e) => !!e && e.foot && e.y < WATER_Y + 1 && caveXZ(e.x, e.z);
const deepNear = (e, p, r) => !!e && e.foot && e.y < DLJ.deepY && !!p && Math.hypot(e.x - p.x, e.z - p.z) <= r;
// the foe boat (each game draws its own from the shared state S.fb): the smugglers' skiff at their mooring, out round to
// the cave mouth at the alarm; the rival salvage boat moored off the wreck, over to the buoy at the alarm. Its crew
// (local offsets) ride it.
export const FOE = {
  "gull-rock": { kind: "speed", col: 0x6b2a22, from: [40.5, 6], path: [[47, 22], [34, 45], [12, 45]], speed: 6, crew: [[0.6, 0.6], [-0.6, -0.9]] },
  wreck: { kind: "cruiser", col: 0x5b4b2c, from: [40, 48], path: [[16, 20]], speed: 5, crew: [[0.8, 1.4], [-0.8, -1.8]] },
};
const foeOf = (J) => FOE[J.cache || J.dive];
const foeC = (J) => (J.cache ? GC : WC);
function cacheScript() {
  const center = () => grL(0, 0), mouth = () => grL(GRJ.mouth[0], GRJ.mouth[1]);
  return [
    { id: "scout", text: "Scout Gull Rock from the water (optional, +10%)", who: "any", type: "scout", at: center, band: GRJ.scout, kind: "go" },
    { id: "mouth", textA: "Head round to the sea cave's mouth", textB: "Bring the boat round to the cave mouth", who: "B", type: "go", drive: true, at: mouth, r: GRJ.mouthR, kind: "drive" },
    { par: [
      [{ id: "cave", text: "Swim into the sea cave", who: "A", type: "custom", swim: true, at: () => grL(0, -1, -1.2), kind: "go", done: (S, M) => inCave(M.A) }],
      [{ id: "lamp", text: "Take out the lookout at the lamp switch", who: "B", type: "custom", at: () => grL(2.8, -13, 11), kind: "defend", done: (S) => !!S.lamp }],
    ] },
    { id: "haul", textA: "Haul the crates out to the boat at the cave mouth", textB: "Hold the boat at the cave mouth", who: "duo", type: "haul", main: "A", swim: true,
      at: (S) => [S && S.carry ? mouth() : crateAt(S ? S.crates : 0), mouth()], kind: "collect", loot: true },
    { id: "skiff", text: "Fight off the smugglers' skiff", who: "any", type: "custom", at: (S) => (S && S.fb ? { x: S.fb[0], z: S.fb[1], y: WATER_Y } : mouth()), kind: "defend", done: (S) => !!S.rvOut && !S.foes },
    { id: "escape", text: `Escape: everyone ${R.escapeR} m clear of Gull Rock`, who: "all", type: "escape", at: center, kind: "escape" },
  ];
}
function diveScript() {
  const center = () => ({ x: WC.x, y: WATER_Y, z: WC.z }), buoy = () => wrPt("surfaceBuoy"), door = () => wrPt("strongroomDoor"), room = () => wrPt("strongroomCenter");
  return [
    { id: "scout", text: "Scout the wreck's buoy from a boat (optional, +10%)", who: "any", type: "scout", at: center, band: DLJ.scout, kind: "go" },
    { id: "moor", textA: "Head out to the wreck's buoy", textB: "Moor the salvage boat over the wreck's buoy", who: "B", type: "go", drive: true, at: buoy, r: DLJ.moorR, kind: "drive" },
    { par: [
      [{ id: "dive", text: "Dive down to the strongroom door", who: "A", type: "custom", swim: true, at: door, kind: "go", done: (S, M) => deepNear(M.A, door(), 5) }],
      [{ id: "line", text: "Rig the air line and the winch at the buoy", who: "B", type: "hold", sec: 3, at: buoy, r: DLJ.moorR, kind: "hack" }],
    ] },
    { id: "cut", textA: "Cut the strongroom open (fresh tanks come down the line)", textB: "Work the air line: keep the tanks going down", who: "duo", type: "duo", main: "A", swim: true,
      sec: DLJ.cutSec, at: door, r: 3.5, cover: buoy, coverTest: (t) => !!t && (!t.foot || t.y > WATER_Y - 2.5) && Math.hypot(t.x - buoy().x, t.z - buoy().z) < DLJ.moorR + 2, kind: "hack", tanks: true, rivalsAt: DLJ.rivalsAt },
    { id: "rivals", text: "Fight off the rival salvage crew", who: "any", type: "custom", at: (S) => (S && S.fb ? { x: S.fb[0], z: S.fb[1], y: WATER_Y } : buoy()), kind: "defend", done: (S) => !!S.rvOut && !S.foes },
    { id: "winch", textA: "Hook the cage onto the winch line", textB: "Winch the heavy cage up", who: "duo", type: "duo", main: "B", sec: DLJ.winchSec, at: buoy, r: DLJ.moorR + 2,
      cover: room, coverTest: (t) => deepNear(t, room(), 6), kind: "collect", loot: true },
    { id: "escape", text: `Escape: everyone ${R.escapeR} m clear of the wreck`, who: "all", type: "escape", at: center, kind: "escape" },
  ];
}
const SCRIPTS = {};
function scriptOf(J) { return SCRIPTS[J.id] || (SCRIPTS[J.id] = J.vessel ? shipScript(J) : J.rig ? rigScript(J) : J.isle ? isleScript(J) : J.cache ? cacheScript(J) : J.dive ? diveScript(J) : cutScript(J)); }
// one player's own list of steps: the blocks flattened with that role's side of each par block (alone: A's then B's)
function myBlocks(J, role, solo) {
  const out = [];
  scriptOf(J).forEach((b, bi) => {
    if (b.par) {
      const lists = solo ? [b.par[0], b.par[1]] : role === "B" ? [b.par[1]] : [b.par[0]];
      lists.forEach((L, li) => L.forEach((s, si) => out.push({ s, bi, side: solo ? li : role === "B" ? 1 : 0, si })));
    } else out.push({ s: b, bi });
  });
  return out;
}
const textOf = (s, role) => (role === "B" && s.textB) || (role !== "B" && s.textA) || s.text || s.textA;
// which of my steps is current, from the shared state
function myIndex(J, list, S, solo) {
  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    if (e.bi < S.b) continue;
    if (e.bi > S.b) return i;
    if (e.side === undefined) return i;
    const at = e.side ? S.bb : S.a;
    if (e.si >= at) return i;
  }
  return list.length - 1;
}

// ---------------------------------------------------------------- where people are
// the members by role: A (member 0), B (member 1), the rest; each { id, x, y, z, foot, alive, me }
function crewOf(ctx) {
  const T = playerTargets(ctx, !ctx.done), mem = ctx.members, out = { A: null, B: null, all: [], active: [] };
  for (const t of T) {
    const id = t.me ? ctx.me : t.id, k = mem.indexOf(id);
    const low = t.me ? !!t.foot && (stanceLow() || !!player.swim) : !!t.foot && ((!!t.peer && !!t.peer.stc && (t.peer.stc[0] > 0.5 || t.peer.stc[1] > 0.5)) || (t.y || 0) < WATER_Y + 0.4);
    const e = { id, k, x: t.x, y: t.y || 0, z: t.z, foot: !!t.foot, alive: !!t.alive, me: !!t.me, low };
    out.all.push(e);
    if (e.alive) out.active.push(e);
  }
  out.active.sort((a, b) => a.k - b.k);
  out.A = out.active.find((e) => e.k === 0) || null;
  out.B = out.active.find((e) => e.k === 1) || null;
  out.solo = !(out.A && out.B);
  if (out.solo) { const one = out.A || out.B || out.active[0] || null; out.A = out.B = one; }
  return out;
}
const near = (e, p, r) => !!e && !!p && Math.hypot(e.x - p.x, e.z - p.z) <= r && (p.y == null || !e.foot || Math.abs(e.y - p.y) < 2.2);
function onDeck(e, kind) { const st = SHIP_STATE[kind]; return !!e && e.foot && !!st && st.on && st.inside(e.x, e.z) && Math.abs(e.y - st.y) < 1.3; }
function onRig(e, lvl, r = 60) { const st = site.rig; if (!e || !e.foot || !st) return false; const p = rigPt(20, 20, lvl); return Math.abs(e.y - st.L[lvl]) < 1.6 && (lvl === "pad" ? Math.hypot(e.x - p.x, e.z - p.z) <= r : Math.abs(e.x - RIG.at.x) < 41 && Math.abs(e.z - RIG.at.z) < 41); }
const rigBoard = (e) => !!e && e.foot && Math.abs(e.x - RIG.at.x) < 42 && Math.abs(e.z - RIG.at.z) < 42 && e.y > WATER_Y + 0.8;
const onBarge = (e) => !!e && e.foot && !!site.barge && site.barge.on && site.barge.inside(e.x, e.z) && Math.abs(e.y - (WATER_Y + BARGE.deck)) < 1.2;
const nearBridge = (e) => { const b = cutBridges()[0]; return !!b && !!e && e.foot && Math.hypot(e.x - b.x, e.z - b.z) < 9 && e.y > b.y - 1; };

// spots on land by the start: the prep pickup (the caterer's van, the pier kiosk) and the cut's drop point
const SPOTS = new Map();
function quaySpot(J, what) {
  const key = J.id + ":" + what;
  if (SPOTS.has(key)) return SPOTS.get(key);
  const st = startOf(J);
  let out = null;
  if (st) for (let k = 6; k < 400 && !out; k++) {
    const a = k * 2.4, d = 14 + k * 0.25, x = st.x + Math.cos(a) * d, z = st.z + Math.sin(a) * d;
    if (openDryAt(x, z)) out = { x, z, y: null };
  }
  SPOTS.set(key, out);
  return out;
}
let openDryAt = () => false;
function cutDrop() {
  if (CUT.drop !== null) return CUT.drop;
  const P = bargePath(), end = P[P.length - 1];
  let out = null;
  for (let k = 0; k < 600 && !out; k++) {
    const a = k * 2.4, d = 30 + k * 0.35, x = end[0] + 40 + Math.cos(a) * d, z = end[1] - 40 + Math.sin(a) * d;
    if (openDryAt(x, z) && Math.hypot(x - end[0], z - end[1]) > 40) out = { x, z, y: null };
  }
  CUT.drop = out;
  return out;
}
// the start circle: on the quay with the job's boats beside it (smuggle.js's finder), or by the heliport (cargo-drop's)
function startOf(J) { return J.base ? cargoStart({ id: "sea:" + J.id, base: J.base, off: J.off }) : smuggleStart({ id: "sea:" + J.id, start: J.start }); }
// each member's own ride: k = their member index (spread along the quay)
function rideSpot(J, k) {
  const st = startOf(J);
  if (!st) return null;
  if (J.base) {
    if (k === 0) return { x: st.x, z: st.z, y: st.y, h: st.h, heli: true };
    const q = smuggleStart({ id: "sea:" + J.id + ":boats", start: J.boats });   // (the rig's boat crew sets off from the marina)
    return q ? boatNear(q.boat.x, q.boat.z, k - 1, q.boat.h) : null;
  }
  return boatNear(st.boat.x, st.boat.z, k, st.boat.h);
}
function boatNear(x, z, k, h0) {
  for (let j = 0; j < 80; j++) {
    const a = (j * 2.4) + k, d = k * 9 + j * 0.7 + (k ? 0 : 0), bx = x + Math.cos(a) * d, bz = z + Math.sin(a) * d;
    const h = h0 ?? 0;
    for (const hh of [h, h + Math.PI / 2, h - Math.PI / 2, h + Math.PI]) if (openSea(bx, bz, 1.4) && clearAt(PROBE, bx, bz, hh)) return { x: bx, z: bz, h: hh };
  }
  return null;
}
const PROBE = { bt: BOAT_TYPES.cruiser, pos: { y: WATER_Y } };

// ---------------------------------------------------------------- each player's own: climbing aboard, ladders, the barge's ride
function localMoves(ctx, J, dt) {
  const D = ctx.data, pos = session.mode === "drive" ? car.pos : player.pos;
  let to = null, why = "";
  const swim = session.mode === "foot" && !!player.swim, boat = session.mode === "drive" && car && car.isBoat && speedOf(car) < 3;
  if (J.vessel) {
    const st = SHIP_STATE[J.vessel];
    if (st && st.on && (swim || boat)) for (const c of st.P.climbs) {
      if (c.swimOnly && !swim) continue;
      const w = st.F.toW(c.c[0], c.c[1]);
      if (Math.hypot(pos.x - w.x, pos.z - w.z) < (swim ? SJ.climbR : SJ.boatClimbR)) { const l = st.F.toW(c.l[0], c.l[1]); to = { x: l.x, y: st.y, z: l.z, h: st.F.h + Math.PI }; why = "CLIMBING ABOARD"; }
    }
  } else if (J.rig && site.rig && site.rig.on) {
    const w = rigPt(RIG_CLIMB.c[0], RIG_CLIMB.c[1], "dock");
    if ((swim || boat) && Math.hypot(pos.x - w.x, pos.z - w.z) < (swim ? SJ.climbR + 1 : SJ.boatClimbR + 2)) { const l = rigPt(RIG_CLIMB.l[0], RIG_CLIMB.l[1], "dock"); to = { ...l, h: Math.PI / 2 }; why = "UP ONTO THE BOAT LANDING"; }
    let onEnd = false;
    if (!to && session.mode === "foot" && !swim && !player.air) for (const [a, b] of LADDERS) for (const [p, q] of [[a, b], [b, a]]) {
      const P = rigPt(p[0], p[1], p[2]);
      if (Math.hypot(player.pos.x - P.x, player.pos.z - P.z) < 1.6 && Math.abs(player.pos.y - P.y) < 1) {
        onEnd = true;
        if (!D.ladderLock) { const Q = rigPt(q[0], q[1], q[2]); to = { ...Q, h: player.heading, ladder: true }; why = q[2] === "pad" ? "UP THE LADDER" : "DOWN THE LADDER"; }
      }
    }
    if (!onEnd) D.ladderLock = false;   // (off the ladder's end you came up or down to: it works again)
  } else if (J.barge && site.barge && site.barge.on) {
    if ((swim || boat) && Math.hypot(pos.x - site.barge.pos.x, pos.z - site.barge.pos.z) < BARGE.L / 2 + 3) { const l = bargeLocal(0, -5); to = { ...l, h: site.barge.pos.h }; why = "CLIMBING ONTO THE BARGE"; }
  } else if (J.isle) return LADDER.t > 0 ? LADDER.hint : "";   // (the island's ladders are the world's: isle-world.js)
  D.climbT = to ? (D.climbT || 0) + dt : 0;
  if (to && D.climbT >= (to.ladder ? SJ.ladderSec : SJ.climbSec)) {
    D.climbT = -1.2;   // (a short pause before the next climb)
    if (to.ladder) D.ladderLock = true;   // (and a ladder doesn't bounce you straight back: step off its end first)
    if (session.mode === "drive") dismountNow(to.x, to.z, to.h);
    if (player.swim) stopSwim();
    teleport(to.x, to.y, to.z, to.h);
  }
  return to && D.climbT > 0 ? why : "";
}
function teleport(x, y, z, h) {
  player.air = null; player.down = 0; player.tumble = null; player.vel.set(0, 0, 0);
  player.pos.set(x, y, z); player.heading = h; player.tilt = 0;
  if (player.rig) { player.rig.g.position.copy(player.pos); player.rig.g.rotation.set(0, h, 0, "YXZ"); }
}

// ---------------------------------------------------------------- guards (the leader's game; friends see its copies)
// gunmen on a deck: they hold their posts, turn to the nearest crew member in sight and shoot; kept on the deck
function guardStep(S, p, dt, hit) {
  const G = S.deck;
  let best = null, bd = 1e9;
  for (const t of S.T || []) {
    if (!t.alive) continue;
    const d = Math.hypot(t.x - p.pos.x, t.z - p.pos.z);
    if (d < 46 && d < bd && (!t.foot || Math.abs((t.y || 0) - p.pos.y) < 7)) { bd = d; best = t; }
  }
  p.mgAim = !!best;
  let spd = 0, hunt = null;
  if (!best) {   // nobody in sight: close in on the nearest crew member on this level (the rig, a long deck), else the post
    let hd = 120;
    for (const t of S.T || []) if (t.alive && t.foot && Math.abs((t.y || 0) - p.pos.y) < 3) { const d = Math.hypot(t.x - p.pos.x, t.z - p.pos.z); if (d < hd) { hd = d; hunt = t; } }
  }
  const goal = best && bd > 12 ? best : hunt || (!best && p.mgHome ? { x: p.mgHome[0], z: p.mgHome[1] } : null);
  if (goal) {
    const dx = goal.x - p.pos.x, dz = goal.z - p.pos.z, d = Math.hypot(dx, dz);
    const v = best || hunt ? 2.8 : 1.4;
    if (d > 0.6) { const s = Math.min(d, v * dt); p.pos.x += (dx / d) * s; p.pos.z += (dz / d) * s; spd = v; if (!best) turn(p, dx, dz, dt); }
  }
  if (best) {
    turn(p, best.x - p.pos.x, best.z - p.pos.z, dt);
    p.mgCd -= dt;
    if (p.mgCd <= 0) {
      p.mgCd = rr(0.9, 1.6); p.mgFired = ((p.mgFired | 0) + 1) & 7;
      const o = new THREE.Vector3(p.pos.x + Math.sin(p.heading) * 0.5, p.pos.y + 1.4, p.pos.z + Math.cos(p.heading) * 0.5);
      try { muzzleFlash(o, false); addTracer(o, new THREE.Vector3(best.x + rr(-1, 1), (best.foot ? best.y : WATER_Y) + 1.2, best.z + rr(-1, 1)), true); } catch { /* headless */ }
      if (Math.random() < Math.max(0.08, 0.32 - bd / 150)) hit(best);
    }
  }
  if (G) G(p.pos, p);
  return spd;
}
function turn(p, dx, dz, dt) { const want = Math.atan2(dx, dz); let d = want - p.heading; d = Math.atan2(Math.sin(d), Math.cos(d)); p.heading += d * Math.min(1, 6 * dt); }
const LOOK = { skin: [0xf1c8a4, 0xc68642, 0x8d5524, 0xe0ac7e], top: [0x1f2a36, 0x232323], bot: [0x1d1f26], hair: [0x1a1a1f, 0x2a1a12] };
// the job's squad (the leader's game): 41.6's patrol guards (before the alarm, guard-live.js's watch moves them) and the
// guards the alarm brings (guardStep)
function ensureSq(ctx, J) {
  const D = ctx.data;
  if (!D.sq) {
    D.sq = newSquad({ targets: () => playerTargets(ctx, !ctx.done), nav: true, brains: new Map(), rivalStep: (S, p, dt, hit) => (p.isleW ? p.isleW.pedStep(S, p, dt, hit) : guardStep(S, p, dt, hit)) });
    D.sq.frozen = false; D.sq.T = D.sq.targets();
    D.sq.deck = deckClamp(J, D);
    D.sq.deadFor = 30;   // (bodies stay a while: a patrol that finds one radios it in)
  }
  return D.sq;
}
function guardsUp(ctx, J, n, spots) {
  const D = ctx.data;
  ensureSq(ctx, J);
  for (let i = 0; i < n && D.sq.peds.filter((p) => !p.mgDead).length < SJ.guardMax; i++) {
    const s = spots[i % spots.length];
    const p = spawnEnemy(D.sq, "gunman", s.x + rr(-1, 1), s.z + rr(-1, 1), { name: "guard", look: LOOK, home: [s.x, s.z] });
    if (p) { p.pos.y = s.y; p.mgCd = rr(0.8, 2); }
  }
}
function deckClamp(J, D) {
  if (J.cache || J.dive) {   // 41.8: the foe boat's crew ride it; Gull Rock's guards keep to the rock (on the cave's roof over the cave); the rival divers to the wreck
    const F = foeOf(J);
    return (pos, p) => {
      const S = D && D.S;
      if (p && p.onBoat && S && S.fb) { const c = Math.cos(S.fb[2]), si = Math.sin(S.fb[2]); pos.x = S.fb[0] + p.onBoat[0] * c + p.onBoat[1] * si; pos.z = S.fb[1] - p.onBoat[0] * si + p.onBoat[1] * c; pos.y = WATER_Y + (F.kind === "cruiser" ? 1.1 : 0.8); return; }
      if (J.dive) { pos.x = THREE.MathUtils.clamp(pos.x, WC.x - 24, WC.x + 24); pos.z = THREE.MathUtils.clamp(pos.z, WC.z - 18, WC.z + 18); pos.y = WRECK_Y + 1; return; }
      pos.x = THREE.MathUtils.clamp(pos.x, GC.x - 28, GC.x + 33); pos.z = THREE.MathUtils.clamp(pos.z, GC.z - 28, GC.z + 24);
      pos.y = caveXZ(pos.x, pos.z) ? WATER_Y + 9 : Math.max(WATER_Y + 1.1, gullGround(pos.x, pos.z, -Infinity));
    };
  }
  if (J.isle) {   // the plateau round the mansion (the guards keep to the top; the vault's under it)
    const c = kingPt("center");
    return (pos) => { const dx = pos.x - c.x, dz = pos.z - c.z, d = Math.hypot(dx, dz); if (d > 55) { pos.x = c.x + (dx / d) * 55; pos.z = c.z + (dz / d) * 55; } pos.y = KF.top; };
  }
  if (J.vessel) {
    const st = SHIP_STATE[J.vessel];
    return (pos) => { const q = st.F.toL(pos.x, pos.z), lx = THREE.MathUtils.clamp(q.lx, -st.P.w + 0.5, st.P.w - 0.5), lz = THREE.MathUtils.clamp(q.lz, st.P.z0 + 0.5, st.P.z1 - 0.5), w = st.F.toW(lx, lz); pos.x = w.x; pos.z = w.z; pos.y = st.y; };
  }
  const L = site.rig.L;
  return (pos) => { pos.x = THREE.MathUtils.clamp(pos.x, RIG.at.x - 38.5, RIG.at.x + 38.5); pos.z = THREE.MathUtils.clamp(pos.z, RIG.at.z - 38.5, RIG.at.z + 38.5); pos.y = L.deck; };
}
// 41.6: the guards on watch before the alarm (the ships' deck patrols; Kingfisher's posts, towers and searchlights):
// seen long enough (guard-live.js's meter) and they radio it in; the alarm comes early, with all it brings
export const WATCH = { shipNear: 160, view: 18 };
function watchCfg(J) {
  if (J.isle) return { ...kingfisherWatch() };
  if (J.cache) {   // Gull Rock: the lamp lookout (the radio: down, their alarm is slow; and the lighthouse beam is his), the dock sentry, the bluff patrol
    const L = GULL_ROCK_SPEC.guardSpawns, w = (q) => grL(q.x, q.z), lamp = L.find((q) => q.id === "lamp-lookout"), dock = L.find((q) => q.id === "dock-sentry"), lh = GULL_ROCK_SPEC.points.lighthouse;
    return { id: "gull-rock", hasHeli: false, center: { x: GC.x, z: GC.z }, near: GRJ.near, deskId: "lamp", fight: guardStep,
      posts: [
        { id: "lamp", route: [w(lamp)], y: WATER_Y + lamp.y, h: 0, view: GRJ.view, half: 0.9, desk: true },
        { id: "dock", route: [w(dock)], y: WATER_Y + dock.y, h: Math.PI / 2, view: GRJ.view - 4, half: 0.9 },
        { id: "bluff", route: [grL(-14, -12), grL(-14, -25), grL(-6, -25)], y: WATER_Y + 11, view: GRJ.view - 4, speed: 1.2 },
      ],
      towers: [{ id: "gr-lamp", x: GC.x + lh.x, z: GC.z + lh.z, heading: 0, sweep: 1.3, range: 70, half: 0.2, speed: 0.4, guardId: "lamp" }],
      hidden: (t) => t.foot && t.y < WATER_Y + 3 && caveXZ(t.x, t.z) };   // (in the cave, under the rock, nobody up top sees you)
  }
  if (J.dive) {   // the rival salvage boat's lookouts (a diver deep down is out of their sight)
    const F = FOE.wreck, b = { x: WC.x + F.from[0], z: WC.z + F.from[1] };
    return { id: "wreck", hasHeli: false, center: { x: WC.x, z: WC.z }, near: DLJ.near, fight: guardStep, towers: [],
      posts: F.crew.map(([lx, lz], i) => ({ id: "rv-" + i, route: [{ x: b.x + lx, z: b.z + lz }], y: WATER_Y + 1.1, h: i ? Math.PI : 0, view: DLJ.view, half: 1.0, onBoat: [lx, lz] })),
      tag: (p, q) => { p.rival = true; p.onBoat = q.onBoat; },
      hidden: (t) => t.foot && t.y < WATER_Y - 4 };
  }
  if (!J.vessel) return null;
  const st = SHIP_STATE[J.vessel] || shipOn(J.vessel, false), P = st.P;
  if (!P.posts) return null;
  return { id: "ship-" + J.vessel, hasHeli: false, center: { x: st.F.wx, z: st.F.wz }, near: WATCH.shipNear, towers: [], fight: guardStep,
    posts: P.posts.map((q) => ({ id: q.id, route: q.route.map(([lx, lz]) => st.F.toW(lx, lz)), y: st.y, view: WATCH.view, half: 0.8, speed: 1.3 })) };
}
function watchStep(ctx, J, M, dt) {
  const D = ctx.data, S = D.S;
  if (!D.watch) {
    if (S.alarm || D.noWatch) return;
    const cfg = watchCfg(J);
    if (!cfg) { D.noWatch = 1; return; }
    if (!M.active.some((e) => Math.hypot(e.x - cfg.center.x, e.z - cfg.center.z) < cfg.near)) return;
    ensureSq(ctx, J);
    D.watch = createWatch({ ...cfg, squad: D.sq, autoCall: true,
      onBody: () => flash("A GUARD FOUND A BODY · RADIO CALL", "#ffb347", 1.8),
      onMast: () => flash("RADIO MAST CUT · THEIR ALARM WILL BE SLOW", "#9fe870", 1.8) });
    D.watch.spawn();
    if (cfg.tag) for (const [id, p] of D.watch.peds) cfg.tag(p, D.watch.posts.get(id));
  }
  const W = D.watch;
  const targets = M.active.map((e) => ({ id: e.id, x: e.x, y: e.y, z: e.z, foot: e.foot, crouched: e.low, ignore: !!S.disg && (M.solo || e.k === 0) }));
  const was = W.sys.alarmState;
  W.step(dt, targets, { isNight: isleNight(), blackout: !!S.dark });
  if (was === "idle" && W.sys.alarmState === "countdown" && !S.alarm) flash(W.sys.radioCall && W.sys.radioCall.kind === "body" ? "A BODY'S BEEN FOUND · THEY'RE CALLING IT IN" : "SPOTTED · THEY'RE CALLING IT IN", "#ffb347", 1.8);
  S.sn = S.alarm ? 0 : Math.round(W.meter * 100);
  S.call = !S.alarm && W.sys.alarmState === "countdown" ? Math.ceil(W.sys.alarmRemainingMs / 1000) : 0;
  if (J.cache && !S.lamp && W.guardOf("lamp") && !W.guardOf("lamp").alive) { S.lamp = 1; flash("THE LAMP LOOKOUT'S DOWN · THE BEAM'S OUT", "#9fe870", 1.8); }
  if (W.alarmed && !S.alarm) {
    S.alarm = 1; S.early = 1; S.call = 0; S.sn = 0;
    if (J.cache || J.dive) alarmSpawns(ctx, J, M);
    else guardsUp(ctx, J, (J.isle ? 3 : 2) + M.active.length, guardSpots(J));
    flash(J.isle ? "THE ALARM'S UP · THE COMPOUND'S AWAKE" : J.cache ? "SPOTTED · THE SMUGGLERS' SKIFF IS COMING" : J.dive ? "SPOTTED · THE RIVAL SALVAGE CREW'S COMING" : "THE ALARM'S UP · SECURITY'S COMING", "#ff6b5c", 2);
  }
}
// 41.8: the alarm's own consequence (scripted: the first crate, a third of the cut; or early, when they're spotted):
// the smugglers' skiff sets off with two gunmen; the rival salvage boat comes over and its divers come down
function raiseAlarm(ctx, J, M, msg) {
  const D = ctx.data, S = D.S;
  if (S.alarm) return;
  S.alarm = 1;
  if (D.watch) D.watch.forceAlarm();
  alarmSpawns(ctx, J, M);
  flash(msg, "#ff6b5c", 2);
}
function alarmSpawns(ctx, J, M) {
  const D = ctx.data, S = D.S, F = foeOf(J);
  if (!F || S.rvOut) return;
  S.rvOut = 1;
  ensureSq(ctx, J);
  const spawn = (x, y, z, o) => { const p = spawnEnemy(D.sq, "gunman", x, z, { name: J.cache ? "smuggler" : "salvager", look: LOOK, home: [x, z] }); if (p) { p.pos.y = y; p.mgCd = rr(0.8, 2); Object.assign(p, o); } return p; };
  if (J.cache) for (const c of F.crew) spawn(S.fb[0] + c[0], WATER_Y + 0.8, S.fb[1] + c[1], { rival: true, onBoat: c });
  if (J.dive) for (let i = 0; i < 1 + Math.min(3, M.active.length); i++) { const q = WRECK_SPEC.diverSpawns[i % WRECK_SPEC.diverSpawns.length]; spawn(WC.x + q.x + rr(-1, 1), WRECK_Y + 1, WC.z + q.z + rr(-1, 1), { rival: true, diver: true }); }
}
// the foe boat moves along its path once the alarm's up (the leader's game; S.fb = [x, z, heading] for every game)
function foeBoatStep(J, S, dt) {
  const F = foeOf(J), C = foeC(J);
  if (!F || !S.fb || !S.alarm || (S.fbI | 0) >= F.path.length) return;
  const q = F.path[S.fbI | 0], tx = C.x + q[0], tz = C.z + q[1], dx = tx - S.fb[0], dz = tz - S.fb[1], d = Math.hypot(dx, dz), st = F.speed * dt;
  if (d <= st) { S.fb = [tx, tz, Math.atan2(dx, dz)]; S.fbI = (S.fbI | 0) + 1; }
  else S.fb = [S.fb[0] + (dx / d) * st, S.fb[1] + (dz / d) * st, Math.atan2(dx, dz)];
}
// the crates: the swimmer picks one up in the cave (crateSec; alone at the slower pace) and hands it into the boat held
// at the cave mouth (the partner's, at the helm; alone, your own ride moored there): three crates
function haulStep(ctx, J, M, dt) {
  const D = ctx.data, S = D.S, A = M.A, n = J.crates || 3, mouth = grL(GRJ.mouth[0], GRJ.mouth[1]);
  const ride = D.rides && D.rides[0], boat = M.solo ? (ride && ride.pos ? { x: ride.pos.x, z: ride.pos.z } : null) : M.B && !M.B.foot ? M.B : null;
  const held = !!boat && Math.hypot(boat.x - mouth.x, boat.z - mouth.z) < GRJ.mouthR;
  S.cov = held ? 1 : 0;
  if (!S.carry) {
    const c = crateAt(S.crates);
    if (A && A.foot && A.y < WATER_Y + 1.4 && Math.hypot(A.x - c.x, A.z - c.z) < GRJ.crateR) D.hold += dt * (M.solo ? R.soloSlow : 1);
    S.p = Math.min(1, D.hold / GRJ.crateSec);
    if (D.hold >= GRJ.crateSec) {
      D.hold = 0; S.p = 0; S.carry = 1;
      flash(`CRATE ${S.crates + 1}/${n} · SWIM IT OUT TO THE BOAT`, SJ.col, 1.6);
      if (!S.alarm) raiseAlarm(ctx, J, M, "THE SMUGGLERS' SKIFF IS COMING ROUND");
    }
  } else if (held && A && Math.hypot(A.x - boat.x, A.z - boat.z) < GRJ.handR) {
    S.carry = 0; S.crates++;
    flash(`CRATE ${S.crates}/${n} · IN THE BOAT`, "#9fe870", 1.4);
  }
  return S.crates >= n;
}
function guardSpots(J) {
  if (J.isle) return [[-24, 16], [24, 16], [30, -24], [-30, -24], [34, -6], [0, 30]].map(([lx, lz]) => kfSpot(lx, lz, KF.top));
  if (J.vessel) { const st = SHIP_STATE[J.vessel]; return [[0, st.P.z0 + 3], [0, st.P.z1 - 3], [st.P.w - 1, 0], [-st.P.w + 1, 0], [0, (st.P.z0 + st.P.z1) / 2]].map(([lx, lz]) => ({ ...st.F.toW(lx, lz), y: st.y })); }
  return [[-34, -12], [-34, 12], [-30, -24], [-30, 24], [0, 30]].map(([lx, lz]) => rigPt(lx, lz, "deck"));
}

// ---------------------------------------------------------------- the run (the leader's game)
function setup(J, ctx) {
  const D = ctx.data;
  D.won = 0; D.rides = []; D.esc = null; D.sq = null; D.climbT = 0; D.watch = null; D.noWatch = 0; D.bd = 0;
  if (J.vessel) shipOn(J.vessel, true); else if (J.rig) rigOn(true); else if (J.cache || J.dive) { isleForce(J.cache || J.dive, true); D.isleHeld = 1; } else if (J.isle) { isleForce(J.isle, true); D.isleHeld = 1; isleSet(J.isle, { blackout: false }); } else { bargeOn(true); cutBridges(); }
  // my ride (each member's own game): k = my member index
  const k = Math.max(0, ctx.members.indexOf(ctx.me)), sp = rideSpot(J, k), cutJumper = J.barge && k === 0 && ctx.members.length > 1;
  if (sp && !cutJumper) {
    const v = sp.heli ? buildHeli(0x3a4a5a) : buildBoat(k === 0 && J.ride ? J.ride : "speed");
    v.mission = true; v.sideJob = "seajob";
    v.pos.set(sp.x, sp.heli ? sp.y : WATER_Y, sp.z); v.heading = sp.h; v.vel.set(0, 0, 0);
    if (sp.heli) { v.vy = 0; v.spool = 0; v.airborne = false; v.coll = 0; }
    v.group.position.copy(v.pos); v.group.rotation.y = v.heading;
    if (!vehicles.includes(v)) vehicles.push(v);
    seatNow(v);
    D.rides.push(v);
  }
  if (J.isle) islandRides(J, ctx, k);
  if (!ctx.owner) return;
  const rnd = rng((ctx.seed || 1) * 13 + 5);
  D.S = { b: 0, a: 0, bb: 0, p: 0, scout: 0, extra: 0, alarm: 0, won: 0, lost: 0, why: "", loot: 0, main: seaMainPrize(J, rnd()), row: Math.floor(rnd() * 3) % 3, read: 0, thrown: 0, got: 0, d: 0, wave: 0 };
  if (J.cache || J.dive) { const F = foeOf(J), C = foeC(J); Object.assign(D.S, { crates: 0, carry: 0, lamp: 0, tank: 0, cut: 0, rvOut: 0, foes: 0, fb: [C.x + F.from[0], C.z + F.from[1], 0], fbI: 0 }); }
  D.hold = 0; D.pair = createTwoPersonAction("keycards"); D.pairT = [0, 0]; D.scoutT = 0; D.extraT = 0; D.bags = [];
  flash(`${J.name.toUpperCase()} · ${usd(J.fee)}-${usd(J.range[1])}`, SJ.col, 2.4);
}
// Kingfisher: the island's helicopter on its helipad (every game its own copy: anyone can fly out in it) and, for
// role A, the quiet launch moored a little along the quay from the start (the first prep: steal it)
function islandRides(J, ctx, k) {
  const D = ctx.data, hp = kingPt("helipad"), h = buildHeli(KFJ.heli);
  h.mission = true; h.sideJob = "seajob";
  h.pos.set(hp.x, hp.y, hp.z); h.heading = Math.PI; h.vel.set(0, 0, 0); h.vy = 0; h.spool = 0; h.airborne = false; h.coll = 0;
  h.group.position.copy(h.pos); h.group.rotation.y = h.heading;
  if (!vehicles.includes(h)) vehicles.push(h);
  D.rides.push(h); D.heli = h;
  site.launch = null;
  if (k !== 0) return;
  const st = startOf(J), sp = st && boatNear(st.boat.x, st.boat.z, 6, st.boat.h);
  if (!sp) return;
  const L = buildBoat("motor", KFJ.launch);
  L.mission = true; L.sideJob = "seajob"; L.quiet = true;
  L.pos.set(sp.x, WATER_Y, sp.z); L.heading = sp.h; L.vel.set(0, 0, 0);
  L.group.position.copy(L.pos); L.group.rotation.y = L.heading;
  if (!vehicles.includes(L)) vehicles.push(L);
  D.rides.push(L); site.launch = L;
}
function tidy(ctx, J) {
  const D = ctx.data;
  if (D.watch) { D.watch.end(); D.watch = null; }
  if (J.isle) endIsleResponse(true);
  if (D.sq) { endSquad(D.sq); D.sq = null; }
  for (const v of D.rides || []) dropVehicle(v);
  if (D.esc) dropVehicle(D.esc);
  D.rides = []; D.esc = null;
  for (const m of D.bagMeshes || []) { if (m.parent) m.parent.remove(m); }
  D.bagMeshes = [];
  if (D.foeBoat) { dropVehicle(D.foeBoat); D.foeBoat = null; }
  if (J.vessel) shipOn(J.vessel, false); else if (J.rig) rigOn(false); else if (J.cache || J.dive) { if (D.isleHeld) { D.isleHeld = 0; isleForce(J.cache || J.dive, false); } } else if (J.isle) { if (D.isleHeld) { D.isleHeld = 0; isleForce(J.isle, false); } isleSet(J.isle, { blackout: false }); site.launch = null; } else if (site.barge) bargeOn(false);
}
function lose(ctx, why) { const S = ctx.data.S; S.lost = 1; S.why = why; ctx.lose(why); }
// crew-mg: the leader's game left the run: this game hosts it from the old host's last state (the script's place, the
// alarm, the loot, the bags in the water); its enemies come back where they stood (the living ones, as plain guards)
// crew-mg2: with each guard's role (hostNet's er, a row per squadNet row): on the watch (41.6: Kingfisher's posts,
// towers and searchlights, the ships' deck patrols, Gull Rock's lookouts, the rival boat's lookouts) they go back on
// the same watch post, hostile or not; the foe boat's crew ride the boat again; the rival divers stay divers
function adoptSea(J, ctx, last) {
  const D = ctx.data, S = hostCopy(last, ["e", "er", "wx", "wm"]);
  if (!S) return;
  D.S = S;
  D.hold = 0; D.pair = createTwoPersonAction("keycards"); D.pairT = [0, 0]; D.scoutT = 0; D.extraT = 0;
  D.bags = (Array.isArray(S.bagXZ) ? S.bagXZ : []).map(([x, z]) => ({ x, z, got: 0 }));
  if (D.watch) { D.watch.end(); D.watch = null; }
  D.noWatch = 0;
  if (D.sq) { endSquad(D.sq); D.sq = null; }
  clearHostEnemies();
  const rows = Array.isArray(last.e) ? last.e : [], roles = Array.isArray(last.er) ? last.er : null;
  const plain = [], prole = [];
  rows.forEach((r, i) => { const ro = roles && roles[i]; if (Array.isArray(ro) && ro[0] === "w") return; plain.push(r); prole.push(ro); });
  if (plain.length) {
    ensureSq(ctx, J);
    adoptSquad(D.sq, plain, { extra: (row) => ({ name: J.cache ? "smuggler" : J.dive ? "salvager" : "guard", look: LOOK, home: [row[1], row[2]] }),
      after: (p, row, i) => {
        p.mgCd = rr(0.8, 2);
        const ro = prole[i];
        if (!roles) { if (J.cache || J.dive) p.rival = true; return; }   // (an old host with no roles in its state)
        if (!Array.isArray(ro)) return;
        p.rival = true;
        if (ro[0] === "b") p.onBoat = [Number(ro[1]) || 0, Number(ro[2]) || 0];
        else if (ro[0] === "d") p.diver = true;
      } });
  }
  if (last.wx) adoptWatch(J, ctx, rows, roles || [], S, !!last.wm);
}
// the old host's watch, on this game: every post's guard where the old host's last state had them (hostile or still
// on watch), the ones down there down here too (their bodies where they fell, for the patrols to find)
function adoptWatch(J, ctx, rows, roles, S, mast) {
  const D = ctx.data, cfg = watchCfg(J);
  if (!cfg) { D.noWatch = 1; return; }
  ensureSq(ctx, J);
  const W = D.watch = createWatch({ ...cfg, squad: D.sq, autoCall: true,
    onBody: () => flash("A GUARD FOUND A BODY · RADIO CALL", "#ffb347", 1.8),
    onMast: () => { if (!D.adopting) flash("RADIO MAST CUT · THEIR ALARM WILL BE SLOW", "#9fe870", 1.8); } });
  W.spawn();
  if (cfg.tag) for (const [id, p] of W.peds) cfg.tag(p, W.posts.get(id));
  for (const [id, p] of [...W.peds]) {
    const k = roles.findIndex((ro) => Array.isArray(ro) && ro[0] === "w" && ro[1] === id), row = k >= 0 ? rows[k] : null;
    if (row && !(row[6] & 1) && Number.isFinite(row[1]) && Number.isFinite(row[2])) {
      p.pos.x = row[1]; p.pos.z = row[2]; if (Number.isFinite(row[7])) p.pos.y = row[7];
      if (Number.isFinite(row[3])) p.heading = row[3];
      W.sys = placeGuard(W.sys, id, row[1], row[2], Number.isFinite(row[3]) ? row[3] : undefined);
      if (roles[k][2]) W.makeHostile(p);
      continue;
    }
    W.sys = killGuard(W.sys, id); W.peds.delete(id); releaseEnemy(D.sq, p);
    if (row) W.bodies.push({ id, x: row[1], z: row[2], y: Number.isFinite(row[7]) ? row[7] : p.pos.y, t: W.t, body: true });
  }
  D.adopting = 1;
  if (mast) W.cutMast();
  D.adopting = 0;
  if (S.alarm) W.forceAlarm();
}
// each guard's role for a new host (crew-mg2): ["w", watch post id, hostile] | ["b", on-boat x, z] | ["d"] (a rival
// diver) | ["r"] (a rival) | 0 (a plain guard); one per squadNet row
function rolesNet(D) {
  if (!D.sq) return undefined;
  return D.sq.peds.map((p) => (p.isleW && p.isleId != null ? ["w", p.isleId, p.isleHostile ? 1 : 0] : p.onBoat ? ["b", p.onBoat[0], p.onBoat[1]] : p.diver ? ["d"] : p.rival ? ["r"] : 0));
}
// the current block's steps and who does them
function current(J, S, M) {
  const blocks = scriptOf(J), b = blocks[S.b];
  if (!b) return [];
  if (!b.par) return [{ s: b, side: -1 }];
  if (M.solo) return S.a < b.par[0].length ? [{ s: b.par[0][S.a], side: 0 }] : S.bb < b.par[1].length ? [{ s: b.par[1][S.bb], side: 1 }] : [];
  const out = [];
  if (S.a < b.par[0].length) out.push({ s: b.par[0][S.a], side: 0 });
  if (S.bb < b.par[1].length) out.push({ s: b.par[1][S.bb], side: 1 });
  return out;
}
function advance(J, S, side) {
  const b = scriptOf(J)[S.b];
  if (b && b.par && side >= 0) {
    if (side === 0) S.a++; else S.bb++;
    if (S.a < b.par[0].length || S.bb < b.par[1].length) return;
  }
  S.b++; S.a = 0; S.bb = 0; S.p = 0;
}
const ptOf = (s, S) => (typeof s.at === "function" ? s.at(S) : s.at);
function hostStep(dt, ctx, J) {
  const D = ctx.data, S = D.S, M = crewOf(ctx);
  if (D.sq) tickSquad(D.sq, dt);
  if (!M.active.length) return;
  watchStep(ctx, J, M, dt);
  const target = J.vessel ? shipFrame(J.vessel) : J.rig ? { wx: RIG.at.x, wz: RIG.at.z } : J.isle ? { wx: kingPt("center").x, wz: kingPt("center").z } : J.cache || J.dive ? { wx: foeC(J).x, wz: foeC(J).z } : null;
  if (J.cache || J.dive) {   // 41.8: the foe boat, the foes left, the extra (no alarm needed: the compass case on the smugglers' dock; the chronometer in the strongroom once it's cut)
    foeBoatStep(J, S, dt);
    S.foes = D.sq ? D.sq.peds.filter((p) => p.rival && !p.mgDead && p.hp > 0).length : 0;
    if (!S.extra && (J.cache || S.cut)) {
      const ex = J.cache ? grPt("dock") : wrLoot(0);
      D.extraT = M.active.some((e) => (J.dive ? deepNear(e, ex, 2.6) : near(e, ex, 2.4))) ? D.extraT + dt : 0;
      if (D.extraT >= (J.cache ? GRJ.extraSec : DLJ.extraSec)) { S.extra = 1; flash(`${J.extraName.toUpperCase()} · +${usd(R.extra)}`, "#9fe870", 2); }
    }
  }
  // the barge (everyone's game moves its own copy from the run's clock; the leader's decides)
  if (J.barge) {
    S.solo = M.solo ? 1 : 0;   // (the barge's pace on every game: one player left, the slower one)
    if (site.barge.end && S.thrown < 3) { lose(ctx, "THE BARGE REACHED THE SEA"); return; }
  }
  // optional: the extra loot (stand at its spot for 2 s once the main prize is in reach)
  if (!S.extra && S.alarm && (J.vessel || J.isle)) {
    const ex = J.isle ? kfSpot(KFJ.extra[0], KFJ.extra[1], KF.vaultY) : shipPt(J.vessel, "extra");
    D.extraT = M.active.some((e) => near(e, ex, 2.2)) ? D.extraT + dt : 0;
    if (D.extraT >= 2) { S.extra = 1; flash(`${J.extraName.toUpperCase()} · +${usd(R.extra)}`, "#9fe870", 2); }
  }
  const cur = current(J, S, M);
  if (!cur.length) { S.won = 1; S.loot = seaLoot(J, S.main, S.extra); ctx.setScore(S.loot); ctx.finish(S.loot); flash(`${J.name.toUpperCase()} · ${usd(J.fee + S.loot)}`, "#9fe870", 2.8); return; }
  for (const { s, side } of cur) {
    const who = s.who === "B" ? M.B : M.A, at = ptOf(s, S);
    if (s.needs && !S[s.needs]) continue;
    let done = false;
    if (s.skipSolo && M.solo) done = true;   // (a partner's own approach: alone, you came the other way)
    else if (s.type === "scout") {
      const c = at, b0 = s.band ? s.band[0] : R.scoutNear, b1 = s.band ? s.band[1] : R.scoutFar, inBand = M.active.some((e) => { const d = Math.hypot(e.x - c.x, e.z - c.z); return d >= b0 && d <= b1; });
      D.scoutT = inBand ? D.scoutT + dt : 0;
      S.p = Math.min(1, D.scoutT / R.scoutSec);
      if (D.scoutT >= R.scoutSec) { S.scout = 1; done = true; flash("TARGET SCOUTED · +10%", "#9fe870", 2); }
      else if (M.active.some((e) => Math.hypot(e.x - c.x, e.z - c.z) < b0)) done = true;   // (went in without scouting)
    } else if (s.type === "go") {
      done = s.who === "all" ? M.active.every((e) => near(e, at, s.r || 4)) : s.drive ? !!who && !who.foot && Math.hypot(who.x - at.x, who.z - at.z) < (s.r || 4) : near(who, at, s.r || 4);
    } else if (s.type === "board") {
      done = onDeck(who, J.vessel);
    } else if (s.type === "hold") {
      const here = s.who === "any" ? M.active.some((e) => near(e, at, s.r)) : near(who, at, s.r);
      D.hold = here ? D.hold + dt : Math.max(0, D.hold - dt * 0.5);
      S.p = Math.min(1, D.hold / s.sec);
      done = D.hold >= s.sec;
    } else if (s.type === "pair") {
      const [pa, pb] = at.map((f) => (typeof f === "function" ? f(S) : f)), now = ctx.t * 1000;
      for (const [k, P, e] of [[0, pa, M.A], [1, pb, M.B]]) {
        D.pairT[k] = near(e, P, s.r) ? D.pairT[k] + dt : 0;
        if (D.pairT[k] >= 1) {
          D.pairT[k] = 0;
          const r = triggerHalf(D.pair, (e && e.id) || "solo", k ? "b" : "a", now, { disconnectedFallback: M.solo });
          D.pair = r.action;
          if (r.reset) flash("OUT OF SYNC · TOGETHER THIS TIME", "#ffb347", 1.6);
        }
      }
      S.pa = D.pair.sides.a ? 1 : 0; S.pb = D.pair.sides.b ? 1 : 0;
      S.p = (S.pa + S.pb) / 2;
      done = D.pair.completed;
    } else if (s.type === "duo") {
      const main = s.main === "A" ? M.A : M.B, partner = s.main === "A" ? M.B : M.A, cov = ptOf({ at: s.cover }, S);
      const covered = M.solo || (s.coverTest ? s.coverTest(partner) : near(partner, cov, s.coverR));
      const here = near(main, at, s.r);
      if (here && covered) D.hold += dt * (M.solo ? R.soloSlow : 1);
      S.p = Math.min(1, D.hold / s.sec);
      S.cov = covered ? 1 : 0;
      if (s.tanks) S.tank = Math.floor(D.hold / DLJ.tankEvery);   // (a fresh tank down the line every few seconds of the cut)
      if (s.rivalsAt && S.p >= s.rivalsAt && !S.alarm) raiseAlarm(ctx, J, M, "THE RIVAL SALVAGE CREW'S DIVERS ARE COMING DOWN");
      if (s.waves && here && S.wave < s.waves && S.p >= S.wave / s.waves) {
        S.wave++; S.alarm = 1;   // (the rig's alarm: the download trips it; each third of the way another wave)
        guardsUp(ctx, J, 1 + M.active.length, guardSpots(J));
        flash(S.wave === 1 ? "THE RIG'S GUARDS ARE COMING" : `GUARD BOAT · WAVE ${S.wave}`, "#ff6b5c", 1.8);
      }
      done = D.hold >= s.sec;
    } else if (s.type === "escape") {
      const c = J.vessel || J.isle || J.cache || J.dive ? { x: target.wx, z: target.wz } : J.rig ? { x: RIG.at.x, z: RIG.at.z } : at, er = s.escR || R.escapeR;
      const far = M.active.map((e) => Math.hypot(e.x - c.x, e.z - c.z));
      S.p = Math.min(1, Math.min(...far) / er);
      done = far.every((d) => d >= er) && (!J.rig || (M.A && !M.A.foot));
    } else if (s.type === "haul") done = haulStep(ctx, J, M, dt);
    else if (s.type === "custom") done = !!s.done(S, M);
    if (J.barge && s.id === "bags") cutBags(ctx, J, M, dt);
    if (!done) continue;
    D.hold = 0; D.pairT = [0, 0]; S.p = 0;
    if (s.disguise) S.disg = 1;   // (the waiter's uniform, the invitation: the deck guards take no notice of A)
    if (s.id === "rotation") S.rot = 1;
    if (s.id === "cut" && J.dive) { S.cut = 1; flash("THE STRONGROOM'S OPEN", "#9fe870", 1.8); }   // (Kingfisher: the guards' rounds are known: they show on the map)
    if (s.alarm && D.watch) D.watch.forceAlarm();
    if (s.alarm && !S.alarm) {
      S.alarm = 1;
      if (J.vessel) guardsUp(ctx, J, 2 + M.active.length, guardSpots(J));
      if (J.isle) guardsUp(ctx, J, 3 + M.active.length, guardSpots(J));
      flash(J.vessel === "freighter" ? "GUARDS AT BOTH ENDS" : J.rig ? "THE RIG'S GUARDS ARE COMING" : J.isle ? "THE VAULT ALARM · THE COMPOUND'S AWAKE" : "ALARM · SECURITY'S UP", "#ff6b5c", 2);
    }
    if (s.reveal) { S.read = 1; flash(`CONTAINER CODE · ROW ${"ABC"[S.row]}`, SJ.col, 2.4); }
    if (s.blackout) { S.dark = 1; flash("THE COMPOUND'S DARK · SEARCHLIGHTS OUT", SJ.col, 2.2); }
    if (s.loot) flash(`MAIN PRIZE · ${usd(J.fee + S.main)}`, "#9fe870", 2.2);
    advance(J, S, side);
    break;   // (one step a frame)
  }
  // the extra on the rig and the cut
  if (!S.extra && S.alarm && J.rig) { D.extraT = M.active.some((e) => near(e, rigPt(-16, 18, "deck"), 2.4)) ? D.extraT + dt : 0; if (D.extraT >= 3) { S.extra = 1; flash(`${J.extraName.toUpperCase()} · +${usd(R.extra)}`, "#9fe870", 2); } }
  if (!S.extra && J.barge && S.b >= 1) { D.extraT = M.active.some((e) => onBarge(e) && near(e, bargeLocal(0, 4), 2.5)) ? D.extraT + dt : 0; if (D.extraT >= 3) { S.extra = 1; flash(`${J.extraName.toUpperCase()} · +${usd(R.extra)}`, "#9fe870", 2); } }
  const c = target ? { x: target.wx, z: target.wz } : site.barge ? site.barge.pos : null, me = M.all.find((e) => e.me);
  S.d = c && me ? Math.round(Math.hypot(me.x - c.x, me.z - c.z)) : 0;
}
// the cut: whoever's on the barge at the bags throws one over every 1.5 s; a bag in the water is fished out by anyone
// within 4 m of it (swimming or in a boat)
function cutBags(ctx, J, M, dt) {
  const D = ctx.data, S = D.S, pile = bargeLocal(0, -3);
  if (S.thrown < 3) {
    const at = M.active.some((e) => onBarge(e) && Math.hypot(e.x - pile.x, e.z - pile.z) < 3);
    D.hold = at ? D.hold + dt : 0;
    S.p = Math.min(1, D.hold / 1.5);
    if (D.hold >= 1.5) {
      D.hold = 0;
      const side = bargeLocal(S.thrown % 2 ? 5.5 : -5.5, -3 + S.thrown * 2);
      D.bags.push({ x: side.x, z: side.z, got: 0 });
      S.thrown++;
      S.bagXZ = D.bags.filter((b) => !b.got).map((b) => [Math.round(b.x * 10) / 10, Math.round(b.z * 10) / 10]);
      if (S.thrown === 1) { if ((law.stars | 0) < 2) addStars(2 - (law.stars | 0)); flash("THE BARGE CREW CALLED IT IN · POLICE", "#ff6b5c", 2); }
    }
  }
  for (const b of D.bags) {
    if (b.got) continue;
    if (M.active.some((e) => !onBarge(e) && Math.hypot(e.x - b.x, e.z - b.z) < 4 && (!e.foot || e.y < WATER_Y + 0.6))) { b.got = 1; S.got++; flash(`BAG ${S.got}/3 · IN`, "#9fe870", 1.4); }
  }
  S.bagXZ = D.bags.filter((b) => !b.got).map((b) => [Math.round(b.x * 10) / 10, Math.round(b.z * 10) / 10]);
}

// ---------------------------------------------------------------- every member's game: the place, the tracker, the HUD
function stepAll(dt, ctx, J) {
  const D = ctx.data, S = hostState(ctx);
  if (J.barge && site.barge && site.barge.on) {   // the barge's ride (each game, the same clock)
    const was = { x: site.barge.pos.x, z: site.barge.pos.z };
    // (41.12: alone, or the partner gone, the barge runs at the slower pace: each game moves it on from its own clock;
    // the leader's state says when the crew's down to one, so a dropped partner slows it from then on)
    const slow = ctx.members.length < 2 || !!(S && S.solo);
    if (ctx.t > SJ.bargeDelay) D.bd = (D.bd || 0) + Math.min(dt, ctx.t - SJ.bargeDelay) * SJ.bargeSpeed * (slow ? R.soloSlow : 1);
    const mv = placeBarge(D.bd || 0);
    if (session.mode === "foot" && !player.swim && !player.air && site.barge.inside(player.pos.x, player.pos.z) && Math.abs(player.pos.y - (WATER_Y + BARGE.deck)) < 0.4 && Math.hypot(was.x - player.pos.x, was.z - player.pos.z) < 12) {
      player.pos.x += mv.dx; player.pos.z += mv.dz;
    }
    for (let i = 0; i < 3; i++) site.barge.bags[i].visible = !S || S.thrown <= i;
    bagMeshes(ctx, S);
  }
  if (J.isle) isleSet(J.isle, { blackout: !!(S && S.dark) });   // (the searchlights go out on every game)
  if ((J.cache || J.dive) && S) seaStep41_8(ctx, J, S);
  const climb = localMoves(ctx, J, dt);
  // alarm: each member's own stars once (the coast guard comes for whoever's near)
  if (S && S.alarm && !D.starred && !J.barge && !J.cache && !J.dive) {   // (41.8: smugglers and a rival salvage crew call nobody)
    D.starred = 1;
    const c = J.vessel ? shipFrame(J.vessel) : J.isle ? { wx: kingPt("center").x, wz: kingPt("center").z } : { wx: RIG.at.x, wz: RIG.at.z }, me = session.mode === "drive" ? car.pos : player.pos;
    if (Math.hypot(me.x - c.wx, me.z - c.wz) < 300 && (law.stars | 0) < 2) addStars(2 - (law.stars | 0));
    if (J.isle && Math.hypot(me.x - c.wx, me.z - c.wz) < 450) startIsleResponse("kingfisher", { heli: true, fromSea: true });   // (41.6: the compound's boats, a helicopter in from the sea)
  }
  if (S && !S.won && !S.lost) track(ctx, J, S);
  return climb;
}
// 41.8, every member's game: the foe boat drawn where the leader's state has it; the air tanks down the line (the diver
// near the drop, or alone: breath back to full; a tank waits on the line until the diver comes for it)
function seaStep41_8(ctx, J, S) {
  const D = ctx.data, F = foeOf(J);
  if (S.fb && F) {
    if (!D.foeBoat) {
      const v = D.foeBoat = buildBoat(F.kind, F.col);
      const i = vehicles.indexOf(v); if (i >= 0) vehicles.splice(i, 1);   // (drawn only: the leader's state moves it, nobody drives it)
      v.mission = true; v.sideJob = "seajob";
    }
    const v = D.foeBoat;
    v.pos.set(S.fb[0], WATER_Y, S.fb[1]); v.heading = S.fb[2];
    v.group.position.copy(v.pos); v.group.rotation.y = v.heading;
  }
  if (J.dive && (S.tank | 0) > (D.tankSeen | 0)) {
    const role = roleOf(ctx), dropAt = wrPt("airTankDrop");
    if ((role === "A" || soloOf(ctx)) && session.mode === "foot" && player.swim) {
      if (Math.hypot(player.pos.x - dropAt.x, player.pos.z - dropAt.z) < DLJ.tankR && player.pos.y < WATER_Y - 2) {
        D.tankSeen = S.tank; D.tanks = (D.tanks | 0) + 1; SWIM.o2 = 1;
        flash("FRESH AIR TANK · BREATH FULL", SJ.col, 1.4);
      } else if (D.tankCall !== S.tank) { D.tankCall = S.tank; flash("A TANK'S COMING DOWN THE LINE · BY THE BUOY'S LINE", SJ.col, 1.4); }
    } else if (role !== "A" && !soloOf(ctx)) D.tankSeen = S.tank;
  }
}
function bagMeshes(ctx, S) {
  const D = ctx.data, list = (S && S.bagXZ) || [];
  D.bagMeshes = D.bagMeshes || [];
  while (D.bagMeshes.length < list.length) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.7, 0.9), new THREE.MeshStandardMaterial({ color: 0x2f5f3a, roughness: 0.9 })); scene.add(m); D.bagMeshes.push(m); }
  D.bagMeshes.forEach((m, i) => { const b = list[i]; m.visible = !!b; if (b) m.position.set(b[0], WATER_Y + 0.15 + Math.sin(ctx.t * 2 + i) * 0.08, b[1]); });
}
// (no run yet, as the board or the audit asks: one player, role A)
function roleOf(ctx) { const k = ctx && ctx.members ? ctx.members.indexOf(ctx.me) : 0; return k === 1 ? "B" : k <= 0 ? "A" : "S"; }
// (crew-mg: alone, or the partner gone or out for good: one player does both roles' steps, at the solo pace)
function soloOf(ctx) { return !(ctx && ctx.members && ctx.members.length >= 2) || (Array.isArray(ctx.crewIn) && soloNow(ctx)); }
function track(ctx, J, S) {
  // crew-mg: the partner gone (or out for good) mid-run: my steps become both roles' (the tracker's list again)
  const solo0 = soloOf(ctx), Dt = ctx.data;
  if (Dt.objSolo === undefined) Dt.objSolo = solo0;
  else if (Dt.objSolo !== solo0 && jobRetrack(ctx)) { Dt.objSolo = solo0; if (solo0) flash("YOUR PARTNER'S OUT · YOU DO BOTH JOBS NOW (SLOWER)", SJ.col, 2.6); }
  const role = roleOf(ctx), list = myBlocks(J, role === "S" ? "A" : role, soloOf(ctx));
  const i = myIndex(J, list, S, soloOf(ctx)), e = list[i], s = e && e.s;
  const need = s && (s.type === "hold" || s.type === "duo" || s.type === "pair" || s.type === "scout" || s.type === "escape");
  jobStep(ctx, i, need ? Math.round((S.p || 0) * 100) : s && s.id === "bags" ? S.got : s && s.id === "haul" ? S.crates | 0 : null, need ? 100 : 3);
  const D = ctx.data, hostRows = ctx.owner ? null : (ctx.host() && ctx.host().d && ctx.host().d.e) || null;
  const foes = J.isle && !S.rot && !S.alarm ? { key: "", list: [] } : foeMarks(D, ctx.owner ? D.sq : null, hostRows, 8, "Guard");   // (Kingfisher: the guards show once their rounds are copied)
  jobMarks(ctx, `${S.b}|${S.a}|${S.bb}|${S.alarm}|${(S.bagXZ || []).length}|${S.crates | 0}|${S.carry | 0}|${S.extra | 0}|${S.cut | 0}|${foes.key}`, () => [
    ...foes.list,
    ...((S.bagXZ || []).map((b) => ({ at: [b[0], b[1]], kind: "pickup", label: "Bag" }))),
    ...(S.alarm && J.vessel ? [{ at: (() => { const p = shipPt(J.vessel, "extra"); return [p.x, p.z]; })(), kind: "pickup", label: "Extra" }] : []),
    ...(S.alarm && J.isle && !S.extra ? [{ at: (() => { const p = kfSpot(KFJ.extra[0], KFJ.extra[1], KF.vaultY); return [p.x, p.z]; })(), kind: "pickup", label: "Extra" }] : []),
    ...(S.b >= 1 && J.barge && !S.extra ? [{ at: () => { const p = bargeLocal(0, 4); return [p.x, p.z]; }, kind: "pickup", label: "Strongbox" }] : []),
    ...(J.cache && !S.extra ? [{ at: (() => { const p = grPt("dock"); return [p.x, p.z]; })(), kind: "pickup", label: "Extra" }] : []),
    ...(J.cache ? GULL_ROCK_SPEC.crateSpots.slice((S.crates | 0) + (S.carry ? 1 : 0)).map((q) => ({ at: [GC.x + q.x, GC.z + q.z], kind: "pickup", label: "Crate" })) : []),
    ...(J.dive && S.cut && !S.extra ? [{ at: (() => { const p = wrLoot(0); return [p.x, p.z]; })(), kind: "pickup", label: "Extra" }] : []),
  ]);
}
function objList(ctx, J) {
  const role = roleOf(ctx), solo = soloOf(ctx), list = myBlocks(J, role === "S" ? "A" : role, solo);
  const S0 = { row: 0 };
  return {
    subtitle: solo ? "JOB" : `JOB · ${role === "S" ? "SUPPORT" : J.roles[role === "B" ? 1 : 0].toUpperCase()}`,
    steps: list.map((e, i) => ({ id: "s" + i, text: (role === "S" && e.s.who !== "all" && e.s.who !== "any" ? "Back up the crew: " + textOf(e.s, "A").toLowerCase() : textOf(e.s, solo ? (e.side ? "B" : "A") : role)).slice(0, 90),
      kind: e.s.kind || "go", at: e.s.at ? () => {
        const S = (ctx && hostState(ctx)) || S0, p = ptOf(e.s, S);
        const side = role === "B" || (solo && S.pa && !S.pb) ? 1 : 0;   // (a pair's two spots: mine; alone, the one still to press)
        const f = Array.isArray(p) ? p[side] : p, q = typeof f === "function" ? f(S) : f;
        return q ? (q.y != null ? [q.x, q.z, q.y] : [q.x, q.z]) : null;
      } : null })),
  };
}

function step(dt, ctx, J) {
  const D = ctx.data;
  const climb = stepAll(dt, ctx, J);
  const S0 = hostState(ctx);
  const role = roleOf(ctx), solo = soloOf(ctx);
  const line = (S) => {
    const list = myBlocks(J, role === "S" ? "A" : role, solo), e = list[myIndex(J, list, S, solo)], s = e && e.s;
    const txt = s ? textOf(s, solo ? (e.side ? "B" : "A") : role) : "";
    const extra = s && s.id === "row" && S.read ? ` · ROW ${"ABC"[S.row]}` : s && s.id === "manifest" ? "" : s && s.id === "bags" ? ` · ${S.thrown}/3 over, ${S.got}/3 in` : s && s.id === "haul" ? ` · ${S.crates | 0}/${J.crates || 3}${S.carry ? " · CARRYING ONE" : ""}${S.cov ? "" : " · NO BOAT AT THE MOUTH"}` : s && (s.id === "skiff" || s.id === "rivals") && S.rvOut ? ` · ${S.foes | 0} LEFT` : "";
    const pct = s && (s.type === "hold" || s.type === "duo" || s.type === "scout" || s.type === "haul") && S.p > 0 ? ` · ${Math.round(S.p * 100)}%` : s && s.type === "pair" && S.p > 0 ? " · ONE SIDE IN" : "";
    const cov = s && s.type === "duo" && S.cov === 0 && S.p > 0 ? `<br><b style="color:#ffb347">PAUSED · ${J.dive ? (s.main === "A" ? "THE TENDER ISN'T ON THE LINE" : "THE DIVER ISN'T AT THE CAGE") : s.main === "A" ? "THE DEFENDER" : "THE COVER"}${J.dive ? "" : " ISN'T IN PLACE"}</b>` : "";
    const seen = !S.alarm && S.call ? `<br><b style="color:#ff6b5c">RADIO CALL · ALARM IN ${S.call} s</b>` : !S.alarm && S.sn > 0 ? `<br><b style="color:#ffb347">SEEN ${S.sn}%</b>` : "";
    return `${clock(ctx)}${J.name.toLowerCase()}${solo ? "" : ` · ${role === "S" ? "support" : J.roles[role === "B" ? 1 : 0].toLowerCase()}`}${S.scout ? " · scouted" : ""}${S.extra ? " · extra" : ""}<br><b>${txt.toUpperCase()}${extra}${pct}</b>${S.d ? ` · ${S.d} m` : ""}${cov}${seen}${climb ? `<br><b style="color:${SJ.col}">${climb}…</b>` : ""}`;
  };
  if (!ctx.owner) { followHost(ctx, S0, line); return; }
  const S = D.S;
  if (!S) return;
  hostStep(dt, ctx, J);
  if (!S.won && !S.lost && !ctx.done) ctx.hud(line(S));
}
const clock = (ctx) => (Number.isFinite(ctx.left) ? `${actFmt(Math.max(0, ctx.left))} left · ` : "");

let registered = false;
export const SEA_JOB_DEFS = {};
export function registerSeaJobs() {
  if (registered) return;
  registered = true;
  if (!NEWMAP) return;
  import("../mg-bounty.js").then((m) => { openDryAt = (x, z) => m.openDry(x, z, 2); }).catch(() => {});
  for (const J of SEA_JOBS) {
    definePlace({ id: J.id, name: J.name.toUpperCase(), r: SJ.startR, col: SJ.col,
      at: () => { const st = startOf(J); return st ? [st.x, st.z] : J.start ? [J.start[0], J.start[1]] : [0, 0]; },
      h: () => { const st = startOf(J); return st ? st.h : 0; } });
    SEA_JOB_DEFS[J.id] = registerActivity({
      id: J.id, name: J.name.toUpperCase(), col: SJ.col, min: 1, max: 4, solo: true,
      blurb: J.desc,
      noPolice: false, noCheats: true, noWeapons: false, noPvp: true, restore: true,
      duration: R.maxTime - 60, scoreLabel: "TAKE", lowWins: false,
      rules: () => [
        `Two roles: ${J.roles[0]} and ${J.roles[1]}, different jobs at the same time (3rd and 4th players back them up). Alone you do both, slower.`,
        J.cache ? "Swim into the sea cave under the lighthouse; the crates go into the boat held at the cave mouth. Scout the rock from the water first for +10%." : J.dive ? "The strongroom is 20 m down: the air runs out, so the tender sends fresh tanks down the buoy's line during the cut. Scout the wreck first for +10%." : J.barge ? "Climb aboard from the water or a stopped boat. The barge doesn't wait: it reaches the sea in about two minutes." : J.rig ? "Ladders join the boat landing, the cargo deck and the helipad: stand at one end for a moment." : J.isle ? "Night only (8 PM - 5:30 AM). Up a tower or down the vault stairs: stand at the foot (or the top) for a moment. Scout the compound from the water first for +10%." : "Climb aboard from the water (or a stopped boat) at the climb points. Scout the target first for +10%.",
        `${usd(J.fee)}-${usd(J.range[1])} (crew only for pay; guests play for fun). The extra: ${J.extraName}, +${usd(R.extra)}.`,
      ],
      canStart: () => (!startOf(J) ? "NOT ON THIS MAP" : J.night && !isNight() ? `${J.name.toUpperCase()} OPENS AT NIGHT (8 PM - 5:30 AM)` : ""),
      objectives: (ctx) => objList(ctx, J),   // 40.6
      setup: (ctx) => setup(J, ctx),
      step: (dt, ctx) => { const S = ctx.data.S; if (!(S && (S.won || S.lost))) step(dt, ctx, J); },
      hostWhileOut: true,   // crew-mg: the leader out for good still runs the job (its host side is in step) while the crew plays on
      adoptHost: (ctx, last) => adoptSea(J, ctx, last),   // crew-mg: the host hand-over
      hostNet(ctx) {
        const D = ctx.data, S = D.S;
        return S ? { ...S, e: D.sq ? squadNet(D.sq) : undefined, er: rolesNet(D), wx: D.watch ? 1 : undefined, wm: D.watch && D.watch.mastCut ? 1 : undefined } : null;
      },
      // crew-mg2: a returning old host gives the run back: its watch and guards go (the new host's game runs them now)
      yieldHost(ctx) {
        const D = ctx.data;
        if (D.watch) { D.watch.end(); D.watch = null; }
        if (D.sq) { endSquad(D.sq); D.sq = null; }
        clearHostEnemies();
      },
      result: (ctx) => ctx.done === 1 && !!(hostState(ctx) && hostState(ctx).won),
      // 37.5 bridge: the main prize + the extra (the leader's game); the server caps and checks it (whole $500s)
      missionLoot: (ctx) => { const S = ctx.data.S; return S && S.won ? seaLoot(J, S.main, S.extra) : 0; },
      missionFlags: (ctx) => { const S = ctx.data.S; return S && S.won && S.scout ? ["scouted"] : []; },
      winText: "CLEAN GETAWAY",
      resultSummary: (ctx) => { const S = hostState(ctx); return S && S.won ? `${usd(J.fee + S.loot)}${S.scout ? " +10% scouted" : ""}` : ""; },
      onEnd(ctx) { tidy(ctx, J); },
      cleanup(ctx) { tidy(ctx, J); },
    });
  }
  // friends see the leader's guards (their full rigs; hits go to the leader's game)
  const all = Object.values(SEA_JOB_DEFS);
  onActivityNetTick((dt) => {
    const c = actCur(), ctx = c && c.ctx;
    const mine = c && all.includes(c.def) && (c.phase === "count" || c.phase === "run") && ctx && !ctx.owner;
    if (!mine) { if (c && all.includes(c.def) && hostRigCount()) clearHostEnemies(); return; }
    const h = ctx.host();
    if (h && h.d && h.d.e) showHostEnemies(h.d.e, h.p);
    stepHostEnemies(dt);
  });
}
// the game's clock (03-time-weather.js tod; online it follows the shared world clock): night is 8 PM to 5:30 AM
export const isNight = (h = tod) => h >= 20 || h < 5.5;
export const __test = { GRJ, DLJ, FOE, grL, grPt, crateAt, wrPt, wrLoot, inCave, caveXZ, WRECK_Y, raiseAlarm,
  watchCfg, watchStep, isleScript, kfSpot, inVault, KFJ, guardsUp, guardSpots, SHIPS, SHIP_STATE, shipOn, shipPt, rigOn, rigPt, bargeOn, cutBridges, cutDrop, quaySpot, startOf, rideSpot, scriptOf, myBlocks, crewOf, site, LADDERS, RIG_CLIMB, BARGE, bargeLocal };

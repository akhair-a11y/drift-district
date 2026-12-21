// R69: BOUNTY BOARD, bounty hunting as a crew (built on the activity manager, activity.js, and the shared enemy
// system, mg-npc.js). Walk into the start at the BAIL BONDS OFFICE (the plaza in front of the police HQ) and press
// ENTER. 1 to 4 players, solo too, co-op (no friendly fire), police and the cheat off.
// Three bounties in a row, each more dangerous (more guards, a tougher target, a wider search):
//  1. TRACK: the target (a "mark", mg-npc.js) hides with a few armed guards somewhere in the city, on a street or
//     sidewalk away from the other minigame places. An amber search circle on the minimap and the map (and the GPS
//     on its middle) holds it; it's redrawn every few seconds round the target's last sighting and shrinks the
//     closer the nearest player gets. The HUD gives the last-seen distance and direction.
//  2. CHASE: within 40 m with a clear line (or 14 m whatever is in the way, or a shot at any of them) the target is
//     spotted: it runs from you along the streets (tiring as it goes, firing back up close) and the guards fight.
//  3. CAPTURE: hurt the target to under 30% health and it gives up (kneels, hands up) instead of dying; hold the use
//     key (E) next to it for 2 s to cuff it. Killing it instead (a headshot or shooting it once it gave up) still
//     pays, but half: DEAD OR ALIVE, ALIVE PAYS DOUBLE.
//  4. DELIVER: once cuffed it's taken by whoever cuffed it; they bring it to the drop-off (the start) within the time
//     limit (anyone in the crew, if they're out), while backup gunmen come after them. Too slow: it gets away (no pay).
// Pay: the bounty's price, split equally across the crew, added to everyone's money (addMoney) once per bounty.
// Signed in (37.5): BOUNTY BOARD is the bail bondsman's job "Bounty Board" (src/game/missions/data/existing.js): the
// host reserves it when the run starts, the crew accepts, and a cleared board pays once through the server, with
// the marks brought in as the loot (missionLoot below; alive pays double). Guests keep the local pay above.
// Score: the money you made. A win: all three bounties done with something earned.
// Online: the host's game runs the target and guards (friends see and shoot them through mg-npc.js); the circle,
// the stage, the time left and the payouts go out in the host's activity state; a friend's cuffing is a direct
// "mg" message with bc (the bounty number) that the host checks. The host leaving ends it.
import * as THREE from "three";
import { DEFAULT_BINDS, keyLabel } from "../config.js";
import { ui } from "./ctx.js";
import { nearColliders } from "./01-city-layout.js";
import { landHeightAt } from "./02-city-build.js";
import { car } from "./04-vehicles.js";
import { player, session } from "./05-player.js";
import { PD } from "./13-police-heli-hq.js";
import { flash } from "./14-law-loop.js";
import { WEAPONS, WI, pl, rayHit } from "./18-combat-core.js";
import { selectWeapon } from "./20-weapons.js";
import { netDirect } from "./23-online.js";
import { addMoney } from "./38-wrestling.js";
import { serverMoney } from "./economy.js";
import { bountyLoot } from "./missions/data/existing.js";   // 37.5: the marks brought in, as mission loot
import { actCur, actFmt, onActivityNetTick, onActivityTick, registerActivity } from "./activity.js";
import { allPlaces, definePlace, place } from "./activity-places.js";
import { NEWMAP } from "./map-mode.js";
import { NET, nearestRoad, routeBetween } from "./road-net.js";
import { wetStep } from "./road-surface.js";
import { objRun } from "./obj-run.js";   // 40.6: the objective tracker's steps
import { SEA_Y } from "./world-plan.js";
import { KINDS, NPC, clearHostEnemies, endSquad, hostRigCount, livingEnemies, mgHurt, newSquad, playerTargets, releaseEnemy, roadSpot, showHostEnemies, spawnEnemy, squadNet, stepHostEnemies, tickSquad } from "./mg-npc.js";

export const BB = {
  id: "bounty", name: "BOUNTY BOARD", placeName: "BAIL BONDS OFFICE", col: "#e8a33d",
  duration: 900, hostStale: 3.5, r: 4.5,
  spotR: 40, autoSpotR: 14, losEvery: 0.3, lostR: 110, lostT: 10, seenEvery: 6, minR: 22, shrink: 0.45,
  surrender: 0.3,      // share of its health where the target gives up
  overkill: -40,       // a knock-out (punch, car) past this much below zero is a kill, not a surrender
  graceT: 0.8,         // just after giving up, the same burst doesn't kill it
  standUpT: 14, standUpR: 25,   // nobody within 25 m of a target that gave up for 14 s: it gets up and runs again
  tireT: 25, tire: 0.8,
  cuffR: 2.4, cuffT: 2, takenT: 1.2, tapT: 0.2,   // letting go of the use key after tapT stops the cuffing
  deliverT: 150, dropPad: 4, backupEvery: 22, backupN: 2, backupMax: 6, gapT: 4,
  bounties: [
    { guards: 2, hpMul: 1.3, near: 110, far: 190, r: 120, pay: 2000, gunShare: 0.5, gHp: 1 },
    { guards: 3, hpMul: 1.8, near: 150, far: 250, r: 160, pay: 3500, gunShare: 0.65, gHp: 1.25 },
    { guards: 4, hpMul: 2.4, near: 190, far: 310, r: 200, pay: 5000, gunShare: 0.8, gHp: 1.5 },
  ],
  names: ["DEACON 'SLICK' VOSS", "MARLA 'NINE LIVES' QUINT", "BRUNO 'THE MULE' KASK", "TEDDY 'RATTLESNAKE' OAKS", "IVY 'SMOKE' MERCER", "CAL 'BIG TICKET' DRAVEN"],
  loadout: { pistol: [12, 60], smg: [30, 120] },
};
export const ST = { track: 0, chase: 1, down: 2, deliver: 3, gap: 4, over: 5 };

function rng(seed) { let x = (seed >>> 0) || 1; return () => { x ^= x << 13; x >>>= 0; x ^= x >> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; }; }
const myPos = () => (session.mode === "drive" ? car.pos : player.pos);
const r1 = (v) => Math.round(v * 10) / 10;
const useKey = () => { try { return keyLabel((ui.cfgRef.current.binds || DEFAULT_BINDS).use); } catch { return "E"; } };
const COMPASS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
// map north is -z (the minimap's up)
const compass = (dx, dz) => COMPASS[(Math.round(Math.atan2(dx, -dz) / (Math.PI / 4)) + 8) % 8];

// ---------------------------------------------------------------- where things go
// open dry ground: not in water, above the sea, nothing solid within pad metres
export function openDry(x, z, pad = 1.5) {
  if (wetStep(x, z) || landHeightAt(x, z, 60) < SEA_Y + 0.6) return false;
  return !nearColliders(x, z, pad + 6).some((c) => !c.off && c.h > 0.4 && (c.y0 || 0) < 1.7 && x > c.x0 - pad && x < c.x1 + pad && z > c.z0 - pad && z < c.z1 + pad);
}
// the start: on the open plaza in front of the police HQ (it faces -z), to one side of the doors; the first open dry
// spot on a little spiral round that if something was built there
function startSpot() {
  const bx = PD ? PD.x - 10 : 250, bz = PD ? PD.z - 8 : -56;
  for (let k = 0; k < 40; k++) {
    const a = k * 2.4, d = k ? 1.5 + k * 0.6 : 0, x = bx + Math.cos(a) * d, z = bz + Math.sin(a) * d;
    if (openDry(x, z, 2.5)) return [x, z];
  }
  return [bx, bz];
}
// a sidewalk spot by the road nearest x, z (the road's own middle if no side is open)
function streetSpot(x, z) {
  if (!NEWMAP) return roadSpot(x, z);
  const q = nearestRoad(x, z, 120);
  if (!q) return roadSpot(x, z);
  const w = NET.edges[q.e].w || 8;
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2, sx = q.x + Math.cos(a) * (w / 2 + 2), sz = q.z + Math.sin(a) * (w / 2 + 2);
    const q2 = nearestRoad(sx, sz, 30);
    if ((!q2 || q2.d > NET.edges[q2.e].w / 2 + 0.5) && openDry(sx, sz)) return [sx, sz];
  }
  return [q.x, q.z];
}
const awayFromPlaces = (x, z, pad) => allPlaces().every((p) => !p || Math.hypot(p.x - x, p.z - z) > p.r + pad);
// the target's hideout for bounty b: a seeded street spot near..far from the drop-off, dry, open, away from every
// minigame place and reachable by road
export function hideout(seed, b) {
  const B = BB.bounties[b], R = rng(seed * 97 + b * 13 + 5), [dx, dz] = dropXZ();
  let last = null;
  for (let k = 0; k < 80; k++) {
    const a = R() * Math.PI * 2, d = B.near + R() * (B.far - B.near);
    const [x, z] = streetSpot(dx + Math.cos(a) * d, dz + Math.sin(a) * d);
    const dd = Math.hypot(x - dx, z - dz);
    if (dd < B.near * 0.8 || !openDry(x, z, 1) || !awayFromPlaces(x, z, 30)) continue;
    last = [x, z];
    if (!NEWMAP || routeBetween(dx, dz, x, z)) return last;
  }
  return last || streetSpot(dx + B.near, dz);
}
const dropXZ = () => { const p = place(BB.id); return p ? [p.x, p.z] : startSpot(); };

// ---------------------------------------------------------------- the host
function startBounty(ctx, b) {
  const D = ctx.data, B = BB.bounties[b];
  if (D.S) endSquad(D.S);
  D.b = b; D.st = ST.track; D.lostT = 0; D.losT = 0; D.tl = BB.deliverT; D.cuffBy = null; D.takeT = 0; D.backT = 0; D.killed = false; D.chaseT = 0; D.aloneT = 0;
  const S = newSquad({ arena: null, targets: () => playerTargets(ctx, !ctx.done) });
  S.fleeTo = (p, t) => fleeSpot(p, t);
  S.absorb = (p, dmg) => absorb(p, dmg);
  S.canDamage = (p) => !p.mgCuffed;
  S.onKill = (p) => { if (p === D.mark) D.killed = true; };
  S.frozen = true;
  D.S = S;
  const [x, z] = hideout(ctx.seed, b);
  D.home = [x, z];
  D.name = BB.names[(ctx.seed + b * 2) % BB.names.length];
  D.mark = spawnEnemy(S, "mark", x, z, { hpMul: B.hpMul, name: D.name });
  const R = rng(ctx.seed * 31 + b);
  for (let k = 0; k < B.guards; k++) {
    let gx = x, gz = z;
    for (let tr = 0; tr < 8; tr++) { const a = R() * Math.PI * 2, d = 2.5 + R() * 3, cx = x + Math.cos(a) * d, cz = z + Math.sin(a) * d; if (openDry(cx, cz, 0.6)) { gx = cx; gz = cz; break; } }
    spawnEnemy(S, R() < B.gunShare ? "gunman" : "thug", gx, gz, { hpMul: B.gHp, h: R() * Math.PI * 2 });
  }
  newCircle(D, B.r);
}
// the search circle: radius r round a spot near the target's last sighting (the target always inside)
function newCircle(D, r) {
  const mk = D.mark, R = Math.random, a = R() * Math.PI * 2, d = Math.sqrt(R()) * r * 0.55;
  const x = mk ? mk.pos.x : D.home[0], z = mk ? mk.pos.z : D.home[1];
  D.circle = { x: x + Math.cos(a) * d, z: z + Math.sin(a) * d, r };
  D.seenT = BB.seenEvery;
}
// shots on the target: a single hit never takes it from standing to dead (it gives up at 1 health) unless it's a
// headshot; once it gave up a shot kills it (after a short grace), and a cuffed one can't be hurt
function absorb(p, dmg) {
  if (p.mgK !== KINDS.mark) return dmg;
  if (p.mgCuffed) return 0;
  if (p.mgSurr) return p.mgSurrT < BB.graceT ? 0 : dmg;
  if (dmg < 500 && p.hp - dmg <= 0) return p.hp - 1;
  return dmg;
}
// where the target runs: a street spot about 45 m on, away from the player chasing it, dry and out of other places
function fleeSpot(p, t) {
  const ax = p.pos.x - t.x, az = p.pos.z - t.z, L = Math.hypot(ax, az) || 1, a0 = Math.atan2(az / L, ax / L);
  for (const da of [0, 0.5, -0.5, 1, -1, 1.6, -1.6]) {
    const a = a0 + da, [x, z] = roadSpot(p.pos.x + Math.cos(a) * 45, p.pos.z + Math.sin(a) * 45);
    if (!wetStep(x, z) && landHeightAt(x, z, 60) > SEA_Y + 0.6 && awayFromPlaces(x, z, 8)) return [x, z];
  }
  return [p.pos.x + (ax / L) * 20, p.pos.z + (az / L) * 20];
}
function surrender(D, mk) {
  mk.mgSurr = true; mk.mgSurrT = 0; mk.ko = false; mk.hp = Math.max(1, mk.hp); mk.mgAim = false; mk.mgWp = null;
  D.st = ST.down; D.aloneT = 0;
  flash(`${D.name} GAVE UP · CUFF THEM`, BB.col, 2.4);
}
function doCuff(ctx, by) {
  const D = ctx.data, mk = D.mark;
  if (D.st !== ST.down || !mk || mk.mgDead || !mk.mgSurr) return false;
  mk.mgCuffed = true;
  D.st = ST.deliver; D.cuffBy = by; D.tl = BB.deliverT; D.takeT = BB.takenT; D.backT = 6;
  flash(`${D.name} CUFFED · BRING THEM IN`, "#9fe870", 2.4);
  return true;
}
// pay for the current bounty (kind 1 alive, 2 dead, 0 got away) and move on
function settle(ctx, kind) {
  const D = ctx.data, B = BB.bounties[D.b];
  const amt = kind === 1 ? B.pay : kind === 2 ? B.pay / 2 : 0, per = Math.round(amt / Math.max(1, ctx.members.length));
  D.paid.push([D.b, per, kind]);
  if (D.S) { endSquad(D.S); D.S = null; }
  D.mark = null; D.st = ST.gap; D.gapT = BB.gapT;
}
const _o = new THREE.Vector3(), _d = new THREE.Vector3();
function seesPlayer(mk, t, d) {
  _o.set(mk.pos.x, 1.5, mk.pos.z); _d.set(t.x - mk.pos.x, (t.y || 0) + 1.2 - 1.5, t.z - mk.pos.z).normalize();
  const h = rayHit(_o, _d, d + 1, mk, null);
  return h.t >= d - 1.5 || h.kind === "player" || (h.kind === "ped" && h.obj && h.obj.remote) || (h.kind === "veh" && !t.foot);
}
function hostTick(dt, ctx) {
  const D = ctx.data;
  if (D.st === ST.over) return;
  if (D.st === ST.gap) {
    D.gapT -= dt;
    if (D.gapT <= 0) { if (D.b + 1 >= BB.bounties.length) D.st = ST.over; else startBounty(ctx, D.b + 1); }
    return;
  }
  const S = D.S, mk = D.mark;
  if (!S) return;
  // giving up comes before the squad's death check (a knock-out or a hit to 30% is a surrender, not a kill)
  if (mk && mk.mg === S && !mk.mgDead && !mk.mgSurr && D.st !== ST.deliver) {
    if ((mk.ko && mk.hp > BB.overkill) || (mk.hp > 0 && mk.hp <= mk.mgHp0 * BB.surrender)) surrender(D, mk);
  }
  tickSquad(S, dt);
  if (D.killed && D.st !== ST.deliver) { flash(`${D.name} DOWN · DEAD: HALF PAY`, "#ff6b5c", 2.4); settle(ctx, 2); return; }
  const T = (S.T || []).filter((t) => t.alive);
  let tN = null, dN = 1e9;
  if (mk && D.st !== ST.deliver) for (const t of T) { const d = Math.hypot(t.x - mk.pos.x, t.z - mk.pos.z); if (d < dN) { dN = d; tN = t; } }
  if (D.st === ST.track) {
    S.frozen = true;
    D.seenT -= dt;
    if (D.seenT <= 0 && tN) newCircle(D, Math.max(BB.minR, Math.min(BB.bounties[D.b].r, dN * BB.shrink)));
    D.losT -= dt;
    let spotted = S.peds.some((p) => p.mgDead || p.hp < p.mgHp0 - 0.5) || dN < BB.autoSpotR;
    if (!spotted && tN && dN < BB.spotR && D.losT <= 0) { D.losT = BB.losEvery; spotted = seesPlayer(mk, tN, dN); }
    if (spotted) { D.st = ST.chase; D.lostT = 0; S.frozen = false; flash(`${D.name} SPOTTED · TAKE THEM ALIVE`, BB.col, 2.4); }
  } else if (D.st === ST.chase) {
    S.frozen = false;
    D.chaseT += dt;
    mk.mgTire = D.chaseT > BB.tireT ? BB.tire : 1;
    D.circle = { x: mk.pos.x, z: mk.pos.z, r: 10 };
    D.lostT = dN > BB.lostR ? D.lostT + dt : 0;
    if (D.lostT > BB.lostT) { D.st = ST.track; S.frozen = true; newCircle(D, BB.bounties[D.b].r * 0.6); flash(`LOST ${D.name}`, "#ffd38a", 2); }
  } else if (D.st === ST.down) {
    S.frozen = false;
    D.circle = { x: mk.pos.x, z: mk.pos.z, r: 6 };
    D.aloneT = dN > BB.standUpR ? D.aloneT + dt : 0;
    if (D.aloneT > BB.standUpT) {   // left alone: back up and running
      mk.mgSurr = false; mk.hp = mk.mgHp0 * 0.5; D.st = ST.chase; D.lostT = 0;
      flash(`${D.name} GOT UP AND RAN`, "#ffd38a", 2);
    }
  } else if (D.st === ST.deliver) {
    D.tl -= dt;
    if (mk && D.takeT > 0) { D.takeT -= dt; D.circle = { x: mk.pos.x, z: mk.pos.z, r: 6 }; if (D.takeT <= 0) { releaseEnemy(S, mk); D.mark = null; } }
    const [dx, dz] = dropXZ(), P = place(BB.id);
    D.circle = { x: dx, z: dz, r: (P ? P.r : BB.r) + BB.dropPad };
    D.backT -= dt;
    if (D.backT <= 0 && T.length) {   // backup: gunmen on the streets round whoever has the bounty
      D.backT = BB.backupEvery;
      const c = T.find((t) => t.id === D.cuffBy) || T[0];
      for (let k = 0; k < BB.backupN && livingEnemies(S) < BB.backupMax && S.peds.length < NPC.maxActive; k++) {
        const a = Math.random() * Math.PI * 2, [bx, bz] = roadSpot(c.x + Math.cos(a) * 45, c.z + Math.sin(a) * 45);
        if (!wetStep(bx, bz)) spawnEnemy(S, "gunman", bx, bz, { hpMul: BB.bounties[D.b].gHp });
      }
    }
    const cid = D.cuffBy === "me" ? "me" : D.cuffBy, carrier = T.filter((t) => t.id === cid);   // whoever cuffed it brings it in (anyone, if they're out)
    if ((carrier.length ? carrier : T).some((t) => Math.hypot(t.x - dx, t.z - dz) < D.circle.r)) { flash(`${D.name} DELIVERED`, "#ffd34d", 2.4); settle(ctx, 1); return; }
    if (D.tl <= 0) { flash(`${D.name} GOT AWAY`, "#ff6b5c", 2.4); settle(ctx, 0); }
  }
}

// ---------------------------------------------------------------- everyone
// the shared state: the host's own, or what the host last sent
function shared(ctx) {
  const D = ctx.data;
  if (ctx.owner) {
    const mk = D.mark;
    return { b: D.b, st: D.st, c: D.circle ? [D.circle.x, D.circle.z, D.circle.r] : null, tl: D.tl, pd: D.paid, n: D.name,
      mk: mk && !mk.mgDead ? [mk.pos.x, mk.pos.z, (mk.mgSurr ? 1 : 0) | (mk.mgCuffed ? 2 : 0)] : null };
  }
  const h = ctx.host();
  if (!h || !h.d) return null;
  const d = h.d, row = (d.e || []).find((a) => a[5] === KINDS.mark.id);
  return { b: d.b, st: d.st, c: d.c, tl: d.tl, pd: d.pd || [], n: d.n, age: h.age, p: h.p,
    mk: row && !(row[6] & 1) ? [row[1], row[2], (row[6] & 256 ? 1 : 0) | (row[6] & 512 ? 2 : 0)] : null };
}
function loadout() {
  for (const id in BB.loadout) {
    const iv = pl.inv[id], w = WEAPONS.find((q) => q.id === id);
    if (!iv || !w) continue;
    iv.owned = true; iv.mag = Math.max(iv.mag || 0, BB.loadout[id][0]); iv.res = Math.max(iv.res || 0, BB.loadout[id][1]);
  }
  if (WI.pistol != null) selectWeapon(WI.pistol);
}
// the use key being let go (holding it cuffs): counted by a keyup listener, compared with the count at the press
let useUps = 0, listening = false;
function listen() {
  if (listening || typeof globalThis.addEventListener !== "function") return;
  listening = true;
  globalThis.addEventListener("keyup", (ev) => {
    let code = "KeyE";
    try { code = (ui.cfgRef.current.binds || DEFAULT_BINDS).use; } catch { /* defaults */ }
    if (ev.code === code) useReleased();
  });
}
export function useReleased() { useUps++; }   // (the keyup listener; the check calls it too)
// 40.6: the tracker's steps (the GPS guide: the search circle, the mark, the drop-off; the player's own waypoint
// stays theirs). The same loop for each of the three bounties.
const OBJ_I = { [ST.track]: 0, [ST.chase]: 1, [ST.down]: 2, [ST.deliver]: 3 };
function bountySteps(ctx) {
  const v = () => ctx.data.view, mkAt = () => { const sh = v(); return sh && sh.mk ? [sh.mk[0], sh.mk[1]] : null; };
  return { steps: [
    { id: "find", text: "Find the mark in the circle", at: () => { const sh = v(); return sh && sh.c && sh.st === ST.track ? [sh.c[0], sh.c[1]] : null; } },
    { id: "take", text: "Wound them until they give up", kind: "kill", at: mkAt },
    { id: "cuff", text: `Hold ${useKey()} next to them to cuff them`, kind: "hold", at: mkAt },
    { id: "deliver", text: "Bring them to the bondsman", kind: "deliver", at: () => dropXZ() },
    { id: "clear", text: "Clear all three bounties", kind: "win" },
  ] };
}
function bountyObj(ctx, sh) {
  const T = objRun(ctx, BB.id);
  if (!T.on) return;
  const n = BB.bounties.length, b = Math.min(sh.b + (sh.st === ST.gap ? 1 : 0), n - 1);
  T.step(sh.st === ST.over ? 4 : sh.st === ST.gap ? 0 : OBJ_I[sh.st] ?? 0);
  if (sh.st === ST.track || sh.st === ST.gap) T.progress(b + 1, n);
  const mk = sh.mk && sh.st !== ST.track && sh.st !== ST.gap;
  T.marks((mk ? "m" : "") + (sh.st === ST.deliver ? "d" : ""), () => [
    ...(mk ? [{ at: () => { const s = ctx.data.view; return s && s.mk ? [s.mk[0], s.mk[1]] : null; }, kind: "target", label: sh.n || "MARK" }] : []),
    ...(sh.st === ST.deliver ? [{ at: dropXZ(), kind: "dropoff", label: "BONDSMAN" }] : []),
  ]);
  // the delivery clock while a cuffed mark is on the way in, else the run's own
  if (sh.st === ST.deliver) T.timer("d" + sh.b, () => { const s = ctx.data.view; return s && s.st === ST.deliver ? s.tl : null; });
  else T.timer("run", () => (ctx.done ? null : ctx.left));
}

export let BOUNTY = null;
export function registerBounty() {
definePlace({ id: BB.id, name: BB.placeName, at: startSpot, h: Math.PI, r: BB.r, col: BB.col });
listen();

BOUNTY = registerActivity({
  id: BB.id, name: BB.name, col: BB.col, min: 1, max: 4, solo: true,
  blurb: "Track down three dangerous bounties as a crew. Alive pays double.",
  duration: BB.duration, scoreLabel: "BOUNTY $", lowWins: false, noPolice: true, noCheats: true, noWeapons: false, noPvp: true, restore: true,
  objectives: bountySteps,
  rules: () => [
    "Three bounties, each more dangerous. Search the amber circle: it shrinks as you close in.",
    `Wound a target until it gives up, then hold ${useKey()} next to it to cuff it. Dead or alive: alive pays double.`,
    "Bring each cuffed bounty back here before time runs out. The pay is split across the crew.",
  ],
  setup(ctx) {
    const D = ctx.data;
    D.got = {}; D.earned = 0; D.cuff = null; D.paid = []; D.b = 0; D.st = ST.track;
    loadout();
    if (ctx.owner) startBounty(ctx, 0);
    flash(BB.name, BB.col, 2);
  },
  onGo(ctx) { loadout(); },
  // E: start cuffing a target that gave up, next to it on foot
  onUse(ctx) {
    const D = ctx.data, sh = shared(ctx);
    if (!sh || sh.st !== ST.down || !sh.mk || session.mode !== "foot") return false;
    if (Math.hypot(player.pos.x - sh.mk[0], player.pos.z - sh.mk[1]) > BB.cuffR) return false;
    D.cuff = { t: 0, b: sh.b, ups: useUps };
    return true;
  },
  step(dt, ctx) {
    const D = ctx.data, sh = shared(ctx);
    if (!ctx.owner && (!sh || sh.age > BB.hostStale) && ctx.t > 4) { ctx.lose("HOST LEFT"); return; }
    if (!sh) { ctx.hud("waiting for the host"); return; }
    D.view = sh;
    // payouts: once each
    for (const [b, per, kind] of sh.pd || []) {
      if (D.got[b]) continue;
      D.got[b] = 1;
      // guests: the bounty's price into the local wallet; signed in, the server pays the Bounty Board job (37.5)
      if (per > 0) { addMoney(per); D.earned += per; flash(serverMoney() ? `BOUNTY IN · ${kind === 1 ? "ALIVE" : "DEAD"}` : `+$${per} · ${kind === 1 ? "ALIVE" : "DEAD"}`, "#9fe870", 2.4); }
    }
    ctx.setScore(D.earned); ctx.setExtra(`$${D.earned}`);
    bountyObj(ctx, sh);   // 40.6: the tracker's step, target, markers and clock (the GPS guide)
    if (sh.st === ST.over) { flash("BOUNTY BOARD CLEARED", "#ffd34d", 2.6); ctx.finish(D.earned); return; }
    // cuffing (holding the use key next to it)
    let cuffTxt = "";
    if (D.cuff) {
      const near = sh.mk && Math.hypot(player.pos.x - sh.mk[0], player.pos.z - sh.mk[1]) < BB.cuffR + 0.6;
      if (useUps !== D.cuff.ups && D.cuff.t < BB.tapT) D.cuff.ups = useUps;   // a quick tap (the phone's Use button) keeps going: stay next to it
      if (sh.st !== ST.down || sh.b !== D.cuff.b || !near || session.mode !== "foot" || useUps !== D.cuff.ups) { D.cuff = null; if (sh.st === ST.down) flash("CUFFING STOPPED", "#ffd38a", 1.2); }
      else {
        D.cuff.t += dt;
        cuffTxt = ` · <b>CUFFING ${"█".repeat(Math.round((D.cuff.t / BB.cuffT) * 10))}${"░".repeat(10 - Math.min(10, Math.round((D.cuff.t / BB.cuffT) * 10)))}</b>`;
        if (D.cuff.t >= BB.cuffT) {
          if (ctx.owner) doCuff(ctx, "me");
          else if (sh.p) netDirect(sh.p.id, { k: "mg", bc: sh.b });
          D.cuff = null;
        }
      }
    }
    const mp = myPos(), B = BB.bounties[Math.min(sh.b, BB.bounties.length - 1)], head = `BOUNTY ${Math.min(sh.b + 1, BB.bounties.length)}/${BB.bounties.length}`;
    let txt = "";
    if (sh.st === ST.track && sh.c) {
      const dx = sh.c[0] - mp.x, dz = sh.c[1] - mp.z, d = Math.hypot(dx, dz);
      txt = `${head} · <b>${sh.n || ""}</b> · $${B.pay} · search the circle (${Math.round(sh.c[2])} m) · last seen ${d < sh.c[2] ? "close by" : `${Math.round(d)} m ${compass(dx, dz)}`}`;
    } else if (sh.st === ST.chase) txt = `${head} · <b>${sh.n || ""} SPOTTED</b> · wound them until they give up · DEAD OR ALIVE: alive pays double`;
    else if (sh.st === ST.down) txt = `${head} · <b>${sh.n || ""} GAVE UP</b> · hold ${useKey()} next to them to cuff them${cuffTxt}`;
    else if (sh.st === ST.deliver && sh.c) txt = `${head} · <b>DELIVER</b> ${sh.n || ""} to the ${BB.placeName} · ${actFmt(sh.tl)} left · ${Math.round(Math.hypot(sh.c[0] - mp.x, sh.c[1] - mp.z))} m`;
    else if (sh.st === ST.gap) txt = `${head} done · next bounty coming up`;
    ctx.hud(`${txt} · $${D.earned} earned`);
  },
  hostNet(ctx) {
    const D = ctx.data;
    const c = D.circle ? [r1(D.circle.x), r1(D.circle.z), Math.round(D.circle.r)] : null;
    return { b: D.b, st: D.st, c, tl: Math.round((D.tl || 0) * 10) / 10, pd: D.paid, n: D.name, e: D.S ? squadNet(D.S) : [] };
  },
  // a hit from the host's enemies, or (host) a friend cuffing the target next to it
  onDirect(m, ctx, from) {
    if (m.k !== "mg") return;
    if (m.bc == null) { mgHurt(m); return; }
    const D = ctx.data, mk = D.mark;
    if (!ctx.owner || m.bc !== D.b || !from || !mk || !ctx.members.includes(from.id)) return;
    if (Math.hypot((from.x ?? 1e9) - mk.pos.x, (from.z ?? 1e9) - mk.pos.z) > BB.cuffR + 2.5) return;
    doCuff(ctx, from.id);
  },
  drawMini(g, fx, fz, MS, zoom, R, ctx) {
    const sh = ctx.data.view;
    if (!sh || !sh.c) return;
    g.beginPath(); g.setLineDash && g.setLineDash([6 / zoom, 5 / zoom]);
    g.arc((fx - sh.c[0]) * MS, (fz - sh.c[1]) * MS, Math.max(2, sh.c[2] * MS), 0, Math.PI * 2);
    g.strokeStyle = sh.st === ST.deliver ? "#9fe870" : BB.col; g.lineWidth = 2 / zoom; g.stroke();
    g.setLineDash && g.setLineDash([]);
    if (sh.mk && sh.st !== ST.track) { g.beginPath(); g.arc((fx - sh.mk[0]) * MS, (fz - sh.mk[1]) * MS, 4 / zoom, 0, Math.PI * 2); g.fillStyle = BB.col; g.fill(); }
  },
  drawBig(dot, label, ring, ctx) {
    const sh = ctx.data.view;
    if (!sh || !sh.c) return;
    ring(sh.c[0], sh.c[1], Math.max(1, sh.c[2]), sh.st === ST.deliver ? "#9fe870" : BB.col);
    label(sh.st === ST.deliver ? "DROP-OFF" : "BOUNTY", sh.c[0], sh.c[1], BB.col, -10);
  },
  result: (ctx) => ctx.done === 1 && ctx.data.earned > 0,
  // 37.5: the job's loot, from the host's settled marks (alive, dead or got away); the server caps and checks it
  missionLoot: (ctx) => bountyLoot(ctx.data.paid),
  winText: "BOUNTIES CLAIMED",
  finishText: "BOARD CLEARED",
  onEnd(ctx) { stopAll(ctx); },
  cleanup(ctx) { stopAll(ctx); },
});
function stopAll(ctx) {
  const D = ctx.data;
  if (D.S) { endSquad(D.S); D.S = null; }
  D.mark = null; D.cuff = null;
  clearHostEnemies();
}
// the host runs the bounties
onActivityTick((dt, now, myDef, myPhase) => {
  if (myDef !== BOUNTY) return;
  const c = actCur(), ctx = c && c.ctx;
  if (ctx && ctx.owner && myPhase === "run") hostTick(dt, ctx);
});
// a friend draws the host's target and guards (and can shoot them)
onActivityNetTick((dt) => {
  const c = actCur(), ctx = c && c.ctx;
  const mine = c && c.def === BOUNTY && (c.phase === "count" || c.phase === "run") && ctx && !ctx.owner;
  if (!mine) { if (c && c.def === BOUNTY && hostRigCount()) clearHostEnemies(); return; }
  const h = ctx.host();
  if (h && h.d && h.d.e) showHostEnemies(h.d.e, h.p);
  stepHostEnemies(dt);
});
}

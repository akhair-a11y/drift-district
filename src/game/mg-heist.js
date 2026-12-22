// Stage 24.3: THE MERIDIAN JOB, a co-op bank heist at MERIDIAN TRUST (bank.js), on the activity manager.
// Solo or with up to 3 friends (no friendly fire). Start in the bank's getaway lot, where everyone's getaway car waits.
//  1. Arrive: go in, past the teller counter, to the vault door.
//  2. The vault: stand at the door while the drill runs (anyone in the crew; leaving pauses it).
//  3. The vault swings open and the alarm goes off: police come for everyone (wanted level, as in free roam).
//     Six loot bags inside: walk over one to take it, two at most each.
//  4. Escape: drive the bags to the safe spot (seeded, a few hundred metres away, on the map). Bags are handed in
//     as soon as you reach it. Done when every bag is in, or the crew is all at the safe spot with some delivered.
//  Fails if everyone is out (wasted or busted), the loot is gone (carriers went down, nothing left), or time runs out.
//  Pay: each crew member gets $750 per bag delivered, in the same wallet as DD Arena and the gun shop (guests).
//  Signed in (37.5): the fixer's job "The Meridian Job" (src/game/missions/data/existing.js): the host reserves it when
//  the run starts, the crew accepts, and a won heist pays once through the server, with the bags delivered as the
//  loot (missionLoot below).
// The host decides everything (bags, drill, alarm, delivery) from where the crew is; members only read the host's
// short state: hostNet = [stage, drill, alarm seconds, bags, delivered, end]. Nothing else goes over the network.
import * as THREE from "three";
import { net, scene } from "./00-scene.js";
import { landHeightAt } from "./02-city-build.js";
import { attachHeadlights, buildFromTraffic, car, disposeVehicle, ownCar, set_car, vehicles } from "./04-vehicles.js";
import { applyStyleMods } from "./car-style.js";
import { player, session } from "./05-player.js";
import { TTYPES } from "./07-traffic.js";
import { addStars, law } from "./11-wanted.js";
import { flash } from "./14-law-loop.js";
import { WEAPONS, pl } from "./18-combat-core.js";
import { addMoney } from "./38-wrestling.js";
import { serverMoney } from "./economy.js";
import { JOB_LOOT } from "./missions/data/existing.js";   // 37.5: bags delivered, as mission loot
import { actCur, actFmt, dismountNow, onActivityNetTick, onActivityTick, registerActivity } from "./activity.js";
import { definePlace, place } from "./activity-places.js";
import { BANK, setVault, stepBank } from "./bank.js";
import { seeded } from "./interior-kit.js";
import { pickSpot } from "./mg-pvr.js";
import { clearHostEnemies, endSquad, hostRigCount, newSquad, playerTargets, showHostEnemies, spawnEnemy, squadNet, stepHostEnemies, tickSquad } from "./mg-npc.js";   // 38.7 (the finales' guards)
import { SOLO_FALLBACK_SPEED_MULT, createTwoPersonAction, triggerHalf } from "./missions/two-person.js";
import { adoptSquad, soloNow, spotOf, yieldSquads } from "./missions/crew-run.js";   // crew-mg: the host hand-over   // 38.7 (the time lock's two keycards)
import { finaleLoot } from "./missions/data/heists.js";   // 38.7 (pure data)
import { foeMarks, objRun } from "./obj-run.js";   // 40.6: the objective tracker's steps

export const HEIST = { drill: 15, doorR: 2.6, grabR: 1.3, carry: 2, safeR: 10, safeD: [320, 480], wrapT: 5, alarmStars: 3, pay: 750, time: 480,
  guns: { pistol: [12, 60], smg: [30, 120] } };
const IN = -1, DONE = 100, LOST = 101;
// crew-mg2: a bag a carrier who's gone (left the run, or out for good) had: dropped where they were, [x, y, z] in its
// slot of S.bags, for anyone in the crew to walk over and take (nowhere known: lost, as before)
const dropped = (b) => Array.isArray(b);
const loose = (b) => b === IN || dropped(b);
const carried = (b) => typeof b === "number" && b >= 0 && b < DONE;
const bagAt = (b, L) => (dropped(b) ? { x: b[0], y: b[1], z: b[2] } : L);
function dropBags(ctx, S, alive) {
  S.bags.forEach((b, k) => {
    if (!carried(b) || alive.includes(ctx.members[b])) return;
    const at = spotOf(ctx, ctx.members[b], ctx.peers().find((q) => q.id === ctx.members[b]));
    S.bags[k] = at ? [Math.round(at.x * 10) / 10, Math.round((at.y || 0) * 10) / 10, Math.round(at.z * 10) / 10] : LOST;
  });
}
const ST = { arrive: 0, drill: 1, open: 2 };

const ROLES = ["driver", "lookout", "gunner", "tech"];
const NAMES = { driver: "DRIVER", lookout: "LOOKOUT", gunner: "GUNNER", tech: "VAULT TECH" };
const JOBS = {
  driver: "Get the crew out in your upgraded SUV with nitro.",
  lookout: "Call out police. Your scanner marks nearby patrols for the crew.",
  gunner: "Cover the crew with a rifle and extra ammunition.",
  tech: "Stand at the vault door to drill 50% faster.",
};

// Honor explicit picks before filling empty slots. One host sends the final
// order in the countdown parameters so a late packet can't change roles.
export function heistRoles(picks, members) {
  if (members.length < 2) return { jobs: [] };
  const left = new Set(ROLES);
  const jobs = members.map(id => left.delete(picks[id]) ? picks[id] : null);
  const spare = [...left];
  return { jobs: jobs.map(job => job || spare.shift()) };
}
function lookoutActive(ctx) {
  if (!Array.isArray(ctx.params.jobs)) return false;
  const slot = ctx.params.jobs.indexOf("lookout");
  if (slot < 0) return false;
  if (slot === ctx.slot) return ctx.done !== 2;
  return ctx.peers().some(q => q.id === ctx.members[slot] && !q.gone && q.done !== 2);
}
function pursuit(ctx, S) {
  if (S.stage < ST.open || S.end || ctx.done) return;
  const D = ctx.data;
  // Single escalation per wave. Avoid restarting a chase after a clean escape.
  const wave = ctx.solo ? 0 : S.alarm >= 120 ? 2 : S.alarm >= 60 ? 1 : 0;
  if (D.alarmOn && wave <= D.wave) return;
  const chased = !D.alarmOn || law.stars > 0;
  D.alarmOn = true; D.wave = wave;
  if (!chased) return;
  const stars = HEIST.alarmStars + wave;
  if (law.stars < stars) addStars(stars - law.stars);
  if (wave) flash(wave === 1 ? "ROADBLOCK UNITS DISPATCHED" : "MILITARY RESPONSE", "#ff9a68", 2.5);
}

let Hctx = null;        // the running heist's ctx (for the host's tick, which runs even when the host is out)
let bagM = [];          // bag meshes, one per loot spot
const peerPos = (p) => (p && p.st && p.st.m === "d" && p.veh ? p.veh.pos : p ? { x: p.x, y: p.y, z: p.z } : null);
const myPos = () => (session.mode === "drive" ? car.pos : player.pos);
const posOf = (ctx, id) => (id === ctx.me ? myPos() : peerPos(net.peers.get(id)));

function bagMeshes() {
  if (bagM.length) return bagM;
  const mat = new THREE.MeshStandardMaterial({ color: 0x24282c, roughness: 0.85 });
  const strap = new THREE.MeshStandardMaterial({ color: 0x8a6a2a, roughness: 0.6 });
  const tag = new THREE.MeshBasicMaterial({ color: 0x5fd07a });
  for (let k = 0; k < 6; k++) {
    const g = new THREE.Group();
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.7, 10).rotateZ(Math.PI / 2), mat); b.castShadow = true; g.add(b);
    const s = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.025, 6, 14), strap); s.position.y = 0.26; g.add(s);
    const tg = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 0.02), tag); tg.position.set(0, 0.05, 0.27); g.add(tg);
    g.visible = false; scene.add(g); bagM.push(g);
  }
  return bagM;
}
function giveGuns(L) {
  for (const w of WEAPONS) { const iv = pl.inv[w.id]; if (!iv || w.id === "fists") continue; const g = L[w.id]; if (g) { iv.owned = true; iv.mag = g[0]; iv.res = Math.max(iv.res, g[1]); } }
}
// the shared state as I see it: the host's own, or the host's last message
function state(ctx) {
  if (ctx.owner) return ctx.data.S;
  const h = ctx.host();
  if (!h || !Array.isArray(h.d)) return null;
  const d = h.d;
  return { stage: d[0], drill: d[1], alarm: d[2], bags: d[3], delivered: d[4], end: d[5] };
}

// ---------------------------------------------------------------- the host's game
function hostTick(dt, ctx) {
  const S = ctx.data.S, B = BANK;
  if (!S || S.end) return;
  const alive = ctx.members.filter((id) => {
    if (id === ctx.me) return ctx.done !== 2;
    const q = ctx.peers().find((r) => r.id === id);
    return q && !q.gone && q.done !== 2;
  });
  // carriers who went down or left drop their bags where they were (crew-mg2)
  dropBags(ctx, S, alive);
  if (!alive.length) { S.end = 2; S.why = "EVERYONE'S OUT"; return; }
  const door = { x: B.vault.x, z: B.vault.z + 1.3 };
  if (S.stage < ST.open) {
    let speed = 0;
    for (const id of alive) {
      const p = posOf(ctx, id);
      if (!p || Math.hypot(p.x - door.x, p.z - door.z) >= HEIST.doorR) continue;
      const tech = ctx.params.jobs?.[ctx.members.indexOf(id)] === "tech";
      speed = Math.max(speed, tech ? 1.5 : 1);
    }
    if (speed) { S.stage = ST.drill; S.drill = Math.min(1, S.drill + speed * dt / HEIST.drill); }
    if (S.drill >= 1) { S.stage = ST.open; S.alarm = 0; }
  } else S.alarm += dt;
  if (S.stage === ST.open) {
    // grabs: walk over a bag in the vault
    for (let k = 0; k < S.bags.length; k++) {
      if (!loose(S.bags[k])) continue;
      const L = bagAt(S.bags[k], B.loot[k]), ly = dropped(S.bags[k]) ? L.y : 0;
      for (const id of alive) {
        const p = posOf(ctx, id), slot = ctx.members.indexOf(id);
        if (!p || S.bags.filter((b) => b === slot).length >= HEIST.carry) continue;
        if (Math.hypot(p.x - L.x, p.z - L.z) < HEIST.grabR && Math.abs((p.y || 0) - ly) < 2) { S.bags[k] = slot; break; }
      }
    }
    // deliveries: a carrier at the safe spot hands their bags in
    const sp = ctx.data.safe;
    for (const id of alive) {
      const p = posOf(ctx, id), slot = ctx.members.indexOf(id);
      if (p && Math.hypot(p.x - sp.x, p.z - sp.z) < HEIST.safeR) S.bags.forEach((b, k) => { if (b === slot) S.bags[k] = DONE; });
    }
  }
  S.delivered = S.bags.filter((b) => b === DONE).length;
  const onUs = S.bags.some(carried), inVault = S.bags.some(loose);
  const allSafe = alive.every((id) => { const p = posOf(ctx, id); return p && Math.hypot(p.x - ctx.data.safe.x, p.z - ctx.data.safe.z) < HEIST.safeR; });
  // done: every bag in, or the whole crew waiting at the safe spot (no bags on anyone) for a few seconds
  S.safeT = S.delivered > 0 && !onUs && allSafe ? (S.safeT || 0) + dt : 0;
  if (S.delivered === S.bags.length || S.safeT >= HEIST.wrapT) { S.end = 1; return; }
  if (S.stage === ST.open && !onUs && !inVault && !S.delivered) { S.end = 2; S.why = "THE LOOT IS GONE"; }
}

// 40.6: the tracker's steps: to the vault door, the drill, the bags (markers on the ones still in the vault), the
// safe spot, the crew waiting there. HS: the step for the shared state (bags carried by me, still in the vault)
const mid = (L) => (L && L.length ? [L.reduce((a, p) => a + p.x, 0) / L.length, L.reduce((a, p) => a + p.z, 0) / L.length] : null);
const HS = { door: 0, drill: 1, grab: 2, go: 3, wait: 4 };
function heistSteps(ctx) {
  const D = ctx && ctx.data, safe = () => (D && D.safe ? [D.safe.x, D.safe.z] : null);
  return { steps: [
    { id: "door", text: "Get to the vault door", at: () => [BANK.vault.x, BANK.vault.z + 1.3] },
    { id: "drill", text: "Hold the door while it drills", kind: "hold", at: () => [BANK.vault.x, BANK.vault.z + 1.3] },
    { id: "grab", text: "Grab the loot bags", kind: "collect", at: () => mid(BANK.loot) },
    { id: "go", text: "Get the bags to the safe spot", kind: "deliver", at: safe },
    { id: "wait", text: "Wait there with the crew", kind: "hold", at: safe },
  ] };
}
function heistObj(ctx, S, carry, inVault, carryMax, loot, safe, stage, foes) {
  const T = objRun(ctx, ctx.data.__oid);
  if (!T.on) return;
  const i = !stage.open ? (stage.drill ? HS.drill : HS.door)
    : carry && inVault && carry < carryMax ? HS.grab : carry ? HS.go : inVault ? HS.grab : S.delivered ? HS.wait : HS.go;
  T.step(i);
  if (i === HS.drill) T.progress(Math.round(S.drill * 100), 100);
  else if (i === HS.grab) T.progress(S.bags.length - inVault, S.bags.length);
  else if (i === HS.go) T.progress(S.delivered, S.bags.length);
  const open = stage.open, mask = open ? S.bags.map((b) => (dropped(b) ? b.join(",") : b === IN ? 1 : 0)).join("") : "", f = foes || { key: "", list: [] };
  T.marks(mask + "|" + f.key, () => [
    ...(open ? S.bags.map((b, k) => (loose(b) ? { at: dropped(b) ? [b[0], b[2], b[1]] : [loot[k].x, loot[k].z], kind: "pickup", label: dropped(b) ? "DROPPED" : "" } : null)).filter(Boolean) : []),
    ...(open ? [{ at: [safe.x, safe.z], kind: "dropoff", label: "SAFE SPOT" }] : []),
    ...f.list,
  ].slice(0, 24));
}

export let HEIST_DEF = null;
export function registerHeist() {
  // the start: the bank's getaway lot, in front of the doors (follows the bank's place)
  definePlace({ id: "heist", name: "MERIDIAN TRUST LOT", at: () => { const b = place("bank"); return [b.x, b.z + 11.5]; }, h: 0, r: 5.5, col: "#3fd0a0" });

  // the host's tick runs even when the host is out (wasted), so the crew's heist carries on; the vault door swings
  onActivityTick((dt, now, def, phase) => {
    stepBank(dt);
    if (Hctx && def === HEIST_DEF && phase === "run" && Hctx.owner) hostTick(dt, Hctx);
  });

  HEIST_DEF = registerActivity({
    id: "heist", name: "THE MERIDIAN JOB", col: "#3fd0a0", min: 1, max: 4, solo: true, scoreLabel: "LOOT $", lowWins: false, scoreUnit: "",
    blurb: "Crack the vault at Meridian Trust and get the bags to the safe spot.",
    objectives: heistSteps,
    roles: ROLES, roleNames: NAMES, lobbyAssign: heistRoles, crewPickTime: 8,
    duration: HEIST.time,
    noPolice: (ctx) => !ctx.data.alarmOn, noCheats: true, noWeapons: false, noPvp: true, restore: true,
    rules: ctx => [
      ...(ctx.data.job ? [NAMES[ctx.data.job] + " · " + JOBS[ctx.data.job]] : []),
      "Go in and stand at the vault door while the drill runs.",
      "The alarm goes off when it opens: grab the loot bags (2 each), the police are coming.",
      "Drive the bags to the safe spot on your map. $" + HEIST.pay + " a bag for each of you.",
    ],
    setup(ctx) {
      const D = ctx.data, B = BANK, rnd = seeded(((ctx.seed || 7) % 2147483646) + 1);
      const sp = pickSpot(rnd, B.x, B.z, HEIST.safeD[0], HEIST.safeD[1], null);
      D.job = !ctx.solo && ROLES.includes(ctx.params.jobs?.[ctx.slot]) ? ctx.params.jobs[ctx.slot] : null;
      D.safe = { x: sp[0], z: sp[1] };
      D.S = ctx.owner ? { stage: ST.arrive, drill: 0, alarm: -1, bags: B.loot.map(() => IN), delivered: 0, end: 0, why: "" } : null;
      D.alarmOn = false; D.vehs = []; D.lastBags = 0; D.vaultSeen = false; D.__oid = "heist";
      Hctx = ctx;
      setVault(false, true);
      bagMeshes().forEach((g, k) => { const L = B.loot[k]; g.position.set(L.x, 0.27, L.z); g.rotation.set(0, k, 0); g.visible = true; });
      // my getaway car, in my bay
      const bay = B.parking[ctx.slot % B.parking.length];
      const ty = TTYPES.find((t) => t.name === "suv") || TTYPES[0];
      const v = buildFromTraffic(ty, [0x1d2024, 0x2b3a2b, 0x3a2b2b, 0x2b2f3a][ctx.slot % 4]);
      v.heistCar = true;
      if (D.job === "driver") {
        Object.assign(v.mods, { engine: 2, brakes: 2, handling: 2, nitro: true });
        applyStyleMods(v);
      }
      v.pos.set(bay.x, landHeightAt(bay.x, bay.z, 0.5), bay.z); v.heading = 0; v.vel.set(0, 0, 0); v.lastGH = v.pos.y;
      v.group.position.copy(v.pos); v.group.rotation.set(0, v.heading, 0);
      if (!vehicles.includes(v)) vehicles.push(v);
      D.vehs.push(v);
      if (session.mode !== "foot") dismountNow(B.door.x + (ctx.slot - 1.5) * 1.4, B.door.z + 3, Math.PI);
      else { const pd = place("heist"); dismountNow(pd.x + (ctx.slot - 1.5) * 1.4, pd.z - 2, Math.PI); }
      giveGuns(HEIST.guns);
      if (D.job === "gunner") giveGuns({ rifle: [30, 360] });
      flash(ctx.solo ? "THE MERIDIAN JOB · SOLO" : "THE MERIDIAN JOB · " + (NAMES[D.job] || "CREW"), "#3fd0a0", 2.4);
    },
    step(dt, ctx) {
      const D = ctx.data, S = state(ctx), B = BANK;
      if (!S) { ctx.hud("waiting for the host"); return; }
      // the vault door and the alarm, the same for everyone
      if (S.stage >= ST.open && !D.vaultSeen) { D.vaultSeen = true; setVault(true); flash("THE VAULT IS OPEN · ALARM!", "#ff5a4a", 2.6); }
      pursuit(ctx, S);
      // bags: in the vault, on my back, on a friend
      const mine = ctx.slot;
      bagM.forEach((g, k) => {
        const b = S.bags[k];
        if (b === IN) { const L = B.loot[k]; g.position.set(L.x, 0.27, L.z); g.visible = true; return; }
        if (dropped(b)) { g.position.set(b[0], b[1] + 0.27, b[2]); g.visible = true; return; }   // (crew-mg2)
        if (b === DONE || b === LOST || b == null) { g.visible = false; return; }
        const id = ctx.members[b], p = posOf(ctx, id);
        if (!p) { g.visible = false; return; }
        const n = S.bags.slice(0, k).filter((q) => q === b).length;
        g.visible = !(id === ctx.me && session.mode === "drive");
        g.position.set(p.x, (p.y || 0) + 1.25 + n * 0.3, p.z); g.rotation.y = id === ctx.me ? player.heading : 0;
      });
      const carry = S.bags.filter((b) => b === mine).length;
      if (carry > D.lastBags) flash(`LOOT BAG ${carry}/${HEIST.carry}`, "#3fd0a0", 1.2);
      D.lastBags = carry;
      heistObj(ctx, S, carry, S.bags.filter(loose).length, HEIST.carry, B.loot, D.safe, { open: S.stage >= ST.open, drill: S.stage === ST.drill });   // 40.6
      ctx.setScore(S.delivered * HEIST.pay);
      if (S.end === 1) { ctx.finish(S.delivered * HEIST.pay); return; }
      if (S.end === 2) { ctx.lose(S.why || "FAILED"); return; }
      if (ctx.left <= 0) { ctx.lose("TIME UP"); return; }
      const me = myPos(), inVault = S.bags.filter(loose).length;
      const until = D.wave === 0 ? 60 : 120;
      const clock = D.job && D.wave < 2 && law.stars > 0 ? " · backup " + Math.ceil(until - S.alarm) + "s" : "";
      const bags = (D.job ? NAMES[D.job] + " · " : "") + `bags: carrying ${carry} · delivered ${S.delivered}/${S.bags.length}${clock}`;
      if (S.stage === ST.arrive) ctx.hud(`ARRIVE · go inside to the vault door (behind the counter) · ${Math.round(Math.hypot(B.vault.x - me.x, B.vault.z + 1.3 - me.z))} m`);
      else if (S.stage === ST.drill) ctx.hud(`THE VAULT · stay at the door · drilling ${Math.round(S.drill * 100)}%`);
      else if (carry && inVault && carry < HEIST.carry) ctx.hud(`GRAB · ${inVault} bags left in the vault, or go · safe spot ${Math.round(Math.hypot(D.safe.x - me.x, D.safe.z - me.z))} m · ${bags}`);
      else if (carry) ctx.hud(`ESCAPE · get the bags to the safe spot · ${Math.round(Math.hypot(D.safe.x - me.x, D.safe.z - me.z))} m · ${bags}`);
      else if (inVault) ctx.hud(`GRAB · walk over a loot bag in the vault (${inVault} left) · ${bags}`);
      else if (S.delivered) ctx.hud(`WAIT AT THE SAFE SPOT TO FINISH (${HEIST.wrapT} s, the whole crew) · ${Math.round(Math.hypot(D.safe.x - me.x, D.safe.z - me.z))} m · ${bags}`);
      else ctx.hud(`MEET AT THE SAFE SPOT · ${Math.round(Math.hypot(D.safe.x - me.x, D.safe.z - me.z))} m · ${bags}`);
    },
    hostNet(ctx) { const S = ctx.data.S; return S ? [S.stage, Math.round(S.drill * 100) / 100, Math.round(S.alarm * 10) / 10, S.bags.slice(), S.delivered, S.end] : null; },
    // crew-mg: the leader's game left: this game hosts the heist from the last state it sent (the drill, the alarm,
    // the bags: crew-mg2: the old host's own drop where they were, like anyone's who leaves)
    adoptHost(ctx, d) {
      if (!Array.isArray(d)) return;
      ctx.data.S = { stage: d[0] | 0, drill: +d[1] || 0, alarm: Number.isFinite(d[2]) ? d[2] : -1, bags: Array.isArray(d[3]) ? d[3].map((b) => (Array.isArray(b) ? b.slice() : b)) : BANK.loot.map(() => IN), delivered: d[4] | 0, end: d[5] | 0, why: "" };
      Hctx = ctx;
    },
    drawMini(g, fx, fz, MS, zoom, R, ctx) {
      const D = ctx.data, S = state(ctx);
      const pin = (P, col) => {
        let dx = (fx - P.x) * MS, dy = (fz - P.z) * MS;
        const L = Math.hypot(dx, dy);
        if (L > R) { dx *= R / L; dy *= R / L; }
        g.fillStyle = col; g.strokeStyle = "#15151c"; g.lineWidth = 1.5 / zoom;
        g.beginPath(); g.arc(dx, dy, 5 / zoom, 0, Math.PI * 2); g.fill(); g.stroke();
      };
      if (S && S.stage >= ST.open && lookoutActive(ctx)) {
        const mark = v => {
          if (!v.wreck && Math.hypot(v.pos.x - fx, v.pos.z - fz) < 110) pin(v.pos, "#ff795e");
        };
        for (const v of vehicles) if (v.kind === "police" && v.ai?.active) mark(v);
        for (const id of ctx.members) {
          const peer = net.peers.get(id);
          if (peer) for (const { v } of peer.copCars.values()) mark(v);
        }
      }
      if (S && S.stage >= ST.open) pin(D.safe, "#4cff7a"); else pin({ x: BANK.vault.x, z: BANK.vault.z }, "#3fd0a0");
    },
    drawBig(dot, label, ring, ctx) {
      const D = ctx.data;
      ring(D.safe.x, D.safe.z, HEIST.safeR, "#4cff7a"); label("SAFE SPOT", D.safe.x, D.safe.z, "#4cff7a", -14);
      label("THE VAULT", BANK.vault.x, BANK.vault.z, "#3fd0a0", -14);
    },
    result(ctx) { const S = state(ctx); return !!S && S.end === 1; },
    // 37.5: the job's loot: the bags delivered (the host's count); the server caps and checks it
    missionLoot(ctx) { const S = state(ctx); return S ? Math.max(0, S.delivered | 0) * JOB_LOOT.heist.perBag : 0; },
    // guests: $750 a bag into the local wallet; signed in, the server pays the Meridian Job (37.5, activity.js)
    onEnd(ctx, res) { if (res.won) { const S = state(ctx); const pay = S.delivered * HEIST.pay, bags = `${S.delivered} BAG${S.delivered === 1 ? "" : "S"}`; addMoney(pay); flash(serverMoney() ? bags + " DELIVERED" : `+$${pay} · ${bags}`, "#9fe870", 3); } },
    winText: "HEIST DONE",
    cleanup(ctx) {
      const D = ctx.data;
      Hctx = null;
      setVault(false, true);
      for (const g of bagM) g.visible = false;
      if (D.alarmOn) { law.stars = 0; law.heat = 0; }
      for (const v of D.vehs || []) {
        if (car === v) {
          if (session.mode === "drive") dismountNow(v.pos.x, v.pos.z, v.heading);
          set_car(ownCar); attachHeadlights(ownCar);
        }
        disposeVehicle(v);
      }
      D.vehs = [];
    },
  });
}
export { actFmt };

// ---------------------------------------------------------------- 38.7: the reworked heists' finales
// The big heists of src/game/missions/data/heists.js (the Meridian Vault in this bank, the Dockside Consignment in a
// container at the docks) are each one activity of the heist's id, registered by missions/heist-prep.js (loaded a
// moment after start-up, with the other jobs) through registerHeistFinale(H, site, deps). The plain Meridian Job above
// stays as it was. A finale is a crew job (2-4, the server refuses it alone, and until the leader's preps are done):
//  1. The way in: H.keycards: two of the crew stand at the two time-lock readers at the same moment (two-person.js
//     "keycards"; a crew of one, or one left, turns both within 15 s, then drills at 55%); then the drill at the door
//     (H.drill seconds with someone standing there).
//  2. Open: the alarm (H.stars for everyone), the guards come (H.guards + 1 per extra crew member, at most guardsMax,
//     the street gunmen's own AI), the bags (H.carry each: walk over one).
//  3. Drive them to the safe spot (seeded, H.safeD metres off): done when every bag is in, or the crew waits there
//     with some in. Loot = bags delivered x H.bag (data/heists.js finaleLoot); the server caps it and pays once.
//  Lost: everyone out, the loot gone, time up. Guests play it for fun: no pay.
// site: { ready(), at() -> [x, z], h, prepare(on), door() -> {x, z}, readers() -> [{x, z}, {x, z}] | null,
//   loot(n) -> [{x, y, z}], bays() -> [{x, z, h}], open(on, instant), posts() -> [[x, z]], center() -> {x, z},
//   step?(dt), crate?: true (crates instead of bags) }
// deps: { safeSpot(rnd, x, z, lo, hi) -> [x, z], canStart() -> reason | "", prepLine() -> text | "" }

export const FIN = { doorR: 2.4, readerR: 1.4, grabR: 1.4, safeR: 10, wrapT: 5, starR: 160 };
const FS = { arrive: 0, cards: 1, drill: 2, open: 3 };
export const FINALE_DEFS = {};
const finMeshes = new Map();   // heist id -> its bag (or crate) meshes, made on first use

function finBags(H, site) {
  if (finMeshes.has(H.id)) return finMeshes.get(H.id);
  const out = [];
  const mat = new THREE.MeshStandardMaterial({ color: site.crate ? 0x8a6a3e : 0x24282c, roughness: 0.85 });
  const band = new THREE.MeshStandardMaterial({ color: site.crate ? 0x3a3f46 : 0x8a6a2a, roughness: 0.6 });
  for (let k = 0; k < H.bags; k++) {
    const g = new THREE.Group();
    if (site.crate) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.55, 0.6), mat); b.castShadow = true; g.add(b);
      const s = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.08, 0.62), band); s.position.y = 0.1; g.add(s);
    } else {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.7, 10).rotateZ(Math.PI / 2), mat); b.castShadow = true; g.add(b);
      const s = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.025, 6, 14), band); s.position.y = 0.26; g.add(s);
    }
    g.visible = false; scene.add(g); out.push(g);
  }
  finMeshes.set(H.id, out);
  return out;
}
// the shared state as I see it: the host's own, or the host's last message
function finState(ctx) {
  if (ctx.owner) return ctx.data.S;
  const h = ctx.host();
  if (!h || !Array.isArray(h.d)) return null;
  const d = h.d;
  return { st: d[0], drill: d[1], alarm: d[2], bags: d[3], delivered: d[4], end: d[5], ka: d[6], kb: d[7], why: d[8] || "" };
}
// who's still in it (the host's view): member ids
function finAlive(ctx) {
  return ctx.members.filter((id) => {
    if (id === ctx.me) return ctx.done !== 2;
    const q = ctx.peers().find((r) => r.id === id);
    return q && !q.gone && q.done !== 2;
  });
}
const nearXZ = (p, P, r) => !!p && !!P && Math.hypot(p.x - P.x, p.z - P.z) < r;

function finHostTick(dt, ctx, H, site) {
  const D = ctx.data, S = D.S;
  if (!S || S.end) return;
  if (D.sq) tickSquad(D.sq, dt);
  const alive = finAlive(ctx);
  dropBags(ctx, S, alive);   // (crew-mg2: a leaver's bags drop where they were)
  if (!alive.length) { S.end = 2; S.why = "EVERYONE'S OUT"; return; }
  // 1. the time lock: two keycards turned together (a crew of one turns both within 15 s, then drills slower)
  if (S.st <= FS.cards && H.keycards) {
    const R = site.readers(), now = ctx.t * 1000, fb = alive.length < 2;
    const at = R.map((P) => alive.find((id) => nearXZ(posOf(ctx, id), P, FIN.readerR)) || null);
    if (at[0] || at[1]) S.st = FS.cards;
    for (const [k, side] of [[0, "a"], [1, "b"]]) {
      if (!at[k] || D.kc.completed) continue;
      const r = triggerHalf(D.kc, String(at[k]), side, now, { disconnectedFallback: fb });
      D.kc = r.action;
    }
    S.ka = D.kc.sides.a ? 1 : 0; S.kb = D.kc.sides.b ? 1 : 0;
    if (D.kc.completed) { S.st = FS.drill; S.speed = D.kc.speedMult || 1; }
    return;
  }
  if (S.st < FS.open) {
    const door = site.door();
    if (alive.some((id) => nearXZ(posOf(ctx, id), door, FIN.doorR))) {
      S.st = FS.drill;
      S.drill = Math.min(1, S.drill + (dt * (S.speed || 1)) / H.drill);
    }
    if (S.drill >= 1) { S.st = FS.open; S.alarm = 0; finGuards(ctx, H, site); }
    return;
  }
  S.alarm += dt;
  const L = D.loot;
  for (let k = 0; k < S.bags.length; k++) {
    if (!loose(S.bags[k])) continue;
    const Lk = bagAt(S.bags[k], L[k]);
    for (const id of alive) {
      const p = posOf(ctx, id), slot = ctx.members.indexOf(id);
      if (!p || S.bags.filter((b) => b === slot).length >= H.carry) continue;
      if (nearXZ(p, Lk, FIN.grabR) && Math.abs((p.y || 0) - Lk.y) < 2) { S.bags[k] = slot; break; }
    }
  }
  const sp = D.safe;
  for (const id of alive) {
    const p = posOf(ctx, id), slot = ctx.members.indexOf(id);
    if (nearXZ(p, sp, FIN.safeR)) S.bags.forEach((b, k) => { if (b === slot) S.bags[k] = DONE; });
  }
  S.delivered = S.bags.filter((b) => b === DONE).length;
  const onUs = S.bags.some(carried), inside = S.bags.some(loose);
  const allSafe = alive.every((id) => nearXZ(posOf(ctx, id), sp, FIN.safeR));
  S.safeT = S.delivered > 0 && !onUs && allSafe ? (S.safeT || 0) + dt : 0;
  if (S.delivered === S.bags.length || S.safeT >= FIN.wrapT) { S.end = 1; return; }
  if (!onUs && !inside && !S.delivered) { S.end = 2; S.why = "THE LOOT IS GONE"; }
}
// the guards come once it's open (the host's game owns them; friends see the host's copies)
function finGuards(ctx, H, site) {
  const D = ctx.data;
  if (D.sq) return;
  D.sq = newSquad({ targets: () => playerTargets(ctx, !ctx.done) });
  D.sq.frozen = false; D.sq.T = D.sq.targets();   // (the peds may step before the squad's next tick)
  const n = Math.min(H.guardsMax, H.guards + Math.max(0, ctx.members.length - 1)), posts = site.posts();
  for (let i = 0; i < n && posts.length; i++) {
    const [x, z] = posts[i % posts.length];
    spawnEnemy(D.sq, "gunman", x, z, { name: "guard", look: { skin: [0xf1c8a4, 0xc68642, 0x8d5524], top: [0x23324a], bot: [0x1d2026], hair: [0x1a1a1f] } });
  }
}
function finTidy(ctx, H, site) {
  const D = ctx.data;
  if (D.sq) { endSquad(D.sq); D.sq = null; }
  clearHostEnemies();
  site.open(false, true);
  site.prepare(false);
  for (const g of finMeshes.get(H.id) || []) g.visible = false;
  if (D.alarmOn) { law.stars = 0; law.heat = 0; }
  for (const v of D.vehs || []) {
    if (car === v) {
      if (session.mode === "drive") dismountNow(v.pos.x + 3, v.pos.z, v.heading);
      set_car(ownCar); attachHeadlights(ownCar);
    }
    disposeVehicle(v);
  }
  D.vehs = [];
}

// 40.6: a finale's steps: the time lock's two readers (or the container's doors), the drill (or the cutter), the bags
// or crates, the safe spot, the crew there; the guards are marked once they come
function finaleSteps(H, site, ctx) {
  const D = ctx && ctx.data, safe = () => (D && D.safe ? [D.safe.x, D.safe.z] : null), door = () => { const d = site.door(); return d ? [d.x, d.z] : null; };
  const what = site.crate ? "crates" : "bags";
  return { steps: [
    H.keycards ? { id: "door", text: "Turn both keycards at once", kind: "hold", at: () => { const R = site.readers && site.readers(); return R ? [R[0].x, R[0].z] : door(); } }
      : { id: "door", text: "Get to the container's doors", at: door },
    { id: "drill", text: site.crate ? "Hold the doors while you cut" : "Hold the door while it drills", kind: "hold", at: door },
    { id: "grab", text: `Grab the ${what}`, kind: "collect", at: () => (D && D.loot ? mid(D.loot) : door()) },
    { id: "go", text: `Get the ${what} to the safe spot`, kind: "deliver", at: safe },
    { id: "wait", text: "Wait there with the crew", kind: "hold", at: safe },
  ] };
}

export function registerHeistFinale(H, site, deps = {}) {
  if (FINALE_DEFS[H.id]) return FINALE_DEFS[H.id];
  const dp = { safeSpot: (rnd, x, z, lo, hi) => pickSpot(rnd, x, z, lo, hi, null), canStart: () => "", prepLine: () => "", vehicle: "van", ...deps };
  definePlace({ id: H.id, name: H.name.toUpperCase(), at: () => site.at(), h: () => site.h || 0, r: 5.5, col: H.col });
  const pay = (n) => "$" + finaleLoot(H, n).toLocaleString("en-US");
  const F = registerActivity({
    id: H.id, name: H.name.toUpperCase(), col: H.col, min: 1, max: 4, solo: true, scoreLabel: "LOOT $", lowWins: false, scoreUnit: "",
    blurb: H.desc, duration: H.time,
    objectives: (ctx) => finaleSteps(H, site, ctx),
    noPolice: (ctx) => !ctx.data.alarmOn, noCheats: true, noWeapons: false, noPvp: true, restore: true,
    rules: () => [
      ...(H.keycards ? ["Two of you turn the time-lock keycards together (stand at both readers), then drill the vault door."] : [`Cut the container's lock: stand at its doors for ${H.drill} s.`]),
      `The alarm, the guards and ${H.stars} stars come when it opens. Grab the ${site.crate ? "crates" : "bags"} (${H.carry} each).`,
      `Drive them to the safe spot. $${H.bag.toLocaleString("en-US")} each, up to ${pay(H.bags)} plus the fee, split by the leader (crew of 2-4).`,
      ...(dp.prepLine() ? [dp.prepLine()] : []),
    ],
    canStart: () => (site.ready() ? dp.canStart() : "NOT ON THIS MAP"),
    setup(ctx) {
      const D = ctx.data, rnd = seeded(((ctx.seed || 7) % 2147483646) + 1);
      site.prepare(true);
      site.open(false, true);
      const c = site.center(), sp = dp.safeSpot(rnd, c.x, c.z, H.safeD[0], H.safeD[1]);
      D.safe = { x: sp[0], z: sp[1] };
      D.loot = site.loot(H.bags);
      D.kc = createTwoPersonAction("keycards", { roleA: "left reader", roleB: "right reader" });
      D.S = ctx.owner ? { st: FS.arrive, drill: 0, alarm: -1, bags: D.loot.map(() => IN), delivered: 0, end: 0, why: "", ka: 0, kb: 0, speed: 1 } : null;
      D.alarmOn = false; D.vehs = []; D.lastBags = 0; D.openSeen = false; D.sq = null; D.__oid = H.id;
      finBags(H, site).forEach((g, k) => { const L = D.loot[k]; g.position.set(L.x, L.y + 0.27, L.z); g.rotation.set(0, k * 0.7, 0); g.visible = true; });
      // my getaway vehicle (the one the prep stole), in my bay
      const bays = site.bays(), bay = bays[ctx.slot % bays.length];
      const ty = TTYPES.find((t) => t.name === dp.vehicle) || TTYPES[0];
      const v = buildFromTraffic(ty, [0x1d2024, 0x2b3a2b, 0x3a2b2b, 0x2b2f3a][ctx.slot % 4]);
      v.heistCar = true; v.mission = true;
      Object.assign(v.mods, { engine: 2, brakes: 2, handling: 1 });
      applyStyleMods(v);
      v.pos.set(bay.x, landHeightAt(bay.x, bay.z, 0.5), bay.z); v.heading = bay.h || 0; v.vel.set(0, 0, 0); v.lastGH = v.pos.y;
      v.group.position.copy(v.pos); v.group.rotation.set(0, v.heading, 0);
      if (!vehicles.includes(v)) vehicles.push(v);
      D.vehs.push(v);
      const [sx, sz] = site.at();
      dismountNow(sx + (ctx.slot - 1.5) * 1.4, sz, site.h || 0);
      giveGuns({ pistol: [12, 60], smg: [30, 150], rifle: [30, 240] });
      flash(`${H.name.toUpperCase()} · ${ctx.solo ? "SOLO (NO PAY)" : "CREW OF " + ctx.members.length}`, H.col, 2.4);
    },
    step(dt, ctx) {
      const D = ctx.data, S = finState(ctx);
      if (site.step) site.step(dt);
      ctx.setExtra([law.stars]);
      if (!S) { ctx.hud("waiting for the leader"); if (!ctx.owner && ctx.t > 10) ctx.lose("HOST LEFT"); return; }
      if (S.st >= FS.open && !D.openSeen) {
        D.openSeen = true; site.open(true);
        flash(site.crate ? "THE CONTAINER IS OPEN · ALARM!" : "THE VAULT IS OPEN · ALARM!", "#ff5a4a", 2.6);
      }
      if (S.st >= FS.open && !D.alarmOn) {
        D.alarmOn = true;
        const me = myPos(), c = site.center();
        if (Math.hypot(me.x - c.x, me.z - c.z) < FIN.starR && law.stars < H.stars) addStars(H.stars - law.stars);
      }
      const mine = ctx.slot;
      const M = finMeshes.get(H.id) || [];
      M.forEach((g, k) => {
        const b = S.bags[k];
        if (b === IN) { const L = D.loot[k]; g.position.set(L.x, L.y + 0.27, L.z); g.visible = true; return; }
        if (dropped(b)) { g.position.set(b[0], b[1] + 0.27, b[2]); g.visible = true; return; }   // (crew-mg2)
        if (b === DONE || b === LOST || b == null) { g.visible = false; return; }
        const id = ctx.members[b], p = posOf(ctx, id);
        if (!p) { g.visible = false; return; }
        const n = S.bags.slice(0, k).filter((q) => q === b).length;
        g.visible = !(id === ctx.me && session.mode === "drive");
        g.position.set(p.x, (p.y || 0) + 1.25 + n * 0.3, p.z); g.rotation.y = id === ctx.me ? player.heading : 0;
      });
      const carry = S.bags.filter((b) => b === mine).length;
      if (carry > D.lastBags) flash(`${site.crate ? "CRATE" : "BAG"} ${carry}/${H.carry}`, H.col, 1.2);
      D.lastBags = carry;
      {   // 40.6: the tracker (the readers as markers while the time lock waits; the guards once they come)
        const left = S.bags.filter(loose).length, h = !ctx.owner && ctx.host();
        let extra = null;
        if (S.st >= FS.open) extra = foeMarks(D, ctx.owner ? D.sq : null, h && Array.isArray(h.d) ? h.d[9] : null, 12, "GUARD");
        else if (H.keycards) {
          const R = site.readers() || [];
          extra = { key: "cards" + S.ka + S.kb, list: R.map((P, k) => ((k ? S.kb : S.ka) ? null : { at: [P.x, P.z], kind: "go", label: k ? "RIGHT READER" : "LEFT READER" })).filter(Boolean) };
        }
        heistObj(ctx, S, carry, left, H.carry, D.loot, D.safe, { open: S.st >= FS.open, drill: S.st === FS.drill }, extra);
        if (H.keycards && S.st <= FS.cards) objRun(ctx, H.id).progress((S.ka ? 1 : 0) + (S.kb ? 1 : 0), 2);
      }
      ctx.setScore(finaleLoot(H, S.delivered));
      if (S.end === 1) { ctx.finish(finaleLoot(H, S.delivered)); return; }
      if (S.end === 2) { ctx.lose(S.why || "FAILED"); return; }
      if (ctx.left <= 0) { ctx.lose("TIME UP"); return; }
      const me = myPos(), m = (P) => Math.round(Math.hypot(P.x - me.x, P.z - me.z));
      const left = S.bags.filter(loose).length, what = site.crate ? "crates" : "bags";
      const tally = `${what}: carrying ${carry} · delivered ${S.delivered}/${S.bags.length}`;
      if (S.st === FS.arrive || S.st === FS.cards) {
        if (H.keycards) {
          const R = site.readers();
          ctx.hud(`THE TIME LOCK · stand at both keycard readers together (${S.ka ? "left ✓" : "left"} · ${S.kb ? "right ✓" : "right"}) · ${Math.min(m(R[0]), m(R[1]))} m`);
        } else ctx.hud(`THE WAY IN · go to the ${site.crate ? "container's doors" : "vault door"} · ${m(site.door())} m`);
      } else if (S.st === FS.drill) ctx.hud(`${site.crate ? "CUT THE LOCK" : "THE DRILL"} · stay at the door · ${Math.round(S.drill * 100)}%${(S.speed || 1) < 1 ? " (one keycard holder: slower)" : ""}`);
      else if (carry && left && carry < H.carry) ctx.hud(`GRAB · ${left} ${what} left, or go · safe spot ${m(D.safe)} m · ${tally}`);
      else if (carry) ctx.hud(`ESCAPE · get them to the safe spot · ${m(D.safe)} m · ${tally}`);
      else if (left) ctx.hud(`GRAB · walk over the ${what} (${left} left) · ${tally}`);
      else if (S.delivered) ctx.hud(`WAIT AT THE SAFE SPOT TO FINISH (${FIN.wrapT} s, the whole crew) · ${m(D.safe)} m · ${tally}`);
      else ctx.hud(`MEET AT THE SAFE SPOT · ${m(D.safe)} m · ${tally}`);
    },
    hostNet(ctx) {
      const S = ctx.data.S;
      return S ? [S.st, Math.round(S.drill * 100) / 100, Math.round(S.alarm * 10) / 10, S.bags.slice(), S.delivered, S.end, S.ka, S.kb, S.end === 2 ? S.why : 0, ctx.data.sq ? squadNet(ctx.data.sq) : []] : null;
    },
    drawMini(g, fx, fz, MS, zoom, R, ctx) {
      const D = ctx.data, S = finState(ctx);
      const pin = (P, col) => {
        let dx = (fx - P.x) * MS, dy = (fz - P.z) * MS;
        const L = Math.hypot(dx, dy);
        if (L > R) { dx *= R / L; dy *= R / L; }
        g.fillStyle = col; g.strokeStyle = "#15151c"; g.lineWidth = 1.5 / zoom;
        g.beginPath(); g.arc(dx, dy, 5 / zoom, 0, Math.PI * 2); g.fill(); g.stroke();
      };
      if (S && S.st >= FS.open) pin(D.safe, "#4cff7a"); else pin(site.door(), H.col);
    },
    drawBig(dot, label, ring, ctx) {
      const D = ctx.data, d = site.door();
      ring(D.safe.x, D.safe.z, FIN.safeR, "#4cff7a"); label("SAFE SPOT", D.safe.x, D.safe.z, "#4cff7a", -14);
      label(site.crate ? "THE CONTAINER" : "THE VAULT", d.x, d.z, H.col, -14);
    },
    result(ctx) { const S = finState(ctx); return !!S && S.end === 1; },
    // crew-mg: the leader's game left: this game hosts the finale from the last state it sent; the time lock's half
    // turns start again, the guards come back where they stood (the living ones)
    adoptHost(ctx, d) {
      if (!Array.isArray(d)) return;
      const D = ctx.data;
      D.S = { st: d[0] | 0, drill: +d[1] || 0, alarm: Number.isFinite(d[2]) ? d[2] : -1, bags: Array.isArray(d[3]) ? d[3].map((b) => (Array.isArray(b) ? b.slice() : b)) : D.loot.map(() => IN), delivered: d[4] | 0,
        end: d[5] | 0, why: typeof d[8] === "string" ? d[8] : "", ka: 0, kb: 0, speed: soloNow(ctx) && H.keycards ? SOLO_FALLBACK_SPEED_MULT : 1 };
      D.kc = createTwoPersonAction("keycards", { roleA: "left reader", roleB: "right reader" });
      if (D.sq) { endSquad(D.sq); D.sq = null; }
      clearHostEnemies();
      if (Array.isArray(d[9]) && d[9].length) {
        D.sq = newSquad({ targets: () => playerTargets(ctx, !ctx.done) });
        D.sq.frozen = false; D.sq.T = D.sq.targets();
        adoptSquad(D.sq, d[9], { extra: () => ({ name: "guard", look: { skin: [0xf1c8a4, 0xc68642, 0x8d5524], top: [0x23324a], bot: [0x1d2026], hair: [0x1a1a1f] } }) });
      }
    },
    yieldHost(ctx) { yieldSquads(ctx.data); },   // crew-mg2: a returning old host gives its guards back
    // the job's loot: whole bags delivered (the host's count); the server caps and checks it
    missionLoot(ctx) { const S = finState(ctx); return S ? finaleLoot(H, S.delivered) : 0; },
    onEnd(ctx, res) {
      if (!res.won) return;
      const S = finState(ctx), n = S.delivered;
      flash(`${n} ${site.crate ? "CRATE" : "BAG"}${n === 1 ? "" : "S"} DELIVERED · ${pay(n)}${serverMoney() ? "" : " (NO PAY AS A GUEST)"}`, "#9fe870", 3);
    },
    winText: "HEIST DONE",
    cleanup(ctx) { finTidy(ctx, H, site); },
  });
  FINALE_DEFS[H.id] = F;
  onActivityTick((dt, now, def, phase) => {
    if (def !== F) return;
    const c = actCur();
    if (c && c.ctx && c.ctx.owner && phase === "run") finHostTick(dt, c.ctx, H, site);
  });
  onActivityNetTick((dt) => {
    const c = actCur(), ctx = c && c.ctx;
    const mine = c && c.def === F && (c.phase === "count" || c.phase === "run") && ctx && !ctx.owner;
    if (!mine) { if (c && c.def === F && hostRigCount()) clearHostEnemies(); return; }
    const h = ctx.host();
    if (h && Array.isArray(h.d) && h.d[9]) showHostEnemies(h.d[9], h.p);
    stepHostEnemies(dt);
  });
  return F;
}
export const __finTest = { finState, finHostTick, FS };

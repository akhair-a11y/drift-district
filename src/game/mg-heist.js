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
import { actFmt, dismountNow, onActivityTick, registerActivity } from "./activity.js";
import { definePlace, place } from "./activity-places.js";
import { BANK, setVault, stepBank } from "./bank.js";
import { seeded } from "./interior-kit.js";
import { pickSpot } from "./mg-pvr.js";

export const HEIST = { drill: 15, doorR: 2.6, grabR: 1.3, carry: 2, safeR: 10, safeD: [320, 480], wrapT: 5, alarmStars: 3, pay: 750, time: 480,
  guns: { pistol: [12, 60], smg: [30, 120] } };
const IN = -1, DONE = 100, LOST = 101;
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
  // carriers who went down or left lose their bags
  S.bags.forEach((b, k) => { if (b >= 0 && b < DONE && !alive.includes(ctx.members[b])) S.bags[k] = LOST; });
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
      if (S.bags[k] !== IN) continue;
      const L = B.loot[k];
      for (const id of alive) {
        const p = posOf(ctx, id), slot = ctx.members.indexOf(id);
        if (!p || S.bags.filter((b) => b === slot).length >= HEIST.carry) continue;
        if (Math.hypot(p.x - L.x, p.z - L.z) < HEIST.grabR && Math.abs((p.y || 0) - 0) < 2) { S.bags[k] = slot; break; }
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
  const carried = S.bags.some((b) => b >= 0 && b < DONE), inVault = S.bags.some((b) => b === IN);
  const allSafe = alive.every((id) => { const p = posOf(ctx, id); return p && Math.hypot(p.x - ctx.data.safe.x, p.z - ctx.data.safe.z) < HEIST.safeR; });
  // done: every bag in, or the whole crew waiting at the safe spot (no bags on anyone) for a few seconds
  S.safeT = S.delivered > 0 && !carried && allSafe ? (S.safeT || 0) + dt : 0;
  if (S.delivered === S.bags.length || S.safeT >= HEIST.wrapT) { S.end = 1; return; }
  if (S.stage === ST.open && !carried && !inVault && !S.delivered) { S.end = 2; S.why = "THE LOOT IS GONE"; }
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
      D.alarmOn = false; D.vehs = []; D.lastBags = 0; D.vaultSeen = false;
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
      ctx.setScore(S.delivered * HEIST.pay);
      if (S.end === 1) { ctx.finish(S.delivered * HEIST.pay); return; }
      if (S.end === 2) { ctx.lose(S.why || "FAILED"); return; }
      if (ctx.left <= 0) { ctx.lose("TIME UP"); return; }
      const me = myPos(), inVault = S.bags.filter((b) => b === IN).length;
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

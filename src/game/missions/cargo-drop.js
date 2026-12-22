// Online plan 38.2: the helicopter cargo drop (data: data/delivery.js CARGO, CARGOS). Two real jobs (the smuggler's
// and the broker's, Rep 2, crew 1-4) through the 37.5 minigame bridge:
//  1. Step into the start circle by the heliport. A job helicopter hovers over it with you at the controls (already
//     flying one, you take yours).
//  2. The crates wait on a roof (the pickup roof). Hook one up: hover low over the roof (within 7 m sideways, up to
//     14 m over it), slow, for 2 s, or land on it. It hangs under you on a line.
//  3. Fly it to its drop roof (the GPS and a beacon) and set it down the same way. Then the next crate, to the next roof.
//     A hard knock with a crate on the hook (the helicopter losing 20 health) drops it: that crate's gone.
//  Won once every crate is delivered or lost, with at least one delivered. Loot = the crates delivered (whole crates).
//  Lost: crashed, 45 s out of the helicopter, nothing delivered, time up.
// Every roof is the flat open roof nearest the job's point (found when first asked: flatRoof), at least 18 m up.
// Online: the leader's game owns the run (hostNet); friends ride in the leader's helicopter (the passenger seat) and
// their run ends with the leader's. Guests play it for fun: no pay and no API call.
import * as THREE from "three";
import { scene } from "../00-scene.js";
import { nearColliders } from "../01-city-layout.js";
import { landHeightAt } from "../02-city-build.js";
import { buildHeli, car, vehicles } from "../04-vehicles.js";
import { player, session } from "../05-player.js";
import { flash } from "../14-law-loop.js";
import { actFmt, registerActivity, seatNow } from "../activity.js";
import { definePlace } from "../activity-places.js";
import { NEWMAP } from "../map-mode.js";
import { openDry } from "../mg-bounty.js";
import { terrainAt } from "../terrain.js";
import { CARGO, CARGOS } from "./data/delivery.js";
import { dropVehicle, followHost, hostState, makeBeacon, siteXZ, usd } from "./courier.js";
import { jobMarks, jobStep, xz } from "./job-steps.js";
import { hostCopy } from "./crew-run.js";   // crew-mg2: the host hand-over (the cargo passes on)

export const CD = { col: "#ffa94d", startR: 4, outFor: 45, minFromPad: 20 };
export function configureCargo(o = {}) { Object.assign(CD, o); }
const beacon = makeBeacon();

// ---------------------------------------------------------------- the roofs
// the tallest solid within r of (x, z)
function topNear(x, z, r) {
  let h = 0;
  for (const c of nearColliders(x, z, r + 2)) {
    const d = Math.hypot(Math.max(c.x0 - x, 0, x - c.x1), Math.max(c.z0 - z, 0, z - c.z1));
    if (d < r) h = Math.max(h, c.h);
  }
  return h;
}
// a flat open roof at (x, z): its height, or null (at least roofMin up, level 5.5 m round, nothing taller within 10 m)
export function roofAt(x, z) {
  const y = landHeightAt(x, z, 600);
  if (y - terrainAt(x, z) < CARGO.roofMin) return null;
  for (let k = 0; k < 12; k++) {
    const a = (k * Math.PI) / 6;
    for (const r of [3, 5.5]) if (Math.abs(landHeightAt(x + Math.cos(a) * r, z + Math.sin(a) * r, 600) - y) > 0.4) return null;
  }
  return topNear(x, z, 10) > y + 0.7 ? null : y;
}
const ROOFS = new Map();
export function flatRoof(at) {
  const key = at[0] + "," + at[1];
  if (ROOFS.has(key)) return ROOFS.get(key);
  let out = null;
  if (NEWMAP) for (let k = 0; k < 600 && !out; k++) {
    const a = k * 2.4, d = k ? 0.5 + k * 0.08 : 0, x = at[0] + Math.cos(a) * d, z = at[1] + Math.sin(a) * d;
    if (d > 45) break;
    const y = roofAt(x, z);
    if (y != null) out = { x, z, y };
  }
  ROOFS.set(key, out);
  return out;
}
// the start circle: open ground near the heliport (clear of its own start circle), open sky over it for the job helicopter
const STARTS = new Map();
export function cargoStart(c) {
  if (STARTS.has(c.id)) return STARTS.get(c.id);
  const b = siteXZ(c.base);
  if (!b) return null;   // (the map isn't laid out yet: ask again later)
  let out = null;
  if (NEWMAP) for (let k = 0; k < 500 && !out; k++) {
    const a = k * 2.4, d = k ? 1 + k * 0.4 : 0, x = b[0] + c.off[0] + Math.cos(a) * d, z = b[1] + c.off[1] + Math.sin(a) * d;
    if (Math.hypot(x - b[0], z - b[1]) < CD.minFromPad || !openDry(x, z, 3)) continue;
    const g = landHeightAt(x, z, 0.5);
    if (topNear(x, z, 9) > g + CARGO.hover - 5) continue;   // (the helicopter hovers there)
    out = { x, z, y: g, h: Math.atan2(b[0] - x, b[1] - z) };
  }
  STARTS.set(c.id, out);
  return out;
}
export const cargoRoofs = (c) => ({ pick: flatRoof(c.pickup), drops: c.drops.map((d) => flatRoof(d)) });

// ---------------------------------------------------------------- the crates
let geo = null, mat = null, rope = null;
function crateMesh() {
  if (!geo) { geo = new THREE.BoxGeometry(1.6, 1.2, 1.6); mat = new THREE.MeshStandardMaterial({ color: 0x6f7a3a, roughness: 0.85 }); rope = new THREE.MeshBasicMaterial({ color: 0x222222 }); }
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true;
  return m;
}
function hookMesh() {
  const g = new THREE.Group(), box = crateMesh(), line = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 5, 4), rope);   // (crateMesh makes the rope's material)
  line.position.y = -2.6; g.add(line);
  box.position.y = -5.7; g.add(box);
  g.userData.lineGeo = line.geometry;
  return g;
}
// hovering (or landed) over a roof: within hookR sideways, 0-hookUp over it, slow
const overRoof = (v, R) => R && Math.hypot(v.pos.x - R.x, v.pos.z - R.z) < CARGO.hookR && v.pos.y - R.y > -0.5 && v.pos.y - R.y < CARGO.hookUp &&
  Math.hypot(v.vel.x, v.vel.z, v.vy || 0) < CARGO.maxSpd;

function tidy(ctx) {
  const D = ctx.data;
  for (const m of D.meshes || []) { if (m.parent) m.parent.remove(m); if (m.userData.lineGeo) m.userData.lineGeo.dispose(); }
  D.meshes = []; D.hook = null; D.stack = null;
  if (D.jobHeli) { dropVehicle(D.jobHeli); D.jobHeli = null; }
  beacon(null);
}
function setup(c, ctx) {
  const D = ctx.data;
  D.meshes = []; D.jobHeli = null; D.heli = null;
  if (!ctx.owner) return;   // (friends: the leader's game owns the helicopter and the crates)
  const st = cargoStart(c), R = cargoRoofs(c);
  D.R = R; D.hold = 0; D.outT = 0;
  D.S = { k: 0, carry: 0, done: 0, lostN: 0, won: 0, lost: 0, why: "", loot: 0, d: 0 };
  if (session.mode === "drive" && car && car.isHeli && !car.wreck) D.heli = car;   // your own helicopter
  else if (st) {
    const v = D.jobHeli = D.heli = buildHeli(0x2f5f46);
    v.mission = true; v.sideJob = "cargo";
    v.pos.set(st.x, st.y + CARGO.hover, st.z); v.heading = st.h; v.vel.set(0, 0, 0); v.vy = 0; v.spool = 1; v.airborne = true; v.coll = 0;
    v.group.position.copy(v.pos); v.group.rotation.y = v.heading;
    if (!vehicles.includes(v)) vehicles.push(v);
    seatNow(v);
    D.slot = { x: v.pos.x, y: v.pos.y, z: v.pos.z, h: v.heading };
  }
  if (R.pick) {   // the crates waiting on the pickup roof
    const g = D.stack = new THREE.Group();
    c.drops.forEach((_, i) => { const m = crateMesh(); m.position.set((i % 2) * 1.9 - 0.95, 0.6, ((i / 2) | 0) * 1.9 - 0.95); g.add(m); });
    g.position.set(R.pick.x + 4, R.pick.y, R.pick.z);
    scene.add(g); D.meshes.push(g);
  }
  flash(`${c.name.toUpperCase()} · ${c.drops.length} CRATES`, CD.col, 2.4);
}
function lose(ctx, why) { const S = ctx.data.S; S.lost = 1; S.why = why; ctx.lose(why); }
// crew-mg2: the leader's game left the run: the job passes to this game. Flying a helicopter of your own: the crate on
// the hook (if any) hangs under yours now. Otherwise the old leader's helicopter is set down below where it was, the
// crate still on its hook (a job helicopter of this game's now): get in and go on (seated if you were right there).
export const HANDOVER = { seatR: 14, grace: 60 };
function adoptCargo(c, ctx, last) {
  const D = ctx.data, S = hostCopy(last, ["b"]);
  if (!S) return;
  for (const m of D.meshes || []) { if (m.parent) m.parent.remove(m); if (m.userData.lineGeo) m.userData.lineGeo.dispose(); }
  D.meshes = []; D.hook = null; D.stack = null;
  const R = D.R = cargoRoofs(c);
  D.S = S; D.hold = 0; D.outT = 0;
  const b = Array.isArray(last.b) ? last.b : null;
  if (session.mode === "drive" && car && car.isHeli && !car.wreck) D.heli = car;   // my own helicopter: the hook's mine
  else if (b || cargoStart(c)) {
    const st = cargoStart(c), x = b ? b[0] : st.x, z = b ? b[2] : st.z, y = b ? landHeightAt(x, z, b[1] + 1) : st.y;
    const v = D.jobHeli = D.heli = buildHeli(0x2f5f46);
    v.mission = true; v.sideJob = "cargo";
    v.pos.set(x, y + 0.2, z); v.heading = b ? b[3] || 0 : st.h; v.vel.set(0, 0, 0); v.vy = 0; v.coll = 0;
    v.group.position.copy(v.pos); v.group.rotation.y = v.heading;
    if (b && Number.isFinite(b[4])) v.health = Math.max(1, b[4]);
    if (!vehicles.includes(v)) vehicles.push(v);
    const me = session.mode === "drive" && car ? car.pos : player.pos;
    if (Math.hypot(me.x - x, me.z - z) < HANDOVER.seatR) seatNow(v);
    else D.outT = -HANDOVER.grace;   // (time to get to it)
  }
  D.hp0 = D.heli ? D.heli.health : 100;
  if (R.pick) {   // the crates still on the pickup roof
    const g = D.stack = new THREE.Group();
    c.drops.forEach((_, i) => { const m = crateMesh(); m.position.set((i % 2) * 1.9 - 0.95, 0.6, ((i / 2) | 0) * 1.9 - 0.95); m.visible = i > S.k || (i === S.k && !S.carry); g.add(m); });
    g.position.set(R.pick.x + 4, R.pick.y, R.pick.z);
    scene.add(g); D.meshes.push(g);
  }
  if (S.carry && D.heli) { D.hook = hookMesh(); D.hook.position.copy(D.heli.pos); scene.add(D.hook); D.meshes.push(D.hook); }
}
function nextCrate(ctx, c) {
  const D = ctx.data, S = D.S;
  S.carry = 0; S.k++; D.hold = 0;
  if (D.hook) { D.hook.visible = false; }
  if (S.k < c.drops.length) return;
  if (!S.done) { lose(ctx, "NO CRATES DELIVERED"); return; }
  S.loot = S.done * c.crate; S.won = 1;
  ctx.setScore(S.loot); ctx.finish(S.loot);
  flash(`CARGO DELIVERED · ${S.done} / ${c.drops.length} · ${usd(S.loot)}`, "#9fe870", 2.6);
}
// 40.6: the tracker: for each crate, hook it on the pickup roof, then set it down on its own roof (two steps a crate;
// the roofs are the same for the crew: cargoRoofs)
function cdSteps(ctx, c) {
  const R = cargoRoofs(c), out = [];
  c.drops.forEach((_, i) => {
    out.push({ id: "hook" + i, text: `Hook crate ${i + 1} on the pickup roof`, at: xz(R.pick), kind: "collect" });
    out.push({ id: "drop" + i, text: `Set crate ${i + 1} down on its roof`, at: xz(R.drops[i]), kind: "deliver" });
  });
  return out;
}
function cdTrack(ctx, c, S) {
  const R = cargoRoofs(c), k = Math.min(c.drops.length - 1, S.k) * 2 + (S.carry ? 1 : 0);
  jobStep(ctx, k);
  jobMarks(ctx, `${S.k}|${S.carry}`, () => (S.carry ? [{ at: xz(R.drops[Math.min(c.drops.length - 1, S.k)]), kind: "dropoff", label: "Drop roof" }]
    : [{ at: xz(R.pick), kind: "pickup", label: "Crates" }]));
}
function step(dt, ctx, c) {
  const D = ctx.data;
  { const S0 = hostState(ctx); if (S0 && !S0.won && !S0.lost) cdTrack(ctx, c, S0); }   // 40.6 (the crew follows the leader's state)
  if (!ctx.owner) {
    followHost(ctx, hostState(ctx), (S) => `${c.name.toLowerCase()} · crate ${Math.min(S.k + 1, c.drops.length)} / ${c.drops.length} · ${S.done} delivered<br><b>${S.carry ? "THE LEADER'S FLYING A CRATE" : "THE LEADER'S HOOKING A CRATE"}</b> · ${S.d} m`);
    return;
  }
  const S = D.S, v = D.heli, R = D.R;
  if (!v || !R || !R.pick || R.drops.some((q) => !q)) { lose(ctx, "NOT ON THIS MAP"); return; }
  if (v.wreck || v.health <= 0 || !vehicles.includes(v)) { lose(ctx, "CRASHED"); return; }
  const aboard = session.mode === "drive" && car === v;
  D.outT = aboard ? 0 : D.outT + dt;
  if (D.outT > CD.outFor) { lose(ctx, "YOU LEFT THE HELICOPTER"); return; }
  if (S.carry && v.health < D.hp0 - CARGO.knock) {   // a hard knock: the crate's off the hook
    S.lostN++;
    flash("THE CRATE CAME OFF THE HOOK", "#ff6b5c", 2);
    nextCrate(ctx, c);
    if (S.won || S.lost) return;
  }
  const T = S.carry ? R.drops[S.k] : R.pick;
  beacon(T, CD.col, T.y);
  const d = Math.hypot(v.pos.x - T.x, v.pos.z - T.z);
  S.d = Math.round(d);
  D.hold = aboard && overRoof(v, T) ? D.hold + dt : 0;
  if (D.hook && S.carry) { D.hook.position.copy(v.pos); D.hook.rotation.y = v.heading; }
  if (D.hold >= CARGO.hookSec) {
    if (!S.carry) {
      S.carry = 1; D.hold = 0; D.hp0 = v.health;
      if (D.stack && D.stack.children[S.k]) D.stack.children[S.k].visible = false;
      if (!D.hook) { D.hook = hookMesh(); scene.add(D.hook); D.meshes.push(D.hook); }
      D.hook.visible = true; D.hook.position.copy(v.pos);
      flash(`CRATE ${S.k + 1} HOOKED · TO ITS ROOF`, CD.col, 1.8);
    } else {
      S.done++;
      const m = crateMesh(); m.position.set(T.x + 2.5, T.y + 0.6, T.z); scene.add(m); D.meshes.push(m);   // set down on the roof
      flash(`CRATE ${S.k + 1} DELIVERED`, "#9fe870", 1.6);
      nextCrate(ctx, c);
      return;
    }
  }
  const dy = Math.round(v.pos.y - T.y);
  const what = D.hold > 0 ? (S.carry ? `SETTING IT DOWN · ${Math.ceil(CARGO.hookSec - D.hold)} s` : `HOOKING IT · ${Math.ceil(CARGO.hookSec - D.hold)} s`)
    : S.carry ? "FLY THE CRATE TO ITS ROOF" : "HOOK UP A CRATE ON THE PICKUP ROOF";
  ctx.hud(`${Number.isFinite(ctx.left) ? `${actFmt(Math.max(0, ctx.left))} left · ` : ""}${c.name.toLowerCase()} · crate ${S.k + 1} / ${c.drops.length} · ${S.done} delivered<br><b>${what}</b> · ${S.d} m${d < 40 ? ` · ${dy > 0 ? `${dy} m over the roof` : "at roof height"} (hover under ${CARGO.hookUp} m, slow)` : ""}${D.outT > 0 ? `<br><b style="color:#ffb347">GET BACK IN THE HELICOPTER · ${Math.ceil(CD.outFor - D.outT)} s</b>` : ""}`);
}

let registered = false;
export const CARGO_DEFS = {};
export function registerCargoDrops() {
  if (registered) return;
  registered = true;
  if (!NEWMAP) return;
  for (const c of CARGOS) {
    definePlace({ id: c.id, name: "CARGO DROP", r: CD.startR, col: CD.col,
      at: () => { const s = cargoStart(c); return s ? [s.x, s.z] : siteXZ(c.base) || [0, 0]; },
      h: () => { const s = cargoStart(c); return s ? s.h : 0; } });
    CARGO_DEFS[c.id] = registerActivity({
      id: c.id, name: "CARGO DROP", col: CD.col, min: 1, max: 4, solo: true,
      blurb: c.desc,
      noPolice: true, noCheats: true, noWeapons: true, noPvp: true, restore: true,
      duration: CARGO.maxTime - 60, scoreLabel: "CARGO", lowWins: false,
      rules: () => [
        "Hover low and slow over the pickup roof (or land on it) to hook a crate, then set it down on its roof the same way.",
        `${c.drops.length} crates, one roof each, ${usd(c.crate)} a crate. A hard knock drops the one on the hook.`,
        "W / S fly, A / D turn, Space up, Shift down.",
      ],
      canStart: () => (cargoStart(c) && cargoRoofs(c).pick ? "" : "NOT ON THIS MAP"),
      objectives: (ctx) => cdSteps(ctx, c),   // 40.6
      setup: (ctx) => setup(c, ctx),
      stepCount(dt, ctx) {   // held over the circle through the countdown, rotor spinning
        const D = ctx.data, v = D.jobHeli, s = D.slot;
        if (!v || !s) return;
        v.pos.set(s.x, s.y, s.z); v.vel.set(0, 0, 0); v.vy = 0; v.coll = 0; v.spool = 1; v.heading = s.h; v.yawV = 0;
        v.group.position.copy(v.pos); v.group.rotation.y = v.heading;
      },
      step: (dt, ctx) => { const S = ctx.data.S; if (!(S && (S.won || S.lost))) step(dt, ctx, c); },
      hostNet(ctx) {
        const S = ctx.data.S, v = ctx.data.heli, r1 = (x) => Math.round(x * 10) / 10;
        return S ? { k: S.k, carry: S.carry, done: S.done, lostN: S.lostN, won: S.won, lost: S.lost, why: S.why, loot: S.loot, d: S.d,
          b: v && vehicles.includes(v) && !v.wreck ? [r1(v.pos.x), r1(v.pos.y), r1(v.pos.z), Math.round(v.heading * 100) / 100, Math.round(v.health)] : undefined } : null;
      },
      adoptHost: (ctx, last) => adoptCargo(c, ctx, last),   // crew-mg2: the host hand-over (the cargo passes on)
      yieldHost(ctx) {   // a returning old host: its job helicopter and the crates go (the new host's game has them)
        const D = ctx.data;
        for (const m of D.meshes || []) { if (m.parent) m.parent.remove(m); if (m.userData.lineGeo) m.userData.lineGeo.dispose(); }
        D.meshes = []; D.hook = null; D.stack = null;
        if (D.jobHeli) { dropVehicle(D.jobHeli); D.jobHeli = null; }
        D.heli = null;
      },
      result: (ctx) => ctx.done === 1 && !!(hostState(ctx) && hostState(ctx).won),
      // 37.5 bridge: the crates delivered (the leader's game); the server caps and checks it (whole crates)
      missionLoot: (ctx) => { const S = ctx.data.S; return S && S.won ? Math.min(S.loot, c.drops.length * c.crate) : 0; },
      winText: "CARGO DELIVERED",
      resultSummary: (ctx) => { const S = hostState(ctx); return S && S.won ? `${S.done} crates · ${usd(S.loot)}` : ""; },
      onEnd(ctx) { tidy(ctx); },
      cleanup(ctx) { tidy(ctx); },
    });
  }
}
export const __test = { overRoof, roofAt };

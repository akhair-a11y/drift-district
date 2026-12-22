// Online plan 37.4: car export orders (PLAN.md "Missions": "Car export order: steal a specific listed model undamaged
// and deliver it to the docks"). Three orders from the car exporter, Rosa Quintero (data/pack1.js EXPORT_ORDERS), each
// one real job run as an activity of the same id at its own numbered bay at the docks: the 37.5 minigame bridge
// (missions/engine.js) reserves it for a signed-in leader, invites the crew and pays once through the server. Guests
// play every order for fun (no pay, no API call).
//
// The run (solo or a crew of 2):
//  1. Take the order at its bay (on foot or in a car). It names a street model: the GPS shows the nearest parked one
//     if there is one; otherwise find one in traffic.
//  2. Drive a car of that model (a street car: not your own registered car, not a cheat car, not a friend's) back into
//     the bay and stop. The car is taken off your hands (it's gone, you're on foot by the bay).
//  3. The pay: the order's share (10-25%) of the model's 35.1 value, scaled down for damage (data/pack1.js
//     exportLoot: the first 5 points are free, then 1.5% a point, never under a quarter). The server caps it at the
//     order's share of the catalogue value; a scratch-free car pays all of it.
//  Lost: the car you took for the order wrecked, time up, or the leader down (wasted / busted).
//
// Online: the leader's game (the activity's host) keeps the order's state; a friend who brings the car sends
// "deliver" with its health ("mg" direct message with ex: 1). Each player moves themselves.
import { online } from "../00-scene.js";
import { attachHeadlights, car, disposeVehicle, ownCar, set_car } from "../04-vehicles.js";
import { player, session } from "../05-player.js";
import { TTYPES } from "../07-traffic.js";
import { flash } from "../14-law-loop.js";
import { PARKED, PARK_TYPES } from "../24-parked.js";
import { netDirect } from "../23-online.js";
import { actCur, actFmt, dismountNow, onActivityTick, registerActivity } from "../activity.js";
import { definePlace, place } from "../activity-places.js";
import { isStreet, modelOf } from "../car-register.js";
import { NEWMAP } from "../map-mode.js";
import { openDry } from "../mg-bounty.js";
import { isMine } from "../owned-cars.js";
import { NET, nearestRoad } from "../road-net.js";
import { landHeightAt } from "../02-city-build.js";
import { EXPORT, EXPORT_ORDERS, exportCondition, exportLoot, exportPay } from "./data/pack1.js";
import { jobMarks, jobStep, xz } from "./job-steps.js";
import { crewDown, hostCopy } from "./crew-run.js";   // crew-mg: a crew job fails only when the whole crew is down; crew-mg2: the hand-over

export const EX = { col: "#3ac0c8", roadGap: [3, 14] };

// ---------------------------------------------------------------- the bays at the docks (once, on the built map)
let bays = null;   // [{ x, z, h }] for bay 1, 2, 3, side by side EXPORT.gap apart
export function exportBays() {
  if (bays) return bays;
  bays = [];
  if (!NEWMAP) return bays;
  const [ax, az] = EXPORT.near;
  for (let k = 0; k < 500 && !bays.length; k++) {
    const a = k * 2.4, d = k ? 1 + k * 0.45 : 0, x = ax + Math.cos(a) * d, z = az + Math.sin(a) * d;
    for (const [ux, uz] of [[1, 0], [0, 1]]) {
      const pts = [-1, 0, 1].map((i) => [x + ux * i * EXPORT.gap, z + uz * i * EXPORT.gap]);
      if (!pts.every(([px, pz]) => openDry(px, pz, EXPORT.bayR - 0.5))) continue;
      const ys = pts.map(([px, pz]) => landHeightAt(px, pz, 0.5));
      if (Math.max(...ys) - Math.min(...ys) > 0.6) continue;
      const q = nearestRoad(x, z, 40);
      if (!q) continue;
      const gap = q.d - NET.edges[q.e].w / 2;
      if (gap < EX.roadGap[0] || gap > EX.roadGap[1]) continue;
      const h = Math.atan2(q.x - x, q.z - z);   // the bays face the road
      bays = pts.map(([px, pz]) => ({ x: px, z: pz, h }));
      break;
    }
  }
  return bays;
}
export const bayOf = (o) => exportBays()[o.bay - 1] || null;

// ---------------------------------------------------------------- the run
const ownerId = () => { const c = actCur(); return c ? c.owner : null; };
function shared(ctx) {
  if (ctx.owner) return ctx.data.S || null;
  const h = ctx.host();
  return h && h.d && h.age < 6 ? h.d : null;
}
// a car that counts for the order: a street car of the model, not your own, not a cheat car, not wrecked
export const fitsOrder = (o, v) => !!v && v !== ownCar && isStreet(v) && !isMine(v) && !v.wreck && modelOf(v) === o.model;
// the nearest parked car of the order's model still in its spot, or null
function parkedOf(o, x, z) {
  let best = null, bd = Infinity;
  for (const p of PARKED || []) {
    if (p.taken) continue;
    const ty = p.ty || TTYPES.find((t) => t.name === p.type) || (PARK_TYPES && PARK_TYPES.length ? PARK_TYPES[(p.id * 7) % PARK_TYPES.length] : null);
    if (!ty || ty.name !== o.model) continue;
    const d = Math.hypot(p.x - x, p.z - z);
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}
// host: an action from me or a friend
export function apply(ctx, o, a, h, who) {
  const S = ctx.data.S;
  if (!S || S.won || S.lost) return false;
  if (a === "got") { S.got = 1; S.gw = who || ""; return true; }   // (crew-mg2: who has it)
  if (a === "wreck") { if (S.got && !S.del) { S.lost = 1; S.st = "lost"; } return true; }
  if (a === "deliver") {
    if (S.del) return false;
    const hp = Number.isFinite(h) ? Math.max(0, Math.min(100, h)) : 0;
    S.del = 1; S.h = Math.round(hp); S.loot = exportLoot(o, hp); S.won = 1; S.st = "won";
    flash(`DELIVERED · ${Math.round(exportCondition(hp) * 100)}% · $${S.loot.toLocaleString("en-US")}`, "#9fe870", 2.6);
    return true;
  }
  return false;
}
function act(ctx, o, a, h) {
  if (ctx.owner) return apply(ctx, o, a, h, ctx.me);
  const to = ownerId();
  if (to && online()) netDirect(to, { k: "mg", ex: 1, a, h });
  return true;
}
// the car out of my hands: on foot beside the bay, the car gone
function handOver(v, B) {
  const sx = B.x + Math.cos(B.h) * 3, sz = B.z - Math.sin(B.h) * 3;
  if (session.mode !== "foot") dismountNow(sx, sz, B.h);
  if (v === car) { set_car(ownCar); attachHeadlights(ownCar); }
  try { disposeVehicle(v); } catch { /* already gone */ }
}
function step(dt, ctx, o) {
  const D = ctx.data, sh = shared(ctx), B = bayOf(o);
  if (!sh) { if (!ctx.owner && ctx.t > 6) ctx.lose("HOST LEFT"); ctx.hud("waiting for the leader"); return; }
  if (sh.lost) { ctx.lose(sh.got ? "CAR WRECKED" : "JOB OFF"); return; }
  if (sh.won) { ctx.setScore(sh.loot); ctx.finish(sh.loot); return; }
  const drv = session.mode === "drive" ? car : null;
  if (drv && fitsOrder(o, drv)) {
    if (D.v !== drv) { D.v = drv; drv.mission = true; act(ctx, o, "got"); flash(`THAT'S THE ${o.model.toUpperCase()} · BRING IT TO BAY ${o.bay}`, "#9fe870", 2.2); }
  }
  if (D.v && D.v.wreck && !D.wrecked) { D.wrecked = 1; act(ctx, o, "wreck"); flash("THE CAR IS WRECKED · ROSA WON'T TAKE IT", "#ff6b5c", 2.4); }
  // the delivery: the order's car, stopped in the bay
  if (B && drv && drv === D.v && !drv.wreck && !D.sent) {
    const sp = Math.hypot(drv.vel.x, drv.vel.z);
    if (Math.hypot(drv.pos.x - B.x, drv.pos.z - B.z) < EXPORT.bayR && sp < EXPORT.stopSpeed) {
      D.sent = 1;
      const hp = drv.health;
      act(ctx, o, "deliver", hp);
      handOver(drv, B);
      D.v = null;
    }
  }
  // 40.6: the tracker: to a parked one of the model while you look (the nearest, checked every 4 s), then to the bay
  const f = session.mode === "drive" ? car.pos : player.pos;
  if (!D.v) {
    D.gpsT = (D.gpsT || 0) - dt;
    if (D.gpsT <= 0) { D.gpsT = 4; D.park = parkedOf(o, f.x, f.z); }
  }
  exTrack(ctx, o, sh, B, f);
  const pay = exportPay(o.model, o.share), tl = ctx.left;
  const line = D.v ? `<b>BRING THE ${o.model.toUpperCase()} TO BAY ${o.bay}</b> · ${B ? Math.round(Math.hypot(f.x - B.x, f.z - B.z)) : "?"} m · condition ${Math.round(exportCondition(D.v.health) * 100)}% ($${exportLoot(o, D.v.health).toLocaleString("en-US")})`
    : sh.got ? `a crew member has the ${o.model}` : `<b>FIND A ${o.model.toUpperCase()}</b> (parked or in traffic) · pays up to $${pay.toLocaleString("en-US")} clean`;
  ctx.setScore(D.v ? exportLoot(o, D.v.health) : 0);
  ctx.hud(`${Number.isFinite(tl) ? `${actFmt(Math.max(0, tl))} left · ` : ""}export order for Rosa<br>${line}`);
}

// 40.6: the tracker's steps: find the model (the nearest parked one, if any), bring it to the bay, stop in it
function exSteps(ctx, o) {
  const B = bayOf(o);
  return [
    { id: "find", text: `Find a ${o.model} (parked or in traffic)`, at: ctx ? () => xz(ctx.data.park) : null, kind: "steal" },
    { id: "bring", text: `Drive it to export bay ${o.bay}`, at: xz(B), kind: "deliver" },
    { id: "stop", text: `Stop in bay ${o.bay}`, at: xz(B), kind: "deliver" },
  ];
}
function exTrack(ctx, o, sh, B, f) {
  const D = ctx.data, near = B && Math.hypot(f.x - B.x, f.z - B.z) < EXPORT.bayR * 5;
  const k = !(D.v || sh.got) ? 0 : D.v && near ? 2 : 1;
  jobStep(ctx, k);
  const pk = D.park;
  jobMarks(ctx, `${k}|${pk ? pk.id ?? pk.x : ""}`, () => (k === 0 ? (pk ? [{ at: xz(pk), kind: "pickup", label: o.model }] : []) : B ? [{ at: xz(B), kind: "dropoff", label: `Bay ${o.bay}` }] : []));
}

// ---------------------------------------------------------------- the activities (one per order)
let registered = false;
export const EXPORT_DEFS = [];
export function registerExports() {
  if (registered) return;
  registered = true;
  if (!NEWMAP) return;
  for (const o of EXPORT_ORDERS) {
    definePlace({ id: o.id, name: `EXPORT BAY ${o.bay} (${o.model.toUpperCase()})`, r: EXPORT.bayR, col: EX.col,
      at: () => { const B = bayOf(o); return B ? [B.x, B.z] : [EXPORT.near[0], EXPORT.near[1]]; },
      h: () => { const B = bayOf(o); return B ? B.h : 0; } });
    EXPORT_DEFS.push(registerActivity({
      id: o.id, name: `EXPORT: ${o.model.toUpperCase()}`, col: EX.col, min: 1, max: 2, solo: true,
      blurb: `Rosa Quintero wants a ${o.model}, delivered clean to bay ${o.bay}.`,
      noPolice: false, noCheats: true, noWeapons: false, noPvp: true, restore: false,
      duration: EXPORT.maxTime - 60, scoreLabel: "PAY", lowWins: false, trackDepartures: true,
      rules: () => [
        `Find a ${o.model}: parked (the GPS shows the nearest) or in traffic. Not your own car.`,
        `Bring it back to bay ${o.bay} and stop: it pays ${Math.round(o.share * 100)}% of its value ($${exportPay(o.model, o.share).toLocaleString("en-US")}) without a scratch.`,
        "Damage costs you, down to a quarter. A wrecked car is no use to Rosa.",
      ],
      canStart: () => (bayOf(o) ? "" : "THE DOCKS AREN'T ON THIS MAP"),
      objectives: (ctx) => exSteps(ctx, o),   // 40.6
      setup(ctx) {
        const D = ctx.data;
        D.v = null; D.sent = 0; D.wrecked = 0; D.gpsT = 0; D.park = null;
        if (ctx.owner) D.S = { st: "find", got: 0, del: 0, h: 0, loot: 0, won: 0, lost: 0 };
        flash(`EXPORT ORDER · ${o.model.toUpperCase()}`, EX.col, 2);
      },
      step: (dt, ctx) => step(dt, ctx, o),
      hostNet(ctx) { const S = ctx.data.S; return S ? { ...S } : null; },
      onDirect(m, ctx, from) { if (m.ex && ctx.owner) apply(ctx, o, m.a, m.h, from); },
      // crew-mg2: the leader's game left the run: this game keeps the order from the old host's last state. A car the
      // old leader had goes with them: the order is open again (find another)
      adoptHost(ctx, last) {
        const S = hostCopy(last);
        if (!S) return;
        if (S.got && !S.del && (!S.gw || S.gw !== ctx.me) && !ctx.data.v) { S.got = 0; S.gw = ""; }
        ctx.data.S = S;
      },
      result: (ctx) => ctx.done === 1 && !!(shared(ctx) && shared(ctx).won),
      // 37.5 bridge: the delivered car's pay as loot; the server caps it at the order's share of the catalogue value
      missionLoot: (ctx) => { const S = ctx.data.S; return S && S.won ? S.loot : 0; },
      winText: "DELIVERED",
      resultSummary: (ctx) => { const sh = shared(ctx); return sh && sh.del ? `condition ${Math.round(exportCondition(sh.h) * 100)}% · $${sh.loot.toLocaleString("en-US")}` : ""; },
      onEnd(ctx) { tidy(ctx); },
      cleanup(ctx) { tidy(ctx); },
    }));
  }
  // (host and friends run the same step; the host also checks the leader is still up)
  onActivityTick((dt, now, myDef, myPhase) => {
    const a = actCur();
    if (!a || !EXPORT_DEFS.includes(myDef) || !a.ctx || !a.ctx.owner || myPhase !== "run") return;
    const S = a.ctx.data.S;
    if (S && !S.won && !S.lost && crewDown(a.ctx)) { S.lost = 1; S.st = "lost"; }   // crew-mg: the whole crew down
    // crew-mg2: the one who had the order's car left the run or is out for good: it went with them, find another
    if (S && S.got && !S.del && S.gw && S.gw !== a.ctx.me && a.ctx.peers().some((q) => q.id === S.gw && (q.gone || q.done === 2))) {
      S.got = 0; S.gw = ""; flash("THE CAR WENT WITH THEM · FIND ANOTHER", "#ffd38a", 2.2);
    }
  });
}
function tidy(ctx) {
  const D = ctx.data;
  if (D.v) D.v.mission = false;
}
export const exportPlace = (id) => place(id);
export const __test = { apply, parkedOf, handOver };

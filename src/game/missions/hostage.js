// Online plan 38.4 (co-op R73): HOSTAGE RESCUE (data/rescues.js HOSTAGES). Two real jobs (the bail bondsman's Corliss
// walk-up, Rep 2; the broker's Halden offices, Rep 3; crew 1-4), each run as an activity of the same id at the
// building's door, so the 37.5 minigame bridge reserves it, invites the crew by account name and pays once through the
// server when the run is won. Guests play both for fun: no pay and no API call.
//
// The run:
//  1. E at the door takes you in: the inside is a box room built once, lazily, high above its own lot (rescue.js
//     buildRoom, as 38.1's shop and bank): nothing in the city changes. Four hostages kneel, tied, along the back wall;
//     the kidnappers (3 or 4, +1 per extra crew member, at most 5) hold their posts and shoot whoever comes in.
//  2. From the moment you're in, while any kidnapper is still standing, they shoot a tied hostage: the first after
//     35 s, then one every 25 s. Take them down, or cut the hostages loose first (E, 1.5 s each: a freed hostage
//     follows whoever freed them and is safe from that).
//  3. Out the door with them (they come out with you) and to the safe zone on your GPS, on foot or in a car (drive up to
//     them: they get in, three a car). Each hostage who gets there is saved.
//  Won once every hostage is saved or dead and at least one was saved. Pay: the fee + so much a hostage saved.
//  Lost: every hostage dead, time up, the leader down. Leaving fails it (no pay, no cooldown).
//
// Online: the leader's game owns the place (hostNet: the hostages, the timer, the kidnappers); friends send their
// actions as "mg" direct messages ({ rs: 1, a, i }); every player reports [inside, stars, ...] as their extra.
import { player, session } from "../05-player.js";
import { flash } from "../14-law-loop.js";
import { actCur, actFmt, onActivityTick, registerActivity } from "../activity.js";
import { definePlace, place } from "../activity-places.js";
import { NEWMAP } from "../map-mode.js";
import { openDry } from "../mg-bounty.js";
import { tickSquad } from "../mg-npc.js";
import { nearColliders } from "../01-city-layout.js";
import { WORLD } from "../world-net.js";
import { HOSTAGE, HOSTAGES, RESCUE, hostageLoot } from "./data/rescues.js";
import {
  LOOKS, activateRoom, adoptPosts, applyFollow, bar, beacon, buildRoom, dropFollowers, endGuards, enemyNet, enterRoom, follower, followTarget, friendEnemies,
  guardsLeft, insideRoom, leaveRoom, mgHurt, myPos, openNear, postSquad, report, rng, roomDoorIn, roomUpkeep, roomW, sendAct, sharedOf,
  showFollowers, stepFollowers, usd,
} from "./rescue.js";
import { jobMarks, jobStep, xz, xzy } from "./job-steps.js";
import { crewDown, hostCopy } from "./crew-run.js";   // crew-mg: a crew job fails only when the whole crew is down; the hand-over

export const HS = {
  col: "#e86a5a", W: 14, D: 10, wallH: 3.2, door: [0, 4.3],
  spots: [[-4.5, -3.7], [-1.5, -3.7], [1.5, -3.7], [4.5, -3.7]],
  posts: [[-5.2, -1.4], [5.2, -1.4], [0, -1.6], [-5.4, 2.6], [5.4, 2.6]],
  crates: [[-4, -0.4, -2.8, 0.6, 1.2], [2.6, 0.4, 3.8, 1.4, 1.2], [-1.2, 1.6, 0.2, 2.5, 1.0]],
  freeR: 1.4,
};

// ---------------------------------------------------------------- the places on the built map
let places = null;
const solidAt = (x, z, pad) => nearColliders(x, z, pad + 1).some((c) => !c.off && c.h > 0.5 && !(c.y0 > 1.7) && x > c.x0 - pad && x < c.x1 + pad && z > c.z0 - pad && z < c.z1 + pad);
export function hostagePlaces() {
  if (places) return places;
  if (!NEWMAP || !WORLD.parcels) return [];
  places = [];
  HOSTAGES.forEach((def, i) => {
    let lot = null, bd = 4;
    for (const p of WORLD.parcels) if (def.kinds.includes(p.kind)) { const d = Math.hypot(p.x - def.near[0], p.z - def.near[1]); if (d < bd) { bd = d; lot = p; } }
    if (!lot) return;
    const [fx, fz] = lot.face || [Math.cos(lot.ang), Math.sin(lot.ang)];
    let ang = Math.atan2(-fx, fz);
    const q4 = Math.round(ang / (Math.PI / 2)) * (Math.PI / 2);
    if (Math.abs(ang - q4) < 0.06) ang = q4;
    const ux = -Math.sin(ang), uz = Math.cos(ang);
    let door = null;
    for (let out = lot.d / 2 - 1.7; out < lot.d / 2 + 4 && !door; out += 0.25) {
      const x = lot.x + ux * out, z = lot.z + uz * out;
      if (!solidAt(x, z, 0.35)) door = { x, z };
    }
    door = door || { x: lot.x + ux * (lot.d / 2 + 0.5), z: lot.z + uz * (lot.d / 2 + 0.5) };
    let start = null;
    for (let out = lot.d / 2 + RESCUE.startR + 1.4; out < lot.d / 2 + 16 && !start; out += 0.5)
      for (const side of [0, 1.5, -1.5, 3, -3, 4.5, -4.5]) {
        const x = lot.x + ux * out + uz * side, z = lot.z + uz * out - ux * side;
        if (openDry(x, z, 0.6)) { start = { x, z }; break; }
      }
    if (!start) start = { x: lot.x + ux * (lot.d / 2 + 4), z: lot.z + uz * (lot.d / 2 + 4) };
    const safe = openNear(def.safe, 2.5, 3, 14) || { x: def.safe[0], z: def.safe[1] };
    const h = Math.atan2(ux, uz);
    const R = { key: def.id, origin: { x: lot.x, y: RESCUE.skyY + (2 + i) * RESCUE.skyStep, z: lot.z }, W: HS.W, D: HS.D, wallH: HS.wallH, door: HS.door,
      out: { x: door.x + ux, z: door.z + uz }, h, solids: hsSolids(),
      dress: (room, m, R2) => { for (const [x, z] of HS.spots) room.box(m.wood, 0.5, 0.45, 0.5, R2.origin.x + x, R2.origin.y + 0.22, R2.origin.z + z - 0.55, 0, "chair"); } };
    places.push({ def, i, lot, door, start, safe, h, R });
  });
  return places;
}
export const hostageOf = (id) => hostagePlaces().find((H) => H.def.id === id) || null;
function hsSolids() {
  const hw = HS.W / 2, hd = HS.D / 2, th = 0.2, h = HS.wallH;
  return [
    [-hw, hd - th / 2, hw, hd + th / 2, h, "wall"], [-hw, -hd - th / 2, hw, -hd + th / 2, h, "wall"],
    [-hw - th / 2, -hd, -hw + th / 2, hd, h, "wall"], [hw - th / 2, -hd, hw + th / 2, hd, h, "wall"],
    ...HS.crates.map((c) => [...c, "crate"]),
  ];
}

// ---------------------------------------------------------------- the run (the host's game owns it)
export function apply(ctx, m, who) {
  const S = ctx.data.S;
  if (!S || S.won || S.lost) return false;
  switch (m.a) {
    case "enter": if (!S.entered) { S.entered = 1; S.ex = HOSTAGE.execFirst; } return true;
    case "free": {
      const f = S.fl[m.i | 0];
      if (!f || f.st !== "held") return false;
      f.st = "free"; f.f = who;
      flash("HOSTAGE FREE · THEY FOLLOW YOU", "#9fe870", 1.6);
      return true;
    }
    case "follow": return applyFollow(S, m.i, who);
  }
  return false;
}
function hostTick(ctx, dt) {
  const D = ctx.data, S = D.S, H = D.H;
  if (!S || S.won || S.lost) return;
  D.t += dt;
  if (D.sq) tickSquad(D.sq, dt);
  if (crewDown(ctx)) { S.lost = 1; S.why = "down"; return; }
  const held = S.fl.filter((f) => f.st === "held");
  S.gl = guardsLeft(D.sq);
  if (S.entered && S.gl > 0 && held.length) {
    S.ex -= dt;
    if (S.ex <= 0) {
      const f = held[Math.floor(D.rng() * held.length)];
      f.st = "dead"; S.dead++; S.ex = HOSTAGE.exec;
      flash("THEY SHOT A HOSTAGE", "#ff6b5c", 2.2);
    }
  }
  stepFollowers(ctx, S, dt, { outDoor: H.R.out, max: 3 });
  for (const f of S.fl) {
    if ((f.st === "free" || f.st === "car") && !f.in && Math.hypot(f.x - H.safe.x, f.z - H.safe.z) < RESCUE.safeR + (f.st === "car" ? 3 : 0)) {
      f.st = "safe"; S.saved++; flash(`HOSTAGE SAFE · ${S.saved} OF ${H.def.hostages}`, "#9fe870", 1.8);
    }
  }
  const open = S.fl.some((f) => f.st === "held" || f.st === "free" || f.st === "car");
  if (!S.entered) S.st = "door";
  else if (S.fl.some((f) => f.st === "held")) S.st = "free";
  else S.st = "out";
  if (!open) {
    if (S.saved > 0) { S.won = 1; S.st = "won"; S.loot = hostageLoot(H.def, S.saved); flash(`${S.saved} HOSTAGE${S.saved > 1 ? "S" : ""} SAVED · ${usd(S.loot)}`, "#9fe870", 2.6); }
    else { S.lost = 1; S.why = "dead"; flash("EVERY HOSTAGE IS DEAD", "#ff6b5c", 2.4); }
  }
}

// ---------------------------------------------------------------- E and the HUD (everyone)
function useTarget(ctx, sh) {
  const D = ctx.data, H = D.H, R = H.R;
  if (!sh || sh.won || sh.lost || session.mode !== "foot") return null;
  const near = (a, r) => Math.hypot(player.pos.x - a.x, player.pos.z - a.z) < r;
  if (!D.in) {
    const ft = followTarget(ctx, sh, 0);
    if (ft) return { kind: "follow", i: ft.i, sec: 0, ...ft, text: "TELL THEM TO FOLLOW YOU" };
    return near(H.door, 2.4) ? { kind: "in", sec: 0, ...H.door, text: "GO IN" } : null;
  }
  const di = roomDoorIn(R);
  if (near(di, 1.4)) return { kind: "out", sec: 0, ...di, text: "GO OUT (THE HOSTAGES WITH YOU COME TOO)" };
  let best = null, bd = HS.freeR;
  sh.fl.forEach((f, i) => { if (f.st === "held") { const d = Math.hypot(player.pos.x - f.x, player.pos.z - f.z); if (d < bd) { bd = d; best = { i, x: f.x, z: f.z }; } } });
  if (best) return { kind: "free", i: best.i, sec: HOSTAGE.freeSec, ...best, text: "CUT THE HOSTAGE LOOSE" };
  const ft = followTarget(ctx, sh, 1);
  if (ft) return { kind: "follow", i: ft.i, sec: 0, ...ft, text: "TELL THEM TO FOLLOW YOU" };
  return null;
}
function done(ctx, u) {
  const D = ctx.data;
  if (u.kind === "in") { if (enterRoom(ctx, D.H.R)) sendAct(ctx, apply, "enter"); }
  else if (u.kind === "out") leaveRoom(ctx, D.H.R);
  else sendAct(ctx, apply, u.kind, { i: u.i });
}
function step(dt, ctx) {
  const D = ctx.data, H = D.H, R = H.R, sh = sharedOf(ctx);
  if (!sh) { if (!ctx.owner && ctx.t > 6) ctx.lose("HOST LEFT"); ctx.hud("waiting for the leader"); return; }
  if (sh.lost) { flash(sh.why === "dead" ? "EVERY HOSTAGE IS DEAD · THE JOB'S OFF" : "THE JOB'S OFF", "#ff6b5c", 2.2); ctx.lose(sh.why === "dead" ? "ALL DEAD" : "JOB OFF"); return; }
  if (sh.won) { ctx.setScore(sh.loot); ctx.finish(sh.loot); return; }
  roomUpkeep(ctx, R);
  showFollowers(ctx, sh.fl, dt, { roomY: R.origin.y });
  if (D.task) {
    const T = D.task;
    if (Math.hypot(player.pos.x - T.x, player.pos.z - T.z) > 2 || session.mode !== "foot" || !useTarget(ctx, sh)) { D.task = null; flash("STOPPED", "#ffd38a", 1); }
    else { T.t += dt; if (T.t >= T.sec) { D.task = null; done(ctx, T); } }
  }
  const mine = sh.fl.filter((f) => f.f === ctx.me && (f.st === "free" || f.st === "car") && !f.in).length;
  hsTrack(ctx, sh);   // 40.6: the tracker (the door, the hostages, the way out, the safe zone: the yellow route)
  if (mine) beacon(H.safe, HS.col); else beacon(null);
  if (R.mk) { const u = D.in && !D.task ? useTarget(ctx, sh) : null; R.mk.visible = !!(u && u.kind !== "out"); if (u) R.mk.position.set(u.x, R.origin.y + 1.9, u.z); }
  report(ctx);
  ctx.setScore(sh.saved || 0);
  ctx.hud(hudLine(ctx, sh, mine));
}
// 40.6: the tracker: in, cut the hostages loose (n/m), get them out, the safe zone (saved n/m)
function hsSteps(ctx, def) {
  const H = (ctx && ctx.data.H) || hostageOf(def.id);
  return [
    { id: "in", text: "Go into the building", at: xz(H && H.door) },
    { id: "free", text: "Cut the hostages loose", at: ctx && H ? () => hsNext(ctx) : null, kind: "talk" },
    { id: "out", text: "Get the hostages out", at: H ? () => xzy(roomDoorIn(H.R), H.R.origin.y) : null, kind: "escape" },
    { id: "safe", text: "Get them to the safe zone", at: xz(H && H.safe), kind: "deliver" },
  ];
}
function hsNext(ctx) {
  const sh = sharedOf(ctx);
  if (!sh || !ctx.data.in) return xz(ctx.data.H.door);
  let best = null, bd = Infinity;
  for (const f of sh.fl) if (f.st === "held") { const d = Math.hypot(f.x - player.pos.x, f.z - player.pos.z); if (d < bd) { bd = d; best = [f.x, f.z, ctx.data.H.R.origin.y]; } }
  return best;
}
function hsTrack(ctx, sh) {
  const H = ctx.data.H, n = sh.fl.length, held = sh.fl.filter((f) => f.st === "held").length, dead = sh.dead || 0;
  const k = !sh.entered ? 0 : held ? 1 : sh.fl.some((f) => (f.st === "free" || f.st === "car") && f.in) ? 2 : 3;
  jobStep(ctx, k, k === 1 ? n - held - dead : k === 3 ? sh.saved || 0 : null, k === 1 ? n - dead : n - dead);
  jobMarks(ctx, `${k}|${sh.fl.map((f) => f.st[0]).join("")}`, () => {
    const list = [];
    sh.fl.forEach((f, i) => {
      if (f.st === "held" || f.st === "free" || f.st === "car") list.push({ at: () => { const s2 = sharedOf(ctx), q = s2 && s2.fl && s2.fl[i]; return q && (q.st === "held" || q.st === "free") ? (q.in ? [q.x, q.z, H.R.origin.y] : [q.x, q.z]) : null; }, kind: "pickup", label: "Hostage" });
    });
    if (k === 3) list.push({ at: xz(H.safe), kind: "dropoff", label: "Safe zone" });
    return list;
  });
}
function hudLine(ctx, sh, mine) {
  const D = ctx.data, H = D.H, u = D.task ? null : useTarget(ctx, sh), parts = [];
  if (D.task) parts.push(`<b>${D.task.text}</b> ${bar(D.task.t / D.task.sec, "#ffd34d")}`);
  else if (u) parts.push(`<b>E</b> — ${u.text}`);
  const held = sh.fl.filter((f) => f.st === "held").length;
  if (sh.st === "door") parts.push("the door: E to go in");
  if (sh.entered && held && sh.gl > 0) parts.push(`<b style="color:#ff6b5c">THEY SHOOT A HOSTAGE IN ${Math.max(0, Math.ceil(sh.ex))} s</b>`);
  if (mine) { const p = myPos(); parts.push(`<b>TO THE SAFE ZONE</b> · ${Math.round(Math.hypot(p.x - H.safe.x, p.z - H.safe.z))} m · ${mine} with you`); }
  const tl = ctx.left;
  return `${H.def.name.toUpperCase()} · saved ${sh.saved || 0} · dead ${sh.dead || 0} · held ${held}${sh.gl != null ? ` · kidnappers ${sh.gl}` : ""}${Number.isFinite(tl) ? ` · ${actFmt(Math.max(0, tl))} left` : ""}<br>${parts.join(" · ")}`;
}

// ---------------------------------------------------------------- the activities (one per building)
let registered = false;
export const HOSTAGE_DEFS = [];
export function register() {
  if (registered) return;
  registered = true;
  if (!NEWMAP) return;
  for (const def of HOSTAGES) {
    definePlace({ id: def.id, name: def.name.replace(/^Hostage rescue: /, "").toUpperCase() + " (HOSTAGES)", r: RESCUE.startR, col: HS.col,
      at: () => { const H = hostageOf(def.id); return H ? [H.start.x, H.start.z] : [def.near[0], def.near[1]]; },
      h: () => { const H = hostageOf(def.id); return H ? H.h : 0; } });
    HOSTAGE_DEFS.push(registerActivity({
      id: def.id, name: "HOSTAGE RESCUE", col: HS.col, min: 1, max: 4, solo: true, needs: "foot",
      blurb: def.desc,
      noPolice: false, noCheats: true, noWeapons: false, noPvp: true, restore: false,
      duration: HOSTAGE.maxTime - 60, scoreLabel: "SAVED", lowWins: false, trackDepartures: true,
      rules: () => [
        `${def.hostages} hostages kneel along the back wall; the kidnappers shoot whoever comes in.`,
        `While any kidnapper stands, they shoot a tied hostage: the first ${HOSTAGE.execFirst} s after you're in, then every ${HOSTAGE.exec} s.`,
        `Cut a hostage loose (E, ${HOSTAGE.freeSec} s): they follow you. Out the door with them, to the safe zone on your GPS.`,
        `Each one saved pays $${def.per.toLocaleString("en-US")} on top of the fee. All of them dead: the job's off.`,
      ],
      canStart: () => (hostageOf(def.id) ? "" : "THIS PLACE ISN'T ON THIS MAP"),
      objectives: (ctx) => hsSteps(ctx, def),   // 40.6
      setup(ctx) {
        const H = hostageOf(def.id), D = ctx.data;
        D.H = H; D.in = 0; D.task = null; D.held = 0; D.t = 0; D.fp = [];
        D.rng = rng((ctx.seed || 1) * 13 + 5);
        buildRoom(H.R); activateRoom(H.R, true);
        if (ctx.owner) D.S = { st: "door", entered: 0, ex: HOSTAGE.execFirst, fl: HS.spots.slice(0, def.hostages).map(([x, z]) => { const w = roomW(H.R, x, z); return follower(w.x, w.z, 1); }),
          saved: 0, dead: 0, gl: null, won: 0, lost: 0, loot: 0, why: "" };
        flash(def.name.toUpperCase(), HS.col, 2);
      },
      onGo(ctx) {
        const D = ctx.data, H = D.H;
        if (!ctx.owner || !D.S) return;
        const n = Math.min(HS.posts.length, def.guards + Math.max(0, ctx.members.length - 1));
        postSquad(ctx, { posts: HS.posts.map(([x, z]) => ({ ...roomW(H.R, x, z), y: H.R.origin.y, h: 0 })), n, ...kidnappers(ctx) });
        D.S.gl = guardsLeft(D.sq);
      },
      // crew-mg2: the leader's game left the run: this game hosts it from the old host's last state (the hostages, who
      // they follow, the execution clock, saved and dead); the kidnappers still standing stay where they stood. A
      // hostage who followed the leader who left waits for someone to tell them to follow (E).
      adoptHost(ctx, last) {
        const D = ctx.data, S = hostCopy(last);
        if (!S || !D.H) return;
        D.t = ctx.t; S.why = S.why || "";
        D.S = S;
        endGuards(D);
        S.gl = adoptPosts(ctx, last.e, D.H.R.origin.y, kidnappers(ctx));
      },
      yieldHost(ctx) { endGuards(ctx.data); },
      step: (dt, ctx) => step(dt, ctx),
      onUse(ctx) {
        const D = ctx.data;
        if (D.task) return true;
        const u = useTarget(ctx, sharedOf(ctx));
        if (!u) return false;
        if (!u.sec) { done(ctx, u); return true; }
        D.task = { ...u, t: 0 };
        return true;
      },
      hostNet(ctx) {
        const D = ctx.data, S = D.S;
        if (!S) return null;
        return { st: S.st, entered: S.entered, ex: Math.round(S.ex * 10) / 10, fl: S.fl, saved: S.saved, dead: S.dead, gl: S.gl, won: S.won, lost: S.lost, why: S.why, loot: S.loot, e: enemyNet(D) };
      },
      onDirect(m, ctx, from) {
        if (m.rs) { if (ctx.owner) apply(ctx, m, from); return; }
        if (m.k === "mg") mgHurt(m);
      },
      result: (ctx) => ctx.done === 1 && !!(sharedOf(ctx) && sharedOf(ctx).won),
      missionLoot: (ctx) => { const S = ctx.data.S; return S && S.won ? S.loot : 0; },
      winText: "HOSTAGES SAVED",
      resultSummary: (ctx) => { const sh = sharedOf(ctx); return sh ? `${sh.saved || 0} saved · ${sh.dead || 0} dead` : ""; },
      onEnd(ctx) { tidy(ctx); },
      cleanup(ctx) { tidy(ctx); },
    }));
  }
  onActivityTick((dt, now, myDef, myPhase) => {
    const c = actCur();
    if (!c || !HOSTAGE_DEFS.includes(myDef) || !c.ctx) return;
    if (c.ctx.owner && myPhase === "run") hostTick(c.ctx, dt);
  });
  friendEnemies(HOSTAGE_DEFS);
}
// the kidnappers' squad options (postSquad)
function kidnappers(ctx) {
  const D = ctx.data, H = D.H;
  return { name: "kidnapper", look: LOOKS.gang, zone: (t) => insideRoom(H.R, t.x, t.y || 0, t.z), armed: () => !!(D.S && D.S.entered), range: 16, acc: 0.4 };
}
function tidy(ctx) {
  const D = ctx.data, H = D.H;
  if (H && D.in) leaveRoom(ctx, H.R, true);
  endGuards(D);
  dropFollowers(D);
  D.task = null;
  beacon(null);
  if (H) activateRoom(H.R, false);
}
export const hostagePlace = (id) => place(id);
// for the checks
export const __test = { apply, useTarget, hsSolids };

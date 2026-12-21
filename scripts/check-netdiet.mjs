// 32.4 message diet (owner's free-plan answer: "Send player state at 10 Hz instead of 12 and skip messages when nothing
// moved (parked, in menus, inside interiors). This alone saves roughly a third."). Headless, real game code, fake clock:
//  1. SENDER: counts my state messages ("s") per minute, first the old way (12 Hz, every tick) and then with the diet:
//     standing still, a menu open, parked in my car and standing in an interior drop to keep-alives (1 a second);
//     walking and driving go out at 10 Hz (600 a minute, not 720). Shots and my look are never held back. In a crew
//     the keep-alive is twice a second (crew rescue wants a teammate's state under 1.2 s old).
//  2. RECEIVER: a friend's car on a curve, slowing to a stop, parked (only keep-alives come), then pulling away, and
//     a friend walking, standing still for a second and walking on, arrive with 40-140 ms of network delay. Their car
//     and body move smoothly on my screen (no frame jumps more than a little past their real motion), stay put while
//     parked, and lag their real path no more than at 12 Hz (plus a little).
//  3. LEAVING: a friend who stands still for a long time is still there; one who leaves (the server's "leave") is gone.
// Exit code 1 on any failure.   npm run check:netdiet
import { bootGame } from "./headless.mjs";

let T = 1000;                                       // fake wall clock, seconds
globalThis.performance.now = () => T * 1000;
const m = await bootGame();
await m["39"].warmupAll();
const { ui } = await import("../src/game/ctx.js");
ui.menuCtl.current = { isOpen: false, open: () => {}, close: () => {} };
const Sc = await import("../src/game/00-scene.js");
const L = m["01"], CB = m["02"], P = m["05"], K = m["06"].keys, S = m["35"], W = m["11"], C = m["18"], V = m["04"];
const OS = await import("../src/game/31-online-sync.js"), ON = await import("../src/game/23-online.js");
const { INTERIORS } = await import("../src/game/interior-kit.js");
const { waterAt } = await import("../src/game/water.js");
C.set_god(true);
let bad = 0;
const fail = (s) => { bad++; console.log("FAIL " + s); };
const ok = (s) => console.log("ok   " + s);
const net = Sc.net, sent = [];
Object.assign(net, { state: "on", id: "a", host: "a", ws: { readyState: 1, bufferedAmount: 0, close() {},
  send(d) { const o = JSON.parse(d); if (o.t === "s") sent.push([T, o]); } } });
ON.addPeer("b", "Friend");
const player = P.player;
const noTraffic = () => { for (const t of m["07"].traffic) if (t.mode !== "off") { t.mode = "off"; if (t.group) t.group.visible = false; } };
let simT = 0;
const frame = (dt, each) => { T += dt; simT += dt; noTraffic(); C.pl.hp = 100; W.law.stars = 0; W.law.heat = 0; each && each(); S.step(dt, simT); };
const clearKeys = () => { for (const k in K) K[k] = false; };

// an open, flat spot (nothing within 14 m)
function openSpot() {
  const B = L.PLAY, cx = (B.x0 + B.x1) / 2, cz = (B.z0 + B.z1) / 2;
  for (let r = 0; r < 900; r += 12) for (let a = 0; a < 6.28; a += 0.4) {
    const x = Math.cos(a) * r + cx + 40, z = Math.sin(a) * r + cz + 40;
    if (x < B.x0 + 30 || x > B.x1 - 30 || z < B.z0 + 30 || z > B.z1 - 30) continue;
    if (L.nearColliders(x, z, 15).some((c) => !c.off && c.x1 > x - 14 && c.x0 < x + 14 && c.z1 > z - 14 && c.z0 < z + 14)) continue;
    const g = CB.groundHeightAt(x, z);
    if ([[0, 0], [12, 12], [-12, 12], [12, -12], [-12, -12]].some(([dx, dz]) => waterAt(x + dx, z + dz))) continue;   // dry land
    if ([[6, 0], [-6, 0], [0, 6], [0, -6], [0, -12], [10, 10], [-10, -10]].some(([dx, dz]) => Math.abs(CB.groundHeightAt(x + dx, z + dz) - g) > 0.05)) continue;
    if (V.vehicles.some((v) => v !== V.ownCar && Math.hypot(v.pos.x - x, v.pos.z - z) < 16)) continue;
    return { x, z, g };
  }
  return null;
}
const sp = openSpot();
if (!sp) { console.log("FAIL no open spot found for the test"); process.exit(1); }
const onFoot = (x = sp.x, z = sp.z) => {
  clearKeys(); P.session.mode = "foot";
  player.down = 0; player.air = null; player.getup = null; player.tumble = null; player.climb = null; player.vel.set(0, 0, 0);
  player.pos.set(x, CB.groundHeightAt(x, z), z); player.heading = 0;
};
// run a scenario for `secs` at 60 fps; the "s" messages per minute (after 2 s to settle) and the longest gap
function run(secs, setup, each) {
  setup();
  for (let i = 0; i < 120; i++) frame(1 / 60, each);
  sent.length = 0;
  const t0 = T;
  for (let i = 0; i < secs * 60; i++) frame(1 / 60, each);
  let gap = 0, prev = t0;
  for (const [t] of sent) { gap = Math.max(gap, t - prev); prev = t; }
  gap = Math.max(gap, T - prev);
  return { perMin: Math.round(sent.length * 60 / (T - t0)), gap, msgs: sent.map((e) => e[1]) };
}

/* ---- 1. sender ---- */
const walk = () => { onFoot(); K.f = true; };
const walkEach = () => {   // walk about the spot, turned back toward it once 6 m out (never into anything)
  if (Math.hypot(player.pos.x - sp.x, player.pos.z - sp.z) > 6) { player.heading = Math.atan2(sp.x - player.pos.x, sp.z - player.pos.z); if (C.set_camYaw) C.set_camYaw(player.heading); }
};
const drive = () => {
  onFoot(); V.set_car(V.ownCar); P.session.mode = "drive";
  const v = V.car; v.pos.set(sp.x, sp.g, sp.z - 10); v.heading = 0; v.vel.set(0, 0, 0); v.wreck = false; v.health = 100;
  clearKeys(); K.f = true;
};
const driveEach = () => {   // keep driving through the open spot: back to its start every 20 m, keeping the speed
  const v = V.car; v.health = 100;
  if (v.pos.z - sp.z > 10 || Math.abs(v.pos.x - sp.x) > 6) { const s = Math.min(v.vel.length(), 18); v.pos.set(sp.x, sp.g, sp.z - 10); v.heading = 0; v.vel.set(0, 0, s); }
};
const park = () => { drive(); clearKeys(); };
const parkEach = () => { V.car.health = 100; };
const room = INTERIORS.find((r) => r.name === "guns") || INTERIORS[0];
const inRoom = () => {
  if (!room) return onFoot();
  const b = room.bounds;
  onFoot((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2);
};

// before: the old way
OS.DIET.on = false; OS.DIET.hz = 12;
const old = { idle: run(20, () => onFoot()), walk: run(20, walk, walkEach), drive: run(20, drive, driveEach) };
OS.DIET.on = true; OS.DIET.hz = 10; OS.resetDiet();
const now = {
  idle: run(60, () => onFoot()),
  menu: run(30, () => { onFoot(); ui.menuOpenRef.current = true; }),
};
ui.menuOpenRef.current = false;
now.room = run(30, inRoom);
now.parked = run(30, park, parkEach);
now.walk = run(60, walk, walkEach);
now.drive = run(60, drive, driveEach);
console.log(`before (12 Hz, every tick): standing ${old.idle.perMin}/min, walking ${old.walk.perMin}/min, driving ${old.drive.perMin}/min`);
console.log(`after: standing ${now.idle.perMin}/min, menu open ${now.menu.perMin}/min, in an interior (${room ? room.name : "none"}) ${now.room.perMin}/min, parked ${now.parked.perMin}/min, walking ${now.walk.perMin}/min, driving ${now.drive.perMin}/min`);
for (const k of ["idle", "walk", "drive"]) if (Math.abs(old[k].perMin - 720) > 8) fail(`the old way sent ${old[k].perMin}/min ${k} (expected 720)`);
for (const k of ["idle", "menu", "room", "parked"]) {
  if (now[k].perMin > 70) fail(`${k}: ${now[k].perMin} state messages a minute while nothing moves (keep-alives only: about 60)`);
  if (now[k].gap > 1.15) fail(`${k}: ${now[k].gap.toFixed(2)} s without a state message (the keep-alive is every 1 s)`);
}
for (const k of ["walk", "drive"]) {
  if (now[k].perMin > 606) fail(`${k}: ${now[k].perMin} state messages a minute (10 Hz is 600)`);
  if (now[k].perMin < 570) fail(`${k}: only ${now[k].perMin} state messages a minute while moving (should stay at 10 Hz)`);
  if (now[k].gap > 0.15) fail(`${k}: ${now[k].gap.toFixed(2)} s between state messages while moving`);
}
if (!now.drive.msgs.some((q) => q.m === "d" && q.v && Math.hypot(q.v.vx, q.v.vz) > 5)) fail("the driving test never got the car moving");
if (!now.walk.msgs.some((q) => q.m === "f" && q.sp > 1)) fail("the walking test never got me walking");
if (!now.parked.msgs.every((q) => q.m === "d" && q.v)) fail("parked: the keep-alives didn't carry my car");
if (!now.idle.msgs.some((q) => q.lk)) fail("standing still: my look is no longer refreshed for friends who join late");
const mix = (now.idle.perMin + now.walk.perMin + now.drive.perMin) / 3;
const save = (a, b) => `${Math.round((1 - b / a) * 100)}%`;
ok(`saving vs 12 Hz: standing/parked/menus/interiors ${save(720, now.idle.perMin)}, walking ${save(720, now.walk.perMin)}, driving ${save(720, now.drive.perMin)}; a third each of standing, walking and driving ${Math.round(mix)}/min vs 720 (${save(720, mix)})`);

// shots go out at once, even standing still
{
  onFoot(); for (let i = 0; i < 180; i++) frame(1 / 60);
  sent.length = 0;
  Sc.netShots.push(sp.x, 1.4, sp.z, sp.x + 10, 1.4, sp.z);
  for (let i = 0; i < 7; i++) frame(1 / 60);
  if (!sent.some((e) => e[1].sh)) fail("a shot fired while standing still waited for the keep-alive");
  else ok("a shot fired standing still goes out on the next 10 Hz tick");
}
// a friend joining gets my state at once, not at the next keep-alive
{
  onFoot(); for (let i = 0; i < 180; i++) frame(1 / 60);
  sent.length = 0;
  ON.addPeer("e", "Joiner");
  for (let i = 0; i < 7; i++) frame(1 / 60);
  if (!sent.length) fail("a friend who just joined waited for my next keep-alive");
  else ok("a friend who just joins gets my state on the next 10 Hz tick");
  ON.netMsg({ t: "leave", id: "e", host: "a" });
}
// crew: the keep-alive is twice a second (crew-rescue.js wants a teammate's state < 1.2 s old)
{
  let token = null;
  const ws = net.ws, keep = ws.send;
  ws.send = (d) => { const o = JSON.parse(d); if (o.t === "d" && o.k === "crew" && o.token != null) token = o.token; keep(d); };
  ON.crew.action("invite", "b");
  ws.send = keep;
  if (token != null) ON.netMsg({ t: "d", k: "crew", f: "b", op: "accept", token });
  if (!ON.crew.active()) fail("couldn't make a crew for the test");
  else {
    const r = run(20, () => onFoot());
    if (r.gap > 0.65) fail(`in a crew, standing still: ${r.gap.toFixed(2)} s between state messages (crew rescue needs < 1.2 s)`);
    else ok(`in a crew, standing still: ${r.perMin}/min, never more than ${r.gap.toFixed(2)} s apart (crew rescue needs < 1.2 s)`);
    ON.crew.action("leave");
  }
}

/* ---- 2. receiver ---- */
// a friend "c": their messages are made the way the 10 Hz send makes them, go through the same gate, and arrive
// 40-140 ms later, in order; my own sends are switched off meanwhile
let rs = 11;
const rnd = () => ((rs = (rs * 16807) % 2147483647) / 2147483647);
onFoot(sp.x + 300 * (sp.x > (L.PLAY.x0 + L.PLAY.x1) / 2 ? -1 : 1), sp.z);
for (let i = 0; i < 30; i++) frame(1 / 60);
const round2 = (o) => { for (const k in o) if (typeof o[k] === "number") o[k] = Math.round(o[k] * 100) / 100; else if (o[k] && typeof o[k] === "object") round2(o[k]); return o; };
function replay(label, hz, gated, predict, path, secs, isCar) {
  ON.addPeer("c", "Rider");
  const p = net.peers.get("c");
  OS.DIET.hz = hz; OS.DIET.on = gated; OS.DIET.predict = predict; OS.resetDiet();
  const sendSaved = net.sendT; net.sendT = 1e9;
  const q = [], dt = 1 / 60, start = T;
  let sendT = 0, lastArr = 0, worstJump = 0, worstLag = 0, drift = 0, prev = null, sentN = 0, parkedAt = null;
  for (let f = 0; f < secs * 60; f++) {
    T += dt; simT += dt;
    const t = T - start, st = path(t);
    sendT -= dt;
    if (sendT <= 0) {
      sendT = Math.max(0, sendT + 1 / hz);
      const msg = round2(isCar
        ? { t: "s", m: "d", p: [st.x, 0, st.z], h: st.h, sp: 0, w: 0, a: 0, v: { k: "own", ty: -1, c: 0x2266aa, x: st.x, y: sp.g, z: st.z, h: st.h, vx: st.vx, vz: st.vz, b: 0, hp: 100, wr: 0, lk: 0 } }
        : { t: "s", m: "f", p: [st.x, sp.g, st.z], h: st.h, sp: Math.hypot(st.vx, st.vz), mv: [st.vx, st.vz], w: 0, a: 0, tl: 0, ai: 0 });
      if (!gated || OS.dietGate(msg)) { sentN++; lastArr = Math.max(lastArr, T + 0.04 + rnd() * JIT); q.push([lastArr, { ...msg, f: "c" }]); }
    }
    while (q.length && q[0][0] <= T) ON.peerState(q.shift()[1]);
    OS.netTick(dt, simT);
    if (!p.st) continue;
    const at = isCar ? { x: p.vx, z: p.vz } : { x: p.x, z: p.z };
    if (t > 1.5) {
      if (prev) worstJump = Math.max(worstJump, Math.hypot(at.x - prev.x, at.z - prev.z) - Math.hypot(st.vx, st.vz) * dt);
      worstLag = Math.max(worstLag, Math.hypot(at.x - st.x, at.z - st.z));
      if (st.parked) { if (!parkedAt) parkedAt = { ...at, t }; else if (t - parkedAt.t > 0.6) drift = Math.max(drift, Math.hypot(at.x - parkedAt.x, at.z - parkedAt.z)); }
      else parkedAt = null;
    }
    prev = at;
  }
  net.sendT = sendSaved;
  ON.netMsg({ t: "leave", id: "c", host: "a" });
  return { label, worstJump, worstLag, drift, perMin: Math.round(sentN * 60 / secs) };
}
// a car: 18 m/s on an 80 m curve, slows to a stop over 2 s, parked 3 s, pulls away over 2 s, then on round the curve
function carPath(t) {
  const R = 80, V0 = 18, cx = sp.x - R, cz = sp.z;
  let s, v;
  if (t < 6) { s = V0 * t; v = V0; }
  else if (t < 8) { const u = t - 6; s = V0 * 6 + V0 * u - V0 / 4 * u * u; v = V0 * (1 - u / 2); }
  else if (t < 11) { s = V0 * 7; v = 0; }
  else if (t < 13) { const u = t - 11; s = V0 * 7 + V0 / 4 * u * u; v = V0 * u / 2; }
  else { s = V0 * 8 + V0 * (t - 13); v = V0; }
  const a = s / R, tx = -Math.sin(a), tz = Math.cos(a);
  return { x: cx + Math.cos(a) * R, z: cz + Math.sin(a) * R, vx: tx * v, vz: tz * v, h: Math.atan2(tx, tz), parked: t >= 8.4 && t < 11 };
}
// a friend walking at 4.5 m/s on a 12 m circle, standing still for 1 s (t 5-6), then walking on
function footPath(t) {
  const R = 12, V0 = 4.5, cx = sp.x - R, cz = sp.z;
  const s = t < 5 ? V0 * t : t < 6 ? V0 * 5 : V0 * (t - 1), v = t >= 5 && t < 6 ? 0 : V0;
  const a = s / R, tx = -Math.sin(a), tz = Math.cos(a);
  return { x: cx + Math.cos(a) * R, z: cz + Math.sin(a) * R, vx: tx * v, vz: tz * v, h: Math.atan2(tx, tz), parked: t >= 5.4 && t < 6 };
}
const PRED = Number(process.env.PRED || OS.DIET.predict);
const JIT = Number(process.env.JIT || 0.1);   // network delay 40 ms + up to this much
const carOld = replay("car at 12 Hz (before)", 12, false, 0.2, carPath, 18, true);
const carNew = replay("car at 10 Hz with the diet", 10, true, PRED, carPath, 18, true);
const footOld = replay("walking at 12 Hz (before)", 12, false, 0.2, footPath, 10, false);
const footNew = replay("walking at 10 Hz with the diet", 10, true, PRED, footPath, 10, false);
OS.DIET.hz = 10; OS.DIET.on = true; OS.DIET.predict = PRED; OS.resetDiet();
for (const r of [carOld, carNew, footOld, footNew])
  console.log(`${r.label}: ${r.perMin} msgs/min, worst frame jump past their real motion ${r.worstJump.toFixed(3)} m, worst lag behind their real path ${r.worstLag.toFixed(2)} m, drift while still ${r.drift.toFixed(3)} m`);
const recvBad = bad;
for (const [o, n2, jumpMax, lagMax] of [[carOld, carNew, 0.12, 4.5], [footOld, footNew, 0.1, 1.2]]) {
  if (n2.worstJump > jumpMax) fail(`${n2.label}: a frame jumped ${n2.worstJump.toFixed(3)} m past their real motion (limit ${jumpMax})`);
  if (n2.worstJump > o.worstJump * 1.5 + 0.02) fail(`${n2.label}: frame jumps ${n2.worstJump.toFixed(3)} m vs ${o.worstJump.toFixed(3)} m at 12 Hz`);
  if (n2.worstLag > lagMax || n2.worstLag > o.worstLag * 1.35 + 0.1) fail(`${n2.label}: lags their real path by up to ${n2.worstLag.toFixed(2)} m (12 Hz: ${o.worstLag.toFixed(2)} m)`);
  if (n2.drift > 0.03) fail(`${n2.label}: drifted ${n2.drift.toFixed(3)} m while they stood still between keep-alives`);
}
if (carNew.perMin >= carOld.perMin * 0.75) fail(`the parked stretch didn't save anything (${carNew.perMin} vs ${carOld.perMin}/min)`);
if (bad === recvBad) ok("friends move as smoothly at 10 Hz with idle gaps as at 12 Hz, and stay put while still");

/* ---- 3. leaving ---- */
{
  ON.addPeer("d", "Idle");
  ON.peerState({ t: "s", f: "d", m: "f", p: [sp.x, sp.g, sp.z], h: 0, sp: 0, w: 0, a: 0, tl: 0, ai: 0 });
  const sendSaved = net.sendT; net.sendT = 1e9;
  for (let i = 0; i < 60 * 8; i++) { T += 1 / 60; simT += 1 / 60; OS.netTick(1 / 60, simT); }   // 8 s, no message at all
  net.sendT = sendSaved;
  if (!net.peers.has("d") || !net.peers.get("d").rig.g.visible) fail("a friend standing still (no messages for 8 s) vanished");
  ON.netMsg({ t: "leave", id: "d", host: "a" });
  if (net.peers.has("d")) fail("a friend who left is still there");
  else ok("a friend standing still stays; one who leaves is gone at once (the server's leave, no timeout)");
}

if (bad) { console.log(`netdiet: ${bad} failure(s)`); process.exit(1); }
console.log("netdiet: all good");
process.exit(0);

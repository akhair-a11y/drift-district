// check:guardsnet: island guards and house guards are the same for everyone online (guards-net.js, lane A-guardsnet).
// Two real game clients (headless, real game code) join the real room server (worker/index.js) on a local port over
// real WebSockets with lag and jitter (scripts/guards-net-client.mjs), and are moved round by this script:
//  Kingfisher Island (free roam):
//  - one player near: they run the guards, and send nothing (nobody else near); the other, far away, receives nothing
//  - the second player near: they see the same 10 guards where the first player's game has them (no guards of their
//    own), the searchlights and the patrols; the group's state goes out about GN.hz times a second, under a size bound
//  - the second player's shot kills a guard in both games; their shot that wounds one starts the radio call; the alarm,
//    the two boats and the helicopter in the first player's game and drawn in the second's; the guards fire at the
//    second player too (the hits land in their game)
//  - the first player sails off: the second takes the island over with the guards where they were (none reset, none
//    doubled, the dead still dead), the alarm still on and the boats and the helicopter where they were (not back at the
//    docks); the first player's game has nothing of it left; nobody near the new owner: nothing sent
//  - the first player back: they see the second's guards; the second leaves the world: the first takes over again
//  An owned guarded home (Orchard Lane house, someone else's):
//  - the first player out front runs its guards; the second sees the same two at the door (none of their own)
//  - the second on the lawn: the first's game warns them ("leave now" on their screen), then the guards open fire on
//    them (not on the first player, out on the road); the second's shot kills a door guard in both games
//  - the house's owner (the second player, now) runs it: it's handed to them (the dead guard still dead) and the first
//    player sees theirs; the owner leaving hands it back
// Exit code 1 on any failure.   npm run check:guardsnet   (LAT=ms JIT=ms to change the line)
import http from "node:http";
import { spawn } from "node:child_process";
import { WebSocketServer } from "ws";

const LAT = +(process.env.LAT || 50), JIT = +(process.env.JIT || 30);
let bad = 0;
const fail = (msg, info) => { bad++; console.log("FAIL " + msg + (info !== undefined ? ": " + JSON.stringify(info) : "")); };
const ok = (msg) => console.log("ok   " + msg);
const expect = (c, msg, info) => (c ? ok(msg) : fail(msg, info));

// ---- the real room code, on a local WebSocket server ----
globalThis.Response = class { constructor(b, o) { Object.assign(this, o || {}); } };
let pending = null;
globalThis.WebSocketPair = class { constructor() { this[0] = {}; this[1] = pending; } };
const { Room } = await import("../worker/index.js");
const socks = new Set();
const kv = new Map();
const storage = { get: async (k) => (Array.isArray(k) ? new Map(k.filter((x) => kv.has(x)).map((x) => [x, kv.get(x)])) : kv.get(k)),
  put: async (k, v) => { if (typeof k === "object") for (const [a, b] of Object.entries(k)) kv.set(a, b); else kv.set(k, v); }, setAlarm: async () => {} };
const room = new Room({ getWebSockets: () => [...socks], acceptWebSocket: (w) => socks.add(w), storage, waitUntil: () => {} }, {});
const srv = http.createServer();
const wss = new WebSocketServer({ server: srv });
wss.on("connection", (raw, req) => {
  const w = { att: null, send: (s) => { if (raw.readyState === 1) raw.send(s); }, close: () => { try { raw.close(); } catch { /* closed */ } },
    serializeAttachment(a) { this.att = a; }, deserializeAttachment() { return this.att; } };
  pending = w;
  room.fetch({ headers: { get: () => "websocket" }, url: "http://127.0.0.1" + req.url });
  raw.on("message", (d) => room.webSocketMessage(w, d.toString()));
  raw.on("close", (code) => { room.webSocketClose(w, code); socks.delete(w); });
});
await new Promise((r) => srv.listen(0, "127.0.0.1", r));
const port = srv.address().port;

// ---- the two clients ----
function client(name) {
  const c = spawn(process.execPath, ["scripts/guards-net-client.mjs", name, String(port), "GNET", String(LAT), String(JIT)], { stdio: ["pipe", "pipe", "ignore"] });
  const waiting = new Map();
  let buf = "", seq = 0, readyRes;
  const ready = new Promise((r) => (readyRes = r));
  c.stdout.on("data", (d) => {
    buf += d;
    let k;
    while ((k = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, k); buf = buf.slice(k + 1);
      if (!line.startsWith("R ")) continue;
      let m; try { m = JSON.parse(line.slice(2)); } catch { continue; }
      if (m.id === "ready") readyRes();
      const f = waiting.get(m.id); if (f) { waiting.delete(m.id); f(m); }
    }
  });
  const exited = new Promise((r) => c.on("exit", r));
  return {
    name, ready, exited,
    cmd(o) { const id = ++seq; return new Promise((r) => { waiting.set(id, r); c.stdin.write(JSON.stringify({ ...o, id }) + "\n"); }); },
    async info() { return (await this.cmd({ cmd: "info" })).info; },
    kill() { try { c.kill(); } catch { /* gone */ } },
  };
}
const sleep = (s) => new Promise((r) => setTimeout(r, s * 1000));
const A = client("GN_Alpha"), B = client("GN_Bravo");
const bail = setTimeout(() => { console.log("FAIL the check ran out of time (5 min)"); A.kill(); B.kill(); process.exit(1); }, 300000);
await Promise.all([A.ready, B.ready]);
await A.cmd({ cmd: "join" }); await sleep(0.4); await B.cmd({ cmd: "join" });
for (let i = 0; i < 40; i++) { const [a, b] = await Promise.all([A.info(), B.info()]); if (a.peers === 1 && b.peers === 1) break; await sleep(0.25); }
const until = async (c, f, sec) => { let x; for (let i = 0; i < sec * 4; i++) { x = await c.info(); if (f(x)) return x; await sleep(0.25); } return x; };
const both = () => Promise.all([A.info(), B.info()]);
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

try {
  // ======================================================================== Kingfisher Island
  const KC = { x: 780, z: 740 };
  const sea = { x: KC.x - 250, z: KC.z + 60, y: -3.4, swim: true }, sea2 = { x: KC.x - 246, z: KC.z + 64, y: -3.4, swim: true };
  const beach = { x: KC.x - 150, z: KC.z + 10 }, city = { x: 0, z: 0 }, away = { x: KC.x - 700, z: KC.z - 700, y: -3.4, swim: true };
  await B.cmd({ cmd: "put", at: city });
  await A.cmd({ cmd: "put", at: sea });
  let a = await until(A, (x) => x.kf.peds.length === 10, 6);
  await Promise.all([A.cmd({ cmd: "reset" }), B.cmd({ cmd: "reset" })]);
  await sleep(2);
  let b;
  [a, b] = await both();
  const aloneCost = a.cost.own;
  expect(a.kf.role === "own" && a.kf.peds.length === 10 && a.kf.living === 10, "Kingfisher, one player 250 m off: their game runs the island's 10 guards", a.kf.role);
  expect(a.stats.sent === 0 && b.stats.rx === 0 && b.kf.role === "off" && b.kf.rigs.length === 0, "  nobody else near: nothing sent; the other player (in the city) receives nothing and draws nothing", { sent: a.stats.sent, rx: b.stats.rx });
  const gdEach = a.wire.gdN ? a.wire.gdBytes / a.wire.gdN : 0;
  expect(a.wire.gdN > 0 && gdEach < 40, `  the "I'm near" note in their state: ${gdEach.toFixed(0)} bytes`, a.wire);

  // the second player comes
  await B.cmd({ cmd: "put", at: sea2 });
  b = await until(B, (x) => x.kf.rigs.length === 10, 8);
  await sleep(1);
  [a, b] = await both();
  expect(b.kf.role === "view" && b.kf.rigs.length === 10 && !b.kf.own && b.squads === 0, "the second player near: they see the first player's 10 guards (and have none of their own)", { role: b.kf.role, rigs: b.kf.rigs.length, squads: b.squads });
  expect(a.kf.role === "own" && a.kf.peds.length === 10, "  the first player still runs them (it doesn't flip)", a.kf.role);
  {
    let worst = 0, n = 0;
    for (const r of b.kf.rigs) { const p = a.kf.peds.find((q) => q.idx === r.idx); if (!p) continue; n++; worst = Math.max(worst, dist(p, r)); }
    expect(n === 10 && worst < 3, `  each guard where the first player's game has it (worst ${worst.toFixed(2)} m apart, ${n} matched)`, { n, worst });
  }
  expect(b.remoteTargets === 10, "  each one shootable on the second player's screen (a stand-in in the shared targets)", b.remoteTargets);
  // the network: rate and size while both are near
  await A.cmd({ cmd: "reset" });
  await sleep(4);
  a = await A.info();
  {
    const secs = a.stats.now - a.stats.since, rate = a.stats.sent / secs, avg = a.stats.bytes / Math.max(1, a.stats.sent);
    expect(rate > 3 && rate <= 6.5, `  the group's state: ${rate.toFixed(1)} a second to the one player near`, a.stats);
    expect(avg < 1000 && a.stats.maxBytes < 1400, `  ${avg.toFixed(0)} bytes each (largest ${a.stats.maxBytes}): ${(rate * avg / 1024).toFixed(2)} KB/s`, a.stats);
    console.log(`     frame cost (real-time clients): the island's step ${aloneCost.toFixed(1)} µs a frame running it alone, ${a.cost.own.toFixed(1)} µs running it for two (sending)`);
  }
  // a warning aimed at the second player: in front of the radio desk's guard by day, then off the island in time
  {
    const desk = a.kf.peds.find((p) => p.id === "desk");
    await B.cmd({ cmd: "put", at: { x: desk.x, z: desk.z + 5 } });
    b = await until(B, (x) => x.kf.view && x.kf.view.st >= 1 && x.kf.view.st <= 5, 8);
    a = await A.info();
    expect(b.kf.view && b.kf.view.st >= 1 && b.kf.view.st <= 5 && !a.kf.warned, `the second player on the island in front of a guard: "PRIVATE ISLAND · LEAVE NOW (${b.kf.view && b.kf.view.st})" on their screen (not the first player's)`, b.kf.view);
    await B.cmd({ cmd: "put", at: sea2 });
    b = await until(B, (x) => x.kf.view && x.kf.view.st === 6, 4);
    a = await A.info();
    expect(b.kf.view && b.kf.view.st === 6 && a.kf.alarmState === "idle", "  back in the sea in time: \"THEY LET YOU GO\" on their screen, no radio call", { view: b.kf.view, alarm: a.kf.alarmState });
  }
  // the second player's shots count
  const target = a.kf.peds.find((p) => p.id === "court-a") || a.kf.peds[0];
  let r = await B.cmd({ cmd: "shoot", idx: target.idx, dmg: 1000 });
  expect(r.ok, "the second player shoots a guard (their screen's stand-in)", r);
  await sleep(1.2);
  [a, b] = await both();
  const tA = a.kf.peds.find((p) => p.id === target.id), tB = b.kf.rigs.find((q) => q.idx === target.idx);
  expect(tA && tA.dead && a.kf.living === 9, `  the guard is dead in the first player's game (${a.kf.living} left)`, tA);
  expect(tB && tB.down, "  and down on the second player's screen", tB);
  // a wounding shot: the shout and the radio call, the alarm, the boats and the helicopter for both
  const t2 = a.kf.peds.find((p) => p.id === "south" && !p.dead) || a.kf.peds.find((p) => !p.dead && p.id !== "desk" && !p.id.startsWith("tw"));
  await B.cmd({ cmd: "shoot", idx: t2.idx, dmg: 20 });
  a = await until(A, (x) => x.kf.alarmState === "countdown" || x.kf.alarmed, 3);
  expect(a.kf.alarmState === "countdown" || a.kf.alarmed, "  a wounding shot from the second player: the guard shouts, the radio call starts", a.kf.alarmState);
  a = await until(A, (x) => x.kf.alarmed && x.kf.resp.on, 12);
  expect(a.kf.alarmed && a.kf.resp.boats === 2 && a.kf.resp.heli, "  the alarm: the first player's game puts out the two boats and the helicopter", a.kf.resp);
  b = await until(B, (x) => x.kf.vehs.length === 3, 4);
  expect(b.kf.view && b.kf.view.alarm && b.kf.vehs.length === 3 && b.kf.vehs.filter((v) => v.heli).length === 1 && b.remoteVehs === 3, "  the second player sees the alarm, the same two boats and the helicopter (and can shoot them)", { view: b.kf.view, vehs: b.kf.vehs });
  {
    let worst = 0;
    for (const v of b.kf.vehs) { const i = a.kf.resp.pos.length; void i; }
    const ap = a.kf.resp.pos, bp = b.kf.vehs.map((v) => [v.x, v.z]);
    for (const p of bp) worst = Math.max(worst, Math.min(...ap.map((q) => Math.hypot(p[0] - q[0], p[1] - q[1]))));
    expect(worst < 25, `  where the first player's game has them (worst ${worst.toFixed(1)} m apart)`, { ap, bp });
  }
  // the guards fire at the second player too: right by a living guard on open ground (in reach, in sight)
  {
    const g = a.kf.peds.find((p) => !p.dead && (p.id === "court-b" || p.id === "court-a")) || a.kf.peds.find((p) => !p.dead && p.id === "docks") || beach;
    await B.cmd({ cmd: "put", at: { x: g.x + 1.5, z: g.z } });
  }
  await B.cmd({ cmd: "reset" });
  b = await until(B, (x) => x.stats.hitsIn > 0, 20);
  a = await A.info();
  expect(b.stats.hitsIn > 0 && a.stats.hits > 0, `  the guards and the boats fire at the second player too: ${b.stats.hitsIn} hits landed in their game`, { hitsIn: b.stats.hitsIn, hits: a.stats.hits });
  await B.cmd({ cmd: "put", at: sea2 });
  await sleep(0.6);

  // the first player sails off: the second takes the island over
  const before = await A.info();
  await A.cmd({ cmd: "put", at: away });
  b = await until(B, (x) => x.kf.role === "own" && x.kf.own, 5);
  expect(b.kf.role === "own" && b.kf.own, "the first player sails off: the second player's game takes the island over", b.kf.role);
  {
    let worst = 0, n = 0;
    for (const p of b.kf.peds) { if (p.dead) continue; const q = before.kf.peds.find((x) => x.id === p.id); if (!q || q.dead) continue; n++; worst = Math.max(worst, dist(p, q)); }
    const deadBefore = before.kf.peds.filter((p) => p.dead).map((p) => p.id).sort().join(), deadNow = b.kf.peds.filter((p) => p.dead).map((p) => p.id).sort().join();
    expect(b.kf.living === before.kf.living && n === before.kf.living && deadNow === deadBefore, `  the same guards, the dead still dead (${b.kf.living} living)`, { before: before.kf.living, now: b.kf.living, deadBefore, deadNow });
    expect(worst < 6, `  each where it stood (worst ${worst.toFixed(1)} m from where the first player's game last had it), not back at its post`, worst);
    expect(b.kf.alarmed && b.kf.resp.on && b.kf.resp.boats === before.kf.resp.boats && b.kf.resp.heli === before.kf.resp.heli, "  the alarm still on, the same boats and helicopter", { b: b.kf.resp, a: before.kf.resp });
    let far = 0;
    for (const p of b.kf.resp.pos) far = Math.max(far, Math.min(...before.kf.resp.pos.map((q) => Math.hypot(p[0] - q[0], p[1] - q[1]))));
    expect(far < 45, `  the boats and the helicopter carry on from where they were (worst ${far.toFixed(0)} m), not from the docks`, far);
  }
  await B.cmd({ cmd: "reset" });
  await sleep(2);
  [a, b] = await both();
  expect(!a.kf.own && a.kf.rigs.length === 0 && a.squads === 0 && a.isleResp === 0, "  the first player's game has nothing of it left (no guards, no boats, no helicopter): nothing doubled", { own: a.kf.own, squads: a.squads, resp: a.isleResp });
  expect(b.stats.sent === 0, "  nobody near the new owner: nothing sent", b.stats.sent);
  // the first player comes back (they see the second's), then the second leaves the world: back to the first
  await A.cmd({ cmd: "put", at: sea });
  a = await until(A, (x) => x.kf.rigs.length === b.kf.living + (b.kf.peds.filter((p) => p.dead).length ? 1 : 0) || x.kf.rigs.length >= b.kf.living, 8);
  expect(a.kf.role === "view" && !a.kf.own && a.kf.rigs.length >= b.kf.living, "the first player back: now they see the second player's guards", { role: a.kf.role, rigs: a.kf.rigs.length });
  const beforeLeave = await B.info();
  await B.cmd({ cmd: "leave" });
  a = await until(A, (x) => x.kf.role === "solo" && x.kf.own, 6);
  expect(a.kf.own && a.kf.living === beforeLeave.kf.living && a.kf.alarmed, `the second player leaves the world: the first takes it over (${a.kf.living} living, the alarm still on)`, { role: a.kf.role, living: a.kf.living, was: beforeLeave.kf.living });
  await A.cmd({ cmd: "put", at: { x: KC.x - 900, z: KC.z - 900, y: -3.4, swim: true } });
  await B.cmd({ cmd: "join" });
  for (let i = 0; i < 40; i++) { const [x, y] = await both(); if (x.peers === 1 && y.peers === 1) break; await sleep(0.25); }
  await sleep(14);   // (the boats give up on the first player, far off)

  // ======================================================================== an owned guarded home
  const HOUSE = "house-orchard";
  const spr = await A.cmd({ cmd: "spots", house: HOUSE }), sp = spr.spots;
  if (!sp) throw new Error("spots: " + JSON.stringify(spr).slice(0, 600));
  const road2 = { x: sp.road.x + 1.5, z: sp.road.z };
  await Promise.all([A.cmd({ cmd: "home", house: HOUSE, owner: "Owner_Zed" }), B.cmd({ cmd: "home", house: HOUSE, owner: "Owner_Zed" })]);
  await B.cmd({ cmd: "put", at: sp.far });
  await A.cmd({ cmd: "put", at: sp.road });
  a = await until(A, (x) => x.house.peds.length === 2, 6);
  await Promise.all([A.cmd({ cmd: "reset" }), B.cmd({ cmd: "reset" })]);
  await sleep(1.5);
  [a, b] = await both();
  expect(a.house.cur === HOUSE && a.house.role === "own" && a.house.peds.length === 2 && a.house.total === 4, "Orchard Lane house (someone else's), the first player out front: their game runs its guards (two at the door)", a.house);
  expect(a.stats.sent === 0 && b.house.role === "off", "  nobody else near: nothing sent", a.stats.sent);
  await B.cmd({ cmd: "put", at: road2 });
  b = await until(B, (x) => x.house.rigs.length === 2, 6);
  [a, b] = await both();
  expect(b.house.role === "view" && b.house.rigs.length === 2 && b.house.peds.length === 0 && b.squads === 0, "the second player out front too: they see the same two door guards (none of their own)", b.house);
  {
    let worst = 0; for (const r of b.house.rigs) { const p = a.house.peds.find((q) => q.idx === r.idx); worst = Math.max(worst, p ? dist(p, r) : 99); }
    expect(worst < 1, `  where the first player's game has them (worst ${worst.toFixed(2)} m)`, worst);
  }
  // the second player on the lawn: warned on their screen, then shot at; the first (on the road) left alone
  await B.cmd({ cmd: "put", at: sp.lawn });
  b = await until(B, (x) => x.house.view && x.house.view.warned, 4);
  a = await A.info();
  expect(b.house.view && b.house.view.warned && !b.house.hostile, "  the second player on the lawn: \"PRIVATE PROPERTY · LEAVE NOW\" on their screen (the first player's game warned them)", b.house.view);
  expect(!a.house.warned && !a.house.hostile, "  the first player, on the road, isn't warned", a.house);
  await B.cmd({ cmd: "reset" });
  b = await until(B, (x) => x.house.hostile && x.stats.hitsIn > 0, 20);
  a = await A.info();
  expect(b.house.hostile && a.house.hostile && a.house.peds.every((p) => p.hostile), "  past the 5 s: the guards open fire on them (both games agree)", { a: a.house.hostile, b: b.house.hostile });
  expect(b.stats.hitsIn > 0, `  and hit them in their own game (${b.stats.hitsIn} hits)`, b.stats.hitsIn);
  const door = a.house.peds[0];
  await B.cmd({ cmd: "shoot", idx: door.idx, dmg: 1000 });
  a = await until(A, (x) => x.house.alive === 3, 3);
  b = await until(B, (x) => x.house.rigs.some((q) => q.idx === door.idx && q.down), 2);
  expect(a.house.alive === 3 && a.house.peds.find((p) => p.id === door.id)?.dead, "  the second player's shot kills a door guard in the first player's game", a.house);
  expect(b.house.rigs.some((q) => q.idx === door.idx && q.down), "  and it's down on the second player's screen", b.house.rigs);
  await B.cmd({ cmd: "put", at: road2 });
  // the home's owner runs it: the second player is the owner now (their directory says so; the first's names them)
  await Promise.all([A.cmd({ cmd: "home", house: HOUSE, owner: "GN_Bravo" }), B.cmd({ cmd: "home", house: HOUSE, owner: "GN_Bravo", mine: true })]);
  b = await until(B, (x) => x.house.role === "own" && x.house.peds.length > 0, 6);
  a = await until(A, (x) => x.house.role === "view" && x.house.peds.length === 0, 4);
  expect(b.house.role === "own" && a.house.role === "view", "the home's owner near: it's handed to them, the other player sees theirs", { a: a.house.role, b: b.house.role });
  expect(b.house.alive === 3 && b.house.peds.filter((p) => !p.dead).length === 1 && a.squads === 0, "  the same guards: the dead door guard still dead, none doubled", { alive: b.house.alive, peds: b.house.peds, squadsA: a.squads });
  // the owner leaves: back to the first player
  await B.cmd({ cmd: "put", at: sp.far });
  a = await until(A, (x) => x.house.role === "own" && x.house.peds.length > 0, 6);
  expect(a.house.role === "own" && a.house.alive === 3, "  the owner leaves: back to the first player, still 3 of 4", a.house);
  console.log(`     frame cost: viewing (drawing another player's guards) ${b.cost.draw.toFixed(1)} µs a frame`);
} catch (e) {
  fail("the check broke: " + (e.stack || e));
}
clearTimeout(bail);
await Promise.all([A.cmd({ cmd: "quit" }), B.cmd({ cmd: "quit" })].map((p) => Promise.race([p, sleep(3)])));
A.kill(); B.kill();
wss.close(); srv.close();
console.log(bad ? `\ncheck:guardsnet FAILED (${bad})` : "\ncheck:guardsnet PASS");
process.exit(bad ? 1 : 0);

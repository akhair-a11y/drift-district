// check:callcar (online plan 35.4): call your car, headless.
//  server (worker/vehicles.js Vehicles.call through worker/world.js, a fake clock): the car out answers the call (same
//    trip); with none out the one you drove last comes out (one car out); a chosen car (the garage's "Call it") comes and
//    the one out goes home; destroyed and impounded cars can't come; someone else's car can't; one call a minute
//    (cooldown kept on the server); signed out: refused.
//  client (the real game, stepped frame by frame): Shift+K on foot calls the car: it appears 150-300 m away on a road,
//    out of the camera's view and away from other players, drives itself along the roads with its own physics (never
//    far off a road), parks at the kerb beside you with hazards flashing, a blip while it comes; it's your car (plates,
//    colour); a second press within 60 s makes no call (the client's cooldown) and the server refuses one that skips
//    it; standing in a field it parks at the nearest road point and the blip stays; beside it: "right here", no call;
//    a guest's press makes no call; plain K is still the knife and Shift+K doesn't draw it.
// Exit code 1 on any failure.   npm run check:callcar
import { makeWorld } from "./worker-harness.mjs";
import { CALL_COOLDOWN_MS } from "../worker/vehicles.js";

let fails = 0;
const fail = (m) => { fails++; console.log("FAIL " + m); };
const ok = (m) => console.log("ok   " + m);
const expect = (c, m, info) => (c ? ok(m) : fail(m + (info !== undefined ? ": " + JSON.stringify(info) : "")));
const R = (x) => Math.round(x);

// ---------- server ----------
const W = await makeWorld();
const WL = W.world.wallet;
const sign = async (n) => { const r = await W.call("/api/signup", { name: n, password: "long enough 1" }); r.id = W.sql.exec("SELECT id FROM users WHERE name = ?", n).toArray()[0].id; return r; };
const A = await sign("Caller_A"), B = await sign("Caller_B");
let n = 0;
const carOf = (model, extra = {}) => ({ key: "call" + String(++n).padStart(6, "0"), model, col: 0x7722cc, mods: { engine: 2 }, damage: 3, wanted: 0, flags: { street: true }, ...extra });
const api = (u, path, body = {}) => W.call(path, { token: u.token, ...body });
const row = (id) => ({ ...W.db.prepare("SELECT state, trip FROM vehicles WHERE id = ?").get(id) });
WL.change(A.id, 500000, "prize", "chk:fundA");
let r = await api(A, "/api/car/call");
expect(!r.ok && r.code === "none", "no car yet: \"register one at Clean Plates\"", r);
const tick = () => { W.clock.t += CALL_COOLDOWN_MS + 1000; };
r = await api(A, "/api/car/register", { car: carOf("sedan") });
const sedan = r.id;
tick();
r = await api(A, "/api/car/call");
expect(r.ok && r.called && r.already && r.car.id === sedan && r.car.trip === 1 && r.car.plate === "CALLER" && r.car.look.col === 0x7722cc, "the car out answers the call: same trip, its plates and colour", r);
r = await api(A, "/api/car/call");
expect(!r.ok && r.code === "cooldown" && r.wait >= 59 && r.wait <= 60, "a second call straight away: refused by the server (60 s)", r);
W.clock.t += 30000;
r = await api(A, "/api/car/call");
expect(!r.ok && r.code === "cooldown" && r.wait <= 31, "30 s later: still refused", r);
W.clock.t += 31000;
await api(A, "/api/car/event", { id: sedan, trip: 1, kind: "home" });
r = await api(A, "/api/car/call");
expect(r.ok && !r.already && r.car.id === sedan && r.car.trip === 2 && row(sedan).state === "out", "60 s later, the car at home: it comes out (trip 2)", r);
await api(A, "/api/home/buy", { id: "apt-ridge-1" });
r = await api(A, "/api/car/register", { car: carOf("muscle") });
const muscle = r.id;
tick();
r = await api(A, "/api/car/call", { id: sedan });
expect(r.ok && r.car.id === sedan && r.sentHome.includes(muscle) && row(muscle).state === "home" && row(sedan).state === "out", "\"Call it\" on the sedan: it comes, the muscle car goes home (one out)", r);
tick();
await api(A, "/api/car/event", { id: sedan, trip: row(sedan).trip, kind: "destroyed" });
r = await api(A, "/api/car/call", { id: sedan });
expect(!r.ok && r.code === "wrecked" && /insurance/.test(r.error), "a destroyed car can't come (claim first)", r);
tick();
r = await api(A, "/api/car/call");
expect(r.ok && r.car.id === muscle, "with the sedan wrecked, the call brings the muscle car", r);
tick();
await api(A, "/api/car/event", { id: muscle, trip: row(muscle).trip, kind: "arrested" });
r = await api(A, "/api/car/call", { id: muscle });
expect(!r.ok && r.code === "impound", "an impounded car can't come", r);
tick();
r = await api(A, "/api/car/call");
expect(!r.ok && (r.code === "wrecked" || r.code === "impound"), "nothing that can come: refused with the reason", r);
await api(A, "/api/car/claim", { id: sedan });
tick();
r = await api(B, "/api/car/call", { id: sedan });
expect(!r.ok && r.code === "car", "someone else's car: refused", r);
r = await W.call("/api/car/call", {});
expect(!r.ok, "signed out: refused", r);
r = await api(A, "/api/car/call", { id: sedan });
expect(r.ok, "after the claim the sedan comes again", r);

// ---------- client ----------
const { bootGame } = await import("./headless.mjs");
const m = await bootGame();
const OC = await import("../src/game/owned-cars.js");
const RG = await import("../src/game/car-register.js");
const CC = await import("../src/game/call-car.js");
const ACC = await import("../src/game/account.js");
const ECO = await import("../src/game/economy.js");
const RN = await import("../src/game/road-net.js");
const RS = await import("../src/game/road-surface.js");
const GPS = await import("../src/game/gps.js");
const KN = await import("../src/game/knife.js");
const GR = await import("../src/game/grenades.js");
const { ui } = await import("../src/game/ctx.js");
const S06 = await import("../src/game/06-skids-input.js");
ui.menuCtl.current = { isOpen: false, open() {}, close() {} };
const V = m["04"], P = m["05"], T = m["07"], LAW = m["11"];
const settle = async (k = 3) => { for (let i = 0; i < k; i++) await new Promise((res) => setTimeout(res, 15)); };
const D = await sign("Caller_D");
WL.change(D.id, 300000, "prize", "chk:fundD");
const paths = [];
const worldFetch = async (path, init) => { paths.push(path); return W.world.fetch(new Request("https://dd.test" + path, init)); };
let clientNow = 2_000_000_000_000;
const store = { v: null, getItem() { return this.v; }, setItem(k, v) { this.v = v; }, removeItem() { this.v = null; } };
ACC.configure({ storage: store, fetch: worldFetch });
RG.configureRegister({ fetch: worldFetch });
OC.configureOwned({ fetch: worldFetch, now: () => clientNow, beacon: () => false });
ECO.configureEconomy({ fetch: worldFetch });
const dt = 1 / 60;
let time = 0;
const step = () => { m["35"].step(dt, (time += dt)); clientNow += dt * 1000; W.clock.t += dt * 1000; };
const callCalls = () => paths.filter((p) => p === "/api/car/call").length;
const press = (shift = true, code = "KeyK") => {
  const ev = { code, key: "k", shiftKey: shift, repeat: false, target: { tagName: "CANVAS" }, stopped: false, prevented: false,
    stopImmediatePropagation() { this.stopped = true; }, stopPropagation() { this.stopped = true; }, preventDefault() { this.prevented = true; } };
  const used = CC.callKeyDown(ev);
  if (!ev.stopped) m["33"].onKeyDown(ev);   // the window's own listener runs only if the capture one let it through
  return ev;
};
// stand on foot at (x, z) facing (fx, fz), the camera behind
const stand = (x, z, h = 0) => {
  P.session.mode = "foot"; V.set_car(V.ownCar);
  P.player.pos.set(x, RS.roadY(x, z), z); P.player.vel && P.player.vel.set(0, 0, 0); P.player.heading = h;
  for (let i = 0; i < 20; i++) step();
};
for (let i = 0; i < 20; i++) step();

// a guest: nothing, no call
ACC.playAsGuest();
let c0 = callCalls();
press(); await settle();
expect(callCalls() === c0 && /SIGN IN/.test(CC.callSt.lastMsg), "a guest presses Shift+K: \"sign in to own cars\", no API call", CC.callSt.lastMsg);

// knife: plain K still draws it; Shift+K doesn't
P.session.mode = "foot";
const TB = GR.nadeState(); TB.belt = true; TB.n = 1;
KN.kact.ph = "none";
let ev = press(false);
expect(!ev.stopped && KN.kact.ph !== "none", "plain K still draws the knife (the call key leaves it alone)", KN.kact.ph);
for (let i = 0; i < 120; i++) step();
KN.kact.ph = "none"; KN.kact.hand = "";

// sign in, register a car at Clean Plates
store.v = JSON.stringify({ token: D.token, name: "Caller_D" });
await ACC.loadSession();
await settle(4);
const typeOf = (name) => T.TTYPES.find((t) => t.name === name);
const shop = RG.SHOPS.find((s) => s.kind === "plates");
LAW.law.stars = 0;
const s1 = V.buildFromTraffic(typeOf("sedan"), 0x3355dd); s1.origin = "street";
s1.pos.set(shop.x, shop.y || 0, shop.z); s1.vel.set(0, 0, 0); s1.group.position.copy(s1.pos); V.set_car(s1); P.session.mode = "drive";
RG.regKey(); await settle(4);
expect(OC.own.out && OC.own.out.v === s1 && s1.plate === "CALLER", "registered a sedan at Clean Plates: it's the car out", OC.own.last);

// a road spot far from the shop to stand on (the kerb side of a long straight road with traffic)
const far = [];
for (const E of RN.NET.edges) {
  if (E.noTraffic || E.len < 50) continue;
  const p = RN.pointAt(E, E.len / 2);
  const d = Math.hypot(p.x - shop.x, p.z - shop.z);
  if (d > 450 && d < 900 && !RS.wetStep(p.x, p.z)) far.push({ E, p });
}
far.sort((a, b) => Math.hypot(a.p.x, a.p.z) - Math.hypot(b.p.x, b.p.z));
expect(far.length > 0, "found roads 450-900 m from the shop to stand by", far.length);

async function callAndDrive(label, spot, opts = {}) {
  stand(spot.x, spot.z, spot.h || 0);
  const calls = callCalls();
  ev = press(true);
  expect(ev.stopped && KN.kact.ph === "none", `${label}: Shift+K is taken by the call (no knife)`, KN.kact.ph);
  await settle(4);
  const v = OC.own.out && OC.own.out.v;
  expect(callCalls() === calls + 1 && CC.callSt.on && v && V.vehicles.includes(v), `${label}: one call; the car is on its way`, [CC.callSt.lastMsg, OC.own.last]);
  if (!v || !CC.callSt.on) return null;
  const sd = Math.hypot(v.pos.x - P.player.pos.x, v.pos.z - P.player.pos.z);
  const q0 = RN.nearestRoad(v.pos.x, v.pos.z, 30);
  if (!opts.from) {
    expect(sd >= 150 && sd <= 300 && !CC.callSt.spawnSeen && !CC.inSight(v.pos.x, v.pos.z) && q0 && q0.d < 4 && !RS.wetStep(v.pos.x, v.pos.z),
      `${label}: it appears ${R(sd)} m away on a road, out of the camera's view`, [R(sd), CC.callSt.spawnSeen, q0 && q0.d]);
  }
  expect(v.plate === "CALLER" && v.col === 0x3355dd && v.type.name === "sedan" && v.ownedId === OC.own.out.id, `${label}: it's your sedan (plates CALLER, its colour)`, [v.plate, v.col]);
  expect(CC.callGpsPlaces().length === 1 && GPS.mapPlaces().some((p) => p.id === "callcar" && p.use === "car"), `${label}: "YOUR CAR" on the map while it comes`, CC.callGpsPlaces().map((p) => p.name));
  let worst = 0, frames = 0, seenPop = 0;
  const t0 = time;
  let path = 0, last = { x: v.pos.x, z: v.pos.z };
  if (opts.during) await opts.during(v);
  while (CC.callSt.on && CC.callSt.phase === "drive" && time - t0 < 150) {
    step(); frames++;
    if (process.env.CALLDBG && frames % 120 === 0) { const C = CC.callSt; console.log("dbg", R(time - t0), "pos", R(v.pos.x), R(v.pos.z), "k", C.k, "/", C.path.length, "left", R(C.cum[C.cum.length - 1] - C.cum[C.k]), "sp", v.vel.length().toFixed(1), "in", JSON.stringify(v.motorInput), "tries", C.tries, "skips", C.skips, "player", R(P.player.pos.x), R(P.player.pos.z), "park", R(C.park.x), R(C.park.z), "why", JSON.stringify(CC.gapWhy)); }
    if (frames % 15 === 0) {
      const q = RN.nearestRoad(v.pos.x, v.pos.z, 40), E = q && RN.NET.edges[q.e];
      const off = q ? q.d - ((E && E.w) || 8) / 2 : 40;
      if (Math.hypot(v.pos.x - P.player.pos.x, v.pos.z - P.player.pos.z) > 12) worst = Math.max(worst, off);
      path += Math.hypot(v.pos.x - last.x, v.pos.z - last.z); last = { x: v.pos.x, z: v.pos.z };
    }
  }
  const took = time - t0;
  const pd = Math.hypot(v.pos.x - P.player.pos.x, v.pos.z - P.player.pos.z);
  return { v, took, pd, worst, path, skips: CC.callSt.skips, sd };
}

// 1) called from far away: it comes out of sight and drives over
const spot1 = far[0];
const tq = RN.nearestRoad(spot1.p.x, spot1.p.z, 10), tE = RN.NET.edges[tq.e];
const tp = RN.pointAt(tE, tq.s);
const kerb = { x: tp.x - tp.tz * ((tE.w || 8) / 2 + 1.2), z: tp.z + tp.tx * ((tE.w || 8) / 2 + 1.2), h: Math.atan2(tp.tx, tp.tz) };   // on the pavement, looking along the road
// while it comes: a second press within 60 s makes no call; one that skips the browser's wait is refused by the server
const during = async (v) => {
  for (let i = 0; i < 60; i++) step();
  P.player.pos.x += 40;   // (walked off a little: not "right here")
  let c = callCalls();
  press(); await settle();
  expect(callCalls() === c && /AGAIN IN \d+ S/.test(CC.callSt.lastMsg), "a second press within 60 s: \"call again in N s\", no API call", CC.callSt.lastMsg);
  CC.callSt.cdUntil = 0;   // a modified browser skips its own wait
  press(); await settle(4);
  expect(callCalls() === c + 1 && OC.own.last && OC.own.last.code === "cooldown", "a call that skips the browser's wait: the server refuses it (cooldown)", OC.own.last);
  expect(CC.callSt.on && CC.callSt.v === v && CC.callSt.phase === "drive", "and the car keeps coming");
  P.player.pos.x -= 40;
};
let res = await callAndDrive("far away", kerb, { during });
if (res) {
  expect(CC.callSt.phase === "parked" && res.took < 120, `it arrives in ${res.took.toFixed(1)} s (path ${R(res.path)} m${res.skips ? ", " + res.skips + " skip(s)" : ""})`, [CC.callSt.phase, res.took]);
  expect(res.worst < 2.5, `it drives on the roads the whole way (worst ${res.worst.toFixed(1)} m past a road's edge)`, res.worst);
  expect(res.pd < 9, `it parks beside you (${res.pd.toFixed(1)} m)`, res.pd);
  expect(CC.hazardsOn() && res.v.motorInput == null, "parked: hazards flashing, no autopilot left on it", [CC.hazardsOn(), !!res.v.motorInput]);
  expect(CC.callGpsPlaces().length === 0, "the map blip goes once it's here");
  // the driver's seat is yours again
  expect(V.vehicles.includes(res.v) && !res.v.wreck, "it's there to get in");
}
W.clock.t += CALL_COOLDOWN_MS + 1000; clientNow += CALL_COOLDOWN_MS + 1000; CC.callSt.cdUntil = 0;
// 3) right beside it: "right here", no call
const vHere = OC.own.out.v;
stand(vHere.pos.x + 4, vHere.pos.z + 1);
let c0b = callCalls();
press(); await settle();
expect(callCalls() === c0b && /RIGHT HERE/.test(CC.callSt.lastMsg), "standing beside it: \"right here\", no call", CC.callSt.lastMsg);
// 4) a field: no road within 25 m, it parks at the nearest road point
let field = null;
for (let x = -700; x <= 700 && !field; x += 23) for (let z = -700; z <= 700 && !field; z += 23) {
  if (RN.nearestRoad(x, z, 32) || !RN.nearestRoad(x, z, 70) || RS.wetStep(x, z)) continue;
  if (Math.hypot(x - vHere.pos.x, z - vHere.pos.z) < 350) continue;
  field = { x, z };
}
expect(!!field, "found a field 32-70 m from the nearest road", field);
if (field) {
  W.clock.t += CALL_COOLDOWN_MS + 1000; clientNow += CALL_COOLDOWN_MS + 1000;
  const fq = RN.nearestRoad(field.x, field.z, 800);
  res = await callAndDrive("in a field", field);
  if (res) {
    const pk = Math.hypot(res.v.pos.x - fq.x, res.v.pos.z - fq.z);
    expect(CC.callSt.phase === "parked" && CC.callSt.field && pk < 7, `in a field: it parks at the nearest road point (${pk.toFixed(1)} m from it, ${R(res.pd)} m from you)`, [CC.callSt.phase, pk]);
    expect(res.worst < 2.5, `in a field: it drove on the roads (worst ${res.worst.toFixed(1)} m past an edge)`, res.worst);
    expect(CC.callGpsPlaces().length === 1, "in a field: the blip stays on it until you get there");
    stand(res.v.pos.x + 3, res.v.pos.z);
    for (let i = 0; i < 60 * 31; i++) step();
    expect(!CC.callSt.on, "you walk up to it: the blip and hazards end");
  }
}
// 5) called from the garage while home: it comes out (the trip moves on) and comes to you
W.clock.t += CALL_COOLDOWN_MS + 1000; clientNow += CALL_COOLDOWN_MS + 1000;
const out = OC.own.out;
await OC.ping(true);
P.session.mode = "foot";
await ACC.signOut(); await settle(3);
const D2 = await W.call("/api/signin", { name: "Caller_D", password: "long enough 1" });
store.v = JSON.stringify({ token: D2.token, name: "Caller_D" });
await ACC.loadSession(); await settle(5);
expect(!OC.own.out && W.db.prepare("SELECT state FROM vehicles WHERE id = ?").get(out.id).state === "home", "signed out and in: the sedan is in its garage");
const spot2 = far[Math.min(far.length - 1, 3)];
const kerbOf = (p) => { const q = RN.nearestRoad(p.x, p.z, 10), E = RN.NET.edges[q.e], t = RN.pointAt(E, q.s), o = (E.w || 8) / 2 + 1.2; return { x: t.x - t.tz * o, z: t.z + t.tx * o, h: Math.atan2(t.tx, t.tz) }; };
res = await callAndDrive("from the garage", kerbOf(spot2.p));
if (res) expect(CC.callSt.phase === "parked" && res.pd < 9, `from the garage: it comes out and parks beside you (${res.took.toFixed(1)} s, ${res.pd.toFixed(1)} m)`, [CC.callSt.phase, res.pd]);
// 6) frame time: the drive is cheap
{
  W.clock.t += CALL_COOLDOWN_MS + 1000; clientNow += CALL_COOLDOWN_MS + 1000;
  stand(kerb.x, kerb.z, kerb.h);
  press(true); await settle(4);
  expect(CC.callSt.on && CC.callSt.phase === "drive", "called once more from the first spot", CC.callSt.lastMsg);
  const t1 = performance.now();
  for (let i = 0; i < 400 && CC.callSt.on; i++) CC.stepCallCar(dt);
  const per = (performance.now() - t1) / 400;
  expect(per < 0.2, `the drive costs ${per.toFixed(3)} ms a frame`, per);
  const T0 = CC.callTarget(P.player.pos.x, P.player.pos.z), t2 = performance.now();
  let got = 0;
  for (let i = 0; i < 3; i++) if (CC.spawnPlan(T0)) got++;
  const pick = (performance.now() - t2) / 3;
  expect(got === 3 && pick < 150, `picking where it appears takes ${pick.toFixed(1)} ms (once per call)`, [got, pick]);
}
// a guest again: no calls
ACC.playAsGuest();
step();
c0 = callCalls();
press(); await settle();
expect(callCalls() === c0 && !CC.callSt.on, "a guest again: no call, the call ends");

console.log(fails ? `${fails} failure(s)` : "call-car checks passed");
process.exit(fails ? 1 : 0);

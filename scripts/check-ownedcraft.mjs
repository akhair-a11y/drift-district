// check:ownedcraft (online plan 35.6, from co-op R66): boats and helicopters you own, headless.
//  server (worker/vehicles.js through worker/world.js, real wallets, a fake clock): the values and fees
//    (craft-values.js: 15%, min $1,000; insurance as cars); registering one of the public boats or helicopters makes
//    it yours and out (the shared marina / helipad, no plates, no garage slot, cars untouched); one of each kind out
//    beside your car; sign out and in: home; take out at the desk; call (cooldown per kind, the one out stays the same
//    trip); destroyed -> the claim; busted -> back to the berth (no impound); abandoned; refusals: not enough money
//    (nothing charged), too many (3 each), the Coast Patrol launch, a boat that isn't a public one, wanted, damaged,
//    the same take twice; car routes refuse a boat / helicopter id; signed out 401.
//  client (the real game): a guest sees no desk prompt and makes no call; the desks stand on dry, level, open ground
//    beside a berth / pad with room; register a Sea Viper at the marina and a helicopter at the helipad desk (you step
//    out, the public one goes back, yours waits at the berth / pad, drivable); sign out and in; take out from the
//    desk's list; call the boat to another dock and the helicopter to another helipad (out of sight, moved not
//    doubled, cooldown with no call); destroyed -> the claim at the desk refreshes the money HUD; not enough money;
//    your car and your boat out together; frame cost.
// Exit code 1 on any failure.   npm run check:ownedcraft
import { makeWorld } from "./worker-harness.mjs";
import { craftValue, CRAFT_MAX } from "../src/game/craft-values.js";
import { insuranceFee, OFF_MS, ABANDON_MS } from "../worker/vehicles.js";

let fails = 0;
const fail = (m) => { fails++; console.log("FAIL " + m); };
const ok = (m) => console.log("ok   " + m);
const expect = (c, m, info) => (c ? ok(m) : fail(m + (info !== undefined ? ": " + JSON.stringify(info) : "")));

// ---------- values ----------
const fee = (m) => craftValue(m).fee;
expect(fee("boat:motor") === 6750 && fee("boat:speed") === 18000 && fee("boat:cruiser") === 36000 && fee("heli") === 45000, "fees: 15% of the value (Bayrunner $6,750, Sea Viper $18,000, Harbor Queen $36,000, helicopter $45,000)");
expect(!craftValue("boat:patrol") && !craftValue("sedan") && !craftValue("toString"), "the Coast Patrol launch, cars and junk have no craft value");
expect(insuranceFee(craftValue("boat:motor").value) === 900 && insuranceFee(craftValue("heli").value) === 5000, "insurance as cars: $900 (Bayrunner), $5,000 (helicopter)");

// ---------- server ----------
const W = await makeWorld();
const WL = W.world.wallet;
const sign = async (n) => { const r = await W.call("/api/signup", { name: n, password: "long enough 1" }); r.id = W.sql.exec("SELECT id FROM users WHERE name = ?", n).toArray()[0].id; r.name = n; return r; };
const A = await sign("Craft_A"), B = await sign("Craft_B");
const total = (u) => { const b = WL.balance(u.id); return b.cash + b.bank; };
let n = 0;
const craftOf = (model, extra = {}) => ({ key: (model === "heli" ? "h" : "b") + String(++n).padStart(8, "0"), model, col: 0xc8202a, damage: 4, wanted: 0, flags: { public: true }, ...extra });
const carOf = (model) => ({ key: "car" + String(++n).padStart(6, "0"), model, col: 0x22aa55, mods: {}, damage: 5, wanted: 0, flags: { street: true } });
const api = (u, path, body = {}) => W.call(path, { token: u.token, ...body });
const list = (u) => api(u, "/api/cars");
const row = (id) => { const x = W.db.prepare("SELECT status, state, due, trip, home, model, plate FROM vehicles WHERE id = ?").get(id); return x ? { ...x } : null; };
const ledger = (u) => W.db.prepare("SELECT reason, source, amount FROM ledger WHERE user_id = ? ORDER BY id").all(u.id);
WL.change(A.id, 900000, "prize", "chk:fundA");

let r = await api(A, "/api/car/register", { car: carOf("sedan") });
const sedan = r.id;
expect(r.ok && r.home === "motel", "Craft_A registers a sedan (the motel slot)", r);
let before = total(A);
r = await api(A, "/api/craft/register", { craft: craftOf("boat:speed") });
const boat1 = r.id;
expect(r.ok && r.fee === 18000 && total(A) === before - 18000 && r.trip === 1 && r.home === "marina" && r.kind === "boat" && r.car && r.car.model === "boat:speed", "a Sea Viper registered at the marina: $18,000, it's yours and out (trip 1)", r);
expect(ledger(A).some((x) => x.reason === "registration" && x.amount === -18000 && x.source.startsWith("reg:b")), "a ledger row, reason registration");
expect(row(sedan).state === "out" && !(r.sentHome || []).length, "your car stays out beside the boat (one of each kind)", row(sedan));
r = await api(A, "/api/craft/register", { craft: craftOf("heli") });
const heli1 = r.id;
expect(r.ok && r.fee === 45000 && r.home === "helipad" && row(heli1).state === "out" && row(boat1).state === "out" && row(sedan).state === "out", "a helicopter registered at the helipad: $45,000; car, boat and helicopter all out", r);
let L = await list(A);
expect(L.cars.length === 1 && L.cars[0].id === sedan && L.slots.used === 1 && L.craft.length === 2 && L.craftMax === CRAFT_MAX, "the garage list keeps to cars (slots untouched); the boat and helicopter are listed as craft", { cars: L.cars.map((c) => c.id), slots: L.slots, craft: L.craft });
expect(L.craft.every((c) => c.plate === undefined && row(c.id).plate === null) && L.craft.find((c) => c.id === boat1).name === "Sea Viper", "no plates; names from the catalogue", L.craft);
// refusals
before = total(A);
for (const [c, code, what] of [
  [craftOf("boat:patrol"), "flag", "the Coast Patrol launch"], [craftOf("boat:speed", { flags: {} }), "flag", "a boat that isn't one of the public ones"],
  [craftOf("boat:motor", { model: "boat:yacht" }), "flag", "an unknown model"], [craftOf("heli", { wanted: 2 }), "wanted", "while wanted"],
  [craftOf("heli", { damage: 60 }), "damage", "60% damaged"], [craftOf("heli", { flags: { public: true, cheatSpawned: true } }), "flag", "cheat-spawned"],
  [craftOf("heli", { flags: { public: true, stolenWithCheats: true } }), "flag", "taken with cheats on"], [craftOf("boat:motor", { flags: { public: true, minigame: true } }), "flag", "a minigame's"],
  [craftOf("boat:motor", { key: "x" }), "car", "a bad key"],
]) { r = await api(A, "/api/craft/register", { craft: c }); expect(!r.ok && r.code === code, `refused: ${what}`, r); }
const dupe = craftOf("boat:motor");
r = await api(A, "/api/craft/register", { craft: dupe });
const boat2 = r.id;
expect(r.ok && (r.sentHome || []).includes(boat1) && row(boat1).state === "home" && row(boat2).state === "out" && row(heli1).state === "out", "a second boat out sends the first boat home (not the helicopter)", r);
r = await api(A, "/api/craft/register", { craft: dupe });
expect(!r.ok && r.code === "done", "the same take twice: refused", r);
r = await api(A, "/api/craft/register", { craft: craftOf("boat:cruiser") });
const boat3 = r.id;
expect(r.ok && r.count === 3, "a third boat (Harbor Queen)", r);
before = total(A);
r = await api(A, "/api/craft/register", { craft: craftOf("boat:motor") });
expect(!r.ok && r.code === "full" && total(A) === before, "a fourth boat: refused (3 at most), nothing charged", r);
const b0 = total(B);
r = await api(B, "/api/craft/register", { craft: craftOf("heli") });
expect(!r.ok && r.code === "money" && total(B) === b0 && !(await list(B)).craft.length, "not enough money: refused, nothing charged, nothing kept", r);
WL.change(B.id, 20000, "prize", "chk:fundB");
r = await api(B, "/api/craft/register", { craft: craftOf("boat:motor") });
expect(r.ok && r.fee === 6750, "Craft_B registers a Bayrunner ($6,750)", r);
const bBoat = r.id;
r = await api(B, "/api/car/register", { car: carOf("sedan") });
expect(r.ok && r.home === "motel", "a boat takes no garage slot: Craft_B still registers a car at the motel", r);
// car routes refuse craft ids
for (const [path, body, what] of [["/api/car/out", { id: boat2, at: "motel" }, "taking it out at a garage door"], ["/api/car/call", { id: boat2 }, "calling it as a car"],
  ["/api/car/sell", { id: boat2, trip: 1 }, "selling it back at Clean Plates"], ["/api/car/mods", { id: boat2, trip: 1, look: { col: 1, mods: {} } }, "a free paint job"]]) {
  r = await api(A, path, body); expect(!r.ok, `a boat on the car routes: refused (${what})`, r);
}
r = await api(A, "/api/buy", { kind: "mod", item: "engine:1", qty: 1, id: "craftmod1", car: { id: boat2, trip: 1 } });
expect(!r.ok && total(A) === before, "Ayan Autos work tagged with a boat: refused before any charge", r);
// sign out, sign in: home
await api(A, "/api/car/home");
L = await list(A);
expect(L.craft.every((c) => c.state === "home") && L.cars[0].state === "home", "signing out: every boat, helicopter and car goes home", L.craft.map((c) => c.state));
// take out at the desk
r = await api(A, "/api/craft/out", { id: boat1 });
expect(r.ok && r.car.trip === 2 && r.car.model === "boat:speed" && r.car.look.col === 0xc8202a && row(boat1).state === "out", "take the Sea Viper out at the marina (trip 2, its colour)", r);
r = await api(A, "/api/craft/out", { id: boat1 });
expect(!r.ok && r.code === "out", "already out: refused", r);
r = await api(B, "/api/craft/out", { id: boat1 });
expect(!r.ok && r.code === "car", "someone else's boat: refused", r);
r = await api(A, "/api/craft/out", { id: sedan });
expect(!r.ok && r.code === "car", "a car at the marina desk: refused", r);
// logged off without a word: home after 3 minutes
W.clock.t += OFF_MS + 1000;
expect(row(boat1).state === "out" && (await list(A)).craft.find((c) => c.id === boat1).state === "home", "no word for 3 minutes: the boat goes home", row(boat1));
// abandoned
r = await api(A, "/api/craft/out", { id: boat1 }); let trip = r.car.trip;
for (let i = 0; i < 9; i++) { W.clock.t += 60000; r = await api(A, "/api/car/ping", { id: boat1, trip, near: false }); }
expect(r.ok && !r.home, "9 minutes with nobody near: still out", r);
W.clock.t += 60000;
r = await api(A, "/api/car/ping", { id: boat1, trip, near: false });
expect(r.ok && r.home && r.why === "abandoned", "10 minutes with nobody near: back to the marina", r);
// calls: cooldown per kind
r = await api(A, "/api/craft/call", { kind: "boat" });
expect(r.ok && r.called && !r.already && r.car.id === boat1 && row(boat1).state === "out", "call your boat: the one used last comes out", r);
trip = r.car.trip;
r = await api(A, "/api/craft/call", { kind: "heli" });
expect(r.ok && r.car.id === heli1 && !r.already, "a helicopter call straight after: its own cooldown", r);
r = await api(A, "/api/craft/call", { kind: "boat" });
expect(!r.ok && r.code === "cooldown" && r.wait > 55, "a second boat call within a minute: refused", r);
W.clock.t += 61000;
r = await api(A, "/api/car/ping", { id: boat1, trip, near: true });
r = await api(A, "/api/craft/call", { kind: "boat" });
expect(r.ok && r.already && r.car.id === boat1 && r.car.trip === trip, "a minute later, with it out: the same boat, the same trip (it's moved)", r);
r = await api(A, "/api/craft/call", { kind: "car" });
expect(!r.ok && r.code === "bad", "an unknown kind: refused", r);
W.clock.t += 61000;
r = await api(A, "/api/craft/call", { kind: "boat", id: sedan });
expect(!r.ok && r.code === "car", "calling a car as a boat: refused", r);
r = await api(B, "/api/craft/call", { kind: "heli" });
expect(!r.ok && r.code === "none", "no helicopter of your own: refused", r);
// destroyed -> the claim
r = await api(A, "/api/car/event", { id: heli1, trip: (await list(A)).craft.find((c) => c.id === heli1).trip, kind: "destroyed" });
expect(r.ok && r.state === "wrecked" && r.due === 5000, "the helicopter destroyed: wrecked, a $5,000 claim due", r);
r = await api(A, "/api/craft/out", { id: heli1 });
expect(!r.ok && r.code === "wrecked", "a wrecked helicopter can't come out before the claim", r);
W.clock.t += 61000;
r = await api(A, "/api/craft/call", { kind: "heli" });
expect(!r.ok && r.code === "wrecked" && /insurance/.test(r.error), "nor be called", r);
before = total(A);
r = await api(A, "/api/car/claim", { id: heli1 });
expect(r.ok && r.paid === 5000 && total(A) === before - 5000 && row(heli1).state === "home", "the claim pays $5,000 and it's back at the helipad", r);
// busted with a boat out: back to the berth, no impound
trip = (await list(A)).craft.find((c) => c.id === boat1).trip;
r = await api(A, "/api/car/event", { id: boat1, trip, kind: "arrested" });
expect(r.ok && r.state === "home" && row(boat1).state === "home", "arrested with the boat out: it goes back to the marina (no impound)", r);
r = await W.raw("/api/craft/register", { token: "", craft: craftOf("heli") });
expect(r.status === 401, "signed out: 401", r.json);
r = await W.raw("/api/craft/call", { token: "", kind: "boat" });
expect(r.status === 401, "signed out call: 401", r.json);
void boat3; void bBoat; void ABANDON_MS;

// ---------- client ----------
const { bootGame } = await import("./headless.mjs");
const m = await bootGame();
const OC = await import("../src/game/owned-cars.js");
const OK = await import("../src/game/owned-craft.js");
const RG = await import("../src/game/car-register.js");
const ACC = await import("../src/game/account.js");
const ECO = await import("../src/game/economy.js");
const CL = await import("../src/game/01-city-layout.js");
const BT = await import("../src/game/boat.js");
const BD = await import("../src/game/boat-docks.js");
const CC = await import("../src/game/call-car.js");
const RS = await import("../src/game/road-surface.js");
const SW = await import("../src/game/swim.js");
const { terrainAt } = await import("../src/game/terrain.js");
const { landHeightAt } = await import("../src/game/02-city-build.js");
const { WATER_Y } = await import("../src/game/water.js");
const { NEWMAP } = await import("../src/game/map-mode.js");
const V = m["04"], P = m["05"], IN = m["06"], LAW = m["11"], LL = m["14"];
if (!NEWMAP) { console.log(fails ? `${fails} failure(s)` : "old map: no marina or helipad desks (server checks passed)"); process.exit(fails ? 1 : 0); }
const settle = async (k = 3) => { for (let i = 0; i < k; i++) await new Promise((res) => setTimeout(res, 15)); };
const D = await sign("Craft_D"), E = await sign("Craft_E");
WL.change(D.id, 400000, "prize", "chk:fundD");
const paths = [];
const worldFetch = async (path, init) => { paths.push(path); return W.world.fetch(new Request("https://dd.test" + path, init)); };
let clientNow = 2_000_000_000_000;
const store = { v: null, getItem() { return this.v; }, setItem(k, v) { this.v = v; }, removeItem() { this.v = null; } };
ACC.configure({ storage: store, fetch: worldFetch });
RG.configureRegister({ fetch: worldFetch });
OC.configureOwned({ fetch: worldFetch, now: () => clientNow, beacon: () => false });
ECO.configureEconomy({ fetch: worldFetch });
ECO.startEconomy();
const look = (fx, fz) => { IN.camState.pos = { x: P.player.pos.x - fx * 6, y: 4, z: P.player.pos.z - fz * 6 }; IN.camState.look = { x: P.player.pos.x + fx * 10, y: 2, z: P.player.pos.z + fz * 10 }; };
const foot = (x, z) => { P.session.mode = "foot"; V.set_car(V.ownCar); P.player.pos.set(x, landHeightAt(x, z, 50), z); P.player.vel.set(0, 0, 0); };
const ride = (v) => { V.set_car(v); P.session.mode = "drive"; v.vel.set(0, 0, 0); };

// the desks: dry, level, open ground beside water / room for a helicopter
const DM = OK.DESKS.marina, DH = OK.DESKS.helipad;
const open = (x, z, r) => !CL.nearColliders(x, z, r + 0.5).some((c) => !c.off && (c.y0 || 0) < 2.5 && Math.hypot(Math.max(c.x0 - x, 0, x - c.x1), Math.max(c.z0 - z, 0, z - c.z1)) < r);
for (const Dk of [DM, DH]) {
  const { x, z } = Dk.desk, y = landHeightAt(x, z, 50);
  const level = [0, 1, 2, 3].every((k) => Math.abs(landHeightAt(x + Math.cos(k * 1.57) * 1.5, z + Math.sin(k * 1.57) * 1.5, 50) - y) < 0.3);
  expect(terrainAt(x, z) > WATER_Y + 0.2 && !RS.wetStep(x, z) && level && open(x, z, 1.2), `${Dk.name}: dry, level, open ground`, [x, z, y, terrainAt(x, z)]);
}
const pubMarina = BT.BOATS.filter((v) => Math.hypot(v.pos.x - DM.zone.x, v.pos.z - DM.zone.z) < DM.zone.r);
expect(pubMarina.length >= 2 && Math.hypot(DM.desk.x - DM.at.x, DM.desk.z - DM.at.z) < 20, "the marina's own boats lie inside its registration zone; the berths start beside the desk", pubMarina.map((v) => v.boatKind));
for (const k of ["motor", "speed", "cruiser"]) {
  const s = OK.spotsNear("boat", { ...DM.at, kind: k });
  expect(s.length >= 3 && s.every((p) => Math.hypot(p.x - DM.at.x, p.z - DM.at.z) <= 40), `room at the marina for a ${BT.BOAT_TYPES[k].name} (${s.length} berths within 40 m)`, s.slice(0, 3));
}
const pubPads = V.HELIPADS.filter((p) => Math.hypot(p.x - DH.zone.x, p.z - DH.zone.z) < DH.zone.r);
const hs = OK.spotsNear("heli", DH.at);
expect(pubPads.length === 2 && hs.length >= 3 && hs.every((p) => Math.hypot(p.x - DH.desk.x, p.z - DH.desk.z) < 40 && pubPads.every((q) => Math.hypot(q.x - p.x, q.z - p.z) > 12)),
  "the main helipads lie inside the helipad desk's zone; room for your helicopters beside them (rotor clear)", hs.slice(0, 3));
// (41.6: the islands' berths too: Coral Key's landing, the villa's dock, isle-world.js ISLE_BERTHS)
const IWB = (await import("../src/game/isles/isle-world.js")).ISLE_BERTHS;
const anchorOf = (a) => BD.BOAT_SPOTS.find((s) => s.x === a.x && s.z === a.z) || IWB.find((s) => s.x === a.x && s.z === a.z);
expect(OK.callAnchors("boat").length >= 6 && OK.callAnchors("boat").every((a) => anchorOf(a) && anchorOf(a).kind !== "patrol") && IWB.every((b) => OK.callAnchors("boat").some((a) => a.x === b.x && a.z === b.z)) && OK.callAnchors("heli").length >= 6,
  "calls: every dock berth but the Coast Patrol's, Coral Key's landing, every helipad on the ground", [OK.callAnchors("boat").length, OK.callAnchors("heli").length]);

// a guest: nothing new, no API call
ACC.playAsGuest();
const c0 = OC.own.calls;
foot(DM.desk.x, DM.desk.z);
RG.stepCarRegister(0.016);
const gh = OC.ownedHint("E"), gk = RG.regKey();
const speed = BT.BOATS.find((v) => v.boatKind === "speed" && pubMarina.includes(v));
ride(speed);
const gr = RG.regHint("E"), gk2 = RG.regKey();
await settle();
expect(OC.own.calls === c0 && !gh && !gk && /SIGN IN TO REGISTER BOATS/.test(gr) && !paths.some((p) => p.startsWith("/api/craft") || p.startsWith("/api/car")) && !OK.craftGpsPlaces().length,
  "a guest: no desk prompt or list, \"SIGN IN TO REGISTER BOATS\" in a boat at the marina, no API call, nothing on the map", { gh, gk, gr, gk2, calls: OC.own.calls - c0 });

// sign in
store.v = JSON.stringify({ token: D.token, name: "Craft_D" });
await ACC.loadSession();
await settle(4);
RG.stepCarRegister(0.016); await settle(3);
expect(ACC.account.state === "signed" && OC.own.loaded && Array.isArray(OC.own.craft), "signed in: the lists load");
expect(OK.craftGpsPlaces().length === 2 && OK.craftGpsPlaces().every((p) => ["boat", "heli"].includes(p.use)), "the marina office and the helipad desk are on the signed-in map");
// register the marina's Sea Viper
LAW.law.stars = 0;
ride(speed);
RG.stepCarRegister(0.016);
expect(/REGISTER THIS BOAT \(\$18,000\)/.test(RG.regHint("E")), "in the marina's Sea Viper, stopped: \"E — REGISTER THIS BOAT ($18,000)\"", RG.regHint("E"));
speed.vel.set(6, 0, 0);
expect(!/REGISTER/.test(RG.regHint("E")), "not while it's moving", RG.regHint("E"));
speed.vel.set(0, 0, 0);
before = total(D);
RG.regKey(); await settle(4);
expect(total(D) === before - 18000 && P.session.mode === "exit" && OK.craftSt.pending && ECO.econ.cash + ECO.econ.bank === total(D), "E registers it ($18,000, HUD refreshed) and you step out", OK.craftSt.last);
P.session.mode = "foot"; V.set_car(speed);
RG.stepCarRegister(0.016); await settle(2);
const ob = OK.craftSt.out.boat && OK.craftSt.out.boat.v;
const home0 = speed.home;
expect(ob && ob !== speed && V.vehicles.includes(ob) && ob.isBoat && ob.boatKind === "speed" && ob.craftId > 0 && ob.stored && V.car !== speed
  && Math.hypot(speed.pos.x - home0.x, speed.pos.z - home0.z) < 0.5 && Math.hypot(ob.pos.x - DM.at.x, ob.pos.z - DM.at.z) <= 40 && ob.pos.y === WATER_Y && terrainAt(ob.pos.x, ob.pos.z) < WATER_Y - 0.5,
  "out of it: the public Sea Viper is back at its dock, yours waits at a berth by the marina", ob && [ob.boatKind, Math.round(ob.pos.x), Math.round(ob.pos.z)]);
const boatId = ob && ob.craftId;
// it's a real boat: climb aboard from the water and drive it
let tt = 0;
const step = (k) => { for (let i = 0; i < k; i++) { tt += 1 / 60; m["35"].step(1 / 60, tt); LAW.law.stars = 0; LAW.law.heat = 0; } };
SW.stopSwim(); P.player.air = null; P.player.climb = null; P.player.vel.set(0, 0, 0);
P.player.pos.set(ob.pos.x + Math.cos(ob.heading) * 3, WATER_Y - 1.35, ob.pos.z - Math.sin(ob.heading) * 3);
P.startEnter(ob);
for (let i = 0; i < 240 && P.session.mode !== "drive"; i++) step(1);
const x0 = ob.pos.x, z0 = ob.pos.z;
IN.keys.f = true; step(90); IN.keys.f = false;
expect(P.session.mode === "drive" && V.car === ob && ob.vel.length() > 3 && Math.hypot(ob.pos.x - x0, ob.pos.z - z0) > 2, "you climb aboard your boat from the water and it drives (throttle 1.5 s)", [P.session.mode, ob.vel.length()]);
IN.keys.b = true; step(120); IN.keys.b = false; ob.vel.set(0, 0, 0);
IN.resetCar(); step(2);
// register a helicopter at the helipad desk
const ph = pubPads[0].v;
ph.airborne = false; ride(ph);
RG.stepCarRegister(0.016);
expect(/REGISTER THIS HELICOPTER \(\$45,000\)/.test(RG.regHint("E")), "in a helipad helicopter, landed: \"E — REGISTER THIS HELICOPTER ($45,000)\"", RG.regHint("E"));
ph.airborne = true;
expect(!/REGISTER/.test(RG.regHint("E")), "not in the air", RG.regHint("E"));
ph.airborne = false;
RG.regKey(); await settle(4);
P.session.mode = "foot";
RG.stepCarRegister(0.016); await settle(2);
let oh = OK.craftSt.out.heli && OK.craftSt.out.heli.v;
expect(oh && oh !== ph && oh.isHeli && V.vehicles.includes(oh) && OK.craftSt.out.boat && OK.craftSt.out.boat.v === ob && Math.hypot(oh.pos.x - DH.desk.x, oh.pos.z - DH.desk.z) < 40 && pubPads.every((q) => Math.hypot(q.v.pos.x - oh.pos.x, q.v.pos.z - oh.pos.z) > 12),
  "a helicopter registered: yours waits on its pad by the desk (clear of the public ones); your boat stays out", oh && [Math.round(oh.pos.x), Math.round(oh.pos.z)]);
const heliId = oh && oh.craftId;
// a refusal: in your own boat at the marina, nothing to register
ride(ob); ob.pos.set(DM.at.x, WATER_Y, DM.at.z); ob.vel.set(0, 0, 0);
expect(RG.regHint("E") === "" || !/REGISTER/.test(RG.regHint("E")), "in your own boat at the marina: no register prompt", RG.regHint("E"));
P.session.mode = "foot"; V.set_car(V.ownCar);
// sign out, sign in: both go home and leave the world
await ACC.signOut(); await settle(3);
expect(!OK.craftSt.out.boat && !OK.craftSt.out.heli && !V.vehicles.includes(ob) && !V.vehicles.includes(oh) && row(boatId).state === "home" && row(heliId).state === "home", "signing out: your boat and helicopter go home and leave the world", [row(boatId), row(heliId)]);
const D2 = await W.call("/api/signin", { name: "Craft_D", password: "long enough 1" });
D.token = D2.token;
store.v = JSON.stringify({ token: D.token, name: "Craft_D" });
await ACC.loadSession(); await settle(4);
foot(DM.desk.x, DM.desk.z);
RG.stepCarRegister(0.016);
expect(/MARINA OFFICE · YOUR BOATS \(1\/3\)/.test(OC.ownedHint("E")), "signed back in, at the marina desk: \"E — MARINA OFFICE · YOUR BOATS (1/3)\"", OC.ownedHint("E"));
RG.regKey(); await settle(3);
let rows = OK.craftRows("boat");
expect(OK.craftSt.menu && rows.length === 1 && rows[0].act[0] === "out" && /Sea Viper/.test(rows[0].label), "E opens the list: the Sea Viper with Take out", rows.map((x) => [x.label, x.note, x.act]));
await OK.takeOutCraft(boatId); await settle(2);
let vb = OK.craftSt.out.boat && OK.craftSt.out.boat.v;
expect(vb && V.vehicles.includes(vb) && vb.boatKind === "speed" && vb.col === 0xc8202a && !OK.craftSt.menu && Math.hypot(vb.pos.x - DM.at.x, vb.pos.z - DM.at.z) <= 40 && row(boatId).state === "out", "Take out: your Sea Viper (its colour) at a berth by the marina", vb && [vb.col, Math.round(vb.pos.x), Math.round(vb.pos.z)]);
RG.regKey(); RG.regKey();
expect(!OK.craftSt.menu, "E opens and closes the list");
// call it to another dock (out of sight), moved not doubled
const lake = OK.callAnchors("boat").find((a) => Math.hypot(a.x - DM.at.x, a.z - DM.at.z) > 200);
const shore = (() => { for (let r = 4; r < 15; r += 1) for (let i = 0; i < 16; i++) { const x = lake.x + Math.cos(i * 0.39) * r, z = lake.z + Math.sin(i * 0.39) * r; if (landHeightAt(x, z, 5) > WATER_Y + 0.2 && !V.vehicles.some((v) => v !== V.ownCar && Math.hypot(v.pos.x - x, v.pos.z - z) < 4.5)) return [x, z]; } return null; })();
expect(!!shore, "a spot on the dock by a far berth, a few metres from its boat", lake);
foot(shore[0], shore[1]);
look(Math.sign(shore[0] - lake.x) || 1, Math.sign(shore[1] - lake.z) || 0);   // looking away from the water
expect(/CALL YOUR BOAT HERE/.test(OC.ownedHint("E")), "on a dock far from the marina: \"E — CALL YOUR BOAT HERE\"", OC.ownedHint("E"));
const nBoats = V.vehicles.filter((v) => v.isBoat).length;
RG.regKey(); await settle(4);
const vb2 = OK.craftSt.out.boat && OK.craftSt.out.boat.v;
expect(vb2 === vb && V.vehicles.filter((v) => v.isBoat).length === nBoats && Math.hypot(vb.pos.x - lake.x, vb.pos.z - lake.z) <= 40 && OK.berthOk(vb.boatKind, vb.pos.x, vb.pos.z, vb.heading, vb)
  && (!CC.inSight(vb.pos.x, vb.pos.z) || OK.spotsNear("boat", { ...lake, kind: vb.boatKind }, vb, 10).every((p) => CC.inSight(p.x, p.z))),
  "E calls it: the same boat is moved to a free berth by this dock, out of sight where one is (no second boat)", OK.craftSt.last);
expect(!OC.ownedHint("E") || !/CALL YOUR BOAT/.test(OC.ownedHint("E")), "once it's here: no call prompt", OC.ownedHint("E"));
// a call within the minute: no API call (the server would refuse it too)
const other = OK.callAnchors("boat").find((a) => Math.hypot(a.x - lake.x, a.z - lake.z) > 100 && Math.hypot(a.x - DM.at.x, a.z - DM.at.z) > 100);
const pc = paths.length;
r = await OK.callCraft("boat", null, other);
expect(!r.ok && r.code === "cooldown" && r.local && paths.length === pc, "calling again within the minute: refused here, no call made", r);
// the helicopter, called to another helipad
const park = OK.callAnchors("heli").find((a) => Math.hypot(a.x - DH.desk.x, a.z - DH.desk.z) > 150);
foot(park.x + 9, park.z + 9);
look(1, 1);
expect(/CALL YOUR HELICOPTER HERE/.test(OC.ownedHint("E")), "at a heliport: \"E — CALL YOUR HELICOPTER HERE\"", OC.ownedHint("E"));
RG.regKey(); await settle(4);
oh = OK.craftSt.out.heli && OK.craftSt.out.heli.v;
expect(oh && oh.isHeli && row(heliId).state === "out" && Math.hypot(oh.pos.x - park.x, oh.pos.z - park.z) <= 40 && !RS.wetStep(oh.pos.x, oh.pos.z) && open(oh.pos.x, oh.pos.z, 5),
  "your helicopter comes out on open ground by that heliport", oh && [Math.round(oh.pos.x), Math.round(oh.pos.z)]);
// destroyed -> the claim at the helipad desk
oh.wreck = true; oh.health = 0;
OK.stepOwnedCraft(0.016); await settle(3);
expect(!OK.craftSt.out.heli && row(heliId).state === "wrecked" && row(heliId).due === 5000 && !oh.stored, "the helicopter destroyed: reported once, a $5,000 claim (the wreck burns on)", row(heliId));
for (let i = 0; i < 30; i++) { OK.stepOwnedCraft(1); }
expect(!V.vehicles.includes(oh), "the wreck is cleared after a while, out of sight");
foot(DH.desk.x, DH.desk.z);
RG.regKey(); await settle(3);
rows = OK.craftRows("heli");
expect(rows.length === 1 && rows[0].act[0] === "claim" && /5,000/.test(rows[0].act[1]), "the helipad desk offers \"Claim insurance $5,000\"", rows.map((x) => x.act));
before = total(D);
await OK.claimCraft(heliId); await settle(3);
const bal = WL.balance(D.id);
expect(total(D) === before - 5000 && ECO.econ.cash === bal.cash && ECO.econ.bank === bal.bank && row(heliId).state === "home", "the claim is paid, the money HUD shows the server's balance, it's back", [ECO.econ.cash, ECO.econ.bank, bal]);
OK.closeCraftMenu();
// busted with the boat out: it goes back to the marina
LL.set_overlayT(0); LL.busted();
RG.stepCarRegister(0.016); await settle(4);
expect(!OK.craftSt.out.boat && row(boatId).state === "home" && !V.vehicles.includes(vb), "busted with your boat out: it goes back to the marina", row(boatId));
LL.set_overlayT(0); OK.stepOwnedCraft(0.016);
// frame cost (signed in, near the marina desk, one boat out)
foot(DM.desk.x + 1, DM.desk.z);
clientNow += 120000; W.clock.t += 120000;
await OK.takeOutCraft(boatId); await settle(2);
const t0 = performance.now();
for (let i = 0; i < 600; i++) { OK.stepOwnedCraft(1 / 60); OK.craftFootHint("E"); }
const per = (performance.now() - t0) / 600;
expect(per < 0.2, `step + prompt cost ${per.toFixed(3)} ms a frame`, per);
// not enough money, on a fresh account
store.v = JSON.stringify({ token: E.token, name: "Craft_E" });
await ACC.loadSession(); await settle(4);
RG.stepCarRegister(0.016);
const motor = BT.BOATS.find((v) => v.boatKind === "motor");
motor.pos.set(DM.at.x, WATER_Y, DM.at.z); motor.group.position.copy(motor.pos);
ride(motor);
RG.stepCarRegister(0.016);
const e0 = total(E);
RG.regKey(); await settle(4);
expect(!OK.craftSt.pending && P.session.mode === "drive" && OK.craftSt.last && OK.craftSt.last.code === "money" && total(E) === e0, "not enough money: refused, you stay in the boat, nothing charged", OK.craftSt.last);
BT.boatHome(motor);
// back to a guest: no more calls
P.session.mode = "foot"; V.set_car(V.ownCar);
ACC.playAsGuest();
const c1 = OK.craftSt.calls;
for (let i = 0; i < 5; i++) { clientNow += 60000; OK.stepOwnedCraft(0.016); }
foot(DM.desk.x, DM.desk.z); RG.regKey(); OC.ownedHint("E");
await settle();
expect(OK.craftSt.calls === c1, "a guest again: no API calls");

console.log(fails ? `${fails} failure(s)` : "owned boat and helicopter checks passed");
process.exit(fails ? 1 : 0);

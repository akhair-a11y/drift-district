// check:ownedcar (online plan 35.3): garage slots, one car out, insurance, impound, sell back, headless.
//  server (worker/vehicles.js through worker/world.js, real wallets, a fake clock): a registered car is your car out;
//    sign out and back in and it's in the garage; one car out at a time (taking another sends the first home); only
//    at that car's own garage door, only your homes; destroyed -> the insurance claim ($500-$5,000 by value, reason
//    insurance) before it comes out again; arrested -> impound, $500 at the station (it comes out there); no word for
//    3 minutes (logged off) or nobody near it for 10 minutes (abandoned) -> home; sell back at Clean Plates for 50%
//    once (reason carsale), the slot frees; a car parked for the day (35.2) registers later from the garage; every
//    event must name the car that is out now and its trip, and applies once; friends who may drive your cars.
//  client (the real game): sign in -> the garage door at the motel offers the garage; take out spawns the car at the
//    kerb with its colour and plates; register a second car and the first goes home; destroyed, abandoned (fake
//    clock), busted -> impound, getting it back at the station, selling back at Clean Plates all go through the API
//    and refresh the money HUD; a friend not allowed can't take it online; a guest makes no API call.
// Exit code 1 on any failure.   npm run check:ownedcar
import { makeWorld } from "./worker-harness.mjs";
import { streetValue } from "../src/game/vehicle-values.js";
import { insuranceFee, sellPrice, ABANDON_MS, OFF_MS, IMPOUND_FEE } from "../worker/vehicles.js";
import { PROPERTIES } from "../src/game/property-data.js";

let fails = 0;
const fail = (m) => { fails++; console.log("FAIL " + m); };
const ok = (m) => console.log("ok   " + m);
const expect = (c, m, info) => (c ? ok(m) : fail(m + (info !== undefined ? ": " + JSON.stringify(info) : "")));

// ---------- fee math ----------
expect(insuranceFee(6000) === 500 && insuranceFee(16000) === 500 && insuranceFee(85000) === 1700 && insuranceFee(360000) === 5000, "insurance claim: $500 (van, sedan), $1,700 (muscle), $5,000 (supercar)");
expect([4000, 12000, 60000, 150000, 250000, 900000].every((v) => insuranceFee(v) >= 500 && insuranceFee(v) <= 5000), "insurance always $500-$5,000");
expect(sellPrice(16000) === 8000 && sellPrice(360000) === 180000, "sell back: 50% of the value");

// ---------- server ----------
const W = await makeWorld();
const WL = W.world.wallet;
expect(Number(W.sql.exec("SELECT v FROM meta WHERE k = 'schema_version'").toArray()[0].v) >= 10, "migration 10 ran (car states, friends)");
const sign = async (n) => { const r = await W.call("/api/signup", { name: n, password: "long enough 1" }); r.id = W.sql.exec("SELECT id FROM users WHERE name = ?", n).toArray()[0].id; r.name = n; return r; };
const A = await sign("Garage_A"), B = await sign("Garage_B"), F = await sign("Garage_F");
const total = (u) => { const b = WL.balance(u.id); return b.cash + b.bank; };
let n = 0;
const carOf = (model, extra = {}) => ({ key: "own" + String(++n).padStart(6, "0"), model, col: 0x22aa55, mods: { engine: 1 }, damage: 5, wanted: 0, flags: { street: true }, ...extra });
const api = (u, path, body = {}) => W.call(path, { token: u.token, ...body });
const cars = async (u) => (await api(u, "/api/cars")).cars;
const carRow = async (u, id) => (await cars(u)).find((c) => c.id === id);
// (the client part reads the row itself: its token changes when it signs out and in)
const dbRow = (id) => { const x = W.db.prepare("SELECT status, state, due, trip FROM vehicles WHERE id = ?").get(id); return x && x.status !== "soldback" ? { ...x } : null; };
const ledger = (u) => W.db.prepare("SELECT reason, source, amount FROM ledger WHERE user_id = ? ORDER BY id").all(u.id);
WL.change(A.id, 500000, "prize", "chk:fundA");

let r = await api(A, "/api/car/register", { car: carOf("sedan") });
const sedan = r.id;
expect(r.ok && r.trip === 1 && (await carRow(A, sedan)).state === "out", "registering makes it your car out (trip 1)", r);
r = await api(A, "/api/car/ping", { id: sedan, trip: 1, near: true });
expect(r.ok && !r.home, "a ping while you're near keeps it out", r);
// sign out, sign in: in the garage
r = await api(A, "/api/car/home");
expect(r.ok && r.home.includes(sedan), "signing out sends the car out home", r);
await W.call("/api/signout", { token: A.token });
const A2 = await W.call("/api/signin", { name: "Garage_A", password: "long enough 1" });
A.token = A2.token;
let row = await carRow(A, sedan);
expect(row && row.state === "home" && row.home === "motel" && row.status === "registered" && row.look.col === 0x22aa55, "signed back in: it's in the garage at the motel with its colour", row);
// logged off without a word: home after 3 minutes
r = await api(A, "/api/car/out", { id: sedan, at: "motel" });
expect(r.ok && r.car.trip === 2 && r.car.plate === "GARAGE" && r.car.model === "sedan" && r.car.look.col === 0x22aa55, "take out at the motel door: trip 2, plates, model, colour", r);
W.clock.t += OFF_MS - 1000;
expect((await carRow(A, sedan)).state === "out", "still out after 2:59 without word");
W.clock.t += 2000;
row = await carRow(A, sedan);
expect(row.state === "home", "no word for 3 minutes (logged off): home", row);
// doors
r = await api(A, "/api/car/out", { id: sedan, at: "apt-ridge-1" });
expect(!r.ok && r.code === "door", "not your garage: refused", r);
r = await api(B, "/api/car/out", { id: sedan, at: "motel" });
expect(!r.ok && r.code === "car", "someone else's car: refused", r);
r = await api(A, "/api/home/buy", { id: "apt-ridge-1" });
expect(r.ok, "Garage_A buys an apartment (2 more slots)");
r = await api(A, "/api/car/out", { id: sedan, at: "apt-ridge-1" });
expect(!r.ok && r.code === "door" && /motel|Starlite/.test(r.error), "a car comes out at its own home's door only", r);
// one car out
r = await api(A, "/api/car/out", { id: sedan, at: "motel" });
const trip3 = r.car && r.car.trip;
r = await api(A, "/api/car/register", { car: carOf("muscle") });
const muscle = r.id;
expect(r.ok && r.home === "apt-ridge-1" && r.sentHome.includes(sedan) && (await carRow(A, sedan)).state === "home", "registering a second car sends the first home (one out)", r);
r = await api(A, "/api/car/out", { id: sedan, at: "motel" });
expect(r.ok && r.sentHome.includes(muscle) && (await carRow(A, muscle)).state === "home", "taking the sedan out sends the muscle car home", r);
const outs = (await cars(A)).filter((c) => c.state === "out");
expect(outs.length === 1 && outs[0].id === sedan, "only one car out", outs.map((c) => c.id));
r = await api(A, "/api/car/out", { id: sedan, at: "motel" });
expect(!r.ok && r.code === "out", "already out: refused", r);
let trip = r.ok ? 0 : (await carRow(A, sedan)).trip;
// events: only the car out now, its trip, once
r = await api(A, "/api/car/event", { id: sedan, trip: trip3, kind: "destroyed" });
expect(!r.ok && r.code === "notout", "an event about an earlier trip: refused", r);
r = await api(A, "/api/car/event", { id: muscle, trip: 1, kind: "destroyed" });
expect(!r.ok && r.code === "notout", "an event about a car in the garage: refused", r);
r = await api(B, "/api/car/event", { id: sedan, trip, kind: "destroyed" });
expect(!r.ok && r.code === "car", "an event about someone else's car: refused", r);
r = await api(A, "/api/car/event", { id: sedan, trip, kind: "exploded" });
expect(!r.ok, "an unknown event: refused", r);
// destroyed -> the claim
let before = total(A);
r = await api(A, "/api/car/event", { id: sedan, trip, kind: "destroyed" });
expect(r.ok && r.state === "wrecked" && r.due === 500 && total(A) === before, "destroyed: wrecked, a $500 claim is due (nothing taken yet)", r);
r = await api(A, "/api/car/event", { id: sedan, trip, kind: "destroyed" });
expect(!r.ok, "the same event twice: refused", r);
r = await api(A, "/api/car/out", { id: sedan, at: "motel" });
expect(!r.ok && r.code === "wrecked" && /insurance/.test(r.error), "a wrecked car can't come out before the claim", r);
r = await api(A, "/api/car/claim", { id: sedan });
expect(r.ok && r.paid === 500 && total(A) === before - 500 && (await carRow(A, sedan)).state === "home", "the claim pays $500 (Bank first) and it's back in the garage", r);
expect(ledger(A).some((x) => x.reason === "insurance" && x.amount === -500 && x.source.startsWith("ins:")), "a ledger row with reason insurance");
r = await api(A, "/api/car/claim", { id: sedan });
expect(!r.ok && total(A) === before - 500, "a second claim: refused, nothing taken", r);
// a supercar's claim is $5,000
r = await api(A, "/api/car/register", { car: carOf("super") });
const sup = r.id;
expect(r.ok, "Garage_A registers a supercar (apartment slot)", r);
r = await api(A, "/api/car/event", { id: sup, trip: 1, kind: "destroyed" });
before = total(A);
r = await api(A, "/api/car/claim", { id: sup });
expect(r.ok && r.paid === 5000 && total(A) === before - 5000, "a supercar's claim: $5,000", r);
// abandoned: nobody near for 10 minutes
r = await api(A, "/api/car/out", { id: sedan, at: "motel" }); trip = r.car.trip;
for (let i = 0; i < 9; i++) { W.clock.t += 60000; r = await api(A, "/api/car/ping", { id: sedan, trip, near: false }); }
expect(r.ok && !r.home, "9 minutes with nobody near: still out", r);
W.clock.t += 60000;
r = await api(A, "/api/car/ping", { id: sedan, trip, near: false });
expect(r.ok && r.home && r.why === "abandoned" && (await carRow(A, sedan)).state === "home", "10 minutes with nobody near: abandoned, home", r);
r = await api(A, "/api/car/out", { id: sedan, at: "motel" }); trip = r.car.trip;
for (let i = 1; i <= 14; i++) { W.clock.t += 60000; r = await api(A, "/api/car/ping", { id: sedan, trip, near: i === 5 }); }
expect(r.ok && !r.home, "14 minutes out, driven at minute 5: stays out (9 minutes since)", r);
// arrested -> impound -> the station
r = await api(A, "/api/car/event", { id: sedan, trip, kind: "arrested" });
expect(r.ok && r.state === "impound", "arrested with the car out: impounded", r);
r = await api(A, "/api/car/out", { id: sedan, at: "motel" });
expect(!r.ok && r.code === "impound", "an impounded car isn't in the garage", r);
before = total(A);
r = await api(A, "/api/car/release", { id: sedan });
expect(r.ok && r.paid === IMPOUND_FEE && total(A) === before - 500 && r.car && r.car.id === sedan && (await carRow(A, sedan)).state === "out", "$500 at the station gets it back (it comes out there)", r);
expect(ledger(A).some((x) => x.reason === "fee" && x.amount === -500 && x.source.startsWith("impound:")), "a ledger row for the impound fee");
r = await api(A, "/api/car/release", { id: sedan });
expect(!r.ok, "paying the impound twice: refused", r);
trip = r.ok ? 0 : (await carRow(A, sedan)).trip;
// sell back
r = await api(A, "/api/car/sell", { id: muscle, trip: 1 });
expect(!r.ok, "selling back a car that isn't out (you drive it in): refused", r);
before = total(A);
const slots0 = (await api(A, "/api/cars")).slots.used;
r = await api(A, "/api/car/sell", { id: sedan, trip });
expect(r.ok && r.paid === 8000 && total(A) === before + 8000, "selling the sedan back pays $8,000 (50% of $16,000)", r);
expect(ledger(A).filter((x) => x.reason === "carsale" && x.source === "carsale:" + sedan).length === 1, "one ledger row, reason carsale");
const after = await api(A, "/api/cars");
expect(!after.cars.some((c) => c.id === sedan) && after.slots.used === slots0 - 1, "it leaves the garage list and frees its slot", after.slots);
r = await api(A, "/api/car/sell", { id: sedan, trip });
expect(!r.ok && total(A) === before + 8000, "sold back once only", r);
// friends
r = await api(A, "/api/car/friends", { op: "add", name: "garage_f" });
expect(r.ok && r.friends.length === 1 && r.friends[0] === "Garage_F", "allow a friend by name", r);
r = await api(A, "/api/car/friends", { op: "add", name: "nobody_here" });
expect(!r.ok, "an unknown name: refused", r);
r = await api(A, "/api/car/friends", { op: "add", name: "Garage_A" });
expect(!r.ok, "yourself: refused", r);
r = await api(A, "/api/car/friends", { op: "remove", name: "Garage_F" });
expect(r.ok && r.friends.length === 0, "and remove them", r);
// a car parked for the day, registered later from the garage
r = await api(B, "/api/car/register", { car: carOf("muscle") });
expect(!r.ok && r.code === "money" && r.canPark, "Garage_B can't afford a muscle car: parking offered", r);
const parkedCar = carOf("muscle");
r = await api(B, "/api/car/park", { car: parkedCar });
const parkedId = r.id;
expect(r.ok, "Garage_B parks it for the day", r);
r = await api(B, "/api/car/regparked", { id: parkedId });
expect(!r.ok && r.code === "money", "registering it later still needs the money", r);
WL.change(B.id, 20000, "prize", "chk:fundB");
before = total(B);
r = await api(B, "/api/car/regparked", { id: parkedId });
row = await carRow(B, parkedId);
expect(r.ok && r.fee === 12750 && total(B) === before - 12750 && row.status === "registered" && row.state === "home" && row.plate === "GARAGE" && row.home === "motel", "from the garage, once there's money and a slot: registered ($12,750), in the garage", [r, row]);
r = await api(B, "/api/car/regparked", { id: parkedId });
expect(!r.ok, "registered once only", r);
r = await api(B, "/api/car/park", { car: carOf("sedan") });
const p2 = r.id;
r = await api(B, "/api/car/regparked", { id: p2 });
expect(!r.ok && r.code === "slot", "no free slot: the parked car waits", r);
// cheats on: selling back pays nothing
await api(B, "/api/car/out", { id: parkedId, at: "motel" });
await api(B, "/api/cheats", { on: true });
before = total(B);
r = await api(B, "/api/car/sell", { id: parkedId, trip: 1 });
expect(!r.ok && total(B) === before && (await carRow(B, parkedId)), "with the cheat flag on, selling back pays nothing (the car stays yours)", r);
r = await W.raw("/api/car/out", { token: "", id: sedan, at: "motel" });
expect(r.status === 401, "signed out: refused", r.json);

// ---------- client ----------
const { bootGame } = await import("./headless.mjs");
const m = await bootGame();
const OC = await import("../src/game/owned-cars.js");
const RG = await import("../src/game/car-register.js");
const ACC = await import("../src/game/account.js");
const ECO = await import("../src/game/economy.js");
const PD = await import("../src/game/property-data.js");
const RS = await import("../src/game/road-surface.js");
const CL = await import("../src/game/01-city-layout.js");
const HQ = await import("../src/game/13-police-heli-hq.js");
const PS = await import("../src/game/25-passengers.js");
const V = m["04"], P = m["05"], T = m["07"], LAW = m["11"], LL = m["14"];
const settle = async (k = 3) => { for (let i = 0; i < k; i++) await new Promise((res) => setTimeout(res, 15)); };
const D = await sign("Garage_D");
WL.change(D.id, 300000, "prize", "chk:fundD");
const paths = [];
const worldFetch = async (path, init) => { paths.push(path); return W.world.fetch(new Request("https://dd.test" + path, init)); };
let clientNow = 2_000_000_000_000;
const store = { v: null, getItem() { return this.v; }, setItem(k, v) { this.v = v; }, removeItem() { this.v = null; } };
ACC.configure({ storage: store, fetch: worldFetch });
RG.configureRegister({ fetch: worldFetch });
OC.configureOwned({ fetch: worldFetch, now: () => clientNow, beacon: () => false });
ECO.configureEconomy({ fetch: worldFetch });
ECO.startEconomy();

// the kerb spots in front of every home's door and the station lots: dry and clear
const { RES } = await import("../src/game/dense-residential.js");
PD.resolveDoors(PD.plotsFrom(RES));
const clear = (x, z, rr) => !CL.nearColliders(x, z, rr + 0.5).some((c) => !c.off && (c.y0 || 0) < 2.5 && Math.hypot(Math.max(c.x0 - x, 0, x - c.x1), Math.max(c.z0 - z, 0, z - c.z1)) < rr);
const badKerb = PROPERTIES.map((p) => [p.id, PD.doorOf(p.id)]).filter(([, d]) => d).map(([id, d]) => [id, d, OC.kerbSpot(d)])
  .filter(([, d, s]) => !s || RS.wetStep(s.x, s.z) || !clear(s.x, s.z, 2.2) || Math.hypot(s.x - d.x, s.z - d.z) > 30);
expect(!badKerb.length, `every garage door has a dry, clear kerb spot within 30 m (${PROPERTIES.length} homes)`, badKerb.map(([id, , s]) => [id, s && Math.round(s.x), s && Math.round(s.z)]));
const badLot = HQ.STATIONS.map((S) => OC.stationSpots(S).car).filter((s) => RS.wetStep(s.x, s.z) || !clear(s.x, s.z, 2.2));
expect(HQ.STATIONS.length >= 1 && !badLot.length, "each police station's lot has a clear spot for the impounded car", badLot);

// a guest: nothing new, no API call
P.session.mode = "foot";
const motel = PD.doorOf("motel");
P.player.pos.set(motel.x, 0, motel.z);
ACC.playAsGuest();
const c0 = OC.own.calls;
RG.stepCarRegister(0.016); OC.stepOwnedCars(0.016);
const gh = OC.ownedHint("E"), gk = OC.ownedKey();
await settle();
expect(OC.own.calls === c0 && !gh && !gk && !paths.some((p) => p.startsWith("/api/car")), "a guest at the motel door: no garage prompt, E does nothing here, no API call", { gh, gk, calls: OC.own.calls - c0 });

// sign in: the garage at the motel door
store.v = JSON.stringify({ token: D.token, name: "Garage_D" });
await ACC.loadSession();
await settle(4);
expect(ACC.account.state === "signed" && OC.own.loaded && Array.isArray(OC.own.cars), "signed in: the garage list loads", OC.own.last);
expect(/GARAGE \(0 CARS\)/.test(OC.ownedHint("E")), "at the motel door: \"E — GARAGE (0 CARS)\"", OC.ownedHint("E"));
// register a stolen car at Clean Plates: it's your car out
const typeOf = (name) => T.TTYPES.find((t) => t.name === name);
const shop = RG.SHOPS.find((s) => s.kind === "plates");
const driveTo = (v, s) => { v.pos.set(s.x, s.y || 0, s.z); v.vel.set(0, 0, 0); v.group.position.copy(v.pos); V.set_car(v); P.session.mode = "drive"; };
LAW.law.stars = 0;
const s1 = V.buildFromTraffic(typeOf("sedan"), 0x2244aa); s1.origin = "street";
driveTo(s1, shop);
RG.regKey(); await settle(4);
expect(OC.own.out && OC.own.out.v === s1 && s1.stored && s1.ownedId > 0 && s1.plate === "GARAGE", "registered at Clean Plates: it's your car out (kept off the stolen-car clean-ups)", OC.own.last);
const sid = s1.ownedId;
// sign out, sign in: it's in the garage, and comes out at the door
P.session.mode = "foot";
await ACC.signOut();
await settle(3);
expect(!OC.own.out && !V.vehicles.includes(s1) && dbRow(sid).state === "home", "signing out: the car goes home (and leaves the street)", dbRow(sid));
const D2 = await W.call("/api/signin", { name: "Garage_D", password: "long enough 1" });
D.token = D2.token;
store.v = JSON.stringify({ token: D.token, name: "Garage_D" });
await ACC.loadSession();
await settle(4);
P.player.pos.set(motel.x, 0, motel.z); P.session.mode = "foot";
expect(/GARAGE \(1 CAR\)/.test(OC.ownedHint("E")), "signed back in, at the motel door: \"GARAGE (1 CAR)\"", OC.ownedHint("E"));
OC.ownedKey(); await settle(3);
const rows = OC.menuRows("motel");
expect(OC.own.menu && rows.length === 1 && rows[0].act && rows[0].act[0] === "out", "E opens the garage: the sedan with Take out", rows.map((x) => [x.label, x.note, x.act]));
await OC.takeOut(sid, "motel"); await settle(2);
let v1 = OC.own.out && OC.own.out.v;
expect(v1 && V.vehicles.includes(v1) && v1.type.name === "sedan" && v1.col === 0x2244aa && v1.plate === "GARAGE" && !OC.own.menu && Math.hypot(v1.pos.x - motel.x, v1.pos.z - motel.z) < 30 && !RS.wetStep(v1.pos.x, v1.pos.z), "Take out: the sedan appears at the kerb by the door with its colour and plates", v1 && [v1.type.name, v1.col, v1.plate, Math.round(Math.hypot(v1.pos.x - motel.x, v1.pos.z - motel.z))]);
expect(OC.ownedKey() && OC.own.menu, "E again opens the list");
OC.ownedKey();
expect(!OC.own.menu, "and E closes it");
// a friend not allowed can't take it online
V.set_car(v1); P.session.mode = "drive";
let refused = false;
try { PS.yankRequest({ id: "peer1", name: "Stranger" }); refused = P.session.mode === "drive" && V.vehicles.includes(v1); } catch (e) { refused = "threw " + e.message; }
expect(refused === true && OC.ownedRefuse(v1, { name: "Stranger" }) === true, "online: a friend not on your list taps E at your door and is refused (you keep driving)", refused);
OC.own.friends = ["Pal"];
expect(OC.ownedRefuse({ ownedId: 1 }, { name: "pal" }) === false, "a friend you allow is let through");
OC.own.friends = [];
v1.stored = true; v1.ownedId = sid;
// register a second car: the first goes home
await W.call("/api/home/buy", { token: D.token, id: "apt-ridge-2" });
P.session.mode = "foot";
const s2 = V.buildFromTraffic(typeOf("muscle"), 0x111111); s2.origin = "street";
driveTo(s2, shop);
RG.regKey(); await settle(4);
expect(OC.own.out && OC.own.out.v === s2 && !V.vehicles.includes(v1) && dbRow(sid).state === "home", "registering a second car: the first goes home and leaves the street (one out)", OC.own.last);
const mid = s2.ownedId;
// destroyed: the claim, and the HUD
s2.wreck = true; s2.health = 0;
OC.stepOwnedCars(0.016); await settle(3);
row = dbRow(mid);
expect(!OC.own.out && row.state === "wrecked" && row.due === 1700 && !s2.stored, "the muscle car is destroyed: reported once, a $1,700 claim due (the wreck burns on)", row);
P.session.mode = "foot";
const dApt = PD.doorOf("apt-ridge-2");
P.player.pos.set(dApt.x, 0, dApt.z);
OC.ownedKey(); await settle(3);
const wrow = OC.menuRows("apt-ridge-2").find((x) => x.c.id === mid);
expect(wrow && wrow.act && wrow.act[0] === "claim" && /1,700/.test(wrow.act[1]), "its garage offers \"Claim insurance $1,700\"", wrow && wrow.act);
before = total(D);
await OC.claimInsurance(mid); await settle(3);
const bal = WL.balance(D.id);
expect(total(D) === before - 1700 && ECO.econ.cash === bal.cash && ECO.econ.bank === bal.bank && dbRow(mid).state === "home", "the claim is paid and the money HUD shows the server's balance", [ECO.econ.cash, ECO.econ.bank, bal]);
OC.closeMenu();
// abandoned: nobody near for 10 minutes (fake clocks)
P.player.pos.set(motel.x, 0, motel.z);
await OC.takeOut(sid, "motel"); await settle(2);
v1 = OC.own.out && OC.own.out.v;
P.player.pos.set(motel.x + 400, 0, motel.z + 400);
for (let i = 0; i < 9; i++) { clientNow += 60000; W.clock.t += 60000; OC.stepOwnedCars(0.016); await settle(2); }
expect(OC.own.out && OC.own.out.v === v1 && V.vehicles.includes(v1), "9 minutes away from it: still out", OC.own.last);
clientNow += 60000; W.clock.t += 60000; OC.stepOwnedCars(0.016); await settle(4);
expect(!OC.own.out && !V.vehicles.includes(v1) && dbRow(sid).state === "home", "10 minutes away: it goes back to its garage", OC.own.last);
// busted with the car out: impounded; the station gets it back for $500
P.player.pos.set(motel.x, 0, motel.z);
await OC.takeOut(sid, "motel"); await settle(2);
v1 = OC.own.out.v;
LL.set_overlayT(0);
LL.busted();
RG.stepCarRegister(0.016); await settle(4);   // (the game's own per-frame hook)
expect(!OC.own.out && dbRow(sid).state === "impound" && !v1.stored, "busted with your car out: it's impounded", dbRow(sid));
LL.set_overlayT(0); OC.stepOwnedCars(0.016);
const St = HQ.STATIONS[0], sp = OC.stationSpots(St);
P.player.pos.set(sp.pay.x, 0, sp.pay.z); P.session.mode = "foot";
expect(/GET YOUR SEDAN BACK \(\$500\)/i.test(OC.ownedHint("E")), "at the police station: \"E — GET YOUR SEDAN BACK ($500)\"", OC.ownedHint("E"));
before = total(D);
OC.ownedKey(); await settle(4);
v1 = OC.own.out && OC.own.out.v;
expect(v1 && total(D) === before - 500 && Math.hypot(v1.pos.x - sp.car.x, v1.pos.z - sp.car.z) < 1 && dbRow(sid).state === "out" && ECO.econ.cash + ECO.econ.bank === total(D), "E pays $500 and the sedan is in the station's lot (HUD refreshed)", OC.own.last);
// sell back at Clean Plates
driveTo(v1, shop);
expect(/SELL IT BACK \(\$8,000, 50%\)/.test(RG.regHint("E")), "in your car at Clean Plates: \"E — SELL IT BACK ($8,000, 50%)\"", RG.regHint("E"));
before = total(D);
RG.regKey(); await settle(4);
expect(total(D) === before + 8000 && v1.regGone && !OC.own.out && P.session.mode === "exit" && !dbRow(sid) && ECO.econ.cash + ECO.econ.bank === total(D), "E sells it back for $8,000 (once), you step out and it goes", OC.own.last);
P.session.mode = "foot"; RG.stepCarRegister(0.016);
expect(!V.vehicles.includes(v1), "the sold car leaves the street");
// the chop shop won't take your own car
P.player.pos.set(motel.x, 0, motel.z);
// back to a guest: no more calls
ACC.playAsGuest();
const c1 = OC.own.calls;
for (let i = 0; i < 5; i++) { clientNow += 60000; OC.stepOwnedCars(0.016); }
OC.ownedKey(); OC.ownedHint("E");
await settle();
expect(OC.own.calls === c1, "a guest again: no API calls");

console.log(fails ? `${fails} failure(s)` : "owned car checks passed");
process.exit(fails ? 1 : 0);

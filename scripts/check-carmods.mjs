// check:carmods (online plan 35.5): Ayan Autos work saved to your registered car, headless.
//  server (worker/vehicles.js through worker/world.js, real wallets, a fake clock): a mod bought for your car out
//    (/api/buy with the car named) is charged once and written to the car's row in the same step; every mod in the
//    price list maps to a stored change; a colour the shop doesn't sell, a wrong trip, a car that's home or another
//    player's car are refused before anything is charged; a free save (/api/car/mods) keeps only free changes (a lower
//    level, STOCK, neon off, no nitro) and a forged one that raises a level, adds nitro or repaints without paying is
//    refused whole; the saved look survives signing out and in and comes back on take out (35.3) and on call (35.4);
//    a purchase that names no car leaves every row alone; signed out: refused.
//  client (the real game): signed in, customizing your registered car out at Ayan Autos (shop-buy.js garagePress, as
//    GarageMenu.jsx does) saves every paid mod and every free change to the car; sign out and in, take it out at the
//    motel door: the same colour, rims, neon, finish, tint, spoiler, engine, brakes, handling and nitro, plates kept;
//    call it: the same again; a street car you customize changes only that car (no car named); a purchase for a car
//    the server no longer has out is refused and the car becomes a plain car; a guest makes no API call.
// Exit code 1 on any failure.   npm run check:carmods
import { makeWorld } from "./worker-harness.mjs";
import { MOD_RIMS, MOD_NEONS, MOD_PAINTS, modChange, CALL_COOLDOWN_MS } from "../worker/vehicles.js";
import { MODS } from "../worker/prices.js";
import { PAINTS } from "../src/config.js";

let fails = 0;
const fail = (m) => { fails++; console.log("FAIL " + m); };
const ok = (m) => console.log("ok   " + m);
const expect = (c, m, info) => (c ? ok(m) : fail(m + (info !== undefined ? ": " + JSON.stringify(info) : "")));
// key order doesn't matter (the server and the game build their objects in different orders)
const canon = (x) => (Array.isArray(x) ? x.map(canon) : x && typeof x === "object" ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, canon(x[k])])) : x);
const same = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));

// ---------- the lists ----------
const CS = await import("../src/game/car-style.js");
expect(same(MOD_RIMS, CS.RIMS) && same(MOD_NEONS, CS.NEONS) && same(MOD_PAINTS, PAINTS), "the server's rim, neon and paint lists are the shop's own");
const unmapped = Object.keys(MODS).filter((k) => !modChange(k, k === "paint" ? PAINTS[1] : k === "rim" ? MOD_RIMS[2] : k === "neon" ? MOD_NEONS[1] : undefined));
expect(!unmapped.length, `every Ayan Autos item in the price list (${Object.keys(MODS).length}) maps to a saved change`, unmapped);
expect(modChange("paint", 0x123456) === null && modChange("neon", null) === null && modChange("engine:4", undefined) === null && modChange("engine:0") === null && modChange("ammo") === null,
  "a colour the shop doesn't sell, neon OFF, level 0 or 4 and other items are no paid change");

// ---------- server ----------
const W = await makeWorld();
const WL = W.world.wallet;
const sign = async (n) => { const r = await W.call("/api/signup", { name: n, password: "long enough 1" }); r.id = W.sql.exec("SELECT id FROM users WHERE name = ?", n).toArray()[0].id; r.name = n; return r; };
const A = await sign("Mods_A"), B = await sign("Mods_B");
let n = 0, bid = 0;
const carOf = (model, extra = {}) => ({ key: "mods" + String(++n).padStart(6, "0"), model, col: 0x2a6644, mods: { engine: 1 }, damage: 4, wanted: 0, flags: { street: true }, ...extra });
const api = (u, path, body = {}) => W.call(path, { token: u.token, ...body });
const total = (u) => { const b = WL.balance(u.id); return b.cash + b.bank; };
const look = (id) => JSON.parse(W.db.prepare("SELECT look FROM vehicles WHERE id = ?").get(id).look);
const buy = (u, item, car, extra = {}) => api(u, "/api/buy", { kind: "mod", item, qty: 1, id: "cm" + String(++bid).padStart(5, "0"), ...(car ? { car } : {}), ...extra });
WL.change(A.id, 500000, "prize", "chk:fundA");
WL.change(B.id, 100000, "prize", "chk:fundB");

let r = await api(A, "/api/car/register", { car: carOf("muscle") });
const mus = r.id, trip = r.trip;
expect(r.ok && trip === 1, "Mods_A registers a muscle car: it's their car out", r);
expect(same(look(mus).mods, { nitro: false, rim: null, neon: null, engine: 1, brakes: 0, handling: 0, finish: 0, tint: 0, spoiler: 0 }), "registering keeps every mod key (missing ones stock)", look(mus));
let before = total(A);
r = await buy(A, "engine:3", { id: mus, trip });
expect(r.ok && r.saved && r.price === 15000 && total(A) === before - 15000 && look(mus).mods.engine === 3 && r.look.mods.engine === 3, "engine L3 bought for the car: $15,000 charged once and saved to its row", r);
const lg = W.db.prepare("SELECT reason, source FROM ledger WHERE user_id = ? ORDER BY id DESC LIMIT 1").get(A.id);
expect(lg.reason === "mod" && /^mod:engine:3:/.test(lg.source), "the ledger shows the mod purchase", lg);
const paid = [["paint", PAINTS[5]], ["rim", MOD_RIMS[3]], ["neon", MOD_NEONS[4]], ["nitro"], ["finish:2"], ["tint:3"], ["spoiler:2"], ["brakes:2"], ["handling:1"]];
let allOk = true;
for (const [item, val] of paid) { const x = await buy(A, item, { id: mus, trip, ...(val !== undefined ? { val } : {}) }); if (!x.ok || !x.saved) { allOk = false; console.log("  ", item, x); } }
let L = look(mus);
expect(allOk && same(L, { col: PAINTS[5], mods: { nitro: true, rim: MOD_RIMS[3], neon: MOD_NEONS[4], engine: 3, brakes: 2, handling: 1, finish: 2, tint: 3, spoiler: 2 } }),
  "respray, rims, neon, nitro, finish, tint, spoiler, brakes and handling: each paid and saved", L);
// refused before any charge
const snap = () => [total(A), total(B), JSON.stringify(look(mus))];
let s0 = snap();
r = await buy(A, "paint", { id: mus, trip, val: 0x123456 });
expect(!r.ok && same(snap(), s0), "a colour the shop doesn't sell: refused, nothing charged, the row unchanged", r);
r = await buy(A, "engine:2", { id: mus, trip: trip + 1 });
expect(!r.ok && r.code === "notout" && same(snap(), s0), "a stale trip: refused, nothing charged", r);
r = await buy(B, "neon", { id: mus, trip, val: MOD_NEONS[2] });
expect(!r.ok && r.code === "car" && same(snap(), s0), "Mods_B names Mods_A's car: refused, nobody charged, the row unchanged", r);
r = await api(B, "/api/car/mods", { id: mus, trip, look: { col: 0, mods: { engine: 0 } } });
expect(!r.ok && r.code === "car" && same(snap(), s0), "Mods_B saves a look on Mods_A's car: refused", r);
r = await buy(A, "engine:2", null);
expect(r.ok && !r.saved && JSON.stringify(look(mus)) === s0[2], "a purchase that names no car (a street car) leaves the row alone", r);
// forged free saves
s0 = snap();
const cur = look(mus);
for (const [what, lk] of [
  ["raises brakes to L3", { ...cur, mods: { ...cur.mods, brakes: 3 } }],
  ["repaints it", { ...cur, col: PAINTS[1] }],
  ["changes the rims", { ...cur, mods: { ...cur.mods, rim: MOD_RIMS[6] } }],
  ["fits a GT wing and lowers the engine", { ...cur, mods: { ...cur.mods, spoiler: 3, engine: 1 } }],
]) {
  r = await api(A, "/api/car/mods", { id: mus, trip, look: lk });
  expect(!r.ok && r.code === "unpaid" && same(snap(), s0), `a forged free save that ${what}: refused whole, the row unchanged`, r);
}
// a real free save: lower levels, STOCK, neon off, no nitro
r = await api(A, "/api/car/mods", { id: mus, trip, look: { ...cur, mods: { ...cur.mods, engine: 1, tint: 0, neon: null, nitro: false, rim: MOD_RIMS[3] } } });
L = look(mus);
expect(r.ok && same(snap().slice(0, 2), s0.slice(0, 2)) && L.mods.engine === 1 && L.mods.tint === 0 && L.mods.neon === null && L.mods.nitro === false && L.mods.brakes === 2 && L.col === PAINTS[5],
  "a free save (engine down to L1, tint STOCK, neon off, no nitro) is kept; nothing charged", L);
r = await api(A, "/api/car/mods", { id: mus, trip, look: { mods: { brakes: 1 } } });
expect(r.ok && look(mus).mods.brakes === 1 && look(mus).mods.handling === 1 && look(mus).col === PAINTS[5], "a short save changes only what it names", look(mus));
r = await api(A, "/api/car/mods", { id: mus, trip, look: { ...look(mus), mods: { ...look(mus).mods, engine: 3 } } });
expect(!r.ok && r.code === "unpaid" && look(mus).mods.engine === 1, "back up to the L3 it had before: that's a new purchase (refused as free)", r);
const kept = look(mus);
// sign out and in: the look stays, and comes back on take out and on call
r = await api(A, "/api/car/home");
await W.call("/api/signout", { token: A.token });
A.token = (await W.call("/api/signin", { name: "Mods_A", password: "long enough 1" })).token;
const row = (await api(A, "/api/cars")).cars.find((c) => c.id === mus);
expect(row && row.state === "home" && same(row.look, kept), "signed out and in: the garage list has the saved look", row && row.look);
r = await buy(A, "engine:2", { id: mus, trip });
expect(!r.ok && r.code === "notout" && same(look(mus), kept), "the car is home: a purchase naming it is refused", r);
r = await api(A, "/api/car/mods", { id: mus, trip, look: kept });
expect(!r.ok && r.code === "notout", "and so is a free save", r);
r = await api(A, "/api/car/out", { id: mus, at: "motel" });
expect(r.ok && r.car.trip === 2 && same(r.car.look, kept) && r.car.plate === "MODSA", "take out: the saved look and the plates come back", r.car);
await api(A, "/api/car/home");
W.clock.t += CALL_COOLDOWN_MS + 1000;
r = await api(A, "/api/car/call");
expect(r.ok && r.car.id === mus && same(r.car.look, kept), "call it: the saved look comes back", r.car);
r = await W.raw("/api/car/mods", { token: "", id: mus, trip: 3, look: kept });
expect(r.status === 401, "signed out: refused", r.json);

// ---------- client ----------
const { bootGame } = await import("./headless.mjs");
const m = await bootGame();
const OC = await import("../src/game/owned-cars.js");
const RG = await import("../src/game/car-register.js");
const CC = await import("../src/game/call-car.js");
const MS = await import("../src/game/car-mods-save.js");
const SB = await import("../src/game/shop-buy.js");
const GS = await import("../src/game/17-garage-style.js");
const ACC = await import("../src/game/account.js");
const ECO = await import("../src/game/economy.js");
const PD = await import("../src/game/property-data.js");
const { ui } = await import("../src/game/ctx.js");
const V = m["04"], P = m["05"], T = m["07"], LAW = m["11"];
// waits for the free saves still on their way (car-mods-save.js sends them one at a time), then lets other calls land
const settle = async (k = 4) => { await MS.modsIdle(); for (let i = 0; i < k; i++) await new Promise((res) => setTimeout(res, 15)); };
const D = await sign("Mods_D");
WL.change(D.id, 400000, "prize", "chk:fundD");
const paths = [], bodies = [], order = [];
const worldFetch = async (path, init) => {
  const p = String(path).replace(/^https?:\/\/[^/]+/, "");
  paths.push(p); try { bodies.push([p, JSON.parse(init && init.body)]); } catch (e) { bodies.push([p, null]); }
  order.push("send " + p);
  const res = await W.world.fetch(new Request("https://dd.test" + p, init));
  order.push("done " + p);
  return res;
};
let clientNow = 2_000_000_000_000;
const store = { v: null, getItem() { return this.v; }, setItem(k, v) { this.v = v; }, removeItem() { this.v = null; } };
const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
ACC.configure({ storage: store, fetch: worldFetch });
RG.configureRegister({ fetch: worldFetch });
OC.configureOwned({ fetch: worldFetch, now: () => clientNow, beacon: () => false });
ECO.configureEconomy({ fetch: worldFetch });
SB.configureShop({ fetch: worldFetch });
ECO.startEconomy();
PD.resolveDoors(PD.plotsFrom((await import("../src/game/dense-residential.js")).RES));
const garage = () => GS.garageState();
const gapi = () => ui.garageApi.current;
const press = (fn, arg) => SB.garagePress(garage(), fn, arg, () => gapi()[fn](arg));   // what GarageMenu.jsx does
const typeOf = (name) => T.TTYPES.find((t) => t.name === name && !t.taxi) || T.TTYPES.find((t) => t.name === name);
const shopRing = RG.SHOPS.find((s) => s.kind === "plates");
const driveTo = (v, s) => { v.pos.set(s.x, s.y || 0, s.z); v.vel.set(0, 0, 0); v.group.position.copy(v.pos); V.set_car(v); P.session.mode = "drive"; };
LAW.law.stars = 0;
RG.stepCarRegister(0.016);
expect(MS.modsSt.started, "the hooks are in from the first frame (car-register.js stepCarRegister)");

// a guest at Ayan Autos: changes the car, no call
ACC.playAsGuest();
const g = V.buildFromTraffic(typeOf("sedan"), 0x334455); g.origin = "street";
driveTo(g, shopRing);
paths.length = 0;
await press("paint", PAINTS[2]); await press("engine", 2); await press("neon", MOD_NEONS[3]); await settle();
expect(!paths.length && g.col === PAINTS[2] && g.mods.engine === 2 && g.mods.neon === MOD_NEONS[3], "a guest customizes a car for free: it changes, no API call", paths);

// signed in: register a stolen super car (sports: it can take a spoiler) and customize it
store.v = JSON.stringify({ token: D.token, name: "Mods_D" });
await ACC.loadSession(); await settle(5);
const sup = V.buildFromTraffic(typeOf("super"), 0x111111); sup.origin = "street";
driveTo(sup, shopRing);
RG.regKey(); await settle(5);
const oid = sup.ownedId;
expect(OC.own.out && OC.own.out.v === sup && oid > 0, "registered at Clean Plates: the super car is Mods_D's car out", OC.own.last);
P.session.mode = "garage";
const want = { col: PAINTS[9], rim: CS.RIMS[7], neon: CS.NEONS[6], finish: 3, tint: 2, spoiler: CS.canSpoiler(sup) ? 3 : 0, engine: 2, brakes: 3, handling: 2, nitro: true };
before = total(D); bodies.length = 0;
const steps = [["paint", want.col], ["rim", want.rim], ["neon", want.neon], ["finish", 3], ["tint", 2], ...(want.spoiler ? [["spoiler", 3]] : []), ["engine", 2], ["brakes", 3], ["handling", 2], ["nitro", true]];
const res = [];
for (const [fn, arg] of steps) res.push(await press(fn, arg));
await settle();
const cost = res.reduce((a, x) => a + (x.price || 0), 0);
L = look(oid);
const tagged = bodies.filter(([p, b]) => p === "/api/buy" && b && b.car && b.car.id === oid).length;
expect(res.every((x) => x.ok && x.saved) && tagged === steps.length && total(D) === before - cost && cost > 30000,
  `each paid press names the car and is saved (${steps.length} mods, $${cost.toLocaleString("en-US")})`, res.filter((x) => !x.saved));
expect(L.col === want.col && L.mods.rim === want.rim && L.mods.neon === want.neon && L.mods.finish === 3 && L.mods.tint === 2 && L.mods.spoiler === want.spoiler && L.mods.engine === 2 && L.mods.brakes === 3 && L.mods.handling === 2 && L.mods.nitro === true,
  "the car's row has the new look (paint, rims, neon, finish, tint, spoiler, engine, brakes, handling, nitro)", L);
expect(same(MS.lookOf(sup), L), "the row matches the car on the street exactly", [MS.lookOf(sup), L]);
// free changes are saved too
const saves0 = MS.modsSt.saves;
await press("brakes", 1); await press("tint", 0); await settle();
L = look(oid);
expect(MS.modsSt.saves === saves0 + 2 && L.mods.brakes === 1 && L.mods.tint === 0 && total(D) === before - cost, "free changes (brakes down to L1, tint STOCK) are saved, nothing charged", [MS.modsSt.last, L.mods]);
// a forged browser raises a level without paying: the server keeps the paid look
sup.mods.engine = 3;
r = await MS.modFree("engine");
expect(r && !r.ok && r.code === "unpaid" && look(oid).mods.engine === 2, "a modified browser saves engine L3 without paying: refused, the row keeps L2", r);
sup.mods.engine = 2;
// nitro off (free) and straight back on (paid) with no wait between the presses: the purchase waits for the free
// save, so the older look can't land after it and take the nitro just paid for off the row
order.length = 0;
const b3 = total(D), both = await Promise.all([press("nitro", false), press("nitro", true)]);
await settle();
const seq = order.filter((x) => /\/api\/(car\/mods|buy)$/.test(x)).join();
expect(both[0].free && both[1].ok && both[1].price > 0 && seq === "send /api/car/mods,done /api/car/mods,send /api/buy,done /api/buy" && look(oid).mods.nitro === true && total(D) === b3 - both[1].price,
  "nitro off, then straight back on: the free save lands first, the paid nitro stays on the row", [seq, look(oid).mods.nitro, both]);
const final = look(oid);
// sign out, sign in, take it out: the same car
P.session.mode = "foot";
await ACC.signOut(); await settle(4);
expect(!OC.own.out && !V.vehicles.includes(sup), "signing out: the car goes home");
D.token = (await W.call("/api/signin", { name: "Mods_D", password: "long enough 1" })).token;
store.v = JSON.stringify({ token: D.token, name: "Mods_D" });
await ACC.loadSession(); await settle(5);
const motel = PD.doorOf("motel");
P.player.pos.set(motel.x, 0, motel.z); P.session.mode = "foot";
await OC.takeOut(oid, "motel"); await settle(3);
let v = OC.own.out && OC.own.out.v;
const backOk = (x) => x && x !== sup && x.col === final.col && same(MS.lookOf(x), final) && x.plate === "MODSD" && x.spec && x.hubMat && x.hubMat.color.getHex() === final.mods.rim &&
  (!final.mods.spoiler || !!x.spoiler) && (final.mods.neon == null || (x.neon && x.neon.visible));
expect(backOk(v), "signed out and in, taken out at the motel: the same paint, rims, neon, finish, tint, spoiler, engine, brakes, handling, nitro and plates", v && [MS.lookOf(v), final, v.plate, !!v.spoiler]);
const spec0 = V.buildFromTraffic(typeOf("super"), 0x111111);
expect(v && v.spec.grip > spec0.spec.grip, "the handling upgrade is on the car again (more grip than a stock one)", v && [v.spec.grip, spec0.spec.grip]);
V.disposeVehicle(spec0);
// call it: the same again
P.session.mode = "foot"; V.set_car(V.ownCar);
OC.dropOut(true);
await api(D, "/api/car/home");
W.clock.t += CALL_COOLDOWN_MS + 1000; clientNow += CALL_COOLDOWN_MS + 1000; CC.callSt.cdUntil = 0;
r = await CC.callCar(oid); await settle(3);
v = OC.own.out && OC.own.out.v;
expect(r && r.ok && backOk(v), "called: it comes with the same look and plates", r);
CC.endCall && CC.endCall();
// the server no longer has it out (a stale trip): the purchase is refused and it's a plain car from then on
driveTo(v, shopRing); P.session.mode = "garage";
OC.own.out.trip += 7;
before = total(D);
r = await press("paint", PAINTS[0]); await settle();
expect(!r.ok && !OC.own.out && v.col === final.col && total(D) === before && V.vehicles.includes(v), "a purchase for a car the server doesn't have out: refused, nothing charged, it's a plain car now (still under you)", r);
// a street car: changes only that car, no car named
const st = V.buildFromTraffic(typeOf("sedan"), 0x223344); st.origin = "street";
driveTo(st, shopRing); P.session.mode = "garage";
bodies.length = 0;
const rows0 = W.db.prepare("SELECT id, look FROM vehicles ORDER BY id").all().map((x) => ({ ...x }));
r = await press("paint", PAINTS[4]); await press("engine", 1); await settle();
const named = bodies.filter(([p, b]) => p === "/api/buy" && b && b.car).length;
expect(r.ok && !r.saved && st.col === PAINTS[4] && !named && !paths.slice(-6).includes("/api/car/mods") && same(W.db.prepare("SELECT id, look FROM vehicles ORDER BY id").all().map((x) => ({ ...x })), rows0),
  "a street car customized signed in: paid, only that car changes, no car named, no row touched", r);
// a guest again: no calls
P.session.mode = "foot";
ACC.playAsGuest();
paths.length = 0;
driveTo(st, shopRing); P.session.mode = "garage";
await press("neon", MOD_NEONS[1]); await press("engine", 3); await settle();
expect(!paths.length, "a guest again: no API calls", paths);

console.log(fails ? `${fails} failure(s)` : "car mods checks passed");
process.exit(fails ? 1 : 0);

// check:register (online plan 35.2): registration shops, the chop shop and trackers, headless.
//  server (worker/vehicles.js through worker/world.js, real wallets): registering charges 15% of the catalogue value
//    (min $1,000) and adds the car with plates; refused when damaged >= 50%, wanted, no free slot, not enough money,
//    a can't-register model or flag, an unknown model, someone else's (or your own) registered car; buying a home adds
//    slots; parking lasts 24 h and then expires; the chop shop pays 10-20% once (reason carsale, an earning: $0 with the cheat flag), 4 minutes apart, 4 a day; every money move
//    has a ledger row; signed out is refused.
//  client (the real game): the shops stand on dry, level, open ground by a road on the new map and are on a
//    signed-in player's map only; a guest at a shop gets "sign in" and makes no API call (and no trackers);
//    E at a shop registers through the API end to end, and the chop shop sells and the car goes; a tracker adds a
//    star after 30 s with police near, none once you've lost them.
// Exit code 1 on any failure.   npm run check:register
import { makeWorld } from "./worker-harness.mjs";
import { streetValues, streetValue } from "../src/game/vehicle-values.js";
import { chopShare, regFee, PARK_MS, CHOP_COOLDOWN_MS, CHOP_DAILY } from "../worker/vehicles.js";
import { EARNINGS } from "../worker/money.js";
import { EARNER_REASONS } from "../worker/leaderboards.js";

let fails = 0;
const fail = (m) => { fails++; console.log("FAIL " + m); };
const ok = (m) => console.log("ok   " + m);
const expect = (c, m, info) => (c ? ok(m) : fail(m + (info !== undefined ? ": " + JSON.stringify(info) : "")));

// ---------- fee and chop math ----------
expect(Object.entries(streetValues).every(([, q]) => regFee(q.value) === Math.max(1000, Math.round(q.value * 0.15)) && q.fee === regFee(q.value)), "fee = 15% of value, min $1,000, same as the 35.1 catalogue");
expect(regFee(6000) === 1000 && regFee(16000) === 2400 && regFee(360000) === 54000, "fee examples: van $1,000 (minimum), sedan $2,400, supercar $54,000");
const shares = [];
for (const t of ["Beater", "Everyday", "Sport", "Exotic"]) for (const d of [0, 25, 49, 80, 99]) shares.push(chopShare(t, d));
expect(shares.every((p) => p >= 0.1 && p <= 0.2), "chop share always 10-20%", shares);
expect(CHOP_COOLDOWN_MS >= 240 * 1000 && CHOP_DAILY <= 4, "chop pace: a sale at most every 4 minutes, at most 4 a day", [CHOP_COOLDOWN_MS, CHOP_DAILY]);
expect(EARNINGS.has("carsale") && EARNER_REASONS.includes("carsale"), "a chop sale's reason (carsale) is an earning (cheat flag) and counted by the Earners board and stats");
expect(chopShare("Sport", 10) === chopShare("Sport", 10) && chopShare("Beater", 0) > chopShare("Exotic", 0), "chop share is deterministic (by tier and damage)");

// ---------- server ----------
const W = await makeWorld();
const WL = W.world.wallet;
const sign = async (n) => { const r = await W.call("/api/signup", { name: n, password: "long enough 1" }); r.id = W.sql.exec("SELECT id FROM users WHERE name = ?", n).toArray()[0].id; return r; };
const A = await sign("Plates_A"), B = await sign("Plates_B"), C = await sign("Plates_C");
const total = (u) => { const b = WL.balance(u.id); return b.cash + b.bank; };
let n = 0;
const carOf = (model, extra = {}) => ({ key: "chk" + String(++n).padStart(6, "0"), model, col: 0x336699, mods: { engine: 2, nitro: true }, damage: 10, wanted: 0, flags: { street: true }, ...extra });
const reg = (u, c) => W.call("/api/car/register", { token: u.token, car: c });
WL.change(A.id, 100000, "prize", "chk:fundA");
let before = total(A);
const sedan = carOf("sedan");
let r = await reg(A, sedan);
expect(r.ok && r.fee === 2400 && total(A) === before - 2400, "registering a sedan charges $2,400 (15% of $16,000)", [r, before - total(A)]);
expect(r.ok && /^PLATES/.test(r.plate) && r.home === "motel", "the car gets plates with the username and the motel room's slot", r);
const sedanId = r.id;
let list = await W.call("/api/cars", { token: A.token });
expect(list.ok && list.cars.length === 1 && list.cars[0].model === "sedan" && list.cars[0].look.col === 0x336699 && list.cars[0].look.mods.engine === 2 && list.cars[0].status === "registered" && list.slots.total === 1 && list.slots.used === 1, "it is on the garage list with its colour and mods", list);
r = await reg(A, carOf("pickup"));
expect(!r.ok && r.code === "slot" && r.canPark, "no free garage slot: refused, parking offered", r);
r = await reg(A, sedan);
expect(!r.ok && total(A) === before - 2400, "the same car can't be registered twice (nothing charged)", r);
r = await reg(A, carOf("sedan", { regId: sedanId }));
expect(!r.ok && /already own/.test(r.error), "your own registered car: refused", r);
r = await reg(B, carOf("sedan", { regId: sedanId }));
expect(!r.ok && /Another player/.test(r.error), "another player's registered car: refused", r);
// slots from homes
r = await W.call("/api/home/buy", { token: A.token, id: "apt-ridge-1" });
expect(r.ok, "Plates_A buys an apartment (2 more slots)", r);
before = total(A);
r = await reg(A, carOf("pickup"));
expect(r.ok && r.home === "apt-ridge-1" && r.fee === 3600 && total(A) === before - 3600 && r.slots.total === 3 && r.plate === "PLATES 2", "an owned home's garage gives a free slot (pickup $3,600)", r);
// refusals, nothing charged
before = total(A);
for (const [c, code, what] of [
  [carOf("sedan", { damage: 50 }), "damage", "damaged 50%"],
  [carOf("sedan", { damage: 49 }), null, "damaged 49% is fine"],
  [carOf("sedan", { wanted: 1 }), "wanted", "wanted"],
  [carOf("sedan", { flags: { street: true, police: true } }), "flag", "a police car"],
  [carOf("sedan", { flags: { street: true, cheatSpawned: true } }), "flag", "a cheat-spawned car"],
  [carOf("sedan", { flags: { street: true, stolenWithCheats: true } }), "flag", "stolen with cheats on"],
  [carOf("sedan", { flags: { street: true, minigame: true } }), "flag", "a minigame car"],
  [carOf("sedan", { flags: { street: true, raceEvent: true } }), "flag", "a race event car"],
  [carOf("sedan", { flags: { street: true, mission: true } }), "flag", "a mission car"],
  [carOf("sedan", { flags: {} }), "flag", "not a street car"],
  [carOf("helicopter"), "flag", "an unknown model"],
  [carOf("toString"), "flag", "a prototype name as model"],
  [carOf("sedan", { key: "x" }), "car", "a bad car key"],
  [carOf("sedan", { damage: "lots" }), "car", "damage that isn't a number"],
]) {
  const b0 = total(A);
  r = await reg(A, c);
  if (code === null) expect(r.ok && total(A) === b0 - 2400, `${what}: registered`, r);
  else expect(!r.ok && r.code === code && total(A) === b0, `${what}: refused (${r.error})`, r);
}
r = await reg(B, carOf("super"));
expect(!r.ok && r.code === "money" && r.canPark && /54,000/.test(r.error) && total(B) === 1000, "not enough money: refused, parking offered, nothing taken", r);
// minimum fee
WL.change(C.id, 5000, "prize", "chk:fundC");
before = total(C);
r = await reg(C, carOf("van"));
expect(r.ok && r.fee === 1000 && total(C) === before - 1000, "a $6,000 van pays the $1,000 minimum", r);
// temporary parking for 24 real hours
const parked = carOf("super", { damage: 70 });
r = await W.call("/api/car/park", { token: B.token, car: parked });
expect(r.ok && r.until === W.clock.t + PARK_MS && total(B) === 1000, "no money: park it at home for 24 h (free)", r);
list = await W.call("/api/cars", { token: B.token });
expect(list.cars.length === 1 && list.cars[0].status === "parked" && list.slots.used === 0, "the parked car is on the list and uses no slot", list);
r = await W.call("/api/car/park", { token: B.token, car: parked });
expect(!r.ok, "the same car can't be parked twice", r);
r = await W.call("/api/car/park", { token: B.token, car: carOf("sedan", { wanted: 2 }) });
expect(!r.ok && r.code === "wanted", "no parking while wanted", r);
r = await W.call("/api/car/park", { token: B.token, car: carOf("taxi") });
const r3 = await W.call("/api/car/park", { token: B.token, car: carOf("bus") });
expect(r.ok && !r3.ok && r3.code === "parkfull", "at most 2 cars parked for the day", [r, r3]);
W.clock.t += PARK_MS - 1000;
list = await W.call("/api/cars", { token: B.token });
expect(list.cars.filter((c) => c.status === "parked").length === 2, "still there after 23:59:59", list.cars.length);
W.clock.t += 2000;
list = await W.call("/api/cars", { token: B.token });
expect(list.cars.length === 0, "gone after 24 hours", list);
expect(W.db.prepare("SELECT COUNT(*) AS n FROM vehicles WHERE owner = ? AND status = 'expired'").get(B.id).n === 2, "the expired rows stay as a record");
// chop shop
before = total(C);
const hot = carOf("muscle", { damage: 30 });
r = await W.call("/api/car/chop", { token: C.token, car: hot });
const want = Math.round(85000 * chopShare("Sport", 30));
expect(r.ok && r.paid === want && r.pct >= 0.1 && r.pct <= 0.2 && total(C) === before + want, `the chop shop pays ${r.pct * 100}% ($${want})`, r);
before = total(C);
r = await W.call("/api/car/chop", { token: C.token, car: hot });
expect(!r.ok && total(C) === before, "the same car pays once", r);
r = await W.call("/api/car/chop", { token: C.token, car: carOf("sedan") });
expect(!r.ok && r.code === "cooldown" && total(C) === before, "a second sale right away waits", r);
W.clock.t += 120 * 1000;
r = await W.call("/api/car/chop", { token: C.token, car: carOf("sedan") });
expect(!r.ok && r.code === "cooldown" && total(C) === before, "and still waits 2 minutes later (4-minute cooldown)", r);
W.clock.t += CHOP_COOLDOWN_MS;
r = await W.call("/api/car/chop", { token: C.token, car: carOf("van", { damage: 90 }) });
expect(r.ok && r.paid >= 600 && r.paid <= 1200, "after the cooldown it buys again (a wrecked-ish van: 10-20% of $6,000)", r);
r = await W.call("/api/car/chop", { token: C.token, car: carOf("sedan", { regId: sedanId }) });
expect(!r.ok && /Another player/.test(r.error), "another player's registered car can't be chopped", r);
r = await W.call("/api/car/chop", { token: C.token, car: carOf("sedan", { flags: { street: true, police: true } }) });
expect(!r.ok && r.code === "flag", "police cars can't be chopped", r);
// the ledger
const led = (u) => W.db.prepare("SELECT reason, source, amount FROM ledger WHERE user_id = ? ORDER BY id").all(u.id);
const la = led(A).filter((x) => x.reason === "registration"), lc = led(C);
expect(la.length === 3 && la.every((x) => x.source.startsWith("reg:") && x.amount < 0), "a ledger row for each registration (3)", la);
expect(lc.filter((x) => x.reason === "carsale" && x.source.startsWith("chop:")).length === 2 && !lc.some((x) => x.reason === "sale") && lc.filter((x) => x.reason === "registration").length === 1, "a ledger row for each chop sale (2, reason carsale) and C's registration", lc);
expect(!led(B).some((x) => x.reason === "registration" || x.reason === "sale" || x.reason === "carsale"), "refusals and parking leave no money rows");
r = await W.raw("/api/car/register", { token: "", car: carOf("sedan") });
expect(r.status === 401, "signed out: refused", r.json);
// the daily cap: C has sold 2 today; 2 more (a cooldown apart), then the shop says no until a day has passed
for (let i = 0; i < CHOP_DAILY - 2; i++) {
  W.clock.t += CHOP_COOLDOWN_MS;
  r = await W.call("/api/car/chop", { token: C.token, car: carOf("sedan") });
  expect(r.ok, `chop sale ${i + 3} of ${CHOP_DAILY} today`, r);
}
W.clock.t += CHOP_COOLDOWN_MS;
before = total(C);
r = await W.call("/api/car/chop", { token: C.token, car: carOf("sedan") });
expect(!r.ok && r.code === "cooldown" && /enough/.test(r.error) && total(C) === before, `a ${CHOP_DAILY + 1}th chop sale in a day is refused`, r);
W.clock.t += 24 * 3600 * 1000;
r = await W.call("/api/car/chop", { token: C.token, car: carOf("sedan") });
expect(r.ok, "a day later the chop shop buys again", r);
// the cheat flag: a chop sale is an earning, so it pays $0 and the car isn't taken
const E = await sign("Plates_E");
await W.raw("/api/cheats", { token: E.token, on: true });
before = total(E);
const hotE = carOf("sedan");
r = await W.call("/api/car/chop", { token: E.token, car: hotE });
expect(!r.ok && r.code === "cheats" && total(E) === before, "with the cheat flag on, the chop shop pays nothing", r);
expect(!W.db.prepare("SELECT COUNT(*) AS n FROM vehicles WHERE owner = ?").get(E.id).n && !led(E).some((x) => x.reason === "carsale"), "and leaves no sold car or money row");

// ---------- client ----------
const { bootGame } = await import("./headless.mjs");
const m = await bootGame();
const RG = await import("../src/game/car-register.js");
const ACC = await import("../src/game/account.js");
const GPS = await import("../src/game/gps.js");
const CL = await import("../src/game/01-city-layout.js");
const RS = await import("../src/game/road-surface.js");
const RN = await import("../src/game/road-net.js");
const CB = await import("../src/game/02-city-build.js");
const { NEWMAP } = await import("../src/game/map-mode.js");
const V = m["04"], P = m["05"], T = m["07"], LAW = m["11"];
expect(NEWMAP, "the new map is on");
expect(RG.SHOPS.filter((s) => s.kind === "plates").length >= 2 && RG.SHOPS.filter((s) => s.kind === "chop").length === 1, "2-3 Clean Plates shops and one chop shop");
expect(RG.SHOPS.every((s) => !/gta|rockstar|los santos|claude|anthropic|openai|codex/i.test(s.name)), "original names");
const otherPlaces = GPS.gpsPlaces().filter((p) => !p.id.startsWith("reg:")).map((p) => [p.id, p.at && p.at()]).filter((p) => p[1]);
for (const s of RG.SHOPS) {
  const wet = [0, 1, 2, 3, 4, 5, 6, 7].some((a) => RS.wetStep(s.x + 7 * Math.cos(a), s.z + 7 * Math.sin(a))) || RS.wetStep(s.x, s.z);
  const solid = CL.nearColliders(s.x, s.z, RG.SHOP_R + 2).filter((c) => !c.off && (c.y0 || 0) < 2.5 && Math.hypot(Math.max(c.x0 - s.x, 0, s.x - c.x1), Math.max(c.z0 - s.z, 0, s.z - c.z1)) < RG.SHOP_R + 0.5);
  const y0 = CB.landHeightAt(s.x, s.z, 50);
  const tilt = Math.max(...[0, 1, 2, 3, 4, 5, 6, 7].map((a) => Math.abs(CB.landHeightAt(s.x + 4 * Math.cos(a), s.z + 4 * Math.sin(a), 50) - y0)));
  const road = RN.nearestRoad(s.x, s.z, 40), E = road && RN.NET.edges[road.e];
  const close = otherPlaces.filter(([, xz]) => Math.hypot(xz[0] - s.x, xz[1] - s.z) < 15).map(([id]) => id);
  expect(!wet && !solid.length && tilt < 0.4 && E && road.d - E.w / 2 < 18 && !close.length, `${s.name} at ${s.x}, ${s.z}: dry, open, level, by a road, clear of other places`, { wet, solid: solid.length, tilt, road: road && road.d, close });
}
// the map: signed in only
const signIn = () => Object.assign(ACC.account, { state: "signed", guest: false, name: "Plates_D" });
const asGuest = () => Object.assign(ACC.account, { state: "guest", guest: true, name: null });
asGuest();
expect(!GPS.mapPlaces().some((p) => p.id.startsWith("reg:")), "a guest's map has no shops (guest play unchanged)");
signIn();
const pins = GPS.mapPlaces().filter((p) => p.id.startsWith("reg:"));
expect(pins.length === RG.SHOPS.length && pins.every((p) => (p.use === "plates" || p.use === "chop") && GPS.USES[p.use]), "a signed-in player's map shows every shop with its use", pins.map((p) => [p.name, p.use]));
expect(GPS.filterPlaces(GPS.mapPlaces(), "clean plates").length >= 2 && GPS.filterPlaces(GPS.mapPlaces(), "chop").length >= 1, "the GPS search finds them");
expect(RG.SHOPS.every((s) => s.ring && s.sign) || (RG.stepCarRegister(0), RG.SHOPS.every((s) => s.ring && s.sign)), "each shop has its ring and sign in the scene");

// a car at a shop
const D = await sign("Plates_D");
WL.change(D.id, 50000, "prize", "chk:fundD");
const store = { v: JSON.stringify({ token: D.token, name: "Plates_D" }), getItem() { return this.v; }, setItem(k, v) { this.v = v; }, removeItem() { this.v = null; } };
ACC.configure({ storage: store });
const apiPaths = [];
RG.configureRegister({ fetch: async (path, init) => { apiPaths.push(path); return W.world.fetch(new Request("https://dd.test" + path, init)); } });
const typeOf = (name) => T.TTYPES.find((t) => t.name === name);
function driveTo(v, s) {
  v.pos.set(s.x, s.y || 0, s.z); v.vel.set(0, 0, 0); v.group.position.copy(v.pos);
  V.set_car(v); P.session.mode = "drive";
}
const settle = () => new Promise((res) => setTimeout(res, 30));
const shop = RG.SHOPS.find((s) => s.kind === "plates"), chopShop = RG.SHOPS.find((s) => s.kind === "chop");
LAW.law.stars = 0;
// guest at a shop: no API call, no tracker
asGuest();
const g1 = V.buildFromTraffic(typeOf("super"), 0xff0000); g1.origin = "street";
driveTo(g1, shop);
RG.meetCar(g1);
const calls0 = RG.regState.calls;
const gh = RG.regHint("E"), gk = RG.regKey();
await settle();
expect(/SIGN IN/.test(gh) && gk && RG.regState.calls === calls0 && apiPaths.length === 0 && !g1.tracker, "a guest at a shop: \"sign in to register\", no API call, no tracker", { gh, calls: RG.regState.calls - calls0 });
signIn();
// register end to end
const s1 = V.buildFromTraffic(typeOf("sedan"), 0x2244aa); s1.origin = "street";
driveTo(s1, shop);
const h1 = RG.regHint("E");
before = total(D);
expect(/REGISTER THIS CAR \(\$2,400\)/.test(h1), "the prompt offers registration with the fee", h1);
RG.regKey(); await settle();
expect(RG.regState.last && RG.regState.last.ok && s1.plate === "PLATES" && s1.regId > 0 && total(D) === before - 2400 && apiPaths.at(-1) === "/api/car/register", "E at Clean Plates registers it through the API (plates, $2,400)", RG.regState.last);
// no slot now: the shop offers parking, E parks it, the car goes
const s2 = V.buildFromTraffic(typeOf("pickup"), 0x444444); s2.origin = "street";
driveTo(s2, shop);
RG.regKey(); await settle();
expect(RG.regState.last && RG.regState.last.code === "slot" && /PARK IT AT HOME/.test(RG.regHint("E")), "no free slot: the shop says why and offers parking", [RG.regState.last, RG.regHint("E")]);
RG.regKey(); await settle();
expect(RG.regState.last && RG.regState.last.ok && RG.regState.last.until && s2.regGone && P.session.mode === "exit", "E again parks it for 24 h and you step out", RG.regState.last);
P.session.mode = "foot";
RG.stepCarRegister(0.016);
expect(!V.vehicles.includes(s2) && V.car === V.ownCar, "the parked car leaves the street");
// wanted at the shop
const s3 = V.buildFromTraffic(typeOf("taxi"), 0xf2c12e); s3.origin = "street";
driveTo(s3, shop); LAW.law.stars = 2;
RG.regKey(); await settle();
expect(RG.regState.last && !RG.regState.last.ok && RG.regState.last.code === "wanted", "with stars the shop says lose the police", RG.regState.last);
LAW.law.stars = 0;
// a car that isn't a street car (a race loaner / the player's own car)
driveTo(V.ownCar, shop);
RG.regKey(); await settle();
expect(RG.regState.last && !RG.regState.last.ok && RG.regState.last.code === "flag", "your own starter car isn't a street car: refused with the reason", RG.regState.last);
// chop shop end to end
const s4 = V.buildFromTraffic(typeOf("muscle"), 0x111111); s4.origin = "street"; s4.health = 80;
driveTo(s4, chopShop);
expect(/SELL TO THE CHOP SHOP/.test(RG.regHint("E")), "the chop shop's prompt", RG.regHint("E"));
before = total(D);
RG.regKey(); await settle();
const paid = RG.regState.last && RG.regState.last.paid;
expect(RG.regState.last && RG.regState.last.ok && paid >= 8500 && paid <= 17000 && total(D) === before + paid && s4.regGone, "E at Rustbucket Salvage sells it for 10-20% of $85,000", RG.regState.last);
P.session.mode = "foot"; RG.stepCarRegister(0.016);
// trackers
const quiet = { x: chopShop.x, z: chopShop.z };
const cop = { kind: "police", wreck: false, pos: { x: 0, z: 0 } };
const t1 = V.buildFromTraffic(typeOf("super"), 0xffffff); t1.origin = "street";
driveTo(t1, quiet); RG.meetCar(t1);
t1.tracker = { t: RG.TRACK_S, done: false };
const realCops = RG.copsNear(quiet.x, quiet.z);
cop.pos = { x: quiet.x + 60, z: quiet.z };
V.vehicles.push(cop);
LAW.law.stars = 0;
for (let i = 0; i < 29; i++) RG.stepTracker(t1, 1);
const at29 = LAW.law.stars;
for (let i = 0; i < 2; i++) RG.stepTracker(t1, 1);
expect(at29 === 0 && LAW.law.stars === 1 && t1.tracker.done, "a tracker with police near: a star after 30 s, not before", { at29, now: LAW.law.stars });
V.vehicles.splice(V.vehicles.indexOf(cop), 1);
LAW.law.stars = 0; LAW.law.heat = 0;
const t2 = V.buildFromTraffic(typeOf("super"), 0xffffff); t2.origin = "street";
driveTo(t2, quiet); RG.meetCar(t2);
t2.tracker = { t: RG.TRACK_S, done: false };
for (let i = 0; i < 31; i++) RG.stepTracker(t2, 1);
expect(!realCops && LAW.law.stars === 0 && t2.tracker.done, "lost the cops (none within 200 m): no star after 30 s", { realCops, stars: LAW.law.stars });
const t3 = V.buildFromTraffic(typeOf("super"), 0xffffff); t3.origin = "street";
driveTo(t3, quiet); RG.meetCar(t3); t3.tracker = { t: RG.TRACK_S, done: false };
P.session.mode = "foot";
for (let i = 0; i < 40; i++) RG.stepTracker(t3, 1);
expect(t3.tracker.t === RG.TRACK_S && !t3.tracker.done, "out of the car the tracker waits");
// some Sport/Exotic street cars carry one, never cheaper cars
let withT = 0;
for (let i = 0; i < 20; i++) { const v = V.buildFromTraffic(typeOf("super"), 0); v.origin = "street"; RG.meetCar(v); if (v.tracker) withT++; V.disposeVehicle(v); }
let cheapT = 0;
for (let i = 0; i < 10; i++) { const v = V.buildFromTraffic(typeOf("sedan"), 0); v.origin = "street"; RG.meetCar(v); if (v.tracker) cheapT++; V.disposeVehicle(v); }
expect(withT > 0 && withT < 20 && cheapT === 0, `some supercars carry a tracker (${withT} of 20), sedans don't`);
expect(streetValue("super").tier === "Exotic" && streetValue("muscle").tier === "Sport", "trackers go on the Sport and Exotic tiers");

console.log(fails ? `${fails} failure(s)` : "register checks passed");
process.exit(fails ? 1 : 0);

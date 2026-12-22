// check:locker (online plan 36.3): weapon lockers in your homes.
//  server (worker/lockers.js through worker/world.js /api/lockers, /api/locker/store, /api/locker/take, /api/load):
//    every home's locker has its tier's slots (motel 2, apartment 4, house 6, villa 8, mansion 12); store and take;
//    a full locker refuses; each home's locker is separate; only guns you own go in (a pickup, melee, an unknown id,
//    the iamgod loadout: refused); nothing goes in while iamgod is on; each gun sits in one locker at a time; rounds
//    are capped per gun; a swap puts the carried gun in the slot it takes from (both halves checked first); a home you
//    don't own has no locker for you, a sold home's guns can still be taken out; /api/load leaves guns in a locker out
//    of what you carry; it all survives sign-out and sign-in; no token, no locker.
//  client (the real game booted headless, signed in for real): the locker beside your home's door (dry, clear, out of
//    the garage door's reach), E opens it, Store / Take / Swap with the carry limit (36.2), rounds go in and come back,
//    cheats and pickups refused, the gun shop says IN YOUR LOCKER and won't hand a stored gun back, the respawn kit
//    leaves it there, sign-out and sign-in keep it in the locker; a guest sees nothing and makes no locker call.
//  36.4 stage gate (death and arrest weapon rules, worker/losses.js weaponLoss, src/game/death-weapons.js):
//    server: a death revokes the gun that dropped from your hand, an arrest the guns you carried (not melee, not guns
//    in a locker, not guns you don't own), once per event id (a second report of the same event is refused);
//    client: buy, store, die: the locker is still full, the gun in your hand lies on the ground for 60 s (you or a
//    friend can take it; a street pickup, never yours) then it's gone, every carried gun loses half its rounds, the
//    respawn gives no free kit or top-up; arrest: the police take every carried gun but melee (server ownership
//    revoked once), locker guns stay; iamgod: only the guns you had before it are reported; the cheat loadout can't be
//    stored; a minigame death changes nothing; a guest dies and is busted as before with zero API calls.
// Exit code 1 on any failure.   npm run check:locker
import { makeWorld } from "./worker-harness.mjs";
import { bootGame } from "./headless.mjs";
import { LOCKER_AMMO, LOCKERS_SCHEMA, slotsOf } from "../worker/lockers.js";
import { MIGRATIONS } from "../worker/db.js";
import { GUNS } from "../worker/prices.js";
import { PROPERTIES } from "../src/game/property-data.js";

let fails = 0, n = 0;
const fail = (m) => { fails++; console.log("FAIL " + m); };
const expect = (c, m, info) => { n++; if (c) console.log("ok   " + m); else fail(m + (info !== undefined ? ": " + JSON.stringify(info).slice(0, 500) : "")); };
const guard = async (name, fn) => { try { await fn(); } catch (e) { fail(`${name}: ${e.stack || e.message}`); } };

const W = await makeWorld();
const { call, db } = W;
const idOf = (nm) => db.prepare("SELECT id FROM users WHERE name = ?").get(nm).id;
const rowsOf = (nm) => db.prepare("SELECT home, slot, weapon, ammo FROM lockers WHERE user_id = ? ORDER BY home, slot").all(idOf(nm));
const homeIn = (r, id) => (r && r.homes || []).find((h) => h.id === id);
const items = (r, id) => (homeIn(r, id) ? homeIn(r, id).items.map((x) => x.weapon).join() : null);

/* ---------------- server ---------------- */
await guard("tiers", async () => {
  const want = { motel: 2, apartment: 4, house: 6, villa: 8, mansion: 12 };
  const bad = PROPERTIES.filter((p) => slotsOf(p.id) !== want[p.kind]).map((p) => [p.id, p.kind, slotsOf(p.id)]);
  expect(!bad.length, "slots by tier: motel 2, apartment 4, house 6, villa 8, mansion 12 (every home in the catalogue)", bad);
  const guns = Object.keys(GUNS);
  expect(guns.every((g) => LOCKER_AMMO[g] > 0) && Object.keys(LOCKER_AMMO).every((g) => g in GUNS), "every gun for sale has a stored-rounds cap", LOCKER_AMMO);
});

let A;
await guard("server: store and take", async () => {
  A = await call("/api/signup", { name: "Locker_A", password: "long enough 1" });
  const uid = idOf("Locker_A");
  W.world.wallet.change(uid, 3_000_000, "prize", "test:locker");
  for (const g of ["pistol", "smg", "rifle", "shotgun", "sniper"]) {
    const r = await call("/api/buy", { token: A.token, kind: "weapon", item: g, id: "lk-buy-" + g });
    if (!r.ok) fail("couldn't buy the " + g + ": " + JSON.stringify(r));
  }
  let r = await call("/api/lockers", { token: A.token });
  expect(r.ok && r.homes.length === 1 && homeIn(r, "motel") && homeIn(r, "motel").slots === 2 && !homeIn(r, "motel").items.length && !r.stored.length,
    "a new player has the motel locker: 2 empty slots", r);
  r = await call("/api/locker/store", { token: A.token, home: "motel", weapon: "pistol", ammo: 57 });
  expect(r.ok && r.slot === 0 && r.ammo === 57 && items(r, "motel") === "pistol" && r.stored.join() === "pistol", "store the pistol with 57 rounds: motel slot 1", r);
  r = await call("/api/locker/store", { token: A.token, home: "motel", weapon: "smg", ammo: 999999 });
  expect(r.ok && r.slot === 1 && r.ammo === LOCKER_AMMO.smg, `rounds are capped per gun (the SMG keeps ${LOCKER_AMMO.smg}, not 999,999)`, r);
  r = await call("/api/locker/store", { token: A.token, home: "motel", weapon: "rifle", ammo: 30 });
  expect(!r.ok && r.full && /full/i.test(r.error) && rowsOf("Locker_A").length === 2, "a full locker refuses (the motel's 2 slots are taken)", r);
  for (const ammo of [-5, "lots", 1.7e308, null]) {
    const q = await call("/api/locker/store", { token: A.token, home: "motel", weapon: "pistol", ammo });
    if (q.ok) fail("a bad ammo number was stored: " + JSON.stringify(q));
  }
  r = await call("/api/locker/take", { token: A.token, home: "motel", slot: 0 });
  expect(r.ok && r.weapon === "pistol" && r.ammo === 57 && items(r, "motel") === "smg" && r.stored.join() === "smg", "take the pistol out: it comes back with its 57 rounds", r);
  r = await call("/api/locker/take", { token: A.token, home: "motel", slot: 0 });
  expect(!r.ok && /empty/i.test(r.error), "an empty slot gives nothing", r);
  r = await call("/api/locker/store", { token: A.token, home: "motel", weapon: "pistol", ammo: -12 });
  expect(r.ok && r.ammo === 0 && r.slot === 0, "a negative round count is stored as 0", r);
  r = await call("/api/locker/store", { token: A.token, home: "motel", weapon: "pistol", ammo: 10 });
  expect(!r.ok, "a gun already in a locker can't go in again", r);
});

await guard("server: what can't go in", async () => {
  const q = await call("/api/locker/take", { token: A.token, home: "motel", slot: 1 });   // make room: the SMG out
  const bad = [];
  for (const weapon of ["rpg", "revolver", "bat", "axe", "fists", "laser", "__proto__", "toString", 7, null]) {
    const x = await call("/api/locker/store", { token: A.token, home: "motel", weapon, ammo: 10 });
    if (x.ok) bad.push([weapon, x]);
  }
  expect(q.ok && !bad.length && rowsOf("Locker_A").length === 1, "refused: guns you don't own (rocket launcher, revolver), melee, unknown ids", bad);
  let r = await call("/api/locker/store", { token: A.token, home: "motel", weapon: "rpg", ammo: 10 });
  expect(!r.ok && r.notYours && /only guns you own/i.test(r.error), "  a gun you don't own: \"Only guns you own go in your locker.\"", r);
  r = await call("/api/locker/store", { token: A.token, home: "motel", weapon: "bat" });
  expect(!r.ok && /melee/i.test(r.error), "  melee: \"Melee weapons stay with you.\"", r);
  r = await call("/api/locker/store", { token: A.token, home: "house-pine", weapon: "rifle", ammo: 10 });
  expect(!r.ok && /don't have a locker/i.test(r.error), "a home you don't own: no locker there", r);
  // iamgod on (the cheat flag's on_now): nothing goes in; taking out still works
  await call("/api/cheats", { token: A.token, on: true });
  r = await call("/api/locker/store", { token: A.token, home: "motel", weapon: "smg", ammo: 30 });
  expect(!r.ok && r.cheats && /cheats off/i.test(r.error), "iamgod on: nothing can be stored (the server's cheat flag)", r);
  r = await call("/api/locker/take", { token: A.token, home: "motel", slot: 0 });
  expect(r.ok && r.weapon === "pistol", "  taking out still works with cheats on", r);
  await call("/api/cheats", { token: A.token, on: false });
  r = await call("/api/locker/store", { token: A.token, home: "motel", weapon: "pistol", ammo: 40 });
  const r2 = await call("/api/locker/store", { token: A.token, home: "motel", weapon: q.weapon || "smg", ammo: 300 });
  expect(r.ok && r2.ok, "iamgod off: storing works again (the 10-minute no-earnings cool-down doesn't close lockers)", [r, r2]);
  for (const path of ["/api/lockers", "/api/locker/store", "/api/locker/take"]) {
    const res = await W.raw(path, { home: "motel", weapon: "pistol", slot: 0 });
    if (res.status !== 401 || (res.json && res.json.ok)) fail("no token should be refused at " + path + ": " + res.text);
  }
  expect(true, "no token: 401 on every locker route");
});

await guard("server: homes, swaps, load", async () => {
  const uid = idOf("Locker_A");
  for (const id of ["apt-ridge-1", "house-orchard", "villa-cedar"]) {
    const r = await call("/api/home/buy", { token: A.token, id });
    if (!r.ok) fail("couldn't buy " + id + ": " + JSON.stringify(r));
  }
  let r = await call("/api/lockers", { token: A.token });
  const sizes = Object.fromEntries(r.homes.map((h) => [h.id, h.slots]));
  expect(sizes.motel === 2 && sizes["apt-ridge-1"] === 4 && sizes["house-orchard"] === 6 && sizes["villa-cedar"] === 8 && r.homes.length === 4,
    "each home you own has its locker: motel 2, apartment 4, house 6, villa 8", sizes);
  r = await call("/api/locker/store", { token: A.token, home: "apt-ridge-1", weapon: "rifle", ammo: 120 });
  expect(r.ok && items(r, "apt-ridge-1") === "rifle" && items(r, "motel") === "pistol,smg" && !items(r, "house-orchard"), "separate lockers: the rifle in the apartment, the pistol and SMG at the motel", r.homes);
  r = await call("/api/locker/store", { token: A.token, home: "house-orchard", weapon: "rifle", ammo: 120 });
  expect(!r.ok && r.already, "the rifle can't also go in the house's locker (one gun, one locker)", r);
  // a swap: take the SMG out of the motel, the shotgun goes into its slot
  r = await call("/api/locker/take", { token: A.token, home: "motel", slot: 1, put: { weapon: "shotgun", ammo: 5000 } });
  expect(r.ok && r.weapon === "smg" && r.put && r.put.weapon === "shotgun" && r.put.ammo === LOCKER_AMMO.shotgun && homeIn(r, "motel").items.find((x) => x.slot === 1).weapon === "shotgun",
    "a swap: the SMG out, the shotgun into the same slot (its rounds capped)", r);
  const before = JSON.stringify(rowsOf("Locker_A"));
  for (const put of [{ weapon: "rpg", ammo: 1 }, { weapon: "rifle", ammo: 1 }, { weapon: "bat" }, "x"]) {
    const q = await call("/api/locker/take", { token: A.token, home: "motel", slot: 0, put });
    if (q.ok) fail("a bad swap went through: " + JSON.stringify([put, q]));
  }
  expect(JSON.stringify(rowsOf("Locker_A")) === before, "a swap with a gun you don't own, one already in a locker, or melee: refused, nothing moved");
  // the load leaves guns in a locker out of what you carry
  await call("/api/save", { token: A.token, data: { hp: 90, weapons: { pistol: [12, 40], smg: [30, 90], rifle: [30, 90], shotgun: [6, 24], sniper: [5, 10], bat: [0, 0] } }, final: true });
  r = await call("/api/load", { token: A.token });
  const w = (r.save && r.save.weapons) || {};
  expect(r.ok && r.stored.join() === "pistol,rifle,shotgun" && w.smg && w.sniper && w.bat && !w.pistol && !w.rifle && !w.shotgun,
    "load: guns in a locker aren't carried (pistol, rifle, shotgun stay put), the rest come back", { stored: r.stored, w });
  r = await call("/api/guns", { token: A.token });
  expect(r.ok && r.stored.join() === "pistol,rifle,shotgun" && r.guns.includes("pistol"), "/api/guns says which of your guns are in a locker", r);
  // a sold home: its guns can still be taken out, nothing goes in
  r = await call("/api/home/sell", { token: A.token, id: "apt-ridge-1" });
  if (!r.ok) fail("couldn't sell the apartment: " + JSON.stringify(r));
  r = await call("/api/lockers", { token: A.token });
  const sold = homeIn(r, "apt-ridge-1");
  expect(sold && sold.sold && sold.items[0].weapon === "rifle", "a sold home's locker still lists its rifle (sold: true)", sold);
  r = await call("/api/locker/store", { token: A.token, home: "apt-ridge-1", weapon: "sniper", ammo: 10 });
  expect(!r.ok, "  nothing goes into a sold home's locker", r);
  r = await call("/api/locker/take", { token: A.token, home: "apt-ridge-1", slot: 0 });
  expect(r.ok && r.weapon === "rifle" && !homeIn(r, "apt-ridge-1"), "  the rifle can be taken out; the sold home then drops off the list", r);
  // sign-out and sign-in
  const snap = JSON.stringify(rowsOf("Locker_A"));
  await call("/api/signout", { token: A.token });
  const r0 = await call("/api/lockers", { token: A.token });
  const B = await call("/api/signin", { name: "Locker_A", password: "long enough 1" });
  r = await call("/api/lockers", { token: B.token });
  expect(!r0.ok && r.ok && JSON.stringify(rowsOf("Locker_A")) === snap && items(r, "motel") === "pistol,shotgun", "lockers survive sign-out and sign-in (the old token is refused)", r);
  A = B;
  // another player's lockers are their own
  const C = await call("/api/signup", { name: "Locker_C", password: "long enough 2" });
  r = await call("/api/lockers", { token: C.token });
  expect(r.ok && !homeIn(r, "motel").items.length && !r.stored.length, "another player's motel locker is empty: lockers are per player", r);
  expect(MIGRATIONS[11] === LOCKERS_SCHEMA && db.prepare("SELECT v FROM meta WHERE k = 'schema_version'").get().v === String(MIGRATIONS.length), "the lockers table is migration 12 (and the database is at the latest version)");
});


/* ---------------- 36.4: death and arrest (server) ---------------- */
await guard("server: death and arrest weapons", async () => {
  const D = await call("/api/signup", { name: "Death_Srv", password: "long enough 9" });
  const uid = idOf("Death_Srv");
  W.world.wallet.change(uid, 500000, "prize", "test:deathsrv");
  for (const g of ["pistol", "smg", "rifle", "shotgun", "sniper"]) {
    const r = await call("/api/buy", { token: D.token, kind: "weapon", item: g, id: "dw-buy-" + g });
    if (!r.ok) fail("couldn't buy the " + g + ": " + JSON.stringify(r));
  }
  await call("/api/locker/store", { token: D.token, home: "motel", weapon: "shotgun", ammo: 12 });
  await call("/api/locker/store", { token: D.token, home: "motel", weapon: "sniper", ammo: 10 });
  const owns = () => W.world.arms.list(uid).join();
  let r = await call("/api/loss", { token: D.token, kind: "death", id: "dw-death-1", hand: "pistol" });
  expect(r.ok && r.lost > 0 && r.revoked.join() === "pistol" && !r.guns.includes("pistol") && owns() === "rifle,shotgun,smg,sniper",
    "death: the hospital bill and the gun that dropped from your hand (pistol) is no longer yours", r);
  r = await call("/api/loss", { token: D.token, kind: "death", id: "dw-death-1", hand: "smg" });
  expect(r.ok && r.again && r.armsAgain && !r.revoked.length && owns() === "rifle,shotgun,smg,sniper", "  the same death reported again (another gun named): refused, nothing more taken", r);
  r = await call("/api/loss", { token: D.token, kind: "death", id: "dw-death-2", hand: "shotgun" });
  expect(r.ok && !r.revoked.length && owns().includes("shotgun"), "  a gun in your locker can't be lost on a death (a carried copy is a pickup)", r);
  r = await call("/api/loss", { token: D.token, kind: "arrest", id: "dw-arrest-1", guns: ["smg", "rifle", "shotgun", "bat", "rpg", "__proto__", 7, null, "smg"] });
  expect(r.ok && r.lost > 0 && r.revoked.sort().join() === "rifle,smg" && owns() === "shotgun,sniper",
    "arrest: the carried guns you own are taken (SMG, rifle); the locker's shotgun, melee, guns you don't own and junk aren't", r);
  await call("/api/buy", { token: D.token, kind: "weapon", item: "smg", id: "dw-buy-smg-2" });
  r = await call("/api/loss", { token: D.token, kind: "arrest", id: "dw-arrest-1", guns: ["smg"] });
  expect(r.ok && r.armsAgain && !r.revoked.length && owns() === "shotgun,smg,sniper", "  the same arrest reported again after buying the SMG back: refused, the SMG stays yours", r);
  r = await call("/api/lockers", { token: D.token });
  expect(r.ok && items(r, "motel") === "shotgun,sniper" && homeIn(r, "motel").items.length === 2, "  the locker is still full (shotgun, sniper)", r.homes);
  const rows = db.prepare("SELECT kind, event_id, revoked FROM weapon_losses WHERE user_id = ? ORDER BY rowid").all(uid);
  expect(rows.length === 3 && rows.map((x) => x.revoked.split(",").sort().join()).join("|") === "pistol||rifle,smg", "one weapon_losses row per event (what was taken)", rows);
  // no Cash to lose: the event is still recorded once and the guns still taken
  const cash = W.world.wallet.balance(uid).cash;
  W.world.wallet.change(uid, cash, "death", "test:deathsrv-empty");
  r = await call("/api/loss", { token: D.token, kind: "arrest", id: "dw-arrest-2", guns: ["smg"] });
  const r2 = await call("/api/loss", { token: D.token, kind: "arrest", id: "dw-arrest-2", guns: ["sniper"] });
  expect(r.ok && r.lost === 0 && r.revoked.join() === "smg" && r2.armsAgain && owns() === "shotgun,sniper", "with $0 Cash the arrest still takes the guns, once", [r, r2]);
  const res = await W.raw("/api/loss", { kind: "arrest", id: "dw-arrest-3", guns: ["sniper"] });
  expect(res.status === 401 && owns() === "shotgun,sniper", "no token: refused, nothing taken", res.text);
});

/* ---------------- client, in the real game ---------------- */
const m = await bootGame();
const store = {};
globalThis.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
const { ui } = await import("../src/game/ctx.js");
const ACC = await import("../src/game/account.js");
const E = await import("../src/game/economy.js");
const SB = await import("../src/game/shop-buy.js");
const SV = await import("../src/game/save.js");
const GO = await import("../src/game/guns-owned.js");
const G = await import("../src/game/gunshop.js");
const CL = await import("../src/game/carry-limit.js");
const LK = await import("../src/game/locker.js");
const PD = await import("../src/game/property-data.js");
const OC = await import("../src/game/owned-cars.js");
const RS = await import("../src/game/road-surface.js");
const CITY = await import("../src/game/01-city-layout.js");
const { RES } = await import("../src/game/dense-residential.js");
const P = m["05"], C = m["18"], LAW = m["14"], LW = m["11"], S = m["35"];
const pl = C.pl, me = P.player;
m["07"].traffic.length = 0;
m["08"].peds.length = 0;

const calls = [];
const fetchFake = async (url, o) => {
  const path = String(url).replace(/^https?:\/\/[^/]+/, "");
  calls.push(path);
  const res = await W.raw(path, o && o.body ? JSON.parse(o.body) : undefined);
  return { status: res.status, text: async () => res.text, json: async () => res.json };
};
const mem = new Map();
ACC.configure({ fetch: fetchFake, storage: { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) } });
E.configureEconomy({ fetch: fetchFake });
SB.configureShop({ fetch: fetchFake });
SV.configureSaves({ fetch: fetchFake, beacon: () => false });
LK.configureLocker({ fetch: fetchFake });
OC.configureOwned({ fetch: fetchFake, beacon: () => false });
ui.setGunUI = () => {};
const el = () => ({ style: {}, dataset: {}, innerHTML: "", textContent: "" });
ui.actHudRef = { current: el() }; ui.actBigRef = { current: el() }; ui.actResRef = { current: el() };
const settle = async () => { for (let i = 0; i < 40; i++) await new Promise((r) => setTimeout(r, 0)); };
let t = 0;
const step = (k = 1) => { for (let i = 0; i < k; i++) { t += 1 / 60; LW.law.stars = 0; LW.law.heat = 0; pl.hp = Math.max(pl.hp, 50); S.step(1 / 60, t); } };
const waitLoaded = async () => { for (let i = 0; i < 80 && !(SV.saveState.loaded && GO.ownedKnown() && LK.lk.loaded); i++) await new Promise((r) => setTimeout(r, 10)); await settle(); step(2); };
const ids = () => C.WEAPONS.filter((w) => !w.melee && pl.inv[w.id].owned).map((w) => w.id).sort();
const lockerCalls = () => calls.filter((p) => p.startsWith("/api/locker")).length;
PD.resolveDoors(PD.plotsFrom(RES));
const spotOf = (id) => LK.spotBy(PD.doorOf(id));
function standAt(p) { P.session.mode = "foot"; me.air = null; me.down = 0; me.climb = null; me.tumble = null; me.pos.set(p.x, 0, p.z); me.vel.set(0, 0, 0); }

await guard("client: where the lockers stand", async () => {
  const clear = (x, z, rr) => !CITY.nearColliders(x, z, rr + 0.5).some((c) => !c.off && (c.y0 || 0) < 2.2 && Math.hypot(Math.max(c.x0 - x, 0, x - c.x1), Math.max(c.z0 - z, 0, z - c.z1)) < rr);
  const doors = PROPERTIES.map((p) => [p.id, PD.doorOf(p.id)]).filter(([, d]) => d);
  const bad = doors.map(([id, d]) => [id, d, LK.spotBy(d)]).filter(([, d, s]) => RS.wetStep(s.x, s.z) || !clear(s.x, s.z, 0.7)
    || doors.some(([, d2]) => Math.hypot(s.x - d2.x, s.z - d2.z) < OC.OWNED.doorR + LK.LOCKER.r));
  expect(doors.length >= 10 && !bad.length, `every home's locker spot is dry, clear and out of every garage door's reach (${doors.length} doors)`, bad.map(([id, , s]) => [id, Math.round(s.x), Math.round(s.z)]));
});

await guard("client: guest", async () => {
  ACC.playAsGuest(); E.startEconomy(); SV.startSaves(); await settle();
  standAt(spotOf("motel")); step(3);
  const n0 = calls.length;
  expect(!LK.lockerHint("E") && !LK.lockerKey("KeyE") && !LK.lk.open && !LK.nearLocker(), "a guest at the motel locker spot: no prompt, E does nothing");
  await settle();
  expect(calls.length === n0 && !lockerCalls(), "  and no API call", calls.slice(n0));
});

let uid = 0;
await guard("client: store and take", async () => {
  const su = await ACC.signUp("Locker_Owner", "long enough 3");
  if (!su.ok) throw new Error("sign up failed: " + JSON.stringify(su));
  await waitLoaded();
  uid = idOf("Locker_Owner");
  W.world.wallet.change(uid, 400000, "prize", "test:lockerowner");
  await E.refreshEcon(); await settle();
  for (const g of ["pistol", "smg", "shotgun"]) { const r = await G.buyGun(g); await settle(); if (!r) fail("couldn't buy the " + g); }
  expect(ids().join() === "pistol,shotgun,smg" && LK.lk.loaded && LK.homeOf("motel"), "signed in: bought a pistol, SMG and shotgun; the locker list has loaded", ids());
  standAt(spotOf("motel")); step(2);
  const SC = await import("../src/game/00-scene.js"), ms = spotOf("motel");
  const ring = SC.scene.children.find((o) => o.name === "locker-ring" && Math.hypot(o.position.x - ms.x, o.position.z - ms.z) < 0.1);
  expect(ring && ring.visible, "a tan ring marks the motel locker", ring && ring.position);
  expect(LK.lockerHint("E") === "E — WEAPON LOCKER (0 OF 2)" && !OC.ownedHint("E"), "beside the motel door: \"E — WEAPON LOCKER (0 OF 2)\" (not the garage's prompt)", [LK.lockerHint("E"), OC.ownedHint("E")]);
  expect(LK.lockerKey("KeyE") === true && LK.lk.open && LK.lk.open.at === "motel", "E opens the motel locker");
  await settle();
  let R = LK.panelRows();
  expect(R.slots.length === 2 && R.slots.every((s) => s.empty) && R.onYou.map((g) => g.weapon).sort().join() === "pistol,shotgun,smg" && R.onYou.every((g) => g.act === "Store"),
    "the panel: 2 empty slots; the guns on you can be stored", R);
  pl.inv.pistol.mag = 7; pl.inv.pistol.res = 50;
  C.selectWeapon ? C.selectWeapon(C.WI.pistol) : (pl.wi = C.WI.pistol);
  let r = await LK.storeGun("motel", "pistol");
  expect(r.ok && !pl.inv.pistol.owned && C.curW().id !== "pistol" && GO.inLocker("pistol") && r.ammo === 57, "Store the pistol (7 + 50 rounds, in your hand): off you, in the locker with 57 rounds", [r.ammo, ids(), C.curW().id]);
  const row = G.gunShopState().items.find((it) => it.id === "pistol");
  const b0 = calls.filter((p) => p === "/api/buy").length;
  const back = await G.buyGun("pistol");
  expect(row.locker && !row.yours && back === false && !pl.inv.pistol.owned && calls.filter((p) => p === "/api/buy").length === b0, "the gun shop says IN YOUR LOCKER and doesn't hand it back or sell it again", row);
  pl.inv.smg.res = 99999;
  r = await LK.storeGun("motel", "smg");
  expect(r.ok && r.ammo === LOCKER_AMMO.smg && !pl.inv.smg.owned, `the SMG with a faked 99,999 rounds goes in with ${LOCKER_AMMO.smg} (the server's cap)`, r.ammo);
  R = LK.panelRows();
  expect(R.full && R.onYou.find((g) => g.weapon === "shotgun").act === null, "full: the panel offers no Store", R.onYou);
  r = await LK.storeGun("motel", "shotgun");
  expect(!r.ok && r.full && pl.inv.shotgun.owned, "a full locker refuses the shotgun; it stays on you", r);
  // take with the pistol slot free: the rounds come back
  r = await LK.takeGun("motel", 0);
  expect(r.ok && pl.inv.pistol.owned && pl.inv.pistol.mag + pl.inv.pistol.res === 57 && pl.inv.pistol.mag === 12 && !GO.inLocker("pistol"), "Take the pistol: back on you with its 57 rounds (12 in the magazine)", pl.inv.pistol);
  // swap: a revolver of yours fills the pistol slot -> taking the pistol back puts the revolver in its place
  await LK.storeGun("motel", "pistol");
  await G.buyGun("revolver"); await settle(); step(1);
  expect(pl.inv.revolver.owned && !pl.inv.pistol.owned, "bought a revolver (the pistol slot)", ids());
  R = LK.panelRows();
  const ps = R.slots.find((s) => s.weapon === "pistol");
  expect(ps && /swap for your revolver/i.test(ps.act), "the pistol's row offers \"Swap for your revolver\" (one per slot)", ps);
  r = await LK.takeGun("motel", ps.slot);
  expect(r.ok && pl.inv.pistol.owned && !pl.inv.revolver.owned && GO.inLocker("revolver") && CL.inSlot("pistol").join() === "pistol", "Swap: the pistol on you, the revolver in the locker slot it came from", [ids(), r.put]);
  // a picked-up gun can't fill the slot of a locker gun: drop it first
  await LK.storeGun("motel", "pistol").then(() => null);   // full again? (revolver + smg): refused, pistol stays
  pl.inv.sniper.owned = true; pl.inv.sniper.mag = 5; pl.inv.sniper.res = 10;   // a street pickup: not yours
  const cs = LK.canStore("sniper");
  r = await LK.storeGun("motel", "sniper");
  expect(!cs.ok && /not yours/i.test(cs.why) && !r.ok && pl.inv.sniper.owned, "a picked-up sniper rifle can't be stored (not yours)", cs);
  pl.inv.sniper.owned = false; pl.inv.sniper.mag = 0; pl.inv.sniper.res = 0;
});

await guard("client: cheats", async () => {
  standAt(spotOf("motel")); step(1);
  if (!LK.lk.open) LK.lockerKey("KeyE");
  C.set_god(true);
  const n0 = lockerCalls();
  expect(pl.inv.rpg.owned && !LK.canStore("rpg").ok && !LK.canStore("shotgun").ok, "iamgod on: neither its rocket launcher nor your own guns can be stored");
  const r = await LK.storeGun("motel", "rpg");
  step(1);
  expect(!r.ok && lockerCalls() === n0 && !LK.lk.open, "  (refused before any call; the open panel closes)", r);
  expect(LK.lockerKey("KeyE") === true && !LK.lk.open, "  E at the locker only says to turn cheats off");
  // The game tells the server on the next frames, in the background (economy.js syncCheats, one call at a time).
  // Wait for the server to hear "on" first: turning iamgod off before that left the "on" call in flight, the wait
  // below saw the flag still off and moved on, and the late "on" then closed the lockers for the next store.
  for (let i = 0; i < 60 && !W.world.losses.flag(uid).on; i++) { await settle(); step(1); }
  expect(W.world.losses.flag(uid).on, "  the server's flag says iamgod is on");
  C.set_god(false); step(3);
  for (let i = 0; i < 60 && W.world.losses.flag(uid).on; i++) { await settle(); step(1); }   // the game tells the server iamgod is off
  expect(!W.world.losses.flag(uid).on, "iamgod off: the server's flag follows (lockers open again)");
  expect(CL.CARRY_SLOTS.every((s) => CL.inSlot(s).length <= 1), "iamgod off: back to one gun a slot (36.2 trims the rest)", ids());
  const left = ids().filter((g) => !GO.ownedFree(g));
  expect(left.length && left.every((g) => !LK.canStore(g).ok) && /your own is in a locker/i.test(LK.canStore("smg").why), "  what iamgod left you (session only, never yours) can't be stored; its SMG is a copy of the one in your locker", left.map((g) => [g, LK.canStore(g).why]));
  for (const g of left) { pl.inv[g].owned = false; pl.inv[g].mag = 0; pl.inv[g].res = 0; }   // (dropped: the rest of this check starts clean)
  step(1);
});

await guard("client: separate homes, respawn, sign-out and sign-in", async () => {
  const tok = ACC.sessionToken();
  let r = await call("/api/home/buy", { token: tok, id: "apt-ridge-2" });
  if (!r.ok) fail("couldn't buy the apartment: " + JSON.stringify(r));
  await LK.refreshLockers();
  const apt = spotOf("apt-ridge-2");
  standAt(apt); step(1);
  expect(LK.lockerHint("E") === "E — WEAPON LOCKER (0 OF 4)", "the apartment has its own locker: 0 of 4", LK.lockerHint("E"));
  LK.lockerKey("KeyE");
  r = await LK.storeGun("apt-ridge-2", "shotgun");
  expect(r.ok && items(r, "apt-ridge-2") === "shotgun" && items(r, "motel") === "revolver,smg", "the shotgun goes in the apartment's locker; the motel's is untouched", r.homes || r);
  LK.lockerKey("KeyE");
  expect(!LK.lk.open, "E closes the panel");
  LAW.respawnPlayer(); step(2);
  expect(!pl.inv.smg.owned && !pl.inv.shotgun.owned && pl.inv.pistol.owned, "the respawn kit doesn't hand out the guns in your lockers (SMG, shotgun)", ids());
  pl.inv.smg.owned = true; pl.inv.smg.mag = 30; pl.inv.smg.res = 30;   // a carried copy of the SMG (a pickup) when signing out
  // sign out and back in: the stored guns stay in their lockers
  pl.inv.pistol.mag = 9; pl.inv.pistol.res = 30;
  await ACC.signOut(); await settle();
  step(1);
  expect(!LK.lk.loaded && !LK.lockerHint("E") && !GO.inLocker("smg"), "signed out: the locker list is forgotten");
  const si = await ACC.signIn("Locker_Owner", "long enough 3");
  if (!si.ok) throw new Error("sign in failed");
  await waitLoaded();
  expect(ids().join() === "pistol" && pl.inv.pistol.mag + pl.inv.pistol.res === 39, "signed in again: only the pistol is on you (with its rounds); a copy of a locker gun carried at sign-out is gone", [ids(), pl.inv.pistol]);
  expect(GO.inLocker("smg") && GO.inLocker("shotgun") && GO.inLocker("revolver") && G.gunShopState().items.find((it) => it.id === "smg").locker,
    "  the SMG, shotgun and revolver are still in their lockers (the gun shop says so)");
  expect(items({ homes: LK.lk.homes }, "motel") === "revolver,smg" && items({ homes: LK.lk.homes }, "apt-ridge-2") === "shotgun", "  both lockers as they were", LK.lk.homes);
  standAt(spotOf("motel")); step(1); LK.lockerKey("KeyE");
  r = await LK.takeGun("motel", LK.homeOf("motel").items.find((x) => x.weapon === "smg").slot);
  expect(r.ok && pl.inv.smg.owned && pl.inv.smg.mag + pl.inv.smg.res === LOCKER_AMMO.smg, "take the SMG out after signing back in: its rounds came with it", pl.inv.smg);
  LK.closeLocker();
});


/* ---------------- 36.4: death and arrest (client) ---------------- */
const WD = await import("../src/game/weapon-drop.js");
const DW = await import("../src/game/death-weapons.js");
const WP = m["20"];
const lossCalls = (n0) => calls.slice(n0).filter((p) => p === "/api/loss").length;
const sentBodies = [];
const fetchSpy = async (url, o) => { const path = String(url).replace(/^https?:\/\/[^/]+/, ""); if (path === "/api/loss" && o && o.body) sentBodies.push(JSON.parse(o.body)); return fetchFake(url, o); };
E.configureEconomy({ fetch: fetchSpy });
const hold = (id) => { if (WP && WP.selectWeapon) WP.selectWeapon(C.WI[id]); pl.wi = C.WI[id]; pl.reloadT = 0; };
const rounds = (id) => pl.inv[id].mag + pl.inv[id].res;
let duid = 0;

await guard("client: death (buy, store, die)", async () => {
  await ACC.signOut(); await settle();
  const su = await ACC.signUp("Death_Owner", "long enough 8");
  if (!su.ok) throw new Error("sign up failed: " + JSON.stringify(su));
  await waitLoaded();
  duid = idOf("Death_Owner");
  W.world.wallet.change(duid, 400000, "prize", "test:deathowner");
  await E.refreshEcon(); await settle();
  for (const g of ["pistol", "smg", "shotgun", "rifle"]) { const r = await G.buyGun(g); await settle(); step(1); if (!r) fail("couldn't buy the " + g); }
  standAt(spotOf("motel")); step(1);
  await LK.storeGun("motel", "smg"); await LK.storeGun("motel", "shotgun");
  expect(LK.homeOf("motel").items.length === 2 && ids().join() === "pistol,rifle", "bought a pistol, SMG, shotgun and rifle; the SMG and shotgun fill the motel locker", ids());
  pl.inv.pistol.mag = 12; pl.inv.pistol.res = 49;   // 61
  pl.inv.rifle.mag = 30; pl.inv.rifle.res = 91;     // 121
  hold("rifle"); step(1);
  const n0 = calls.length, b0 = sentBodies.length, d0 = WD.DROPS.length;
  LAW.wasted(); await settle();
  const it = WD.DROPS[WD.DROPS.length - 1];
  expect(WD.DROPS.length === d0 + 1 && it.id === "rifle" && WD.dropLeft(it) > 59 && it.nid > 0 && !pl.inv.rifle.owned && C.curW().id === "fists",
    "wasted: the rifle in your hand drops where you fell (60 s), your hand is empty", it && { id: it.id, left: WD.dropLeft(it) });
  expect(rounds("pistol") === 30 && it.mag + it.res === 60, "  every carried gun loses half its rounds (pistol 61 -> 30; the dropped rifle 121 -> 60)", [pl.inv.pistol, it.mag, it.res]);
  expect(lossCalls(n0) === 1 && sentBodies.length === b0 + 1 && sentBodies[b0].hand === "rifle" && !("guns" in sentBodies[b0]), "  one report: the hospital bill and the dropped gun (hand: rifle)", sentBodies.slice(b0));
  expect(!W.world.arms.owns(duid, "rifle") && !GO.ownsGun("rifle") && GO.ownsGun("pistol"), "  the server no longer has the rifle as yours (the game's list follows); the pistol stays yours", W.world.arms.list(duid));
  expect(LK.homeOf("motel").items.length === 2 && GO.inLocker("smg") && GO.inLocker("shotgun") && W.world.arms.owns(duid, "smg"), "  the locker is still full (SMG, shotgun)", LK.lk.homes);
  step(60 * 4); LAW.respawnPlayer(); step(2);
  expect(ids().join() === "pistol" && rounds("pistol") === 30, "respawn: no free kit or top-up (the pistol keeps its 30 rounds; the rifle isn't handed back)", [ids(), pl.inv.pistol]);
  const row = G.gunShopState().items.find((x) => x.id === "rifle");
  expect(row && !row.yours && row.price > 0, "  the gun shop sells you the rifle again (not TAKE · YOURS)", row);
  // the dropped rifle: still there at 50 s, picked up by walking to it; a pickup, never yours
  for (let i = 0; i < 46 * 60; i++) step(1);
  expect(WD.DROPS.includes(it) && WD.dropLeft(it) > 0 && WD.dropLeft(it) < 15, "  50 s later the rifle still lies there", WD.dropLeft(it));
  standAt({ x: it.pos.x, z: it.pos.z }); me.pos.y = it.pos.y; step(1);
  const prompt = WD.dropPrompt("E");
  const got = WD.pickupKey(); step(60);
  expect(/PICK UP ASSAULT RIFLE/.test(prompt) && got && pl.inv.rifle.owned && rounds("rifle") === 60 && !GO.ownsGun("rifle"), "  you can pick it up again (with its 60 rounds), as a street pickup", [prompt, pl.inv.rifle]);
  // gone after 60 s
  hold("rifle"); step(1);
  LAW.wasted(); await settle();
  const it2 = WD.DROPS[WD.DROPS.length - 1];
  expect(it2 && it2.id === "rifle" && WD.dropLeft(it2) > 59, "dying again with the picked-up rifle: it drops again", it2.id);
  expect(sentBodies[sentBodies.length - 1].hand === "rifle" && !W.world.arms.owns(duid, "rifle"), "  (the server is told; it wasn't yours, nothing to take)");
  step(60 * 4); LAW.respawnPlayer();
  for (let i = 0; i < 55 * 60; i++) step(1);
  expect(WD.DROPS.includes(it2), "  still there just before 60 s");
  for (let i = 0; i < 2 * 60; i++) step(1);
  expect(!WD.DROPS.includes(it2), "  gone after 60 s");
});

await guard("client: a friend takes the gun you dropped", async () => {
  const SC = await import("../src/game/00-scene.js");
  const net = SC.net, sent = [];
  const send0 = WD.gunLink.send;
  WD.gunLink.send = (to, o) => sent.push({ to, ...o });
  net.state = "on"; net.id = "me";
  try {
    // my death drop, asked for by a friend standing at it
    pl.inv.pistol.owned = true; pl.inv.pistol.mag = 12; pl.inv.pistol.res = 20; hold("pistol"); step(1);
    LAW.wasted(); await settle();
    const it = WD.DROPS[WD.DROPS.length - 1];
    const near = { id: "f1", name: "Friend_F", x: it.pos.x + 0.5, y: it.pos.y, z: it.pos.z, drops: [] };
    const far = { id: "f2", name: "Friend_G", x: it.pos.x + 40, y: it.pos.y, z: it.pos.z, drops: [] };
    WD.gunMsg({ op: "ask", n: it.nid, w: "pistol" }, far);
    expect(WD.DROPS.includes(it) && sent.at(-1).op === "gone" && sent.at(-1).to === "f2", "a friend 40 m away asking for it: refused (it stays)", sent.at(-1));
    WD.gunMsg({ op: "ask", n: it.nid, w: "pistol" }, near);
    expect(!WD.DROPS.includes(it) && sent.at(-1).op === "give" && sent.at(-1).w === "pistol" && sent.at(-1).mag + sent.at(-1).res === 16, "the friend next to it gets it, with its rounds (half of 32)", sent.at(-1));
    WD.gunMsg({ op: "ask", n: it.nid, w: "pistol" }, near);
    expect(sent.at(-1).op === "gone", "  asked again: gone");
    step(60 * 4); LAW.respawnPlayer(); step(1);
    // a friend's death drop next to me: E asks their game, their answer hands it over
    const peer = { id: "p9", name: "Dropper_P", x: 0, y: 0, z: 0, st: { m: "f" }, copCars: new Map(), copPeds: new Map() };
    standAt({ x: 10, z: 10 }); step(1);
    net.peers.set("p9", peer);   // (no stepping while this stand-in friend, who has no rig, is in the room)
    const gx = me.pos.x, gy = me.pos.y, gz = me.pos.z;
    WD.peerDrops(peer, [[C.WI.smg, gx + 0.6, gy, gz, 0, 0, 0, 1, 77]]);
    const n0 = calls.length;
    const prompt = WD.dropPrompt("E");
    const asked = WD.pickupKey();
    expect(/PICK UP SMG/.test(prompt) && asked && sent.at(-1).op === "ask" && sent.at(-1).to === "p9" && sent.at(-1).n === 77 && sent.at(-1).w === "smg", "a friend's dropped SMG: the prompt, E asks their game for it", [prompt, sent.at(-1)]);
    WD.gunMsg({ op: "give", n: 77, w: "smg", mag: 999, res: 45 }, peer);
    expect(pl.inv.smg.owned && pl.inv.smg.mag === 30 && pl.inv.smg.res === 45 && peer.drops[0].taken && !calls.slice(n0).some((p) => p === "/api/buy"),
      "  their answer hands it over (rounds kept sane: 30 in the magazine), no purchase", pl.inv.smg);
    expect(GO.inLocker("smg") && !LK.canStore("smg").ok, "  a pickup: your own SMG is still in your locker, this copy can't be stored", LK.canStore("smg"));
    WD.peerDrops(peer, [[C.WI.revolver, gx + 0.6, gy, gz, 0, 0, 0, 1]]);
    expect(!WD.nearPeerDrop() && !/REVOLVER/.test(WD.dropPrompt("E")), "  something a friend dropped by hand (not on death) can't be asked for", WD.dropPrompt("E"));
    net.peers.delete("p9");
    pl.inv.smg.owned = false; pl.inv.smg.mag = 0; pl.inv.smg.res = 0;
  } finally { WD.gunLink.send = send0; net.state = "off"; }
});

await guard("client: arrest", async () => {
  await G.buyGun("rifle"); await settle(); step(1);
  await G.buyGun("pistol"); await settle(); step(1);
  pl.inv.bat.owned = true;
  expect(GO.ownsGun("rifle") && GO.ownsGun("pistol") && pl.inv.rifle.owned && pl.inv.pistol.owned && pl.inv.bat.owned, "bought the rifle and pistol (again); a bat picked up", ids());
  hold("rifle"); step(1);
  const n0 = calls.length, b0 = sentBodies.length;
  LAW.busted(); await settle();
  const body = sentBodies[b0];
  expect(!pl.inv.rifle.owned && !pl.inv.pistol.owned && pl.inv.bat.owned && C.curW().id === "fists", "busted: the police take every gun you carry; the bat stays", ids());
  expect(lossCalls(n0) === 1 && body && body.kind === "arrest" && (body.guns || []).sort().join() === "pistol,rifle", "  one report: bail and the guns you carried", body);
  expect(!W.world.arms.owns(duid, "rifle") && !W.world.arms.owns(duid, "pistol") && !GO.ownsGun("pistol"), "  the server takes them off you (buy them again)", W.world.arms.list(duid));
  expect(W.world.arms.owns(duid, "smg") && W.world.arms.owns(duid, "shotgun") && LK.homeOf("motel").items.length === 2, "  the locker guns (SMG, shotgun) stay yours, in the locker", W.world.arms.list(duid));
  const again = await E.reportLoss("arrest", null, body.id, { guns: ["smg", "shotgun"] });
  expect(again.ok && again.armsAgain && !again.revoked.length && W.world.arms.owns(duid, "smg"), "  a second report of the same arrest is refused", again);
  step(60 * 4); LAW.respawnPlayer(); step(2);
  expect(!ids().length && pl.inv.bat.owned, "respawn at the station: no guns handed back, the bat still yours", ids());
  pl.inv.bat.owned = false;
});

await guard("client: iamgod, arrest", async () => {
  await G.buyGun("pistol"); await settle(); step(2);
  C.set_god(true); step(2);
  const b0 = sentBodies.length;
  expect(pl.inv.rpg.owned && !LK.canStore("rpg").ok && !LK.canStore("pistol").ok, "iamgod on: every gun; none can be stored");
  LAW.busted(); await settle();
  const body = sentBodies[b0];
  expect(body && (body.guns || []).join() === "pistol" && !W.world.arms.owns(duid, "pistol") && W.world.arms.owns(duid, "smg"), "busted with iamgod on: only the gun you had before it (pistol) is reported and taken; the cheat loadout is not", body);
  step(60 * 4); LAW.respawnPlayer();
  C.set_god(false); step(3);
  for (let i = 0; i < 60 && W.world.losses.flag(duid).on; i++) { await settle(); step(1); }
  expect(!ids().some((g) => GO.ownsGun(g) && !GO.inLocker(g)), "iamgod off: nothing of its loadout is yours", ids());
  for (const g of ids()) { pl.inv[g].owned = false; pl.inv[g].mag = 0; pl.inv[g].res = 0; }
  step(1);
});

await guard("client: a minigame death changes nothing", async () => {
  const AP = await import("../src/game/activity-places.js");
  const A = await import("../src/game/activity.js");
  await G.buyGun("pistol"); await settle(); step(2);
  const X0 = 46, Z0 = 60;
  AP.definePlace({ id: "t-dw", name: "DW TEST", at: () => [X0, Z0], h: 0, r: 6, col: "#7ad7ff", exit: [0, -4] });
  A.registerActivity({ id: "t-dw-act", place: "t-dw", name: "DW TEST", col: "#7ad7ff", rules: ["Go."], duration: 60,
    setup(ctx) { A.dismountNow(ctx.place.x, ctx.place.z + 10, 0); }, step() {} });
  A.dismountNow(X0 + 1, Z0 + 1, 0); step(18);
  if (!A.actKey("race")) throw new Error("the test activity didn't open");
  for (let i = 0; i < 60 * 10 && !A.actBusy(); i++) step(1);
  pl.inv.pistol.owned = true; pl.inv.pistol.mag = 12; pl.inv.pistol.res = 40; hold("pistol"); step(1);
  const n0 = calls.length, d0 = WD.DROPS.length, r0 = rounds("pistol");
  LAW.wasted(); await settle();
  expect(A.actBusy() && WD.DROPS.length === d0 && rounds("pistol") === r0 && W.world.arms.owns(duid, "pistol") && !lossCalls(n0),
    "wasted inside a minigame: nothing dropped, no rounds lost, nothing reported", { busy: A.actBusy(), drops: WD.DROPS.length - d0, r: rounds("pistol"), calls: calls.slice(n0) });
  step(60 * 5);
  if (A.actCur()) A.actKey("leave");
  for (let i = 0; i < 60 * 15 && A.actCur(); i++) { step(1); if (A.actCur() && A.actCur().phase === "results") A.actKey("leave"); }
  LAW.respawnPlayer(); step(1);
});

await guard("client: guest after sign-out", async () => {
  await ACC.signOut(); await settle();
  ACC.playAsGuest(); await settle();
  const n0 = calls.length;
  standAt(spotOf("motel")); step(3);
  expect(!LK.lockerHint("E") && !LK.lockerKey("KeyE") && !LK.lk.homes.length, "a guest again: no locker prompt or panel");
  await settle();
  expect(!calls.slice(n0).some((p) => p.startsWith("/api/locker")), "  no locker call", calls.slice(n0));
});


await guard("client: guest death and arrest", async () => {
  const n0 = calls.length, d0 = WD.DROPS.length;
  for (const g of ["pistol", "smg"]) { pl.inv[g].owned = true; pl.inv[g].mag = 10; pl.inv[g].res = 40; }
  hold("smg"); step(1);
  LAW.wasted(); await settle();
  expect(WD.DROPS.length === d0 && pl.inv.smg.owned && rounds("smg") === 50 && rounds("pistol") === 50, "a guest dies: nothing drops, no rounds lost (as before)", [pl.inv.smg, pl.inv.pistol]);
  step(60 * 4); LAW.respawnPlayer(); step(1);
  LAW.busted(); await settle();
  expect(pl.inv.smg.owned && pl.inv.pistol.owned, "a guest is busted: the police take nothing (as before)", ids());
  step(60 * 4); LAW.respawnPlayer(); step(1);
  expect(!calls.slice(n0).length, "  and no API call at all", calls.slice(n0));
});

console.log(fails ? `\n${fails} of ${n} locker check(s) FAILED` : `\nall ${n} locker checks passed`);
process.exit(fails ? 1 : 0);

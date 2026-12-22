// check:property (online plan 34.1): the home catalogue and owning homes, headless.
//  catalogue: 1 motel, 6 apartments, 6 houses, 4 villas (one on Coral Key, 41.3), 2 mansions with the plan's prices,
//    slots and vault caps;
//  server (fake wallet standing in for stage 33): closed while money isn't live; buy pays and owns; one owner per
//    guarded home; at most 2 guarded per player; apartments owned by many; not enough money refused; selling
//    refunds half and frees it; the list shows owners and mine; signed out refused;
//  doors on the new map: every home gets a door, guarded ones on plots of their own, on dry land, clear of colliders.
// Exit code 1 on any failure.   npm run check:property
import { makeWorld } from "./worker-harness.mjs";
import { PROPERTIES, PROPERTY, MAX_GUARDED, isGuarded, plotsFrom, resolveDoors } from "../src/game/property-data.js";

let fails = 0;
const fail = (m) => { fails++; console.log("FAIL " + m); };
const ok = (m) => console.log("ok   " + m);
const expect = (c, m, info) => (c ? ok(m) : fail(m + (info !== undefined ? ": " + JSON.stringify(info) : "")));

const count = (k) => PROPERTIES.filter((p) => p.kind === k).length;
expect(count("motel") === 1 && count("apartment") === 6 && count("house") === 6 && count("villa") === 4 && count("mansion") === 2, "1 motel, 6 apartments, 6 houses, 4 villas, 2 mansions");
expect(PROPERTY["villa-coral"] && PROPERTY["villa-coral"].where.fixed === "coral-key", "41.3: the Coral Key villa is a home of its own on the island", PROPERTY["villa-coral"]);
const inRange = (k, lo, hi) => PROPERTIES.filter((p) => p.kind === k).every((p) => p.price >= lo && p.price <= hi);
// the starter apartment is the plan's $40,000 (Abdallah, Dec 21: "Go back to $40,000"); the other five stay in the plan's $40,000-$90,000
const aptRest = PROPERTIES.filter((p) => p.kind === "apartment" && p.id !== "apt-ridge-1");
expect(PROPERTY["apt-ridge-1"].price === 40000 && aptRest.length === 5 && aptRest.every((p) => p.price >= 40000 && p.price <= 90000) && inRange("house", 150000, 350000) && inRange("villa", 500000, 900000) && inRange("mansion", 1500000, 1500000) && PROPERTY.motel.price === 0, "prices inside the plan's ranges (the starter apartment $40,000, the owner's price)");
const slots = { motel: [1, 2, 0], apartment: [2, 4, 20000], house: [4, 6, 250000], villa: [6, 8, 1000000], mansion: [10, 12, null] };
expect(PROPERTIES.every((p) => { const s = slots[p.kind]; return p.garage === s[0] && p.locker === s[1] && p.vault === s[2]; }), "garage, locker and vault per kind as in the plan");
expect(new Set(PROPERTIES.map((p) => p.id)).size === PROPERTIES.length && PROPERTIES.every((p) => !/gta|rockstar|los santos|vinewood/i.test(p.name)), "ids unique, names original");

// server, with a fake wallet
const W = await makeWorld();
const users = [];
for (const n of ["Owner_A", "Owner_B", "Owner_C"]) users.push(await W.call("/api/signup", { name: n, password: "long enough 1" }));
const [A, B, C] = users;
const realMoney = W.world.prop.money;
W.world.prop.money = null;
let r = await W.call("/api/home/buy", { token: A.token, id: "apt-ridge-1" });
expect(!r.ok && /soon/.test(r.error), "closed while no money module is wired", r);
W.world.prop.money = realMoney;
const ids = {};
for (const u of users) { const me = W.sql.exec("SELECT id FROM users WHERE name = ?", (await W.call("/api/me", { token: u.token })).name).toArray()[0]; ids[u.name] = me.id; }
// with the real wallets (stage 33.1): a new account has $1,000, a home is paid from it, selling pays half back
const idA = ids.Owner_A, WL = W.world.wallet;
expect(WL.balance(idA).cash === 1000, "a new account starts with $1,000 (33.1)", WL.balance(idA));
r = await W.call("/api/home/buy", { token: A.token, id: "apt-ridge-1" });
expect(!r.ok && /Not enough money/.test(r.error) && WL.balance(idA).cash === 1000, "can't afford a $40,000 apartment on $1,000; nothing taken", [r, WL.balance(idA)]);
WL.change(idA, 100000, "prize", "check-property:fund");
r = await W.call("/api/home/buy", { token: A.token, id: "apt-ridge-1" });
const b1 = WL.balance(idA);
expect(r.ok && b1.cash + b1.bank === 101000 - 40000, "the real wallet pays the apartment", [r, b1]);
r = await W.call("/api/home/sell", { token: A.token, id: "apt-ridge-1" });
const b2 = WL.balance(idA);
expect(r.ok && b2.cash + b2.bank === 61000 + 20000, "selling pays half back into the wallet", [r, b2]);
const led = W.db.prepare("SELECT reason FROM ledger WHERE user_id = ? ORDER BY id").all(idA).map((x) => x.reason);
expect(JSON.stringify(led) === JSON.stringify(["opening", "prize", "home", "sale"]), "every change has a ledger row", led);
const wallet = new Map([[ids.Owner_A, 5_000_000], [ids.Owner_B, 1_000_000], [ids.Owner_C, 50_000]]);
const log = [];
W.world.prop.money = {
  pay(uid, amt, why) { const b = wallet.get(uid) || 0; if (b < amt) return { ok: false, error: "Not enough money." }; wallet.set(uid, b - amt); log.push(["pay", uid, amt, why]); return { ok: true }; },
  refund(uid, amt, why) { wallet.set(uid, (wallet.get(uid) || 0) + amt); log.push(["refund", uid, amt, why]); return { ok: true }; },
};
r = await W.call("/api/home/buy", { token: A.token, id: "house-orchard" });
expect(r.ok && wallet.get(ids.Owner_A) === 5_000_000 - 150000, "buying a guarded house pays its price", [r, wallet.get(ids.Owner_A)]);
r = await W.call("/api/home/buy", { token: B.token, id: "house-orchard" });
expect(!r.ok && /owns/.test(r.error) && wallet.get(ids.Owner_B) === 1_000_000, "a second buyer of an owned house is refused, nothing charged", r);
r = await W.call("/api/home/buy", { token: A.token, id: "house-orchard" });
expect(!r.ok, "you can't buy your own house twice", r);
r = await W.call("/api/home/buy", { token: A.token, id: "mansion-vista" });
expect(r.ok, "a second guarded home is fine", r);
r = await W.call("/api/home/buy", { token: A.token, id: "villa-cedar" });
expect(!r.ok && new RegExp(String(MAX_GUARDED)).test(r.error), "a third guarded home is refused", r);
r = await W.call("/api/home/buy", { token: B.token, id: "apt-ridge-1" });
const r2 = await W.call("/api/home/buy", { token: A.token, id: "apt-ridge-1" });
expect(r.ok && r2.ok, "two players own the same apartment (private copies)", [r, r2]);
r = await W.call("/api/home/buy", { token: C.token, id: "house-willow" });
expect(!r.ok && /money/i.test(r.error) && wallet.get(ids.Owner_C) === 50_000, "not enough money: refused, nothing taken", r);
r = await W.call("/api/home/buy", { token: C.token, id: "nope" });
expect(!r.ok, "an unknown home is refused", r);
r = await W.call("/api/home/buy", { token: C.token, id: "motel" });
expect(r.ok && r.already, "the motel room is everyone's already", r);
r = await W.call("/api/homes", { token: B.token });
const h = Object.fromEntries(r.homes.map((x) => [x.id, x]));
expect(r.open && h["house-orchard"].owner === "Owner_A" && h["apt-ridge-1"].mine && !h["house-orchard"].mine && h.motel.mine && h["apt-ridge-1"].owner === null, "the list shows guarded owners and what I own", h["house-orchard"]);
const before = wallet.get(ids.Owner_A);
r = await W.call("/api/home/sell", { token: A.token, id: "house-orchard" });
expect(r.ok && wallet.get(ids.Owner_A) === before + 75000, "selling refunds half of what was paid", [r, wallet.get(ids.Owner_A) - before]);
r = await W.call("/api/home/buy", { token: B.token, id: "house-orchard" });
expect(r.ok, "a sold house is free for the next buyer", r);
r = await W.call("/api/home/sell", { token: C.token, id: "house-orchard" });
expect(!r.ok, "you can't sell what you don't own", r);
W.world.prop.raidLock = (id) => id === "house-orchard";
r = await W.call("/api/home/sell", { token: B.token, id: "house-orchard" });
expect(!r.ok && /raid/.test(r.error), "no selling during a raid (stage 39 hook)", r);
r = await W.raw("/api/home/buy", { token: "", id: "apt-ridge-2" });
expect(r.status === 401, "signed out can't buy", r.json);
expect(log.every((l) => typeof l[3] === "string" && l[3].includes("home")), "every payment has a reason");

// doors on the new map
const { bootGame } = await import("./headless.mjs");
await bootGame();
const { RES } = await import("../src/game/dense-residential.js");
const CL = await import("../src/game/01-city-layout.js");
const RS = await import("../src/game/road-surface.js");
const doors = resolveDoors(plotsFrom(RES));
expect(PROPERTIES.every((p) => doors.has(p.id)), `every home has a door (${doors.size} of ${PROPERTIES.length})`, PROPERTIES.filter((p) => !doors.has(p.id)).map((p) => p.id));
const guardedPlots = PROPERTIES.filter(isGuarded).map((p) => doors.get(p.id) && doors.get(p.id).plot).filter(Boolean);
expect(new Set(guardedPlots).size === guardedPlots.length, "each guarded home stands on a plot of its own");
const wet = [...doors].filter(([, d]) => RS.wetStep && RS.wetStep(d.x, d.z));
expect(!wet.length, "no door in the water", wet.map(([id]) => id));
{
  const cd = doors.get("villa-coral"), { terrainAt } = await import("../src/game/terrain.js"), { SEA_Y } = await import("../src/game/world-plan.js");
  expect(cd && Math.hypot(cd.x - 17.6, cd.z - 792) < 0.01 && terrainAt(cd.x, cd.z) > SEA_Y + 2 && cd.plot && cd.plot.island === "coral-key",
    `41.3: the Coral Key villa's door is on the island, on dry ground (${cd && Math.round(cd.x)}, ${cd && Math.round(cd.z)}, ${cd && (terrainAt(cd.x, cd.z) - SEA_Y).toFixed(1)} m over the sea)`, cd);
}
const inside = [...doors].filter(([, d]) => (CL.nearColliders ? CL.nearColliders(d.x, d.z, 0.3) : []).some((c) => !c.off && d.x > c.x0 && d.x < c.x1 && d.z > c.z0 && d.z < c.z1 && (c.y0 || 0) < 1.5));
expect(!inside.length, "no door inside a wall", inside.map(([id, d]) => [id, Math.round(d.x), Math.round(d.z)]));

console.log(fails ? `${fails} failure(s)` : "property checks passed");
process.exit(fails ? 1 : 0);

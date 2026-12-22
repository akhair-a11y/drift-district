// check:raids (online plan stage 39 gate: 39.1 security, 39.2 income, 39.3-39.5 raids). Headless, on the real World +
// wallets, through the routes (migrations 17 raids and 18 home security mounted in worker/db.js).
//  39.1: security levels bought (10% / 15%), upkeep a day ahead from the World's clock (0.25% / 0.5%), unpaid upkeep
//    switches the level off, /api/homes shows the level, no changes during a raid or with cheats on, junk refused;
//  39.3: breach kit (2%) and start only with the owner online and the full price held, passive turns off, owner alert and
//    one Defend, the 2-minute empty reset (reported and silent); 39.4: the 60 s capture on the server's clock (contest
//    pause, gaps and browser durations ignored), 80/20 buy-out, vault 10/90 with the spawn claim, locker 2 + motel +
//    50% sale, garage cars to a free impound; 39.5: 24 h new-owner shield (bought or captured), 2 h killed-raider ban,
//    1 h failed-raid lock, no selling or emptying the vault during a raid; replayed requests never pay twice.
//  income: a guarded house adds 1% of its price per real day to its vault, from the World's clock (fractional days,
//    whole dollars); several days land in the vault; capped by the vault limit (time spent full earns nothing);
//    villas and mansions too (a mansion has no cap); apartments and the motel earn nothing;
//    repeated reads don't double; the browser can't send a clock; selling stops it and pays the vault out (reason
//    sale); a new World on the same database (a restart) keeps the accrual time; the cheat flag doesn't stop it;
//  vault moves: cash in/out of your own vault only, the cap and your Cash respected, ledger reasons
//    vault_deposit / vault_withdraw, a faked move refused, no emptying during a raid.
//  follow-ups: /api/homes rows carry the viewer's friend flag (car_friends) and shield / lock / ban times (World clock,
//    with the list's now); the Level 3 trespass alarm reaches the owner (/api/raid/alerts trespass), rate-limited (a
//    minute per house, 5 minutes per stranger, shown 2 minutes), never for the owner, a friend, a lower level or during
//    a raid; /api/security quotes the sale; selling is refused during a raid and pays the quote after it.
// Exit code 1 on any failure.   npm run check:raids
import { makeWorld } from "./worker-harness.mjs";
import { PROPERTY } from "../src/game/property-data.js";
import { INCOME_RATE, DAY_MS, incomePerDay } from "../worker/property.js";
import { GUNS } from "../worker/prices.js";

let fails = 0;
const fail = (m) => { fails++; console.log("FAIL " + m); };
const ok = (m) => console.log("ok   " + m);
const expect = (c, m, info) => (c ? ok(m) : fail(m + (info !== undefined ? ": " + JSON.stringify(info) : "")));
const HOUR = 3600e3;

const W = await makeWorld();
const { call, clock } = W;
const sign = async (n) => { const r = await call("/api/signup", { name: n, password: "long enough 1" }); return { ...r, id: W.sql.exec("SELECT id FROM users WHERE name = ?", n).toArray()[0].id }; };
const A = await sign("Income_A"), B = await sign("Income_B"), C = await sign("Income_C");
const WL = W.world.wallet;
const fund = (u, n, tag) => WL.change(u.id, n, "prize", "check-raids:" + tag);
fund(A, 3_000_000, "a"); fund(B, 3_000_000, "b"); fund(C, 400_000, "c");
// sessions run out over long jumps: advance the World's clock and sign everyone in again (a fresh token each)
const users = [A, B, C];
async function jump(ms, Wx = W) { Wx.clock.t += ms; for (const u of users) u.token = (await Wx.call("/api/signin", { name: u.name, password: "long enough 1" })).token; }
const vault = (u, id) => call("/api/vault", { token: u.token, id });
const reasons = (u) => W.db.prepare("SELECT reason FROM ledger WHERE user_id = ? ORDER BY id").all(u.id).map((x) => x.reason);

expect(INCOME_RATE === 0.01 && incomePerDay(PROPERTY["house-orchard"]) === 1500 && incomePerDay(PROPERTY["mansion-vista"]) === 15000,
  "1% of the price a day ($150,000 house earns $1,500, a mansion $15,000)");
expect(incomePerDay(PROPERTY.motel) === 0 && incomePerDay(PROPERTY["apt-sunset-2"]) === 0, "safe homes (motel, apartments) earn nothing");

// --- a guarded house: several days land in the vault
let r = await call("/api/home/buy", { token: A.token, id: "house-orchard" });
expect(r.ok, "A buys the Orchard Lane house ($150,000)", r);
r = await vault(A, "house-orchard");
expect(r.ok && r.stored === 0 && r.cap === 250000 && r.income === 1500 && r.guarded, "a fresh vault: empty, cap $250,000, $1,500 a day", r);
await jump(3 * DAY_MS);
r = await vault(A, "house-orchard");
expect(r.ok && r.stored === 4500 && r.earned === 4500, "3 days later: $4,500 in the vault", r);
await jump(12 * HOUR);
r = await vault(A, "house-orchard");
expect(r.stored === 5250, "half a day more: +$750 (fractional days count)", r);
r = await vault(A, "house-orchard");
const again = await vault(A, "house-orchard");
expect(r.stored === 5250 && again.stored === 5250, "reading again at the same moment adds nothing", [r.stored, again.stored]);
// many reads 30 s apart add up to exactly the right amount (part-dollars are carried, never lost or doubled)
for (let i = 0; i < 120; i++) { clock.t += 30e3; await vault(A, "house-orchard"); }   // 1 hour in 30 s steps
r = await vault(A, "house-orchard");
expect(r.stored === 5250 + Math.floor(1500 / 24), "120 reads over an hour add one hour's income ($62), no more", r);
// the browser's clock means nothing
r = await call("/api/vault", { token: A.token, id: "house-orchard", now: clock.t + 100 * DAY_MS, at: clock.t + 100 * DAY_MS });
expect(r.stored === 5312, "a clock sent by the browser is ignored", r);
// the homes list shows it too (and accrues)
await jump(DAY_MS);
let list = await call("/api/homes", { token: A.token });
let h = list.homes.find((x) => x.id === "house-orchard");
expect(h && h.mine && h.stored === 6812 && h.income === 1500, "/api/homes shows the vault's cash and the daily income", h);
expect(list.homes.filter((x) => x.stored !== undefined).length === 1, "only my own homes show a vault balance");
const other = await call("/api/homes", { token: B.token });
expect(other.homes.find((x) => x.id === "house-orchard").stored === undefined, "another player doesn't see my vault");
expect(!WL.ledger(A.id, 200).some((x) => x.reason === "prize" && x.source !== "check-raids:a"), "income never goes through earnings in the ledger");

// --- capped by the vault limit
await jump(300 * DAY_MS);
r = await vault(A, "house-orchard");
expect(r.stored === 250000 && r.full, "300 days later: stops at the $250,000 cap", r);
const accFull = W.db.prepare("SELECT accrued FROM home_vaults WHERE user_id = ? AND prop_id = ?").get(A.id, "house-orchard").accrued;
expect(Number(accFull) === clock.t, "time spent full is written off (the clock moves to now)", [accFull, clock.t]);
// take some out, wait a day: only one day's income comes back, not the time it sat full
const cashBefore = WL.balance(A.id).cash;
r = await call("/api/vault/move", { token: A.token, id: "house-orchard", move: { kind: "cash", dir: "out", amount: 10000 } });
expect(r.ok && r.stored === 240000 && WL.balance(A.id).cash === cashBefore + 10000, "take $10,000 out: vault $240,000, Cash +$10,000", r);
await jump(5 * DAY_MS);
r = await vault(A, "house-orchard");
expect(r.stored === 247500, "5 days later: +$7,500 (no back pay for the time spent full)", r);
await jump(10 * DAY_MS);
r = await vault(A, "house-orchard");
expect(r.stored === 250000, "full again at the cap", r);

// --- a villa and a mansion (no cap), an apartment (nothing)
r = await call("/api/home/buy", { token: B.token, id: "mansion-vista" });
expect(r.ok, "B buys the Vista Ridge mansion", r);
r = await call("/api/home/buy", { token: B.token, id: "apt-ridge-1" });
expect(r.ok, "B buys an apartment", r);
await jump(100 * DAY_MS);
r = await vault(B, "mansion-vista");
expect(r.stored === 1_500_000 && r.cap === null && !r.full, "a mansion has no cap: 100 days = $1,500,000", r);
r = await vault(B, "apt-ridge-1");
expect(r.ok && r.stored === 0 && r.income === 0 && r.cap === 20000, "an apartment's vault earns nothing", r);
r = await vault(B, "motel");
expect(!r.ok, "the motel room has no vault", r);
r = await vault(B, "house-orchard");
expect(!r.ok && /own/.test(r.error), "can't read someone else's vault", r);
r = await vault(B, "no-such-home");
expect(!r.ok, "unknown home refused", r);
r = await call("/api/vault", { id: "mansion-vista" });
expect(!r.ok, "signed out refused", r);

// --- the cheat flag doesn't stop it (it's the house's money, like a home sold back)
r = await call("/api/cheats", { token: B.token, on: true });
expect(r.ok && r.cheats, "B turns iamgod on (server flag)", r);
await jump(DAY_MS);
r = await vault(B, "mansion-vista");
expect(r.stored === 1_515_000, "with cheats on the house still earns its 1% (33.5: not earnings from play)", r);
r = await call("/api/vault/move", { token: B.token, id: "mansion-vista", move: { kind: "cash", dir: "out", amount: 15000 } });
expect(r.ok, "and taking it out isn't refused as earnings", r);

// --- vault moves
const cA = WL.balance(A.id).cash;
r = await call("/api/vault/move", { token: A.token, id: "house-orchard", move: { kind: "cash", dir: "in", amount: 1 } });
expect(!r.ok && /full/.test(r.error), "can't put cash in a full vault", r);
r = await call("/api/vault/move", { token: A.token, id: "house-orchard", move: { kind: "cash", dir: "out", amount: "all" } });
expect(r.ok && r.stored === 0 && WL.balance(A.id).cash === cA + 250000, "take all out", r);
r = await call("/api/vault/move", { token: A.token, id: "house-orchard", move: { kind: "cash", dir: "in", amount: 5000 } });
expect(r.ok && r.stored === 5000 && WL.balance(A.id).cash === cA + 245000, "put $5,000 in", r);
for (const bad of [{ kind: "cash", dir: "out", amount: -5 }, { kind: "cash", dir: "out", amount: 1.5 }, { kind: "cash", dir: "out", amount: "9999" },
  { kind: "cash", dir: "sideways", amount: 5 }, { kind: "weapon", dir: "out", itemId: "rifle" }, null, { kind: "cash", dir: "out", amount: 5001 }]) {
  r = await call("/api/vault/move", { token: A.token, id: "house-orchard", move: bad });
  expect(!r.ok, "faked move refused: " + JSON.stringify(bad), r);
}
r = await call("/api/vault/move", { token: B.token, id: "house-orchard", move: { kind: "cash", dir: "out", amount: 100 } });
expect(!r.ok, "can't take from someone else's vault", r);
r = await call("/api/vault/move", { token: C.token, id: "house-orchard", move: { kind: "cash", dir: "in", amount: 999_999 } });
expect(!r.ok, "can't put into someone else's vault", r);
const cC = WL.balance(C.id);
r = await call("/api/home/buy", { token: C.token, id: "apt-ridge-2" });
r = await call("/api/vault/move", { token: C.token, id: "apt-ridge-2", move: { kind: "cash", dir: "in", amount: 25000 } });
expect(!r.ok && /full/.test(r.error), "an apartment's $20,000 cap holds", r);
const cashC = WL.balance(C.id).cash;
r = await call("/api/vault/move", { token: C.token, id: "apt-ridge-2", move: { kind: "cash", dir: "in", amount: cashC + 1 } });
expect(!r.ok && WL.balance(C.id).cash === cashC, "can't put in more cash than you carry", r);
r = await call("/api/vault/move", { token: C.token, id: "apt-ridge-2", move: { kind: "cash", dir: "in", amount: "all" } });
expect(r.ok && r.stored === Math.min(20000, cashC), "'all' fills up to the cap", [r, cC, cashC]);
W.world.prop.raidLock = (id) => id === "house-orchard";
r = await call("/api/vault/move", { token: A.token, id: "house-orchard", move: { kind: "cash", dir: "out", amount: 100 } });
expect(!r.ok && /raid/.test(r.error), "no emptying the vault during a raid (39.5 hook)", r);
W.world.prop.raidLock = () => false;
const ra = reasons(A);
expect(ra.includes("vault_deposit") && ra.includes("vault_withdraw"), "vault moves have ledger rows (vault_deposit, vault_withdraw)", ra);

// --- a restart (new World on the same database) keeps the accrual time
const accBefore = Number(W.db.prepare("SELECT accrued FROM home_vaults WHERE user_id = ? AND prop_id = ?").get(A.id, "house-orchard").accrued);
const W2 = await makeWorld({ db: W.db, t: clock.t + 2 * DAY_MS });
r = await W2.call("/api/vault", { token: A.token, id: "house-orchard" });
expect(r.ok && r.stored === 5000 + 3000, "after a restart, 2 days later: +$3,000 from the stored time (not from the restart)", [r, accBefore]);
r = await W2.call("/api/vault", { token: A.token, id: "house-orchard" });
expect(r.stored === 8000, "and reading again on the new World adds nothing", r);

// --- selling stops it; the vault goes to the seller's Cash
const before = WL.balance(A.id);
await jump(6 * HOUR, W2);   // a quarter day more is worked out at the sale
r = await W2.call("/api/home/sell", { token: A.token, id: "house-orchard" });
const after = W2.world.wallet.balance(A.id);
expect(r.ok && r.vault === 8375 && after.cash + after.bank === before.cash + before.bank + 75000 + 8375, "selling pays half the price back plus the vault ($8,375)", [r, before, after]);
expect(reasons(A).slice(-2).join() === "sale,sale", "both as reason sale", reasons(A).slice(-2));
expect(!W.db.prepare("SELECT 1 FROM home_vaults WHERE user_id = ? AND prop_id = ?").get(A.id, "house-orchard"), "the vault row is gone");
await jump(10 * DAY_MS, W2);
r = await W2.call("/api/vault", { token: A.token, id: "house-orchard" });
expect(!r.ok, "no income while not owned", r);
// the next owner starts from an empty vault at the moment they buy
r = await W2.call("/api/home/buy", { token: C.token, id: "house-orchard" });
expect(r.ok, "C buys the Orchard Lane house", r);
await jump(DAY_MS, W2);
r = await W2.call("/api/vault", { token: C.token, id: "house-orchard" });
expect(r.ok && r.stored === 1500, "the new owner earns from their own purchase (1 day = $1,500), nothing from before", r);

// --- a home bought before 39.2 (no vault row): income counts from when it was bought
W.db.prepare("DELETE FROM home_vaults WHERE user_id = ? AND prop_id = ?").run(C.id, "house-orchard");
const bought = Number(W.db.prepare("SELECT bought FROM owned_properties WHERE user_id = ? AND prop_id = ?").get(C.id, "house-orchard").bought);
r = await W2.call("/api/vault", { token: C.token, id: "house-orchard" });
expect(r.ok && r.stored === Math.floor(((W2.clock.t - bought) * 1500) / DAY_MS), "an older purchase without a vault row counts from its buy time", r);

// =====================================================================================================================
// Stage gate 39.1 + 39.3-39.5 on the real World (migrations 17 raids, 18 home security), through the routes.
// =====================================================================================================================
{
  const R = await makeWorld();
  const MIN = 60e3;
  const rcall = R.call;
  const rsign = async (n) => { const x = await rcall("/api/signup", { name: n, password: "long enough 1" }); return { name: n, token: x.token, id: R.sql.exec("SELECT id FROM users WHERE name = ?", n).toArray()[0].id }; };
  const O = await rsign("Raid_Owner"), X = await rsign("Raid_Raider"), Y = await rsign("Raid_Third");
  const RW = R.world.wallet;
  const total = (u) => { const b = RW.balance(u.id); return b.cash + b.bank; };
  const rows = (u, reason) => R.db.prepare("SELECT * FROM ledger WHERE user_id = ? AND reason = ? ORDER BY id").all(u.id, reason);
  const seen = (u) => rcall("/api/me", { token: u.token });   // any signed-in request keeps a session "online"
  const tick = async (ms, who = [O, X, Y]) => { R.clock.t += ms; for (const u of who) await seen(u); };
  const raid = (path, u, body = {}) => rcall("/api/raid/" + path, { token: u.token, ...body });
  const H = "house-orchard", HP = PROPERTY[H].price;   // $150,000
  RW.change(O.id, 2_000_000, "prize", "gate:o"); RW.change(X.id, 400_000, "prize", "gate:x"); RW.change(Y.id, 600_000, "prize", "gate:y");

  // --- 39.1 security levels and upkeep
  let r = await rcall("/api/home/buy", { token: O.token, id: H });
  expect(r.ok && r.shieldUntil === R.clock.t + 24 * HOUR, "the owner buys a guarded house and gets the 24 h new-owner shield", r);
  r = await raid("kit", X, { id: H });
  expect(!r.ok && /24 hours/.test(r.error) && r.until === R.clock.t + 24 * HOUR, "no breach kit during the new owner's 24 hours", r);
  r = await rcall("/api/security", { token: O.token, id: H });
  expect(r.ok && r.level === 1 && r.guards === 4 && r.levels[1].installCost === 15000 && r.levels[1].dailyUpkeep === 375 &&
    r.levels[2].installCost === 22500 && r.levels[2].dailyUpkeep === 750 && r.levels[1].outsideGuards === 4 && r.levels[2].heavyGunner,
    "security page: Level 1 base guards (4), Patrol 10% then 0.25%/day, Fortress 15% then 0.5%/day", r);
  expect(!(await rcall("/api/security", { token: X.token, id: H })).ok, "another player can't read my security");
  expect(!(await rcall("/api/security", { id: H })).ok, "signed out refused");
  expect(!(await rcall("/api/security/buy", { token: O.token, id: "apt-ridge-1", level: 2 })).ok, "an apartment has no security levels");
  for (const bad of [0, 4, "2", 2.5, null, -1]) {
    r = await rcall("/api/security/buy", { token: O.token, id: H, level: bad });
    expect(!r.ok, "junk level refused: " + JSON.stringify(bad), r);
  }
  let before = total(O);
  r = await rcall("/api/security/buy", { token: O.token, id: H, level: 2, cost: 1, price: 1, installCost: 1 });
  expect(r.ok && r.level === 2 && r.paid === 15000 && total(O) === before - 15000, "buy Patrol: $15,000 (a cost sent by the browser is ignored)", [r, before - total(O)]);
  r = await rcall("/api/security/buy", { token: O.token, id: H, level: 2 });
  expect(r.ok && r.already && r.paid === 0 && total(O) === before - 15000, "buying the level you have again pays nothing (a replay)", r);
  expect(rows(O, "security").length === 1, "one `security` ledger row", rows(O, "security").length);
  let homes = await rcall("/api/homes", { token: X.token });
  expect(homes.homes.find((h) => h.id === H).security === 2, "/api/homes shows the house's security level to everyone (guards to spawn)");
  before = total(O);
  await tick(3 * 24 * HOUR + 1000);
  r = await rcall("/api/security", { token: O.token, id: H });
  expect(r.ok && r.level === 2 && total(O) === before - 3 * 375, "3 days later: 3 days of Patrol upkeep ($1,125), paid a day ahead", [r, before - total(O)]);
  await rcall("/api/security", { token: O.token, id: H });
  expect(total(O) === before - 3 * 375 && rows(O, "security_upkeep").length === 1, "reading again charges nothing more", rows(O, "security_upkeep").length);
  r = await rcall("/api/security/buy", { token: O.token, id: H, level: 3 });
  expect(r.ok && r.level === 3 && r.paid === 22500 && r.dailyUpkeep === 750, "upgrade to Fortress: $22,500, $750 a day", r);
  // drain the owner: unpaid upkeep switches the level off
  const ob = RW.balance(O.id);
  const keep = 1000;   // enough for one more day of Fortress, not two
  if (ob.bank) RW.change(O.id, ob.bank, "withdraw", "gate:drain-bank");
  RW.change(O.id, RW.balance(O.id).cash - keep, "fee", "gate:drain");
  await tick(24 * HOUR + 1000);
  r = await rcall("/api/security", { token: O.token, id: H });
  expect(r.ok && r.level === 3 && total(O) === keep - 750, "a day the wallet covers: still Fortress ($750 paid)", [r, total(O)]);
  await tick(24 * HOUR + 1000);
  r = await rcall("/api/security", { token: O.token, id: H });
  expect(r.ok && r.level === 1 && r.lapsed > 0 && total(O) === keep - 750, "a day it can't cover: switched off to Level 1, nothing taken", [r, total(O)]);
  homes = await rcall("/api/homes", { token: X.token });
  expect(homes.homes.find((h) => h.id === H).security === 1, "guards fall back to the base guards in /api/homes");
  RW.change(O.id, 2_000_000, "prize", "gate:o2");
  r = await rcall("/api/security/buy", { token: O.token, id: H, level: 2 });
  expect(r.ok && r.level === 2 && r.paid === 15000, "buying it again restarts it (Patrol)", r);
  r = await rcall("/api/cheats", { token: Y.token, on: true });
  r = await rcall("/api/home/buy", { token: Y.token, id: "house-willow" });
  r = await rcall("/api/security/buy", { token: Y.token, id: "house-willow", level: 2 });
  expect(!r.ok && r.cheats, "with the cheat flag on no security can be bought", r);
  await rcall("/api/cheats", { token: Y.token, on: false });
  R.db.prepare("DELETE FROM cheat_flags WHERE user_id = ?").run(Y.id);   // the flag's cooldown, cleared for the test

  // --- 39.3 kit and start: owner online, full price held
  R.clock.t += 6 * MIN; await seen(X); await seen(Y);   // the owner has sent nothing for 6 minutes: offline
  r = await raid("state", X, { id: H });
  expect(r.ok && r.ownerOnline === false && !r.canBuyKit && r.kitCost === 3000, "the sign: owner offline, no kit ($3,000 = 2%)", r);
  r = await raid("kit", X, { id: H });
  expect(!r.ok && /online/.test(r.error), "no breach kit while the owner is offline", r);
  await seen(O);
  await tick(24 * HOUR);
  r = await raid("kit", O, { id: H });
  expect(!r.ok && /own/.test(r.error), "no kit for your own house", r);
  r = await raid("kit", X, { id: "apt-ridge-1" });
  expect(!r.ok, "no kit for an apartment", r);
  r = await rcall("/api/cheats", { token: X.token, on: true });
  r = await raid("kit", X, { id: H });
  expect(!r.ok && r.cheats, "no kit with the cheat flag on", r);
  await rcall("/api/cheats", { token: X.token, on: false });
  R.db.prepare("DELETE FROM cheat_flags WHERE user_id = ?").run(X.id);   // the flag's cooldown, cleared for the test
  before = total(X);
  r = await raid("kit", X, { id: H, cost: 1, price: 1 });
  expect(r.ok && r.cost === 3000 && total(X) === before - 3000, "buy the breach kit: $3,000 (2%; a cost sent by the browser is ignored)", [r, before - total(X)]);
  r = await raid("kit", X, { id: H });
  expect(!r.ok && r.hasKit && total(X) === before - 3000 && rows(X, "breach_kit").length === 1, "a replayed kit request doesn't pay twice (reason breach_kit)", r);
  const xb = RW.balance(X.id);
  RW.change(X.id, xb.cash + xb.bank - (HP - 1), "fee", "gate:short");
  r = await raid("start", X, { id: H });
  expect(!r.ok && /150,000/.test(r.error), "no start without the full price in Cash + Bank ($1 short)", r);
  RW.change(X.id, 1, "prize", "gate:exact");
  await rcall("/api/passive", { token: O.token, on: true });
  expect(R.world.passive.isOn(O.id), "the owner is in passive mode before the raid");
  R.clock.t += 6 * MIN; await seen(X);
  r = await raid("start", X, { id: H });
  expect(!r.ok && /online/.test(r.error), "no start while the owner is offline (the kit is kept)", r);
  await seen(O);
  r = await raid("start", X, { id: H });
  expect(r.ok && r.raid.level === 2 && r.raid.price === HP && r.raid.defendAvailable, "start the raid: owner online, exact price held, Patrol level recorded", r);
  expect(!R.world.passive.isOn(O.id) && !(await rcall("/api/passive", { token: O.token, on: true })).ok, "passive turns off for the owner and can't come back on during the raid");
  r = await raid("start", X, { id: H });
  expect(r.ok && r.again, "a replayed start answers the same raid", r);
  expect(!R.db.prepare("SELECT 1 FROM raid_kits WHERE user_id = ?").get(X.id), "the kit is used up");
  r = await raid("start", Y, { id: H });
  expect(!r.ok, "a second raider can't start on a house under raid", r);

  // --- sell, vault and security locked during the raid
  R.db.prepare("UPDATE home_vaults SET cash = 20000 WHERE user_id = ? AND prop_id = ?").run(O.id, H);
  r = await rcall("/api/home/sell", { token: O.token, id: H });
  expect(!r.ok && /raid/.test(r.error), "the owner can't sell during a raid", r);
  r = await rcall("/api/vault/move", { token: O.token, id: H, move: { kind: "cash", dir: "out", amount: "all" } });
  expect(!r.ok && /raid/.test(r.error), "the owner can't empty the vault during a raid", r);
  r = await rcall("/api/security/buy", { token: O.token, id: H, level: 3 });
  expect(!r.ok && /raid/.test(r.error), "no security changes during a raid", r);
  homes = await rcall("/api/homes", { token: Y.token });
  expect(homes.homes.find((h) => h.id === H).raid === true, "/api/homes shows the house is under raid");

  // --- owner alert and one Defend
  r = await raid("alerts", O);
  expect(r.ok && r.alerts.length === 1 && r.alerts[0].raider === "Raid_Raider" && r.alerts[0].defendAvailable, "the owner gets an alert with the Defend button", r);
  expect((await raid("alerts", X)).alerts.length === 0, "the raider has no alert");
  r = await raid("defend", X, { id: H });
  expect(!r.ok, "the raider can't use Defend", r);
  r = await raid("defend", O, { id: H });
  expect(r.ok && r.defendAvailable === false, "the owner uses Defend once", r);
  r = await raid("defend", O, { id: H });
  expect(!r.ok && r.used, "and only once", r);
  r = await raid("state", O, { id: H });
  expect(r.raid && r.raid.role === "owner" && !r.raid.defendAvailable, "the owner's view of the raid", r.raid);
  r = await raid("state", Y, { id: H });
  expect(r.raid && r.raid.role === "other" && r.raid.captureMs === undefined, "someone else only sees that it's on", r.raid);

  // --- 60 s capture: server clock, contest pause, gaps don't count, browser durations ignored
  r = await raid("capture", Y, { id: H, inRoom: true });
  expect(!r.ok, "only the raider can take the terminal", r);
  r = await raid("capture", X, { id: H, inRoom: true, dtMs: 60000, captureMs: 60000, ms: 60000 });
  expect(r.ok && !r.captured && r.captureMs === 0, "first ping: nothing held yet (a duration sent by the browser is ignored)", r);
  for (let i = 0; i < 10; i++) { R.clock.t += 1000; r = await raid("capture", X, { id: H, inRoom: true }); }
  expect(r.ok && r.captureMs === 10000 && r.progressPct === 17, "10 s of pings: 10 s held", r);
  await raid("activity", O, { id: H, inRoom: true });
  for (let i = 0; i < 4; i++) { R.clock.t += 1000; r = await raid("capture", X, { id: H, inRoom: true }); }
  expect(r.ok && r.contested && r.captureMs === 10000, "the owner in the office contests it: no progress", r);
  R.clock.t += 1000; await raid("activity", O, { id: H, inRoom: false });
  r = await raid("capture", X, { id: H, inRoom: true });
  expect(r.ok && !r.contested && r.captureMs === 11000, "the owner leaves: it moves again", r);
  R.clock.t += 30000; r = await raid("capture", X, { id: H, inRoom: true });
  expect(r.ok && r.captureMs === 11000, "a 30 s gap between pings counts nothing", r);
  R.clock.t += 1000; r = await raid("capture", X, { id: H, inRoom: false });
  R.clock.t += 1000; r = await raid("capture", X, { id: H, inRoom: true });
  expect(r.ok && r.captureMs === 11000, "leaving the room pauses it (progress kept; coming back starts a new hold)", r);
  R.clock.t += 1000; r = await raid("capture", X, { id: H, inRoom: true });
  expect(r.ok && r.captureMs === 12000, "and the next ping counts again", r);

  // --- 39.4 takeover: 80/20, vault 10/90 + spawn claim, locker 2 + motel + 50% sale, garage cars to free impound
  R.db.prepare("UPDATE home_vaults SET cash = 50000, accrued = ? WHERE user_id = ? AND prop_id = ?").run(R.clock.t, O.id, H);
  const guns = ["pistol", "smg", "shotgun", "rifle", "sniper"];
  guns.forEach((g, i) => {
    R.db.prepare("INSERT OR IGNORE INTO owned_weapons (user_id, weapon, at, how) VALUES (?, ?, ?, 'bought')").run(O.id, g, R.clock.t);
    R.db.prepare("INSERT INTO lockers (user_id, home, slot, weapon, ammo, at) VALUES (?, ?, ?, ?, 30, ?)").run(O.id, H, i, g, R.clock.t);
  });
  const carIns = R.db.prepare(`INSERT INTO vehicles (owner, car_key, model, value, look, damage, plate, home, status, state, created)
    VALUES (?, ?, 'sedan', 20000, '{}', 0, ?, ?, 'registered', 'home', ?)`);
  carIns.run(O.id, "gate-car-1", "OWNER 1", H, R.clock.t); carIns.run(O.id, "gate-car-2", "OWNER 2", H, R.clock.t);
  carIns.run(O.id, "gate-car-3", "OWNER 3", "motel", R.clock.t);
  const oBefore = RW.balance(O.id), xBefore = RW.balance(X.id);
  let took = null;
  for (let i = 0; i < 60 && !took; i++) { R.clock.t += 1000; await seen(O); const c = await raid("capture", X, { id: H, inRoom: true }); if (c.captured) took = c; }
  expect(took && took.ok && took.newOwnerId === X.id && took.securityResetTo === 1, "48 more seconds of uncontested pings: the house is taken (60 s held)", took);
  expect(took && took.buyout.ownerBank === 120000 && took.buyout.removed === 30000, "80/20: $120,000 to the old owner, $30,000 removed", took && took.buyout);
  expect(took && took.vault.raiderCut === 5000 && took.vault.ownerCash === 45000, "vault 10/90: $5,000 to the raider, $45,000 waits for the old owner", took && took.vault);
  const oAfter = RW.balance(O.id), xAfter = RW.balance(X.id);
  expect(oAfter.bank === oBefore.bank + 120000 + took.locker.overflowPayout && oAfter.cash === oBefore.cash, "the old owner's 80% and the overflow sale land in Bank", [oBefore, oAfter, took.locker]);
  expect(xAfter.cash + xAfter.bank === xBefore.cash + xBefore.bank - HP + 5000, "the raider paid the list price and got 10% of the vault", [xBefore, xAfter]);
  const buyRow = rows(O, "raid_buyout")[0];
  expect(buyRow && buyRow.bank_delta === 120000 && buyRow.cash_delta === 0 && rows(X, "raid_vault")[0]?.cash_delta === 5000, "exact ledger rows: raid_buyout (Bank) and raid_vault (Cash)");
  expect(R.world.prop.ownerOf(H).user_id === X.id && (await rcall("/api/security", { token: X.token, id: H })).level === 1, "the deed is the raider's, security back to Level 1");
  expect(took.locker.toRaider.length === 2 && took.locker.toMotel.length === 2 && took.locker.overflow.length === 1, "locker: 2 random guns to the raider, 2 to the motel locker, 1 sold at 50%", took.locker);
  expect(took.locker.overflowPayout === Math.floor((GUNS[took.locker.overflow[0].weapon] || 0) / 2), "the overflow sells at exactly 50%", took.locker);
  const xGuns = R.db.prepare("SELECT weapon FROM owned_weapons WHERE user_id = ? AND how = 'raid'").all(X.id).map((g) => g.weapon).sort();
  const oGuns = R.db.prepare("SELECT weapon FROM owned_weapons WHERE user_id = ?").all(O.id).map((g) => g.weapon).sort();
  expect(xGuns.join() === [...took.locker.toRaider].sort().join() && oGuns.join() === [...took.locker.toMotel].sort().join(), "the raider owns their 2 guns; the old owner keeps only the motel ones", [xGuns, oGuns]);
  expect(R.db.prepare("SELECT COUNT(*) AS n FROM lockers WHERE user_id = ? AND home = 'motel'").get(O.id).n === 2, "2 guns in the old owner's motel locker");
  const cars = R.db.prepare("SELECT id, state, home, due FROM vehicles WHERE owner = ? ORDER BY id").all(O.id);
  expect(took.impoundedCars.length === 2 && cars[0].state === "impound" && cars[1].state === "impound" && cars[0].due === 0 && cars[2].state === "home",
    "the 2 cars in that garage go to the impound lot (free); the motel car stays", cars);
  before = total(O);
  r = await rcall("/api/car/release", { token: O.token, id: cars[0].id });
  expect(r.ok && r.paid === 0 && total(O) === before, "collecting a raid-impounded car is free", r);
  const back = R.db.prepare("SELECT home, due FROM vehicles WHERE id = ?").get(cars[0].id);
  expect(back.home !== "impound" && back.home !== H && back.due === null, "and it gets a garage of the old owner's again", back);
  r = await raid("capture", X, { id: H, inRoom: true });
  expect(r.ok && r.captured && r.already && total(X) === xAfter.cash + xAfter.bank, "a replayed capture after the takeover pays nothing again", r);
  r = await raid("alerts", O);
  expect(r.alerts.length === 0 && r.pendingCash === 45000, "the alert is gone; $45,000 waits for the old owner's next spawn", r);
  before = RW.balance(O.id).cash;
  r = await raid("spawn-cash", O);
  expect(r.ok && r.claimed === 45000 && RW.balance(O.id).cash === before + 45000 && rows(O, "raid_vault_owner").length === 1, "spawn claim: $45,000 to Cash (raid_vault_owner)", r);
  r = await raid("spawn-cash", O);
  expect(r.ok && r.claimed === 0 && RW.balance(O.id).cash === before + 45000, "claiming again pays nothing", r);
  expect(!R.world.passive.status(O.id).raid && R.world.passive.status(O.id).raidWait > 0, "the raid is over for passive mode (5 minutes before it can come back on)");

  // --- 39.5: 24 h shield for the new owner, 2 h killed-raider ban, 1 h failed-raid lock
  r = await raid("kit", O, { id: H });
  expect(!r.ok && /24 hours/.test(r.error), "the captured house's new owner is safe for 24 hours", r);
  await tick(24 * HOUR);
  r = await raid("kit", O, { id: H });
  expect(r.ok, "after 24 h the old owner can buy a kit to win it back", r);
  r = await raid("start", O, { id: H });
  expect(r.ok, "and start the raid", r);
  r = await rcall("/api/loss", { token: O.token, kind: "death", id: "gate-death-1", killer: "Raid_Raider" });
  expect(r.ok && r.raidEnded && r.raidEnded[0] === H, "the raider reports their death: the raid ends (killed)", r);
  r = await raid("state", O, { id: H });
  expect(r.raid === null && r.bannedUntil === R.clock.t + 2 * HOUR && r.lockUntil === R.clock.t + HOUR, "2 h ban for that raider, 1 h lock on the house", r);
  r = await raid("kit", Y, { id: H });
  expect(!r.ok && /locked/.test(r.error), "the 1 h lock stops everyone", r);
  await tick(HOUR);
  r = await raid("kit", Y, { id: H });
  expect(r.ok, "after 1 h another player can raid it", r);
  r = await raid("kit", O, { id: H });
  expect(!r.ok && /2 hours/.test(r.error), "the killed raider still waits (2 h)", r);
  await tick(HOUR - 1000);
  expect(!(await raid("kit", O, { id: H })).ok, "1 s before the 2 h: still banned");
  await tick(1000);
  r = await raid("kit", O, { id: H });
  expect(r.ok, "at 2 h the ban is over", r);
  // a raid failed by leaving: /api/raid/end, and the 2-minute empty reset (reported, and silent)
  r = await raid("start", Y, { id: H });
  expect(r.ok, "the third player starts a raid", r);
  r = await raid("end", X, { id: H, why: "died" });
  expect(!r.ok, "only the raider can end it", r);
  r = await raid("end", Y, { id: H, why: "left" });
  expect(r.ok && r.outcome === "failed" && r.raiderBannedUntil === 0 && r.failedLockUntil === R.clock.t + HOUR, "leaving ends it as failed: 1 h lock, no ban", r);
  r = await raid("end", Y, { id: H, why: "left" });
  expect(r.ok && r.already, "a replayed end changes nothing", r);
  await tick(HOUR);
  r = await raid("start", O, { id: H });
  expect(r.ok, "the old owner (kit still held) starts again after the lock", r);
  r = await raid("activity", O, { id: H, inside: false });
  R.clock.t += 2 * MIN - 1000; await seen(X);
  r = await raid("activity", O, { id: H, inside: false });
  expect(r.ok && !r.didReset && r.remainingMs === 1000, "everyone out for 1:59: not yet", r);
  R.clock.t += 1000; await seen(X);
  r = await raid("activity", O, { id: H, inside: false });
  expect(r.ok && r.didReset && r.outcome === "reset", "2 minutes empty: the guards reset and the raid ends", r);
  expect(!(await raid("kit", Y, { id: H })).ok, "a reset is a failed raid (1 h lock)");
  await tick(HOUR);
  expect((await raid("start", Y, { id: H })).ok === false, "no kit, no start");
  await raid("kit", Y, { id: H });
  r = await raid("start", Y, { id: H });
  expect(r.ok, "the third player raids again", r);
  R.clock.t += 2 * MIN; await seen(X);   // the raider sends nothing for 2 minutes
  homes = await rcall("/api/homes", { token: X.token });
  expect(homes.homes.find((h) => h.id === H).raid === false, "a raider who goes silent for 2 minutes: the raid resets on the next read", homes.homes.find((h) => h.id === H));
  r = await rcall("/api/vault/move", { token: X.token, id: H, move: { kind: "cash", dir: "in", amount: 100 } });
  r = await rcall("/api/vault/move", { token: X.token, id: H, move: { kind: "cash", dir: "out", amount: 100 } });
  expect(r.ok, "and the owner's vault opens again", r);

  // --- the 2-house limit and no money made from nothing
  R.clock.t += 2 * HOUR; await seen(O); await seen(X); await seen(Y);
  RW.change(X.id, 600_000, "prize", "gate:x3");
  r = await rcall("/api/home/buy", { token: X.token, id: "house-pine" });
  expect(r.ok, "the raider buys a second guarded house", r);
  r = await raid("kit", X, { id: "house-willow" });
  expect(r.ok, "and a kit for a third", r);
  r = await raid("start", X, { id: "house-willow" });
  expect(!r.ok && /at most 2/.test(r.error), "a player holding 2 guarded homes can't raid a third", r);
  const sum = R.db.prepare("SELECT reason, SUM(amount) AS s FROM ledger WHERE reason IN ('raid_buyout','raid_vault','raid_vault_owner','raid_locker_sale') GROUP BY reason").all();
  const paidOut = sum.reduce((a, x) => a + x.s, 0);
  expect(paidOut === 120000 + 5000 + 45000 + took.locker.overflowPayout, "everything raids paid out adds up to exactly one takeover (no replay paid twice)", sum);
  expect(rows(X, "home").filter((x) => x.source.startsWith("raid:")).length === 1, "the raider was charged the list price once");
}

// =====================================================================================================================
// Raid follow-ups (A-raidfollow): /api/homes carries the viewer's friend flag and shield / lock / ban times; the Level 3
// trespass alarm reaches the owner through /api/raid/alerts, rate-limited; /api/security quotes the sale and selling is
// refused during a raid.
// =====================================================================================================================
{
  const F = await makeWorld();
  const fc = F.call, MIN = 60e3;
  const fsign = async (n) => { const x = await fc("/api/signup", { name: n, password: "long enough 1" }); return { name: n, token: x.token, id: F.sql.exec("SELECT id FROM users WHERE name = ?", n).toArray()[0].id }; };
  const O = await fsign("Follow_Owner"), V = await fsign("Follow_Viewer"), Fr = await fsign("Follow_Friend"), Z = await fsign("Follow_Third");
  const FW = F.world.wallet, all = [O, V, Fr, Z];
  for (const u of all) FW.change(u.id, 2_000_000, "prize", "follow:" + u.name);
  const seen = (u) => fc("/api/me", { token: u.token });
  const tick = async (ms) => { F.clock.t += ms; for (const u of all) await seen(u); };
  const raid = (path, u, body = {}) => fc("/api/raid/" + path, { token: u.token, ...body });
  const row = async (u, id = "house-orchard") => { const l = await fc("/api/homes", u ? { token: u.token } : {}); return { now: l.now, h: l.homes.find((x) => x.id === id), list: l }; };
  const H = "house-orchard";

  // --- the friend flag and the times on /api/homes
  let r = await fc("/api/home/buy", { token: O.token, id: H });
  const shield = F.clock.t + 24 * HOUR;
  let v = await row(V);
  expect(r.ok && v.now === F.clock.t && v.h.shieldUntil === shield && v.h.lockUntil === 0 && v.h.bannedUntil === 0 && v.h.friend === false,
    "/api/homes: the list's now (World clock) and the new owner's 24 h shield on the row; no lock, no ban, not a friend", v.h);
  expect(v.list.homes.filter((x) => x.shieldUntil !== undefined).every((x) => x.owner) && v.list.homes.find((x) => x.id === "house-willow").friend === undefined,
    "  only owned guarded homes carry the fields (a house for sale has none)");
  r = await fc("/api/car/friends", { token: O.token, op: "add", name: Fr.name });
  expect(r.ok, "the owner adds a friend to their allowed list (/api/car/friends)", r);
  const fr = await row(Fr), me = await row(O), anon = await row(null);
  v = await row(V);
  expect(fr.h.friend === true && v.h.friend === false && me.h.friend === false && me.h.mine && anon.h.friend === false,
    "friend: true for the friend only (not for a stranger, the owner or someone signed out)", [fr.h.friend, v.h.friend, me.h.friend, anon.h.friend]);
  r = await fc("/api/homes", { token: Fr.token, friend: true, shieldUntil: 0 });
  expect(r.homes.find((x) => x.id === H).shieldUntil === shield, "nothing the browser sends changes them", r.homes.find((x) => x.id === H));

  // --- a killed raider: their 2 h ban on their own row, the 1 h lock for everyone
  await tick(24 * HOUR + 1000);
  v = await row(V);
  expect(v.h.shieldUntil === 0, "after 24 h the shield is gone from the row", v.h);
  r = await raid("kit", V, { id: H }); const st = await raid("start", V, { id: H });
  expect(r.ok && st.ok, "the stranger raids it", [r, st]);
  r = await fc("/api/loss", { token: V.token, kind: "death", id: "follow-death-1", killer: O.name });
  expect(r.ok && r.raidEnded, "and is killed", r);
  const t0 = F.clock.t;
  v = await row(V); const z = await row(Z);
  expect(v.h.bannedUntil === t0 + 2 * HOUR && v.h.lockUntil === t0 + 2 * HOUR, "the killed raider's row: banned 2 h (lockUntil the later of the lock and the ban)", v.h);
  expect(z.h.bannedUntil === 0 && z.h.lockUntil === t0 + HOUR && z.h.shieldUntil === 0, "anyone else's row: the house's 1 h lock, no ban", z.h);
  await tick(HOUR);
  v = await row(V); const z2 = await row(Z);
  expect(z2.h.lockUntil === 0 && v.h.lockUntil === t0 + 2 * HOUR && v.h.bannedUntil === t0 + 2 * HOUR, "an hour on: the lock is over for everyone, the ban still on the raider's row", [z2.h, v.h]);
  r = await raid("state", Fr, { id: H });
  expect(r.ok && r.canBuyKit, "the owner's friend isn't kept from raiding (adding someone doesn't make a house raid-proof)", r);

  // --- the Level 3 trespass alarm, rate-limited
  r = await raid("activity", V, { id: H, trespass: true });
  expect(r.ok && r.alarm === false && r.why === "level", "a stranger on a Level 1 property: no alarm (no cameras)", r);
  r = await fc("/api/security/buy", { token: O.token, id: H, level: 3 });
  expect(r.ok && r.level === 3, "the owner installs Level 3 Fortress", r);
  const moneyBefore = all.map((u) => FW.balance(u.id));
  r = await raid("activity", V, { id: H, trespass: true });
  const at1 = F.clock.t;
  expect(r.ok && r.alarm === true, "a stranger on the Fortress's property: the alarm goes off", r);
  r = await raid("alerts", O);
  expect(r.ok && r.trespass.length === 1 && r.trespass[0].propertyId === H && r.trespass[0].who === V.name && r.trespass[0].at === at1 && r.alerts.length === 0,
    "the owner's alerts: \"someone is at your house\" (who, when), no raid", r);
  expect((await raid("alerts", V)).trespass.length === 0, "nobody else hears it");
  r = await raid("activity", V, { id: H, trespass: true });
  expect(r.ok && !r.alarm && r.limited && r.why === "repeat", "the same stranger again at once: rate-limited", r);
  F.clock.t += 30e3;
  r = await raid("activity", Z, { id: H, trespass: true });
  expect(r.ok && !r.alarm && r.limited && r.why === "house", "another stranger 30 s later: rate-limited (one alarm a minute per house)", r);
  r = await raid("activity", Fr, { id: H, trespass: true });
  expect(r.ok && !r.alarm && r.why === "friend", "the owner's friend: no alarm", r);
  r = await raid("activity", O, { id: H, trespass: true });
  expect(r.ok && !r.alarm && r.why === "owner", "the owner: no alarm", r);
  F.clock.t += 31e3;
  r = await raid("activity", Z, { id: H, trespass: true });
  const at2 = F.clock.t;
  expect(r.ok && r.alarm, "another stranger a minute after the first alarm: a new alarm", r);
  r = await raid("alerts", O);
  expect(r.trespass.length === 2 && r.trespass.map((a) => a.at).join() === [at1, at2].join(), "the owner sees both (oldest first)", r.trespass);
  for (let i = 0; i < 20; i++) { F.clock.t += 5e3; r = await raid("activity", V, { id: H, trespass: true }); }
  r = await raid("alerts", O);
  expect(r.trespass.length === 1 && r.trespass[0].at === at2, "100 s of the same stranger reporting every 5 s: no new alarm; the first one has left the owner's list (2 minutes)", r.trespass);
  F.clock.t += 5 * MIN;
  expect((await raid("alerts", O)).trespass.length === 0, "5 minutes on: the list is empty");
  r = await raid("activity", V, { id: H, trespass: true });
  expect(r.ok && r.alarm, "and the first stranger can trip it again", r);
  expect(F.db.prepare("SELECT COUNT(*) AS n FROM raid_cooldowns WHERE scope IN ('trespass', 'trespass_house')").get().n <= 4, "old alarm rows are cleared as new ones come");
  r = await raid("activity", V, { id: "apt-ridge-1", trespass: true });
  expect(!r.ok, "an apartment has no alarm", r);
  expect(all.every((u, i) => { const b = FW.balance(u.id); return b.cash === moneyBefore[i].cash && b.bank === moneyBefore[i].bank; }), "alarms never touch anyone's money");

  // --- selling from inside: the quote, refused during a raid
  await tick(2 * HOUR);
  r = await fc("/api/security", { token: O.token, id: H });
  const quote = r.sale;
  expect(r.ok && quote && quote.price === 75000 && Number.isSafeInteger(quote.vault) && quote.vault > 0, "/api/security quotes the sale: half of what was paid ($75,000) and the vault's cash", quote);
  expect((await fc("/api/security", { token: V.token, id: H })).sale === undefined, "nobody else gets a quote");
  await raid("kit", Z, { id: H });
  r = await raid("start", Z, { id: H });
  expect(r.ok, "a raid starts on it", r);
  r = await raid("activity", Fr, { id: H, trespass: true });
  r = await raid("activity", V, { id: H, trespass: true });
  expect(r.ok && !r.alarm && r.why === "raid", "during a raid the trespass alarm stays quiet (the raid alert covers it)", r);
  r = await fc("/api/security", { token: O.token, id: H });
  expect(r.ok && r.raid === true, "the laptop's read says it's under raid", r);
  const ob = FW.balance(O.id);
  r = await fc("/api/home/sell", { token: O.token, id: H });
  expect(!r.ok && /raid/.test(r.error) && FW.balance(O.id).cash === ob.cash, "selling during the raid: refused with a clear message, nothing paid", r);
  r = await raid("end", Z, { id: H, why: "left" });
  r = await fc("/api/security", { token: O.token, id: H });
  const q2 = r.sale;
  r = await fc("/api/home/sell", { token: O.token, id: H, price: 9_999_999 });
  const oa = FW.balance(O.id);
  expect(r.ok && r.paid === q2.price && r.vault === q2.vault && oa.cash === ob.cash + q2.price + q2.vault, "after the raid: the sale pays exactly the quote (a price sent by the browser is ignored)", [r, q2]);
  v = await row(V);
  expect(v.h.owner === null && v.h.shieldUntil === undefined && v.h.friend === undefined, "sold: the row has no owner and no raid fields", v.h);
}

console.log(fails ? `${fails} failure(s)` : "raids checks passed (39.1 security + 39.2 income + 39.3-39.5 raids on the real World)");
process.exit(fails ? 1 : 0);

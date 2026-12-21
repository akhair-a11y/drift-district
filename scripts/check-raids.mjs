// check:raids (online plan stage 39 gate; 39.2 daily house income so far). Headless, on the real World + wallets.
//  income: a guarded house adds 1% of its price per real day to its vault, from the World's clock (fractional days,
//    whole dollars); several days land in the vault; capped by the vault limit (time spent full earns nothing);
//    villas and mansions too (a mansion has no cap); apartments and the motel earn nothing;
//    repeated reads don't double; the browser can't send a clock; selling stops it and pays the vault out (reason
//    sale); a new World on the same database (a restart) keeps the accrual time; the cheat flag doesn't stop it;
//  vault moves: cash in/out of your own vault only, the cap and your Cash respected, ledger reasons
//    vault_deposit / vault_withdraw, a faked move refused, no emptying during a raid.
// Exit code 1 on any failure.   npm run check:raids
import { makeWorld } from "./worker-harness.mjs";
import { PROPERTY } from "../src/game/property-data.js";
import { INCOME_RATE, DAY_MS, incomePerDay } from "../worker/property.js";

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

console.log(fails ? `${fails} failure(s)` : "raids checks passed (39.2 income)");
process.exit(fails ? 1 : 0);

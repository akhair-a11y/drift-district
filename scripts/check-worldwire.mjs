// check:worldwire (A-merge3): the server pieces folded in by the third online batch, wired into worker/world.js.
//  32.5 usage: every /api request counts; rows written are counted; only admins read it (/api/admin/usage).
//  33.3 bank: /api/wallet and /api/bank move a player's own money between Cash and Bank (no money made, overdraft
//    refused, guests refused, junk amounts refused); the daily fee above $25,000 is charged once per full day.
//  40.3 admin: every /api/admin/* route refuses guests and non-admins; /api/admin/money is not wired (501);
//    ledger and usage read for an admin; actions land in admin_log without secrets.
//  40.4 backup: /api/admin/backup is admins only, leaves sessions out, and restores into a fresh database.
//  migrations: 1 saves, 2 homes, 3 wallets, 4 usage, 5 bank fees, 6 admin log.
// Exit code 1 on any failure.   npm run check:worldwire
import { DatabaseSync } from "node:sqlite";
import { makeWorld, fakeSql } from "./worker-harness.mjs";
import { MIGRATIONS, migrate } from "../worker/db.js";
import { restoreDatabase } from "../worker/backup.js";

let fails = 0;
const fail = (m) => { fails++; console.log("FAIL " + m); };
const ok = (m) => console.log("ok   " + m);
const expect = (c, m, info) => (c ? ok(m) : fail(m + (info !== undefined ? ": " + JSON.stringify(info) : "")));

expect(MIGRATIONS.length === 19, "nineteen migrations in order (saves, homes, wallets, usage, bank fees, admin log, missions, vehicles, cheat flags and cash bags, car states, owned weapons, lockers, weapon losses, home vaults, race pots, passive mode, raids, home security, the missions' crew flow)", MIGRATIONS.length);
expect(/ALTER TABLE missions ADD COLUMN gather_until/.test(MIGRATIONS[18]) && /ALTER TABLE mission_members ADD COLUMN seen/.test(MIGRATIONS[18]) && !/DROP|CREATE TABLE/.test(MIGRATIONS[18]), "19 the missions' crew flow (37.7 / 37.8): new columns only");
expect(/daily_usage/.test(MIGRATIONS[3]) && /bank_fees/.test(MIGRATIONS[4]) && /admin_log/.test(MIGRATIONS[5]) && /mission_members/.test(MIGRATIONS[6]) && /CREATE TABLE IF NOT EXISTS vehicles/.test(MIGRATIONS[7]) && /cash_bags/.test(MIGRATIONS[8]) && /car_friends/.test(MIGRATIONS[9]) && /owned_weapons/.test(MIGRATIONS[10]) && /CREATE TABLE IF NOT EXISTS lockers/.test(MIGRATIONS[11]) && /weapon_losses/.test(MIGRATIONS[12]) && /CREATE TABLE IF NOT EXISTS home_vaults/.test(MIGRATIONS[13]) && /race_pot_racers/.test(MIGRATIONS[14]) && /passive_mode/.test(MIGRATIONS[15]) && /pvp_kills/.test(MIGRATIONS[15]) && /active_raids/.test(MIGRATIONS[16]) && /raid_cooldowns/.test(MIGRATIONS[16]) && /raid_pending_cash/.test(MIGRATIONS[16]) && /CREATE TABLE IF NOT EXISTS home_security/.test(MIGRATIONS[17]), "7 missions, 8 vehicles, 9 cheat flags and cash bags, 10 car states, 11 owned weapons, 12 lockers, 13 weapon losses (36.4), 14 home vaults (39.2), 15 race pots (38.5), 16 passive mode (40.2), 17 raids (39.3-39.5), 18 home security (39.1)");

const W = await makeWorld();
const { call, raw, clock, db } = W;
const A = await call("/api/signup", { name: "Bank_A", password: "long enough 1" });
const B = await call("/api/signup", { name: "Boss_B", password: "long enough 2" });
const idOf = (n) => db.prepare("SELECT id FROM users WHERE name = ?").get(n).id;
const day = () => db.prepare("SELECT requests, db_writes FROM daily_usage ORDER BY day DESC").get();

// usage
let u0 = day();
expect(u0 && u0.requests === 2 && u0.db_writes >= 4, "two signups counted as 2 requests and their writes", u0);
await call("/api/me", { token: A.token });
let u1 = day();
expect(u1.requests === 3 && u1.db_writes >= u0.db_writes + 1, "a read counts one request (and the meter's own row)", [u0, u1]);

// wallet and bank
let r = await call("/api/wallet", {});
expect(r && !r.ok, "a guest has no wallet", r);
r = await call("/api/wallet", { token: A.token });
expect(r.ok && r.cash === 1000 && r.bank === 0, "a new account sees $1,000 cash", r);
r = await call("/api/bank", { token: A.token, type: "deposit", amount: 600 });
expect(r.ok && r.cash === 400 && r.bank === 600, "deposit $600: cash 400, bank 600", r);
r = await call("/api/bank", { token: A.token, type: "withdraw", amount: 601 });
expect(!r.ok && /Not enough/.test(r.error), "can't withdraw more than the bank holds", r);
for (const bad of [-5, 0, 1.5, "100", 1e300, null]) {
  r = await call("/api/bank", { token: A.token, type: "deposit", amount: bad });
  if (r.ok) fail("junk amount accepted: " + JSON.stringify(bad));
}
ok("junk amounts refused");
r = await call("/api/bank", { token: A.token, type: "gift", amount: 5 });
expect(!r.ok, "unknown bank action refused", r);
r = await call("/api/bank", { token: A.token, type: "withdraw", amount: 200 });
expect(r.ok && r.cash === 600 && r.bank === 400, "withdraw $200", r);
const total = (id) => db.prepare("SELECT cash + bank AS t FROM wallets WHERE user_id = ?").get(id).t;
expect(total(idOf("Bank_A")) === 1000, "moving money never makes money (total still $1,000)");
const reasons = db.prepare("SELECT reason FROM ledger WHERE user_id = ? ORDER BY id").all(idOf("Bank_A")).map((x) => x.reason);
expect(reasons.join() === "opening,deposit,withdraw", "every move has its ledger row", reasons);

// the daily fee: give A $125,000 in the bank (server side, as a prize would), then let days pass
const idA = idOf("Bank_A");
W.world.wallet.change(idA, 124600, "prize", "check:prize");
W.world.wallet.change(idA, 125000, "deposit", "check:dep");
r = await call("/api/wallet", { token: A.token });
expect(r.bank === 125400, "bank holds $125,400", r);
clock.t += 864e5 * 0.5;
r = await call("/api/wallet", { token: A.token });
expect(r.bank === 125400, "no fee before a full day", r);
clock.t += 864e5 * 0.6;
r = await call("/api/wallet", { token: A.token });
expect(r.bank === 125400 - Math.floor(100400 * 0.005), "one day: 0.5% of the part above $25,000", r);
const b1 = r.bank;
r = await call("/api/wallet", { token: A.token });
expect(r.bank === b1, "asking again the same day charges nothing more", r);
clock.t += 864e5 * 2;
r = await call("/api/wallet", { token: A.token });
let exp = b1; for (let i = 0; i < 2; i++) exp -= Math.floor((exp - 25000) * 0.005);
expect(r.bank === exp, "two more days charged one after the other", [r.bank, exp]);
const fees = db.prepare("SELECT COUNT(*) AS n FROM ledger WHERE user_id = ? AND reason = 'fee'").get(idA).n;
expect(fees === 2, "each settlement is one fee ledger row", fees);

// admin
const routes = ["overview", "money", "ban", "kick", "reset-password", "ledger", "usage", "reset-player", "backup"];
for (const t of [undefined, "", A.token, "f".repeat(64)]) {
  for (const p of routes) {
    const x = await raw("/api/admin/" + p, { token: t, name: "Bank_A", amount: 5, banned: true, confirm: "Bank_A" });
    if (x.status !== 403) fail(`/api/admin/${p} answered ${x.status} to a non-admin`);
  }
}
ok("every admin route refuses guests, bad tokens and non-admins (403)");
db.prepare("UPDATE users SET admin = 1 WHERE name = ?").run("Boss_B");
r = await call("/api/admin/overview", { token: B.token });
expect(r.ok && r.players === 2 && r.usage && r.usage.ok && r.usage.requests > 0, "admin overview with today's usage", r && { players: r.players, usage: r.usage });
expect(!JSON.stringify(r).match(/pw_hash|pw_salt|rc_hash|token_hash/), "overview shows no hashes or tokens");
let x = await raw("/api/admin/money", { token: B.token, name: "Bank_A", amount: 1000000 });
expect(x.status === 501 && total(idA) === db.prepare("SELECT cash + bank AS t FROM wallets WHERE user_id = ?").get(idA).t, "admin money route not wired (501): no money made from a browser", x.status);
r = await call("/api/admin/ledger", { token: B.token, name: "Bank_A", limit: 3 });
expect(r.ok && r.wired && r.entries.length === 3 && r.entries[0].reason === "fee", "admin reads a player's newest ledger rows", r);
r = await call("/api/admin/usage", { token: B.token, days: 3 });
expect(r.ok && r.wired && r.entries.length >= 1, "admin reads usage history", r);
r = await call("/api/admin/kick", { token: B.token, name: "Bank_A" });
expect(r.ok && r.kicked === false, "kick answers (nothing to kick in the headless world)", r);
const log = db.prepare("SELECT action, detail FROM admin_log").all();
expect(log.some((l) => l.action === "kick") && !JSON.stringify(log).match(/[0-9a-f]{64}/), "admin actions logged without tokens", log);

// backup
x = await raw("/api/admin/backup", { token: B.token });
const dump = x.json;
expect(x.status === 200 && dump && dump.checksum && dump.tables.users && dump.tables.wallets && dump.tables.ledger, "admin downloads a JSON backup", x.status);
expect(!dump.tables.sessions && !dump.tables.login_fails, "sessions and sign-in failures left out");
expect(/attachment/.test(x.headers.get("content-disposition") || ""), "offered as a download");
const fresh = new DatabaseSync(":memory:");
const fsql = fakeSql(fresh);
migrate(fsql);
const res = await restoreDatabase(fsql, dump, { migrateFn: migrate });
const same = res.ok && fresh.prepare("SELECT cash, bank FROM wallets WHERE user_id = ?").get(idA).bank === exp;
expect(same, "the backup restores into a fresh database", res);

console.log(fails ? `\n${fails} FAILED` : "\ncheck:worldwire passed");
process.exit(fails ? 1 : 0);

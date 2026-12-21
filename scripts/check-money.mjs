// SQLite-backed tests of the internal Worker ledger. No network calls.
import assert from "node:assert/strict";
import { makeWorld } from "./worker-harness.mjs";
import { MIGRATIONS, migrate, schemaVersion } from "../worker/db.js";
import { DatabaseSync } from "node:sqlite";
import { fakeSql } from "./worker-harness.mjs";
import { wallets, walletSchema } from "../worker/money.js";

const db = new DatabaseSync(":memory:");
const sql = fakeSql(db);
const previous = MIGRATIONS.indexOf(walletSchema);
assert.ok(previous >= 1);
schemaVersion(sql);
for (const migration of MIGRATIONS.slice(0,previous)) sql.exec(migration);
sql.exec("INSERT INTO meta (k,v) VALUES ('schema_version', ?)", String(previous));
const first = 1;
sql.exec("INSERT INTO users (id,name,name_key,pw_salt,pw_hash,rc_salt,rc_hash,created) VALUES (?,?,?,?,?,?,?,?)",
  first, ...Array.from({length:6},()=>crypto.randomUUID()), Date.now());
sql.exec("INSERT INTO saves (user_id,data,updated) VALUES (?,?,?)",first,"{}",Date.now());
const { call, clock } = await makeWorld({db});
assert.equal(schemaVersion(sql), MIGRATIONS.length);
assert.equal(sql.exec("SELECT data FROM saves WHERE user_id = ?", first).one().data,"{}");
const create = async () => {
  const name = "Test_" + crypto.randomUUID().slice(0, 8);
  const signup = await call("/api/signup", { name, password: crypto.randomUUID() });
  assert.ok(signup.ok);
  return db.prepare("SELECT id FROM users WHERE name = ?").get(name).id;
};

const second = await create();
const storage = {
  sql,
  transactionSync(fn) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const value = fn();
      db.exec("COMMIT");
      return value;
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
  }
};
const { balance, change } = wallets(storage, () => ++clock.t);
const rows = id => sql.exec("SELECT * FROM ledger WHERE user_id = ? ORDER BY id", id).toArray();
assert.throws(() => balance(0));
assert.throws(() => balance(1e6));
for (const id of [first, second]) {
  assert.deepEqual(balance(id), { cash: 1000, bank: 0 });
  assert.deepEqual(balance(id), { cash: 1000, bank: 0 });
  assert.equal(rows(id).length, 1);
}
console.log("ok   old and new players open once, no guest wallet");

assert.deepEqual(change(first, 700, "deposit", "atm1"), { cash: 300, bank: 700 });
assert.deepEqual(change(first, 800, "registration", "car1"), { cash: 200, bank: 0 });
change(first, 500, "prize", "race1");
change(first, 400, "deposit", "atm2");
assert.deepEqual(change(first, 350, "ammo", "shop1"), { cash: 0, bank: 350 });
assert.deepEqual(change(first, 50, "withdraw", "atm3"), { cash: 50, bank: 300 });
assert.throws(() => change(first, 51, "deposit", "atm4"), /Insufficient/);
assert.throws(() => change(first, 301, "withdraw", "atm5"), /Insufficient/);
assert.throws(() => change(first, 500, "prize", "race1"), /Already processed/);
for (const reason of ["unknown", "opening", "__proto__"]) assert.throws(() => change(first, 1, reason, "fake"));
for (const n of [-1, 0, NaN, Infinity, 0.1, "1", Number.MAX_SAFE_INTEGER])
  assert.throws(() => change(first, n, "prize", "invalid"));
assert.equal(rows(first).length, 7);
console.log("ok   bank-first and cash-first, transfers, duplicates and invalid entries");

const spend = source => Promise.resolve().then(() => change(second, 800, "weapon", source));
const attempts = await Promise.allSettled([spend("a"), spend("b")]);
assert.equal(attempts.filter(a => a.status === "fulfilled").length, 1);
assert.match(attempts.find(a => a.status === "rejected").reason.message, /Insufficient/);
assert.deepEqual(balance(second), { cash: 200, bank: 0 });
assert.equal(rows(second).length, 2);

// Force a journal write failure after the wallet update.
db.exec("CREATE TEMP TRIGGER fault BEFORE INSERT ON ledger BEGIN SELECT RAISE(ABORT, 'test fault'); END;");
assert.throws(() => change(second, 10, "mission", "job"), /test fault/);
assert.deepEqual(balance(second), { cash: 200, bank: 0 });
console.log("ok   competing spends serialize and failed ledger insert rolls back the debit or credit");

migrate(sql);
for (const id of [first, second]) {
  let cash = 0, bank = 0;
  for (const r of rows(id)) {
    cash += r.cash_delta;
    bank += r.bank_delta;
    assert.equal(r.amount, r.cash_delta + r.bank_delta);
    assert.deepEqual([r.cash_after, r.bank_after], [cash, bank]);
    assert.ok(cash >= 0 && bank >= 0 && r.at > 0);
  }
  assert.deepEqual(wallets(storage).balance(id), { cash, bank });
}
console.log("ok   ledger replay matches both accounts across reopen");
db.close();

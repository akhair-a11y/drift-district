// SQLite-backed tests of the internal Worker ledger. No network calls.
// Stage 33 gate (npm run check:money). 33.1: the ledger (below, assert style). 33.5 (after it): death and arrest
// losses (math with the min/max, once per event id, Bank untouched, guests nothing), cash bags, giving cash (daily
// cap, refusals), the cheat flag (prize, mission, bag and car-sale earnings pay $0; a console fake is refused; it
// can't just be switched off), and the game side in the real game booted headless (wasted / busted report once,
// minigames and guests don't, the killer's bag, the H key give, iamgod tells the server, the HUD notice).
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

/* ======================================================================= 33.5 */
const { bootGame } = await import("./headless.mjs");
const { LOSS, GIVE, BAG, CHEAT, lossFor } = await import("../worker/losses.js");
const { PRIZES } = await import("../worker/prizes.js");
let fails = 0;
const ok = (m) => console.log("ok   " + m);
const expect = (c, m, info) => { if (c) ok(m); else { fails++; console.log("FAIL " + m + (info !== undefined ? ": " + JSON.stringify(info) : "")); } };
const guard = async (name, fn) => { try { await fn(); } catch (e) { fails++; console.log(`FAIL ${name}: ${e.stack || e.message}`); } };

await guard("loss math", async () => {
  const d = (c) => lossFor("death", c), a = (c) => lossFor("arrest", c);
  expect(d(0) === 0 && d(50) === 50 && d(100) === 100 && d(500) === 100 && d(1000) === 100 && d(5000) === 500 && d(99999) === 9999 &&
    d(100000) === 10000 && d(5e6) === 10000, "death: 10% of Cash, min $100, max $10,000, never more than the Cash");
  expect(a(0) === 0 && a(300) === 300 && a(1000) === 500 && a(2500) === 500 && a(10000) === 2000 && a(125000) === 25000 && a(1e7) === 25000,
    "arrest: 20% of Cash, min $500, max $25,000, never more than the Cash");
  expect(LOSS.death.max === 10000 && LOSS.arrest.min === 500 && GIVE.day === 10000 && BAG.share === 0.5, "the plan's numbers", { LOSS, GIVE, BAG });
  expect(lossFor("fine", 1000) === 0 && lossFor("death", -5) === 0 && lossFor("death", 1.5) === 0, "unknown kinds and odd numbers lose nothing");
});

const W = await makeWorld();
const { world: WW, db: wdb, clock: wclock } = W;
const wcall = W.call, wraw = W.raw;
const tickS = (s) => { wclock.t += s * 1000; };
const uidOf = (n) => wdb.prepare("SELECT id FROM users WHERE name = ?").get(n).id;
const bal = (n) => { WW.wallet.balance(uidOf(n)); return wdb.prepare("SELECT cash, bank FROM wallets WHERE user_id = ?").get(uidOf(n)); };
const lrows = (n, reason) => wdb.prepare("SELECT * FROM ledger WHERE user_id = ? AND reason = ? ORDER BY id").all(uidOf(n), reason);
const users = {};
for (const n of ["Loss_A", "Loss_B", "Loss_C", "Rich_D"]) users[n] = (await wcall("/api/signup", { name: n, password: "long enough 9" })).token;
const tA = users.Loss_A, tB = users.Loss_B, tC = users.Loss_C, tD = users.Rich_D;
const credit = (n, amt, src) => WW.wallet.change(uidOf(n), amt, "gift", "test:" + src);   // test money (server side only)

await guard("death and arrest", async () => {
  let r = await wraw("/api/loss", { kind: "death", id: "guest0001" });
  expect(r.status === 401 && !r.json.ok, "signed out: no loss route (401)", r.status);
  await wcall("/api/bank", { token: tA, type: "deposit", amount: 500 });
  r = await wcall("/api/loss", { token: tA, kind: "death", id: "death0001" });
  expect(r.ok && r.lost === 100 && r.cash === 400 && r.bank === 500 && !r.bag, "a death on $500 Cash costs the $100 minimum; Bank $500 untouched", r);
  r = await wcall("/api/loss", { token: tA, kind: "death", id: "death0001" });
  expect(r.ok && r.again && bal("Loss_A").cash === 400 && lrows("Loss_A", "death").length === 1, "the same death reported twice is taken once", r);
  r = await wcall("/api/loss", { token: tA, kind: "arrest", id: "arrest001", amount: 1 });
  expect(r.ok && r.lost === 400 && r.cash === 0 && r.bank === 500, "an arrest with $400 Cash takes the $400 (min $500, never below $0), Bank safe; a browser amount ignored", r);
  r = await wcall("/api/loss", { token: tA, kind: "death", id: "death0002" });
  expect(r.ok && r.lost === 0 && bal("Loss_A").cash === 0, "no Cash: nothing to lose", r);
  for (const [kind, id] of [["fine", "abcd0001"], ["__proto__", "abcd0002"], ["death", "ab"], ["death", "a b c d"], ["arrest", 12345], ["", "abcd0003"]]) {
    r = await wcall("/api/loss", { token: tA, kind, id });
    if (r.ok) expect(false, "a bad loss report was taken: " + JSON.stringify([kind, id]));
  }
  ok("unknown kinds and bad event ids are refused");
  credit("Rich_D", 199000, "rich1");   // $200,000
  r = await wcall("/api/loss", { token: tD, kind: "death", id: "richdeath1" });
  expect(r.ok && r.lost === 10000 && r.cash === 190000, "a death on $200,000 costs the $10,000 maximum", r);
  r = await wcall("/api/loss", { token: tD, kind: "arrest", id: "richbust01" });
  expect(r.ok && r.lost === 25000 && r.cash === 165000, "an arrest costs the $25,000 maximum", r);
  const rows = [...lrows("Rich_D", "death"), ...lrows("Rich_D", "arrest"), ...lrows("Loss_A", "death"), ...lrows("Loss_A", "arrest")];
  expect(rows.length === 4 && rows.every((x) => x.amount < 0 && x.bank_delta === 0 && x.cash_delta === x.amount), "each loss is one ledger row, from Cash only", rows.map((x) => [x.reason, x.amount, x.bank_delta]));
});

await guard("cash bags", async () => {
  credit("Loss_A", 20000, "bag1");   // A: $20,000 Cash
  let r = await wcall("/api/loss", { token: tA, kind: "death", id: "pvpdeath01", killer: "Loss_B" });
  expect(r.ok && r.lost === 2000 && r.bag && r.bag.amount === 1000 && /^[0-9a-f]{12}$/.test(r.bag.id), "killed by a player: $2,000 lost, half ($1,000) drops as a bag", r);
  const bag = r.bag.id, b0 = bal("Loss_B").cash;
  r = await wcall("/api/bag", { token: tB, id: bag });
  expect(r.ok && r.amount === 1000 && bal("Loss_B").cash === b0 + 1000 && lrows("Loss_B", "bag").length === 1, "the first to pick it up gets $1,000 (reason bag)", r);
  r = await wcall("/api/bag", { token: tC, id: bag });
  const r2 = await wcall("/api/bag", { token: tB, id: bag });
  expect(!r.ok && r.gone && !r2.ok && r2.gone, "nobody gets it twice", [r, r2]);
  r = await wcall("/api/loss", { token: tA, kind: "death", id: "pvpdeath02", killer: "loss_a" });
  expect(r.ok && r.lost > 0 && !r.bag, "naming yourself as the killer drops nothing", r);
  r = await wcall("/api/loss", { token: tA, kind: "death", id: "pvpdeath03", killer: "Loss_C" });
  const old = r.bag && r.bag.id;
  tickS(BAG.lifeMs / 1000 + 1);
  r = await wcall("/api/bag", { token: tC, id: old });
  expect(old && !r.ok && r.gone, "a bag left 5 minutes is gone", r);
  for (const id of ["", "zz", "0123456789ab", 5, null]) { r = await wcall("/api/bag", { token: tC, id }); if (r.ok) expect(false, "a made-up bag paid: " + JSON.stringify(id)); }
  ok("made-up bag ids pay nothing");
});

await guard("giving cash", async () => {
  tickS(86400 * 2);   // a fresh day for everyone
  credit("Loss_C", 30000, "give1");
  await wcall("/api/wallet", { token: tB });   // B is online (a live session)
  const c0 = bal("Loss_C").cash, b0 = bal("Loss_B").cash;
  let r = await wcall("/api/give", { token: tC, to: "loss_b", amount: 4000, id: "give00001" });
  expect(r.ok && r.gave === 4000 && r.to === "Loss_B" && r.left === 6000 && bal("Loss_C").cash === c0 - 4000 && bal("Loss_B").cash === b0 + 4000,
    "C gives B $4,000 face to face (name not case-sensitive); $6,000 left today", r);
  const g = lrows("Loss_C", "give"), f = lrows("Loss_B", "gift");
  expect(g.length === 1 && f.length === 1 && g[0].amount === -4000 && f[0].amount === 4000 && g[0].source === f[0].source && g[0].bank_delta === 0,
    "a give row (Cash out) and a gift row (Cash in), same source", { g, f });
  r = await wcall("/api/give", { token: tC, to: "Loss_B", amount: 4000, id: "give00001" });
  expect(r.ok && r.again && bal("Loss_C").cash === c0 - 4000, "the same give twice (double press) pays once", r);
  r = await wcall("/api/give", { token: tC, to: "Loss_B", amount: 7000 });
  expect(!r.ok && /6,000 more today/.test(r.error) && r.left === 6000, "over the $10,000 a day: refused, says what's left", r);
  r = await wcall("/api/give", { token: tC, to: "Loss_B", amount: 6000 });
  expect(r.ok && r.left === 0, "up to exactly $10,000 a day", r);
  r = await wcall("/api/give", { token: tC, to: "Loss_B", amount: 1 });
  expect(!r.ok && /all you can today/.test(r.error), "then nothing more that day", r);
  for (const [to, amount, why] of [["Loss_A", 10, "yourself"], ["Nobody_X", 10, "an unknown name"], ["Loss_B", 0, "$0"], ["Loss_B", -50, "a negative"], ["Loss_B", 1.5, "cents"],
    ["Loss_B", "100", "a string"], ["Loss_B", 20000, "over the cap"], [null, 10, "no name"]]) {
    r = await wcall("/api/give", { token: tA, to, amount });
    if (r.ok) expect(false, "give to " + why + " went through");
  }
  ok("refused: yourself, unknown names, $0, negatives, cents, strings, over $10,000, no name");
  r = await wcall("/api/give", { token: tA, to: "Loss_B", amount: 999999 });
  expect(!r.ok, "more than you carry is refused", r);
  const tE = (await wcall("/api/signup", { name: "Poor_E", password: "long enough 8" })).token;
  await wcall("/api/bank", { token: tE, type: "deposit", amount: 900 });   // $100 Cash, $900 Bank
  r = await wcall("/api/give", { token: tE, to: "Loss_B", amount: 500 });
  expect(!r.ok && /don't have that much/.test(r.error) && bal("Poor_E").cash === 100 && bal("Poor_E").bank === 900, "more than the Cash you carry: refused, nothing moves (Bank isn't given)", r);
  tickS(10 * 60);   // B goes quiet (no request for 10 minutes)
  r = await wcall("/api/give", { token: tA, to: "Loss_B", amount: 10 });
  expect(!r.ok && /signed in/.test(r.error), "the recipient must be signed in (a live session)", r);
  await wcall("/api/wallet", { token: tB });
  r = await wcall("/api/give", { token: tA, to: "Loss_B", amount: 10 });
  expect(r.ok, "back online: it goes", r);
  // a bag counts against the dead player's daily giving (no farming past $10,000 with deaths)
  tickS(86400);
  credit("Rich_D", 1, "two");
  await wcall("/api/wallet", { token: tA });   // A online
  const gv = await wcall("/api/give", { token: tD, to: "Loss_A", amount: 9500 });
  expect(gv.ok && gv.left === 500, "D gives A $9,500", gv);
  r = await wcall("/api/loss", { token: tD, kind: "death", id: "farmdeath1", killer: "Loss_A" });
  expect(r.ok && r.lost === 10000 && r.bag && r.bag.amount === 500, "after giving $9,500, a death's bag holds only the $500 left of the day's giving", r);
  r = await wcall("/api/loss", { token: tD, kind: "death", id: "farmdeath2", killer: "Loss_A" });
  expect(r.ok && r.lost === 10000 && !r.bag, "and the next death drops nothing", r);
  r = await wcall("/api/give", { token: tD, to: "Loss_A", amount: 1 });
  expect(!r.ok, "and no more giving that day either", r);
});

await guard("cheat flag", async () => {
  tickS(86400);
  let r = await wcall("/api/cheats", { token: tB });
  expect(r.ok && !r.cheats, "no flag to start with", r);
  r = await wcall("/api/cheats", { token: tB, on: true });
  expect(r.ok && r.cheats && r.on && r.until > wclock.t, "iamgod on: the server flags the account", r);
  const b0 = bal("Loss_B").cash;
  r = await wraw("/api/prize", { token: tB, kind: "arena-win", id: "cheatprize1", amount: 99999 });
  expect(r.status === 403 && !r.json.ok && /Cheats on/.test(r.json.error) && bal("Loss_B").cash === b0, "a prize (even faked from the console) pays $0 while the flag is on", r.json);
  // a mission finished by a flagged leader pays nothing, whatever the browser says
  WW.missions.allowTest = true;
  const st = await wcall("/api/mission/start", { token: tB, id: "courier-test" });
  tickS(30);
  const m0 = bal("Loss_B").cash;
  r = await wcall("/api/mission/finish", { token: tB, mtoken: st.mtoken, result: { loot: 0, cheats: false } });
  expect(st.ok && r.ok && r.total === 0 && r.cheats && bal("Loss_B").cash === m0, "a mission finished with the flag on pays $0 (cheats: false from the browser ignored)", { st: st.ok, r });
  WW.missions.allowTest = false;
  r = await wcall("/api/cheats", { token: tB, on: false });
  expect(r.ok && r.cheats && !r.on, "switching it off doesn't clear it at once (10-minute cool-down)", r);
  r = await wcall("/api/prize", { token: tB, kind: "arena-win", id: "cheatprize2" });
  expect(!r.ok && /Cheats on/.test(r.error), "so a quick off-and-claim from the console is refused too", r);
  r = await wcall("/api/loss", { token: tA, kind: "death", id: "cheatbag01", killer: "Loss_B" });
  const bag = r.bag && r.bag.id;
  r = await wcall("/api/bag", { token: tB, id: bag });
  const r2 = await wcall("/api/bag", { token: tC, id: bag });
  expect(bag && !r.ok && r.cheats && r2.ok, "a cash bag: refused with cheats on, and still there for someone else", [r, r2]);
  let threw = "";
  try { WW.wallet.change(uidOf("Loss_B"), 500, "carsale", "chop:test1"); } catch (e) { threw = e.message; }
  expect(/Cheats on/.test(threw), "a car sale (a chop shop sale, like a sell-back) pays $0 with the flag on (wallet refuses the earning)", threw);
  WW.wallet.change(uidOf("Loss_B"), 300, "sale", "home:test1");
  ok("a home sold back still refunds (your own purchase, not earnings)");
  tickS(CHEAT.offMs / 1000 + 1);
  r = await wcall("/api/cheats", { token: tB });
  const p = await wcall("/api/prize", { token: tB, kind: "arena-win", id: "cheatprize3" });
  expect(!r.cheats && p.ok && p.amount === PRIZES["arena-win"].amount, "10 minutes after switching off, prizes pay again", [r, p]);
  r = await wcall("/api/cheats", { token: tB, used: true });
  expect(r.ok && r.cheats && !r.on && r.until - wclock.t === CHEAT.offMs, "a one-off menu code: no earnings for 10 minutes", r);
  tickS(CHEAT.offMs / 1000 + 1);
  r = await wcall("/api/cheats", { token: tC, on: true });
  tickS(CHEAT.onMs / 1000 + 1);
  r = await wcall("/api/cheats", { token: tC });
  expect(r.ok && !r.cheats, "the flag runs out on its own after 6 hours without word from the game", r);
  const bad = wdb.prepare("SELECT COUNT(*) AS n FROM wallets WHERE cash < 0 OR bank < 0").get().n;
  const sums = wdb.prepare("SELECT w.cash + w.bank AS t, (SELECT SUM(amount) FROM ledger l WHERE l.user_id = w.user_id) AS s FROM wallets w").all();
  expect(!bad && sums.every((x) => x.t === x.s), "no negative balance; every balance is the sum of its ledger rows", sums);
});

/* ---------------- the game side (real game, headless) ---------------- */
const m = await bootGame();
const ACC = await import("../src/game/account.js");
const E = await import("../src/game/economy.js");
const GC = await import("../src/game/give-cash.js");
const L = m["14"], CB = m["18"], S = m["35"], P = m["05"], SC = await import("../src/game/00-scene.js");
const calls = [];
const fetchFake = async (url, o) => {
  const path = String(url).replace(/^https?:\/\/[^/]+/, "");
  const body = o && o.body ? JSON.parse(o.body) : undefined;
  calls.push({ path, body });
  const res = await wraw(path, body);
  return { status: res.status, text: async () => res.text, json: async () => res.json };
};
const store = new Map();
ACC.configure({ fetch: fetchFake, storage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) } });
E.configureEconomy({ fetch: fetchFake });
const settle = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setTimeout(r, 0)); };
let t = 0;
const run = (sec) => { for (let i = 0; i < Math.round(sec * 60); i++) { t += 1 / 60; S.step(1 / 60, t); } };
const since = (n0, path) => calls.slice(n0).filter((c) => c.path === path);
const clearFate = () => { run(4); L.respawnPlayer(); run(0.5); };

await guard("guest", async () => {
  ACC.playAsGuest(); E.startEconomy(); await settle();
  run(0.5);
  const n0 = calls.length;
  L.wasted(); await settle(); clearFate();
  L.busted(); await settle(); clearFate();
  CB.set_god(true); run(0.5); CB.set_god(false); run(0.5); await settle();
  expect(calls.length === n0, "a guest: dying, getting busted and iamgod make no API call at all", calls.slice(n0));
  expect(!GC.cashKey("KeyH") && GC.giveTarget() === null, "a guest: no give prompt");
});

await guard("signed in: losses", async () => {
  const su = await ACC.signUp("Game_Loss", "long enough 7");
  if (!su.ok) throw new Error("sign up failed " + JSON.stringify(su));
  await settle(); run(0.2); await settle();
  credit("Game_Loss", 9000, "g1");   // $10,000 Cash
  await E.refreshEcon(); await settle();
  let n0 = calls.length;
  L.wasted(); L.wasted(); await settle();
  let sent = since(n0, "/api/loss");
  expect(sent.length === 1 && sent[0].body.kind === "death" && !("amount" in sent[0].body) && bal("Game_Loss").cash === 9000 && E.econ.cash === 9000,
    "wasted in free roam: one report (no amount sent); the server takes 10% ($1,000); the mirror shows $9,000", { sent, cash: bal("Game_Loss"), econ: E.econ.cash });
  const again = await E.reportLoss("death", null, sent[0].body.id); await settle();
  expect(again.ok && again.again && bal("Game_Loss").cash === 9000, "the same death sent again is taken once", again);
  clearFate();
  n0 = calls.length;
  L.busted(); await settle();
  sent = since(n0, "/api/loss");
  expect(sent.length === 1 && sent[0].body.kind === "arrest" && bal("Game_Loss").cash === 7200 && bal("Game_Loss").bank === 0, "busted: 20% of Cash ($1,800); Bank untouched", { sent, cash: bal("Game_Loss") });
  clearFate();
});

await guard("signed in: no loss in a minigame", async () => {
  const AP = await import("../src/game/activity-places.js");
  const A = await import("../src/game/activity.js");
  const X0 = 46, Z0 = 60;
  AP.definePlace({ id: "t-loss", name: "LOSS TEST", at: () => [X0, Z0], h: 0, r: 6, col: "#7ad7ff", exit: [0, -4] });
  A.registerActivity({ id: "t-loss-act", place: "t-loss", name: "LOSS TEST", col: "#7ad7ff", rules: ["Go."], duration: 60,
    setup(ctx) { A.dismountNow(ctx.place.x, ctx.place.z + 10, 0); }, step() {} });
  A.dismountNow(X0 + 1, Z0 + 1, 0); run(0.3);
  if (!A.actKey("race")) throw new Error("the test activity didn't open");
  for (let i = 0; i < 60 * 10 && !A.actBusy(); i++) run(1 / 60);
  const n0 = calls.length, c0 = bal("Game_Loss").cash;
  L.wasted(); await settle();
  expect(A.actBusy() && !since(n0, "/api/loss").length && bal("Game_Loss").cash === c0, "wasted inside a minigame: no loss asked, none taken", { busy: A.actBusy(), calls: calls.slice(n0) });
  run(5);
  if (A.actCur()) A.actKey("leave");
  for (let i = 0; i < 60 * 15 && A.actCur(); i++) { run(1 / 60); if (A.actCur() && A.actCur().phase === "results") A.actKey("leave"); }
  L.respawnPlayer(); run(0.5);
});

// fake friends standing next to me (no socket: online() just says yes)
const net = SC.net;
const cashTick = () => GC.updateCash(1 / 60);   // the per-frame part alone (a stand-in friend has no rig to draw)
const netOff = () => { for (const id of [...net.peers.keys()]) if (id === "k1" || id === "f1") net.peers.delete(id); net.state = "off"; };
const fakePeer = (id, name, dx = 1.5) => {
  const peer = { id, name, st: { m: "f" }, rig: { g: { visible: true } }, x: P.player.pos.x + dx, y: P.player.pos.y, z: P.player.pos.z, h: 0, copCars: new Map(), copPeds: new Map() };
  net.peers.set(id, peer); return peer;
};
await guard("signed in: killed by a player, the bag", async () => {
  net.state = "on"; net.id = "me";
  const killer = fakePeer("k1", "Loss_C", 30);
  killer.hitMeT = performance.now() / 1000;
  const n0 = calls.length, c0 = bal("Game_Loss").cash;
  L.wasted(); await settle();
  const sent = since(n0, "/api/loss")[0];
  const fate = GC.fates[GC.fates.length - 1];
  const bag = fate && fate.r && fate.r.bag;
  expect(sent && sent.body.killer === "Loss_C" && bag && bag.amount === Math.floor(lossFor("death", c0) / 2) && GC.bags.has(bag.id),
    "a death right after a player's hit names them; half the loss drops as a bag where I fell", { body: sent && sent.body, bag });
  netOff(); clearFate();
  // a bag from another player's death, told by message, picked up by walking over it
  const r = await wcall("/api/loss", { token: tD, kind: "death", id: "farmdeath9", killer: "Game_Loss" });
  tickS(86400); credit("Rich_D", 1, "three");
  const r2 = await wcall("/api/loss", { token: tD, kind: "death", id: "bagfortest", killer: "Game_Loss" });
  void r;
  const spot = P.player.pos;
  GC.cashMsg({ k: "cash", t: "bag", id: r2.bag.id, x: spot.x + 30, y: spot.y, z: spot.z }, killer);
  GC.cashMsg({ k: "cash", t: "bag", id: "not-a-bag", x: 1, y: 0, z: 1 }, killer);
  GC.cashMsg({ k: "cash", t: "bag", id: "0123456789ab", x: 1e9, y: 0, z: 1 }, killer);
  expect(GC.bags.has(r2.bag.id) && !GC.bags.has("not-a-bag") && !GC.bags.has("0123456789ab"), "a friend's bag shows; made-up ones (bad id, far off the map) don't");
  const c1 = bal("Game_Loss").cash, n1 = calls.length;
  for (let i = 0; i < 10; i++) cashTick();
  await settle();
  expect(!since(n1, "/api/bag").length, "30 m away: not picked up");
  P.player.pos.x = spot.x + 30;
  for (let i = 0; i < 10; i++) cashTick();
  await settle(); cashTick(); await settle();
  expect(since(n1, "/api/bag").length === 1 && bal("Game_Loss").cash === c1 + r2.bag.amount && !GC.bags.has(r2.bag.id),
    `walking over it: the server pays $${r2.bag.amount} once and it's gone`, { calls: since(n1, "/api/bag").length, cash: bal("Game_Loss").cash - c1 });
  GC.cashMsg({ k: "cash", t: "gone", id: fate.r.bag.id }, killer);
  expect(!GC.bags.has(fate.r.bag.id), "a bag someone else picked up disappears");
  P.player.pos.x -= 30;
});

await guard("signed in: giving cash", async () => {
  await wcall("/api/wallet", { token: tA });   // Loss_A is online
  net.state = "on"; net.id = "me";
  const friend = fakePeer("f1", "Loss_A", 1.8);
  cashTick();
  expect(GC.giveTarget() === friend && GC.give.near === friend && GC.give.hint && /GIVE CASH TO LOSS_A/.test(GC.give.hint.textContent), "on foot 1.8 m from a friend: the O prompt shows", GC.give.hint && GC.give.hint.textContent);
  expect(GC.cashKey("KeyH") && GC.give.open, "H opens the give panel");
  const c0 = bal("Game_Loss").cash, a0 = bal("Loss_A").cash, n0 = calls.length;
  let r = await GC.sendGive(1500); await settle();
  expect(r.ok && bal("Game_Loss").cash === c0 - 1500 && bal("Loss_A").cash === a0 + 1500 && !GC.give.open && E.econ.cash === c0 - 1500,
    "giving $1,500: the server moves it, the panel closes, my mirror follows", r);
  expect(since(n0, "/api/give").length === 1 && since(n0, "/api/give")[0].body.to === "Loss_A", "one request, by name");
  GC.cashKey("KeyH");
  r = await GC.sendGive(20000); await settle();
  expect(!r.ok && GC.give.open && /most|more today|all you can/.test(GC.give.status.textContent), "over the cap: refused, the reason shows in the panel", [r, GC.give.status.textContent]);
  GC.cashKey("Escape");
  expect(!GC.give.open, "Esc closes it");
  friend.x += 10; cashTick();
  expect(GC.giveTarget() === null && !GC.cashKey("KeyH"), "10 m away: no prompt, H does nothing");
  // the friend's side: a gift note makes the game re-read its balance (no number trusted from a player)
  const n2 = calls.length;
  GC.cashMsg({ k: "cash", t: "gift", amount: 999999 }, friend); await settle();
  expect(since(n2, "/api/wallet").length === 1, "a gift message only makes the game re-read the server's balance");
  netOff();
});

await guard("signed in: iamgod tells the server", async () => {
  let n0 = calls.length;
  CB.set_god(true); run(0.2); await settle(); run(0.1);
  let sent = since(n0, "/api/cheats");
  expect(sent.length === 1 && sent[0].body.on === true && E.econ.noEarn, "iamgod on: the server is told once; econ.noEarn for the HUD", { sent: sent.map((c) => c.body.on), noEarn: E.econ.noEarn });
  const tok = ACC.sessionToken(), c0 = bal("Game_Loss").cash;
  const f = await wcall("/api/prize", { token: tok, kind: "deathmatch", id: "consolefake9", amount: 4000 });
  expect(!f.ok && /Cheats on/.test(f.error) && bal("Game_Loss").cash === c0, "a prize faked from the console while iamgod is on: refused", f);
  n0 = calls.length;
  run(1); await settle();
  expect(!since(n0, "/api/cheats").length, "no repeat while it stays on (only every 10 minutes)");
  CB.set_god(false); run(0.2); await settle(); run(0.1);
  sent = since(n0, "/api/cheats");
  expect(sent.length === 1 && sent[0].body.on === false && E.econ.noEarn, "iamgod off: the server is told; still no earnings for the cool-down", { sent: sent.map((c) => c.body.on), noEarn: E.econ.noEarn });
  n0 = calls.length;
  const FR = await import("../src/game/free-roam-cheats.js");
  FR.menuCode("leavemealone"); await settle();
  expect(since(n0, "/api/cheats").length === 1 && since(n0, "/api/cheats")[0].body.used === true, "a menu code (leavemealone) tells the server too");
  expect(CB.god === false, "iamgod still switches (it just earns nothing)");
});

await guard("signed out", async () => {
  await ACC.signOut(); await settle(); ACC.playAsGuest(); await settle();
  const n0 = calls.length;
  run(0.3); L.wasted(); await settle(); clearFate();
  expect(calls.length === n0 && !E.econ.noEarn, "signed out: nothing asked, no notice", calls.slice(n0));
});

await guard("hud", async () => {
  const { createServer } = await import("vite");
  const React = (await import("react")).default;
  const { renderToStaticMarkup } = await import("react-dom/server");
  const vite = await createServer({ configFile: false, logLevel: "silent", appType: "custom", server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true, include: [] } });
  try {
    const { MoneyHud } = await vite.ssrLoadModule("/src/ui/MainMenu.jsx");
    const on = renderToStaticMarkup(React.createElement(MoneyHud, { wallet: { cash: 5, bank: 0, noEarn: true }, place: "top", level: 1, xp: 0, next: 100 }));
    const off = renderToStaticMarkup(React.createElement(MoneyHud, { wallet: { cash: 5, bank: 0 }, place: "top", level: 1, xp: 0, next: 100 }));
    const st = renderToStaticMarkup(React.createElement(MoneyHud, { wallet: { cash: 5, bank: 0, noEarn: true }, place: "stack" }));
    expect(/Cheats on:.*no earnings/.test(on) && !/Cheats/.test(off) && /Cheats on: no earnings/.test(st), "the top bar says \"Cheats on: no earnings\" (top and phone stack) only while it's so");
    const src = (await import("node:fs")).readFileSync("src/DriftDistrict.jsx", "utf8");
    expect(/noEarn: !!e\.noEarn/.test(src), "the React shell passes econ.noEarn to the money HUD");
  } finally { await vite.close(); }
});

if (fails) { console.log(`check:money FAILED (${fails})`); process.exit(1); }
console.log("check:money passed");
process.exit(0);


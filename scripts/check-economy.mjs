// check:economy (online plan 33.2): Cash and Bank mirrored on the client, prizes paid by the server.
//  server (worker/prizes.js through worker/world.js /api/prize): a prize pays its table amount once; a repeat id, an
//    unknown kind, a bad id, a claim sooner than the kind's play time and anything over the daily cap are refused;
//    a browser number (amount) is ignored; guests can't claim; every payment has its ledger row.
//  client (src/game/economy.js, the real game booted headless): a guest makes no API call and keeps the local wallet
//    (38-wrestling.js addMoney); signing in mirrors the server's balances (econ, onEcon, the gun shop's `wallet`);
//    a won activity asks for its prize and the mirror shows the new Cash; iamgod on (now or at the start of the run)
//    asks nothing; a payout faked from the console (requestPrize with a made-up kind, addMoney with an amount) pays
//    nothing; the HUD's money sits in the top bar on wide screens and in the top-left stack on phones.
// Exit code 1 on any failure.   npm run check:economy
import { makeWorld } from "./worker-harness.mjs";
import { bootGame } from "./headless.mjs";
import { PRIZES, MIN_GAP, DAY_CAP } from "../worker/prizes.js";

let fails = 0;
const fail = (m) => { fails++; console.log("FAIL " + m); };
const ok = (m) => console.log("ok   " + m);
const expect = (c, m, info) => (c ? ok(m) : fail(m + (info !== undefined ? ": " + JSON.stringify(info) : "")));
const guard = async (name, fn) => { try { await fn(); } catch (e) { fail(`${name}: ${e.stack || e.message}`); } };

const W = await makeWorld();
const { call, clock, db } = W;
const idOf = (n) => db.prepare("SELECT id FROM users WHERE name = ?").get(n).id;
const cashOf = (n) => db.prepare("SELECT cash, bank FROM wallets WHERE user_id = ?").get(idOf(n));
const tick = (s) => { clock.t += s * 1000; };

/* ---------------- server ---------------- */
await guard("server", async () => {
  const A = await call("/api/signup", { name: "Prize_A", password: "long enough 1" });
  let r = await call("/api/prize", { kind: "arena-win", id: "guest01" });
  expect(r && !r.ok, "a guest can't claim a prize", r);

  r = await call("/api/prize", { token: A.token, kind: "arena-win", id: "match0001" });
  expect(r.ok && r.amount === PRIZES["arena-win"].amount && r.cash === 1000 + PRIZES["arena-win"].amount, "a DD Arena win pays the table amount into Cash", r);
  const row = db.prepare("SELECT reason, source, amount FROM ledger WHERE user_id = ? ORDER BY id DESC").get(idOf("Prize_A"));
  expect(row.reason === "prize" && row.source === "arena-win:match0001" && row.amount === 1000, "with its ledger row (reason prize, source kind:id)", row);

  tick(600);
  r = await call("/api/prize", { token: A.token, kind: "arena-win", id: "match0001" });
  expect(!r.ok && /already/i.test(r.error), "the same id again is refused (pays once)", r);
  for (const kind of ["jackpot", "__proto__", "constructor", "toString", "", null, 5, "prize"]) {
    r = await call("/api/prize", { token: A.token, kind, id: "fake" + String(kind).replace(/\W/g, "") + "01" });
    if (r.ok) fail("unknown kind paid: " + JSON.stringify(kind));
  }
  ok("unknown kinds refused (jackpot, __proto__, constructor, toString, empty, null, number)");
  for (const id of ["", "ab", "x".repeat(60), "a b c d", "a/b/c/d", 12345, null, { a: 1 }]) {
    r = await call("/api/prize", { token: A.token, kind: "drag", id });
    if (r.ok) fail("bad id paid: " + JSON.stringify(id));
  }
  ok("bad ids refused (empty, short, long, spaces, slashes, not a string)");

  const before = cashOf("Prize_A").cash;
  r = await call("/api/prize", { token: A.token, kind: "drag", id: "rich0001", amount: 1e9, cash: 1e9 });
  expect(r.ok && r.amount === PRIZES.drag.amount && cashOf("Prize_A").cash === before + PRIZES.drag.amount, "a browser amount is ignored: the table decides", r);

  // pace: same kind (or group) sooner than its gap, any prize sooner than MIN_GAP
  tick(5);
  r = await call("/api/prize", { token: A.token, kind: "drag", id: "rich0002" });
  expect(!r.ok && /soon/i.test(r.error) && r.wait > 0, "the same kind 5 s later is too soon", r);
  r = await call("/api/prize", { token: A.token, kind: "obstacle", id: "obst0001" });
  expect(!r.ok && /soon/i.test(r.error), `any prize within ${MIN_GAP} s of the last is too soon`, r);
  tick(MIN_GAP);
  r = await call("/api/prize", { token: A.token, kind: "obstacle", id: "obst0001" });
  expect(r.ok, "another kind after the minimum gap pays", r);
  tick(PRIZES.drag.gap);
  r = await call("/api/prize", { token: A.token, kind: "drag", id: "rich0002" });
  expect(r.ok, "the same kind after its play time pays", r);
  tick(PRIZES["arena-win"].gap + 1);
  r = await call("/api/prize", { token: A.token, kind: "arena-lose", id: "match0002" });
  expect(r.ok && r.amount === PRIZES["arena-lose"].amount, "showing up at DD Arena pays the small fee", r);
  tick(MIN_GAP + 1);
  r = await call("/api/prize", { token: A.token, kind: "arena-win", id: "match0003" });
  expect(!r.ok && /soon/i.test(r.error), "win and lose share the arena's pace (one match, one prize)", r);

  // the daily cap: keep claiming the biggest prizes as fast as the pace allows
  const B = await call("/api/signup", { name: "Prize_B", password: "long enough 2" });
  const kinds = Object.keys(PRIZES).sort((a, b) => PRIZES[b].amount - PRIZES[a].amount);
  let paid = 0, n = 0, capped = null;
  for (let i = 0; i < 200 && !capped; i++) {
    tick(MIN_GAP + 1);
    for (const kind of kinds) {
      const q = await call("/api/prize", { token: B.token, kind, id: "cap" + String(i).padStart(4, "0") });
      if (q.ok) { paid += q.amount; n++; break; }
      if (/today/.test(q.error)) { capped = q; break; }
    }
  }
  expect(capped && paid <= DAY_CAP && paid > DAY_CAP / 2, `a console script hits the daily cap ($${paid.toLocaleString()} in ${n} prizes, cap $${DAY_CAP.toLocaleString()})`, { paid, capped });
  tick(86400);
  r = await call("/api/prize", { token: B.token, kind: "drag", id: "nextday01" });
  expect(r.ok, "the next day pays again", r);

  const bad = db.prepare("SELECT COUNT(*) AS n FROM wallets WHERE cash < 0 OR bank < 0").get().n;
  const sums = db.prepare("SELECT w.user_id, w.cash + w.bank AS t, (SELECT SUM(amount) FROM ledger l WHERE l.user_id = w.user_id) AS s FROM wallets w").all();
  expect(!bad && sums.every((x) => x.t === x.s), "no negative balance; every balance is the sum of its ledger rows", sums);
});

/* ---------------- client, in the real game ---------------- */
const m = await bootGame();
const ACC = await import("../src/game/account.js");
const E = await import("../src/game/economy.js");
const WR = m["38"], CB = m["18"], S = m["35"];
const A = await import("../src/game/activity.js");
const AP = await import("../src/game/activity-places.js");

const calls = [];
const fetchFake = async (url, o) => {
  const path = String(url).replace(/^https?:\/\/[^/]+/, "");
  calls.push(path);
  const res = await W.raw(path, o && o.body ? JSON.parse(o.body) : undefined);
  return { status: res.status, text: async () => res.text, json: async () => res.json };
};
const store = new Map();
ACC.configure({ fetch: fetchFake, storage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) } });
E.configureEconomy({ fetch: fetchFake });
const settle = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0)); };
let t = 0;
const run = (sec) => { for (let i = 0; i < Math.round(sec * 60); i++) { t += 1 / 60; S.step(1 / 60, t); } };

await guard("guest", async () => {
  ACC.playAsGuest();
  E.startEconomy();
  await settle();
  const w0 = WR.wallet;
  WR.addMoney(500);
  const r = await E.requestPrize("arena-win", "guest0001");
  await E.refreshEcon();
  await settle();
  expect(WR.wallet === w0 + 500, "a guest's DD Arena money still goes to the local wallet (+$500)", [w0, WR.wallet]);
  expect(r.skipped === "guest" && !E.econ.on && calls.length === 0, "a guest makes no API call at all", { r, calls });
});

let mirror = [];
E.onEcon((e) => mirror.push(e));
await guard("sign in", async () => {
  const su = await ACC.signUp("Eco_Player", "long enough 3");
  if (!su.ok) throw new Error("sign up failed: " + JSON.stringify(su));
  await settle();
  const srv = cashOf("Eco_Player");
  expect(E.econ.on && E.econ.loaded && E.econ.cash === srv.cash && E.econ.bank === srv.bank, "signed in: the mirror shows the server's Cash and Bank", { econ: E.econ, srv });
  expect(WR.wallet === srv.cash, "the old `wallet` (gun shop) now shows the server's Cash", [WR.wallet, srv.cash]);
  // money moved on the server (an ATM deposit) shows after a refresh
  await call("/api/bank", { token: ACC.sessionToken(), type: "deposit", amount: 400 });
  await E.refreshEcon(); await settle();
  expect(E.econ.cash === 600 && E.econ.bank === 400, "a refresh follows the server (deposit $400: 600 / 400)", E.econ);
  // a local amount means nothing for a signed-in player
  const n0 = calls.length;
  WR.addMoney(5000);
  await settle();
  expect(E.econ.cash === 600 && cashOf("Eco_Player").cash === 600 && calls.length === n0, "addMoney with an amount and no prize kind pays nothing and asks nothing", { econ: E.econ, calls: calls.slice(n0) });
});

await guard("activity prize", async () => {
  // a test activity standing in for the drag race (its kind is in the prize table), on its own quiet corner
  const X0 = 46, Z0 = 60;
  run(1);   // the manager registers the real minigames on its first frame; the test one replaces "drag" after that
  AP.definePlace({ id: "t-eco", name: "ECONOMY TEST", at: () => [X0, Z0], h: 0, r: 6, col: "#7ad7ff", exit: [0, -4] });
  let finishAt = 2;
  A.registerActivity({ id: "drag", place: "t-eco", name: "TEST SPRINT", col: "#7ad7ff", rules: ["Go."], noWeapons: true, duration: 30,
    setup(ctx) { A.dismountNow(ctx.place.x, ctx.place.z + 10, 0); }, step(dt, ctx) { if (ctx.t >= finishAt) ctx.finish(); } });
  const play = async (godAtStart) => {
    A.dismountNow(X0 + 1, Z0 + 1, 0); run(0.2);
    CB.set_god(!!godAtStart);
    if (!A.actKey("race")) throw new Error("the test activity didn't open");
    for (let i = 0; i < 60 * 12 && (!A.actCur() || A.actCur().phase !== "results"); i++) run(1 / 60);
    const won = A.actCur() && A.actCur().res && A.actCur().res.won;
    await settle();
    run(10.5); await settle();
    CB.set_god(false);
    return won;
  };
  clock.t += 3600e3;
  let n0 = calls.length, c0 = cashOf("Eco_Player").cash;
  const won = await play(false);
  const asked = calls.slice(n0).filter((p) => p === "/api/prize").length;
  expect(won && asked === 1 && cashOf("Eco_Player").cash === c0 + PRIZES.drag.amount && E.econ.cash === c0 + PRIZES.drag.amount,
    `a won run asks once and the server pays $${PRIZES.drag.amount}; the mirror shows it`, { won, asked, cash: cashOf("Eco_Player").cash, econ: E.econ.cash });
  expect(E.econ.last && E.econ.last.amount === PRIZES.drag.amount, "the last prize is on econ for the HUD", E.econ.last);
  clock.t += 3600e3;
  n0 = calls.length; c0 = cashOf("Eco_Player").cash;
  const won2 = await play(true);
  expect(won2 && !calls.slice(n0).includes("/api/prize") && cashOf("Eco_Player").cash === c0, "iamgod on when the run started: a win asks for nothing", { won2, calls: calls.slice(n0) });
});

await guard("cheats and console", async () => {
  clock.t += 3600e3;
  const n0 = calls.length, c0 = cashOf("Eco_Player").cash;
  CB.set_god(true);
  const r1 = await E.requestPrize("arena-win", E.prizeId("cheat"));
  WR.addMoney(0, "arena-win", E.prizeId("cheat2"));
  await settle();
  CB.set_god(false);
  expect(r1.skipped === "cheats" && !calls.slice(n0).includes("/api/prize"), "iamgod on: no prize request", r1);
  const r2 = await E.requestPrize("jackpot", "abcd1234");
  const r3 = await E.requestPrize("arena-win", "x");
  expect(r2.skipped === "bad" && r3.skipped === "bad" && !calls.slice(n0).includes("/api/prize"), "a made-up kind or id from the console isn't even sent", [r2, r3]);
  // a console script talking to the server directly (as if it skipped the client)
  const tok = ACC.sessionToken();
  const f1 = await call("/api/prize", { token: tok, kind: "arena-win", id: "consolefake1", amount: 999999 });
  const f2 = await call("/api/prize", { token: tok, kind: "arena-win", id: "consolefake2" });
  const f3 = await call("/api/prize", { token: tok, kind: "big-win", id: "consolefake3" });
  const got = cashOf("Eco_Player").cash - c0;
  expect(f1.ok && f1.amount === PRIZES["arena-win"].amount && !f2.ok && !f3.ok && got === PRIZES["arena-win"].amount,
    "straight to the server: the amount is ignored, a second claim is too soon, a made-up kind is refused", { f1, f2, f3, got });
  // the same run id through the client is asked once only
  clock.t += 3600e3;
  const id = E.prizeId("dup");
  const a = await E.requestPrize("obstacle", id), b = await E.requestPrize("obstacle", id);
  expect(a.ok && b.skipped === "bad", "one run id is asked for once", [a, b]);
});

await guard("sign out", async () => {
  await ACC.signOut(); await settle();
  ACC.playAsGuest(); await settle();
  const n0 = calls.length;
  await E.refreshEcon(); run(0.1); await settle();
  expect(!E.econ.on && E.econ.cash === 0 && calls.length === n0, "signed out: the mirror empties and nothing more is asked", { econ: E.econ, calls: calls.slice(n0) });
  expect(WR.wallet === WR.loadMoney(), "the guest wallet is back to the local one", [WR.wallet]);
});

await guard("hud", async () => {
  const { createServer } = await import("vite");
  const React = (await import("react")).default;
  const { renderToStaticMarkup } = await import("react-dom/server");
  const vite = await createServer({ configFile: false, logLevel: "silent", appType: "custom", server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true, include: [] } });
  try {
    const { MoneyHud, moneyPlace, TOP_BAR } = await vite.ssrLoadModule("/src/ui/MainMenu.jsx");
    const top = renderToStaticMarkup(React.createElement(MoneyHud, { wallet: { cash: 12345, bank: 678 }, place: "top", level: 1, xp: 0, next: 100 }));
    expect(/\$12,345/.test(top) && /\$678/.test(top) && /Level 1/.test(top) && /data-money="top"/.test(top), "top bar: Cash, Bank and the level");
    const stack = renderToStaticMarkup(React.createElement(MoneyHud, { wallet: { cash: 5, bank: 0 }, place: "stack", level: 1 }));
    expect(/\$5/.test(stack) && !/Level/.test(stack) && /data-money="stack"/.test(stack), "stack (phones): Cash and Bank, no level");
    expect(renderToStaticMarkup(React.createElement(MoneyHud, { wallet: null, place: "top" })) === "", "no wallet (guests): nothing");
    expect(moneyPlace(390, 844, true) === "stack" && moneyPlace(844, 390, true) === "stack" && moneyPlace(1366, 768, false) === "top" && moneyPlace(800, 900, false) === "stack",
      "phones and narrow windows use the stack, desktops the top bar");
    // the top bar's box stays clear of the MENU button (top left, ~150 px), the clock / weapon stack (top right,
    // ~200 px), the street-race card (58 px) and the district name (70 px), at every desktop width
    let clear = true;
    for (let w = 920; w <= 3840; w += 8) {
      const x0 = w / 2 - TOP_BAR.maxWidth / 2, x1 = w / 2 + TOP_BAR.maxWidth / 2;
      if (x0 < 16 + 150 + 8 || x1 > w - 16 - 200 - 8) clear = false;
    }
    expect(clear && TOP_BAR.top + TOP_BAR.height <= 56, "top bar box clear of the corners and the race card at every width from 920 px", TOP_BAR);
    const src = (await import("node:fs")).readFileSync("src/DriftDistrict.jsx", "utf8");
    expect(/startEconomy\(\)/.test(src) && /<MoneyHud wallet=\{money\} place="top"/.test(src) && /moneyWhere === "stack" && <MoneyHud/.test(src) && /!mapOn && !freeCamOn && !acctOpen/.test(src),
      "the React shell starts the mirror and mounts the money (top bar, or the stack), hidden under the map, free camera and menus");
  } finally { await vite.close(); }
});

if (fails) { console.log(`check:economy FAILED (${fails})`); process.exit(1); }
console.log("check:economy passed");
process.exit(0);

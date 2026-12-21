// Online plan 40.1 (npm run check:boards): the leaderboards.
// Server (worker/leaderboards.js through the real World and /api/boards, a fake clock):
//   the Arizona week (Monday 00:00 UTC-7, no DST); net worth = Cash + Bank + vaults + homes at list price + registered
//   cars, matching the database for every row; earners = prize/mission/carsale this week (gifts, bags, race pots,
//   sales and the board's own prizes left out); most wanted = 2 per paid job + 1 per full-bail arrest; guests (no
//   account), admin and banned accounts never on a board; cheat earnings never counted (refused by the ledger);
//   the copy is worked out at most every 5 minutes (and again at once when the week turns); your own rank; the crown
//   only while the #1 is online; landlords and raiders are shape only ("After raids"); the weekly reset pays each live
//   weekly board's #1 $25,000 once (not on a second read, not after a wake, not to a new #1 after a ban), titles
//   them for a week, never pays an admin, ties go to the older account, weeks before the boards shipped never pay.
// Game (the real game booted headless, its API calls answered by the same World):
//   an offline guest asks nothing; signed in it polls; the plaza screen is built only near the plaza and only once,
//   shows the top 3; the crown sits on the #1's minimap mark; the Leaderboards tab and the ONLINE menu row render.
// Exit code 1 on any failure.
import { makeWorld } from "./worker-harness.mjs";
import { Leaderboards, weekStart, weekKey, BOARDS_START, PRIZE, REFRESH_MS, WEEK_MS, HEAT } from "../worker/leaderboards.js";
import { PROPERTY } from "../src/game/property-data.js";

let fails = 0;
const ok = (m) => console.log("ok   " + m);
const expect = (c, m, info) => { if (c) ok(m); else { fails++; console.log("FAIL " + m + (info !== undefined ? ": " + JSON.stringify(info) : "")); } };
const guard = async (name, fn) => { try { await fn(); } catch (e) { fails++; console.log(`FAIL ${name}: ${e.stack || e.message}`); } };

const AZ = (y, mo, d, h = 0, mi = 0) => Date.UTC(y, mo - 1, d, h + 7, mi);   // an Arizona wall time as UTC ms
const MON = AZ(2026, 12, 21);   // the boards' first week

/* ---------------- the week ---------------- */
await guard("week", async () => {
  expect(BOARDS_START === MON && weekStart(MON) === MON, "Monday Dec 21 2026 00:00 Arizona starts a week (the first one)");
  expect(weekStart(MON - 1) === MON - WEEK_MS && weekStart(AZ(2026, 12, 27, 23, 59)) === MON, "Sunday 23:59 belongs to the week before Monday 00:00");
  expect(weekStart(AZ(2026, 12, 23, 12)) === MON && weekKey(MON) === "2026-12-21", "a Wednesday's week is that Monday's, named 2026-12-21");
  expect(weekStart(AZ(2027, 7, 5, 0, 30)) === AZ(2027, 7, 5), "no daylight saving: July Monday 00:30 Arizona is still the new week");
});

/* ---------------- the server ---------------- */
const W = await makeWorld({ t: AZ(2026, 12, 23, 12) });
const { world: WW, db, clock } = W;
const tick = (ms) => { clock.t += ms; };
const sign = async (n) => { const r = await W.call("/api/signup", { name: n, password: "long enough 40" }); return { name: n, token: r.token, id: db.prepare("SELECT id FROM users WHERE name = ?").get(n).id }; };
const boardsAs = async (u) => (await W.raw("/api/boards", u ? { token: u.token } : {})).json;
const board = (r, id) => r.boards.find((b) => b.id === id);
const names = (b) => b.top.map((r) => r.name);
const pay = (u, amount, reason, source) => WW.wallet.change(u.id, amount, reason, source);
let src = 0;
const S = () => "t" + ++src;

const A = await sign("Rich_A"), B = await sign("Earn_B"), C = await sign("Heat_C"), D = await sign("Admin_D"), E = await sign("Ban_E"), G = await sign("Cheat_G");
db.prepare("UPDATE users SET admin = 1 WHERE id = ?").run(D.id);
for (const u of [A, B, C, D, E, G]) WW.wallet.balance(u.id);   // opens each wallet ($1,000)

await guard("server: boards and exclusions", async () => {
  // net worth parts for A: homes, a vault, cars (one registered, one sold, one parked: only the registered counts)
  db.prepare("INSERT INTO owned_properties (user_id, prop_id, guarded, price, bought) VALUES (?, 'house-orchard', 1, 150000, ?), (?, 'apt-ridge-1', 0, 39000, ?)").run(A.id, clock.t - 3 * 864e5, A.id, clock.t);
  db.prepare("INSERT INTO home_vaults (user_id, prop_id, cash, accrued, earned) VALUES (?, 'house-orchard', 7000, ?, 7000)").run(A.id, clock.t);
  const car = db.prepare("INSERT INTO vehicles (owner, car_key, model, value, look, damage, status, created) VALUES (?, ?, 'x', ?, '{}', 0, ?, ?)");
  car.run(A.id, "k-reg-1", 30000, "registered", clock.t); car.run(A.id, "k-sold-1", 90000, "sold", clock.t); car.run(A.id, "k-park-1", 50000, "parked", clock.t);
  pay(A, 500, "deposit", S());   // Cash to Bank: net worth unchanged
  // earners: B prizes, a mission and a chop shop sale (carsale); gifts, a bag, a race pot and a home sale don't count
  pay(B, 3000, "prize", S()); pay(B, 4000, "mission", S()); pay(B, 1000, "carsale", "chop:" + S()); pay(B, 9000, "gift", S()); pay(B, 9000, "bag", S()); pay(B, 9000, "racepot", S()); pay(B, 9000, "sale", S());
  // most wanted: C two paid jobs, one full-bail arrest, one cheap arrest (not counted)
  pay(C, 1000, "mission", S()); pay(C, 1000, "mission", S()); pay(C, 5000, "prize", S());
  pay(C, 500, "arrest", S()); pay(C, 100, "arrest", S());
  // the admin and the banned account out-earn everyone; the cheater's earnings are refused by the ledger
  pay(D, 900000, "prize", S()); pay(D, 900000, "mission", S()); pay(E, 800000, "prize", S()); pay(E, 300000, "mission", S());
  db.prepare("UPDATE users SET banned = 1 WHERE id = ?").run(E.id);
  await W.raw("/api/cheats", { token: G.token, on: true });
  let refused = 0;
  for (const r of ["prize", "mission", "carsale"]) { try { pay(G, 50000, r, S()); } catch (e) { refused++; } }
  expect(refused === 3, "with the cheat flag on, every earning is refused by the ledger (nothing to count)", refused);

  const r = await boardsAs(A);
  expect(r && r.ok && r.boards.length === 5, "/api/boards answers five boards", r);
  const nw = board(r, "networth"), ea = board(r, "earners"), wa = board(r, "wanted");
  // net worth: every row matches the database, worked out here by hand
  const worth = (id) => {
    const w = db.prepare("SELECT cash + bank AS m FROM wallets WHERE user_id = ?").get(id).m;
    const v = db.prepare("SELECT COALESCE(SUM(cash), 0) AS c FROM home_vaults WHERE user_id = ?").get(id).c;
    const h = db.prepare("SELECT prop_id, price FROM owned_properties WHERE user_id = ?").all(id).reduce((s, x) => s + (PROPERTY[x.prop_id] ? PROPERTY[x.prop_id].price : x.price), 0);
    const c = db.prepare("SELECT COALESCE(SUM(value), 0) AS v FROM vehicles WHERE owner = ? AND status = 'registered'").get(id).v;
    return w + v + h + c;
  };
  const idByName = new Map([A, B, C, D, E, G].map((u) => [u.name, u.id]));
  expect(nw.top.length === 4 && nw.top.every((x) => x.value === worth(idByName.get(x.name))), "net worth: each row = Cash + Bank + vaults + homes + registered cars (database)", nw.top);
  expect(nw.top[0].name === "Rich_A" && nw.top[0].value === 1000 + 7000 + 150000 + 25000 + 30000, "Rich_A leads at $213,000 (apartment at list price $25,000 since 40.5, sold and parked cars left out)", nw.top[0]);
  expect(ea.top.length === 2 && ea.top[0].name === "Earn_B" && ea.top[0].value === 8000 && ea.top[1].name === "Heat_C" && ea.top[1].value === 7000,
    "earners: prizes, missions and car sales only (B $8,000 with a chop shop sale; gifts, bags, race pots and home sales left out)", ea.top);
  expect(wa.top.length === 2 && wa.top[0].name === "Heat_C" && wa.top[0].value === 2 * HEAT.job + HEAT.arrest && wa.top[1].name === "Earn_B" && wa.top[1].value === HEAT.job,
    "most wanted: 2 per paid job + 1 per full-bail arrest (C: 5 heat; B's one job: 2; the $100 arrest doesn't count)", wa.top);
  const everyName = r.boards.flatMap(names);
  expect(!everyName.includes("Admin_D") && !everyName.includes("Ban_E"), "admin and banned accounts are on no board", everyName);
  expect(!names(ea).includes("Cheat_G") && !names(wa).includes("Cheat_G"), "the cheater earned nothing countable");
  expect(nw.me && nw.me.rank === 1 && ea.me === null, "my own rank (Rich_A: #1 net worth, not an earner)", [nw.me, ea.me]);
  const asAdmin = await boardsAs(D), asGuest = await boardsAs(null);
  expect(board(asAdmin, "networth").me === null && !JSON.stringify(asAdmin).includes("admin"), "an admin reads the boards but isn't ranked, and no admin flag is in the answer");
  expect(asGuest.ok && board(asGuest, "networth").me === null && names(board(asGuest, "networth"))[0] === "Rich_A", "signed out (a guest): the boards, no rank");
  const lr = board(r, "landlords"), rr = board(r, "raiders");
  expect(!lr.live && !rr.live && lr.top.length === 0 && rr.top.length === 0 && lr.note === "After raids" && rr.weekly && !lr.weekly, "landlords and raiders: shape only, 'After raids'", [lr, rr]);
  expect(WW.boards.landlords()[0].name === "Rich_A" && WW.boards.landlords()[0].value === 1 && WW.boards.landlords()[0].v2 === 3, "landlords shape: guarded homes held, then days held (worked out, not shown)", WW.boards.landlords());
  expect(r.crown === "Rich_A", "the crown: the #1 net-worth player, online now", r.crown);
  const keys = new Set(r.boards.flatMap((b) => b.top.flatMap((x) => Object.keys(x))));
  expect([...keys].every((k) => ["rank", "name", "value", "title"].includes(k)), "rows carry only rank, name, value (and a title): no ids or flags", [...keys]);
});

await guard("server: the 5-minute copy", async () => {
  const n0 = WW.boards.refreshes;
  pay(B, 2000, "prize", S());
  tick(60000);
  let r = await boardsAs(B);
  expect(WW.boards.refreshes === n0 && board(r, "earners").top[0].value === 8000, "a read a minute later uses the copy (no new work, old number)", board(r, "earners").top[0]);
  tick(REFRESH_MS - 60000 - 1000);
  for (let i = 0; i < 5; i++) await boardsAs(C);
  expect(WW.boards.refreshes === n0, "many reads within 5 minutes: still one copy");
  tick(2000);
  r = await boardsAs(B);
  expect(WW.boards.refreshes === n0 + 1 && board(r, "earners").top[0].value === 10000, "past 5 minutes: worked out again from the database ($10,000)", board(r, "earners").top[0]);
  expect(r.crown === null, "the leader hasn't been seen for over 5 minutes: no crown", r.crown);
  r = await boardsAs(A);
  expect(r.crown === "Rich_A", "the leader back online: the crown again");
});

await guard("server: the weekly reset", async () => {
  const before = (u) => db.prepare("SELECT cash + bank AS m FROM wallets WHERE user_id = ?").get(u.id).m;
  const b0 = before(B), c0 = before(C);
  clock.t = AZ(2026, 12, 28, 0, 0) + 1000;   // Monday 00:00:01 Arizona
  const r = await boardsAs(A);
  const rows = db.prepare("SELECT user_id, amount, source FROM ledger WHERE reason = 'board' ORDER BY source").all();
  expect(rows.length === 2 && rows.some((x) => x.user_id === B.id && x.source === "board:earners:2026-12-21" && x.amount === PRIZE)
    && rows.some((x) => x.user_id === C.id && x.source === "board:wanted:2026-12-21" && x.amount === PRIZE),
    "Monday 00:00 Arizona: last week's #1 earner (B) and most wanted (C) get $25,000 each (the admin who earned more gets nothing)", rows);
  expect(before(B) === b0 + PRIZE && before(C) === c0 + PRIZE, "paid into their Cash");
  expect(board(r, "earners").top.length === 0 && board(r, "wanted").top.length === 0, "the new week starts empty (the prize isn't counted as earnings)", board(r, "earners").top);
  expect(r.week === "2026-12-28" && r.resetsAt === AZ(2027, 1, 4), "the answer names the week and the next reset");
  expect(r.titles.Earn_B === "Top Earner" && r.titles.Heat_C === "Most Wanted" && board(r, "networth").top.find((x) => x.name === "Earn_B").title === "Top Earner",
    "the winners carry a title for the week (Top Earner, Most Wanted) on the boards", r.titles);
  tick(REFRESH_MS + 1000); await boardsAs(A);
  // a fresh object (the World woke up) after B was banned: last week is already paid, nobody else gets it
  db.prepare("UPDATE users SET banned = 1 WHERE id = ?").run(B.id);
  const fresh = new Leaderboards(WW.sql, () => clock.t, WW.wallet);
  fresh.refresh(true);
  const again = db.prepare("SELECT COUNT(*) AS n FROM ledger WHERE reason = 'board'").get().n;
  expect(again === 2, "read again, woken again, #1 banned since: still exactly two payouts", again);
  expect(!fresh.read(null).titles.Earn_B, "a winner banned since loses the title");
  db.prepare("UPDATE users SET banned = 0 WHERE id = ?").run(B.id);
  // the week after: a tie goes to the older account; an empty board pays nobody
  pay(C, 3000, "mission", S()); pay(A, 3000, "prize", S());   // A (older) and C tie on $3,000
  clock.t = AZ(2027, 1, 4) + 5000;
  await boardsAs(null);
  const w2 = db.prepare("SELECT user_id, source FROM ledger WHERE reason = 'board' AND source LIKE '%2026-12-28'").all();
  expect(w2.length === 2 && w2.find((x) => x.source === "board:earners:2026-12-28").user_id === A.id && w2.find((x) => x.source === "board:wanted:2026-12-28").user_id === C.id,
    "a tie on earners goes to the older account; C's job made C most wanted", w2);
});

await guard("server: weeks before the boards shipped never pay", async () => {
  const W2 = await makeWorld({ t: AZ(2026, 12, 9, 12) });
  await W2.call("/api/signup", { name: "Early_A", password: "long enough 40" });
  const id = W2.db.prepare("SELECT id FROM users").get().id;
  W2.world.wallet.change(id, 3000, "prize", "early-1");
  W2.clock.t = AZ(2026, 12, 21, 0, 1);
  await W2.call("/api/boards", {});
  expect(W2.db.prepare("SELECT COUNT(*) AS n FROM ledger WHERE reason = 'board'").get().n === 0, "the week of Dec 14 (before Dec 21) pays nothing");
});

/* ======================================================================= the game */
const { bootGame } = await import("./headless.mjs");
const m = await bootGame();
const ACC = await import("../src/game/account.js");
const E2 = await import("../src/game/economy.js");
const PS = await import("../src/game/plaza-screen.js");
const MP = await import("../src/game/minimap-peers.js");
const SC = m["00"];
const net = SC.net;
const calls = [];
const fetchFake = async (url, o) => {
  const path = String(url).replace(/^https?:\/\/[^/]+/, "");
  const body = o && o.body ? JSON.parse(o.body) : undefined;
  calls.push({ path, body });
  const res = await W.raw(path, body);
  return { status: res.status, text: async () => res.text, json: async () => res.json };
};
const store = new Map();
ACC.configure({ fetch: fetchFake, storage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) } });
E2.configureEconomy({ fetch: fetchFake });
let wall = 1_900_000_000_000;
const painted = [];
PS.configureBoards({ fetch: fetchFake, now: () => wall, canvas: (w, h) => document.createElement("canvas") });
const settle = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setTimeout(r, 0)); };
const boardCalls = () => calls.filter((c) => c.path === "/api/boards").length;
const far = { x: 5000, z: 5000 };

await guard("game: guest offline asks nothing", async () => {
  PS.resetBoardsClient();
  ACC.playAsGuest(); await settle();
  net.state = "off";
  for (let i = 0; i < 5; i++) { PS.updateBoards(far); wall += 200000; }
  await settle();
  expect(boardCalls() === 0 && !PS.boards.data && !PS.screen, "an offline guest: no request, no screen");
});

await guard("game: signed in", async () => {
  await boardsAs(A);   // the net-worth leader (Rich_A) is online somewhere else
  const su = await ACC.signIn("Earn_B", "long enough 40");
  if (!su.ok) throw new Error("sign in failed " + JSON.stringify(su));
  await settle();
  PS.updateBoards(far); await settle();
  expect(boardCalls() === 1 && PS.boards.data && PS.boards.data.ok && calls.at(-1).body.token, "signed in: the boards are read (with the token for my rank)");
  PS.updateBoards(far); wall += 60000; PS.updateBoards(far); await settle();
  expect(boardCalls() === 1, "no second request within 2 minutes");
  wall += 61000; PS.updateBoards(far); await settle();
  expect(boardCalls() === 2, "polled again after 2 minutes");
  expect(!PS.screen, "far from the plaza: no screen built");
  const sp = PS.screenSpot();
  const n0 = SC.scene.children.length;
  PS.updateBoards({ x: sp.x + 30, z: sp.z + 40 });
  expect(PS.screen && SC.scene.children.length === n0 + 1 && PS.screen.group.parent === SC.scene, "near the plaza: the screen is built and added once", PS.screen && PS.screen.spot);
  const top = PS.boards.data.boards.find((b) => b.id === "networth").top.slice(0, 3).map((r) => r.name);
  const rows = PS.screen.lines.filter((l) => l.k === "row").map((l) => l.text);
  expect(top.every((n, i) => rows.some((t) => t === `${i + 1}. ${n}`)) && PS.screen.lines.some((l) => l.text === "After raids"), "the screen shows the top 3 of each board ('After raids' for raids)", rows);
  const g0 = PS.screen.group;
  PS.updateBoards({ x: sp.x + 10, z: sp.z }); PS.updateBoards({ x: sp.x - 10, z: sp.z });
  expect(PS.screen.group === g0 && SC.scene.children.length === n0 + 1, "moving around doesn't build it again");
  const p0 = PS.screen.paints;
  wall += 121000; PS.updateBoards(far); await settle();
  expect(PS.screen.paints === p0 + 1, "a new answer repaints it");
  expect(Math.abs(PS.screen.spot.y - (await import("../src/game/terrain.js")).terrainAt(sp.x, sp.z)) < 1e-6, "it stands on the ground at the plaza's north edge");
});

await guard("game: the crown on the minimap", async () => {
  const d = PS.boards.data;
  expect(d.crown === "Rich_A" && MP.crownHolder() === "rich_a", "the server's crown reaches the minimap", [d.crown, MP.crownHolder()]);
  const peer = (id, name, x) => ({ id, name, x, z: 0, st: { m: "f" } });
  const marks = MP.peerMarks([peer("a", "Rich_A", 10), peer("b", "Earn_B", 20)], { x: 0, z: 0 }, 0, 1, 1, 100);
  expect(marks.find((x) => x.id === "a").crown === true && marks.find((x) => x.id === "b").crown === false, "the #1 online player's mark wears the crown, others don't", marks);
  const g = { save() {}, restore() {}, beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, stroke() {}, fill() {}, arc() {}, translate() {}, rotate() {}, fillRect() {}, fillText() {}, roundRect() {}, measureText: () => ({ width: 20 }) };
  let crowns = 0;
  g.lineTo = () => { crowns++; };
  MP.drawPeerMarks(g, marks, 200);
  expect(crowns > 0, "the crown is drawn");
  // the leader goes offline: after the server's copy and the next poll, no crown
  clock.t += 6 * 60000; wall += 121000;
  PS.updateBoards(far); await settle();
  expect(PS.boards.data.crown === null && MP.crownHolder() === "" && MP.peerMarks([peer("a", "Rich_A", 10)], { x: 0, z: 0 }, 0, 1, 1, 100)[0].crown === false,
    "leader offline: no crown", PS.boards.data.crown);
});

await guard("game: the Leaderboards tab and the ONLINE menu", async () => {
  const { createServer } = await import("vite");
  const vite = await createServer({ configFile: false, logLevel: "silent", appType: "custom", server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true, include: [] } });
  try {
    const React = (await import("react")).default;
    const { renderToString } = await import("react-dom/server");
    const { Leaderboards } = await vite.ssrLoadModule("/src/ui/Leaderboards.jsx");
    const { OnlinePanel } = await vite.ssrLoadModule("/src/ui/OnlinePanel.jsx");
    const data = (await boardsAs(A));
    const html = renderToString(React.createElement(Leaderboards, { data, signed: true, now: clock.t }));
    const nw = board(data, "networth");
    expect(/data-boards="1"/.test(html) && (html.match(/data-board-row=/g) || []).length === Math.min(10, nw.top.length) && nw.top.every((r) => html.includes(r.name)),
      "the tab lists the net-worth board's top 10 with names", nw.top.length);
    expect(html.includes(`data-board-me="${nw.me.rank}"`) && ["networth", "earners", "wanted", "landlords", "raiders"].every((id) => html.includes(`data-board-tab="${id}"`)), "your rank and a tab per board");
    const none = renderToString(React.createElement(Leaderboards, { data: null }));
    expect(/data-boards="empty"/.test(none), "with nothing loaded: a one-line note");
    const props = (n, extra) => ({ net: n, api: { current: {} }, name: "Ana", setName() {}, head: {}, btn: () => ({}), ...extra });
    const closed = renderToString(React.createElement(OnlinePanel, props({ state: "off", peers: new Map() }, { initialRooms: [] })));
    const open = renderToString(React.createElement(OnlinePanel, props({ state: "on", world: "world:main", copy: 1, id: "A", host: "A", peers: new Map() }, { boardsOpen: true })));
    expect(/LEADERBOARDS/.test(closed) && /data-boards-toggle="0"/.test(closed) && /data-boards-toggle="1"/.test(open) && /data-boards=/.test(open), "MENU > ONLINE has a LEADERBOARDS row (closed until opened; opens the tab)");
  } finally { await vite.close(); }
});

console.log(fails ? `\n${fails} leaderboard check(s) failed` : "\nall leaderboard checks passed");
process.exit(fails ? 1 : 0);

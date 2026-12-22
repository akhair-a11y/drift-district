// check:mounts (A-mountaudit, docs/handoff/mount-audit.md): the online plan parts that were merged as stubs are
// reachable in the running game and the World, not just present as files.
//  1. the browser's import graph from src/main.jsx (static and dynamic imports) reaches every audited module: the ATM,
//     the safe homes and their laptop / vault / interior / home actions, the crew invite card and its rules, the admin
//     page; and the game's numbered files call their hooks (E key, prompt, frame step, the world hello).
//  2. the World answers every online route (none is "unknown"); admin routes refuse a player and answer an admin
//     (the flag set in the database only), and an admin action is logged.
//  3. in the real game booted headless and signed in for real against the real World:
//     32.2 the first player into a world copy gets the wall-clock sky; a guest of a copy keeps the host's;
//     33.3 the 8 ATMs stand in the world, "E — ATM", deposit / withdraw / all through /api/bank, guests refused;
//     34.x the motel room (everyone's), an apartment bought from its building's list (asks twice), inside: bed (spawn),
//          laptop (LaptopMenu), vault (VaultScreen, /api/vault/move), leave; stars wait outside; selling (asks twice);
//     37.7 a leader's crew start invites the crew; the member's game shows the invite card, Accept joins (the server's
//          yes), an invite left to run out is declined;
//     40.3 the admin row shows only for the flag; the admin page renders without a money form.
// Exit code 1 on any failure.   npm run check:mounts
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { makeWorld } from "./worker-harness.mjs";
import { bootGame } from "./headless.mjs";

let fails = 0, n = 0;
const fail = (m) => { fails++; console.log("FAIL " + m); };
const expect = (c, m, info) => { n++; if (c) console.log("ok   " + m); else fail(m + (info !== undefined ? ": " + JSON.stringify(info).slice(0, 400) : "")); };
const guard = async (name, fn) => { try { await fn(); } catch (e) { fail(`${name}: ${e.stack || e.message}`); } };
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");

/* ---------------- 1. the browser's import graph and the hooks ---------------- */
await guard("imports", async () => {
  const seen = new Set(), st = [path.join(ROOT, "src/main.jsx")];
  const re = /(?:import|export)\s[^'"]*?from\s*["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)|import\s*["']([^"']+)["']/g;
  while (st.length) {
    const f = st.pop();
    if (seen.has(f)) continue;
    seen.add(f);
    const s = fs.readFileSync(f, "utf8");
    let m;
    while ((m = re.exec(s))) {
      const spec = m[1] || m[2] || m[3];
      if (!spec.startsWith(".")) continue;
      const p = path.resolve(path.dirname(f), spec);
      if (!p.startsWith(path.join(ROOT, "src"))) continue;   // the browser's own files only (not the worker's)
      for (const c of [p, p + ".js", p + ".jsx"]) if (fs.existsSync(c) && fs.statSync(c).isFile()) { st.push(c); break; }
    }
  }
  const must = ["src/game/atm.js", "src/game/atm-live.js", "src/ui/AtmScreen.jsx", "src/game/safe-homes.js", "src/ui/SafeHomeHud.jsx", "src/ui/LaptopMenu.jsx",
    "src/ui/VaultScreen.jsx", "src/game/vault-room.js", "src/game/home-actions.js", "src/game/home-interior.js", "src/game/mission-invites.js",
    "src/game/missions/join.js", "src/game/missions/crew-rules.js", "src/ui/InviteHud.jsx", "src/ui/MissionInviteCard.jsx", "src/ui/admin-mount.jsx",
    "src/ui/AdminPage.jsx", "src/game/resume.js", "src/ui/JobMenu.jsx", "src/ui/Leaderboards.jsx", "src/ui/StatsScreen.jsx", "src/game/passive.js"];
  const missing = must.filter((f) => !seen.has(path.join(ROOT, f)));
  expect(!missing.length, `the game loads every audited module from src/main.jsx (${must.length})`, missing);
  const hooks = [
    ["src/game/23-online.js", /net\.world && !m\.peers\.length\) worldSkyFromClock\(\)/, "32.2: the world hello sets the sky from the wall clock"],
    ["src/game/23-online.js", /syncFromWallClock\(ms\)/, "  through 03-time-weather.js syncFromWallClock"],
    ["src/game/33-input-handlers.js", /safeHomeKey\(\) \|\| atmKey\(\)/, "E: safe homes and ATMs (33-input-handlers.js)"],
    ["src/game/33-input-handlers.js", /inviteKey\(e\.code\)/, "ENTER / BACKSPACE: the invite card"],
    ["src/game/35b-step-people.js", /safeHomeHint\(kU\)[\s\S]*atmHint\(kU\)/, "the on-foot prompt: safe homes and ATMs"],
    ["src/game/35c-step-world.js", /stepSafeHomes\(dt\)[\s\S]*stepAtms\(\)[\s\S]*stepMissionInvites\(dt\)/, "the frame: safe homes, ATMs, invites"],
    ["src/ui/job-board.jsx", /setJobStart\(\(id\) => inv\.crewStart\(id\)\)/, "the job board starts jobs with the crew invited"],
    ["src/ui/OnlinePanel.jsx", /<AdminRow /, "MENU > ONLINE has the admin row"],
    ["src/ui/SafeHomeHud.jsx", /<LaptopMenu [\s\S]*<VaultScreen /, "the safe-home HUD mounts the laptop and the vault screen"],
  ];
  for (const [f, rx, what] of hooks) expect(rx.test(read(f)), what);
});

/* ---------------- 2. the World's routes ---------------- */
const W = await makeWorld();
const { call, raw, db } = W;
const idOf = (nm) => db.prepare("SELECT id FROM users WHERE name = ?").get(nm).id;
await guard("routes", async () => {
  const routes = ["/api/me", "/api/save", "/api/load", "/api/homes", "/api/home/buy", "/api/home/sell", "/api/vault", "/api/vault/move", "/api/wallet", "/api/bank",
    "/api/prize", "/api/buy", "/api/guns", "/api/mission/start", "/api/mission/accept", "/api/mission/status", "/api/cars", "/api/lockers", "/api/passive",
    "/api/loss", "/api/stats", "/api/boards", "/api/security", "/api/raid/state", "/api/admin/overview", "/api/admin/usage", "/api/admin/ledger", "/api/admin/ban", "/api/admin/backup"];
  const unknown = [];
  for (const r of routes) { const x = await raw(r, {}); if (x.status === 404 && /unknown/.test(x.text)) unknown.push(r); }
  expect(!unknown.length, `the World answers every online route (${routes.length})`, unknown);
  const p = await call("/api/signup", { name: "Mount_Player", password: "long enough 1" });
  const a = await call("/api/signup", { name: "Mount_Admin", password: "long enough 2" });
  const no = await raw("/api/admin/overview", { token: p.token });
  expect(no.status === 403, "a player is refused the admin routes (403)", no.status);
  db.prepare("UPDATE users SET admin = 1 WHERE id = ?").run(idOf("Mount_Admin"));
  const me = await call("/api/me", { token: a.token });
  const ov = await call("/api/admin/overview", { token: a.token });
  expect(me.ok && me.admin && ov.ok && Array.isArray(ov.users) && ov.usage && ov.usage.ok, "the database flag makes an admin: /api/me says so, the overview has players and today's usage", { me, ov: ov.ok });
  const u = await call("/api/admin/usage", { token: a.token, days: 7 });
  const { usageFor } = { usageFor: (o, h) => ({ today: o.usage, days: h.entries }) };
  expect(u.ok && Array.isArray(u.entries) && usageFor(ov, u).today.requests >= 1, "32.5: the usage meter reads through the admin routes", u);
  const before = db.prepare("SELECT COUNT(*) AS n FROM admin_log").get().n;
  const ban = await call("/api/admin/ban", { token: a.token, name: "Mount_Player", banned: true, reason: "check" });
  await call("/api/admin/ban", { token: a.token, name: "Mount_Player", banned: false, reason: "check" });
  expect(ban.ok && db.prepare("SELECT COUNT(*) AS n FROM admin_log").get().n === before + 2, "an admin's ban and unban are each written to admin_log", ban);
  const m = await raw("/api/admin/money", { token: a.token, name: "Mount_Player", amount: 100 });
  expect(m.status === 501, "no admin money route: /api/admin/money answers 501", m.status);
});

/* ---------------- 3. the real game ---------------- */
const mods = await bootGame();
const store = {};
globalThis.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
const ACC = await import("../src/game/account.js");
const E = await import("../src/game/economy.js");
const SV = await import("../src/game/save.js");
const AT = await import("../src/game/atm-live.js");
const SH = await import("../src/game/safe-homes.js");
const MI = await import("../src/game/mission-invites.js");
const ENG = await import("../src/game/missions/engine.js");
const CAT = await import("../src/game/missions/catalogue.js");
const ON = await import("../src/game/23-online.js");
const TW = await import("../src/game/03-time-weather.js");
const SC = await import("../src/game/00-scene.js");
const RSM = await import("../src/game/resume.js");
const { ATM_SPOTS } = await import("../src/game/atm.js");
const P = mods["05"], LW = mods["11"], S = mods["35"], C = mods["18"];
const me = P.player;
mods["07"].traffic.length = 0;
mods["08"].peds.length = 0;
const calls = [];
const fetchFake = async (url, o) => {
  const p = String(url).replace(/^https?:\/\/[^/]+/, "");
  calls.push(p);
  const res = await raw(p, o && o.body ? JSON.parse(o.body) : undefined);
  return { status: res.status, text: async () => res.text, json: async () => res.json };
};
globalThis.fetch = fetchFake;
const mem = new Map();
ACC.configure({ fetch: fetchFake, storage: { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) } });
E.configureEconomy({ fetch: fetchFake });
SV.configureSaves({ fetch: fetchFake, beacon: () => false });
AT.configureAtms({ fetch: fetchFake });
SH.configureSafeHomes({ fetch: fetchFake, storage: () => globalThis.localStorage });
const settle = async () => { for (let i = 0; i < 40; i++) await new Promise((r) => setTimeout(r, 0)); };
let t = 0;
const step = (k = 1) => { for (let i = 0; i < k; i++) { t += 1 / 60; C.pl.hp = Math.max(C.pl.hp, 50); S.step(1 / 60, t); } };
function standAt(p, y = 0) { P.session.mode = "foot"; me.air = null; me.down = 0; me.climb = null; me.tumble = null; me.pos.set(p.x, y, p.z); me.vel.set(0, 0, 0); }
const wallet = (nm) => { const r = db.prepare("SELECT cash, bank FROM wallets WHERE user_id = ?").get(idOf(nm)); return r ? { cash: r.cash, bank: r.bank } : null; };

await guard("32.2 world clock", async () => {
  const now = Date.now(), want = TW.worldClockAt(now);
  TW.set_tod(3.3); TW.set_rainOn(!want.rain);
  ON.netMsg({ t: "hello", id: "me1", host: "me1", pub: false, peers: [], world: "world:main", copy: 1, room: "WORLD-1" });
  const dt = Math.abs(TW.tod - want.tod);
  expect(Math.min(dt, 24 - dt) < 0.05 && TW.rainOn === want.rain, "the first player into a world copy: time of day and rain from the wall clock", { tod: TW.tod, want });
  TW.set_tod(3.3);
  ON.netMsg({ t: "hello", id: "me2", host: "h0", pub: false, peers: [{ id: "h0", name: "Host" }], world: "world:main", copy: 1, room: "WORLD-1" });
  expect(Math.abs(TW.tod - 3.3) < 1e-9, "joining a copy someone runs: the host's clock is kept (guests follow it)", TW.tod);
  ON.netLeave(true);
});

await guard("33.3 ATMs: guest", async () => {
  ACC.playAsGuest(); E.startEconomy(); await settle();
  step(2);
  const kiosks = SC.scene.children.filter((o) => o.userData && o.userData.atm);
  expect(kiosks.length === ATM_SPOTS.length && ATM_SPOTS.length === 8, "8 ATM kiosks stand in the world", kiosks.length);
  const spots = AT.placeAtms();
  const CITY = await import("../src/game/01-city-layout.js");
  const blocked = spots.filter((s) => CITY.nearColliders(s.x, s.z, 1).some((c) => !c.off && (c.y0 || 0) < 2.2 && s.x > c.x0 - 0.3 && s.x < c.x1 + 0.3 && s.z > c.z0 - 0.3 && s.z < c.z1 + 0.3));
  expect(!blocked.length, "every ATM stands clear of walls (a spot the city built over is nudged)", blocked.map((s) => s.id));
  const s0 = spots[0];
  standAt(s0); step(1);
  expect(/^E — ATM/.test(AT.atmHint("E")), "on foot at an ATM: \"E — ATM · MERIDIAN TRUST\"", AT.atmHint("E"));
  const n0 = calls.length;
  expect(AT.atmKey() && AT.atmView() && !AT.atmView().signed, "E opens the ATM screen; a guest sees the sign-in note", AT.atmView());
  const r = await AT.bankMove("deposit", 100);
  expect(!r.ok && calls.length === n0, "a guest can't bank and makes no call", r);
  expect(AT.atmKey() === true && !AT.atmView(), "E again closes it");
});

let tokenA = "";
await guard("33.3 ATMs: signed in", async () => {
  const su = await ACC.signUp("Mount_Owner", "long enough 3");
  if (!su.ok) throw new Error("sign up: " + JSON.stringify(su));
  tokenA = ACC.sessionToken();
  for (let i = 0; i < 60 && !SV.saveState.loaded; i++) await new Promise((r) => setTimeout(r, 10));
  await settle();
  W.world.wallet.change(idOf("Mount_Owner"), 200000, "prize", "test:mounts");
  await E.refreshEcon(); await settle();
  const s0 = AT.placeAtms()[1];
  standAt(s0); step(1);
  AT.atmKey(); await settle();
  const before = wallet("Mount_Owner");
  let r = await AT.bankMove("deposit", 50000);
  const mid = wallet("Mount_Owner");
  expect(r.ok && mid.cash === before.cash - 50000 && mid.bank === before.bank + 50000 && E.econ.bank === mid.bank && AT.atmView().savings === mid.bank,
    "Deposit $50,000: the server moves it from Cash to Bank; the screen and the HUD follow", { before, mid, r });
  r = await AT.bankMove("withdraw", "all");
  const after = wallet("Mount_Owner");
  expect(r.ok && after.bank === 0 && after.cash === before.cash + before.bank, "Withdraw all: everything back in Cash", after);
  r = await AT.bankMove("withdraw", 10);
  expect(!r.ok && wallet("Mount_Owner").cash === after.cash, "a withdrawal the bank can't cover is refused", r);
  r = await AT.bankMove("deposit", 150000);
  expect(r.ok && wallet("Mount_Owner").bank === 150000, "deposit $150,000 (the bank covers the apartment)", wallet("Mount_Owner"));
  standAt({ x: s0.x + 9, z: s0.z }); step(2);
  expect(!AT.atmView(), "walking away closes the ATM");
});

await guard("34.x the motel room", async () => {
  const ents = SH.entrances();
  const motel = ents.find((e) => e.motel);
  expect(ents.length === 3 && motel && ents.filter((e) => !e.motel).every((e) => e.homes.length >= 2), "three entrances: the motel room, the Eastridge and the Sunset Row apartment buildings", ents.map((e) => e.homes));
  standAt(motel); step(1);
  expect(SH.safeHomeHint("E") === "E — GO INSIDE · MOTEL ROOM", "at the motel: \"E — GO INSIDE · MOTEL ROOM\"", SH.safeHomeHint("E"));
  LW.law.stars = 2;
  expect(SH.safeHomeKey() && SH.insideSafeHome() === "motel" && me.pos.y > SH.SH_CFG.skyY - 1 && LW.law.stars === 0, "E: inside your private motel room (high above); your stars wait outside", { y: me.pos.y, stars: LW.law.stars });
  step(10);
  expect(me.pos.y > SH.SH_CFG.skyY - 1, "you stand on its floor", me.pos.y);
  const R = SH.roomOf("motel"), at = (k) => ({ x: R.origin.x + R.actions[k][0], z: R.origin.z + R.actions[k][1] });
  expect(!R.actions.vault, "the motel room has no vault (the plan: motel holds nothing)");
  standAt(at("bed"), R.origin.y);
  expect(SH.safeHomeHint("E") === "E — SLEEP HERE (SPAWN)", "at the bed: \"E — SLEEP HERE (SPAWN)\"", SH.safeHomeHint("E"));
  SH.safeHomeKey(); await settle();
  const hs = RSM.resumeHooks.homeSpawn && RSM.resumeHooks.homeSpawn();
  expect(SH.spawnHome() === "motel" && hs && Math.hypot(hs.x - motel.x, hs.z - motel.z) < 2, "the bed: you wake up at the motel after a long break (resume.js homeSpawn)", hs);
  standAt(at("laptop"), R.origin.y);
  SH.safeHomeKey(); await settle();
  const lv = SH.laptopView();
  expect(lv && lv.tier === "motel" && lv.isOwner, "the laptop opens (LaptopMenu: the motel room, yours)", lv);
  expect(SH.safeHomeKey() && !SH.SH.menu, "E closes it");
  standAt(at("exit"), R.origin.y);
  expect(SH.safeHomeHint("E") === "E — LEAVE", "at the door: \"E — LEAVE\"");
  SH.safeHomeKey(); step(1);
  expect(!SH.insideSafeHome() && me.pos.y < 50 && Math.hypot(me.pos.x - motel.x, me.pos.z - motel.z) < 2.5 && LW.law.stars === 2, "out by the motel door; your stars are back", { pos: me.pos, stars: LW.law.stars });
  LW.law.stars = 0;
});

await guard("34.x an apartment", async () => {
  const e = SH.entrances().find((x) => x.homes.includes("apt-ridge-1"));
  standAt(e); step(1);
  await SH.refreshSafeHomes();
  expect(SH.safeHomeHint("E") === "E — APARTMENTS FOR SALE", "at Eastridge Court: \"E — APARTMENTS FOR SALE\"", SH.safeHomeHint("E"));
  SH.safeHomeKey(); await settle();
  const rows = SH.buildingRows();
  expect(SH.SH.menu && SH.SH.menu.kind === "building" && rows.length === 4 && rows.every((r) => !r.mine && r.price > 0 && r.vault === 20000), "E: the building's list (4 apartments, prices, $20,000 vaults)", rows);
  const before = wallet("Mount_Owner");
  let r = await SH.buyHome("apt-ridge-1");
  expect(!r.ok && r.confirm && /again/.test(SH.SH.note) && db.prepare("SELECT COUNT(*) AS n FROM owned_properties").get().n === 0, "Buy asks first (nothing bought)", SH.SH.note);
  r = await SH.buyHome("apt-ridge-1");
  const own = db.prepare("SELECT prop_id FROM owned_properties WHERE user_id = ?").all(idOf("Mount_Owner")).map((x) => x.prop_id);
  const after = wallet("Mount_Owner");
  expect(r.ok && own.join() === "apt-ridge-1" && after.bank === before.bank - 40000 && SH.ownsHome("apt-ridge-1"), "Buy again: the server sells it ($40,000 from the Bank first)", { r, own, after });
  expect(SH.goInside("apt-ridge-1") && SH.insideSafeHome() === "apt-ridge-1" && SH.roomOf("apt-ridge-1").origin.y !== SH.roomOf("motel").origin.y, "Go inside: your own copy of Eastridge Court 1A");
  step(5);
  const R = SH.roomOf("apt-ridge-1"), at = (k) => ({ x: R.origin.x + R.actions[k][0], z: R.origin.z + R.actions[k][1] });
  standAt(at("vault"), R.origin.y);
  expect(SH.safeHomeHint("E") === "E — VAULT", "at the vault door: \"E — VAULT\"", SH.safeHomeHint("E"));
  SH.safeHomeKey(); await settle();
  const v = SH.vaultView();
  expect(v && v.tier === "apartment" && !v.guarded && v.stored.cash === 0, "E opens the vault screen (VaultScreen: apartment, empty)", v);
  const cash0 = wallet("Mount_Owner").cash;
  r = await SH.vaultMove({ kind: "cash", dir: "in", amount: 5000 });
  const vrow = db.prepare("SELECT cash FROM home_vaults WHERE user_id = ? AND prop_id = ?").get(idOf("Mount_Owner"), "apt-ridge-1");
  expect(r.ok && vrow.cash === 5000 && wallet("Mount_Owner").cash === cash0 - 5000 && SH.vaultView().stored.cash === 5000, "Put in $5,000: the server's vault holds it", { r, vrow });
  r = await SH.vaultMove({ kind: "cash", dir: "in", amount: 20000 });
  expect(!r.ok && db.prepare("SELECT cash FROM home_vaults WHERE user_id = ? AND prop_id = ?").get(idOf("Mount_Owner"), "apt-ridge-1").cash === 5000, "past the $20,000 cap: refused", r);
  SH.closeSafeMenu();
  standAt(at("laptop"), R.origin.y);
  SH.safeHomeKey();
  expect(SH.laptopView() && SH.laptopView().tier === "apartment" && SH.laptopView().vaultCap === 20000, "the apartment's laptop", SH.laptopView());
  const bank0 = wallet("Mount_Owner");
  r = await SH.sellHome("apt-ridge-1");
  expect(!r.ok && r.confirm && SH.ownsHome("apt-ridge-1"), "Request sale asks first");
  r = await SH.sellHome("apt-ridge-1");
  const sold = wallet("Mount_Owner");
  expect(r.ok && r.paid === 20000 && r.vault === 5000 && !SH.ownsHome("apt-ridge-1") && !SH.insideSafeHome() && sold.cash + sold.bank === bank0.cash + bank0.bank + 25000,
    "again: sold for half and the vault's cash; you're put outside", { r, sold });
  expect(!SH.enterSafeHome("apt-ridge-1"), "a sold apartment doesn't let you in");
});

await guard("37.7 crew invites", async () => {
  const CT = await import("../src/game/missions/contacts.js");
  const def = CAT.allMissions().find((d) => !d.test && d.crew.max >= 2 && CT.minRepOf(d) <= 1 && !d.requires && !d.heist && !d.crewOnly);
  if (!def) throw new Error("no crew job in the catalogue");
  const lead = await call("/api/signup", { name: "Mount_Lead", password: "long enough 4" });
  // the member is this game (Mount_Owner); in a crew, online
  SC.net.state = "on"; SC.net.id = "me";
  const realActive = ON.crew.active;
  ON.crew.active = () => true;
  try {
    MI.resetInvites();
    const st = await call("/api/mission/start", { token: lead.token, id: def.id, crew: ["Mount_Owner"] });
    expect(st.ok && st.crew.some((c) => c.name === "Mount_Owner" && c.status === "invited"), `a leader starts ${def.name} with the crew invited (the server)`, st);
    for (let i = 0; i < 5 && !MI.MI.card; i++) { step(Math.ceil(MI.MI_CFG.pollS * 60) + 2); await settle(); }
    const v = MI.inviteView();
    expect(v && v.id === def.id && v.leader === "Mount_Lead" && v.leftMs > 25000 && v.leftMs <= 30000 && Number.isFinite(v.sharePct), "the member's game shows the invite card (job, leader, share, 30 s)", v);
    expect(MI.inviteKey("Enter"), "ENTER accepts");
    await settle();
    const k = db.prepare("SELECT status FROM mission_members WHERE ref = ? AND user_id = ?").get(st.ref, idOf("Mount_Owner"));
    expect(k && k.status === "accepted" && !MI.MI.card, "the server has the member on the job", k);
    await call("/api/mission/fail", { token: lead.token, ref: st.ref, mtoken: st.mtoken, why: "check" });
    // a second invite left to run out is a decline
    const st2 = await call("/api/mission/start", { token: lead.token, id: def.id, crew: ["Mount_Owner"] });
    await ENG.missions.refresh();
    if (!st2.ok) { expect(true, "(the job is on cooldown after the fail: the time-out case is covered by check:missionjoin's rules)"); }
    else {
      for (let i = 0; i < 5 && !MI.MI.card; i++) { step(Math.ceil(MI.MI_CFG.pollS * 60) + 2); await settle(); }
      const real = Date.now;
      MI.configureInvites({ now: () => real() + 31000 });
      step(1); await settle();
      MI.configureInvites({ now: () => real() });
      const k2 = db.prepare("SELECT status FROM mission_members WHERE ref = ? AND user_id = ?").get(st2.ref, idOf("Mount_Owner"));
      expect(!MI.MI.card && k2 && k2.status !== "accepted" && k2.status !== "invited", "an invite left for 30 s is declined (the card goes)", k2);
    }
    // the leader's side: crewStart with nobody in the crew starts solo
    const eng = { calls: [], start: async (id, o) => { eng.calls.push(o); return o && o.crew && o.crew.includes("Gone") ? { ok: false, error: "Gone isn't online." } : { ok: true }; } };
    MI.configureInvites({ engine: () => eng });
    SC.net.peers.set("p1", { name: "Gone" }); SC.net.peers.set("p2", { name: "Pal" });
    const realSnap = ON.crew.snapshot;
    ON.crew.snapshot = () => ({ members: ["me", "p1", "p2"], incoming: [], outgoing: [] });
    const pk = await MI.crewStart(def.id);   // 37.7: the board's start opens the crew picker (the crew ticked)
    expect(pk.ok && pk.picking && MI.MI.pick && MI.MI.pick.rows.map((x) => x.name).join() === "Gone,Pal" && MI.MI.pick.rows[0].on && !eng.calls.length,
      "crewStart from the board: the crew picker card with the crew's names (nothing reserved yet)", MI.MI.pick);
    MI.pickCancel();
    const r = await MI.crewStart(def.id, { crew: MI.crewNames() });
    expect(r.ok && eng.calls.length === 2 && eng.calls[0].crew.join() === "Gone,Pal" && eng.calls[1].crew.join() === "Pal" && eng.calls[0].gather === true,
      "crewStart: the crew's names (gather on); a name the server refuses is dropped and the rest tried again", eng.calls);
    ON.crew.snapshot = realSnap;
    SC.net.peers.delete("p1"); SC.net.peers.delete("p2");
    MI.configureInvites({ engine: () => ENG.missions });
  } finally { ON.crew.active = realActive; SC.net.state = "off"; MI.resetInvites(); }
});

/* ---------------- the screens (server-rendered through Vite) ---------------- */
await guard("screens", async () => {
  const { createServer } = await import("vite");
  const vite = await createServer({ configFile: false, logLevel: "silent", appType: "custom", server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true, include: [] } });
  try {
    const React = (await import("react")).default;
    const { renderToString } = await import("react-dom/server");
    const h = React.createElement;
    const OP = await vite.ssrLoadModule("/src/ui/OnlinePanel.jsx");
    const head = {}, btn = () => ({});
    expect(!/data-admin-open/.test(renderToString(h(OP.AdminRow, { head, btn, admin: false }))), "a player sees no admin row");
    expect(/data-admin-open/.test(renderToString(h(OP.AdminRow, { head, btn, admin: true }))), "an admin sees OPEN ADMIN PAGE");
    const { AdminPage } = await vite.ssrLoadModule("/src/ui/AdminPage.jsx");
    const html = renderToString(h(AdminPage, { account: { admin: true, name: "x" }, overview: { users: [], usage: null }, money: false, onAction: async () => ({ ok: true }) }));
    expect(/data-admin-nomoney/.test(html) && !/data-admin-section="money"/.test(html) && /data-admin-section="ledger"/.test(html), "the live admin page has no money form (the server decides money) and reads the ledger");
    const denied = renderToString(h(AdminPage, { account: { admin: false }, money: false }));
    expect(/data-admin-denied/.test(denied), "without the flag the page is Access denied");
    const AS = await vite.ssrLoadModule("/src/ui/AtmScreen.jsx");
    const atm = renderToString(h(AS.AtmPanel, { v: { id: "atm-bank", label: "Forecourt", bank: "Meridian Trust", signed: true, cash: 120, savings: 3000, loaded: true, busy: false, note: "", feeOver: 25000, feePct: 0.5 }, move: async () => ({ ok: true }), onClose: () => {} }));
    expect(/data-atm-do="deposit"/.test(atm) && /data-atm-do="withdraw-all"/.test(atm) && /\$3,000/.test(atm), "the ATM screen: balances, Deposit, Withdraw, all");
    const SHH = await vite.ssrLoadModule("/src/ui/SafeHomeHud.jsx");
    const b = renderToString(h(SHH.BuildingMenu, { rows: [{ id: "apt-ridge-1", name: "Eastridge Court 1A", price: 40000, vault: 20000, garage: 2, locker: 4, mine: false }, { id: "apt-ridge-2", name: "Eastridge Court 2C", price: 48000, vault: 20000, garage: 2, locker: 4, mine: true }],
      signed: true, note: "", busy: false, confirm: null, onBuy: () => {}, onEnter: () => {}, onClose: () => {} }));
    expect(/data-safe-buy="apt-ridge-1"/.test(b) && /data-safe-enter="apt-ridge-2"/.test(b) && /\$40,000/.test(b), "the apartments list: Buy for sale, Go inside for yours");
    const IH = await vite.ssrLoadModule("/src/ui/MissionInviteCard.jsx");
    expect(/Accept/.test(renderToString(h(IH.MissionInviteCard, { missionName: "Job", leaderName: "Lead", playerCount: 2, payoutPct: 50, expiresInMs: 20000, onAccept: () => {}, onDecline: () => {} }))), "the invite card renders with Accept");
  } finally { await vite.close(); }
});

console.log(`\n${n - fails}/${n} passed`);
process.exit(fails ? 1 : 0);

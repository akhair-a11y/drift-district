// check:raidlive: stage 39 in the game (lane A-raidlive): house guards live, the security menu, the raid flow, the
// owner's alert and Defend, the capture card, the vault screen and the old owner's spawn cash. The real game headless
// (scripts/headless.mjs) against the real World (scripts/worker-harness.mjs): every call goes through the worker.
//  - Nothing at import: no squad, no home inside, no deck up high.
//  - Guards: none far away; near an owned house the two at the door (on the ground, by the door); a stranger on the
//    property warned, let go when they leave, attacked after 5 s (they fire), standing down once you're well clear;
//    the owner ignored, inside the home its inside guards out (friendly), the rest gone; a 25% blast from outside.
//  - The security menu (laptop): reads /api/security, buys Level 2 (four more outside, on the property line).
//  - The vault screen (vault door): reads /api/vault, cash in and out through /api/vault/move.
//  - A raid: at the board (E, E): breach kit and start; the tracker's steps; the door; the office; the 60 s hold (paused
//    while the owner stands in the office); the capture card; out of the house: done. The deed is the raider's.
//  - The owner: the alert, Defend once (into the house by the office), a second press refused; the vault locked.
//  - The old owner's 90%: claimed once at spawn (/api/raid/spawn-cash), a card; again: nothing.
//  - Death in a raid: ended, the 2 h lock explained.
//  - Raid follow-ups: the board's shield / lock and the friend flag come from /api/homes (no /api/raid/state polling at
//    the board); the server's friend flag makes the guards friendly; a stranger a Fortress's camera spots trips the
//    alarm and the owner's game shows "SOMEONE IS AT YOUR HOUSE" once; the old owner collects a raid-impounded car for
//    free at the police station; selling from the laptop: refused during a raid (the game and the server), then the
//    confirm with the server's quote and the sale.
//  - RaidHud.jsx renders each state (server-side React).
// Exit code 1 on any failure.   npm run check:raidlive
import { bootGame } from "./headless.mjs";
import { makeWorld } from "./worker-harness.mjs";

let fails = 0;
const fail = (msg) => { fails++; console.log("FAIL " + msg); };
const ok = (msg) => console.log("ok   " + msg);
const expect = (c, msg, info) => (c ? ok(msg) : fail(msg + (info !== undefined ? ": " + JSON.stringify(info) : "")));
const guard = async (name, fn) => { try { await fn(); } catch (e) { fail(`${name}: ${e.stack || e.message}`); } };

const m = await bootGame();
const P = m["05"], S = m["35"], C18 = m["18"], LW = m["11"], LL = m["14"], CB = m["02"];
const { NEWMAP } = await import("../src/game/map-mode.js");
if (!NEWMAP) { console.log("guarded homes are on the redeveloped map only"); process.exit(0); }
const NPC = await import("../src/game/mg-npc.js");
const KIT = await import("../src/game/interior-kit.js");
const DK = await import("../src/game/decks.js");
const HL = await import("../src/game/house-guards-live.js");
const RLm = await import("../src/game/raid-live.js");
const PS = await import("../src/game/property-signs.js");
const PD = await import("../src/game/property-data.js");
const ACC = await import("../src/game/account.js");
const E = await import("../src/game/economy.js");
const OBJ = await import("../src/game/objectives.js");
const SC = await import("../src/game/00-scene.js");
const { RES } = await import("../src/game/dense-residential.js");
const { RAID_RULES } = await import("../src/game/raids.js");
const OC = await import("../src/game/owned-cars.js");
const HQ = await import("../src/game/13-police-heli-hq.js");

// ---------------------------------------------------------------- nothing at import
expect(NPC.activeSquads() === 0 && !KIT.INTERIORS.some((r) => /^home-/.test(r.name)) && !DK.DECKS.some((d) => d.top > HL.HG.skyY - 5) && !HL.LV.cur,
  "at load: no guard squad, no home inside built, no deck up high");

// ---------------------------------------------------------------- the World and the game's calls into it
const W = await makeWorld();
const db = W.db;
const idOf = (nm) => db.prepare("SELECT id FROM users WHERE name = ?").get(nm).id;
const calls = [];
const fetchFake = async (url, o) => {
  const path = String(url).replace(/^https?:\/\/[^/]+/, "");
  calls.push(path);
  const res = await W.raw(path, o && o.body ? JSON.parse(o.body) : undefined);
  return { status: res.status, text: async () => res.text, json: async () => res.json };
};
globalThis.fetch = fetchFake;   // (property-signs.js asks with the global fetch)
const mem = new Map();
ACC.configure({ fetch: fetchFake, storage: { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) } });
E.configureEconomy({ fetch: fetchFake });
RLm.configureRaids({ fetch: fetchFake });
OC.configureOwned({ fetch: fetchFake, beacon: () => false });
const { ui } = await import("../src/game/ctx.js");
const el = () => ({ style: {}, dataset: {}, innerHTML: "", textContent: "" });
ui.actHudRef = ui.actHudRef || { current: el() }; ui.actBigRef = ui.actBigRef || { current: el() }; ui.actResRef = ui.actResRef || { current: el() };
const flashes = [];
// (14-law-loop.js flash: keep a copy of every message for the checks)
const realFlash = LL.flash;
void realFlash;
const settle = async () => { for (let i = 0; i < 40; i++) await new Promise((r) => setTimeout(r, 0)); };
let t = 0;
const heal = () => { C18.pl.hp = 100; LW.law.stars = 0; LW.law.heat = 0; };
const step = (k = 1, each) => { for (let i = 0; i < k; i++) { t += 1 / 60; W.clock.t += 1000 / 60; if (each) each(); S.step(1 / 60, t); } };
const run = async (sec, each) => { const n = Math.round(sec * 60); for (let i = 0; i < n; i += 30) { step(Math.min(30, n - i), each); await settle(); } };
const put = (x, z, y) => {
  P.session.mode = "foot"; const me = P.player;
  me.air = null; me.down = 0; me.climb = null; me.tumble = null; me.swim = null;
  me.pos.set(x, y ?? CB.landHeightAt(x, z, 2), z); me.vel.set(0, 0, 0);
};
const hold = (x, z, y) => () => { put(x, z, y); heal(); };
PD.resolveDoors(PD.plotsFrom(RES));
const HOUSE = "house-orchard", door = PD.doorOf(HOUSE), line = PS.guardedLine(HOUSE), area = PS.guardArea(HOUSE);
const lawn = { x: line.x + line.fx * (line.d / 2 - 1.2) + line.fz * (line.w / 2 - 1.6), z: line.z + line.fz * (line.d / 2 - 1.2) - line.fx * (line.w / 2 - 1.6) };
const road = { x: door.x + Math.sin(door.h) * 14, z: door.z + Math.cos(door.h) * 14 };   // out front, off the property
const far = { x: area.center.x + 400, z: area.center.z + 400 };
const signUpServer = async (name) => { const r = await W.call("/api/signup", { name, password: "long enough 3" }); if (!r || !r.ok) throw new Error("signup " + name + " " + JSON.stringify(r)); return r.token; };
const rich = (name, n = 2_000_000) => W.world.wallet.change(idOf(name), n, "prize", "test:" + name + ":" + Math.random());
const waitRows = async () => { for (let i = 0; i < 60 && !PS.signRows().length; i++) { step(2); await settle(); } };
const reread = async () => { PS.refreshSigns(); step(15); await settle(); step(2); await settle(); };

// the owner (another player) buys the house through the server
const ownerTok = await signUpServer("House_Owner");
rich("House_Owner");
const bought = await W.call("/api/home/buy", { token: ownerTok, id: HOUSE });
expect(bought && bought.ok, "the owner (another player) buys Orchard Lane house on the server", bought);

// ---------------------------------------------------------------- guards: a stranger
await guard("guards: a stranger", async () => {
  const su = await ACC.signUp("Raider_One", "long enough 3");
  if (!su.ok) throw new Error("sign up failed: " + JSON.stringify(su));
  E.startEconomy(); await settle();
  put(far.x, far.z); await waitRows();
  const row = PS.signRows().find((r) => r.id === HOUSE);
  expect(row && row.owner === "House_Owner" && !row.mine, "signed in as a stranger: the directory knows the house is House_Owner's", row);
  await run(0.6, hold(far.x, far.z));
  expect(!HL.LV.cur && NPC.activeSquads() === 0, "400 m away: no guards");
  let n = 0; const r0 = Math.random; Math.random = () => { n++; return r0(); };
  for (let i = 0; i < 60; i++) HL.stepHouseGuardsLive(1 / 60);
  Math.random = r0;
  expect(n === 0, "  and the guards' step draws no random numbers there", n);
  await run(1, hold(road.x, road.z));
  let G = HL.houseGuardState();
  const doorOk = G.guards.length === 2 && G.guards.every((g) => g.at === "door" && Math.hypot(g.x - door.x, g.z - door.z) < 4 && Math.abs(g.y - CB.landHeightAt(g.x, g.z, g.y + 1)) < 0.6);
  expect(G.cur === HOUSE && G.total === 4 && doorOk && !G.hostile, "out front: the house's 4 guards (Level 1), two of them at the front door on the ground; not hostile", G);
  // on the property 2 s and away: warned, then let go
  await run(2, hold(lawn.x, lawn.z));
  G = HL.houseGuardState();
  expect(G.warned && !G.hostile && G.guards.every((g) => !g.hostile), "on the lawn 2 s: \"PRIVATE PROPERTY · LEAVE NOW\", nobody shooting yet", G);
  await run(1, hold(road.x, road.z));
  G = HL.houseGuardState();
  expect(!G.warned && !G.hostile, "back off the property: they let you go", G);
  // stay 6 s: they open fire
  const shots0 = G.shots;
  await run(6.5, hold(lawn.x, lawn.z));
  G = HL.houseGuardState();
  expect(G.hostile && G.guards.every((g) => g.hostile) && G.shots > shots0, "on the lawn past the 5 s warning: both door guards hostile and firing", G);
  // well clear for a while: they stand down
  await run(14, hold(area.center.x + 80, area.center.z + 0));
  G = HL.houseGuardState();
  expect(G.cur === HOUSE && !G.hostile, "80 m off for 14 s: they stand down (back on their posts)", G);
  await run(1.5, hold(far.x, far.z));
  expect(!HL.LV.cur && NPC.activeSquads() === 0, "far again: the guards are gone");
});

// ---------------------------------------------------------------- the board's times and the friend flag from /api/homes
await guard("the board from /api/homes", async () => {
  await reread();
  let row = PS.signRows().find((r) => r.id === HOUSE);
  const left = row ? row.shieldUntil - Date.now() : 0;
  expect(row && row.cool && left > 23.9 * 3600e3 && left <= 24 * 3600e3 && PS.boardNote(row) === "PROTECTED 24 H" && row.lockUntil === 0,
    "the stranger's row: the new owner's 24 h shield from /api/homes (World clock turned into the browser's), the board says PROTECTED 24 H", row && { left, note: PS.boardNote(row) });
  const n0 = calls.filter((c) => c === "/api/raid/state").length;
  await run(3, hold(road.x, road.z));
  expect(calls.filter((c) => c === "/api/raid/state").length === n0, "3 s beside the board: no /api/raid/state polling (the list already has the times)");
  const fa = await W.call("/api/car/friends", { token: ownerTok, op: "add", name: "Raider_One" });
  await reread();
  row = PS.signRows().find((r) => r.id === HOUSE);
  expect(fa.ok && row.friend === true && HL.friendlyTo(row), "the owner adds the player to their allowed list: the server's friend flag on the row", row && row.friend);
  await run(6.5, hold(lawn.x, lawn.z));
  const G = HL.houseGuardState();
  expect(G.friendly && !G.warned && !G.hostile, "a friend by the server's flag on the lawn 6.5 s: no warning, nobody hostile", G);
  await W.call("/api/car/friends", { token: ownerTok, op: "remove", name: "Raider_One" });
  await reread();
  row = PS.signRows().find((r) => r.id === HOUSE);
  expect(row.friend === false && !HL.friendlyTo(row), "taken off the list: a stranger again");
  HL.resetHouseGuardsLive(); await run(1.5, hold(far.x, far.z));
});

// ---------------------------------------------------------------- a friend of the owner (the server's flag on the home)
await guard("guards: the owner's friend", async () => {
  await run(1, hold(road.x, road.z));
  const row = PS.signRows().find((r) => r.id === HOUSE);
  row.friend = true;
  await run(6.5, hold(lawn.x, lawn.z));
  const G = HL.houseGuardState();
  expect(HL.friendlyTo(row) && G.friendly && !G.warned && !G.hostile && G.guards.every((g) => !g.hostile), "the owner's friend (h.friend) on the lawn 6.5 s: no warning, nobody hostile", G);
  row.friend = false;
  HL.resetHouseGuardsLive(); await run(1.5, hold(far.x, far.z));
});

// ---------------------------------------------------------------- a blast from outside the line: 25%
await guard("guards: an outside blast", async () => {
  await run(1, hold(road.x, road.z));
  const D = await import("../src/game/10-damage-explosions.js");
  const g = [...HL.LV.out.peds.values()][0];
  const hp0 = g.hp;
  D.explodeAt(g.pos.x + 1, g.pos.z, 1, null, true, g.pos.y + 0.8);
  step(2); await settle();
  const G = HL.houseGuardState();
  expect(!g.mgDead && g.hp > 0 && Math.abs(hp0 - g.hp - Math.round(hp0 * 0.25)) <= 1 && G.refunds >= 1, `a rocket from the road (outside the property line) next to a door guard: ${hp0} -> ${Math.round(g.hp)} (25%), still up`, [hp0, g.hp, G.refunds]);
  HL.resetHouseGuardsLive(); await run(0.5, hold(far.x, far.z));
});


const H = HL.houseOf(HOUSE);
const at = (l) => HL.worldAt(H, l);
const signAs = async (name) => {
  await ACC.signOut(); await settle(); step(3); await settle();
  const r = await ACC.signIn(name, "long enough 3");
  if (!r.ok) throw new Error("sign in " + name + ": " + JSON.stringify(r));
  await settle(); put(far.x, far.z); step(2); await settle(); await waitRows(); await reread();
};
const sayLog = [];
const say = (txt) => sayLog.push(txt);
const homes = async (tok) => (await W.call("/api/homes", { token: tok })).homes.find((h) => h.id === HOUSE);

// ---------------------------------------------------------------- the owner: friendly guards, the inside, security, the vault
await guard("the owner at home", async () => {
  await signAs("House_Owner");
  const row = PS.signRows().find((r) => r.id === HOUSE);
  expect(row && row.mine, "signed in as the owner: the directory says the house is mine", row);
  await run(1, hold(road.x, road.z));
  await run(6.5, hold(lawn.x, lawn.z));
  let G = HL.houseGuardState();
  expect(G.cur === HOUSE && G.friendly && !G.warned && !G.hostile && G.guards.length === 2 && G.guards.every((g) => !g.hostile), "the owner on the lawn 6.5 s: two door guards, no warning, nobody hostile", G);
  put(door.x, door.z); step(2);
  expect(RLm.raidState().hint === "E — GO INSIDE", "at the front door: \"E — GO INSIDE\"", RLm.raidState().hint);
  expect(RLm.homeKey() === true && HL.insideHouse() === HOUSE, "E: inside the house");
  const ex = at(H.exitIn);
  await run(1.2, () => heal());
  G = HL.houseGuardState();
  const inRoom = Math.abs(P.player.pos.y - H.origin.y) < 0.3 && HL.inHouse(H, P.player.pos.x, P.player.pos.y, P.player.pos.z);
  const room = KIT.INTERIORS.some((r) => r.name === "home-house");
  expect(inRoom && room && G.guards.length === 2 && G.guards.every((g) => g.at === "in" && !g.hostile && HL.inHouse(H, g.x, g.y, g.z)), `inside: standing on the home's floor ${HL.HG.skyY}+ m up (the furnished room built), the 2 inside guards out and friendly, the door guards gone`, { pos: P.player.pos, G });
  void ex;
  // the laptop: the security menu
  const lp = at(H.laptop);
  put(lp.x, lp.z, H.origin.y + 0.02); step(2);
  expect(RLm.raidState().hint === "E — SECURITY", "at the laptop: \"E — SECURITY\"", RLm.raidState().hint);
  const n0 = calls.length;
  RLm.homeKey(); await settle(); step(1);
  let st = RLm.raidState();
  expect(st.menu && st.menu.kind === "security" && st.security && st.security.level === 1 && calls.slice(n0).includes("/api/security") && st.security.offers[0].install === 15000 && st.security.offers[1].install === 22500,
    "E: the security menu, read from /api/security: Level 1; Patrol $15,000, Fortress $22,500", st.security);
  let r = await RLm.buySecurity(HOUSE, 2); await settle();
  st = RLm.raidState();
  expect(r.ok && st.security.level === 2 && calls.includes("/api/security/buy"), "Buy Level 2 (Patrol): the server installs it", r);
  r = await RLm.buySecurity(HOUSE, 3); await settle();
  st = RLm.raidState();
  expect(r.ok && st.security.level === 3, "Buy Level 3 (Fortress)", r);
  RLm.homeKey(); step(1);
  expect(!RLm.raidState().menu, "E again closes the menu");
  await run(1, () => heal());
  G = HL.houseGuardState();
  expect(G.level === 3 && G.total === 9 && G.guards.filter((g) => g.at === "in").length === 2 && G.guards.filter((g) => g.heavy).length === 1 && G.cameras && G.armoredDoors,
    "Fortress: 9 guards (4 base, 4 outside, the heavy gunner); inside now 2 and the heavy gunner by the office; cameras, armoured doors", G);
  // the vault
  const vp = at(H.vault);
  put(vp.x, vp.z, H.origin.y + 0.02); step(2);
  expect(RLm.raidState().hint === "E — VAULT", "at the vault door: \"E — VAULT\"", RLm.raidState().hint);
  RLm.homeKey(); await settle(); step(1);
  let v = RLm.vaultView();
  const v0 = v ? v.stored.cash : 0;   // (only the house's own income since it was bought: a dollar or two of game time)
  expect(v && v.tier === "house" && v.guarded && v0 === v.earned && v0 < 100 && calls.includes("/api/vault"), "E: the vault screen, read from /api/vault (a house, guarded, nothing put in yet)", v);
  W.world.wallet.change(idOf("House_Owner"), 60000, "prize", "test:cash");
  await E.refreshEcon(); await settle();
  r = await RLm.vaultMove({ kind: "cash", dir: "in", amount: 50000 }); await settle();
  v = RLm.vaultView();
  expect(r.ok && v.stored.cash === v0 + 50000, "Put in $50,000: the vault holds $50,000 more", r);
  r = await RLm.vaultMove({ kind: "cash", dir: "out", amount: 1000 }); await settle();
  r = await RLm.vaultMove({ kind: "cash", dir: "in", amount: 1000 }); await settle();
  expect(r.ok && RLm.vaultView().stored.cash === v0 + 50000, "Take out $1,000 and put it back (/api/vault/move both ways)", r);
  RLm.closeMenu();
  put(ex.x, ex.z, H.origin.y + 0.02); step(2);
  expect(RLm.raidState().hint === "E — LEAVE", "at the door inside: \"E — LEAVE\"");
  RLm.homeKey(); step(2);
  expect(!HL.insideHouse() && P.player.pos.y < 50 && Math.hypot(P.player.pos.x - door.x, P.player.pos.z - door.z) < 3, "E: back out at the front door", P.player.pos);
  await run(1, hold(road.x, road.z));
  G = HL.houseGuardState();
  const pat = G.guards.filter((g) => g.at === "patrol");
  expect(pat.length === 4 && pat.every((g) => line.contains(g.x, g.z)) && G.guards.length === 6, "outside again: the door pair and Fortress's 4 patrol guards, walking inside the property line", G.guards);
});

// ---------------------------------------------------------------- a Fortress's alarm: a stranger on the property
await guard("a Fortress's alarm reaches the owner", async () => {
  await signAs("Raider_One");
  await run(1, hold(road.x, road.z));
  const n0 = calls.length;
  await run(1.5, hold(lawn.x, lawn.z));
  const tr = RLm.RL.lastTrespass;
  expect(HL.houseGuardState().level === 3 && calls.slice(n0).includes("/api/raid/activity") && tr && tr.ok && tr.alarm === true,
    "a stranger on the Fortress's lawn: the camera has them, their game reports it and the server's alarm goes off", tr);
  await run(1, hold(lawn.x, lawn.z));
  expect(calls.slice(n0).filter((c) => c === "/api/raid/activity").length === 1, "  reported once (the game waits a minute per house; the server limits it too)");
  await run(1.5, hold(far.x, far.z));
  const srv = await W.call("/api/raid/alerts", { token: ownerTok });
  expect(srv.ok && srv.trespass.length === 1 && srv.trespass[0].who === "Raider_One" && srv.trespass[0].propertyId === HOUSE, "on the server: the owner's alerts hold it (who, which house)", srv.trespass);
  await signAs("House_Owner");
  RLm.RL.alertT = 0; await run(0.5, hold(far.x, far.z));
  const cd = RLm.RL.card;
  expect(cd && cd.kind === "trespass" && cd.title === "SOMEONE IS AT YOUR HOUSE" && /Raider_One/.test(cd.lines.join(" ")) && /Orchard Lane/.test(cd.lines.join(" ")),
    "the owner's game: \"SOMEONE IS AT YOUR HOUSE\" (Orchard Lane, Raider_One on the cameras)", cd);
  RLm.RL.card = null; RLm.RL.alertT = 0; await run(0.5, hold(far.x, far.z));
  expect(!RLm.RL.card, "  shown once (the next poll doesn't repeat it)", RLm.RL.card);
});

// ---------------------------------------------------------------- the raid
let capture = null;
await guard("a raid, start to finish", async () => {
  // a registered car in the owner's garage at the house: the capture sends it to the impound lot (free to collect)
  db.prepare(`INSERT INTO vehicles (owner, car_key, model, value, look, damage, plate, home, status, state, created)
    VALUES (?, 'raidlive-car-1', 'sedan', 20000, '{}', 0, 'OWNER 1', ?, 'registered', 'home', ?)`).run(idOf("House_Owner"), HOUSE, W.clock.t);
  W.clock.t += 25 * 3600 * 1000;   // past the owner's 24 h new-owner shield (bought at the start)
  await W.call("/api/homes", { token: ownerTok });   // (the owner online: a session seen in the last 5 minutes)
  await signAs("Raider_One");
  rich("Raider_One", 400000);
  await E.refreshEcon(); await settle();
  await run(1, hold(door.x, door.z));
  sayLog.length = 0;
  expect(PS.useSign(say) === true, "E at the board");
  await settle(); step(1);
  const pr = RLm.raidState().prompt;
  expect(pr && pr.id === HOUSE && pr.kit === 3000 && pr.price === 150000 && /E again to start/.test(sayLog.join("|")), "  what a raid takes: breach kit $3,000 (2%), $150,000 in cash and bank (the owner online, from /api/raid/state)", { pr, sayLog });
  PS.useSign(say); await settle(); await settle(); step(1);
  let st = RLm.raidState(), o = OBJ.objState();
  expect(st.raid && st.raid.id === HOUSE && st.raid.phase === "in" && st.raid.armored && calls.includes("/api/raid/kit") && calls.includes("/api/raid/start"), "E again: the kit bought and the raid started (Fortress: an armoured door)", st.raid);
  expect(o.on && /RAID/.test(o.title) && o.steps.length === 4 && o.cur === 0 && /armoured door/.test(o.steps[0].text), "the tracker: the raid's 4 steps, on \"Blow the armoured door\"", o.steps && o.steps.map((x) => x.text));
  step(3);
  let G = HL.houseGuardState();
  expect(G.raid === HOUSE && G.guards.length === 6 && G.guards.every((g) => g.hostile), "every guard outside is hostile to the raider", G);
  // the door
  put(door.x, door.z); step(1);
  RLm.homeKey(); step(1);
  expect(RLm.raidState().task && RLm.raidState().task.need === 4, "E at the door: the breach charge (4 s)", RLm.raidState().task);
  await run(4.3, () => { if (!HL.insideHouse()) put(door.x, door.z); heal(); });
  st = RLm.raidState(); o = OBJ.objState();
  expect(HL.insideHouse() === HOUSE && st.raid.phase === "office" && o.cur === 1, "the door blown: inside, \"Reach the deed terminal in the office\"", [st.raid, o.cur]);
  await run(0.6, () => heal());
  G = HL.houseGuardState();
  expect(G.guards.length === 3 && G.guards.every((g) => g.hostile), "inside: the 2 inside guards and the heavy gunner, all hostile", G);
  const tp = at(H.terminal);
  await run(0.5, hold(tp.x, tp.z, H.origin.y + 0.02));
  st = RLm.raidState(); o = OBJ.objState();
  expect(st.raid.phase === "hold" && o.cur === 2, "at the deed terminal: \"Hold the deed terminal for 60 s\"", [st.raid.phase, o.cur]);
  await run(20, hold(tp.x, tp.z, H.origin.y + 0.02));
  st = RLm.raidState();
  const ms20 = st.raid.captureMs;
  expect(ms20 > 17000 && ms20 < 22500 && !st.raid.contested, `20 s in the office: the server counted ${Math.round(ms20 / 1000)} s`, st.raid);
  // the owner walks into the office (their game tells the server): paused
  const ownerIn = () => W.call("/api/raid/activity", { token: ownerTok, id: HOUSE, inRoom: true });
  await ownerIn();
  let srv0 = null;
  for (let k = 0; k < 4; k++) { await run(2, hold(tp.x, tp.z, H.origin.y + 0.02)); await ownerIn(); if (k === 0) srv0 = RLm.raidState().raid.captureMs; }
  st = RLm.raidState();
  expect(st.raid.contested && Math.abs(st.raid.captureMs - srv0) < 1500, "the owner in the office (reports inRoom): the hold pauses (contested)", [srv0, st.raid]);
  await run(45, hold(tp.x, tp.z, H.origin.y + 0.02));
  st = RLm.raidState(); o = OBJ.objState();
  capture = st.raid && st.raid.result;
  const cd = RLm.RL.card;
  expect(capture && capture.captured && st.raid.phase === "out" && o.cur === 3, "60 s held: captured (the server's answer), \"Get out of the house\"", st.raid);
  const vt = capture && capture.vault, cut = vt ? "$" + vt.raiderCut.toLocaleString("en-US") : "?";
  expect(cd && cd.kind === "capture" && vt && vt.total >= 50000 && vt.raiderCut === Math.floor(vt.total * 0.1) && cd.lines.some((l) => l.includes(cut)) && cd.lines.some((l) => /impound/.test(l)) && cd.lines.some((l) => /deed is yours/.test(l)),
    `the capture card: the deed, +${cut} from the vault (10% of the $50,000 put in plus a day's income), the cars to the impound lot, the locker`, cd);
  const ex = at(H.exitIn);
  put(ex.x, ex.z, H.origin.y + 0.02); step(1);
  RLm.homeKey(); step(2);
  o = OBJ.objState();
  expect(!HL.insideHouse() && !RLm.raidState().raid && o.end && o.end.pass, "out of the house: the raid's pass card", o.end);
  const h = await homes(ownerTok);
  expect(h && h.owner === "Raider_One", "on the server the house is now Raider_One's", h);
  await reread(); await run(1, hold(road.x, road.z));
  G = HL.houseGuardState();
  expect(G.cur === HOUSE && G.friendly && !G.raid && G.level === 1 && G.guards.every((g) => !g.hostile), "the guards now answer to the new owner (Level 1 again)", G);
});

// ---------------------------------------------------------------- the old owner: spawn cash; a raid on their other house, Defend
const WILLOW = "house-willow";
await guard("the owner: spawn cash, the alert and Defend", async () => {
  const before = Number((await W.call("/api/wallet", { token: ownerTok }) || {}).cash) || 0;
  void before;
  await signAs("House_Owner");
  await run(1, hold(far.x, far.z));
  const cd = RLm.RL.card;
  const own = capture && capture.vault ? "$" + capture.vault.ownerCash.toLocaleString("en-US") : "?";
  expect(cd && cd.kind === "cash" && cd.lines.join(" ").includes(own) && calls.includes("/api/raid/spawn-cash"), `at spawn: "CASH FROM YOUR OLD VAULT" +${own} (the other 90%)`, cd);
  const again = await W.call("/api/raid/spawn-cash", { token: ownerTok });
  expect(again && again.ok && again.claimed === 0, "  claimed once: a second call pays nothing", again);
  // their other house, raided by another player
  rich("House_Owner", 400000);
  const b2 = await W.call("/api/home/buy", { token: ownerTok, id: WILLOW });
  const rTok = await signUpServer("Server_Raider");
  rich("Server_Raider", 600000);
  W.clock.t += 25 * 3600 * 1000;   // past the new owner's 24 h shield
  await settle(); step(2);
  await reread();
  const k = await W.call("/api/raid/kit", { token: rTok, id: WILLOW }), s2 = await W.call("/api/raid/start", { token: rTok, id: WILLOW });
  expect(b2.ok && k.ok && s2.ok, "the owner buys Willow Bend; another player buys a kit and starts a raid on it", [b2, k, s2]);
  RLm.RL.alertT = 0;
  await run(0.5, hold(far.x, far.z));
  let st = RLm.raidState();
  expect(st.alerts.length === 1 && st.alerts[0].propertyId === WILLOW && st.alerts[0].defendAvailable, "the owner's game: \"Your house is being raided\" with Defend", st.alerts);
  const n0 = calls.length;
  expect(RLm.raidKey("Enter") === true, "ENTER: Defend");
  await settle(); step(2);
  const HW = HL.houseOf(WILLOW);
  const ts = HL.worldAt(HW, HW.terminal);
  expect(HL.insideHouse() === WILLOW && HL.inHouse(HW, P.player.pos.x, P.player.pos.y, P.player.pos.z) && Math.hypot(P.player.pos.x - ts.x, P.player.pos.z - ts.z) < 3 && calls.slice(n0).includes("/api/raid/defend"), "  into the house, by the office (/api/raid/defend)", P.player.pos);
  st = RLm.raidState();
  expect(!st.alerts[0].defendAvailable && RLm.raidKey("Enter") === false, "  once: Defend is used, ENTER does nothing now");
  const d2 = await W.call("/api/raid/defend", { token: ownerTok, id: WILLOW });
  expect(!d2.ok && d2.used, "  the server refuses a second Defend", d2);
  // the vault: locked
  await RLm.openVault(WILLOW); await settle();
  const r = await RLm.vaultMove({ kind: "cash", dir: "out", amount: "all" });
  expect(!r.ok && /raided/.test(r.error) && RLm.vaultView().raided, "the vault during the raid: taking cash out is refused, \"Your house is being raided\"", r);
  RLm.closeMenu();
  // the owner steps into the office: the raider's capture is contested
  const tp = HL.worldAt(HW, HW.terminal);
  await run(1, hold(tp.x, tp.z, HW.origin.y + 0.02));
  const c = await W.call("/api/raid/capture", { token: rTok, id: WILLOW, inRoom: true });
  expect(c.ok && c.contested && calls.includes("/api/raid/activity"), "the owner in the office: their game reports it, the raider's capture is contested", c);
  const e = await W.call("/api/raid/end", { token: rTok, id: WILLOW, why: "left" });
  RLm.RL.alertT = 0;
  await run(1, () => heal());
  st = RLm.raidState();
  expect(e.ok && !st.alerts.length, "the raider leaves: the alert goes", st.alerts);
  await reread(); await run(1, () => heal());
  expect(RLm.RL.card && RLm.RL.card.kind === "held", "\"RAID OVER · YOU KEPT WILLOW BEND HOUSE\"", RLm.RL.card);
  HL.leaveHouse();
});

// ---------------------------------------------------------------- the old owner's car, impounded by the raid: free
await guard("a raid-impounded car collected free", async () => {
  await OC.refreshCars(); await settle();
  const c = OC.own.cars.find((x) => x.state === "impound");
  expect(c && c.due === 0 && c.home === "impound", "the old owner's garage list: the sedan from the lost house is at the impound lot (free)", c);
  const mr = OC.menuRows("motel").find((x) => x.c.id === (c && c.id));
  expect(mr && /after a raid: free/.test(mr.note) && !/\$500/.test(mr.note), "  the garage says \"impounded after a raid: free at a police station\"", mr && mr.note);
  const sp = OC.stationSpots(HQ.STATIONS[0]);
  put(sp.pay.x, sp.pay.z); step(1);
  expect(/GET YOUR SEDAN BACK \(FREE\)/.test(OC.ownedHint("E")), "at the police station: \"E — GET YOUR SEDAN BACK (FREE)\"", OC.ownedHint("E"));
  const tot = () => { const b = W.world.wallet.balance(idOf("House_Owner")); return b.cash + b.bank; };
  const before = tot();
  expect(OC.ownedKey() === true, "E at the station");
  await settle(); step(1); await settle();
  const row = db.prepare("SELECT state, home, due FROM vehicles WHERE car_key = 'raidlive-car-1'").get();
  expect(OC.own.out && OC.own.out.id === c.id && tot() === before && row.state === "out" && row.home !== "impound" && row.due === null,
    "collected for $0: out in the station's lot, with a garage of the owner's again", { row, last: OC.own.last });
  put(far.x, far.z); step(2); await settle();
});

// ---------------------------------------------------------------- killed in a raid
const PINE = "house-pine";
await guard("killed in a raid", async () => {
  const pTok = await signUpServer("Pine_Owner");
  rich("Pine_Owner", 600000);
  const b = await W.call("/api/home/buy", { token: pTok, id: PINE });
  W.clock.t += 25 * 3600 * 1000;
  await signAs("Raider_One");
  await W.call("/api/homes", { token: pTok });   // (the owner online)
  const dp = PD.doorOf(PINE);
  await run(1, hold(dp.x, dp.z));
  PS.useSign(say); await settle(); step(1); PS.useSign(say); await settle(); await settle(); step(1);
  let st = RLm.raidState();
  expect(b.ok && st.raid && st.raid.id === PINE, "a raid on Pine Hollow house", [b, st.raid, sayLog.slice(-2)]);
  C18.pl.hp = 0;
  step(1); await settle(); step(1); await settle();
  st = RLm.raidState();
  const cd = RLm.RL.card;
  expect(!st.raid && cd && cd.kind === "fail" && /KILLED/.test(cd.title) && /2 hours/.test(cd.lines.join(" ")) && calls.includes("/api/raid/end"), "killed: the raid ends, \"RAID FAILED · YOU WERE KILLED\" and the 2 h lock explained", cd);
  const s3 = await W.call("/api/raid/state", { token: ACC.sessionToken(), id: PINE });
  expect(s3.ok && s3.bannedUntil > W.clock.t && s3.lockUntil > W.clock.t, "  on the server: banned 2 h from that house, the house locked 1 h", s3);
  for (let i = 0; i < 300 && (LL.overlayT > 0 || C18.pl.hp <= 0); i++) step(1);
  heal();
});

// ---------------------------------------------------------------- off the property: the raid ends
const BAY = "house-bayview";
await guard("leaving the property ends a raid", async () => {
  const bTok = await signUpServer("Bay_Owner");
  rich("Bay_Owner", 600000);
  const b = await W.call("/api/home/buy", { token: bTok, id: BAY });
  W.clock.t += 25 * 3600 * 1000;
  await W.call("/api/homes", { token: bTok });
  rich("Raider_One", 400000);
  await reread();
  const dp = PD.doorOf(BAY);
  await run(1, hold(dp.x, dp.z));
  PS.useSign(say); await settle(); step(1); PS.useSign(say); await settle(); await settle(); step(1);
  expect(b.ok && RLm.raidState().raid && RLm.raidState().raid.id === BAY, "a raid on Bayview house", [b, sayLog.slice(-2)]);
  const out0 = RLm.RAIDCFG.outSec;
  RLm.RAIDCFG.outSec = 4;   // (2 minutes in the game; shortened here)
  await run(7, hold(far.x, far.z));
  RLm.RAIDCFG.outSec = out0;
  const cd = RLm.RL.card;
  expect(!RLm.raidState().raid && cd && cd.kind === "fail" && /LEFT THE PROPERTY/.test(cd.title) && /1 hour/.test(cd.lines.join(" ")), "off the property past the limit: \"RAID FAILED · YOU LEFT THE PROPERTY\", the 1 h lock explained", cd);
  const s4 = await W.call("/api/raid/state", { token: ACC.sessionToken(), id: BAY });
  expect(s4.ok && !s4.raid && s4.lockUntil > W.clock.t && !(s4.bannedUntil > W.clock.t), "  on the server: the house locked 1 h (no ban for leaving)", s4);
});

// ---------------------------------------------------------------- frame cost
await guard("frame cost", async () => {
  // nobody near a guarded home
  put(far.x, far.z); step(30);
  const time = (fn, n) => { const t0 = process.hrtime.bigint(); for (let i = 0; i < n; i++) fn(); return Number(process.hrtime.bigint() - t0) / 1e3 / n; };
  const idle = time(() => { HL.stepHouseGuardsLive(1 / 60); RLm.stepRaidLive(1 / 60); }, 600);
  // a stranger on Pine Hollow's lawn, its guards out and shooting (their own step included: the ped loop's part)
  const pl2 = PS.guardedLine(PINE), plawn = { x: pl2.x + pl2.fx * (pl2.d / 2 - 1.2) + pl2.fz * (pl2.w / 2 - 1.6), z: pl2.z + pl2.fz * (pl2.d / 2 - 1.2) - pl2.fx * (pl2.w / 2 - 1.6) };
  await run(7, hold(plawn.x, plawn.z));
  const G = HL.houseGuardState();
  const peds = HL.LV.out ? [...HL.LV.out.peds.values()] : [];
  const busy = time(() => { HL.stepHouseGuardsLive(1 / 60); RLm.stepRaidLive(1 / 60); for (const q of peds) if (q.mg) q.mg.step(q, 1 / 60); heal(); }, 600);
  expect(G.cur === PINE && G.hostile && peds.length === 2, "  (measured with Pine Hollow's door guards hostile)", G);
  console.log(`     (frame cost: ${idle.toFixed(1)} µs a frame away from guarded homes, ${busy.toFixed(1)} µs beside one with its guards out)`);
  expect(idle < 60 && busy < 400, `the guards' and the raid's step: ${idle.toFixed(1)} µs a frame away, ${busy.toFixed(1)} µs with guards out`);
});

// ---------------------------------------------------------------- selling from inside (the laptop)
await guard("selling from inside", async () => {
  await signAs("House_Owner");
  W.clock.t += 2 * 3600e3;   // past Willow Bend's 1 h lock from the raid earlier
  const sTok = (await W.call("/api/signin", { name: "Server_Raider", password: "long enough 3" })).token;
  rich("Server_Raider", 400000);
  const HW = HL.houseOf(WILLOW), dw = PD.doorOf(WILLOW);
  await run(1, hold(dw.x, dw.z));
  put(dw.x, dw.z); step(1);
  RLm.homeKey(); step(2);
  const lp = HL.worldAt(HW, HW.laptop);
  put(lp.x, lp.z, HW.origin.y + 0.02); step(2);
  RLm.homeKey(); await settle(); step(1);
  expect(HL.insideHouse() === WILLOW && RLm.raidState().menu && RLm.raidState().menu.kind === "security", "the owner at Willow Bend's laptop: the security menu", RLm.raidState().menu);
  const k = await W.call("/api/raid/kit", { token: sTok, id: WILLOW }), st = await W.call("/api/raid/start", { token: sTok, id: WILLOW });
  RLm.RL.alertT = 0; await run(0.5, () => heal());
  expect(k.ok && st.ok && RLm.raidState().alerts.length === 1, "a raid starts on it (the owner's alert is up)", [k, st]);
  let r = await RLm.askSell(WILLOW);
  let m = RLm.raidState().menu;
  expect(!r.ok && r.error === RLm.SELL_RAID && m.note === RLm.SELL_RAID && !m.sell && m.raided, "Sell during the raid: refused, \"You can't sell a house while it's being raided.\"", [r, m]);
  const alerts = RLm.RL.alerts; RLm.RL.alerts = [];   // (as if the game hadn't heard of the raid yet)
  const wr = PS.signRows().find((x) => x.id === WILLOW), wasRaided = wr && wr.raided;
  if (wr) wr.raided = false;
  r = await RLm.askSell(WILLOW);
  expect(!r.ok && r.error === RLm.SELL_RAID, "  the game not knowing yet: the server's read says raid, refused the same way", r);
  const tot = () => { const b = W.world.wallet.balance(idOf("House_Owner")); return b.cash + b.bank; };
  const t0 = tot();
  RLm.RL.menu.sell = { price: 1, vault: 0, total: 1 };
  const n1 = calls.length;
  r = await RLm.confirmSell(WILLOW);
  expect(!r.ok && calls.slice(n1).includes("/api/home/sell") && RLm.raidState().menu.note === RLm.SELL_RAID && tot() === t0 && (await W.call("/api/homes", { token: ownerTok })).homes.find((h) => h.id === WILLOW).owner === "House_Owner",
    "  and the server itself refuses the sale (nothing paid, still the owner's)", r);
  RLm.RL.alerts = alerts; if (wr) wr.raided = wasRaided;
  await W.call("/api/raid/end", { token: sTok, id: WILLOW, why: "left" });
  RLm.RL.alertT = 0; await run(1, () => heal());
  expect(!RLm.raidState().alerts.length && RLm.raidState().menu, "the raid ends; the laptop is still open", RLm.raidState().alerts);
  r = await RLm.askSell(WILLOW);
  m = RLm.raidState().menu;
  const half = Math.floor(PD.PROPERTY[WILLOW].price * 0.5);
  expect(r.ok && m.sell && m.sell.price === half && m.sell.total === half + m.sell.vault && m.sell.vault > 0, `Sell: the confirm with the server's quote (sale price ${"$" + half.toLocaleString("en-US")} and the vault payout)`, m.sell);
  RLm.cancelSell();
  expect(!RLm.raidState().menu.sell, "Keep it: back to the menu, nothing sold");
  await RLm.askSell(WILLOW);
  const q = RLm.raidState().menu.sell, t1 = tot();
  r = await RLm.confirmSell(WILLOW); await settle(); step(2);
  const cd = RLm.RL.card;
  expect(r.ok && r.paid === q.price && r.vault >= q.vault && tot() === t1 + r.paid + r.vault, "Sell for the total: the server pays the quote (the vault's cash included)", [r, q]);
  expect(!HL.insideHouse() && !RLm.raidState().menu && cd && cd.kind === "sold" && cd.lines.join(" ").includes("$" + r.paid.toLocaleString("en-US")), "out at the front door with the \"SOLD\" card", cd);
  const hw = (await W.call("/api/homes", { token: ownerTok })).homes.find((h) => h.id === WILLOW);
  expect(hw && hw.owner === null, "on the server Willow Bend is for sale again", hw);
});

// ---------------------------------------------------------------- the HUD (React, rendered on the server side)
await guard("RaidHud renders", async () => {
  const { createServer } = await import("vite");
  const vite = await createServer({ configFile: false, logLevel: "silent", appType: "custom", server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true, include: [] } });
  try {
    const React = (await import("react")).default;
    const { renderToStaticMarkup } = await import("react-dom/server");
    const HUD = await vite.ssrLoadModule("/src/ui/RaidHud.jsx");
    const h = React.createElement;
    const a = renderToStaticMarkup(h(HUD.RaidStatus, { raid: { name: "Orchard Lane house", phase: "hold", captureMs: 30000, contested: true, raiderIn: true, outT: 0 }, task: null }));
    const b = renderToStaticMarkup(h(HUD.RaidAlerts, { alerts: [{ propertyId: HOUSE, name: "Orchard Lane house", defendAvailable: true }], busy: false, onDefend: () => {} }));
    const c = renderToStaticMarkup(h(HUD.RaidCard, { card: { kind: "capture", title: "HOUSE TAKEN", lines: ["The deed is yours"], tone: "good" } }));
    const d = renderToStaticMarkup(h(HUD.SecurityMenu, { id: HOUSE, name: "Orchard Lane house", sec: { level: 2, upkeep: 375, offers: [{ level: 2, label: "Patrol", install: 15000, daily: 375 }, { level: 3, label: "Fortress", install: 22500, daily: 750 }] }, note: "", busy: false, onBuy: () => {}, onClose: () => {} }));
    const e = renderToStaticMarkup(h(HUD.RaidPrompt, { prompt: { id: HOUSE, name: "Orchard Lane house", owner: "House_Owner", kit: 3000, price: 150000 } }));
    expect(/Hold the office · 30 \/ 60 s/.test(a) && /defender is in the room/.test(a) && /data-raid-bar="50"/.test(a), "the raid status: the hold, 30 / 60 s, paused by a defender, the bar at half", a.slice(0, 200));
    expect(/Your house is being raided/.test(b) && /Defend · ENTER/.test(b), "the owner's alert with Defend · ENTER");
    expect(/HOUSE TAKEN/.test(c) && /The deed is yours/.test(c), "the capture card");
    expect(/Level 2 · Patrol/.test(d) && /data-buy-level="3"/.test(d) && !/data-buy-level="2"/.test(d) && /\$375/.test(d), "the security menu: Level 2 active, Fortress to buy, the upkeep");
    expect(/\$3,000/.test(e) && /\$150,000/.test(e) && /E again/.test(e), "the board's raid prompt: kit, price, E again");
    const VS = await vite.ssrLoadModule("/src/ui/VaultScreen.jsx");
    const v = renderToStaticMarkup(h(VS.VaultScreen, { vault: { tier: "house", guarded: true, stored: { cash: 1000, weapons: [], armour: [], gear: [], loot: [] }, onYou: { cash: 50, weapons: [], armour: [], gear: [], loot: [] } }, onMove: () => {}, onClose: () => {}, notice: "Your house is being raided: the vault stays shut until the raid ends." }));
    expect(/data-vault-notice/.test(v) && /being raided/.test(v), "the vault screen with the raid lock notice");
    const sec = { level: 1, upkeep: 0, offers: [{ level: 2, label: "Patrol", install: 15000, daily: 375 }, { level: 3, label: "Fortress", install: 22500, daily: 750 }] };
    const f = renderToStaticMarkup(h(HUD.SecurityMenu, { id: HOUSE, name: "Orchard Lane house", sec, note: "", busy: false, onBuy: () => {}, onClose: () => {}, sell: { price: 75000, vault: 1200, total: 76200 } }));
    const g = renderToStaticMarkup(h(HUD.SecurityMenu, { id: HOUSE, name: "Orchard Lane house", sec, note: RLm.SELL_RAID, busy: false, onBuy: () => {}, onClose: () => {}, raided: true }));
    const g2 = renderToStaticMarkup(h(HUD.SecurityMenu, { id: HOUSE, name: "Orchard Lane house", sec, note: "", busy: false, onBuy: () => {}, onClose: () => {} }));
    expect(/data-sell-confirm/.test(f) && /\$75,000/.test(f) && /\$1,200/.test(f) && /Sell for \$76,200/.test(f) && /Keep it/.test(f), "the laptop's sell confirm: the sale price, the vault payout, Sell for the total, Keep it");
    expect(/data-sell-locked/.test(g) && /being raided/.test(g) && !/data-sell-ask/.test(g) && (g.match(/being raided/g) || []).length === 1, "  during a raid: the sell line says why, no Sell button (said once)");
    expect(/data-sell-ask/.test(g2), "  otherwise: a Sell… button");
    const tc = renderToStaticMarkup(h(HUD.RaidCard, { card: { kind: "trespass", title: "SOMEONE IS AT YOUR HOUSE", lines: ["Orchard Lane house: your cameras caught X on the property."], tone: "info" } }));
    expect(/SOMEONE IS AT YOUR HOUSE/.test(tc), "the owner's trespass card");
  } finally { await vite.close(); }
});

await ACC.signOut(); await settle();
console.log(fails ? `\n${fails} check(s) FAILED` : "\nall raid-live checks passed");
process.exit(fails ? 1 : 0);
